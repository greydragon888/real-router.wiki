# invokeEventListeners

## 1. Overview

- **What it does**: Central event dispatcher for the router. Calls all registered listeners for a specified event, passing them corresponding parameters. Provides error isolation, recursion protection, and parameter validation.
- **When to use**:
  - Used internally by router core for emitting lifecycle events
  - `TRANSITION_START`, `TRANSITION_SUCCESS`, `TRANSITION_ERROR`, `TRANSITION_CANCEL`
  - `ROUTER_START`, `ROUTER_STOP`
- **API Status**: `@internal` — intended for internal use only

## 2. Signature

```typescript
invokeEventListeners(
  eventName: EventName,
  toState?: State,
  fromState?: State,
  arg?: RouterError | NavigationOptions
): void
```

### Event Types and Their Parameters

| Event                | toState  | fromState | arg                          |
| -------------------- | -------- | --------- | ---------------------------- |
| `ROUTER_START`       | —        | —         | —                            |
| `ROUTER_STOP`        | —        | —         | —                            |
| `TRANSITION_START`   | required | optional  | —                            |
| `TRANSITION_CANCEL`  | required | optional  | —                            |
| `TRANSITION_SUCCESS` | required | optional  | NavigationOptions (required) |
| `TRANSITION_ERROR`   | optional | optional  | RouterError (required)       |

### Usage Examples

```typescript
// ROUTER_START/STOP — no parameters
router.invokeEventListeners(events.ROUTER_START);
router.invokeEventListeners(events.ROUTER_STOP);

// TRANSITION_START — with states
router.invokeEventListeners(
  events.TRANSITION_START,
  { name: "users", params: {}, path: "/users" },
  { name: "home", params: {}, path: "/home" },
);

// TRANSITION_SUCCESS — with navigation options
router.invokeEventListeners(events.TRANSITION_SUCCESS, toState, fromState, {
  replace: true,
});

// TRANSITION_ERROR — with error object
router.invokeEventListeners(
  events.TRANSITION_ERROR,
  toState,
  fromState,
  new RouterError("CANNOT_ACTIVATE", { message: "Access denied" }),
);
```

## 3. Parameters

### `eventName` (required)

- **Purpose**: Event type to dispatch
- **Allowed values**: `ROUTER_START`, `ROUTER_STOP`, `TRANSITION_START`, `TRANSITION_SUCCESS`, `TRANSITION_ERROR`, `TRANSITION_CANCEL`
- **Error behavior**: `Error` on invalid event name

### `toState` (optional)

- **Purpose**: Target state of transition
- **Allowed values**: `State` object with `name`, `params`, `path` fields
- **Validation**: Checked via `isState()` for `TRANSITION_*` events
- **Error behavior**: `TypeError` on invalid object

### `fromState` (optional)

- **Purpose**: Source state of transition
- **Allowed values**: `State` or `undefined`
- **Validation**: If provided, checked via `isState()`
- **Error behavior**: `TypeError` on invalid object

### `arg` (optional)

- **Purpose**: Additional argument — error or options
- **For `TRANSITION_SUCCESS`**: `NavigationOptions` — required
- **For `TRANSITION_ERROR`**: `RouterError` — required
- **Error behavior**: `TypeError` on wrong type

## 4. Return Value

- **Type**: `void`
- Method returns no value

## 5. Side Effects

- **Listener invocation**: All registered listeners for event are called synchronously
- **Error logging**: On listener error — `console.error`, but execution continues
- **Depth counter change**: Incremented on entry, decremented on exit (recursion protection)

## 6. Possible Errors

| Condition                              | Error Type  | Message                                   |
| -------------------------------------- | ----------- | ----------------------------------------- |
| Invalid event name                     | `Error`     | `Invalid event name: {eventName}`         |
| Recursion depth exceeded (>5)          | `Error`     | `Maximum recursion depth (5) exceeded...` |
| `toState` missing (when required)      | `TypeError` | `toState is required for event...`        |
| `toState` invalid                      | `TypeError` | `toState is invalid for event...`         |
| `fromState` invalid                    | `TypeError` | `fromState is invalid for event...`       |
| `error` missing (TRANSITION_ERROR)     | `TypeError` | `error is required for event...`          |
| `error` not RouterError                | `TypeError` | `error must be a RouterError instance...` |
| `options` missing (TRANSITION_SUCCESS) | `TypeError` | `options is required for event...`        |
| `options` is RouterError               | `TypeError` | `options cannot be a RouterError...`      |
| `options` invalid                      | `TypeError` | `options is invalid for event...`         |
| Circular reference in params           | `TypeError` | (via `isState()` validation)              |

## 7. Related Methods

| Method                  | When to use                                     |
| ----------------------- | ----------------------------------------------- |
| `addEventListener()`    | For subscribing to events                       |
| `removeEventListener()` | For unsubscribing from events                   |
| `subscribe()`           | Simplified subscription to `TRANSITION_SUCCESS` |

## 8. Behavior

### Main Scenarios

- **Call order**: Listeners are called in registration order
- **Error isolation**: Error in one listener doesn't interrupt calling others
- **Empty list**: If no listeners — method completes instantly
- **List cloning**: Listener list is cloned before iteration (modification protection)

### Recursion Protection

- **MAX_EVENT_DEPTH = 5**: Maximum depth of nested calls for one event type
- **Independent counters**: Each event type has its own depth counter
- **Reset in finally**: Counter resets even on error

```typescript
// Allowed — 5 levels of nesting
router.addEventListener(events.TRANSITION_START, () => {
  router.invokeEventListeners(events.TRANSITION_START, toState); // depth 2
});

// Exceeded — error on 6th level
```

### State Immutability

- **Pre-frozen states**: Method expects already frozen states (from `makeState()`)
- **Direct passing**: States are passed to listeners without cloning
- **Frozen validation**: Listeners receive `Object.isFrozen(state) === true`

### Prototype Pollution Validation

Method is protected from prototype pollution attacks:

- `constructor`, `__proto__`, `hasOwnProperty`, `toString`, `valueOf` — rejected as event names

### Edge Cases

- **Null prototype State**: Accepted (`Object.create(null)` with correct fields)
- **Proxy as State**: Accepted (passes `isState()` validation)
- **Already frozen State**: Accepted without additional freezing
- **RouterError subclass**: Accepted in `TRANSITION_ERROR`
- **Circular references in params**: Rejected (`isState()` validation)

### List Modification During Iteration

```typescript
// Safe — list is cloned
router.addEventListener(events.TRANSITION_START, () => {
  // Adding new listener doesn't affect current iteration
  router.addEventListener(events.TRANSITION_START, newListener);
});

// Safe — removing listener during iteration
router.addEventListener(events.TRANSITION_START, function selfRemove() {
  router.removeEventListener(events.TRANSITION_START, selfRemove);
});
```

### Guarantees

- Listeners are called synchronously in registration order
- Error in listener doesn't interrupt calling others
- Depth counter always decrements correctly (finally block)
- States are passed by reference (no cloning)
- Validation happens BEFORE calling listeners

---

## Migration from router5

### Version Comparison

|                          | Master                         | Current                           |
| ------------------------ | ------------------------------ | --------------------------------- |
| **Implementation**       | 3 lines, rest params           | ~150 lines, typed parameters      |
| **Storage**              | `callbacks[eventName] \|\| []` | `Set<Function>` for each event    |
| **Validation**           | None                           | Full validation of all parameters |
| **Error isolation**      | None                           | try/catch + console.error         |
| **Recursion protection** | None                           | MAX_EVENT_DEPTH = 5               |
| **Tests**                | None                           | 17 test files                     |

### 1. Breaking Changes

> **Note:** This is an `@internal` method, breaking changes only affect plugins and extensions directly using `invokeEventListeners`.

#### MEDIUM — Strict parameter validation

**Was (master):**

```typescript
// Any arguments accepted without checking
router.invokeEventListeners("FAKE_EVENT", null, "invalid");
// Didn't throw error, just did nothing

router.invokeEventListeners(events.TRANSITION_START);
// Listeners received undefined instead of toState
```

**Now (current):**

```typescript
// Invalid event name
router.invokeEventListeners("FAKE_EVENT"); // Error: Invalid event name

// Missing required parameter
router.invokeEventListeners(events.TRANSITION_START);
// TypeError: toState is required for event "$$start"

// Invalid State
router.invokeEventListeners(events.TRANSITION_START, { name: "test" });
// TypeError: toState is invalid — missing params, path
```

**Impact:** Plugins passing invalid parameters will now get an error. This protects against bugs but requires plugin verification.

#### LOW — Error isolation in listeners

**Was (master):**

```typescript
router.addEventListener(events.TRANSITION_START, () => {
  throw new Error("Boom!");
});
router.addEventListener(events.TRANSITION_START, secondListener);

router.invokeEventListeners(events.TRANSITION_START, toState);
// secondListener was NOT called — error interrupted the loop
```

**Now (current):**

```typescript
router.addEventListener(events.TRANSITION_START, () => {
  throw new Error("Boom!");
});
router.addEventListener(events.TRANSITION_START, secondListener);

router.invokeEventListeners(events.TRANSITION_START, toState);
// console.error: "[real-router] Error in listener..."
// secondListener IS called — error is isolated
```

**Impact:** Reliability improvement. Error in one listener doesn't break the entire router.

#### LOW — Recursion protection

**Was (master):**

```typescript
router.addEventListener(events.TRANSITION_START, function recursive() {
  router.invokeEventListeners(events.TRANSITION_START, toState);
});
// Stack overflow — infinite recursion
```

**Now (current):**

```typescript
router.addEventListener(events.TRANSITION_START, function recursive() {
  router.invokeEventListeners(events.TRANSITION_START, toState);
});
// Stops at depth 5
// Error: Maximum recursion depth (5) exceeded
```

**Impact:** Stack overflow protection. Recursive listeners are now limited.

### 2. Implementation Changes

#### New Functionality

- **Set instead of Array**: O(1) for add/delete instead of O(n)
- **Cloning on iteration**: `[...set]` protects from modification during loop
- **Typed parameters**: Different requirements for different event types
- **Prototype pollution protection**: `Object.hasOwn()` instead of `in` operator
- **Depth tracking**: Independent counters for each event type

### 3. Migration Guide

#### Checklist

- [ ] Check plugins that call `invokeEventListeners` directly
- [ ] Ensure `toState` is passed for `TRANSITION_*` events
- [ ] Ensure `toState` is a valid object `{ name, params, path }`
- [ ] For `TRANSITION_SUCCESS` — pass `NavigationOptions`
- [ ] For `TRANSITION_ERROR` — pass `RouterError` (not plain object)

#### Migration Examples

```typescript
// ❌ Old code
router.invokeEventListeners(events.TRANSITION_ERROR, toState, fromState, {
  code: "CUSTOM_ERROR",
});

// ✅ New code
router.invokeEventListeners(
  events.TRANSITION_ERROR,
  toState,
  fromState,
  new RouterError("CUSTOM_ERROR", { message: "Error description" }),
);
```

```typescript
// ❌ Old code — incomplete State
router.invokeEventListeners(events.TRANSITION_START, { name: "users" });

// ✅ New code — complete State
router.invokeEventListeners(events.TRANSITION_START, {
  name: "users",
  params: {},
  path: "/users",
});
```

### 4. Summary

| Category              | Status                                |
| --------------------- | ------------------------------------- |
| Breaking Changes      | MEDIUM (parameter validation)         |
| New validation        | ✅ Full typing of all parameters      |
| Error isolation       | ✅ try/catch for each listener        |
| Recursion protection  | ✅ MAX_EVENT_DEPTH = 5                |
| Removed functionality | ⚠️ Observable API temporarily removed |
| New tests             | ✅ 17 test files                      |

> **Maximum severity**: MEDIUM
>
> Changes only affect plugins/extensions directly using `invokeEventListeners` (`@internal` method).
> Standard usage via `addEventListener` is not affected. New validation reveals bugs in existing code.
