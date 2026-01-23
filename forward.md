# router.forward

## 1. Overview

- **What it does**: Sets up a redirect from one route to another. When navigating to the source route, the router will automatically redirect to the target route.
- **When to use**:
  - Redirecting deprecated URLs to new ones
  - Creating route aliases
  - URL scheme migration without losing backward compatibility

> **DEPRECATED**: This method is deprecated. Use the `forwardTo` property in route configuration instead.

## 2. Signature

```typescript
router.forward(fromRoute: string, toRoute: string): Router<Dependencies>
```

### Usage Examples

```typescript
// Deprecated way
router.forward("oldUsers", "users");

// Recommended way — use forwardTo in configuration
router.addRoute({
  name: "oldUsers",
  path: "/old-users",
  forwardTo: "users",
});

// Redirect with parameters
router.addRoute({ name: "oldUser", path: "/old-user/:id" });
router.addRoute({ name: "newUser", path: "/new-user/:id" });
router.forward("oldUser", "newUser"); // deprecated

// Better
router.addRoute({
  name: "oldUser",
  path: "/old-user/:id",
  forwardTo: "newUser",
});

// Redirect chain
router.forward("a", "b");
router.forward("b", "c");
// Navigating to "a" will lead to "c"
```

## 3. Parameters

### `fromRoute` (required)

- **Type**: `string`
- **Purpose**: Name of source route (from which to redirect)
- **Allowed values**: Existing route (including nested via dot-notation)
- **On error**: `Error` if route doesn't exist

| Value            | Behavior                             |
| ---------------- | ------------------------------------ |
| `"oldUsers"`     | Redirect from `oldUsers`             |
| `"users.legacy"` | Redirect from nested route           |
| `"nonexistent"`  | `Error: source route does not exist` |

### `toRoute` (required)

- **Type**: `string`
- **Purpose**: Name of target route (to which to redirect)
- **Allowed values**: Existing route
- **On error**: `Error` if route doesn't exist or requires parameters missing from source

| Value                         | Behavior                                     |
| ----------------------------- | -------------------------------------------- |
| `"users"`                     | Redirect to `users`                          |
| `"users.profile"`             | Redirect to nested route                     |
| `"nonexistent"`               | `Error: target route does not exist`         |
| Route with missing parameters | `Error: requires params [...] not available` |

## 4. Return Value

- **Type**: `Router<Dependencies>`
- Returns router instance for method chaining

## 5. Side Effects

- **forwardMap**: Adds entry to `config.forwardMap`
- **Cache**: Revalidates and caches redirect chains
- **Logging**: Outputs deprecated method warning

## 6. Possible Errors

| Condition                                | Error   | Message                                                                                                   |
| ---------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------- |
| Source route doesn't exist               | `Error` | `[real-router] forward: source route "..." does not exist`                                                     |
| Target route doesn't exist               | `Error` | `[real-router] forward: target route "..." does not exist`                                                     |
| Target route requires missing parameters | `Error` | `[real-router] forward: target route "..." requires params [...] that are not available in source route "..."` |

```typescript
// Source route doesn't exist
router.forward("nonexistent", "target");
// Error: source route "nonexistent" does not exist

// Target route doesn't exist
router.forward("source", "nonexistent");
// Error: target route "nonexistent" does not exist

// Missing parameters
router.addRoute({ name: "static", path: "/static" });
router.addRoute({ name: "dynamic", path: "/dynamic/:id" });
router.forward("static", "dynamic");
// Error: target route "dynamic" requires params [id] that are not available in source route "static"
```

## 7. Related Methods

| Method                       | When to use                            |
| ---------------------------- | -------------------------------------- |
| `addRoute({ forwardTo })`    | Recommended way to create redirects    |
| `updateRoute({ forwardTo })` | Add/remove redirect for existing route |
| `matchPath()`                | Applies redirects when matching URL    |
| `navigate()`                 | Applies redirects during navigation    |

## 8. Behavior

### Main Scenarios

- **Route validation**: Both routes must exist
- **Parameter validation**: Target route cannot require parameters missing from source
- **matchPath integration**: Redirect is applied automatically

### Test Examples

```typescript
// Validation — source route must exist
router.addRoute({ name: "target", path: "/target" });
router.forward("nonexistent", "target");
// Error: source route "nonexistent" does not exist

// Validation — target route must exist
router.addRoute({ name: "source", path: "/source" });
router.forward("source", "nonexistent");
// Error: target route "nonexistent" does not exist

// Validation — parameters must match
router.addRoute({ name: "fwd-static-source", path: "/fwd-static" });
router.addRoute({ name: "fwd-param-target", path: "/fwd-param/:id" });
router.forward("fwd-static-source", "fwd-param-target");
// Error: target route requires params [id] that are not available in source route
```

### Parameter Validation

```typescript
// Allowed: source has all target parameters
router.addRoute({ name: "oldUser", path: "/old-user/:id" });
router.addRoute({ name: "newUser", path: "/new-user/:id" });
router.forward("oldUser", "newUser"); // OK

// Allowed: source has MORE parameters
router.addRoute({ name: "detail", path: "/items/:category/:id" });
router.addRoute({ name: "category", path: "/categories/:category" });
router.forward("detail", "category"); // OK — :id is simply ignored

// Allowed: static routes
router.addRoute({ name: "oldPage", path: "/old-page" });
router.addRoute({ name: "newPage", path: "/new-page" });
router.forward("oldPage", "newPage"); // OK

// Error: target requires parameters not in source
router.addRoute({ name: "static", path: "/static" });
router.addRoute({ name: "dynamic", path: "/dynamic/:id" });
router.forward("static", "dynamic"); // Error
```

### matchPath Integration

```typescript
// Redirect is applied during matching
router.addRoute({ name: "oldUser", path: "/old-user/:id" });
router.addRoute({ name: "newUser", path: "/new-user/:id" });
router.forward("oldUser", "newUser");

const state = router.matchPath("/old-user/123");
expect(state?.name).toBe("newUser"); // Redirected!
expect(state?.params.id).toBe("123"); // Parameters preserved
```

### forwardTo in Configuration (Recommended)

```typescript
// forwardTo validation during addRoute
router.addRoute({ name: "target", path: "/target/:id" });

// Error: missing parameters
router.addRoute({
  name: "source",
  path: "/source",
  forwardTo: "target", // Error: requires params [id]
});

// Allowed: parameters match
router.addRoute({
  name: "source",
  path: "/source/:id",
  forwardTo: "target", // OK
});

// Works with matchPath
const state = router.matchPath("/source/123");
expect(state?.name).toBe("target");
expect(state?.params.id).toBe("123");
```

### Guarantees

- Both routes must exist at call time
- Target route cannot require parameters missing from source
- Source route parameters are passed to target
- Extra source route parameters are ignored
- Redirect is applied in `matchPath` and `navigate`

---

## Migration from router5

### Version Comparison

|                          | router5 (master)                      | Real Router (current)                                               |
| ------------------------ | ------------------------------------- | ------------------------------------------------------------------- |
| **Signature**            | `forward(fromRoute, toRoute): Router` | `forward(fromRoute: string, toRoute: string): Router<Dependencies>` |
| **Route validation**     | No                                    | Both routes existence check                                         |
| **Parameter validation** | No                                    | Parameter compatibility check                                       |
| **Caching**              | No                                    | Resolved chains cached                                              |
| **Deprecated warning**   | No                                    | Console warning                                                     |
| **TypeScript**           | Basic typing                          | Full typing                                                         |

### Breaking Changes

| Severity | What Changed         | Was                            | Now                                           | Impact                                       |
| -------- | -------------------- | ------------------------------ | --------------------------------------------- | -------------------------------------------- |
| HIGH     | Route validation     | Silently accepted any strings  | `Error` if route doesn't exist                | Code with invalid routes will break          |
| HIGH     | Parameter validation | Silently accepted incompatible | `Error` if target requires missing parameters | Code with incompatible parameters will break |
| LOW      | Deprecated warning   | No warning                     | Console warning                               | Doesn't break code, but logs                 |

### Examples

```typescript
// Code that will break (non-existent route)
// Master: silently wrote to forwardMap, error on navigate
router.forward("nonexistent", "target");

// Current version: error immediately
router.forward("nonexistent", "target");
// Error: source route "nonexistent" does not exist

// Code that will break (incompatible parameters)
// Master: silently wrote, error on navigate/buildPath
router.addRoute({ name: "static", path: "/static" });
router.addRoute({ name: "dynamic", path: "/dynamic/:id" });
router.forward("static", "dynamic");

// Current version: error immediately
router.forward("static", "dynamic");
// Error: target route "dynamic" requires params [id] that are not available in source route "static"
```

### Migration Guide

#### Checklist

- [ ] **RECOMMENDED**: Replace `router.forward()` with `forwardTo` in route config
- [ ] Ensure all routes in forward exist
- [ ] Ensure target doesn't require parameters missing from source
- [ ] Check logs for deprecated warnings

#### Migration Examples

```typescript
// Was (master + current deprecated)
router.addRoute({ name: "oldUsers", path: "/old-users" });
router.addRoute({ name: "users", path: "/users" });
router.forward("oldUsers", "users");

// Recommended — declarative forwardTo
router.addRoute({
  name: "oldUsers",
  path: "/old-users",
  forwardTo: "users",
});
router.addRoute({ name: "users", path: "/users" });

// Was (master) — silently accepted invalid
router.forward("nonexistent", "target"); // OK in master, error later

// Now — error immediately
router.forward("nonexistent", "target"); // Error immediately
```

### Summary

| Category         | Status                                   |
| ---------------- | ---------------------------------------- |
| Breaking Changes | HIGH (new validations)                   |
| Deprecated       | Method marked as deprecated              |
| New validation   | Route existence, parameter compatibility |
| Caching          | Resolved chains cached                   |
| TypeScript       | Full typing                              |
| Alternative      | `forwardTo` in route config              |

> **Maximum severity**: HIGH
>
> **Main change**: Validation added to `forward()` call.
>
> Code that previously silently wrote invalid redirects now throws an error.
> This is an **improvement** — errors are detected earlier and easier to debug.
>
> **Recommendation**: Use `forwardTo` in route config instead of `router.forward()`.
> The `forward()` method is marked as deprecated and will be removed in next version.
