# router.getMiddlewareFunctions

## 1. Overview

- **What it does**: Returns an array of compiled middleware functions in registration order. These are ready-to-execute functions, not factory functions.
- **When to use**:
  - For executing middleware chain during navigation transition
  - For debugging and inspecting active middleware
- **API Status**: `@internal` — used by transition system, not part of public API

## 2. Signature

```typescript
router.getMiddlewareFunctions(): Middleware[]
```

### Types

```typescript
type Middleware = (
  toState: State,
  fromState: State | undefined,
  done: DoneFn,
) => boolean | Promise<boolean> | State | Promise<State> | void;

type DoneFn = (err?: Error | boolean | null, state?: State) => void;
```

### Usage Examples

```typescript
// Get middleware functions
const middlewareFunctions = router.getMiddlewareFunctions();

// Inspect middleware count
console.log("Active middleware count:", middlewareFunctions.length);

// Check for middleware presence
if (middlewareFunctions.length > 0) {
  console.log("Middleware chain is configured");
}
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `Middleware[]` — array of middleware functions
- **Element order**: Corresponds to registration order (FIFO — first in, first out)
- **Empty array**: If no middleware registered, returns `[]`

### Difference from getMiddlewareFactories

| Method                     | Returns             | Purpose                     |
| -------------------------- | ------------------- | --------------------------- |
| `getMiddlewareFactories()` | Factory functions   | Router cloning              |
| `getMiddlewareFunctions()` | Compiled Middleware | Execution during transition |

### Characteristics

- Returned functions are already compiled (factory already called with `router` and `getDependency`)
- Returns a **copy** of the array — changes don't affect router
- Element order guaranteed by ES2015 (Map preserves insertion order)

## 5. Side Effects

Method has no side effects — it's a pure function.

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method                     | When to use                         |
| -------------------------- | ----------------------------------- |
| `useMiddleware()`          | Register middleware                 |
| `clearMiddleware()`        | Remove all middleware               |
| `getMiddlewareFactories()` | Get factory functions (for cloning) |

## 8. Behavior

### Main Scenarios

- **Returns compiled functions**: After registration via `useMiddleware()`, method returns ready middleware functions
- **Order preserved**: Functions returned in registration order
- **Synced with factories**: Array length corresponds to number of registered factories

### Test Examples

```typescript
// Register middleware
const m1 = f1(); // Create middleware function
const m2 = f2(); // Create middleware function

router.clearMiddleware();
router.useMiddleware(
  () => m1,
  () => m2,
);

// Get functions — same objects returned
expect(router.getMiddlewareFunctions()).toStrictEqual([m1, m2]);

// Synced with factories
router.clearMiddleware();
router.useMiddleware(() => transitionMiddleware);

expect(router.getMiddlewareFunctions()).toHaveLength(1);
expect(router.getMiddlewareFactories()).toHaveLength(1);
```

### Edge Cases

- **Empty router**: Returns empty array `[]`
- **After clearMiddleware**: Returns empty array
- **After unsubscribe**: Corresponding function removed from array
- **Self-returning factory**: If factory returns itself (function), stored in array

### Connection with useMiddleware

```typescript
// Factory registered and immediately compiled
const factoryForUnsubTest = () => transitionMiddleware;
const unsub = router.useMiddleware(factoryForUnsubTest);

// Function available immediately after registration
expect(router.getMiddlewareFunctions()).toHaveLength(1);

// After unsubscribe, function is removed
unsub();
expect(router.getMiddlewareFunctions()).toHaveLength(0);
```

### Execution Order

```typescript
// Middleware execute in registration order
const executionOrder: number[] = [];

const createFactory = (order: number) => () => (toState: State) => {
  executionOrder.push(order);
  return toState;
};

router.useMiddleware(createFactory(1), createFactory(2), createFactory(3));

// getMiddlewareFunctions returns in same order
const functions = router.getMiddlewareFunctions();
expect(functions).toHaveLength(3);

// On navigation, executed in order [1, 2, 3]
await new Promise((resolve) => router.navigate("users", resolve));
expect(executionOrder).toStrictEqual([1, 2, 3]);
```

### Guarantees

- Returned functions ready to execute with signature `(toState, fromState, done)`
- Element order corresponds to registration order
- Result is a copy of internal state (snapshot)
- Method works regardless of router state (started/stopped)
- Array synced with `getMiddlewareFactories()` by length

---

## Migration from router5

### Version Comparison

|               | Master              | Current                              |
| ------------- | ------------------- | ------------------------------------ |
| **Signature** | `() => any[]`       | `() => Middleware[]`                 |
| **Storage**   | Array (`[]`)        | `Map` (internally), spread on return |
| **Typing**    | No (JavaScript)     | Full TypeScript typing               |
| **Snapshot**  | No (live reference) | Yes (new array on each call)         |

### 1. Breaking Changes

#### MEDIUM — Snapshot Instead of Live Reference

**Was (master):**

```typescript
router.getMiddlewareFunctions = () => middlewareFunctions;

// Original array returned — changes affect router
const functions = router.getMiddlewareFunctions();
functions.push(myMiddleware); // Modifies router!
functions.length = 0; // Clears router's middleware!
```

**Now (current):**

```typescript
router.getMiddlewareFunctions = (): Middleware[] => {
  return [...factoryToMiddleware.values()];
};

// Copy returned — changes DON'T affect router
const functions = router.getMiddlewareFunctions();
functions.push(myMiddleware); // No effect on router
functions.length = 0; // No effect on router
```

**Impact:** Code that modified `getMiddlewareFunctions()` result to change router state will stop working. This is an anti-pattern violating encapsulation.

### 2. Implementation Changes

#### New Functionality

- **Map-based storage**: Internally uses `Map<Factory, Middleware>` for O(1) lookup
- **Snapshot semantics**: `[...factoryToMiddleware.values()]` creates new array on each call
- **Typing**: Full TypeScript typing with `Middleware[]`

#### Optimizations

- **Map instead of Array**: Better performance for frequent additions/deletions O(1) vs O(n)
- **Set for factories**: Deduplication and O(1) existence check
- **Iteration via `values()`**: More efficient Map traversal

#### Architectural Changes

- **Encapsulation**: Internal state protected from external modifications
- **Consistency**: Snapshot guarantees predictable behavior
- **Factory → middleware link**: Map provides direct connection between factory and its result

### 3. Migration Guide

#### Checklist

- [ ] Ensure `getMiddlewareFunctions()` result is used only for reading
- [ ] If code modified result — use `useMiddleware()` / `clearMiddleware()` directly

#### Migration Examples

**Direct modification → Use methods**

```typescript
// ❌ Old code (worked but violated encapsulation)
const functions = router.getMiddlewareFunctions();
functions.push(myMiddleware);

// ✅ New code — register via API
router.useMiddleware(() => myMiddleware);
```

**Cleanup via modification → clearMiddleware**

```typescript
// ❌ Old code
router.getMiddlewareFunctions().length = 0;

// ✅ New code
router.clearMiddleware();
```

**Reading — no changes**

```typescript
// ✅ Works as before
const functions = router.getMiddlewareFunctions();
console.log("Count:", functions.length);
const hasMiddleware = functions.length > 0;
```

### 4. Summary

| Category         | Status                                    |
| ---------------- | ----------------------------------------- |
| Breaking Changes | MEDIUM (snapshot instead of live ref)     |
| New typing       | ✅ Full TypeScript typing                 |
| Optimizations    | ✅ Map-based storage O(1)                 |
| Bug fixes        | ✅ Protection from external modifications |

> **Maximum severity**: MEDIUM
>
> Change only affects code that modified returned array directly. This is an anti-pattern and such code is rare. For most projects, migration not required. Method is `@internal`, so impact is minimal.
