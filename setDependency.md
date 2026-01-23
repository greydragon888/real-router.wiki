# router.setDependency

## 1. Overview

- **What it does**: Sets one router dependency by name. Supports fluent interface. `undefined` value is ignored (for conditional configuration). Warns when overwriting existing dependency.
- **When to use**:
  - For adding one dependency (service, API client, analytics)
  - For conditional configuration: `setDependency("analytics", isDev ? mockAnalytics : realAnalytics)`
  - For updating existing dependency (with warning)

## 2. Signature

```typescript
router.setDependency<K extends keyof Dependencies & string>(
  dependencyName: K,
  dependencyValue: Dependencies[K]
): Router<Dependencies>
```

### Usage Examples

```typescript
// Add dependency
router.setDependency("apiClient", new ApiClient());

// Fluent interface
router
  .setDependency("analytics", analyticsService)
  .setDependency("store", reduxStore)
  .setDependency("api", apiClient);

// Conditional configuration (undefined ignored)
router.setDependency("devTools", isDev ? devToolsInstance : undefined);

// Update existing dependency (outputs warning)
router.setDependency("config", newConfig); // ⚠️ console.warn

// Idempotency (same value — no warning)
router.setDependency("version", "1.0.0");
router.setDependency("version", "1.0.0"); // No warning
```

## 3. Parameters

### `dependencyName` (required)

- **Type**: `K extends keyof Dependencies & string`
- **Purpose**: Dependency name
- **Allowed values**: Any string (including empty)
- **On error**: `TypeError` — `dependency name must be a string, got {type}`
- **Note**: If `dependencyValue === undefined`, key validation is skipped

### `dependencyValue` (required)

- **Type**: `Dependencies[K]`
- **Purpose**: Dependency value
- **Allowed values**: Any value, including:
  - Primitives: `number`, `string`, `boolean`, `null`, `0`, `false`, `""`
  - Objects: plain objects, class instances, functions, arrays
  - Special: `Infinity`, `-Infinity`, `NaN`
  - Circular references
- **Special behavior**:
  - `undefined` → method returns router without changes (ignored)
  - `null` → set as normal value

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Description**: Returns router instance for fluent interface

## 5. Side Effects

- **State change**: Adds or updates dependency
- **Warnings**:
  - `console.warn` when overwriting existing dependency with different value
  - `console.warn` when reaching 20 dependencies
  - `console.error` when reaching 50 dependencies
- **Errors**: `Error` when exceeding 100 dependency limit

## 6. Possible Errors

| Condition                       | Error Type  | Message                                                |
| ------------------------------- | ----------- | ------------------------------------------------------ |
| `dependencyName` not string     | `TypeError` | `dependency name must be a string, got {type}`         |
| Dependency limit exceeded (100) | `Error`     | `Dependency limit exceeded (100). Current: {count}...` |

### Error Examples

```typescript
// TypeError: invalid key
router.setDependency(123, "value");
// TypeError: [router.setDependency]: dependency name must be a string, got number

router.setDependency(null, "value");
// TypeError: [router.setDependency]: dependency name must be a string, got object

// Error: limit exceeded
// After adding 100 dependencies:
router.setDependency("dep101", value);
// Error: [router.setDependency] Dependency limit exceeded (100)...
```

### Special Cases (no error)

```typescript
// undefined value — key not validated, method returns router
router.setDependency(123, undefined); // OK, no changes
router.setDependency(null, undefined); // OK, no changes
```

## 7. Related Methods

| Method                | When to use               |
| --------------------- | ------------------------- |
| `getDependency()`     | Get dependency by name    |
| `setDependencies()`   | Set multiple dependencies |
| `hasDependency()`     | Check existence           |
| `removeDependency()`  | Remove dependency         |
| `getDependencies()`   | Get all dependencies      |
| `resetDependencies()` | Clear all dependencies    |

## 8. Behavior

### Main Scenarios

- **New dependency**: Added without warnings
- **Overwrite**: Updated with warning
- **undefined**: Ignored (conditional configuration)
- **Idempotency**: Same value — no warning

### Test Examples

```typescript
// Set new dependency
router.setDependency("bar", "hello");
expect(router.getDependency("bar")).toBe("hello");

// Overwrite existing
router.setDependency("foo", 2);
expect(router.getDependency("foo")).toBe(2);

// Fluent interface
const result = router.setDependency("foo", 3);
expect(result).toBe(router);

// undefined ignored
router.setDependency("foo", undefined);
expect(router.getDependency("foo")).toBe(1); // Kept initial value

// Conditional configuration
const isDev = false;
router.setDependency("devLogger", isDev ? console : undefined);
expect(router.hasDependency("devLogger")).toBe(false);
```

### Overwrite Warnings

```typescript
// Warning when overwriting with different value
router.setDependency("foo", 1);
router.setDependency("foo", 2); // ⚠️ console.warn

// No warning for same value
router.setDependency("foo", 42);
router.setDependency("foo", 42); // No warning

// Special NaN handling
router.setDependency("foo", NaN);
router.setDependency("foo", NaN); // No warning (NaN === NaN in this context)
```

### Prototype Pollution Protection

```typescript
// Safe due to Object.create(null)
router.setDependency("constructor", "safe1");
router.setDependency("__proto__", "safe2");
router.setDependency("hasOwnProperty", "safe3");

expect(router.getDependency("constructor")).toBe("safe1");
expect(router.getDependency("__proto__")).toBe("safe2");
expect(router.getDependency("hasOwnProperty")).toBe("safe3");
```

### Value Types

```typescript
// Falsy values (except undefined)
router.setDependency("foo", 0); // OK
router.setDependency("bar", false); // OK
router.setDependency("baz", ""); // OK
router.setDependency("qux", null); // OK

// Special numeric values
router.setDependency("inf", Infinity); // OK
router.setDependency("neg", -Infinity); // OK
router.setDependency("nan", NaN); // OK

// Functions and classes
router.setDependency("factory", () => ({ value: 42 }));
router.setDependency("Service", ServiceClass);

// Circular references
const obj = { name: "circular" };
obj.self = obj;
router.setDependency("circular", obj); // OK
```

### Dependency Limits

```typescript
// Warning at 20 dependencies
for (let i = 0; i < 20; i++) {
  router.setDependency(`dep${i}`, i);
}
// ⚠️ console.warn: "20 dependencies registered..."

// Error at 50 dependencies (console.error)
// ...

// Limit exceeded at 100
for (let i = 0; i < 100; i++) {
  router.setDependency(`dep${i}`, i);
}
router.setDependency("dep100", 100);
// Error: Dependency limit exceeded (100)

// Overwriting existing at limit — allowed
router.setDependency("dep0", 999); // OK, doesn't increase count
```

### Edge Cases

- **Empty string as key**: Accepted
- **undefined as value**: Ignored (method returns router)
- **null as value**: Set normally
- **NaN idempotency**: NaN === NaN for overwrite check
- **Circular references**: Supported

### Guarantees

- Fluent interface (returns router)
- Key validation as string (if value !== undefined)
- Prototype pollution protection (Object.create(null))
- Warning when overwriting with different value
- Idempotency for same value (no warning)
- Dependency limits (warn: 20, error: 50, throw: 100)
- Overwriting existing doesn't increase count

---

## Migration from router5

### Version Comparison

|                                    | Master                                   | Current                                                                                                  |
| ---------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Signature**                      | `(dependencyName, dependency) => Router` | `<K extends keyof Dependencies & string>(dependencyName: K, dependencyValue: Dependencies[K]) => Router` |
| **Typing**                         | JavaScript (no types)                    | ✅ TypeScript with generics                                                                              |
| **Key validation**                 | ❌ No                                    | ✅ `typeof key === "string"`                                                                             |
| **undefined handling**             | Sets undefined                           | ✅ Ignores (conditional configuration)                                                                   |
| **Overwrite warning**              | ❌ No                                    | ✅ `console.warn`                                                                                        |
| **Dependency limit**               | ❌ No                                    | ✅ warn: 20, error: 50, throw: 100                                                                       |
| **Prototype pollution protection** | ❌ No                                    | ✅ `Object.create(null)`                                                                                 |

### 1. Breaking Changes

| Severity  | What Changed       | Was               | Now               | Impact                            |
| --------- | ------------------ | ----------------- | ----------------- | --------------------------------- |
| 🟡 MEDIUM | undefined handling | undefined was set | undefined ignored | Code setting undefined won't work |
| 🟡 MEDIUM | Dependency limit   | No restrictions   | Max 100           | Error when exceeded               |
| 🟢 LOW    | Key validation     | Any type          | Strings only      | TypeError for non-strings         |

### Examples

```typescript
// ❌ Code that will change behavior (undefined)
router.setDependency("config", undefined);
// Master: sets undefined, getDependency("config") === undefined
// Current: ignores, dependency not set

// ✅ If you need to set "empty" value
router.setDependency("config", null); // Use null instead of undefined

// ❌ Code that will break (non-string)
router.setDependency(123, "value");
// Master: works (key becomes "123")
// Current: TypeError

// ✅ Code after migration
router.setDependency("123", "value");

// ❌ Code that will break (limit)
for (let i = 0; i < 150; i++) {
  router.setDependency(`dep${i}`, i);
}
// Master: works
// Current: Error at 101st dependency
```

### 2. Implementation Changes

**Master implementation issues:**

- **No validation**: Any key type accepted
- **Prototype pollution**: `setDependency("__proto__", {...})` dangerous
- **undefined is set**: No conditional configuration option
- **No warnings**: Overwriting happens silently
- **No limits**: Can add infinitely many dependencies
- **No typing**: JavaScript without types

#### New Functionality

| Change                             | Description                                                                 |
| ---------------------------------- | --------------------------------------------------------------------------- |
| **undefined ignored**              | For conditional configuration: `setDependency("x", cond ? val : undefined)` |
| **Key validation**                 | `typeof key === "string"` → TypeError                                       |
| **Overwrite warning**              | `console.warn` when value changes                                           |
| **Idempotency**                    | Same value — no warning                                                     |
| **NaN handling**                   | `Number.isNaN()` for correct idempotency                                    |
| **Dependency limit**               | warn: 20, error: 50, throw: 100                                             |
| **Prototype pollution protection** | `Object.create(null)` for storage                                           |
| **TypeScript generics**            | Type safety at compile time                                                 |

### Prototype Pollution Protection

| Aspect               | Master                   | Current                  |
| -------------------- | ------------------------ | ------------------------ |
| **Storage**          | Regular object `{}`      | `Object.create(null)`    |
| **`__proto__`**      | ⚠️ Potentially dangerous | ✅ Safe (null prototype) |
| **`constructor`**    | ⚠️ Potentially dangerous | ✅ Safe                  |
| **`hasOwnProperty`** | ⚠️ Could break           | ✅ Safe                  |

### 3. Migration Guide

#### Checklist

- [ ] Replace `setDependency(key, undefined)` with `setDependency(key, null)` or remove call
- [ ] Ensure keys are strings (not numbers, not symbols)
- [ ] Check that you have no more than 100 dependencies
- [ ] Account for overwrite warnings in logs

#### Migration Examples

```typescript
// ❌ Was (undefined was set)
router.setDependency("config", someValue || undefined);

// ✅ Now (conditional configuration)
if (someValue) {
  router.setDependency("config", someValue);
}
// Or use null
router.setDependency("config", someValue || null);

// ❌ Was (numeric key)
router.setDependency(1, "first");
router.setDependency(2, "second");

// ✅ Now (string keys)
router.setDependency("1", "first");
router.setDependency("2", "second");
```

### 4. Summary

| Category          | Status                                       |
| ----------------- | -------------------------------------------- |
| Breaking Changes  | 🟡 MEDIUM (undefined handling, limit)        |
| New validation    | ✅ Key, dependency limits                    |
| Security          | ✅ Prototype pollution protection            |
| New functionality | ✅ Conditional config, idempotency, warnings |
| TypeScript        | ✅ Generics for type safety                  |

> **Maximum severity**: 🟡 MEDIUM
>
> **Main changes**:
>
> 1. **undefined ignored** — for conditional configuration (previously was set)
> 2. **100 dependency limit** — Error when exceeded
> 3. **Key validation** — only strings accepted
> 4. **Overwrite warnings** — help with debugging
> 5. **Prototype pollution protection** — safe storage
>
> Code setting `undefined` as value or using non-string keys needs to be updated.
