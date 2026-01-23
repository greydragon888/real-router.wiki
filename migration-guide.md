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

| Method               | Change                       | Migration                 |
| -------------------- | ---------------------------- | ------------------------- |
| `getState()`         | Returns `State \| undefined` | Add undefined checks      |
| `getPreviousState()` | Returns `State \| undefined` | Replace null checks       |
| `subscribe()`        | Only function callbacks      | Remove object observers   |
| `addRoute()`         | Returns `void`               | Remove return value usage |

#### New Feature: Logger Configuration

Real Router includes centralized logging that can be configured:

```typescript
// ✅ New feature - configure logging
const router = createRouter(routes, {
  logger: {
    level: "error-only", // 'all' | 'warn-error' | 'error-only' | 'none'
    callback: (level, context, message) => {
      if (level === "error") Sentry.captureMessage(message);
    },
    callbackIgnoresLevel: true,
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

| Hook           | Change                               | Migration                      |
| -------------- | ------------------------------------ | ------------------------------ |
| `useRoute`     | `route` is `State \| undefined`      | Add optional chaining          |
| `useRouteNode` | `route` is `undefined` when inactive | Use `route` for activity check |
| All hooks      | Throw if no provider                 | Ensure RouterProvider wraps    |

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

#### RouterProvider Changes

```typescript
// ❌ Old - previousRoute was null
const { previousRoute } = useRoute();
if (previousRoute !== null) { ... }

// ✅ New - previousRoute is undefined
const { previousRoute } = useRoute();
if (previousRoute) { ... }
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

#### matchUrl Return Type

```typescript
// ❌ Old
const state = router.matchUrl(url);
if (state === null) { ... }

// ✅ New
const state = router.matchUrl(url);
if (!state) { ... }
```

---

### Logger Plugin (@real-router/logger-plugin)

#### Import Changes

```typescript
// ❌ Old
import loggerPlugin from "router5-plugin-logger";

// ✅ New - Option 1: Named import
import { loggerPlugin } from "@real-router/logger-plugin";

// ✅ New - Option 2: Factory (recommended)
import { loggerPluginFactory } from "@real-router/logger-plugin";
router.usePlugin(loggerPluginFactory());
```

#### New Features

The logger plugin now includes performance tracking:

```typescript
// ✅ New - with configuration
router.usePlugin(loggerPluginFactory({
  showTiming: true,           // Show transition duration
  usePerformanceMarks: true,  // Create Performance API marks/measures
  showParamsDiff: true,       // Show parameter changes
  level: "all",               // 'all' | 'transitions' | 'errors' | 'none'
  context: "my-router",       // Custom context prefix
}));
```

#### Log Format Changes

```
// Old
Router started
Transition started from state

// New (with context and timing)
[logger-plugin] Router started
[logger-plugin] Transition: home → users
[logger-plugin] Transition success (0.15ms)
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
persistentParamsPluginFactory({ key: null });

// ✅ New - throws TypeError
persistentParamsPluginFactory({}); // Use empty object
persistentParamsPluginFactory({ key: "value" }); // Only primitives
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

### Type Changes

- [ ] Replace `null` checks with `undefined` checks
- [ ] Add optional chaining for `route?.name`, `state?.params`, etc.
- [ ] Update `previousRoute !== null` to `previousRoute !== undefined`
- [ ] Update `matchUrl` null checks

### API Changes

- [ ] Remove object observers from `subscribe()` (use function callbacks)
- [ ] Remove `routeOptions` prop from `Link`/`ConnectedLink` (use `BaseLink`)
- [ ] Update `useRouteNode` activity checks (use `!!route` instead of checking name)
- [ ] Remove `addRoute()` return value usage (now returns void)

### Plugin Options

- [ ] Replace `base: null` with `base: ""`
- [ ] Remove conflicting options (`preserveHash` with `useHash: true`)
- [ ] Add unsubscribe handling for persistent params plugin

### New Features (Optional)

- [ ] Configure logger in `createRouter()` options
- [ ] Enable performance tracking in logger plugin
- [ ] Use new timing and params diff features

### Testing

- [ ] Run existing tests to catch breaking changes
- [ ] Update tests for new return types
- [ ] Verify router starts correctly
- [ ] Verify navigation works
- [ ] Verify guards work
- [ ] Verify browser history works

## Need Help?

- See [Breaking Changes](breaking-changes) for complete list of breaking changes
- See [Error Codes](error-codes) for error handling
- Check individual API documentation for detailed migration notes
- Report issues at [GitHub Issues](https://github.com/greydragon888/real-router/issues)
