# getRoutesApi().has

## 1. Overview

- **What it does**: Checks route existence by name. Returns `true` if the route exists, `false` otherwise.
- **When to use**:
  - Quick route existence check
  - Conditional logic based on route presence
  - Preventing errors during route operations
  - More efficient alternative to `getRoutesApi(router).get(name) !== undefined`

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

routesApi.has(name: string): boolean
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Simple check
if (routesApi.has("admin")) {
  router.navigate("admin");
}

// Check nested route
if (routesApi.has("users.profile")) {
  console.log("Profile route exists");
}

// Conditional route addition
if (!routesApi.has("dashboard")) {
  routesApi.add({ name: "dashboard", path: "/dashboard" });
}

// Check before removal
if (routesApi.has("temp")) {
  routesApi.remove("temp");
}

// Dynamic navigation
const targetRoute = "users.edit";
if (routesApi.has(targetRoute)) {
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

## 5. Possible Errors

Route name validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, no argument validation is performed.

| Condition                | Error       | Message                         |
| ------------------------ | ----------- | ------------------------------- |
| `name` not string        | `TypeError` | `[router.hasRoute] Route name must be a string, got {type}` |
| Whitespace-only          | `TypeError` | `[router.hasRoute] Route name cannot contain only whitespace` |
| Exceeds 10000 characters | `TypeError` | `[router.hasRoute] Route name exceeds maximum length of 10000 characters. This is a technical safety limit.` |
| A segment breaks the pattern — Unicode, special characters, a leading digit, a leading, trailing or doubled dot | `TypeError` | `[router.hasRoute] Invalid route name "{name}". Each segment must start with a letter or underscore, followed by letters, numbers, underscores, or hyphens.` |

> **Every row needs [`@real-router/validation-plugin`](./validation-plugin).**
> Bare core does not validate the argument — measured, `has(123)`, `has(null)`
> and `has("")` all return `false` instead of throwing. An empty string answers
> `false` in both modes: the root node is not a named route.

```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

// Validation errors
// @ts-expect-error — a route name is a string
routesApi.has(123); // TypeError: not a string
// @ts-expect-error — a route name is a string
routesApi.has(null); // TypeError: not a string
routesApi.has("   "); // TypeError: whitespace-only
routesApi.has(".users"); // TypeError: leading dot
routesApi.has("users."); // TypeError: trailing dot
routesApi.has("users..id"); // TypeError: consecutive dots
routesApi.has("123users"); // TypeError: starts with digit
routesApi.has("user@home"); // TypeError: special character
routesApi.has("user profile"); // TypeError: space
```

> **Note:** `has` does NOT check disposed state. It is a read-only method that works even after `router.dispose()`.

## 6. Related Methods

| Method                                 | When to use                                 |
| -------------------------------------- | ------------------------------------------- |
| [`getRoutesApi().get`](getRoute)       | Get route configuration (if details needed) |
| [`getRoutesApi().add`](addRoute)       | Add route                                   |
| [`getRoutesApi().remove`](removeRoute) | Remove route                                |
| [`getRoutesApi().clear`](clearRoutes)  | Clear all routes                            |
| [`matchPath`](matchPath)               | Check if URL matches route                  |

### Comparison with get

| Aspect        | `has(name)`          | `get(name) !== undefined` |
| ------------- | -------------------- | ------------------------- |
| Return value  | `boolean`            | `boolean`                 |
| Performance   | Faster (O(1) lookup) | Creates object            |
| Route details | No                   | Available                 |
| Use case      | Check only           | Check + data              |

## 7. Behavior

### Main Scenarios

- **Non-existent route**: Returns `false`
- **Existing route**: Returns `true`
- **Nested routes**: Supports dot-notation
- **After modifications**: Reflects current state

### Test Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter([{ name: "home", path: "/home" }]);
const routesApi = getRoutesApi(router);

// Non-existent route
expect(routesApi.has("nonexistent")).toBe(false);

// Existing route
routesApi.add({ name: "members", path: "/members" });
expect(routesApi.has("members")).toBe(true);

// Nested route
routesApi.add({
  name: "team",
  path: "/team",
  children: [{ name: "profile", path: "/:id" }],
});
expect(routesApi.has("team")).toBe(true);
expect(routesApi.has("team.profile")).toBe(true);

// Non-existent nested
routesApi.add({ name: "solo", path: "/solo" });
expect(routesApi.has("solo.missing")).toBe(false);
```

### After Route Modifications

```typescript
const routesApi = getRoutesApi(router);

// After add
expect(routesApi.has("dynamic")).toBe(false);
routesApi.add({ name: "dynamic", path: "/dynamic" });
expect(routesApi.has("dynamic")).toBe(true);

// After remove
routesApi.add({ name: "removable", path: "/removable" });
expect(routesApi.has("removable")).toBe(true);
routesApi.remove("removable");
expect(routesApi.has("removable")).toBe(false);

// After clear
routesApi.add({ name: "clearable", path: "/clearable" });
expect(routesApi.has("clearable")).toBe(true);
routesApi.clear();
expect(routesApi.has("clearable")).toBe(false);
```

### Consistency with get

```typescript
const routesApi = getRoutesApi(router);

// Existing route
routesApi.add({ name: "exists", path: "/exists" });
expect(routesApi.has("exists")).toBe(true);
expect(routesApi.get("exists")).toBeDefined();

// Non-existent route
expect(routesApi.has("missing")).toBe(false);
expect(routesApi.get("missing")).toBeUndefined();
```

### Case Sensitivity

```typescript
routesApi.add({ name: "CaseSensitive", path: "/case-sensitive" });
expect(routesApi.has("CaseSensitive")).toBe(true);
expect(routesApi.has("casesensitive")).toBe(false);
expect(routesApi.has("CASESENSITIVE")).toBe(false);
```

### Allowed Characters

```typescript
// Underscore and hyphen are allowed
routesApi.add({ name: "user_name", path: "/user-underscore" });
routesApi.add({ name: "user-name", path: "/user-hyphen" });
expect(routesApi.has("user_name")).toBe(true);
expect(routesApi.has("user-name")).toBe(true);

// Digits in middle are allowed
routesApi.add({ name: "user123", path: "/user123" });
routesApi.add({ name: "routeV2", path: "/routeV2" });
expect(routesApi.has("user123")).toBe(true);
expect(routesApi.has("routeV2")).toBe(true);
```

### Validation

Route name validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, no argument validation is performed.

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
- Consistent with `get()` (`has(x) === (get(x) !== undefined)`)
- Case-sensitive check
- Works regardless of router state (started/stopped/disposed)
