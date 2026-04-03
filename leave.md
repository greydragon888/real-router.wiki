# router.subscribeLeave()

Subscribe to confirmed route departures. Fires after `canDeactivate` guards pass but before `canActivate` guards run — guaranteeing the callback only executes when the user has actually left.

## API

```typescript
router.subscribeLeave(listener: LeaveFn): Unsubscribe

type LeaveFn = (state: LeaveState) => void
type LeaveState = { route: State; nextRoute: State }
```

- `route` — the route being departed (current route at the time of the callback)
- `nextRoute` — the destination route
- Returns an `Unsubscribe` function

## When It Fires

| Scenario | Fires? |
|----------|--------|
| `canDeactivate` returns true | ✅ Yes |
| `canDeactivate` returns false | ❌ No |
| No `canDeactivate` guard (zero-guard path) | ✅ Yes |
| First navigation (no previous route) | ❌ No |
| `navigateToNotFound()` | ❌ No |

## When to Use

Use `subscribeLeave()` for side-effects that must only run when a route departure is **confirmed**:
- Scroll position preservation
- Form draft saving
- Fetch request abort
- Analytics / time-on-page tracking
- Resource cleanup

## Comparison with subscribe()

| | `subscribeLeave()` | `subscribe()` |
|--|---|---|
| Fires | Before state changes | After state changes |
| Timing | LEAVE_APPROVED phase | TRANSITION_SUCCESS |
| `router.getState()` | Still returns **current** route | Returns **new** route |
| Guaranteed | Only when departure confirmed | On every successful navigation |
| Use for | Side-effects on leaving | Side-effects on arriving |

## Framework Examples

### React / Preact

```tsx
import { useEffect } from "react";
import { useNavigator } from "@real-router/react";

function SettingsPage() {
  const navigator = useNavigator();
  const [draft, setDraft] = useState("");

  useEffect(
    () =>
      navigator.subscribeLeave(({ route }) => {
        if (route.name === "settings" && draft) {
          localStorage.setItem("settings:draft", draft);
        }
      }),
    [navigator], // subscribe once — draft read via closure ref pattern
  );
}
```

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

```typescript
router.isLeaveApproved(): boolean
```

Returns `true` only between deactivation and activation guard execution. Useful in plugins that need to distinguish sub-phases of a navigation.

## Error Handling

Errors thrown in `subscribeLeave()` callbacks propagate as `TRANSITION_ERROR`. Wrap unreliable side-effects in try/catch:

```typescript
router.subscribeLeave(({ route }) => {
  try {
    analytics.track("page_leave", { from: route.name });
  } catch {
    // analytics failure must not block navigation
  }
});
```

## See Also

- [subscribe()](subscribe.md) — symmetric method for arrival side-effects
- [Navigation Lifecycle](navigation-lifecycle.md) — full pipeline with LEAVE_APPROVED phase
- [Plugin Architecture](plugin-architecture.md) — `onTransitionLeaveApprove` plugin hook
