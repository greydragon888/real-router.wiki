# getRoutesApi().update

## 1. Overview

- **What it does**: Updates configuration of an existing route without rebuilding the route tree. Allows changing `forwardTo`, `defaultParams`, `decodeParams`, `encodeParams`, `canActivate`, `canDeactivate`, and plugin-defined **custom fields** (lifecycle hooks, `preload`, `searchSchema`, …). Use `null` to remove a property.
- **When to use**:
  - Dynamic redirect changes (`forwardTo`)
  - Updating default parameters
  - Replacing encoder/decoder functions
  - Changing guards at runtime
  - Hot-swapping plugin config — lifecycle hooks, `preload`, `searchSchema` — at runtime (#797)
  - Hot reload of route configuration

## 2. Signature

```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

routesApi.update(name: string, updates: RouteConfigUpdate<Dependencies>): void
```

### RouteConfigUpdate

```typescript
import type { RouteConfigUpdate } from "@real-router/core";

interface RouteConfigUpdate<Dependencies> {
  forwardTo?: string | ForwardToCallback<Dependencies> | null;
  defaultParams?: Params | null;
  defaultSearch?: SearchParams | null;
  decodeParams?: ((channels: ParamsSearch) => ParamsSearch) | null;
  encodeParams?: ((channels: ParamsSearch) => ParamsSearch) | null;
  canActivate?: GuardFnFactory<Dependencies> | null;
  canDeactivate?: GuardFnFactory<Dependencies> | null;
}
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Adding static forwardTo
routesApi.update("old-page", { forwardTo: "new-page" });

// Adding dynamic forwardTo
routesApi.update("landing", {
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});

// Removing forwardTo
routesApi.update("old-page", { forwardTo: null });

// Updating defaults — each slot is its own channel
routesApi.update("users", { defaultParams: { id: "1" } });
routesApi.update("users", { defaultSearch: { page: 1, limit: 10 } });

// Adding decoder for parameters
routesApi.update("users.profile", {
  decodeParams: ({ params, search }) => ({
    params: { ...params, id: Number(params.id) },
    search,
  }),
});

// Adding encoder for buildPath
routesApi.update("products", {
  encodeParams: ({ params, search }) => ({
    params: { ...params, id: `product-${params.id}` },
    search,
  }),
});

// Updating activation guard
routesApi.update("admin", {
  canActivate: (router, getDependency) => (toState, fromState) => {
    return getDependency("auth").isAdmin();
  },
});

// Adding deactivation guard
routesApi.update("editor", {
  canDeactivate: (router, getDependency) => (toState, fromState) => {
    return !getDependency("formState").isDirty();
  },
});

// Removing deactivation guard
routesApi.update("editor", { canDeactivate: null });

// Multiple updates at once
routesApi.update("dashboard", {
  defaultParams: { tab: "overview" },
  canActivate: authGuardFactory,
});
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

- **Type**: `RouteConfigUpdate<Dependencies>`
- **Purpose**: Object with configuration updates
- **Allowed values**: Plain object (not `null`, not array, not primitive)

#### Updates Fields

| Field           | Type                                   | Description                         |
| --------------- | -------------------------------------- | ----------------------------------- |
| `forwardTo`     | `string \| ForwardToCallback \| null`  | Route name or callback for redirect |
| `defaultParams` | `Params \| null`                       | Default parameters                  |
| `defaultSearch` | `SearchParams \| null`                 | Default query params                |
| `decodeParams`  | `((channels) => ParamsSearch) \| null` | URL → state, both channels          |
| `encodeParams`  | `((channels) => ParamsSearch) \| null` | State → URL, both channels          |
| `canActivate`   | `GuardFnFactory<Dependencies> \| null` | Activation guard factory            |
| `canDeactivate` | `GuardFnFactory<Dependencies> \| null` | Deactivation guard factory          |

#### Semantics of `null`

- Passing `null` for any field **removes** the corresponding configuration
- Absent field (or `undefined`) -- **no-op**, existing value is preserved

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **Config update**: Modifies corresponding entries in `config.forwardMap`, `config.forwardFnMap`, `config.defaultParams`, `config.defaultSearch`, `config.decoders`, `config.encoders`
- **Lifecycle update**: Registers/removes `canActivate` and `canDeactivate` handlers
- **Custom fields**: Shallow-merges plugin-defined fields into `routeCustomFields` (`null` removes a field); read lazily via `getPluginApi(router).getRouteConfig(name)`
- **Forward cache**: On `forwardTo` change -- revalidation and chain caching
- **matchPath/buildPath**: Changes apply immediately

### What is NOT changed

| Component  | Reason                                 |
| ---------- | -------------------------------------- |
| Route tree | Route structure is not rebuilt         |
| `name`     | Route name cannot be changed           |
| `path`     | Route path cannot be changed           |
| `children` | Children cannot be modified via update |
| Active state (`getState().path`) | Not recomputed — updating the **active** route's `encodeParams` / `decodeParams` / `defaultParams` / `forwardTo` leaves `state.path` built by the old config until the next navigation. Call `navigate(name, params, search, { reload: true })` to rebuild it. |

## 6. Possible Errors

| Condition                                      | Error            | Message                                                                                       |
| ---------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------- |
| Router disposed                                | `RouterError`    | `ROUTER_DISPOSED`                                                                             |
| `name` not string                              | `TypeError`      | `Route name must be a string`                                                                 |
| `name` whitespace-only                         | `TypeError`      | `must not be whitespace-only`                                                                 |
| `name` doesn't match pattern                   | `TypeError`      | `does not match pattern`                                                                      |
| `name` > 10000 characters                      | `TypeError`      | `exceeds maximum length`                                                                      |
| `name` is empty string                         | `ReferenceError` | `[router.updateRoute] Invalid name: empty string. Cannot update root node.`                   |
| Route doesn't exist                            | `ReferenceError` | `[real-router] updateRoute: route "X" does not exist`                                         |
| `updates` is `null`                            | `TypeError`      | `[real-router] updateRoute: updates must be an object, got null`                              |
| `updates` is primitive                         | `TypeError`      | `[real-router] updateRoute: updates must be an object, got {type}`                            |
| `updates` is array                             | `TypeError`      | `[real-router] updateRoute: updates must be an object, got array`                             |
| `forwardTo` wrong type                         | `TypeError`      | `[real-router] updateRoute: forwardTo must be a string, function, or null, got {type}`        |
| `defaultParams` not object                     | `TypeError`      | `[real-router] updateRoute: defaultParams must be an object or null, got {type}`              |
| `decodeParams` not function                    | `TypeError`      | `[real-router] updateRoute: decodeParams must be a function or null, got {type}`              |
| `encodeParams` not function                    | `TypeError`      | `[real-router] updateRoute: encodeParams must be a function or null, got {type}`              |
| `decodeParams` is async                        | `TypeError`      | `[real-router] updateRoute: decodeParams cannot be an async function`                         |
| `encodeParams` is async                        | `TypeError`      | `[real-router] updateRoute: encodeParams cannot be an async function`                         |
| `forwardTo` callback is async                  | `TypeError`      | `[real-router] updateRoute: forwardTo callback cannot be an async function`                   |
| `forwardTo` target doesn't exist               | `Error`          | `[real-router] updateRoute: forwardTo target "X" does not exist`                              |
| `forwardTo` creates cycle                      | `Error`          | `Circular forwardTo: A -> B -> A`                                                             |
| `forwardTo` chain > 100                        | `Error`          | `forwardTo chain exceeds maximum depth (100): ...`                                            |
| `forwardTo` target requires unavailable params | `Error`          | `[real-router] forwardTo target "X" requires params [Y] that are not available in source "Z"` |

> **Without `@real-router/validation-plugin`, most rows above are NOT thrown.** Core trusts its input: `ROUTER_DISPOSED`, the core-resolved forward-chain errors (`Circular forwardTo`, `forwardTo chain exceeds maximum depth`), and — **since #967** — an **async `forwardTo` callback** are always thrown. The async check is now a core guard (`forwardTo callback cannot be async for route "X"`, parity with `add`/`replace`); with the plugin its own `forwardTo callback cannot be an async function` message fires first (row above), without it core's message does — either way `update` rejects it at registration instead of deferring a `TypeError` to navigation. A **reserved `@@` route name** is also always rejected (`[router.updateRoute] Route name "@@…" uses the reserved "@@" prefix` — #1047/#238: internal routes cannot be updated, with or without the plugin). The type-validation rows, `route does not exist` (for a non-`@@` name), and `forwardTo target does not exist` still require the validation-plugin — without it `update("nonexistent", …)` is a **genuine no-op**: it neither throws nor seeds any config/guard, and emits no `TREE_CHANGED` event (#1205 — previously it silently wrote `defaultParams` + a guard that a later `add()` of that name inherited). Register `validationPlugin()` (typically `__DEV__`-gated) for the throwing checks.

### Warning (non-blocking)

| Condition              | Action                              |
| ---------------------- | ----------------------------------- |
| Navigation in progress | `console.error()`, update continues |

Unlike `replaceRoutes` / `clearRoutes` (which **no-op** during an in-flight navigation) and `removeRoute` (which blocks removing the active route), `update` only logs a warning and **proceeds** — an in-flight navigation that reads the route's guard/encoder *after* the update sees the new config (no snapshot isolation). Prefer updating outside an active transition.

### Error Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Validation errors
routesApi.update(123 as any, {}); // TypeError: not a string
routesApi.update("nonexistent", {}); // ReferenceError: does not exist
routesApi.update("route", null as any); // TypeError: must be an object
routesApi.update("route", [] as any); // TypeError: got array

// forwardTo errors
routesApi.update("a", { forwardTo: "nonexistent" }); // Error: target does not exist
routesApi.update("a", { forwardTo: "a" }); // Error: Circular forwardTo

// Transformer function errors
routesApi.update("r", { decodeParams: "string" as any }); // TypeError: must be a function
routesApi.update("r", { decodeParams: async (p) => p }); // TypeError: cannot be async

// Router disposed
router.dispose();
routesApi.update("home", {}); // RouterError: ROUTER_DISPOSED
```

## 7. Related Methods

| Method                                                       | When to use                               |
| ------------------------------------------------------------ | ----------------------------------------- |
| [`getRoutesApi().add`](addRoute)                             | Adding new routes                         |
| [`getRoutesApi().remove`](removeRoute)                       | Removing a route                          |
| [`getRoutesApi().clear`](clearRoutes)                        | Removing all routes                       |
| [`getRoutesApi().get`](getRoute)                             | Getting current route definition          |
| [`getRoutesApi().has`](hasRoute)                             | Checking route existence                  |
| [`getLifecycleApi().addActivateGuard`](addActivateGuard)     | Direct canActivate handler registration   |
| [`getLifecycleApi().addDeactivateGuard`](addDeactivateGuard) | Direct canDeactivate handler registration |

## 8. Behavior

### forwardTo

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi, getPluginApi } from "@real-router/core/api";

const router = createRouter([
  { name: "source", path: "/source" },
  { name: "target", path: "/target" },
  { name: "target2", path: "/target2" },
]);
const routesApi = getRoutesApi(router);
const pluginApi = getPluginApi(router);

// Adding forwardTo
routesApi.update("source", { forwardTo: "target" });

// Updating existing forwardTo
routesApi.update("source", { forwardTo: "target2" });

// Removing forwardTo via null
routesApi.update("source", { forwardTo: null });

// Works with matchPath after update
routesApi.update("source", { forwardTo: "target" });
const state = pluginApi.matchPath("/source");
expect(state?.name).toBe("target"); // Redirect applied
```

### Dynamic forwardTo

```typescript
// Switching from static to dynamic
routesApi.update("landing", {
  forwardTo: (getDependency) => getDependency("config").target,
});

// Switching from dynamic to static
routesApi.update("landing", { forwardTo: "dashboard" });

// Switching to null clears both static and dynamic
routesApi.update("landing", { forwardTo: null });

// Dynamic forwardTo skips target/cycle validation at update time
// (validated at navigation time instead)
routesApi.update("landing", {
  forwardTo: (getDep) => getDep("config").target,
});
// No error even if "config" dependency target doesn't exist yet
```

### Cycle Detection

```typescript
// Direct cycle (A -> A)
expect(() => routesApi.update("a", { forwardTo: "a" })).toThrowError(
  /Circular forwardTo/,
);

// Indirect cycle (A -> B -> C -> A)
routesApi.update("a", { forwardTo: "b" });
routesApi.update("b", { forwardTo: "c" });
expect(() => routesApi.update("c", { forwardTo: "a" })).toThrowError(
  /Circular forwardTo/,
);
```

### defaultParams

```typescript
// Adding
routesApi.update("users", { defaultParams: { page: 1, limit: 10 } });

// Updating (full replacement, not merge)
routesApi.update("users", { defaultParams: { page: 2 } });
// limit is NOT preserved!

// Removing via null
routesApi.update("users", { defaultParams: null });
```

### decodeParams

```typescript
// Adding decoder
const decoder = (params) => ({ ...params, id: Number(params.id) });
routesApi.update("items", { decodeParams: decoder });

// Usage in matchPath
const state = pluginApi.matchPath("/items/123");
expect(state?.params.id).toBe(123); // number, not string
expect(typeof state?.params.id).toBe("number");

// Removing via null
routesApi.update("items", { decodeParams: null });
```

### encodeParams

```typescript
// Adding encoder
const encoder = (params) => ({ ...params, id: `user-${params.id}` });
routesApi.update("users", { encodeParams: encoder });

// Usage in buildPath
const path = router.buildPath("users", { id: "123" });
expect(path).toBe("/users/user-123");

// Removing via null
routesApi.update("users", { encodeParams: null });
```

### canActivate

```typescript
// Adding guard
const guardFactory = () => () => true;
routesApi.update("secure", { canActivate: guardFactory });
// Guard will be checked during navigation

// Updating guard (blocks navigation)
const blockingGuard = () => () => false;
routesApi.update("secure", { canActivate: blockingGuard });

// Navigation to 'secure' will now be blocked
try {
  await router.navigate("secure");
} catch (err) {
  expect(err?.code).toBe("CANNOT_ACTIVATE");
}

// Removing via null
routesApi.update("secure", { canActivate: null });
// Navigation now allowed
```

> **`null` clears the route-config (definition) guard only (#952).** A guard added independently via `getLifecycleApi().addActivateGuard(name, …)` (an *external* guard) **survives** `update(name, { canActivate: null })` — and likewise for `canDeactivate`. Clear an external guard with `getLifecycleApi().removeActivateGuard(name)` instead.

### canDeactivate

```typescript
// Adding guard
const guardFactory = () => () => false;
routesApi.update("editor", { canDeactivate: guardFactory });

// Navigation away from 'editor' will now be blocked
await router.navigate("editor");
try {
  await router.navigate("home");
} catch (err) {
  expect(err?.code).toBe("CANNOT_DEACTIVATE");
}

// Replacing guard
const newGuard = () => () => true;
routesApi.update("editor", { canDeactivate: newGuard });
// Navigation now allowed

// Removing via null
routesApi.update("editor", { canDeactivate: null });
// Guard cleared, navigation allowed
```

### Custom fields (plugin-defined)

Plugins add **custom fields** to routes via module augmentation — lifecycle hooks (`onEnter`/`onStay`/`onLeave`/`onNavigate`), `preload`, `searchSchema`, etc. `update` patches these too, symmetric with `add`/`replace`, so you can hot-swap plugin config at runtime:

```typescript
// Hot-swap a lifecycle hook (requires @real-router/lifecycle-plugin)
routesApi.update("dashboard", { onNavigate: () => () => track("dashboard") });

// Swap a preload factory (requires @real-router/preload-plugin)
routesApi.update("users", { preload: () => (params) => fetchUsers(params) });

// Swap a search schema (requires @real-router/search-schema-plugin)
routesApi.update("search", { searchSchema: nextSchema });

// Remove a custom field
routesApi.update("dashboard", { onNavigate: null });
```

**Merge semantics** mirror the structural fields:

- Shallow-merge by patch key — sibling custom fields are preserved.
- `null` removes a single field; removing the last one drops the route's custom-field record entirely (`getPluginApi(router).getRouteConfig(name)` returns `undefined`).
- `undefined` (or an absent key) is a no-op.

**Typing:** custom fields are typed precisely only when the owning plugin augments `RouteConfigUpdate` (each does, mirroring its `Route` augmentation). The interface stays closed — typos in structural field names remain compile errors.

**Pickup is lazy:** a custom-field-only update emits no `Routes-Mutation-Event` (consumers — lifecycle/preload/search-schema — read the field lazily, so the next read/navigation observes the new value). A custom-field getter that throws aborts the update before any write (atomic), and a previously [cloned](clone) router is unaffected by later updates on the source.

### Atomicity

`update` is **all-or-nothing across the whole patch** (prepare-then-commit, #951): every field is computed and validated before any field is written, so a throw from ANY field leaves the route's prior config fully intact — including **core-level** throws that fire without the validation-plugin.

```typescript
// A validation-plugin error (defaultParams type) -- nothing is applied
expect(() =>
  routesApi.update("route", {
    forwardTo: "target",
    defaultParams: "invalid" as any, // TypeError (with validation-plugin)
  }),
).toThrowError(/defaultParams must be an object/);
// forwardTo was NOT applied

// A CORE throw also rolls back the whole patch — no plugin needed (#951).
// A guard factory that throws on compile, an async forwardTo (#967), or a
// cyclic forwardTo aborts before ANY field (incl. a sibling forwardTo) commits:
expect(() =>
  routesApi.update("route", {
    forwardTo: "target", // valid
    canActivate: () => {
      throw new Error("boom"); // throws on compile
    },
  }),
).toThrowError("boom");
// Neither forwardTo nor the guard was applied.
```

### Edge Cases

```typescript
// Empty object -- no-op
expect(() => routesApi.update("route", {})).not.toThrowError();

// Missing fields -- existing values preserved
routesApi.update("preserve", {});
// defaultParams, decoders, encoders etc. remain unchanged

// Replacement, not merge
routesApi.update("seq", { defaultParams: { a: 1, b: 2 } });
routesApi.update("seq", { defaultParams: { c: 3 } });
// Result: { c: 3 } -- a, b are lost
```

### Guarantees

- Changes are applied atomically (all or nothing)
- On validation error -- config is not changed
- `null` removes property, `undefined` -- no-op
- Updates apply immediately (affect matchPath/buildPath)
- `forwardTo` chains are validated for cycles and depth
- Async functions for decoder/encoder/forwardTo callback are forbidden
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

// Master: for canActivate -- separate method
router.canActivate("users", guardFactory);

// Master: removal -- setting undefined or delete
delete router.config.defaultParams["users"];
router.config.forwardMap["old"] = undefined;
```

**Problems with master approach:**

| Problem                         | Description                                                  |
| ------------------------------- | ------------------------------------------------------------ |
| **No public API**               | Direct access to `router.config` -- internal structure       |
| **No validation**               | forwardTo could reference non-existent route                 |
| **No cycle check**              | Could create A -> B -> A cycle                               |
| **No params check**             | forwardTo could require unavailable parameters               |
| **Scattered operations**        | Each property -- separate operation                          |
| **No atomicity**                | Partial updates on error                                     |
| **No forwardMap cache cleanup** | After forwardMap change cache wasn't updated                 |
| **Async functions**             | Could set async decoder/encoder (breaks matchPath/buildPath) |

### Advantages of New Method

| Aspect                   | Master (no method)       | Current (`getRoutesApi().update`)           |
| ------------------------ | ------------------------ | ------------------------------------------- |
| **API**                  | Internal `config` access | Explicit standalone function                |
| **Route validation**     | No                       | Existence check                             |
| **forwardTo validation** | No                       | Target exists, no cycles, params compatible |
| **Type validation**      | No                       | Full type validation                        |
| **Async detection**      | No                       | Async decoder/encoder/forwardTo forbidden   |
| **Atomicity**            | No                       | All or nothing                              |
| **Property removal**     | `delete` / `undefined`   | `null` semantics                            |
| **Cache invalidation**   | Manual                   | Automatic                                   |
| **TypeScript**           | No                       | Full typing                                 |

### Breaking Changes

| Severity | What Changed | Was                  | Now                             | Impact                |
| -------- | ------------ | -------------------- | ------------------------------- | --------------------- |
| CRITICAL | API access   | `router.config.*`    | `getRoutesApi(router).update()` | Change all call sites |
| HIGH     | Return value | None (direct assign) | `void`                          | No chaining           |
| HIGH     | Validation   | None                 | Full validation                 | Invalid data breaks   |

### Summary

| Category         | Status            |
| ---------------- | ----------------- |
| Breaking Changes | None (new method) |
| Public API       | Added             |
| Validation       | Full              |
| Atomicity        | All or nothing    |
| TypeScript       | Full typing       |
| Cache management | Automatic update  |
