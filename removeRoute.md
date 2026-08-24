# getRoutesApi().remove

## 1. Overview

- **What it does**: Removes a route and every route nested under it (its real `children`) from the router. Clears all related configurations (lifecycle handlers, decoders, encoders, defaultParams, defaultSearch, forwardMap, forwardFnMap, custom fields).
- **When to use**:
  - Dynamic route removal at runtime
  - Cleaning up routes when exiting a module or plugin
  - Replacing a route (remove + add)
  - Code splitting: removing unused routes

## 2. Signature

```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

routesApi.remove(name: string): void
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi } from "@real-router/core/api";

const router = createRouter(routes);
const routesApi = getRoutesApi(router);

// Removing a simple route
routesApi.remove("users");

// Removing a nested route
routesApi.remove("users.profile");

// Removing parent removes all children too
routesApi.add({
  name: "settings",
  path: "/settings",
  children: [
    { name: "profile", path: "/profile" },
    { name: "security", path: "/security" },
  ],
});
routesApi.remove("settings");
// Removes: settings, settings.profile, settings.security

// Replacing a route
routesApi.remove("old-route");
routesApi.add({ name: "old-route", path: "/new-path" });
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
| `null` / `undefined` | `TypeError`                      |

## 4. Return Value

- **Type**: `void`
- Does not return a value

## 5. Side Effects

- **Route tree**: Route tree is rebuilt after removal
- **Config cleanup**:
  - `decoders[name]` -- removed
  - `encoders[name]` -- removed
  - `defaultParams[name]` -- removed (path-channel defaults)
  - `defaultSearch[name]` -- removed (query-channel defaults)
  - `forwardMap[name]` -- removed (source entry)
  - `forwardMap[*] -> name` -- entries pointing to removed route are cleared
  - `forwardFnMap[name]` -- removed (dynamic forwardTo callback)
  - `routeCustomFields[name]` -- removed
- **Lifecycle cleanup**:
  - `canActivate[name]` -- removed
  - `canDeactivate[name]` -- removed
- **Children cascade**: real `children` are cleaned up with the same rules. ⚠ "Descendant" means a node nested under this one, **not** a name that starts with `name.` — a route declared as a flat dotted leaf (`{ name: "users.view" }` written beside `{ name: "users" }` rather than as its child) is a standalone route and is left completely alone by `remove("users")`
- **Logging**: Warning if route not found or route is currently active

## 6. Possible Errors

| Condition                       | Error         | Message                     |
| ------------------------------- | ------------- | --------------------------- |
| `name` is not a string          | `TypeError`   | `[router.removeRoute] Route name must be a string, got {type}` — **bare core too**, identical message |
| `name` is whitespace-only       | `TypeError`   | must not be whitespace-only |
| `name` doesn't match pattern    | `TypeError`   | does not match pattern      |
| `name` exceeds 10000 characters | `TypeError`   | exceeds maximum length      |
| Unicode characters              | `TypeError`   | does not match pattern      |
| Router is disposed              | `RouterError` | `DISPOSED`           |

### Behavior WITHOUT error (warning + no-op)

| Condition              | Action                             |
| ---------------------- | ---------------------------------- |
| Route doesn't exist    | `console.warn()`, returns          |
| Route is active        | `console.warn()`, skips removal    |
| Parent of active route | `console.warn()`, skips removal    |
| Navigation in progress | `console.warn()`, removal proceeds |

### Examples

```typescript
import { getRoutesApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);

// Error: invalid type
routesApi.remove(null); // TypeError
routesApi.remove(123); // TypeError

// Warning: route doesn't exist
routesApi.remove("nonexistent");
// Warning: Route "nonexistent" not found. No changes made.

// Warning: route is active
await router.navigate("dashboard");
routesApi.remove("dashboard");
// Warning: Cannot remove route "dashboard" -- it is currently active. Navigate away first.

// Warning: parent of active route
await router.navigate("parent.child");
routesApi.remove("parent");
// Warning: Cannot remove route "parent" -- it is currently active (current: "parent.child"). Navigate away first.

// Error: router is disposed
router.dispose();
routesApi.remove("home"); // throws RouterError(DISPOSED)
```

## 7. Related Methods

| Method                               | When to use                              |
| ------------------------------------ | ---------------------------------------- |
| [getRoutesApi().add](addRoute)       | Adding routes                            |
| [getRoutesApi().clear](clearRoutes)  | Removing ALL routes                      |
| [getRoutesApi().has](hasRoute)       | Check existence before removal           |
| [getRoutesApi().get](getRoute)       | Get route information                    |
| [getRoutesApi().update](updateRoute) | Update route config without removing     |
| [navigate()](navigate)               | Navigate to another route before removal |

## 8. Behavior

### Complete Removal

Removed routes are no longer matched by `matchPath` and `buildPath` throws for them. Routes can be re-added after removal.

```typescript
import { createRouter } from "@real-router/core";
import { getRoutesApi, getPluginApi } from "@real-router/core/api";

const router = createRouter([
  { name: "home", path: "/home" },
  { name: "temporary", path: "/temporary" },
]);
const routesApi = getRoutesApi(router);
const pluginApi = getPluginApi(router);

// Route matches before removal
expect(pluginApi.matchPath("/temporary")?.name).toBe("temporary");

// After removal
routesApi.remove("temporary");
expect(pluginApi.matchPath("/temporary")).toBeUndefined();
expect(() => router.buildPath("temporary")).toThrowError(/not defined/);

// Re-adding with new path after removal
routesApi.add({ name: "reusable", path: "/old-path" });
routesApi.remove("reusable");
routesApi.add({ name: "reusable", path: "/new-path" });
expect(pluginApi.matchPath("/new-path")?.name).toBe("reusable");
expect(pluginApi.matchPath("/old-path")).toBeUndefined();
```

### Children Cascade

Removing a parent route removes all its descendant routes. Removing a specific child leaves the parent and siblings intact.

```typescript
routesApi.add({
  name: "parent",
  path: "/parent",
  children: [
    { name: "child1", path: "/child1" },
    { name: "child2", path: "/child2" },
  ],
});

routesApi.remove("parent");

expect(pluginApi.matchPath("/parent")).toBeUndefined();
expect(pluginApi.matchPath("/parent/child1")).toBeUndefined();
expect(pluginApi.matchPath("/parent/child2")).toBeUndefined();

// Removing specific child leaves parent and siblings
routesApi.add({
  name: "category",
  path: "/category",
  children: [
    { name: "keep", path: "/keep" },
    { name: "remove", path: "/remove" },
  ],
});

routesApi.remove("category.remove");
expect(pluginApi.matchPath("/category")?.name).toBe("category"); // remained
expect(pluginApi.matchPath("/category/keep")?.name).toBe("category.keep"); // remained
expect(pluginApi.matchPath("/category/remove")).toBeUndefined(); // removed
```

### Lifecycle Cleanup

Guards registered on a route (via `canActivate` or `canDeactivate`) are cleaned up when the route is removed. Guards on child routes are also cleaned up when a parent is removed.

```typescript
import { getRoutesApi, getLifecycleApi } from "@real-router/core/api";

const routesApi = getRoutesApi(router);
const lifecycleApi = getLifecycleApi(router);

// canActivate guard is cleaned up
routesApi.add({
  name: "protected",
  path: "/protected",
  canActivate: (router) => (toState, fromState) => false, // blocks navigation
});

await router.start("/home");
await expect(router.navigate("protected")).rejects.toMatchObject({
  code: "CANNOT_ACTIVATE",
});

routesApi.remove("protected");
expect(routesApi.has("protected")).toBe(false);

// canDeactivate guard is cleaned up
lifecycleApi.addDeactivateGuard("editor", () => () => false);
routesApi.remove("editor");
expect(routesApi.has("editor")).toBe(false);

// Children lifecycle handlers are cleaned up when parent is removed
lifecycleApi.addDeactivateGuard("area.page", () => () => false);
routesApi.remove("area");
expect(routesApi.has("area.page")).toBe(false);
```

### Config Cleanup

All configuration entries associated with the removed route are cleaned up, including entries that reference the removed route as a forwardTo target.

```typescript
// decoders are cleaned up
routesApi.add({
  name: "encoded",
  path: "/encoded/:id",
  decodeParams: (p) => ({ ...p, id: Number(p.id) }),
});
routesApi.remove("encoded");
// decoder for "encoded" no longer exists

// encoders, defaultParams and defaultSearch are cleaned up similarly:
routesApi.add({
  name: "shop",
  path: "/shop?currency",
  defaultSearch: { currency: "usd" },
});
routesApi.remove("shop");
routesApi.add({ name: "shop", path: "/shop?currency" }); // re-added bare
expect(routesApi.get("shop")?.defaultSearch).toBeUndefined();
expect(router.buildPath("shop")).toBe("/shop"); // no stale ?currency=usd

// forwardMap target references are cleaned up
routesApi.add({ name: "newDashboard", path: "/new-dashboard" });
routesApi.add({
  name: "oldDashboard",
  path: "/old-dashboard",
  forwardTo: "newDashboard",
});
// oldDashboard forwards to newDashboard

routesApi.remove("newDashboard");
// forwardMap entry for oldDashboard -> newDashboard is also cleared
```

### Active Route Protection

The router prevents removal of the currently active route (or any real ancestor of it) to avoid inconsistent state. A warning is logged and the removal is silently skipped.

⚠ "Ancestor" is a question about the **tree**, not about the name: with a flat dotted leaf (`{ name: "users.view" }` declared beside `{ name: "users" }`) standing on `users.view` does **not** block `remove("users")` — they are unrelated routes that merely share a prefix.

```typescript
await router.start("/dashboard");

// Active route is protected
routesApi.remove("dashboard");
// Warning: Cannot remove route "dashboard" -- it is currently active.
expect(routesApi.has("dashboard")).toBe(true); // not removed

// Parent of active route is protected
await router.navigate("parentRoute.childRoute");
routesApi.remove("parentRoute");
// Warning: Cannot remove route "parentRoute" -- it is currently active (current: "parentRoute.childRoute").
expect(routesApi.has("parentRoute")).toBe(true); // not removed

// Navigate away first, then remove
await router.navigate("other");
routesApi.remove("dashboard"); // now works
expect(routesApi.has("dashboard")).toBe(false);
```

### During Navigation

If a navigation is in progress, the route can still be removed — the guard above protects the route you are **on**, not the one you are heading for. A warning is logged, and if what you removed is the route being navigated to (or an ancestor of it), that navigation then fails at the commit door.

The warning is emitted **after** the removal, so a `name` that is not a route gets only the ordinary `not found. No changes made.` — it is not told a navigation may have died of a removal that never happened.

**Which code you see depends on the channel**, and the two do not agree:

| | removal lands while the guard walk is still **synchronous** | …once it has **gone async** |
| --- | --- | --- |
| the rejected `navigate()` promise | `"CANCELLED"` | `"ROUTE_NOT_FOUND"` |
| `onTransitionError` | `"ROUTE_NOT_FOUND"` | `"ROUTE_NOT_FOUND"` |

`onTransitionCancel` does **not** fire on this path in either case — the failure is reported through `onTransitionError` even when the promise rejects with `"CANCELLED"`. So match on the code you actually receive on the channel you are listening to; if you need one predicate for both, `onTransitionError` is the stable one.

Either way the committed state is left where it was, on a route that still exists — which is why the removal is allowed at all.

### Edge Cases

- **Repeated removal**: Warning ("not found"), no-op
- **Non-existent child**: Warning, no-op, parent and siblings remain
- **Deep nesting (15 levels)**: Works correctly
- **Prototype pollution names**: `__proto__`, `constructor`, `prototype` -- warning, no-op

### Guarantees

- Removed route does not match via `matchPath`
- `buildPath` throws error for removed route
- All related configurations are cleaned up (decoders, encoders, defaultParams, defaultSearch, forwardMap, forwardFnMap, custom fields) -- on the route and, cascading, on every route nested under it, and on **no others**: a route that survives the removal keeps its config and its guards
- All lifecycle handlers are cleaned up (canActivate, canDeactivate)
- Children are removed when parent is removed
- Active route is not removed (protection from inconsistent state)
- During navigation -- warning logged, but removal proceeds
- `RouterError(DISPOSED)` if called on a disposed router
