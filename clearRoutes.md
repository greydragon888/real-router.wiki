# getRoutesApi().clear

## 1. Overview

- **What it does**: Removes ALL routes from the router. Resets the route store (tree, definitions, matcher), and clears all lifecycle handlers (`canActivate`, `canDeactivate`) including external guards. It does **not** touch the committed state: `getState()` is already `undefined` (the precondition below refuses otherwise) and `getPreviousState()` survives, exactly as it survives `stop()`.
- **⚠ Requires a router with no committed state.** `clear()` is a **teardown** primitive: it is legal **before `start()`**, **after `stop()`** and after a first page that did not open, and throws `RouterError(NOT_STOPPED)` while the router shows a page. To swap the tree on a **running** router use [`replace(routes)`](replaceRoutes) — it is atomic, it notifies subscribers, and it preserves external guards.
- **When to use**:
  - Resetting a not-yet-started router to a different tree
  - Tearing a router down (`stop()` → `clear()`)
  - Testing: clean router between tests

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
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
async function reloadRoutes(newRoutes: Route[]) {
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
- **State**: untouched. `router.getState()` is already `undefined` — `clear()` refuses while a state is committed — and `router.getPreviousState()` keeps whatever `stop()` left there
- **Lifecycle cleanup**:
  - `canActivate` -- all handlers removed
  - `canDeactivate` -- all handlers removed

### What is NOT cleared

| Component | Reason |
| --------------- | ------------------------- |
| Plugins | Not related to routes |
| Dependencies | Not related to routes |
| Options | Router configuration |
| Event listeners | Subscribers are preserved |

## 6. Possible Errors

| Condition | Error | Message |
| ------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Router disposed | `RouterError` | `DISPOSED` |
| A state is committed | `RouterError` | `NOT_STOPPED` — `[router.clear] Cannot clear routes while a state is committed. Use replace(routes) to swap the tree on a running router, or stop() first.` |

The two preconditions hand over to each other rather than overlapping: with a state committed the throw above wins, because waiting will never help. The log-and-no-op below remains for the window where a navigation is in flight and **no** state is committed yet — a guard or `onTransitionStart` of the navigation that opens the first page.

⚠ `start()` has **two further arms** where neither precondition fires. From an async `start` interceptor, or from a plugin's `onStart` / a raw `$start` listener, the transition has not begun — `isTransitioning()` is `false` — so `clear()` **applies**. The boot then reports the consequence rather than pretending nothing happened: with `allowNotFound` it lands on `UNKNOWN_ROUTE` (the same answer any unmatched URL gets, announced through `router.subscribe`), and without it `start()` rejects `ROUTE_NOT_FOUND`. If you clear the tree from your own boot code, re-add the route you are starting into, or handle the not-found state.

### Blocking (error log + no-op)

| Condition | Action |
| ---------------------------------------- | -------------------------------------------------------------- |
| A navigation is in progress and no page is shown yet | `console.error()`, operation blocked, returns without clearing |

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Blocking while the start() navigation is in progress
routesApi.add({
  name: "asyncRoute",
  path: "/async",
  canActivate: () => async () => {
    await delay(1000);
    return true;
  },
});

const started = router.start("/async"); // the initial navigation, still in its guard
routesApi.clear();
// Logged, not thrown — `logger.error` on the channel "router.clear":
//   Cannot clear routes while navigation is in progress. Wait for navigation to complete.
// `clear()` returns and the routes are NOT cleared

// Once a state is committed, clear() throws NOT_STOPPED — stop() first
await started;
router.stop();
routesApi.clear(); // OK
```

```typescript
// Disposed router throws
router.dispose();
routesApi.clear();
// RouterError: DISPOSED
```

## 7. Related Methods

| Method | When to use |
| ----------------------------------------- | ------------------------------------------------------ |
| [`getRoutesApi().replace`](replaceRoutes) | Atomic replacement (preserves state + external guards) |
| [`getRoutesApi().add`](addRoute) | Add routes after clearing |
| [`getRoutesApi().remove`](removeRoute) | Remove a specific route |
| [`getRoutesApi().has`](hasRoute) | Check if route exists |
| [`getRoutesApi().get`](getRoute) | Get route information |
| [`getRoutesApi().update`](updateRoute) | Update route configuration |

## 8. Behavior

### Main Scenarios

- **Complete cleanup**: All routes removed, `getPluginApi(router).matchPath()` returns `undefined`
- **State**: `router.getState()` returns `undefined` (it already did — see the precondition); `router.getPreviousState()` is **not** reset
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
import { createRouter, events } from "@real-router/core";
import {
  getRoutesApi,
  getPluginApi,
  getDependenciesApi,
} from "@real-router/core/api";

// The type argument declares the dependency this example sets
const router = createRouter<{ api: { fetch: () => void } }>(routes);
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

// clear() refuses while a state is committed — stop first
router.stop();

// Dependencies are preserved
dependenciesApi.set("api", { fetch: () => {} });
routesApi.clear();
expect(dependenciesApi.has("api")).toBe(true);

// Options are preserved
const options = pluginApi.getOptions();
routesApi.clear();
expect(pluginApi.getOptions().caseSensitive).toBe(options.caseSensitive);

// Event listeners are preserved
const eventLog: string[] = [];
pluginApi.addEventListener(events.TRANSITION_SUCCESS, () => {
  eventLog.push("success");
});
routesApi.clear();
routesApi.add({ name: "test", path: "/test" });
await router.start("/test");
expect(eventLog).toContain("success"); // listener fired
```

### State After clear

`clear()` refuses while a state is committed, so the teardown is explicit — and
it is a TREE operation only: the committed pair is left alone, exactly as `add`,
`update`, `remove` and `replace` leave it alone.

```typescript
await router.navigate("home");
expect(router.getState()?.name).toBe("home");

// ❌ throws NOT_STOPPED — a state is committed
// routesApi.clear();

router.stop();
routesApi.clear();

expect(router.getState()).toBeUndefined();
expect(router.getPreviousState()?.name).toBe("home"); // survives stop() AND clear()

// Rebuild and start again
routesApi.add({ name: "dashboard", path: "/dashboard" });
await router.start("/dashboard");
expect(router.getState()?.name).toBe("dashboard");
```

To swap the tree **without** tearing the router down, use
[`replace()`](replaceRoutes) instead — it keeps the router running and notifies
subscribers:

```typescript
getRoutesApi(router).replace([{ name: "dashboard", path: "/dashboard" }]);
await router.navigate("dashboard");
```

### Edge Cases

- **Empty router**: Safe to call on router without routes
- **Multiple calls**: Safe to call multiple times in a row
- **Not started router**: Works before calling `start()`
- **Stopped router**: Works after calling `stop()`
- **Disposed router**: Throws `RouterError` with `DISPOSED` code
- **Independent instances**: Does not affect other router instances

### Guarantees

- All routes are removed
- The committed pair is untouched — `getPreviousState()` survives (it is zeroed by the next commit or by `dispose()`)
- Requires a router with no committed state — before `start()` or after `stop()`
- All lifecycle handlers (`canActivate`, `canDeactivate`) are removed
- Route store (tree, definitions, matcher) is completely reset
- Plugins, dependencies, options, listeners are preserved
- Blocked during active navigation (error log + no-op)
- Safe to call multiple times
