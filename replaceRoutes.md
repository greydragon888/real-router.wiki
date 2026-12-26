# getRoutesApi().replace

## 1. Overview

- **What it does**: Atomically replaces all routes in the router. Combines `clear + add` into a single operation with one tree rebuild, state preservation, and selective guard cleanup.
- **When to use**:
  - Hot Module Replacement (HMR) — Webpack or Vite
  - Feature flags / A/B testing — switching route sets by user role
  - Multi-tenant SPA — replacing routes when tenant changes
  - Runtime route replacement without losing state or external guards

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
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

Route structure is the same as [`add()`](addRoute#route-structure) — `name`, `path`, `children`, `canActivate`, `canDeactivate`, `forwardTo`, `defaultParams` (path channel), `defaultSearch` (query channel), `decodeParams`, `encodeParams`.

**No `parent` option** — `replace()` always replaces the entire root-level route set.

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **Route store**: Route tree, definitions, matcher, config are completely replaced
- **State** (revalidated against the new tree, then **subscribers are notified**; hybrid guard check):
  - **Survivor** — if the URL still maps to the **same route name**, the state is kept and re-committed, carrying its plugin `context` and route-meta; guards are **not** re-run (the user was already legitimately here — parity with `update()`). ⚠ Your code cannot move that URL's owner during the revalidation — the window refuses route-CRUD, see the window note below
  - **Route-identity change** — if the URL now maps to a **different** route (an ownership reshuffle, or a newly-added `forwardTo`), that route's **activation** guards are consulted: committed on pass, routed to `UNKNOWN_ROUTE` on a block (or an async guard that can't be evaluated synchronously) — a guarded route is **never silently activated**. A guard that tries to remove the route on its way out is refused with `REENTRANT_TREE_MUTATION` — see the window note below. ⚠ `canDeactivate` on the route you are leaving is **not** consulted on any revalidation arm: a tree swap is something your app did, not a departure the user chose, and there is no "stay" to offer — the old route may be gone or may now live at another path. **Check for unsaved work before calling `replace()`**, not in a guard
  - **`UNKNOWN_ROUTE`** if the URL stopped belonging to the state being committed — the route absent from the new tree, or the consulted activation guard blocking — surfaced as not-found (`getState()` becomes `UNKNOWN_ROUTE`, **not** `undefined`) and `TRANSITION_SUCCESS` fires, so adapters re-render
  - The revalidation `TRANSITION_SUCCESS` carries a distinguishable `revalidate: true` opt so a plugin's `onTransitionSuccess` can tell it apart from a real navigation — on every arm, a landing on `UNKNOWN_ROUTE` included
- **Lifecycle handlers**:
  - **Definition guards** (from route `canActivate`/`canDeactivate`) — cleared and re-registered from new routes
  - **External guards** (added via `addActivateGuard()`/`addDeactivateGuard()`) — **preserved** in behavior, not just the store: for a name that also held a definition guard, the compiled slot is re-derived from the surviving external guard. The re-derivation READS that guard's already-compiled form rather than re-running its factory, so *that step* runs none of your code. ⚠ `replace()` as a whole does run your code before it commits — see the window note below
  - A malformed new batch (a guard factory that throws on compile) aborts `replace()` with **both** the tree AND the old definition guards intact
- **Tree rebuilds**: Exactly **1** (not 2 like `clear() + add()`)
- **Plugin events**: Does not trigger `onStop`/`onStart`, but the state revalidation **does** emit `TRANSITION_SUCCESS` (so `onTransitionSuccess` fires)

### Comparison with `clear() + add()`

| Aspect | `clear()` + `add()` | `replace()` |
| ------------------------- | ---------------------------- | ------------------------- |
| Allowed on a running router | **No** (throws `NOT_STOPPED`) | Yes |
| Tree rebuilds | 2 | 1 |
| State preservation | Lost | Preserved if route exists |
| Subscribers notified | No | Yes (`TRANSITION_SUCCESS`, `revalidate: true`) |
| External guards | Lost | Preserved |
| Intermediate empty tree | Yes | No |
| Plugin `onStop`/`onStart` | Yes | No |

Since this is not merely a preference: `clear()` refuses while a state is committed, so `replace()` is **the** way to swap the tree on a running router. `clear()` stays the teardown primitive (before `start()`, after `stop()`), and it is still the only one that drops **external** guards.

## 6. Possible Errors

| Condition | Error | Message |
| ------------------ | ------------- | ------------------------------------------------------- |
| Router disposed | `RouterError` | `DISPOSED` |
| Route not object | `TypeError` | `[router] route must be a non-array object` — **bare core too** |
| Name not string | `TypeError` | `[router.addRoute] Route name must be a string, got {type}` — **bare core too** |
| Path not string | `TypeError` | `[router.addRoute] Route path must be a string, got {type}` |
| Whitespace in path | `Error` | `[router.addRoute] whitespace not allowed` |
| Duplicate in batch | `Error` | `[router.addRoute] Duplicate route "{name}" in batch` |
| An [absolute (`~`) path](./Route#absolute-paths) leaves out a `:param` bound above it | `Error` | `[router] Path "{path}" of route "{name}" drops ':{param}' (bound by "{pathAbove}"): the route's URL would read back without the value. Repeat ':{param}' in the path, or declare the route where nothing above it binds ':{param}'.` — **bare core too** |
| Circular `forwardTo` in the batch | `Error` | `[router] Circular forwardTo: {chain}` — **bare core too** |
| `forwardTo` chain longer than the cap | `Error` | `[router] forwardTo chain exceeds maximum depth ({max}): {chain}` — **bare core too** |
| `forwardTo` target the batch does not declare | `Error` | `[router] forwardTo target "{target}" does not exist for route "{name}"` — **bare core too**; the plugin heads it `[router.addRoute]` |
| `forwardTo` target needs a param the source lacks | `Error` | `[router.addRoute] forwardTo target "{target}" requires params [{params}] that are not available in source route "{name}"` |
| The current URL cannot be read under the new routes | the error itself | What the route's `decodeParams`, `encodeParams` or `forwardTo` threw, or the refusal of a state that does not print — **bare core too**, and after the swap: see [State Revalidation](#state-revalidation) |

> **The plugin judges the batch as the whole new table.** `replace()` discards the current routes, so a route the batch declares again is not a duplicate — the HMR recipes below hand `replace()` the edited routes module, which declares most of the current names and paths again, and it passes. A `forwardTo` target has to be a route the batch itself declares: a route only the replaced table holds is gone after the swap. Its route checks give the batch the verdict they give the same batch on `add()` to an empty router with the same root path.

> **Without `@real-router/validation-plugin`, most rows above are NOT thrown.** Core always throws `DISPOSED`, `[router] route must be a non-array object`, **`Duplicate in batch`** (a core guard — `replace([{ name: "x" }, { name: "x" }])` throws `[router.addRoute] Duplicate route "x" in batch` instead of letting the later route silently shadow the earlier one), **reserved `@@` names** and **in-batch duplicate paths** (`[router.addRoute] Path "/x" is already defined`, for the same path string twice among siblings; another spelling of one URL, such as `/x` beside `/x/`, is refused by the matcher with `[router] Duplicate route path: …`), an absolute (`~`) path that leaves out a `:param` bound above it, the core `forwardTo` errors (a truthy value that is neither a string nor a function, a target the batch does not declare, a circular chain, async callback, chain-depth, invalid path constraint), and a truthy `decodeParams` / `encodeParams` that is not a function (`[router] Route "x" decodeParams must be a function`). The reserved-name + dup-path checks have bare-core parity with `add`, and so does the **name type** check — a non-string `name` is refused bare-core with the plugin's own message. Only the remaining path/shape **type**-validations still require the plugin. Register `validationPlugin()` (typically `__DEV__`-gated) for those checks.

### Blocking (error log + no-op)

| Condition | Action |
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

| Method | When to use |
| --------------------------------------- | ------------------------------------------------ |
| [`getRoutesApi().add`](addRoute) | Add routes without removing existing ones |
| [`getRoutesApi().remove`](removeRoute) | Remove a specific route |
| [`getRoutesApi().clear`](clearRoutes) | Remove all routes (clears external guards too) |
| [`getRoutesApi().update`](updateRoute) | Update a single route's configuration |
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

> **Revalidation notifies subscribers.** The revalidated state is committed and `TRANSITION_SUCCESS` is emitted, so `router.subscribe` / `useSyncExternalStore` adapters re-render. When the active route is dropped, `replace` commits the not-found state itself rather than calling `navigateToNotFound()` — `getState()` becomes `UNKNOWN_ROUTE` (not `undefined`), the departing route's `canDeactivate` is not asked (see below), and the event still fires. This is the one structural mutation that emits a transition event; `clear()` stays a silent reset (it has no next state to render), and `onTransitionSuccess` fires for a `replace()` revalidation.

> **A `replace()` from a `TRANSITION_SUCCESS` listener is announced after that dispatch.** A plugin's `onTransitionSuccess`, a `TRANSITION_SUCCESS` listener or a `router.subscribe` listener that calls `replace()` commits the revalidated state at once. Once that dispatch returns, before `navigate()` settles, the router announces the revalidated state: every listener, the caller included, receives it after the navigation's state. A revalidation equal by value to the state announced before it is not announced, so a listener that applies the same table on every announcement stops once the state no longer changes. Nothing more is announced once a listener stops the router or the error sink throws, and a listener that changes the state on every announcement is cut off after 100 deferred announcements in one dispatch, with an error logged. A listener of that announcement may call `replace()` again; it may not navigate.
>
> **The revalidation window refuses route-CRUD and navigation.** `replace()` runs your code between matching the URL and committing the result: the codecs that match calls (`decodeParams`, then `encodeParams`), your `subscribeChanges` handlers, and — on a route-identity change — the activation guards it consults. All of it runs while the router still holds a state it has not revalidated, so both are refused there:
>
> | from the window | refused with |
> | --- | --- |
> | `add` · `remove` · `update` · `clear` · `replace` · `setRootPath` | `REENTRANT_TREE_MUTATION` |
> | `navigate` and the rest of the navigate family, and `start()` after `stop()` | `REENTRANT_NAVIGATION` |
>
> Both throw **synchronously**, and both messages name the remedy —
> `queueMicrotask(() => routes.replace(...))`, `queueMicrotask(() => router.navigate(...))`.
>
> ⚠ **A codec is not isolated**, so a refusal you do not catch leaves through `replace()` itself rather than being reported beside it. That is the intended loud outcome; catch it only if you have something better to do than let it surface.
>
> ⚠ **The same holds for any error the match ends in**: `replace()` throws it when a codec throws on the current URL, or when the state the new routes make of that URL does not print (see [matchPath](./matchPath#path-normalization)). The new routes are in place by then, the router keeps the state it had, and no `TRANSITION_SUCCESS` fires. A `decodeParams` that throws [`noMatch()`](./noMatch) causes no error: the URL goes to a catch-all route or to `UNKNOWN_ROUTE`.
>
> ⚠ The rule is about the PHASE, not about what the mutation touches. Removing an unrelated route from the window is refused too — the window does not ask whether your mutation would have corrupted the state, because deciding that is what it exists to avoid.
>
> **The state revalidated is the one the router holds when the window opens**, not the one it held when `replace()` was called. A guard factory of the new batch runs before the window, and a navigation it starts — out of contract for a factory — is revalidated rather than reverted.
>
> **Guards are consulted on a route-identity change.** Revalidation is a hybrid: if the URL still maps to the **same** route it survives untouched (keeping its plugin `context` — and route-meta); if the URL now maps to a **different** route (a reshuffle, or a newly-added `forwardTo`), that route's activation guards are asked synchronously and without a `signal`, as [canNavigateTo](./canNavigateTo) asks: a block lands on `UNKNOWN_ROUTE` rather than silently activating a guarded route, and so does a promise, which the revalidation cannot wait for. No arm asks the departing route's `canDeactivate`, as a `navigateToNotFound()` call does: the swap is your code's act, not a departure the user chose. So a `role`-switching `replace()` cannot land a user on a `canActivate`-blocked route by URL ownership alone. The revalidation emit carries `opts.revalidate === true` for plugins that special-case it.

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
import type { GuardFnFactory } from "@real-router/core";

export const adminGuard: GuardFnFactory = () => (toState) => isAdmin();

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
// RouterError: DISPOSED
```

### Edge Cases

- **Empty array `[]`**: Clears all routes; if the router was navigated, the active route surfaces as `UNKNOWN_ROUTE` (not-found) and `TRANSITION_SUCCESS` fires. Preserves external guards
- **Single route (not array)**: Wraps in array, works as expected
- **Unstarted router**: Works — no active state to revalidate, so `getState()` stays `undefined` (no event)
- **Stopped router**: Works — no state revalidation (state is already `undefined`)
- **Disposed router**: Throws `RouterError` with `DISPOSED` code
- **During navigation**: Logged no-op — `logger.error` on the channel `"router.replace"`: `Cannot replace routes while navigation is in progress. Wait for navigation to complete.` — not silent
- **Nested routes**: Fully supported via `children`
- **Validation**: Requires [@real-router/validation-plugin](./validation-plugin). External guards are preserved regardless of validation mode

### Guarantees

- Validation of the new routes happens BEFORE any changes (atomicity)
- On error, router state is not changed. An error of the revalidation leaves the new routes in place
- Exactly one tree rebuild per call
- State is preserved if current route exists in new set
- External guards are never lost
- Definition guards are fully replaced
- No intermediate empty-tree state
- No plugin `onStop`/`onStart` events
- Blocked during active navigation (error log + no-op)
