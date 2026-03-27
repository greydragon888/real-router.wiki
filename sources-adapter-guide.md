# Building a Framework Adapter with @real-router/sources

This guide explains how to build a UI framework integration for Real-Router using `@real-router/sources`. It covers the adapter architecture, the three source types, and shows real implementation examples from `@real-router/react`.

## Prerequisites

Your adapter package should depend on:

```json
{
  "dependencies": {
    "@real-router/core": "workspace:^",
    "@real-router/sources": "workspace:^"
  }
}
```

`@real-router/sources` provides four source factories. Each returns a `RouterSource<T>` — a minimal interface with `subscribe`, `getSnapshot`, and `destroy`:

```typescript
interface RouterSource<T> {
  subscribe(listener: () => void): () => void;
  getSnapshot(): T;
  destroy(): void;
}
```

This interface is intentionally simple. Every major UI framework has a mechanism for subscribing to external stores — `RouterSource<T>` maps directly onto those mechanisms.

---

## Source Types and When to Use Each

| Source                    | Snapshot Type              | Updates On                        | Use Case                              |
| ------------------------- | -------------------------- | --------------------------------- | ------------------------------------- |
| `createRouteSource`       | `RouteSnapshot`            | Every navigation                  | Root provider, global route display   |
| `createRouteNodeSource`   | `RouteNodeSnapshot`        | Node-relevant navigations only    | Nested layouts, scoped components     |
| `createActiveRouteSource` | `boolean`                  | When route active state changes   | Navigation links, active indicators   |
| `createTransitionSource`  | `RouterTransitionSnapshot` | Transition start/end/cancel/error | Loading indicators, progress bars     |
| `createErrorSource`       | `RouterErrorSnapshot`      | Navigation error occurs           | Error boundaries, toast notifications |

### Choosing the right source

- **"Show the current route"** → `createRouteSource`
- **"Update this section only when its routes change"** → `createRouteNodeSource`
- **"Is this link active?"** → `createActiveRouteSource`
- **"Show navigation errors to the user"** → `createErrorSource`

---

## Step 1: Router Provider

Every adapter needs a way to provide the router instance to the component tree. The provider should create a `RouteSource` and share the reactive state.

### How @real-router/react does it

```tsx
// RouterProvider.tsx
import { createRouteSource } from "@real-router/sources";
import { getNavigator } from "@real-router/core";
import { useMemo, useSyncExternalStore } from "react";

export const RouterProvider: FC<{ router: Router; children: ReactNode }> = ({
  router,
  children,
}) => {
  const navigator = useMemo(() => getNavigator(router), [router]);

  // Create the source — one per router instance
  const store = useMemo(() => createRouteSource(router), [router]);

  // Subscribe to route changes via useSyncExternalStore
  const { route, previousRoute } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot, // SSR: same snapshot for server rendering
  );

  const routeContextValue = useMemo(
    () => ({ navigator, route, previousRoute }),
    [navigator, route, previousRoute],
  );

  return (
    <RouterContext value={router}>
      <NavigatorContext value={navigator}>
        <RouteContext value={routeContextValue}>{children}</RouteContext>
      </NavigatorContext>
    </RouterContext>
  );
};
```

**Key points:**

1. `createRouteSource` uses a lazy-connection pattern — it subscribes to the router only when the first listener attaches. In React, `useSyncExternalStore` manages this automatically.
2. The source is created via `useMemo` with `[router]` as dependency. If the router instance changes, a new source is created.
3. `getSnapshot` is passed as both the client and server snapshot — the router returns the same state on both sides.

### Adapter template for other frameworks

For any framework, the provider pattern is:

```
1. Accept a router instance
2. Create a source: createRouteSource(router)
3. Subscribe using your framework's reactivity primitive
4. Expose { route, previousRoute } to child components
```

**Vue (Composition API) example:**

```typescript
import { createRouteSource } from "@real-router/sources";
import { shallowRef, onScopeDispose, provide } from "vue";

export function useRouterProvider(router: Router) {
  const source = createRouteSource(router);
  const snapshot = shallowRef(source.getSnapshot());

  const unsubscribe = source.subscribe(() => {
    snapshot.value = source.getSnapshot();
  });

  onScopeDispose(() => {
    unsubscribe();
    source.destroy();
  });

  provide("router", router);
  provide("routeSnapshot", snapshot);

  return snapshot;
}
```

**Svelte 5 example:**

```typescript
import { createRouteSource } from "@real-router/sources";

export function createRouterState(router: Router) {
  const source = createRouteSource(router);
  let snapshot = $state(source.getSnapshot());

  const unsubscribe = source.subscribe(() => {
    snapshot = source.getSnapshot();
  });

  return {
    get route() {
      return snapshot.route;
    },
    get previousRoute() {
      return snapshot.previousRoute;
    },
    destroy() {
      unsubscribe();
      source.destroy();
    },
  };
}
```

---

## Step 2: Route Node Hook (Scoped Updates)

The most important optimization source. `createRouteNodeSource` skips updates that don't affect the observed node — critical for performance in apps with many nested route sections.

### How @real-router/react does it

```tsx
// useRouteNode.tsx
import { createRouteNodeSource } from "@real-router/sources";
import { getNavigator } from "@real-router/core";
import { useMemo, useSyncExternalStore } from "react";

export function useRouteNode(nodeName: string): RouteContext {
  const router = useRouter();

  // Recreate source when router or nodeName changes
  const store = useMemo(
    () => createRouteNodeSource(router, nodeName),
    [router, nodeName],
  );

  const { route, previousRoute } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  const navigator = useMemo(() => getNavigator(router), [router]);

  return useMemo(
    (): RouteContext => ({ navigator, route, previousRoute }),
    [navigator, route, previousRoute],
  );
}
```

**Key points:**

1. A new source is created for each unique `(router, nodeName)` pair. When `nodeName` changes (e.g., prop change), a fresh source is created.
2. Like `createRouteSource`, the source uses a **lazy-connection pattern** — it subscribes to the router when the first listener attaches and unsubscribes when all listeners are removed. No manual `destroy()` is required.
3. In React, `useSyncExternalStore` handles the subscribe/unsubscribe lifecycle automatically. On reconnection (e.g., after Activity hide/show), the snapshot is reconciled with the current router state.

### Why `route` can be `undefined`

When the current route is outside the observed node's subtree, `RouteNodeSnapshot.route` is `undefined`. For example, if you observe `"users"` and the current route is `"settings"`:

```typescript
const source = createRouteNodeSource(router, "users");
source.getSnapshot();
// → { route: undefined, previousRoute: ... }
```

This allows UI components to conditionally render based on whether their section is active:

```tsx
function UsersSection() {
  const { route } = useRouteNode("users");

  if (!route) return null; // Not in users section

  return <UsersList />;
}
```

---

## Step 3: Active Route Check

`createActiveRouteSource` provides an optimized boolean check for "is this route active?". It's used primarily for navigation links that need active styling.

### How @real-router/react does it (internal hook used by Link)

```tsx
// useIsActiveRoute.tsx (internal — not exported publicly)
import { createActiveRouteSource } from "@real-router/sources";
import { useMemo, useSyncExternalStore } from "react";

export function useIsActiveRoute(
  routeName: string,
  params?: Params,
  strict = false,
  ignoreQueryParams = true,
): boolean {
  const router = useRouter();

  // Stabilize params to prevent unnecessary source recreation
  const stableParams = useStableValue(params);

  const store = useMemo(
    () =>
      createActiveRouteSource(router, routeName, stableParams, {
        strict,
        ignoreQueryParams,
      }),
    [router, routeName, stableParams, strict, ignoreQueryParams],
  );

  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
}
```

**Key points:**

1. **Parameter stabilization** is critical. In React, inline objects like `{ id: "123" }` create a new reference every render, which would recreate the source on every render. `useStableValue` uses `JSON.stringify` to detect deep equality and return a stable reference.
2. The source checks route relationships via `areRoutesRelated()` before calling `router.isActiveRoute()`. If neither the current nor previous route is related to the tracked route, the update is skipped entirely.
3. `strict: false` (default) means `"users"` is considered active when the current route is `"users.profile"` (descendant). `strict: true` requires an exact match.

---

## Step 4: Lifecycle Considerations

### Source cleanup

| Source                    | Cleanup required?                                                     |
| ------------------------- | --------------------------------------------------------------------- |
| `createRouteSource`       | Optional — lazy-connection auto-cleans when all listeners are removed |
| `createRouteNodeSource`   | Optional — lazy-connection auto-cleans when all listeners are removed |
| `createActiveRouteSource` | **Required** — subscribes immediately, must call `destroy()`          |

`createRouteSource` and `createRouteNodeSource` both use the **lazy-connection pattern**: they subscribe to the router when the first listener attaches and unsubscribe when all listeners are removed. In React, `useSyncExternalStore` handles this lifecycle automatically — no manual cleanup is needed.

`createActiveRouteSource` uses an **eager-connection pattern**: it subscribes to the router immediately at construction time. When React's `useMemo` recreates the source on dependency change, the old source is replaced but `destroy()` is **not** called automatically — `useMemo` has no cleanup mechanism. The old source's router subscription remains active until the object is garbage collected. In practice this is harmless (the old source has no listeners, so its updates are no-ops), but for non-React frameworks you should always call `destroy()` explicitly.

**For frameworks without automatic cleanup** (vanilla JS, jQuery, etc.), always call `destroy()` on eager-connection sources:

```typescript
const source = createActiveRouteSource(router, "users");
const unsubscribe = source.subscribe(listener);

// When tearing down:
unsubscribe();
source.destroy();
```

### Snapshot stability

`createRouteNodeSource` and `createActiveRouteSource` guarantee referential stability — `getSnapshot()` returns the same object reference until the state actually changes (via `Object.is()` checks before updating the internal snapshot). This is critical for frameworks that use reference equality to detect changes (React, Solid).

`createRouteSource` does **not** guarantee referential stability — it creates a new snapshot object on every router transition. This is acceptable because it updates on every navigation by design, so the snapshot always represents a genuine change.

---

## Complete Adapter Example

Here's a minimal but complete adapter for a hypothetical UI framework, implementing all three subscription types:

```typescript
import {
  createRouteSource,
  createRouteNodeSource,
  createActiveRouteSource,
} from "@real-router/sources";
import type {
  RouterSource,
  RouteSnapshot,
  RouteNodeSnapshot,
  ActiveRouteSourceOptions,
} from "@real-router/sources";
import type { Router, Params } from "@real-router/types";

// 1. Root state — subscribe to all navigations
export function createRouterStore(router: Router) {
  const source = createRouteSource(router);

  return {
    subscribe: source.subscribe,
    getRoute: () => source.getSnapshot().route,
    getPreviousRoute: () => source.getSnapshot().previousRoute,
    destroy: source.destroy,
  };
}

// 2. Node-scoped state — subscribe to a subtree
export function createRouteNodeStore(router: Router, nodeName: string) {
  const source = createRouteNodeSource(router, nodeName);

  return {
    subscribe: source.subscribe,
    getRoute: () => source.getSnapshot().route,
    getPreviousRoute: () => source.getSnapshot().previousRoute,
    destroy: source.destroy,
  };
}

// 3. Active check — boolean subscription
export function createActiveRouteStore(
  router: Router,
  routeName: string,
  params?: Params,
  options?: ActiveRouteSourceOptions,
) {
  const source = createActiveRouteSource(router, routeName, params, options);

  return {
    subscribe: source.subscribe,
    isActive: source.getSnapshot,
    destroy: source.destroy,
  };
}
```

---

## Performance Notes

### Snapshot deduplication

`createRouteNodeSource` and `createActiveRouteSource` implement deduplication — they only notify listeners when the snapshot actually changes:

- `createRouteNodeSource` — returns the same snapshot reference if neither `route` nor `previousRoute` changed (`computeSnapshot` checks reference equality, plus `Object.is()` guard)
- `createActiveRouteSource` — only notifies when the boolean value changes (`Object.is()` comparison)

`createRouteSource` does **not** deduplicate — it creates a new snapshot object and notifies all listeners on every router transition. This is by design: `createRouteSource` is the "no filtering" source that forwards all state changes.

### shouldUpdateNode caching

`createRouteNodeSource` caches the filter function per `(router, nodeName)` pair. Multiple sources for the same node on the same router share a single filter function.

### areRoutesRelated optimization

`createActiveRouteSource` uses `areRoutesRelated(routeName, currentRoute)` as a fast pre-check before calling `router.isActiveRoute()`. If neither the new nor the previous route is related (ancestor/descendant), the `isActiveRoute` call is skipped entirely. This avoids unnecessary computation for navigations in unrelated parts of the route tree.

---

## See Also

- [@real-router/sources](./sources-package) — Package overview and full API reference
- [subscribe](./subscribe) — Core router subscription
- [shouldUpdateNode](./shouldUpdateNode) — Node-scoped update logic
- [useRouteNode](./useRouteNode) — React hook built on `createRouteNodeSource`
- [RouterProvider](./RouterProvider) — React provider built on `createRouteSource`
