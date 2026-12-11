# getRoutesApi().get

## 1. Overview

- **What it does**: Retrieves route configuration by name. Two complementary methods:
  - `.get(name)` -- returns the full enriched `Route` object (name, path, children, forwardTo, defaultParams, defaultSearch, decodeParams, encodeParams, canActivate, canDeactivate)
  - `pluginApi.getRouteConfig(name)` -- returns only the custom (non-standard) fields attached to a route (moved to Plugin API, see [getPluginApi])
- **When to use**:
  - Inspecting full route configuration at runtime
  - Debugging routing setup
  - Checking route existence with details (prefer [`.has`](hasRoute) for existence-only checks)
  - Getting children information
  - Reading custom metadata attached to routes (`pluginApi.getRouteConfig`, via [getPluginApi])
  - Accessing route config from plugins (e.g. in `onTransitionSuccess`)

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import type { Router, Route } from "@real-router/core";
import { getRoutesApi, getPluginApi } from "@real-router/core/api";
import type { RoutesApi } from "@real-router/core/api";

const routesApi: RoutesApi = getRoutesApi(router);
const pluginApi = getPluginApi(router);

// Full route object
routesApi.get(name: string): Route<Dependencies> | undefined

// Custom config fields only (Plugin API)
pluginApi.getRouteConfig(name: string): Record<string, unknown> | undefined
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi, getPluginApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);
const pluginApi = getPluginApi(router);

// Getting a simple route
const homeRoute = routesApi.get("home");
// { name: "home", path: "/" }

// Getting a route with configuration
const usersRoute = routesApi.get("users");
// {
//   name: "users",
//   path: "/users",
//   defaultParams: { page: 1 },
//   canActivate: [Function]
// }

// Getting a nested route
const profileRoute = routesApi.get("users.profile");
// { name: "profile", path: "/:id" }

// Getting a route with children
const sectionRoute = routesApi.get("section");
// {
//   name: "section",
//   path: "/section",
//   children: [
//     { name: "list", path: "/list" },
//     { name: "view", path: "/:id" }
//   ]
// }

// Checking existence with details
const route = routesApi.get("maybeExists");
if (route) {
  console.log(`Route exists: ${route.path}`);
}

// Getting custom config fields (Plugin API)
const config = pluginApi.getRouteConfig("dashboard");
// { analyticsPage: "Dashboard", abortRequest: [{ url: "api/**" }] }
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name to look up
- **Allowed values**: Valid route name (regex `^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)*$`)
- **Dot-notation**: Supported for nested routes

| Value             | Behavior                            |
| ----------------- | ----------------------------------- |
| `"home"`          | Searches for `home` route           |
| `"users.profile"` | Searches for nested `users.profile` |
| `"nonexistent"`   | Returns `undefined`                 |
| `""`              | Returns `undefined` (root node)     |

## 4. Return Value

### `.get(name)`

- **Type**: `Route<Dependencies> | undefined`
- **`undefined`**: Route not found
- **Route object**: Full enriched route configuration

#### Route Structure

| Field            | Type                                        | Description                              |
| ---------------- | ------------------------------------------- | ---------------------------------------- |
| `name`           | `string`                                    | Route name (short, without dot-notation) |
| `path`           | `string`                                    | URL path of the route                    |
| `children?`      | `Route[]`                                   | Nested routes (if any)                   |
| `forwardTo?`     | `string \| ForwardToCallback<Dependencies>` | Route name or callback for redirect      |
| `defaultParams?` | `Params`                                    | Path-channel defaults                    |
| `defaultSearch?` | `SearchParams`                              | Query-channel defaults                   |
| `decodeParams?`  | `(channels: UrlChannels) => ParamsSearch`   | Decoder — receives the URL's `{ params, search }`, returns state values |
| `encodeParams?`  | `(channels: ParamsSearch) => ParamsSearch`  | Encoder — receives the state's `{ params, search }`, returns what the URL prints |
| `canActivate?`   | `GuardFnFactory<Dependencies>`              | Activation guard factory                 |
| `canDeactivate?` | `GuardFnFactory<Dependencies>`              | Deactivation guard factory               |

#### Return Value Examples

<!-- doc-code: skip — route objects as get() prints them; [Function] stands for a function -->
```typescript
// Simple route
{ name: "home", path: "/" }

// Route with configuration
{
  name: "users",
  path: "/users/:id",
  defaultParams: { page: 1 },
  decodeParams: [Function],
  encodeParams: [Function],
  canActivate: [Function],
  canDeactivate: [Function],
  forwardTo: "newUsers"
}

// Route with children
{
  name: "section",
  path: "/section",
  children: [
    { name: "list", path: "/list" },
    { name: "view", path: "/:id", defaultParams: { tab: "info" } }
  ]
}
```

### getRouteConfig (Plugin API)

> `getRouteConfig` has moved from `getRoutesApi` to `getPluginApi`. Use `getPluginApi(router).getRouteConfig(name)` to read custom route fields.

- **Type**: `Record<string, unknown> | undefined`
- **`undefined`**: Route not found, or route has no custom fields
- **Object**: Only the non-standard fields (everything except the members `Route` declares: `name`, `path`, `children`, `canActivate`, `canDeactivate`, `forwardTo`, `encodeParams`, `decodeParams`, `defaultParams`, `defaultSearch`)

> ⚠ **`defaultSearch` used to come back here, and no longer does (#1738).** It is a
> core config field — the query-channel twin of `defaultParams` — and it was
> missing from the set core classifies against, so for 33 releases (0.82.0 through
> 0.92.1) it was filed as a custom field and appeared in this object alongside your
> own. It is a standard field now: `getRouteConfig()` returns your fields only, and
> a route whose sole extra field was `defaultSearch` gets `undefined` back. Read a
> route's own query defaults through `getRoutesApi(router).get(name).defaultSearch`
> — which was always the correct door and is unchanged. If you wrote a plugin that
> iterated this object and skipped the key by hand, the workaround is now dead code.

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

// Route added with custom fields
routesApi.add({
  name: "dashboard",
  path: "/dashboard",
  analyticsPage: "Dashboard",
  abortRequest: [{ url: "api/**" }],
} as never);

pluginApi.getRouteConfig("dashboard");
// { analyticsPage: "Dashboard", abortRequest: [{ url: "api/**" }] }

// Route with only standard fields
routesApi.add({ name: "basic", path: "/basic" });
pluginApi.getRouteConfig("basic"); // undefined

// Non-existent route
pluginApi.getRouteConfig("nonexistent"); // undefined
```

## 5. Possible Errors

### `.get(name)` -- validates route name format (requires [@real-router/validation-plugin](./validation-plugin))

| Condition                 | Error       | Message                         |
| ------------------------- | ----------- | ------------------------------- |
| `name` not string         | `TypeError` | Route name must be a string     |
| Whitespace-only           | `TypeError` | `[router.getRoute] Route name cannot contain only whitespace` |
| Not a route name — a space, a Unicode letter, a segment starting with a digit, a leading, trailing or doubled dot | `TypeError` | `[router.getRoute] Invalid route name "{name}". Each segment must start with a letter or underscore, followed by letters, numbers, underscores, or hyphens. Segments are separated by dots (e.g., "users.profile").` |
| Exceeds 10000 characters  | `TypeError` | `[router.getRoute] Route name exceeds maximum length of 10000 characters. This is a technical safety limit.` |

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter([]);
const routesApi = getRoutesApi(router);

// Validation errors
routesApi.get(123 as any); // TypeError: not a string
routesApi.get(null as any); // TypeError: not a string
routesApi.get("   "); // TypeError: whitespace-only
routesApi.get(".users"); // TypeError: leading dot
routesApi.get("users."); // TypeError: trailing dot
routesApi.get("users..id"); // TypeError: consecutive dots
routesApi.get("123users"); // TypeError: starts with digit
routesApi.get("маршрут"); // TypeError: Unicode
```

### `pluginApi.getRouteConfig(name)` -- no validation, no errors

`getRouteConfig` does not validate the route name and never throws. It returns `undefined` for any name that does not correspond to an existing route with custom fields.

## 6. Related Methods

| Method                                 | When to use                             |
| -------------------------------------- | --------------------------------------- |
| [`getRoutesApi().has`](hasRoute)       | Quick existence check (without details) |
| [`getRoutesApi().add`](addRoute)       | Adding routes                           |
| [`getRoutesApi().remove`](removeRoute) | Removing routes                         |
| [`getRoutesApi().update`](updateRoute) | Updating route configuration            |
| [`getRoutesApi().clear`](clearRoutes)  | Removing all routes                     |

### Comparison: `.get()` vs `.has()` vs `.getRouteConfig()`

| Aspect         | `.get()`               | `.has()`        | `.getRouteConfig()`    |
| -------------- | ---------------------- | --------------- | ---------------------- |
| API            | RoutesApi              | RoutesApi       | PluginApi              |
| Return type    | `Route \| undefined`   | `boolean`       | `Record \| undefined`  |
| Validates name | Yes                    | Yes             | No                     |
| Performance    | Creates new object     | O(1) lookup     | O(1) lookup            |
| Use case       | Full config inspection | Existence check | Custom metadata access |

## 7. Behavior

### Main Scenarios

- **Non-existent route**: Returns `undefined` (no throw)
- **Basic route**: Returns `{ name, path }`
- **Nested route**: Searched by dot-notation
- **Children**: Includes recursively enriched children array

### Test Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter([]);
const routesApi = getRoutesApi(router);

// Non-existent route
expect(routesApi.get("nonexistent")).toBeUndefined();

// Basic route
routesApi.add({ name: "members", path: "/members" });
expect(routesApi.get("members")).toStrictEqual({
  name: "members",
  path: "/members",
});

// Nested route
routesApi.add({
  name: "team",
  path: "/team",
  children: [{ name: "profile", path: "/:id" }],
});
expect(routesApi.get("team.profile")).toStrictEqual({
  name: "profile",
  path: "/:id",
});

// With children
routesApi.add({
  name: "people",
  path: "/people",
  children: [
    { name: "list", path: "/list" },
    { name: "view", path: "/:id" },
  ],
});
const route = routesApi.get("people");
expect(route?.children).toHaveLength(2);
expect(route?.children?.[0]).toStrictEqual({ name: "list", path: "/list" });
```

### Configuration Properties

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";
import type {
  ForwardToCallback,
  ParamsSearch,
  UrlChannels,
} from "@real-router/core";

interface Deps {
  config: { target: string };
}

const router = createRouter<Deps>([], {}, { config: { target: "target" } });
const routesApi = getRoutesApi(router);

// forwardTo (static)
routesApi.add({ name: "target", path: "/target" });
routesApi.add({ name: "source", path: "/source", forwardTo: "target" });
expect(routesApi.get("source")?.forwardTo).toBe("target");

// forwardTo (dynamic) -- returns the function reference
const fn: ForwardToCallback<Deps> = (getDep) => getDep("config").target;
routesApi.add({ name: "dynamic", path: "/dynamic", forwardTo: fn });
expect(routesApi.get("dynamic")?.forwardTo).toBe(fn);

// defaultParams — path channel (here: keys the route declares nowhere,
// which stay app-level data in the params bag)
routesApi.add({
  name: "accounts",
  path: "/accounts",
  defaultParams: { page: 1, limit: 10 },
});
expect(routesApi.get("accounts")?.defaultParams).toStrictEqual({
  page: 1,
  limit: 10,
});

// defaultSearch — query channel, for names the route declares with `?`
routesApi.add({
  name: "catalog",
  path: "/catalog?sort",
  defaultSearch: { sort: "asc" },
});
expect(routesApi.get("catalog")?.defaultSearch).toStrictEqual({ sort: "asc" });

// decodeParams — receives the URL's two channels (a path slot is a string) and
// returns state values
const decoder = ({ params, search }: UrlChannels) => ({
  params: { ...params, id: Number(params.id) },
  search,
});
routesApi.add({ name: "items", path: "/items/:id", decodeParams: decoder });
expect(routesApi.get("items")?.decodeParams).toBe(decoder); // the function you registered
expect(
  routesApi.get("items")?.decodeParams?.({ params: { id: "42" }, search: {} }),
).toStrictEqual({ params: { id: 42 }, search: {} });

// encodeParams — receives the state's two channels, returns what the URL prints
const encoder = ({ params, search }: ParamsSearch) => ({
  params: { ...params, id: `encoded-${params.id}` },
  search,
});
routesApi.add({
  name: "products",
  path: "/products/:id",
  encodeParams: encoder,
});
expect(routesApi.get("products")?.encodeParams).toBe(encoder);
expect(
  routesApi.get("products")?.encodeParams?.({ params: { id: "123" }, search: {} }),
).toStrictEqual({ params: { id: "encoded-123" }, search: {} });

// canActivate
const guardFactory = () => () => true;
routesApi.add({
  name: "protected",
  path: "/protected",
  canActivate: guardFactory,
});
expect(routesApi.get("protected")?.canActivate).toBe(guardFactory);

// canDeactivate
const deactivateGuard = () => () => false;
routesApi.add({
  name: "editor",
  path: "/editor",
  canDeactivate: deactivateGuard,
});
expect(routesApi.get("editor")?.canDeactivate).toBe(deactivateGuard);
```

### Children Enrichment

```typescript
// Children are recursively enriched with their configuration
const childGuard = () => () => true;

routesApi.add({
  name: "staff",
  path: "/staff",
  children: [
    {
      name: "profile",
      path: "/:id",
      defaultParams: { tab: "info" },
      canActivate: childGuard,
    },
  ],
});

const route = routesApi.get("staff");
expect(route?.children?.[0]?.defaultParams).toStrictEqual({ tab: "info" });
expect(route?.children?.[0]?.canActivate).toBe(childGuard);

// Deep nesting (10 levels) works correctly
```

### Custom Config (`getRouteConfig`)

> `getRouteConfig` is now part of **Plugin API**. Use `getPluginApi(router)` to access it.

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi, getPluginApi } from "@real-router/core/api";

const router = createRouter([
  { name: "home", path: "/", analyticsPage: "Home" } as never,
]);
const routesApi = getRoutesApi(router);
const pluginApi = getPluginApi(router);

// Custom fields from initial routes
pluginApi.getRouteConfig("home");
// { analyticsPage: "Home" }

// Custom fields from dynamically added routes
routesApi.add({
  name: "dashboard",
  path: "/dashboard",
  analyticsPage: "Dashboard",
  abortRequest: [{ url: "api/**" }],
} as never);
pluginApi.getRouteConfig("dashboard");
// { analyticsPage: "Dashboard", abortRequest: [{ url: "api/**" }] }

// Nested route custom fields use dot-notation
routesApi.add({
  name: "users",
  path: "/users",
  children: [
    { name: "profile", path: "/:id", analyticsPage: "Profile" } as never,
  ],
} as never);
pluginApi.getRouteConfig("users.profile");
// { analyticsPage: "Profile" }

// Preserved after updateRoute
routesApi.update("dashboard", { defaultParams: { lang: "en" } });
pluginApi.getRouteConfig("dashboard");
// { analyticsPage: "Dashboard", abortRequest: [{ url: "api/**" }] }

// Cleared after removeRoute
routesApi.remove("dashboard");
pluginApi.getRouteConfig("dashboard"); // undefined

// Cleared after clearRoutes
routesApi.clear();
pluginApi.getRouteConfig("home"); // undefined

// Accessing config from a plugin
router.usePlugin(() => ({
  onTransitionSuccess: (toState) => {
    const config = getPluginApi(router).getRouteConfig(toState.name);
    if (config?.analyticsPage) {
      trackPageView(config.analyticsPage as string);
    }
  },
}));
```

### Isolation (Sanitization)

```typescript
// Custom properties are NOT returned by .get() — use pluginApi.getRouteConfig() for those
routesApi.add({
  name: "custom",
  path: "/custom",
  customField: "value",
  meta: { auth: true },
} as never);

const route = routesApi.get("custom");
expect(route).toStrictEqual({ name: "custom", path: "/custom" });
expect((route as any).customField).toBeUndefined();
expect((route as any).meta).toBeUndefined();

// Custom fields are available via getRouteConfig (Plugin API)
const config = getPluginApi(router).getRouteConfig("custom");
expect(config).toStrictEqual({ customField: "value", meta: { auth: true } });
```

### Immutability

```typescript
// New object on each call (no caching)
const route1 = routesApi.get("route");
const route2 = routesApi.get("route");
expect(route1).not.toBe(route2); // different references
expect(route1).toStrictEqual(route2); // equal values

// Mutating result doesn't affect router
const route = routesApi.get("immutable");
if (route) {
  route.path = "/mutated";
  route.defaultParams = { mutated: true };
}

const fresh = routesApi.get("immutable");
expect(fresh?.path).toBe("/immutable"); // original unchanged
expect(fresh?.defaultParams).toStrictEqual({ original: true });

// Mutating children array doesn't affect router
const parent = routesApi.get("parent");
parent?.children?.push({ name: "fake", path: "/fake" });

const freshParent = routesApi.get("parent");
// Original children preserved
```

### Edge Cases

- **Empty string `""`**: Returns `undefined` (root node is not a named route)
- **System prefix `@@`**: Works for system routes (`@@router/UNKNOWN`)
- **100+ children**: Handled correctly
- **10 levels nesting**: Works for deep nesting
- **Absolute path marker `~`**: Reconstructed (`~/absolute-child`)
- **During navigation**: Works correctly during active navigation
- **After `routesApi.remove()`**: Returns `undefined`
- **After `routesApi.clear()`**: Returns `undefined`
- **After `router.dispose()`**: `getRouteConfig` returns `undefined`; `get` returns `undefined`

### Guarantees

- `.get()` does not modify router state
- `.get()` returns new object on each call
- Mutating the returned object does not affect router
- Includes all registered configurations (defaultParams, defaultSearch, decoders, encoders, guards, forwardTo)
- Children are recursively enriched with their configurations
- Custom properties are not returned by `.get()` (sanitization) -- use `pluginApi.getRouteConfig()` instead
- `pluginApi.getRouteConfig()` does not throw on any input
