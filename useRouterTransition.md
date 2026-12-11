# useRouterTransition

## 1. Overview

- **Name**: `useRouterTransition`
- **Purpose**: Track the router's transition lifecycle — whether a navigation is in progress, and the source/target routes
- **When to use**: When a component needs to show loading indicators, progress bars, or disable UI during async navigations (e.g., navigations with async guards)

## 2. Signature

```typescript
declare function useRouterTransition(): RouterTransitionSnapshot;
```

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { useRouterTransition } from "@real-router/react";
// or
import { useRouterTransition } from "@real-router/preact";
// or
import { useRouterTransition } from "@real-router/solid";
// or
import { useRouterTransition } from "@real-router/vue";
// or
import { useRouterTransition } from "@real-router/svelte";

// Angular
import { injectRouterTransition } from "@real-router/angular";
```

> **Solid.js note**: In Solid, `useRouterTransition()` returns reactive state as `Accessor<RouterTransitionSnapshot>`. Call the accessor to read: `const transition = useRouterTransition(); transition().isTransitioning`
>
> **Vue note**: In Vue, `useRouterTransition()` returns `ShallowRef<RouterTransitionSnapshot>`. Access fields via `.value`: `const transition = useRouterTransition(); transition.value.isTransitioning`
>
> **Svelte note**: In Svelte, `useRouterTransition()` returns `{ readonly current: RouterTransitionSnapshot }`. Access fields via `.current`: `const transition = useRouterTransition(); transition.current.isTransitioning`
>
> **Angular note**: Returns `Signal<RouterTransitionSnapshot>` -- call it to read: `transition().isTransitioning`.

### Basic Example

```tsx
function GlobalProgress() {
  const { isTransitioning, toRoute, fromRoute } = useRouterTransition();

  if (!isTransitioning) return null;

  return (
    <div className="progress-bar">
      Navigating from {fromRoute?.name} to {toRoute?.name}…
    </div>
  );
}
```

## 3. Parameters

Hook accepts no parameters.

## 4. Return Value

- **Type**: `RouterTransitionSnapshot`
- **Description**: Object representing the current transition state

### Return Value Structure

| Field             | Type            | Description                                                                     |
| ----------------- | --------------- | ------------------------------------------------------------------------------- |
| `isTransitioning` | `boolean`       | `true` while a navigation is in progress, `false` otherwise                     |
| `isLeaveApproved` | `boolean`       | `true` after deactivation guards pass (LEAVE_APPROVED phase), `false` otherwise |
| `toRoute`         | `State \| null` | Target route of the current transition, or `null` when idle                     |
| `fromRoute`       | `State \| null` | Source route of the current transition, or `null` when idle                     |

### Idle State (no transition in progress)

```typescript
{
  isTransitioning: false,
  isLeaveApproved: false,
  toRoute: null,
  fromRoute: null,
}
```

### Active State (transition in progress, before deactivation guards)

```typescript
{
  isTransitioning: true,
  isLeaveApproved: false,
  toRoute: { name: "users.profile", params: { id: "42" }, search: {}, path: "/users/42" },
  fromRoute: { name: "home", params: {}, search: {}, path: "/" },
}
```

### Active State (deactivation guards passed, activation guards pending)

```typescript
{
  isTransitioning: true,
  isLeaveApproved: true,
  toRoute: { name: "users.profile", params: { id: "42" }, search: {}, path: "/users/42" },
  fromRoute: { name: "home", params: {}, search: {}, path: "/" },
}
```

### `State` Structure

```typescript
interface State {
  name: string; // Route name (e.g.: "users.profile")
  params: Params; // Path parameters — the /:id slots
  search: SearchParams; // Query parameters — the ?name params
  path: string; // URL path, query string included
  transition: TransitionMeta; // from / redirected / segments
  context: StateContext & Record<string, unknown>; // plugin-published per-route data
}
```

## 5. Dependencies and Context

### Required Providers

| Provider         | Required | Description                            |
| ---------------- | -------- | -------------------------------------- |
| `RouterProvider` | Yes      | Must wrap the component using the hook |

### Used Hooks

- `useRouter()` — getting router instance
- `useSyncExternalStore` — subscription to transition events
- `useMemo` — memoizing the transition source per router instance

### Underlying Source

The hook tracks five router events:

- `TRANSITION_START` — sets `isTransitioning: true` with route data
- `TRANSITION_LEAVE_APPROVE` — flips `isLeaveApproved` to `true`, the transition still in flight
- `TRANSITION_SUCCESS` — resets to idle
- `TRANSITION_ERROR` — resets to idle when it is the transition's own error. A refusal that starts no transition (`SAME_STATES`, `ROUTE_NOT_FOUND`) is reported on the same event, possibly while a transition is in flight, and leaves the snapshot as it is ([#2779](https://github.com/greydragon888/real-router/issues/2779))
- `TRANSITION_CANCEL` — resets to idle

So a guarded navigation produces two updates before it settles — measured on a route with an async `canActivate`:

```
{ isTransitioning: true,  isLeaveApproved: false, toRoute: "b" }
{ isTransitioning: true,  isLeaveApproved: true,  toRoute: "b" }
{ isTransitioning: false, isLeaveApproved: false, toRoute: null }
```

## 6. Re-render Behavior

- **Reference stability**: Returns the same frozen `IDLE_SNAPSHOT` object when idle — referentially stable across renders
- **Update triggers**: Component re-renders when:
  - A transition starts (`isTransitioning` becomes `true`)
  - Its deactivation guards pass (`isLeaveApproved` becomes `true`)
  - A transition completes, fails, or is cancelled (`isTransitioning` returns to `false`)
- **Sync navigations**: When all guards are synchronous, `TRANSITION_START` and `TRANSITION_SUCCESS` fire in the same microtask. React may batch these updates, resulting in the component never seeing `isTransitioning: true`

### When Re-render DOES Happen

```tsx
// Navigation with async guard:
// 1. TRANSITION_START → { isTransitioning: true, toRoute: ..., fromRoute: ... }
// 2. (async guard resolves)
// 3. TRANSITION_SUCCESS → { isTransitioning: false, toRoute: null, fromRoute: null }
```

### When Re-render Does NOT Happen

```tsx
// Sync navigation (no async guards):
// TRANSITION_START + TRANSITION_SUCCESS fire synchronously
// React batches both → component may stay at isTransitioning: false
```

## 7. Possible Errors

| Condition                            | Error                                              | How to Avoid                       |
| ------------------------------------ | -------------------------------------------------- | ---------------------------------- |
| Hook called outside `RouterProvider` | `"useRouter must be used within a RouterProvider"` | Wrap component in `RouterProvider` |

## 8. Behavior

### Main Scenarios

- Returns `{ isTransitioning: false, toRoute: null, fromRoute: null }` when no transition is active
- When a navigation starts (with async guards), `isTransitioning` becomes `true` with route data
- When the navigation succeeds, errors, or is cancelled, state resets to idle
- Concurrent navigation: if a new `navigate()` cancels a pending one, the hook processes `CANCEL` → `START` → `SUCCESS` in sequence

### Edge Cases

- **Router not started**: Hook returns idle state
- **Sync guards only**: `isTransitioning` may never be observed as `true` due to React batching
- **`navigateToNotFound()`**: Bypasses the transition pipeline — no `TRANSITION_START` is emitted, only `TRANSITION_SUCCESS`. Hook stays idle
- **Mount mid-transition**: A component mounting mid-transition sees the **current** snapshot (e.g. `isTransitioning: true`, populated `toRoute`/`fromRoute`). The shared `getTransitionSource` is **eager** and **per-router cached** — it subscribes once when first requested and maintains the snapshot for the router's lifetime, so late subscribers don't miss the `TRANSITION_START` (fixed in issue #H12).
- **Multiple subscribers**: All components using `useRouterTransition` share the same source via `getTransitionSource(router)` — one router subscription regardless of consumer count. `destroy()` on the returned wrapper is a no-op (cached source survives external teardown calls).

### Guarantees

- Hook throws error if no provider (fail-fast)
- State synchronized with router via `useSyncExternalStore`
- Idle snapshot is referentially stable (same object reference)
- Source is destroyed when router reference changes (via `useMemo` dependency)

## 9. Related Hooks

| Hook           | When to Use Instead                                             |
| -------------- | --------------------------------------------------------------- |
| `useRoute`     | When you need current route state, not transition status        |
| `useRouteNode` | When you need subscription scoped to a specific route node      |
| `useRouter`    | When you only need the router instance without any subscription |

## 10. Usage Examples

### Progress Bar

```tsx
import { useRouterTransition } from "@real-router/react";

function ProgressBar() {
  const { isTransitioning } = useRouterTransition();

  return (
    <div
      className="progress-bar"
      style={{ opacity: isTransitioning ? 1 : 0 }}
    />
  );
}
```

### Loading Overlay

```tsx
import { useRouterTransition } from "@real-router/react";

function LoadingOverlay() {
  const { isTransitioning, toRoute } = useRouterTransition();

  if (!isTransitioning) return null;

  return (
    <div className="overlay">
      <p>Loading {toRoute?.name}…</p>
      <Spinner />
    </div>
  );
}
```

### Disable Navigation During Transition

```tsx
import { useRouterTransition } from "@real-router/react";
import { useRouter } from "@real-router/react";

function NavButton({
  routeName,
  children,
}: {
  routeName: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { isTransitioning } = useRouterTransition();

  return (
    <button
      disabled={isTransitioning}
      onClick={() => void router.navigate(routeName)}
    >
      {children}
    </button>
  );
}
```

### Transition Logging

```tsx
import { useRouterTransition } from "@real-router/react";
import { useEffect, useRef } from "react";

function TransitionLogger() {
  const { isTransitioning, toRoute, fromRoute } = useRouterTransition();
  const prevTransitioning = useRef(false);

  useEffect(() => {
    if (isTransitioning && !prevTransitioning.current) {
      console.log(`Transition started: ${fromRoute?.name} → ${toRoute?.name}`);
    }
    if (!isTransitioning && prevTransitioning.current) {
      console.log("Transition ended");
    }
    prevTransitioning.current = isTransitioning;
  }, [isTransitioning, toRoute, fromRoute]);

  return null;
}
```

### Anti-patterns

```tsx
// Don't poll router state manually
function Bad() {
  const router = useRouter();
  const [transitioning, setTransitioning] = useState(false);

  useEffect(() => {
    const api = getPluginApi(router);
    const unsub = api.addEventListener(events.TRANSITION_START, () => {
      setTransitioning(true); // Duplication of useRouterTransition
    });
    return unsub;
  }, [router]);
}

// Use the hook instead
function Good() {
  const { isTransitioning } = useRouterTransition();
  // Already subscribed to all transition events
}
```

```tsx
// Don't use useRoute to detect transitions
function Bad() {
  const { route, previousRoute } = useRoute();
  const isTransitioning = route?.name !== previousRoute?.name;
  // This doesn't track actual transition state — it compares post-navigation snapshots
}

// Use useRouterTransition for real-time transition tracking
function Good() {
  const { isTransitioning } = useRouterTransition();
  // Tracks the actual TRANSITION_START → TRANSITION_SUCCESS lifecycle
}
```

---

## See Also

- [getTransitionSource](./sources-package#createtransitionsourcerouter--gettransitionsourcerouter) — Shared cached source factory used internally by `useRouterTransition` (one router subscription per router across all consumers)
- [useRoute](./useRoute) — Subscribe to all route changes
- [useRouteNode](./useRouteNode) — Subscribe to specific route node changes
- [Navigation Lifecycle](./navigation-lifecycle) — How transitions work in the router
- [Guards](./guards) — Async guards that cause observable transitions
