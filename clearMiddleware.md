# router.clearMiddleware

## 1. Overview

- **What it does**: Removes all registered middleware from the router. After calling, the middleware chain is empty — navigation occurs without intermediate processing.
- **When to use**:
  - For complete middleware reset in tests
  - When reconfiguring the router
  - For resource cleanup before stopping the router

## 2. Signature

```typescript
router.clearMiddleware(): Router<Dependencies>
```

### Usage Examples

```typescript
// Complete middleware cleanup
router.clearMiddleware();

// Chaining (fluent interface)
router.clearMiddleware().useMiddleware(newMiddlewareFactory).start();

// Usage in tests
beforeEach(() => {
  router.clearMiddleware();
  router.useMiddleware(testMiddleware);
});

// Router reconfiguration
function reconfigureRouter() {
  router.stop();
  router.clearMiddleware();
  router.useMiddleware(newAuthMiddleware, newLoggingMiddleware);
  router.start();
}
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Purpose**: Returns router instance for chaining (fluent interface)

## 5. Side Effects

- **Collection cleanup**: Removes all entries from both internal collections:
  - `middlewareFactories` (Set) — middleware factories
  - `factoryToMiddleware` (Map) — compiled functions
- **Unsubscribe invalidation**: After `clearMiddleware()`, calling previously obtained `unsubscribe` functions will output a warning

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method                     | When to use                      |
| -------------------------- | -------------------------------- |
| `useMiddleware()`          | Register middleware              |
| `getMiddlewareFactories()` | Get list of registered factories |
| `getMiddlewareFunctions()` | Get list of compiled functions   |

## 8. Behavior

### Main Scenarios

- **Complete cleanup**: After calling, both collections (factories and functions) become empty
- **Fluent interface**: Method returns `router` for chaining
- **Idempotent**: Safe to call multiple times in a row

### Test Examples

```typescript
// Clear all middleware
router.useMiddleware(() => transitionMiddleware);

expect(router.getMiddlewareFunctions()).toHaveLength(1);
expect(router.getMiddlewareFactories()).toHaveLength(1);

router.clearMiddleware();

expect(router.getMiddlewareFunctions()).toHaveLength(0);
expect(router.getMiddlewareFactories()).toHaveLength(0);
```

### Edge Cases

- **Empty router**: Safe to call on router without middleware
- **Repeated calls**: Idempotent — multiple calls are safe
- **After unsubscribe**: Can call even if some middleware already removed via unsubscribe

### Interaction with Unsubscribe

```typescript
// Unsubscribe after clearMiddleware outputs warning
const warnSpy = vi.spyOn(console, "warn").mockImplementation(noop);

const factory = () => transitionMiddleware;
const unsub = router.useMiddleware(factory);

expect(router.getMiddlewareFactories()).toHaveLength(1);

// Clear all middleware
router.clearMiddleware();
expect(router.getMiddlewareFactories()).toHaveLength(0);

// Unsubscribe after clear — warning, but no error
expect(() => {
  unsub();
}).not.toThrowError();

expect(warnSpy).toHaveBeenCalled();
```

### Usage in Tests

```typescript
// Typical pattern in tests
describe("middleware behavior", () => {
  beforeEach(() => {
    router.clearMiddleware();
  });

  it("should execute custom middleware", () => {
    router.useMiddleware(() => customMiddleware);
    // ...
  });

  it("should handle error middleware", () => {
    router.useMiddleware(() => errorMiddleware);
    // ...
  });
});
```

### Reentrant Factory

```typescript
// Factory can call clearMiddleware during batch registration
const factory1 = () => transitionMiddleware;
const factory2 = (r: typeof router) => {
  // Clear all middleware during batch initialization
  r.clearMiddleware();
  return transitionMiddleware;
};

router.useMiddleware(factory1, factory2);

// Both factories registered (commit phase adds them back)
expect(router.getMiddlewareFactories()).toHaveLength(2);
expect(router.getMiddlewareFactories()).toContain(factory1);
expect(router.getMiddlewareFactories()).toContain(factory2);
```

### Guarantees

- All middleware completely removed from both collections
- Method is idempotent — safe for multiple calls
- Method always returns `router`
- Does not affect other router aspects (routes, plugins, state)
- Operation is atomic — either clears everything or nothing

---

## Migration from router5

### Version Comparison

|                    | Master          | Current                       |
| ------------------ | --------------- | ----------------------------- |
| **Signature**      | `() => Router`  | `() => Router<Dependencies>`  |
| **Cleanup method** | Assign `[]`     | `Set.clear()` + `Map.clear()` |
| **Typing**         | No (JavaScript) | Full TypeScript typing        |

### 1. Breaking Changes

No breaking changes.

The method contract hasn't changed — it still clears all middleware and returns the router.

### 2. Implementation Changes

#### New Functionality

- **TypeScript typing**: Return type `Router<Dependencies>`
- **Set/Map.clear()**: Using native collection methods instead of reassignment

#### Optimizations

- **Memory management**: `clear()` is more efficient for Set/Map than creating new collections
- **GC-friendly**: Doesn't create new objects, clears existing ones

#### Architectural Changes

- **Consistency**: Uses the same collections (Set/Map) as other module methods
- **Atomicity**: Both collections cleared in one place

### 3. Migration Guide

Migration not required — method contract is fully backward compatible.

### 4. Summary

| Category         | Status                                     |
| ---------------- | ------------------------------------------ |
| Breaking Changes | ✅ None                                    |
| New typing       | ✅ `Router<Dependencies>`                  |
| Optimizations    | ✅ Set/Map.clear() instead of reassignment |
| Bug fixes        | ➖ Not applicable                          |

> **Maximum severity**: ✅ NONE
>
> Method is fully backward compatible. Changes only affect internal implementation (using Set/Map instead of arrays) and adding TypeScript typing.
