# router.setDependencies

## 1. Overview

- **What it does**: Sets multiple dependencies in one call. Atomic operation — if validation fails, nothing changes. `undefined` values are ignored (for conditional configuration).
- **When to use**:
  - For initial setup of multiple dependencies
  - For batch updating dependencies
  - For conditional configuration: `setDependencies({ analytics: isDev ? mockAnalytics : undefined })`

## 2. Signature

```typescript
router.setDependencies(deps: Partial<Dependencies>): Router<Dependencies>
```

### Usage Examples

```typescript
// Set multiple dependencies
router.setDependencies({
  apiClient: new ApiClient(),
  analytics: analyticsService,
  store: reduxStore,
});

// Conditional configuration (undefined ignored)
router.setDependencies({
  cache: hasCache ? cacheService : undefined,
  devTools: isDev ? devToolsInstance : undefined,
  analytics: analyticsService,
});

// Fluent interface
router
  .setDependencies({ api: apiClient })
  .setDependencies({ analytics: analyticsService })
  .start();

// Partial update (outputs warning)
router.setDependencies({ config: newConfig }); // ⚠️ console.warn if existed
```

## 3. Parameters

### `deps` (required)

- **Type**: `Partial<Dependencies>`
- **Purpose**: Object with dependencies to set
- **Allowed values**: Plain object (`{}.constructor === Object`)
- **On error**:
  - `TypeError` — if not plain object: `expected plain object, received {type}`
  - `TypeError` — if contains getters: `Getters not allowed: "{key}"`

### Object Validation

| Value                  | Result       |
| ---------------------- | ------------ |
| `{}`                   | ✅ Accepted  |
| `{ foo: 1, bar: "x" }` | ✅ Accepted  |
| `null`                 | ❌ TypeError |
| `[]`                   | ❌ TypeError |
| `new Date()`           | ❌ TypeError |
| `new MyClass()`        | ❌ TypeError |
| `Object.create(null)`  | ❌ TypeError |
| `{ get x() {...} }`    | ❌ TypeError |

### Special Value Behavior

| Value              | Behavior                               |
| ------------------ | -------------------------------------- |
| `undefined`        | Ignored (dependency not set)           |
| `null`             | Set as normal value                    |
| `0`, `false`, `""` | Set normally                           |
| Symbol keys        | Ignored (only string keys)             |
| Numeric keys       | Converted to strings (`123` → `"123"`) |

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Description**: Returns router instance for fluent interface

## 5. Side Effects

- **State change**: Adds or updates dependencies
- **Atomicity**: If validation fails — nothing changes
- **Warnings**:
  - `console.warn` with one message about all overwritten dependencies
  - `console.warn` when reaching 20 dependencies
  - `console.error` when reaching 50 dependencies
- **Errors**: `Error` when exceeding 100 dependency limit

## 6. Possible Errors

| Condition                 | Error Type  | Message                                  |
| ------------------------- | ----------- | ---------------------------------------- |
| `deps` not plain object   | `TypeError` | `expected plain object, received {type}` |
| Object with getters       | `TypeError` | `Getters not allowed: "{key}"`           |
| Dependency limit exceeded | `Error`     | `Dependency limit exceeded (100)...`     |

### Error Examples

```typescript
// TypeError: not plain object
router.setDependencies(null);
// TypeError: [router.setDependencies] Invalid argument: expected plain object, received null

router.setDependencies([]);
// TypeError: [router.setDependencies] Invalid argument: expected plain object, received array

router.setDependencies(new Date());
// TypeError: [router.setDependencies] Invalid argument: expected plain object, received date

// TypeError: contains getter
router.setDependencies({
  get config() {
    return loadConfig();
  },
});
// TypeError: [router.setDependencies] Getters not allowed: "config"

// Error: limit exceeded (100)
router.setDependencies(hugeObjectWith101Keys);
// Error: [router.setDependencies] Dependency limit exceeded (100)...
```

## 7. Related Methods

| Method                | When to use            |
| --------------------- | ---------------------- |
| `setDependency()`     | Set one dependency     |
| `getDependency()`     | Get one dependency     |
| `getDependencies()`   | Get all dependencies   |
| `hasDependency()`     | Check existence        |
| `removeDependency()`  | Remove dependency      |
| `resetDependencies()` | Clear all dependencies |

## 8. Behavior

### Main Scenarios

- **Batch setup**: All dependencies set in one call
- **undefined ignored**: For conditional configuration
- **Atomicity**: On validation error nothing changes
- **One warning**: When overwriting multiple — one message with all keys

### Test Examples

```typescript
// Batch setup
router.setDependencies({ foo: 42, bar: "test" });
expect(router.getDependency("foo")).toBe(42);
expect(router.getDependency("bar")).toBe("test");

// undefined ignored
router.setDependencies({ foo: undefined, bar: "value" });
expect(router.getDependency("foo")).toBe(1); // Initial value
expect(router.getDependency("bar")).toBe("value");

// Fluent interface
const result = router.setDependencies({ bar: "x" });
expect(result).toBe(router);

// Conditional configuration
const isDev = false;
const hasCache = true;
router.setDependencies({
  foo: 42,
  bar: isDev ? "dev-mode" : undefined,
  baz: hasCache ? "cache-service" : undefined,
});
expect(router.getDependency("foo")).toBe(42);
expect(router.hasDependency("bar")).toBe(false); // undefined ignored
expect(router.getDependency("baz")).toBe("cache-service");
```

### Atomicity

```typescript
// Initial state
router.setDependencies({ foo: 1, bar: "initial" });

// Attempt update with invalid object
const withGetter = {
  foo: 999,
  bar: "new",
  get invalid() {
    return "value";
  },
};

expect(() => router.setDependencies(withGetter)).toThrowError(TypeError);

// State NOT changed
expect(router.getDependency("foo")).toBe(1);
expect(router.getDependency("bar")).toBe("initial");
```

### Overwrite Warnings

```typescript
router.setDependencies({ foo: 1, bar: "initial" });

// One warning with all keys
router.setDependencies({ foo: 2, bar: "new" });
// ⚠️ console.warn: "[router.setDependencies] Overwritten: foo, bar"

// No warning for new keys
router.setDependencies({ baz: "new", qux: "another" });
// No warnings
```

### Object Validation

```typescript
// null rejected
expect(() => router.setDependencies(null)).toThrowError(TypeError);

// Arrays rejected
expect(() => router.setDependencies([])).toThrowError(
  /expected plain object.*array/i,
);

// Class instances rejected
class MyClass {
  dep = "value";
}
expect(() => router.setDependencies(new MyClass())).toThrowError(
  /expected plain object.*myclass/i,
);

// Date rejected
expect(() => router.setDependencies(new Date())).toThrowError(
  /expected plain object.*date/i,
);

// Objects with getters rejected
const withGetter = {
  get computed() {
    return "value";
  },
};
expect(() => router.setDependencies(withGetter)).toThrowError(
  /getters not allowed.*computed/i,
);
```

### Getters Not Called During Validation

```typescript
let getterCalled = false;
const malicious = {
  safe: "value",
  get dangerous() {
    getterCalled = true;
    throw new Error("This should never be thrown");
  },
};

expect(() => router.setDependencies(malicious)).toThrowError(TypeError);
expect(getterCalled).toBe(false); // Getter was NOT called
```

### Value Types

```typescript
// Falsy values (except undefined)
router.setDependencies({
  foo: 0,
  bar: null,
  baz: false,
  qux: {},
});
expect(router.getDependency("foo")).toBe(0);
expect(router.getDependency("bar")).toBe(null);
expect(router.getDependency("baz")).toBe(false);

// NaN
router.setDependencies({ foo: NaN });
expect(Number.isNaN(router.getDependency("foo"))).toBe(true);

// Circular references
const obj1 = { name: "obj1" };
const obj2 = { name: "obj2", ref: obj1 };
obj1.ref = obj2;
router.setDependencies({ circular: obj1 });
expect(router.getDependency("circular").ref.ref).toBe(
  router.getDependency("circular"),
);
```

### Edge Cases

- **Empty object `{}`**: Changes nothing
- **All values undefined**: Changes nothing
- **Symbol keys**: Ignored
- **Numeric keys**: Converted to strings
- **Circular references**: Supported

### Guarantees

- Fluent interface (returns router)
- Atomicity — on validation error state doesn't change
- Plain object validation (rejects null, arrays, class instances, Date, Object.create(null))
- Objects with getters rejected (without calling getters)
- undefined values ignored (conditional configuration)
- One warning for all overwritten keys
- Dependency limits (warn: 20, error: 50, throw: 100)
- Prototype pollution protection (Object.create(null) for storage)

---

## Migration from router5

### Version Comparison

|                        | Master                      | Current                                                 |
| ---------------------- | --------------------------- | ------------------------------------------------------- |
| **Signature**          | `(deps) => Router`          | `(deps: Partial<Dependencies>) => Router<Dependencies>` |
| **Object validation**  | ❌ No                       | ✅ Plain object check                                   |
| **Getter validation**  | ❌ No                       | ✅ Reject getters                                       |
| **Atomicity**          | ❌ No (partial application) | ✅ Yes (all or nothing)                                 |
| **undefined handling** | Sets undefined              | ✅ Ignores undefined                                    |
| **Dependency limit**   | ❌ No                       | ✅ 100 (warn: 20, error: 50)                            |
| **Warnings**           | ❌ No                       | ✅ One message for all overwrites                       |

### 1. Breaking Changes

| Severity  | What Changed        | Was                          | Now                      | Impact                                            |
| --------- | ------------------- | ---------------------------- | ------------------------ | ------------------------------------------------- |
| 🟡 MEDIUM | undefined handling  | Set as value                 | Ignored                  | Code intentionally setting `undefined` will break |
| 🟡 MEDIUM | Argument validation | Accepted any object          | Plain object only        | Code with class instances will break              |
| 🟡 MEDIUM | Getters forbidden   | Accepted with calling        | Rejected without calling | Objects with getters won't be accepted            |
| 🟡 MEDIUM | Dependency limit    | No limit                     | Max 100                  | Code with >100 dependencies will break            |
| 🟢 LOW    | Atomicity           | Partial application on error | All or nothing           | Behavior change on errors                         |

### Examples

```typescript
// ❌ Code that will break (undefined set)
router.setDependencies({ foo: undefined });
// In master: foo = undefined in storage
// In current: foo is NOT set (ignored)

// ❌ Code that will break (class instance)
class Config {
  value = 1;
}
router.setDependencies(new Config());
// In master: works
// In current: TypeError - expected plain object

// ❌ Code that will break (getters)
router.setDependencies({
  get computed() {
    return Date.now();
  },
});
// In master: getter called during setting
// In current: TypeError - Getters not allowed

// ❌ Code that will break (limit)
const manyDeps = {};
for (let i = 0; i < 150; i++) {
  manyDeps[`dep${i}`] = i;
}
router.setDependencies(manyDeps);
// In master: works
// In current: Error - Dependency limit exceeded (100)

// ✅ Conditional configuration (new capability)
router.setDependencies({
  cache: hasCache ? cacheService : undefined, // Set only if hasCache
  analytics: isDev ? mockAnalytics : undefined, // Set only if isDev
});
```

### 2. Implementation Changes

**Master implementation issues:**

- **No validation**: Accepts any object
- **Getters called**: When accessing via `deps[name]`
- **Partial application**: If setDependency fails on Nth key — first N-1 already set
- **undefined set**: As normal value
- **No limit**: Can add infinitely
- **No warnings**: Overwrite without notification

#### Improvements

| Aspect                             | Description                                                      |
| ---------------------------------- | ---------------------------------------------------------------- |
| **Plain object validation**        | Rejects null, arrays, class instances, Date, Object.create(null) |
| **Getters not called**             | Check via `getOwnPropertyDescriptor` without accessing value     |
| **Atomicity**                      | Limit checked BEFORE applying — if exceeded, nothing changes     |
| **undefined ignored**              | For conditional configuration without `if`                       |
| **One warning**                    | All overwritten keys in one message                              |
| **TypeScript typing**              | Generics for type safety                                         |
| **Prototype pollution protection** | Storage in `Object.create(null)` + `Object.hasOwn()`             |

### 3. Migration Guide

#### Checklist

- [ ] Replace class instances with plain objects
- [ ] Remove getters from dependency objects (call them beforehand)
- [ ] Check intentional use of `undefined` — replace with `null` or remove key
- [ ] If >100 dependencies — refactor architecture
- [ ] Update error handling (new TypeErrors)

#### Migration Examples

```typescript
// ❌ Was (class instance)
class MyConfig {
  apiUrl = "...";
  timeout = 5000;
}
router.setDependencies(new MyConfig());

// ✅ Now (plain object)
router.setDependencies({ apiUrl: "...", timeout: 5000 });

// ❌ Was (getters)
router.setDependencies({
  get timestamp() {
    return Date.now();
  },
  get random() {
    return Math.random();
  },
});

// ✅ Now (compute beforehand)
router.setDependencies({
  timestamp: Date.now(),
  random: Math.random(),
});

// ❌ Was (undefined set)
router.setDependencies({ debug: undefined }); // debug = undefined in storage

// ✅ Now (use null or don't include key)
router.setDependencies({ debug: null }); // debug = null
// or just don't include key:
router.setDependencies({}); // debug doesn't exist

// ✅ New capability (conditional configuration)
router.setDependencies({
  devTools: process.env.DEBUG ? devToolsInstance : undefined, // Only in debug
  cache: featureFlags.cache ? cacheService : undefined,
});
```

### 4. Summary

| Category          | Status                                            |
| ----------------- | ------------------------------------------------- |
| Breaking Changes  | 🟡 MEDIUM (undefined, validation, getters, limit) |
| New validation    | ✅ Plain object + getters rejection               |
| Atomicity         | ✅ All or nothing                                 |
| New functionality | ✅ Conditional configuration via undefined        |
| TypeScript        | ✅ Full typing                                    |
| Security          | ✅ Prototype pollution protection                 |

> **Maximum severity**: 🟡 MEDIUM
>
> **Main changes**:
>
> 1. **undefined ignored** — for conditional configuration, but breaks code intentionally setting undefined
> 2. **Plain object validation** — class instances and getters rejected
> 3. **100 dependency limit** — architectural sanity check
> 4. **Atomicity** — on validation error nothing is applied
>
> **Medium complexity migration**: requires replacing class instances with plain objects and removing getters.
