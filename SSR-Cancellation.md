# SSR Cancellation

> Cooperative cancellation for server-side rendering: thread `AbortSignal` from the request through `cloneRouter` → loaders → `fetch` so dropped requests stop wasting work.

## TL;DR

```typescript
// Web runtime — request already carries `request.signal`:
const router = cloneRouter(base, { abortSignal: request.signal });
router.usePlugin(ssrDataPluginFactory(loaders));
try {
  const { pathname, search } = new URL(request.url);
  const state = await router.start(pathname + search);
  // … render the page from `state`
} finally {
  router.dispose();
}
```

```typescript
// Or use the helper that wires the signal automatically:
import { createRequestScope } from "@real-router/ssr-utils";
const scope = createRequestScope(request, baseRouter, { db });
scope.router.usePlugin(ssrDataPluginFactory(loaders));
try {
  const { pathname, search } = new URL(request.url);
  const state = await scope.router.start(pathname + search);
  // … render the page from `state`
} finally {
  await scope.dispose(); // removes the scope's listener from the request's signal and disposes the cloned router
}
```

## Why cancellation matters in SSR

A server render that takes longer than the client's patience is wasted work:

- Browsers abort the underlying TCP connection on tab close, page navigation, or `AbortController.abort()`.
- Slow upstream APIs (DB, search index, third-party services) keep occupying server threads, file descriptors, and downstream connection pools even after the client gives up.
- Without a propagated `AbortSignal`, the loader's `fetch(url)` calls run to completion against the upstream, and the server only discovers the dead connection on `res.write()`.

Threading a single `AbortSignal` from the request all the way down to the loader's I/O fixes this — every layer cancels in lock-step.

## Three signal sources

| Source                                     | Where it lives                          | When it aborts                                    |
| ------------------------------------------ | --------------------------------------- | ------------------------------------------------- |
| **Request-scoped** (`abortSignal` dep)     | `cloneRouter(base, { abortSignal })`    | Client disconnect / explicit cancel               |
| **Per-navigation** (router internal)       | a guard's `signal` argument; a loader's `ctx.signal` on revalidation | A newer `router.navigate()` supersedes the older  |
| **Per-loader deadline** (`withTimeout`)    | `ctx.signal` inside the loader          | Deadline elapsed OR composed upstream aborted     |

Use them together. The recommended pattern is:

1. Wire the **request signal** as a router dependency via `cloneRouter`.
2. Read it inside the loader factory via `getDep("abortSignal")`.
3. Compose with **`withTimeout`** so the loader gets a `signal` that aborts on the first of: deadline elapsed or request disconnect.

## Manual wiring with `cloneRouter`

`createRequestScope` takes any request whose `signal` is an `AbortSignal`. Wired by hand, the same parts are the request's signal as `abortSignal`, a stop of the router when it aborts, and the router's disposal:

```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import {
  ssrDataPluginFactory,
  type DataLoaderFactoryMap,
} from "@real-router/ssr-data-plugin";
import { withTimeout } from "@real-router/ssr-utils";
import type * as express from "express";

// One base router at module load.
const baseRouter = createRouter(routes, { defaultRoute: "home" });

const loaders: DataLoaderFactoryMap = {
  "users.profile": (_router, getDep) => async ({ params }) => {
    // Pull the request-scoped signal off the dependency map.
    const upstreamSignal = (
      getDep as unknown as (k: string) => AbortSignal | undefined
    )("abortSignal");

    return withTimeout(
      "users.profile",
      250, // ms deadline
      async ({ signal }) => {
        // `signal` aborts on the first of:
        //   1. the 250 ms deadline,
        //   2. `upstreamSignal` (client disconnect).
        const response = await fetch(`/api/user/${params.id}`, { signal });

        return response.json();
      },
      { upstreamSignal },
    );
  },
};

// Per-request handler (Express-style):
export async function render(req: express.Request, res: express.Response) {
  const router = cloneRouter(baseRouter, { abortSignal: req.signal });
  const stop = () => {
    router.stop();
  };

  req.signal.addEventListener("abort", stop, { once: true });
  router.usePlugin(ssrDataPluginFactory(loaders));

  try {
    // An aborted signal sends no `abort` event, and `stop()` before `start()`
    // does nothing — so a request closed already is not started.
    if (req.signal.aborted) return;

    const state = await router.start(req.url);

    res.write(renderToString(<App router={router} state={state} />));
    res.end();
  } catch (error) {
    if (req.signal.aborted) return; // closed: neither a page nor an error
    throw error;
  } finally {
    req.signal.removeEventListener("abort", stop);
    router.dispose();
  }
}
```

## Recommended: `createRequestScope`

`@real-router/ssr-utils` ships a helper that handles the boilerplate:

```typescript
import { RouterProvider } from "@real-router/react";
import { createRequestScope } from "@real-router/ssr-utils";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import type * as express from "express";

// Web runtime (Fetch API — `request.signal` is forwarded directly):
async function handler(request: Request) {
  const scope = createRequestScope(request, baseRouter, { db });

  try {
    scope.router.usePlugin(ssrDataPluginFactory(loaders));
    const { pathname, search } = new URL(request.url);
    await scope.router.start(pathname + search);

    return new Response(renderToString(<RouterProvider router={scope.router}><App /></RouterProvider>), {
      headers: { "Content-Type": "text/html" },
    });
  } catch (error) {
    if (request.signal.aborted) return new Response(null); // closed: neither a page nor an error
    throw error;
  } finally {
    await scope.dispose();
  }
}

// Node.js (`IncomingMessage` — `createRequestScope` reads `req.signal`):
export async function render(req: express.Request, res: express.Response) {
  const scope = createRequestScope(req, baseRouter, { currentUser });

  try {
    scope.router.usePlugin(ssrDataPluginFactory(loaders));
    await scope.router.start(req.url);

    res.end(renderToString(<RouterProvider router={scope.router}><App /></RouterProvider>));
  } catch (error) {
    if (req.signal.aborted) return; // closed: neither a page nor an error
    throw error;
  } finally {
    await scope.dispose();
  }
}
```

`createRequestScope` returns `{ router, signal, dispose }`, plus an async-disposal member for `await using`:

- `router` — cloned router with `abortSignal: request.signal` already injected as a dependency; it stops when that signal aborts.
- `signal` — the request's own `AbortSignal` (handy for piping into `renderToReadableStream({ signal })`).
- `dispose()` — removes the scope's `abort` listener from the request's signal and calls `router.dispose()`. `scope.router.dispose()` alone leaves the listener on the signal, and its abort then stops nothing.

A request is closed when its `signal` aborts, and only then. A `start()` still running then rejects with `CANCELLED`, before the commit and after it, and so does a `start()` of a request closed before it, once its interceptor chain reaches the scope's own start interceptor — one added after the scope that settles before it calls `next()` keeps its own outcome. So the entries above ask `signal.aborted` in their `catch`, not the code of the rejection: a closed request whose `start()` or render rejects gets neither a page nor an error. If the request closes while the render runs and the render resolves, the entry returns that page to a client that is gone. [ssr-utils](./ssr-utils#createrequestscoperequest-base-deps) names the Node versions on which `req.signal` aborts only when the client goes away, and what to pass on the others.

Where the `await using` syntax is available, it takes the place of `finally`:

```typescript
async function render(request: Request) {
  await using scope = createRequestScope(request, baseRouter, { db });
  scope.router.usePlugin(ssrDataPluginFactory(loaders));
  try {
    const { pathname, search } = new URL(request.url);
    await scope.router.start(pathname + search);
    return await renderShell(scope.router);
  } catch (error) {
    if (request.signal.aborted) return new Response(null); // closed: neither a page nor an error
    throw error;
  }
}
```

Availability depends on the build as well as the runtime, and one toolchain is out of reach whatever the scope carries — the `createRequestScope` JSDoc names which and why. When the deployment toolchain is not yours to pick, stick with `try/finally + await scope.dispose()`, which works everywhere.

## How `withTimeout` composes signals

`withTimeout(routeName, ms, loader, { upstreamSignal })` builds a composed `AbortSignal` using `AbortSignal.any([upstreamSignal, internalDeadlineSignal])` (Node 20.3+, Bun, Deno, all evergreen browsers). Inside the loader, `ctx.signal` aborts on the **first** of:

1. The deadline timer firing (`setTimeout` with `ms`; Node replaces a delay below 1, above 2147483647 or `NaN` with 1 ms) — the race rejects with `LoaderTimeout`.
2. `upstreamSignal` aborting (client disconnect) — `signal` aborts with `upstreamSignal.reason`. The race does not listen to it and settles as the loader does, unless the deadline fires first: a loader that honours `signal` rejects (`fetch` rejects with that reason), and one that ignores it settles as it would have without the abort.

When the loader settles first, the timer is cleared via `.finally()`, so the deadline never aborts `ctx.signal` and no timer leaks.

**Pre-abort short-circuit.** If `upstreamSignal` is *already* aborted at the call site, `withTimeout` rejects synchronously **without** invoking the loader and **without** starting the timer. So a request that disconnects before the loader runs costs zero work.

**Cancellation is cooperative.** A loader whose I/O doesn't take `signal` runs on after the deadline or a disconnect and frees nothing early. Always thread `signal` into `fetch`, the DB driver, and any other awaitable I/O.

## Robust loaders check `signal.aborted` upfront

A signal aborted *before* `addEventListener("abort", ...)` does NOT auto-fire the listener — the event has already passed. Bake the precheck into every cancellation-aware loader:

```typescript
import type { DataLoaderFnFactory } from "@real-router/ssr-data-plugin";

const loader: DataLoaderFnFactory = () => async (target, ctx) => {
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, 25);

    const onAbort = (): void => {
      clearTimeout(t);
      reject(new DOMException("aborted", "AbortError"));
    };

    // Pre-aborted? Fire the handler synchronously.
    if (ctx?.signal.aborted) {
      onAbort();
      return;
    }

    ctx?.signal.addEventListener("abort", onAbort, { once: true });
  });

  // ... actual work ...
};
```

The same shape works for the RSC loader — see [ssr-data-plugin](./ssr-data-plugin) and [rsc-server-plugin](./rsc-server-plugin).

## Mapping `LoaderTimeout` to HTTP 504

```typescript
import type {
  LoaderNotFound,
  LoaderRedirect,
  LoaderTimeout,
} from "@real-router/ssr-utils";
import type * as express from "express";

export async function render(
  url: string,
  req: express.Request,
  res: express.Response,
) {
  try {
    const state = await router.start(url);
    return renderHtml(state);
  } catch (error) {
    if (req.signal.aborted) return; // closed: neither a page nor an error
    // `error` is `unknown`; each class's literal `code` narrows the union
    const failure = error as LoaderTimeout | LoaderNotFound | LoaderRedirect;

    if (failure?.code === "LOADER_TIMEOUT") return res.status(504).send("Gateway Timeout");
    if (failure?.code === "LOADER_NOT_FOUND") return res.status(404).send("Not Found");
    if (failure?.code === "LOADER_REDIRECT") return res.redirect(failure.status, failure.target);
    throw error;
  }
}
```

`withTimeout` and the error classes live in [`@real-router/ssr-utils`](./ssr-utils#loader-errors-and-withtimeoutroutename-ms-loader-options); `@real-router/ssr-data-plugin/errors` and `@real-router/rsc-server-plugin/errors` re-export them. The `code` field is the discriminator and needs no import of the classes; `instanceof` holds as well, for an error from another copy of `@real-router/ssr-utils` and from its other build, ESM or CJS.

A 504 is one of two outcomes after a deadline. The loader can instead catch `LoaderTimeout` and return what arrived, and the page renders with what it has: [Render what arrived instead of answering 504](./ssr-utils#render-what-arrived-instead-of-answering-504) shows how.

## See Also

- [@real-router/ssr-utils](./ssr-utils) — `withTimeout`, the loader errors and `createRequestScope`
- [@real-router/ssr-data-plugin](./ssr-data-plugin) — Per-route data loading
- [Streaming SSR](./Streaming-SSR) — `defer()` + `injectDeferredScripts` for progressive HTTP-flush
- [SSR Hydration](./SSR-Hydration) — `serializeRouterState` + `hydrateRouter` round-trip
- [cloneRouter](./clone) — Per-request router cloning with dependency injection
- [start](./start) — Router start method intercepted by `ssr-data-plugin`
