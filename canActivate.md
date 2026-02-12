# router.canActivate

> **⚠️ DEPRECATED**: This method is deprecated as of v9.x. Use [`addActivateGuard()`](./addActivateGuard.md) instead.
> The functionality is identical, but the new name better reflects the method's purpose (adding a guard).
> See [Migration Guide](#migration) below.

## 1. Overview

- **What it does**: Registers a guard (protective function) that is called before route activation. The guard can allow or block navigation to the route.
- **When to use**:
  - For protecting routes from unauthorized access
  - For checking conditions before navigation (permissions, subscription, etc.)
  - For validating route parameters

## 2. Signature

```typescript
router.canActivate(
  name: string,
  canActivateHandler: ActivationFnFactory<Dependencies> | boolean,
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
// Boolean shorthand — always allow
router.canActivate("public", true);

// Boolean shorthand — always block
router.canActivate("admin", false);

// Factory function with auth check
router.canActivate("profile", (router, getDependency) => {
  const auth = getDependency("auth");

  return (toState, fromState, done) => {
    if (auth.isLoggedIn()) {
      done(); // Allow
    } else {
      done(new Error("Not authenticated")); // Block
    }
  };
});

// Async guard
router.canActivate("premium", (router) => {
  return async (toState) => {
    const hasAccess = await checkPremiumAccess(toState.params.userId);
    return hasAccess;
  };
});

// Chaining (fluent interface)
router
  .canActivate("admin", false)
  .canActivate("users", true)
  .canActivate("settings", authGuardFactory);
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard is registered
- **Allowed values**:
  - Empty string `""` (root route)
  - Dot-separated names (`"users.profile"`)
  - ASCII letters, digits, `_`, `-`
  - System routes with `@@` prefix (`"@@router/UNKNOWN_ROUTE"`)
  - Maximum 10,000 characters
- **On error**:
  - `TypeError` for non-strings (`null`, `undefined`, numbers, objects)
  - `TypeError` for invalid names (spaces, `/`, Unicode, `.route`, `route.`, `route..name`)
  - `TypeError` for names with null-bytes (injection protection)

### `canActivateHandler` (required)

- **Type**: `ActivationFnFactory<Dependencies> | boolean`
- **Purpose**: Guard logic — factory function or boolean shorthand
- **Allowed values**:
  - `true` — always allow activation
  - `false` — always block activation
  - Factory function `(router, getDependency) => ActivationFn`
- **On error**:
  - `TypeError` for `null`, `undefined`, numbers, strings, objects
  - `TypeError` if factory returns non-function

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Purpose**: Returns router instance for chaining (fluent interface)

## 5. Side Effects

- **Guard registration**: Handler is saved in Map and immediately compiled
- **Warning on overwrite**: If guard for route already exists, warning is logged to console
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

| Method            | When to use                    |
| ----------------- | ------------------------------ |
| `canDeactivate()` | Protection when leaving route  |
| `navigate()`      | Calls guards during navigation |

## Migration

Replace `router.canActivate(name, guard)` with `router.addActivateGuard(name, guard)`.

**Before:**

```typescript
router.canActivate("admin", authGuardFactory);
```

**After:**

```typescript
router.addActivateGuard("admin", authGuardFactory);
```

The functionality is identical. A deprecation warning will be logged to the console when using the old method.

## 8. Behavior

### Main Scenarios

- **Blocking navigation**: If guard returns `false` or Error, navigation is cancelled with `CANNOT_ACTIVATE` code
- **Allowing navigation**: If guard returns `true` or calls `done()`, navigation continues
- **Overwriting**: New guard replaces previous one (with warning)
- **Fluent interface**: Method returns `router` for chaining

### Test Examples

```typescript
// Blocking navigation
router.canActivate("admin", false);
router.navigate("admin", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_ACTIVATE);
  expect(err?.segment).toBe("admin");
});

// Allowing navigation
router.canActivate("admin", true);
router.navigate("admin", (err) => {
  expect(err).toBe(undefined);
});
expect(router.getState()?.name).toBe("admin");

// Overwriting guard
router.canActivate("admin", false);
router.canActivate("admin", true); // Warning in console
router.navigate("admin");
expect(router.getState()?.name).toBe("admin"); // Passes

// Factory receives router and getDependency
router.canActivate("route", (r, getDep) => {
  expect(r).toBe(router);
  expect(getDep).toBe(router.getDependency);
  return () => true;
});
```

### Edge Cases

- **Empty string**: Valid name for root route
- **Non-existent route**: Guard is registered without error (just not called)
- **Boolean shorthand**: `true`/`false` are converted to functions
- **Prototype pollution keys**: `__proto__`, `constructor`, `hasOwnProperty` are safe (Map-based storage)
- **Proxy/bound functions**: Accepted as valid factories

### Route Name Validation

```typescript
// Valid
router.canActivate("", true); // Root route
router.canActivate("users", true); // Simple name
router.canActivate("users.profile", true); // Nested route
router.canActivate("@@router/UNKNOWN_ROUTE", false); // System route

// Invalid
router.canActivate("   ", true); // TypeError: whitespace only
router.canActivate("route/name", true); // TypeError: slash
router.canActivate(".route", true); // TypeError: starts with dot
router.canActivate("route.", true); // TypeError: ends with dot
router.canActivate("route..name", true); // TypeError: double dot
router.canActivate("route\0", true); // TypeError: null byte
router.canActivate("route🚀", true); // TypeError: emoji
```

### Atomicity and Consistency

```typescript
// Rollback on factory error
const factoryThatThrows = () => {
  throw new Error("Init failed");
};

expect(() => router.canActivate("route", factoryThatThrows)).toThrowError();

// Factory is NOT registered - navigation will proceed without blocking
router.start("/home", () => {
  router.navigate("route", {}, {}, (err) => {
    // No CANNOT_ACTIVATE error - guard wasn't registered
    expect(err?.code).not.toBe("CANNOT_ACTIVATE");
  });
});

// Protection from self-modification
expect(() => {
  router.canActivate("route", (r) => {
    r.canActivate("route", true); // Error: Cannot modify during registration
    return () => true;
  });
}).toThrowError();

// But OTHER routes can be registered
router.canActivate("parent", (r) => {
  r.canActivate("parent.child", true); // OK
  return () => true;
});
```

### Limits

```typescript
// 50 handlers → console.warn
// 100 handlers → console.error
// 200 handlers → throw Error

for (let i = 0; i < 200; i++) {
  router.canActivate(`route${i}`, true); // Error on 200th
}
// Error: Lifecycle handler limit exceeded (200)

// Overwriting doesn't increase counter
router.canActivate("route1", false); // Overwrite — OK
```

### Guarantees

- Factory is called immediately on registration (eager compilation)
- On factory error, rollback occurs (handler is not saved)
- Self-modification is blocked to prevent desync
- Limits protect from memory leaks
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

### Breaking Changes

#### 🟡 MEDIUM — Route Name Validation

**Was (master):**

```typescript
// Any names accepted without validation
router.canActivate(null, true); // Worked (undefined behavior)
router.canActivate(123, true); // Worked (coerced to string)
router.canActivate("route/path", true); // Worked
router.canActivate("route..name", true); // Worked
```

**Now (current):**

```typescript
router.canActivate(null, true); // TypeError: Route name must be a string
router.canActivate(123, true); // TypeError: Route name must be a string
router.canActivate("route/path", true); // TypeError: Invalid route name
router.canActivate("route..name", true); // TypeError: Invalid route name
```

**Impact:** Code with invalid route names will now get clear error instead of undefined behavior. Security improvement.

#### 🟡 MEDIUM — Handler Validation

**Was (master):**

```typescript
// Any values accepted
router.canActivate("route", null); // Silently failed later
router.canActivate("route", "string"); // undefined behavior
router.canActivate("route", 123); // undefined behavior
```

**Now (current):**

```typescript
router.canActivate("route", null); // TypeError: Handler must be a boolean or factory function
router.canActivate("route", "string"); // TypeError: Handler must be a boolean or factory function
router.canActivate("route", 123); // TypeError: Handler must be a boolean or factory function
```

**Impact:** Early fail-fast instead of delayed errors. DX improvement.

#### 🟢 LOW — Handler Count Limits

**Was (master):**

```typescript
// No limits — potential memory leak
for (let i = 0; i < 10000; i++) {
  router.canActivate(`route${i}`, true); // OK
}
```

**Now (current):**

```typescript
// Limits protect from memory leaks
for (let i = 0; i < 200; i++) {
  router.canActivate(`route${i}`, true); // Error on 200th
}
// Error: Lifecycle handler limit exceeded (200)
```

**Impact:** Protection from architectural problems. Recommended to use middleware for cross-cutting concerns.

### Implementation Changes

#### New Functionality

- **Map-based storage**: O(1) operations instead of Object
- **Full validation**: Types, name format, length, forbidden characters
- **Atomic operations**: Rollback on factory error
- **Self-modification protection**: `registering` Set prevents desync
- **Handler limits**: 50 warn / 100 error / 200 throw
- **Warning on overwrite**: Logging for debugging
- **TypeScript generics**: `Dependencies` type parameter

#### Optimizations

- **Eager compilation**: Factory called on registration, not on navigation
- **Separate Maps**: Factories and functions stored separately for different use cases
- **Cached boolean factories**: `booleanToFactory()` caches activation function

#### Fixed Bugs

- **Prototype pollution**: Map is not vulnerable to `__proto__`, `constructor`
- **Null byte injection**: Validation blocks `\0` in names
- **Unicode homoglyph attacks**: Only ASCII in route names

### Migration Guide

#### Checklist

- [ ] Verify all route names are valid strings
- [ ] Ensure handlers are `boolean` or `function`
- [ ] If > 200 handlers — refactor to middleware
- [ ] Handle new `TypeError` in catch blocks (if any)

#### Migration Examples

**Invalid names**

```typescript
// ❌ Old code
router.canActivate("user/profile", true); // Slash in name

// ✅ New code
router.canActivate("user.profile", true); // Dot-separated
```

**Invalid handlers**

```typescript
// ❌ Old code
router.canActivate("route", null); // Failed later

// ✅ New code
router.canActivate("route", false); // Explicit boolean
```

**Many handlers**

```typescript
// ❌ Old code — 500 separate guards
routes.forEach((route) => {
  router.canActivate(route.name, authGuard);
});

// ✅ New code — middleware
router.useMiddleware(() => (toState, fromState, done) => {
  if (requiresAuth(toState.name)) {
    return authCheck(toState, fromState, done);
  }
  done();
});
```

### Summary

| Category         | Status                                      |
| ---------------- | ------------------------------------------- |
| Breaking Changes | 🟡 MEDIUM (parameter validation)            |
| New validation   | ✅ Types, format, length, characters        |
| Optimizations    | ✅ Map, eager compilation, caching          |
| Bug fixes        | ✅ Prototype pollution, null byte injection |
| New limits       | ✅ 50/100/200 handlers                      |
| Atomicity        | ✅ Rollback on factory error                |

> **Maximum severity**: 🟡 MEDIUM
>
> Changes only affect code with invalid parameters. For most projects no migration is required — new validation will catch existing bugs earlier. Recommended to check handler count and consider middleware for cross-cutting concerns.
