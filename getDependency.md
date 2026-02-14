# router.getDependency

## 1. Overview

- **What it does**: Returns a dependency by name. Throws `ReferenceError` if dependency is not found.
- **When to use**:
  - For retrieving services, API clients, analytics and other dependencies
  - In middleware and plugins for accessing external services
  - When the dependency is required — error on absence is desirable

## 2. Signature

```typescript
router.getDependency<K extends keyof Dependencies>(dependencyName: K): Dependencies[K]
```

### Usage Examples

```typescript
// Get dependency
const apiClient = router.getDependency("apiClient");
const analytics = router.getDependency("analytics");

// Use in middleware
const canActivate = (toState, fromState) => {
  const authService = router.getDependency("authService");
  if (authService.isAuthenticated()) {
    return true;
  } else {
    return router.makeState("login", {}, "/login");
  }
};

// Type-safe retrieval
interface AppDependencies {
  api: ApiClient;
  analytics: Analytics;
  store: Store;
}
const router = createRouter<AppDependencies>(routes);
const api = router.getDependency("api"); // Type: ApiClient
```

## 3. Parameters

### `dependencyName` (required)

- **Type**: `K extends keyof Dependencies`
- **Purpose**: Name of dependency to retrieve
- **Allowed values**: String (any Unicode, including empty string)
- **On error**:
  - `TypeError` — if not string: `dependency name must be a string, got {type}`
  - `ReferenceError` — if not found: `dependency "{name}" not found`

### Name Characteristics

| Value               | Result                                   |
| ------------------- | ---------------------------------------- |
| `"apiClient"`       | ✅ Normal name                           |
| `""` (empty string) | ✅ Valid                                 |
| `"日本語"`          | ✅ Unicode supported                     |
| `"key with spaces"` | ✅ Spaces allowed                        |
| `"__proto__"`       | ✅ Safe (prototype pollution protection) |
| `123` (number)      | ❌ TypeError                             |
| `null`              | ❌ TypeError                             |

## 4. Return Value

- **Type**: `Dependencies[K]` — exact dependency type
- **Success**: Dependency value (live reference, not a copy)
- **Failure**: Throws `ReferenceError`

### Important: Live References

Method returns **original reference** to object, not a copy:

```typescript
const service = { count: 0 };
router.setDependency("service", service);

const ref1 = router.getDependency("service");
const ref2 = router.getDependency("service");

ref1 === ref2; // true (same reference)
ref1 === service; // true (original)

ref1.count = 42; // Mutation
ref2.count; // 42 — change visible everywhere
```

## 5. Side Effects

Method has no side effects — it's a pure function (getter).

## 6. Possible Errors

| Condition                   | Error Type       | Message                                                                |
| --------------------------- | ---------------- | ---------------------------------------------------------------------- |
| `dependencyName` not string | `TypeError`      | `[router.getDependency]: dependency name must be a string, got {type}` |
| Dependency not found        | `ReferenceError` | `[router.getDependency]: dependency "{name}" not found`                |

### Error Examples

```typescript
// TypeError: not a string
router.getDependency(123);
// TypeError: [router.getDependency]: dependency name must be a string, got number

router.getDependency(null);
// TypeError: [router.getDependency]: dependency name must be a string, got object

// ReferenceError: not found
router.getDependency("nonexistent");
// ReferenceError: [router.getDependency]: dependency "nonexistent" not found
```

## 7. Related Methods

| Method               | When to use                        |
| -------------------- | ---------------------------------- |
| `hasDependency()`    | Check existence (without error)    |
| `setDependency()`    | Set dependency                     |
| `getDependencies()`  | Get all dependencies (object copy) |
| `removeDependency()` | Remove dependency                  |

### Comparison with hasDependency

```typescript
// getDependency — throws error
try {
  const service = router.getDependency("maybeNotExist");
} catch (e) {
  // Handle error
}

// hasDependency — safe check
if (router.hasDependency("maybeNotExist")) {
  const service = router.getDependency("maybeNotExist");
}
```

## 8. Behavior

### Main Scenarios

- **Returns dependency by name**: Direct access to registered dependency
- **ReferenceError for non-existent**: Explicit error instead of `undefined`
- **Live references**: Object mutations visible everywhere

### Test Examples

```typescript
// Basic usage
router.setDependency("foo", 1);
expect(router.getDependency("foo")).toBe(1);

// Error for non-existent
expect(() => router.getDependency("nonexistent")).toThrowError(ReferenceError);
expect(() => router.getDependency("nonexistent")).toThrowError(
  '[router.getDependency]: dependency "nonexistent" not found',
);

// TypeError for invalid name
expect(() => router.getDependency(123)).toThrowError(TypeError);
expect(() => router.getDependency(123)).toThrowError(
  "[router.getDependency]: dependency name must be a string, got number",
);
```

### Falsy Values

```typescript
// 0, null, false — returned correctly
router.setDependency("foo", 0);
expect(router.getDependency("foo")).toBe(0);

router.setDependency("bar", null);
expect(router.getDependency("bar")).toBe(null);

router.setDependency("baz", false);
expect(router.getDependency("baz")).toBe(false);
```

### Live References

```typescript
const service = { baseUrl: "http://api.com", count: 0 };
router.setDependency("service", service);

const ref1 = router.getDependency("service");
const ref2 = router.getDependency("service");

// Same reference
expect(ref1).toBe(ref2);
expect(ref1).toBe(service);

// Mutations visible everywhere
ref1.baseUrl = "http://new.com";
expect(ref2.baseUrl).toBe("http://new.com");
expect(service.baseUrl).toBe("http://new.com");
```

### Case Sensitivity

```typescript
const api1 = { name: "API1" };
const api2 = { name: "API2" };

router.setDependency("API", api1);
router.setDependency("api", api2);

expect(router.getDependency("API")).toBe(api1);
expect(router.getDependency("api")).toBe(api2);
expect(router.getDependency("API")).not.toBe(api2);
```

### Edge Cases

- **Empty string `""`**: Valid dependency name
- **Unicode keys**: Supported (`日本語`, `emoji🚀`, `cyrillic`)
- **Long keys**: No restrictions (10,000+ characters)
- **Spaces and special chars**: `"key with spaces"`, `"key\twith\ttabs"`
- **Prototype-related keys**: Work safely (`__proto__`, `constructor`, `hasOwnProperty`)
- **After removeDependency**: Throws `ReferenceError`

### Prototype Pollution Protection

```typescript
// These keys are safe due to Object.create(null) storage
router.setDependency("__proto__", "proto-value");
router.setDependency("constructor", "constructor-value");
router.setDependency("hasOwnProperty", "hasOwn-value");

expect(router.getDependency("__proto__")).toBe("proto-value");
expect(router.getDependency("constructor")).toBe("constructor-value");
expect(router.getDependency("hasOwnProperty")).toBe("hasOwn-value");
```

### Guarantees

- Name type validation (strings only)
- ReferenceError for non-existent dependencies
- Returns live references (not copies)
- Case-sensitive names
- Unicode and special character support
- Prototype pollution protection
- Works with falsy values (0, null, false)

---

## Migration from router5

**New method.** Not present in master branch.

### Equivalent in master

In master version, retrieving dependencies used only `getDependencies()` method returning the whole object:

```typescript
// Master: get all dependencies
router.getDependencies = () => routerDependencies;

// Usage in master
const deps = router.getDependencies();
const apiClient = deps.apiClient; // Direct property access
```

**Master approach problems:**

| Problem                   | Description                                           |
| ------------------------- | ----------------------------------------------------- |
| **No type safety**        | `deps.apiClient` could be `undefined` without warning |
| **No validation**         | Typo in dependency name silently returns `undefined`  |
| **Direct storage access** | Possible mutation of internal state                   |
| **No contract**           | Unclear whether dependency exists                     |

### New Method Advantages

| Aspect                  | Master (`getDependencies()[key]`) | Current (`getDependency(key)`) |
| ----------------------- | --------------------------------- | ------------------------------ |
| **Typing**              | `any` or `unknown`                | `Dependencies[K]` — exact type |
| **Non-existent key**    | `undefined` (silent)              | `ReferenceError` (explicit)    |
| **Name validation**     | No                                | `TypeError` for non-strings    |
| **Typos**               | Silent                            | TypeScript compilation error   |
| **Prototype pollution** | Possible                          | Protected                      |

### Migration from master

```typescript
// ❌ Was (master)
const deps = router.getDependencies();
const api = deps.apiClient;  // Could be undefined
if (api) {
  api.fetch(...);
}

// ✅ Now (current version)
const api = router.getDependency("apiClient");  // ReferenceError if missing
api.fetch(...);  // Guaranteed to exist

// Or with check
if (router.hasDependency("apiClient")) {
  const api = router.getDependency("apiClient");
  api.fetch(...);
}
```

### Summary

| Category         | Status                                                         |
| ---------------- | -------------------------------------------------------------- |
| Breaking Changes | ✅ None (new method)                                           |
| Type safety      | ✅ Generics `<K extends keyof Dependencies>`                   |
| Validation       | ✅ `TypeError` for non-strings, `ReferenceError` for not found |
| Security         | ✅ Prototype pollution protection                              |

> **Maximum severity**: ✅ No breaking changes
>
> This is a **new method** adding a type-safe way to retrieve individual dependencies with explicit errors on absence.
