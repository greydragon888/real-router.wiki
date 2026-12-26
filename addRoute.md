# getRoutesApi().add

## 1. Overview

- **What it does**: Adds one or more routes to the router after its creation. Supports adding a single route or an array of routes (batch), optionally under a parent route.
- **When to use**:
  - Dynamic route addition at runtime
  - Lazy loading routes (code splitting)
  - Registering routes from plugins or modules
  - Adding child routes under an existing parent

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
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

const router = createRouter(routes, {}, { auth }); // the dynamic forwardTo below reads auth
const routesApi = getRoutesApi(router);

// Single route
routesApi.add({ name: "users", path: "/users" });

// Array of routes (batch) — preferred over loop.
// Nest children INSIDE the batch entry. A flat dotted name like "users.view" is
// REJECTED — with or without the validation plugin ("cannot contain dots").
// Use a `children` array (below) or the `{ parent }` option instead; the full
// dotted name is what the tree derives, and it is what you pass everywhere a
// route is ADDRESSED.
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
  path: "/admin?tab",
  canActivate: authGuardFactory,
  canDeactivate: unsavedChangesGuardFactory,
  defaultSearch: { tab: "dashboard" },
  decodeParams: ({ params, search }) => ({
    params: { ...params, decoded: true },
    search,
  }),
  encodeParams: ({ params, search }) => ({
    params: { ...params, encoded: true },
    search,
  }),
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
| `defaultSearch` | `SearchParams`                              | No       | Default query params                |
| `decodeParams`  | `(channels: UrlChannels) => ParamsSearch`   | No       | URL → state, both channels          |
| `encodeParams`  | `(channels: ParamsSearch) => ParamsSearch`  | No       | State → URL, both channels          |

### Validation

| Field           | Requirements                                            |
| --------------- | ------------------------------------------------------- |
| `name`          | String, `^[A-Za-z_][\w-]*$` — letters/digits/underscore/hyphen, **no dots** (a dotted `name` is rejected; nest via `children` / `{ parent }`) |
| `path`          | String without spaces/tabs/newlines                     |
| `children`      | Array (if specified)                                    |
| `canActivate`   | Function (if specified)                                 |
| `canDeactivate` | Function (if specified)                                 |
| `defaultParams` | Plain object (if specified). **Path channel** — naming a key the route declares with `?` is rejected **always**, plugin or not (see below) |
| `defaultSearch` | Plain object (if specified). **Query channel** — the slot for a `?`-declared name |
| `decodeParams`  | Synchronous function (if specified)                     |
| `encodeParams`  | Synchronous function (if specified)                     |
| `forwardTo`     | Route-name string or synchronous function. A string is the **full dotted name** of a route the table or the batch declares — a missing target is rejected **always**, plugin or not |
| `parent`        | Non-empty string; **full dotted name** of an existing route (e.g. `"settings.advanced"`) |

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **Route tree**: the tree is rebuilt (and the matcher re-derived)
- **Config**: `decoders`, `encoders`, `defaultParams`, `defaultSearch`, `forwardMap` are registered
- **Lifecycle handlers**: `canActivate` and `canDeactivate` handlers are registered
- **Forward cache**: the forward-redirect cache is revalidated
- **`TREE_CHANGED` event**: a successful `add` emits `{ op: "add", added: [...] }` (FLAT, full dotted names) to `getRoutesApi(router).subscribeChanges(...)` listeners — see [Routes-Mutation-Event](Routes-Mutation-Event.md). `add([])` with a listener still emits `{ op: "add", added: [] }` for a no-op batch. A route-CRUD op called **from inside** a `subscribeChanges` handler throws `RouterError(REENTRANT_TREE_MUTATION)` — defer with `queueMicrotask`.

## 6. Possible Errors

> **Most rows below require `@real-router/validation-plugin`.** Bare core enforces only structural invariant guards, always-on: `DISPOSED`, the reserved `@@`-prefix name, a definition name carrying a dot, a route name/path that collides with an **existing** route or is **duplicated within the batch** (name **and** path — the matcher refuses a path that resolves to another route's URL, registered or in the batch; an **index route** — `""`, a query-only path such as `"?x"`, or `"/"` under a parent — is the exception: one added where an index route is registered silently takes its URL), an [absolute (`~`) path](./Route#absolute-paths) that leaves out a `:param` bound above it, a missing `parent`, the reentrant-mutation guard (`REENTRANT_TREE_MUTATION`), a truthy `forwardTo` that is neither a string nor a synchronous function, a truthy `decodeParams` / `encodeParams` that is not a function, circular / too-deep `forwardTo` chains, a string `forwardTo` that names no route, and the **default-channel guard** below. The reserved-`@@`-name, dotted-name and within-batch duplicate-name guards also run on the **`createRouter([...])` initial-routes batch**, so all three route-population entry points (constructor / `add` / `replace`) reject these bare-core. The reserved-`@@`-name backstop also **type-checks the name** it is about to test, so a non-string `name` is refused with the same `[router.addRoute] Route name must be a string, got {type}` the plugin would give, at every one of the five population entry points including the constructor — which the plugin cannot reach at all, since it installs through `usePlugin` after construction. The remaining **type/shape** rows — path not a string, whitespace, `canActivate` / `canDeactivate` not a function, `defaultParams` not an object — are DX validations that fire **only with the plugin**. A **callback** `forwardTo` is resolved on the match path, and a name the table does not hold is refused there with `[router] Route "{name}" does not exist`, which carries no `code`. Register `validationPlugin()` (typically `__DEV__`-gated) for the readable messages.

> **Default-channel guard — always on.** A route whose `defaultParams` names a key its own `path` declares with `?` is rejected at registration, with or without the plugin. The slot is the channel: put the value in `defaultSearch`.
>
> ```typescript
> routesApi.add({ name: "x", path: "/x?page", defaultParams: { page: "1" } });
> // TypeError: [router.addRoute] Route "x" declares `page` as a query param,
> // but it was given in this route's `defaultParams` — the path channel.
> // Move it to `defaultSearch`
>
> routesApi.add({ name: "y", path: "/y?page", defaultSearch: { page: "1" } }); // ok
> ```
>
> It reaches nested children too, naming the full dotted route (`Route "p.c" declares …`), and the batch stays untouched on rejection — measured, neither the parent nor the child is registered.

| Condition                        | Error         | Message                                                        | Bare core? |
| -------------------------------- | ------------- | -------------------------------------------------------------- | ---------- |
| Router disposed                  | `RouterError` | `DISPOSED`                                              | ✅ always  |
| Reentrant CRUD (from `subscribeChanges`) | `RouterError` | `REENTRANT_TREE_MUTATION`                             | ✅ always  |
| Route not object                 | `TypeError`   | `[router] route must be a non-array object`                    | ✅ always  |
| Name not string                  | `TypeError`   | `[router.addRoute] Route name must be a string, got {type}`    | ✅ always  |
| Dotted route name                | `TypeError`   | `[router.addRoute] Route name "{name}" cannot contain dots. Use children array or { parent } option in addRoute() instead.` | ✅ always |
| Reserved `@@` route name         | `Error`       | `[router.addRoute] Route name "{name}" uses the reserved "@@" prefix` | ✅ always |
| Path not string                  | `TypeError`   | `[router.addRoute] Route path must be a string, got {type}`    | plugin     |
| Whitespace in path               | `Error`       | `[router.addRoute] whitespace not allowed`                     | plugin     |
| Route already exists             | `Error`       | `[router.addRoute] Route "{name}" already exists`              | ✅ always  |
| Duplicate name in batch          | `Error`       | `[router.addRoute] Duplicate route "{name}" in batch`          | ✅ always  |
| Duplicate path in batch          | `Error`       | `[router.addRoute] Path "{path}" is already defined`            | ✅ batch   |
| Path resolves to another route's URL (not an index route) | `Error` | `[router] Duplicate route path: routes "{earlier}" and "{later}" resolve to the same URL — the later would shadow the earlier. Give them distinct paths.` | ✅ always |
| An absolute (`~`) path leaves out a `:param` bound above it | `Error` | `[router] Path "{path}" of route "{name}" drops ':{param}' (bound by "{pathAbove}"): the route's URL would read back without the value. Repeat ':{param}' in the path, or declare the route where nothing above it binds ':{param}'.` | ✅ always |
| Parent doesn't exist             | `Error`       | `[router.addRoute] Parent route "{parentName}" does not exist` | ✅ always  |
| `parent` not string              | `TypeError`   | `[router.addRoute] parent option must be a non-empty string`   | plugin     |
| `children` not array             | `TypeError`   | `[router.addRoute] Route "{name}" children must be an array`   | plugin     |
| `canActivate` not function       | `TypeError`   | `[router.addRoute] canActivate must be a function, got {type}`  | plugin     |
| `canDeactivate` not function     | `TypeError`   | `[router.addRoute] canDeactivate must be a function, got {type}` | plugin    |
| `defaultParams` not object       | `TypeError`   | `[router.addRoute] defaultParams must be an object for route "{name}", got {type}` | plugin |
| truthy `decodeParams` not function | `TypeError` | `[router] Route "{name}" decodeParams must be a function` | ✅ always |
| truthy `encodeParams` not function | `TypeError` | `[router] Route "{name}" encodeParams must be a function` | ✅ always |
| `forwardTo` target doesn't exist | `Error` | `[router] forwardTo target "{name}" does not exist for route "{source}"`; the plugin heads it `[router.addRoute]` | ✅ always |
| `forwardTo` target needs a param the source lacks | `Error` | `[router.addRoute] forwardTo target "{name}" requires params [{list}] that are not available in source route "{source}"` | plugin |
| Circular redirect                | `Error`       | `[router] Circular forwardTo: {chain}`                                  | ✅ always  |
| Chain depth exceeded             | `Error`       | `[router] forwardTo chain exceeds maximum depth ({max}): {chain}`       | ✅ always  |
| truthy `forwardTo` not string or function | `TypeError` | `[router] forwardTo must be a string or function for route "{name}", got {type}` | ✅ always |
| `forwardTo` is async function    | `TypeError`   | `[router] forwardTo callback cannot be async for route "{name}". Async functions break matchPath/buildPath.` | ✅ always |
| Route with getter/setter         | `TypeError`   | `[router.addRoute] Route must not have getters or setters`     | ✅ always  |
| Route is class instance          | `TypeError`   | `[router.addRoute] Route must be a plain object, got {type}`   | ✅ always  |

> **The Message column quotes what the code prints, prefix included.** With `@real-router/validation-plugin` installed, its own checks run first, and the two codec rows then print the same sentence under `[router.addRoute]`.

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
// Error: [router] Circular forwardTo: A → B → A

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
// Error: RouterError DISPOSED
```

## 7. Related Methods

| Method                                 | When to use                |
| -------------------------------------- | -------------------------- |
| [`getRoutesApi().remove`](removeRoute) | Remove a route             |
| [`getRoutesApi().clear`](clearRoutes)  | Remove all routes          |
| [`getRoutesApi().get`](getRoute)       | Get route information      |
| [`getRoutesApi().has`](hasRoute)       | Check if route exists      |
| [`getRoutesApi().update`](updateRoute) | Update route configuration |
| [`getRoutesApi().subscribeChanges`](Routes-Mutation-Event) | Observe route-tree mutations (add/remove/update/replace/clear) and root-path moves |

## 8. Behavior

### Main Scenarios

- **Sorting**: Routes are automatically sorted after addition
- **Batch**: Preferred to add as array rather than in loop
- **Atomicity**: On error in batch, no routes are added
- **Custom fields**: Kept out of the definition `routesApi.get()` returns, and stored per route for plugins — `getPluginApi(router).getRouteConfig(name)` reads them

### Test Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter([], {}, { auth }); // the dynamic forwardTo below reads auth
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

// A forwardTo inside such a batch names its target in full
routesApi.add(
  [
    { name: "list", path: "/list", forwardTo: "home.item" },
    { name: "item", path: "/item" },
  ],
  { parent: "home" },
);
```

Under `{ parent }`, a batch route `item` is the table's `home.item`, and `forwardTo` names it that way, as it names every route. A short `forwardTo: "item"` is refused: `[router] forwardTo target "item" does not exist for route "home.list"`.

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

> **Atomic for malformed guards too.** The new routes are built into temporary structures and guard factories are compiled **before** the tree swap, so a guard factory that throws on compile (or returns a non-function) aborts `add`/`replace` with the store untouched — the route does **not** leak into the tree. With `@real-router/validation-plugin` installed, the per-type lifecycle-handler limit (`maxLifecycleHandlers`) is also pre-flighted before the swap, so an at-limit batch that adds a new guard slot aborts **before** any mutation rather than throwing after it. Atomicity holds for every error class: core build errors (duplicate/missing-parent/reserved-name, a `forwardTo` that is circular, async or names no route, invalid path), throwing guard factories, *and* the handler-limit `RangeError`.

### forwardTo Chains

```typescript
// Simple chain A -> B -> C (static — cached at O(1))
routesApi.add([
  { name: "A", path: "/a", forwardTo: "B" },
  { name: "B", path: "/b", forwardTo: "C" },
  { name: "C", path: "/c" },
]);

// A target a later add brings: set the forward once it is there
routesApi.add({ name: "help", path: "/help" });
routesApi.add({ name: "faq", path: "/faq" }, { parent: "help" });
routesApi.update("help", { forwardTo: "help.faq" });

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
  // @ts-expect-error — a forwardTo callback answers synchronously
  forwardTo: async () => "target", // TypeError!
});
```

### Custom Fields

```typescript
// Custom properties stay out of the definition…
routesApi.add({
  name: "test",
  path: "/test",
  meta: { role: "admin" },
  customField: "anything",
});
routesApi.get("test"); // { name: "test", path: "/test" }

// …and are kept per route, where plugins read them
getPluginApi(router).getRouteConfig("test"); // { meta: { role: "admin" }, customField: "anything" }
```

### Edge Cases

- **Empty batch `[]`**: Works without error, nothing added
- **Stopped router**: Can add routes to stopped router
- **Disposed router**: Throws `RouterError` with `DISPOSED` code
- **Query params in path**: `"/search?q&page"` works
- **Splat/wildcard**: `"/files/*path"` works
- **Empty children `[]`**: Preserved as-is
- **Frozen routes**: `Object.freeze(route)` works
- **Array mutation after call**: Protected via copying

### Guarantees

- Validation happens BEFORE any changes (atomicity)
- On error router state is not changed
- Route order in batch doesn't matter (automatic sorting)
- Custom properties are kept for plugins (`getRouteConfig`), not in the definition `get()` returns
- forwardTo chains are resolved and cached
- Protection from source array mutation
