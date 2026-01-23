# router.stop

## 1. Overview

- **What it does**: Stops the router, clears current state, and cancels all active transitions. After stopping, the router does not process navigation until `start()` is called again.
- **When to use**:
  - When unmounting the application (cleanup)
  - When switching between applications in micro-frontends
  - In testing to reset state between tests
  - When needing to completely restart the router with different configuration

## 2. Signature

```typescript
router.stop(): Router
```

### Usage Examples

```typescript
// Basic stop
router.stop();

// With state check
if (router.isStarted()) {
  router.stop();
}

// Method chaining
router.stop().start("/new-route");

// Cleanup on unmount (React)
useEffect(() => {
  router.start("/");

  return () => {
    router.stop();
  };
}, []);

// Restart with new settings
router.stop();
router.setOption("defaultRoute", "dashboard");
router.start();
```

## 3. Parameters

The method takes no parameters.

## 4. Return Value

- **Type**: `Router` (for method chaining)
- **Successful result**: Router stops, state is cleared
- **Special cases**:
  - Safe to call on a non-started router — nothing happens
  - Safe for multiple calls — `ROUTER_STOP` event is emitted only once
  - Always returns the same router instance

## 5. Side Effects

- **State changes**:
  - `isStarted()` becomes `false`
  - `isActive()` becomes `false`
  - `getState()` returns `undefined`
- **Event triggers**:
  - `ROUTER_STOP` — emitted only if router was started
- **Transition cancellation**: All active asynchronous transitions are cancelled with `TRANSITION_CANCELLED` error
- **Configuration preservation**: Options, routes, middleware and plugins are preserved for next `start()`

## 6. Possible Errors

The method does not throw exceptions and does not return errors. It is always safe to call.

## 7. Related Methods

| Method        | When to use                                        |
| ------------- | -------------------------------------------------- |
| `start()`     | To start the router after stopping                 |
| `isStarted()` | To check if router is started                      |
| `isActive()`  | To check if router is active (started or starting) |
| `getState()`  | Returns `undefined` after stopping                 |
| `navigate()`  | Returns `ROUTER_NOT_STARTED` after stopping        |

## 8. Behavior

### Main Scenarios

- **Stopping a started router**: `isStarted()` becomes `false`, state is cleared
- **Calling on non-started router**: Safe, nothing happens
- **Multiple calls**: `ROUTER_STOP` event is emitted only once per start/stop cycle
- **Method chaining**: Returns router instance for call chaining

### Event Order

1. `isActive()` is set to `false` (cancels in-flight transitions)
2. `isStarted()` is set to `false`
3. State is cleared (`setState(undefined)`)
4. `ROUTER_STOP` event is emitted

### Configuration Preservation

After `stop()` the following are preserved:

- Options (`defaultRoute`, `allowNotFound`, `trailingSlash`, etc.)
- Registered routes
- Middleware
- Plugins
- Event listeners

### Edge Cases

- **Stop during async transition**: Transition is cancelled with `TRANSITION_CANCELLED`
- **Stop after navigation**: Clears all navigation history
- **Stop with UNKNOWN_ROUTE**: Correctly clears state
- **Stop after corrupted state**: Safe, does not throw exceptions

### Protection from Navigation After Stop

After `stop()` all navigation methods return `ROUTER_NOT_STARTED` error:

- `navigate()`
- `navigateToDefault()`

### Middleware and Plugins

- **Not triggered on stop**: Middleware and plugins are not called
- **Preserved for next start**: On subsequent `start()` middleware and plugins work

### Guarantees

- Method is always safe to call
- `ROUTER_STOP` event is emitted at most once per cycle
- State inside `ROUTER_STOP` handler is already cleared
- Router configuration is preserved
- Multiple calls are idempotent

### Lifecycle

```
router.isStarted() === true
router.getState() === { name: 'home', ... }
       ↓
   stop() called
       ↓
   isActive() = false (cancels in-flight transitions)
       ↓
   isStarted() = false
       ↓
   setState(undefined)
       ↓
   ROUTER_STOP event
       ↓
router.isStarted() === false
router.getState() === undefined
```

---

## Migration from router5

### Version Comparison

|              | router5 (master)                     | Real Router (current)                                     |
| ------------ | ------------------------------------ | --------------------------------------------------------- |
| **Order**    | `setState` → `started=false` → event | `isActive=false` → `isStarted=false` → `setState` → event |
| **isActive** | Not available                        | Added for cancelling in-flight transitions                |
| **setState** | `setState(null)`                     | `setState(undefined)`                                     |

### Breaking Changes

#### State Clearing Order Changed

**router5 (old):**

```typescript
router.stop = () => {
  if (started) {
    router.setState(null); // 1. First clearing
    started = false; // 2. Then flag
    router.invokeEventListeners(ROUTER_STOP);
  }
  return router;
};
```

**Real Router (new):**

```typescript
router.stop = () => {
  unsetIsActive(); // 1. First cancel transitions
  if (router.isStarted()) {
    unsetIsStarted(); // 2. Flag
    router.setState(undefined); // 3. Clearing
    router.invokeEventListeners(ROUTER_STOP);
  }
  return router;
};
```

**Impact:** Minimal. Operation order changed for correct in-flight transition cancellation, but result for user is identical.

#### setState(null) → setState(undefined)

**router5 (old):**

```typescript
router.setState(null);
router.getState(); // null
```

**Real Router (new):**

```typescript
router.setState(undefined);
router.getState(); // undefined
```

**Impact:** Code using `router.getState() === null` should use `router.getState() === undefined` or `!router.getState()`.

### Migration Checklist

- [ ] Replace checks `getState() === null` with `getState() === undefined` or `!getState()`

### Migration Example

```typescript
// Old code
if (router.getState() === null) {
  console.log("Router stopped");
}

// New code
if (router.getState() === undefined) {
  console.log("Router stopped");
}

// Or universal
if (!router.getState()) {
  console.log("Router stopped");
}
```
