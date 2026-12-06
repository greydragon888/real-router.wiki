# getLifecycleApi().removeActivateGuard

## 1. Overview

- **What it does**: Removes an **external** activation guard (one registered via [`addActivateGuard`](./addActivateGuard)) from a route
- **When to use**:
  - For dynamically changing route protection based on application state
  - For cleaning up guards when features are disabled
  - For testing scenarios where guards need to be reset

> **External-only.** `removeActivateGuard` is the inverse of `addActivateGuard`: it clears only the external guard and leaves a route-**config** `canActivate` intact. To remove a config guard, use `getRoutesApi(router).update(name, { canActivate: null })`.

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.removeActivateGuard(name: string): void
```

### Usage Examples

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

// Register a guard
lifecycle.addActivateGuard("admin", authGuardFactory);

// Later, remove it
lifecycle.removeActivateGuard("admin");

// Now navigation to "admin" will proceed without guard check
router.navigate("admin"); // No guard executed

// Remove non-existent guard (no error)
lifecycle.removeActivateGuard("nonexistent"); // Silent - no error

// Remove then re-add guard
lifecycle.removeActivateGuard("premium");
lifecycle.addActivateGuard("premium", newGuardFactory);
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard should be removed
- **Allowed values**:
  - Empty string `""` — accepted and a no-op: [`addActivateGuard`](addActivateGuard) refuses the root node, so the external guard this method clears is never there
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
- **Purpose**: No return value

## 5. Possible Errors

| Condition                | Error Type    | Message                                   |
| ------------------------ | ------------- | ----------------------------------------- |
| `name` not a string      | `TypeError`   | `[router.removeActivateGuard] Route name must be a string, got {type}` |
| Invalid route name       | `TypeError`   | `[router.removeActivateGuard] Invalid route name "{name}". Each segment must start with a letter or underscore...`                 |
| Name > 10,000 characters | `TypeError`   | `[router.removeActivateGuard] Route name exceeds maximum length of 10000 characters. This is a technical safety limit.` |
| Router is disposed       | `RouterError` | `DISPOSED`                         |

## 6. Related Methods

| Method                                             | When to use                                    |
| -------------------------------------------------- | ---------------------------------------------- |
| [`addActivateGuard()`](addActivateGuard)           | Register a new activation guard                |
| [`removeDeactivateGuard()`](removeDeactivateGuard) | Remove deactivation guard                      |
| [`addDeactivateGuard()`](addDeactivateGuard)       | Register a new deactivation guard              |
| `canNavigateTo()`                                  | Check if navigation would be allowed           |
| `navigate()`                                       | Navigate to route (guards executed if present) |

## 7. Behavior

### Main Scenarios

- **Removing existing guard**: Guard is removed from storage, subsequent navigations proceed without check
- **Removing non-existent guard**: Silent operation, no error thrown (safe to call even if no guard was registered)
- **Re-adding after removal**: Can add a new guard with same route name after removal
- **Validation**: Bare core refuses a non-string `name` itself (`TypeError`, #1888); [@real-router/validation-plugin](./validation-plugin) adds the pattern, length and handler checks on top

### Test Examples

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

// Remove registered guard without error
lifecycle.addActivateGuard("home", true);
lifecycle.removeActivateGuard("home"); // No error

// After removing blocking guard, navigation is allowed again
lifecycle.addActivateGuard("admin", false);
lifecycle.removeActivateGuard("admin");
expect(router.canNavigateTo("admin")).toBe(true);

// TypeError for null route name
expect(() => {
  // @ts-expect-error — a route name is a string
  lifecycle.removeActivateGuard(null); // TypeError
}).toThrowError(TypeError);

// DISPOSED after dispose
router.dispose();
expect(() => {
  lifecycle.removeActivateGuard("home");
}).toThrowError(expect.objectContaining({ code: "DISPOSED" }));
```

### Edge Cases

- **Empty string**: accepted and a no-op — [`addActivateGuard`](addActivateGuard) refuses the root node `""`
- **Non-existent route**: No error thrown, operation is silent
- **Non-existent guard**: No error thrown, operation is silent
- **Prototype pollution keys**: `__proto__`, `constructor`, `hasOwnProperty` are safe. Storage is `Map`-based, and
  since [#1801](https://github.com/greydragon888/real-router/issues/1801) so are the internal lookup records the
  router builds from those maps and reads when it answers `getRoutesApi(router).get(name)`, fills a
  `subscribeChanges` payload, or re-registers guards in `cloneRouter()`. Before that fix the storage was safe while
  those lookup records were plain objects, so a route named after an `Object.prototype` member came back carrying a
  guard it never had, and a `__proto__`-named route lost its guard on the clone. (The objects you receive are
  ordinary ones either way — the null prototype is internal.)

### Atomicity and Consistency

```typescript
const lifecycle = getLifecycleApi(router);

// Removal is immediate
lifecycle.addActivateGuard("route", false);
lifecycle.removeActivateGuard("route");
// Guard removed immediately, navigation proceeds
expect(router.canNavigateTo("route")).toBe(true);

// Multiple removals are safe (idempotent)
lifecycle.removeActivateGuard("route");
lifecycle.removeActivateGuard("route"); // No error
lifecycle.removeActivateGuard("route"); // Still no error
```

### Guarantees

- Removal is immediate and synchronous
- No error thrown for non-existent guards
- Guard is completely removed (not just disabled)
- Subsequent navigations will not execute the removed guard
- Method is idempotent (can be called multiple times safely)
