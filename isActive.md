# router.isActive

## 1. Overview

- **What it does**: Checks if the router is active. Returns `true` if the router is either started or in the process of starting (async transition not yet completed). Used to protect against concurrent `start()` calls and to cancel transitions on `stop()`.
- **When to use**:
  - To protect against concurrent `start()` calls during async transition
  - To check if current transition can be cancelled
  - In transition to determine `isCancelled()` state
  - To understand if the router is in initialization process

## 2. Signature

```typescript
router.isActive(): boolean
```

### Usage Examples

```typescript
// Check router activity
if (router.isActive()) {
  console.log("Router is active (starting or started)");
}

// Difference between isActive and isStarted
router.start("/users", (err, state) => {
  // After successful start
  console.log(router.isActive()); // true
  console.log(router.isStarted()); // true
});

// During async middleware
router.useMiddleware(() => async (toState, fromState, done) => {
  console.log(router.isActive()); // true — router is active
  console.log(router.isStarted()); // false — not yet started
  await someAsyncOperation();
  done();
});
router.start("/users");

// Protection against concurrent start
if (!router.isActive()) {
  router.start("/");
}
```

## 3. Parameters

The method takes no parameters.

## 4. Return Value

- **Type**: `boolean`
- **`true`**: Router is active — either started (`isStarted() === true`) or in the process of starting
- **`false`**: Router is not active — not started and not starting
- **Special cases**:
  - Returns `true` during async transition in `start()` (when `isStarted()` is still `false`)
  - Returns `false` immediately after `stop()` (even if there was an active transition)

## 5. Side Effects

The method is a pure function and has no side effects. It only reads the router's internal state.

## 6. Possible Errors

The method does not throw exceptions and does not return errors. It always returns a `boolean`.

## 7. Related Methods

| Method           | When to use                                       |
| ---------------- | ------------------------------------------------- |
| `isStarted()`    | To check if start completed successfully          |
| `start()`        | Sets `isActive() === true` at the beginning       |
| `stop()`         | Sets `isActive() === false`                       |
| `isNavigating()` | To check if navigation is in progress after start |

## 8. Behavior

### Main Scenarios

- **Before `start()`**: Returns `false`
- **During async transition in `start()`**: Returns `true` (even when `isStarted() === false`)
- **After successful `start()`**: Returns `true`
- **After `stop()`**: Returns `false` immediately

### Comparison with isStarted()

| State                             | isActive() | isStarted() |
| --------------------------------- | ---------- | ----------- |
| Before `start()`                  | `false`    | `false`     |
| During async `start()` transition | `true`     | `false`     |
| After successful `start()`        | `true`     | `true`      |
| After error in `start()`          | `false`    | `false`     |
| After `stop()`                    | `false`    | `false`     |

### Usage in Transition

```typescript
// In transition module:
const isCancelled = () => cancelled || !router.isActive();
```

`isActive()` is used to determine if transition should be cancelled:

- If `isActive() === false`, transition is considered cancelled
- This happens when `stop()` is called during async transition

### Protection Against Concurrent start() Calls

```typescript
// In start():
if (router.isStarted() || router.isActive()) {
  callback(new RouterError(errorCodes.ROUTER_ALREADY_STARTED));
  return router;
}
```

Checking `isActive()` blocks second `start()` during async transition of first `start()`.

### Edge Cases

- **Concurrent start() calls**: Second `start()` receives `ROUTER_ALREADY_STARTED` if first is still in progress
- **stop() during async start()**: `isActive()` resets, transition is cancelled with `TRANSITION_CANCELLED`
- **After middleware error**: `isActive()` resets to `false`

### Guarantees

- Always returns `boolean`
- `isActive() === true` guarantees router is either started or starting
- `isActive() === false` guarantees router is completely stopped
- Changes atomically together with router state

### Lifecycle

```
router created
       ↓
   isActive() === false
   isStarted() === false
       ↓
   start() called
       ↓
   isActive() === true    ← setIsActive()
   isStarted() === false
       ↓
   async transition (guards, middleware)
       ↓
┌───────────────────────────────────┐
│  Success                          │
│       ↓                           │
│  isActive() === true              │
│  isStarted() === true             │
└───────────────────────────────────┘
┌───────────────────────────────────┐
│  Error                            │
│       ↓                           │
│  isActive() === false  ← unsetIsActive()
│  isStarted() === false            │
└───────────────────────────────────┘
       ↓
   stop() called
       ↓
   isActive() === false   ← unsetIsActive()
   isStarted() === false
```
