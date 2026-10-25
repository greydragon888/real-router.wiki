# getDependenciesApi().setAll

## 1. Overview

- **What it does**: Sets multiple dependencies in one call. Atomic operation -- if validation fails, nothing changes. `undefined` values are ignored (for conditional configuration).
- **When to use**:
  - For initial setup of multiple dependencies
  - For batch updating dependencies
  - For conditional configuration: `depsApi.setAll({ analytics: __DEV__ ? mockAnalytics : undefined })`

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getDependenciesApi } from "@real-router/core/api";

const depsApi = getDependenciesApi(router);
depsApi.setAll(deps: Dependencies): void
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

const router = createRouter(routes);
const depsApi = getDependenciesApi(router);

// Set multiple dependencies
depsApi.setAll({
  apiClient: new ApiClient(),
  analytics: analyticsService,
  store: reduxStore,
});

// Conditional configuration (undefined ignored)
depsApi.setAll({
  cache: hasCache ? cacheService : undefined,
  devTools: __DEV__ ? devToolsInstance : undefined,
  analytics: analyticsService,
});

// Partial update (warns about overwritten keys with the validation plugin)
depsApi.setAll({ config: newConfig }); // console.warn if existed
```

## 3. Parameters

### `deps` (required)

- **Type**: `Dependencies`
- **Purpose**: Object with dependencies to set
- **Allowed values**: Plain object (`{}.constructor === Object`)
- **On error** (always checked; the wording is the validation plugin's when it is registered):
  - `TypeError` -- if not plain object: `[router] dependencies must be a plain object` (plugin: `[router.setDependencies] Invalid argument: expected plain object, received {type}`)
  - `TypeError` -- if contains getters: `[router] dependencies cannot contain getters: "{key}"` (plugin: `[router.setDependencies] Getters not allowed: "{key}"`)

### Object Validation

| Value                  | Result    |
| ---------------------- | --------- |
| `{}`                   | Accepted  |
| `{ foo: 1, bar: "x" }` | Accepted  |
| `null`                 | TypeError |
| `[]`                   | TypeError |
| `new Date()`           | TypeError |
| `new MyClass()`        | TypeError |
| `Object.create(null)`  | Accepted  |
| `{ get x() {...} }`    | TypeError |

### Special Value Behavior

| Value              | Behavior                                |
| ------------------ | --------------------------------------- |
| `undefined`        | Ignored (dependency not set)            |
| `null`             | Set as normal value                     |
| `0`, `false`, `""` | Set normally                            |
| Symbol keys        | Ignored (only string keys)              |
| Numeric keys       | Converted to strings (`123` -> `"123"`) |

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **State change**: Adds or updates dependencies
- **Atomicity**: If validation fails -- nothing changes
- **Warnings** (with `@real-router/validation-plugin`):
  - `console.warn` with one message listing all overwritten keys
  - `console.warn` when reaching 20 dependencies
  - `console.error` when reaching 50 dependencies
- **Errors** (with `@real-router/validation-plugin`): `RangeError` when exceeding 100 dependency limit

## 6. Possible Errors

| Condition                 | Error Type    | Message                                  |
| ------------------------- | ------------- | ---------------------------------------- |
| Router disposed           | `RouterError` | `DISPOSED`                               |
| `deps` not plain object   | `TypeError`   | `[router.setDependencies] Invalid argument: expected plain object, received {type}` |
| Object with getters       | `TypeError`   | `[router.setDependencies] Getters not allowed: "{key}"` |
| Dependency limit exceeded | `RangeError`  | `[router.setDependencies] Dependency limit exceeded (100). Current: {n}, this batch adds {m}.` |

> **The two `TypeError`s are always on; the messages above are [`@real-router/validation-plugin`](./validation-plugin)'s.** Bare core refuses the same values with `[router] dependencies must be a plain object` and `[router] dependencies cannot contain getters: "{key}"`. **The limit row needs the plugin** — bare core sets no dependency limit and logs no warnings. The `DISPOSED` check is always on.


### Error Examples

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

const router = createRouter(routes);
const depsApi = getDependenciesApi(router);

// RouterError: router disposed
router.dispose();
depsApi.setAll({ foo: 1 });
// RouterError: DISPOSED

// TypeError: not plain object (messages as printed with the validation plugin)
depsApi.setAll(null);
// TypeError: [router.setDependencies] Invalid argument: expected plain object, received null

depsApi.setAll([]);
// TypeError: [router.setDependencies] Invalid argument: expected plain object, received array[0]

depsApi.setAll(new Date());
// TypeError: [router.setDependencies] Invalid argument: expected plain object, received Date

// TypeError: contains getter
depsApi.setAll({
  get config() {
    return loadConfig();
  },
});
// TypeError: [router.setDependencies] Getters not allowed: "config"

// RangeError: limit exceeded (100) — with the validation plugin only
depsApi.setAll(hugeObjectWith101Keys);
// RangeError: [router.setDependencies] Dependency limit exceeded (100)...
```

## 7. Related Methods

| Method                        | When to use            |
| ----------------------------- | ---------------------- |
| `getDependenciesApi().set`    | Set one dependency     |
| `getDependenciesApi().get`    | Get one dependency     |
| `getDependenciesApi().getAll` | Get all dependencies   |
| `getDependenciesApi().has`    | Check existence        |
| `getDependenciesApi().remove` | Remove dependency      |
| `getDependenciesApi().reset`  | Clear all dependencies |

## 8. Behavior

### Main Scenarios

- **Batch setup**: All dependencies set in one call
- **undefined ignored**: For conditional configuration
- **Atomicity**: On validation error nothing changes
- **One warning**: When overwriting multiple -- one message with all keys (with the validation plugin)

### Test Examples

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

// A loose dependency map, so the examples below can add keys
const router = createRouter<Record<string, any>>([], {}, { foo: 1 });
const depsApi = getDependenciesApi(router);

// undefined ignored
depsApi.setAll({ foo: undefined, bar: "value" });
expect(depsApi.get("foo")).toBe(1); // Initial value
expect(depsApi.get("bar")).toBe("value");

// Batch setup
depsApi.setAll({ foo: 42, bar: "test" });
expect(depsApi.get("foo")).toBe(42);
expect(depsApi.get("bar")).toBe("test");

// Conditional configuration
const isDev = false;
const hasCache = true;
depsApi.setAll({
  foo: 42,
  devTools: isDev ? "dev-mode" : undefined,
  baz: hasCache ? "cache-service" : undefined,
});
expect(depsApi.get("foo")).toBe(42);
expect(depsApi.has("devTools")).toBe(false); // undefined ignored
expect(depsApi.get("baz")).toBe("cache-service");
```

### Atomicity

```typescript
// Initial state
depsApi.setAll({ foo: 1, bar: "initial" });

// Attempt update with invalid object
const withGetter = {
  foo: 999,
  bar: "new",
  get invalid() {
    return "value";
  },
};

expect(() => depsApi.setAll(withGetter)).toThrowError(TypeError);

// State NOT changed
expect(depsApi.get("foo")).toBe(1);
expect(depsApi.get("bar")).toBe("initial");
```

### Overwrite Warnings

```typescript
depsApi.setAll({ foo: 1, bar: "initial" });

// One warning with all keys (with the validation plugin; bare core is silent)
depsApi.setAll({ foo: 2, bar: "new" });
// console.warn("[router.setDependencies] Overwritten:", "foo, bar")

// No warning for new keys
depsApi.setAll({ baz: "new", qux: "another" });
// No warnings
```

### Object Validation

```typescript
// The message patterns are the validation plugin's; bare core refuses the same
// values with "[router] dependencies must be a plain object" / "… cannot contain getters"

// null rejected
// @ts-expect-error — the bag is an object, not null
expect(() => depsApi.setAll(null)).toThrowError(TypeError);

// Arrays rejected
expect(() => depsApi.setAll([])).toThrowError(/expected plain object.*array/i);

// Class instances rejected
class MyClass {
  dep = "value";
}
expect(() => depsApi.setAll(new MyClass())).toThrowError(
  /expected plain object.*myclass/i,
);

// Date rejected
expect(() => depsApi.setAll(new Date())).toThrowError(
  /expected plain object.*date/i,
);

// Objects with getters rejected
const withGetter = {
  get computed() {
    return "value";
  },
};
expect(() => depsApi.setAll(withGetter)).toThrowError(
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

expect(() => depsApi.setAll(malicious)).toThrowError(TypeError);
expect(getterCalled).toBe(false); // Getter was NOT called
```

### Value Types

```typescript
// Falsy values (except undefined)
depsApi.setAll({
  foo: 0,
  bar: null,
  baz: false,
  qux: {},
});
expect(depsApi.get("foo")).toBe(0);
expect(depsApi.get("bar")).toBe(null);
expect(depsApi.get("baz")).toBe(false);

// NaN
depsApi.setAll({ foo: NaN });
expect(Number.isNaN(depsApi.get("foo"))).toBe(true);

// Circular references
interface Linked {
  name: string;
  ref?: Linked;
}

const obj1: Linked = { name: "obj1" };
const obj2: Linked = { name: "obj2", ref: obj1 };
obj1.ref = obj2;
depsApi.setAll({ circular: obj1 });
expect(depsApi.get("circular").ref.ref).toBe(depsApi.get("circular"));
```

### Disposed Router

```typescript
router.dispose();
const depsApi = getDependenciesApi(router);

expect(() => {
  depsApi.setAll({ foo: 2 });
}).toThrowError(expect.objectContaining({ code: "DISPOSED" }));
```

### Edge Cases

- **Empty object `{}`**: Changes nothing
- **All values undefined**: Changes nothing
- **Symbol keys**: Ignored
- **Numeric keys**: Converted to strings
- **Circular references**: Supported

### Guarantees

- Returns `void`
- Atomicity -- on validation error state doesn't change
- Plain object validation (rejects null, arrays, class instances, Date; accepts `Object.create(null)`)
- Objects with getters rejected (without calling getters)
- undefined values ignored (conditional configuration)
- One warning for all overwritten keys (with the validation plugin)
- Dependency limits (warn: 20, error: 50, throw: 100 — with the validation plugin)
- Prototype pollution protection (Object.create(null) for storage)
- Throws `RouterError(DISPOSED)` if router is disposed
