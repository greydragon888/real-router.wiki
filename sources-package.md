# @real-router/sources

Framework-agnostic subscription layer for Real-Router. Provides minimal reactive primitives for subscribing to router state slices with automatic filtering and deduplication — the foundation for building UI bindings for any framework.

> **This package is for adapter authors.** Every Real-Router framework adapter — React, Preact, Solid, Vue, Svelte and Angular — is built on it. An application reaches the router through its framework's adapter, not through this package; the samples below show what an adapter does with it. To write an adapter, start with [Building a Framework Adapter](./sources-adapter-guide).

## Overview

`@real-router/sources` sits between the core router and UI framework integrations. It solves three problems:

1. **State slicing** — subscribe to only the part of router state you need, not the entire state on every navigation
2. **Change deduplication** — skip updates when the relevant state hasn't actually changed
3. **Framework compatibility** — expose a `subscribe` / `getSnapshot` interface compatible with patterns like React's `useSyncExternalStore`

The package provides seven `create*` factories plus two cached `get*` variants (`getTransitionSource` / `getErrorSource`), and small option helpers. Eight of the nine factories return a `RouterSource<T>` — a minimal, uniform interface that any UI framework can consume. `createActiveNameSelector` is the exception: it returns an `ActiveNameSelector` whose `subscribe` accepts a route-name argument, optimised for the Link fast-path.

### Cached vs non-cached factories

Most factories cache sources **per router** (and per-args where applicable): repeated calls with the same arguments return the same shared instance, so `N` consumers produce one router subscription instead of `N`. `destroy()` on a cached wrapper is a **no-op** — the shared source lives as long as the router (`WeakMap` entry releases on router GC).

Non-cached `create*` variants are kept for advanced cases where an isolated instance with working teardown is required.

| Factory | Cached | `destroy()` behavior |
| ---------------------------------- | --------------------------------- | ---------------------------- |
| `createRouteSource` | no | real teardown |
| `createRouteNodeSource` | `(router, nodeName)` | no-op |
| `createActiveRouteSource` | `(router, name, params, search, options)` | no-op |
| `createTransitionSource` | no (advanced-use) | real teardown |
| `getTransitionSource` (shared) | `(router,)` | no-op |
| `createErrorSource` | no (advanced-use) | real teardown |
| `getErrorSource` (shared) | `(router,)` | no-op |
| `createDismissableError` (shared) | `(router,)` | no-op |
| `createActiveNameSelector` (shared) | `(router,)` | no-op |

Framework adapters (`@real-router/react`, `@real-router/vue`, etc.) always use the cached variants: a single shared source per router survives any number of mount/unmount cycles and any `destroy()` call a consumer makes.

### Architecture Position

```
@real-router/core (router instance)
        │
        ▼
@real-router/sources (subscription layer)
        │
        ▼
@real-router/react, @real-router/vue, etc. (UI bindings)
```

`@real-router/sources` is a **dependency** of `@real-router/react`. Third-party adapter packages for other frameworks (Vue, Svelte, Solid, Angular) should also depend on this package rather than implementing their own subscription logic.

---

## Installation

```bash
npm install @real-router/sources
```

---

## Import

```typescript
import {
  // Source factories
  createRouteSource,
  createRouteNodeSource,
  createActiveRouteSource,
  createTransitionSource,
  getTransitionSource,
  createErrorSource,
  getErrorSource,
  createDismissableError,
  createActiveNameSelector,
  // Helpers
  DEFAULT_ACTIVE_OPTIONS,
  normalizeActiveOptions,
  canonicalJson,
} from "@real-router/sources";

import type {
  RouterSource,
  RouteSnapshot,
  RouteNodeSnapshot,
  RouterTransitionSnapshot,
  ActiveRouteSourceOptions,
  RouterErrorSnapshot,
  DismissableErrorSnapshot,
  ActiveNameSelector,
} from "@real-router/sources";
```

---

## API Reference

### `createRouteSource(router)`

Creates a source for the full router state. Emits on **every** successful navigation.

Uses a **lazy-connection pattern**: the router subscription is created when the first listener subscribes and removed when the last listener unsubscribes. This makes it compatible with React's Strict Mode, where components mount/unmount/remount during development. While it has no listener, `getSnapshot()` still answers from the router: a read before the first subscribe, or between the last unsubscribe and the next subscribe, shows the router's current state, with `previousRoute: undefined` after a navigation the source missed. A subscribe right after such a read notifies nobody; one without a read before it catches up and notifies once when the snapshot changed.

**Signature:**

```typescript
declare function createRouteSource(router: Router): RouterSource<RouteSnapshot>;
```

**Parameters:**

| Parameter | Type | Description |
| --------- | -------- | ------------------------------------- |
| `router` | `Router` | Router instance from `createRouter()` |

**Returns:** `RouterSource<RouteSnapshot>`

**Example:**

```typescript
import { createRouter } from "@real-router/core";
import { createRouteSource } from "@real-router/sources";

const router = createRouter([
  { name: "home", path: "/" },
  { name: "users", path: "/users" },
]);

const source = createRouteSource(router);

const unsubscribe = source.subscribe(() => {
  const { route, previousRoute } = source.getSnapshot();
  console.log("Navigation:", previousRoute?.name, "->", route?.name);
});

// Later:
unsubscribe();
```

**Lazy-connection behavior:**

```typescript
const source = createRouteSource(router);
// No router subscription yet — source is idle

const unsub1 = source.subscribe(listener1);
// First listener → source subscribes to router

const unsub2 = source.subscribe(listener2);
// Second listener → still same router subscription

unsub1();
// One listener left → still subscribed

unsub2();
// Last listener removed → source unsubscribes from router
```

**Note:** `createRouteSource` does **not** require manual `destroy()` — the lazy-connection pattern handles cleanup automatically. However, `destroy()` is available for explicit teardown if needed.

---

### `createRouteNodeSource(router, nodeName)`

Creates a source scoped to a specific route node. Only emits when the specified node is in the transition path — navigations in unrelated subtrees are silently skipped.

**Per-router + per-nodeName cache:** repeated calls with the same `(router, nodeName)` return the same shared instance. `N` consumers of `createRouteNodeSource(r, "users")` produce one router subscription, not `N`.

Uses a **lazy-connection pattern** internally: the shared source subscribes to the router on the first listener and disconnects when the last listener unsubscribes. This makes it compatible with React's Strict Mode and `<Activity>` (keepAlive) — no subscription leaks on mount/unmount cycles. A read made while it has no listener, and the first subscribe after one, reconcile the snapshot with the current router state; after a navigation the source missed, `previousRoute` is `undefined`.

`destroy()` on the returned source is a **no-op** — the shared source lives with the router.

This is the key optimization primitive for nested layouts: a sidebar component observing `"users"` won't re-render when the user navigates between `"settings.profile"` and `"settings.security"`.

**Signature:**

```typescript
declare function createRouteNodeSource(
  router: Router,
  nodeName: string,
): RouterSource<RouteNodeSnapshot>;
```

**Parameters:**

| Parameter | Type | Description |
| ---------- | -------- | ---------------------------------------------------------------------- |
| `router` | `Router` | Router instance |
| `nodeName` | `string` | Route node name to scope updates to. Use `""` (empty string) for root. |

**Returns:** `RouterSource<RouteNodeSnapshot>`

**Example:**

```typescript
import { createRouteNodeSource } from "@real-router/sources";

// Only updates when navigating within the "users" subtree
const source = createRouteNodeSource(router, "users");

const unsubscribe = source.subscribe(() => {
  const { route } = source.getSnapshot();
  console.log("Users section:", route?.name);
});

// Later — automatically unsubscribes from router:
unsubscribe();
```

**Filtering logic:**

The source uses `router.shouldUpdateNode(nodeName)` to determine whether a transition affects this node. Internally, this checks if the node lies on the path between the activated and deactivated segments of the transition.

| Current route | Navigation target | Node `"users"` updates? |
| ------------------ | ------------------- | ----------------------- |
| `home` | `users.list` | Yes |
| `users.list` | `users.profile` | Yes |
| `users.list` | `settings` | Yes |
| `settings.profile` | `settings.security` | No |

**Root node (`""`):**

```typescript
const rootSource = createRouteNodeSource(router, "");
// Updates on EVERY navigation — equivalent to createRouteSource
// but returns RouteNodeSnapshot instead of RouteSnapshot
```

**Note:** `destroy()` on the returned source is a no-op; the shared instance lives until the router is garbage-collected (the `WeakMap` entry releases automatically).

---

### `createActiveRouteSource(router, routeName, params?, search?, options?)`

Creates a source that tracks whether a specific route is currently active. Returns a `boolean` snapshot.

**Per-router + canonical-args cache:** repeated calls with equivalent arguments return the same shared instance. The order of the bag's own keys doesn't matter — `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` hit the same cache entry via `canonicalJson`.

A value `canonicalJson` refuses — a `BigInt`, a circular reference, a function, a symbol, a number that is not finite, `undefined` or a hole in an array that is a bag value or an element of such an array, or an object other than a plain one, an array or a `Date` — bypasses the cache and produces a fresh non-cached source for that specific call, whose `destroy()` releases its router subscription: call it (practical route params are primitives, Dates and plain objects, so this fallback is rare).

Asks `router.isActiveRoute()` on every navigation and notifies only when the answer changes, so a link to a route that forwards outside its own subtree follows the forward. A source for `""` is not asked again: core answers `""` with a constant `false`. It connects lazily, as the route source does: a read while it has no listener answers the flag on the router's current state.

`destroy()` on the returned source is a **no-op** — the shared source lives with the router.

**Signature:**

```typescript
declare function createActiveRouteSource(
  router: Router,
  routeName: string,
  params?: Params,
  search?: SearchParams,
  options?: ActiveRouteSourceOptions,
): RouterSource<boolean>;
```

**Parameters:**

| Parameter | Type | Description |
| ----------- | -------------------------- | ---------------------------------- |
| `router` | `Router` | Router instance |
| `routeName` | `string` | Route name to check |
| `params` | `Params` | Optional path params to match |
| `search` | `SearchParams` | Optional query params to match (consulted when `ignoreQueryParams` is `false`) |
| `options` | `ActiveRouteSourceOptions` | Matching options (see table below) |

**Options:**

| Option | Type | Default | Description |
| ------------------- | --------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `strict` | `boolean` | `false` | When `true`, only matches the exact route, not descendants |
| `ignoreQueryParams` | `boolean` | `true` | When `true`, ignores query parameters when matching |
| `hash` | `string \| undefined` | `undefined` | When set, the source also requires `state.context.url.hash` to equal this value. Tab-style UIs like `/settings#profile` ↔ `/settings#billing` flip per-hash. Under hash-plugin or memory-plugin, which publish no `url` namespace, a non-empty `hash` is always `false`, while `hash: ""` still matches an active route: the missing namespace reads as no fragment. |

**Returns:** `RouterSource<boolean>`

**Example:**

```typescript
import { createActiveRouteSource } from "@real-router/sources";

// Track if "users.profile" with id "123" is active
const source = createActiveRouteSource(router, "users.profile", { id: "123" });

source.subscribe(() => {
  console.log("Is active:", source.getSnapshot()); // true or false
});

source.destroy();
```

**Non-strict matching (default):**

```typescript
const source = createActiveRouteSource(router, "users");

// Current route: "users" → true
// Current route: "users.profile" → true (descendant)
// Current route: "home" → false
```

**Strict matching:**

```typescript
const source = createActiveRouteSource(router, "users", undefined, undefined, {
  strict: true,
});

// Current route: "users" → true
// Current route: "users.profile" → false (strict: exact match only)
```

**Important:** Since this source is cached, `destroy()` is a no-op — the shared source lives with the router. No manual teardown needed.

---

### `createTransitionSource(router)` / `getTransitionSource(router)`

Creates a source that tracks the router's transition lifecycle. Updates on `TRANSITION_START`, `TRANSITION_LEAVE_APPROVE`, `TRANSITION_SUCCESS`, `TRANSITION_ERROR`, and `TRANSITION_CANCEL` events. Returns a `RouterTransitionSnapshot` with the current transition state.

Unlike `createRouteSource` (which uses lazy connection), this source subscribes to router events **immediately** at construction time — transition events are fire-and-forget, so lazy subscription would miss in-flight transitions.

**Two variants:**

| Factory | Cached | `destroy()` | When to use |
| ----------------------------- | --------- | -------------- | --------------------------------------------------------------------- |
| `getTransitionSource(router)` | per-router | no-op | **Default** — integrations, shared UI consumers |
| `createTransitionSource(router)` | no | real teardown | Advanced — isolated instance with explicit ownership (e.g., tests) |

**Signature:**

```typescript
declare function createTransitionSource(
  router: Router,
): RouterSource<RouterTransitionSnapshot>;
```

**Parameters:**

| Parameter | Type | Description |
| --------- | -------- | ------------------------------------- |
| `router` | `Router` | Router instance from `createRouter()` |

**Returns:** `RouterSource<RouterTransitionSnapshot>`

**Example:**

```typescript
import { createRouter } from "@real-router/core";
import { getTransitionSource } from "@real-router/sources";

const router = createRouter([
  { name: "home", path: "/" },
  { name: "users", path: "/users" },
]);

// getTransitionSource — shared across all consumers of the same router.
const source = getTransitionSource(router);

const unsubscribe = source.subscribe(() => {
  const { isTransitioning, toRoute, fromRoute } = source.getSnapshot();
  if (isTransitioning) {
    console.log(`Navigating: ${fromRoute?.name} → ${toRoute?.name}`);
  }
});

// Later: unsubscribe() is enough. source.destroy() is a no-op on the cached wrapper.
unsubscribe();
```

**Transition lifecycle:**

| Event | `isTransitioning` | `isLeaveApproved` | `toRoute` | `fromRoute` |
| --------------------------- | ----------------- | ----------------- | -------------- | ------------------------- |
| (idle) | `false` | `false` | `null` | `null` |
| `TRANSITION_START` | `true` | `false` | target `State` | current `State` or `null` |
| `TRANSITION_LEAVE_APPROVE` | `true` | `true` | target `State` | current `State` or `null` |
| `TRANSITION_SUCCESS` | `false` | `false` | `null` | `null` |
| `TRANSITION_ERROR` of the transition in flight | `false` | `false` | `null` | `null` |
| `TRANSITION_ERROR` of a failure that starts no transition | unchanged | unchanged | unchanged | unchanged |
| `TRANSITION_CANCEL` | `false` | `false` | `null` | `null` |

`isLeaveApproved` flips to `true` after `TRANSITION_LEAVE_APPROVE` (deactivation guards passed, activation pending) and resets to `false` on every terminal event. UIs can use it to distinguish "loading next route" from "evaluating guards".

A navigation that fails before it starts is reported on `TRANSITION_ERROR` too, and can arrive while a transition is in flight: one refused with `SAME_STATES` or for an unknown route name, one whose `forwardTo` callback throws, or a plugin's [`readPath(path).navigate()`](./readPath) that the router refuses. The source tells the transition's own error by the `context` of its `toState`, which is the one that transition's `TRANSITION_START` carried.

**Sync navigations:** When all guards are synchronous, `TRANSITION_START` and `TRANSITION_SUCCESS` fire in the same microtask. Subscribers may never observe `isTransitioning: true` because the snapshot resets to idle before the next render cycle.

**Important:** Use `getTransitionSource` unless you have a specific reason for an isolated instance. The non-cached `createTransitionSource` still requires `destroy()` for cleanup.

---

### `createErrorSource(router)` / `getErrorSource(router)`

Creates a source that tracks navigation errors. Updates on `TRANSITION_ERROR` events and resets on `TRANSITION_SUCCESS`. Returns a `RouterErrorSnapshot` with the current error state.

Like `createTransitionSource`, this source subscribes to router events **immediately** at construction time — error events are fire-and-forget, so lazy subscription would miss errors that occur before the first listener attaches.

**Two variants:** `getErrorSource(router)` (cached, no-op destroy, use by default) and `createErrorSource(router)` (non-cached, real teardown on `destroy()`).

**Signature:**

```typescript
declare function createErrorSource(router: Router): RouterSource<RouterErrorSnapshot>;
```

**Parameters:**

| Parameter | Type | Description |
| --------- | -------- | ------------------------------------- |
| `router` | `Router` | Router instance from `createRouter()` |

**Returns:** `RouterSource<RouterErrorSnapshot>`

**Example:**

```typescript
import { createRouter, RouterError } from "@real-router/core";
import { getErrorSource } from "@real-router/sources";

const router = createRouter([
  { name: "home", path: "/" },
  { name: "protected", path: "/protected" },
]);

const source = getErrorSource(router);

const unsubscribe = source.subscribe(() => {
  const { error, toRoute, fromRoute } = source.getSnapshot();
  if (error) {
    const label = error instanceof RouterError ? error.code : error.name;
    console.error(`Navigation failed: ${label}`, {
      to: toRoute?.name,
      from: fromRoute?.name,
    });
  }
});

// Later:
unsubscribe(); // source.destroy() is a no-op on the cached wrapper.
```

**Error lifecycle:**

| Event | `error` | `toRoute` | `fromRoute` | `version` |
| -------------------- | ------------- | ------------------------ | ------------------------- | ---------- |
| (idle) | `null` | `null` | `null` | `0` |
| `TRANSITION_ERROR` | `RouterError` or `Error` | target `State` or `null` | current `State` or `null` | increments |
| `TRANSITION_SUCCESS` | `null` | `null` | `null` | unchanged |

The `version` field increments on every error, even when the same `RouterError` instance is reused. This allows consumers to detect repeated errors of the same type (e.g., clicking the same blocked link twice after dismissing the first error).

**Important:** Use `getErrorSource` unless you have a specific reason for an isolated instance. The non-cached `createErrorSource` still requires `destroy()` for cleanup.

**An error before the source exists is not in it.** The source is a live event stream, like the transition source, not a snapshot of the last error: core keeps no last error to replay. An error that fires before the error source is created — before `primeErrorSource` or the Provider mounts, such as an `await router.start()` that rejects during boot — does not show in a source created afterwards. Handle it on the navigation's promise:

```typescript
try {
  await router.start("/");
} catch (error) {
  // a boot-time navigation error surfaces here, not on a boundary not yet mounted
}
```

---

#### `primeErrorSource(router)`

Eagerly creates (and therefore subscribes) the per-router error source. Adapters
call it from `RouterProvider` so a navigation error that fires **before** a
`RouterErrorBoundary` mounts is still captured.

It is deliberately forgiving: a router-like object without an internals-registry
entry — a test stub, an `Object.create`-derived object, anything not produced by
`createRouter` — makes the underlying `getErrorSource` throw, and this helper
degrades to a no-op instead. `createRouteSource` tolerates such routers, so a
provider that primes the stricter error source must not crash where the route
source would not. A boundary mounting later still creates the error source
lazily and surfaces a genuine invalid-router error there.

```typescript
import { primeErrorSource } from "@real-router/sources";

primeErrorSource(router); // safe on any router-like
```

---

### `createDismissableError(router)`

Derived source wrapping `getErrorSource` with integrated dismissal state. Returns a `DismissableErrorSnapshot` including a `resetError` callback that advances an internal `dismissedVersion` — the error, `toRoute`, and `fromRoute` are exposed as `null` while `version <= dismissedVersion`.

**Use case:** UI error boundaries where the user (or code) can dismiss the current error without waiting for the next successful navigation. It holds the `dismissedVersion` state for the `RouterErrorBoundary` of every framework adapter.

**Per-router cached.** `destroy()` is a no-op. It connects lazily to the eager `getErrorSource`: a read while it has no listener, and its first subscribe, catch up with an error raised or cleared meanwhile.

**Signature:**

```typescript
declare function createDismissableError(
  router: Router,
): RouterSource<DismissableErrorSnapshot>;
```

**Snapshot shape:**

```typescript
interface DismissableErrorSnapshot {
  error: RouterError | Error | null;
  toRoute: State | null;
  fromRoute: State | null;
  version: number;
  resetError: () => void;
}
```

**Example:**

```typescript
import { createDismissableError } from "@real-router/sources";

const source = createDismissableError(router);

source.subscribe(() => {
  const { error, resetError } = source.getSnapshot();
  if (error) {
    renderErrorBanner(error, resetError); // pass dismissal callback into UI
  } else {
    hideErrorBanner();
  }
});
```

**Framework adapter usage:** Every framework adapter's `RouterErrorBoundary` bridges this source through its standard external-store adapter (`useSyncExternalStore` for React/Preact, `createSignalFromSource` for Solid, `useRefFromSource` for Vue, `createReactiveSource` for Svelte, `sourceToSignal` for Angular). No local `dismissedVersion` signal needed.

---

### `createActiveSource(router, routeName, params, search, strict, ignoreQueryParams, hash)`

The dispatcher adapters use for `<Link>` active state — it picks between the two
mechanisms below instead of making each adapter choose.

- **Fast path** — a default-options link (non-empty `routeName`, no custom
  `params`/`search`, non-strict, query params ignored, no `hash`) shares the
  per-router [`createActiveNameSelector`](#createactivenameselectorrouter): one
  `router.subscribe` handle serves any number of distinct-`routeName` links.
  `destroy()` is a no-op there — the selector is per-router cached and outlives
  the link.
- **Slow path** — any deviation (custom `params`/`search`, `strict`,
  `ignoreQueryParams: false`, a `hash`) falls to the per-link
  [`createActiveRouteSource`](#createactiveroutesourcerouter-routename-params-search-options),
  whose cache covers the full argument surface.

An **empty `routeName`** also takes the slow path deliberately: the selector
treats the root as active, while `router.isActiveRoute("")` is `false`, and the
slow path preserves the router's answer.

### `createActiveNameSelector(router)`

Shared active-name selector. One shared `router.subscribe` handle services any number of distinct `routeName` listeners — `N` `Link` components with different names produce ONE router subscription, not `N`.

**Signature:**

```typescript
declare function createActiveNameSelector(router: Router): ActiveNameSelector;

interface ActiveNameSelector {
  subscribe(routeName: string, listener: () => unknown): () => void;
  isActive(routeName: string): boolean;
  destroy(): void;
}
```

**Per-router cached.** `destroy()` is a no-op.

**When to use:** `Link` components with default options — a non-empty name, no `params`, no `search`, no `hash`, `activeStrict: false`, `ignoreQueryParams: true`. Fast-path for the common navigation-link case. On each transition, asks `router.isActiveRoute(name)` once per subscribed name, not once per listener, and notifies only the names whose answer flipped. `isActive(name)` answers a subscribed name with the answer it holds — taken at subscribe and on each transition — and asks core for any other; `""` is `true` while the router has a state. With no state nothing is asked: a name is `false`, except one subscribed before `stop()`, which keeps the answer of the latest transition.

**When NOT to use:** custom params or search, a hash, strict matching, or `ignoreQueryParams: false`. Use `createActiveRouteSource` for those cases — its cache handles the full argument surface.

**Example:**

```typescript
import { createActiveNameSelector } from "@real-router/sources";

const selector = createActiveNameSelector(router);

const unsub = selector.subscribe("users", () => {
  console.log("users link is now:", selector.isActive("users"));
});

// Later
unsub();
```

**Integration status:** every adapter's default-options `<Link>` reads it — React, Preact, Vue, Svelte and Angular through [`createActiveSource`](#createactivesourcerouter-routename-params-search-strict-ignorequeryparams-hash), Solid through the `routeSelector` its `RouterProvider` builds over it.

---

### Navigation-window guards

Two helpers that adapters use to run user code at a route boundary. They are
plain functions, not sources — no subscription, no snapshot.

#### `createRouteEnterGate()`

Returns a gate `(route, previousRoute, skipSameRoute) => RouteEnterContext | null`.
It answers with a context (`{ route, previousRoute }`) exactly when the caller
should run its enter handler, and `null` otherwise — so an adapter's
`useRouteEnter` fires once per navigation rather than on every
re-render.

Both fields of the context are required, which decides the edge cases:

| Call | Result |
| ---- | ------ |
| First state, `previousRoute` is `undefined` | `null` — the initial mount is not an entry |
| Same route, `skipSameRoute: true` | `null` |
| A different route | context |

#### `guardLeaveListener(handler, options?)`

Wraps a `subscribeLeave` handler with the two guards every adapter needs:
an already-aborted signal short-circuits, and `options.skipSameRoute` suppresses
the callback when the departure lands on the same route. The handler receives
`RouteExitContext` — `{ route, nextRoute, signal }`.

```typescript
import { guardLeaveListener } from "@real-router/sources";

const unsubscribe = router.subscribeLeave(
  guardLeaveListener(async ({ nextRoute, signal }) => {
    await save({ signal });
  }, { skipSameRoute: true }),
);
```

---

### Helpers

#### `DEFAULT_ACTIVE_OPTIONS`

Frozen `{ strict: false, ignoreQueryParams: true }` — the default values used by `createActiveRouteSource` and adapter `Link` components.

#### `normalizeActiveOptions(opts?)`

Fills missing fields with the defaults. Useful for adapter code that builds its own cache keys.

```typescript
import { normalizeActiveOptions } from "@real-router/sources";

normalizeActiveOptions(); // { strict: false, ignoreQueryParams: true }
normalizeActiveOptions({ strict: true }); // { strict: true, ignoreQueryParams: true }
```

#### `canonicalJson(value)`

Cache-key serialization — sorts the bag's own keys and spells each value as `@real-router/core` compares it: a plain object inside the bag keeps its key order (core compares it by `JSON.stringify`), and a `Date` that is a value, or an element of an array value, is spelled by its time, apart from every string. Used internally by `createActiveRouteSource` to build a stable cache key from the `params` and `search` arguments.

```typescript
canonicalJson({ a: 1, b: 2 }) === canonicalJson({ b: 2, a: 1 }); // true
```

Throws a `TypeError` on values that cannot be keyed as core compares them: `BigInt`; a function, a symbol or a number that is not finite at any depth, and `undefined` in an array value, which JSON drops or spells `null`; any object other than a plain one, an array or a `Date` — `Map`, `Set`, `WeakMap`, `WeakSet`, `RegExp`, a class instance, a `Temporal` value, a `URL` — which JSON would spell by its own enumerable fields or as `"{}"`, while core compares it by its `toString` or by identity; and circular references, which would otherwise overflow the call stack. Callers (such as `createActiveRouteSource`) catch the exception and fall back to a fresh non-cached source.

---

### `RouterSource<T>` Interface

All `create*` / `get*` snapshot-source factories return a `RouterSource<T>` — a minimal interface designed for interoperability with any UI framework's reactivity system. The lone exception is `createActiveNameSelector`, which returns an `ActiveNameSelector` (per-name `subscribe` API, no `getSnapshot`).

```typescript
interface RouterSource<T> {
  subscribe(listener: () => unknown): () => void;
  getSnapshot(): T;
  destroy(): void;
}
```

| Method | Description |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `subscribe` | Registers a listener called on state changes. Returns an unsubscribe function. A listener may return a promise: its rejection is re-thrown in a microtask, the way the listener's throw is, and the other listeners still run. |
| `getSnapshot` | Returns the current snapshot synchronously. All route-state sources (`createRouteSource`, `createRouteNodeSource`, `createActiveRouteSource`) preserve reference identity when the relevant state hasn't changed — `stabilizeState` keeps the reference while `path` and `state.context.url.hash` stay the same, except on a reload. The route and node sources keep their snapshot, and notify no listener, when a non-reload transition changes the path or hash of neither `route` nor `previousRoute`: a transition to the URL already shown still notifies when it changes `previousRoute`; `createActiveRouteSource` notifies only when its flag flips. |
| `destroy` | Tears down the source. For cached sources (`createRouteNodeSource`, `createActiveRouteSource`, `getTransitionSource`, `getErrorSource`) this is a **no-op** — the shared instance lives with the router. For non-cached sources, removes the router subscription. Idempotent. |

**Design note:** The `subscribe` + `getSnapshot` pair follows the external store pattern used by React's `useSyncExternalStore` and Preact's `useSyncExternalStore`. This is intentional — it makes `RouterSource` directly consumable by these frameworks without additional adapters.

---

## Types

### `RouteSnapshot`

Full router state returned by `createRouteSource`.

```typescript
interface RouteSnapshot<P extends Params = Params> {
  route: State<P> | undefined;
  previousRoute: State | undefined;
}
```

- `route` — current router state (frozen `State` object), or `undefined` if the router hasn't started. The optional generic `P` typesafes `route.params` for typed-route consumers.
- `previousRoute` — state before the last navigation, or `undefined`

---

### `RouteNodeSnapshot`

Node-scoped state returned by `createRouteNodeSource`.

```typescript
interface RouteNodeSnapshot<P extends Params = Params> {
  route: State<P> | undefined;
  previousRoute: State | undefined;
}
```

- `route` — current state if the observed node is active, otherwise `undefined`
- `previousRoute` — state before the last navigation that affected this node, or `undefined`: before the source takes such a navigation, and after one it missed while it had no listener

**Note:** `route` is `undefined` when the current route is outside the observed node's subtree. For example, if you observe `"users"` and the current route is `"settings"`, `route` will be `undefined`.

---

### `RouterTransitionSnapshot`

Transition lifecycle state returned by `createTransitionSource`.

```typescript
interface RouterTransitionSnapshot {
  isTransitioning: boolean;
  isLeaveApproved: boolean;
  toRoute: State | null;
  fromRoute: State | null;
}
```

- `isTransitioning` — `true` while a navigation is in progress, `false` otherwise
- `isLeaveApproved` — `true` after `TRANSITION_LEAVE_APPROVE` (deactivation guards passed, activation pending). Resets to `false` on `TRANSITION_SUCCESS`, the transition's own `TRANSITION_ERROR`, or `TRANSITION_CANCEL`.
- `toRoute` — target route of the current transition, or `null` when idle
- `fromRoute` — source route of the current transition, or `null` when idle

---

### `ActiveRouteSourceOptions`

Options for `createActiveRouteSource`.

```typescript
interface ActiveRouteSourceOptions {
  strict?: boolean;
  ignoreQueryParams?: boolean;
  /**
   * Hash-aware matching. When set, the source returns `true` only if
   * the route matches AND `state.context.url.hash === hash`. Tab-style UIs
   * (`/settings#profile` ↔ `/settings#billing`) flip per hash. Under
   * hash-plugin or memory-plugin (no `url` namespace) a non-empty `hash`
   * is always `false`, while `hash: ""` still matches an active route.
   */
  hash?: string;
}
```

---

### `RouterErrorSnapshot`

Error state returned by `createErrorSource`.

```typescript
interface RouterErrorSnapshot {
  error: RouterError | Error | null;
  toRoute: State | null;
  fromRoute: State | null;
  version: number;
}
```

- `error` — what the failed navigation rejected with, or `null` when no error is active. A refusal of the router's own is a `RouterError`; an error that a guard or another route callback throws is here as it was thrown, so check `error instanceof RouterError` before you read `code`
- `toRoute` — the target route of the failed navigation, or `null` if it failed before its target was known: an unknown route name, a `forwardTo` callback that throws
- `fromRoute` — the source route at the time of failure, or `null` on the first navigation
- `version` — monotonically increasing counter. Increments on every `TRANSITION_ERROR` event, even when the same error instance is reused. Use this to detect repeated errors of the same type.

---

### `DismissableErrorSnapshot`

Same shape as `RouterErrorSnapshot` plus `resetError`. Returned by `createDismissableError`.

```typescript
interface DismissableErrorSnapshot {
  error: RouterError | Error | null;
  toRoute: State | null;
  fromRoute: State | null;
  version: number;
  resetError: () => void;
}
```

`error`, `toRoute`, and `fromRoute` are exposed as `null` while `version <= dismissedVersion` (i.e. after the user dismissed the current error and no new error has occurred).

---

### `ActiveNameSelector`

Interface returned by `createActiveNameSelector`.

```typescript
interface ActiveNameSelector {
  subscribe(routeName: string, listener: () => unknown): () => void;
  isActive(routeName: string): boolean;
  destroy(): void;
}
```

Not a `RouterSource<T>` — the selector exposes a per-name subscribe API instead of a single-snapshot pattern.

---

## Usage Examples

### Vanilla JavaScript

```typescript
import { createRouter } from "@real-router/core";
import { createRouteSource } from "@real-router/sources";

const router = createRouter([
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [{ name: "profile", path: "/:id" }],
  },
]);

// No URL plugin here, so start() takes the path. With browser-plugin, call
// start() instead — a path passed here overrides the address bar.
await router.start("/");

const source = createRouteSource(router);

const unsubscribe = source.subscribe(() => {
  const { route, previousRoute } = source.getSnapshot();
  document.title = route?.name ?? "App";
});

// Navigate
await router.navigate("users.profile", { id: "42" });
// → document.title is now "users.profile"

unsubscribe();
```

### React (`useSyncExternalStore`)

```tsx
import { useSyncExternalStore, useMemo } from "react";
import { createRouteSource } from "@real-router/sources";

function useRoute(router: Router) {
  const source = useMemo(() => createRouteSource(router), [router]);

  return useSyncExternalStore(
    source.subscribe,
    source.getSnapshot,
    source.getSnapshot, // SSR snapshot
);
}
```

### Node-Scoped Updates for Nested Layouts

```typescript
import { createRouteNodeSource } from "@real-router/sources";

// Sidebar only updates when navigating within "admin" subtree
const adminSource = createRouteNodeSource(router, "admin");

adminSource.subscribe(() => {
  const { route } = adminSource.getSnapshot();
  renderAdminSidebar(route);
});

// Navigation admin.users → admin.settings: sidebar updates
// Navigation home → about: sidebar does NOT update
```

---

## See Also

- [Building a Framework Adapter](./sources-adapter-guide) — Step-by-step guide for creating UI bindings with `@real-router/sources`
- [RouterErrorBoundary](./RouterErrorBoundary) — React component built on `createErrorSource`
- [subscribe](./subscribe) — Core router subscription
- [shouldUpdateNode](./shouldUpdateNode) — Node-scoped update logic
- [useRouteNode](./useRouteNode) — React hook built on `createRouteNodeSource`
- [useRouterTransition](./useRouterTransition) — React hook built on `createTransitionSource`
- [@real-router/rx](./rx-package) — Reactive Observable API (alternative to sources)
