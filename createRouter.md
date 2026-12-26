# createRouter

## 1. Overview

- **What it does**: Factory function for creating a new router instance. Assembles the router from modules (routes, options, dependencies, plugins, observability).
- **When to use**:
  - When initializing the application to create a single router instance
  - When creating isolated routers in tests
  - In micro-frontend architecture for each application

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
createRouter<Dependencies extends DefaultDependencies = DefaultDependencies>(
  routes?: Route<Dependencies>[],
  options?: Partial<Options<Dependencies>>,
  dependencies?: Dependencies
): Router<Dependencies>
```

### Types

```typescript
type DefaultDependencies = object;

interface Route<Dependencies extends DefaultDependencies = DefaultDependencies> {
  name: string; // Route name — no dots; nesting via children builds "users.profile"
  path: string; // URL path pattern
  children?: Route<Dependencies>[]; // Nested routes
  canActivate?: GuardFnFactory<Dependencies>; // Activation guard
  canDeactivate?: GuardFnFactory<Dependencies>; // Deactivation guard (e.g., unsaved changes)
  forwardTo?: string | ForwardToCallback<Dependencies>; // Redirect to another route (static or dynamic)
  encodeParams?: (channels: ParamsSearch) => ParamsSearch; // state → URL, { params, search }
  decodeParams?: (channels: UrlChannels) => ParamsSearch; // URL → state
  defaultParams?: Params; // path-channel defaults
  defaultSearch?: SearchParams; // query-channel defaults
  [key: string]: unknown; // custom fields are preserved on the route
}

interface Options<Dependencies extends DefaultDependencies = DefaultDependencies> {
  defaultRoute: string | DefaultRouteCallback<Dependencies>; // (getDependency) => string. Default: ""
  defaultParams: Params | DefaultParamsCallback<Dependencies>; // (getDependency) => Params. Default: {}
  defaultSearch: SearchParams | DefaultSearchCallback<Dependencies>; // (getDependency) => SearchParams. Default: {}
  trailingSlash: "strict" | "never" | "always" | "preserve"; // Default: "preserve"
  caseSensitive: boolean; // Default: true (opt-in insensitive path matching)
  urlParamsEncoding: "default" | "uri" | "uriComponent" | "none"; // Default: "default"
  queryParamsMode: QueryParamsMode; // Default: "loose"
  queryParams?: QueryParamsOptions;
  allowNotFound: boolean; // Default: true
  rewritePathOnMatch: boolean; // Default: true
  logger?: Partial<LoggerConfig>; // Logger configuration
  limits?: Partial<LimitsConfig>; // Resource limits
}

// Logger configuration
interface LoggerConfig {
  level: "all" | "warn-error" | "error-only" | "none"; // Default: "all"
  callback?: (
    level: "log" | "warn" | "error",
    context: string,
    message: string,
    ...args: unknown[]
  ) => unknown;
  callbackIgnoresLevel?: boolean; // Default: false
}
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";

// Minimal router
const router = createRouter();
```

```typescript
// With routes
const router = createRouter([
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [{ name: "profile", path: "/:id" }], // → users.profile at /users/:id
  },
]);
```

```typescript
// With nested routes using children
const router = createRouter([
  {
    name: "home",
    path: "/home",
    children: [
      { name: "dashboard", path: "/dashboard" },
      { name: "settings", path: "/settings" },
    ],
  },
]);
```

```typescript
// With options
const router = createRouter([{ name: "home", path: "/" }], {
  defaultRoute: "home",
  trailingSlash: "never",
  allowNotFound: false,
});
```

```typescript
// With dependencies
interface AppDependencies {
  store: Store;
  api: ApiClient;
}

const router = createRouter<AppDependencies>(routes, options, { store, api });
```

## 3. Parameters

### `routes` (optional)

- **Type**: `Route<Dependencies>[]`
- **Default**: `[]`
- **Purpose**: Array of route configurations
- **Format**: hierarchical with `children` — a route name cannot contain a dot, and nesting builds the full name (`home.dashboard`)
- **Error behavior**:
  - Duplicate route names — `Error`
  - Same paths for different routes — `Error`, except two index routes at one place (`""`, a query-only path such as `"?x"`, or `"/"` under one parent): the later one takes the URL
  - An [absolute (`~`) path](./Route#absolute-paths) that leaves out a `:param` bound above it — `Error`

### `options` (optional)

- **Type**: `Partial<Options>`
- **Default**: `{}`
- **Purpose**: Router behavior configuration

| Option               | Type                                             | Default      | Description                 |
| -------------------- | ------------------------------------------------ | ------------ | --------------------------- |
| `defaultRoute`       | `string` or `(getDependency) => string`          | `""`         | Default route               |
| `defaultParams`      | `Params` or `(getDependency) => Params`          | `{}`         | Path-channel parameters for `defaultRoute` |
| `defaultSearch`      | `SearchParams` or `(getDependency) => SearchParams` | `{}`      | Query-channel parameters for `defaultRoute` |
| `trailingSlash`      | `"strict" \| "never" \| "always" \| "preserve"`  | `"preserve"` | Trailing slash handling     |
| `caseSensitive`      | `boolean`                                        | `true`       | Case-sensitive path matching (insensitive is opt-in) |
| `urlParamsEncoding`  | `"default" \| "uri" \| "uriComponent" \| "none"` | `"default"`  | URL parameter encoding      |
| `queryParamsMode`    | `QueryParamsMode`                                | `"loose"`    | Query parameters mode       |
| `queryParams`        | `QueryParamsOptions`                             | [the format defaults](./RouterOptions#queryparams) | Query parsing settings      |
| `allowNotFound`      | `boolean`                                        | `true`       | Commit `UNKNOWN_ROUTE` for an unmatched URL |
| `rewritePathOnMatch` | `boolean`                                        | `true`       | Rewrite path on match       |
| `logger`             | `Partial<LoggerConfig>`                          | `undefined`  | Logger configuration — **per router**, see below |
| `limits`             | `Partial<LimitsConfig>`                          | `undefined`  | Resource limits             |

### `dependencies` (optional)

- **Type**: `Dependencies` (generic)
- **Default**: `{}`
- **Purpose**: Dependencies object available in guards and plugins
- **Usage**: Via `getDependency()` callback in `canActivate` guards and plugin factories

## 4. Logger Configuration

Every router builds its own isomorphic logger, which works in the browser, in Node.js, and in environments without `console`. Configuration is per instance: nothing is shared between routers, and creating a second router does not disturb the first.

### Logger Options

| Option                 | Type                                              | Default | Description                                    |
| ---------------------- | ------------------------------------------------- | ------- | ---------------------------------------------- |
| `level`                | `"all" \| "warn-error" \| "error-only" \| "none"` | `"all"` | Log level threshold                            |
| `callback`             | `(level, context, message, ...args) => unknown`   | —       | Custom callback for log processing             |
| `callbackIgnoresLevel` | `boolean`                                         | `false` | Callback receives all logs regardless of level |

### Level Thresholds

| Level          | `log()` | `warn()` | `error()` |
| -------------- | ------- | -------- | --------- |
| `"all"`        | ✅      | ✅       | ✅        |
| `"warn-error"` | ❌      | ✅       | ✅        |
| `"error-only"` | ❌      | ❌       | ✅        |
| `"none"`       | ❌      | ❌       | ❌        |

### Logger Examples

```typescript
import { createRouter } from "@real-router/core";

// Suppress all logs except errors
const router = createRouter(routes, {
  logger: {
    level: "error-only",
  },
});
```

```typescript
// Production: disable console, send errors to Sentry
const router = createRouter(routes, {
  logger: {
    level: "none", // No console output
    callback: (level, context, message) => {
      if (level === "error") {
        Sentry.captureMessage(`[${context}] ${message}`);
      }
    },
    callbackIgnoresLevel: true, // Callback receives all logs
  },
});
```

> A `start()` rejection your code handles does not reach `callback`: the router logs one only when nothing subscribed to the promise `start()` returned, except in the one build [RouterOptions → logger](RouterOptions#logger) names.

```typescript
// Development: log everything with custom formatting
const router = createRouter(routes, {
  logger: {
    level: "all",
    callback: (level, context, message) => {
      analytics.track("router_log", { level, context, message });
    },
  },
});
```

## 5. Return Value

- **Type**: `Router<Dependencies>`
- **Description**: Fully configured router instance
- **Router methods** (18 public methods on the instance):
  - Lifecycle: `start()`, `stop()`, `dispose()`, `isActive()`
  - Navigation: `navigate()`, `navigateToDefault()`, `navigateToNotFound()`, `canNavigateTo()`
  - State: `getState()`, `getPreviousState()`, `areStatesEqual()`
  - Routes: `buildPath()`, `isActiveRoute()`, `shouldUpdateNode()`
  - Subscription: `subscribe()`, `subscribeLeave()`, `isLeaveApproved()`
  - Plugins: `usePlugin()`
- **Standalone API functions** (tree-shakeable, not on the router instance):
  - `getRoutesApi(router)` — route CRUD: `add()`, `remove()`, `update()`, `clear()`, `replace()`, `has()`, `get()`, plus `subscribeChanges()` for tree-mutation events
  - `getDependenciesApi(router)` — dependency CRUD: `get()`, `getAll()`, `set()`, `setAll()`, `remove()`, `reset()`, `has()`
  - `getLifecycleApi(router)` — guard management: `addActivateGuard()`, `addDeactivateGuard()`, `removeActivateGuard()`, `removeDeactivateGuard()`
  - `getPluginApi(router)` — plugin internals: `matchPath()`, `forwardState()`, `addEventListener()`, `getOptions()`, etc.
  - `cloneRouter(router)` — SSR cloning

## 6. Side Effects

- **Config object creation**: Internal `Config` is initialized with `decoders`, `encoders`, `defaultParams`, `forwardMap`
- **Logger configuration**: `options.logger` configures **this router's own logger** — routers do not share one. Two routers created with different callbacks each log through their own, in creation order or any other. So in SSR you may configure per request: a clone inherits the base's resolved config and can override it per call (see [clone](./clone)). The caller's `options` object is read, not mutated. See [RouterOptions › `logger`](./RouterOptions#logger).

## 7. Possible Errors

| Condition                       | Error Type  | Message                                                     |
| ------------------------------- | ----------- | ----------------------------------------------------------- |
| Duplicate route names           | `Error`     | `[router.addRoute] Duplicate route "{name}" in batch`       |
| Same paths for different routes, except index routes | `Error` | `[router] Duplicate route path: routes "{earlier}" and "{later}" resolve to the same URL` |
| An absolute (`~`) path leaves out a `:param` bound above it | `Error` | `[router] Path "{path}" of route "{name}" drops ':{param}' (bound by "{pathAbove}")` |
| Route `name` is not a string    | `TypeError` | `[router.addRoute] Route name must be a string, got {type}` |
| Reserved `@@` route name        | `Error`     | `[router.addRoute] Route name "{name}" uses the reserved "@@" prefix` |
| Circular `forwardTo` in the initial routes | `Error` | `[router] Circular forwardTo: {chain}` |
| `forwardTo` chain longer than the cap | `Error` | `[router] forwardTo chain exceeds maximum depth ({max}): {chain}` |
| String `forwardTo` that names none of the initial routes | `Error` | `[router] forwardTo target "{target}" does not exist for route "{name}"` |

> **All eight run bare-core**, and for the constructor that is the only layer
> there is: `@real-router/validation-plugin` installs through `router.usePlugin()`,
> i.e. **after** the initial route array has already been built, so it never sees
> it. The non-string message is the plugin's own wording, so a route table
> assembled at runtime (a CMS, a filesystem walk, JSON) reports the same error
> whether or not the plugin is registered.

## 8. Related Methods

| Method / Function                            | When to use                 |
| -------------------------------------------- | --------------------------- |
| `router.start()`                             | Start router after creation |
| `getRoutesApi(router).add()`                 | Add routes after creation   |
| `router.usePlugin()`                         | Connect plugins             |
| `getLifecycleApi(router).addActivateGuard()` | Add activation guards       |

## 9. Behavior

### Main Scenarios

- **Empty call**: `createRouter()` without arguments creates a valid router
- **Nested routes**: `children` are converted to a flat structure with full names (`home.dashboard` → `/home/dashboard`)
- **Options merge**: Provided options are merged with defaults

### Test Examples

```typescript
import { createRouter } from "@real-router/core";

// Minimal router
expect(() => createRouter()).not.toThrowError();

// Nested routes with children. A flat dotted name like "home.dashboard" is
// REJECTED — with or without the validation plugin; nest via `children`, and
// the full dotted name is derived for you.
const router = createRouter([
  {
    name: "home",
    path: "/home",
    children: [{ name: "dashboard", path: "/dashboard" }],
  },
]);
expect(router.buildPath("home.dashboard")).toBe("/home/dashboard");
```

```typescript
// Options override
import { getPluginApi } from "@real-router/core/api";

const router = createRouter([], { defaultRoute: "home" });
expect(getPluginApi(router).getOptions().defaultRoute).toBe("home");
```

### Route Validation

```typescript
// Duplicate names — error
expect(() =>
  createRouter([
    { name: "home", path: "/home" },
    { name: "home", path: "/duplicate" },
  ]),
).toThrowError();

// Same paths — error
expect(() =>
  createRouter([
    { name: "home", path: "/home" },
    { name: "dashboard", path: "/home" },
  ]),
).toThrowError();

// Unknown route in buildPath — error
const router = createRouter([{ name: "home", path: "/home" }]);
expect(() => router.buildPath("not-found")).toThrowError();
```

### Options Inheritance

```typescript
import { createRouter } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

// Options are merged with defaults
const router = createRouter([], {
  defaultRoute: "home",
  trailingSlash: "never",
});
const resolved = getPluginApi(router).getOptions();
expect(resolved.defaultRoute).toBe("home");
expect(resolved.trailingSlash).toBe("never");
expect(resolved.allowNotFound).toBe(true); // Default value
```

### Edge Cases

- **Empty routes array**: Creates valid router, `buildPath()` throws error for any route
- **Empty options**: Default values are used
- **Empty dependencies**: Creates router with empty dependencies object

### Guarantees

- Router is created synchronously
- All enhancers are applied in fixed order
- Routes are validated at creation time (not at start)
- The router's logger is built from `options.logger` during construction, before any route work
- Returned router is ready for `start()` call
