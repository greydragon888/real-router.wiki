# router.removeDependency

## 1. Overview

- **What it does**: Removes a dependency by name. When attempting to remove a non-existent dependency, outputs a warning but doesn't throw an error (idempotency).
- **When to use**:
  - For removing unnecessary dependencies
  - During resource cleanup
  - For safe removal without checking existence

## 2. Signature

```typescript
router.removeDependency(dependencyName: keyof Dependencies): Router<Dependencies>
```

### Usage Examples

```typescript
// Remove dependency
router.removeDependency("tempService");

// Fluent interface
router
  .setDependency("temp", service)
  .removeDependency("oldService")
  .setDependency("newService", newService);

// Safe cleanup (without existence check)
const cleanupDeps = ["cache", "tempLogger", "devTools"];
cleanupDeps.forEach((dep) => router.removeDependency(dep));

// After removal
router.hasDependency("tempService"); // false
router.getDependency("tempService"); // ReferenceError
```

## 3. Parameters

### `dependencyName` (required)

- **Type**: `keyof Dependencies`
- **Purpose**: Name of dependency to remove
- **Allowed values**: Any string (including empty)
- **Behavior on non-existent**: Console warning, no error

### Behavior for Different Values

| Value               | Behavior                  |
| ------------------- | ------------------------- |
| Existing key        | ✅ Removed                |
| Non-existing key    | ⚠️ console.warn, no error |
| `""` (empty string) | ✅ Valid key              |
| `123` (number)      | ⚠️ Warning (coercion)     |
| `null`              | ⚠️ Warning (coercion)     |
| `undefined`         | ⚠️ Warning (coercion)     |

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Description**: Router instance for fluent interface

## 5. Side Effects

- **Dependency removal**: Dependency is removed from internal storage
- **Warning**: `console.warn` when attempting to remove non-existent dependency
  - Format: `[router.removeDependency] Attempted to remove non-existent dependency: "{type}"`

## 6. Possible Errors

Method **does not throw errors** — this is part of the design for idempotency.

| Condition               | Behavior                       |
| ----------------------- | ------------------------------ |
| Non-existent dependency | `console.warn`, no error       |
| Invalid name type       | `console.warn` (type coercion) |

## 7. Related Methods

| Method                | When to use                             |
| --------------------- | --------------------------------------- |
| `hasDependency()`     | Check before removal (to avoid warning) |
| `setDependency()`     | Set dependency                          |
| `getDependency()`     | Get dependency                          |
| `resetDependencies()` | Remove all dependencies                 |

### Idempotency vs hasDependency

```typescript
// Option 1: Safe removal (idempotency)
// Warning if doesn't exist, but no error
router.removeDependency("maybeNotExist");

// Option 2: Check before removal (no warning)
if (router.hasDependency("maybeNotExist")) {
  router.removeDependency("maybeNotExist");
}
```

## 8. Behavior

### Main Scenarios

- **Removes existing dependency**: `hasDependency()` returns `false` after removal
- **Fluent interface**: Returns `router` for chaining
- **Idempotency**: Safe to call multiple times

### Test Examples

```typescript
// Remove existing dependency
router.removeDependency("foo");
expect(router.hasDependency("foo")).toBe(false);
expect(() => router.getDependency("foo")).toThrowError(ReferenceError);

// Fluent interface
const result = router.removeDependency("foo");
expect(result).toBe(router);

// Warning for non-existent
const warnSpy = vi.spyOn(console, "warn");
router.removeDependency("nonexistent");
expect(warnSpy).toHaveBeenCalledWith(
  expect.stringContaining("[router.removeDependency]"),
);
expect(warnSpy).toHaveBeenCalledWith(
  expect.stringContaining(
    'Attempted to remove non-existent dependency: "string"',
  ),
);
```

### Idempotency

```typescript
const warnSpy = vi.spyOn(console, "warn");

// First removal — success
router.removeDependency("foo");
expect(router.hasDependency("foo")).toBe(false);

// Second removal — warning, but no error
router.removeDependency("foo");
expect(warnSpy).toHaveBeenCalled();

// Third removal — still safe
router.removeDependency("foo");

// Two warnings (second and third removal)
expect(warnSpy).toHaveBeenCalledTimes(2);
```

### Multiple Removals

```typescript
router.setDependency("bar", "value");
router.removeDependency("foo");
router.removeDependency("bar");

const deps = router.getDependencies();
expect(deps).toStrictEqual({});
```

### Type Coercion for Non-Strings

```typescript
const warnSpy = vi.spyOn(console, "warn");

// Number — warning
router.removeDependency(123);
expect(warnSpy).toHaveBeenCalledWith(
  expect.stringContaining("Attempted to remove non-existent dependency"),
);

// null — warning
router.removeDependency(null);
// ...

// undefined — warning
router.removeDependency(undefined);
// ...
```

### Empty String as Valid Key

```typescript
router.setDependency("", "empty-key-value");
expect(router.hasDependency("")).toBe(true);

router.removeDependency("");
expect(router.hasDependency("")).toBe(false);
```

### Fluent Chaining

```typescript
const result = router
  .setDependency("temp1", "value1")
  .setDependency("temp2", "value2")
  .removeDependency("temp1")
  .setDependency("temp3", "value3")
  .removeDependency("temp2");

expect(result).toBe(router);
expect(router.hasDependency("temp1")).toBe(false);
expect(router.hasDependency("temp2")).toBe(false);
expect(router.hasDependency("temp3")).toBe(true);
```

### Safe Cleanup Pattern

```typescript
const warnSpy = vi.spyOn(console, "warn");

// Cleanup without existence check
const cleanupDeps = ["dep1", "dep2", "dep3"];

router.setDependency("dep1", 1);
// dep2 and dep3 don't exist

// Doesn't throw error
expect(() => {
  cleanupDeps.forEach((dep) => router.removeDependency(dep));
}).not.toThrowError();

// Warnings for non-existent (dep2 and dep3)
expect(warnSpy).toHaveBeenCalledTimes(2);
```

### Edge Cases

- **Empty string `""`**: Valid key
- **Repeated removal**: Idempotent (warning, not error)
- **Type coercion**: Non-strings converted, warning output
- **Integration with getDependencies**: Removed keys don't appear in result

### Guarantees

- Fluent interface (returns router)
- Idempotency — safe to call multiple times
- Warning for non-existent (informative without breaking)
- Type coercion with warning (not error)
- Empty string as key support
- Integration with hasDependency, getDependency, getDependencies

---

## Migration from router5

✨ **New method.** Not present in master branch.

### Equivalent in master

In master version, dependency removal was done through mutating the `getDependencies()` object:

```typescript
// Master: removal via mutation
const deps = router.getDependencies();
delete deps.myService; // Direct mutation of internal object
```

**Problems with master approach:**

| Problem                      | Description                                   |
| ---------------------------- | --------------------------------------------- |
| **No removal API**           | Required mutation via `delete`                |
| **No validation**            | Silent removal of non-existent keys           |
| **No fluent interface**      | Cannot use in chain                           |
| **No warnings**              | No notification on erroneous removal          |
| **Prototype pollution risk** | `delete deps.__proto__` potentially dangerous |

### New Method Advantages

| Aspect               | Master (`delete getDependencies()[key]`) | Current (`removeDependency(key)`)    |
| -------------------- | ---------------------------------------- | ------------------------------------ |
| **API**              | Object mutation                          | Explicit method                      |
| **Fluent interface** | ❌ No                                    | ✅ Yes                               |
| **Idempotency**      | ❌ Silent                                | ✅ With warning                      |
| **TypeScript**       | `any`                                    | `keyof Dependencies`                 |
| **Security**         | Prototype pollution risk                 | ✅ Object.hasOwn protection          |
| **Integration**      | Manual                                   | ✅ With hasDependency, getDependency |

### Migration from master

```typescript
// ❌ Was (master) — object mutation
const deps = router.getDependencies();
delete deps.tempService;

// ✅ Now — explicit API
router.removeDependency("tempService");

// ❌ Was (master) — no call chaining
const deps = router.getDependencies();
delete deps.service1;
delete deps.service2;
router.setDependency("newService", service);

// ✅ Now — fluent interface
router
  .removeDependency("service1")
  .removeDependency("service2")
  .setDependency("newService", service);

// ❌ Was (master) — no existence check
// Silently does nothing
delete deps.nonexistent;

// ✅ Now — warning
router.removeDependency("nonexistent");
// console.warn: [router.removeDependency] Attempted to remove...
```

### Summary

| Category         | Status                                  |
| ---------------- | --------------------------------------- |
| Breaking Changes | ✅ None (new method)                    |
| Fluent interface | ✅ Returns router                       |
| Idempotency      | ✅ With warning                         |
| TypeScript       | ✅ `keyof Dependencies`                 |
| Security         | ✅ Object.hasOwn + prototype protection |

> **Maximum severity**: ✅ No breaking changes
>
> This is a **new method** replacing the pattern `delete getDependencies()[key]`.
>
> Advantages:
>
> - Explicit API instead of mutation
> - Fluent interface for call chaining
> - Warnings when removing non-existent dependencies
> - Type safety through TypeScript
> - Prototype pollution protection
