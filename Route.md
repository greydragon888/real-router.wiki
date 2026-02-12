# Route

## Overview

The `Route` interface defines the structure of a route configuration object. Routes describe how URL paths map to named destinations in your application, including path patterns, guards, redirects, and nested children.

## Type Definition

```typescript
interface Route<
  Dependencies extends DefaultDependencies = DefaultDependencies,
> {
  [key: string]: unknown;

  name: string;
  path: string;
  canActivate?: ActivationFnFactory<Dependencies>;
  canDeactivate?: ActivationFnFactory<Dependencies>;
  forwardTo?: string | ForwardToCallback<Dependencies>;
  children?: Route<Dependencies>[];
  encodeParams?: (stateParams: Params) => Params;
  decodeParams?: (pathParams: Params) => Params;
  defaultParams?: Params;
}
```

## Properties

| Property        | Type                  | Required | Description                                  |
| --------------- | --------------------- | -------- | -------------------------------------------- |
| `name`          | `string`              | Yes      | Route name (dot-separated for nested routes) |
| `path`          | `string`              | Yes      | URL path pattern for this route              |
| `canActivate`   | `ActivationFnFactory` | No       | Factory function returning activation guard    |
| `canDeactivate` | `ActivationFnFactory` | No       | Factory function returning deactivation guard  |
| `forwardTo`     | `string \| ForwardToCallback` | No | Redirect to another route (static or dynamic)  |
| `children`      | `Route[]`             | No       | Nested child routes                          |
| `encodeParams`  | `(params) => Params`  | No       | Encode state params to URL params            |
| `decodeParams`  | `(params) => Params`  | No       | Decode URL params to state params            |
| `defaultParams` | `Params`              | No       | Default parameters for this route            |

## Path Pattern Syntax

### URL Parameters

```typescript
// Required parameter
{ name: "user", path: "/users/:id" }
// Matches: /users/123 → { id: "123" }

// Optional parameter
{ name: "user", path: "/users/:id?" }
// Matches: /users → {}, /users/123 → { id: "123" }

// Splat (catch-all)
{ name: "files", path: "/files/*path" }
// Matches: /files/a/b/c → { path: "a/b/c" }
```

### Query Parameters

```typescript
// Declared query params
{ name: "users", path: "/users?page&sort" }
// Matches: /users?page=1&sort=name → { page: "1", sort: "name" }

// Matrix parameters (within path segments)
{ name: "product", path: "/products;category/:id" }
```

## Usage Examples

### Basic Routes

```typescript
import { createRouter } from "@real-router/core";

const routes = [
  { name: "home", path: "/" },
  { name: "about", path: "/about" },
  { name: "users", path: "/users" },
  { name: "users.profile", path: "/:id" },
];

const router = createRouter(routes);
```

### Nested Routes

```typescript
const routes = [
  { name: "home", path: "/" },
  {
    name: "admin",
    path: "/admin",
    children: [
      { name: "admin.dashboard", path: "/dashboard" },
      { name: "admin.users", path: "/users" },
      {
        name: "admin.users.edit",
        path: "/:id/edit",
      },
    ],
  },
];

// URLs:
// /admin/dashboard → admin.dashboard
// /admin/users → admin.users
// /admin/users/123/edit → admin.users.edit { id: "123" }
```

### With Guards

```typescript
const routes = [
  {
    name: "dashboard",
    path: "/dashboard",
    canActivate: (router) => (toState, fromState, done) => {
      const isAuthenticated = router.getDependency("auth").isLoggedIn();
      if (isAuthenticated) {
        done();
      } else {
        done({ redirect: { name: "login" } });
      }
    },
  },
];
```

### With Deactivation Guards

```typescript
const routes = [
  {
    name: "editor",
    path: "/editor",
    canDeactivate: (router) => (toState, fromState, done) => {
      const hasUnsaved = router.getDependency("formState").isDirty();
      if (hasUnsaved) {
        done({ code: "CANNOT_DEACTIVATE" });
      } else {
        done();
      }
    },
  },
];
```

### With Redirects

```typescript
const routes = [
  { name: "home", path: "/" },
  { name: "dashboard", path: "/dashboard" },
  // Old URL redirects to new location (static)
  { name: "old-dashboard", path: "/app", forwardTo: "dashboard" },
];

// Navigation to "old-dashboard" or /app redirects to /dashboard
```

### With Dynamic Redirects

```typescript
const routes = [
  { name: "home", path: "/" },
  { name: "admin", path: "/admin" },
  { name: "user", path: "/user" },
  {
    name: "landing",
    path: "/landing",
    // Dynamic redirect based on dependencies
    forwardTo: (getDependency) =>
      getDependency("auth").isAdmin ? "admin" : "user",
  },
];

// Navigation to "landing" resolves at runtime based on auth dependency
```

### With Parameter Encoding/Decoding

```typescript
const routes = [
  {
    name: "search",
    path: "/search/:query",
    // Encode spaces as + for URL
    encodeParams: (params) => ({
      ...params,
      query: params.query?.replace(/ /g, "+"),
    }),
    // Decode + back to spaces
    decodeParams: (params) => ({
      ...params,
      query: params.query?.replace(/\+/g, " "),
    }),
  },
];
```

### With Default Parameters

```typescript
const routes = [
  {
    name: "users",
    path: "/users?page&limit",
    defaultParams: {
      page: "1",
      limit: "20",
    },
  },
];

// router.navigate("users") → /users?page=1&limit=20
```

## Related Types

### ActivationFnFactory

Factory function that creates activation guards:

```typescript
type ActivationFnFactory<Dependencies> = (
  router: Router<Dependencies>,
  dependencies: Dependencies,
) => ActivationFn;

type ActivationFn = (
  toState: State,
  fromState: State | undefined,
  done: DoneFn,
) => void | boolean | Promise<boolean | void>;
```

### DoneFn

Callback to complete guard execution:

```typescript
type DoneFn = (
  err?: Error | RouterError | { redirect: SimpleState } | null,
) => void;
```

## Important Notes

- Route names must be unique across the entire route tree
- Child routes inherit parent path prefix automatically
- `forwardTo` creates URL aliases, not redirect chains
- `forwardTo` can be a callback `(getDependency, params) => string` for runtime-conditional routing
- Dynamic `forwardTo` callbacks must be synchronous (async throws `TypeError`)
- Static `forwardTo` chains are cached (O(1)), dynamic chains are resolved per-navigation
- Guards (`canActivate`, `canDeactivate`) on `forwardTo` source routes are NOT executed (warning emitted)
- `encodeParams` is called when building URLs
- `decodeParams` is called when matching URLs

## Related Methods

| Method                         | Description             |
| ------------------------------ | ----------------------- |
| [`addRoute()`](addRoute)       | Add a route dynamically |
| [`removeRoute()`](removeRoute) | Remove a route          |
| [`getRoute()`](getRoute)       | Get route by name       |
| [`hasRoute()`](hasRoute)       | Check if route exists   |
| [`updateRoute()`](updateRoute) | Update route properties |
| [`clearRoutes()`](clearRoutes) | Remove all routes       |
