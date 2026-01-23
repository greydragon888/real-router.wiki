# router.getDependencies

## 1. Overview

- **What it does**: Returns a copy of the object with all dependencies. Each call creates a new object to protect internal state from structural mutations.
- **When to use**:
  - For retrieving all dependencies in one call
  - For debugging and inspecting state
  - For passing dependencies to external code without risk of structural damage

## 2. Signature

```typescript
router.getDependencies(): Partial<Dependencies>
```

### Usage Examples

```typescript
// Get all dependencies
const deps = router.getDependencies();
console.log(deps); // { apiClient: ApiClient, analytics: Analytics, store: Store }

// Debugging
console.log("Registered dependencies:", Object.keys(router.getDependencies()));

// Destructuring
const { apiClient, analytics } = router.getDependencies();

// Check count
const count = Object.keys(router.getDependencies()).length;
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `Partial<Dependencies>`
- **Description**: Shallow copy of dependencies object
- **Empty result**: `{}` if no dependencies

### Shallow Copy Semantics

Method returns **shallow copy**:

| Aspect           | Protection                                                            |
| ---------------- | --------------------------------------------------------------------- |
| Object structure | ✅ Protected (add/delete don't affect router)                         |
| Value contents   | ❌ Not protected (mutations to dependency objects visible everywhere) |

```typescript
const service = { count: 0 };
router.setDependency("service", service);

const deps = router.getDependencies();

// Structure is protected
deps.newKey = "value"; // Does NOT add dependency to router
delete deps.service; // Does NOT remove dependency from router

// Contents are NOT protected
deps.service.count = 42; // CHANGES original service
```

## 5. Side Effects

Method has no side effects — it's a pure function (getter).

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method                | When to use                                         |
| --------------------- | --------------------------------------------------- |
| `getDependency()`     | Get one dependency (with ReferenceError on absence) |
| `hasDependency()`     | Check existence                                     |
| `setDependency()`     | Set dependency                                      |
| `setDependencies()`   | Batch set                                           |
| `resetDependencies()` | Clear all dependencies                              |

### Comparison with getDependency

```typescript
// getDependency — one dependency, error if missing
const api = router.getDependency("api"); // ReferenceError if missing

// getDependencies — all dependencies, no errors
const deps = router.getDependencies();
const api = deps.api; // undefined if missing (no error)
```

## 8. Behavior

### Main Scenarios

- **Returns shallow copy**: Structure protection from mutations
- **New object on each call**: Different references
- **Empty object when none**: `{}` after `resetDependencies()`

### Test Examples

```typescript
// Shallow copy of all dependencies
const deps = router.getDependencies();
expect(deps).toStrictEqual({ foo: 1 });
expect(deps).not.toBe(router.getDependencies()); // Different objects

// New object on each call
const deps1 = router.getDependencies();
const deps2 = router.getDependencies();
expect(deps1).toStrictEqual(deps2);
expect(deps1).not.toBe(deps2);

// Empty object after reset
router.resetDependencies();
const deps = router.getDependencies();
expect(deps).toStrictEqual({});
```

### Falsy Values

```typescript
// 0, null copied correctly
router.setDependency("foo", 0);
router.setDependency("bar", null);

const deps = router.getDependencies();
expect(deps.foo).toBe(0);
expect(deps.bar).toBe(null);
```

### Structure Protection

```typescript
const service = { baseUrl: "http://api.com" };
router.setDependency("service", service);

const deps = router.getDependencies();

// Structure mutations do NOT affect router
deps.newKey = "value";
expect(router.hasDependency("newKey")).toBe(false);

delete deps.service;
expect(router.hasDependency("service")).toBe(true);
```

### Shallow Copy — Contents Not Protected

```typescript
const service = { baseUrl: "http://api.com" };
router.setDependency("service", service);

const deps = router.getDependencies();

// Content mutations ARE visible everywhere (shallow copy)
deps.service.baseUrl = "http://new.com";
expect(service.baseUrl).toBe("http://new.com");
```

### Integration with Other Methods

```typescript
// After setDependency
router.setDependency("bar", "new value");
const deps = router.getDependencies();
expect(deps.bar).toBe("new value");

// After removeDependency
router.removeDependency("foo");
const deps = router.getDependencies();
expect(deps.foo).toBeUndefined();
```

### Edge Cases

- **Empty dependencies**: Returns `{}`
- **Falsy values**: `0`, `null`, `false` copied correctly
- **Dependency objects**: Shallow copy — object mutations visible everywhere
- **New object on each call**: Protection from caching reference

### Guarantees

- Each call returns new object (structure mutation protection)
- Object structure is protected (add/delete don't affect router)
- Dependency object contents are original references
- Works with falsy values (0, null, false)
- Returns `{}` when no dependencies

---

## Migration from router5

### Version Comparison

|                         | Master                              | Current                                       |
| ----------------------- | ----------------------------------- | --------------------------------------------- |
| **Signature**           | `() => Dependencies`                | `() => Partial<Dependencies>`                 |
| **Return value**        | Direct reference to internal object | ✅ Shallow copy (`{ ...routerDependencies }`) |
| **Mutation protection** | ❌ No                               | ✅ Structure protected                        |
| **TypeScript**          | JavaScript (no types)               | ✅ `Partial<Dependencies>`                    |

### 1. Breaking Changes

| Severity  | What Changed        | Was             | Now               | Impact                               |
| --------- | ------------------- | --------------- | ----------------- | ------------------------------------ |
| 🟡 MEDIUM | Structure mutations | Affected router | Don't affect      | Code relying on mutations will break |
| 🟢 LOW    | Reference equality  | Same reference  | Different objects | `deps1 === deps2` now `false`        |

### Examples

```typescript
// ❌ Code that will break (structure mutations)
const deps = router.getDependencies();
deps.newService = myService; // In master added dependency!
// In current version: mutating copy, router not affected

// ❌ Code that will break (reference equality)
const deps1 = router.getDependencies();
const deps2 = router.getDependencies();
if (deps1 === deps2) {
  // Now always false!
  // ...
}

// ✅ Code after migration (adding dependency)
router.setDependency("newService", myService);

// ✅ Code after migration (content comparison)
const deps1 = router.getDependencies();
const deps2 = router.getDependencies();
expect(deps1).toStrictEqual(deps2); // Compare by content
```

### 2. Implementation Changes

**Problems:**

- **Direct reference**: Returns internal storage object
- **Mutations affect router**: `getDependencies().foo = bar` changes internal state
- **Unsafe**: External code can accidentally break router
- **Deleting dependencies**: `delete getDependencies().foo` removes dependency

**Improvements:**

- **Shallow copy**: Each call creates new object
- **Structure protection**: Add/delete don't affect router
- **Safety**: Can pass result to third-party code
- **TypeScript**: `Partial<Dependencies>` for type safety

### 3. Migration Guide

#### Checklist

- [ ] Replace `getDependencies().key = value` with `setDependency("key", value)`
- [ ] Replace `delete getDependencies().key` with `removeDependency("key")`
- [ ] Replace `===` checks with `toStrictEqual()` or content comparison
- [ ] Check code caching reference to `getDependencies()`

#### Migration Examples

```typescript
// ❌ Was (adding via mutation)
const deps = router.getDependencies();
deps.analytics = analyticsService;

// ✅ Now
router.setDependency("analytics", analyticsService);

// ❌ Was (deleting via mutation)
const deps = router.getDependencies();
delete deps.analytics;

// ✅ Now
router.removeDependency("analytics");

// ❌ Was (caching reference)
const deps = router.getDependencies();
// ... later
deps.newKey = value; // Worked in master

// ✅ Now
router.setDependency("newKey", value); // Explicit API
```

### 4. Summary

| Category            | Status                                      |
| ------------------- | ------------------------------------------- |
| Breaking Changes    | 🟡 MEDIUM (structure mutations don't work)  |
| Mutation protection | ✅ Shallow copy                             |
| TypeScript          | ✅ `Partial<Dependencies>`                  |
| Reference equality  | ⚠️ Changed (different objects on each call) |

> **Maximum severity**: 🟡 MEDIUM
>
> **Main change**: Mutations to returned object no longer affect router.
>
> Code adding/deleting dependencies via `getDependencies().key = value` or `delete getDependencies().key` will break. Use `setDependency()` and `removeDependency()` instead.
>
> **Positive change**: Now safe to pass `getDependencies()` result to external code without risk of damaging router's internal state.
