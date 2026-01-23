# router.clearCanActivate

## 1. Overview

- **What it does**: Removes a registered `canActivate` guard for the specified route. After removal, the guard will not be called when navigating to the route.
- **When to use**:
  - For dynamically removing route protection
  - When access conditions change (e.g., after authentication)
  - When cleaning up component resources

## 2. Signature

```typescript
router.clearCanActivate(name: string, silent?: boolean): Router<Dependencies>
```

### Usage Examples

```typescript
// Remove guard
router.clearCanActivate("admin");

// Remove without warning (if handler not found)
router.clearCanActivate("nonexistent", true);

// Chaining (fluent interface)
router.clearCanActivate("admin").clearCanActivate("settings").navigate("home");

// Dynamic management after authentication
function onLogin() {
  authenticateUser();
  router.clearCanActivate("dashboard"); // Can now access
}
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard is removed
- **Allowed values**:
  - Empty string `""` (root route)
  - Dot-separated names (`"users.profile.settings"`)
  - ASCII letters, digits, `_`, `-`
  - System routes with `@@` prefix
  - Maximum 10,000 characters
- **On error**:
  - `TypeError` for non-strings
  - `TypeError` for invalid names

### `silent` (optional)

- **Type**: `boolean`
- **Default value**: `false`
- **Purpose**: Suppresses warning if handler not found
- **When to use**:
  - When cleaning up resources and unsure if guard is registered
  - In component cleanup logic

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **Purpose**: Returns router instance for chaining (fluent interface)

## 5. Side Effects

- **Removal from Map**: Handler is removed from both Maps (factories and functions)
- **Warning**: If handler not found and `silent !== true`, warning is logged to console

## 6. Possible Errors

| Condition                 | Error Type  | Message                                                    |
| ------------------------- | ----------- | ---------------------------------------------------------- |
| `name` not a string       | `TypeError` | `Route name must be a string, got {type}`                  |
| Invalid route name        | `TypeError` | `Invalid route name: ...`                                  |
| Name > 10,000 characters  | `TypeError` | `Route name exceeds maximum length`                        |
| Self-modification attempt | `Error`     | `Cannot modify route "{name}" during its own registration` |

**Note**: Removing non-existent handler does NOT throw an error, but logs a warning.

## 7. Related Methods

| Method                    | When to use                |
| ------------------------- | -------------------------- |
| `canActivate()`           | Register guard             |
| `clearCanDeactivate()`    | Remove canDeactivate guard |
| `getLifecycleFactories()` | Check registered factories |
| `getLifecycleFunctions()` | Check compiled functions   |

## 8. Behavior

### Main Scenarios

- **Handler removal**: After calling `clearCanActivate`, guard is not called during navigation
- **Dual deletion**: Handler is removed from both Maps (factories and functions)
- **Warning**: Attempting to remove non-existent handler logs a warning
- **Fluent interface**: Method returns `router` for chaining

### Test Examples

```typescript
// Remove handler
router.canActivate("users", false);
expect(router.getLifecycleFunctions()[1].users).toBeDefined();

router.clearCanActivate("users");
expect(router.getLifecycleFunctions()[1].users).toBe(undefined);

// Navigation after removing blocking guard
router.canActivate("admin", false);

router.navigate("admin", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_ACTIVATE); // Blocked
});

router.clearCanActivate("admin");

router.navigate("admin", (err) => {
  expect(err).toBe(undefined); // Now passes
});

expect(router.getState()?.name).toBe("admin");
```

### Edge Cases

- **Non-existent handler**: Logs warning but does not throw error
- **Silent mode**: `clearCanActivate('name', true)` suppresses warning
- **Idempotent**: Safe to call multiple times for same route
- **Re-registration**: After clear, new guard can be registered
- **Self-modification**: Factory cannot call clear for itself

### Dual Deletion

```typescript
// Removal from both Maps
router.canActivate("route", true);

const [, factoriesBefore] = router.getLifecycleFactories();
const [, functionsBefore] = router.getLifecycleFunctions();
expect(factoriesBefore.route).toBeDefined();
expect(functionsBefore.route).toBeDefined();

router.clearCanActivate("route");

const [, factoriesAfter] = router.getLifecycleFactories();
const [, functionsAfter] = router.getLifecycleFunctions();
expect(factoriesAfter.route).toBe(undefined);
expect(functionsAfter.route).toBe(undefined);
```

### Warning Behavior

```typescript
// Warning when removing non-existent
const warnSpy = vi.spyOn(console, "warn");

router.clearCanActivate("nonExistent");

expect(warnSpy).toHaveBeenCalledWith(
  expect.stringMatching(/No canActivate handler found.*nonExistent/),
);

// Silent mode suppresses warning
warnSpy.mockClear();
router.clearCanActivate("nonExistent", true);
expect(warnSpy).not.toHaveBeenCalled();
```

### Multiple Operations

```typescript
// Idempotent
router.canActivate("route", true);
router.clearCanActivate("route");
router.clearCanActivate("route"); // OK, only warning
router.clearCanActivate("route"); // OK

// Re-registration
router.canActivate("route", true);
router.clearCanActivate("route");
router.canActivate("route", false); // New guard
```

### Self-Modification Protection

```typescript
// Factory cannot remove itself
expect(() => {
  router.canActivate("selfClear", (r) => {
    r.clearCanActivate("selfClear", true); // Error!
    return () => true;
  });
}).toThrowError(/Cannot modify route "selfClear" during its own registration/);
```

### Guarantees

- Handler is completely removed from both Maps (factories + functions)
- Method is idempotent — safe for multiple calls
- Self-modification is blocked
- After clear, new guard can be registered
- Method always returns `router`

---

## Migration from router5

### Version Comparison

|                          | Master         | Current                                            |
| ------------------------ | -------------- | -------------------------------------------------- |
| **Method**               | ❌ Not present | ✅ Added                                           |
| **Signature**            | —              | `(name: string, silent?: boolean) => Router<Deps>` |
| **Silent parameter**     | —              | ✅ Suppresses warning                              |
| **Removal method**       | —              | `Map.delete()`                                     |
| **Name validation**      | —              | Full validation (type, format, length)             |
| **Warning on not found** | —              | Yes (if `silent !== true`)                         |
| **Self-mod protection**  | —              | ✅ `registering` Set blocks                        |

### 1. Breaking Changes

**No breaking changes** — method is entirely new.

### 2. New Functionality

In master version **`clearCanActivate` method does not exist**. This is entirely new functionality.

**Was (master):**

```typescript
// No way to remove canActivate guard
router.canActivate("admin", false);
// Guard registered forever, cannot programmatically remove
```

**Now (current):**

```typescript
router.canActivate("admin", false);
router.clearCanActivate("admin"); // Guard removed
router.navigate("admin"); // Now works
```

### New Method Capabilities

- **Dynamic protection management**: Ability to remove guards at runtime
- **`silent` parameter**: Suppress warnings during cleanup
- **Route name validation**: Type, format, and length checking
- **Map.delete()**: Complete removal from Map (memory freed)
- **Self-modification protection**: Blocks removal during registration
- **Warning on not found**: Debugging assistance
- **Fluent interface**: Chaining support

### 3. Migration Guide

#### Checklist

- [ ] Use `clearCanActivate()` for dynamic protection removal
- [ ] Add `silent: true` to component cleanup logic

#### Migration Examples

**Dynamic protection removal (new capability)**

```typescript
// ❌ Old code — impossible
// Guards could not be removed after registration

// ✅ New code — dynamic management
router.canActivate("premium", checkPremiumAccess);

function onUpgrade() {
  upgradeToPremium();
  router.clearCanActivate("premium"); // No longer need to check
}
```

**Cleanup in React component**

```typescript
// ✅ Recommended pattern
useEffect(() => {
  router.canActivate("editor", authGuard);

  return () => {
    router.clearCanActivate("editor", true); // silent — unknown state
  };
}, []);
```

### 4. Summary

| Category            | Status                                   |
| ------------------- | ---------------------------------------- |
| Breaking Changes    | 🟢 NONE (new method)                     |
| New functionality   | ✅ Dynamic removal of canActivate guards |
| `silent` parameter  | ✅ Suppress warning during cleanup       |
| Validation          | ✅ Full route name validation            |
| Self-mod protection | ✅ Blocks removal during registration    |

> **Maximum severity**: 🟢 NONE
>
> This is an entirely new method. In master version there was no way to programmatically remove a canActivate guard. The new method adds the ability to dynamically manage route protection.
