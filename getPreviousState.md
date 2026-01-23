# router.getPreviousState

## 1. Overview

- **What it does**: Returns the previous router state (state before the last navigation). The state is automatically saved on each `setState()` call.
- **When to use**:
  - To implement "back" functionality
  - For route transition animations
  - To compare current and previous states
  - For navigation history logging

## 2. Signature

```typescript
router.getPreviousState<P extends Params = Params, MP extends Params = Params>(): State<P, MP> | undefined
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
// Getting previous state
const previousState = router.getPreviousState();
if (previousState) {
  console.log("Came from route:", previousState.name);
}

// Transition animation
router.subscribe(({ route, previousRoute }) => {
  const prev = router.getPreviousState();
  if (prev && route) {
    animateTransition(prev.name, route.name);
  }
});

// Conditional logic based on previous route
const prev = router.getPreviousState();
if (prev?.name === "checkout") {
  showThankYouMessage();
}

// With typed parameters
interface UserParams {
  id: string;
}
const prev = router.getPreviousState<UserParams>();
if (prev) {
  console.log("Previous user ID:", prev.params.id);
}
```

## 3. Parameters

The method takes no parameters.

### Generic Types

| Parameter | Default  | Description                          |
| --------- | -------- | ------------------------------------ |
| `P`       | `Params` | Route parameters type                |
| `MP`      | `Params` | meta.params type (parameter sources) |

## 4. Return Value

- **Type**: `State<P, MP> | undefined`
- **`undefined`**: If no navigation occurred yet or router just started
- **`State`**: Previous state before last `setState()`

### Characteristics

- Returned state is **frozen** (deeply frozen) — modification attempts will throw error in strict mode
- This is the state that was current BEFORE the last `setState()` call
- On first router start, previous state is absent

## 5. Side Effects

The method has no side effects — it's a pure getter function.

## 6. Possible Errors

The method does not throw errors.

## 7. Related Methods

| Method       | When to use                            |
| ------------ | -------------------------------------- |
| `getState()` | Getting current state                  |
| `setState()` | Setting state (saves previous)         |
| `navigate()` | Navigation (calls setState internally) |

## 8. Behavior

### Main Scenarios

- **Before first navigation**: Returns `undefined`
- **After navigation**: Returns state before navigation
- **After multiple navigations**: Returns last previous state

### Test Examples

```typescript
// Returns undefined before first navigation
expect(router.getPreviousState()).toBeUndefined();

// Returns previous state after navigation
router.navigate("sign-in");
const previousState = router.getPreviousState();
expect(previousState).toBeDefined();
expect(previousState?.name).toBe("home");

// Updates previous state on subsequent navigations
router.navigate("sign-in");
router.navigate("users");
const previousState = router.getPreviousState();
expect(previousState?.name).toBe("sign-in");
```

### Parameter Preservation

```typescript
// Previous state preserves parameters
router.navigate("users.view", { id: "123" });
router.navigate("home");

const previousState = router.getPreviousState();
expect(previousState?.name).toBe("users.view");
expect(previousState?.params).toStrictEqual({ id: "123" });
```

### Immutability (Freezing)

```typescript
// State is frozen (immutable)
router.navigate("sign-in");
const previousState = router.getPreviousState();
expect(Object.isFrozen(previousState)).toBe(true);
```

### Edge Cases

- **Before first navigation**: `undefined`
- **After `stop()` and re-`start()`**: Previous state is preserved until next `setState()`
- **With generic types**: Returns typed state

### Guarantees

- Returned state is immutable (deeply frozen)
- State corresponds to what was before last `setState()`
- `undefined` when navigation history is empty
- Typing through generics `P` and `MP`
- Has no side effects

---

## New Method in Real Router

### Status

**New method**. Not available in router5 (master branch).

### Version Comparison

|                             | router5 (master) | Real Router (current)     |
| --------------------------- | ---------------- | ------------------------- |
| **Availability**            | Not available    | Implemented               |
| **Tracking previous state** | No               | Automatic on `setState()` |
| **Immutability**            | N/A              | Deeply frozen             |
| **TypeScript generics**     | N/A              | `<P, MP>`                 |

### Reasons for Addition

1. **Transition animations**: For smooth CSS/JS animations between routes
2. **Navigation history**: Tracking user path
3. **Conditional logic**: Different behavior based on where user came from
4. **Breadcrumbs**: Building navigation chains

### Integration with Existing Methods

- **`setState()`**: Automatically saves current state to `previousState`
- **`getState()`**: Works in parallel — returns current, while `getPreviousState()` returns previous
- **`navigate()`**: Indirectly affects through `setState()` call

### Usage Example

```typescript
// Previous state tracking is now available
router.navigate("settings");
router.navigate("profile");

const previous = router.getPreviousState();
console.log(previous?.name); // 'settings'

// Typed access
interface MyParams {
  id: string;
}
const typedPrev = router.getPreviousState<MyParams>();
```

### Migration

No migration required — this is a new API extending functionality.
