# getPluginApi().navigateToState

## 1. Overview

- **What it does**: Navigates the router to a pre-built `State` object, running the full transition pipeline (guards, events, state update)
- **When to use**:
  - Popstate handling with a `State` object restored from `history.state`
  - SSR hydration with a pre-built `State`
  - Restoring state from external storage (session, localStorage, etc.)
  - Any plugin scenario where the `State` is already constructed and should not be rebuilt
- **Who should use it**: Plugin authors. Application code should use [`navigate()`](./navigate) instead

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.navigateToState(
  toState: State,
  fromState: State | undefined,
  opts: NavigationOptions,
): Promise<State>
```

### Parameters

| Parameter   | Type                 | Required | Description                                               |
| ----------- | -------------------- | -------- | --------------------------------------------------------- |
| `toState`   | `State`              | Yes      | Target state to navigate to (must have `name` and `path`) |
| `fromState` | `State \| undefined` | Yes      | Current state, or `undefined` for initial navigation      |
| `opts`      | `NavigationOptions`  | Yes      | Navigation options (can be `{}`)                          |

### NavigationOptions

| Option            | Type          | Default     | Description                              |
| ----------------- | ------------- | ----------- | ---------------------------------------- |
| `replace`         | `boolean`     | `false`     | Replace history entry instead of pushing |
| `reload`          | `boolean`     | `false`     | Force reload even if states are equal    |
| `force`           | `boolean`     | `false`     | Bypass same-state equality check         |
| `forceDeactivate` | `boolean`     | `false`     | Skip `canDeactivate` guards              |
| `signal`          | `AbortSignal` | `undefined` | Abort signal for external cancellation   |

See [NavigationOptions](./NavigationOptions) for full reference.

## 3. Return Value

- **On success**: `Promise` resolves with the final `State` after navigation
- **On error**: `Promise` rejects with `RouterError`

## 4. Side Effects

- Updates `router.getState()` and `router.getPreviousState()`
- Emits `TRANSITION_START` and `TRANSITION_SUCCESS` events (or `TRANSITION_ERROR` on failure)
- Runs `canDeactivate` and `canActivate` guards (unless bypassed via options)

## 5. Possible Errors

### Synchronous Errors (thrown immediately)

| Error                             | Condition                                                        |
| --------------------------------- | ---------------------------------------------------------------- |
| `RouterError` (`ROUTER_DISPOSED`) | Router has been disposed via `dispose()`                         |
| `TypeError`                       | `toState` is not a valid State object (missing `name` or `path`) |
| `TypeError`                       | `fromState` is neither a valid State object nor `undefined`      |
| `TypeError`                       | `opts` is not a plain object (e.g. `null`, `string`, `number`)   |

The `ROUTER_DISPOSED` check runs synchronously before the async body, so it throws (not rejects):

```typescript
router.dispose();
const api = getPluginApi(router);

// Throws synchronously --- not a rejected Promise
try {
  void api.navigateToState(state, undefined, {});
} catch (err) {
  // RouterError with code ROUTER_DISPOSED
}
```

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, `TypeError` validation is skipped.

### Async Errors (Promise rejection)

| Code                   | When                                                 |
| ---------------------- | ---------------------------------------------------- |
| `CANNOT_ACTIVATE`      | A `canActivate` guard returned `false`               |
| `CANNOT_DEACTIVATE`    | A `canDeactivate` guard returned `false`             |
| `TRANSITION_CANCELLED` | Another navigation started before this one completed |
| `TRANSITION_ERR`       | A guard threw an error                               |

## 6. Related Methods

| Method                                         | Difference                                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| [navigate](./navigate)                         | Takes route name + params, builds State internally. For application code            |
| [navigateToDefault](./navigateToDefault)       | Navigates to the configured default route                                           |
| [makeState](./makeState)                       | Creates a `State` object for use with `navigateToState`                             |
| [buildState](./buildState)                     | Returns route info (name, params, segment metadata) without creating a full `State` |
| [buildNavigationState](./buildNavigationState) | Builds a complete frozen `State` without triggering navigation                      |

## 7. Behavior

### Transition Pipeline

`navigateToState` runs the full transition pipeline:

```
pluginApi.navigateToState(toState, fromState, opts)
       |
   FSM send(NAVIGATE) --> emitTransitionStart()
       |
   AbortController setup (internal controller, link external opts.signal)
       |
   canDeactivate guards (innermost first, signal as 3rd param)
       |
   canActivate guards (outermost first, signal as 3rd param)
       |
   setState() + FSM send(COMPLETE) --> emitTransitionSuccess()
       |
   Promise resolves with final State
```

On error at any step: FSM send(`FAIL`) --> `emitTransitionError()` --> Promise rejects with `RouterError`.

### Options Passed to Events

The `opts` object is available to plugins via the `TRANSITION_SUCCESS` event:

```typescript
await pluginApi.navigateToState(state, fromState, {
  replace: true,
  source: "popstate",
});
// TRANSITION_SUCCESS event receives opts: { replace: true, source: "popstate" }
```

### fromState Should Match Current State

For correct transition handling (guard execution order, segment diff), `fromState` should be the current router state:

```typescript
const fromState = router.getState(); // Current state
await pluginApi.navigateToState(newState, fromState, {});
```

Pass `undefined` for the initial navigation (no previous state).

### State Must Be Valid

The `toState` must have at least `name` (string) and `path` (string). Use [`makeState()`](./makeState) to create valid State objects:

```typescript
const api = getPluginApi(router);
const state = api.makeState("users", {}, "/users");
await api.navigateToState(state, router.getState(), {});
```

## 8. Plugin Usage Example

```typescript
// Browser plugin handling popstate
import { getPluginApi } from "@real-router/core/api";

import type { PluginFactory } from "@real-router/core";

const browserPlugin: PluginFactory = (router) => {
  const pluginApi = getPluginApi(router);

  async function onPopState(evt: PopStateEvent) {
    const fromState = router.getState();
    const toState = buildStateFromHistoryEvent(evt, pluginApi);

    try {
      await pluginApi.navigateToState(toState, fromState, {
        replace: true,
        source: "popstate",
      });
    } catch (err) {
      handleNavigationError(err);
    }
  }

  return {
    onStart() {
      window.addEventListener("popstate", onPopState);
    },
    teardown() {
      window.removeEventListener("popstate", onPopState);
    },
  };
};
```

### When to Use

| Scenario                           | Use `navigateToState`?                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Popstate with State from history   | Yes                                                                                                          |
| SSR hydration with pre-built State | Yes                                                                                                          |
| Restoring state from storage       | Yes                                                                                                          |
| User navigates via UI              | No -- use [`navigate()`](./navigate)                                                                         |
| Need to build State first          | Use [`makeState()`](./makeState) or [`buildNavigationState()`](./buildNavigationState) + `navigateToState()` |

### navigate vs navigateToState

| Aspect         | `navigate()`           | `navigateToState()`                         |
| -------------- | ---------------------- | ------------------------------------------- |
| Access         | `router.navigate(...)` | `getPluginApi(router).navigateToState(...)` |
| Input          | Route name + params    | Pre-built `State`                           |
| State building | Automatic (internal)   | Manual (caller provides)                    |
| Forwarding     | Resolved automatically | Already resolved in the provided State      |
| Typical caller | Application code       | Plugins                                     |
| Return type    | `Promise<State>`       | `Promise<State>`                            |

## 9. Migration

The method moved from the router instance to the plugin API:

```typescript
// Before (removed)
router.navigateToState(toState, fromState, opts);

// After
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
pluginApi.navigateToState(toState, fromState, opts);
```

The signature and behavior are unchanged. Only the access path changed.

## See Also

- [NavigationOptions](./NavigationOptions) -- Navigation options reference
- [State](./State) -- State object structure
- [error-codes](./error-codes) -- Router error codes
- [browser-plugin](./browser-plugin) -- Primary consumer of this method
