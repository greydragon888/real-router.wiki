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
if (router.isActive()) {
  router.stop();
}

// Stop and restart
router.stop();
await router.start("/new-route");

// Cleanup on unmount (React)
useEffect(() => {
  void router.start("/");

  return () => {
    router.stop();
  };
}, []);

// Restart router
router.stop();
await router.start("/new-path");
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
  - `isActive()` becomes `false`
  - `getState()` returns `undefined`
- **Event triggers**:
  - `ROUTER_STOP` — emitted only if router was started
- **Transition cancellation**: All active asynchronous transitions are cancelled with `TRANSITION_CANCELLED` error. The internal `AbortController` for the current navigation is aborted, which also cancels any `fetch()` or other abortable operations using the signal in guards
- **Configuration preservation**: Options, routes and plugins are preserved for next `start()`

## 6. Possible Errors

The method does not throw exceptions and does not return errors. It is always safe to call.

## 7. Related Methods

| Method       | When to use                                        |
| ------------ | -------------------------------------------------- |
| `start()`    | To start the router after stopping                 |
| `dispose()`  | To permanently terminate (cannot restart)           |
| `isActive()` | To check if router is active (started or starting) |
| `getState()` | Returns `undefined` after stopping                 |
| `navigate()` | Returns `ROUTER_NOT_STARTED` after stopping        |

## 8. Behavior

### Main Scenarios

- **Stopping a started router**: `isActive()` becomes `false`, state is cleared
- **Calling on non-started router**: Safe, nothing happens
- **Multiple calls**: `ROUTER_STOP` event is emitted only once per start/stop cycle
- **Method chaining**: Returns router instance for call chaining

### Event Order

1. `isActive()` is set to `false` (cancels in-flight transitions)
2. State is cleared
3. `ROUTER_STOP` event is emitted

### Configuration Preservation

After `stop()` the following are preserved:

- Options (`defaultRoute`, `allowNotFound`, `trailingSlash`, etc.)
- Registered routes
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

### Plugins

- **Not triggered on stop**: Plugins are not called
- **Preserved for next start**: On subsequent `start()` plugins work

### Guarantees

- Method is always safe to call
- `ROUTER_STOP` event is emitted at most once per cycle
- State inside `ROUTER_STOP` handler is already cleared
- Router configuration is preserved
- Multiple calls are idempotent

### Lifecycle

```
router.isActive() === true
router.getState() === { name: 'home', ... }
       ↓
   stop() called
       ↓
   isActive() = false (cancels in-flight transitions)
       ↓
   state cleared
       ↓
   ROUTER_STOP event
       ↓
router.isActive() === false
router.getState() === undefined
```

---

## Migration from router5

### Version Comparison

|              | router5 (master)                     | Real Router (current)                                     |
| ------------ | ------------------------------------ | --------------------------------------------------------- |
| **Order**    | `setState` → `started=false` → event | Cancel transition → `setState` → FSM `STOP` event         |
| **isActive** | Not available                        | FSM-driven: `isActive()` reflects FSM state               |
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
// Conceptual flow (FSM-driven):
// 1. Cancel in-flight transition if any (FSM CANCEL event)
// 2. Clear state via setState(undefined)
// 3. FSM STOP event → emitRouterStop()
```

**Impact:** Minimal. Operation order changed for correct in-flight transition cancellation, but result for user is identical. All state management is now FSM-driven (no boolean flags).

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

## dispose

### Overview

- **What it does**: Permanently destroys the router, clearing all state, routes, plugins, and event listeners. Unlike `stop()`, the router cannot be restarted after `dispose()` — all methods throw `ROUTER_DISPOSED` error.
- **When to use**:
  - When completely shutting down the application
  - In cleanup handlers for long-lived applications
  - When switching to a completely different router instance
  - In testing to ensure complete isolation between test suites

### Signature

```typescript
router.dispose(): void
```

### Usage Examples

```typescript
// Basic dispose
router.dispose();

// Dispose on application shutdown
window.addEventListener('beforeunload', () => {
  router.dispose();
});

// Dispose in cleanup (React)
useEffect(() => {
  void router.start("/");

  return () => {
    router.dispose(); // Permanent cleanup
  };
}, []);

// After dispose, all methods throw
router.dispose();
router.navigate("home"); // Throws RouterError(ROUTER_DISPOSED)
```

### Parameters

The method takes no parameters.

### Return Value

- **Type**: `void`
- **Successful result**: Router is permanently destroyed
- **Special cases**:
  - Safe to call on a non-started router — nothing happens
  - Safe for multiple calls — idempotent (second call is a no-op)
  - Always succeeds, never throws

### Side Effects

- **State changes**:
  - All state is cleared
  - `getState()` returns `undefined`
  - `isActive()` returns `false`
- **Event triggers**:
  - `ROUTER_STOP` — emitted only if router was started (before disposal)
  - `ROUTER_DISPOSE` — emitted after all cleanup
- **Cleanup order**:
  1. Abort any in-flight navigation
  2. Cancel active transitions
  3. Stop router if running (emit `ROUTER_STOP`)
  4. Emit `ROUTER_DISPOSE` event
  5. Clear all event listeners
  6. Dispose all plugins
  7. Clear all routes
  8. Clear all guards
  9. Reset state
  10. Clear dependencies
- **Configuration destruction**: Options, routes, plugins, and event listeners are all permanently removed

### Possible Errors

The method does not throw exceptions. It is always safe to call.

### Related Methods

| Method       | When to use                                        |
| ------------ | -------------------------------------------------- |
| `stop()`     | To temporarily stop the router (can restart)      |
| `start()`    | To start the router (not available after dispose) |
| `isActive()` | To check if router is active (false after dispose) |

### Behavior

#### Main Scenarios

- **Disposing a started router**: Stops router, clears all state and configuration
- **Calling on non-started router**: Safe, nothing happens
- **Multiple calls**: Idempotent — second call is a no-op
- **After dispose**: All mutating methods throw `ROUTER_DISPOSED` error

#### Difference from stop()

| Aspect                | `stop()`                      | `dispose()`                    |
| --------------------- | ----------------------------- | ------------------------------ |
| **Reversible**        | Yes — can call `start()` again | No — permanent termination     |
| **Configuration**     | Preserved                     | Destroyed                      |
| **Routes**            | Preserved                     | Cleared                        |
| **Plugins**           | Preserved                     | Disposed                       |
| **Event listeners**   | Preserved                     | Cleared                        |
| **Dependencies**      | Preserved                     | Cleared                        |
| **After call**        | Can navigate (returns error)  | All methods throw              |
| **Use case**          | Temporary pause               | Complete shutdown              |

#### Idempotency

```typescript
router.dispose();
router.dispose(); // Safe — no-op, no error
```

#### Guarantees

- Method is always safe to call
- `ROUTER_DISPOSE` event is emitted exactly once per router instance
- All cleanup happens synchronously
- Multiple calls are idempotent
- After dispose, the router instance is unusable
