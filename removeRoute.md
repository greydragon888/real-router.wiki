# router.removeRoute

## 1. Overview

- **What it does**: Removes a route and all its child routes from the router. Clears all related configurations (lifecycle handlers, decoders, encoders, defaultParams, forwardMap).
- **When to use**:
  - Dynamic route removal at runtime
  - Cleaning up routes when exiting a module/plugin
  - Replacing a route (remove + add)
  - Code splitting: removing unused routes

## 2. Signature

```typescript
router.removeRoute(name: string): Router<Dependencies>
```

### Usage Examples

```typescript
// Removing a simple route
router.removeRoute("users");

// Removing a nested route
router.removeRoute("users.profile");

// Removing parent (will remove all children too)
router.addRoute({
  name: "settings",
  path: "/settings",
  children: [
    { name: "profile", path: "/profile" },
    { name: "security", path: "/security" },
  ],
});
router.removeRoute("settings");
// Removes: settings, settings.profile, settings.security

// Replacing a route
router.removeRoute("old-route");
router.addRoute({ name: "old-route", path: "/new-path" });

// Method chaining
router
  .removeRoute("temp1")
  .removeRoute("temp2")
  .addRoute({ name: "permanent", path: "/permanent" });
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Name of the route to remove
- **Allowed values**: Valid route name (regex `^[a-zA-Z0-9]+(\.[a-zA-Z0-9]+)*$`)
- **Dot-notation**: Supported for nested routes

| Value                | Behavior                         |
| -------------------- | -------------------------------- |
| `"users"`            | Removes `users` and all children |
| `"users.profile"`    | Removes only `users.profile`     |
| `"nonexistent"`      | Warning to console, no-op        |
| `""`                 | Warning to console, no-op        |
| `null` / `undefined` | `TypeError`                      |

## 4. Return Value

- **Type**: `Router<Dependencies>`
- Returns router instance for method chaining
- Returns router even if route not found or removal blocked

## 5. Side Effects

- **Route tree**: Route tree is rebuilt
- **Config cleanup**:
  - `decoders[name]` — removed
  - `encoders[name]` — removed
  - `defaultParams[name]` — removed
  - `forwardMap[name]` — removed (source)
  - `forwardMap[*] → name` — references to removed target cleared
  - `forwardFnMap[name]` — removed (dynamic forwardTo callback)
- **Lifecycle cleanup**:
  - `canActivate[name]` — removed
  - `canDeactivate[name]` — removed
- **Forward cache**: Forward redirect cache is revalidated
- **Logging**: Warning if route not found or active

## 6. Possible Errors

| Condition                        | Error       | Message                     |
| -------------------------------- | ----------- | --------------------------- |
| `name` not string                | `TypeError` | Route name must be a string |
| `name` — empty string after trim | `TypeError` | must not be whitespace-only |
| `name` doesn't match pattern     | `TypeError` | does not match pattern      |
| `name` > 10000 characters        | `TypeError` | exceeds maximum length      |
| Unicode characters               | `TypeError` | does not match pattern      |

### Behavior WITHOUT error (warning + no-op)

| Condition              | Action                             |
| ---------------------- | ---------------------------------- |
| Route doesn't exist    | `console.warn()`, return router    |
| Route is active        | `console.warn()`, return router    |
| Parent of active route | `console.warn()`, return router    |
| Navigation in progress | `console.warn()`, removal continues |

### Examples

```typescript
// Error: invalid type
router.removeRoute(null); // TypeError
router.removeRoute(123); // TypeError
router.removeRoute({}); // TypeError

// Warning: route doesn't exist
router.removeRoute("nonexistent");
// Warning: Route "nonexistent" not found. No changes made.

// Warning: route is active
router.navigate("dashboard");
router.removeRoute("dashboard");
// Warning: Cannot remove route "dashboard" — it is currently active. Navigate away first.

// Warning: parent of active route
router.navigate("parent.child");
router.removeRoute("parent");
// Warning: Cannot remove route "parent" — it is currently active (current: "parent.child"). Navigate away first.
```

## 7. Related Methods

| Method          | When to use                              |
| --------------- | ---------------------------------------- |
| `addRoute()`    | Adding routes                            |
| `clearRoutes()` | Removing ALL routes                      |
| `hasRoute()`    | Check existence before removal           |
| `getRoute()`    | Get route information                    |
| `navigate()`    | Navigate to another route before removal |

## 8. Behavior

### Main Scenarios

- **Complete removal**: Route removed from tree, `matchPath` returns `undefined`
- **buildPath**: Throws error for removed route
- **Re-adding**: After removal, can add route with same name
- **Children cascade**: Removing parent removes all children

### Test Examples

```typescript
// Complete removal
router.addRoute({ name: "temporary", path: "/temporary" });
expect(router.matchPath("/temporary")?.name).toBe("temporary");

router.removeRoute("temporary");
expect(router.matchPath("/temporary")).toBeUndefined();

// buildPath throws error
router.removeRoute("removable");
expect(() => router.buildPath("removable")).toThrowError(/not defined/);

// Re-adding with new path
router.addRoute({ name: "reusable", path: "/old-path" });
router.removeRoute("reusable");
router.addRoute({ name: "reusable", path: "/new-path" });
expect(router.matchPath("/new-path")?.name).toBe("reusable");
expect(router.matchPath("/old-path")).toBeUndefined();
```

### Children Cascade

```typescript
// Removing parent removes children
router.addRoute({
  name: "parent",
  path: "/parent",
  children: [
    { name: "child1", path: "/child1" },
    { name: "child2", path: "/child2" },
  ],
});

router.removeRoute("parent");

expect(router.matchPath("/parent")).toBeUndefined();
expect(router.matchPath("/parent/child1")).toBeUndefined();
expect(router.matchPath("/parent/child2")).toBeUndefined();

// Removing specific child
router.removeRoute("category.remove");
expect(router.matchPath("/category")?.name).toBe("category"); // remained
expect(router.matchPath("/category/keep")?.name).toBe("category.keep"); // remained
expect(router.matchPath("/category/remove")).toBeUndefined(); // removed
```

### Lifecycle Cleanup

```typescript
// canActivate is cleaned up
router.addRoute({
  name: "protected",
  path: "/protected",
  canActivate: () => () => false, // Guard that blocks
});

// Guard exists before removal
await router.start("/home");
await expect(router.navigate("protected")).rejects.toMatchObject({
  code: "CANNOT_ACTIVATE", // Guard blocked
});

router.removeRoute("protected");

// Route no longer exists — guard was cleaned up
expect(router.hasRoute("protected")).toBe(false);

// addDeactivateGuard is cleaned up when route is removed
router.addDeactivateGuard("editor", () => () => false);
router.removeRoute("editor");
expect(router.hasRoute("editor")).toBe(false);

// Children lifecycle handlers are cleaned up
router.addDeactivateGuard("area.page", () => () => false);
router.removeRoute("area");
expect(router.hasRoute("area.page")).toBe(false);
```

### Config Cleanup

```typescript
// decoders are cleaned up
router.addRoute({
  name: "encoded",
  path: "/encoded/:id",
  decodeParams: (p) => ({ ...p, id: Number(p.id) }),
});
expect(getConfig(router).decoders.encoded).toBeDefined();
router.removeRoute("encoded");
expect(getConfig(router).decoders.encoded).toBeUndefined();

// encoders are cleaned up
// defaultParams are cleaned up
// forwardMap is cleaned up (both source and references to target)

// forwardMap target cleanup
router.addRoute({ name: "newDashboard", path: "/new-dashboard" });
router.addRoute({
  name: "oldDashboard",
  path: "/old-dashboard",
  forwardTo: "newDashboard",
});
expect(getConfig(router).forwardMap.oldDashboard).toBe("newDashboard");

router.removeRoute("newDashboard"); // removed target
expect(getConfig(router).forwardMap.oldDashboard).toBeUndefined(); // reference cleared
```

### Active Route Protection

```typescript
// Blocking active route removal
router.navigate("dashboard");
router.removeRoute("dashboard");
// Warning: Cannot remove route "dashboard" — it is currently active.
expect(router.matchPath("/dashboard")?.name).toBe("dashboard"); // not removed

// Blocking parent of active removal
router.navigate("parentRoute.childRoute");
router.removeRoute("parentRoute");
// Warning: Cannot remove ... (current: "parentRoute.childRoute")
expect(router.matchPath("/parent-route")).toBeDefined(); // not removed

// Removing inactive route works
router.navigate("active");
router.removeRoute("inactive");
expect(router.matchPath("/inactive")).toBeUndefined(); // removed

// Removal after navigating to another route
router.navigate("rapid1");
router.navigate("rapid3");
router.removeRoute("rapid1"); // now possible — not active
expect(router.matchPath("/rapid1")).toBeUndefined();
```

### Edge Cases

- **Repeated removal**: Warning, no-op, returns router
- **Non-existent child**: Warning, no-op, parent and siblings remain
- **Empty string**: Warning, no-op
- **Deep nesting (15 levels)**: Works correctly
- **Prototype pollution names**: `__proto__`, `constructor`, `prototype` — warning, no-op
- **Unicode**: TypeError (doesn't pass validation)

### Guarantees

- Removed route doesn't match via `matchPath`
- `buildPath` throws error for removed route
- All related configurations are cleaned up
- Children are removed when parent is removed
- Active route is not removed (protection from inconsistent state)
- On navigation in progress — warning, but removal happens
- Returns router for chaining even on warning/no-op

---

## Migration from router5

**New method.** Absent in master branch.

### Analog in master

In master version there was no ability to remove routes. Only option — recreate the router:

```typescript
// Master: recreating router to "remove" a route
const routesWithoutDeleted = routes.filter((r) => r.name !== "toDelete");
const newRouter = createRouter(routesWithoutDeleted, options, dependencies);
// Lost: state, subscribers, plugins
```

**Problems with master approach:**

| Problem               | Description                                   |
| --------------------- | --------------------------------------------- |
| **No public API**     | Impossible to remove route without recreation |
| **State loss**        | Recreating router loses current state         |
| **Subscriber loss**   | All listeners need re-registration            |
| **Plugin loss**       | Plugins need reconnection                     |
| **Memory leaks**      | Old handlers may remain in memory             |
| **No cascade delete** | Impossible to automatically remove children   |
| **No cleanup**        | decoders/encoders/defaultParams remain        |

### Advantages of New Method

| Aspect                      | Master (no method) | Current (`removeRoute()`) |
| --------------------------- | ------------------ | ------------------------- |
| **API**                     | Absent             | Explicit public method    |
| **State**                   | Lost               | Preserved                 |
| **Subscribers**             | Lost               | Preserved                 |
| **Plugins**                 | Lost               | Preserved                 |
| **Cascade delete**          | Manual             | Automatic                 |
| **Config cleanup**          | No                 | Full cleanup              |
| **Lifecycle cleanup**       | No                 | Full cleanup              |
| **Active route protection** | No                 | Warning + blocking        |
| **forwardTo cleanup**       | No                 | Reference cleanup         |

### Summary

| Category                | Status             |
| ----------------------- | ------------------ |
| Breaking Changes        | None (new method)  |
| Public API              | Added              |
| Cascade delete          | Supported          |
| Config cleanup          | Full cleanup       |
| Lifecycle cleanup       | Full cleanup       |
| Active route protection | Warning + blocking |
| TypeScript              | Full typing        |

> **Maximum severity**: No breaking changes
>
> This is a **new method** that wasn't in master.
>
> Advantages:
>
> - Dynamic route removal without recreating router
> - Preserving state, subscribers and plugins
> - Automatic cleanup of all related configurations
> - Protection from removing active route
> - Cascade delete for nested routes
