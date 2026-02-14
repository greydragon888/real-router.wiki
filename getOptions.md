# router.getOptions

## 1. Overview

- **What it does**: Returns a copy of current router options. Each call creates a new object to protect internal state from mutations.
- **When to use**:
  - For reading current router settings
  - For checking option values before performing operations
  - In plugins and middleware to get configuration

## 2. Signature

```typescript
router.getOptions(): Options
```

### Types

```typescript
interface Options {
  defaultRoute: string | DefaultRouteCallback;
  defaultParams: Params | DefaultParamsCallback;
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

> **Note:** If `defaultRoute` or `defaultParams` were configured as callback functions, `getOptions()` returns the **function reference**, not the resolved value. The callbacks are resolved internally at the point of use (`start()`, `navigateToDefault()`).

### Usage Examples

```typescript
// Get all options
const options = router.getOptions();
console.log(options.caseSensitive); // false
console.log(options.trailingSlash); // "preserve"

// Check specific option
if (router.getOptions().allowNotFound) {
  // Navigation to non-existent routes is allowed
}

// Compare values
const opts1 = router.getOptions();
const opts2 = router.getOptions();
console.log(opts1 === opts2); // false (different objects)
console.log(opts1.caseSensitive === opts2.caseSensitive); // true (values are equal)

// Mutating returned object does NOT affect router
const opts = router.getOptions();
opts.caseSensitive = true; // Mutating copy
console.log(router.getOptions().caseSensitive); // false (unchanged)
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `Options`
- **Structure**: Complete set of router options

### Default Values

| Option                      | Type                                             | Default      | Description             |
| --------------------------- | ------------------------------------------------ | ------------ | ----------------------- |
| `defaultRoute`              | `string \| DefaultRouteCallback`                 | `""`         | Default route           |
| `defaultParams`             | `Params \| DefaultParamsCallback`                | `{}`         | Default parameters      |
| `trailingSlash`             | `"strict" \| "never" \| "always" \| "preserve"`  | `"preserve"` | Trailing slash mode     |
| `queryParamsMode`           | `"default" \| "strict" \| "loose"`               | `"loose"`    | Query params mode       |
| `queryParams.arrayFormat`   | `"none" \| "brackets" \| "index" \| "comma"`     | `"none"`     | Array format in query   |
| `queryParams.booleanFormat` | `"none" \| "string" \| "empty-true"`             | `"none"`     | Boolean format in query |
| `queryParams.nullFormat`    | `"default" \| "hidden"`                          | `"default"`  | Null format in query    |
| `caseSensitive`             | `boolean`                                        | `false`      | Case sensitivity        |
| `urlParamsEncoding`         | `"default" \| "uri" \| "uriComponent" \| "none"` | `"default"`  | URL params encoding     |
| `allowNotFound`             | `boolean`                                        | `true`       | Allow 404 routes        |
| `rewritePathOnMatch`        | `boolean`                                        | `true`       | Rewrite path on match   |
| `limits`                    | `LimitsConfig`                                   | See [RouterOptions](RouterOptions#limits) | Resource limits |

### Data Isolation

Method returns a **copy** of the options object:

- Each call creates a new object
- Mutations to returned object do not affect router
- Safe to pass result to external code

## 5. Side Effects

Method has no side effects — it's a pure function (getter).

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method           | When to use                      |
| ---------------- | -------------------------------- |
| `createRouter()` | Set options when creating router |
| `isActive()`     | Check router state               |

> **Note:** Options are immutable after `createRouter()`. There is no `setOption()` method. For dynamic behavior, use callback functions for `defaultRoute` and `defaultParams` — they are resolved at the point of use via `getDependency`.

## 8. Behavior

### Main Scenarios

- **Returns new object on each call**: Protection from mutations
- **Options are immutable**: Set at creation time via `createRouter()`, cannot be changed afterwards
- **Works before and after start()**: Always available

### Test Examples

```typescript
// New object on each call
const opts1 = router.getOptions();
const opts2 = router.getOptions();
expect(opts1).not.toBe(opts2); // Different objects
expect(opts1).toStrictEqual(opts2); // Same content

// Mutations do not affect router
const opts = router.getOptions();
const originalValue = opts.caseSensitive;
opts.caseSensitive = !opts.caseSensitive;
opts.trailingSlash = "always";
expect(router.getOptions().caseSensitive).toBe(originalValue);

// Options set at creation time
const customRouter = createRouter(routes, { caseSensitive: true });
expect(customRouter.getOptions().caseSensitive).toBe(true);

// Works before start()
const opts = router.getOptions();
expect(opts).toBeDefined();
expect(opts.caseSensitive).toBe(false);

// Works after start()
await router.start();
const opts = router.getOptions();
expect(opts).toBeDefined();
```

### Default Values

```typescript
const opts = router.getOptions();

expect(opts.trailingSlash).toBe("preserve");
expect(opts.queryParamsMode).toBe("loose");
expect(opts.caseSensitive).toBe(false);
expect(opts.urlParamsEncoding).toBe("default");
expect(opts.allowNotFound).toBe(true);
expect(opts.rewritePathOnMatch).toBe(true);
expect(opts.defaultRoute).toBe("");
expect(opts.defaultParams).toStrictEqual({});
expect(opts.queryParams).toStrictEqual({
  arrayFormat: "none",
  booleanFormat: "none",
  nullFormat: "default",
});
```

### Custom Options When Creating Router

```typescript
const customRouter = createRouter(routes, {
  caseSensitive: true,
  trailingSlash: "always",
  allowNotFound: false,
  defaultRoute: "dashboard",
  defaultParams: { id: "123" },
});

const opts = customRouter.getOptions();
expect(opts.caseSensitive).toBe(true);
expect(opts.trailingSlash).toBe("always");
expect(opts.allowNotFound).toBe(false);
expect(opts.defaultRoute).toBe("dashboard");
expect(opts.defaultParams).toStrictEqual({ id: "123" });
```

### Edge Cases

- **Multiple sequential calls**: All return different objects with same content
- **Options are immutable**: Values are set once at creation and do not change
- **Shallow copy**: Sufficient for protecting primitives and object options

### Guarantees

- Each call returns new object (mutation protection)
- All options have default values (never `undefined`)
- Works in any router state (before/after `start()`)
- Options are immutable — set once via `createRouter()`

---

## Migration from router5

### Version Comparison

|                         | Master                              | Current                                 |
| ----------------------- | ----------------------------------- | --------------------------------------- |
| **Signature**           | `() => Options`                     | `() => Options`                         |
| **Return value**        | Direct reference to internal object | ✅ Object copy (`{ ...routerOptions }`) |
| **Mutation protection** | ❌ No                               | ✅ Yes                                  |

### 1. Breaking Changes

| Severity  | What Changed           | Was                                                                         | Now                                                             | Impact                               |
| --------- | ---------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------ |
| 🟡 MEDIUM | Mutations don't work   | Mutating object changed router                                              | Mutations don't affect router                                   | Code relying on mutations will break |
| 🟠 HIGH   | Options schema changed | `trailingSlashMode`, `strictTrailingSlash`, `autoCleanUp`, `strongMatching` | `trailingSlash`, `queryParams`, `defaultRoute`, `defaultParams` | Incompatible fields                  |
| 🟠 HIGH   | allowNotFound default  | `false`                                                                     | `true`                                                          | Behavior change                      |

### Examples

```typescript
// ❌ Code that will break (mutations)
const opts = router.getOptions();
opts.caseSensitive = true; // In master changed router!
// In current version: changing copy, router not affected

// ❌ Code that will break (deprecated options)
const opts = router.getOptions();
console.log(opts.trailingSlashMode); // undefined (removed)
console.log(opts.strictTrailingSlash); // undefined (removed)
console.log(opts.autoCleanUp); // undefined (removed)
console.log(opts.strongMatching); // undefined (removed)

// ✅ Code after migration
const opts = router.getOptions();
console.log(opts.trailingSlash); // "preserve" | "strict" | "never" | "always"
console.log(opts.queryParams); // { arrayFormat, booleanFormat, nullFormat }
console.log(opts.defaultRoute); // string
console.log(opts.defaultParams); // Record<string, unknown>
```

### 2. Implementation Changes

**Implementation issues in master branch:**

- **Direct reference**: Returns same object as internal state
- **Mutations affect router**: `getOptions().foo = bar` changes internal state
- **Unsafe**: External code can accidentally break router

**Improvements:**

- **Object copy**: Each call creates new object
- **Mutation protection**: External changes don't affect router
- **Safety**: Can pass result to third-party code

### Options Schema Changes

| Master                         | Current                     | Description                            |
| ------------------------------ | --------------------------- | -------------------------------------- |
| `trailingSlashMode: "default"` | ❌ Removed                  | —                                      |
| `strictTrailingSlash: false`   | ❌ Removed                  | —                                      |
| —                              | `trailingSlash: "preserve"` | ✅ New option                          |
| `autoCleanUp: true`            | ❌ Removed                  | Cleanup is now automatic               |
| `strongMatching: true`         | ❌ Removed                  | —                                      |
| `allowNotFound: false`         | `allowNotFound: true`       | ⚠️ Default value changed               |
| —                              | `defaultRoute: ""`          | ✅ New option                          |
| —                              | `defaultParams: {}`         | ✅ New option                          |
| —                              | `queryParams: {...}`        | ✅ New option (detailed configuration) |
| `queryParamsMode: "default"`   | `queryParamsMode: "loose"`  | ⚠️ Default value changed               |

### 3. Migration Guide

#### Checklist

- [ ] Replace mutations `getOptions().x = y` with passing options to `createRouter()`
- [ ] Update code using removed options (`trailingSlashMode`, `strictTrailingSlash`, `autoCleanUp`, `strongMatching`)
- [ ] Check behavior with `allowNotFound` (now `true` by default)
- [ ] Check behavior with `queryParamsMode` (now `"loose"` by default)

#### Migration Examples

```typescript
// ❌ Was (mutation)
const opts = router.getOptions();
opts.caseSensitive = true;

// ✅ Now — set at creation time
const router = createRouter(routes, { caseSensitive: true });

// ❌ Was (deprecated options)
createRouter(routes, {
  trailingSlashMode: "default",
  strictTrailingSlash: true,
  autoCleanUp: false,
});

// ✅ Now
createRouter(routes, {
  trailingSlash: "strict", // or "never", "always", "preserve"
});

// ❌ Was (allowNotFound default false)
// Router didn't navigate to non-existent routes

// ✅ Now (allowNotFound default true)
// If you need old behavior:
createRouter(routes, {
  allowNotFound: false,
});
```

### 4. Summary

| Category            | Status                                                             |
| ------------------- | ------------------------------------------------------------------ |
| Breaking Changes    | 🟠 HIGH (options schema changed)                                   |
| Mutation protection | ✅ New functionality                                               |
| Default changes     | ⚠️ `allowNotFound`, `queryParamsMode`                              |
| Removed options     | ⚠️ 4 options removed                                               |
| New options         | ✅ `trailingSlash`, `queryParams`, `defaultRoute`, `defaultParams` |

> **Maximum severity**: 🟠 HIGH
>
> **Main changes**:
>
> 1. Options schema completely reworked — fields removed and added
> 2. Default values changed (`allowNotFound`, `queryParamsMode`)
> 3. Mutation protection — `getOptions()` mutations no longer affect router
>
> **Migration required** for code using deprecated options or relying on mutations.
