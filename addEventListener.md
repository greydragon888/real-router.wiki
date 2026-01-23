# addEventListener

## 1. Overview

- **What it does**: Registers a callback function to listen for router events. Returns an unsubscribe function for managing listener lifecycle. Provides duplicate protection, listener limits, and error isolation.
- **When to use**:
  - For subscribing to router lifecycle events (`ROUTER_START`, `ROUTER_STOP`)
  - For subscribing to transition events (`TRANSITION_START`, `TRANSITION_SUCCESS`, `TRANSITION_ERROR`, `TRANSITION_CANCEL`)
  - In plugins for tracking router state
  - For integration with logging and analytics systems

## 2. Signature

```typescript
addEventListener<E extends EventName>(
  eventName: E,
  cb: Plugin[EventMethodMap[E]]
): Unsubscribe
```

### Event Types and Their Callback Signatures

| Event                | Callback Signature                                                     |
| -------------------- | ---------------------------------------------------------------------- |
| `ROUTER_START`       | `() => void`                                                           |
| `ROUTER_STOP`        | `() => void`                                                           |
| `TRANSITION_START`   | `(toState: State, fromState?: State) => void`                          |
| `TRANSITION_CANCEL`  | `(toState: State, fromState?: State) => void`                          |
| `TRANSITION_SUCCESS` | `(toState: State, fromState?: State, opts: NavigationOptions) => void` |
| `TRANSITION_ERROR`   | `(toState?: State, fromState?: State, error: RouterError) => void`     |

### Usage Examples

```typescript
// Simple subscription to router start
const unsubscribe = router.addEventListener(events.ROUTER_START, () => {
  console.log("Router started");
});

// Subscribe to successful transitions
router.addEventListener(
  events.TRANSITION_SUCCESS,
  (toState, fromState, opts) => {
    analytics.trackPageView(toState.path);
  },
);

// Subscribe with later unsubscription
const unsub = router.addEventListener(events.TRANSITION_START, (toState) => {
  showLoadingIndicator(toState.name);
});

// Later — unsubscribe
unsub();

// One callback for different events (allowed)
const transitionLogger = (toState, fromState) =>
  console.log("Transition:", toState?.name);
router.addEventListener(events.TRANSITION_START, transitionLogger);
router.addEventListener(events.TRANSITION_SUCCESS, transitionLogger);
```

## 3. Parameters

### `eventName` (required)

- **Type**: `EventName`
- **Purpose**: Event type to subscribe to
- **Allowed values**: `ROUTER_START`, `ROUTER_STOP`, `TRANSITION_START`, `TRANSITION_SUCCESS`, `TRANSITION_ERROR`, `TRANSITION_CANCEL`
- **Error behavior**: `Error` on invalid event name

### `cb` (required)

- **Type**: `Plugin[EventMethodMap[E]]` — callback function with signature matching event type
- **Purpose**: Function called when event occurs
- **Error behavior**: `TypeError` if not a function

## 4. Return Value

- **Type**: `Unsubscribe` (`() => void`)
- **Purpose**: Function to unsubscribe from event
- **Behavior**:
  - Call cancels callback registration
  - Safe for multiple calls
  - After unsubscribe, callback stops receiving events

## 5. Side Effects

- **Listener addition**: Callback is added to `Set` for corresponding event
- **Warning at 1000 listeners**: `console.warn` when reaching 1000 listeners on one event
- **Error at 10000 listeners**: `Error` when attempting to add listener beyond limit

## 6. Possible Errors

| Condition                         | Error Type  | Message                                                             |
| --------------------------------- | ----------- | ------------------------------------------------------------------- |
| Invalid event name                | `Error`     | `Invalid event name: {eventName}`                                   |
| Callback is not a function        | `TypeError` | `Expected callback to be a function for event {eventName}`          |
| Duplicate callback for same event | `Error`     | `Listener already exists for event "{eventName}"...`                |
| Listener limit exceeded (>=10000) | `Error`     | `Maximum listener limit (10000) reached for event "{eventName}"...` |

## 7. Related Methods

| Method                   | When to use                                          |
| ------------------------ | ---------------------------------------------------- |
| `removeEventListener()`  | Deprecated unsubscribe method (use unsubscribe)      |
| `subscribe()`            | Simplified subscription to `TRANSITION_SUCCESS` only |
| `invokeEventListeners()` | Internal method for emitting events                  |

## 8. Behavior

### Main Scenarios

- **Registration**: Callback is added and called on event
- **Unsubscribe**: After calling `unsubscribe()`, callback is not called
- **Call order**: Listeners are called in registration order

### Duplicate Protection

```typescript
const cb = vi.fn();

router.addEventListener(events.ROUTER_START, cb);
router.addEventListener(events.ROUTER_START, cb); // Error: Listener already exists

// But one callback can be used for different events
router.addEventListener(events.ROUTER_START, cb);
router.addEventListener(events.ROUTER_STOP, cb); // OK
```

Protection works for:

- Regular functions
- Arrow functions
- Class methods (if reference is the same)

After unsubscribe, callback can be registered again:

```typescript
const unsub = router.addEventListener(events.ROUTER_START, cb);
unsub();
router.addEventListener(events.ROUTER_START, cb); // OK — re-registration
```

### Listener Limits

- **1000 listeners**: Warning in console (potential memory leak)
- **10000 listeners**: Error — critical memory leak

```typescript
// Warning at 1001st listener (when set.size === 1000)
for (let i = 0; i < 1000; i++) {
  router.addEventListener(events.ROUTER_START, () => {});
}
router.addEventListener(events.ROUTER_START, () => {}); // Warning

// Error when attempting to add 10001st listener
for (let i = 0; i < 10000; i++) {
  router.addEventListener(events.ROUTER_START, () => {});
}
router.addEventListener(events.ROUTER_START, () => {}); // Error: Maximum listener limit
```

Limits are tracked **independently for each event**:

```typescript
// Fill ROUTER_START to limit
for (let i = 0; i < 10000; i++) {
  router.addEventListener(events.ROUTER_START, () => {});
}

// Other events can still be used
router.addEventListener(events.ROUTER_STOP, () => {}); // OK
```

### Error Isolation

Error in one callback doesn't interrupt execution of others:

```typescript
router.addEventListener(events.ROUTER_START, () => {
  throw new Error("Boom!");
});
router.addEventListener(events.ROUTER_START, cb2);
router.addEventListener(events.ROUTER_START, cb3);

router.invokeEventListeners(events.ROUTER_START);
// console.error: "Error in listener..."
// cb2 and cb3 are still called
```

### Execution Order

```typescript
const calls = [];
router.addEventListener(events.ROUTER_START, () => calls.push(1));
router.addEventListener(events.ROUTER_START, () => calls.push(2));
router.addEventListener(events.ROUTER_START, () => calls.push(3));

router.invokeEventListeners(events.ROUTER_START);
// calls === [1, 2, 3]
```

Order is preserved after removing listener from middle:

```typescript
const calls = [];
router.addEventListener(events.ROUTER_START, () => calls.push(1));
const unsub2 = router.addEventListener(events.ROUTER_START, () =>
  calls.push(2),
);
router.addEventListener(events.ROUTER_START, () => calls.push(3));

unsub2();
router.invokeEventListeners(events.ROUTER_START);
// calls === [1, 3]
```

### Edge Cases

#### Self-removing Listener

```typescript
const calls = [];
let unsub;
unsub = router.addEventListener(events.ROUTER_START, () => {
  calls.push(1);
  unsub(); // Removes itself
});
router.addEventListener(events.ROUTER_START, () => calls.push(2));

router.invokeEventListeners(events.ROUTER_START); // [1, 2]
router.invokeEventListeners(events.ROUTER_START); // [2]
// calls === [1, 2, 2]
```

#### Adding Listener During Execution

```typescript
const calls = [];
router.addEventListener(events.ROUTER_START, () => {
  calls.push(1);
  router.addEventListener(events.ROUTER_START, () => calls.push(3));
});
router.addEventListener(events.ROUTER_START, () => calls.push(2));

router.invokeEventListeners(events.ROUTER_START);
// calls === [1, 2] — new listener not called in current iteration

router.invokeEventListeners(events.ROUTER_START);
// calls adds [1, 2, 3, 3] — now called
```

#### Works Before router.start()

```typescript
router.stop();
router.addEventListener(events.ROUTER_START, cb); // OK — can register
router.start();
router.invokeEventListeners(events.ROUTER_START);
// cb is called
```

### Multiple Unsubscribe

```typescript
const unsub = router.addEventListener(events.ROUTER_START, cb);
unsub(); // Unsubscribe
unsub(); // Safe — nothing happens
unsub(); // Safe
```

### Guarantees

- Callback is called synchronously in registration order
- One callback can be registered only once per event
- Error in callback doesn't interrupt other listeners
- Listener list is cloned before iteration (modification protection)
- Unsubscribe function is safe for multiple calls
- Limits are checked BEFORE adding listener (no partial add)

---

## Migration from router5

### Version Comparison

|                          | Master                           | Current                                             |
| ------------------------ | -------------------------------- | --------------------------------------------------- |
| **Signature**            | `(eventName, cb) => () => void`  | `<E>(eventName: E, cb: Plugin[...]) => Unsubscribe` |
| **Storage**              | `Array` (`callbacks[eventName]`) | `Set<Function>` for each event                      |
| **Addition**             | `[].concat(cb)` — O(n)           | `Set.add(cb)` — O(1)                                |
| **Removal**              | `[].filter()` — O(n)             | `Set.delete(cb)` — O(1)                             |
| **Validation**           | None                             | Full validation of all parameters                   |
| **Duplicate protection** | None (duplicates allowed)        | `Set.has()` + error thrown                          |
| **Listener limits**      | None                             | 1000 warning, 10000 error                           |
| **Tests**                | None                             | 17+ test scenarios                                  |

### 1. Breaking Changes

#### MEDIUM — Duplicate callback prohibition

**Was (master):**

```typescript
const cb = () => console.log("hello");

router.addEventListener(events.ROUTER_START, cb);
router.addEventListener(events.ROUTER_START, cb);
// OK — cb added twice, will be called 2 times
```

**Now (current):**

```typescript
const cb = () => console.log("hello");

router.addEventListener(events.ROUTER_START, cb);
router.addEventListener(events.ROUTER_START, cb);
// Error: Listener already exists for event "$$start"
```

**Impact:** Code registering one callback multiple times (intentionally or accidentally) will now get an error. In practice this is a rare pattern — usually indicates a bug (subscription leak).

#### MEDIUM — Parameter validation

**Was (master):**

```typescript
// Any arguments accepted without checking
router.addEventListener("FAKE_EVENT", "not a function");
// Silently added, crashed on event dispatch
```

**Now (current):**

```typescript
// Invalid event name
router.addEventListener("FAKE_EVENT", () => {});
// Error: Invalid event name: FAKE_EVENT

// Invalid callback
router.addEventListener(events.ROUTER_START, "not a function");
// TypeError: Expected callback to be a function for event $$start
```

**Impact:** Configuration errors are now detected at registration, not at event dispatch. This protects against runtime errors.

#### LOW — Listener count limits

**Was (master):**

```typescript
// Could register infinite listeners
for (let i = 0; i < 100000; i++) {
  router.addEventListener(events.ROUTER_START, () => {});
}
// Memory leak without warnings
```

**Now (current):**

```typescript
// Warning at 1001st listener
// Warning: Event "$$start" has 1000 listeners. This might indicate a memory leak.

// Error at 10001st listener
// Error: Maximum listener limit (10000) reached for event "$$start"
```

**Impact:** Improvement. Protection from memory leaks in production. Code with leaks now explicitly fails instead of performance degradation.

### 2. Implementation Changes

#### New Functionality

- **Set instead of Array**: O(1) for add/delete instead of O(n)
- **Typing**: Generic parameter `<E extends EventName>` provides type-safe callbacks
- **Duplicate protection**: `Set.has()` automatically prevents re-registration
- **Listener limits**: 1000 — warning, 10000 — hard error
- **Validation before adding**: All checks performed BEFORE state modification

#### Optimizations

- **O(1) operations**: Set provides constant time add/delete
- **Cloning on iteration**: `[...set]` protects from modification during call

#### Fixed Bugs

- **Duplicate listeners**: In master, one callback could be added multiple times
- **Memory leaks**: In master, no protection from infinite listener growth
- **Silent failures**: In master, invalid parameters caused runtime errors later

### 3. Migration Guide

#### Checklist

- [ ] Check code for intentional repeated registration of one callback
- [ ] Ensure all event names are valid (use constants from `events`)
- [ ] Verify callback is always a function
- [ ] Look for subscription leaks (warnings in console at 1000+ listeners)

#### Migration Examples

**Intentional duplicates (rare)**

```typescript
// ❌ Old code — registering one callback multiple times
const cb = () => console.log("event");
router.addEventListener(events.ROUTER_START, cb);
router.addEventListener(events.ROUTER_START, cb); // Now error

// ✅ New code — wrapper for each registration
router.addEventListener(events.ROUTER_START, () => cb());
router.addEventListener(events.ROUTER_START, () => cb());
```

**Dynamic event names**

```typescript
// ❌ Old code — string instead of constant
router.addEventListener("TRANSITION_START", cb); // Now error

// ✅ New code — use constants
import { events } from "@real-router/core";
router.addEventListener(events.TRANSITION_START, cb);
```

**Conditional registration**

```typescript
// ❌ Old code — could result in repeated registration
function setupRouterListeners() {
  router.addEventListener(events.ROUTER_START, onStart); // Repeat on second call
}

// ✅ New code — store unsubscribe
let unsubscribe;
function setupRouterListeners() {
  unsubscribe?.(); // Unsubscribe from previous
  unsubscribe = router.addEventListener(events.ROUTER_START, onStart);
}
```

### 4. Summary

| Category              | Status                          |
| --------------------- | ------------------------------- |
| Breaking Changes      | MEDIUM (duplicate prohibition)  |
| New validation        | ✅ Full typing + runtime checks |
| Optimizations         | ✅ O(1) operations via Set      |
| Leak protection       | ✅ Listener limits              |
| Removed functionality | ➖ None                         |

> **Maximum severity**: MEDIUM
>
> Changes only affect atypical usage patterns: intentional callback duplicates and dynamic strings instead of event constants. Most applications don't require changes. New validation reveals hidden bugs and memory leaks.
