# getRoutesApi().add

## 1. Overview

- **What it does**: Adds one or more routes to the router after its creation. Supports adding a single route or an array of routes (batch), optionally under a parent route.
- **When to use**:
  - Dynamic route addition at runtime
  - Lazy loading routes (code splitting)
  - Registering routes from plugins or modules
  - Adding child routes under an existing parent

## 2. Signature

```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

routesApi.add(
  routes: Route<Dependencies> | Route<Dependencies>[],
  options?: { parent?: string }
): void
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Single route
routesApi.add({ name: "users", path: "/users" });

// Array of routes (batch) — preferred over loop.
// Nest children INSIDE the batch entry. A flat dotted name like "users.view" is
// NOT auto-nested — it would mount standalone at "/:id" (not "/users/:id"), and
// `@real-router/validation-plugin` rejects it ("cannot contain dots"). Use a
// `children` array (below) or the `{ parent }` option instead.
routesApi.add([
  {
    name: "users",
    path: "/users",
    children: [
      { name: "view", path: "/:id" }, // → users.view at /users/:id
      { name: "edit", path: "/:id/edit" }, // → users.edit at /users/:id/edit
    ],
  },
  { name: "about", path: "/about" },
]);

// Route with options
routesApi.add({
  name: "admin",
  path: "/admin",
  canActivate: authGuardFactory,
  canDeactivate: unsavedChangesGuardFactory,
  defaultParams: { tab: "dashboard" },
  decodeParams: (params) => ({ ...params, decoded: true }),
  encodeParams: (params) => ({ ...params, encoded: true }),
});

// Nested routes via children
routesApi.add({
  name: "settings",
  path: "/settings",
  children: [
    { name: "profile", path: "/profile" },
    { name: "security", path: "/security" },
  ],
});

// Adding child route under existing parent via options
routesApi.add({ name: "child", path: "/child" }, { parent: "home" });
// Creates route "home.child" at path "/home/child"

// Route with static redirect
routesApi.add([
  { name: "old-url", path: "/old", forwardTo: "new-url" },
  { name: "new-url", path: "/new" },
]);

// Route with dynamic redirect
routesApi.add({
  name: "landing",
  path: "/landing",
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});
```

## 3. Parameters

### `routes` (required)

- **Type**: `Route<Dependencies> | Route<Dependencies>[]`
- **Purpose**: Route or array of routes to add
- **Allowed values**: Plain object(s) with required `name` and `path`

### `options` (optional)

| Option   | Type     | Default     | Description                                                       |
| -------- | -------- | ----------- | ----------------------------------------------------------------- |
| `parent` | `string` | `undefined` | Full dotted name of parent route to add under (e.g. `"settings"`) |

### Route Structure

| Field           | Type                                        | Required | Description                         |
| --------------- | ------------------------------------------- | -------- | ----------------------------------- |
| `name`          | `string`                                    | Yes      | Unique route name (segment only)    |
| `path`          | `string`                                    | Yes      | URL path (may contain parameters)   |
| `children`      | `Route[]`                                   | No       | Nested routes                       |
| `canActivate`   | `GuardFnFactory<Dependencies>`              | No       | Activation guard factory            |
| `canDeactivate` | `GuardFnFactory<Dependencies>`              | No       | Deactivation guard factory          |
| `forwardTo`     | `string \| ForwardToCallback<Dependencies>` | No       | Route name or callback for redirect |
| `defaultParams` | `Params`                                    | No       | Default parameters                  |
| `decodeParams`  | `(params: Params) => Params`                | No       | Parameter decoder for matchPath     |
| `encodeParams`  | `(params: Params) => Params`                | No       | Parameter encoder for buildPath     |

### Validation

| Field           | Requirements                                            |
| --------------- | ------------------------------------------------------- |
| `name`          | String matching regex `^[a-zA-Z0-9]+(\.[a-zA-Z0-9]+)*$` |
| `path`          | String without spaces/tabs/newlines                     |
| `children`      | Array (if specified)                                    |
| `canActivate`   | Function (if specified)                                 |
| `canDeactivate` | Function (if specified)                                 |
| `defaultParams` | Plain object (if specified)                             |
| `decodeParams`  | Synchronous function (if specified)                     |
| `encodeParams`  | Synchronous function (if specified)                     |
| `forwardTo`     | String (existing route) or synchronous function         |
| `parent`        | Non-empty string, valid route name format               |

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **Route tree**: Route tree is rebuilt
- **Config**: `decoders`, `encoders`, `defaultParams`, `forwardMap` are registered
- **Lifecycle handlers**: `canActivate` and `canDeactivate` handlers are registered
- **Forward cache**: Forward redirect cache is revalidated

## 6. Possible Errors

| Condition                        | Error         | Message                                                        |
| -------------------------------- | ------------- | -------------------------------------------------------------- |
| Router disposed                  | `RouterError` | `ROUTER_DISPOSED`                                              |
| Route not object                 | `TypeError`   | `[router.addRoute] Route must be an object, got {type}`        |
| Name not string                  | `TypeError`   | `[router.addRoute] Route name must be a string`                |
| Reserved `@@` route name         | `Error`       | `[router.addRoute] Route name "{name}" uses the reserved "@@" prefix` |
| Path not string                  | `TypeError`   | `[router.addRoute] path must be a string`                      |
| Whitespace in path               | `Error`       | `[router.addRoute] whitespace not allowed`                     |
| Route already exists             | `Error`       | `[router.addRoute] Route "{name}" already exists`              |
| Duplicate in batch               | `Error`       | `[router.addRoute] Duplicate route "{name}" in batch`          |
| Duplicate path                   | `Error`       | `Path "{path}" is already defined`                             |
| Parent doesn't exist             | `Error`       | `[router.addRoute] Parent route "{parentName}" does not exist` |
| `parent` not string              | `TypeError`   | `[router.addRoute] parent option must be a non-empty string`   |
| `children` not array             | `TypeError`   | `[router.addRoute] Route "{name}" children must be an array`   |
| `canActivate` not function       | `TypeError`   | `canActivate must be a function`                               |
| `canDeactivate` not function     | `TypeError`   | `canDeactivate must be a function`                             |
| `defaultParams` not object       | `TypeError`   | `defaultParams must be an object`                              |
| `decodeParams` not function      | `TypeError`   | `decodeParams must be a function`                              |
| `encodeParams` not function      | `TypeError`   | `encodeParams must be a function`                              |
| `forwardTo` target doesn't exist | `Error`       | `forwardTo target "{name}" does not exist`                     |
| Circular redirect                | `Error`       | `Circular forwardTo: {chain}`                                  |
| Chain depth exceeded             | `Error`       | `forwardTo chain exceeds maximum depth`                        |
| `forwardTo` is async function    | `TypeError`   | `forwardTo callback cannot be async`                           |
| Route with getter/setter         | `TypeError`   | `must not have getters or setters`                             |
| Route is class instance          | `TypeError`   | `must be a plain object`                                       |

### Error Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Duplicate name
routesApi.add({ name: "home", path: "/other" });
// Error: Route "home" already exists

// Duplicate in batch
routesApi.add([
  { name: "dup", path: "/dup-1" },
  { name: "dup", path: "/dup-2" },
]);
// Error: Duplicate route "dup" in batch

// Parent doesn't exist
routesApi.add({ name: "child", path: "/child" }, { parent: "nonexistent" });
// Error: Parent route "nonexistent" does not exist

// Circular redirect
routesApi.add([
  { name: "A", path: "/a", forwardTo: "B" },
  { name: "B", path: "/b", forwardTo: "A" },
]);
// Error: Circular forwardTo: A -> B -> A

// Invalid canActivate
routesApi.add({
  name: "bad",
  path: "/bad",
  canActivate: "not a function" as any,
});
// Error: canActivate must be a function

// Router disposed
router.dispose();
routesApi.add({ name: "x", path: "/x" });
// Error: RouterError ROUTER_DISPOSED
```

## 7. Related Methods

| Method                                 | When to use                |
| -------------------------------------- | -------------------------- |
| [`getRoutesApi().remove`](removeRoute) | Remove a route             |
| [`getRoutesApi().clear`](clearRoutes)  | Remove all routes          |
| [`getRoutesApi().get`](getRoute)       | Get route information      |
| [`getRoutesApi().has`](hasRoute)       | Check if route exists      |
| [`getRoutesApi().update`](updateRoute) | Update route configuration |
| [`getRoutesApi().subscribeChanges`](Routes-Mutation-Event) | Observe route-tree mutations (add/remove/update/replace/clear) |

## 8. Behavior

### Main Scenarios

- **Sorting**: Routes are automatically sorted after addition
- **Batch**: Preferred to add as array rather than in loop
- **Atomicity**: On error in batch, no routes are added
- **Sanitization**: Custom properties are not preserved in route definitions

### Test Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter([]);
const routesApi = getRoutesApi(router);

// Adding routes and checking existence
routesApi.add({ name: "newRoute", path: "/new" });
routesApi.has("newRoute"); // true

// Adding multiple routes at once
routesApi.add([
  { name: "r1", path: "/r1" },
  { name: "r2", path: "/r2" },
]);
routesApi.has("r1"); // true
routesApi.has("r2"); // true

// Adding child route under parent
routesApi.add({ name: "child", path: "/child" }, { parent: "newRoute" });
routesApi.has("newRoute.child"); // true
```

### Handler Registration

```typescript
// canActivate is automatically registered
const canActivateFactory = () => () => true;
routesApi.add({
  name: "secure",
  path: "/secure",
  canActivate: canActivateFactory,
});

// canDeactivate is automatically registered
const canDeactivateFactory = () => () => true;
routesApi.add({
  name: "editor",
  path: "/editor",
  canDeactivate: canDeactivateFactory,
});

// forwardTo is registered in forwardMap
routesApi.add([
  { name: "old", path: "/old", forwardTo: "new" },
  { name: "new", path: "/new" },
]);
```

### Nested Routes (children)

```typescript
// Handlers are registered for children
const childCanActivate = () => () => true;
routesApi.add({
  name: "parent",
  path: "/parent",
  children: [{ name: "child", path: "/child", canActivate: childCanActivate }],
});
// canActivate is registered for "parent.child"

// Deep nesting is supported
routesApi.add({
  name: "level1",
  path: "/level1",
  children: [
    {
      name: "level2",
      path: "/level2",
      children: [{ name: "level3", path: "/level3" }],
    },
  ],
});
// Route "level1.level2.level3" is registered
```

### Parent Option

```typescript
// Adding child under existing parent
routesApi.add({ name: "home", path: "/home" });
routesApi.add({ name: "child", path: "/child" }, { parent: "home" });
routesApi.has("home.child"); // true
```

### Atomicity

```typescript
// On error in batch nothing is added
routesApi.add({ name: "first", path: "/first" });
expect(() => {
  routesApi.add([
    { name: "new", path: "/new" },
    { name: "first", path: "/first" }, // duplicate!
  ]);
}).toThrowError('Route "first" already exists');

// "new" is NOT added (atomicity)
routesApi.has("new"); // false
```

> **Atomic for malformed guards too (#956, #1046).** The new routes are built into temporary structures and guard factories are compiled **before** the tree swap, so a guard factory that throws on compile (or returns a non-function) aborts `add`/`replace` with the store untouched — the route does **not** leak into the tree. With `@real-router/validation-plugin` installed, the per-type lifecycle-handler limit (`maxLifecycleHandlers`) is also pre-flighted before the swap (#1046), so an at-limit batch that adds a new guard slot aborts **before** any mutation rather than throwing after it. Atomicity holds for every error class: core build errors (duplicate/missing-parent/reserved-name, circular or async `forwardTo`, invalid path), throwing guard factories, *and* the handler-limit `RangeError`.

### forwardTo Chains

```typescript
// Simple chain A -> B -> C (static — cached at O(1))
routesApi.add([
  { name: "A", path: "/a", forwardTo: "B" },
  { name: "B", path: "/b", forwardTo: "C" },
  { name: "C", path: "/c" },
]);

// Dynamic redirect based on dependencies
routesApi.add({
  name: "landing",
  path: "/landing",
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});

// Async functions are always rejected
routesApi.add({
  name: "bad",
  path: "/bad",
  forwardTo: async () => "target", // TypeError!
});
```

### Sanitization

```typescript
// Custom properties are NOT preserved in route definitions
routesApi.add({
  name: "test",
  path: "/test",
  meta: { role: "admin" }, // NOT preserved
  customField: "anything", // NOT preserved
} as Route);
// Only name, path, children are preserved in definitions
```

### Edge Cases

- **Empty batch `[]`**: Works without error, nothing added
- **Stopped router**: Can add routes to stopped router
- **Disposed router**: Throws `RouterError` with `ROUTER_DISPOSED` code
- **Query params in path**: `"/search?q&page"` works
- **Matrix params**: `"/product/:id;color;size"` works
- **Splat/wildcard**: `"/files/*path"` works
- **Empty children `[]`**: Preserved as-is
- **Frozen routes**: `Object.freeze(route)` works
- **Array mutation after call**: Protected via copying

### Guarantees

- Validation happens BEFORE any changes (atomicity)
- On error router state is not changed
- Route order in batch doesn't matter (automatic sorting)
- Custom properties are not preserved (only name, path, children)
- forwardTo chains are resolved and cached
- Protection from source array mutation

---

## Migration from router5

### Version Comparison

|                          | router5 (master)                 | Real Router (current)                    |
| ------------------------ | -------------------------------- | ---------------------------------------- |
| **Method**               | `router.add(routes, finalSort?)` | `getRoutesApi(router).add(route, opts?)` |
| **Batch support**        | Array only                       | Single route or array                    |
| **Return value**         | `Router` (chaining)              | `void`                                   |
| **Parent option**        | Not supported                    | `{ parent: "routeName" }`                |
| **finalSort parameter**  | Optional                         | Removed (automatic sorting)              |
| **Pre-validation**       | No                               | Full validation BEFORE changes           |
| **Atomicity**            | Partial addition on error        | All or nothing                           |
| **forwardTo validation** | No                               | Target existence check                   |
| **Cycle detection**      | No                               | Cycle detection                          |
| **Sanitization**         | All properties preserved         | Only name, path, children                |

### Breaking Changes

| Severity | What Changed        | Was                            | Now                            | Impact                                 |
| -------- | ------------------- | ------------------------------ | ------------------------------ | -------------------------------------- |
| CRITICAL | API access          | `router.addRoute()`            | `getRoutesApi(router).add()`   | Change all call sites                  |
| HIGH     | Return value        | `Router` (chaining)            | `void`                         | Remove chained calls                   |
| HIGH     | finalSort parameter | `add(routes, true)`            | Removed                        | Remove second parameter                |
| HIGH     | Atomicity           | Partial addition               | All or nothing                 | Behavior change on errors              |
| HIGH     | Validation          | Minimal                        | Strict                         | Code with invalid data will break      |
| HIGH     | forwardTo target    | Silently accepted non-existent | `Error`                        | Code with invalid forwardTo will break |
| MEDIUM   | Sanitization        | All properties preserved       | Only name, path, children      | Custom properties not preserved        |
| LOW      | Guard types         | `ActivationFnFactory`          | `GuardFnFactory<Dependencies>` | Update type references                 |
