# getDependenciesApi().set

## 1. Overview

- **What it does**: Sets one router dependency by name. `undefined` value is silently ignored (feature for conditional configuration). With [`@real-router/validation-plugin`](./validation-plugin) registered, it warns when overwriting an existing dependency with a different value.
- **When to use**:
  - For adding a single dependency (service, API client, analytics)
  - For conditional configuration: `depsApi.set("analytics", __DEV__ ? mockAnalytics : undefined)`
  - For updating an existing dependency (a warning with the validation plugin)

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getDependenciesApi } from "@real-router/core/api";

const depsApi = getDependenciesApi(router);

depsApi.set<K extends keyof Dependencies & string>(
  name: K,
  value: Dependencies[K],
): void;
```

### Usage Examples

```typescript
import { getDependenciesApi } from "@real-router/core/api";

const depsApi = getDependenciesApi(router);

// Add dependency
depsApi.set("apiClient", new ApiClient());

// Conditional configuration (undefined ignored)
depsApi.set("devTools", __DEV__ ? devToolsInstance : undefined);

// Update existing dependency (warns with the validation plugin)
depsApi.set("config", newConfig); // console.warn

// Idempotency (same value -- no warning)
depsApi.set("version", "1.0.0");
depsApi.set("version", "1.0.0"); // No warning
```

## 3. Parameters

### `name` (required)

- **Type**: `K extends keyof Dependencies & string`
- **Purpose**: Dependency name
- **Allowed values**: Any string (including empty)
- **On error**: `TypeError` -- `[router.setDependency] dependency name must be a string, got {type}`

### `value` (required)

- **Type**: `Dependencies[K]`
- **Purpose**: Dependency value
- **Allowed values**: Any value, including:
  - Primitives: `number`, `string`, `boolean`, `null`, `0`, `false`, `""`
  - Objects: plain objects, class instances, functions, arrays
  - Special: `Infinity`, `-Infinity`, `NaN`
  - Circular references
- **Special behavior**:
  - `undefined` -- silently does nothing (dependency is not set, no error)
  - `null` -- set as a normal value

## 4. Return Value

- **Type**: `void`
- **Description**: Does not return a value.

## 5. Side Effects

- **State change**: Adds or updates dependency in the store
- **Warnings** (with `@real-router/validation-plugin`):
  - `console.warn` when overwriting an existing dependency with a different value
  - `console.warn` when reaching the warn threshold (20% of `maxDependencies`, i.e. 20 at default limit of 100)
  - `console.error` when reaching the error threshold (50% of `maxDependencies`, i.e. 50 at default limit of 100)
- **Errors** (with `@real-router/validation-plugin`): `RangeError` when exceeding `maxDependencies` limit (default: 100)
- **NaN idempotency**: Overwriting `NaN` with `NaN` does NOT trigger a warning (treated as same value via `Number.isNaN()`)

## 6. Possible Errors

| Condition                               | Error Type    | Message                                                                       |
| --------------------------------------- | ------------- | ----------------------------------------------------------------------------- |
| Router disposed                         | `RouterError` | Code: `DISPOSED`                                                              |
| `name` is not a string                  | `TypeError`   | `[router.setDependency] dependency name must be a string, got {type}`        |
| Dependency limit exceeded (default 100) | `RangeError`  | `[router.setDependency] Dependency limit exceeded (100). Current: {count}...` |

> **These `TypeError`s need [`@real-router/validation-plugin`](./validation-plugin).** Bare core does not check the argument — measured, it accepts a non-string name silently (`set(123, "v")` registers the key `"123"`; `get` / `has` / `remove` simply answer). **So does the limit row** — bare core sets no dependency limit and logs no warnings. The `DISPOSED` check is always on.


### Error Examples

```typescript
import { getDependenciesApi } from "@real-router/core/api";

const depsApi = getDependenciesApi(router);

// TypeError: invalid name
// @ts-expect-error — a dependency name is a string
depsApi.set(123, "value");
// TypeError: [router.setDependency] dependency name must be a string, got number

// @ts-expect-error — a dependency name is a string
depsApi.set(null, "value");
// TypeError: [router.setDependency] dependency name must be a string, got object

// RouterError: router disposed
router.dispose();
depsApi.set("foo", "bar");
// RouterError: DISPOSED

// RangeError: limit exceeded (after adding 100 dependencies) — validation plugin only
depsApi.set("dep101", value);
// RangeError: [router.setDependency] Dependency limit exceeded (100)...
```

## 7. Related Methods

| Method                        | When to use               |
| ----------------------------- | ------------------------- |
| `getDependenciesApi().get`    | Get dependency by name    |
| `getDependenciesApi().setAll` | Set multiple dependencies |
| `getDependenciesApi().has`    | Check existence           |
| `getDependenciesApi().remove` | Remove dependency         |
| `getDependenciesApi().getAll` | Get all dependencies      |
| `getDependenciesApi().reset`  | Clear all dependencies    |

## 8. Behavior

### Main Scenarios

- **New dependency**: Added without warnings
- **Overwrite with different value**: Updated (with `console.warn` under the validation plugin)
- **Overwrite with same value**: Updated without warning (idempotent)
- **`undefined` value**: Silently ignored (conditional configuration)
- **NaN idempotency**: `NaN` overwrites `NaN` without warning

### Test Examples

```typescript
import { getDependenciesApi } from "@real-router/core/api";

const depsApi = getDependenciesApi(router);

// Set new dependency
depsApi.set("bar", "hello");
expect(depsApi.get("bar")).toBe("hello");

// Overwrite existing
depsApi.set("foo", 2);
expect(depsApi.get("foo")).toBe(2);

// undefined ignored
depsApi.set("foo", undefined);
expect(depsApi.get("foo")).toBe(2); // unchanged

// Conditional configuration
const isDev = false;
depsApi.set("devLogger", isDev ? console : undefined);
expect(depsApi.has("devLogger")).toBe(false);
```

### Overwrite Warnings

```typescript
// Warning when overwriting with different value (with the validation plugin)
depsApi.set("foo", 1);
depsApi.set("foo", 2); // console.warn

// No warning for same value
depsApi.set("foo", 42);
depsApi.set("foo", 42); // No warning

// Special NaN handling
depsApi.set("foo", NaN);
depsApi.set("foo", NaN); // No warning (NaN === NaN for idempotency check)
```

### Prototype Pollution Protection

```typescript
// Safe due to Object.create(null)
depsApi.set("constructor", "safe1");
depsApi.set("__proto__", "safe2");
depsApi.set("hasOwnProperty", "safe3");

expect(depsApi.get("constructor")).toBe("safe1");
expect(depsApi.get("__proto__")).toBe("safe2");
expect(depsApi.get("hasOwnProperty")).toBe("safe3");
```

### Value Types

```typescript
// Falsy values (except undefined)
depsApi.set("foo", 0); // OK
depsApi.set("bar", false); // OK
depsApi.set("baz", ""); // OK
depsApi.set("qux", null); // OK

// Special numeric values
depsApi.set("inf", Infinity); // OK
depsApi.set("neg", -Infinity); // OK
depsApi.set("nan", NaN); // OK

// Functions and classes
depsApi.set("factory", () => ({ value: 42 }));
depsApi.set("Service", ServiceClass);

// Circular references
interface Circular {
  name: string;
  self?: Circular;
}

const obj: Circular = { name: "circular" };
obj.self = obj;
depsApi.set("circular", obj); // OK
```

### Dependency Limits

Default thresholds with `@real-router/validation-plugin` (`maxDependencies = 100`; bare core sets no limit):

| Threshold | Count | Action               |
| --------- | ----- | -------------------- |
| Warn      | 20    | `console.warn`       |
| Error     | 50    | `console.error`      |
| Max       | 100   | throws `RangeError`  |

```typescript
// Overwriting existing at limit -- allowed (doesn't increase count)
depsApi.set("dep0", 999); // OK
```

### Disposed Router

```typescript
router.dispose();
depsApi.set("foo", "bar");
// throws RouterError with code DISPOSED
```

### Edge Cases

- **Empty string as key**: Accepted
- **`undefined` as value**: Silently ignored (no changes, no error)
- **`null` as value**: Set normally
- **NaN idempotency**: `NaN` overwrites `NaN` without warning
- **Circular references**: Supported
- **Overwriting at limit**: Allowed (overwrite does not increase count)
