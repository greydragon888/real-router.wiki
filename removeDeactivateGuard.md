# getLifecycleApi().removeDeactivateGuard

## 1. Overview

- **What it does**: Removes an **external** deactivation guard (one registered via [`addDeactivateGuard`](./addDeactivateGuard)) from a route
- **When to use**:
  - For dynamically changing route exit protection based on application state
  - For cleaning up guards when features are disabled
  - For testing scenarios where guards need to be reset

> **External-only.** `removeDeactivateGuard` is the inverse of `addDeactivateGuard`: it clears only the external guard and leaves a route-**config** `canDeactivate` intact. To remove a config guard, use `getRoutesApi(router).update(name, { canDeactivate: null })`.

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.removeDeactivateGuard(name: string): void
```

### Usage Examples

```typescript
const lifecycle = getLifecycleApi(router);

// Register a guard
lifecycle.addDeactivateGuard("editor", unsavedChangesGuard);

// Later, remove it
lifecycle.removeDeactivateGuard("editor");

// Now leaving "editor" will proceed without guard check
router.navigate("home"); // No guard executed

// Remove non-existent guard (no error)
lifecycle.removeDeactivateGuard("nonexistent"); // Silent - no error

// Remove then re-add guard
lifecycle.removeDeactivateGuard("form");
lifecycle.addDeactivateGuard("form", newGuardFactory);
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard should be removed
- **Allowed values**:
  - Empty string `""` — accepted and a no-op: [`addDeactivateGuard`](addDeactivateGuard) refuses the root node, so the external guard this method clears is never there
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

- **Guard removal**: Handler is removed from the router's guard registry
- **Silent operation**: No warning if guard doesn't exist
- **Subsequent navigations**: Route can be left without guard check after removal

## 6. Possible Errors

| Condition                | Error Type    | Message                                   |
| ------------------------ | ------------- | ----------------------------------------- |
| `name` not a string      | `TypeError`   | `[router.removeDeactivateGuard] Route name must be a string, got {type}` |
| Invalid route name       | `TypeError`   | `[router.removeDeactivateGuard] Invalid route name "{name}". Each segment must start with a letter or underscore...`                 |
| Name > 10,000 characters | `TypeError`   | `[router.removeDeactivateGuard] Route name exceeds maximum length of 10000 characters. This is a technical safety limit.` |
| Router is disposed       | `RouterError` | `DISPOSED`                         |

## 7. Related Methods

| Method                                    | When to use                                    |
| ----------------------------------------- | ---------------------------------------------- |
| `getLifecycleApi().addDeactivateGuard()`  | Register a new deactivation guard              |
| `getLifecycleApi().removeActivateGuard()` | Remove activation guard                        |
| `canNavigateTo()`                         | Check if navigation would be allowed           |
| `navigate()`                              | Navigate to route (guards executed if present) |

## 8. Behavior

### Main Scenarios

- **Removing existing guard**: Guard is removed from storage, subsequent navigations proceed without check
- **Removing non-existent guard**: Silent operation, no error thrown
- **Re-adding after removal**: Can add a new guard with same route name after removal

### Test Examples

```typescript
const lifecycle = getLifecycleApi(router);

// Remove guard then navigate away
lifecycle.addDeactivateGuard("editor", false); // Block leaving
await router.navigate("editor");
await expect(router.navigate("home")).rejects.toMatchObject({
  code: errorCodes.CANNOT_DEACTIVATE,
});

lifecycle.removeDeactivateGuard("editor"); // Remove guard
await router.navigate("home"); // Now passes
expect(router.getState()?.name).toBe("home");

// Remove non-existent guard (no error)
lifecycle.removeDeactivateGuard("nonexistent"); // Silent - no error

// Remove then re-add guard
lifecycle.addDeactivateGuard("form", false);
lifecycle.removeDeactivateGuard("form");
lifecycle.addDeactivateGuard("form", true); // New guard
await router.navigate("form");
await router.navigate("home"); // Passes with new guard
```

### Edge Cases

- **Empty string**: accepted and a no-op — [`addDeactivateGuard`](addDeactivateGuard) refuses the root node `""`
- **Non-existent route**: No error thrown, operation is silent
- **Non-existent guard**: No error thrown, operation is silent
- **Prototype pollution keys**: `__proto__`, `constructor`, `hasOwnProperty` are safe. Storage is `Map`-based, and
  since [#1801](https://github.com/greydragon888/real-router/issues/1801) so are the internal lookup records the
  router builds from those maps and reads when it answers `getRoutesApi(router).get(name)`, fills a
  `subscribeChanges` payload, or re-registers guards in `cloneRouter()`. Before that fix the storage was safe while
  those lookup records were plain objects, so a route named after an `Object.prototype` member came back carrying a
  guard it never had, and a `__proto__`-named route lost its guard on the clone. (The objects you receive are
  ordinary ones either way — the null prototype is internal.)
- **Does not affect activate guards**: Removing a deactivate guard has no effect on activate guards for the same route

### Route Name Validation

```typescript
const lifecycle = getLifecycleApi(router);

// Valid
lifecycle.removeDeactivateGuard(""); // Root node: a no-op, nothing is registered there
lifecycle.removeDeactivateGuard("users"); // Simple name
lifecycle.removeDeactivateGuard("users.list"); // Nested route
lifecycle.removeDeactivateGuard("@@router/UNKNOWN_ROUTE"); // System route

// Invalid
lifecycle.removeDeactivateGuard("   "); // TypeError: whitespace only
lifecycle.removeDeactivateGuard("route/name"); // TypeError: slash
lifecycle.removeDeactivateGuard(".route"); // TypeError: starts with dot
lifecycle.removeDeactivateGuard("route."); // TypeError: ends with dot
lifecycle.removeDeactivateGuard("route..name"); // TypeError: double dot
lifecycle.removeDeactivateGuard("route\0"); // TypeError: null byte
lifecycle.removeDeactivateGuard("route🚀"); // TypeError: emoji
```

### Validation

Bare core refuses a non-string `name` itself (`TypeError`, #1888); [@real-router/validation-plugin](./validation-plugin) adds the pattern, length and handler checks on top.

### Atomicity and Consistency

```typescript
const lifecycle = getLifecycleApi(router);

// Removal is immediate
lifecycle.addDeactivateGuard("route", false);
lifecycle.removeDeactivateGuard("route");
await router.navigate("route");
await router.navigate("other"); // Guard removed immediately

// Multiple removals are safe
lifecycle.removeDeactivateGuard("route");
lifecycle.removeDeactivateGuard("route"); // No error
lifecycle.removeDeactivateGuard("route"); // Still no error
```

### Disposed Router

```typescript
const lifecycle = getLifecycleApi(router);

router.dispose();

lifecycle.removeDeactivateGuard("home"); // Throws RouterError(DISPOSED)
```

### Guarantees

- Removal is immediate and synchronous
- No error thrown for non-existent guards
- Guard is completely removed (not just disabled)
- Subsequent navigations will not execute the removed guard
- Method is idempotent (can be called multiple times safely)
- Does not affect activate guards for the same route

## 9. Use Cases

### Dynamic Form State

```typescript
const lifecycle = getLifecycleApi(router);

// Form saved - remove unsaved changes guard
function onFormSave() {
  lifecycle.removeDeactivateGuard("editor");
  showNotification("Changes saved");
}

// Form modified - add unsaved changes guard
function onFormModify() {
  lifecycle.addDeactivateGuard("editor", () => () => {
    return confirm("Discard unsaved changes?");
  });
}
```

### Feature Flags

```typescript
const lifecycle = getLifecycleApi(router);

// Feature disabled - remove guard
if (!featureFlags.confirmNavigation) {
  lifecycle.removeDeactivateGuard("wizard");
}

// Feature enabled - add guard
if (featureFlags.confirmNavigation) {
  lifecycle.addDeactivateGuard("wizard", confirmGuardFactory);
}
```

### Testing

```typescript
const lifecycle = getLifecycleApi(router);

// Clean up guards between tests
afterEach(() => {
  lifecycle.removeDeactivateGuard("editor");
  lifecycle.removeDeactivateGuard("form");
  lifecycle.removeDeactivateGuard("wizard");
});
```

## Notes

- Removal is permanent until a new guard is added with `getLifecycleApi().addDeactivateGuard()`
- To temporarily disable a guard, consider using `addDeactivateGuard(name, true)` instead of removing it
- Guard removal does not affect activation guards or other lifecycle hooks (plugins)
- Limits are separate for activation and deactivation guards (200 each)
