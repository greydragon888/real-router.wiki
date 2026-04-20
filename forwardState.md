# getPluginApi().forwardState

> Method for plugin authors

## 1. Overview

- **What it does**: Resolves `forwardTo` chains and returns a `SimpleState` with the final route name and params
- **When to use**:
  - Resolve forwarding chains without building full state or navigating
  - Inspect where a route name ultimately resolves to
  - Plugin infrastructure that needs forwarding resolution as a standalone step

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.forwardState<P extends Params = Params>(
  routeName: string,
  routeParams: P,
): SimpleState<P>
```

### Parameters

| Parameter     | Type     | Required | Description                            |
| ------------- | -------- | -------- | -------------------------------------- |
| `routeName`   | `string` | Yes      | Source route name (e.g. `'old-route'`) |
| `routeParams` | `P`      | Yes      | Route parameters                       |

### Return Value

```typescript
interface SimpleState<P extends Params = Params> {
  name: string; // Final route name (after forwarding chain resolution)
  params: P; // Route parameters
}
```

- Always returns a `SimpleState` object
- If the route has no `forwardTo`, returns the same `routeName` and `routeParams`
- If the route has a `forwardTo` chain, returns the final resolved name

## 3. Possible Errors

| Condition                           | Error                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `routeName` is not a string         | `TypeError: [router.forwardState] Invalid routeName: {type}. Expected string.`         |
| `routeParams` is not a plain object | `TypeError: [router.forwardState] Invalid routeParams: {type}. Expected plain object.` |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, no argument validation is performed.

**Note**: `forwardState` does NOT check disposed state. It can be called even after `router.dispose()`.

## 4. Related Methods

| Method                                                   | Difference                                                                             |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [buildState](./buildState)                               | Resolves forwarding + validates route existence, returns `RouteTreeState \| undefined` |
| [buildNavigationState](./buildNavigationState)           | Builds complete frozen `State` (calls `forwardState` internally)                       |
| [navigate](./navigate)                                   | Full navigation with guards, events, state change (calls `forwardState` internally)    |
| `getPluginApi().getForwardState()` / `setForwardState()` | Get/replace the underlying forwarding function (for plugin interception)               |

## 5. Behavior

### Forwarding Resolution

Resolves the entire `forwardTo` chain:

```typescript
import { getPluginApi, getRoutesApi } from "@real-router/core/api";

const routes = getRoutesApi(router);
const pluginApi = getPluginApi(router);

routes.update("old", { forwardTo: "intermediate" });
routes.update("intermediate", { forwardTo: "final" });

pluginApi.forwardState("old", { id: 1 });
// { name: "final", params: { id: 1 } }
```

### No Forwarding

When a route has no `forwardTo`, the same name and params are returned:

```typescript
pluginApi.forwardState("home", { tab: "overview" });
// { name: "home", params: { tab: "overview" } }
```

### Dynamic Forwarding

Dynamic `forwardTo` callbacks are resolved per call:

```typescript
routes.add({
  name: "landing",
  path: "/landing",
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});

pluginApi.forwardState("landing", {});
// { name: "admin", params: {} } — if isAdmin is true
// { name: "user", params: {} }  — if isAdmin is false
```

### Plugin Interception via getForwardState / setForwardState

Plugins can replace the underlying forwarding function to inject or transform parameters:

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
const original = pluginApi.getForwardState();

pluginApi.setForwardState((routeName, routeParams) => {
  const result = original(routeName, routeParams);

  return {
    ...result,
    params: { ...result.params, _injected: true },
  };
});

// Later, restore original
pluginApi.setForwardState(original);
```

This affects all methods that use forwarding internally: `buildState`, `buildNavigationState`, `navigate`, and `matchPath`.

> **`undefined` values introduced by interceptors are normalized away.** During `navigate`, `buildNavigateState` runs `normalizeParams()` **after** `forwardState` returns. If a plugin injects `{ ...result.params, lang: undefined }`, the `lang` key is stripped before the URL is built and before the state is stored. This makes the `undefined`-strip contract plugin-safe — see [navigate](./navigate) and [Params Contract in core README](https://github.com/greydragon888/real-router/blob/master/packages/core/README.md#params-contract) for details.

### Used Internally By

| Method                   | Calls `forwardState`? |
| ------------------------ | --------------------- |
| `buildState()`           | Yes                   |
| `buildNavigationState()` | Yes                   |
| `navigate()`             | Yes                   |
| `matchPath()`            | Yes                   |
| `buildPath()`            | No                    |

## 6. Migration

### Old API (removed)

```typescript
// Before — direct method on router instance
router.forwardState(routeName, routeParams);
```

### New API

```typescript
// After — accessed via getPluginApi()
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
pluginApi.forwardState(routeName, routeParams);
```

### Plugin Override Pattern

```typescript
// Before — monkey-patching router instance
const original = router.forwardState.bind(router);
router.forwardState = (name, params) => {
  const result = original(name, params);
  return { ...result, params: { ...result.params, injected: true } };
};

// After — using getForwardState / setForwardState
const pluginApi = getPluginApi(router);
const original = pluginApi.getForwardState();

pluginApi.setForwardState((name, params) => {
  const result = original(name, params);
  return { ...result, params: { ...result.params, injected: true } };
});

// Restore on teardown
pluginApi.setForwardState(original);
```
