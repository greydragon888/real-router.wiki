# router.setOption

## 1. Overview

- **What it does**: Sets the value of a specific router option. Supports fluent interface for chaining calls. Blocks changes to most options after `start()` (except `defaultRoute` and `defaultParams`).
- **When to use**:
  - For changing router settings before starting
  - For changing `defaultRoute`/`defaultParams` at any time
  - For dynamic router configuration

## 2. Signature

```typescript
router.setOption<K extends keyof Options>(
  optionName: K,
  value: Options[K]
): Router<Dependencies>
```

### Types

```typescript
interface Options {
  defaultRoute: string;
  defaultParams: Record<string, unknown>;
  trailingSlash: "strict" | "never" | "always" | "preserve";
  queryParamsMode: "default" | "strict" | "loose";
  queryParams: {
    arrayFormat: "none" | "brackets" | "index" | "comma";
    booleanFormat: "none" | "string" | "empty-true";
    nullFormat: "default" | "hidden";
  };
  caseSensitive: boolean;
  urlParamsEncoding: "default" | "uri" | "uriComponent" | "none";
  allowNotFound: boolean;
  rewritePathOnMatch: boolean;
}
```

### Usage Examples

```typescript
// Simple option change
router.setOption("caseSensitive", true);

// Fluent interface (chaining)
router
  .setOption("caseSensitive", true)
  .setOption("trailingSlash", "never")
  .setOption("allowNotFound", false)
  .start();

// Changing defaultRoute after start() (allowed)
router.start();
router.setOption("defaultRoute", "dashboard");
router.setOption("defaultParams", { id: "123" });

// Object options
router.setOption("queryParams", {
  arrayFormat: "brackets",
  booleanFormat: "string",
});
router.setOption("defaultParams", { locale: "en" });
```

## 3. Parameters

### `optionName` (required)

- **Type**: `K extends keyof Options`
- **Purpose**: Name of option to change
- **Allowed values**: Keys of `Options` interface
- **On error**:
  - `TypeError` — if not string: `option name must be a string, got {type}`
  - `ReferenceError` — if option doesn't exist: `option "{name}" not found`

### `value` (required)

- **Type**: `Options[K]`
- **Purpose**: New value for option
- **Allowed values**: Depends on option type (see validation table)
- **On error**: `TypeError` with description of expected type/value

### Value Validation

| Option               | Type           | Allowed Values                                   |
| -------------------- | -------------- | ------------------------------------------------ |
| `caseSensitive`      | `boolean`      | `true`, `false`                                  |
| `allowNotFound`      | `boolean`      | `true`, `false`                                  |
| `rewritePathOnMatch` | `boolean`      | `true`, `false`                                  |
| `trailingSlash`      | `string enum`  | `"strict"`, `"never"`, `"always"`, `"preserve"`  |
| `queryParamsMode`    | `string enum`  | `"default"`, `"strict"`, `"loose"`               |
| `urlParamsEncoding`  | `string enum`  | `"default"`, `"uri"`, `"uriComponent"`, `"none"` |
| `defaultRoute`       | `string`       | Any string (including empty)                     |
| `defaultParams`      | `plain object` | Object without getters, not null/array/class     |
| `queryParams`        | `plain object` | Object with valid keys and values                |

### queryParams Validation

| Key             | Allowed Values                               |
| --------------- | -------------------------------------------- |
| `arrayFormat`   | `"none"`, `"brackets"`, `"index"`, `"comma"` |
| `booleanFormat` | `"none"`, `"string"`, `"empty-true"`         |
| `nullFormat`    | `"default"`, `"hidden"`                      |

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Description**: Returns router instance for fluent interface

## 5. Side Effects

- **Internal state change**: Updates option value in `routerOptions`
- **Affects router behavior**: Options affect `buildPath()`, `matchPath()`, navigation

## 6. Possible Errors

| Condition                 | Error Type       | Message                                                                                                       |
| ------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `optionName` not a string | `TypeError`      | `option name must be a string, got {type}`                                                                    |
| Option doesn't exist      | `ReferenceError` | `option "{name}" not found`                                                                                   |
| Change after `start()`    | `Error`          | `Options cannot be changed after router.start(). Only defaultRoute/defaultParams can be changed after start.` |
| Wrong value type          | `TypeError`      | `Invalid type for "{option}": expected {type}, got {actual}`                                                  |
| Wrong enum value          | `TypeError`      | `Invalid value for "{option}": expected one of {values}, got "{actual}"`                                      |
| Object with getters       | `TypeError`      | `Getters not allowed in "{option}": "{key}"`                                                                  |
| Not plain object          | `TypeError`      | `expected plain object, got {type}`                                                                           |
| Unknown queryParams key   | `TypeError`      | `Unknown queryParams key: "{key}". Valid keys: {keys}`                                                        |
| Invalid queryParams value | `TypeError`      | `Invalid value for queryParams.{key}: expected one of {values}, got "{actual}"`                               |

### Error Examples

```typescript
// TypeError: optionName not a string
router.setOption(123, true);
// TypeError: option name must be a string, got number

// ReferenceError: option doesn't exist
router.setOption("unknownOption", true);
// ReferenceError: option "unknownOption" not found

// Error: change after start()
router.start();
router.setOption("caseSensitive", true);
// Error: Options cannot be changed after router.start()...

// TypeError: wrong type
router.setOption("caseSensitive", "true");
// TypeError: Invalid type for "caseSensitive": expected boolean, got string

// TypeError: wrong enum value
router.setOption("trailingSlash", "INVALID");
// TypeError: Invalid value for "trailingSlash": expected one of "strict", "never", "always", "preserve", got "INVALID"

// TypeError: object with getters
router.setOption("defaultParams", {
  get id() {
    return "123";
  },
});
// TypeError: Getters not allowed in "defaultParams": "id"

// TypeError: not plain object
router.setOption("queryParams", []);
// TypeError: expected plain object, got array

// ReferenceError: prototype pollution
router.setOption("__proto__", {});
// ReferenceError: option "__proto__" not found
```

## 7. Related Methods

| Method           | When to use                     |
| ---------------- | ------------------------------- |
| `getOptions()`   | Get current options             |
| `createRouter()` | Set options when creating       |
| `isStarted()`    | Check if options can be changed |

## 8. Behavior

### Main Scenarios

- **Update option**: Value is saved and accessible via `getOptions()`
- **Fluent interface**: Returns `router` for chaining
- **Block after start()**: Most options cannot be changed
- **Exceptions**: `defaultRoute` and `defaultParams` can always be changed

### Test Examples

```typescript
// Simple change
router.setOption("allowNotFound", true);
router.start();
expect(router.getOptions().allowNotFound).toBe(true);

// Fluent interface
const result = router
  .setOption("caseSensitive", true)
  .setOption("trailingSlash", "never")
  .setOption("allowNotFound", false);
expect(result).toBe(router);

// Block after start()
router.start();
expect(() => router.setOption("caseSensitive", true)).toThrowError(
  "Options cannot be changed after router.start()",
);

// defaultRoute/defaultParams can be changed after start()
router.start();
expect(() => router.setOption("defaultRoute", "home")).not.toThrowError();
expect(() => router.setOption("defaultParams", { id: "1" })).not.toThrowError();
expect(router.getOptions().defaultRoute).toBe("home");
```

### Type Validation

```typescript
// Boolean options reject non-boolean
expect(() => router.setOption("caseSensitive", "true")).toThrowError(TypeError);
expect(() => router.setOption("caseSensitive", 1)).toThrowError(
  "expected boolean, got number",
);

// Enum options check allowed values
expect(() => router.setOption("trailingSlash", "INVALID")).toThrowError(
  'expected one of "strict", "never", "always", "preserve"',
);

// Object options check structure
expect(() => router.setOption("queryParams", [])).toThrowError(
  "expected plain object",
);
expect(() => router.setOption("defaultParams", new Date())).toThrowError(
  TypeError,
);
```

### Prototype Pollution Protection

```typescript
const dangerousKeys = [
  "__proto__",
  "constructor",
  "hasOwnProperty",
  "toString",
];
for (const key of dangerousKeys) {
  expect(() => router.setOption(key, {})).toThrowError(ReferenceError);
  expect(() => router.setOption(key, {})).toThrowError(
    `option "${key}" not found`,
  );
}
```

### queryParams Validation

```typescript
// Unknown keys rejected
expect(() =>
  router.setOption("queryParams", { unknownKey: "value" }),
).toThrowError('Unknown queryParams key: "unknownKey"');

// Invalid values rejected
expect(() =>
  router.setOption("queryParams", { arrayFormat: "invalid" }),
).toThrowError('expected one of "none", "brackets", "index", "comma"');

// Valid combinations accepted
expect(() =>
  router.setOption("queryParams", {
    arrayFormat: "brackets",
    booleanFormat: "string",
    nullFormat: "hidden",
  }),
).not.toThrowError();
```

### Edge Cases

- **Empty string for defaultRoute**: Accepted
- **Empty object for queryParams/defaultParams**: Accepted
- **Frozen/sealed objects**: Accepted
- **Multiple rapid calls**: Last value wins
- **Idempotency**: Can set same value multiple times

### Guarantees

- `optionName` validation as string (protection from TypeScript bypass)
- Option existence validation (protection from typos)
- Prototype pollution protection (`__proto__`, `constructor`, etc.)
- Type validation for values (boolean, string enum, plain object)
- Structure validation for object options (queryParams)
- Rejection of objects with getters (potentially dangerous)
- Block changes after `start()` (except `defaultRoute`/`defaultParams`)
- Fluent interface for convenient chaining

---

## Migration from router5

### Version Comparison

|                           | Master                      | Current                                                                 |
| ------------------------- | --------------------------- | ----------------------------------------------------------------------- |
| **Signature**             | `(option, value) => Router` | `<K extends keyof Options>(optionName: K, value: Options[K]) => Router` |
| **Typing**                | JavaScript (no types)       | ✅ TypeScript with generics                                             |
| **optionName validation** | ❌ No                       | ✅ `isString()`, prototype pollution protection                         |
| **value validation**      | ❌ No                       | ✅ Types, enum values, object structure                                 |
| **Block after start()**   | ❌ No                       | ✅ Yes (except defaultRoute/defaultParams)                              |

### 1. Breaking Changes

| Severity    | What Changed           | Was                                              | Now                                  | Impact                                     |
| ----------- | ---------------------- | ------------------------------------------------ | ------------------------------------ | ------------------------------------------ |
| 🔴 CRITICAL | Block after start()    | Any options could be changed                     | Only defaultRoute/defaultParams      | Code changing options after start() breaks |
| 🟠 HIGH     | Options schema changed | `trailingSlashMode`, `strictTrailingSlash`, etc. | `trailingSlash`, `queryParams`, etc. | Deprecated option names don't work         |
| 🟡 MEDIUM   | Value validation       | Any value accepted                               | Only valid values                    | TypeError on invalid values                |
| 🟢 LOW      | optionName validation  | Any key accepted                                 | Only existing options                | ReferenceError on wrong name               |

### Examples

```typescript
// ❌ Code that will break (change after start)
router.start();
router.setOption("caseSensitive", true); // Error!
// Error: Options cannot be changed after router.start()

// ✅ Code after migration
router.setOption("caseSensitive", true);
router.start();
// Or for defaultRoute/defaultParams — can be after start()
router.start();
router.setOption("defaultRoute", "home"); // OK

// ❌ Code that will break (deprecated options)
router.setOption("trailingSlashMode", "default");
// ReferenceError: option "trailingSlashMode" not found

// ✅ Code after migration
router.setOption("trailingSlash", "preserve");

// ❌ Code that will break (invalid value)
router.setOption("caseSensitive", "yes");
// TypeError: Invalid type for "caseSensitive": expected boolean, got string

// ✅ Code after migration
router.setOption("caseSensitive", true);
```

### 2. Implementation Changes

**Implementation issues in master branch:**

- **No optionName validation**: Any key accepted (including `__proto__`)
- **No value validation**: Could set `caseSensitive: "yes"`
- **No block after start()**: Could change anything at any time
- **Prototype pollution**: `setOption("__proto__", {...})` could attack system
- **No typing**: JavaScript without types

#### New Functionality

| Change                             | Description                                   |
| ---------------------------------- | --------------------------------------------- |
| **optionName validation**          | `isString()` + existence check                |
| **Prototype pollution protection** | `Object.hasOwn()` instead of `in` operator    |
| **Block after start()**            | All options except defaultRoute/defaultParams |
| **Type validation**                | typeof check for primitives                   |
| **Enum validation**                | Check allowed values for string enums         |
| **Object validation**              | Plain object check, rejection of getters      |
| **queryParams validation**         | Keys and values are checked                   |
| **TypeScript generics**            | Type safety at compile time                   |

### New Validation System

| Option Type           | Validation                                          |
| --------------------- | --------------------------------------------------- |
| `boolean`             | `typeof value !== "boolean"` → TypeError            |
| `string enum`         | `!validValues.includes(value)` → TypeError          |
| `plain object`        | `value.constructor !== Object` → TypeError          |
| `object with getters` | `Object.getOwnPropertyDescriptor().get` → TypeError |
| `queryParams keys`    | Check against `VALID_QUERY_PARAMS`                  |
| `queryParams values`  | Check against allowed enum values                   |

### 3. Migration Guide

#### Checklist

- [ ] Move all `setOption()` calls BEFORE `router.start()`
- [ ] Replace deprecated option names with new ones
- [ ] Check types of values being passed
- [ ] If need to change options after start() — use only `defaultRoute`/`defaultParams`

#### Migration Examples

```typescript
// ❌ Was (change after start)
router.start();
router.setOption("caseSensitive", true);
router.setOption("trailingSlash", "never");

// ✅ Now (changes before start)
router.setOption("caseSensitive", true);
router.setOption("trailingSlash", "never");
router.start();

// ❌ Was (deprecated options)
router.setOption("trailingSlashMode", "default");
router.setOption("strictTrailingSlash", true);

// ✅ Now (new options)
router.setOption("trailingSlash", "strict");

// ❌ Was (invalid values)
router.setOption("caseSensitive", 1);
router.setOption("trailingSlash", "yes");

// ✅ Now (valid values)
router.setOption("caseSensitive", true);
router.setOption("trailingSlash", "always");
```

### 4. Summary

| Category         | Status                              |
| ---------------- | ----------------------------------- |
| Breaking Changes | 🔴 CRITICAL (block after start)     |
| New validation   | ✅ optionName, value, enum, objects |
| Security         | ✅ Prototype pollution protection   |
| TypeScript       | ✅ Generics for type safety         |
| Options schema   | ⚠️ Changed (see getOptions diff)    |

> **Maximum severity**: 🔴 CRITICAL
>
> **Main changes**:
>
> 1. **Block after start()** — most options cannot be changed after starting router
> 2. **Options schema changed** — deprecated option names don't work
> 3. **Value validation** — invalid values throw TypeError
> 4. **Prototype pollution protection** — dangerous keys are rejected
>
> **Migration required**: Code changing options after `start()` needs to be rewritten.
