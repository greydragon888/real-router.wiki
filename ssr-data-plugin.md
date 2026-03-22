# @real-router/ssr-data-plugin

## 1. Overview

- **Name**: SSR Data Plugin
- **Package**: `@real-router/ssr-data-plugin`
- **Purpose**: Per-route data loading during server-side rendering. Intercepts `start()` to call a matching loader after route resolution, making data available via `router.getRouteData()` before `renderToString()`.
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

const loaders = {
  "users.profile": async (params) => fetchUser(params.id),
  "users.list": async () => fetchUsers(),
};

// Per-request SSR
const router = cloneRouter(baseRouter, deps);
router.usePlugin(ssrDataPluginFactory(loaders));
const state = await router.start(url);
const data = router.getRouteData(); // loaded data
```

## 3. Configuration

The plugin accepts a single parameter `loaders` of type `DataLoaderMap`:

```typescript
type DataLoaderFn = (params: Params) => Promise<unknown>;
type DataLoaderMap = Record<string, DataLoaderFn>;
```

Keys are **route names** (e.g., `"users.profile"`), not paths. Each loader receives the route's `params` and returns a `Promise` with any data.

### Examples

```typescript
// Minimal — empty loaders (plugin does nothing)
ssrDataPluginFactory({});

// Single route
ssrDataPluginFactory({
  home: async () => ({ featured: await fetchFeatured() }),
});

// Multiple routes with params
ssrDataPluginFactory({
  "users.list": async () => ({ users: await fetchUsers() }),
  "users.profile": async (params) => ({
    user: await fetchUser(params.id),
  }),
  dashboard: async (params) => ({
    stats: await fetchStats(),
  }),
});
```

### Validation

Factory-time validation throws `TypeError` if:

| Input                           | Error                                     |
| ------------------------------- | ----------------------------------------- |
| `null`, `undefined`, non-object | `loaders must be a non-null object`       |
| Value is not a function         | `loader for route "X" must be a function` |

No runtime validation — loaders are trusted after factory-time check.

## 4. Lifecycle Hooks

| Hook                  | Implemented | Description                                              |
| --------------------- | ----------- | -------------------------------------------------------- |
| `onStart`             | ❌          |                                                          |
| `onStop`              | ❌          |                                                          |
| `onTransitionStart`   | ❌          |                                                          |
| `onTransitionSuccess` | ❌          |                                                          |
| `onTransitionError`   | ❌          |                                                          |
| `onTransitionCancel`  | ❌          |                                                          |
| `teardown`            | ✅          | Removes `start` interceptor and `getRouteData` extension |

The plugin uses an interceptor instead of lifecycle hooks for data loading. This ensures data is available **before** the `start()` promise resolves.

## 5. Router Interaction

### Interception Mechanism

| Interception                  | What It Does                                                              |
| ----------------------------- | ------------------------------------------------------------------------- |
| `addInterceptor("start", fn)` | After `start()` resolves a state, calls matching loader and stores result |

### Router Extension

| Method         | Signature                    | Description                                    |
| -------------- | ---------------------------- | ---------------------------------------------- |
| `getRouteData` | `(state?: State) => unknown` | Returns loaded data for current or given state |

Added via [`extendRouter()`](./extendRouter). TypeScript types provided via `declare module` augmentation.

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
    ├── loader = loaders[state.name]
    │     ├── found: data = await loader(state.params)
    │     │          dataStore.set(state, data)
    │     └── not found: skip
    │
    └── return state  →  start() promise resolves
                          │
                          ▼
                     router.getRouteData()
                          │
                          └── dataStore.get(router.getState()) ?? null
```

## 6. SSR Usage Pattern

### Full SSR Flow

```typescript
import { renderToString } from "react-dom/server";
import { createRouter } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { serializeState } from "@real-router/core/utils";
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
    const data = router.getRouteData();

    const html = renderToString(
      <RouterProvider router={router}>
        <App />
      </RouterProvider>
    );

    // XSS-safe serialization for client hydration
    const serialized = `<script>window.__SSR_DATA__=${serializeState({ data })}</script>`;

    return { html, serialized, statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200 };
  } finally {
    router.dispose();
  }
}
```

### Key Points

- **`cloneRouter` per request** — isolates state between concurrent requests
- **Plugin registered after clone** — each request gets its own interceptor and data store
- **`router.dispose()` in `finally`** — guarantees cleanup regardless of errors
- **Data before render** — `getRouteData()` called before `renderToString()`

## 7. SSR-Only Design

This plugin intentionally does **not** intercept `navigate()`:

| Method       | Intercepted | Reason                                                                         |
| ------------ | ----------- | ------------------------------------------------------------------------------ |
| `start()`    | ✅          | SSR entry point — data needed before `renderToString()`                        |
| `navigate()` | ❌          | CSR hot path — data loading after state change is useless without subscription |

Client-side data fetching is the application's responsibility (React Query, Suspense, `useEffect`, etc.).

## 8. Data Storage

Data is stored in a `WeakMap<State, unknown>`:

- **Key**: The frozen `State` object returned by `start()`
- **Value**: Whatever the loader returned
- **Cleanup**: Automatic — when `State` is no longer referenced, its data is garbage-collected
- **No caching**: Every `start()` triggers a fresh loader call

```typescript
router.getRouteData(); // data for router.getState()
router.getRouteData(state); // data for specific State object
router.getRouteData(); // null — if no loader matched
router.getRouteData(); // null — if router has no state
```

## 9. Error Handling

| Scenario               | Behavior                                                                     |
| ---------------------- | ---------------------------------------------------------------------------- |
| Loader throws          | Error propagates through `start()` promise — caller's `try/catch` handles it |
| Guard blocks `start()` | `next()` rejects — loader never runs                                         |
| No matching loader     | `getRouteData()` returns `null`                                              |
| Router disposed        | `teardown` runs automatically, removes interceptor and extension             |

## 10. Teardown

```typescript
const unsubscribe = router.usePlugin(ssrDataPluginFactory(loaders));

// Manual cleanup
unsubscribe(); // removes start interceptor + getRouteData extension

// Or automatic via dispose
router.dispose(); // triggers teardown for all plugins
```

After teardown:

- `router.getRouteData` is removed from the router instance
- The `start` interceptor is removed
- `WeakMap` entries are eligible for garbage collection

## See Also

- [Plugin Architecture](./plugin-architecture) — How plugins integrate with the router
- [extendRouter](./extendRouter) — How plugins extend the router instance
- [cloneRouter](./clone) — SSR per-request router cloning
- [start](./start) — Router start method (intercepted by this plugin)
- [@real-router/browser-plugin](./browser-plugin) — Client-side URL sync plugin
- [@real-router/persistent-params-plugin](./persistent-params-plugin) — Another interceptor-based plugin
