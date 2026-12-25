# Routes Mutation Event (`subscribeChanges`)

## 1. Overview

- **What it does**: Notifies you whenever the **route tree** is structurally mutated through `getRoutesApi(router)` — `add`, `remove`, `update`, `replace`, or `clear` — and when [`setRootPath`](./setRootPath) moves the base every route is built under (`op: "rootPath"`). It is the route-tree counterpart to [`subscribe`](./subscribe) (which fires on navigation transitions).
- **When to use**:
  - **DevTools / inspectors** — visualize the live route tree as it changes.
  - **Microfrontend coordinators** — one shell observes routes registered by independently-loaded modules.
  - **File-based routing watch mode** — a watcher drives `add`/`update`/`remove`, and consumers react without each re-implementing the diff.
  - **Plugins with route-keyed caches** — invalidate compiled/derived state when routes change (see [Plugin Architecture](./plugin-architecture)).
- **When _not_ to use**: app-level UI logic. Tree mutations are an **infrastructural** concern. If you want "re-render the menu when auth changes," subscribe to your **auth store** (and to [`subscribe`](./subscribe) for navigation) — not to the tree. There is deliberately no `router.subscribeTree()` facade.

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

routesApi.subscribeChanges(
  handler: (event: TreeChangedEvent) => unknown
): Unsubscribe;
```

### Payload — `TreeChangedEvent` (discriminated union by `op`)

```typescript
import type { TreeChangedEvent } from "@real-router/core";
```

```typescript
type TreeChangedEvent =
  | { op: "add"; added: readonly Route[]; parent?: string }
  | { op: "remove"; name: string; removedSubtree: readonly Route[] }
  | { op: "update"; name: string; patch: Readonly<TreeStructuralPatch> }
  | { op: "replace"; removed: readonly Route[]; added: readonly Route[] }
  | { op: "rootPath"; previous: string; next: string } // setRootPath — no routes, every one moves
  | { op: "clear"; removed: readonly Route[] };

// Structural fields only — guard fields are intentionally excluded.
type TreeStructuralPatch = Pick<
  RouteConfigUpdate,
  "forwardTo" | "defaultParams" | "defaultSearch" | "encodeParams" | "decodeParams"
>;
```

- Route arrays are **flat** and use **full dotted names** (`"users.profile"`), with descendants included.
- For `replace`, `removed` and `added` compare the two tables **by full name**: `removed` holds the routes whose names the new table lacks, `added` those whose names the old one lacked. A route declared again under a name it had — as an HMR update declares its routes — is in neither list, even when its definition changed. A cache derived from route definitions is therefore rebuilt on `replace`, as on `clear`, unless it re-reads the definition on every access.
- For `remove`, `removedSubtree` names **exactly what left the tree** — the route plus the routes nested under it — and nothing that survived. A payload entry is therefore always safe to treat as gone — `has()` will agree.
- `parent` is present on `add` only when you added under a parent (`add(routes, { parent })`).

## 3. Usage

```typescript
const routes = getRoutesApi(router);

const unsubscribe = routes.subscribeChanges((event) => {
  switch (event.op) {
    case "add":
      event.added.forEach((r) => console.log("added", r.name));
      break;
    case "remove":
      event.removedSubtree.forEach((r) => cache.delete(r.name));
      break;
    case "update":
      if (event.patch.defaultParams) revalidate(event.name);
      break;
    case "replace": // a route declared again under its name is in neither list
    case "clear":
      cache.clear();
      break;
    default:
      // exhaustiveness guard — do NOT rely on Object.keys(event) or array order
      break;
  }
});

// later
unsubscribe();
```

### Use case: DevTools tree mirror

```typescript
function attachTreeInspector(router: Router): () => void {
  return getRoutesApi(router).subscribeChanges((event) => {
    devtools.send({ type: "route-tree", op: event.op, event });
  });
}
```

### Use case: microfrontend route registry

```typescript
// Shell observes routes registered by lazily-loaded modules — without knowing
// which module added them.
getRoutesApi(shellRouter).subscribeChanges((event) => {
  if (event.op === "add") {
    event.added.forEach((r) => registry.publish(r.name));
  }
});

// Module B, loaded later, registers its own routes:
getRoutesApi(shellRouter).add(moduleBRoutes, { parent: "modules" });
```

### Use case: plugin cache invalidation (inside a `PluginFactory`)

The `router` is the first argument of every plugin factory:

```typescript
const myPlugin: PluginFactory = (router) => {
  const cache = new Map<string, Compiled>();

  const unsubscribe = getRoutesApi(router).subscribeChanges((event) => {
    switch (event.op) {
      case "remove":
        event.removedSubtree.forEach((r) => cache.delete(r.name));
        break;
      case "replace":
      case "clear":
        cache.clear();
        break;
      // add/update: recompile lazily on next access
    }
  });

  return { teardown: () => unsubscribe() };
};
```

This mirrors how `@real-router/preload-plugin` and `@real-router/lifecycle-plugin` evict route-keyed compiled caches, and how `@real-router/search-schema-plugin` re-validates `defaultSearch` on `add`/`update`/`replace`. See [Plugin Architecture](./plugin-architecture) for the plugin-side mechanics.

## 4. Guarantees

| Property | Behavior |
| --- | --- |
| **Timing** | Post-commit — the handler observes the new tree via `get()` / `has()`. For `replace`, it fires after the tree swap but before state revalidation (new tree, still-old state). ⚠ The revalidation that follows runs application code — the matched route's own `decodeParams` and `encodeParams`, and the activation guards consulted on a route-identity change — and route-CRUD called from there throws `REENTRANT_TREE_MUTATION` too. An error a codec throws there leaves `replace()`, with the new tree in place — see [State Revalidation](./replaceRoutes#state-revalidation). |
| **Atomicity** | One CRUD call = one event. `add([r1, r2, r3])` emits **one** event, not three, and its flat `added` lists the three routes and every descendant they carry. |
| **`update` filter** | Emits **only** when the patch contains a structural field (`forwardTo` / `defaultParams` / `defaultSearch` / `encodeParams` / `decodeParams`). Guard-only (`canActivate` / `canDeactivate`), custom-field-only (lifecycle hooks / `preload` / `searchSchema`), empty patches, and patches whose only structural field carries a type-invalid falsy value (`update` then changes nothing) are silent — those consumers read lazily via `getRouteConfig`, so no observation channel is needed. |
| **Fire-and-forget** | The handler cannot cancel the mutation, and nothing waits for a Promise it returns. |
| **Re-entrancy** | Calling a tree mutator **synchronously** from inside a handler is banned — it throws `RouterError(REENTRANT_TREE_MUTATION)` before mutating, so the tree stays atomic. Defer the mutation (`queueMicrotask` / `await`) to run it after the dispatch settles. The ban covers **six** doors: `add` / `remove` / `update` / `clear` / `replace` on `getRoutesApi`, and [`setRootPath`](./setRootPath) on `getPluginApi` — the latter rebuilds the tree and the matcher too, and announces itself with `op: "rootPath"`. |
| **Handler shape** | The handler must be a function. Anything else is refused at registration with `TypeError("[router.subscribeChanges] Expected a function")`. |
| **Error isolation** | A handler that throws, or returns a Promise that rejects, is reported (the rejection once it settles) and does not stop other handlers or re-throw to the caller. |
| **Duplicates** | Lenient — each `subscribeChanges` call is an independent subscription with its own unsubscribe. |
| **Clone isolation** | A cloned router ([`cloneRouter`](./clone)) has an independent channel; mutations never cross the clone boundary. |
| **dispose** | `router.dispose()` releases all subscriptions before tearing down routes — no event fires during disposal. A `subscribeChanges` call **after** `dispose()` — including a reference bound beforehand (`const s = routes.subscribeChanges.bind(routes)`) — throws `RouterError(DISPOSED)` rather than silently re-registering a dead listener, consistent with [`router.subscribe`](./subscribe) / `subscribeLeave`. |

> **Forward-compatibility:** write `switch (event.op)` with an explicit `default`. Do not depend on `Object.keys(event)`, array ordering, or the absence of future fields.

## 5. Notes

- `TreeChangedEvent` (and its `op` variants) are exported from `@real-router/core` (also available via the `@real-router/core/types` subpath).
- The channel is **internal-only**: `TREE_CHANGED` is not part of the public `events.*` registry, the `EventName` union, or the `Plugin` interface. `addEventListener(events.TREE_CHANGED, …)` does not exist — `subscribeChanges` is the only entry point.
- Payload routes carry standard route fields (name, path, `forwardTo`, `defaultParams`, `defaultSearch`, encode/decode, guards) but **not** custom fields — consistent with [`getRoute`](./getRoute). Read custom fields via `getRouteConfig(name)` when needed.
- **A payload route is read-only in the TYPE, and at RUNTIME it is frozen down to its bags.** The payload arrays are `readonly ReadonlyRoute<D>[]`, so a write at any depth is a compile error. At runtime the route object is frozen, and its `defaultParams` and `defaultSearch` are the router's own frozen copies, not the literals you registered — for a route still in the tree, the objects the router reads on every navigation, same as [`getRoute`](./getRoute). So `event.added[0].name = "x"` and `event.added[0].defaultParams.x = …` both throw in strict mode, and so do the same writes to a removed route. **A value nested inside a bag is still your own object**, shared with the router: writing to an array in `defaultSearch` moves the router's answer *and* your literal, silently. Copy deeply first if you need to keep or transform payload data. The functions a payload route carries — `decodeParams`, `encodeParams`, a `forwardTo` callback, the guard factories — are the ones you registered.

---

**Related pages:** [add (addRoute)](./addRoute) · [remove (removeRoute)](./removeRoute) · [update (updateRoute)](./updateRoute) · [replace (replaceRoutes)](./replaceRoutes) · [clear (clearRoutes)](./clearRoutes) · [subscribe](./subscribe) · [extendRouter](./extendRouter) · [Plugin Architecture](./plugin-architecture)
