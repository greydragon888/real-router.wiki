# cloneRouter

## Overview

`cloneRouter()` creates an independent copy of a router with the same route tree, configuration, lifecycle guards, and plugins. The primary use case is **server-side rendering (SSR)**, where each incoming request needs its own router instance with request-specific dependencies (e.g., auth tokens, request context).

It is also useful for:

- **Testing** -- fresh router with mock dependencies
- **Microfrontends** -- multiple isolated router instances

## Signature

```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";

const router = createRouter<Dependencies>(routes, options, dependencies);
const clonedRouter = cloneRouter(router, newDependencies?);
```

### Usage Examples

```typescript
// SSR: isolated router per request
function handleRequest(req: Request) {
  const requestRouter = cloneRouter(router, {
    token: req.headers.authorization,
  });
  await requestRouter.start(req.url);
  // render...
}

// Testing: fresh router with mock dependencies
const testRouter = cloneRouter(router, { api: mockApi });

// Clone without new dependencies (inherits original's dependencies)
const clonedRouter = cloneRouter(router);
```

## Parameters

### `router`

- **Type**: `Router<Dependencies>`
- **Required**: Yes
- **Purpose**: The source router to clone

### `dependencies` (optional)

- **Type**: `Dependencies`
- **Default**: `undefined` (original router's dependencies are preserved as-is)
- **Purpose**: Additional dependencies to merge into the clone. Clone dependencies override originals.
- **Validation**: Must be a plain object (no arrays, class instances, Maps). Getters are not allowed.

| Value                    | Result                                                     |
| ------------------------ | ---------------------------------------------------------- |
| `undefined` / not passed | Clone inherits original's dependencies (shallow copy)      |
| `{ token: "abc" }`       | Merged on top of original's dependencies (clone overrides) |

## Return Value

- **Type**: `Router<Dependencies>` -- a new, independent router instance
- **State**: Not active (`isActive() === false`), no active state (`getState() === undefined`)

### What Gets Cloned

| Component            | Cloned | How                                                            |
| -------------------- | ------ | -------------------------------------------------------------- |
| Route tree           | Yes    | Rebuilt from route definitions (not shared)                    |
| Root path (`rootPath`) | Yes  | Carried over — a `setRootPath("/app")` on the base re-applies on the clone, so it builds/matches under the same sub-path (SSR sub-path deployments) |
| Options              | Yes    | Shallow copy — options are deep-frozen, so sharing is safe     |
| Dependencies         | Yes    | Shallow copy, merged with provided `dependencies`              |
| decoders             | Yes    | Shallow copy (function references)                             |
| encoders             | Yes    | Shallow copy (function references)                             |
| defaultParams        | Yes    | Shallow copy — per-route param objects shared by reference     |
| forwardMap           | Yes    | Shallow copy                                                   |
| forwardFnMap         | Yes    | Shallow copy (function references)                             |
| Resolved forward map | Yes    | Shallow copy                                                   |
| Route custom fields  | Yes    | Shallow copy — per-route field objects shared by reference     |
| canActivate guards   | Yes    | Re-registered, preserving origin; when a route has both, the **external** guard is effective (external-wins), so the clone runs the same guard as the base |
| canDeactivate guards | Yes    | Re-registered, preserving origin; external-wins when a route has both (clone matches the base) |
| Plugin factories     | Yes    | Re-registered via `usePlugin` (factories re-run on the clone)  |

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

`cloneRouter` merges `base.dependencies` and the override **by shallow spread**:

```typescript
// internal
const mergedDeps = { ...sourceDeps, ...dependencies };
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
| Override (`cloneRouter`'s 2nd arg)       | `currentUser`, `traceId`, `sessionId`, `requestId`    | Fresh per call; applied last in the merge — wins over base keys |
| `deps` of [`createRequestScope`](createRequestScope) | Same as above + automatic `abortSignal` injection | Fresh per request                                              |

Cross-request data leaks are **only possible** when per-request mutable state is incorrectly placed in `base.dependencies`. The override slot is the safe channel.

### Correct pattern

```typescript
// Server boot — singletons only
const base = createRouter(routes, options, {
  db: new DbClient(dbUrl),    // shared by reference (correct)
  logger,
  config,
});

// Per request — fresh override per call
function handle(req: Request) {
  const clone = cloneRouter(base, {
    currentUser: req.user,    // unique per request
    traceId: req.headers["x-trace-id"],
  });
  // clone.deps.db === base.deps.db      ✓ shared pool
  // clone.deps.currentUser              ✓ unique
}
```

For Node `http.IncomingMessage` / Web `Request`, prefer [`createRequestScope`](createRequestScope) — it injects `abortSignal` automatically and provides `dispose()` for `try/finally` cleanup.

## Possible Errors

| Condition                       | Error                   | Description                                      |
| ------------------------------- | ----------------------- | ------------------------------------------------ |
| Source router is disposed       | `RouterError(DISPOSED)` | Cannot clone a disposed router                   |
| `dependencies` is not plain obj | `TypeError`             | Arrays, class instances, Maps, etc. are rejected |
| Getter in `dependencies`        | `TypeError`             | Getters are not allowed in dependencies          |
| Functions in `defaultParams`    | `DataCloneError`        | `structuredClone` cannot clone functions         |

```typescript
// Disposed router
router.dispose();
cloneRouter(router); // RouterError: DISPOSED

// Invalid dependencies
cloneRouter(router, [1, 2, 3]); // TypeError: expected plain object
cloneRouter(router, new Map()); // TypeError: expected plain object

// Getter in dependencies
const deps = {};
Object.defineProperty(deps, "token", { get: () => "secret" });
cloneRouter(router, deps); // TypeError: Getters not allowed
```

## Related

| Function                       | Relationship                             |
| ------------------------------ | ---------------------------------------- |
| [`createRouter`](createRouter) | Creates the source router to clone       |
| [`getDependenciesApi`](deps)   | Access dependencies on the cloned router |
| [`getLifecycleApi`](lifecycle) | Manage guards on the cloned router       |

## Behavior

### Route Tree is Shared

The route tree is immutable (deeply frozen), so it is shared between original and clone rather than rebuilt. This makes cloning fast.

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
const router = createRouter(routes, {}, { token: "original", baseUrl: "/api" });
const clone = cloneRouter(router, { token: "cloned" });
const deps = getDependenciesApi(clone);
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

## Migration

The API has changed from a router method to a standalone function:

| Aspect     | Old (router5 / early versions)           | New                                               |
| ---------- | ---------------------------------------- | ------------------------------------------------- |
| **Call**   | `router.clone(deps?)`                    | `cloneRouter(router, deps?)`                      |
| **Import** | Method on router instance                | `import { cloneRouter } from "@real-router/core/api"` |
| **Deps**   | Original deps NOT copied automatically   | Original deps shallow-copied, merged with new     |
| **Config** | Some versions shared config by reference | Config copied independently (isolated)            |

### Migration Examples

```typescript
// Old
const clone = router.clone({ api: mockApi });

// New
import { cloneRouter } from "@real-router/core/api";
const clone = cloneRouter(router, { api: mockApi });
```

```typescript
// Old -- dependencies not copied automatically
const clone = router.clone(router.getDependencies());

// New -- original dependencies are always inherited; pass overrides only
import { cloneRouter } from "@real-router/core/api";
const clone = cloneRouter(router); // inherits all original deps
const clone2 = cloneRouter(router, { token: "override" }); // merges
```
