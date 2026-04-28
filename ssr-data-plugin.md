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
unsubscribe(); // removes start interceptor + releases "data" context claim

// Or automatic via dispose
router.dispose(); // triggers teardown for all plugins
```

After teardown:

- The `start` interceptor is removed
- The `"data"` context namespace claim is released (available for reclaiming)
- Existing `state.context.data` values remain on their state objects until garbage-collected

## See Also

- [SSR Hydration](./SSR-Hydration) — `serializeRouterState` + `hydrateRouter` for transporting `state.context.data` to the client
- [Plugin Architecture](./plugin-architecture) — How plugins integrate with the router
- [extendRouter](./extendRouter) — How plugins extend the router instance
- [cloneRouter](./clone) — SSR per-request router cloning
- [start](./start) — Router start method (intercepted by this plugin)
- [@real-router/browser-plugin](./browser-plugin) — Client-side URL sync plugin
- [@real-router/persistent-params-plugin](./persistent-params-plugin) — Another interceptor-based plugin
