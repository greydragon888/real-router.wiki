# router.navigateToState

> Method for plugin authors

## 1. Plugin Use Case

**Primary scenario**: Navigating to a pre-built State object without rebuilding it.

### Why This Method Exists for Plugins

When a browser fires a `popstate` event, the plugin has a complete State from `history.state`. It needs to:

1. Trigger the navigation transition (guards, middleware)
2. Update router state
3. Emit success/error events

**Why `navigate()` doesn't work**: It takes a route name and params, then builds a new State internally. The plugin already has the State and needs to use it directly — including its `meta.id` for history tracking.

### Real Usage: browser-plugin

```typescript
// packages/browser-plugin/src/plugin.ts:356-379
function onPopState(evt: PopStateEvent) {
  const routerState = router.getState();

  // State reconstructed from history.state (with original meta.id)
  const state = createStateFromEvent(evt, router, browser, options, source);

  if (shouldSkipTransition(state, routerState, router)) {
    return;
  }

  isTransitioning = true;

  // Navigate using pre-built State
  router.navigateToState(
    state!,
    routerState,
    transitionOptions,
    (err, toState) => {
      isTransitioning = false;
      handleTransitionResult(err, toState, routerState, isNewState, router, browser, options);
      processDeferredEvent();
    },
    true, // emitSuccess = true
  );
}
```

### Key Insight: emitSuccess Parameter

The `emitSuccess` parameter controls whether `TRANSITION_SUCCESS` event is emitted:

- `true`: Emit event (for browser-plugin popstate handling)
- `false`: Skip event (caller will emit manually with custom options)

Public `navigate()` always calls with `emitSuccess = true`.

### When to Use

| Scenario | Use navigateToState? |
| --- | --- |
| Popstate with State from history | Yes |
| SSR hydration with pre-built State | Yes |
| Restoring state from storage | Yes |
| User navigates via UI | No — use `navigate()` |
| Need to build State first | No — use `navigate()` or `buildState()` + `navigateToState()` |

## 2. Signature

```typescript
router.navigateToState(
  toState: State,
  fromState: State | undefined,
  opts: NavigationOptions,
  callback: DoneFn,
  emitSuccess: boolean
): void
```

### Parameters

| Parameter | Type | Purpose |
| --- | --- | --- |
| `toState` | `State` | Target state to navigate to |
| `fromState` | `State \| undefined` | Current state (or `undefined` if first navigation) |
| `opts` | `NavigationOptions` | Navigation options (`replace`, `reload`, etc.) |
| `callback` | `DoneFn` | Called when navigation completes (success or error) |
| `emitSuccess` | `boolean` | Whether to emit `TRANSITION_SUCCESS` event |

### NavigationOptions

```typescript
interface NavigationOptions {
  replace?: boolean;    // Replace history entry instead of push
  reload?: boolean;     // Force reload even if same state
  skipTransition?: boolean;  // Skip guards and middleware
  source?: string;      // Navigation source identifier
  forceDeactivate?: boolean; // Skip canDeactivate guards
  // ...custom options passed to plugins via event
}
```

### Callback Signature

```typescript
type DoneFn = (err?: RouterError, state?: State) => void;
```

- On success: `callback(undefined, toState)`
- On error: `callback(error, undefined)` or `callback(error, toState)` for some errors

## 3. Key Behaviors

### Transition Pipeline

Navigation goes through the full pipeline:

1. Emit `TRANSITION_START` to plugins
2. Run `canDeactivate` guards (unless `forceDeactivate: true`)
3. Run `canActivate` guards
4. Run middleware chain
5. Set new state
6. Emit `TRANSITION_SUCCESS` (if `emitSuccess = true`)
7. Call `callback(undefined, toState)`

### Error Handling

On any error:

1. Emit `TRANSITION_ERROR` to plugins
2. Call `callback(error, toState)`

### Options Passed to Events

The `opts` object is passed to `TRANSITION_SUCCESS` event:

```typescript
router.navigateToState(state, fromState, { replace: true, source: "popstate" }, callback, true);
// TRANSITION_SUCCESS event receives opts: { replace: true, source: "popstate" }
```

This allows other plugins to react to navigation options.

## 4. Plugin Implementation Example

```typescript
// Plugin that restores state from external storage
export function stateRestorePlugin(router: Router): Plugin {
  return {
    onStart() {
      const stored = externalStorage.load();

      if (stored) {
        // Reconstruct State from storage
        const state = router.makeState(
          stored.name,
          stored.params,
          stored.path,
          stored.meta,
          stored.meta?.id,
        );

        // Navigate to restored state
        router.navigateToState(
          state,
          undefined, // No fromState on initial restore
          { replace: true, source: "restore" },
          (err) => {
            if (err) {
              console.error("Failed to restore state:", err);
              router.navigateToDefault();
            }
          },
          true, // Emit success event
        );
      }
    },
  };
}
```

```typescript
// Plugin that handles external navigation events
export function externalNavigationPlugin(router: Router): Plugin {
  function handleExternalNavigation(event: CustomEvent) {
    const { name, params } = event.detail;

    // Build and validate state
    const treeState = router.buildState(name, params);
    if (!treeState) {
      console.error("Unknown route:", name);
      return;
    }

    // Create full State
    const state = router.makeState(
      treeState.name,
      treeState.params,
      router.buildPath(treeState.name, treeState.params),
      {
        params: treeState.meta,
        options: {},
        redirected: false,
        source: "external",
      },
    );

    // Navigate
    router.navigateToState(
      state,
      router.getState(),
      { source: "external" },
      (err) => {
        if (err) {
          event.detail.onError?.(err);
        } else {
          event.detail.onSuccess?.();
        }
      },
      true,
    );
  }

  return {
    onStart() {
      window.addEventListener("router-navigate", handleExternalNavigation);
    },
    teardown() {
      window.removeEventListener("router-navigate", handleExternalNavigation);
    },
  };
}
```

## 5. Validation and Errors

| Condition | Error |
| --- | --- |
| `toState` not valid State | `TypeError: [router.navigateToState] toState must be a valid State object` |
| `fromState` invalid (not State or undefined) | `TypeError: [router.navigateToState] fromState must be State or undefined` |
| `opts` not plain object | `TypeError: [router.navigateToState] opts must be a plain object` |
| `emitSuccess` not boolean | `TypeError: [router.navigateToState] emitSuccess must be a boolean` |

### Transition Errors (via callback)

| Code | When |
| --- | --- |
| `CANNOT_ACTIVATE` | Guard blocked activation |
| `CANNOT_DEACTIVATE` | Guard blocked deactivation |
| `TRANSITION_CANCELLED` | Another navigation started |
| `TRANSITION_ERR` | Middleware or guard threw |

## 6. Related Methods

| Method | When to Use |
| --- | --- |
| `navigate()` | User-initiated navigation (builds State internally) |
| `navigateToDefault()` | Navigate to default route |
| `cancel()` | Cancel current navigation |
| `getState()` | Get current state for `fromState` parameter |

## 7. Comparison: navigate vs navigateToState

| Aspect | `navigate()` | `navigateToState()` |
| --- | --- | --- |
| Input | Route name + params | Pre-built State |
| State building | Automatic | Manual (you provide) |
| Forwarding | Resolved | Already resolved in State |
| `emitSuccess` | Always `true` | Configurable |
| Typical caller | Application code | Plugins |

**Use `navigate()` when:** You have route name and params, want automatic state building.

**Use `navigateToState()` when:** You already have a State object (from history, storage, etc.).

## 8. Important Notes

### State Must Be Valid

The `toState` must be a properly structured State object:

```typescript
// Minimum required structure
{
  name: string;
  params: object;
  path: string;
  meta?: {
    id: number;
    params: object;
    options: object;
    redirected: boolean;
    source?: string;
  };
}
```

Use `makeState()` to create valid States.

### fromState Should Match Current State

For proper transition handling, `fromState` should typically be `router.getState()`:

```typescript
router.navigateToState(
  newState,
  router.getState(), // Current state
  { replace: true },
  callback,
  true,
);
```

---

## Migration from router5

### New Method

This method provides explicit control over state navigation that was previously achieved through internal router5 APIs. It's designed specifically for plugin authors who need to:

1. Navigate with pre-built States
2. Control whether success events are emitted
3. Handle external state sources (history, storage, etc.)

### Comparison with router5 Internals

| Aspect | router5 (internal) | Real Router (`navigateToState`) |
| --- | --- | --- |
| Validation | Minimal | Full type checking |
| Event control | Limited | `emitSuccess` parameter |
| TypeScript | No | Full typing |
