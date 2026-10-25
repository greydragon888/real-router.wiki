# useRouteExit

## 1. Overview

- **Name**: `useRouteExit` (React / Preact / Solid / Vue / Svelte) · `injectRouteExit` (Angular)
- **Purpose**: Wrap `router.subscribeLeave` with the universal guards baked in — reentrant abort pre-check, same-route skip, and (on React/Preact) latest-handler ref. Handler can return a `Promise` that the router awaits before committing.
- **When to use**: Exit animations, draft autosave, request cancellation tied to navigation, scroll capture, optimistic-UI rollback, motion-library coordination (`AnimatePresence onExitComplete`).

## 2. Signature

```typescript
interface RouteExitContext {
  route: State;       // The route being left
  nextRoute: State;   // The route being navigated to
  signal: AbortSignal; // Aborts when this navigation is superseded
}

interface UseRouteExitOptions {
  skipSameRoute?: boolean; // default true
}

type RouteExitHandler = (ctx: RouteExitContext) => void | Promise<void>;

declare function useRouteExit(
  handler: RouteExitHandler,
  options?: UseRouteExitOptions,
): void;
```

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { useRouteExit } from "@real-router/react";
// or
import { useRouteExit } from "@real-router/preact";
// or
import { useRouteExit } from "@real-router/solid";
// or
import { useRouteExit } from "@real-router/vue";
// or
import { useRouteExit } from "@real-router/svelte";

// Angular
import { injectRouteExit } from "@real-router/angular";
```

## 3. Built-In Guards

The hook is opinionated — these guards are baked in so consumers don't repeat the boilerplate every time. The first two live in one shared listener (`guardLeaveListener` in `@real-router/sources`), so every adapter applies them identically.

| Guard | Behaviour |
| --- | --- |
| **Reentrant abort pre-check** | If `signal.aborted` is already `true` when the handler would run (rapid clicks superseded a slower nav), the handler is skipped. `signal.addEventListener("abort", …)` does NOT fire retroactively, so without this guard your cleanup would silently fail. |
| **Same-route skip** (default `true`) | When `route.name === nextRoute.name` (sort/filter/query-only navigations), the handler is skipped. Opt out with `{ skipSameRoute: false }`. |
| **Latest-handler ref** (React/Preact only) | The handler can change identity on every render without resubscribing. The registered wrapper dispatches to whatever `handlerRef.current` points to. |
| **Cleanup on unmount** | `useEffect` / `onCleanup` / `onScopeDispose` / `$effect` cleanup / `DestroyRef` unsubscribes the listener when the component unmounts. |

## 4. Handler-Reactivity Caveat (Solid / Vue / Svelte / Angular)

| Adapter | Handler reactive? |
| --- | --- |
| React / Preact | ✅ Reactive — `useLayoutEffect` keeps `handlerRef.current` pointing at the latest closure |
| Solid | ❌ Captured at hook call (component runs once) |
| Vue | ❌ Captured at `setup()` |
| Svelte | ❌ Captured at component init |
| Angular | ❌ Captured at injection-context construction |

For non-React adapters, pass a stable function (class method, arrow property) and read varying state **inside** the handler body via signals/refs/`$state`:

```ts
// Vue
const draft = ref<Draft | null>(null);

useRouteExit(async ({ signal }) => {
  if (draft.value) await api.save(draft.value, { signal });
});
```

```ts
// Angular
class FormComponent {
  private draft = signal<Draft | null>(null);

  constructor() {
    injectRouteExit(async ({ signal }) => {
      const current = this.draft();
      if (current) await api.save(current, { signal });
    });
  }
}
```

### Vue `<KeepAlive>` — a deactivated page's exit does not run

Under Vue's native `<KeepAlive>` a page is *deactivated* (not unmounted) when you
navigate away, and its effect scope stays alive. `useRouteExit` gates on
`onDeactivated` / `onActivated`, so a **sleeping** (deactivated) page does NOT run
its exit handler on unrelated navigations. This matters most for an **async**
exit: without the gate a sleeping page's slow autosave would be spliced into every
navigation's leave cycle (see §5 below) and throttle the whole app. A genuine exit
— the navigation that leaves (and deactivates) the page — still fires, because the
page is still active when its own leave window runs.

## 5. Promise-Blocking Semantics

If the handler returns a `Promise`, the router blocks on it before committing the new state. URL and UI stay in lock-step — `await router.navigate(...)` resolves only after the user can see the new route.

```tsx
// Animated exit — router waits for animation to finish
useRouteExit(async ({ signal }) => {
  const el = wrapperRef.current;
  if (!el) return;

  el.classList.add("fade-out");

  const cleanup = () => el.classList.remove("fade-out");
  signal.addEventListener("abort", cleanup, { once: true });

  try {
    el.getBoundingClientRect();   // style flush
    await Promise.allSettled(
      el.getAnimations().map((a) => a.finished),
    );
  } finally {
    cleanup();
  }
});
```

Keep the `abort` listener to cleanup. The router aborts this `signal` while it cancels the navigation, so a `router.navigate()` (or `router.start()`) called synchronously from the listener throws `REENTRANT_NAVIGATION` — and a throw inside an `abort` listener reaches the platform as an uncaught exception (in Node it ends the process). Defer it with `queueMicrotask` if the listener must navigate.

If the Promise **rejects**, the router rejects `navigate()` with the handler's **original error** (a value that is not an `Error` arrives wrapped in one) and emits `TRANSITION_ERROR` — it is **not** re-coded to `CANCELLED`. `CANCELLED` arises when the navigation's `signal` aborts (a superseding `navigate()`, `router.stop()`, `router.dispose()`, or an external `opts.signal`), or when the handler rejects with a `RouterError(TRANSITION_CANCELLED)` itself: that cancels the navigation quietly — `navigate()` rejects with that error and `TRANSITION_CANCEL` fires instead of `TRANSITION_ERROR` ([#2787](https://github.com/greydragon888/real-router/issues/2787)). A handler that rejects with the error the router ended **another** navigation with — it awaited that navigation's work — fails this one with `CANNOT_DEACTIVATE` instead, whatever that error's code ([#2786](https://github.com/greydragon888/real-router/issues/2786)).

## 6. Common Recipes

### Auto-save form draft

```tsx
useRouteExit(async ({ signal }) => {
  if (formState.dirty) {
    await api.saveDraft(formState, { signal });
  }
});
```

### Cancel inflight requests

```tsx
useRouteExit(({ signal }) => {
  // signal aborts on rapid navigation; pass through to fetch / abortable lib
  inflightController.abort();
});
```

### Scroll capture

```tsx
useRouteExit(({ route }) => {
  scrollCache.set(route.name, window.scrollY);
});
```

### Coordinate with motion library

```tsx
// motion (React) — AnimatePresence onExitComplete bridge
useRouteExit(() => {
  return new Promise((resolve) => {
    setExitToken((t) => t + 1);
    exitResolverRef.current = resolve;
  });
});
```

## 7. Default vs Opt-Out: `skipSameRoute`

```tsx
// Default — sort/filter changes do NOT trigger the exit
useRouteExit(handler);

// Opt-in — fire on every navigation including query-only
useRouteExit(handler, { skipSameRoute: false });
```

Use `skipSameRoute: false` when the handler legitimately needs to fire on every navigation (e.g. analytics tracking each query-param flip, or a list-FLIP recipe that only animates on same-route navigations).

## 8. Adapter Differences

| Adapter | Cleanup mechanism | Notes |
| --- | --- | --- |
| React | `useEffect` cleanup | StrictMode-safe by construction: the effect returns the unsubscribe, so a double-invoked effect tears its first subscription down before the second registers |
| Preact | `useEffect` cleanup | Identical to React — same ref-thunk and same cleanup |
| Solid | `onCleanup` | Components run once; handler captured |
| Vue | `onScopeDispose` | Captured at `setup()` |
| Svelte | `onDestroy` | `.svelte.ts` extension required |
| Angular | `DestroyRef.onDestroy` | Must be called inside an injection context |

## 9. See Also

- [useRouteEnter](./useRouteEnter) — symmetric counterpart for the entry side
- [Routing Animations](./Routing-Animations) — four animation patterns built on this hook
- [subscribe / subscribeLeave (router contract)](./subscribe) — the underlying router primitives
- [View Transitions](./View-Transitions) — uses the same Promise-blocking semantics
- [Browser Plugin → `state.context.browser.direction`](./browser-plugin) — for direction-aware exit animations
