# Breaking Changes

## Overview

This document lists all breaking changes between router5 and Real Router, organized by severity and package.

## Severity Levels

| Level        | Description                                        |
| ------------ | -------------------------------------------------- |
| **CRITICAL** | Code will definitely break, requires immediate fix |
| **HIGH**     | Code will likely break in common scenarios         |
| **MEDIUM**   | Code may break in some cases                       |
| **LOW**      | Backward compatible, but needs attention           |

---

## Core Router (@real-router/core)

### CRITICAL: Export Type Changed

All packages now use named exports instead of default exports.

```typescript
// ❌ Old
import createRouter from "router5";

// ✅ New
import { createRouter } from "@real-router/core";
```

### HIGH: subscribe() Object Observer Removed

Object observers with `next`/`error` methods are no longer supported.

```typescript
// ❌ Old - No longer works
router.subscribe({
  next: (state) => { ... },
  error: (err) => { ... }
});

// ✅ New - Function callback only
router.subscribe((state) => { ... });

// ✅ Or use @real-router/rx for RxJS
import { from } from "rxjs";
import { observable } from "@real-router/rx";
from(observable(router)).subscribe({ next, error });
```

### HIGH: Symbol.observable Removed from Core

`router[Symbol.observable]()` has been removed from `@real-router/core` and moved to the `@real-router/rx` package.

```typescript
// ❌ Old
import { from } from "rxjs";
const stream = from(router); // Used router[Symbol.observable]()

// ✅ New
import { from } from "rxjs";
import { observable } from "@real-router/rx";
const stream = from(observable(router));

// ✅ Or use state$() directly (recommended)
import { state$ } from "@real-router/rx";
state$(router).subscribe(({ route }) => console.log(route.name));
```

See [@real-router/rx](rx-package) for full documentation.

### HIGH: State Types Changed

`route` and `previousRoute` now use `undefined` instead of `null`.

| Property        | Old Type        | New Type             |
| --------------- | --------------- | -------------------- |
| `route`         | `State`         | `State \| undefined` |
| `previousRoute` | `State \| null` | `State \| undefined` |

```typescript
// ❌ Old
if (previousRoute !== null) { ... }

// ✅ New
if (previousRoute !== undefined) { ... }
// Or simply
if (previousRoute) { ... }
```

### CRITICAL: Promise-Based Navigation API (RFC-8)

All navigation methods now return `Promise<State>` instead of using callbacks. `DoneFn` and `CancelFn` types have been removed.

```typescript
// ❌ Old
router.navigate("users", { id: "123" }, {}, (err, state) => {
  if (err) console.error(err);
  else console.log(state.name);
});
const cancel = router.navigate("route");
cancel();

// ✅ New
try {
  const state = await router.navigate("users", { id: "123" });
  console.log(state.name);
} catch (err) {
  console.error(err);
}
// Cancellation: start a new navigation (previous one is cancelled automatically)
router.navigate("other-route");
```

### CRITICAL: start() Returns Promise<State> Instead of Router

`router.start()` now returns `Promise<State>` instead of `Router`. Chaining after `start()` no longer works. The `State` parameter has also been removed — only `string` path is accepted.

```typescript
// ❌ Old
router.start("/users", (err, state) => { ... });
router.start({ name: "users", params: {}, path: "/users" });

// ✅ New
const state = await router.start("/users");
```

### HIGH: start() Requires Path Argument

`path` is now a required parameter in core. Core is platform-agnostic — the caller always provides the path. `@real-router/browser-plugin` overrides `start(path?)` via module augmentation to make path optional.

```typescript
// ❌ Old — start without arguments
router.start(); // No longer works in core

// ✅ New — always provide path in core
await router.start("/users");

// ✅ With browser-plugin — path is optional
await router.start(); // Plugin injects browser URL
```

### CRITICAL: ActivationFn Simplified — No done Callback

Guards no longer receive a `done` callback. Return values directly instead.

```typescript
// ❌ Old
router.canActivate("admin", () => (toState, fromState, done) => {
  if (isAuthed()) done();
  else done(new Error("Not authenticated"));
});

// ✅ New
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard("admin", () => (toState, fromState) => {
  return isAuthed(); // true = allow, false = block
});
```

### MEDIUM: NavigationOptions Index Signature Removed

The index signature (`[key: string]: ...`) has been removed from `NavigationOptions`. Only known fields (`replace`, `reload`, `force`, `forceDeactivate`, `redirected`, `signal`) are accepted.

```typescript
// ❌ Old — custom options via index signature
router.navigate("route", {}, { trackEvent: true, source: "sidebar" });

// ✅ New — only known fields are accepted at the TypeScript level
router.navigate("route", {}, { replace: true, signal: controller.signal });
```

This is enforced at the TypeScript level only. The runtime guard (`isNavigationOptions`) still allows extra keys for backward compatibility with plugins (e.g., `browser-plugin` passes `{ source: "popstate" }`).

### HIGH: CancelFn and router.cancel() Removed

Both the `CancelFn` return value from `navigate()` and the `router.cancel()` method have been removed. Cancellation now happens implicitly through concurrent navigation, or explicitly via `stop()` / `dispose()`.

```typescript
// ❌ Old — CancelFn
const cancel = router.navigate("route");
cancel();

// ❌ Old — router.cancel()
router.cancel();

// ✅ New — concurrent navigation (previous is cancelled automatically)
router.navigate("slow-route");
router.navigate("other-route"); // cancels "slow-route"

// ✅ New — cancel via AbortController
const controller = new AbortController();
router.navigate("slow-route", {}, { signal: controller.signal });
controller.abort(); // cancels this specific navigation

// ✅ New — stop/dispose
router.stop(); // cancels active transition, router can be restarted
router.dispose(); // cancels active transition, router is permanently terminated
```

### MEDIUM: addRoute() Extracted to Standalone API

`router.addRoute()` has been removed from the Router instance. Use the standalone `getRoutesApi()` function instead.

```typescript
// ❌ Old - chaining worked
router.addRoute(route1).addRoute(route2);

// ✅ New - use standalone API
import { getRoutesApi } from "@real-router/core/api";

const routes = getRoutesApi(router);
routes.add(route1);
routes.add(route2);
```

### MEDIUM: addEventListener Extracted to Standalone API

`router.addEventListener()` has been removed from the Router instance. Use `getPluginApi()` instead. Adding the same listener twice still throws an error.

```typescript
// ❌ Old
router.addEventListener("TRANSITION_SUCCESS", handler);
router.addEventListener("TRANSITION_SUCCESS", handler); // duplicates threw

// ✅ New
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
pluginApi.addEventListener("TRANSITION_SUCCESS", handler);
```

### HIGH: setOption() Removed — Options Immutable

`setOption()` has been removed. Options are now immutable after `createRouter()`.

```typescript
// ❌ Old
const router = createRouter(routes);
router.setOption("caseSensitive", true);
router.setOption("trailingSlash", "never");
router.start();

// ✅ New
const router = createRouter(routes, {
  caseSensitive: true,
  trailingSlash: "never",
});
router.start();
```

Related removals: `lock()`, `unlock()`, `isLocked()` lifecycle methods are also removed (no longer needed with immutable options).

### HIGH: Validation Model Changed

The `noValidate` option has been **removed** from `RouterOptions`. Validation is now opt-in via `@real-router/validation-plugin`.

**Before:**

```typescript
const router = createRouter(routes, { noValidate: true });
```

**After:**

```typescript
import { validationPlugin } from "@real-router/validation-plugin";

const router = createRouter(routes);
router.usePlugin(validationPlugin()); // opt in for development
```

**Migration:** Remove `noValidate` from your router options. For runtime validation in development, install and register `@real-router/validation-plugin` before `router.start()`.

### LOW: Listener Storage Changed

Internal change from Array to Set-based storage. Only affects code that relied on listener ordering or Array-specific behavior.

### HIGH: getNavigator Extracted to Standalone Function

`router.getNavigator()` method has been removed. Use the standalone `getNavigator(router)` function instead.

```typescript
// Before
const navigator = router.getNavigator();

// After
import { getNavigator } from "@real-router/core";
const navigator = getNavigator(router);
```

**Key behavior change**: The standalone function returns a new instance on each call (no caching). In React, wrap in `useMemo`:

```typescript
const navigator = useMemo(() => getNavigator(router), [router]);
```

**Automated migration:**

```bash
npx jscodeshift -t packages/core/codemods/get-navigator-standalone.ts \
  --extensions=ts,tsx src/
```

### HIGH: Guard Registration Extracted to Standalone API

`canActivate()` and `canDeactivate()` have been removed from the Router instance. Guard registration is now via `getLifecycleApi()`. The methods are also renamed for clearer intent (registering a guard, not checking a condition).

```typescript
// ❌ Old
router.canActivate("admin", () => () => { ... });
router.canDeactivate("form", () => () => { ... });

// ✅ New
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard("admin", () => () => { ... });
lifecycle.addDeactivateGuard("form", () => () => { ... });
```

**Guard removal:**

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.removeActivateGuard("admin");
lifecycle.removeDeactivateGuard("form");
```

**Synchronous accessibility check (still on Router instance):**

```typescript
// Check if navigation is allowed without performing it
const allowed = router.canNavigateTo("admin.dashboard");
```

The `Navigator` interface now has 5 methods (added `canNavigateTo`).

**Automated migration:**

```bash
scripts/codemods/rename-guard-methods.sh src/
```

### HIGH: skipTransition Option Removed

The `skipTransition` navigation option has been removed. Use `buildNavigationState()` instead for stateless dry-run state building.

```typescript
// ❌ Old
router.navigate("route", params, { skipTransition: true }, (err, state) => {
  console.log(state);
});

// ✅ New
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
const state = pluginApi.buildNavigationState("route", params);
console.log(state);
```

Key differences:

| Aspect       | `skipTransition`              | `buildNavigationState` |
| ------------ | ----------------------------- | ---------------------- |
| API style    | Callback                      | Synchronous return     |
| Guards       | Skipped but code path complex | Not involved at all    |
| Return type  | `State` via callback          | `State \| undefined`   |
| Side effects | Minimal but non-zero          | Zero                   |

See [buildNavigationState](buildNavigationState) for full documentation.

### MEDIUM: isStarted() Renamed to isActive()

```typescript
// ❌ Old
if (router.isStarted()) { ... }

// ✅ New
if (router.isActive()) { ... }
```

### HIGH: Middleware Removed

The middleware system (`useMiddleware()`, `clearMiddleware()`, `MiddlewareFn`) has been removed entirely. Use guards for blocking navigation logic, or plugins for observation.

```typescript
// ❌ Old — middleware
router.useMiddleware((router) => (toState, fromState, done) => {
  if (isAllowed(toState)) done();
  else done(new Error("Blocked"));
});

// ✅ New — use guards for blocking logic
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard("routeName", () => (toState, fromState) => {
  return isAllowed(toState); // true = allow, false = block
});

// ✅ New — use plugins for observation
router.usePlugin((router) => ({
  onTransitionSuccess(toState, fromState) { ... },
  onTransitionError(toState, fromState, err) { ... },
}));
```

### MEDIUM: Legacy Methods Removed

The following methods have been removed from the Router instance:

| Removed Method            | Replacement                                                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addEventListener()`      | `getPluginApi(router).addEventListener()`                                                                                                                  |
| `removeEventListener()`   | Use unsubscribe function from `addEventListener()`                                                                                                         |
| `addRoute()`              | `getRoutesApi(router).add()`                                                                                                                               |
| `removeRoute()`           | `getRoutesApi(router).remove()`                                                                                                                            |
| `clearRoutes()`           | `getRoutesApi(router).clear()`                                                                                                                             |
| `hasRoute()`              | `getRoutesApi(router).has()`                                                                                                                               |
| `getRoute()`              | `getRoutesApi(router).get()`                                                                                                                               |
| `getDependency()`         | `getDependenciesApi(router).get()`                                                                                                                         |
| `setDependency()`         | `getDependenciesApi(router).set()`                                                                                                                         |
| `setDependencies()`       | `getDependenciesApi(router).setAll()`                                                                                                                      |
| `getDependencies()`       | `getDependenciesApi(router).getAll()`                                                                                                                      |
| `hasDependency()`         | `getDependenciesApi(router).has()`                                                                                                                         |
| `removeDependency()`      | `getDependenciesApi(router).remove()`                                                                                                                      |
| `resetDependencies()`     | `getDependenciesApi(router).reset()`                                                                                                                       |
| `canActivate()`           | `getLifecycleApi(router).addActivateGuard()`                                                                                                               |
| `canDeactivate()`         | `getLifecycleApi(router).addDeactivateGuard()`                                                                                                             |
| `clearCanActivate()`      | `getLifecycleApi(router).removeActivateGuard()`                                                                                                            |
| `clearCanDeactivate()`    | `getLifecycleApi(router).removeDeactivateGuard()`                                                                                                          |
| `addActivateGuard()`      | `getLifecycleApi(router).addActivateGuard()`                                                                                                               |
| `addDeactivateGuard()`    | `getLifecycleApi(router).addDeactivateGuard()`                                                                                                             |
| `removeActivateGuard()`   | `getLifecycleApi(router).removeActivateGuard()`                                                                                                            |
| `removeDeactivateGuard()` | `getLifecycleApi(router).removeDeactivateGuard()`                                                                                                          |
| `useMiddleware()`         | Removed. Use guards or plugins                                                                                                                             |
| `clearMiddleware()`       | Removed. Use guards or plugins                                                                                                                             |
| `forward()`               | Use `forwardTo` in route config or `updateRoute()`                                                                                                         |
| `isNavigating()`          | Track via plugins/events                                                                                                                                   |
| `makeNotFoundState()`     | `navigateToNotFound()` — synchronous method that sets UNKNOWN_ROUTE state with proper transition metadata. See [navigateToNotFound](./navigateToNotFound). |
| `areStatesDescendants()`  | `state2.name.startsWith(state1.name + ".")`                                                                                                                |
| `getPlugins()`            | Track in application code                                                                                                                                  |
| `getNavigator()`          | `getNavigator(router)` standalone function                                                                                                                 |
| `setOption()`             | Pass options to `createRouter()`                                                                                                                           |

Internal methods also removed: `invokeEventListeners`, `setState`, `hasListeners`, `getLifecycleFactories`, `getLifecycleFunctions`, `getMiddlewareFactories`, `getMiddlewareFunctions`.

See [Migration Guide](migration-guide#removed-methods) for detailed migration instructions.

### LOW: start() UNKNOWN_ROUTE params format changed

When `allowNotFound: true` and the start path doesn't match any route, the UNKNOWN_ROUTE state
now has `params: {}` instead of `params: { path: "/..." }`. The unmatched path is accessible via `state.path`.

```typescript
// Before
const state = await router.start("/unknown");
console.log(state.params.path); // "/unknown"

// After
const state = await router.start("/unknown");
console.log(state.path); // "/unknown"
console.log(state.params); // {}
```

### LOW: Popstate with allowNotFound uses navigateToNotFound

When `allowNotFound: true` and a popstate event doesn't match any route, browser-plugin and hash-plugin
now call `router.navigateToNotFound(browser.getLocation())` instead of `router.navigateToDefault()`.
This preserves the unmatched URL instead of redirecting to the default route.

### LOW: New Logger Configuration

New `options.logger` configuration available. Existing code works without changes.

```typescript
// ✅ New feature (optional)
createRouter(routes, {
  logger: {
    level: "error-only",
    callback: (level, context, message) => { ... },
  },
});
```

---

## React Bindings (@real-router/react)

### CRITICAL: Export Type Changed

```typescript
// ❌ Old
import useRoute from "react-router5";
import useRouter from "react-router5";
import useRouteNode from "react-router5";

// ✅ New
import { useRoute, useRouter, useRouteNode } from "@real-router/react";
```

### CRITICAL: useRouteNode Behavior Changed

`route` is now `undefined` when the subscribed node is inactive.

```typescript
// ❌ Old - route was always defined
const { route } = useRouteNode("users");
const isActive = route.name.startsWith("users");

// ✅ New - route is undefined when inactive
const { route } = useRouteNode("users");
const isActive = !!route;
```

### HIGH: Context Validation

Hooks now throw an error if called outside `RouterProvider` instead of returning `undefined`.

```typescript
// ❌ Old - returned undefined, failed silently later
const { router } = useRouter(); // undefined if no provider

// ✅ New - throws immediately
const { router } = useRouter(); // Error: "useRouter must be used within RouterProvider"
```

### HIGH: BaseLink CSS Class Order

The order of CSS classes changed from `activeClassName + className` to `className + activeClassName`.

```typescript
// ❌ Old - "active nav-link"
// ✅ New - "nav-link active"
```

CSS selectors relying on class order (like `:first-child`) may break.

### CRITICAL: BaseLink successCallback/errorCallback Removed

`successCallback` and `errorCallback` props have been removed from `BaseLink`, `Link`, and `ConnectedLink`.

```typescript
// ❌ Old
<BaseLink
  router={router}
  routeName="checkout"
  successCallback={(state) => console.log(state)}
  errorCallback={(err) => console.error(err)}
>
  Checkout
</BaseLink>

// ✅ New — use router.navigate() directly for result handling
const handleClick = async () => {
  try {
    await router.navigate("checkout");
  } catch (err) {
    console.error(err);
  }
};
```

### MEDIUM: RouterProvider State Type

`previousRoute` changed from `null` to `undefined`.

```typescript
// ❌ Old
if (previousRoute !== null) { ... }

// ✅ New
if (previousRoute) { ... }
```

### LOW: routeOptions Not Supported in Link/ConnectedLink

The `routeOptions` prop is filtered out from `Link` and `ConnectedLink`.

```typescript
// ❌ Old - routeOptions passed through
<Link routeName="checkout" routeOptions={{ replace: true }}>

// ✅ New - Use BaseLink
<BaseLink router={router} routeName="checkout" routeOptions={{ replace: true }}>
```

### LOW: New Data Attributes on Links

`BaseLink` now adds `data-route` and `data-active` attributes.

```html
<a href="/users" data-route="users" data-active="true">Users</a>
```

---

## Browser Plugin (@real-router/browser-plugin)

### CRITICAL: Export Type Changed

```typescript
// ❌ Old
import browserPlugin from "router5-plugin-browser";

// ✅ New
import { browserPluginFactory } from "@real-router/browser-plugin";
```

### MEDIUM: base Option Type

`base` no longer accepts `null`.

```typescript
// ❌ Old
browserPluginFactory({ base: null });

// ✅ New
browserPluginFactory({ base: "" });
```

### MEDIUM: Options Type Safety

Conflicting options now cause TypeScript errors (discriminated union).

```typescript
// ❌ Old - silently ignored
browserPluginFactory({ useHash: true, preserveHash: true });

// ✅ New - TypeScript error
browserPluginFactory({ useHash: true }); // preserveHash not available in hash mode
```

### LOW: matchUrl Return Type

Returns `undefined` instead of `null`.

```typescript
// ❌ Old
if (state === null) { ... }

// ✅ New
if (state === undefined) { ... }
// Or simply
if (!state) { ... }
```

### HIGH: Strict-mode popstate no longer silently redirects to `defaultRoute` (#483)

When `allowNotFound: false` and a popstate event targets a URL that matches no registered route, the plugin used to silently call `router.navigateToDefault({ reload: true, replace: true })`. This hid the error from logs, analytics, and the `onTransitionError` plugin hook.

**New behaviour:**

- `$$error` event is emitted with `ROUTE_NOT_FOUND` — observable via `Plugin.onTransitionError`.
- Browser URL is rolled back to the last-known router state (via `replaceState`).
- Router state is unchanged.
- `defaultRoute` is **not** consulted as a fallback — it only serves as the explicit target of `router.navigateToDefault()`.

Same change applies to `@real-router/navigation-plugin` (URL rollback is automatic via `event.intercept()` rejection) and `@real-router/hash-plugin` (shares the popstate-handler with browser-plugin).

**Incidental fix** bundled in the same release: `CANNOT_DEACTIVATE` on popstate now also rolls the URL back to match router state — previously the browser URL stayed on the new location while state stayed on the old.

**Migration** — restore the auto-redirect explicitly:

```ts
router.usePlugin(() => ({
  onTransitionError(_toState, _fromState, err) {
    if (err.code === "ROUTE_NOT_FOUND") {
      void router.navigateToDefault({ replace: true });
    }
  },
}));
```

See [migration-guide#strict-mode](./migration-guide#strict-mode-allownotfound-false-no-longer-silently-redirects) and [RouterOptions#allowNotFound](./RouterOptions#allowNotFound).

---

## Logger Plugin (@real-router/logger-plugin)

### CRITICAL: Export Type Changed

```typescript
// ❌ Old
import loggerPlugin from "router5-plugin-logger";

// ✅ New
import { loggerPlugin } from "@real-router/logger-plugin";
// Or use factory
import { loggerPluginFactory } from "@real-router/logger-plugin";
```

### MEDIUM: Log Format Changed

All messages now include context prefix.

```
// Old: "Router started"
// New: "[logger-plugin] Router started"

// Old: "Transition started from state"
// New: "[logger-plugin] Transition: home → users"
```

### LOW: New Features Available

New configuration options for performance tracking:

```typescript
// ✅ New (optional)
loggerPluginFactory({
  showTiming: true,
  usePerformanceMarks: true,
  showParamsDiff: true,
});
```

---

## Persistent Params Plugin (@real-router/persistent-params-plugin)

### CRITICAL: Export Type Changed

```typescript
// ❌ Old
import persistentParamsPlugin from "router5-plugin-persistent-params";

// ✅ New
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";
```

### HIGH: Parameter Validation

Invalid configurations now throw `TypeError`.

```typescript
// ❌ Old - silently ignored
persistentParamsPluginFactory(null);
persistentParamsPluginFactory({ key: null });
persistentParamsPluginFactory({ key: [1, 2] });

// ✅ New - throws TypeError
persistentParamsPluginFactory({});
persistentParamsPluginFactory({ key: "value" });
```

### MEDIUM: Double Initialization Prevention

Re-initializing without unsubscribing now throws an error.

```typescript
// ❌ Old - allowed (bug)
router.usePlugin(persistentParamsPluginFactory(["a"]));
router.usePlugin(persistentParamsPluginFactory(["b"]));

// ✅ New - throws Error
const unsub = router.usePlugin(persistentParamsPluginFactory(["a"]));
unsub();
router.usePlugin(persistentParamsPluginFactory(["b"]));
```

### MEDIUM: null Values Prohibited

`null` is no longer accepted as a parameter value.

```typescript
// ❌ Old - silently converted
{
  key: null;
}

// ✅ New - throws TypeError
{
  key: undefined;
} // Use undefined to remove
{
  key: "value";
} // Or use actual value
```

---

## Summary by Package

| Package                                 | Maximum Severity | Main Changes                                                                                |
| --------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------- |
| `@real-router/core`                     | CRITICAL         | Export type, subscribe API, state types, Promise API, start() path required, standalone API |
| `@real-router/react`                    | CRITICAL         | Export type, useRouteNode behavior, validation, Promise API                                 |
| `@real-router/browser-plugin`           | CRITICAL         | Export type, options types, Promise API                                                     |
| `@real-router/logger-plugin`            | CRITICAL         | Export type, log format, new features                                                       |
| `@real-router/persistent-params-plugin` | CRITICAL         | Export type, validation, double init                                                        |

## Related

- [Migration Guide](migration-guide) - Step-by-step migration instructions
- [Error Codes](error-codes) - Error handling reference
