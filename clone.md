# cloneRouter

## Overview

`cloneRouter()` creates an independent copy of a router with the same route tree, configuration, lifecycle guards, and plugins. The primary use case is **server-side rendering (SSR)**, where each incoming request needs its own router instance with request-specific dependencies (e.g., auth tokens, request context).

It is also useful for:

- **Testing** -- fresh router with mock dependencies
- **Microfrontends** -- multiple isolated router instances

## Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";

const router = createRouter<Dependencies>(routes, options, dependencies);
const clonedRouter = cloneRouter(router, newDependencies?, opts?);

interface CloneOptions<Dependencies> {
  // Merged OVER the base router's resolved logger config; omitted keys inherit it
  logger?: Partial<LoggerConfig>;
  // Merged OVER newDependencies and the base's dependencies, through the same checks
  dependencyOverrides?: Partial<Dependencies>;
}
```

### Usage Examples

```typescript
// SSR: isolated router per request
async function handleRequest(req: Request) {
  const requestRouter = cloneRouter(router, {
    token: req.headers.get("authorization"),
  });
  await requestRouter.start(req.url);
  // render...
}

// SSR: per-request traceId on the clone's logger — the level is inherited
const tracedRouter = cloneRouter(
  router,
  { traceId },
  { logger: { callback: (level, ns, msg) => log(level, traceId, ns, msg) } },
);

// SSR: forward the application's bag as it is, and add the request's signal over it
function scopedRouter(req: Request, appDeps: Record<string, unknown>) {
  return cloneRouter(router, appDeps, {
    dependencyOverrides: { abortSignal: req.signal },
  });
}

// Testing: fresh router with mock dependencies
const testRouter = cloneRouter(router, { api: mockApi });

// Clone without new dependencies (inherits original's dependencies)
const clonedRouter = cloneRouter(router);
```

> A `start()` rejection the request handler catches reaches neither the console nor the clone's `callback`: the router logs one only when nothing subscribed to the promise `start()` returned, except in the one build [RouterOptions → logger](RouterOptions#logger) names. Log it in the handler, with the request's `traceId`.

## Parameters

### `router`

- **Type**: `Router<Dependencies>`
- **Required**: Yes
- **Purpose**: The source router to clone

### `dependencies` (optional)

- **Type**: `Dependencies`
- **Default**: `undefined` (original router's dependencies are preserved as-is)
- **Purpose**: Additional dependencies to merge into the clone. Clone dependencies override originals.
- **Validation**: must be a plain object — `null`, an array, a class instance or a `Map` throws `TypeError` `[router] dependencies must be a plain object` — and an own getter throws `[router] dependencies cannot contain getters: "<key>"`. Core judges the bag as you passed it, before the merge. With [`@real-router/validation-plugin`](validation-plugin) registered, the `TypeError` is the plugin's: `[cloneRouter] Invalid dependencies: expected plain object or undefined` and `[cloneRouter] Getters not allowed in dependencies`.

| Value                    | Result                                                     |
| ------------------------ | ---------------------------------------------------------- |
| `undefined` / not passed | Clone inherits original's dependencies (shallow copy)      |
| `{ token: "abc" }`       | Merged on top of original's dependencies (clone overrides) |
| `{ token: undefined }`   | Changes nothing: a key whose value is `undefined` keeps the original's value |

### `opts` (optional) — `CloneOptions`

- **Type**: `{ logger?: Partial<LoggerConfig>; dependencyOverrides?: Partial<Dependencies> }`
- **Default**: `undefined` (the clone's logger is built from the base's resolved config as-is, and its dependencies are the base's merged with `dependencies`)
- **`logger`**: merged **over** the base's resolved logger config — omitted keys (`level` / `callback` / `callbackIgnoresLevel`) inherit the base. Primary use: an SSR per-request `traceId`, i.e. a fresh `callback` closed over the request id while the level stays the base's.
  - The override is by **config**, not by logger instance: `RouterLogger` is core-internal (only its `{ log, warn, error }` interface is public), so configuration is the whole surface. See [RouterOptions](RouterOptions) for the `LoggerConfig` shape.
- **`dependencyOverrides`**: dependencies the clone carries over the `dependencies` argument and the base's. Primary use: code that forwards an application's bag as `dependencies` and adds keys of its own — [`createRequestScope`](ssr-utils) and Angular's `startServerRouter` add the request's `signal` as `abortSignal` this way, so the application's bag reaches the checks as the application passed it.
  - They pass the same checks as `dependencies`, with core's messages even when `validation-plugin` is registered: no check of the plugin receives them.
  - They are in place before the clone runs the base's plugin and guard factories again, so a factory reads them through `getDep`.

## Return Value

- **Type**: `Router<Dependencies>` -- a new, independent router instance
- **State**: Not active (`isActive() === false`), no active state (`getState() === undefined`)

### What Gets Cloned

| Component            | Cloned | How                                                            |
| -------------------- | ------ | -------------------------------------------------------------- |
| Route tree           | Yes    | Rebuilt from route definitions (not shared)                    |
| Root path (`rootPath`) | Yes  | Carried over — the clone's routes stand under the base's root path, so a clone of a router under `setRootPath("/app")` holds the same routes and builds/matches under the same sub-path (SSR sub-path deployments) |
| Options              | Yes    | Shallow copy, with four substitutions — the options object is frozen, so sharing it is otherwise safe. The clone builds its own logger config (row below), and it inherits the base's **resolved** `urlParamsEncoding`, `limits` and `queryParams` rather than re-reading them, so a non-string value is not coerced a second time, an accessor-backed `limits` bag cannot give the clone a different cap, and a `queryParams` object you change after `createRouter()` cannot give the clone different URLs. A clone's `getOptions()` therefore reports those resolved values where the base still reports what you passed — for `queryParams`, the format names you set and no other key. The `limits` substitution carries only the keys you supplied, so the clone never gains a default you left out |
| Logger **config**    | Yes    | The clone builds its OWN `RouterLogger` (per-router isolation) but inherits the base's **resolved** config, so a base configured with a `callback`/`level` keeps logging through it on every clone; `opts.logger` merges on top |
| Dependencies         | Yes    | Shallow copy, merged with the `dependencies` argument, then with `opts.dependencyOverrides` |
| decoders             | Yes    | Shallow copy (function references)                             |
| encoders             | Yes    | Shallow copy (function references)                             |
| defaultParams        | Yes    | Shallow copy — per-route param objects shared by reference     |
| defaultSearch        | Yes    | Shallow copy — the query-channel twin of `defaultParams`, carried on the same pass |
| forwardMap           | Yes    | Shallow copy                                                   |
| forwardFnMap         | Yes    | Shallow copy (function references)                             |
| Resolved forward map | Yes    | Shallow copy                                                   |
| Route custom fields  | Yes    | Shallow copy — per-route field objects shared by reference     |
| canActivate guards   | Yes    | Re-registered, preserving origin; when a route has both, the **external** guard is effective (external-wins), so the clone runs the same guard as the base |
| canDeactivate guards | Yes    | Re-registered, preserving origin; external-wins when a route has both (clone matches the base) |
| Plugin factories     | Yes    | Re-registered via `usePlugin` (factories re-run on the clone) — so do **not** register the base's plugins again on the clone: every `@real-router/*` plugin refuses it, and [Repeat Registration](./usePlugin#repeat-registration) says what another plugin does |

> **Shallow-copy caveat.** `Dependencies`, `defaultParams`, and `Route custom fields` are copied **by reference at the top level** — a nested object (a `Map`/`Set`/class instance in deps, a per-route param or custom-field object) is the **same instance** in the clone. Mutating one is visible in the original and in every sibling clone. This is intentional (see [SSR multi-tenancy](#ssr-multi-tenancy--dependency-reference-sharing) below) — place per-request mutable state in the `dependencies` override, not in the base.

### What Does NOT Get Cloned

| Component                                                      | Reason                                                                                                                          |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Current state                                                  | Clone starts "clean"                                                                                                           |
| `isActive` status                                              | Clone starts as not active                                                                                                     |
| Subscribers/listeners                                          | Event isolation (fresh emitter)                                                                                                |
| Hydration scratchpad                                           | Fresh `null` on the clone                                                                                                      |
| Context claims / `state.context`                               | Re-claimed fresh when plugins re-run on the clone                                                                              |
| `extendRouter` / `addInterceptor` **outside** a plugin factory | Only plugin-factory extensions/interceptors re-run on the clone; ones added directly via `getPluginApi(base)` are not replayed |

## SSR multi-tenancy — dependency reference sharing

`cloneRouter` copies `base.dependencies` and merges the `dependencies` argument, then `opts.dependencyOverrides`, over the copy **shallowly**, key by key:

```typescript
// internal, in effect — each bag passes the dependency checks first,
// and a key whose value is undefined changes nothing
const mergedDeps = { ...sourceDeps, ...dependencies, ...opts?.dependencyOverrides };
```

Top-level keys are new objects, but **values are shared by reference**. A `Map`, `Set`, class instance, function, or nested plain object in `base.dependencies` is the **same instance** in every clone. Mutating it from one clone is visible in the base and in every sibling clone.

This is **intentional**. `structuredClone` is not applied to dependency values because it would:

- strip class prototypes (`new DbClient()` → plain object, methods lost)
- reject functions and symbols (`DataCloneError`)
- fragment singleton pools (one pool per request — pool semantics destroyed)
- reject circular references

### Singletons vs per-request state

Place values in `base.dependencies` by their lifecycle:

| Where                                    | Examples                                              | Sharing semantics                                              |
| ---------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------- |
| `base.dependencies` (createRouter)       | DB client, connection pool, logger, config, feature flags | Shared by reference across all clones — **process-wide pooling depends on it** |
| Override (`cloneRouter`'s 2nd arg)       | `currentUser`, `traceId`, `sessionId`, `requestId`    | Fresh per call; applied over the base's keys — wins over them  |
| `opts.dependencyOverrides` (3rd arg)     | Keys code adds to an application's bag — `abortSignal` in `createRequestScope` and Angular's `startServerRouter` | Fresh per call; applied last — wins over the 2nd arg and the base |
| `deps` of [`createRequestScope`](ssr-utils) | Same as above + automatic `abortSignal` injection | Fresh per request                                              |

Cross-request data leaks are **only possible** when per-request mutable state is incorrectly placed in `base.dependencies`. The override slot is the safe channel.

### Correct pattern

```typescript
import type * as express from "express";

// Server boot — singletons only
const base = createRouter(routes, options, {
  db: new DbClient(dbUrl),    // shared by reference (correct)
  logger,
  config,
});

// Per request — fresh override per call (an Express request: passport's req.user)
function handle(req: express.Request) {
  const clone = cloneRouter(base, {
    currentUser: req.user,    // unique per request
    traceId: req.headers["x-trace-id"],
  });
  // clone.deps.db === base.deps.db      ✓ shared pool
  // clone.deps.currentUser              ✓ unique
}
```

For Node `http.IncomingMessage` / Web `Request`, prefer [`createRequestScope`](ssr-utils) — it injects `abortSignal` automatically and provides `dispose()` for `try/finally` cleanup.

## Possible Errors

| Condition                       | Error                   | Description                                                                         |
| ------------------------------- | ----------------------- | ---------------------------------------------------------------------------------- |
| Source router is disposed       | `RouterError(DISPOSED)` | Cannot clone a disposed router — **always enforced**                                |
| `dependencies` is not plain obj | `TypeError`             | `null`, arrays, class instances, Maps rejected — `[router] dependencies must be a plain object`, or the plugin's message with `@real-router/validation-plugin` |
| Getter in `dependencies`        | `TypeError`             | Getters rejected — `[router] dependencies cannot contain getters: "<key>"`, or the plugin's message with `@real-router/validation-plugin` |
| The same in `opts.dependencyOverrides` | `TypeError`      | Core's messages, with or without the plugin                                          |

> Every check here is always active: core judges each bag as you passed it, before the merge. [`@real-router/validation-plugin`](validation-plugin) changes only the message for the `dependencies` argument. `structuredClone` is **not** used on dependencies or `defaultParams`, so there is no `DataCloneError`.

```typescript
// Disposed router
router.dispose();
cloneRouter(router); // RouterError: DISPOSED

// Invalid dependencies
cloneRouter(router, [1, 2, 3]); // TypeError: [router] dependencies must be a plain object
cloneRouter(router, new Map()); // TypeError: [router] dependencies must be a plain object

// Getter in dependencies
const deps = {};
Object.defineProperty(deps, "token", { get: () => "secret" });
cloneRouter(router, deps); // TypeError: [router] dependencies cannot contain getters: "token"
```

## Related

| Function                       | Relationship                             |
| ------------------------------ | ---------------------------------------- |
| [`createRouter`](createRouter) | Creates the source router to clone       |
| [`getDependenciesApi`](getDependencies) | Access dependencies on the cloned router |
| [`getLifecycleApi`](guards)    | Manage guards on the cloned router       |
| [`createRequestScope`](ssr-utils) | Wraps `cloneRouter` per request — injects `abortSignal`, adds `dispose()` |

## Behavior

### Route Tree is Rebuilt

The route tree is **not** shared by reference. `cloneRouter` serializes the source tree back to route definitions (`routeTreeToDefinitions`) and the new router rebuilds its own tree from them. The rebuilt tree is structurally identical, so routes resolve the same way — and mutating the clone's tree (`addRoute` / `removeRoute` / `replace`) never affects the original.

```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";

const router = createRouter(routes, options);
const clone = cloneRouter(router);

// Routes work identically
router.buildPath("home") === clone.buildPath("home"); // true
router.buildPath("users.view", { id: "1" }) ===
  clone.buildPath("users.view", { id: "1" }); // true
```

### Clone Independence

Each clone is independent -- navigation on one does not affect the other.

```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter, getDependenciesApi } from "@real-router/core/api";

// Returns new instance
const router = createRouter(routes, options);
const clone = cloneRouter(router);
clone !== router; // true

// Dependencies are merged (clone overrides originals)
const withDeps = createRouter(routes, {}, { token: "original", baseUrl: "/api" });
const depsClone = cloneRouter(withDeps, { token: "cloned" });
const deps = getDependenciesApi(depsClone);
deps.get("token"); // "cloned"   -- overridden
deps.get("baseUrl"); // "/api"     -- inherited from original
```

### Works Without Dependencies

```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter, getRoutesApi } from "@real-router/core/api";

const router = createRouter([{ name: "home", path: "/home" }]);
const clone = cloneRouter(router);

getRoutesApi(clone).has("home"); // true
```

### Lifecycle Guards are Re-registered

Guards registered on the source router are re-registered on the clone. Adding guards to the clone does not affect the original.

Re-registration **preserves each guard's origin**: a guard declared in route config (`canActivate`/`canDeactivate` on the definition) stays definition-scoped on the clone, so the clone's own `replace()` clears it via `clearDefinitionGuards()` — exactly as on the original. Guards added imperatively via `getLifecycleApi().addActivateGuard(...)` stay external and survive `replace()`.

When a route carries **both** a definition guard and an external guard, the **external** guard is the effective one on both the base and the clone (external-wins, regardless of registration order). So the clone always runs the same guard the base would — important for SSR multi-tenancy, where the per-request clone is the authorization boundary.

> **Closure caveat (SSR).** Guards are re-registered using the **same factory function references** — their captured closures are shared between the original and every clone. If a guard factory closes over per-request state, that state is visible to all clones. Register request-scoped guards on the clone (or read the state from `getDependency`), not on the base router.

```typescript
import { cloneRouter, getLifecycleApi } from "@real-router/core/api";

// Guards from source are re-registered on clone
const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard("admin", guardFactory);

const clone = cloneRouter(router);
// clone has the "admin" activate guard

// Adding to clone doesn't affect original
getLifecycleApi(clone).addActivateGuard("users", newGuardFactory);
// "users" guard only exists on clone
```

### Plugin Factories are Re-registered

```typescript
const clone = cloneRouter(router);
// All plugin factories from original are re-registered on clone
// Adding plugins to clone doesn't affect original
clone.usePlugin(newPlugin);
```
