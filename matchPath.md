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

pluginApi.matchPath<P extends Params = Params>(
  path: string
): State<P> | undefined
```

> **An own `__proto__` key in the URL is DROPPED, never thrown.** A URL is not
> your code, and `matchPath` must never throw on input — a link from anywhere
> would otherwise crash a `popstate` handler. The key is removed from the query
> bag and the rest of the URL matches normally. The same happens to a bag YOU
> write: it is dropped there too, not refused.
>
> ⚠ Under `queryParamsMode: "strict"` that URL does not match at all — but for
> the ordinary reason, not this one: strict rejects any key the route does not
> declare, and `__proto__` is no exception to that rule.
>
> ⚠ **A route's own `decodeParams` runs BEFORE the drop, and sees the key.**
> Measured on `/p?a=1&__proto__=2` with `queryParamsMode: "loose"`: the
> decoder's `search` has own keys `["a", "__proto__"]`, the committed
> `state.search` has `["a"]`. The bag is not yours in transit — the router
> PARSED it out of the URL and built it, and the parser creates that own key
> deliberately, because writing it any other way would swap the parsed object's
> own prototype (#855 / #1293). The drop then happens further down, at the
> channel entry.
>
> ⚠ **This is an open asymmetry, not a stated contract — tracked as #1904.** The
> sibling codec on the same route config, `encodeParams`, never sees the key:
> measured, it is already gone by the time the encoder runs, on every direction.
> The decision recorded on #1904 is that core must hand the decoder an
> already-clean bag; until that ships, treat what `decodeParams` receives as
> unfiltered. A decoder that MERGES it into an object of its own with
> `Object.assign` (or a `for…in` copy) has that object's prototype replaced,
> silently — `?__proto__` alone parses to `null` and `?__proto__=1&__proto__=2`
> to an array, and the inherited setter accepts both. A spread or
> `Object.fromEntries` is safe — both DEFINE. (`putField` / `copyFields` from
> `@real-router/core/utils` do the same job, but that subpath is **not yet
> released**: it ships with the next `@real-router/core`, and `0.99.0` has four
> subpaths — `.`, `./types`, `./api`, `./validation`.)

### Parameters

| Parameter | Type     | Required | Description                                        |
| --------- | -------- | -------- | -------------------------------------------------- |
| `path`    | `string` | Yes      | URL path to match (e.g., `/users/123?tab=profile`) |

### Return Value

- **Match found**: Frozen `State` object with route information
- **No match**: `undefined`

```typescript
// Returned State structure — matching /users/123?tab=profile
{
  name: "users.profile",           // Route name
  params: { id: "123" },           // Path channel — decoded slots
  search: { tab: "profile" },      // Query channel — parsed query
  path: "/users/123?tab=profile",  // URL path (possibly rewritten)
  context: {},                     // Plugin namespaces
  transition: { … },               // TransitionMeta
}
// Segment parameter metadata is stored internally (WeakMap), not on the State object
```

## 3. Possible Errors

| Condition           | Error                                                             |
| ------------------- | ----------------------------------------------------------------- |
| `path` not a string | `TypeError: [router.matchPath] path must be a string, got {type}` |
| Decoder throws      | Error propagated (not suppressed)                                 |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin there is no argument check, so a non-string reaches the matcher and fails there instead — measured, `matchPath(42)` in bare core throws `TypeError: path.codePointAt is not a function`.

`matchPath` does **not** check disposed state — calling it after `router.dispose()` does not throw. It returns `undefined` for every path, though: disposal tears the route tree down, so there is nothing left to match.

## 4. Related Methods

| Method                                         | Description                           |
| ---------------------------------------------- | ------------------------------------- |
| [`forwardState`](forwardState)                 | Resolve forwarding and merge params   |
| [`buildPath`](buildPath)                       | Reverse operation — route name to URL |
| [`buildNavigationState`](buildNavigationState) | Build full State without navigation   |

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

When `rewritePathOnMatch: true` (default), the returned `state.path` is rebuilt via `buildPath`, applying `forwardTo` aliases, encoders, `defaultParams` (path channel), `defaultSearch` (query channel), and trailing-slash normalization:

```typescript
const api = getPluginApi(router);

const state = api.matchPath("/user/123/");
// With trailingSlash: "never"    → state.path === "/user/123"
// With trailingSlash: "always"   → state.path === "/user/123/"
// With trailingSlash: "preserve" (default) → state.path === "/user/123/" — the source path's trailing-slash wins
```

The `"preserve"` case is honoured even though the matcher builds the canonical path without a trailing slash: the source path's trailing-slash choice is re-attached afterwards. See [RouterOptions — trailingSlash](./RouterOptions#trailingslash).

### Router Options That Affect Matching

| Option               | Effect                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `caseSensitive`      | Whether `/Users` matches route `/users`                                                                                                                                                                                                                                                                                                                                          |
| `trailingSlash`      | How trailing slashes are handled                                                                                                                                                                                                                                                                                                                                                 |
| `queryParamsMode`    | Governs both MATCHING and what becomes state. `"strict"` rejects a URL carrying an undeclared query key; `"default"` still matches it but **drops** the key from `state.search`; `"loose"` keeps it. A key the mode does not print never enters `state.search`, so `state.search` only ever holds what `state.path` shows — see [RouterOptions](./RouterOptions#queryparamsmode) |
| `rewritePathOnMatch` | Whether `state.path` is rebuilt from the matched route                                                                                                                                                                                                                                                                                                                           |
