# getPluginApi().forwardState

> Method for plugin authors

## 1. Overview

- **What it does**: Resolves `forwardTo` chains and returns the final route name with both channels — path params and query (`search`)
- **When to use**:
  - Resolve forwarding chains without building full state or navigating
  - Inspect where a route name ultimately resolves to
  - Plugin infrastructure that needs forwarding resolution as a standalone step

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.forwardState<P extends Params = Params, S extends SearchParams = SearchParams>(
  routeName: string,
  routeParams: P,
  routeSearch?: S,
): { name: string; params: P; search: S }
```

### Parameters

| Parameter     | Type     | Required | Description                                                      |
| ------------- | -------- | -------- | ---------------------------------------------------------------- |
| `routeName`   | `string` | Yes      | Source route name (e.g. `'old-route'`)                           |
| `routeParams` | `P`      | Yes      | **Path** channel — route params                                  |
| `routeSearch` | `S`      | No       | **Query** channel; omitted becomes the frozen empty-search object |

### Return Value

```typescript
{
  name: string; // Final route name (after forwarding chain resolution)
  params: P;    // Path channel
  search: S;    // Query channel
}
```

- If the route has no `forwardTo`, returns the same `routeName` and both channels unchanged
- If the route has a `forwardTo` chain, returns the final resolved name
- The **target** route's own defaults are NOT merged here — they are applied downstream by the state builder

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
// { name: "final", params: { id: 1 }, search: {} }
```

### No Forwarding

When a route has no `forwardTo`, the same name and channels are returned:

```typescript
pluginApi.forwardState("home", { tab: "overview" });
// { name: "home", params: { tab: "overview" }, search: {} }
```

### Chain Defaults Land in the Target's Channel

Every **forwarding** hop layers its `defaultParams` under the caller's values, an
earlier hop winning over a later one. A hop can only _spell_ such a default in
`defaultParams` — that is the single slot a route config gives it — but the
**channel is decided by the resolved target**: if the target declares the key
with `?`, the value is layered under `search`, not `params`.

```typescript
// src → dst,  src.defaultParams = { lang: "fr" }
routes.add([
  { name: "dst", path: "/dst?lang" }, // declares `lang` as QUERY
  { name: "src", path: "/src", forwardTo: "dst", defaultParams: { lang: "fr" } },
]);

pluginApi.forwardState("src", {});
// { name: "dst", params: {}, search: { lang: "fr" } }

// A path slot keeps the default in `params` — the split is by declaration,
// not a blanket move:
routes.add([
  { name: "pdst", path: "/pdst/:lang" },
  { name: "psrc", path: "/psrc", forwardTo: "pdst", defaultParams: { lang: "es" } },
]);

pluginApi.forwardState("psrc", {});
// { name: "pdst", params: { lang: "es" }, search: {} }
```

An explicit caller value beats the layered default in **either** channel. A name
that occupies both a path slot and a query twin (`/dst/:id?id`) stays
path-owned.

> **Writing a `forwardState` interceptor?** This is the shape your `next(...)`
> returns, so the channels are already correct when you read them — inject into
> the channel the target declares, and downstream consumers (and the URL) agree.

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

This affects all methods that use forwarding internally: `buildNavigationState`, `navigate`, and `matchPath`.

> **`undefined` values introduced by interceptors are normalized away.** During `navigate`, `buildNavigateState` runs `normalizeParams()` **after** `forwardState` returns. If a plugin injects `{ ...result.params, lang: undefined }`, the `lang` key is stripped before the URL is built and before the state is stored. This makes the `undefined`-strip contract plugin-safe — see [navigate](./navigate) and [Params Contract in core README](https://github.com/greydragon888/real-router/blob/master/packages/core/README.md#params-contract) for details.

### Used Internally By

| Method                   | Calls `forwardState`? |
| ------------------------ | --------------------- |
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
