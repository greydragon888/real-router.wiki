# router.updateRoute

## 1. Overview

- **What it does**: Updates configuration of an existing route without rebuilding the route tree. Allows changing `forwardTo`, `defaultParams`, `decodeParams`, `encodeParams`, `canActivate`, `canDeactivate`. Use `null` to remove a property.
- **When to use**:
  - Dynamic redirect changes (`forwardTo`)
  - Updating default parameters
  - Replacing encoder/decoder functions
  - Changing guards at runtime
  - Hot reload of route configuration

## 2. Signature

```typescript
router.updateRoute(name: string, updates: RouteUpdates<Dependencies>): Router<Dependencies>
```

### RouteUpdates

```typescript
interface RouteUpdates<Dependencies> {
  forwardTo?: string | ForwardToCallback<Dependencies> | null;
  defaultParams?: Params | null;
  decodeParams?: ((params: Params) => Params) | null;
  encodeParams?: ((params: Params) => Params) | null;
  canActivate?: ActivationFnFactory<Dependencies> | null;
  canDeactivate?: ActivationFnFactory<Dependencies> | null;
}
```

### Usage Examples

```typescript
// Adding static forwardTo
router.updateRoute("old-page", { forwardTo: "new-page" });

// Adding dynamic forwardTo
router.updateRoute("landing", {
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});

// Removing forwardTo
router.updateRoute("old-page", { forwardTo: null });

// Updating defaultParams
router.updateRoute("users", { defaultParams: { page: 1, limit: 10 } });

// Adding decoder for parameters
router.updateRoute("users.profile", {
  decodeParams: (params) => ({ ...params, id: Number(params.id) }),
});

// Adding encoder for buildPath
router.updateRoute("products", {
  encodeParams: (params) => ({ ...params, id: `product-${params.id}` }),
});

// Updating activation guard
router.updateRoute("admin", {
  canActivate: (router, deps) => (toState, fromState) => {
    if (deps.auth.isAdmin()) {
      return true;
    } else {
      return router.makeState("login", {}, "/login");
    }
  },
});

// Adding deactivation guard
router.updateRoute("editor", {
  canDeactivate: (router) => (toState, fromState) => {
    if (router.getDependency("formState").isDirty()) {
      return false;
    } else {
      return true;
    }
  },
});

// Removing deactivation guard
router.updateRoute("editor", { canDeactivate: null });

// Multiple updates
router.updateRoute("dashboard", {
  defaultParams: { tab: "overview" },
  canActivate: authGuardFactory,
});

// Method chaining
router
  .updateRoute("route1", { defaultParams: { a: 1 } })
  .updateRoute("route2", { defaultParams: { b: 2 } });
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name to update
- **Allowed values**: Valid route name (regex `^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)*$`)
- **Dot-notation**: Supported for nested routes

| Value                | Behavior                            |
| -------------------- | ----------------------------------- |
| `"users"`            | Updates `users` route               |
| `"users.profile"`    | Updates nested `users.profile`      |
| `"nonexistent"`      | Throws `ReferenceError`             |
| `""`                 | Throws `ReferenceError` (root node) |
| `null` / `undefined` | Throws `TypeError`                  |

### `updates` (required)

- **Type**: `RouteUpdates<Dependencies>`
- **Purpose**: Object with configuration updates
- **Allowed values**: Plain object (not `null`, not array, not primitive)

#### Updates Fields

| Field           | Type                                        | Description                 |
| --------------- | ------------------------------------------- | --------------------------- |
| `forwardTo`     | `string \| ForwardToCallback \| null`       | Route name or callback for redirect |
| `defaultParams` | `Params \| null`                            | Default parameters          |
| `decodeParams`  | `((params: Params) => Params) \| null`      | Parameter decoding function |
| `encodeParams`  | `((params: Params) => Params) \| null`      | Parameter encoding function |
| `canActivate`   | `ActivationFnFactory<Dependencies> \| null` | Activation guard factory    |
| `canDeactivate` | `ActivationFnFactory<Dependencies> \| null` | Deactivation guard factory  |

#### Semantics of `null`

- Passing `null` for any field **removes** the corresponding configuration
- Absent field (or `undefined`) — **no-op**, existing value is preserved

## 4. Return Value

- **Type**: `Router<Dependencies>`
- Returns router instance for method chaining
- Returns router even on error (after throw)

## 5. Side Effects

- **Config update**: Modifies corresponding entries in `config.forwardMap`, `config.forwardFnMap`, `config.defaultParams`, `config.decoders`, `config.encoders`
- **Lifecycle update**: Registers/removes `canActivate` and `canDeactivate` handlers
- **Forward cache**: On `forwardTo` change — revalidation and chain caching
- **matchPath/buildPath**: Changes apply immediately

### What is NOT changed

| Component  | Reason                                      |
| ---------- | ------------------------------------------- |
| Route tree | Route structure is not rebuilt              |
| `name`     | Route name cannot be changed                |
| `path`     | Route path cannot be changed                |
| `children` | Children cannot be modified via updateRoute |

## 6. Possible Errors

| Condition                                      | Error            | Message                                      |
| ---------------------------------------------- | ---------------- | -------------------------------------------- |
| `name` not string                              | `TypeError`      | Route name must be a string                  |
| `name` whitespace-only                         | `TypeError`      | must not be whitespace-only                  |
| `name` doesn't match pattern                   | `TypeError`      | does not match pattern                       |
| `name` > 10000 characters                      | `TypeError`      | exceeds maximum length                       |
| Route doesn't exist                            | `ReferenceError` | route "X" does not exist                     |
| `updates` is `null`                            | `TypeError`      | updates must be an object, got null          |
| `updates` is primitive                         | `TypeError`      | updates must be an object, got string/number |
| `updates` is array                             | `TypeError`      | updates must be an object, got array         |
| `defaultParams` not object                     | `TypeError`      | defaultParams must be an object or null      |
| `decodeParams` not function                    | `TypeError`      | decodeParams must be a function or null      |
| `encodeParams` not function                    | `TypeError`      | encodeParams must be a function or null      |
| `decodeParams` is async                        | `TypeError`      | decodeParams cannot be an async function     |
| `encodeParams` is async                        | `TypeError`      | encodeParams cannot be an async function     |
| `forwardTo` target doesn't exist               | `Error`          | forwardTo target "X" does not exist          |
| `forwardTo` direct cycle                       | `Error`          | Circular forwardTo detected                  |
| `forwardTo` indirect cycle                     | `Error`          | Circular forwardTo detected                  |
| `forwardTo` chain > 100                        | `Error`          | exceeds maximum depth                        |
| `forwardTo` target requires unavailable params | `Error`          | requires params [X] that are not available   |
| `forwardTo` is async function                  | `TypeError`      | forwardTo callback cannot be async           |
| `forwardTo` is async (transpiled)              | `TypeError`      | forwardTo callback cannot be async           |

### Warning (non-blocking)

| Condition              | Action                              |
| ---------------------- | ----------------------------------- |
| Navigation in progress | `console.error()`, update continues |

```typescript
// Validation errors
router.updateRoute(123, {}); // TypeError: not a string
router.updateRoute("nonexistent", {}); // ReferenceError: does not exist
router.updateRoute("route", null); // TypeError: must be an object
router.updateRoute("route", []); // TypeError: got array

// forwardTo errors
router.updateRoute("a", { forwardTo: "nonexistent" }); // Error: target does not exist
router.updateRoute("a", { forwardTo: "a" }); // Error: Circular forwardTo

// Transformer function errors
router.updateRoute("r", { decodeParams: "string" }); // TypeError: must be a function
router.updateRoute("r", { decodeParams: async (p) => p }); // TypeError: cannot be async
```

## 7. Related Methods

| Method          | When to use                             |
| --------------- | --------------------------------------- |
| `addRoute()`    | Adding new route                        |
| `removeRoute()` | Removing route                          |
| `getRoute()`    | Getting current configuration           |
| `hasRoute()`    | Checking route existence                |
| `canActivate()` | Direct canActivate handler registration |

## 8. Behavior

### forwardTo

```typescript
// Adding forwardTo
router.addRoute({ name: "source", path: "/source" });
router.addRoute({ name: "target", path: "/target" });
router.updateRoute("source", { forwardTo: "target" });
expect(getConfig(router).forwardMap["source"]).toBe("target");

// Updating existing forwardTo
router.updateRoute("source", { forwardTo: "target2" });
expect(getConfig(router).forwardMap["source"]).toBe("target2");

// Removing forwardTo via null
router.updateRoute("source", { forwardTo: null });
expect(getConfig(router).forwardMap["source"]).toBeUndefined();

// Works with matchPath after update
router.updateRoute("alias", { forwardTo: "real" });
const state = router.matchPath("/alias/123");
expect(state?.name).toBe("real"); // Redirect applied
expect(state?.params.id).toBe("123");
```

### Dynamic forwardTo

```typescript
// Switching from static to dynamic
router.updateRoute("landing", {
  forwardTo: (getDependency) =>
    getDependency("config").target,
});

// Switching from dynamic to static
router.updateRoute("landing", { forwardTo: "dashboard" });

// Switching to null clears both static and dynamic
router.updateRoute("landing", { forwardTo: null });

// Dynamic forwardTo skips target/cycle validation at update time
// (validated at navigation time instead)
router.updateRoute("landing", {
  forwardTo: (getDep) => getDep("config").target,
});
// No error even if "config" dependency target doesn't exist yet
```

### Cycle Detection

```typescript
// Direct cycle (A → A)
expect(() => router.updateRoute("a", { forwardTo: "a" })).toThrowError(
  /Circular forwardTo/,
);

// Indirect cycle (A → B → C → A)
router.updateRoute("a", { forwardTo: "b" });
router.updateRoute("b", { forwardTo: "c" });
expect(() => router.updateRoute("c", { forwardTo: "a" })).toThrowError(
  /Circular forwardTo/,
);

// forwardMap is not corrupted on cycle error
expect(getConfig(router).forwardMap["c"]).toBeUndefined(); // Not added
```

### defaultParams

```typescript
// Adding
router.updateRoute("users", { defaultParams: { page: 1, limit: 10 } });
expect(getConfig(router).defaultParams["users"]).toStrictEqual({
  page: 1,
  limit: 10,
});

// Updating (full replacement, not merge)
router.updateRoute("users", { defaultParams: { page: 2 } });
expect(getConfig(router).defaultParams["users"]).toStrictEqual({ page: 2 });
// limit is NOT preserved!

// Removing via null
router.updateRoute("users", { defaultParams: null });
expect(getConfig(router).defaultParams["users"]).toBeUndefined();
```

### decodeParams

```typescript
// Adding decoder
const decoder = (params) => ({ ...params, id: Number(params.id) });
router.updateRoute("items", { decodeParams: decoder });
expect(getConfig(router).decoders["items"]).toBe(decoder);

// Usage in matchPath
const state = router.matchPath("/items/123");
expect(state?.params.id).toBe(123); // number, not string
expect(typeof state?.params.id).toBe("number");

// Removing via null
router.updateRoute("items", { decodeParams: null });
expect(getConfig(router).decoders["items"]).toBeUndefined();
```

### encodeParams

```typescript
// Adding encoder
const encoder = (params) => ({ ...params, id: `user-${params.id}` });
router.updateRoute("users", { encodeParams: encoder });

// Usage in buildPath
const path = router.buildPath("users", { id: "123" });
expect(path).toBe("/users/user-123");

// Removing via null
router.updateRoute("users", { encodeParams: null });
expect(getConfig(router).encoders["users"]).toBeUndefined();
```

### canActivate

```typescript
// Adding guard
const guardFactory = () => () => true;
router.updateRoute("secure", { canActivate: guardFactory });
// Guard will be checked during navigation

// Updating guard (blocks navigation)
const blockingGuard = () => () => false;
router.updateRoute("secure", { canActivate: blockingGuard });

// Navigation to 'secure' will now be blocked
try {
  await router.navigate("secure");
} catch (err) {
  expect(err?.code).toBe("CANNOT_ACTIVATE");
}

// Removing via null
router.updateRoute("secure", { canActivate: null });
// Navigation now allowed
```

### canDeactivate

```typescript
// Adding guard
const guardFactory = () => () => false;
router.updateRoute("editor", { canDeactivate: guardFactory });

// Navigation away from 'editor' will now be blocked
await router.navigate("editor");
try {
  await router.navigate("home");
} catch (err) {
  expect(err?.code).toBe("CANNOT_DEACTIVATE");
}

// Replacing guard
const newGuard = () => () => true;
router.updateRoute("editor", { canDeactivate: newGuard });
// Navigation now allowed

// Removing via null
router.updateRoute("editor", { canDeactivate: null });
// Guard cleared, navigation allowed
```

### Atomicity

```typescript
// If validation fails — nothing is applied
expect(() =>
  router.updateRoute("route", {
    forwardTo: "target",
    defaultParams: "invalid", // TypeError
  }),
).toThrowError(/defaultParams must be an object/);

// forwardTo was NOT applied
expect(getConfig(router).forwardMap["route"]).toBeUndefined();
```

### Edge Cases

```typescript
// Empty object — no-op
expect(() => router.updateRoute("route", {})).not.toThrowError();

// Missing fields — no-op
router.addRoute({
  name: "preserve",
  path: "/p",
  defaultParams: { existing: 1 },
});
router.updateRoute("preserve", {});
expect(getConfig(router).defaultParams["preserve"]).toStrictEqual({
  existing: 1,
});

// Replacement, not merge
router.updateRoute("seq", { defaultParams: { a: 1, b: 2 } });
router.updateRoute("seq", { defaultParams: { c: 3 } });
expect(getConfig(router).defaultParams["seq"]).toStrictEqual({ c: 3 }); // a, b lost
```

### Guarantees

- Changes are applied atomically (all or nothing)
- On validation error — config is not changed
- `null` removes property, `undefined` — no-op
- Updates apply immediately (affect matchPath/buildPath)
- `forwardTo` chains are validated for cycles and depth
- Async functions for decoder/encoder are forbidden
- Returns router for chaining
- Route structure (name, path, children) is immutable

---

## Migration from router5

**New method.** Absent in master branch.

### Analog in master

In master version there was no ability to update route configuration after adding. Had to use workarounds:

```typescript
// Master: direct config access (fragile, undocumented)
router.config.defaultParams["users"] = { page: 1 };
router.config.decoders["users"] = (p) => ({ ...p, id: Number(p.id) });
router.config.encoders["users"] = (p) => ({ ...p, slug: encode(p.slug) });
router.config.forwardMap["old"] = "new";

// Master: for canActivate — separate method
router.canActivate("users", guardFactory);

// Master: removal — setting undefined or delete
delete router.config.defaultParams["users"];
router.config.forwardMap["old"] = undefined;
```

**Problems with master approach:**

| Problem                         | Description                                                  |
| ------------------------------- | ------------------------------------------------------------ |
| **No public API**               | Direct access to `router.config` — internal structure        |
| **No validation**               | forwardTo could reference non-existent route                 |
| **No cycle check**              | Could create A → B → A cycle                                 |
| **No params check**             | forwardTo could require unavailable parameters               |
| **Scattered operations**        | Each property — separate operation                           |
| **No atomicity**                | Partial updates on error                                     |
| **No forwardMap cache cleanup** | After forwardMap change cache wasn't updated                 |
| **Async functions**             | Could set async decoder/encoder (breaks matchPath/buildPath) |

### Advantages of New Method

| Aspect                   | Master (no method)       | Current (`updateRoute()`)                   |
| ------------------------ | ------------------------ | ------------------------------------------- |
| **API**                  | Internal `config` access | Explicit public method                      |
| **Route validation**     | No                       | Existence check                             |
| **forwardTo validation** | No                       | Target exists, no cycles, params compatible |
| **Type validation**      | No                       | Full type validation                        |
| **Async detection**      | No                       | Async decoder/encoder forbidden             |
| **Atomicity**            | No                       | All or nothing                              |
| **Property removal**     | `delete` / `undefined`   | `null` semantics                            |
| **Cache invalidation**   | Manual                   | Automatic                                   |
| **TypeScript**           | No                       | Full typing                                 |
| **Chaining**             | No                       | Returns router                              |

### Summary

| Category         | Status            |
| ---------------- | ----------------- |
| Breaking Changes | None (new method) |
| Public API       | Added             |
| Validation       | Full              |
| Atomicity        | All or nothing    |
| TypeScript       | Full typing       |
| Cache management | Automatic update  |

> **Maximum severity**: No breaking changes
>
> This is a **new method** that wasn't in master.
>
> Advantages:
>
> - Unified public API for updating route configuration
> - Full validation (existence, cycles, types, async)
> - Atomicity — on error config is not changed
> - Null semantics for property removal
> - Automatic forwardMap cache update
> - TypeScript typing
