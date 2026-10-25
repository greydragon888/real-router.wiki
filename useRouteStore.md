# useRouteStore

> **Solid.js only.** For React/Preact/Vue/Svelte/Angular use [`useRoute`](./useRoute).

## 1. Overview

- **Name**: `useRouteStore`
- **Purpose**: Subscribe to all route changes with **granular, property-level reactivity** via Solid's `createStore` + `reconcile`
- **When to use**: When a component reads individual fields of the route state and should not re-run when unrelated fields change — e.g., reading `state.route.name` without reacting to `state.route.params` changes

## 2. Signature

```typescript
declare function useRouteStore(): RouteState
```

```tsx
import { useRouteStore } from "@real-router/solid";
```

## 3. Return value

Returns a **Solid store** (`RouteState`) — a reactive proxy where each property is tracked independently:

```typescript
interface RouteState {
  route: State | undefined;
  previousRoute?: State | undefined;
}
```

The store carries the route pair and nothing else — the snapshot it mirrors (`RouteSnapshot`) has no navigator. For navigation, take it from [`useNavigator()`](./useNavigator), which is stable and needs no subscription.

Access fields directly (no accessor call needed — stores are not wrapped in `Accessor<T>`):

```tsx
const state = useRouteStore();
state.route?.name       // tracked: re-runs only when `name` changes
state.route?.params.id  // tracked: re-runs only when `params.id` changes
```

## 4. Comparison with `useRoute`

| | `useRoute()` | `useRouteStore()` |
|---|---|---|
| Returns | `Accessor<RouteState>` | `RouteState` (store) |
| Read syntax | `state().route.name` | `state.route?.name` |
| Re-renders on | every navigation | only changed properties |
| No active route | **throws** — router unstarted / stopped / disposed is a lifecycle error | returns a store whose `route` is `undefined` |
| Use case | simple components | performance-sensitive, fine-grained reactivity |

⚠ **The two differ in failure model, not only in reactivity.** `useRoute` treats "no active route" as a lifecycle error and throws with a message naming the cause; `useRouteStore` performs no such check, so the same situation surfaces as `route === undefined` spreading through your markup. Swapping one for the other to gain granularity also opts you out of the fail-fast behaviour — guard with `Show` or optional chaining, as the examples below do.

## 5. Examples

### Basic usage

```tsx
import { useRouteStore } from "@real-router/solid";
import { createEffect } from "solid-js";

function PageTitle() {
  const state = useRouteStore();

  // Re-runs only when route.name changes — not on params-only navigations
  createEffect(() => {
    document.title = state.route?.name ?? "App";
  });

  return <h1>{state.route?.name}</h1>;
}
```

### Reading params with granular tracking

```tsx
function UserProfile() {
  const state = useRouteStore();

  return (
    <div>
      {/* Each expression tracked independently */}
      {/* params values are typed as every shape a param can hold; name the one this route uses */}
      <h1>User: {state.route?.params.id as string | undefined}</h1>
      <p>Previous: {state.previousRoute?.name}</p>
    </div>
  );
}
```

### Conditional rendering

```tsx
import { Show } from "solid-js";

function Layout() {
  const state = useRouteStore();

  return (
    <Show when={state.route}>
      {(route) => <p>Current: {route().name}</p>}
    </Show>
  );
}
```

## 6. How it works

`useRouteStore` wraps `createRouteSource(router)` in `createStoreFromSource`, which:

1. Initialises the store with `createStore({ ...source.getSnapshot() })`
2. Subscribes to source updates; on each emit calls `setState(reconcile(source.getSnapshot()))`
3. Skips the work entirely when the source hands back the **same snapshot reference** as last time — cached sources stabilise their snapshot, so a navigation that changes nothing in this slice costs a reference check and no more
4. Otherwise `reconcile` diffs the new snapshot against the existing store and updates **only changed paths** — unchanged object references are preserved, so Solid's fine-grained tracking does not notify unaffected derivations
5. Calls `onCleanup(unsubscribe)` — the subscription is released when the reactive owner is disposed

## 7. Caching

The underlying `createRouteSource` is cached per `router` instance in `@real-router/sources`. Multiple components calling `useRouteStore()` with the same router share **one source** — one router subscription, and at most one `reconcile` pass per navigation (none at all when the snapshot reference is unchanged).

## 8. Notes

- Must be called inside a reactive owner (component body or `createRoot`) — `createStoreFromSource` calls `onCleanup`
- `route` may be `undefined` while the router is unstarted or stopped; guard with `Show` or optional chaining
- For node-scoped granular reactivity use [`useRouteNodeStore`](./useRouteNodeStore)
- For whole-value signal-based reactivity use [`useRoute`](./useRoute)

## See also

- [`useRouteNodeStore`](./useRouteNodeStore) — same pattern, scoped to a specific route node
- [`useRoute`](./useRoute) — accessor-based, re-renders on every navigation
- [Solid Integration Guide — Store-Based Hooks](./Solid-Integration#store-based-granular-route-state)
