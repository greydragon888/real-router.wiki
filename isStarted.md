# router.isStarted

## 1. Overview

- **What it does**: Checks if the router is started. Returns `true` only after successful completion of `start()` and until `stop()` is called.
- **When to use**:
  - To check if the router is ready for navigation
  - For conditional logic based on router state
  - In guards and middleware to understand current state
  - For debugging and logging

## 2. Signature

```typescript
router.isStarted(): boolean
```

### Usage Examples

```typescript
// Check before navigation
if (router.isStarted()) {
  router.navigate("users");
}

// Conditional logic
function initApp() {
  if (!router.isStarted()) {
    router.start("/");
  }
}

// In tests
beforeEach(() => {
  if (router.isStarted()) {
    router.stop();
  }
});
```

## 3. Parameters

The method takes no parameters.

## 4. Return Value

- **Type**: `boolean`
- **`true`**: Router is successfully started and ready for navigation
- **`false`**: Router is not started (not yet started, stopped, or `start()` failed)
- **Special cases**:
  - Returns `false` during `start()` execution (two-phase start)
  - Returns `false` inside middleware during first start
  - Returns `true` inside `ROUTER_START` handler

## 5. Side Effects

The method is a pure function and has no side effects. It only reads the router's internal state.

## 6. Possible Errors

The method does not throw exceptions and does not return errors. It always returns a `boolean`.

## 7. Related Methods

| Method       | When to use                                        |
| ------------ | -------------------------------------------------- |
| `start()`    | To start the router                                |
| `stop()`     | To stop the router                                 |
| `isActive()` | To check if router is active (started or starting) |
| `getState()` | Returns state only if `isStarted() === true`       |
| `navigate()` | Works only if `isStarted() === true`               |

## 8. Behavior

### Main Scenarios

- **Before `start()`**: Returns `false`
- **After successful `start()`**: Returns `true`
- **After `stop()`**: Returns `false`
- **On `start()` error**: Returns `false` (two-phase start)
- **On repeated `start()`**: Remains `true`, callback receives `ROUTER_ALREADY_STARTED`

### Two-phase Start

```
start() called
       ↓
isStarted() === false  ← middleware executes here
       ↓
transition succeeds
       ↓
isStarted() === true   ← ROUTER_START event
       ↓
callback called
```

Important: `isStarted()` returns `true` only after successful transition completion, not immediately after `start()` is called.

### Consistency with State

| isStarted() | getState()  | Meaning                   |
| ----------- | ----------- | ------------------------- |
| `false`     | `undefined` | Router not started        |
| `true`      | `{...}`     | Router started, has state |

### Events and isStarted()

| Event                | isStarted() inside handler |
| -------------------- | -------------------------- |
| `TRANSITION_START`   | `true` (after first start) |
| `ROUTER_START`       | `true`                     |
| `TRANSITION_SUCCESS` | `true`                     |
| `ROUTER_STOP`        | `false`                    |

### Edge Cases

- **Multiple calls**: Safe to call any number of times
- **Concurrent calls**: Returns consistent value
- **Multiple router instances**: Each router tracks its state independently
- **After corrupted state**: Does not throw exceptions
- **During navigation**: Remains `true` regardless of navigation success/failure

### Middleware and isStarted()

During first start:

```typescript
router.useMiddleware(() => (toState, fromState, done) => {
  console.log(router.isStarted()); // false — router not yet started
  done();
});

router.start("/home");
console.log(router.isStarted()); // true — after successful start
```

During subsequent navigation:

```typescript
router.start("/home");
router.useMiddleware(() => (toState, fromState, done) => {
  console.log(router.isStarted()); // true — router already started
  done();
});
router.navigate("users");
```

### Guarantees

- Always returns `boolean`
- Never throws exceptions
- Consistent with `getState()` (if `isStarted()` is `false`, then `getState()` is `undefined`)
- Isolated between router instances
- Safe for multiple calls

### Lifecycle

```
router created
       ↓
   isStarted() === false
       ↓
   start() called
       ↓
   isStarted() === false (during transition)
       ↓
   transition succeeds
       ↓
   isStarted() === true
       ↓
   navigate() called
       ↓
   isStarted() === true (remains true)
       ↓
   stop() called
       ↓
   isStarted() === false
```

---

## Migration from router5

### Version Comparison

|                     | router5 (master)                   | Real Router (current)                   |
| ------------------- | ---------------------------------- | --------------------------------------- |
| **Implementation**  | `() => started`                    | `() => !!router[STARTED]`               |
| **Two-phase start** | `true` immediately after `start()` | `true` only after successful transition |
| **Storage**         | Local variable `started`           | Symbol property `router[STARTED]`       |

### Breaking Changes

#### Two-phase Start Changes When `true` is Returned

**router5 (old):**

```typescript
router.start("/users");
console.log(router.isStarted()); // true (immediately!)
console.log(router.getState()); // undefined (not yet set!)
```

**Real Router (new):**

```typescript
router.start("/users");
// Synchronous check during async transition
console.log(router.isStarted()); // false (until transition completes)

router.start("/users", (err, state) => {
  console.log(router.isStarted()); // true (after success)
});
```

**Impact:** Code checking `isStarted()` immediately after synchronous `start()` will get `false` instead of `true`. In practice this is a rare pattern — most applications use callbacks or events.

#### On `start()` Error Returns `false`

**router5 (old):**

```typescript
router.useMiddleware(() => () => false);
router.start("/users");
console.log(router.isStarted()); // true (even on error!)
```

**Real Router (new):**

```typescript
router.useMiddleware(() => () => false);
router.start("/users", (err) => {
  console.log(err.code); // 'TRANSITION_ERR'
});
console.log(router.isStarted()); // false (router not started)
```

**Impact:** More correct behavior. Code expecting `isStarted() === true` on failed start should handle errors.

### Migration Checklist

- [ ] Replace synchronous `isStarted()` check after `start()` with callback or events
- [ ] Add error handling if code expected `isStarted()=true` on failed start

### Migration Example

```typescript
// Old code (unreliable)
router.start("/users");
if (router.isStarted()) {
  doSomething(router.getState()); // getState() could be undefined!
}

// New code
router.start("/users", (err, state) => {
  if (!err) {
    doSomething(state);
  }
});
```
