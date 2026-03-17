# getPluginApi().buildState

> Method for plugin authors

## Overview

`buildState` validates that a route exists, resolves any `forwardTo` chain, and returns a lightweight `RouteTreeState` containing the resolved route name, merged parameters, and segment parameter metadata. Returns `undefined` if the route does not exist.

This method is the primary way for plugins to verify route existence and obtain segment metadata before creating a full `State` via `makeState`.

## Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

import type { PluginApi } from "@real-router/core/api";
import type { RouteTreeState } from "@real-router/core";

const pluginApi: PluginApi = getPluginApi(router);

pluginApi.buildState(
  routeName: string,
  routeParams: Params
): RouteTreeState | undefined
```

## Parameters

| Parameter     | Type     | Description                                                   |
| ------------- | -------- | ------------------------------------------------------------- |
| `routeName`   | `string` | Route name to look up. Forwarding is resolved automatically.  |
| `routeParams` | `Params` | Route parameters (plain object). Merged with `defaultParams`. |

## Return Value

**Route exists** -- `RouteTreeState`:

```typescript
interface RouteTreeState {
  /** Full route name after forwarding resolution (e.g., "users.profile") */
  name: string;

  /** Merged parameters (defaultParams + routeParams) */
  params: Params;

  /** Segment parameter metadata -- maps segment names to their param sources */
  meta: RouteTreeStateMeta;
}
```

**Route does not exist** -- `undefined`.

### Segment Metadata Structure

`meta` maps each route segment's full name to a record of its parameter sources:

```typescript
// For route "users.profile" with path "/users/:userId/profile?tab"
meta = {
  users: {
    userId: "url", // Parameter extracted from URL path
  },
  "users.profile": {
    tab: "query", // Parameter extracted from query string
  },
};
```

This tells plugins which parameters are URL-based vs query-based for each route segment.

## Possible Errors

| Condition                           | Error                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| `routeName` is not a string         | `TypeError: [router.buildState] Invalid routeName: {type}. Expected string.`         |
| `routeParams` is not a plain object | `TypeError: [router.buildState] Invalid routeParams: {type}. Expected plain object.` |
| Route does not exist                | Returns `undefined` (no error)                                                       |

> **Note:** `buildState` does **not** check disposed state. It can be called on a disposed router without throwing `ROUTER_DISPOSED`.

## Related Methods

| Method                                         | Description                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [`makeState`](makeState)                       | Creates a full `State` object (does not validate route existence)                                       |
| [`forwardState`](forwardState)                 | Resolves forwarding chain and merges `defaultParams` (does not check route existence or build metadata) |
| [`buildNavigationState`](buildNavigationState) | Combines `buildState` + `makeState` + `buildPath` into a single call, returning a full `State`          |
| [`matchPath`](matchPath)                       | Matches a URL path to a route and returns a `State`                                                     |

## Behavior

### Forwarding Resolution

`buildState` calls `forwardState` internally before looking up the route. If the route has a `forwardTo` target, the returned state reflects the final target:

```typescript
import { getPluginApi, getRoutesApi } from "@real-router/core/api";

const routes = getRoutesApi(router);
routes.update("old-users", { forwardTo: "users" });

const pluginApi = getPluginApi(router);
const state = pluginApi.buildState("old-users", { id: "1" });
// state.name === "users" (forwarded)
```

### Non-Existent Route

Returns `undefined` instead of throwing:

```typescript
const pluginApi = getPluginApi(router);
const state = pluginApi.buildState("unknown.route", {});
// state === undefined
```

### Typical Plugin Workflow

Plugins use `buildState` to validate and gather metadata, then `makeState` to create the final `State`:

```typescript
import { getPluginApi } from "@real-router/core/api";

import type { Router, PluginFactory } from "@real-router/core";

const myPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);

  return {
    onStart() {
      // 1. Validate route and get metadata
      const treeState = api.buildState(name, params);

      if (!treeState) {
        throw new Error(`Route "${name}" not found`);
      }

      // 2. Create full State with segment metadata
      const state = api.makeState(
        treeState.name,
        treeState.params,
        router.buildPath(treeState.name, treeState.params),
        {
          params: treeState.meta,
          options: {},
        },
      );
    },
  };
};
```

### Comparison with Other State-Building Methods

| Aspect                | `buildState`                  | `makeState`     | `forwardState` |
| --------------------- | ----------------------------- | --------------- | -------------- |
| Route existence check | Yes                           | No              | No             |
| Forwarding resolution | Yes                           | No              | Yes            |
| Segment metadata      | Yes                           | No              | No             |
| Custom meta.id        | No                            | Yes (`forceId`) | No             |
| Returns               | `RouteTreeState \| undefined` | `State`         | `SimpleState`  |

## Migration

`buildState` has moved from the router instance to the plugin API:

```typescript
// Before (removed)
const state = router.buildState("route", params);

// After
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
const state = pluginApi.buildState("route", params);
```

The return type has also changed:

| Change              | Before                   | After                                  |
| ------------------- | ------------------------ | -------------------------------------- |
| Access              | `router.buildState(...)` | `getPluginApi(router).buildState(...)` |
| Return on not found | `null`                   | `undefined`                            |
| Return type         | `State`                  | `RouteTreeState`                       |

Update null checks accordingly:

```typescript
// Before
const state = router.buildState("route", {});
if (state === null) handleNotFound();

// After
const pluginApi = getPluginApi(router);
const state = pluginApi.buildState("route", {});
if (!state) handleNotFound();
```
