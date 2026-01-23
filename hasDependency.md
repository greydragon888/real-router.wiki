# router.hasDependency

## 1. Overview

- **What it does**: Checks if a dependency exists by name. Returns `true` if the dependency is registered, `false` if not.
- **When to use**:
  - For checking dependency existence before use
  - For conditional logic based on dependency availability
  - For avoiding `ReferenceError` from `getDependency()`

## 2. Signature

```typescript
router.hasDependency(dependencyName: keyof Dependencies): boolean
```

### Usage Examples

```typescript
// Basic check
if (router.hasDependency("analytics")) {
  const analytics = router.getDependency("analytics");
  analytics.trackEvent("Router started");
}

// Conditional initialization
if (!router.hasDependency("cache")) {
  router.setDependency("cache", new CacheService());
}

// Check before removal (to avoid warning)
if (router.hasDependency("tempService")) {
  router.removeDependency("tempService");
}

// Feature detection
const features = {
  hasAnalytics: router.hasDependency("analytics"),
  hasDevTools: router.hasDependency("devTools"),
  hasCache: router.hasDependency("cache"),
};
```

## 3. Parameters

### `dependencyName` (required)

- **Type**: `keyof Dependencies`
- **Purpose**: Name of dependency to check
- **Allowed values**: Any string (including empty, Unicode, emoji)
- **Type coercion**: Non-strings are converted to strings (`123` → `"123"`, `null` → `"null"`)

### Behavior for Different Values

| Value                  | Result             |
| ---------------------- | ------------------ |
| Existing key           | `true`             |
| Non-existing key       | `false`            |
| Key with value `0`     | `true`             |
| Key with value `null`  | `true`             |
| Key with value `false` | `true`             |
| `""` (empty string)    | ✅ Valid key       |
| `"用户"` (Unicode)     | ✅ Valid key       |
| `"🚀"` (emoji)         | ✅ Valid key       |
| `123` (number)         | Coercion → `"123"` |

## 4. Return Value

- **Type**: `boolean`
- **`true`**: Dependency exists (including falsy values: `0`, `null`, `false`)
- **`false`**: Dependency is not registered

### Important: Falsy Values

`hasDependency` returns `true` for **any** registered value, including falsy:

```typescript
router.setDependency("count", 0);
router.setDependency("disabled", false);
router.setDependency("empty", null);

router.hasDependency("count"); // true (value is 0)
router.hasDependency("disabled"); // true (value is false)
router.hasDependency("empty"); // true (value is null)
```

## 5. Side Effects

Method has no side effects — it's a pure function (predicate).

## 6. Possible Errors

Method **does not throw errors**. Always returns `boolean`.

## 7. Related Methods

| Method               | When to use                                       |
| -------------------- | ------------------------------------------------- |
| `getDependency()`    | Get dependency (with ReferenceError if not found) |
| `setDependency()`    | Set dependency                                    |
| `removeDependency()` | Remove dependency                                 |
| `getDependencies()`  | Get all dependencies                              |

### Comparison with getDependency

```typescript
// getDependency — throws ReferenceError
try {
  const service = router.getDependency("maybeNotExist");
} catch (e) {
  // Handle error
}

// hasDependency — safe check
if (router.hasDependency("maybeNotExist")) {
  const service = router.getDependency("maybeNotExist");
  // Guaranteed no error
}
```

## 8. Behavior

### Main Scenarios

- **true for existing**: Dependency is registered
- **false for non-existing**: Dependency not found
- **true for falsy values**: 0, null, false — still exist

### Test Examples

```typescript
// true if exists
expect(router.hasDependency("foo")).toBe(true);

// false if doesn't exist
expect(router.hasDependency("nonexistent")).toBe(false);

// false after removal
router.removeDependency("foo");
expect(router.hasDependency("foo")).toBe(false);
```

### Falsy Values

```typescript
// 0 — exists
router.setDependency("foo", 0);
expect(router.hasDependency("foo")).toBe(true);

// null — exists
router.setDependency("bar", null);
expect(router.hasDependency("bar")).toBe(true);

// false — exists
router.setDependency("foo", false);
expect(router.hasDependency("foo")).toBe(true);
```

### Type Coercion

```typescript
// Numbers coerced to strings
expect(router.hasDependency(123)).toBe(false);

router.setDependency("123", "value");
expect(router.hasDependency(123)).toBe(true); // 123 → "123"

// null coerced to "null"
expect(router.hasDependency(null)).toBe(false);

router.setDependency("null", "value");
expect(router.hasDependency(null)).toBe(true); // null → "null"

// undefined coerced to "undefined"
expect(router.hasDependency(undefined)).toBe(false);

router.setDependency("undefined", "value");
expect(router.hasDependency(undefined)).toBe(true); // undefined → "undefined"
```

### Case Sensitivity

```typescript
router.setDependency("API", api1);
router.setDependency("api", api2);

expect(router.hasDependency("API")).toBe(true);
expect(router.hasDependency("api")).toBe(true);
expect(router.hasDependency("Api")).toBe(false); // Case-sensitive
```

### Empty String

```typescript
expect(router.hasDependency("")).toBe(false);

router.setDependency("", "empty-key-value");
expect(router.hasDependency("")).toBe(true);
```

### Integration with Other Methods

```typescript
// With setDependency
expect(router.hasDependency("bar")).toBe(false);
router.setDependency("bar", "new value");
expect(router.hasDependency("bar")).toBe(true);

// With resetDependencies
router.setDependencies({ foo: 1, bar: "value" });
expect(router.hasDependency("foo")).toBe(true);
expect(router.hasDependency("bar")).toBe(true);

router.resetDependencies();
expect(router.hasDependency("foo")).toBe(false);
expect(router.hasDependency("bar")).toBe(false);
```

### Unicode and Special Characters

```typescript
router.setDependency("api:v2", "value");
expect(router.hasDependency("api:v2")).toBe(true);

router.setDependency("用户", "user");
expect(router.hasDependency("用户")).toBe(true);

router.setDependency("🚀", "rocket");
expect(router.hasDependency("🚀")).toBe(true);
```

### Edge Cases

- **Empty string `""`**: Valid key
- **Unicode and emoji**: Supported
- **Special characters**: `"api:v2"`, `"key.with.dots"` — work fine
- **Case-sensitive**: `"API"` ≠ `"api"`
- **Type coercion**: Non-strings are converted
- **Falsy values**: `0`, `null`, `false` — return `true`

### Guarantees

- Always returns `boolean` (never throws)
- Works with falsy values (0, null, false)
- Case-sensitive checking
- Unicode, emoji, special characters support
- Type coercion for non-strings
- Uses `Object.hasOwn()` for prototype pollution protection

---

## Migration from router5

✨ **New method.** Not present in master branch.

### Equivalent in master

In master version, checking dependency existence was done through:

```typescript
// Master: check via object access
const deps = router.getDependencies();
const exists = deps.myService !== undefined;

// Or via in operator
const exists = "myService" in router.getDependencies();
```

**Problems with master approach:**

| Problem                 | Description                                                          |
| ----------------------- | -------------------------------------------------------------------- |
| **Falsy values**        | `deps.myService !== undefined` is incorrect for `0`, `null`, `false` |
| **No explicit API**     | Requires knowledge of implementation                                 |
| **Prototype pollution** | `"toString" in deps` returns `true` (inheritance)                    |
| **Verbosity**           | Manual check every time                                              |

### New Method Advantages

| Aspect                  | Master (`key in getDependencies()`)   | Current (`hasDependency(key)`)      |
| ----------------------- | ------------------------------------- | ----------------------------------- |
| **API**                 | Manual check                          | Explicit method                     |
| **Falsy values**        | ❌ Problems with `0`, `null`, `false` | ✅ Works correctly                  |
| **Prototype pollution** | ❌ Vulnerable                         | ✅ Object.hasOwn protection         |
| **TypeScript**          | `any`                                 | `keyof Dependencies`                |
| **Semantics**           | Non-obvious                           | ✅ Clear — "does dependency exist?" |

### Migration from master

```typescript
// ❌ Was (master) — check via access
const deps = router.getDependencies();
if (deps.myService !== undefined) {
  // Problem: false negative for values 0, null, false
}

// ❌ Was (master) — check via in
if ("myService" in router.getDependencies()) {
  // Problem: prototype pollution (toString, constructor, etc.)
}

// ✅ Now — explicit API
if (router.hasDependency("myService")) {
  // Works correctly for all values, including falsy
}

// ❌ Was (master) — check before use
const deps = router.getDependencies();
const service = deps.myService;
if (service) {
  // Problem: false for 0, null, false
  service.doSomething();
}

// ✅ Now — safe check
if (router.hasDependency("myService")) {
  const service = router.getDependency("myService");
  service.doSomething(); // Guaranteed to exist
}
```

### Summary

| Category            | Status                      |
| ------------------- | --------------------------- |
| Breaking Changes    | ✅ None (new method)        |
| Falsy values        | ✅ Correct handling         |
| Prototype pollution | ✅ Object.hasOwn protection |
| TypeScript          | ✅ `keyof Dependencies`     |
| Semantics           | ✅ Explicit predicate       |

> **Maximum severity**: ✅ No breaking changes
>
> This is a **new method** replacing patterns:
>
> - `"key" in getDependencies()` — vulnerable to prototype pollution
> - `getDependencies()[key] !== undefined` — problems with falsy values
>
> Advantages:
>
> - Explicit semantic API
> - Correct handling of falsy values (0, null, false)
> - Prototype pollution protection via Object.hasOwn()
> - Type safety through TypeScript
