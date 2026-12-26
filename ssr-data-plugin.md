# @real-router/ssr-data-plugin

## 1. Overview

- **Name**: SSR Data Plugin
- **Package**: `@real-router/ssr-data-plugin`
- **Purpose**: Per-route data loading during server-side rendering. Intercepts `start()` to call a matching loader after route resolution, making data available via `state.context.data` before `renderToString()`.
- **Typical scenarios**:
  - Loading user profile data for `/users/:id` before server render
  - Fetching page metadata (title, SEO) per route
  - Pre-loading API data to embed in server-rendered HTML
  - Avoiding waterfall requests by loading data during route resolution

## 2. Installation and Setup

```bash
npm install @real-router/ssr-data-plugin
# or
pnpm add @real-router/ssr-data-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import type { DataLoaderFactoryMap } from "@real-router/ssr-data-plugin";

const loaders: DataLoaderFactoryMap = {
  "users.profile": () => async ({ params }) => fetchUser(params.id),
  "users.list": () => async () => fetchUsers(),
};

// Per-request SSR
const router = cloneRouter(baseRouter, deps);
router.usePlugin(ssrDataPluginFactory(loaders));
const state = await router.start(url);
const data = state.context.data; // loaded data (written by the plugin)
```

## 3. Configuration

The plugin accepts a single parameter `loaders` of type `DataLoaderFactoryMap`. Each value is either a **factory function** `(router, getDependency) => loaderFn` (short form) or an `{ ssr?, loader? }` object (long form, see [§3a](#3a-per-route-ssr-mode)):

```typescript
type DataLoaderFn = (
  target: { params: Params; search: SearchParams },
  context?: { signal: AbortSignal },
) => Promise<unknown> | unknown;

type DataLoaderFnFactory<
  Dependencies extends DefaultDependencies = DefaultDependencies,
> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => DataLoaderFn;

type DataRouteEntry<
  Dependencies extends DefaultDependencies = DefaultDependencies,
> =
  | DataLoaderFnFactory<Dependencies>
  | {
      ssr?: SsrMode | boolean | ((state: State) => SsrMode);
      loader?: DataLoaderFnFactory<Dependencies>;
    };

type DataLoaderFactoryMap<
  Dependencies extends DefaultDependencies = DefaultDependencies,
> = Record<string, DataRouteEntry<Dependencies>>;
```

The `context.signal` second argument is supplied by the [`subscribeLeave` revalidation handler](#8-revalidation-with-invalidaterouter-data) (`invalidate()` → `navigate({ reload: true })` path) so cancellation-aware loaders can abort their in-flight work when a newer navigation supersedes. The `start` interceptor calls the loader **without** a context — see [§8a](#8a-cancellation-aware-loaders) for the recommended pattern.

Keys are **route names** (e.g., `"users.profile"`), not paths. Each loader receives the route's two channels as one object, `{ params, search }`, and returns `Promise<unknown> | unknown` (sync return is permitted — `await` on a non-Promise resolves synchronously to the value).

A factory runs once, when `usePlugin()` registers the plugin. The loader it returns is kept and called for every load of its route.

### 3a. Per-route SSR mode

Route entries also accept the `{ ssr?, loader? }` long form to declare the SSR mode per route:

```typescript
const loaders: DataLoaderFactoryMap = {
  home: () => async () => fetchHomeData(), // short — defaults to "full"
  "admin.dashboard": { ssr: false }, // false → "client-only", no loader runs
  "users.profile": {
    ssr: "data-only", // server runs the loader, ships JSON only
    loader: () => async ({ params }) => fetchUser(params.id),
  },
  "docs.detail": { // function-form resolver, per-navigation
    ssr: (state) => state.search.format === "pdf" ? "client-only": "full",
    loader: () => async ({ params }) => fetchDoc(params.id),
  },
};
```

| `ssr` value | mode marker | loader behaviour |
| ---------------------------- | --------------- | ------------------------------- |
| omitted / `true` / `"full"` | `"full"` | runs |
| `"data-only"` | `"data-only"` | runs (app may render shell-only HTML and ship JSON) |
| `false` / `"client-only"` | `"client-only"` | **skipped** unconditionally |
| `(state) => SsrMode` | resolver result | resolved per-navigation |

The mode is published to `state.context.ssrDataMode` (typed via module augmentation). Read it via `getSsrDataMode(state)`:

```typescript
import { getSsrDataMode } from "@real-router/ssr-data-plugin";
import type { State } from "@real-router/core";

export function renderPage(state: State) {
  const mode = getSsrDataMode(state); // "full" | "data-only" | "client-only", "full" if no entry

  if (mode === "full") {
    return renderToString(<App router={router} />);
  } else if (mode === "data-only") {
    return `<div data-ssr-mode="${mode}"></div>`;
  }
  // mode === "client-only" — no loader was called, app fetches client-side
}
```

The function-form resolver receives `state` **before** the mode is written to context, so resolvers should not read `state.context.ssrDataMode`. Branch on `state.params`, `state.search`, `state.path`, or `state.name` instead.

The marker is written on **every** navigation, not only on `start()`, so the client-side branch above answers the same for a route whether it was started or navigated to. Only a route with no plugin entry falls back to `"full"` — which is what that fallback means.

`"client-only"` skips the loader on the server and on the client alike: the plugin does not detect where it runs. The application reads `getSsrDataMode(state)` and fetches that route's data itself on the client (React Query, `useEffect`, Suspense).

The React example [`ssr-mixed`](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-mixed) serves all three modes from one `entry-server.tsx`.

### Examples

```typescript
// Minimal — empty loaders (plugin does nothing)
ssrDataPluginFactory({});

// Single route (factory ignoring router/getDependency)
ssrDataPluginFactory({
  home: () => async () => ({ featured: await fetchFeatured() }),
});

// Multiple routes with params
ssrDataPluginFactory({
  "users.list": () => async () => ({ users: await fetchUsers() }),
  "users.profile": () => async ({ params }) => ({
    user: await fetchUser(params.id),
  }),
  dashboard: () => async () => ({
    stats: await fetchStats(),
  }),
});

// With DI access — the type argument is the router's dependency map, and the
// router the plugin is registered on declares the same map:
// createRouter<{ db: Db }>(routes)
ssrDataPluginFactory<{ db: Db }>({
  "users.profile": (_router, getDep) => async ({ params }) => {
    const db = getDep("db");
    return db.query("SELECT * FROM users WHERE id = ?", params.id);
  },
});
```

### Validation

Validation runs at **three** layers, all throwing `TypeError` with the
`[@real-router/ssr-data-plugin]` prefix:

**Factory-time** (when you call `ssrDataPluginFactory(loaders)`):

| Input | Error |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `null`, `undefined`, non-object, array | `loaders must be a non-null object` |
| Entry is neither a function nor a non-null, non-array object | `entry for route "X" must be a function or { ssr?, loader? } object` |
| Object-form has unknown keys (anything other than `ssr`/`loader`) | `unexpected key "Y" in route "X" config` |
| Object-form `loader` is set but not a function | `loader for route "X" must be a function` |
| Object-form `ssr` is not a string / boolean / function | `ssr for route "X" must be an SsrMode string, a boolean, or a resolver returning an SsrMode string` |
| Object-form `ssr` is a string outside the allowed mode set | `mode "Y" is not allowed for route "X". Allowed: full, data-only, client-only` |

**Plugin-registration-time** (during `usePlugin()`):

| Input | Error |
| ------------------------------------ | ------------------------------------------------ |
| Factory returns a thenable — an `async` function written in place of the factory; the thenable is consumed | `[@real-router/ssr-data-plugin] Async loader factories are not supported: the factory for route "X" returned a thenable. A loader factory returns its loader synchronously; an async loader is the function it returns.` |
| Factory returns any other non-function | `[@real-router/ssr-data-plugin] factory for route "X" must return a function` |

**Runtime** (per-navigation, function-form `ssr` resolver):

| Input | Error |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Function-form `ssr(state)` returns a boolean | `` the `ssr` resolver for route "X" returned false. A resolver must return an SsrMode string (full, data-only, client-only); booleans are a shorthand for the static slot — write `ssr: false` instead. `` |
| Function-form `ssr(state)` returns any other value outside the allowed modes | `mode "Y" is not allowed for route "X". Allowed: full, data-only, client-only` |

## 4. Lifecycle Hooks

| Hook | Implemented | Description |
| --------------------- | ----------- | -------------------------------------------------------- |
| `onStart` | ❌ |                                                          |
| `onStop` | ❌ |                                                          |
| `onTransitionStart` | ❌ |                                                          |
| `onTransitionSuccess` | ✅ | Clears the `invalidate()` mark that a committed navigation's refresh answered |
| `onTransitionError` | ❌ |                                                          |
| `onTransitionCancel` | ❌ |                                                          |
| `teardown` | ✅ | Removes the `start` interceptor and the leave listener, releases the four context claims |

The plugin loads data in its `start` interceptor and, after `invalidate()`, in its leave listener — never in a lifecycle hook. The interceptor makes the data available **before** the `start()` promise resolves; the leave listener, before `TRANSITION_SUCCESS` fires.

## 5. Router Interaction

### Interception Mechanism

| Interception | What It Does |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addInterceptor("start", fn)` | SSR boot path. After `start()` resolves a state, calls matching loader and writes critical / mode / deferred / keys to `state.context.{data,ssrDataMode,ssrDataDeferred,ssrDataDeferredKeys}`. |
| `router.subscribeLeave(fn)` | Two things, on **every** navigation. **(1)** Publishes the destination route's SSR mode to `state.context.ssrDataMode` when that route has an entry — a `Map.get`, a `claim.write`, and, for the function form, the resolver call. Without it `getSsrDataMode` would answer `"full"` for an `ssr: false` route after any client navigation. **(2)** The CSR revalidation channel: peeks the per-router stale flag set by `invalidate(router, "data")` in the awaited `LEAVE_APPROVE` phase, and when stale + the destination has a loader entry, re-runs the loader and writes the fresh payload **before** `TRANSITION_SUCCESS` fires. That half stays `WeakMap.get → Map.get → return` when no flag is set. The flag is cleared by `onTransitionSuccess` when the navigation that carries the refresh commits. |

### State Context: `state.context.data`

The plugin writes loader results to `state.context.data` via the claim-based API (`claimContextNamespace("data")`). No router extension is needed -- data is directly on the state object.

Module augmentation:

```typescript
declare module "@real-router/core/types" {
  interface StateContext {
    data?: unknown;
    ssrDataMode?: SsrMode;
    ssrDataDeferred?: Record<string, Promise<unknown>>;
    ssrDataDeferredKeys?: string[];
  }
}
```

Each namespace is claimed and released by the plugin in lock-step:

| Namespace | Purpose |
| -------------------------- | -------------------------------------------------------------------------------------- |
| `data` | Loader's resolved value (or `defer().critical` when using the deferred API). |
| `ssrDataMode` | Resolved per-route SSR mode (`"full" \| "data-only" \| "client-only"`). Read via `getSsrDataMode(state)`. |
| `ssrDataDeferred` | Record of in-flight promises from `defer()`. Server: live promises. Client: registry-backed. |
| `ssrDataDeferredKeys` | Declared key list — included in the SSR JSON state so the client can reconstruct the map. |

### Data Flow

```
router.start(url)
    │
    ▼
  start interceptor
    │
    ├── state = await next(path)
    │ └── core resolves route (guards → state change)
    │
    ├── entry = compiledLoaders.get(state.name)
    │ └── not found → skip (no data, no mode for this route)
    │
    ├── mode = resolveMode(entry.ssr, state) (function-form resolver called once)
    ├── modeClaim.write(state, mode) → state.context.ssrDataMode
    │
    ├── mode === "client-only"? → skip loader (no data written)
    │
    ├── hydration scratchpad hit?
    │ ├── yes → reuse server-resolved `data`; reconstruct deferred map
    │ │   from `ssrDataDeferredKeys` via ensureRegistryPromise(key)
    │ │   (registry-backed promises settle as inline scripts land)
    │ └── payload not used → logger.warn (route, reasons), then the loader
    │
    ├── data = await entry.loader({ params: state.params, search: state.search })
    │
    ├── isDeferred(data)?
    │ yes: dataClaim.write(state, data.critical) → state.context.data
    │ deferredClaim.write(state, data.deferred) → state.context.ssrDataDeferred
    │ deferredKeysClaim.write(state, Object.keys(...)) → state.context.ssrDataDeferredKeys
    │ no: dataClaim.write(state, data) → state.context.data
    │
    └── return state →  start() promise resolves
                          │
                          ▼
                     state.context.{data, ssrDataMode, ssrDataDeferred?, ssrDataDeferredKeys?}
```

The CSR `subscribeLeave` revalidation handler runs the *same* shape — peek the stale mark, gate by `compiledLoaders.get(nextRoute.name)`, write critical/mode/deferred/keys to `nextRoute.context`, and record the refresh under that `context`; the plugin's `onTransitionSuccess` clears the flag when that navigation commits, unless an `invalidate()` came once the loader started — while it ran or after. See [§8](#8-revalidation-with-invalidaterouter-data) for the full semantics.

**Timing note:** Because the writes happen inside a `start` interceptor (not in `onTransitionSuccess`), the data is available on the state returned by `router.start()` but is **not** visible in `subscribe()` callbacks for that navigation. This is the correct behaviour for SSR — read from the returned state, not from a subscription.

## 6. SSR Usage Pattern

### Full SSR Flow

```typescript
import { renderToString } from "react-dom/server";
import { createRouter, UNKNOWN_ROUTE } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { serializeRouterState } from "@real-router/ssr-utils";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { RouterProvider } from "@real-router/react";

// Created once at module load
const baseRouter = createRouter(routes, {
  defaultRoute: "home",
  allowNotFound: true,
});

// Per-request handler
export async function render(url: string, deps: Record<string, unknown>) {
  const router = cloneRouter(baseRouter, deps);
  router.usePlugin(ssrDataPluginFactory(loaders));

  try {
    const state = await router.start(url);
    // state.context.data is loaded by the plugin's start interceptor

    const html = renderToString(
      <RouterProvider router={router}>
        <App />
      </RouterProvider>
);

    // XSS-safe serialization for client hydration.
    // serializeRouterState strips state.transition (per-navigation meta) but
    // keeps state.context.data so the client sees server-loaded data without
    // a re-fetch. On the client, hydrateRouter(router, window.__SSR_STATE__)
    // starts the router on this state.
    const serialized = `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`;

    return { html, serialized, statusCode: state.name === UNKNOWN_ROUTE ? 404: 200 };
  } finally {
    router.dispose();
  }
}
```

### Key Points

- **`cloneRouter` per request** — isolates state between concurrent requests
- **Plugin registered after clone** — each request gets its own interceptor and context claim
- **`router.dispose()` in `finally`** — guarantees cleanup regardless of errors
- **Data on state** — `state.context.data` is available immediately after `router.start()` resolves

## 7. SSR-Only Design (with explicit CSR revalidation channel)

This plugin intercepts `start()` only — not `navigate()`:

| Method | Intercepted | Reason |
| ------------ | ----------------------- | ------------------------------------------------------------------------------ |
| `start()` | ✅ via interceptor | SSR entry point — data needed before `renderToString()` |
| `navigate()` | ❌ (default) | CSR hot path — data loading after state change is useless without subscription |
| `navigate()` | ✅ via `subscribeLeave` listener — **only when `invalidate(router, "data")` was called** | Explicit opt-in CSR refresh channel (see [§8](#8-revalidation-with-invalidaterouter-data)) |

CSR data fetching is otherwise the application's responsibility (React Query, Suspense, `useEffect`, etc.). The `subscribeLeave` listener is cheap when no flag is set — a `WeakMap.get` + `Map.get` early-return.

## 8. Revalidation with `invalidate(router, "data")`

CSR revalidation after a mutation or Server Action is the explicit
channel the plugin opens through a single `subscribeLeave` listener.
Mark the `"data"` namespace stale, then any next navigation (including
a same-route reload) re-runs the loader for the **destination** route
and overwrites `state.context.data` *before* `TRANSITION_SUCCESS`
fires — so subscribers see the fresh payload:

```typescript
import { invalidate } from "@real-router/ssr-data-plugin";

// Fire-and-forget — stale until any next navigation.
invalidate(router, "data");

// Explicit await — pair with a same-route reload.
invalidate(router, "data");

// Options sit at slot 4 — slot 3 is the query channel, so a three-argument
// spelling puts `{ reload: true }` in `search`: the reload never happens and
// the URL is rebuilt without the page's own query.
const current = router.getState();

if (current) {
  await router.navigate(
    current.name,
    current.params,
    current.search,
    { reload: true },
  );
}
```

The flag is **preserved** until a navigation that carries the refresh
commits. A navigation that lands on a route without an entry, a
`client-only` route, a mode-only entry, one refused or cancelled — before
or after its loader ran — or whose loader rejects all leave the flag set
for the next attempt, and so does an `invalidate()` made once the
loader started, while it runs or after it ran.

> **A rejecting loader rejects the navigation.** The refresh loader runs
> in the awaited `LEAVE_APPROVE` phase with no `try/catch` around it, so
> its rejection rejects the `navigate()` that would have succeeded
> without `invalidate()`. The flag stays set, so every following
> navigation to a route with a loader runs the loader again and fails
> again until the loader recovers: stale data turns into "cannot
> navigate". Catch the `navigate()` rejection, or make the loader
> infallible (catch, and answer the previous payload). Catching does not
> silence the router's logger: core logs `[router] Unexpected navigation error`
> for a `navigate()` rejection it does not expect, whether or not the
> caller catches it.

Idempotent — multiple `invalidate()` calls
between refreshes collapse to a single re-run. Survives `cloneRouter()`
boundaries — each clone has its own flags (the registry is
`WeakMap<Router, Map<string, number>>`).

Surgical for multi-namespace routes — only `"data"` re-runs. Nothing is
cached across states: `state.context` is rebuilt empty for every
navigation, so `state.context.rsc` is absent unless
[`@real-router/rsc-server-plugin`](./rsc-server-plugin)'s own
`invalidate()` was also called on the same transition.

The Home page of the React example [`ssr-mixed`](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-mixed)
has a Refresh button that calls `invalidate(router, "data")` and then
the same-route reload above.

### 8a. Cancellation-aware loaders

The `subscribeLeave` revalidation handler passes the navigation's
`AbortController.signal` as the second loader argument so loaders can
abort their in-flight work (fetch, DB query, downstream API) when a
newer navigation supersedes:

```typescript
const loaders: DataLoaderFactoryMap = {
  "users.profile": () => async ({ params }, ctx) => {
    // Real-world: thread signal into fetch so the network layer cancels
    // when the navigation is superseded by a newer click.
    const response = await fetch(`/api/user/${params.id}`, {
      signal: ctx?.signal,
    });

    return response.json();
  },
};
```

The `start` interceptor calls the loader **without** a context — SSR
boot path apps that need a request-scoped signal use the
`cloneRouter(base, { abortSignal })` + `getDep("abortSignal")` pattern
plus [`withTimeout({ upstreamSignal })`](#9-typed-loader-errors-and-withtimeout).

**Robust loaders check `signal.aborted` upfront** — a signal aborted
before `addEventListener("abort", …)` does NOT auto-fire the listener.
The `home` loader in `src/router/loaders.ts` of the React example
[`ssr-mixed`](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-mixed)
handles both cases, a signal aborted before the loader starts and one
aborted during it.
Non-breaking via TypeScript contravariance — a loader that declares only
the first parameter, `({ params }) => …`, compiles and works unchanged; it
just doesn't observe cancellation.

## 9. Typed loader errors and `withTimeout`

The plugin is HTTP-agnostic — it only awaits the loader and writes the
result to `state.context.data`. To bridge loader failures to HTTP
semantics (404, 30x, 504), throw typed errors from the loader and let
your handler catch them. The error classes and `withTimeout` live in
[`@real-router/ssr-utils`](./ssr-utils#loader-errors-and-withtimeoutroutename-ms-loader-options);
this package's `/errors` subpath re-exports them, and so does
`@real-router/rsc-server-plugin/errors`, so RSC apps don't need this
package's dependency just to throw `LoaderNotFound`:

```typescript
import {
  LoaderNotFound,
  LoaderRedirect,
  LoaderTimeout,
  withTimeout,
} from "@real-router/ssr-data-plugin/errors";
import type * as express from "express";

const loaders: DataLoaderFactoryMap = {
  "users.profile": (_router, getDep) => ({ params }) => {
    const upstreamSignal = (
      getDep as unknown as (k: string) => AbortSignal | undefined
)("abortSignal");

    return withTimeout(
      "users.profile",
      250,
      async ({ signal }) => {
        const user = await fetchUser(params.id, { signal });
        if (!user) throw new LoaderNotFound(`user:${params.id}`);
        return { user };
      },
      { upstreamSignal },
);
  },
  "users.legacy": () => ({ params }) => {
    throw new LoaderRedirect(`/users/${params.id}`, 301);
  },
};

// In the handler:
export async function handler(
  url: string,
  req: express.Request,
  res: express.Response,
) {
  try {
    const state = await router.start(url);
    return renderHtml(state);
  } catch (error) {
    if (req.signal.aborted) return; // a closed request: neither a page nor an error
    // `error` is `unknown`; each class's literal `code` narrows the union
    const failure = error as LoaderNotFound | LoaderRedirect | LoaderTimeout;

    if (failure?.code === "LOADER_NOT_FOUND") return res.status(404).send("Not Found");
    if (failure?.code === "LOADER_REDIRECT") return res.redirect(failure.status, failure.target);
    if (failure?.code === "LOADER_TIMEOUT") return res.status(504).send("Timeout");
    throw error;
  }
}
```

The `code` field is the discriminator. `instanceof` holds as well, for an
error from another copy of `@real-router/ssr-utils` and from its other
build, ESM or CJS.

`withTimeout` races the loader against a deadline and passes it an
`AbortSignal` that aborts on the deadline. `options.upstreamSignal` joins it
via `AbortSignal.any` (Node 20.3+) — typically the request-scoped signal
threaded through `cloneRouter(base, { abortSignal })`.

A missed deadline does not have to fail the request: instead of answering
504, the loader can catch `LoaderTimeout` and return what arrived.
[Render what arrived instead of answering 504](./ssr-utils#render-what-arrived-instead-of-answering-504)
shows how.

## 10. Post-hydration loader skip

When the application uses `hydrateRouter()` from `@real-router/ssr-utils`,
the parsed server-serialized state is deposited on an internal scratchpad
while the `start()` it triggers runs. The plugin reads this scratchpad and
**reuses the server-resolved value** if `state.context.data` is already
present for the state being committed — skipping the redundant client-side
loader call on first paint:

```typescript
// Server: state.context.data populated by the loader, serialized into HTML
const html = `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`;

// Client: hydrateRouter feeds the scratchpad, plugin sees it and skips re-load
await hydrateRouter(router, window.__SSR_STATE__);
// loader was NOT called — state.context.data === server's value
```

When the address shows another state than the server's,
[`completeHydration()`](./ssr-utils#routercompletehydration) moves the
router there after the first render, with the payload deposited again. The
plugin answers that navigation from the payload when the payload names its
route and params, gives each query key the route declares — and each key
named like one of its path parameters — the same value, and carries `data`;
otherwise the loader runs with the navigation's signal, and its failure
keeps the server's page and rejects `completeHydration()`. A key the route does not declare, such as `utm`,
decides nothing. Any other `start()` runs the loader
again; any other client navigation runs it only after
`invalidate(router, "data")` marks the data stale. Composes with per-route
mode: `"client-only"` skips the loader regardless of scratchpad contents
(mode wins).

The mode marker is written before the plugin reads the scratchpad, so
`getSsrDataMode(state)` answers the route's mode on the hydrated first
paint too, although the loader did not run. `rsc-server-plugin` does the
same for `state.context.ssrRscMode`.

### The payload must describe the state it hydrates

`hydrateRouter` starts the router at `payload.path` and takes from the
payload each key the state that path matches lacks, so the payload's own
`name`, `params` and `search` must agree with that state. Each value compares as [`areStatesEqual`](./areStatesEqual#comparison-logic)
compares it: `9` agrees with `"9"`, and an object a codec decodes agrees by
its key. A payload that names another state is not this state's answer, and
the loader runs instead, as it does for a payload with no `context`, while
`start()` waits for it. The plugin says so first: one `warn` on the router's
logger, under the `ssr-data-plugin` context, names the route and why. A
payload for another route, or for none, gets that reason alone; otherwise the
line lists each that applies — `params` or `search` that disagree, no
`context`, no `data` in it. The router's [`logger` options](./RouterOptions#logger)
decide where it goes. Its argument carries the payload's and the committed
state's `name`, `params` and `search`, so a value the serializer changed shows
as one. The usual `serializeRouterState(state)` round trip satisfies this by
construction for a scalar, an array of them and a plain object of JSON values.
JSON drops a key whose value is `undefined`, so a loader that answers
`undefined` ships no `data`: answer `null` for "nothing", and the client
reuses it.

> **Contract, because no check can enforce it.** The comparison catches a
> payload that gives itself away. It cannot catch one whose envelope is
> self-consistent while its `data` was built for a different state — a server
> that caches payloads by route name, or an app that rewrites `path`/`params`
> from the live URL and reuses cached data. **Build the payload for the state
> you hydrate.**

> **An object value whose type the serializer changes agrees only under a
> serializer pair that revives it.** JSON gives a codec's `Date` back as its
> ISO string, and an object never equals a string, so the client runs the
> loader again. Pass a pair that keeps the type: `serialize` on
> `serializeRouterState` and the matching `deserialize` on `hydrateRouter`,
> such as `devalue.stringify` and `devalue.parse`. An object core has no key
> for, such as a `Set`, never agrees, whatever carries the payload: core
> compares it by identity, and the client decodes its own.

## 11. Data Storage

Data is stored directly on the state object at `state.context.data`:

- **Written by**: `claim.write(state, data)` inside the `start` interceptor, and inside the leave listener on the navigation that refreshes the data after `invalidate(router, "data")` (see [§8](#8-revalidation-with-invalidaterouter-data))
- **Value**: Whatever the loader returned
- **Cleanup**: Automatic — when the `State` object is garbage-collected, the data goes with it
- **No caching**: Outside `hydrateRouter`, every `start()` that commits calls the route's loader afresh, unless the route's mode is `"client-only"`; each client navigation that commits builds a new `state.context`, so `state.context.data` never carries over from one state to the next

```typescript
const state = await router.start(url);
state.context.data; // loader result
router.getState()?.context.data; // same data via current state
// undefined if no loader matched, the router has no state, or a client
// navigation that ran no loader has committed since
```

## 12. Error Handling

| Scenario | Behavior |
| ---------------------- | ---------------------------------------------------------------------------- |
| Loader throws (on `start()`) | Error propagates through `start()` promise — caller's `try/catch` handles it. The loader runs *after* the state commits and `TRANSITION_SUCCESS` fires, so the rejection does **not** un-start the router: the committed state stands and `isActive()` stays `true`. If the router is stopped while the loader runs — `createRequestScope` stops it when the request closes — `start()` rejects with `CANCELLED` instead and the router is stopped ([`start()`](start#edge-cases)). On SSR the per-request router is discarded; on the client it stays consistent with the observed success. |
| Guard blocks `start()` | `next()` rejects before commit — loader never runs, and the router runs without a page. A guard that redirects instead: `start()` resolves with the page it leads to, and that page's loader runs |
| No matching loader | `state.context.data` is `undefined` |
| Router disposed | `teardown` runs automatically: removes the `start` interceptor and the leave listener, releases the four context claims |

## 13. Teardown

```typescript
const unsubscribe = router.usePlugin(ssrDataPluginFactory(loaders));

// Manual cleanup
unsubscribe(); // removes the start interceptor and the leave listener + releases "data" / "ssrDataMode" / "ssrDataDeferred" / "ssrDataDeferredKeys" namespace claims

// Or automatic via dispose
router.dispose(); // triggers teardown for all plugins
```

After teardown:

- The `start` interceptor is removed
- The `subscribeLeave` revalidation listener is removed
- All four context namespace claims are released (`"data"`, `"ssrDataMode"`, `"ssrDataDeferred"`, `"ssrDataDeferredKeys"`)
- Existing `state.context.*` values remain on their state objects until garbage-collected

## 14. `defer({ critical, deferred })` — critical + streamed split

Loaders may return `defer({ critical, deferred })` to declare a critical bundle (resolved before the shell renders) plus a record of deferred promises (streamed through inline `<script>__rrDefer__("key", "json")</script>` settle scripts emitted by `injectDeferredScripts`).

```typescript
import { defer } from "@real-router/ssr-data-plugin";
import { LoaderNotFound } from "@real-router/ssr-data-plugin/errors";

export const loaders: DataLoaderFactoryMap = {
  "products.detail": () => ({ params }) => {
    const product = getProduct(params.id as string);
    if (!product) throw new LoaderNotFound(`product:${params.id}`);

    return defer({
      critical: { product },
      deferred: {
        reviews: fetchReviews(params.id as string),
        related: fetchRelated(params.id as string),
      },
    });
  },
};
```

The plugin writes:

| Namespace | Server-side value | Client-side value (post-hydration) |
|---|---|---|
| `state.context.data` | `critical` (existing contract — no consumer change) | same — hydrated from `__SSR_STATE__` |
| `state.context.ssrDataDeferred` | live promises from the loader | registry-backed promises that resolve as inline settle scripts land |
| `state.context.ssrDataDeferredKeys` | declared key list | same — read from `__SSR_STATE__` and used to reconstruct the deferred map |

`defer()` refuses `__proto__`, `constructor` and `prototype` as deferred keys with a `TypeError` (`` `deferred.<key>` is reserved ``): the client rebuilds the map from these names.

`defer()` takes one shallow snapshot of the deferred map, checks it and freezes that snapshot into the payload. The caller's own map stays mutable, and a key added to it afterwards does not reach the payload. Each value is adopted by core's `adoptThenable` and given a rejection handler, so a promise that rejects before `injectDeferredScripts` reads it raises no `unhandledRejection`.

On the client, the registry's promise for each key has a rejection handler from where it is created, so a `__rrDeferError__` script that lands before a component reads the key, or for a key no component reads, raises no `unhandledrejection`. A component that reads the key still gets the error.

### Server pipeline

```typescript
import {
  getDeferBootstrapScript,
  injectDeferredScripts,
} from "@real-router/ssr-data-plugin/server";

const reactStream = await renderToReadableStream(<RouterProvider router={router}><App /></RouterProvider>);
const deferred =
  (state.context as { ssrDataDeferred?: Record<string, Promise<unknown>> })
.ssrDataDeferred ?? {};

// Wrap the framework stream — settle scripts are interleaved in resolution order.
const stream = injectDeferredScripts(reactStream, deferred, {
  bootstrap: false, // emit bootstrap separately for cleaner React hydration
});

// Embed bootstrap once in <head>:
const deferBootstrap = `<script>${getDeferBootstrapScript()}</script>`;
```

`injectDeferredScripts` returns a new `ReadableStream<Uint8Array>` that forwards every byte of the input HTML stream and interleaves settle scripts as each promise resolves. The combined stream stays open until **both** the HTML stream is exhausted AND every deferred promise has settled. Consumer cancellation propagates upstream. Each deferred value is adopted by core's `adoptThenable`, so a duck-typed thenable settles as a promise does; a `then` that throws, on its read or on its call, becomes an error settle script (`__rrDeferError__`) instead of crashing the stream, and so does a promise whose `constructor` getter throws.

### Wire format and serialization

- **Settle script shape**: `<script>__rrDefer__("key","json")</script>` (or `__rrDeferError__` for rejections — payload `{ name, message }`).
- **Bootstrap**: `getDeferBootstrapScript()` returns ~600 bytes of ES5 that installs `__rrDeferRegistry__` (a `Map<string, { promise, resolve, reject }>`) and the two settle functions on `globalThis`. Idempotent — re-installing is a no-op.
- **XSS hardening**: `escapeForScript` encodes `<`, `>`, `&`, U+2028, U+2029 as `\uXXXX` escapes inside the JS string literal. The same escape works for both the `key` (parsed as a JS literal) and the `value` (parsed as a JS literal containing JSON, then `JSON.parse`-ed). `</script>` substrings in payloads are neutralised.
- **Custom serializer (`serialize`)**: pass `{ serialize: devalue.stringify }` to `injectDeferredScripts` for non-JSON payloads (Date / Map / Set / RegExp / BigInt). The output must remain a JSON string the client `JSON.parse`-s. Default is `JSON.stringify`. The `Serializer` type alias is exported from `@real-router/ssr-data-plugin/server` for app-side typing of wrappers.
- **Custom error serializer (`serializeError`)**: pass `{ serializeError: (e) => JSON.stringify({ name, message, code: e.code }) }` to enrich the wire-format error shape — the result lands inside `__rrDeferError__("key", json)` and is reconstructed on the client as a fresh `Error` with `{ name, message }`. Default is `JSON.stringify({ name, message })`. A throwing `serializeError` is wrapped by a last-resort panic fallback (`{"name":"Error","message":"deferred error"}`) so a buggy serializer can never crash the stream.
- **Bootstrap suppression (`bootstrap: false`)**: by default `injectDeferredScripts` prepends `<script>${getDeferBootstrapScript()}</script>` to the stream. When set to `false`, the bootstrap is omitted — the application is responsible for emitting it separately (typically in `<head>`, *before* the streamed body, so React hydration sees a pristine `#root`). Pair with `getDeferBootstrapScript()` directly.

### Adapter consumers

Adapter `/ssr` subpaths expose the consumer surface:

| Adapter | API | Idiom |
|---|---|---|
| `@real-router/react/ssr` | `useDeferred(key)` + `<Await name>` + `<Streamed>` | `use(promise)` (React 19) |
| `@real-router/preact/ssr` | same | thenable-throw + `.status`/`.value`/`.reason` tagging; on Preact 11 also `use(promise)` from `preact/compat` |
| `@real-router/solid/ssr` | `useDeferred(key)` returns `Accessor<Promise<T>>` + `<Await>` + `<Streamed>` | `createResource` + native `<Suspense>` |
| `@real-router/vue/ssr` | `useDeferred(key)` returns `Promise<T>` + `<Await>` + `<Streamed>` | `defineComponent` + `async setup()` + native `<Suspense>` |
| `@real-router/svelte/ssr` | `useDeferred(key)` returns `Promise<T>` + `<Await>` + `<Streamed>` `.svelte` components | native `{#await}` |
| `@real-router/angular/ssr` | `injectDeferred<T>(key)` returns `Signal<T \| undefined>` | signals + `effect()`; no `<Await>`/`<Streamed>` (Angular asymmetric — different control flow) |

All six adapters consume the same `state.context.ssrDataDeferred[key]` shape — one server-side `defer()` + `injectDeferredScripts` flow drives every framework. See [Streaming SSR](./Streaming-SSR) for the React end-to-end walkthrough.

### When NOT to use `defer()`

Some adapters' streaming examples deliberately stay on framework-native primitives:

- **Solid**: `createResource` already serializes resolved values via `$df()` splice scripts — adding `__rrDefer__` settle scripts on top conflicts with Solid's own splice protocol. Use `createResource` directly.
- **Vue**: `<Suspense>` is chunked-blocking in SSR — settle scripts inside body chunks trip the hydration walker. Use `async setup()` with per-component fetchers.
- **Svelte**: no progressive HTTP-flush in Svelte 5 stable — `{#await}` already covers the same RSC-like deferred-data UX with no settle-script overhead.
- **Angular**: native `@defer` blocks + incremental hydration (on by default under `provideClientHydration()` since Angular 22) cover chunk-level lazy hydration with first-class triggers (viewport / hover / interaction / idle / timer / predicate). `injectDeferred()` is exposed for cross-adapter parity but most Angular apps lean on `@defer`.

The `defer()` API is opt-in. Adapters expose `<Await>` / `useDeferred` for cross-framework consistency; pick the framework-native pattern when it covers the use case more cleanly.

## 15. Composition with `@real-router/rsc-server-plugin`

`@real-router/ssr-data-plugin` and `@real-router/rsc-server-plugin` share the **same factory pattern** (claim-based namespaces + `start()` interceptor + `subscribeLeave` revalidation listener) and are designed to run **side-by-side** on the same router. Their namespaces are distinct, so neither interferes with the other:

| Plugin | `state.context.*` | Payload type |
| ---------------------------------------- | --------------------- | ---------------------------- |
| `ssr-data-plugin` | `data` | plain JSON / `unknown` |
| `rsc-server-plugin` | `rsc` | `ReactNode` / RSC payload |

```typescript
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { rscServerPluginFactory } from "@real-router/rsc-server-plugin";

router.usePlugin(
  ssrDataPluginFactory({
    "users.profile": () => async ({ params }) => ({
      preferences: await prefs.get(params.id),
    }),
  }),
  rscServerPluginFactory({
    "users.profile": () => async ({ params }) => {
      const user = await db.users.findById(params.id);
      return <UserProfile user={user} />;
    },
  }),
);

const state = await router.start("/users/42");

state.context.data; // JSON — hydrate via window.__SSR_STATE__
state.context.rsc; // ReactNode — render Flight stream separately

const ssrJson = serializeRouterState(state, { excludeContext: ["rsc"] });
const flight = renderToReadableStream(state.context.rsc); // bundler's renderer
```

Each plugin owns its own claims — `data` / `ssrDataMode` / `ssrDataDeferred` / `ssrDataDeferredKeys` for `ssr-data-plugin`, `rsc` / `ssrRscMode` for `rsc-server-plugin` — so:

- `invalidate(router, "data")` re-runs only `ssr-data-plugin`'s loader; that navigation's `state.context.rsc` stays absent unless `invalidate(router, "rsc")` was also called, because `state.context` is rebuilt empty for every navigation.
- Teardown of one plugin doesn't touch the other's claims — independent unsubscribe lifecycle.
- During hydration each plugin checks the payload against its own namespace and warns under its own context, so a client that registers both gets one line per plugin for a payload neither uses.
- Composition is verified by `rsc-server-plugin`'s property tests (invariants 14-15) and the `composition-with-ssr-data.test.ts` functional anchor in `rsc-server-plugin`, which runs both plugins on one router.

See [@real-router/rsc-server-plugin](./rsc-server-plugin) for the RSC payload side, and [RSC Integration](./RSC-Integration) for the React-side hydration pattern.

## See Also

- [Streaming SSR](./Streaming-SSR) — React end-to-end walkthrough using `defer()` + `<Await>` + `injectDeferredScripts`
- [SSR Hydration](./SSR-Hydration) — `serializeRouterState` + `hydrateRouter` for transporting `state.context.data` to the client
- [Plugin Architecture](./plugin-architecture) — How plugins integrate with the router
- [extendRouter](./extendRouter) — How plugins extend the router instance
- [cloneRouter](./clone) — SSR per-request router cloning
- [start](./start) — Router start method (intercepted by this plugin)
- [@real-router/browser-plugin](./browser-plugin) — Client-side URL sync plugin
- [@real-router/persistent-params-plugin](./persistent-params-plugin) — Another interceptor-based plugin
