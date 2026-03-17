# getRoutesApi().clear

## 1. Overview

- **What it does**: Removes ALL routes from the router. Resets the route store (tree, definitions, matcher), clears all lifecycle handlers (`canActivate`, `canDeactivate`) including external guards, and resets current state to `undefined`.
- **When to use**:
  - Resetting router to initial state
  - Testing: clean router between tests
- **Prefer [`replace()`](replaceRoutes) instead** for route replacement scenarios (HMR, feature flags). `replace()` preserves state, external guards, and avoids double tree rebuild. See [comparison](replaceRoutes#comparison-with-clear--add).

## 2. Signature

```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

routesApi.clear(): void
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Clear all routes
routesApi.clear();

// Complete route replacement (clear-then-add pattern)
routesApi.clear();
routesApi.add([
  { name: "home", path: "/" },
  { name: "about", path: "/about" },
  { name: "contact", path: "/contact" },
]);

// Hot reload configuration
async function reloadRoutes(newRoutes) {
  router.stop();
  routesApi.clear();
  routesApi.add(newRoutes);
  router.start("/");
}

// Reset between tests
afterEach(() => {
  routesApi.clear();
});
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **Route store**: Route tree, route definitions, and matcher are completely reset
- **State**: Current state (`router.getState()`) is reset to `undefined`
- **Lifecycle cleanup**:
  - `canActivate` -- all handlers removed
  - `canDeactivate` -- all handlers removed

### What is NOT cleared

| Component       | Reason                    |
| --------------- | ------------------------- |
| Plugins         | Not related to routes     |
| Dependencies    | Not related to routes     |
| Options         | Router configuration      |
| Event listeners | Subscribers are preserved |

## 6. Possible Errors

| Condition       | Error         | Message           |
| --------------- | ------------- | ----------------- |
| Router disposed | `RouterError` | `ROUTER_DISPOSED` |

### Blocking (error log + no-op)

| Condition              | Action                                                         |
| ---------------------- | -------------------------------------------------------------- |
| Navigation in progress | `console.error()`, operation blocked, returns without clearing |

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Blocking during navigation
routesApi.add({
  name: "asyncRoute",
  path: "/async",
  canActivate: () => async () => {
    await delay(1000);
    return true;
  },
});

router.navigate("asyncRoute"); // Started async navigation
routesApi.clear();
// Error: Cannot clear routes while navigation is in progress.
// Routes are NOT cleared

// After navigation completes -- works
await waitForNavigation();
routesApi.clear(); // OK
```

```typescript
// Disposed router throws
router.dispose();
routesApi.clear();
// RouterError: ROUTER_DISPOSED
```

## 7. Related Methods

| Method                                    | When to use                                            |
| ----------------------------------------- | ------------------------------------------------------ |
| [`getRoutesApi().replace`](replaceRoutes) | Atomic replacement (preserves state + external guards) |
| [`getRoutesApi().add`](addRoute)          | Add routes after clearing                              |
| [`getRoutesApi().remove`](removeRoute)    | Remove a specific route                                |
| [`getRoutesApi().has`](hasRoute)          | Check if route exists                                  |
| [`getRoutesApi().get`](getRoute)          | Get route information                                  |
| [`getRoutesApi().update`](updateRoute)    | Update route configuration                             |

## 8. Behavior

### Main Scenarios

- **Complete cleanup**: All routes removed, `getPluginApi(router).matchPath()` returns `undefined`
- **State reset**: `router.getState()` returns `undefined`
- **Re-add**: Can add new routes after clearing
- **Multiple calls**: Safe to call multiple times in a row

### Test Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter([{ name: "home", path: "/home" }]);
const routesApi = getRoutesApi(router);

// Complete cleanup
routesApi.clear();
expect(routesApi.has("home")).toBe(false);

// Can add routes after clearing
routesApi.clear();
routesApi.add({ name: "newHome", path: "/new-home" });
expect(routesApi.has("newHome")).toBe(true);

// Safe to call multiple times
routesApi.clear();
routesApi.clear();
routesApi.clear();
routesApi.add({ name: "test", path: "/test" });
expect(routesApi.has("test")).toBe(true);
```

### Lifecycle Cleanup

```typescript
// canActivate is cleared
routesApi.add({
  name: "protected",
  path: "/protected",
  canActivate: () => () => true,
});

// Guard exists before clear

routesApi.clear();

// Guard is cleared -- route no longer exists
expect(routesApi.has("protected")).toBe(false);

// All handlers for all routes are cleared
```

### Preserves Non-Route State

```typescript
import { createRouter } from "@real-router/core";
import {
  getRoutesApi,
  getPluginApi,
  getDependenciesApi,
} from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);
const pluginApi = getPluginApi(router);
const dependenciesApi = getDependenciesApi(router);

// Plugins are preserved
const onStart = vi.fn();
const plugin = () => ({ onStart });
router.usePlugin(plugin);
routesApi.clear();

routesApi.add({ name: "home", path: "/home" });
await router.start("/home");
expect(onStart).toHaveBeenCalled(); // Plugin still active

// Dependencies are preserved
dependenciesApi.set("api", { fetch: () => {} });
routesApi.clear();
expect(dependenciesApi.has("api")).toBe(true);

// Options are preserved
const options = pluginApi.getOptions();
routesApi.clear();
expect(pluginApi.getOptions().caseSensitive).toBe(options.caseSensitive);

// Event listeners are preserved
const eventLog = [];
pluginApi.addEventListener(events.TRANSITION_SUCCESS, () =>
  eventLog.push("success"),
);
routesApi.clear();
routesApi.add({ name: "test", path: "/test" });
await router.navigate("test");
expect(eventLog).toContain("success"); // listener fired
```

### State After clear

```typescript
// State is reset to undefined
await router.navigate("home");
expect(router.getState()?.name).toBe("home");

routesApi.clear();

expect(router.getState()).toBeUndefined();

// Can navigate to new route after clear + add
routesApi.add({ name: "dashboard", path: "/dashboard" });
await router.navigate("dashboard");
expect(router.getState()?.name).toBe("dashboard");
```

### Edge Cases

- **Empty router**: Safe to call on router without routes
- **Multiple calls**: Safe to call multiple times in a row
- **Not started router**: Works before calling `start()`
- **Stopped router**: Works after calling `stop()`
- **Disposed router**: Throws `RouterError` with `ROUTER_DISPOSED` code
- **Independent instances**: Does not affect other router instances

### Guarantees

- All routes are removed
- State is reset to `undefined`
- All lifecycle handlers (`canActivate`, `canDeactivate`) are removed
- Route store (tree, definitions, matcher) is completely reset
- Plugins, dependencies, options, listeners are preserved
- Blocked during active navigation (error log + no-op)
- Safe to call multiple times

---

## Migration from router5

**New method.** Absent in master branch.

### Version Comparison

|                            | router5 (master)        | Real Router (current)              |
| -------------------------- | ----------------------- | ---------------------------------- |
| **Method**                 | Not available           | `getRoutesApi(router).clear()`     |
| **Return value**           | N/A                     | `void`                             |
| **Route clearing**         | Recreate the router     | Single method call                 |
| **Navigation safety**      | No                      | Blocking during navigation         |
| **Plugins preserved**      | No (lost on recreation) | Yes                                |
| **Dependencies preserved** | No (lost on recreation) | Yes                                |
| **State preserved**        | No (lost on recreation) | Reset to `undefined` (intentional) |

### Analog in master

In master version there was no ability to clear all routes. Only option -- recreate the router:

```typescript
// Master: recreating router to "clear" routes
const newRouter = createRouter([], options, dependencies);
// Lost: state, subscribers, plugins
```

**Problems with master approach:**

| Problem               | Description                                   |
| --------------------- | --------------------------------------------- |
| **No public API**     | Impossible to clear routes without recreation |
| **State loss**        | Recreating router loses current state         |
| **Subscriber loss**   | All listeners need re-registration            |
| **Plugin loss**       | Plugins need reconnection                     |
| **Dependencies loss** | Dependencies need re-setting                  |
| **No hot reload**     | Impossible to replace routes on the fly       |

### Typical Usage Scenarios

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Hot module replacement (HMR)
// Prefer replace() for HMR — see replaceRoutes wiki page
if (module.hot) {
  module.hot.accept("./routes", () => {
    getRoutesApi(router).replace(require("./routes").default);
  });
}

// Complete configuration replacement
routesApi.clear();
routesApi.add(newRouteConfig);

// Reset in tests
afterEach(() => {
  routesApi.clear();
});

// Dynamic route loading
async function loadFeatureRoutes(feature) {
  const routes = await import(`./features/${feature}/routes`);
  routesApi.clear();
  routesApi.add(routes.default);
}
```
