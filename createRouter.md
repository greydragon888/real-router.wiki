# createRouter

## 1. Overview

- **What it does**: Factory function for creating a new router instance. Assembles the router from modules (routes, options, dependencies, plugins, observability).
- **When to use**:
  - When initializing the application to create a single router instance
  - When creating isolated routers in tests
  - In micro-frontend architecture for each application

## 2. Signature

```typescript
createRouter<Dependencies extends DefaultDependencies = DefaultDependencies>(
  routes?: Route<Dependencies>[],
  options?: Partial<Options>,
  dependencies?: Dependencies
): Router<Dependencies>
```

### Types

```typescript
type DefaultDependencies = object;

interface Route<Dependencies> {
  name: string; // Route name (dot-separated for nested routes)
  path: string; // URL path pattern
  children?: Route<Dependencies>[]; // Nested routes
  canActivate?: GuardFnFactory<Dependencies>; // Activation guard
  canDeactivate?: GuardFnFactory<Dependencies>; // Deactivation guard (e.g., unsaved changes)
  forwardTo?: string | ForwardToCallback<Dependencies>; // Redirect to another route (static or dynamic)
  encodeParams?: (params: Params) => Params;
  decodeParams?: (params: Params) => Params;
  defaultParams?: Params;
}

interface Options {
  defaultRoute: string; // Default: ""
  defaultParams: Params; // Default: {}
  trailingSlash: "strict" | "never" | "always" | "preserve"; // Default: "preserve"
  caseSensitive: boolean; // Default: true (opt-in insensitive path matching)
  urlParamsEncoding: "default" | "uri" | "uriComponent" | "none"; // Default: "default"
  queryParamsMode: QueryParamsMode; // Default: "loose"
  queryParams?: QueryParamsOptions;
  allowNotFound: boolean; // Default: true
  rewritePathOnMatch: boolean; // Default: false
  logger?: Partial<LoggerConfig>; // Logger configuration
  limits?: Partial<LimitsConfig>; // Resource limits
  // noValidate option removed — use @real-router/validation-plugin instead
}

// Logger configuration
interface LoggerConfig {
  level: "all" | "warn-error" | "error-only" | "none"; // Default: "all"
  callback?: (
    level: "log" | "warn" | "error",
    context: string,
    message: string,
  ) => void;
  callbackIgnoresLevel?: boolean; // Default: false
}
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";

// Minimal router
const router = createRouter();

// With routes
const router = createRouter([
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [{ name: "profile", path: "/:id" }], // → users.profile at /users/:id
  },
]);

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

// With options
const router = createRouter([{ name: "home", path: "/" }], {
  defaultRoute: "home",
  trailingSlash: "never",
  allowNotFound: false,
});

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
- **Formats**:
  - Flat list with dot-separated names (`home.dashboard`)
  - Hierarchical with `children`
- **Error behavior**:
  - Duplicate route names — `Error`
  - Same paths for different routes — `Error`

### `options` (optional)

- **Type**: `Partial<Options>`
- **Default**: `{}`
- **Purpose**: Router behavior configuration

| Option               | Type                                             | Default      | Description                 |
| -------------------- | ------------------------------------------------ | ------------ | --------------------------- |
| `defaultRoute`       | `string`                                         | `""`         | Default route               |
| `defaultParams`      | `Params`                                         | `{}`         | Parameters for defaultRoute |
| `trailingSlash`      | `"strict" \| "never" \| "always" \| "preserve"`  | `"preserve"` | Trailing slash handling     |
| `caseSensitive`      | `boolean`                                        | `true`       | Case-sensitive path matching (insensitive is opt-in) |
| `urlParamsEncoding`  | `"default" \| "uri" \| "uriComponent" \| "none"` | `"default"`  | URL parameter encoding      |
| `queryParamsMode`    | `QueryParamsMode`                                | `"loose"`    | Query parameters mode       |
| `queryParams`        | `QueryParamsOptions`                             | `undefined`  | Query parsing settings      |
| `allowNotFound`      | `boolean`                                        | `true`       | Allow unknown routes        |
| `rewritePathOnMatch` | `boolean`                                        | `false`      | Rewrite path on match       |
| `logger`             | `Partial<LoggerConfig>`                          | `undefined`  | Logger configuration        |

### `dependencies` (optional)

- **Type**: `Dependencies` (generic)
- **Default**: `{}`
- **Purpose**: Dependencies object available in guards and plugins
- **Usage**: Via `getDependency()` callback in `canActivate` guards and plugin factories

## 4. Logger Configuration

Real Router includes a centralized isomorphic logger that works in browser, Node.js, and environments without `console`.

### Logger Options

| Option                 | Type                                              | Default | Description                                    |
| ---------------------- | ------------------------------------------------- | ------- | ---------------------------------------------- |
| `level`                | `"all" \| "warn-error" \| "error-only" \| "none"` | `"all"` | Log level threshold                            |
| `callback`             | `(level, context, message) => void`               | —       | Custom callback for log processing             |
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
- **Router methods** (16 public methods on the instance):
  - Lifecycle: `start()`, `stop()`, `dispose()`, `isActive()`
  - Navigation: `navigate()`, `navigateToDefault()`, `navigateToNotFound()`, `canNavigateTo()`
  - State: `getState()`, `getPreviousState()`, `areStatesEqual()`
  - Routes: `buildPath()`, `isActiveRoute()`, `shouldUpdateNode()`
  - Subscription: `subscribe()`
  - Plugins: `usePlugin()`
- **Standalone API functions** (tree-shakeable, not on the router instance):
  - `getRoutesApi(router)` — route CRUD: `add()`, `remove()`, `get()`, `has()`, `clear()`, `update()`
  - `getDependenciesApi(router)` — dependency CRUD: `get()`, `set()`, `getAll()`
  - `getLifecycleApi(router)` — guard management: `addActivateGuard()`, `addDeactivateGuard()`
  - `getPluginApi(router)` — plugin internals: `matchPath()`, `forwardState()`, `addEventListener()`, `getOptions()`, etc.
  - `cloneRouter(router)` — SSR cloning

## 6. Side Effects

- **Config object creation**: Internal `Config` is initialized with `decoders`, `encoders`, `defaultParams`, `forwardMap`
- **Logger configuration**: If `options.logger` is provided, the **process-global** `@real-router/logger` singleton is configured — not a per-router logger, so the last `createRouter` call wins process-wide (in SSR, configure the logger once per process, not per request). The caller's `options` object is read, not mutated. See [RouterOptions › `logger`](./RouterOptions#logger).

## 7. Possible Errors

| Condition                       | Error Type | Message                    |
| ------------------------------- | ---------- | -------------------------- |
| Duplicate route names           | `Error`    | Route name already exists  |
| Same paths for different routes | `Error`    | Routes share the same path |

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
- **Flat routes**: Dot-separated names correctly build paths (`home.dashboard` → `/home/dashboard`)
- **Nested routes**: `children` are correctly converted to flat structure
- **Options merge**: Provided options are merged with defaults

### Test Examples

```typescript
import { createRouter } from "@real-router/core";

// Minimal router
expect(() => createRouter()).not.toThrowError();

// Nested routes with children. A flat dotted name like "home.dashboard" is NOT
// auto-nested — it would mount standalone at "/dashboard" and the validation
// plugin rejects it; nest via `children` (the full dotted name is derived).
const router = createRouter([
  {
    name: "home",
    path: "/home",
    children: [{ name: "dashboard", path: "/dashboard" }],
  },
]);
expect(router.buildPath("home.dashboard")).toBe("/home/dashboard");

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
const options = getPluginApi(router).getOptions();
expect(options.defaultRoute).toBe("home");
expect(options.trailingSlash).toBe("never");
expect(options.allowNotFound).toBe(true); // Default value
```

### Edge Cases

- **Empty routes array**: Creates valid router, `buildPath()` throws error for any route
- **Empty options**: Default values are used
- **Empty dependencies**: Creates router with empty dependencies object

### Guarantees

- Router is created synchronously
- All enhancers are applied in fixed order
- Routes are validated at creation time (not at start)
- Logger is configured before router creation
- Returned router is ready for `start()` call

---

## Migration from router5

### Version Comparison

|                      | router5 (master)         | Real Router (current)                    |
| -------------------- | ------------------------ | ---------------------------------------- |
| **routes parameter** | `Route[] \| RouteNode`   | `Route[]` only                           |
| **config storage**   | `router.config` (public) | `router[CONFIG_SYMBOL]` (private Symbol) |
| **export**           | `export default`         | `export const` (named export)            |
| **logger config**    | Not available            | `options.logger` with validation         |
| **Options format**   | Old (see below)          | New simplified                           |

### Breaking Changes

#### Import Statement

```typescript
// router5
import createRouter from "router5";

// Real Router
import { createRouter } from "@real-router/core";
```

#### RouteNode Support Removed

```typescript
// router5 - RouteNode was supported
import { RouteNode } from 'route-node';
const node = new RouteNode('', '', [...]);
const router = createRouter(node);

// Real Router - Only Route[] array
const router = createRouter([
  { name: 'home', path: '/home' }
]);
```

#### Options Changes

| router5 option        | Real Router option | Migration                                   |
| --------------------- | ------------------ | ------------------------------------------- |
| `strictTrailingSlash` | `trailingSlash`    | `true` → `"strict"`, `false` → `"preserve"` |
| `trailingSlashMode`   | `trailingSlash`    | Values match                                |
| `autoCleanUp`         | Removed            | Remove from configuration                   |
| `strongMatching`      | Removed            | Remove from configuration                   |

#### Changed Default Values

| Option            | router5 default | Real Router default | Impact                               |
| ----------------- | --------------- | ------------------- | ------------------------------------ |
| `allowNotFound`   | `false`         | `true`              | Router now allows unknown routes     |
| `queryParamsMode` | `"default"`     | `"loose"`           | More lenient query params comparison |
| `trailingSlash`   | `"default"`     | `"preserve"`        | Trailing slash is preserved as-is    |

### Migration Checklist

- [ ] Change `import createRouter from` to `import { createRouter } from`
- [ ] Update package name from `router5` to `@real-router/core`
- [ ] Remove `autoCleanUp` from options
- [ ] Remove `strongMatching` from options
- [ ] Combine `strictTrailingSlash` + `trailingSlashMode` into `trailingSlash`
- [ ] Replace `RouteNode` with `Route[]` array
- [ ] Remove direct `router.config` access — use public methods
- [ ] **Check changed defaults:**
  - [ ] `allowNotFound: true` — if `false` is needed, specify explicitly
  - [ ] `queryParamsMode: "loose"` — if `"default"` is needed, specify explicitly
  - [ ] `trailingSlash: "preserve"` — if `"default"` is needed, specify explicitly

### Migration Example

```typescript
// router5
import createRouter from "router5";
createRouter(routes, {
  defaultRoute: "home",
  strictTrailingSlash: false,
  trailingSlashMode: "never",
  autoCleanUp: true,
  strongMatching: true,
  allowNotFound: false,
});

// Real Router
import { createRouter } from "@real-router/core";
createRouter(routes, {
  defaultRoute: "home",
  trailingSlash: "never",
  allowNotFound: false,
});
```
