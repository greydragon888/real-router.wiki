# State

## Overview

The `State` interface represents the current navigation state of the router. It contains information about the active route, its parameters, the computed URL path, and optional metadata about the navigation.

## Type Definition

```typescript
interface State<P extends Params = Params, MP extends Params = Params> {
  name: string;
  params: P;
  path: string;
  meta?: StateMeta<MP> | undefined;
  transition?: TransitionMeta | undefined;
}
```

## Properties

| Property     | Type               | Required | Description                                                           |
| ------------ | ------------------ | -------- | --------------------------------------------------------------------- |
| `name`       | `string`           | Yes      | Route name (dot-separated for nested routes, e.g., `"users.profile"`) |
| `params`     | `P extends Params` | Yes      | Route parameters extracted from URL and query string                  |
| `path`       | `string`           | Yes      | Computed URL path for this state                                      |
| `meta`       | `StateMeta<MP>`    | No       | Optional metadata about the navigation                                |
| `transition` | `TransitionMeta`   | No       | Transition details after successful navigation (deeply frozen)        |

## Related Types

### Params

The base type for route parameters:

```typescript
interface Params {
  [key: string]:
    | string
    | string[]
    | number
    | number[]
    | boolean
    | boolean[]
    | Params
    | Params[]
    | Record<string, string | number | boolean>
    | null
    | undefined;
}
```

### StateMeta

Metadata about the navigation state:

```typescript
interface StateMeta<P extends Params = Params> {
  id: number; // Auto-generated unique ID
  params: P; // Meta parameters
}
```

### TransitionMeta

Metadata about the last transition, set after every successful navigation:

```typescript
interface TransitionMeta {
  readonly reload?: boolean; // true after navigate(..., { reload: true })
  readonly redirected?: boolean; // true if navigation was redirected via forwardTo
  phase: TransitionPhase; // "deactivating" | "activating"
  from?: string; // Previous route name (undefined on first navigation)
  reason: TransitionReason; // "success" | "blocked" | "cancelled" | "error"
  blocker?: string; // Guard name that blocked the transition (when reason is "blocked")
  segments: {
    deactivated: string[]; // Route segments that were deactivated (frozen)
    activated: string[]; // Route segments that were activated (frozen)
    intersection: string; // Common ancestor segment
  };
}
```

The `transition` field and its nested objects are **deeply frozen**. Transition timing is available via `@real-router/logger-plugin`.

```typescript
const state = await router.navigate("users.profile", { id: "123" });
console.log(state.transition);
// {
//   phase: "activating",
//   from: "home",
//   reason: "success",
//   segments: {
//     deactivated: ["home"],
//     activated: ["users", "users.profile"],
//     intersection: ""
//   }
// }
```

### SimpleState

A simplified state without path/meta, used for creating states:

```typescript
interface SimpleState<P extends Params = Params> {
  name: string;
  params: P;
}
```

## Usage Examples

### Accessing Current State

```typescript
import { createRouter } from "@real-router/core";

const router = createRouter(routes);
await router.start("/users/123");

const state = router.getState();
console.log(state.name); // "users.profile"
console.log(state.params); // { id: "123" }
console.log(state.path); // "/users/123"
```

### With React

```typescript
import { useRoute } from "@real-router/react";

function CurrentPage() {
  const { route } = useRoute();

  if (!route) {
    return <div>Loading...</div>;
  }

  return (
    <div>
      <h1>Current Route: {route.name}</h1>
      <p>Path: {route.path}</p>
      <pre>{JSON.stringify(route.params, null, 2)}</pre>
    </div>
  );
}
```

### Type-Safe Parameters

```typescript
interface UserParams {
  id: string;
  tab?: string;
}

const state: State<UserParams> = {
  name: "users.profile",
  params: { id: "123", tab: "settings" },
  path: "/users/123?tab=settings",
};
```

### Checking State Metadata

```typescript
const state = router.getState();

if (state?.meta) {
  console.log("Navigation ID:", state.meta.id);
}
```

## UNKNOWN_ROUTE State

When `navigateToNotFound()` is called or `start()` encounters an unmatched path with `allowNotFound: true`,
the state has a special shape:

| Property                          | Value                            | Description                                 |
| --------------------------------- | -------------------------------- | ------------------------------------------- |
| `name`                            | `"@@router/UNKNOWN_ROUTE"`       | Special constant, import as `UNKNOWN_ROUTE` |
| `params`                          | `{}`                             | Always empty                                |
| `path`                            | `"/failed/url"`                  | The URL that led to 404                     |
| `transition.from`                 | `"previous.route"`               | Previous route name (if any)                |
| `transition.segments.deactivated` | `["previous.route", "previous"]` | Segments that were left                     |
| `transition.segments.activated`   | `["@@router/UNKNOWN_ROUTE"]`     | Always single-element                       |

```typescript
import { UNKNOWN_ROUTE } from "@real-router/core";

const state = router.getState();
if (state?.name === UNKNOWN_ROUTE) {
  console.log(state.path); // "/items/10000" — the URL that failed
  console.log(state.params); // {} — always empty
  console.log(state.transition?.from); // "items.view" — where the user was
}
```

See [navigateToNotFound](./navigateToNotFound) for full documentation.

## State Lifecycle

1. **Creation**: States are created via `makeState()` or `buildState()`
2. **Validation**: Route existence is verified
3. **Path Building**: URL path is computed from route pattern and params
4. **Metadata**: Meta object is added with unique ID and navigation info
5. **Freezing**: State object is frozen for immutability
6. **Storage**: State becomes the router's current state after successful navigation

## Important Notes

- State objects are **immutable** (frozen via `Object.freeze`)
- The `name` property uses dot notation for nested routes
- The `path` property is the computed URL, not the route pattern
- `meta.id` is auto-incremented for each navigation

## Related Methods

| Method                                   | Description                              |
| ---------------------------------------- | ---------------------------------------- |
| [`getState()`](getState)                 | Get current router state                 |
| [`getPreviousState()`](getPreviousState) | Get previous router state                |
| [`makeState()`](makeState)               | Create state object from name and params |
| [`buildState()`](buildState)             | Build partial state for navigation       |
| [`areStatesEqual()`](areStatesEqual)     | Compare two states for equality          |
