# router.resetDependencies

## 1. Overview

- **What it does**: Removes all dependencies, returning the container to empty state. Idempotent operation — safe to call multiple times.
- **When to use**:
  - For complete dependency cleanup
  - In tests for isolation between test cases
  - For complete dependency reinitialization

## 2. Signature

```typescript
router.resetDependencies(): Router<Dependencies>
```

### Usage Examples

```typescript
// Complete cleanup
router.resetDependencies();
console.log(router.getDependencies()); // {}

// Fluent interface — reinitialization
router
  .resetDependencies()
  .setDependency("newService", service)
  .setDependency("analytics", analyticsService);

// In tests — isolation
afterEach(() => {
  router.resetDependencies();
});

// Complete reinitialization pattern
router.resetDependencies();
router.setDependencies({
  api: newApiClient,
  analytics: newAnalytics,
  store: newStore,
});
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Description**: Router instance for fluent interface

## 5. Side Effects

- **Removes all dependencies**: Container becomes empty
- **Effect on other methods**:
  - `getDependencies()` → `{}`
  - `hasDependency(key)` → `false` for all keys
  - `getDependency(key)` → `ReferenceError` for all keys

## 6. Possible Errors

Method **does not throw errors**. Idempotent — safe to call on empty container.

## 7. Related Methods

| Method               | When to use              |
| -------------------- | ------------------------ |
| `removeDependency()` | Remove single dependency |
| `setDependency()`    | Set after reset          |
| `setDependencies()`  | Batch set after reset    |
| `getDependencies()`  | Check reset result       |

### Comparison with removeDependency

```typescript
// removeDependency — removes one dependency
router.removeDependency("service1");
router.removeDependency("service2");

// resetDependencies — removes all at once
router.resetDependencies();
```

## 8. Behavior

### Main Scenarios

- **Removes all dependencies**: `getDependencies()` returns `{}`
- **Fluent interface**: Returns `router` for chaining
- **Idempotency**: Safe to call multiple times

### Test Examples

```typescript
// Removes all dependencies
router.setDependencies({ foo: 5, bar: "test" });
router.resetDependencies();

const deps = router.getDependencies();
expect(deps).toStrictEqual({});

// Fluent interface
const result = router.resetDependencies();
expect(result).toBe(router);

// Can set dependencies after reset
router.resetDependencies();
router.setDependency("foo", 42);
expect(router.getDependency("foo")).toBe(42);
```

### hasDependency After Reset

```typescript
router.setDependencies({ foo: 1, bar: "value" });
router.resetDependencies();

expect(router.hasDependency("foo")).toBe(false);
expect(router.hasDependency("bar")).toBe(false);
```

### Idempotency

```typescript
router.setDependencies({ foo: 1, bar: "test" });

// First reset
router.resetDependencies();
expect(router.getDependencies()).toStrictEqual({});

// Second reset — doesn't throw error
expect(() => router.resetDependencies()).not.toThrowError();
expect(router.getDependencies()).toStrictEqual({});

// Third reset — still safe
expect(() => router.resetDependencies()).not.toThrowError();
```

### Safe on Empty Container

```typescript
router.resetDependencies(); // Already empty

// Doesn't throw error
expect(() => router.resetDependencies()).not.toThrowError();
expect(router.getDependencies()).toStrictEqual({});
```

### getDependency After Reset

```typescript
router.setDependencies({ foo: 1, bar: "test" });
router.resetDependencies();

// All dependencies throw ReferenceError
expect(() => router.getDependency("foo")).toThrowError(ReferenceError);
expect(() => router.getDependency("bar")).toThrowError(ReferenceError);
```

### Special Keys

```typescript
router.setDependency("", "empty");
router.setDependency("api:v2", "colon");
router.setDependency("用户", "unicode");

router.resetDependencies();

expect(router.hasDependency("")).toBe(false);
expect(router.hasDependency("api:v2")).toBe(false);
expect(router.hasDependency("用户")).toBe(false);
```

### Complete Reinitialization Pattern

```typescript
// Initial setup
router.setDependencies({ foo: 1, bar: "old" });

// Complete reinitialization with fluent interface
const result = router
  .resetDependencies()
  .setDependency("baz", "new1")
  .setDependency("qux", "new2");

expect(result).toBe(router);

// Old dependencies removed
expect(router.hasDependency("foo")).toBe(false);
expect(router.hasDependency("bar")).toBe(false);

// New dependencies set
expect(router.getDependency("baz")).toBe("new1");
expect(router.getDependency("qux")).toBe("new2");
```

### Falsy Values Are Also Removed

```typescript
router.setDependency("foo", 0);
router.setDependency("bar", null);
router.setDependency("baz", false);

router.resetDependencies();

expect(router.hasDependency("foo")).toBe(false);
expect(router.hasDependency("bar")).toBe(false);
expect(router.hasDependency("baz")).toBe(false);
```

### Test Isolation Pattern

```typescript
// Test 1
router.setDependency("testDep1", "value1");
expect(router.hasDependency("testDep1")).toBe(true);

// Cleanup between tests
router.resetDependencies();

// Test 2 — doesn't see dependencies from test 1
expect(router.hasDependency("testDep1")).toBe(false);

router.setDependency("testDep2", "value2");
expect(router.hasDependency("testDep2")).toBe(true);

// Cleanup
router.resetDependencies();
expect(router.hasDependency("testDep2")).toBe(false);
```

### Edge Cases

- **Empty container**: Safe to call
- **Multiple calls**: Idempotent
- **Special keys**: `""`, Unicode, special characters — all removed
- **Falsy values**: `0`, `null`, `false` — all removed
- **After reset**: Can set new dependencies

### Guarantees

- Fluent interface (returns router)
- Idempotency — safe to call on empty container
- All dependencies removed (including falsy values)
- All special keys removed (Unicode, empty string, special characters)
- Can set new dependencies after reset
- Integration with hasDependency, getDependency, getDependencies

---

## Migration from router5

✨ **New method.** Not present in master branch.

### Equivalent in master

In master version, complete dependency reset was done through manual removal of all keys:

```typescript
// Master: manual reset via mutation
const deps = router.getDependencies();
Object.keys(deps).forEach((key) => {
  delete deps[key];
});

// Or recreating router (heavyweight)
router = createRouter(routes, options, {});
```

**Problems with master approach:**

| Problem                      | Description                                   |
| ---------------------------- | --------------------------------------------- |
| **No reset API**             | Required manual cleanup                       |
| **Verbosity**                | Iteration over keys + delete                  |
| **Unsafe**                   | Mutation of internal object                   |
| **No fluent interface**      | Cannot use in chain                           |
| **Prototype pollution risk** | `delete deps.__proto__` potentially dangerous |

### New Method Advantages

| Aspect               | Master (manual cleanup)   | Current (`resetDependencies()`) |
| -------------------- | ------------------------- | ------------------------------- |
| **API**              | Manual iteration + delete | Single method                   |
| **Fluent interface** | ❌ No                     | ✅ Yes                          |
| **Idempotency**      | ❌ Unsafe on empty        | ✅ Safe                         |
| **TypeScript**       | `any`                     | `Router<Dependencies>`          |
| **Security**         | Prototype pollution risk  | ✅ Safe iteration               |

### Migration from master

```typescript
// ❌ Was (master) — manual cleanup via mutation
const deps = router.getDependencies();
Object.keys(deps).forEach((key) => {
  delete deps[key];
});

// ✅ Now — single method
router.resetDependencies();

// ❌ Was (master) — no call chaining
const deps = router.getDependencies();
Object.keys(deps).forEach((key) => delete deps[key]);
router.setDependency("new", value);

// ✅ Now — fluent interface
router.resetDependencies().setDependency("new", value);

// ❌ Was (master) — recreating router for reset
router = createRouter(routes, options, {});

// ✅ Now — reset without recreating
router.resetDependencies();
```

### Test Isolation Pattern

```typescript
// ❌ Was (master)
afterEach(() => {
  const deps = router.getDependencies();
  Object.keys(deps).forEach((key) => delete deps[key]);
});

// ✅ Now
afterEach(() => {
  router.resetDependencies();
});
```

### Summary

| Category         | Status                         |
| ---------------- | ------------------------------ |
| Breaking Changes | ✅ None (new method)           |
| Fluent interface | ✅ Returns router              |
| Idempotency      | ✅ Safe on empty container     |
| TypeScript       | ✅ `Router<Dependencies>`      |
| Security         | ✅ Safe iteration via for...in |

> **Maximum severity**: ✅ No breaking changes
>
> This is a **new method** replacing the pattern of manual cleanup via mutating `getDependencies()`.
>
> Advantages:
>
> - Single method instead of iteration over keys
> - Fluent interface for call chaining
> - Idempotency — safe to call on empty container
> - Convenient test isolation pattern
