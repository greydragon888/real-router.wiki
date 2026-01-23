# router.clearRoutes

## 1. Overview

- **What it does**: Removes ALL routes from the router. Clears all related configurations (lifecycle handlers, decoders, encoders, defaultParams, forwardMap) and current state.
- **When to use**:
  - Complete replacement of route configuration (clear + add)
  - Resetting router to initial state
  - Hot reload of route configuration
  - Testing: clean router between tests

## 2. Signature

```typescript
router.clearRoutes(): Router<Dependencies>
```

### Usage Examples

```typescript
// Clear all routes
router.clearRoutes();

// Complete route replacement (clear-then-add pattern)
router.clearRoutes().addRoute([
  { name: "home", path: "/" },
  { name: "about", path: "/about" },
  { name: "contact", path: "/contact" },
]);

// Hot reload configuration
async function reloadRoutes(newRoutes) {
  router.stop();
  router.clearRoutes();
  router.addRoute(newRoutes);
  router.start();
}

// Reset between tests
afterEach(() => {
  router.clearRoutes();
});
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `Router<Dependencies>`
- Returns router instance for method chaining
- Returns router even if operation is blocked (during navigation)

## 5. Side Effects

- **Route tree**: Route tree is completely cleared
- **State**: Current state (`getState()`) is reset to `undefined`
- **Config cleanup**:
  - `decoders` — completely cleared
  - `encoders` — completely cleared
  - `defaultParams` — completely cleared
  - `forwardMap` — completely cleared
- **Lifecycle cleanup**:
  - `canActivate` — all handlers removed
  - `canDeactivate` — all handlers removed

### What is NOT cleared

| Component       | Reason                    |
| --------------- | ------------------------- |
| Plugins         | Not related to routes     |
| Middleware      | Not related to routes     |
| Dependencies    | Not related to routes     |
| Options         | Router configuration      |
| Event listeners | Subscribers are preserved |

## 6. Possible Errors

Method doesn't throw errors.

### Blocking (error log + no-op)

| Condition              | Action                                              |
| ---------------------- | --------------------------------------------------- |
| Navigation in progress | `console.error()`, operation blocked, returns router |

```typescript
// Blocking during navigation
router.addRoute({
  name: "asyncRoute",
  path: "/async",
  canActivate: () => async () => {
    await delay(1000);
    return true;
  },
});

router.navigate("asyncRoute"); // Started async navigation
router.clearRoutes();
// Error: Cannot clear routes while navigation is in progress.
// Routes are NOT cleared

// After navigation completes — works
await waitForNavigation();
router.clearRoutes(); // OK
```

## 7. Related Methods

| Method          | When to use                          |
| --------------- | ------------------------------------ |
| `removeRoute()` | Remove specific route                |
| `addRoute()`    | Add routes after clearing            |
| `stop()`        | Stop router before clearing          |
| `start()`       | Start router after adding new routes |

## 8. Behavior

### Main Scenarios

- **Complete cleanup**: All routes removed, `matchPath` returns `undefined`
- **State reset**: `getState()` returns `undefined`
- **Re-add**: Can add new routes after clearing
- **Multiple calls**: Safe to call multiple times in a row

### Test Examples

```typescript
// Complete cleanup
expect(router.matchPath("/")).toBeDefined();
router.clearRoutes();
expect(router.matchPath("/")).toBeUndefined();

// Returns router for chaining
const result = router.clearRoutes();
expect(result).toBe(router);

// Can add routes after clearing
router.clearRoutes();
router.addRoute({ name: "newHome", path: "/new-home" });
expect(router.matchPath("/new-home")?.name).toBe("newHome");

// Nested routes are cleared
router.addRoute({
  name: "parent",
  path: "/parent",
  children: [
    {
      name: "child",
      path: "/child",
      children: [{ name: "grandchild", path: "/grandchild" }],
    },
  ],
});
router.clearRoutes();
expect(router.matchPath("/parent")).toBeUndefined();
expect(router.matchPath("/parent/child")).toBeUndefined();
expect(router.matchPath("/parent/child/grandchild")).toBeUndefined();

// Safe to call multiple times
router.clearRoutes();
router.clearRoutes();
router.clearRoutes();
router.addRoute({ name: "test", path: "/test" });
expect(router.matchPath("/test")?.name).toBe("test");
```

### Config Cleanup

```typescript
// decoders are cleared
router.addRoute({
  name: "encoded",
  path: "/encoded/:id",
  decodeParams: (p) => ({ ...p, id: Number(p.id) }),
});
expect(getConfig(router).decoders.encoded).toBeDefined();
router.clearRoutes();
expect(Object.keys(getConfig(router).decoders)).toHaveLength(0);

// encoders are cleared
// defaultParams are cleared
// forwardMap is cleared
```

### Lifecycle Cleanup

```typescript
// canActivate is cleared
router.addRoute({
  name: "protected",
  path: "/protected",
  canActivate: () => () => true,
});
const [, canActivateBefore] = router.getLifecycleFactories();
expect(canActivateBefore.protected).toBeDefined();

router.clearRoutes();

const [, canActivateAfter] = router.getLifecycleFactories();
expect(canActivateAfter.protected).toBeUndefined();

// All handlers for all routes are cleared
router.clearRoutes();
const [canDeactivate, canActivate] = router.getLifecycleFactories();
expect(Object.keys(canActivate)).toHaveLength(0);
expect(Object.keys(canDeactivate)).toHaveLength(0);
```

### Preserves Non-Route State

```typescript
// Plugins are preserved
const plugin = () => ({ onTransitionStart: () => {} });
router.usePlugin(plugin);
router.clearRoutes();
expect(router.getPlugins()).toContain(plugin);

// Middleware are preserved
const middleware = () => (_, __, done) => done();
router.useMiddleware(middleware);
router.clearRoutes();
expect(router.getMiddlewareFactories()).toContain(middleware);

// Dependencies are preserved
router.setDependency("api", { fetch: () => {} });
router.clearRoutes();
expect(router.hasDependency("api")).toBe(true);

// Options are preserved
const options = router.getOptions();
router.clearRoutes();
expect(router.getOptions().caseSensitive).toBe(options.caseSensitive);

// Event listeners are preserved
const eventLog = [];
router.addEventListener(events.TRANSITION_SUCCESS, () =>
  eventLog.push("success"),
);
router.clearRoutes();
router.addRoute({ name: "test", path: "/test" });
router.navigate("test");
expect(eventLog).toContain("success"); // listener fired
```

### State After clearRoutes

```typescript
// State is reset to undefined
router.navigate("home");
expect(router.getState()?.name).toBe("home");

router.clearRoutes();

expect(router.getState()).toBeUndefined();
expect(router.matchPath("/home")).toBeUndefined();

// Can navigate to new route after clear + add
router.clearRoutes();
router.addRoute({ name: "dashboard", path: "/dashboard" });
router.navigate("dashboard");
expect(router.getState()?.name).toBe("dashboard");
```

### Edge Cases

- **Empty router**: Safe to call on router without routes
- **Multiple calls**: Safe to call multiple times in a row
- **Not started router**: Works before calling `start()`
- **Stopped router**: Works after calling `stop()`
- **Independent instances**: Doesn't affect other router instances

### Guarantees

- All routes are removed
- State is reset to `undefined`
- All config (decoders, encoders, defaultParams, forwardMap) are cleared
- All lifecycle handlers (canActivate, canDeactivate) are removed
- Plugins, middleware, dependencies, options, listeners — are preserved
- Blocked during active navigation (error log + no-op)
- Returns router for chaining even when blocked
- Safe to call multiple times

---

## Migration from router5

**New method.** Absent in master branch.

### Analog in master

In master version there was no ability to clear all routes. Only option — recreate the router:

```typescript
// Master: recreating router to "clear" routes
const newRouter = createRouter([], options, dependencies);
// Lost: state, subscribers, plugins, middleware
```

**Problems with master approach:**

| Problem               | Description                                   |
| --------------------- | --------------------------------------------- |
| **No public API**     | Impossible to clear routes without recreation |
| **State loss**        | Recreating router loses current state         |
| **Subscriber loss**   | All listeners need re-registration            |
| **Plugin loss**       | Plugins need reconnection                     |
| **Middleware loss**   | Middleware need reconnection                  |
| **Dependencies loss** | Dependencies need re-setting                  |
| **No hot reload**     | Impossible to replace routes on the fly       |

### Advantages of New Method

| Aspect                | Master (no method) | Current (`clearRoutes()`)  |
| --------------------- | ------------------ | -------------------------- |
| **API**               | Absent             | Explicit public method     |
| **Plugins**           | Lost               | Preserved                  |
| **Middleware**        | Lost               | Preserved                  |
| **Dependencies**      | Lost               | Preserved                  |
| **Options**           | Lost               | Preserved                  |
| **Event listeners**   | Lost               | Preserved                  |
| **Config cleanup**    | Manual             | Automatic                  |
| **Lifecycle cleanup** | Manual             | Automatic                  |
| **Hot reload**        | Impossible         | clear + add                |
| **Navigation safety** | No                 | Blocking during navigation |

### Typical Usage Scenarios

```typescript
// Hot module replacement (HMR)
if (module.hot) {
  module.hot.accept("./routes", () => {
    router.stop();
    router.clearRoutes();
    router.addRoute(require("./routes").default);
    router.start();
  });
}

// Complete configuration replacement
router.clearRoutes().addRoute(newRouteConfig);

// Reset in tests
afterEach(() => {
  router.clearRoutes();
});

// Dynamic route loading
async function loadFeatureRoutes(feature) {
  const routes = await import(`./features/${feature}/routes`);
  router.clearRoutes().addRoute(routes.default);
}
```

### Summary

| Category                         | Status            |
| -------------------------------- | ----------------- |
| Breaking Changes                 | None (new method) |
| Public API                       | Added             |
| Config cleanup                   | Automatic cleanup |
| Lifecycle cleanup                | Automatic cleanup |
| Preserve plugins/middleware/deps | Preserved         |
| Navigation safety                | Blocking          |
| TypeScript                       | Full typing       |

> **Maximum severity**: No breaking changes
>
> This is a **new method** that wasn't in master.
>
> Advantages:
>
> - Complete route clearing without recreating router
> - Preserving plugins, middleware, dependencies, options, listeners
> - Automatic cleanup of all related configurations
> - Support for hot reload and dynamic route replacement
> - Protection from clearing during active navigation
