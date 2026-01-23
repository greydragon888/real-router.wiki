# router.clearCanDeactivate

## 1. Overview

- **What it does**: Removes a registered `canDeactivate` guard for the specified route. After removal, the guard will not be called when leaving the route.
- **When to use**:
  - For dynamically removing route protection
  - After saving data (when guard is no longer needed)
  - When cleaning up component resources

## 2. Signature

```typescript
router.clearCanDeactivate(name: string, silent?: boolean): Router<Dependencies>
```

### Usage Examples

```typescript
// Remove guard
router.clearCanDeactivate("editor");

// Remove without warning (if handler not found)
router.clearCanDeactivate("nonexistent", true);

// Chaining (fluent interface)
router
  .clearCanDeactivate("editor")
  .clearCanDeactivate("wizard")
  .navigate("home");

// Dynamic management
function onSave() {
  saveData();
  router.clearCanDeactivate("editor"); // Can now leave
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
| `canDeactivate()`         | Register guard             |
| `clearCanActivate()`      | Remove canActivate guard   |
| `getLifecycleFactories()` | Check registered factories |
| `getLifecycleFunctions()` | Check compiled functions   |

## 8. Behavior

### Main Scenarios

- **Handler removal**: After calling `clearCanDeactivate`, guard is not called during navigation
- **Dual deletion**: Handler is removed from both Maps (factories and functions)
- **Warning**: Attempting to remove non-existent handler logs a warning
- **Fluent interface**: Method returns `router` for chaining

### Test Examples

```typescript
// Remove handler
router.canDeactivate("users", false);
expect(router.getLifecycleFunctions()[0].users).toBeDefined();

router.clearCanDeactivate("users");
expect(router.getLifecycleFunctions()[0].users).toBe(undefined);

// Navigation after removing blocking guard
router.canDeactivate("users.list", false);
router.navigate("users.list");

router.navigate("users", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_DEACTIVATE); // Blocked
});

router.clearCanDeactivate("users.list");

router.navigate("users", (err) => {
  expect(err).toBe(undefined); // Now passes
});
```

### Edge Cases

- **Non-existent handler**: Logs warning but does not throw error
- **Silent mode**: `clearCanDeactivate('name', true)` suppresses warning
- **Idempotent**: Safe to call multiple times for same route
- **Re-registration**: After clear, new guard can be registered
- **Self-modification**: Factory cannot call clear for itself

### Dual Deletion

```typescript
// Removal from both Maps
router.canDeactivate("route", true);

const [factoriesBefore] = router.getLifecycleFactories();
const [functionsBefore] = router.getLifecycleFunctions();
expect(factoriesBefore.route).toBeDefined();
expect(functionsBefore.route).toBeDefined();

router.clearCanDeactivate("route");

const [factoriesAfter] = router.getLifecycleFactories();
const [functionsAfter] = router.getLifecycleFunctions();
expect(factoriesAfter.route).toBe(undefined);
expect(functionsAfter.route).toBe(undefined);
```

### Warning Behavior

```typescript
// Warning when removing non-existent
const warnSpy = vi.spyOn(console, "warn");

router.clearCanDeactivate("nonExistent");

expect(warnSpy).toHaveBeenCalledWith(
  expect.stringMatching(/No canDeactivate handler found.*nonExistent/),
);

// Silent mode suppresses warning
warnSpy.mockClear();
router.clearCanDeactivate("nonExistent", true);
expect(warnSpy).not.toHaveBeenCalled();
```

### Multiple Operations

```typescript
// Idempotent
router.canDeactivate("route", true);
router.clearCanDeactivate("route");
router.clearCanDeactivate("route"); // OK, only warning
router.clearCanDeactivate("route"); // OK

// Re-registration
router.canDeactivate("route", true);
router.clearCanDeactivate("route");
router.canDeactivate("route", false); // New guard
```

### Self-Modification Protection

```typescript
// Factory cannot remove itself
expect(() => {
  router.canDeactivate("selfClear", (r) => {
    r.clearCanDeactivate("selfClear", true); // Error!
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

|                          | Master             | Current                                            |
| ------------------------ | ------------------ | -------------------------------------------------- |
| **Signature**            | `(name) => Router` | `(name: string, silent?: boolean) => Router<Deps>` |
| **Silent parameter**     | Not present        | ✅ Suppresses warning                              |
| **Removal method**       | `= undefined`      | `Map.delete()`                                     |
| **Name validation**      | Not present        | Full validation (type, format, length)             |
| **Warning on not found** | No                 | Yes (if `silent !== true`)                         |
| **Self-mod protection**  | No                 | ✅ `registering` Set blocks                        |

### 1. Breaking Changes

#### 🟢 LOW — Route Name Validation

**Was (master):**

```typescript
// Any names accepted
router.clearCanDeactivate(null); // Worked (undefined behavior)
router.clearCanDeactivate("route name"); // Worked
```

**Now (current):**

```typescript
router.clearCanDeactivate(null); // TypeError: Route name must be a string
router.clearCanDeactivate("route name"); // TypeError: Invalid route name
```

**Impact:** Code with invalid names will get clear error. This is an improvement.

### 2. Implementation Changes

#### New Functionality

- **`silent` parameter**: Suppresses warning when removing non-existent handler
- **Warning on not found**: If handler not found — warning (for debugging)
- **Map.delete()**: Complete removal from Map instead of `= undefined`
- **Validation**: Type and format checking for route name
- **Self-modification protection**: `registering` Set blocks removal during registration
- **TypeScript generics**: `Dependencies` type parameter

#### Optimizations

- **Memory management**: `Map.delete()` frees memory, `= undefined` left key in object
- **Dual deletion**: Removal from both Maps is atomic

#### Fixed Bugs

- **Memory leak**: In master, keys remained in object with `undefined` value
- **Prototype pollution**: Map is not vulnerable to `__proto__`, `constructor`

### 3. Migration Guide

#### Checklist

- [ ] Verify all route names are valid strings
- [ ] Add `silent: true` if warning is unwanted during cleanup

#### Migration Examples

**Invalid names**

```typescript
// ❌ Old code
router.clearCanDeactivate("route name"); // Space in name

// ✅ New code
router.clearCanDeactivate("route-name"); // Hyphen instead of space
```

**Suppress warning**

```typescript
// ❌ Old code — silently set undefined
router.clearCanDeactivate("maybeExists");

// ✅ New code — suppress warning if unsure
router.clearCanDeactivate("maybeExists", true);
```

**Cleanup in component**

```typescript
// ✅ Recommended pattern for cleanup
useEffect(() => {
  router.canDeactivate("editor", unsavedGuard);

  return () => {
    router.clearCanDeactivate("editor", true); // silent — unknown state
  };
}, []);
```

### 4. Summary

| Category            | Status                                   |
| ------------------- | ---------------------------------------- |
| Breaking Changes    | 🟢 LOW (validation only)                 |
| New parameter       | ✅ `silent` for suppressing warning      |
| Improvements        | ✅ Warning on not found, Map.delete()    |
| Bug fixes           | ✅ Memory leak (keys remained in object) |
| Self-mod protection | ✅ Blocks removal during registration    |

> **Maximum severity**: 🟢 LOW
>
> Changes are backward compatible for correct usage. Added `silent` parameter for cleanup convenience. Fixed memory leak — keys are now completely removed from Map.
