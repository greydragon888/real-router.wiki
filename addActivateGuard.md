# router.addActivateGuard

## 1. Overview

- **What it does**: Registers a guard (protective function) that is called before route activation. The guard can allow or block navigation to the route.
- **When to use**:
  - For protecting routes from unauthorized access
  - For checking conditions before navigation (permissions, subscription, etc.)
  - For validating route parameters

## 2. Signature

```typescript
router.addActivateGuard(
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
router.addActivateGuard("public", true);

// Boolean shorthand — always block
router.addActivateGuard("admin", false);

// Factory function with auth check
router.addActivateGuard("profile", (router, getDependency) => {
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
router.addActivateGuard("premium", (router) => {
  return async (toState) => {
    const hasAccess = await checkPremiumAccess(toState.params.userId);
    return hasAccess;
  };
});

// Chaining (fluent interface)
router
  .addActivateGuard("admin", false)
  .addActivateGuard("users", true)
  .addActivateGuard("settings", authGuardFactory);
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

| Method                  | When to use                                   |
| ----------------------- | --------------------------------------------- |
| `addDeactivateGuard()`  | Protection when leaving route                 |
| `removeActivateGuard()` | Remove a previously registered guard          |
| `canNavigateTo()`       | Check if navigation would be allowed          |
| `navigate()`            | Calls guards during navigation                |
| `canActivate()`         | Deprecated — use `addActivateGuard()` instead |

## 8. Behavior

### Main Scenarios

- **Blocking navigation**: If guard returns `false` or Error, navigation is cancelled with `CANNOT_ACTIVATE` code
- **Allowing navigation**: If guard returns `true` or calls `done()`, navigation continues
- **Overwriting**: New guard replaces previous one (with warning)
- **Fluent interface**: Method returns `router` for chaining

### Test Examples

```typescript
// Blocking navigation
router.addActivateGuard("admin", false);
router.navigate("admin", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_ACTIVATE);
  expect(err?.segment).toBe("admin");
});

// Allowing navigation
router.addActivateGuard("admin", true);
router.navigate("admin", (err) => {
  expect(err).toBe(undefined);
});
expect(router.getState()?.name).toBe("admin");

// Overwriting guard
router.addActivateGuard("admin", false);
router.addActivateGuard("admin", true); // Warning in console
router.navigate("admin");
expect(router.getState()?.name).toBe("admin"); // Passes

// Factory receives router and getDependency
router.addActivateGuard("route", (r, getDep) => {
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
router.addActivateGuard("", true); // Root route
router.addActivateGuard("users", true); // Simple name
router.addActivateGuard("users.profile", true); // Nested route
router.addActivateGuard("@@router/UNKNOWN_ROUTE", false); // System route

// Invalid
router.addActivateGuard("   ", true); // TypeError: whitespace only
router.addActivateGuard("route/name", true); // TypeError: slash
router.addActivateGuard(".route", true); // TypeError: starts with dot
router.addActivateGuard("route.", true); // TypeError: ends with dot
router.addActivateGuard("route..name", true); // TypeError: double dot
router.addActivateGuard("route\0", true); // TypeError: null byte
router.addActivateGuard("route🚀", true); // TypeError: emoji
```

### Atomicity and Consistency

```typescript
// Rollback on factory error
const factoryThatThrows = () => {
  throw new Error("Init failed");
};

expect(() =>
  router.addActivateGuard("route", factoryThatThrows),
).toThrowError();

// Factory is NOT registered - navigation will proceed without blocking
router.start("/home", () => {
  router.navigate("route", {}, {}, (err) => {
    // No CANNOT_ACTIVATE error - guard wasn't registered
    expect(err?.code).not.toBe("CANNOT_ACTIVATE");
  });
});

// Protection from self-modification
expect(() => {
  router.addActivateGuard("route", (r) => {
    r.addActivateGuard("route", true); // Error: Cannot modify during registration
    return () => true;
  });
}).toThrowError();

// But OTHER routes can be registered
router.addActivateGuard("parent", (r) => {
  r.addActivateGuard("parent.child", true); // OK
  return () => true;
});
```

### Limits

```typescript
// 50 handlers → console.warn
// 100 handlers → console.error
// 200 handlers → throw Error

for (let i = 0; i < 200; i++) {
  router.addActivateGuard(`route${i}`, true); // Error on 200th
}
// Error: Lifecycle handler limit exceeded (200)

// Overwriting doesn't increase counter
router.addActivateGuard("route1", false); // Overwrite — OK
```

### Guarantees

- Factory is called immediately on registration (eager compilation)
- On factory error, rollback occurs (handler is not saved)
- Self-modification is blocked to prevent desync
- Limits protect from memory leaks
- Boolean shorthand is compiled to function
- Method always returns `router` (even on warning)

## Migration

This method replaces the deprecated `canActivate()` method. The functionality is identical.

**Before:**

```typescript
router.canActivate("admin", authGuardFactory);
```

**After:**

```typescript
router.addActivateGuard("admin", authGuardFactory);
```

The new name better reflects the method's purpose (adding a guard) and avoids confusion with the `canNavigateTo()` method which checks if navigation is allowed.
