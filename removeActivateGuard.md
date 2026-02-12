# router.removeActivateGuard

## 1. Overview

- **What it does**: Removes a previously registered activation guard from a route
- **When to use**:
  - For dynamically changing route protection based on application state
  - For cleaning up guards when features are disabled
  - For testing scenarios where guards need to be reset

## 2. Signature

```typescript
router.removeActivateGuard(name: string): void
```

### Usage Examples

```typescript
// Register a guard
router.addActivateGuard("admin", authGuardFactory);

// Later, remove it
router.removeActivateGuard("admin");

// Now navigation to "admin" will proceed without guard check
router.navigate("admin"); // No guard executed

// Remove non-existent guard (no error)
router.removeActivateGuard("nonexistent"); // Silent - no error

// Remove then re-add guard
router.removeActivateGuard("premium");
router.addActivateGuard("premium", newGuardFactory);
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard should be removed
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

## 4. Return Value

- **Type**: `void`
- **Purpose**: No return value (method does not support chaining)

## 5. Side Effects

- **Guard removal**: Handler is removed from internal Map storage
- **Silent operation**: No warning if guard doesn't exist
- **Subsequent navigations**: Route will be accessible without guard check after removal

## 6. Possible Errors

| Condition                | Error Type  | Message                                   |
| ------------------------ | ----------- | ----------------------------------------- |
| `name` not a string      | `TypeError` | `Route name must be a string, got {type}` |
| Invalid route name       | `TypeError` | `Invalid route name: ...`                 |
| Name > 10,000 characters | `TypeError` | `Route name exceeds maximum length`       |

## 7. Related Methods

| Method                    | When to use                                    |
| ------------------------- | ---------------------------------------------- |
| `addActivateGuard()`      | Register a new activation guard                |
| `removeDeactivateGuard()` | Remove deactivation guard                      |
| `canNavigateTo()`         | Check if navigation would be allowed           |
| `navigate()`              | Navigate to route (guards executed if present) |

## 8. Behavior

### Main Scenarios

- **Removing existing guard**: Guard is removed from storage, subsequent navigations proceed without check
- **Removing non-existent guard**: Silent operation, no error thrown
- **Re-adding after removal**: Can add a new guard with same route name after removal

### Test Examples

```typescript
// Remove guard then navigate
router.addActivateGuard("admin", false); // Block
router.navigate("admin", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_ACTIVATE);
});

router.removeActivateGuard("admin"); // Remove guard
router.navigate("admin", (err) => {
  expect(err).toBe(undefined); // Now passes
});
expect(router.getState()?.name).toBe("admin");

// Remove non-existent guard (no error)
router.removeActivateGuard("nonexistent"); // Silent - no error

// Remove then re-add guard
router.addActivateGuard("premium", false);
router.removeActivateGuard("premium");
router.addActivateGuard("premium", true); // New guard
router.navigate("premium", (err) => {
  expect(err).toBe(undefined); // Passes with new guard
});
```

### Edge Cases

- **Empty string**: Valid name for root route
- **Non-existent route**: No error thrown, operation is silent
- **Non-existent guard**: No error thrown, operation is silent
- **Prototype pollution keys**: `__proto__`, `constructor`, `hasOwnProperty` are safe (Map-based storage)

### Route Name Validation

```typescript
// Valid
router.removeActivateGuard(""); // Root route
router.removeActivateGuard("users"); // Simple name
router.removeActivateGuard("users.profile"); // Nested route
router.removeActivateGuard("@@router/UNKNOWN_ROUTE"); // System route

// Invalid
router.removeActivateGuard("   "); // TypeError: whitespace only
router.removeActivateGuard("route/name"); // TypeError: slash
router.removeActivateGuard(".route"); // TypeError: starts with dot
router.removeActivateGuard("route."); // TypeError: ends with dot
router.removeActivateGuard("route..name"); // TypeError: double dot
router.removeActivateGuard("route\0"); // TypeError: null byte
router.removeActivateGuard("route🚀"); // TypeError: emoji
```

### Atomicity and Consistency

```typescript
// Removal is immediate
router.addActivateGuard("route", false);
router.removeActivateGuard("route");
router.navigate("route", (err) => {
  expect(err).toBe(undefined); // Guard removed immediately
});

// Multiple removals are safe
router.removeActivateGuard("route");
router.removeActivateGuard("route"); // No error
router.removeActivateGuard("route"); // Still no error
```

### Guarantees

- Removal is immediate and synchronous
- No error thrown for non-existent guards
- Guard is completely removed from internal storage (not just disabled)
- Subsequent navigations will not execute the removed guard
- Method is idempotent (can be called multiple times safely)

## Use Cases

### Dynamic Permission Changes

```typescript
// User logs out - remove admin guard
function onLogout() {
  router.removeActivateGuard("admin");
  router.removeActivateGuard("settings");
  router.navigate("home");
}

// User logs in - add admin guard
function onLogin(user) {
  if (user.role === "admin") {
    router.addActivateGuard("admin", () => () => true);
  }
}
```

### Feature Flags

```typescript
// Feature disabled - remove guard
if (!featureFlags.premiumContent) {
  router.removeActivateGuard("premium");
}

// Feature enabled - add guard
if (featureFlags.premiumContent) {
  router.addActivateGuard("premium", premiumGuardFactory);
}
```

### Testing

```typescript
// Clean up guards between tests
afterEach(() => {
  router.removeActivateGuard("admin");
  router.removeActivateGuard("users");
  router.removeActivateGuard("settings");
});
```

## Notes

- This method does **not** return `this` for chaining (unlike `addActivateGuard`)
- Removal is permanent until a new guard is added with `addActivateGuard()`
- To temporarily disable a guard, consider using `addActivateGuard(name, true)` instead of removing it
- Guard removal does not affect other lifecycle hooks (middleware, plugins, deactivation guards)
