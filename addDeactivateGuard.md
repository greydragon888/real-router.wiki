# router.addDeactivateGuard

## 1. Overview

- **What it does**: Registers a guard (protective function) that is called before route deactivation. The guard can allow or block leaving the route.
- **When to use**:
  - For preventing loss of unsaved data
  - For confirming page leave (confirm dialog)
  - For cleaning up resources before leaving (with cancel option)

## 2. Signature

```typescript
router.addDeactivateGuard(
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
router.addDeactivateGuard("public", true);

// Boolean shorthand — block leaving
router.addDeactivateGuard("editor", false);

// Factory function with confirmation
router.addDeactivateGuard("editor", (router, getDependency) => {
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
router.addDeactivateGuard("document", (router) => {
  return async (toState, fromState) => {
    await autosave();
    return true; // Allow leaving after save
  };
});

// Chaining (fluent interface)
router
  .addDeactivateGuard("editor", unsavedChangesGuard)
  .addDeactivateGuard("wizard", confirmStepGuard)
  .addDeactivateGuard("checkout", orderGuard);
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

| Method                    | When to use                                     |
| ------------------------- | ----------------------------------------------- |
| `addActivateGuard()`      | Protection when entering route                  |
| `removeDeactivateGuard()` | Remove a previously registered guard            |
| `canNavigateTo()`         | Check if navigation would be allowed            |
| `navigate()`              | Calls guards during navigation                  |
| `addRoute()`              | Declarative guard via `canDeactivate` in config |
| `updateRoute()`           | Dynamic guard via `canDeactivate` in config     |
| `canDeactivate()`         | Deprecated — use `addDeactivateGuard()` instead |

> **Tip**: Deactivation guards can also be set declaratively via route config:
>
> ```typescript
> // Declarative — at route definition
> router.addRoute({ name: "editor", path: "/editor", canDeactivate: guardFactory });
>
> // Dynamic — via updateRoute
> router.updateRoute("editor", { canDeactivate: guardFactory });
> router.updateRoute("editor", { canDeactivate: null }); // remove
>
> // Imperative — via addDeactivateGuard (this method)
> router.addDeactivateGuard("editor", guardFactory);
> ```
>
> All three approaches use the same `ActivationFnFactory` type and produce equivalent behavior.

## 8. Behavior

### Main Scenarios

- **Blocking navigation**: If guard returns `false`, Promise.reject(), or Error, navigation is cancelled with `CANNOT_DEACTIVATE` code
- **Allowing navigation**: If guard returns `true` or calls `done()`, navigation continues
- **Overwriting**: New guard replaces previous one (with warning)
- **Fluent interface**: Method returns `router` for chaining

### Test Examples

```typescript
// Blocking with Promise.reject
router.addDeactivateGuard("users.list", () => () => Promise.reject());
router.navigate("users.list");
router.navigate("users", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_DEACTIVATE);
  expect(err?.segment).toBe("users.list");
});

// Blocking with throw Error
router.addDeactivateGuard("users.list", () => () => {
  throw new Error("blocked");
});
router.navigate("users.list");
router.navigate("users", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_DEACTIVATE);
});

// Overwriting guard
router.addDeactivateGuard("users.list", false); // Blocks
router.addDeactivateGuard("users.list", true); // Warning + allows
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
router.addDeactivateGuard("", true); // Root route
router.addDeactivateGuard("users", true); // Simple name
router.addDeactivateGuard("users.list", true); // Nested route
router.addDeactivateGuard("@@notFound", true); // System route

// Invalid
router.addDeactivateGuard("   ", true); // TypeError: whitespace only
router.addDeactivateGuard("route name", true); // TypeError: space in name
router.addDeactivateGuard("1route", true); // TypeError: starts with digit
router.addDeactivateGuard("route#name", true); // TypeError: special character
router.addDeactivateGuard("route.", true); // TypeError: ends with dot
router.addDeactivateGuard("route..name", true); // TypeError: double dot
```

### Atomicity and Consistency

```typescript
// Rollback on factory error
expect(() => {
  router.addDeactivateGuard("route", () => null); // Factory returns null
}).toThrowError(TypeError);

// Guard is NOT registered - navigation will proceed without blocking
router.start("/route", (err, state) => {
  router.navigate("other", {}, {}, (navErr) => {
    // No CANNOT_DEACTIVATE error - guard wasn't registered
    expect(navErr?.code).not.toBe("CANNOT_DEACTIVATE");
  });
});

// Invalid handler types are rejected
expect(() => router.addDeactivateGuard("bad", "string")).toThrowError(
  TypeError,
);
```

### Limits

```typescript
// 50 handlers → console.warn
// 100 handlers → console.error
// 200 handlers → throw Error

for (let i = 0; i < 200; i++) {
  router.addDeactivateGuard(`route${i}`, true); // Error on 200th
}
// Error: Lifecycle handler limit exceeded (200)

// Overwriting doesn't increase counter
router.addDeactivateGuard("route1", false); // Overwrite — OK

// Limits are separate for addActivateGuard and addDeactivateGuard
// Can have 199 addActivateGuard + 199 addDeactivateGuard
```

### Guarantees

- Factory is called immediately on registration (eager compilation)
- On factory error, rollback occurs (handler is not saved)
- Self-modification is blocked to prevent desync
- Limits are separate for addActivateGuard and addDeactivateGuard (200 each)
- Boolean shorthand is compiled to function
- Method always returns `router` (even on warning)

## Migration

This method replaces the deprecated `canDeactivate()` method. The functionality is identical.

**Before:**

```typescript
router.canDeactivate("editor", unsavedChangesGuard);
```

**After:**

```typescript
router.addDeactivateGuard("editor", unsavedChangesGuard);
```

The new name better reflects the method's purpose (adding a guard) and avoids confusion with the `canNavigateTo()` method which checks if navigation is allowed.
