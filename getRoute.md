# router.getRoute

## 1. Overview

- **What it does**: Returns route configuration by name. Includes all properties: name, path, children, forwardTo, defaultParams, decodeParams, encodeParams, canActivate, canDeactivate.
- **When to use**:
  - Inspecting route configuration
  - Debugging routing
  - Checking route existence with details
  - Getting children information

## 2. Signature

```typescript
router.getRoute(name: string): Route<Dependencies> | undefined
```

### Usage Examples

```typescript
// Getting a simple route
const homeRoute = router.getRoute("home");
// { name: "home", path: "/" }

// Getting a route with configuration
const usersRoute = router.getRoute("users");
// {
//   name: "users",
//   path: "/users",
//   defaultParams: { page: 1 },
//   canActivate: [Function]
// }

// Getting a nested route
const profileRoute = router.getRoute("users.profile");
// { name: "profile", path: "/:id" }

// Getting a route with children
const sectionRoute = router.getRoute("section");
// {
//   name: "section",
//   path: "/section",
//   children: [
//     { name: "list", path: "/list" },
//     { name: "view", path: "/:id" }
//   ]
// }

// Checking existence with details
const route = router.getRoute("maybeExists");
if (route) {
  console.log(`Route exists: ${route.path}`);
}
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name to search for
- **Allowed values**: Valid route name (regex `^[a-zA-Z0-9]+(\.[a-zA-Z0-9]+)*$`)
- **Dot-notation**: Supported for nested routes

| Value             | Behavior                            |
| ----------------- | ----------------------------------- |
| `"home"`          | Searches for `home` route           |
| `"users.profile"` | Searches for nested `users.profile` |
| `"nonexistent"`   | Returns `undefined`                 |
| `""`              | Returns `undefined` (root node)     |

## 4. Return Value

- **Type**: `Route<Dependencies> | undefined`
- **`undefined`**: Route not found
- **Route object**: Route configuration

### Route Structure

| Field            | Type                  | Description                              |
| ---------------- | --------------------- | ---------------------------------------- |
| `name`           | `string`              | Route name (short, without dot-notation) |
| `path`           | `string`              | URL path of the route                    |
| `children?`      | `Route[]`             | Nested routes (if any)                   |
| `forwardTo?`     | `string \| ForwardToCallback` | Route name or callback for redirect |
| `defaultParams?` | `Params`              | Default parameters                       |
| `decodeParams?`  | `Function`            | Parameter decoder                        |
| `encodeParams?`  | `Function`            | Parameter encoder                        |
| `canActivate?`   | `ActivationFnFactory` | Activation guard factory                 |
| `canDeactivate?` | `ActivationFnFactory` | Deactivation guard factory               |

### Return Value Examples

```typescript
// Simple route
{ name: "home", path: "/" }

// Route with configuration
{
  name: "users",
  path: "/users/:id",
  defaultParams: { page: 1 },
  decodeParams: [Function],
  encodeParams: [Function],
  canActivate: [Function],
  canDeactivate: [Function],
  forwardTo: "newUsers"
}

// Route with children
{
  name: "section",
  path: "/section",
  children: [
    { name: "list", path: "/list" },
    { name: "view", path: "/:id", defaultParams: { tab: "info" } }
  ]
}
```

## 5. Side Effects

Method has no side effects — it's a pure function (getter).

## 6. Possible Errors

| Condition                | Error       | Message                     |
| ------------------------ | ----------- | --------------------------- |
| `name` not string        | `TypeError` | Route name must be a string |
| Whitespace-only          | `TypeError` | must not be whitespace-only |
| Doesn't match pattern    | `TypeError` | does not match pattern      |
| Exceeds 10000 characters | `TypeError` | exceeds maximum length      |
| Unicode characters       | `TypeError` | does not match pattern      |
| Leading/trailing dot     | `TypeError` | does not match pattern      |
| Consecutive dots         | `TypeError` | does not match pattern      |

```typescript
// Validation errors
router.getRoute(123); // TypeError: not a string
router.getRoute(null); // TypeError: not a string
router.getRoute("   "); // TypeError: whitespace-only
router.getRoute(".users"); // TypeError: leading dot
router.getRoute("users."); // TypeError: trailing dot
router.getRoute("users..id"); // TypeError: consecutive dots
router.getRoute("маршрут"); // TypeError: Unicode
```

## 7. Related Methods

| Method          | When to use                             |
| --------------- | --------------------------------------- |
| `hasRoute()`    | Quick existence check (without details) |
| `addRoute()`    | Adding routes                           |
| `removeRoute()` | Removing routes                         |
| `updateRoute()` | Updating route configuration            |

## 8. Behavior

### Main Scenarios

- **Non-existent route**: Returns `undefined`
- **Basic route**: Returns `{ name, path }`
- **Nested route**: Search by dot-notation
- **Children**: Includes reconstructed children array

### Test Examples

```typescript
// Non-existent route
expect(router.getRoute("nonexistent")).toBeUndefined();

// Basic route
router.addRoute({ name: "members", path: "/members" });
expect(router.getRoute("members")).toStrictEqual({
  name: "members",
  path: "/members",
});

// Nested route
router.addRoute({
  name: "team",
  path: "/team",
  children: [{ name: "profile", path: "/:id" }],
});
expect(router.getRoute("team.profile")).toStrictEqual({
  name: "profile",
  path: "/:id",
});

// With children
router.addRoute({
  name: "people",
  path: "/people",
  children: [
    { name: "list", path: "/list" },
    { name: "view", path: "/:id" },
  ],
});
const route = router.getRoute("people");
expect(route?.children).toHaveLength(2);
expect(route?.children?.[0]).toStrictEqual({ name: "list", path: "/list" });
```

### Configuration Properties

```typescript
// forwardTo (static)
router.addRoute({ name: "target", path: "/target" });
router.addRoute({ name: "source", path: "/source", forwardTo: "target" });
expect(router.getRoute("source")?.forwardTo).toBe("target");

// forwardTo (dynamic) — returns the function reference
const fn = (getDep) => getDep("config").target;
router.addRoute({ name: "dynamic", path: "/dynamic", forwardTo: fn });
expect(router.getRoute("dynamic")?.forwardTo).toBe(fn);

// defaultParams
router.addRoute({
  name: "accounts",
  path: "/accounts",
  defaultParams: { page: 1, limit: 10 },
});
expect(router.getRoute("accounts")?.defaultParams).toStrictEqual({
  page: 1,
  limit: 10,
});

// decodeParams
const decoder = (p) => ({ ...p, id: Number(p.id) });
router.addRoute({ name: "items", path: "/items/:id", decodeParams: decoder });
const route = router.getRoute("items");
expect(route?.decodeParams?.({ id: "42" })).toStrictEqual({ id: 42 });

// encodeParams
const encoder = (p) => ({ ...p, id: `encoded-${p.id}` });
router.addRoute({
  name: "products",
  path: "/products/:id",
  encodeParams: encoder,
});
expect(
  router.getRoute("products")?.encodeParams?.({ id: "123" }),
).toStrictEqual({ id: "encoded-123" });

// canActivate
const guardFactory = () => () => true;
router.addRoute({
  name: "protected",
  path: "/protected",
  canActivate: guardFactory,
});
expect(router.getRoute("protected")?.canActivate).toBe(guardFactory);

// canDeactivate
const deactivateGuard = () => () => false;
router.addRoute({
  name: "editor",
  path: "/editor",
  canDeactivate: deactivateGuard,
});
expect(router.getRoute("editor")?.canDeactivate).toBe(deactivateGuard);
```

### Isolation (Sanitization)

```typescript
// Custom properties are NOT returned
router.addRoute({
  name: "custom",
  path: "/custom",
  customField: "value",
  meta: { auth: true },
} as Route);

const route = router.getRoute("custom");
expect(route).toStrictEqual({ name: "custom", path: "/custom" });
expect((route as any).customField).toBeUndefined();
expect((route as any).meta).toBeUndefined();
```

### Immutability

```typescript
// New object on each call (no caching)
const route1 = router.getRoute("route");
const route2 = router.getRoute("route");
expect(route1).not.toBe(route2); // different references
expect(route1).toStrictEqual(route2); // equal values

// Mutating result doesn't affect router
const route = router.getRoute("immutable");
route.path = "/mutated";
route.defaultParams = { mutated: true };

const fresh = router.getRoute("immutable");
expect(fresh?.path).toBe("/immutable"); // original unchanged
expect(fresh?.defaultParams).toStrictEqual({ original: true });
```

### Edge Cases

- **Empty string `""`**: Returns `undefined` (root node is not a named route)
- **System prefix `@@`**: Works for system routes (`@@router/UNKNOWN`)
- **100+ children**: Handled correctly
- **10 levels nesting**: Works for deep nesting
- **Absolute path marker `~`**: Reconstructed (`~/absolute-child`)
- **During navigation**: Works correctly during active navigation
- **After removeRoute**: Returns `undefined`

### Guarantees

- Doesn't modify router state
- Returns new object on each call
- Mutating result doesn't affect router
- Includes all registered configurations
- Children are recursively enriched with configurations
- Custom properties are not returned (sanitization)

---

## Migration from router5

**New method.** Absent in master branch.

### Analog in master

In master version there was no method to get route configuration. Had to use internal API:

```typescript
// Master: via internal rootNode API
const routeNode = router.rootNode.getNodeByName(name);
// routeNode is RouteNode, not Route configuration

// Problem: RouteNode doesn't contain decoder/encoder/canActivate
// These data were stored separately in router.config
```

**Problems with master approach:**

| Problem                    | Description                                                      |
| -------------------------- | ---------------------------------------------------------------- |
| **No public API**          | Had to use internal `rootNode`                                   |
| **Scattered data**         | Route + config.decoders + config.encoders + canActivate handlers |
| **No aggregation**         | No single way to get full configuration                          |
| **RouteNode vs Route**     | Internal structure differs from Route definition                 |
| **No children enrichment** | Children weren't enriched with their configurations              |

### Advantages of New Method

| Aspect                  | Master (no method)       | Current (`getRoute()`) |
| ----------------------- | ------------------------ | ---------------------- |
| **API**                 | Internal access          | Explicit public method |
| **Return value**        | `RouteNode \| undefined` | `Route \| undefined`   |
| **Data completeness**   | Basic only               | Full configuration     |
| **Children enrichment** | No                       | Recursive enrichment   |
| **Immutability**        | Returned reference       | New object each time   |
| **Sanitization**        | No                       | Official fields only   |
| **TypeScript**          | No                       | Full typing            |

### Summary

| Category            | Status               |
| ------------------- | -------------------- |
| Breaking Changes    | None (new method)    |
| Public API          | Added                |
| Data completeness   | Full configuration   |
| Children enrichment | Recursive enrichment |
| Immutability        | New object each time |
| TypeScript          | Full typing          |

> **Maximum severity**: No breaking changes
>
> This is a **new method** that wasn't in master.
>
> Advantages:
>
> - Public API to get full route configuration
> - Aggregation of all data (route + decoders + encoders + handlers)
> - Children are recursively enriched with configurations
> - Immutability — mutating result doesn't affect router
> - Sanitization — custom properties don't leak
