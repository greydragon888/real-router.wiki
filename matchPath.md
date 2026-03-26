# getPluginApi().matchPath

## 1. Overview

- **What it does**: Matches a URL path against the route tree and returns a `State` object
- **When to use**:
  - Popstate event with no `history.state` — plugin needs to determine the route from the URL
  - Deep link handling — resolve a URL to a route state
  - SSR initial state — match the incoming request URL to a route
- **Access**: `getPluginApi(router).matchPath(path)` — this is a plugin API method, not a router method

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.matchPath<P extends Params = Params, MP extends Params = Params>(
  path: string
): State<P, MP> | undefined
```

### Parameters

| Parameter | Type     | Required | Description                                        |
| --------- | -------- | -------- | -------------------------------------------------- |
| `path`    | `string` | Yes      | URL path to match (e.g., `/users/123?tab=profile`) |

### Return Value

- **Match found**: Frozen `State` object with route information
- **No match**: `undefined`

```typescript
// Returned State structure
{
  name: "users.profile",        // Route name
  params: { id: "123" },        // Decoded parameters
  path: "/users/123",           // URL path (possibly rewritten)
  meta: {
    id: 1,                      // Auto-generated unique ID
    params: { id: "123" },      // Parameter metadata
    options: {}                 // Navigation options (empty object)
  }
}
```

## 3. Possible Errors

| Condition           | Error                                                                   |
| ------------------- | ----------------------------------------------------------------------- |
| `path` not a string | `TypeError: [real-router] matchPath: path must be a string, got {type}` |
| Decoder throws      | Error propagated (not suppressed)                                       |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, no argument validation is performed.

`matchPath` does **not** check disposed state — it works even after `router.dispose()`.

## 4. Related Methods

| Method                                         | Description                             |
| ---------------------------------------------- | --------------------------------------- |
| [`buildState`](buildState)                     | Validate route and get segment metadata |
| [`forwardState`](forwardState)                 | Resolve forwarding and merge params     |
| [`buildPath`](buildPath)                       | Reverse operation — route name to URL   |
| [`buildNavigationState`](buildNavigationState) | Build full State without navigation     |

## 5. Behavior

### Route Decoders

If the matched route has `decodeParams`, it is applied to the matched parameters:

```typescript
import { getPluginApi, getRoutesApi } from "@real-router/core/api";

const api = getPluginApi(router);
const routesApi = getRoutesApi(router);

routesApi.add({
  name: "user",
  path: "/user/:id",
  decodeParams: (p) => ({ id: Number.parseInt(p.id, 10) }),
});

const state = api.matchPath("/user/123");
// state.params.id === 123 (number, not string)
```

### URL Decoding

Parameters are automatically URL-decoded:

```typescript
const api = getPluginApi(router);

api.matchPath("/user/%E6%97%A5%E6%9C%AC%E8%AA%9E");
// state.params.name === "日本語"
```

### Forwarding

If the matched route has `forwardTo`, the returned state reflects the target route. Forwarding is resolved through the `forwardState` function on the router internals, so plugins that override `forwardState` (e.g., `persistent-params-plugin`) can intercept during path matching.

```typescript
import { getPluginApi, getRoutesApi } from "@real-router/core/api";

const api = getPluginApi(router);
const routesApi = getRoutesApi(router);

routesApi.update("old-users", { forwardTo: "users" });
const state = api.matchPath("/old-users/123");
// state.name === "users" (forwarded)
```

### Path Normalization

When `rewritePathOnMatch: true` (default), the returned `state.path` is rebuilt via `buildPath`, applying trailing slash and query params normalization:

```typescript
const api = getPluginApi(router);

const state = api.matchPath("/user/123/");
// state.path === "/user/123" (trailing slash removed, if trailingSlash !== "always")
```

### Router Options That Affect Matching

| Option               | Effect                                                   |
| -------------------- | -------------------------------------------------------- |
| `caseSensitive`      | Whether `/Users` matches route `/users`                  |
| `trailingSlash`      | How trailing slashes are handled                         |
| `queryParamsMode`    | `"default"` accepts any params, `"strict"` only declared |
| `rewritePathOnMatch` | Whether `state.path` is rebuilt from the matched route   |

## 6. Migration

The `matchPath` method moved from the router instance to the plugin API:

```typescript
// Before
const state = router.matchPath(path);

// After
import { getPluginApi } from "@real-router/core/api";

const api = getPluginApi(router);
const state = api.matchPath(path);
```

### Plugin Example

```typescript
import { getPluginApi } from "@real-router/core/api";

import type { PluginFactory } from "@real-router/core";

const myBrowserPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);

  async function onExternalUrlChange(url: string) {
    const path = extractPath(url);
    const state = api.matchPath(path);

    if (!state) {
      router.navigateToDefault({ replace: true });
      return;
    }

    try {
      await api.navigateToState(state, router.getState(), { replace: true });
    } catch {
      // Handle navigation error
    }
  }

  return {
    onStart() {
      window.addEventListener("customnavigation", onExternalUrlChange);
    },
    teardown() {
      window.removeEventListener("customnavigation", onExternalUrlChange);
    },
  };
};
```
