# useRouteEnter

## 1. Overview

- **Name**: `useRouteEnter` (React / Preact / Solid / Vue / Svelte) · `injectRouteEnter` (Angular)
- **Purpose**: Fire `handler` at mount, for the navigation that brought the route the router shows, and again for each navigation that lands while the component stays mounted, with that navigation's `{ route, previousRoute }`. Symmetric counterpart to [`useRouteExit`](./useRouteExit) for the entry side.
- **When to use**: Page-enter analytics, focus management, entry animations, request kick-off tied to navigation, direction-aware UI.

## 2. Signature

```typescript
interface RouteEnterContext {
  route: State;          // The route that was just activated
  previousRoute: State;  // The route active immediately before this navigation
}

interface UseRouteEnterOptions {
  skipSameRoute?: boolean; // default true
}

type RouteEnterHandler = (ctx: RouteEnterContext) => void; // `=> unknown` in Vue (§9)

declare function useRouteEnter(
  handler: RouteEnterHandler,
  options?: UseRouteEnterOptions,
): void;
```

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { useRouteEnter } from "@real-router/react";
// or
import { useRouteEnter } from "@real-router/preact";
// or
import { useRouteEnter } from "@real-router/solid";
// or
import { useRouteEnter } from "@real-router/vue";
// or
import { useRouteEnter } from "@real-router/svelte";

// Angular
import { injectRouteEnter } from "@real-router/angular";
```

## 3. Why Not Just `useEffect` + `useRoute()`?

What the hook covers that ad-hoc `useEffect` over `useRoute()` doesn't:

| Built-in guard | Behaviour |
| --- | --- |
| **Skip-initial** | Handler is skipped for the first state. The gate refuses on two separate counts: a state with no `route.transition.from` (only the very first state `router.start()` commits) and a missing `previousRoute`. Most consumers want side effects on real navigations, not on hydration. |
| **Same-route skip** (default `true`) | Handler is skipped when `route.transition.from === route.name`. Sort/filter/query-only navigations re-run the effect (because `route` reference changes), but they aren't "entries" in the animation/analytics sense — the component instance has stayed mounted throughout. Opt out with `{ skipSameRoute: false }`. |
| **Re-run immunity** (all adapters) | The gate remembers the last handled `route` reference and answers `null` for a second pass over the same one — so a re-running effect fires the handler once. This is what makes React's StrictMode double-mount harmless in dev, and it is not React-specific: the dedupe lives in the shared `createRouteEnterGate`, which every adapter holds across effect re-runs. |
| **Latest-handler ref** (React / Preact) | Handler can change identity on every render without re-running the effect. |
| **Mount-time snapshot** | Handler receives the values that were live at the moment of mount, not the latest ones (which may have moved on if the user navigated again before the effect drained). |

## 4. Race-Safety

`useRoute()` is wired through `useSyncExternalStore` (React/Preact), `createSubscriber` (Svelte), `createSignal` (Solid), `shallowRef` (Vue), or `effect()` (Angular) — all of which see the **post-commit** snapshot. By the time the new component's effect runs, the framework has already committed; the handler observes the new state, not a stale one.

This is the reason we read mount-time context from `useRoute()` instead of subscribing to `router.subscribe` directly. `router.subscribe` fires before the framework schedules a re-render — the well-known race in distributed-component routers.

## 5. Handler-Reactivity Caveat (Solid / Vue / Svelte / Angular)

Same as [`useRouteExit`](./useRouteExit#4-handler-reactivity-caveat-solid--vue--svelte--angular). Pass a stable function and read varying state inside the handler body. React/Preact track the latest handler via `useLayoutEffect`.

### Vue `<KeepAlive>` — a sleeping page does not fire

Under Vue's native `<KeepAlive>` a page is *deactivated* (not unmounted) when you
navigate away, and its effect scope stays alive. `useRouteEnter` runs its handler
only while the component is mounted and awake: every `<KeepAlive>` above it shows
its branch — under a `<Suspense>` root, its fallback once mounted, else the page it
is loading or shows — and Vue has not marked the component or an ancestor
deactivated. So a **sleeping** page does NOT fire on unrelated navigations, nor for
the navigation that puts it to sleep. **Waking** a kept-alive page (navigating back
to it) does NOT re-fire either — it was never unmounted, so reactivation is not a
mount. Use Vue's native `onActivated` if you want a "re-run each time the page is
shown" hook.

A component that mounts while its branch sleeps — local state renders it into a
hidden tab, a lazy chunk arrives after the user left — fires once, when the branch
first wakes: for the navigation that wakes it or, when local state wakes it, for
the last navigation that landed. A navigation that a default (pre-flush) `watch`
undoes before Vue renders it puts nothing to sleep: the page fires for the
navigation that brought it back.

⚠ Vue can skip the `onMounted` of a component that mounts inside a `<Suspense>`
while the `<Suspense>` waits for a page to load, or, with `<KeepAlive>` around the
`<Suspense>` under `<Transition mode="out-in">`, while the leave in front of its
page runs, when a navigation makes the `<Suspense>` render a different component
before that load or leave ends. A component that stays mounted after that, because
its page is the one shown or `<KeepAlive>` keeps it, runs neither `useRouteEnter`
nor `useRouteExit` while it stays mounted.

## 6. Common Recipes

### Page-enter analytics

```tsx
useRouteEnter(({ route, previousRoute }) => {
  analytics.track("page_enter", {
    route: route.name,
    from: previousRoute.name,
  });
});
```

### Direction-aware entry animation

```tsx
import type { BrowserDirection } from "@real-router/browser-plugin";

useRouteEnter(({ route }) => {
  // route.context.browser is published by @real-router/browser-plugin
  const direction: BrowserDirection | undefined = route.context.browser?.direction;
  ref.current?.classList.add(
    direction === "back" ? "slide-from-left" : "slide-from-right",
  );
});
```

### Source-aware focus management

```tsx
useRouteEnter(({ route }) => {
  if (route.context.browser?.source === "navigate") {
    headingRef.current?.focus();
  }
});
```

### Reading rich transition metadata

```tsx
useRouteEnter(({ route }) => {
  // route.transition: TransitionMeta — populated by core for every state
  // ⚠ NOT `transition.redirected` — the router never sets it (see NavigationOptions).
  // `from` needs no check: this hook does not fire without one.
  showToast(`Arrived from ${route.transition.from}`);
  if (route.transition.segments.activated.includes("products")) {
    // products subtree just became active (could be products or products.detail)
  }
});
```

### Conditional fetch / mutation

```tsx
useRouteEnter(({ route }) => {
  if (route.name === "products.detail") {
    void prefetchProductReviews(route.params.id);
  }
});
```

## 7. Default vs Opt-Out: `skipSameRoute`

```tsx
// Default — sort/filter changes do NOT re-fire entry
useRouteEnter(handler);

// Opt-in — fire on every navigation including query-only
useRouteEnter(handler, { skipSameRoute: false });
```

Use `skipSameRoute: false` for analytics that should track each query-param flip independently, or for entry animations gated on filter changes.

## 8. Lifecycle vs `useRouteExit`

| | `useRouteExit` | `useRouteEnter` |
| --- | --- | --- |
| Fires | Before router commits the new state | After the framework commits the navigation: at the new component's mount, or while it stays mounted |
| Receives | `{ route, nextRoute, signal }` | `{ route, previousRoute }` |
| Can block router | ✅ Returning a `Promise` makes the router await | ❌ The router does not wait for what it returns |
| Skip-initial | N/A — `subscribeLeave` doesn't fire on first start | ✅ Built-in via `transition.from` |
| AbortSignal for cancellation | ✅ Aborts on rapid navigation | ❌ The mount itself IS the commit |

Together they cover the leave / enter halves of the same navigation cycle:

```
[Old page mounted]
       │
       ▼
useRouteExit handler runs (router awaits if Promise)
       │
       ▼
Router commits new state
       │
       ▼
[New page mounts]
       │
       ▼
useRouteEnter handler runs
```

## 9. Adapter Differences

| Adapter | Mechanism | Notes |
| --- | --- | --- |
| React | `useEffect` + `createRouteEnterGate` (held via `useState`) | StrictMode-immune (dedupe lives in the shared gate) |
| Preact | `useEffect` + `createRouteEnterGate` (held via `useState`) | Same as React, no StrictMode in Preact |
| Solid | `createEffect` + `createRouteEnterGate` | Handler captured at hook call |
| Vue | `onMounted` / `onActivated` + a post-flush `watch` over `useRoute()` | Handler captured at `setup()`; runs only while mounted and awake; returns `unknown`, and a throw or a rejection of what it returns reaches Vue's error pipeline ([Handler Errors](./Vue-Integration#handler-errors)) |
| Svelte | `$effect(() => { … route.current })` | `.svelte.ts` extension required |
| Angular | `effect(() => routeSignals.routeState())` | Handler captured at injection-context construction |

## 10. See Also

- [useRouteExit](./useRouteExit) — symmetric counterpart for the leave side
- [Routing Animations](./Routing-Animations) — four animation patterns built on this hook
- [useRoute](./useRoute) — the underlying snapshot the hook reads
- [Browser Plugin → `state.context.browser`](./browser-plugin) — `direction` and `source` fields read inside handlers
- [State](./State) — `transition.from` / `transition.segments` referenced above
