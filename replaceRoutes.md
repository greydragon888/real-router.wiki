# getRoutesApi().replace

## 1. Overview

- **What it does**: Atomically replaces all routes in the router. Combines `clear + add` into a single operation with one tree rebuild, state preservation, and selective guard cleanup.
- **When to use**:
  - Hot Module Replacement (HMR) — Webpack or Vite
  - Feature flags / A/B testing — switching route sets by user role
  - Multi-tenant SPA — replacing routes when tenant changes
  - Runtime route replacement without losing state or external guards

## 2. Signature

```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

routesApi.replace(routes: Route<Dependencies> | Route<Dependencies>[]): void
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Replace all routes
routesApi.replace([
  { name: "home", path: "/" },
  { name: "dashboard", path: "/dashboard" },
]);

// Replace with a single route
routesApi.replace({ name: "maintenance", path: "/" });

// Replace with empty array (clears routes, preserves external guards)
routesApi.replace([]);
```

## 3. Parameters

### `routes` (required)

- **Type**: `Route<Dependencies> | Route<Dependencies>[]`
- **Purpose**: New route set that completely replaces all existing routes
- **Allowed values**: Plain object(s) with required `name` and `path`

Route structure is the same as [`add()`](addRoute#route-structure) — `name`, `path`, `children`, `canActivate`, `canDeactivate`, `forwardTo`, `defaultParams`, `decodeParams`, `encodeParams`.

**No `parent` option** — `replace()` always replaces the entire root-level route set.

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **Route store**: Route tree, definitions, matcher, config are completely replaced
- **State** (revalidated against the new tree, then **subscribers are notified** — #950):
  - **Preserved + re-emitted** if current route still matches (`matchPath(currentPath)` revalidates) — the revalidated state is committed and `TRANSITION_SUCCESS` fires
  - **`UNKNOWN_ROUTE`** if current route was removed — surfaced as not-found (`getState()` becomes `UNKNOWN_ROUTE`, **not** `undefined`) and `TRANSITION_SUCCESS` fires, so adapters re-render
- **Lifecycle handlers**:
  - **Definition guards** (from route `canActivate`/`canDeactivate`) — cleared and re-registered from new routes
  - **External guards** (added via `addActivateGuard()`/`addDeactivateGuard()`) — **preserved**
- **Tree rebuilds**: Exactly **1** (not 2 like `clear() + add()`)
- **Plugin events**: Does not trigger `onStop`/`onStart`, but the state revalidation **does** emit `TRANSITION_SUCCESS` (so `onTransitionSuccess` fires) — #950

### Comparison with `clear() + add()`

| Aspect                    | `clear()` + `add()` | `replace()`               |
| ------------------------- | ------------------- | ------------------------- |
| Tree rebuilds             | 2                   | 1                         |
| State preservation        | Lost                | Preserved if route exists |
| External guards           | Lost                | Preserved                 |
| Intermediate empty tree   | Yes                 | No                        |
| Plugin `onStop`/`onStart` | Yes                 | No                        |

## 6. Possible Errors

| Condition          | Error         | Message                                                 |
| ------------------ | ------------- | ------------------------------------------------------- |
| Router disposed    | `RouterError` | `ROUTER_DISPOSED`                                       |
| Route not object   | `TypeError`   | `[router.addRoute] Route must be an object, got {type}` |
| Name not string    | `TypeError`   | `[router.addRoute] Route name must be a string`         |
| Path not string    | `TypeError`   | `[router.addRoute] path must be a string`               |
| Whitespace in path | `Error`       | `[router.addRoute] whitespace not allowed`              |
| Duplicate in batch | `Error`       | `[router.addRoute] Duplicate route "{name}" in batch`   |

> **Without `@real-router/validation-plugin`, most rows above are NOT thrown.** Core always throws `ROUTER_DISPOSED`, `route must be a non-array object`, **`Duplicate in batch`** (a core guard since #968 — `replace([{ name: "x" }, { name: "x" }])` throws `[router.addRoute] Duplicate route "x" in batch` instead of letting the later route silently shadow the earlier one), **reserved `@@` names** (#954) and **in-batch duplicate paths** (#955 — `[router.addRoute] Path "/x" is already defined`, the silent-shadow case where a later route's path hides an earlier one), and the core `forwardTo` errors (`Circular forwardTo`, async callback, chain-depth, invalid path constraint). The reserved-name + dup-path checks reached bare-core parity with `add` in #1047. Only the name/path **type**-validations still require the plugin. Register `validationPlugin()` (typically `__DEV__`-gated) for those checks.

### Blocking (error log + no-op)

| Condition              | Action                                                          |
| ---------------------- | --------------------------------------------------------------- |
| Navigation in progress | `console.error()`, operation blocked, returns without replacing |

### Atomicity

The new set is built into temporary structures first (build-then-swap); if any route fails a check — including core-level ones like a circular `forwardTo`, which throw **even without** the validation-plugin — the swap never happens and the old tree is unchanged:

```typescript
routesApi.replace([
  { name: "a", path: "/a", forwardTo: "b" },
  { name: "b", path: "/b", forwardTo: "a" }, // circular forwardTo!
]);
// Error thrown (core-level) — old routes still intact
```

## 7. Related Methods

| Method                                  | When to use                                      |
| --------------------------------------- | ------------------------------------------------ |
| [`getRoutesApi().add`](addRoute)        | Add routes without removing existing ones        |
| [`getRoutesApi().remove`](removeRoute)  | Remove a specific route                          |
| [`getRoutesApi().clear`](clearRoutes)   | Remove all routes (clears external guards too)   |
| [`getRoutesApi().update`](updateRoute)  | Update a single route's configuration            |
| [`getLifecycleApi()`](addActivateGuard) | Add external guards (preserved across `replace`) |

## 8. Behavior

### State Revalidation

After replacing routes, the current state is revalidated using `matchPath(currentPath)`:

```typescript
await router.start("/users/123");

// Route exists in new set — state revalidated via matchPath
routesApi.replace([
  {
    name: "users",
    path: "/users",
    children: [{ name: "profile", path: "/:id" }],
  },
  { name: "settings", path: "/settings" },
]);
router.getState()?.name; // "users.profile" — preserved (TRANSITION_SUCCESS emitted)

// Route removed — surfaced as not-found
routesApi.replace([{ name: "settings", path: "/settings" }]);
router.getState()?.name; // UNKNOWN_ROUTE — "users.profile" no longer matches
```

> **Revalidation notifies subscribers (#950).** The revalidated state is committed and `TRANSITION_SUCCESS` is emitted, so `router.subscribe` / `useSyncExternalStore` adapters re-render. When the active route is dropped, `replace` routes through `navigateToNotFound` — `getState()` becomes `UNKNOWN_ROUTE` (not `undefined`) and the event still fires. This is the one structural mutation that emits a transition event; `clear()` stays a silent reset (it has no next state to render), and `onTransitionSuccess` fires for a `replace()` revalidation.

### Guard Origin Tracking

`replace()` distinguishes between **definition guards** (from route config `canActivate`/`canDeactivate`) and **external guards** (added via `getLifecycleApi()`):

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi, getLifecycleApi } from "@real-router/core/api";

const router = createRouter([
  { name: "admin", path: "/admin", canActivate: roleGuard }, // definition guard
]);
const routesApi = getRoutesApi(router);
const lifecycle = getLifecycleApi(router);

// External guard
lifecycle.addActivateGuard("admin", () => (toState) => isAuthenticated());

// After replace — definition guard re-registered, external guard preserved
routesApi.replace([
  { name: "admin", path: "/admin", canActivate: newRoleGuard },
]);
// Both newRoleGuard (definition) and isAuthenticated (external) are active
```

### HMR — Webpack

```typescript
// router.ts
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";
import routes from "./routes";

export const router = createRouter(routes);

if (module.hot) {
  module.hot.accept("./routes", () => {
    const updatedRoutes = require("./routes").default;
    getRoutesApi(router).replace(updatedRoutes);
  });
}
```

### HMR — Vite

```typescript
// router.ts
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";
import routes from "./routes";

export const router = createRouter(routes);

if (import.meta.hot) {
  import.meta.hot.accept("./routes", (newModule) => {
    if (newModule) {
      getRoutesApi(router).replace(newModule.default);
    }
  });
}
```

### HMR — Guards

**Definition guards** (from `canActivate` in route config) are re-registered automatically on `replace()`.

**External guards** (added via `addActivateGuard`) are preserved on `replace()`. A separate HMR callback is needed only if the guard logic itself changed:

```typescript
// guards.ts — external guards
export const adminGuard = () => (toState) => isAdmin();

// HMR for external guards — only needed if guard logic changed
if (import.meta.hot) {
  import.meta.hot.accept("./guards", (newModule) => {
    if (newModule) {
      const lifecycle = getLifecycleApi(router);
      // addActivateGuard overwrites existing (with warning)
      lifecycle.addActivateGuard("admin", newModule.adminGuard);
    }
  });
}
```

### HMR — React

```tsx
// App.tsx
import { RouterProvider } from "@real-router/react";
import { router } from "./router";

// ErrorBoundary recommended for graceful recovery during HMR
function App() {
  return (
    <ErrorBoundary fallback={<Loading />}>
      <RouterProvider router={router}>
        <Routes />
      </RouterProvider>
    </ErrorBoundary>
  );
}
```

### Router Lifecycle States

```typescript
// Works on unstarted router
const router = createRouter([]);
routesApi.replace([{ name: "home", path: "/" }]);

// Works on stopped router
router.stop();
routesApi.replace([{ name: "home", path: "/" }]);

// Throws on disposed router
router.dispose();
routesApi.replace([{ name: "home", path: "/" }]);
// RouterError: ROUTER_DISPOSED
```

### Edge Cases

- **Empty array `[]`**: Clears all routes; if the router was navigated, the active route surfaces as `UNKNOWN_ROUTE` (not-found) and `TRANSITION_SUCCESS` fires (#950). Preserves external guards
- **Single route (not array)**: Wraps in array, works as expected
- **Unstarted router**: Works — no active state to revalidate, so `getState()` stays `undefined` (no event)
- **Stopped router**: Works — no state revalidation (state is already `undefined`)
- **Disposed router**: Throws `RouterError` with `ROUTER_DISPOSED` code
- **During navigation**: Logged no-op (`logger.error`) — not silent
- **Nested routes**: Fully supported via `children`
- **Validation**: Requires [@real-router/validation-plugin](./validation-plugin). External guards are preserved regardless of validation mode

### Guarantees

- Validation happens BEFORE any changes (atomicity)
- On error, router state is not changed
- Exactly one tree rebuild per call
- State is preserved if current route exists in new set
- External guards are never lost
- Definition guards are fully replaced
- No intermediate empty-tree state
- No plugin `onStop`/`onStart` events
- Blocked during active navigation (error log + no-op)
