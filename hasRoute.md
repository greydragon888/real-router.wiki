# router.hasRoute

## 1. Overview

- **What it does**: Checks route existence by name. Returns `true` if route exists, `false` otherwise.
- **When to use**:
  - Quick route existence check
  - Conditional logic based on route presence
  - Preventing errors during route operations
  - More efficient alternative to `getRoute() !== undefined`

## 2. Signature

```typescript
router.hasRoute(name: string): boolean
```

### Usage Examples

```typescript
// Simple check
if (router.hasRoute("admin")) {
  router.navigate("admin");
}

// Check nested route
if (router.hasRoute("users.profile")) {
  console.log("Profile route exists");
}

// Conditional route addition
if (!router.hasRoute("dashboard")) {
  router.addRoute({ name: "dashboard", path: "/dashboard" });
}

// Check before removal
if (router.hasRoute("temp")) {
  router.removeRoute("temp");
}

// Dynamic navigation
const targetRoute = "users.edit";
if (router.hasRoute(targetRoute)) {
  router.navigate(targetRoute, { id: userId });
} else {
  router.navigate("notFound");
}
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name to check
- **Allowed values**: Valid route name (regex `^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)*$`)
- **Dot-notation**: Supported for nested routes

| Value             | Behavior                      |
| ----------------- | ----------------------------- |
| `"home"`          | Checks `home` route           |
| `"users.profile"` | Checks nested `users.profile` |
| `""`              | Returns `false` (root node)   |

## 4. Return Value

- **Type**: `boolean`
- **`true`**: Route exists
- **`false`**: Route doesn't exist

## 5. Side Effects

Method has no side effects — it's a pure function (predicate).

## 6. Possible Errors

| Condition                | Error       | Message                         |
| ------------------------ | ----------- | ------------------------------- |
| `name` not string        | `TypeError` | Route name must be a string     |
| Whitespace-only          | `TypeError` | must not be whitespace-only     |
| Doesn't match pattern    | `TypeError` | does not match pattern          |
| Exceeds 10000 characters | `TypeError` | exceeds maximum length          |
| Unicode characters       | `TypeError` | does not match pattern          |
| Leading/trailing dot     | `TypeError` | does not match pattern          |
| Consecutive dots         | `TypeError` | does not match pattern          |
| Starts with number       | `TypeError` | segment cannot start with digit |
| Special characters       | `TypeError` | does not match pattern          |

```typescript
// Validation errors
router.hasRoute(123); // TypeError: not a string
router.hasRoute(null); // TypeError: not a string
router.hasRoute("   "); // TypeError: whitespace-only
router.hasRoute(".users"); // TypeError: leading dot
router.hasRoute("users."); // TypeError: trailing dot
router.hasRoute("users..id"); // TypeError: consecutive dots
router.hasRoute("123users"); // TypeError: starts with digit
router.hasRoute("маршрут"); // TypeError: Unicode
router.hasRoute("user@home"); // TypeError: special character
router.hasRoute("user profile"); // TypeError: space
```

## 7. Related Methods

| Method          | When to use                                 |
| --------------- | ------------------------------------------- |
| `getRoute()`    | Get route configuration (if details needed) |
| `addRoute()`    | Add route                                   |
| `removeRoute()` | Remove route                                |
| `matchPath()`   | Check if URL matches route                  |

### Comparison with getRoute

| Aspect        | `hasRoute()`         | `getRoute() !== undefined` |
| ------------- | -------------------- | -------------------------- |
| Return value  | `boolean`            | `boolean`                  |
| Performance   | Faster (O(1) lookup) | Creates object             |
| Route details | No                   | Available                  |
| Use case      | Check only           | Check + data               |

## 8. Behavior

### Main Scenarios

- **Non-existent route**: Returns `false`
- **Existing route**: Returns `true`
- **Nested routes**: Supports dot-notation
- **After modifications**: Reflects current state

### Test Examples

```typescript
// Non-existent route
expect(router.hasRoute("nonexistent")).toBe(false);

// Existing route
router.addRoute({ name: "members", path: "/members" });
expect(router.hasRoute("members")).toBe(true);

// Nested route
router.addRoute({
  name: "team",
  path: "/team",
  children: [{ name: "profile", path: "/:id" }],
});
expect(router.hasRoute("team")).toBe(true);
expect(router.hasRoute("team.profile")).toBe(true);

// Non-existent nested
router.addRoute({ name: "solo", path: "/solo" });
expect(router.hasRoute("solo.missing")).toBe(false);

// Empty string (root node)
expect(router.hasRoute("")).toBe(false);
```

### After Route Modifications

```typescript
// After addRoute
expect(router.hasRoute("dynamic")).toBe(false);
router.addRoute({ name: "dynamic", path: "/dynamic" });
expect(router.hasRoute("dynamic")).toBe(true);

// After removeRoute
router.addRoute({ name: "removable", path: "/removable" });
expect(router.hasRoute("removable")).toBe(true);
router.removeRoute("removable");
expect(router.hasRoute("removable")).toBe(false);

// After clearRoutes
router.addRoute({ name: "clearable", path: "/clearable" });
expect(router.hasRoute("clearable")).toBe(true);
router.clearRoutes();
expect(router.hasRoute("clearable")).toBe(false);
```

### Consistency with getRoute

```typescript
// Existing route
router.addRoute({ name: "exists", path: "/exists" });
expect(router.hasRoute("exists")).toBe(true);
expect(router.getRoute("exists")).toBeDefined();

// Non-existent route
expect(router.hasRoute("missing")).toBe(false);
expect(router.getRoute("missing")).toBeUndefined();
```

### Case Sensitivity

```typescript
router.addRoute({ name: "CaseSensitive", path: "/case-sensitive" });
expect(router.hasRoute("CaseSensitive")).toBe(true);
expect(router.hasRoute("casesensitive")).toBe(false);
expect(router.hasRoute("CASESENSITIVE")).toBe(false);
```

### Allowed Characters

```typescript
// Underscore and hyphen are allowed
router.addRoute({ name: "user_name", path: "/user-underscore" });
router.addRoute({ name: "user-name", path: "/user-hyphen" });
expect(router.hasRoute("user_name")).toBe(true);
expect(router.hasRoute("user-name")).toBe(true);

// Digits in middle are allowed
router.addRoute({ name: "user123", path: "/user123" });
router.addRoute({ name: "routeV2", path: "/routeV2" });
expect(router.hasRoute("user123")).toBe(true);
expect(router.hasRoute("routeV2")).toBe(true);
```

### Router State Independence

```typescript
// Works before router.start()
const freshRouter = createTestRouter();
freshRouter.addRoute({ name: "prestart", path: "/prestart" });
expect(freshRouter.hasRoute("prestart")).toBe(true);
expect(freshRouter.hasRoute("nonexistent")).toBe(false);

// Works after router.stop()
router.addRoute({ name: "stopped", path: "/stopped" });
router.stop();
expect(router.hasRoute("stopped")).toBe(true);
```

### Edge Cases

- **Empty string `""`**: Returns `false` (root node is not a named route)
- **System prefix `@@`**: Passes validation but returns `false` (route doesn't exist)
- **10 levels nesting**: Works for deep nesting
- **10000 characters name**: Passes validation (boundary value)
- **Partial match**: Returns `false` (`"usersPa"` doesn't match `"users"`)
- **String object**: Throws `TypeError` (only primitive `string`)

### Guarantees

- Doesn't modify router state
- Returns only `true` or `false`
- Consistent with `getRoute()` (`hasRoute(x) === (getRoute(x) !== undefined)`)
- Case-sensitive check
- Works regardless of router state (started/stopped)

---

## Migration from router5

**New method.** Absent in master branch.

### Analog in master

In master version there was no method to check route existence. Had to use workarounds:

```typescript
// Master: via internal rootNode API
const exists = router.rootNode.getNodeByName(name) !== undefined;

// Master: via try-catch (unreliable)
try {
  router.buildPath(name, {});
  // exists
} catch {
  // not exists
}
```

**Problems with master approach:**

| Problem           | Description                                   |
| ----------------- | --------------------------------------------- |
| **No public API** | Had to use internal `rootNode`                |
| **Fragility**     | Dependence on internal `route-node` structure |
| **Inconvenience** | No simple way to check                        |
| **No validation** | Internal API doesn't validate input           |

### Advantages of New Method

| Aspect            | Master (no method)        | Current (`hasRoute()`) |
| ----------------- | ------------------------- | ---------------------- |
| **API**           | Internal access           | Explicit public method |
| **Return value**  | `RouteNode \| undefined`  | `boolean`              |
| **Validation**    | No                        | Full input validation  |
| **TypeScript**    | No                        | Full typing            |
| **Performance**   | Depends on implementation | O(1) lookup            |
| **Documentation** | No                        | Public API             |

### Summary

| Category         | Status            |
| ---------------- | ----------------- |
| Breaking Changes | None (new method) |
| Public API       | Added             |
| Validation       | Full              |
| TypeScript       | Full typing       |
| Performance      | O(1) lookup       |

> **Maximum severity**: No breaking changes
>
> This is a **new method** that wasn't in master.
>
> Advantages:
>
> - Simple public API for checking route existence
> - Boolean result (instead of `RouteNode | undefined`)
> - Input data validation
> - More efficient alternative to `getRoute() !== undefined`
