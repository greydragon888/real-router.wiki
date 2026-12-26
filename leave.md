# router.subscribeLeave()

Subscribe to approved route departures. Fires after `canDeactivate` guards pass but before `canActivate` guards run — the departure is **approved but not yet committed**: an activation (`canActivate`) guard can still reject and leave the user on the current route, so treat the leave as tentative.

## API

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.subscribeLeave(listener: LeaveFn): Unsubscribe

type LeaveFn = (state: LeaveState) => void | Promise<void>
type LeaveState = { route: State; nextRoute: State; signal: AbortSignal }
```

- `route` — the route being departed (current route at the time of the callback)
- `nextRoute` — the destination route
- `signal` — `AbortSignal` for cooperative cancellation. Aborts when the navigation is **cancelled** (concurrent `navigate()`, `router.stop()`, `router.dispose()`, or an external `signal` abort) **or fails** (a leave listener that throws or rejects, a `canActivate` guard that refuses or throws), and **never** on a successful navigation — identically whether or not the route has guards. Its `reason` is the error the navigation rejects with: a `RouterError` with code `CANCELLED` for a cancellation, `CANNOT_ACTIVATE` when an activation guard refuses, and the error itself when an activation guard or a leave listener throws or rejects. An external `signal` abort is the exception: there the `reason` is that signal's own reason, while the navigation rejects with `CANCELLED`. **The listener is still called when the departure was approved and the navigation was then cancelled**, and in that case its `signal.aborted` is already `true` when it runs: that is the contract, not an accident, and it is what lets `useRouteExit` and the view-transitions helper skip their work in one check. The one shape that still hands you an unaborted signal on a doomed navigation is a listener **registered from inside** the `TRANSITION_LEAVE_APPROVE` announce — it cannot be counted before it exists. A listener that stashes the signal still sees `aborted === false` after the transition commits.
- Returns an `Unsubscribe` function
- Returning a `Promise<void>` **blocks the navigation pipeline** until resolved — activation guards run only after all leave listeners complete

## When It Fires

| Scenario                                   | Fires? |
| ------------------------------------------ | ------ |
| `canDeactivate` returns `true`             | ✅ Yes |
| `canDeactivate` answers anything else      | ❌ No  |
| No `canDeactivate` guard (zero-guard path) | ✅ Yes |
| First navigation (no previous route)       | ❌ No  |
| `navigateToNotFound()`                     | ❌ No  |

## When to Use

Use `subscribeLeave()` for side-effects tied to an **approved** route departure — all `canDeactivate` guards have passed. The departure is tentative (an activation guard can still keep the user on the current route), so the payload `signal` aborts to let you roll back non-idempotent effects:

- **Exit animations** (async) — animate out the current page before the new one mounts
- **View Transitions API** (async) — coordinate CSS transitions with route changes
- Scroll position preservation (sync)
- Form draft saving (sync)
- Fetch request abort (sync)
- Analytics of a departure (sync) — time on page is [counted on the commit](./recipes#analytics-time-on-page), since the next page can still refuse

> **Contract:** async `subscribeLeave` is intended for short-lived navigation side-effects (exit animations, View Transitions). For server requests use guards; for data fetching use plugins. An async listener blocks the navigation pipeline — a long-running listener means a stuck navigation.

## Comparison with subscribe()

|                     | `subscribeLeave()`              | `subscribe()`                  |
| ------------------- | ------------------------------- | ------------------------------ |
| Fires               | Before state changes            | After state changes            |
| Timing              | LEAVE_APPROVED phase            | TRANSITION_SUCCESS             |
| `router.getState()` | Still returns **current** route | Returns **new** route          |
| Guaranteed          | Only when departure confirmed   | On every successful navigation |
| Use for             | Side-effects on leaving         | Side-effects on arriving       |

## Framework Examples

> **Prefer `useRouteExit` where it exists.** All six adapters ship a hook (`useRouteExit`, `injectRouteExit` in Angular) that wraps `subscribeLeave` for you: it registers and unregisters with the component, skips a same-route departure by default (`skipSameRoute`), and passes a returned promise straight through so the leave phase still awaits it. See [useRouteExit](./useRouteExit). The examples below show the raw subscription, which is what that hook does under the hood — reach for it when you need a subscription outside a component's lifetime.

### React / Preact

```tsx
import { useEffect, useRef } from "react";
import { useNavigator } from "@real-router/react";

function SettingsPage() {
  const navigator = useNavigator();
  const draft = useRef("");

  useEffect(
    () =>
      navigator.subscribeLeave(({ route }) => {
        if (route.name === "settings" && draft.current) {
          localStorage.setItem("settings:draft", draft.current);
        }
      }),
    [navigator], // subscribe once — the listener reads the ref
  );

  return (
    <textarea
      onChange={(event) => {
        draft.current = event.target.value;
      }}
    />
  );
}
```

In Preact, take the hooks from `preact/hooks` and subscribe in `useLayoutEffect`: see [Subscribing to Confirmed Departures](./Preact-Integration#subscribing-to-confirmed-departures).

### Vue

```vue
<script setup>
import { watchEffect } from "vue";
import { useNavigator } from "@real-router/vue";

const navigator = useNavigator();

watchEffect((onCleanup) => {
  const unsub = navigator.subscribeLeave(({ route }) => {
    if (route.name === "settings") {
      sessionStorage.setItem("scroll", String(window.scrollY));
    }
  });
  onCleanup(unsub);
});
</script>
```

### Solid

```tsx
import { createEffect, onCleanup } from "solid-js";
import { useNavigator } from "@real-router/solid";

function Page() {
  const navigator = useNavigator();
  createEffect(() => {
    const unsub = navigator.subscribeLeave(({ route }) => {
      if (route.name === "reports") {
        sessionStorage.setItem("scroll", String(window.scrollY));
      }
    });
    onCleanup(unsub);
  });
}
```

### Svelte 5

```svelte
<script>
  import { useNavigator } from "@real-router/svelte";
  const navigator = useNavigator();

  $effect(() => {
    return navigator.subscribeLeave(({ route }) => {
      if (route.name === "settings") {
        localStorage.setItem("draft", displayName);
      }
    });
  });
</script>
```

## router.isLeaveApproved()

Query whether the FSM is currently in the `LEAVE_APPROVED` phase:

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.isLeaveApproved(): boolean
```

Returns `true` only between deactivation and activation guard execution. Useful in plugins that need to distinguish sub-phases of a navigation.

## Async Examples

### Exit animation

```typescript
router.subscribeLeave(async ({ signal }) => {
  await animateOut(document.querySelector(".page"), { signal });
});
```

### View Transitions API

```typescript
router.subscribeLeave(async () => {
  await document.startViewTransition(() => {
    /* ... */
  }).finished;
});
```

### With timeout protection

```typescript
router.subscribeLeave(async ({ signal }) => {
  const timeoutSignal = AbortSignal.timeout(500);
  const combined = AbortSignal.any([signal, timeoutSignal]);
  await animateOut(element, { signal: combined });
});
```

## Duplicate Registration — Independent (with internal quirk)

`subscribeLeave()` does **not** deduplicate by reference. Each call pushes the listener onto an internal array; passing the same function twice produces two array entries. Both fire from the same closure on every leave, so the observable behaviour for a stateless `listener` is identical to a single registration.

```typescript
const spy = vi.fn();

const unsubA = router.subscribeLeave(spy);
const unsubB = router.subscribeLeave(spy);   // independent entry

await router.navigate("users");
expect(spy).toHaveBeenCalledTimes(2);        // both array entries fire

unsubB();                                    // removes ONE of the two entries
await router.navigate("orders");
expect(spy).toHaveBeenCalledTimes(3);        // one entry survived
```

**Internal quirk — irrelevant in practice.** Because `Array.prototype.indexOf` returns the **first** match, the `unsubscribe` from the second call actually splices the first array entry (the one returned by `unsubA`'s call). The function reference is the same, so the surviving entry behaves identically — but if you ever reflect on the internal array, the slot indices won't match call order. Don't write code that depends on the physical slot order.

For idempotent registration, gate at the call site:

```typescript
let unsub: (() => void) | undefined;

function ensureSubscribed() {
  if (!unsub) unsub = router.subscribeLeave(handler);
}
```

This contract is symmetric with [`subscribe()`](subscribe#duplicate-registration--independent) and differs from [`addEventListener`](addEventListener), which **throws** on duplicate same-reference registration.

## Payload Immutability

The `{ route, nextRoute, signal }` wrapper passed to your listener is `Object.freeze`d. Attempting to mutate it (`payload.route = …`, `(payload as any).extra = "..."`) throws in strict mode. `payload.route` (the current state) and `payload.nextRoute` (the *pending* target) are both frozen `State`s, to the depth [State › Important Notes](./State#important-notes) describes: `nextRoute.path = …` and `nextRoute.params.id = …` throw in strict mode, as they do on `route`. `payload.signal` is the standard `AbortSignal` — readable but not mutable.

## Error Handling

Errors in `subscribeLeave()` callbacks propagate as `TRANSITION_ERROR` and reject `navigate()` with the original error — a value that is not an `Error` arrives as the `cause` of one — and a sync throw is **not** converted to `CANCELLED`. The exception is a `RouterError(TRANSITION_CANCELLED)` a listener throws or rejects with: that cancels the navigation quietly — `navigate()` rejects with that error and `TRANSITION_CANCEL` fires instead of `TRANSITION_ERROR`. Neither holds for the error the router ended **another** navigation with — what it aborted that navigation's signal with or rejected its promise with: the listener awaited that navigation's work, and this navigation fails with `CANNOT_DEACTIVATE` and `TRANSITION_ERROR`, whatever that error's code. A listener that rejects after an earlier one cancelled the navigation is consumed, not reported as an unhandled rejection. Each listener runs independently — a failure in one does **not** prevent others from executing (sync listeners all run; async listeners settle via `Promise.allSettled`). Error precedence is **sync-first**: a synchronous throw takes priority over any async rejection. Among multiple sync throws the first wins; with async rejections only (no sync throw) the first in registration order is re-thrown.

```typescript
router.subscribeLeave(({ route }) => {
  try {
    analytics.track("page_leave", { from: route.name });
  } catch {
    // analytics failure must not block navigation
  }
});
```

> **Caveat — the leave fires before commit.** Because the listener runs before `canActivate`, an activation guard can still reject and keep the user on the current route *after* your callback ran. For idempotent side-effects (analytics, scroll capture) this is acceptable; for non-idempotent ones (committing a draft, firing a one-shot mutation) verify the outcome — check `signal.aborted` after an `await`, or move the work to a plugin's `onTransitionSuccess` hook.

### Signal cancellation

When the navigation is cancelled or fails during an async leave listener, the `signal` is aborted. Well-behaved listeners should check `signal.aborted` or pass `signal` to cancellable APIs:

```typescript
router.subscribeLeave(async ({ signal }) => {
  if (signal.aborted) return;
  await fadeOut(element, { signal }); // throws AbortError if signal fires
});
```

## See Also

- [subscribe()](subscribe.md) — symmetric method for arrival side-effects
- [Navigation Lifecycle](navigation-lifecycle.md) — full pipeline with LEAVE_APPROVED phase
- [Plugin Architecture](plugin-architecture.md) — `onTransitionLeaveApprove` plugin hook
