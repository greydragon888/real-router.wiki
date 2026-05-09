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
  "users.profile": () => async (params) => fetchUser(params.id),
  "users.list": () => async () => fetchUsers(),
};

// Per-request SSR
const router = cloneRouter(baseRouter, deps);
router.usePlugin(ssrDataPluginFactory(loaders));
const state = await router.start(url);
const data = state.context.data; // loaded data (written by the plugin)
```

## 3. Configuration

The plugin accepts a single parameter `loaders` of type `DataLoaderFactoryMap`. Each value is a factory function `(router, getDependency) => loaderFn` that receives the router instance and a DI getter:

```typescript
type DataLoaderFn = (params: Params) => Promise<unknown>;
type DataLoaderFnFactory = (router: Router, getDependency: GetDependency) => DataLoaderFn;
type DataLoaderFactoryMap = Record<string, DataLoaderFnFactory>;
```

Keys are **route names** (e.g., `"users.profile"`), not paths. Each loader receives the route's `params` and returns a `Promise` with any data.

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
  "users.profile": () => async (params) => ({
    user: await fetchUser(params.id),
  }),
  dashboard: () => async () => ({
    stats: await fetchStats(),
  }),
});

// With DI access
ssrDataPluginFactory({
  "users.profile": (_router, getDep) => async (params) => {
    const db = getDep("db");
    return db.query("SELECT * FROM users WHERE id = ?", params.id);
  },
});
```

### Validation

Factory-time validation throws `TypeError` if:

| Input                           | Error                                     |
| ------------------------------- | ----------------------------------------- |
| `null`, `undefined`, non-object | `loaders must be a non-null object`       |
| Value is not a function         | `loader for route "X" must be a function` |

No runtime validation — loaders are trusted after factory-time check.

Plugin-registration-time validation (during `usePlugin()`) throws `TypeError` if:

| Input                           | Error                                     |
| ------------------------------- | ----------------------------------------- |
| Factory returns non-function    | `factory for route "X" must return a function` |

## 4. Lifecycle Hooks

| Hook                  | Implemented | Description                                              |
| --------------------- | ----------- | -------------------------------------------------------- |
| `onStart`             | ❌          |                                                          |
| `onStop`              | ❌          |                                                          |
| `onTransitionStart`   | ❌          |                                                          |
| `onTransitionSuccess` | ❌          |                                                          |
| `onTransitionError`   | ❌          |                                                          |
| `onTransitionCancel`  | ❌          |                                                          |
| `teardown`            | ✅          | Removes `start` interceptor and releases context claim   |

The plugin uses an interceptor instead of lifecycle hooks for data loading. This ensures data is available **before** the `start()` promise resolves.

## 5. Router Interaction

### Interception Mechanism

| Interception                  | What It Does                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `addInterceptor("start", fn)` | After `start()` resolves a state, calls matching loader and writes to `state.context.data` |

### State Context: `state.context.data`

The plugin writes loader results to `state.context.data` via the claim-based API (`claimContextNamespace("data")`). No router extension is needed -- data is directly on the state object.

Module augmentation:

```typescript
declare module "@real-router/types" {
  interface StateContext {
    data?: unknown;
  }
}
```

### Data Flow

```
router.start(url)
    │
    ▼
  start interceptor
    │
    ├── state = await next(path)
    │     └── core resolves route (guards → state change)
    │
    ├── loader = compiledLoaders.get(state.name)
    │     ├── found: data = await loader(state.params)
    │     │          claim.write(state, data) → state.context.data = data
    │     └── not found: skip
    │
    └── return state  →  start() promise resolves
                          │
                          ▼
                     state.context.data  (available on the returned state)
```

**Timing note:** Because the write happens inside a `start` interceptor (not in `onTransitionSuccess`), the data is available on the state returned by `router.start()` but is **not** visible in `subscribe()` callbacks for that navigation. This is the correct behavior for SSR -- you read data from the state directly, not from a subscription.

## 6. SSR Usage Pattern

### Full SSR Flow

```typescript
import { renderToString } from "react-dom/server";
import { createRouter, UNKNOWN_ROUTE } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { serializeRouterState } from "@real-router/core/utils";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { RouterProvider } from "@real-router/react";

// Created once at module load
const baseRouter = createRouter(routes, {
  defaultRoute: "home",
  allowNotFound: true,
});

// Per-request handler
export async function render(url, deps) {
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

    // XSS-safe serialization for client hydration (#563).
    // serializeRouterState strips state.transition (per-navigation meta) but
    // keeps state.context.data so the client sees server-loaded data without
    // a re-fetch. On the client, hydrateRouter(router, window.__SSR_STATE__)
    // commits via router.start(state.path).
    const serialized = `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`;

    return { html, serialized, statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200 };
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

## 7. SSR-Only Design

This plugin intentionally does **not** intercept `navigate()`:

| Method       | Intercepted | Reason                                                                         |
| ------------ | ----------- | ------------------------------------------------------------------------------ |
| `start()`    | ✅          | SSR entry point — data needed before `renderToString()`                        |
| `navigate()` | ❌          | CSR hot path — data loading after state change is useless without subscription |

Client-side data fetching is the application's responsibility (React Query, Suspense, `useEffect`, etc.).

## 8. Data Storage

Data is stored directly on the state object at `state.context.data`:

- **Written by**: `claim.write(state, data)` inside the `start` interceptor
- **Value**: Whatever the loader returned
- **Cleanup**: Automatic — when the `State` object is garbage-collected, the data goes with it
- **No caching**: Every `start()` triggers a fresh loader call

```typescript
const state = await router.start(url);
state.context.data;               // loader result
router.getState()?.context.data;  // same data via current state
// undefined if no loader matched or router has no state
```

## 9. Error Handling

| Scenario               | Behavior                                                                     |
| ---------------------- | ---------------------------------------------------------------------------- |
| Loader throws          | Error propagates through `start()` promise — caller's `try/catch` handles it |
| Guard blocks `start()` | `next()` rejects — loader never runs                                         |
| No matching loader     | `state.context.data` is `undefined`                                          |
| Router disposed        | `teardown` runs automatically, removes interceptor and releases claim        |

## 10. Teardown

```typescript
const unsubscribe = router.usePlugin(ssrDataPluginFactory(loaders));

// Manual cleanup
unsubscribe(); // removes start interceptor + releases "data" / "ssrDataMode" / "ssrDataDeferred" / "ssrDataDeferredKeys" namespace claims

// Or automatic via dispose
router.dispose(); // triggers teardown for all plugins
```

After teardown:

- The `start` interceptor is removed
- The `subscribeLeave` revalidation listener is removed
- All four context namespace claims are released (`"data"`, `"ssrDataMode"`, `"ssrDataDeferred"`, `"ssrDataDeferredKeys"`)
- Existing `state.context.*` values remain on their state objects until garbage-collected

## 11. `defer({ critical, deferred })` — critical + streamed split

Loaders may return `defer({ critical, deferred })` to declare a critical bundle (resolved before the shell renders) plus a record of deferred promises (streamed through inline `<script>__rrDefer__("key", "json")</script>` settle scripts emitted by `injectDeferredScripts`).

```typescript
import { defer } from "@real-router/ssr-data-plugin";
import { LoaderNotFound } from "@real-router/ssr-data-plugin/errors";

export const loaders: DataLoaderFactoryMap = {
  "products.detail": () => (params) => {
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

### Server pipeline

```typescript
import {
  getDeferBootstrapScript,
  injectDeferredScripts,
} from "@real-router/ssr-data-plugin/server";

const reactStream = await renderToReadableStream(<App />);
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

`injectDeferredScripts` returns a new `ReadableStream<Uint8Array>` that forwards every byte of the input HTML stream and interleaves settle scripts as each promise resolves. The combined stream stays open until **both** the HTML stream is exhausted AND every deferred promise has settled. Consumer cancellation propagates upstream. `Promise.resolve(thenable)` adopts duck-typed thenables safely; synchronous `.then` throws are converted to error settle scripts (`__rrDeferError__`) instead of crashing the stream.

### Wire format and serialization

- **Settle script shape**: `<script>__rrDefer__("key","json")</script>` (or `__rrDeferError__` for rejections — payload `{ name, message }`).
- **Bootstrap**: `getDeferBootstrapScript()` returns ~600 bytes of ES5 that installs `__rrDeferRegistry__` (a `Map<string, { promise, resolve, reject }>`) and the two settle functions on `globalThis`. Idempotent — re-installing is a no-op.
- **XSS hardening**: `escapeForScript` encodes `<`, `>`, `&`, U+2028, U+2029 as `\uXXXX` escapes inside the JS string literal. The same escape works for both the `key` (parsed as a JS literal) and the `value` (parsed as a JS literal containing JSON, then `JSON.parse`-ed). `</script>` substrings in payloads are neutralised.
- **Custom serializer**: pass `{ serialize: devalue.stringify }` to `injectDeferredScripts` for non-JSON payloads (Date / Map / Set / RegExp / BigInt). The output must remain a JSON string the client `JSON.parse`-s.

### Adapter consumers

Adapter `/ssr` subpaths expose the consumer surface:

| Adapter | API | Idiom |
|---|---|---|
| `@real-router/react/ssr` | `useDeferred(key)` + `<Await name>` + `<Streamed>` | `use(promise)` (React 19) |
| `@real-router/preact/ssr` | same | thenable-throw + `.status`/`.value`/`.reason` tagging (Preact has no native `use(promise)`) |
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
- **Angular**: native `@defer` blocks + `withIncrementalHydration()` cover chunk-level lazy hydration with first-class triggers (viewport / hover / interaction / idle / timer / predicate). `injectDeferred()` is exposed for cross-adapter parity but most Angular apps lean on `@defer`.

The `defer()` API is opt-in. Adapters expose `<Await>` / `useDeferred` for cross-framework consistency; pick the framework-native pattern when it covers the use case more cleanly.

## See Also

- [Streaming SSR](./Streaming-SSR) — React end-to-end walkthrough using `defer()` + `<Await>` + `injectDeferredScripts`
- [SSR Hydration](./SSR-Hydration) — `serializeRouterState` + `hydrateRouter` for transporting `state.context.data` to the client
- [Plugin Architecture](./plugin-architecture) — How plugins integrate with the router
- [extendRouter](./extendRouter) — How plugins extend the router instance
- [cloneRouter](./clone) — SSR per-request router cloning
- [start](./start) — Router start method (intercepted by this plugin)
- [@real-router/browser-plugin](./browser-plugin) — Client-side URL sync plugin
- [@real-router/persistent-params-plugin](./persistent-params-plugin) — Another interceptor-based plugin
