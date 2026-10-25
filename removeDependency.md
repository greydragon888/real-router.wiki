# getDependenciesApi().remove

## 1. Overview

- **What it does**: Removes a dependency by name. Removing a non-existent dependency does not throw (idempotent behavior); with [`@real-router/validation-plugin`](./validation-plugin) registered it also logs a warning.
- **When to use**:
  - For removing unnecessary dependencies
  - During resource cleanup
  - For safe removal without checking existence first

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

const router = createRouter<Dependencies>(routes, options, dependencies);
const depsApi = getDependenciesApi(router);

depsApi.remove(name: keyof Dependencies): void
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

interface AppDependencies {
  apiClient: ApiClient;
  tempService: TempService;
  cache: CacheService;
  featureFlags?: FeatureFlags; // optional — may be absent
}

const router = createRouter<AppDependencies>(
  routes,
  {},
  {
    apiClient: new ApiClient(),
    tempService: new TempService(),
    cache: new CacheService(),
  },
);

const depsApi = getDependenciesApi(router);

// Remove dependency
depsApi.remove("tempService");

// Safe cleanup (without existence check)
const cleanupDeps = ["cache", "tempService"] as const;
cleanupDeps.forEach((dep) => depsApi.remove(dep));

// After removal
depsApi.has("tempService"); // false
depsApi.get("tempService"); // ReferenceError with the validation plugin; undefined without it
```

## 3. Parameters

### `name` (required)

- **Type**: `keyof Dependencies`
- **Purpose**: Name of dependency to remove
- **Constraint**: Must be a string -- `TypeError` if not (with the validation plugin)

### Behavior for Different Values

| Value            | Behavior                 |
| ---------------- | ------------------------ |
| Existing key     | Removed via `delete`     |
| Non-existing key | No error; `console.warn` with the validation plugin |
| Non-string       | `TypeError` with the validation plugin |

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **Dependency removal**: Dependency is removed from the router's dependency store
- **Warning** (with the validation plugin): `console.warn` when attempting to remove non-existent dependency
  - Format: `[router.removeDependency] Attempted to remove non-existent dependency: "{name}"`

## 6. Possible Errors

| Condition         | Error Type    | Message                                                                   |
| ----------------- | ------------- | ------------------------------------------------------------------------- |
| Router disposed   | `RouterError` | `DISPOSED`                                                                |
| `name` not string | `TypeError`   | `[router.removeDependency] dependency name must be a string, got {type}` |

> **These `TypeError`s need [`@real-router/validation-plugin`](./validation-plugin).** Bare core does not check the argument — measured, it accepts a non-string name silently (`set(123, "v")` registers the key `"123"`; `get` / `has` / `remove` simply answer). The `DISPOSED` check is always on.


Non-existent dependency does **not** throw -- with the validation plugin it logs a warning instead; bare core removes nothing and says nothing. This is intentional for idempotent cleanup.

### Error Examples

```typescript
const depsApi = getDependenciesApi(router);

// TypeError: not a string
// @ts-expect-error — a dependency name is a string
depsApi.remove(123);
// TypeError: [router.removeDependency] dependency name must be a string, got number

// RouterError: disposed router
router.dispose();
const depsAfterDispose = getDependenciesApi(router);
depsAfterDispose.remove("cache");
// RouterError: DISPOSED
```

## 7. Related Methods

| Method                                          | When to use                             |
| ----------------------------------------------- | --------------------------------------- |
| [getDependenciesApi().has](hasDependency)       | Check before removal (to avoid warning) |
| [getDependenciesApi().set](setDependency)       | Set a dependency                        |
| [getDependenciesApi().get](getDependency)       | Get a dependency                        |
| [getDependenciesApi().getAll](getDependencies)  | Get all dependencies (shallow copy)     |
| [getDependenciesApi().reset](resetDependencies) | Remove all dependencies                 |

### Comparison with reset

```typescript
const depsApi = getDependenciesApi(router);

// remove -- removes one dependency at a time
depsApi.remove("tempService");
depsApi.remove("cache");

// reset -- removes all at once
depsApi.reset();
```

### Idempotency vs has

```typescript
const depsApi = getDependenciesApi(router);

// Option 1: Safe removal (idempotent)
// No error if it doesn't exist (a warning with the validation plugin)
depsApi.remove("featureFlags");

// Option 2: Check before removal (no warning)
if (depsApi.has("featureFlags")) {
  depsApi.remove("featureFlags");
}
```

## 8. Behavior

### Main Scenarios

- **Removes existing dependency**: `has()` returns `false` after removal
- **Idempotent**: Safe to call multiple times; with the validation plugin, subsequent calls log a warning
- **Disposed router**: Throws `RouterError(DISPOSED)` on any mutating call

### From Tests

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

interface Deps {
  foo?: number;
  dep1?: number;
  dep2?: number;
  dep3?: number;
}

const router = createRouter<Deps>([], {}, { foo: 1 });
const depsApi = getDependenciesApi(router);

// Removes existing dependency
depsApi.remove("foo");
expect(depsApi.has("foo")).toBe(false);
```

### Warning for Non-Existent

The warnings below need `@real-router/validation-plugin` registered on `router`; bare core removes silently.

```typescript
const depsApi = getDependenciesApi(router);
const warnSpy = vi.spyOn(console, "warn");

// @ts-expect-error — not a declared dependency
depsApi.remove("nonexistent");
expect(warnSpy).toHaveBeenCalledWith(
  '[router.removeDependency] Attempted to remove non-existent dependency: "nonexistent"',
);
```

### Idempotent Removal

```typescript
const depsApi = getDependenciesApi(router);
const warnSpy = vi.spyOn(console, "warn");

// First removal -- success
depsApi.remove("foo");
expect(depsApi.has("foo")).toBe(false);

// Second removal -- warning, but no error
depsApi.remove("foo");
expect(warnSpy).toHaveBeenCalled();
```

### Disposed Router

```typescript
const depsApi = getDependenciesApi(router);

router.dispose();

expect(() => {
  depsApi.remove("foo");
}).toThrowError(expect.objectContaining({ code: "DISPOSED" }));
```

### Safe Cleanup Pattern

```typescript
const depsApi = getDependenciesApi(router);
const warnSpy = vi.spyOn(console, "warn");

// Cleanup without existence check
const cleanupDeps = ["dep1", "dep2", "dep3"] as const;

depsApi.set("dep1", 1);
// dep2 and dep3 don't exist

// Doesn't throw error
expect(() => {
  cleanupDeps.forEach((dep) => depsApi.remove(dep));
}).not.toThrowError();

// Warnings for non-existent (dep2 and dep3)
expect(warnSpy).toHaveBeenCalledTimes(2);
```

### Edge Cases

- **Repeated removal**: Idempotent (no error; a warning with the validation plugin)
- **Integration with getAll**: Removed keys do not appear in result
- **After removal**: `get()` throws `ReferenceError` for the removed key with the validation plugin, and returns `undefined` without it

### Guarantees

- Returns `void` (no chaining)
- Throws `RouterError(DISPOSED)` if router is disposed
- Throws `TypeError` if name is not a string (with the validation plugin)
- Idempotent -- safe to call multiple times
- Warning for non-existent (with the validation plugin; informative without breaking)
- Uses `Object.hasOwn()` for prototype pollution protection
