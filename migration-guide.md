# Migration Guide: router5 to Real Router

## Overview

This guide helps you migrate from router5 to Real Router. While Real Router maintains API compatibility for most common use cases, there are breaking changes that require attention.

## Quick Start

### 1. Update Package Names

```bash
# Remove old packages
npm uninstall router5 react-router5 router5-plugin-browser router5-plugin-logger router5-plugin-persistent-params

# Install new packages
npm install @real-router/core @real-router/react @real-router/browser-plugin @real-router/logger-plugin @real-router/persistent-params-plugin
```

### 2. Update Imports

All packages now use **named exports** instead of default exports:

```typescript
// Old (router5)
import createRouter from "router5";
import browserPlugin from "router5-plugin-browser";
import useRoute from "react-router5";

// New (Real Router)
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { useRoute } from "@real-router/react";
```

### 3. Update Null Checks

`null` is replaced with `undefined` throughout the API:

```typescript
// Old
if (previousRoute !== null) { ... }
if (state === null) { ... }

// New
if (previousRoute !== undefined) { ... }
if (state === undefined) { ... }
// Or simply use truthiness
if (previousRoute) { ... }
if (state) { ... }
```

---

## Removed Methods

The following methods have been removed from the public API:

### isStarted() -> isActive()

```typescript
// Old
if (router.isStarted()) { ... }

// New
if (router.isActive()) { ... }
```

### isNavigating() -- Removed

No direct replacement. Use plugins or events to track navigation state:

```typescript
// Alternative: track via events
import { events } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

let isNavigating = false;
const pluginApi = getPluginApi(router);
pluginApi.addEventListener(events.TRANSITION_START, () => {
  isNavigating = true;
});
pluginApi.addEventListener(events.TRANSITION_SUCCESS, () => {
  isNavigating = false;
});
pluginApi.addEventListener(events.TRANSITION_ERROR, () => {
  isNavigating = false;
});
```

### removeEventListener() -- Removed

Use the unsubscribe function returned by `addEventListener`:

```typescript
// Old
router.addEventListener("TRANSITION_SUCCESS", handler);
router.removeEventListener("TRANSITION_SUCCESS", handler);

// New
import { events } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
const unsubscribe = pluginApi.addEventListener(
  events.TRANSITION_SUCCESS,
  handler,
);
unsubscribe(); // To remove
```

### forward() -> forwardTo option

```typescript
// Old
router.forward("old-route", "new-route");

// New -- use forwardTo in route config
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);
routesApi.add({ name: "old-route", path: "/old", forwardTo: "new-route" });
// Or update existing route
routesApi.update("old-route", { forwardTo: "new-route" });
```

### canActivate() / canDeactivate() -- Renamed

Guard registration methods renamed for clarity:

```typescript
// Old
router.canActivate("admin", () => () => { ... });
router.canDeactivate("form", () => () => { ... });

// New
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard("admin", () => () => { ... });
lifecycle.addDeactivateGuard("form", () => () => { ... });
```

See [addActivateGuard](addActivateGuard) and [addDeactivateGuard](addDeactivateGuard).

### clearCanActivate / clearCanDeactivate -- Removed

Use the new guard removal methods:

```typescript
// Old
router.clearCanActivate("route");
router.clearCanDeactivate("route");

// New
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.removeActivateGuard("route");
lifecycle.removeDeactivateGuard("route");
```

See [removeActivateGuard](removeActivateGuard) and [removeDeactivateGuard](removeDeactivateGuard).

### useMiddleware() -- Removed

Middleware has been completely removed from Real Router. Use **plugins** (for observing transitions) and **guards** (for blocking navigation) instead:

```typescript
// Old -- middleware
router.useMiddleware(() => (toState, fromState) => {
  // transform or block navigation
  return true;
});

// New -- use guards for blocking navigation
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard(
  "route",
  (router, getDependency) => (toState, fromState) => {
    return isAllowed(); // true = allow, false = block
  },
);

// New -- use plugins for observing transitions
router.usePlugin((router) => ({
  onTransitionStart(toState, fromState) {
    /* observe */
  },
  onTransitionSuccess(toState, fromState, opts) {
    /* observe */
  },
  onTransitionError(toState, fromState, err) {
    /* observe */
  },
}));
```

### skipTransition Option -- Removed

Use `buildNavigationState()` for dry-run state building:

```typescript
// Old
router.navigate("route", params, { skipTransition: true });

// New
import { getPluginApi } from "@real-router/core/api";
const pluginApi = getPluginApi(router);
const state = pluginApi.buildNavigationState("route", params);
console.log(state);
```

See [buildNavigationState](buildNavigationState) for full documentation.

### makeNotFoundState -- Removed

Use `navigateToNotFound()` — synchronous method that sets UNKNOWN_ROUTE state with proper transition metadata. See [navigateToNotFound](navigateToNotFound).

```typescript
// New -- set not-found state synchronously
router.navigateToNotFound();

// Or with a specific path
router.navigateToNotFound("/the/failed/path");
```

### setOption() -- Removed

Options are now immutable after `createRouter()`. All options must be set at creation time:

```typescript
// Old
const router = createRouter(routes);
router.setOption("caseSensitive", true);
router.setOption("trailingSlash", "never");
router.start();

// New
const router = createRouter(routes, {
  caseSensitive: true,
  trailingSlash: "never",
});
router.start();
```

See [RouterOptions](RouterOptions).

### lock() / unlock() -- Removed

Option locking lifecycle has been removed (no longer needed since options are immutable). Remove any `lock()`/`unlock()`/`isLocked()` calls.

### areStatesDescendants -- Removed

Use route name comparison:

```typescript
// Old
router.areStatesDescendants(state1, state2);

// New -- check names
const isDescendant = state2.name.startsWith(state1.name + ".");
```

### getPlugins() -- Removed

Plugin list is no longer exposed. Track plugins in your application code if needed.

### router[Symbol.observable]() -- Moved to @real-router/rx

`Symbol.observable` has been removed from the core package and moved to `@real-router/rx`:

```typescript
// Old
import { from } from "rxjs";
const stream = from(router);

// New
import { from } from "rxjs";
import { observable } from "@real-router/rx";
const stream = from(observable(router));

// Or use state$() directly (recommended)
import { state$ } from "@real-router/rx";
state$(router).subscribe(({ route }) => console.log(route.name));
```

See [@real-router/rx](rx-package) for full documentation.

### Internal Methods Removed from Public API

The following methods were internal and are no longer available:

- `invokeEventListeners` -- use `addEventListener` to listen to events
- `setState` -- use `navigate()` or `navigateToState()`
- `hasListeners` -- not needed for application code
- `getLifecycleFactories` / `getLifecycleFunctions` -- internal
- `getMiddlewareFactories` / `getMiddlewareFunctions` -- internal (middleware removed entirely)

---

## New Methods

Real Router adds several new methods not available in router5. These are accessed via **standalone API functions** for tree-shakeability:

### getRoutesApi() -- Route Management

Route management is accessed via `getRoutesApi(router)`:

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);
```

#### add() -- Add Routes

```typescript
// Add a single route
routesApi.add({ name: "users", path: "/users" });

// Add multiple routes
routesApi.add([
  { name: "users", path: "/users" },
  { name: "users.view", path: "/:id" },
]);
```

See [addRoute documentation](addRoute).

#### remove() -- Remove Routes

Dynamically remove routes at runtime:

```typescript
routesApi.remove("admin");
routesApi.remove("users.profile");
```

See [removeRoute documentation](removeRoute).

#### replace() -- Replace All Routes

Atomically replace all routes (preserves state and external guards):

```typescript
routesApi.replace(newRoutes);
```

See [replaceRoutes documentation](replaceRoutes).

#### clear() -- Clear All Routes

Remove all routes and guards:

```typescript
routesApi.clear();
routesApi.add(newRoutes);
```

See [clearRoutes documentation](clearRoutes). Prefer `replace()` for route replacement scenarios.

#### update() -- Update Route Configuration

Update route configuration without remove/add:

```typescript
routesApi.update("admin", {
  forwardTo: "dashboard",
  defaultParams: { tab: "overview" },
});
```

See [updateRoute documentation](updateRoute).

#### get() / has() -- Query Routes

```typescript
routesApi.has("admin"); // true/false
routesApi.get("admin"); // route config or undefined
```

See [getRoute](getRoute) and [hasRoute](hasRoute).

### getDependenciesApi() -- Dependency Management

```typescript
import { getDependenciesApi } from "@real-router/core/api";

const depsApi = getDependenciesApi(router);

depsApi.set("api", new ApiClient());
depsApi.get("api"); // ApiClient
depsApi.getAll(); // { api: ApiClient, ... }
depsApi.setAll({ api: new ApiClient(), store: new Store() });
```

See [getDependency](getDependency), [setDependency](setDependency), [getDependencies](getDependencies), and [setDependencies](setDependencies).

### getLifecycleApi() -- Guard Management

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

lifecycle.addActivateGuard(
  "admin",
  (router, getDependency) => (toState, fromState) => {
    return isAuthorized(); // true = allow, false = block
  },
);

lifecycle.removeActivateGuard("admin");
```

See [addActivateGuard](addActivateGuard), [addDeactivateGuard](addDeactivateGuard), [removeActivateGuard](removeActivateGuard), and [removeDeactivateGuard](removeDeactivateGuard).

### getPluginApi() -- Plugin API

```typescript
import { events } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.matchPath("/users/123");
pluginApi.forwardState("old-route", {});
pluginApi.addEventListener(events.TRANSITION_SUCCESS, handler);
pluginApi.getOptions();
```

See [matchPath](matchPath), [forwardState](forwardState), [addEventListener](addEventListener), and [getOptions](getOptions).

### cloneRouter() -- Clone for SSR

Create a copy of router for SSR:

```typescript
import { cloneRouter } from "@real-router/core/api";

const serverRouter = cloneRouter(router, { token: req.headers.authorization });
```

See [cloneRouter documentation](clone).

### Promise-Based Navigation API

All navigation methods now return `Promise<State>` instead of using callbacks:

```typescript
// Old -- callback-based
router.navigate("route", params, options, (err, state) => {
  if (err) console.error(err);
  else console.log(state);
});

// New -- Promise-based
try {
  const state = await router.navigate("route", params, options);
  console.log(state);
} catch (err) {
  console.error(err);
}
```

Affected methods:

- `navigate()` -- returns `Promise<State>`
- `navigateToDefault()` -- returns `Promise<State>`
- `start()` -- returns `Promise<State>` (no longer returns `Router`; only accepts `string` path, not `State` object)
- `navigateToState()` -- returns `Promise<State>` (callback parameter removed)

Removed types:

- `DoneFn` -- no longer needed
- `CancelFn` -- no longer needed
- `StrictDoneFn` -- no longer needed

Guards no longer receive a `done` callback:

- `ActivationFn` -- now `(toState, fromState) => boolean | Promise<boolean | State | void> | State | void`

Navigation cancellation:

```typescript
// Old -- cancel via return value
const cancel = router.navigate("route", params);
cancel(); // Cancel the navigation

// New -- concurrent navigation cancels previous
router.navigate("route", params);
router.navigate("other-route"); // Previous rejects with TRANSITION_CANCELLED

// Or use stop()/dispose()
router.navigate("route", params);
router.stop(); // Cancels in-flight transition
```

`start()` signature change:

```typescript
// Old -- start with State object
router.start(stateObject);

// Old -- start without arguments
router.start(); // No longer works in core

// New -- start with path string (required in core)
await router.start("/users/123");

// With browser-plugin -- path is optional (injects browser URL)
await router.start();
```

BaseLink component:

```typescript
// Old -- callback props
<BaseLink
  router={router}
  routeName="checkout"
  successCallback={(state) => console.log(state)}
  errorCallback={(err) => console.error(err)}
/>

// New -- callback props removed, use navigate() Promise directly
<BaseLink router={router} routeName="checkout" />
```

### canNavigateTo()

Synchronous check whether navigation to a route is allowed, without performing the navigation. Enables RBAC-driven UI (menu filtering, button disabling):

```typescript
if (router.canNavigateTo("admin.dashboard")) {
  showAdminLink();
}
```

See [canNavigateTo](canNavigateTo).

---

## Strict Mode (`allowNotFound: false`) no longer silently redirects

**Breaking** — prior versions of `@real-router/browser-plugin`, `@real-router/navigation-plugin`, and `@real-router/hash-plugin` silently called `router.navigateToDefault()` when a popstate or navigate event targeted an unmatched URL in strict mode. This hid errors from logs and analytics.

From the `#483` release onwards, the three plugins emit `$$error` with `ROUTE_NOT_FOUND` and roll the URL back to the last-known router state (the Navigation API auto-rolls back for `navigation-plugin`). `defaultRoute` is no longer consulted as an implicit fallback — it only serves as the target of an explicit `router.navigateToDefault()` call.

**Userland migration** — restore the previous auto-redirect behaviour explicitly:

```ts
router.usePlugin(() => ({
  onTransitionError(_toState, _fromState, err) {
    if (err.code === "ROUTE_NOT_FOUND") {
      void router.navigateToDefault({ replace: true });
    }
  },
}));
```

See [RouterOptions#allowNotFound](RouterOptions#allowNotFound) and the plugin pages ([browser-plugin](browser-plugin), [Navigation Plugin](Navigation-Plugin), [hash-plugin](hash-plugin)) for the full new contract.

---

## Plugin Development API

For **plugin authors**, Real Router provides dedicated methods via `getPluginApi()`. These are stable but designed for plugin development, not application code.

### Methods for Plugin Authors

| Method                                      | Purpose                                         |
| ------------------------------------------- | ----------------------------------------------- |
| [getPluginApi().matchPath](matchPath)       | Match URL path to route (for popstate handling) |
| [makeState](makeState)                      | Create State for plugin operations              |
| [buildState](buildState)                    | Validate route and get segment metadata         |
| [getPluginApi().forwardState](forwardState) | Intercept parameter normalization               |
| [navigateToState](navigateToState)          | Navigate with pre-built State object            |
| [setRootPath](setRootPath)                  | Dynamically modify router base path             |
| [getRootPath](getRootPath)                  | Read current base path                          |

### Example: Using Plugin Development API

```typescript
import type { PluginFactory } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

// Plugin that handles external navigation events
export const myPlugin: PluginFactory = (router) => {
  const pluginApi = getPluginApi(router);

  async function handleExternalUrl(url: string) {
    // Match URL to route
    const state = pluginApi.matchPath(url);

    if (!state) {
      await router.navigateToDefault({ replace: true });
      return;
    }

    // Navigate with pre-built state
    try {
      await pluginApi.navigateToState(state, router.getState(), {
        replace: true,
      });
    } catch (err) {
      console.error(err);
    }
  }

  return {
    onStart() {
      window.addEventListener("custom-nav", handleExternalUrl);
    },
    teardown() {
      window.removeEventListener("custom-nav", handleExternalUrl);
    },
  };
};
```

---

## Package-by-Package Migration

### Core Router (@real-router/core)

#### Import Changes

```typescript
// Old
import createRouter from "router5";

// New
import { createRouter } from "@real-router/core";
```

#### API Changes

| Method                | Change                                                     | Migration                                                                            |
| --------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `getState()`          | Returns `State \| undefined`                               | Add undefined checks                                                                 |
| `getPreviousState()`  | Returns `State \| undefined`                               | Replace null checks                                                                  |
| `subscribe()`         | Only function callbacks                                    | Remove object observers                                                              |
| `router.add()`        | Moved to standalone API                                    | `getRoutesApi(router).add()`                                                         |
| `isStarted()`         | Renamed to `isActive()`                                    | Rename calls                                                                         |
| `navigate()`          | Returns `Promise<State>`                                   | Replace callbacks with `async/await`                                                 |
| `navigateToDefault()` | Returns `Promise<State>`                                   | Replace callbacks with `async/await`                                                 |
| `start()`             | Returns `Promise<State>`; `path` is required (string only) | Replace `start(state)` with `start(path)`; always provide path; update chained calls |
| `navigateToState()`   | Returns `Promise<State>`                                   | Remove callback parameter                                                            |
| Guards                | `done` callback removed                                    | Return `boolean`, `State`, or `Promise` instead                                      |
| `cancel()`            | Removed (was briefly available)                            | Use concurrent navigation, `stop()`, or `dispose()`                                  |
| `useMiddleware()`     | Removed entirely                                           | Use plugins (observe) and guards (block)                                             |

#### Standalone API Migration

Methods that previously lived on the router instance are now accessed via standalone API functions:

```typescript
import {
  getRoutesApi,
  getDependenciesApi,
  getLifecycleApi,
  getPluginApi,
  cloneRouter,
} from "@real-router/core/api";

// Route management
const routesApi = getRoutesApi(router);
routesApi.add(route); // was: router.addRoute()
routesApi.remove(name); // was: router.removeRoute()
routesApi.replace(routes); // NEW: atomic route replacement (HMR, feature flags)
routesApi.clear(); // was: router.clearRoutes()
routesApi.get(name); // was: router.getRoute()
routesApi.has(name); // was: router.hasRoute()
routesApi.update(name, cfg); // was: router.updateRoute()

// Dependency management
const depsApi = getDependenciesApi(router);
depsApi.get(name); // was: router.getDependency()
depsApi.set(name, value); // was: router.setDependency()
depsApi.getAll(); // was: router.getDependencies()
depsApi.setAll(deps); // was: router.setDependencies()

// Guard management
const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard(name, factory); // was: router.addActivateGuard()
lifecycle.addDeactivateGuard(name, factory); // was: router.addDeactivateGuard()
lifecycle.removeActivateGuard(name); // was: router.removeActivateGuard()
lifecycle.removeDeactivateGuard(name); // was: router.removeDeactivateGuard()

// Plugin API (for plugin authors)
const pluginApi = getPluginApi(router);
pluginApi.matchPath(path); // was: router.matchPath()
pluginApi.forwardState(name, params); // was: router.forwardState()
pluginApi.addEventListener(event, cb); // was: router.addEventListener()
pluginApi.getOptions(); // was: router.getOptions()

// Cloning
const clone = cloneRouter(router, deps); // was: router.clone()
```

#### New Feature: Logger Configuration

```typescript
const router = createRouter(routes, {
  logger: {
    level: "error-only", // 'all' | 'warn-error' | 'error-only' | 'none'
    callback: (level, context, message) => {
      if (level === "error") Sentry.captureMessage(message);
    },
  },
});
```

#### Observer Pattern Removed

```typescript
// Old - Object observer (no longer supported)
router.subscribe({
  next: (state) => { ... },
  error: (err) => { ... }
});

// New - Function callback only
router.subscribe((state) => { ... });

// Or use @real-router/rx for RxJS
import { from } from "rxjs";
import { observable } from "@real-router/rx";
from(observable(router)).subscribe({
  next: (state) => { ... },
  error: (err) => { ... }
});
```

---

### React Bindings (@real-router/react)

#### Import Changes

```typescript
// Old
import { RouterProvider } from "react-router5";
import useRouter from "react-router5";
import useRoute from "react-router5";
import useRouteNode from "react-router5";

// New
import {
  RouterProvider,
  useRouter,
  useRoute,
  useRouteNode,
} from "@real-router/react";
```

#### Hook Changes

| Hook           | Change                                          | Migration                         |
| -------------- | ----------------------------------------------- | --------------------------------- |
| `useRoute`     | `route` is `State \| undefined`                 | Add optional chaining             |
| `useRouteNode` | `route` is `undefined` when inactive            | Use `route` for activity check    |
| All hooks      | Throw if no provider                            | Ensure RouterProvider wraps       |
| `BaseLink`     | `successCallback`/`errorCallback` props removed | Use `navigate()` Promise directly |

```typescript
// Old
const { route } = useRoute();
console.log(route.name); // route was always defined

// New
const { route } = useRoute();
console.log(route?.name); // route may be undefined
if (route) {
  console.log(route.name);
}
```

#### useRouteNode Behavior Change

```typescript
// Old - route was always defined
const { route } = useRouteNode("users");
const isActive = route.name.startsWith("users");

// New - route is undefined when node inactive
const { route } = useRouteNode("users");
const isActive = !!route; // Much simpler!
if (route) {
  // Node is active, render content
}
```

#### Link Components

```typescript
// routeOptions prop is no longer supported in Link/ConnectedLink
// Old
<Link routeName="checkout" routeOptions={{ replace: true }}>

// New - Use BaseLink for routeOptions
<BaseLink
  router={router}
  routeName="checkout"
  routeOptions={{ replace: true }}
/>
```

---

### Browser Plugin (@real-router/browser-plugin)

#### Import Changes

```typescript
// Old
import browserPlugin from "router5-plugin-browser";

// New
import { browserPluginFactory } from "@real-router/browser-plugin";
```

#### Options Changes

```typescript
// Old - base could be null
browserPluginFactory({ base: null });

// New - base must be string
browserPluginFactory({ base: "" });
```

```typescript
// Old - conflicting options allowed
browserPluginFactory({ useHash: true, preserveHash: true });

// New - type error, options are mutually exclusive
browserPluginFactory({ useHash: true }); // preserveHash not available
```

---

### Logger Plugin (@real-router/logger-plugin)

#### Import Changes

```typescript
// Old
import loggerPlugin from "router5-plugin-logger";

// New
import { loggerPluginFactory } from "@real-router/logger-plugin";
router.usePlugin(loggerPluginFactory());
```

#### New Features

```typescript
router.usePlugin(
  loggerPluginFactory({
    showTiming: true, // Show transition duration
    usePerformanceMarks: true, // Create Performance API marks
    showParamsDiff: true, // Show parameter changes
    level: "all", // 'all' | 'transitions' | 'errors' | 'none'
  }),
);
```

---

### Persistent Params Plugin (@real-router/persistent-params-plugin)

#### Import Changes

```typescript
// Old
import persistentParamsPlugin from "router5-plugin-persistent-params";

// New
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";
```

#### Validation Added

```typescript
// Old - silently ignored
persistentParamsPluginFactory(null);

// New - throws TypeError
persistentParamsPluginFactory({}); // Use empty object for no params
```

#### Double Initialization

```typescript
// Old - allowed (bug)
router.usePlugin(persistentParamsPluginFactory(["a"]));
router.usePlugin(persistentParamsPluginFactory(["b"]));

// New - throws Error
const unsub = router.usePlugin(persistentParamsPluginFactory(["a"]));
unsub(); // Must unsubscribe first
router.usePlugin(persistentParamsPluginFactory(["b"]));
```

---

### Helpers Package (@real-router/helpers -> @real-router/route-utils)

`@real-router/helpers` has been removed. All its functionality is now in [`@real-router/route-utils`](./route-utils).

#### Import Changes

```diff
- import { startsWithSegment, areRoutesRelated } from "@real-router/helpers";
+ import { startsWithSegment, areRoutesRelated } from "@real-router/route-utils";

- import type { SegmentTestFunction } from "@real-router/helpers";
+ import type { SegmentTestFunction } from "@real-router/route-utils";
```

All functions (`startsWithSegment`, `endsWithSegment`, `includesSegment`, `areRoutesRelated`) and the `SegmentTestFunction` type have identical APIs — only the package name changed.

#### New Features in @real-router/route-utils

The new package also provides pre-computed route tree queries:

```typescript
import { getRouteUtils } from "@real-router/route-utils";
import { getPluginApi } from "@real-router/core/api";

const utils = getRouteUtils(getPluginApi(router).getTree());

utils.getChain("users.profile"); // → ["users", "users.profile"]
utils.getSiblings("users.profile"); // → ["users.settings"]
utils.isDescendantOf("users.profile", "users"); // → true
```

See [@real-router/route-utils](./route-utils) for full API reference.

## Complete Migration Checklist

### Imports

- [ ] Update `router5` -> `@real-router/core`
- [ ] Update `react-router5` -> `@real-router/react`
- [ ] Update `router5-plugin-browser` -> `@real-router/browser-plugin`
- [ ] Update `router5-plugin-logger` -> `@real-router/logger-plugin`
- [ ] Update `router5-plugin-persistent-params` -> `@real-router/persistent-params-plugin`
- [ ] Update `@real-router/helpers` -> `@real-router/route-utils`
- [ ] Change all default imports to named imports

### Standalone API Migration

- [ ] `router.addRoute()` -> `getRoutesApi(router).add()`
- [ ] `router.removeRoute()` -> `getRoutesApi(router).remove()`
- [ ] `router.clearRoutes()` -> `getRoutesApi(router).clear()`
- [ ] `router.getRoute()` -> `getRoutesApi(router).get()`
- [ ] `router.hasRoute()` -> `getRoutesApi(router).has()`
- [ ] `router.updateRoute()` -> `getRoutesApi(router).update()`
- [ ] `router.getDependency()` -> `getDependenciesApi(router).get()`
- [ ] `router.setDependency()` -> `getDependenciesApi(router).set()`
- [ ] `router.getDependencies()` -> `getDependenciesApi(router).getAll()`
- [ ] `router.setDependencies()` -> `getDependenciesApi(router).setAll()`
- [ ] `router.addActivateGuard()` -> `getLifecycleApi(router).addActivateGuard()`
- [ ] `router.addDeactivateGuard()` -> `getLifecycleApi(router).addDeactivateGuard()`
- [ ] `router.removeActivateGuard()` -> `getLifecycleApi(router).removeActivateGuard()`
- [ ] `router.removeDeactivateGuard()` -> `getLifecycleApi(router).removeDeactivateGuard()`
- [ ] `router.matchPath()` -> `getPluginApi(router).matchPath()`
- [ ] `router.forwardState()` -> `getPluginApi(router).forwardState()`
- [ ] `router.addEventListener()` -> `getPluginApi(router).addEventListener()`
- [ ] `router.getOptions()` -> `getPluginApi(router).getOptions()`
- [ ] `router.clone()` -> `cloneRouter(router)`

### Renamed Methods

- [ ] `router.add()` -> `getRoutesApi(router).add()`
- [ ] `router.isStarted()` -> `router.isActive()`
- [ ] `router.forward()` -> use `forwardTo` in route config
- [ ] `router.canActivate()` -> `getLifecycleApi(router).addActivateGuard()`
- [ ] `router.canDeactivate()` -> `getLifecycleApi(router).addDeactivateGuard()`

### Removed Methods

- [ ] `setOption()` -> pass all options to `createRouter(routes, options)`
- [ ] `lock()` / `unlock()` / `isLocked()` -> remove (no longer needed)
- [ ] `removeEventListener()` -> use unsubscribe function from `getPluginApi(router).addEventListener()`
- [ ] `isNavigating()` -> track via plugins/events
- [ ] `clearCanActivate()` -> `getLifecycleApi(router).removeActivateGuard()`
- [ ] `clearCanDeactivate()` -> `getLifecycleApi(router).removeDeactivateGuard()`
- [ ] `useMiddleware()` -> removed entirely; use plugins (observe) and guards (block)
- [ ] `skipTransition` option -> use `buildNavigationState()`
- [ ] `makeNotFoundState()` -> use `navigateToNotFound()` (see [navigateToNotFound](navigateToNotFound))
- [ ] `areStatesDescendants()` -> use name comparison
- [ ] `getPlugins()` -> track in application code
- [ ] (Plugin authors) Internal access `rootNode.path` -> `getRootPath()`
- [ ] `router[Symbol.observable]()` -> `observable(router)` from `@real-router/rx`

### Type Changes

- [ ] Replace `null` checks with `undefined` checks
- [ ] Add optional chaining for `route?.name`, `state?.params`, etc.
- [ ] Update `previousRoute !== null` to `previousRoute !== undefined`
- [ ] Update `matchUrl` / `matchPath` null checks
- [ ] Replace `ActivationFnFactory` with `GuardFnFactory<Dependencies>`

### API Changes

- [ ] Remove object observers from `subscribe()` (use function callbacks)
- [ ] Remove `routeOptions` prop from `Link`/`ConnectedLink` (use `BaseLink`)
- [ ] Update `useRouteNode` activity checks (use `!!route` instead of checking name)
- [ ] Replace callback-based `navigate()` with `async/await`
- [ ] Replace `const cancel = router.navigate(...)` -- use concurrent navigation, `stop()`, or `dispose()` to cancel
- [ ] Remove `done` callback from guard factories
- [ ] Remove all middleware (removed entirely -- use plugins and guards)
- [ ] Remove `successCallback`/`errorCallback` from BaseLink
- [ ] Replace `start(state)` with `start(path)`
- [ ] `start()` requires `path` in core -- always provide a path string; use `@real-router/browser-plugin` if path should come from browser URL
- [ ] `start()` returns `Promise<State>` not `Router` -- update chained calls

### Plugin Options

- [ ] Replace `base: null` with `base: ""`
- [ ] Remove conflicting options (`preserveHash` with `useHash: true`)
- [ ] Add unsubscribe handling for persistent params plugin

### New Features (Optional)

- [ ] Configure logger in `createRouter()` options
- [ ] Use `getRoutesApi(router).remove()` for dynamic route removal
- [ ] Use `getRoutesApi(router).replace()` for HMR and atomic route replacement
- [ ] Use `getRoutesApi(router).clear()` for full reset (clears external guards too)
- [ ] Use `getRoutesApi(router).update()` for runtime configuration
- [ ] Use `cloneRouter(router)` for SSR
- [ ] Use `getLifecycleApi(router).addActivateGuard()` / `.addDeactivateGuard()` for guard registration
- [ ] Use `getLifecycleApi(router).removeActivateGuard()` / `.removeDeactivateGuard()` for guard removal
- [ ] Use `canNavigateTo()` for synchronous accessibility checks
- [ ] Use `buildNavigationState()` for dry-run state building (replaces `skipTransition`)

### Testing

- [ ] Run existing tests to catch breaking changes
- [ ] Update tests for new return types
- [ ] Verify router starts correctly
- [ ] Verify navigation works
- [ ] Verify guards work
- [ ] Verify browser history works

---

## Need Help?

- See [Breaking Changes](breaking-changes) for complete list of breaking changes
- See [Error Codes](error-codes) for error handling
- See [Plugin Development API](#plugin-development-api) for plugin development
- Check individual API documentation for detailed migration notes
- Report issues at [GitHub Issues](https://github.com/greydragon888/real-router/issues)
