# router.canDeactivate

> **⚠️ DEPRECATED**: This method is deprecated as of v9.x. Use [`addDeactivateGuard()`](./addDeactivateGuard.md) instead.
> The functionality is identical, but the new name better reflects the method's purpose (adding a guard).
> See [Migration Guide](#migration) below.

## 1. Overview

- **What it does**: Registers a guard (protective function) that is called before route deactivation. The guard can allow or block leaving the route.
- **When to use**:
  - For preventing loss of unsaved data
  - For confirming page leave (confirm dialog)
  - For cleaning up resources before leaving (with cancel option)

## 2. Signature

```typescript
router.canDeactivate(
  name: string,
  canDeactivateHandler: ActivationFnFactory<Dependencies> | boolean,
): Router<Dependencies>
```

### Types

```typescript
type ActivationFnFactory<Dependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => ActivationFn;

type ActivationFn = (
  toState: State,
  fromState: State | undefined,
  done: DoneFn,
) => boolean | Promise<boolean> | void;

type DoneFn = (err?: Error | boolean | null) => void;
```

### Usage Examples

```typescript
// Boolean shorthand — always allow leaving
router.canDeactivate("public", true);

// Boolean shorthand — block leaving
router.canDeactivate("editor", false);

// Factory function with confirmation
router.canDeactivate("editor", (router, getDependency) => {
  const formState = getDependency("formState");

  return (toState, fromState, done) => {
    if (formState.hasUnsavedChanges()) {
      const confirmed = confirm("Discard unsaved changes?");
      done(confirmed ? undefined : new Error("User cancelled"));
    } else {
      done(); // Allow leaving
    }
  };
});

// Async guard with autosave
router.canDeactivate("document", (router) => {
  return async (toState, fromState) => {
    await autosave();
    return true; // Allow leaving after save
  };
});

// Chaining (fluent interface)
router
  .canDeactivate("editor", unsavedChangesGuard)
  .canDeactivate("wizard", confirmStepGuard)
  .canDeactivate("checkout", orderGuard);
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard is registered
- **Allowed values**:
  - Empty string `""` (root route)
  - Dot-separated names (`"users.profile"`)
  - ASCII letters, digits, `_`, `-`
  - System routes with `@@` prefix (`"@@notFound"`)
  - Maximum 10,000 characters
- **On error**:
  - `TypeError` for non-strings (`null`, `undefined`, numbers, objects)
  - `TypeError` for invalid names (spaces, `/`, Unicode, `.route`, `route.`, `route..name`)
  - `TypeError` for names with null-bytes

### `canDeactivateHandler` (required)

- **Type**: `ActivationFnFactory<Dependencies> | boolean`
- **Purpose**: Guard logic — factory function or boolean shorthand
- **Allowed values**:
  - `true` — always allow deactivation
  - `false` — always block deactivation
  - Factory function `(router, getDependency) => ActivationFn`
- **On error**:
  - `TypeError` for `null`, `undefined`, numbers, strings, objects
  - `TypeError` if factory returns non-function

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Purpose**: Returns router instance for chaining (fluent interface)

## 5. Side Effects

- **Guard registration**: Handler is saved in Map and immediately compiled
- **Warning on overwrite**: If guard for route already exists, warning is logged
- **Warning/Error on limit reached**:
  - 50 handlers: `console.warn`
  - 100 handlers: `console.error`
  - 200 handlers: throws `Error`

## 6. Possible Errors

| Condition                    | Error Type  | Message                                                     |
| ---------------------------- | ----------- | ----------------------------------------------------------- |
| `name` not a string          | `TypeError` | `Route name must be a string, got {type}`                   |
| Invalid route name           | `TypeError` | `Invalid route name: ...`                                   |
| Name > 10,000 characters     | `TypeError` | `Route name exceeds maximum length`                         |
| Handler not boolean/function | `TypeError` | `Handler must be a boolean or factory function, got {type}` |
| Factory returns non-function | `TypeError` | `Factory must return a function, got {type}`                |
| Factory throws error         | `Error`     | Original factory error                                      |
| Self-modification attempt    | `Error`     | `Cannot modify route "{name}" during its own registration`  |
| Limit exceeded (200)         | `Error`     | `Lifecycle handler limit exceeded (200)`                    |

## 7. Related Methods

| Method          | When to use                    |
| --------------- | ------------------------------ |
| `canActivate()` | Protection when entering route |
| `navigate()`    | Calls guards during navigation |

## Migration

Replace `router.canDeactivate(name, guard)` with `router.addDeactivateGuard(name, guard)`.

**Before:**

```typescript
router.canDeactivate("editor", unsavedChangesGuard);
```

**After:**

```typescript
router.addDeactivateGuard("editor", unsavedChangesGuard);
```

The functionality is identical. A deprecation warning will be logged to the console when using the old method.

## 8. Behavior

### Main Scenarios

- **Blocking navigation**: If guard returns `false`, Promise.reject(), or Error, navigation is cancelled with `CANNOT_DEACTIVATE` code
- **Allowing navigation**: If guard returns `true` or calls `done()`, navigation continues
- **Overwriting**: New guard replaces previous one (with warning)
- **Fluent interface**: Method returns `router` for chaining

### Test Examples

```typescript
// Blocking with Promise.reject
router.canDeactivate("users.list", () => () => Promise.reject());
router.navigate("users.list");
router.navigate("users", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_DEACTIVATE);
  expect(err?.segment).toBe("users.list");
});

// Blocking with throw Error
router.canDeactivate("users.list", () => () => {
  throw new Error("blocked");
});
router.navigate("users.list");
router.navigate("users", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_DEACTIVATE);
});

// Overwriting guard
router.canDeactivate("users.list", false); // Blocks
router.canDeactivate("users.list", true); // Warning + allows
router.navigate("users.list");
router.navigate("users", (err) => {
  expect(err).toBe(undefined); // Passes
});
```

### Edge Cases

- **Empty string**: Valid name for root route
- **Non-existent route**: Guard is registered without error (just not called)
- **Boolean shorthand**: `true`/`false` are converted to functions
- **Guards cannot redirect**: Returning State object causes `CANNOT_DEACTIVATE` with `attemptedRedirect`
- **System routes**: `@@notFound` and other `@@` prefixes are allowed

### Route Name Validation

```typescript
// Valid
router.canDeactivate("", true); // Root route
router.canDeactivate("users", true); // Simple name
router.canDeactivate("users.list", true); // Nested route
router.canDeactivate("@@notFound", true); // System route

// Invalid
router.canDeactivate("   ", true); // TypeError: whitespace only
router.canDeactivate("route name", true); // TypeError: space in name
router.canDeactivate("1route", true); // TypeError: starts with digit
router.canDeactivate("route#name", true); // TypeError: special character
router.canDeactivate("route.", true); // TypeError: ends with dot
router.canDeactivate("route..name", true); // TypeError: double dot
```

### Atomicity and Consistency

```typescript
// Rollback on factory error
expect(() => {
  router.canDeactivate("route", () => null); // Factory returns null
}).toThrowError(TypeError);

// Guard is NOT registered - navigation will proceed without blocking
router.start("/route", (err, state) => {
  router.navigate("other", {}, {}, (navErr) => {
    // No CANNOT_DEACTIVATE error - guard wasn't registered
    expect(navErr?.code).not.toBe("CANNOT_DEACTIVATE");
  });
});

// Invalid handler types are rejected
expect(() => router.canDeactivate("bad", "string")).toThrowError(TypeError);
```

### Limits

```typescript
// 50 handlers → console.warn
// 100 handlers → console.error
// 200 handlers → throw Error

for (let i = 0; i < 200; i++) {
  router.canDeactivate(`route${i}`, true); // Error on 200th
}
// Error: Lifecycle handler limit exceeded (200)

// Overwriting doesn't increase counter
router.canDeactivate("route1", false); // Overwrite — OK

// Limits are separate for canActivate and canDeactivate
// Can have 199 canActivate + 199 canDeactivate
```

### Guarantees

- Factory is called immediately on registration (eager compilation)
- On factory error, rollback occurs (handler is not saved)
- Self-modification is blocked to prevent desync
- Limits are separate for canActivate and canDeactivate (200 each)
- Boolean shorthand is compiled to function
- Method always returns `router` (even on warning)

---

## Migration from router5

### Version Comparison

|                         | Master                        | Current                                                       |
| ----------------------- | ----------------------------- | ------------------------------------------------------------- |
| **Signature**           | `(name, handler) => Router`   | `(name: string, handler: Factory \| boolean) => Router<Deps>` |
| **Storage**             | Objects (`{}`)                | `Map` for factories and functions                             |
| **Name validation**     | Absent                        | Full validation (type, format, length, characters)            |
| **Handler validation**  | Absent                        | `TypeError` for invalid types                                 |
| **Factory compilation** | Via `router.executeFactory()` | Direct call `factory(router, getDependency)`                  |
| **Rollback on error**   | No                            | Yes, atomic operation                                         |
| **Limits**              | No                            | 50 warn / 100 error / 200 throw                               |
| **Self-mod protection** | No                            | `registering` Set blocks                                      |
| **Clearing guards**     | `clearCanDeactivate()`        | Use `canDeactivate(name, true)` to allow all                  |

### Breaking Changes

#### 🟡 MEDIUM — Route Name Validation

**Was (master):**

```typescript
// Any names accepted without validation
router.canDeactivate(null, true); // Worked (undefined behavior)
router.canDeactivate(123, true); // Worked (coerced to string)
router.canDeactivate("route name", true); // Worked
router.canDeactivate("route..name", true); // Worked
```

**Now (current):**

```typescript
router.canDeactivate(null, true); // TypeError: Route name must be a string
router.canDeactivate(123, true); // TypeError: Route name must be a string
router.canDeactivate("route name", true); // TypeError: Invalid route name
router.canDeactivate("route..name", true); // TypeError: Invalid route name
```

**Impact:** Code with invalid route names will get clear error instead of undefined behavior.

#### 🟡 MEDIUM — Handler Validation

**Was (master):**

```typescript
// Any values accepted
router.canDeactivate("route", null); // Silently failed later
router.canDeactivate("route", "string"); // undefined behavior
router.canDeactivate("route", 123); // undefined behavior
```

**Now (current):**

```typescript
router.canDeactivate("route", null); // TypeError: Handler must be a boolean or factory function
router.canDeactivate("route", "string"); // TypeError: Handler must be a boolean or factory function
router.canDeactivate("route", 123); // TypeError: Handler must be a boolean or factory function
```

**Impact:** Early fail-fast instead of delayed errors.

#### 🟢 LOW — Clearing Guards Changed

**Was (master):**

```typescript
// Dedicated clear method
router.clearCanDeactivate("route");
```

**Now (current):**

```typescript
// Set guard to always allow (effectively "clearing" it)
router.canDeactivate("route", true);
  // Complete removal from Map
  canDeactivateFactories.delete(name);
  canDeactivateFunctions.delete(name);
  // Warning if handler not found (and silent !== true)
  return router;
};
```

**Impact:** Use `canDeactivate(name, true)` to effectively "clear" a guard.

#### 🟢 LOW — Handler Count Limits

**Was (master):**

```typescript
// No limits
for (let i = 0; i < 10000; i++) {
  router.canDeactivate(`route${i}`, true); // OK
}
```

**Now (current):**

```typescript
// Limits protect from memory leaks
for (let i = 0; i < 200; i++) {
  router.canDeactivate(`route${i}`, true); // Error on 200th
}
// Error: Lifecycle handler limit exceeded (200)
```

**Impact:** Protection from architectural problems. Limits are separate for canActivate and canDeactivate.

### Implementation Changes

#### New Functionality

- **Map-based storage**: O(1) operations instead of Object
- **Full validation**: Types, name format, length, forbidden characters
- **Atomic operations**: Rollback on factory error
- **Self-modification protection**: `registering` Set prevents desync
- **Handler limits**: 50 warn / 100 error / 200 throw (separate for canActivate/canDeactivate)
- **Warning on overwrite**: Logging for debugging
- **TypeScript generics**: `Dependencies` type parameter
- **Boolean shorthand**: `canDeactivate(name, true)` to allow all transitions

#### Optimizations

- **Eager compilation**: Factory called on registration
- **Separate Maps**: Factories and functions stored separately
- **Cached boolean factories**: `booleanToFactory()` caches activation function

#### Fixed Bugs

- **Prototype pollution**: Map is not vulnerable to `__proto__`, `constructor`
- **Memory leak on clear**: `delete` instead of `= undefined`
- **Null byte injection**: Validation blocks `\0` in names

### Migration Guide

#### Checklist

- [ ] Verify all route names are valid strings
- [ ] Ensure handlers are `boolean` or `function`
- [ ] If > 200 handlers — refactor to middleware
- [ ] Replace `clearCanDeactivate(name)` with `canDeactivate(name, true)`

#### Migration Examples

**Invalid names**

```typescript
// ❌ Old code
router.canDeactivate("route name", true); // Space in name

// ✅ New code
router.canDeactivate("route-name", true); // Hyphen instead of space
```

**Invalid handlers**

```typescript
// ❌ Old code
router.canDeactivate("route", null);

// ✅ New code
router.canDeactivate("route", false); // Explicit boolean
```

**Clearing guards**

```typescript
// ❌ Old code
router.clearCanDeactivate("route");

// ✅ New code — set guard to always allow
router.canDeactivate("route", true);
```

### Summary

| Category         | Status                                       |
| ---------------- | -------------------------------------------- |
| Breaking Changes | 🟡 MEDIUM (parameter validation)             |
| New validation   | ✅ Types, format, length, characters         |
| Optimizations    | ✅ Map, eager compilation, caching           |
| Bug fixes        | ✅ Prototype pollution, memory leak on clear |
| New limits       | ✅ 50/100/200 handlers (separate)            |
| Atomicity        | ✅ Rollback on factory error                 |

> **Maximum severity**: 🟡 MEDIUM
>
> Changes are similar to `canActivate`. Only affect code with invalid parameters. For most projects no migration is required. Limits are separate — can have 199 canActivate + 199 canDeactivate simultaneously.
