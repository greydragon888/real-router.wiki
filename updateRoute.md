# getRoutesApi().update

## 1. Overview

- **What it does**: Updates configuration of an existing route without rebuilding the route tree. Allows changing `forwardTo`, `defaultParams`, `defaultSearch`, `decodeParams`, `encodeParams`, `canActivate`, `canDeactivate` — the seven members of `RouteConfigUpdate` — and plugin-defined **custom fields** (lifecycle hooks, `preload`, `searchSchema`, …). Use `null` to remove a property.
- **When to use**:
  - Dynamic redirect changes (`forwardTo`)
  - Updating default parameters
  - Replacing encoder/decoder functions
  - Changing guards at runtime
  - Hot-swapping plugin config — lifecycle hooks, `preload`, `searchSchema` — at runtime
  - Hot reload of route configuration

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

routesApi.update(name: string, updates: RouteConfigUpdate<Dependencies>): void
```

### RouteConfigUpdate

```typescript
import type { RouteConfigUpdate } from "@real-router/core";
```

```typescript
interface RouteConfigUpdate<
  Dependencies extends DefaultDependencies = DefaultDependencies, // DefaultDependencies = object
> {
  forwardTo?: string | ForwardToCallback<Dependencies> | null;
  defaultParams?: Params | null;
  defaultSearch?: SearchParams | null;
  decodeParams?: ((channels: UrlChannels) => ParamsSearch) | null;
  encodeParams?: ((channels: ParamsSearch) => ParamsSearch) | null;
  canActivate?: GuardFnFactory<Dependencies> | null;
  canDeactivate?: GuardFnFactory<Dependencies> | null;
}
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

// The dependencies this page's callbacks read
const router = createRouter(routes, {}, { auth, formState, config });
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
  defaultSearch: { tab: "overview" },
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
| `decodeParams`  | `((channels: UrlChannels) => ParamsSearch) \| null` | URL → state, both channels |
| `encodeParams`  | `((channels) => ParamsSearch) \| null` | State → URL, both channels          |
| `canActivate`   | `GuardFnFactory<Dependencies> \| null` | Activation guard factory            |
| `canDeactivate` | `GuardFnFactory<Dependencies> \| null` | Deactivation guard factory          |

#### Semantics of `null`

- Passing `null` for any field **removes** the corresponding configuration
- Passing a type-invalid **falsy** value (`0`, `""`, `false`, `NaN` — all refused by TypeScript) is treated as if the field were not in the patch at all, which is what `createRouter` / `add` / `replace` already do with the same declaration. Any value already stored for that field stands, and no `TREE_CHANGED` is emitted. `@real-router/validation-plugin` reports such a value for all seven structural fields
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
| Active state (`getState().path`) | Not recomputed — updating the **active** route's `encodeParams` / `decodeParams` / `defaultParams` / `defaultSearch` / `forwardTo` leaves `state.path` built by the old config until the next navigation. Measured: on `defaultSearch: {page:"1"} → {page:"9"}` the committed path stays `/q?page=1` while `buildPath` already returns `/q?page=9`. Call `navigate(name, params, search, { reload: true })` with the state's own bags to rebuild it: a changed codec applies, but a default the state already holds stays — that `search` still carries `page: "1"`, so leave a key out to take its new default. |

## 6. Possible Errors

| Condition                                      | Error            | Message                                                                                       |
| ---------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------- |
| Router disposed                                | `RouterError`    | `DISPOSED`                                                                             |
| `name` not string                              | `TypeError`      | `[router.updateRoute] Route name must be a string, got {type}` — **bare core too**, identical message |
| `name` whitespace-only                         | `TypeError`      | `[router.updateRoute] Route name cannot contain only whitespace`                              |
| `name` not a route name — a space, a Unicode letter, a segment starting with a digit, a leading, trailing or doubled dot | `TypeError`      | `[router.updateRoute] Invalid route name "{name}". Each segment must start with a letter or underscore, followed by letters, numbers, underscores, or hyphens. Segments are separated by dots (e.g., "users.profile").` |
| `name` > 10000 characters                      | `TypeError`      | `[router.updateRoute] Route name exceeds maximum length of 10000 characters. This is a technical safety limit.` |
| `name` is empty string                         | `ReferenceError` | `[router.updateRoute] Invalid name: empty string. Cannot update root node.`                   |
| Route doesn't exist                            | `ReferenceError` | `[router.updateRoute] route "X" does not exist`                                               |
| `updates` is `null`                            | `TypeError`      | `[router.updateRoute] updates must be an object, got null`                                    |
| `updates` is primitive                         | `TypeError`      | `[router.updateRoute] updates must be an object, got {type}`                                  |
| `updates` is array                             | `TypeError`      | `[router.updateRoute] updates must be an object, got array[{length}]`                         |
| `forwardTo` wrong type                         | `TypeError`      | `[router.updateRoute] forwardTo must be a string, function, or null, got {type}`              |
| `defaultParams` not object                     | `TypeError`      | `[router.updateRoute] defaultParams must be an object or null, got {type}`                    |
| `decodeParams` not function                    | `TypeError`      | `[router.updateRoute] decodeParams must be a function or null, got {type}`                    |
| `encodeParams` not function                    | `TypeError`      | `[router.updateRoute] encodeParams must be a function or null, got {type}`                    |
| `decodeParams` is async                        | `TypeError`      | `[router.updateRoute] decodeParams cannot be an async function`                               |
| `encodeParams` is async                        | `TypeError`      | `[router.updateRoute] encodeParams cannot be an async function`                               |
| `forwardTo` callback is async                  | `TypeError`      | `[router.updateRoute] forwardTo callback cannot be an async function`                         |
| `forwardTo` target doesn't exist               | `Error`          | `[router.updateRoute] forwardTo target "X" does not exist for route "Y"`                      |
| `forwardTo` creates cycle                      | `Error`          | `[router] Circular forwardTo: A → B → A`                                                               |
| `forwardTo` chain > 100                        | `Error`          | `[router] forwardTo chain exceeds maximum depth (100): ...`                                            |
| `forwardTo` target requires unavailable params | `Error`          | `[router.updateRoute] forwardTo target "X" requires params [Y] that are not available in source route "Z"` |

> **Without `@real-router/validation-plugin`, most rows above are NOT thrown.** Core trusts its input: `DISPOSED`, the core-resolved forward-chain errors (a circular chain and one past the maximum depth), a **truthy `forwardTo` that is neither a string nor a synchronous function**, a **string `forwardTo` that names no route**, and a **truthy `decodeParams` / `encodeParams` that is not a function** are always thrown. The `forwardTo` checks are core guards, with the same wording `add` / `replace` give — `[router] forwardTo must be a string or function for route "X", got {type}`, `[router] forwardTo callback cannot be async for route "X"` and `[router] forwardTo target "X" does not exist for route "Y"`; with the plugin its own `[router.updateRoute]` messages fire first (rows above), without it core's do — either way `update` rejects the value at registration instead of deferring a `TypeError` to navigation. The codec check prints `[router] Route "X" decodeParams must be a function` without the plugin; with it, the plugin's `[router.updateRoute] decodeParams must be a function or null, got {type}` (row above) fires first. A **non-string `name`** is always rejected too, with the plugin's own wording (`[router.updateRoute] Route name must be a string, got {type}`) — the reserved-name backstop type-checks its input before testing it. A **reserved `@@` route name** is also always rejected (`[router.updateRoute] Route name "@@…" uses the reserved "@@" prefix` — internal routes cannot be updated, with or without the plugin). The other type-validation rows, a route that does not exist (for a non-`@@` name), and a `forwardTo` target that needs params the source lacks still require the validation-plugin — without it `update("nonexistent", …)` is a **genuine no-op**: it neither throws nor seeds any config/guard, and emits no `TREE_CHANGED` event. Register `validationPlugin()` (typically `__DEV__`-gated) for the throwing checks.

### Warning (non-blocking)

| Condition              | Action                              |
| ---------------------- | ----------------------------------- |
| Navigation in progress | `console.error()`, update continues |

The diagnostic is emitted **after** the existence check, so `update()` of a name that is not a route logs nothing — it is a silent no-op, because announcing an update that does not happen is worse than saying nothing.

Unlike `replaceRoutes` / `clearRoutes` (which **no-op** during an in-flight navigation) and `removeRoute` (which blocks removing the active route), `update` only logs a warning and **proceeds** — an in-flight navigation that reads the route's guard/encoder *after* the update sees the new config (no snapshot isolation). Prefer updating outside an active transition.

### Error Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Validation errors
routesApi.update(123 as any, {}); // TypeError: [router.updateRoute] Route name must be a string, got number
routesApi.update("nonexistent", {}); // ReferenceError: does not exist
routesApi.update("route", null as any); // TypeError: must be an object
routesApi.update("route", [] as any); // TypeError: got array

// forwardTo errors
routesApi.update("a", { forwardTo: "nonexistent" }); // Error: target does not exist
routesApi.update("a", { forwardTo: "a" }); // Error: [router] Circular forwardTo: a → a → a

// Transformer function errors
routesApi.update("r", { decodeParams: "string" as any }); // TypeError: must be a function
// @ts-expect-error — a codec returns its channels, not a promise of them
routesApi.update("r", { decodeParams: async (p) => p }); // TypeError: cannot be async

// Router disposed
router.dispose();
routesApi.update("home", {}); // RouterError: DISPOSED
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

const router = createRouter(
  [
    { name: "source", path: "/source" },
    { name: "target", path: "/target" },
    { name: "target2", path: "/target2" },
  ],
  {},
  { config }, // the dynamic forwardTo below reads config
);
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

The path channel: it fills path slots. A key the route declares as a query param is refused here (`TypeError`) — query defaults go in `defaultSearch`, below.

```typescript
// Route: { name: "archive", path: "/archive/:year/:month" }

// Adding
routesApi.update("archive", { defaultParams: { year: "2026", month: "12" } });
router.buildPath("archive"); // "/archive/2026/12"

// Updating (full replacement, not merge)
routesApi.update("archive", { defaultParams: { year: "2025" } });
// month is NOT preserved!

// Removing via null
routesApi.update("archive", { defaultParams: null });
```

### defaultSearch

The query-channel twin, patched and cleared the same way:

```typescript
routesApi.update("users", { defaultSearch: { tab: "info" } });
router.buildPath("users", { id: "1" }); // "/users/1?tab=info"

routesApi.update("users", { defaultSearch: null });
router.buildPath("users", { id: "1" }); // "/users/1"
```

### decodeParams

A codec takes and returns **both channels** — one `{ params, search }` object,
not a bare params bag. A decoder receives the URL's values (`UrlChannels`: path
slots as strings, query values as the parser typed them) and returns state
values:

```typescript
// Adding decoder
const decoder = ({ params, search }: UrlChannels) => ({
  params: { ...params, id: Number(params.id) },
  search,
});
routesApi.update("items", { decodeParams: decoder });

// Usage in matchPath
const state = pluginApi.matchPath("/items/123?tab=x");
expect(state?.params.id).toBe(123); // number, not string
expect(state?.search).toStrictEqual({ tab: "x" }); // query passed through

// Removing via null
routesApi.update("items", { decodeParams: null });
```

⚠ **A single-bag codec fails silently.** `(params) => ({ ...params, id: Number(params.id) })`
does not throw — it receives `{ params, search }`, so `params.id` is `undefined`
and the returned object is not a valid channel pair. Measured, the state comes
back untouched: `params: { id: "123" }`, still a string.

### encodeParams

```typescript
// Adding encoder
const encoder = ({ params, search }: ParamsSearch) => ({
  params: { ...params, id: `user-${params.id}` },
  search,
});
routesApi.update("users", { encodeParams: encoder });

// Usage in buildPath
const path = router.buildPath("users", { id: "123" });
expect(path).toBe("/users/user-123");

// Removing via null
routesApi.update("users", { encodeParams: null });
```

The single-bag form fails the same silent way here: measured,
`buildPath("users", { id: "123" })` returns `/users/123` — the encoder ran and
changed nothing.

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
await expect(router.navigate("secure")).rejects.toMatchObject({
  code: "CANNOT_ACTIVATE",
});

// Removing via null
routesApi.update("secure", { canActivate: null });
// Navigation now allowed
```

> **`null` clears the route-config (definition) guard only.** A guard added independently via `getLifecycleApi().addActivateGuard(name, …)` (an *external* guard) **survives** `update(name, { canActivate: null })` — and likewise for `canDeactivate`. Clear an external guard with `getLifecycleApi().removeActivateGuard(name)` instead.

### canDeactivate

```typescript
// Adding guard
const guardFactory = () => () => false;
routesApi.update("editor", { canDeactivate: guardFactory });

// Navigation away from 'editor' will now be blocked
await router.navigate("editor");
await expect(router.navigate("home")).rejects.toMatchObject({
  code: "CANNOT_DEACTIVATE",
});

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
import { lifecyclePluginFactory } from "@real-router/lifecycle-plugin";
import { preloadPluginFactory } from "@real-router/preload-plugin";
import { searchSchemaPlugin } from "@real-router/search-schema-plugin";

router.usePlugin(lifecyclePluginFactory(), preloadPluginFactory(), searchSchemaPlugin());

// Hot-swap a lifecycle hook (requires @real-router/lifecycle-plugin)
routesApi.update("dashboard", { onNavigate: () => () => track("dashboard") });

// Swap a preload factory (requires @real-router/preload-plugin)
routesApi.update("users", { preload: () => ({ params }) => fetchUsers(params) });

// Swap a search schema (requires @real-router/search-schema-plugin)
routesApi.update("search", { searchSchema: nextSchema });

// Remove a custom field
routesApi.update("dashboard", { onNavigate: null });
```

**Merge semantics** mirror the structural fields:

- Shallow-merge by patch key — sibling custom fields are preserved.
- `null` removes a single field; removing the last one drops the route's custom-field record entirely (`getPluginApi(router).getRouteConfig(name)` returns `undefined`).
- `undefined` (or an absent key) is a no-op.
- A field whose NAME shadows an `Object.prototype` member is stored as ordinary
  data, whatever the name — including `"__proto__"`, whose write would otherwise
  hit the inherited setter (an object value swapping the record's prototype, so
  plugins read the injected fields by key while `Object.keys` showed nothing; a
  scalar vanishing silently). ⚑ **The rule is not about that one name.** What
  actually decides is what YOUR application put on `Object.prototype`: a library
  extension defining `Object.prototype.zzHaz` intercepts a
  `update("home", { zzHaz: 42 })` just as effectively, and worse — measured, a
  getter+setter pair made `update()` report SUCCESS while the value went to the
  foreign setter and the field vanished, emptying the record so
  `getPluginApi(router).getRouteConfig("home")` answered `undefined`. Every
  patch key is written by definition, not by assignment, so every name is safe.
- Whether a patch even CARRIES such a key depends on how you built it, and the
  rule is "define vs assign" rather than a list of APIs. Anything that DEFINES the
  property produces the own entry — `JSON.parse`, a computed key
  (`{ ["__proto__"]: v }`), a spread of a parsed bag, `Object.fromEntries`,
  `structuredClone`, `Object.defineProperty`. Anything that ASSIGNS does not,
  because it hits the same inherited setter: a source literal
  (`{ __proto__: v }`), `Object.assign({}, parsed)`, and `bag[key] = v` at
  runtime. All nine measured.
- ⚠ **This is the custom-field rule, and it is the OPPOSITE of the state-channel
  one.** A `defaultParams` / `defaultSearch` patch is not stored as data: those
  bags feed `state.params` and `state.search`, where an own `__proto__` is
  DROPPED at every copy site. So the same key on the same call is kept
  when it names a custom field and dropped when it names a default — deliberately,
  because a custom field is your own record and a state channel is a published
  surface.

**Typing:** custom fields are typed precisely only when the owning plugin augments `RouteConfigUpdate` (each does, mirroring its `Route` augmentation). The interface stays closed — typos in structural field names remain compile errors.

**Pickup is lazy:** a custom-field-only update emits no `Routes-Mutation-Event` (consumers — lifecycle/preload/search-schema — read the field lazily, so the next read/navigation observes the new value). A custom-field getter that throws aborts the update before any write (atomic), and a previously [cloned](clone) router is unaffected by later updates on the source.

### Atomicity

`update` is **all-or-nothing across the whole patch** (prepare-then-commit): every field is computed and validated before any field is written, so a throw from ANY field leaves the route's prior config fully intact — including **core-level** throws that fire without the validation-plugin.

```typescript
// A validation-plugin error (defaultParams type) -- nothing is applied
expect(() =>
  routesApi.update("route", {
    forwardTo: "target",
    defaultParams: "invalid" as any, // TypeError (with validation-plugin)
  }),
).toThrowError(/defaultParams must be an object/);
// forwardTo was NOT applied

// A CORE throw also rolls back the whole patch — no plugin needed.
// A guard factory that throws on compile, or a forwardTo that is async, cyclic
// or names no route, aborts before ANY field (incl. a sibling forwardTo) commits:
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
- A string `forwardTo` is validated for a missing target, cycles and chain depth
- Async functions for decoder/encoder/forwardTo callback are forbidden
- Route structure (name, path, children) is immutable
