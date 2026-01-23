# router.setState

## 1. Overview

- **What it does**: Sets the current router state. The state is deeply frozen before saving to ensure immutability. The previous state is preserved and accessible via `getPreviousState()`.
- **When to use**:
  - Internally by the navigation system after successful transition
  - To clear state when stopping the router (`setState(undefined)`)
  - To restore state (e.g., during SSR hydration)
- **API Status**: `@internal` — used internally by the navigation system, direct usage should be rare

## 2. Signature

```typescript
router.setState(state: State | undefined): void
```

### Types

```typescript
type State<P extends Params = Params, MP extends Params = Params> = {
  name: string;
  params: P;
  path: string;
  meta?: StateMeta<MP>;
};

type Params = Record<string, unknown>;
```

### Usage Examples

```typescript
// Internally after successful navigation
const newState = router.makeState("users", { id: "123" }, "/users/123");
router.setState(newState);

// Clear state when stopping router
router.setState(undefined);

// SSR hydration (rare case)
const serverState = JSON.parse(window.__ROUTER_STATE__);
router.setState(serverState);
```

## 3. Parameters

### `state`

- **Type**: `State | undefined`
- **Purpose**: New router state or `undefined` to clear
- **Allowed values**:
  - `State` object with fields `name`, `params`, `path`, `meta?`
  - `undefined` to clear state
- **Behavior**:
  - If `undefined` — state is cleared
  - If already frozen (`Object.isFrozen`) — used directly
  - Otherwise — frozen in-place via `freezeStateInPlace()`

## 4. Return Value

- **Type**: `void`
- Method returns nothing

## 5. Side Effects

- **Previous state preservation**: Current state is saved as `previousState` before update
- **State freezing**: If state is not frozen, it's frozen in-place (recursively)
- **Cache update**: Internal variable `frozenState` is updated
- **Does not trigger events**: Method does NOT invoke router events — that's the navigation system's responsibility

## 6. Possible Errors

| Condition               | Error Type  | Message                                                                                                  |
| ----------------------- | ----------- | -------------------------------------------------------------------------------------------------------- |
| Invalid state structure | `TypeError` | `[router.setState] Invalid state: {type}. Expected State object with name, params, and path properties.` |

### Error Examples

```typescript
// Invalid object — missing required fields
router.setState({ name: "home" });
// TypeError: [router.setState] Invalid state: object. Expected State object...

// null instead of undefined
router.setState(null);
// TypeError: [router.setState] Invalid state: null. Expected State object...

// Primitive
router.setState("home");
// TypeError: [router.setState] Invalid state: string. Expected State object...
```

**Note:** `undefined` is a valid value and does not throw an error — it's used to clear state.

## 7. Related Methods

| Method               | When to use                                 |
| -------------------- | ------------------------------------------- |
| `getState()`         | Getting current state                       |
| `getPreviousState()` | Getting previous state                      |
| `makeState()`        | Creating state object                       |
| `start()`            | Starting router (calls setState)            |
| `stop()`             | Stopping router (calls setState(undefined)) |

## 8. Behavior

### Main Scenarios

- **Setting state**: State is saved and accessible via `getState()`
- **Clearing state**: `setState(undefined)` clears current state
- **Previous preservation**: On each call, current state becomes previous

### Test Examples

```typescript
// Sets internal router state
const state = router.makeState("home", {}, "/home");
router.setState(state);
expect(router.getState()).toStrictEqual(state);

// Clears state when undefined is passed
const state = router.makeState("home", {}, "/home");
router.setState(state);
router.setState(undefined);
expect(router.getState()).toBe(undefined);
```

### Previous State Preservation

```typescript
// setState automatically saves previous state
router.start("/home");
const homeState = router.getState();

router.navigate("users");
const usersState = router.getState();

// Previous state is accessible
expect(router.getPreviousState()?.name).toBe("home");
```

### State Freezing

```typescript
// State is frozen automatically
const mutableState = { name: "test", params: {}, path: "/test" };
router.setState(mutableState);

const frozen = router.getState();
expect(Object.isFrozen(frozen)).toBe(true);

// Already frozen state is used directly
const frozenState = router.makeState("home", {}, "/home");
expect(Object.isFrozen(frozenState)).toBe(true);

router.setState(frozenState);
expect(router.getState()).toBe(frozenState); // Same object
```

### Edge Cases

- **`undefined`**: Clears state and previous state becomes current (before clearing)
- **Already frozen**: If state is already frozen (e.g., from `makeState()`), used directly without copying
- **Mutable object**: Frozen in-place, original object also becomes frozen

### Guarantees

- After `setState(state)` calling `getState()` returns the state
- State is always immutable (deeply frozen) after setting
- Previous state is saved automatically
- `setState(undefined)` guaranteed to clear state
- Freezing happens in-place (no cloning) for optimization

---

## Migration from router5

### Version Comparison

|                         | router5 (master)  | Real Router (current)                 |
| ----------------------- | ----------------- | ------------------------------------- |
| **Signature**           | `(state) => void` | `(state: State \| undefined) => void` |
| **Validation**          | No                | validateState() for structure         |
| **previousState**       | No                | Automatic preservation                |
| **Immutability**        | No                | Deeply frozen                         |
| **Frozen optimization** | No                | Skip if already frozen                |
| **TypeScript typing**   | Partial           | Full typing                           |

### Breaking Changes

No breaking changes.

The method is `@internal` and its contract is preserved — accepts state and saves it. Changes concern internal implementation and addition of new functionality (previousState, immutability).

### New Functionality

- **Structure validation**: `validateState()` checks required fields (`name`, `params`, `path`)
- **previousState tracking**: Automatic previous state preservation before update
- **Deep freeze**: State is recursively frozen to guarantee immutability
- **Frozen state optimization**: If state is already frozen (from `makeState()`), used directly without overhead
- **TypeScript typing**: Full parameter and internal variable typing

### New Capabilities

```typescript
// New capability — access to previous state
router.setState(newState);
const prev = router.getPreviousState(); // Available in current version

// State is guaranteed immutable
const state = router.getState();
// state.name = 'modified';  // TypeError in strict mode
```
