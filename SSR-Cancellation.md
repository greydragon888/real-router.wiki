# SSR Cancellation

> Cooperative cancellation for server-side rendering: thread `AbortSignal` from the request through `cloneRouter` → loaders → `fetch` so dropped requests stop wasting work.

## TL;DR

```typescript
// Web runtime — request already carries `request.signal`:
const router = cloneRouter(base, { abortSignal: request.signal });
router.usePlugin(ssrDataPluginFactory(loaders));
const state = await router.start(request.url);
```

```typescript
// Or use the helper that wires the signal automatically:
import { createRequestScope } from "@real-router/ssr-utils";
const scope = createRequestScope(request, baseRouter, { db });
scope.router.usePlugin(ssrDataPluginFactory(loaders));
const state = await scope.router.start(request.url);
await scope.dispose(); // unhooks the close listener, disposes the cloned router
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

For platforms where the request object isn't directly compatible with `createRequestScope`, wire the signal yourself:

```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import {
  ssrDataPluginFactory,
  type DataLoaderFactoryMap,
} from "@real-router/ssr-data-plugin";
import { withTimeout } from "@real-router/ssr-data-plugin/errors";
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
  const controller = new AbortController();

  req.on("close", () => {
    controller.abort();
  });

  const router = cloneRouter(baseRouter, { abortSignal: controller.signal });
  router.usePlugin(ssrDataPluginFactory(loaders));

  try {
    const state = await router.start(req.url);

    res.write(renderToString(<App router={router} state={state} />));
    res.end();
  } finally {
    router.dispose();
  }
}
```

## Recommended: `createRequestScope`

`@real-router/ssr-utils` ships a helper that handles the boilerplate:

```typescript
import { createRequestScope } from "@real-router/ssr-utils";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import type * as express from "express";

// Web runtime (Fetch API — `request.signal` is forwarded directly):
async function handler(request: Request) {
  const scope = createRequestScope(request, baseRouter, { db });

  try {
    scope.router.usePlugin(ssrDataPluginFactory(loaders));
    const state = await scope.router.start(request.url);

    return new Response(renderToString(<App />), {
      headers: { "Content-Type": "text/html" },
    });
  } finally {
    await scope.dispose();
  }
}

// Node.js (IncomingMessage — `createRequestScope` wires `req.on("close")`):
export async function render(req: express.Request, res: express.Response) {
  const scope = createRequestScope(req, baseRouter, { currentUser });

  try {
    scope.router.usePlugin(ssrDataPluginFactory(loaders));
    const state = await scope.router.start(req.url);

    res.end(renderToString(<App />));
  } finally {
    await scope.dispose();
  }
}
```

`createRequestScope` returns `{ router, signal, dispose }`, plus an async-disposal member for `await using`:

- `router` — cloned router with `abortSignal: request.signal` already injected as a dependency.
- `signal` — the same `AbortSignal` (handy for piping into `renderToReadableStream({ signal })`).
- `dispose()` — detaches the `req.on("close")` listener (Node path) and calls `router.dispose()`.

Where the `await using` syntax is available, the shorter form works:

```typescript
async function render(request: Request) {
  await using scope = createRequestScope(request, baseRouter, { db });
  scope.router.usePlugin(ssrDataPluginFactory(loaders));
  return await renderShell(scope.router, request.url);
}
```

Availability depends on the build as well as the runtime, and one toolchain is out of reach whatever the scope carries — the `createRequestScope` JSDoc names which and why. When the deployment toolchain is not yours to pick, stick with `try/finally + await scope.dispose()`, which works everywhere.

## How `withTimeout` composes signals

`withTimeout(routeName, ms, loader, { upstreamSignal })` builds a composed `AbortSignal` using `AbortSignal.any([upstreamSignal, internalDeadlineSignal])` (Node 20.3+, Bun, Deno, all evergreen browsers). Inside the loader, `ctx.signal` aborts on the **first** of:

1. The deadline timer firing (`ms` ms after `withTimeout` was called) — the race rejects with `LoaderTimeout`.
2. `upstreamSignal` aborting (client disconnect) — the race rejects with `upstreamSignal.reason` (or a fresh `AbortError` if `.reason` is undefined).
3. The loader resolving normally — the timer is cleared via `.finally()`, no leak.

**Pre-abort short-circuit.** If `upstreamSignal` is *already* aborted at the call site, `withTimeout` rejects synchronously **without** invoking the loader and **without** starting the timer. So a request that disconnects before the loader runs costs zero work.

**Cancellation is cooperative.** If the loader's I/O doesn't propagate `signal`, the loader runs to completion in the background — the race result is unaffected, but resources aren't freed early. Always thread `signal` into `fetch`, the DB driver, and any other awaitable I/O.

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
} from "@real-router/ssr-data-plugin/errors";
import type * as express from "express";

export async function render(url: string, res: express.Response) {
  try {
    const state = await router.start(url);
    return renderHtml(state);
  } catch (error) {
    // `error` is `unknown`; each class's literal `code` narrows the union
    const failure = error as LoaderTimeout | LoaderNotFound | LoaderRedirect;

    if (failure?.code === "LOADER_TIMEOUT") return res.status(504).send("Gateway Timeout");
    if (failure?.code === "LOADER_NOT_FOUND") return res.status(404).send("Not Found");
    if (failure?.code === "LOADER_REDIRECT") return res.redirect(failure.status, failure.target);
    throw error;
  }
}
```

The structural `error.code` discriminator avoids `instanceof` coupling across realms / bundle boundaries — match by `.code` and propagate the right HTTP status.

## See Also

- [@real-router/ssr-data-plugin](./ssr-data-plugin) — Per-route data loading and `withTimeout`
- [Streaming SSR](./Streaming-SSR) — `defer()` + `injectDeferredScripts` for progressive HTTP-flush
- [SSR Hydration](./SSR-Hydration) — `serializeRouterState` + `hydrateRouter` round-trip
- [cloneRouter](./clone) — Per-request router cloning with dependency injection
- [start](./start) — Router start method intercepted by `ssr-data-plugin`
