# router.getPreviousState

## 1. Overview

- **What it does**: Returns the previous router state (state before the last navigation). Each commit moves the current state into this slot, and so does `stop()`.
- **When to use**:
  - To implement "back" functionality
  - For route transition animations
  - To compare current and previous states
  - For navigation history logging

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.getPreviousState(): State | undefined
```

### Types

```typescript
type State<
  P extends Params = Params,
  S extends SearchParams = SearchParams,
> = {
  name: string;
  params: P;      // path channel
  search: S;      // query channel
  path: string;   // the URL, query string included
  transition: TransitionMeta;
  context: StateContext & Record<string, unknown>;
};

interface Params {
  [key: string]: string | string[] | number | number[] | boolean | boolean[] | Params | Params[] | Record<string, string | number | boolean> | null | undefined;
}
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
```

```typescript
// Unlike getState, this one takes no type argument — narrow at the use site.
// A type alias, not an interface: an interface does not overlap `Params`.
type UserParams = {
  id: string;
};
const prev = router.getPreviousState();
if (prev) {
  console.log("Previous user ID:", (prev.params as UserParams).id);
}
```

## 3. Parameters

The method takes no parameters and no type argument.

## 4. Return Value

- **Type**: `State | undefined`
- **`undefined`**: If no navigation occurred yet or router just started
- **`State`**: The state that was current before the last commit, or before `stop()`

### Characteristics

- Returned state is **frozen**, to the depth [State › Important Notes](./State#important-notes) describes — writing to a frozen field throws in strict mode
- This is the state that was current BEFORE the last commit
- On first router start, previous state is absent

## 5. Side Effects

The method has no side effects — it's a pure getter function.

## 6. Possible Errors

The method does not throw errors.

## 7. Related Methods

| Method       | When to use                                         |
| ------------ | --------------------------------------------------- |
| `getState()` | Getting current state                               |
| `navigate()` | Navigation (updates state and saves previous state) |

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
await router.navigate("sign-in");
let previousState = router.getPreviousState();
expect(previousState).toBeDefined();
expect(previousState?.name).toBe("home");

// Updates previous state on subsequent navigations
await router.navigate("sign-in");
await router.navigate("users");
previousState = router.getPreviousState();
expect(previousState?.name).toBe("sign-in");
```

### Parameter Preservation

```typescript
// Previous state preserves parameters
await router.navigate("users.view", { id: "123" });
await router.navigate("home");

const previousState = router.getPreviousState();
expect(previousState?.name).toBe("users.view");
expect(previousState?.params).toStrictEqual({ id: "123" });
```

### Immutability (Freezing)

```typescript
// State is frozen (immutable)
await router.navigate("sign-in");
const previousState = router.getPreviousState();
expect(Object.isFrozen(previousState)).toBe(true);
```

### Edge Cases

- **Before first navigation**: `undefined`
- **After `stop()` and re-`start()`**: Previous state is preserved until next navigation
- **After `getRoutesApi(router).clear()`**: also preserved. `clear()` is a tree
  operation and does not touch the committed pair — the same as `add`, `update`,
  `remove` and `replace`. It is zeroed by the next commit or by `dispose()`.
  ⚠ Consequence worth knowing: a stopped-and-cleared router that is kept alive
  still retains its last state object; `dispose()` is the release point

### Guarantees

- The state object and its channels are immutable; `context` stays writable for plugins
- State corresponds to what was before the last navigation
- `undefined` when navigation history is empty
- Returns an untyped `State` — narrow `params` / `search` at the use site
- Has no side effects

---

## New Method in Real Router

### Status

**New method**. Not available in router5 (master branch).

### Version Comparison

|                             | router5 (master) | Real Router (current)   |
| --------------------------- | ---------------- | ----------------------- |
| **Availability**            | Not available    | Implemented             |
| **Tracking previous state** | No               | Automatic on navigation |
| **Immutability**            | N/A              | Frozen, like `getState()` |
| **TypeScript generics**     | N/A              | None — narrow at the use site |

### Reasons for Addition

1. **Transition animations**: For smooth CSS/JS animations between routes
2. **Navigation history**: Tracking user path
3. **Conditional logic**: Different behavior based on where user came from
4. **Breadcrumbs**: Building navigation chains

### Integration with Existing Methods

- **`getState()`**: Works in parallel — returns current, while `getPreviousState()` returns previous
- **`navigate()`**: Updates state and automatically saves previous state

### Usage Example

```typescript
// Previous state tracking is now available
await router.navigate("settings");
await router.navigate("profile");

const previous = router.getPreviousState();
console.log(previous?.name); // 'settings'

// Typed access — narrow the channel you read (a type alias overlaps Params; an interface does not)
type MyParams = {
  id: string;
};
const typedPrev = router.getPreviousState();
const id = (typedPrev?.params as MyParams | undefined)?.id;
```
