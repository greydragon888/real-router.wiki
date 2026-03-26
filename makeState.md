# getPluginApi().makeState

## 1. Overview

- **What it does**: Creates a frozen `State` object with full control over all fields, including `meta.id`
- **Access**: `getPluginApi(router).makeState(...)` -- a plugin/infrastructure API, not available on the router instance directly
- **Primary use case**: Reconstructing `State` objects from serialized data (e.g., `history.state`) where the original `meta.id` must be preserved
- **Does NOT**: Check disposed state, validate route existence, resolve forwarding, run guards, or trigger navigation

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

import type { Router } from "@real-router/core";
import type { PluginApi } from "@real-router/core/api";

const api: PluginApi = getPluginApi(router);

api.makeState<P extends Params = Params, MP extends Params = Params>(
  name: string,
  params?: P,
  path?: string,
  meta?: StateMetaInput<MP>,
  forceId?: number,
): State<P, MP>
```

### Parameters

| Parameter | Type                 | Required | Description                                            |
| --------- | -------------------- | -------- | ------------------------------------------------------ |
| `name`    | `string`             | Yes      | Route name (e.g. `"users.view"`)                       |
| `params`  | `P`                  | No       | Route parameters (merged with route's `defaultParams`) |
| `path`    | `string`             | No       | URL path. Auto-generated via `buildPath` if omitted    |
| `meta`    | `StateMetaInput<MP>` | No       | State metadata (without `id` -- added automatically)   |
| `forceId` | `number`             | No       | Force a specific `meta.id` instead of auto-increment   |

### StateMetaInput Structure

```typescript
interface StateMetaInput<P extends Params = Params> {
  params: P; // Parameter source info (which segment each param came from)
}
```

`StateMetaInput` is `StateMeta` with the `id` field omitted -- `id` is assigned by `makeState` itself.

## 3. Return Value

- **Type**: `State<P, MP>` -- always returns a State object (never `undefined`)
- **Frozen**: The returned State is deeply frozen via `Object.freeze()`

```typescript
{
  name: "users.view",
  params: { id: "123" },
  path: "/users/123",
  meta: {                          // present only if `meta` argument was provided
    id: 5,                         // auto-incremented or `forceId`
    params: { "users.view": { id: "url" } },
  },
}
```

## 4. Possible Errors

| Condition                                      | Error                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| `name` is not a string                         | `TypeError: [router.makeState] Invalid name: {type}. Expected string.`         |
| `params` is not a plain object (when provided) | `TypeError: [router.makeState] Invalid params: {type}. Expected plain object.` |
| `path` is not a string (when provided)         | `TypeError: [router.makeState] Invalid path: {type}. Expected string.`         |
| `forceId` is not a number (when provided)      | `TypeError: [router.makeState] Invalid forceId: {type}. Expected number.`      |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, no argument validation is performed.

## 5. Related Methods

| Method                                         | Difference                                                                                                                              |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| [buildState](./buildState)                     | Validates route existence, resolves forwarding, returns `RouteTreeState \| undefined` with segment metadata -- no path, no frozen State |
| [forwardState](./forwardState)                 | Resolves route forwarding only -- returns `{ name, params }`                                                                            |
| [buildNavigationState](./buildNavigationState) | Full pipeline: forward + build + makeState in one call. Returns a complete frozen State or `undefined`                                  |

**Typical plugin workflow**: `buildState()` to validate and get segment metadata, then `makeState()` to assemble the final frozen State with custom `meta.id`.

## 6. Behavior

### Parameter Merging

Passed `params` are merged with the route's `defaultParams` (route defaults first, then overridden by passed params):

```typescript
// If route "admin" has defaultParams = { lang: "en" }
api.makeState("admin", { id: 123 }, "/admin");
// state.params = { lang: "en", id: 123 }
```

### Path Auto-Generation

If `path` is omitted, it is generated via `buildPath`:

```typescript
api.makeState("users.view", { id: "123" });
// state.path = "/users/123" (auto-generated)
```

### ID Assignment

The `meta.id` field is only present when the `meta` argument is provided:

```typescript
// Auto-increment (meta provided, no forceId)
api.makeState("home", {}, "/", { params: {} });
// state.meta.id = 1 (increments on each call)

// Forced ID (for history restoration)
api.makeState("home", {}, "/", { params: {} }, 999);
// state.meta.id = 999

// No meta = no ID
api.makeState("home", {}, "/");
// state.meta = undefined
```

### No Disposed Check

Unlike `navigateToState`, `setRootPath`, and `addEventListener`, `makeState` does **not** throw `ROUTER_DISPOSED` when called on a disposed router. It is a pure state factory with no side effects.

### Real-World Usage: browser-plugin

**Reconstructing state from `popstate` event** -- the `meta.id` from `history.state` must be preserved exactly:

```typescript
// packages/browser-plugin/src/utils.ts
function createStateFromEvent(evt, api, browser, options) {
  const isNewState = !isState(evt.state);

  if (isNewState) {
    return api.matchPath(browser.getLocation(options));
  }

  // Reconstruct State with exact meta.id from history
  return api.makeState(
    evt.state.name,
    evt.state.params,
    evt.state.path,
    {
      ...evt.state.meta,
      params: evt.state.meta?.params ?? {},
    },
    evt.state.meta?.id, // forceId: preserve original ID
  );
}
```

**Replacing history state** -- creating a State with a controlled `meta.id`:

```typescript
// packages/browser-plugin/src/plugin.ts
router.replaceHistoryState = (name, params = {}) => {
  const state = api.buildState(name, params);

  if (!state) {
    throw new Error(`Route "${name}" is not found`);
  }

  const builtState = api.makeState(
    state.name,
    state.params,
    router.buildPath(state.name, state.params),
    {
      params: state.meta,
    },
    1, // forceId: constant ID for replace operations
  );

  updateBrowserState(builtState, url, true, browser, options);
};
```

### When to Use

| Scenario                                  | Use makeState?                                     |
| ----------------------------------------- | -------------------------------------------------- |
| Reconstructing State from `history.state` | Yes -- need exact `meta.id`                        |
| Creating State for history replacement    | Yes -- need controlled `meta.id`                   |
| Building State for navigation             | No -- use `navigate()` or `buildNavigationState()` |
| Checking route existence                  | No -- use `buildState()`                           |

## 7. Migration

`makeState` has been moved from the router instance to the Plugin API:

```typescript
// Before
router.makeState("home", {}, "/home", meta, forceId);

// After
import { getPluginApi } from "@real-router/core/api";

const api = getPluginApi(router);
api.makeState("home", {}, "/home", meta, forceId);
```

The method signature and behavior are unchanged. Only the access path has changed.

## See Also

- [State](./State) -- State object structure
- [buildNavigationState](./buildNavigationState) -- High-level State builder (forward + build + make)
- [buildState](./buildState) -- Route validation and segment metadata
- [NavigationOptions](./NavigationOptions) -- Navigation options reference
