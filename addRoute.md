# router.addRoute

## 1. Overview

- **What it does**: Adds one or more routes to the router after its creation. Supports adding a single route or an array of routes (batch).
- **When to use**:
  - Dynamic route addition at runtime
  - Lazy loading routes (code splitting)
  - Registering routes from plugins or modules
  - Adding nested routes via dot-notation

## 2. Signature

```typescript
router.addRoute(route: Route<Dependencies> | Route<Dependencies>[]): Router<Dependencies>
```

### Usage Examples

```typescript
// Single route
router.addRoute({ name: "users", path: "/users" });

// Array of routes (batch) — preferred over loop
router.addRoute([
  { name: "users", path: "/users" },
  { name: "users.view", path: "/:id" },
  { name: "users.edit", path: "/:id/edit" },
]);

// Route with options
router.addRoute({
  name: "admin",
  path: "/admin",
  canActivate: authGuardFactory,
  canDeactivate: unsavedChangesGuardFactory,
  defaultParams: { tab: "dashboard" },
  decodeParams: (params) => ({ ...params, decoded: true }),
  encodeParams: (params) => ({ ...params, encoded: true }),
});

// Nested routes via children
router.addRoute({
  name: "settings",
  path: "/settings",
  children: [
    { name: "profile", path: "/profile" },
    { name: "security", path: "/security" },
  ],
});

// Adding nested route via dot-notation
router.addRoute({ name: "existing-parent", path: "/parent" });
router.addRoute({ name: "existing-parent.child", path: "/child" });

// Route with static redirect
router.addRoute([
  { name: "old-url", path: "/old", forwardTo: "new-url" },
  { name: "new-url", path: "/new" },
]);

// Route with dynamic redirect
router.addRoute({
  name: "landing",
  path: "/landing",
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});

// Method chaining
router.addRoute({ name: "a", path: "/a" }).addRoute({ name: "b", path: "/b" });
```

## 3. Parameters

### `route` (required)

- **Type**: `Route<Dependencies> | Route<Dependencies>[]`
- **Purpose**: Route or array of routes to add
- **Allowed values**: Plain object(s) with required `name` and `path`

### Route Structure

| Field           | Type                 | Required | Description                       |
| --------------- | -------------------- | -------- | --------------------------------- |
| `name`          | `string`             | Yes      | Unique route name                 |
| `path`          | `string`             | Yes      | URL path (may contain parameters) |
| `children`      | `Route[]`            | No       | Nested routes                     |
| `canActivate`   | `ActivationFnFactory` | No      | Activation guard factory            |
| `canDeactivate` | `ActivationFnFactory` | No      | Deactivation guard factory          |
| `forwardTo`     | `string \| ForwardToCallback` | No | Route name or callback for redirect |
| `defaultParams` | `Params`             | No       | Default parameters                |
| `decodeParams`  | `(params) => params` | No       | Parameter decoder for matchPath   |
| `encodeParams`  | `(params) => params` | No       | Parameter encoder for buildPath   |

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

## 4. Return Value

- **Type**: `Router<Dependencies>`
- Returns router instance for method chaining

## 5. Side Effects

- **Route tree**: Route tree is rebuilt
- **Config**: `decoders`, `encoders`, `defaultParams`, `forwardMap` are registered
- **Lifecycle handlers**: `canActivate` and `canDeactivate` handlers are registered
- **Forward cache**: Forward redirect cache is revalidated

## 6. Possible Errors

| Condition                           | Error       | Message                                                      |
| ----------------------------------- | ----------- | ------------------------------------------------------------ |
| Route not object                    | `TypeError` | `[router.addRoute] Route must be an object, got {type}`      |
| Name not string                     | `TypeError` | `[router.addRoute] Route name must be a string`              |
| Path not string                     | `TypeError` | `[router.addRoute] path must be a string`                    |
| Whitespace in path                  | `Error`     | `[router.addRoute] whitespace not allowed`                   |
| Route already exists                | `Error`     | `[router.addRoute] Route "{name}" already exists`            |
| Duplicate in batch                  | `Error`     | `[router.addRoute] Duplicate route "{name}" in batch`        |
| Duplicate path                      | `Error`     | `Path "{path}" is already defined`                           |
| Parent doesn't exist (dot-notation) | `Error`     | `parent route "{name}" does not exist`                       |
| `children` not array                | `TypeError` | `[router.addRoute] Route "{name}" children must be an array` |
| `canActivate` not function          | `TypeError` | `canActivate must be a function`                             |
| `canDeactivate` not function        | `TypeError` | `canDeactivate must be a function`                           |
| `defaultParams` not object          | `TypeError` | `defaultParams must be an object`                            |
| `decodeParams` not function         | `TypeError` | `decodeParams must be a function`                            |
| `encodeParams` not function         | `TypeError` | `encodeParams must be a function`                            |
| `forwardTo` target doesn't exist    | `Error`     | `forwardTo target "{name}" does not exist`                   |
| Circular redirect                   | `Error`     | `Circular forwardTo: {chain}`                                |
| Chain depth exceeded                | `Error`     | `forwardTo chain exceeds maximum depth`                      |
| `forwardTo` is async function       | `TypeError` | `forwardTo callback cannot be async`                         |
| Route with getter/setter            | `TypeError` | `must not have getters or setters`                           |
| Route is class instance             | `TypeError` | `must be a plain object`                                     |

### Error Examples

```typescript
// Duplicate name
router.addRoute({ name: "home", path: "/home" });
router.addRoute({ name: "home", path: "/other" });
// Error: Route "home" already exists

// Duplicate in batch
router.addRoute([
  { name: "dup", path: "/dup-1" },
  { name: "dup", path: "/dup-2" },
]);
// Error: Duplicate route "dup" in batch

// Parent doesn't exist
router.addRoute({ name: "parent.child", path: "/child" });
// Error: parent route "parent" does not exist

// Circular redirect
router.addRoute([
  { name: "A", path: "/a", forwardTo: "B" },
  { name: "B", path: "/b", forwardTo: "A" },
]);
// Error: Circular forwardTo: A → B → A

// Invalid canActivate
router.addRoute({
  name: "bad",
  path: "/bad",
  canActivate: "not a function" as any,
});
// Error: canActivate must be a function
```

## 7. Related Methods

| Method          | When to use                |
| --------------- | -------------------------- |
| `removeRoute()` | Remove a route             |
| `clearRoutes()` | Remove all routes          |
| `getRoute()`    | Get route information      |
| `hasRoute()`    | Check if route exists      |
| `updateRoute()` | Update route configuration |

## 8. Behavior

### Main Scenarios

- **Sorting**: Routes are automatically sorted after addition
- **Batch**: Preferred to add as array rather than in loop
- **Atomicity**: On error in batch, no routes are added
- **Sanitization**: Custom properties are not preserved in routeDefinitions

### Test Examples

```typescript
// Automatic sorting
router.addRoute([
  { name: "c", path: "/c" },
  { name: "a", path: "/a" },
  { name: "b", path: "/b" },
]);
expect(router.matchPath("/a")?.name).toBe("a");
expect(router.matchPath("/b")?.name).toBe("b");
expect(router.matchPath("/c")?.name).toBe("c");

// Navigation works after addition
router.addRoute({ name: "new-route", path: "/new" });
router.navigate("new-route");
expect(router.getState()?.name).toBe("new-route");
```

### Handler Registration

```typescript
// canActivate is automatically registered
const canActivateFactory = () => () => true;
router.addRoute({
  name: "secure",
  path: "/secure",
  canActivate: canActivateFactory,
});
// canActivateFactory is registered for "secure"

// canDeactivate is automatically registered
const canDeactivateFactory = () => () => true;
router.addRoute({
  name: "editor",
  path: "/editor",
  canDeactivate: canDeactivateFactory,
});
// canDeactivateFactory is registered for "editor"

// forwardTo is registered in forwardMap
router.addRoute([
  { name: "old", path: "/old", forwardTo: "new" },
  { name: "new", path: "/new" },
]);
expect(getConfig(router).forwardMap["old"]).toBe("new");

// decodeParams is called during matchPath
const decodeParams = vi.fn((p) => ({ ...p, decoded: true }));
router.addRoute({ name: "item", path: "/item/:id", decodeParams });
const state = router.matchPath("/item/123");
expect(decodeParams).toHaveBeenCalledWith({ id: "123" });
expect(state?.params).toStrictEqual({ id: "123", decoded: true });

// encodeParams is called during buildPath
const encodeParams = vi.fn((p) => ({ ...p, encoded: true }));
router.addRoute({ name: "item", path: "/item/:id", encodeParams });
router.buildPath("item", { id: "123" });
expect(encodeParams).toHaveBeenCalledWith({ id: "123" });
```

### Nested Routes (children)

```typescript
// Handlers are registered for children
const childCanActivate = vi.fn(() => () => true);
router.addRoute({
  name: "parent",
  path: "/parent",
  children: [{ name: "child", path: "/child", canActivate: childCanActivate }],
});
// canActivate is registered for "parent.child"

// Deep nesting is supported
router.addRoute({
  name: "level1",
  path: "/level1",
  children: [
    {
      name: "level2",
      path: "/level2",
      children: [{ name: "level3", path: "/level3", canActivate: handler }],
    },
  ],
});
// canActivate is registered for "level1.level2.level3"
```

### Dot-notation

```typescript
// Adding via dot-notation when parent exists
router.addRoute({ name: "existing-parent", path: "/parent" });
router.addRoute({ name: "existing-parent.child", path: "/child" });
expect(router.matchPath("/parent/child")?.name).toBe("existing-parent.child");

// Parent in same batch
router.addRoute([
  { name: "batch-parent", path: "/batch-parent" },
  { name: "batch-parent.child", path: "/child" },
]);
// OK — parent added before child

// Error: child before parent
router.addRoute([
  { name: "late-parent.child", path: "/child" },
  { name: "late-parent", path: "/late-parent" },
]);
// Error: parent route "late-parent" does not exist
```

### Atomicity

```typescript
// On error in batch nothing is added
router.addRoute({ name: "first", path: "/first" });
expect(() => {
  router.addRoute([
    { name: "new", path: "/new", canActivate: () => () => true },
    { name: "first", path: "/first" }, // duplicate!
  ]);
}).toThrowError('Route "first" already exists');

// "new" is NOT added (atomicity)
expect(router.hasRoute("new")).toBe(false);

// On circular forwardTo
expect(() => {
  router.addRoute([
    { name: "cycle-a", path: "/a", forwardTo: "cycle-b" },
    { name: "cycle-b", path: "/b", forwardTo: "cycle-a" },
  ]);
}).toThrowError(/Circular forwardTo/);
// No routes added
```

### forwardTo Chains

```typescript
// Simple chain A → B → C (static — cached at O(1))
router.addRoute([
  { name: "A", path: "/a", forwardTo: "B" },
  { name: "B", path: "/b", forwardTo: "C" },
  { name: "C", path: "/c" },
]);
const state = router.forwardState("A", {});
expect(state.name).toBe("C"); // Resolved to end of chain

// Chains are cached for O(1) lookup
const resolvedMap = getResolvedForwardMap(router);
expect(resolvedMap.A).toBe("C");
expect(resolvedMap.B).toBe("C");

// Long chains (50 levels) work
// Chains > 100 levels throw error
```

### Dynamic forwardTo

```typescript
// Dynamic redirect based on dependencies
router.addRoute({
  name: "landing",
  path: "/landing",
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});

// Params are passed to the callback
router.addRoute({
  name: "router",
  path: "/route/:target",
  forwardTo: (_getDep, params) => params.target as string,
});

// Mixed chains (static → dynamic, dynamic → static) are supported
router.addRoute([
  { name: "A", path: "/a", forwardTo: "B" }, // static
  {
    name: "B",
    path: "/b",
    forwardTo: (getDep) => getDep("config").target, // dynamic
  },
  { name: "C", path: "/c" },
]);

// Async functions are always rejected (even with noValidate)
router.addRoute({
  name: "bad",
  path: "/bad",
  forwardTo: async () => "target", // TypeError!
});
```

### Sanitization

```typescript
// Custom properties are NOT preserved
router.addRoute({
  name: "test",
  path: "/test",
  meta: { role: "admin" }, // NOT preserved
  customField: "anything", // NOT preserved
  secretKey: "PASSWORD123", // NOT preserved
} as Route);

const definitions = getRouteDefinitions(router);
expect(definitions[0]).toStrictEqual({
  name: "test",
  path: "/test",
});
// Only name, path, children are preserved in definitions
```

### Edge Cases

- **Empty batch `[]`**: Works without error, nothing added
- **Stopped router**: Can add routes to stopped router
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

|                          | router5 (master)                 | Real Router (current)          |
| ------------------------ | -------------------------------- | ------------------------------ |
| **Method**               | `router.add(routes, finalSort?)` | `router.addRoute(route)`       |
| **Batch support**        | Array only                       | Single route or array          |
| **finalSort parameter**  | Optional                         | Removed (automatic sorting)    |
| **Pre-validation**       | No                               | Full validation BEFORE changes |
| **Atomicity**            | Partial addition on error        | All or nothing                 |
| **forwardTo validation** | No                               | Target existence check         |
| **Cycle detection**      | No                               | Cycle detection                |
| **Sanitization**         | All properties preserved         | Only name, path, children      |
| **TypeScript**           | Basic typing                     | Full typing                    |

### Breaking Changes

| Severity | What Changed        | Was                            | Now                       | Impact                                 |
| -------- | ------------------- | ------------------------------ | ------------------------- | -------------------------------------- |
| CRITICAL | Method name         | `router.add()`                 | `router.addRoute()`       | Rename all calls                       |
| HIGH     | finalSort parameter | `add(routes, true)`            | Removed                   | Remove second parameter                |
| HIGH     | Atomicity           | Partial addition               | All or nothing            | Behavior change on errors              |
| HIGH     | Validation          | Minimal                        | Strict                    | Code with invalid data will break      |
| HIGH     | forwardTo target    | Silently accepted non-existent | `Error`                   | Code with invalid forwardTo will break |
| MEDIUM   | Sanitization        | All properties preserved       | Only name, path, children | Custom properties not preserved        |

### Examples

```typescript
// Code that will break (method name)
router.add([{ name: "users", path: "/users" }]);

// Code after migration
router.addRoute([{ name: "users", path: "/users" }]);

// Code that will break (finalSort parameter)
router.add([{ name: "users", path: "/users" }], true);

// Code after migration (finalSort not needed)
router.addRoute([{ name: "users", path: "/users" }]);
// Sorting happens automatically

// Code that will change behavior (atomicity)
// Master: first route was added, error on second
router.add([
  { name: "valid", path: "/valid" },
  { name: "valid", path: "/dup" }, // duplicate
]);
// In master: "valid" added, then error

// Current version: nothing is added
router.addRoute([
  { name: "valid", path: "/valid" },
  { name: "valid", path: "/dup" },
]);
// Error: Duplicate route "valid" — NO routes added

// Code that will break (forwardTo to non-existent)
// Master: silently added, error on navigate
router.add([{ name: "redirect", path: "/redirect", forwardTo: "ghost" }]);

// Current version: error immediately
router.addRoute([{ name: "redirect", path: "/redirect", forwardTo: "ghost" }]);
// Error: forwardTo target "ghost" does not exist
```

### Migration Checklist

- [ ] Rename `router.add()` → `router.addRoute()`
- [ ] Remove second `finalSort` parameter (no longer needed)
- [ ] Ensure all forwardTo targets exist
- [ ] Check for circular forwardTo
- [ ] **IMPORTANT**: Code relying on partial addition needs rework
- [ ] Code relying on custom properties in route definitions needs rework
- [ ] Check validity of all route objects (types, structure)

### Summary

| Category             | Status                                                    |
| -------------------- | --------------------------------------------------------- |
| Breaking Changes     | CRITICAL (method rename)                                  |
| Atomicity            | All or nothing                                            |
| Pre-validation       | Full validation BEFORE changes                            |
| forwardTo validation | Target existence and cycle check                          |
| Sanitization         | Only name, path, children                                 |
| TypeScript           | Full typing                                               |
| New methods          | removeRoute, clearRoutes, getRoute, hasRoute, updateRoute |

> **Maximum severity**: CRITICAL
>
> **Main change**: Method renamed from `router.add()` to `router.addRoute()`.
>
> **Required**:
>
> 1. Rename all `add()` calls → `addRoute()`
> 2. Remove `finalSort` parameter
>
> **Security improvements**:
>
> - Atomicity: on error state is not changed
> - Pre-validation: all checks BEFORE any changes
> - Sanitization: custom properties are not preserved
> - forwardTo: target validation and cycle detection
>
> **WARNING**: Code relying on partial addition on error needs rework — now either all routes are added or none.
