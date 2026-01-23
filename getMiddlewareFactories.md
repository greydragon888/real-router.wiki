# router.getMiddlewareFactories

## 1. Overview

- **What it does**: Returns an array of registered middleware factory functions in registration order. These are the original factory functions, not compiled middleware.
- **When to use**:
  - For cloning router while preserving middleware
  - For debugging and inspecting registered factories
  - For checking presence of specific factory
- **API Status**: `@internal` / `@deprecated` — used internally by `router.clone()`, behavioral testing recommended over internal state inspection

## 2. Signature

```typescript
router.getMiddlewareFactories(): MiddlewareFactory<Dependencies>[]
```

### Types

```typescript
type MiddlewareFactory<Dependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => Middleware;

type Middleware = (
  toState: State,
  fromState: State | undefined,
  done: DoneFn,
) => boolean | Promise<boolean> | State | Promise<State> | void;
```

### Usage Examples

```typescript
// Get registered factories
const factories = router.getMiddlewareFactories();

// Inspect middleware count
console.log("Registered factories:", factories.length);

// Check for specific factory
const myFactory = () => myMiddleware;
router.useMiddleware(myFactory);

if (router.getMiddlewareFactories().includes(myFactory)) {
  console.log("myFactory is registered");
}

// Clone middleware to another router
const newRouter = createRouter(routes);
for (const factory of router.getMiddlewareFactories()) {
  newRouter.useMiddleware(factory);
}
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `MiddlewareFactory<Dependencies>[]` — array of factory functions
- **Element order**: Corresponds to registration order (FIFO)
- **Empty array**: If no middleware registered, returns `[]`
- **Referential equality**: Returned factories are the same objects that were registered (comparison by `===`)

### Difference from getMiddlewareFunctions

| Method                     | Returns             | Purpose                     |
| -------------------------- | ------------------- | --------------------------- |
| `getMiddlewareFactories()` | Factory functions   | Router cloning              |
| `getMiddlewareFunctions()` | Compiled Middleware | Execution during transition |

### Characteristics

- Returns a **copy** of the array — changes don't affect router
- Element order guaranteed by ES2015 (Set preserves insertion order)
- Factories retain referential equality with originals

## 5. Side Effects

Method has no side effects — it's a pure function returning a data snapshot.

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method                     | When to use            |
| -------------------------- | ---------------------- |
| `useMiddleware()`          | Register middleware    |
| `clearMiddleware()`        | Remove all middleware  |
| `getMiddlewareFunctions()` | Get compiled functions |

## 8. Behavior

### Main Scenarios

- **Returns registered factories**: Method returns original factory functions passed to `useMiddleware()`
- **Order preserved**: Factories returned in registration order
- **Referential equality**: Returned factories are the same objects (comparison by `===`)

### Test Examples

```typescript
// Register factories
const f1 = () => transitionMiddleware;
const f2 = () => transitionErrorMiddleware;

router.clearMiddleware();
router.useMiddleware(f1, f2);

// Get factories — original functions returned
expect(router.getMiddlewareFactories()).toStrictEqual([f1, f2]);

// Check for specific factory
const factoryForUnsubTest = () => transitionMiddleware;
router.useMiddleware(factoryForUnsubTest);

expect(router.getMiddlewareFactories()).toContain(factoryForUnsubTest);
```

### Edge Cases

- **Empty router**: Returns empty array `[]`
- **After clearMiddleware**: Returns empty array
- **After unsubscribe**: Corresponding factory removed from array
- **Duplication in one batch**: Set automatically deduplicates

### Connection with useMiddleware

```typescript
// Factory registered when calling useMiddleware
const factory = () => transitionMiddleware;
const unsub = router.useMiddleware(factory);

// Factory available immediately after registration
expect(router.getMiddlewareFactories()).toContain(factory);
expect(router.getMiddlewareFactories()).toHaveLength(1);

// After unsubscribe, factory is removed
unsub();
expect(router.getMiddlewareFactories()).not.toContain(factory);
expect(router.getMiddlewareFactories()).toHaveLength(0);
```

### Unsubscribe Isolation

```typescript
// Each useMiddleware call returns isolated unsubscribe function
const factory1 = () => transitionMiddleware;
const factory2 = () => transitionErrorMiddleware;
const factory3 = () => asyncMware;

const unsub1 = router.useMiddleware(factory1);
const unsub2 = router.useMiddleware(factory2, factory3);

expect(router.getMiddlewareFactories()).toHaveLength(3);

// First call unsubscribe removes only factory1
unsub1();
expect(router.getMiddlewareFactories()).toHaveLength(2);
expect(router.getMiddlewareFactories()).not.toContain(factory1);
expect(router.getMiddlewareFactories()).toContain(factory2);
expect(router.getMiddlewareFactories()).toContain(factory3);

// Second call unsubscribe removes factory2 and factory3
unsub2();
expect(router.getMiddlewareFactories()).toHaveLength(0);
```

### Order After Partial Unsubscribe

```typescript
// Order preserved after removing middleware from middle
const f1 = () => transitionMiddleware;
const f2 = () => transitionErrorMiddleware;
const f3 = () => asyncMware;

const u1 = router.useMiddleware(f1);
const u2 = router.useMiddleware(f2);
const u3 = router.useMiddleware(f3);

// Remove middle one
u2();

// Order preserved: [f1, f3]
expect(router.getMiddlewareFactories()).toStrictEqual([f1, f3]);
```

### Guarantees

- Returned factories correspond to registered ones
- Result is a copy of internal state (snapshot)
- Factories retain referential equality with originals
- Method works regardless of router state (started/stopped)
- Order corresponds to registration order

---

## Migration from router5

### Version Comparison

|               | Master              | Current                                   |
| ------------- | ------------------- | ----------------------------------------- |
| **Signature** | `() => any[]`       | `() => MiddlewareFactory<Dependencies>[]` |
| **Storage**   | Array (`[]`)        | `Set` (internally), spread on return      |
| **Typing**    | No (JavaScript)     | Full TypeScript typing                    |
| **Snapshot**  | No (live reference) | Yes (new array on each call)              |

### 1. Breaking Changes

#### MEDIUM — Snapshot Instead of Live Reference

**Was (master):**

```typescript
router.getMiddlewareFactories = () => middlewareFactories;

// Original array returned — changes affect router
const factories = router.getMiddlewareFactories();
factories.push(myFactory); // Modifies router!
factories.length = 0; // Clears router's middleware!
factories.splice(0, 1); // Removes first middleware!
```

**Now (current):**

```typescript
router.getMiddlewareFactories = (): MiddlewareFactory<Dependencies>[] => {
  return [...middlewareFactories];
};

// Copy returned — changes DON'T affect router
const factories = router.getMiddlewareFactories();
factories.push(myFactory); // No effect on router
factories.length = 0; // No effect on router
factories.splice(0, 1); // No effect on router
```

**Impact:** Code that modified `getMiddlewareFactories()` result to change router state will stop working. This is an anti-pattern violating encapsulation.

### 2. Implementation Changes

#### New Functionality

- **Set-based storage**: Internally uses `Set<MiddlewareFactory>` for O(1) operations and automatic deduplication
- **Snapshot semantics**: `[...middlewareFactories]` creates new array on each call
- **Typing**: Full TypeScript typing with Dependencies generics

#### Optimizations

- **Set instead of Array**:
  - O(1) existence check (`has`) vs O(n) (`includes`)
  - O(1) deletion (`delete`) vs O(n) (`filter`)
  - Automatic deduplication
- **Iteration via spread**: More efficient Set traversal

#### Architectural Changes

- **Encapsulation**: Internal state protected from external modifications
- **Consistency**: Snapshot guarantees predictable behavior
- **Deduplication**: Set automatically prevents factory duplication

### 3. Migration Guide

#### Checklist

- [ ] Ensure `getMiddlewareFactories()` result is used only for reading
- [ ] If code modified result — use `useMiddleware()` / `clearMiddleware()` directly

#### Migration Examples

**Direct modification → Use methods**

```typescript
// ❌ Old code (worked but violated encapsulation)
const factories = router.getMiddlewareFactories();
factories.push(myFactory);

// ✅ New code — register via API
router.useMiddleware(myFactory);
```

**Cleanup via modification → clearMiddleware**

```typescript
// ❌ Old code
router.getMiddlewareFactories().length = 0;

// ✅ New code
router.clearMiddleware();
```

**Remove specific factory → unsubscribe**

```typescript
// ❌ Old code
const factories = router.getMiddlewareFactories();
const index = factories.indexOf(myFactory);
if (index !== -1) factories.splice(index, 1);

// ✅ New code — save unsubscribe on registration
const unsub = router.useMiddleware(myFactory);
// ... later
unsub();
```

**Reading — no changes**

```typescript
// ✅ Works as before
const factories = router.getMiddlewareFactories();
console.log("Count:", factories.length);
const hasFactory = factories.includes(myFactory);
```

### 4. Summary

| Category         | Status                                    |
| ---------------- | ----------------------------------------- |
| Breaking Changes | MEDIUM (snapshot instead of live ref)     |
| New typing       | ✅ Full TypeScript typing                 |
| Optimizations    | ✅ Set-based storage O(1)                 |
| Bug fixes        | ✅ Protection from external modifications |
| Deduplication    | ✅ Automatic via Set                      |

> **Maximum severity**: MEDIUM
>
> Change only affects code that modified returned array directly. This is an anti-pattern and such code is rare. For most projects, migration not required.
