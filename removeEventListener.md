# removeEventListener

## 1. Overview

- **What it does**: Removes a registered callback from the listener list for a specified event. After removal, the callback is no longer called when the event occurs.
- **When to use**:
  - For unsubscribing from events in plugins
  - For manual listener lifecycle management
  - **Recommended**: Use the `unsubscribe` function returned by `addEventListener` instead of calling `removeEventListener` directly
- **API Status**: `@internal`, `@deprecated` — will be protected in the next major version

## 2. Signature

```typescript
removeEventListener<E extends EventName>(
  eventName: E,
  cb: Plugin[EventMethodMap[E]]
): void
```

### Usage Examples

```typescript
// ❌ Deprecated approach — direct removeEventListener call
const handler = () => console.log("Router started");
router.addEventListener(events.ROUTER_START, handler);
// ...later
router.removeEventListener(events.ROUTER_START, handler);

// ✅ Recommended approach — use unsubscribe
const unsubscribe = router.addEventListener(events.ROUTER_START, handler);
// ...later
unsubscribe();
```

## 3. Parameters

### `eventName` (required)

- **Type**: `EventName`
- **Purpose**: Event type to unsubscribe from
- **Allowed values**: `ROUTER_START`, `ROUTER_STOP`, `TRANSITION_START`, `TRANSITION_SUCCESS`, `TRANSITION_ERROR`, `TRANSITION_CANCEL`
- **Error behavior**: `Error` on invalid event name

### `cb` (required)

- **Type**: `Plugin[EventMethodMap[E]]` — the same function that was passed to `addEventListener`
- **Purpose**: Callback to remove from listener list
- **Error behavior**: `TypeError` if not a function

## 4. Return Value

- **Type**: `void`
- Method returns no value

## 5. Side Effects

- **Listener removal**: Callback is removed from `Set` for corresponding event
- **Warning**: `console.warn` when attempting to remove non-existent listener (if there are other listeners in the list)
- **No-op**: If listener list is empty — method completes without action

## 6. Possible Errors

| Condition                  | Error Type  | Message                                                    |
| -------------------------- | ----------- | ---------------------------------------------------------- |
| Invalid event name         | `Error`     | `Invalid event name: {eventName}`                          |
| Callback is not a function | `TypeError` | `Expected callback to be a function for event {eventName}` |

**Note**: Removing a non-existent listener does NOT throw an error, but outputs a warning to console.

## 7. Related Methods

| Method                   | When to use                                      |
| ------------------------ | ------------------------------------------------ |
| `addEventListener()`     | For registering listener (returns `unsubscribe`) |
| `subscribe()`            | Simplified subscription to `TRANSITION_SUCCESS`  |
| `invokeEventListeners()` | Internal method for emitting events              |

## 8. Behavior

### Main Scenarios

- **Removing registered listener**: After calling `removeEventListener`, callback is not called on event
- **Removing unregistered listener**: Method doesn't throw error, but outputs warning
- **Multiple calls**: Safe to call `removeEventListener` multiple times for one callback

### Test Examples

```typescript
// Listener removal
const cb = vi.fn();
router.addEventListener(events.ROUTER_START, cb);
router.removeEventListener(events.ROUTER_START, cb);
router.invokeEventListeners(events.ROUTER_START);
expect(cb).not.toHaveBeenCalled(); // Callback not called

// Safe removal of non-existent listener
const cb = vi.fn();
expect(() => {
  router.removeEventListener(events.ROUTER_STOP, cb);
}).not.toThrowError(); // Doesn't throw error

// Multiple removal
const cb = vi.fn();
router.addEventListener(events.ROUTER_START, cb);
router.removeEventListener(events.ROUTER_START, cb);
router.removeEventListener(events.ROUTER_START, cb); // Safe
```

### Edge Cases

- **Empty listener list**: Method correctly handles case when event has no listeners
- **Removal after event fired**: Listener can be removed at any time after registration
- **Parameter validation**: Invalid parameters throw error BEFORE attempting removal

### Warning When Removing Non-existent Listener

```typescript
// If there are other listeners, but removed one not found — warning
const cb1 = vi.fn();
router.addEventListener(events.ROUTER_START, cb1);

const cb2 = vi.fn();
router.removeEventListener(events.ROUTER_START, cb2);
// console.warn: "Attempted to remove non-existent listener..."
```

### Guarantees

- Callback is guaranteed not to be called after removal
- Multiple `removeEventListener` calls for one callback are safe
- Parameter validation happens BEFORE state modification
- Method doesn't throw error when removing non-existent listener

---

## Migration from router5

### Version Comparison

|                    | Master                           | Current                                      |
| ------------------ | -------------------------------- | -------------------------------------------- |
| **Signature**      | `(eventName, cb) => void`        | `<E>(eventName: E, cb: Plugin[...]) => void` |
| **Storage**        | `Array` (`callbacks[eventName]`) | `Set<Function>` for each event               |
| **Removal**        | `[].filter()` — O(n)             | `Set.delete(cb)` — O(1)                      |
| **Validation**     | None                             | Full parameter validation                    |
| **Diagnostics**    | None                             | Warning when removing non-existent           |
| **Error on empty** | `TypeError` (undefined.filter)   | No-op (correct handling)                     |

### 1. Breaking Changes

#### MEDIUM — Parameter validation

**Was (master):**

```typescript
// Any arguments accepted without checking
router.removeEventListener("FAKE_EVENT", "not a function");
// Silently crashed with TypeError when trying to call filter on undefined
```

**Now (current):**

```typescript
// Invalid event name
router.removeEventListener("FAKE_EVENT", () => {});
// Error: Invalid event name: FAKE_EVENT

// Invalid callback
router.removeEventListener(events.ROUTER_START, "not a function");
// TypeError: Expected callback to be a function for event $$start
```

**Impact:** Configuration errors are now detected immediately on call, not later during iteration. Code with invalid parameters gets a clear error.

#### LOW — Fixed crash on empty listener list

**Was (master):**

```typescript
// If event was never used
router.removeEventListener(events.ROUTER_START, () => {});
// TypeError: Cannot read properties of undefined (reading 'filter')
```

**Now (current):**

```typescript
// Correct handling of empty list
router.removeEventListener(events.ROUTER_START, () => {});
// No-op — method completes without error
```

**Impact:** Improvement. Method is now safe to call in any state.

#### LOW — Warning when removing non-existent listener

**Was (master):**

```typescript
const cb = vi.fn();
router.addEventListener(events.ROUTER_START, () => {}); // Added different listener
router.removeEventListener(events.ROUTER_START, cb); // Remove non-existent
// Silently completes, cb not found in array
```

**Now (current):**

```typescript
const cb = vi.fn();
router.addEventListener(events.ROUTER_START, () => {});
router.removeEventListener(events.ROUTER_START, cb);
// console.warn: "Attempted to remove non-existent listener for '$$start'.
//               This might indicate a memory leak or incorrect cleanup logic."
```

**Impact:** Diagnostic improvement. Helps detect bugs in unsubscribe logic.

### 2. Implementation Changes

#### New Functionality

- **Set instead of Array**: O(1) for removal instead of O(n)
- **Typing**: Generic parameter `<E extends EventName>` provides type-safety
- **Validation**: Event name and callback type checking
- **Diagnostics**: Warning when attempting to remove non-existent listener
- **Crash protection**: Correct handling of empty listener list

#### Optimizations

- **O(1) removal**: `Set.delete()` instead of `Array.filter()`
- **Early return**: On empty list method completes immediately

#### Fixed Bugs

- **TypeError on empty list**: In master `callbacks[eventName]` could be `undefined`
- **Silent failures**: Now warns when removing non-existent listener

### 3. Migration Guide

#### Checklist

- [ ] Ensure event names use constants from `events`
- [ ] Verify callback is always a function
- [ ] Pay attention to warnings in console — they indicate problems in unsubscribe logic
- [ ] Consider switching to `unsubscribe` function from `addEventListener`

#### Migration Examples

**Dynamic event names**

```typescript
// ❌ Old code — string instead of constant
router.removeEventListener("ROUTER_START", handler);

// ✅ New code — use constants
import { events } from "@real-router/core";
router.removeEventListener(events.ROUTER_START, handler);
```

**Switching to unsubscribe**

```typescript
// ❌ Old pattern — store handler reference
const handler = () => console.log("started");
router.addEventListener(events.ROUTER_START, handler);
// ...later
router.removeEventListener(events.ROUTER_START, handler);

// ✅ New pattern — use unsubscribe
const unsubscribe = router.addEventListener(events.ROUTER_START, () => {
  console.log("started");
});
// ...later
unsubscribe();
```

### 4. Summary

| Category         | Status                                |
| ---------------- | ------------------------------------- |
| Breaking Changes | MEDIUM (parameter validation)         |
| New validation   | ✅ Typing + runtime checks            |
| Optimizations    | ✅ O(1) removal via Set               |
| Diagnostics      | ✅ Warning when removing non-existent |
| Bug fixes        | ✅ Crash on empty list                |

> **Maximum severity**: MEDIUM
>
> Changes only affect code with invalid parameters (strings instead of event constants, non-functions instead of callbacks). Main improvement — method is safer and more informative. Switching to `unsubscribe` function pattern is recommended.
