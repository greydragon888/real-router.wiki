# router.removeDeactivateGuard

## 1. Overview

- **What it does**: Removes a previously registered deactivation guard from a route
- **When to use**:
  - For dynamically changing route exit protection based on application state
  - For cleaning up guards when features are disabled
  - For testing scenarios where guards need to be reset

## 2. Signature

```typescript
router.removeDeactivateGuard(name: string): void
```

### Usage Examples

```typescript
// Register a guard
router.addDeactivateGuard("editor", unsavedChangesGuard);

// Later, remove it
router.removeDeactivateGuard("editor");

// Now leaving "editor" will proceed without guard check
router.navigate("home"); // No guard executed

// Remove non-existent guard (no error)
router.removeDeactivateGuard("nonexistent"); // Silent - no error

// Remove then re-add guard
router.removeDeactivateGuard("form");
router.addDeactivateGuard("form", newGuardFactory);
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard should be removed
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

## 4. Return Value

- **Type**: `void`
- **Purpose**: No return value (method does not support chaining)

## 5. Side Effects

- **Guard removal**: Handler is removed from internal Map storage
- **Silent operation**: No warning if guard doesn't exist
- **Subsequent navigations**: Route can be left without guard check after removal

## 6. Possible Errors

| Condition                | Error Type  | Message                                   |
| ------------------------ | ----------- | ----------------------------------------- |
| `name` not a string      | `TypeError` | `Route name must be a string, got {type}` |
| Invalid route name       | `TypeError` | `Invalid route name: ...`                 |
| Name > 10,000 characters | `TypeError` | `Route name exceeds maximum length`       |

## 7. Related Methods

| Method                  | When to use                                    |
| ----------------------- | ---------------------------------------------- |
| `addDeactivateGuard()`  | Register a new deactivation guard              |
| `removeActivateGuard()` | Remove activation guard                        |
| `canNavigateTo()`       | Check if navigation would be allowed           |
| `navigate()`            | Navigate to route (guards executed if present) |

## 8. Behavior

### Main Scenarios

- **Removing existing guard**: Guard is removed from storage, subsequent navigations proceed without check
- **Removing non-existent guard**: Silent operation, no error thrown
- **Re-adding after removal**: Can add a new guard with same route name after removal

### Test Examples

```typescript
// Remove guard then navigate away
router.addDeactivateGuard("editor", false); // Block leaving
router.navigate("editor");
router.navigate("home", (err) => {
  expect(err?.code).toBe(errorCodes.CANNOT_DEACTIVATE);
});

router.removeDeactivateGuard("editor"); // Remove guard
router.navigate("home", (err) => {
  expect(err).toBe(undefined); // Now passes
});
expect(router.getState()?.name).toBe("home");

// Remove non-existent guard (no error)
router.removeDeactivateGuard("nonexistent"); // Silent - no error

// Remove then re-add guard
router.addDeactivateGuard("form", false);
router.removeDeactivateGuard("form");
router.addDeactivateGuard("form", true); // New guard
router.navigate("form");
router.navigate("home", (err) => {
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
router.removeDeactivateGuard(""); // Root route
router.removeDeactivateGuard("users"); // Simple name
router.removeDeactivateGuard("users.list"); // Nested route
router.removeDeactivateGuard("@@notFound"); // System route

// Invalid
router.removeDeactivateGuard("   "); // TypeError: whitespace only
router.removeDeactivateGuard("route name"); // TypeError: space in name
router.removeDeactivateGuard("1route"); // TypeError: starts with digit
router.removeDeactivateGuard("route#name"); // TypeError: special character
router.removeDeactivateGuard("route."); // TypeError: ends with dot
router.removeDeactivateGuard("route..name"); // TypeError: double dot
```

### Atomicity and Consistency

```typescript
// Removal is immediate
router.addDeactivateGuard("route", false);
router.removeDeactivateGuard("route");
router.navigate("route");
router.navigate("other", (err) => {
  expect(err).toBe(undefined); // Guard removed immediately
});

// Multiple removals are safe
router.removeDeactivateGuard("route");
router.removeDeactivateGuard("route"); // No error
router.removeDeactivateGuard("route"); // Still no error
```

### Guarantees

- Removal is immediate and synchronous
- No error thrown for non-existent guards
- Guard is completely removed from internal storage (not just disabled)
- Subsequent navigations will not execute the removed guard
- Method is idempotent (can be called multiple times safely)

## Use Cases

### Dynamic Form State

```typescript
// Form saved - remove unsaved changes guard
function onFormSave() {
  router.removeDeactivateGuard("editor");
  showNotification("Changes saved");
}

// Form modified - add unsaved changes guard
function onFormModify() {
  router.addDeactivateGuard("editor", () => () => {
    return confirm("Discard unsaved changes?");
  });
}
```

### Feature Flags

```typescript
// Feature disabled - remove guard
if (!featureFlags.confirmNavigation) {
  router.removeDeactivateGuard("wizard");
}

// Feature enabled - add guard
if (featureFlags.confirmNavigation) {
  router.addDeactivateGuard("wizard", confirmGuardFactory);
}
```

### Testing

```typescript
// Clean up guards between tests
afterEach(() => {
  router.removeDeactivateGuard("editor");
  router.removeDeactivateGuard("form");
  router.removeDeactivateGuard("wizard");
});
```

## Notes

- This method does **not** return `this` for chaining (unlike `addDeactivateGuard`)
- Removal is permanent until a new guard is added with `addDeactivateGuard()`
- To temporarily disable a guard, consider using `addDeactivateGuard(name, true)` instead of removing it
- Guard removal does not affect other lifecycle hooks (middleware, plugins, activation guards)
- Limits are separate for activation and deactivation guards (200 each)
