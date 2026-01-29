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
// ❌ Old (router5)
import createRouter from "router5";
import browserPlugin from "router5-plugin-browser";
import useRoute from "react-router5";

// ✅ New (Real Router)
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { useRoute } from "@real-router/react";
```

### 3. Update Null Checks

`null` is replaced with `undefined` throughout the API:

```typescript
// ❌ Old
if (previousRoute !== null) { ... }
if (state === null) { ... }

// ✅ New
if (previousRoute !== undefined) { ... }
if (state === undefined) { ... }
// Or simply use truthiness
if (previousRoute) { ... }
if (state) { ... }
```

---

## Removed Methods

The following methods have been removed from the public API:

### isStarted() → isActive()

```typescript
// ❌ Old
if (router.isStarted()) { ... }

// ✅ New
if (router.isActive()) { ... }
```

### isNavigating() — Removed

No direct replacement. Use middleware or events to track navigation state:

```typescript
// ✅ Alternative: track via middleware
let isNavigating = false;
router.useMiddleware(() => (toState, fromState, done) => {
  isNavigating = true;
  done();
});
router.addEventListener("TRANSITION_SUCCESS", () => { isNavigating = false; });
router.addEventListener("TRANSITION_ERROR", () => { isNavigating = false; });
```

### removeEventListener() — Removed

Use the unsubscribe function returned by `addEventListener`:

```typescript
// ❌ Old
router.addEventListener("TRANSITION_SUCCESS", handler);
router.removeEventListener("TRANSITION_SUCCESS", handler);

// ✅ New
const unsubscribe = router.addEventListener("TRANSITION_SUCCESS", handler);
unsubscribe(); // To remove
```

### forward() → forwardTo option

```typescript
// ❌ Old
router.forward("old-route", "new-route");

// ✅ New — use forwardTo in route config
router.addRoute({ name: "old-route", path: "/old", forwardTo: "new-route" });
// Or update existing route
router.updateRoute("old-route", { forwardTo: "new-route" });
```

### clearCanActivate / clearCanDeactivate — Removed

Use `removeRoute()` to remove a route with its guards, or override with new handler:

```typescript
// ❌ Old
router.clearCanActivate("route");

// ✅ New — override with permissive handler
router.canActivate("route", true);

// Or remove and re-add route without guard
router.removeRoute("route");
router.addRoute({ name: "route", path: "/route" });
```

### makeNotFoundState — Removed

Use `navigateToDefault()` or handle unknown routes via middleware:

```typescript
// ✅ New — use default route
router.navigateToDefault({ replace: true });

// Or handle in middleware
router.useMiddleware(() => (toState, fromState, done) => {
  if (!router.hasRoute(toState.name)) {
    done(undefined, router.makeState("not-found", { path: toState.path }));
  } else {
    done();
  }
});
```

### areStatesDescendants — Removed

Use route name comparison:

```typescript
// ❌ Old
router.areStatesDescendants(state1, state2);

// ✅ New — check names
const isDescendant = state2.name.startsWith(state1.name + ".");
```

### getPlugins() — Removed

Plugin list is no longer exposed. Track plugins in your application code if needed.

### Internal Methods Removed from Public API

The following methods were internal and are no longer available:

- `invokeEventListeners` — use `addEventListener` to listen to events
- `setState` — use `navigate()` or `navigateToState()`
- `hasListeners` — not needed for application code
- `getLifecycleFactories` / `getLifecycleFunctions` — internal
- `getMiddlewareFactories` / `getMiddlewareFunctions` — internal

---

## New Methods

Real Router adds several new methods not available in router5:

### removeRoute()

Dynamically remove routes at runtime:

```typescript
// Remove a route and all its children
router.removeRoute("admin");
router.removeRoute("users.profile");
```

See [removeRoute documentation](removeRoute).

### clearRoutes()

Remove all routes (useful for hot reload):

```typescript
router.clearRoutes();
router.addRoute(newRoutes);
```

See [clearRoutes documentation](clearRoutes).

### updateRoute()

Update route configuration without remove/add:

```typescript
router.updateRoute("admin", {
  forwardTo: "dashboard",
  defaultParams: { tab: "overview" },
});
```

See [updateRoute documentation](updateRoute).

### clone()

Create a copy of router for SSR:

```typescript
const serverRouter = router.clone();
```

See [clone documentation](clone).

---

## Plugin Development API

For **plugin authors**, Real Router provides dedicated methods. These are stable but designed for plugin development, not application code.

### Methods for Plugin Authors

| Method | Purpose |
| --- | --- |
| [matchPath](matchPath) | Match URL path to route (for popstate handling) |
| [makeState](makeState) | Create State with custom `meta.id` (for history restoration) |
| [buildState](buildState) | Validate route and get segment metadata |
| [forwardState](forwardState) | Intercept parameter normalization |
| [navigateToState](navigateToState) | Navigate with pre-built State object |
| [setRootPath](setRootPath) | Dynamically modify router base path |
| [getRootPath](getRootPath) | Read current base path |

### Example: Using Plugin Development API

```typescript
// Plugin that handles external navigation events
export function myPlugin(router: Router): Plugin {
  function handleExternalUrl(url: string) {
    // Match URL to route
    const state = router.matchPath(url, "external");

    if (!state) {
      router.navigateToDefault({ replace: true });
      return;
    }

    // Navigate with pre-built state
    router.navigateToState(
      state,
      router.getState(),
      { replace: true },
      (err) => { if (err) console.error(err); },
      true
    );
  }

  return {
    onStart() {
      window.addEventListener("custom-nav", handleExternalUrl);
    },
    teardown() {
      window.removeEventListener("custom-nav", handleExternalUrl);
    },
  };
}
```

---

## Package-by-Package Migration

### Core Router (@real-router/core)

#### Import Changes

```typescript
// ❌ Old
import createRouter from "router5";

// ✅ New
import { createRouter } from "@real-router/core";
```

#### API Changes

| Method | Change | Migration |
| --- | --- | --- |
| `getState()` | Returns `State \| undefined` | Add undefined checks |
| `getPreviousState()` | Returns `State \| undefined` | Replace null checks |
| `subscribe()` | Only function callbacks | Remove object observers |
| `addRoute()` | Method renamed from `add()` | Rename calls |
| `isStarted()` | Renamed to `isActive()` | Rename calls |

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
// ❌ Old - Object observer (no longer supported)
router.subscribe({
  next: (state) => { ... },
  error: (err) => { ... }
});

// ✅ New - Function callback only
router.subscribe((state) => { ... });

// ✅ Or use Symbol.observable for RxJS
import { from } from "rxjs";
from(router).subscribe({
  next: (state) => { ... },
  error: (err) => { ... }
});
```

---

### React Bindings (@real-router/react)

#### Import Changes

```typescript
// ❌ Old
import { RouterProvider } from "react-router5";
import useRouter from "react-router5";
import useRoute from "react-router5";
import useRouteNode from "react-router5";

// ✅ New
import {
  RouterProvider,
  useRouter,
  useRoute,
  useRouteNode,
} from "@real-router/react";
```

#### Hook Changes

| Hook | Change | Migration |
| --- | --- | --- |
| `useRoute` | `route` is `State \| undefined` | Add optional chaining |
| `useRouteNode` | `route` is `undefined` when inactive | Use `route` for activity check |
| All hooks | Throw if no provider | Ensure RouterProvider wraps |

```typescript
// ❌ Old
const { route } = useRoute();
console.log(route.name); // route was always defined

// ✅ New
const { route } = useRoute();
console.log(route?.name); // route may be undefined
if (route) {
  console.log(route.name);
}
```

#### useRouteNode Behavior Change

```typescript
// ❌ Old - route was always defined
const { route } = useRouteNode("users");
const isActive = route.name.startsWith("users");

// ✅ New - route is undefined when node inactive
const { route } = useRouteNode("users");
const isActive = !!route; // Much simpler!
if (route) {
  // Node is active, render content
}
```

#### Link Components

```typescript
// routeOptions prop is no longer supported in Link/ConnectedLink
// ❌ Old
<Link routeName="checkout" routeOptions={{ replace: true }}>

// ✅ New - Use BaseLink for routeOptions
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
// ❌ Old
import browserPlugin from "router5-plugin-browser";

// ✅ New
import { browserPluginFactory } from "@real-router/browser-plugin";
```

#### Options Changes

```typescript
// ❌ Old - base could be null
browserPluginFactory({ base: null });

// ✅ New - base must be string
browserPluginFactory({ base: "" });
```

```typescript
// ❌ Old - conflicting options allowed
browserPluginFactory({ useHash: true, preserveHash: true });

// ✅ New - type error, options are mutually exclusive
browserPluginFactory({ useHash: true }); // preserveHash not available
```

---

### Logger Plugin (@real-router/logger-plugin)

#### Import Changes

```typescript
// ❌ Old
import loggerPlugin from "router5-plugin-logger";

// ✅ New
import { loggerPluginFactory } from "@real-router/logger-plugin";
router.usePlugin(loggerPluginFactory());
```

#### New Features

```typescript
router.usePlugin(loggerPluginFactory({
  showTiming: true,           // Show transition duration
  usePerformanceMarks: true,  // Create Performance API marks
  showParamsDiff: true,       // Show parameter changes
  level: "all",               // 'all' | 'transitions' | 'errors' | 'none'
}));
```

---

### Persistent Params Plugin (@real-router/persistent-params-plugin)

#### Import Changes

```typescript
// ❌ Old
import persistentParamsPlugin from "router5-plugin-persistent-params";

// ✅ New
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";
```

#### Validation Added

```typescript
// ❌ Old - silently ignored
persistentParamsPluginFactory(null);

// ✅ New - throws TypeError
persistentParamsPluginFactory({}); // Use empty object for no params
```

#### Double Initialization

```typescript
// ❌ Old - allowed (bug)
router.usePlugin(persistentParamsPluginFactory(["a"]));
router.usePlugin(persistentParamsPluginFactory(["b"]));

// ✅ New - throws Error
const unsub = router.usePlugin(persistentParamsPluginFactory(["a"]));
unsub(); // Must unsubscribe first
router.usePlugin(persistentParamsPluginFactory(["b"]));
```

---

## Complete Migration Checklist

### Imports

- [ ] Update `router5` → `@real-router/core`
- [ ] Update `react-router5` → `@real-router/react`
- [ ] Update `router5-plugin-browser` → `@real-router/browser-plugin`
- [ ] Update `router5-plugin-logger` → `@real-router/logger-plugin`
- [ ] Update `router5-plugin-persistent-params` → `@real-router/persistent-params-plugin`
- [ ] Change all default imports to named imports

### Renamed Methods

- [ ] `router.add()` → `router.addRoute()`
- [ ] `router.isStarted()` → `router.isActive()`
- [ ] `router.forward()` → use `forwardTo` in route config

### Removed Methods

- [ ] `removeEventListener()` → use unsubscribe function from `addEventListener()`
- [ ] `isNavigating()` → track via middleware/events
- [ ] `clearCanActivate()` / `clearCanDeactivate()` → override with new handler
- [ ] `makeNotFoundState()` → use `navigateToDefault()` or middleware
- [ ] `areStatesDescendants()` → use name comparison
- [ ] `getPlugins()` → track in application code
- [ ] (Plugin authors) Internal access `rootNode.path` → `getRootPath()`

### Type Changes

- [ ] Replace `null` checks with `undefined` checks
- [ ] Add optional chaining for `route?.name`, `state?.params`, etc.
- [ ] Update `previousRoute !== null` to `previousRoute !== undefined`
- [ ] Update `matchUrl` / `matchPath` null checks

### API Changes

- [ ] Remove object observers from `subscribe()` (use function callbacks)
- [ ] Remove `routeOptions` prop from `Link`/`ConnectedLink` (use `BaseLink`)
- [ ] Update `useRouteNode` activity checks (use `!!route` instead of checking name)

### Plugin Options

- [ ] Replace `base: null` with `base: ""`
- [ ] Remove conflicting options (`preserveHash` with `useHash: true`)
- [ ] Add unsubscribe handling for persistent params plugin

### New Features (Optional)

- [ ] Configure logger in `createRouter()` options
- [ ] Use `removeRoute()` for dynamic route removal
- [ ] Use `clearRoutes()` for hot reload
- [ ] Use `updateRoute()` for runtime configuration
- [ ] Use `clone()` for SSR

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
