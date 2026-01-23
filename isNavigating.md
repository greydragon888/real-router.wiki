# router.isNavigating

## 1. Overview

- **What it does**: Checks if the router is currently navigating (transitioning between states). Returns `true` if an async transition is executing (guards, middleware), and `false` otherwise.
- **When to use**:
  - To display a loading indicator during navigation
  - To prevent repeated navigation requests
  - For debugging and logging router state
  - In guards/middleware to understand current router state

## 2. Signature

```typescript
router.isNavigating(): boolean
```

## 3. Parameters

The method takes no parameters.

## 4. Return Value

- **Type**: `boolean`
- **`true`**: Router is in transition — guards, middleware, or other async operations are executing
- **`false`**: Router is in stable state — either not started or waiting for next navigation
- **Special cases**:
  - Returns `false` if router is not started (`isStarted() === false`)
  - Returns `false` immediately after `router.stop()`
  - Returns `true` inside `TRANSITION_START` event handlers

## 5. Side Effects

The method is a pure function and has no side effects. It only reads the router's internal state.

## 6. Possible Errors

The method does not throw exceptions and does not return errors. It always returns a `boolean`.

## 7. Related Methods

| Method               | When to use                                                                        |
| -------------------- | ---------------------------------------------------------------------------------- |
| `isStarted()`        | To check if router is started                                                      |
| `getState()`         | To get current router state                                                        |
| `navigate()`         | To initiate navigation                                                             |
| `cancel()`           | To cancel current navigation                                                       |
| `addEventListener()` | To subscribe to navigation events (`TRANSITION_START`, `TRANSITION_SUCCESS`, etc.) |

## 8. Behavior

### Main Scenarios

- **Before router start**: Returns `false` for newly created router
- **After navigation completes**: Returns `false` after navigation callback is called
- **During async guards**: Returns `true` while guard awaits Promise
- **During async middleware**: Returns `true` while middleware executes
- **After guard rejection**: Returns `false` even if navigation was blocked

### Edge Cases

- **After `router.stop()`**: Immediately returns `false`
- **On navigation cancellation**: If new navigation cancels previous, `isNavigating()` remains `true` until new navigation completes
- **Multiple router instances**: Each router tracks its state independently
- **Synchronous guards**: For instantly executing guards, `isNavigating()` state may be `true` for very short time

### Guarantees

- Returns `true` inside `canActivate` and `canDeactivate` guards
- Returns `true` inside middleware
- Returns `false` inside navigation callback (after completion)
- State is isolated between router instances
- Method is thread-safe and can be called from any context

### State Lifecycle

```
router.isNavigating() === false
       ↓
   navigate() called
       ↓
router.isNavigating() === true  ←─┐
       ↓                          │
 TRANSITION_START event           │
       ↓                          │
 guards execute                   │ (on cancel and new navigation)
       ↓                          │
 middleware executes              │
       ↓                          │
 success/error/cancel ────────────┘
       ↓
router.isNavigating() === false
       ↓
 callback called
       ↓
 TRANSITION_SUCCESS/ERROR/CANCEL event
```

---

## New Method in Real Router

> **New method.** Not available in router5 (master branch).

The `isNavigating()` method was added in the current version to provide the ability to check the router's navigation state.
Previously this information was not available through the public API.

### Why Added

- **UI indicator display**: Allows showing spinners/progress bars during async navigation
- **Race condition prevention**: Allows avoiding repeated `navigate()` calls during active transition
- **Debugging**: Simplifies understanding of current router state in guards and middleware

### How to Use

```typescript
// Show loading indicator
if (router.isNavigating()) {
  showSpinner();
}

// Safe navigation
if (!router.isNavigating()) {
  router.navigate("target");
}
```

### Migration

No migration required — this is a new method without breaking changes.
