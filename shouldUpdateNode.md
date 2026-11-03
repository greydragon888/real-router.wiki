# router.shouldUpdateNode

## 1. Overview

- **What it does**: Creates a predicate function to check whether a route node should update during a transition between states. Used internally by the transition system and integrations (React, Vue).
- **When to use**:
  - For optimizing rerenders in routing components
  - For determining which parts of UI need to update on navigation
  - For implementing custom framework integrations

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.shouldUpdateNode(nodeName: string): (toState: State, fromState?: State) => boolean
```

### Usage Examples

```typescript
// Create predicate for node
const shouldUpdate = router.shouldUpdateNode("users");

// Check during transition
const willUpdate = shouldUpdate(toState, fromState);

// In React component
const RouteComponent = ({ routeName }: { routeName: string }) => {
  const shouldUpdate = router.shouldUpdateNode(routeName);

  useEffect(() => {
    return router.subscribe(({ route, previousRoute }) => {
      if (shouldUpdate(route, previousRoute)) {
        // Update component
      }
    });
  }, []);
};

// Initial navigation (without fromState)
const predicate = router.shouldUpdateNode("home");
predicate(initialState); // true for activating nodes
```

## 3. Parameters

### `nodeName` (required)

- **Type**: `string`
- **Purpose**: Route node name to check
- **Allowed values**: Any string (including empty `""` for root node)
- **On error**: `TypeError` for non-string values

| Value               | Behavior              |
| ------------------- | --------------------- |
| `"home"`            | ✅ Checks `home` node |
| `"users.list"`      | ✅ Checks nested node |
| `""`                | ✅ Checks root node   |
| `null`, `123`, `{}` | ❌ `TypeError`        |

### Returned Function

```typescript
type Predicate = (toState: State, fromState?: State) => boolean;
```

#### `toState` (required)

- **Type**: `State`
- **Purpose**: Target state of transition
- **On error**: `TypeError` if not an object with `name` field

#### `fromState` (optional)

- **Type**: `State | undefined`
- **Purpose**: Source state of transition
- **Default value**: `undefined` (initial navigation)

## 4. Return Value

The `shouldUpdateNode` function returns a **predicate** `(toState, fromState?) => boolean`.

The predicate returns `true` if the node should update:

| Situation                           | Result  | Description                             |
| ----------------------------------- | ------- | --------------------------------------- |
| `state.transition.reload` is `true` | `true`  | All nodes update on reload              |
| Node is the root (`""`)             | `true`  | Unconditionally, on every transition — the root has no route-level identity, so `useRouteNode("")` sees every change |
| Node = intersection                 | `true`  | Node at change boundary                 |
| Node in `toActivate`                | `true`  | Node is activating                      |
| Node in `toDeactivate`              | `true`  | Node is deactivating                    |
| Otherwise                           | `false` | Node not affected by transition         |

## 5. Side Effects

Method has no side effects — it's a pure function that creates a pure predicate.

## 6. Possible Errors

| Condition                | Error       | Message                                                           | Needs the plugin? |
| ------------------------ | ----------- | ----------------------------------------------------------------- | ----------------- |
| `nodeName` not a string  | `TypeError` | `[router.shouldUpdateNode] nodeName must be a string, got {type}` | **Yes** — [`@real-router/validation-plugin`](./validation-plugin). Bare core hands back a working predicate that answers `false` |
| `toState` not an object  | `TypeError` | `[router.shouldUpdateNode] toState must be valid State object`    | No — always on, raised by the predicate itself |
| `toState` without `name` | `TypeError` | `[router.shouldUpdateNode] toState must be valid State object`    | No — always on |

```typescript
// Invalid nodeName
// @ts-expect-error — a node name is a string
router.shouldUpdateNode(123); // TypeError: nodeName must be a string
// @ts-expect-error — a node name is a string
router.shouldUpdateNode(null); // TypeError: nodeName must be a string
// @ts-expect-error — a node name is a string
router.shouldUpdateNode({}); // TypeError: nodeName must be a string

// Invalid toState
const predicate = router.shouldUpdateNode("home");
// @ts-expect-error — toState is a State
predicate(null); // TypeError: toState must be valid State object
// @ts-expect-error — toState is a State
predicate({}); // TypeError: toState must be valid State object
// @ts-expect-error — toState is a State
predicate({ path: "/home" }); // TypeError: toState must be valid State object (no name)
```

## 7. Related Methods

| Method                | When to use                                                       |
| --------------------- | ----------------------------------------------------------------- |
| `getTransitionPath()` | Low-level determination of intersection, toActivate, toDeactivate |
| `subscribe()`         | Subscribe to state changes                                        |
| `getState()`          | Get current state                                                 |

## 8. Behavior

### Main Scenarios

- **Factory pattern**: Each call creates a new predicate function
- **Closure**: nodeName is captured in closure
- **Intersection**: Node at change boundary always updates
- **Activation/Deactivation**: Nodes in toActivate and toDeactivate update

### Test Examples

The examples below run against this router. `p1`…`p4` are path slots. A `?query` param a segment declares counts the same way: changing its value reactivates that segment and the segments below it, unless both values are objects — [Transition Path](./navigation-lifecycle#transition-path) has the rule.

```typescript
import { createRouter } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";
import type { State } from "@real-router/core";

const router = createRouter([
  { name: "home", path: "/home" },
  { name: "sign-in", path: "/sign-in" },
  { name: "admin", path: "/admin" },
  {
    name: "a",
    path: "/a/:p1",
    children: [
      {
        name: "b",
        path: "/b/:p2",
        children: [
          {
            name: "c",
            path: "/c/:p3",
            children: [
              { name: "d", path: "/d" },
              { name: "e", path: "/e/:p4" },
            ],
          },
          { name: "d", path: "/d" },
        ],
      },
    ],
  },
  {
    name: "app",
    path: "/app",
    children: [
      { name: "users", path: "/users", children: [{ name: "list", path: "/list" }] },
      { name: "settings", path: "/settings", children: [{ name: "profile", path: "/profile" }] },
    ],
  },
]);
const api = getPluginApi(router);
```

```typescript
// Factory pattern — each call creates new function
const predicate1 = router.shouldUpdateNode("home");
const predicate2 = router.shouldUpdateNode("home");
expect(predicate1).not.toBe(predicate2);

// Closure — nodeName is captured
const predicateHome = router.shouldUpdateNode("home");
const predicateSignIn = router.shouldUpdateNode("sign-in");

const homeState = { name: "home", params: {}, path: "/home" } as State;
expect(predicateHome(homeState, homeState)).toBe(true); // intersection
expect(predicateSignIn(homeState, homeState)).toBe(false); // not affected
```

### Intersection Node

```typescript
// Node at change boundary (intersection) always updates
const fromState = api.makeState("a.b.c.d", { p1: 0, p2: 2, p3: 3 });
const toState = api.makeState("a.b.c.d", { p1: 1, p2: 2, p3: 3 });

// "a" — p1 changed, so "a" and everything below it is re-activated
expect(router.shouldUpdateNode("a")(toState, fromState)).toBe(true);

// "" — the root node updates on every transition
expect(router.shouldUpdateNode("")(toState, fromState)).toBe(true);
```

### Activation / Deactivation

```typescript
const fromState = api.makeState("a.b.c.d", { p1: 0, p2: 2, p3: 3 });
const toState = api.makeState("a.b.c.e", { p1: 1, p2: 2, p3: 3, p4: 3 });

// Reactivate (were active, parameters changed)
expect(router.shouldUpdateNode("a.b")(toState, fromState)).toBe(true);
expect(router.shouldUpdateNode("a.b.c")(toState, fromState)).toBe(true);

// Activating
expect(router.shouldUpdateNode("a.b.c.e")(toState, fromState)).toBe(true);

// Deactivating
expect(router.shouldUpdateNode("a.b.c.d")(toState, fromState)).toBe(true);
```

### Reload Option

```typescript
// With reload: true all nodes update
const state = api.makeState("a.b.c", { p1: 1, p2: 2, p3: 3 });
const toState: State = {
  ...state,
  transition: {
    reload: true,
    phase: "activating",
    reason: "success",
    segments: { deactivated: [], activated: [], intersection: "" },
  },
};

expect(router.shouldUpdateNode("a.b.c")(toState)).toBe(true);
expect(router.shouldUpdateNode("a")(toState)).toBe(true);
expect(router.shouldUpdateNode("unrelated")(toState)).toBe(true); // even unrelated!
```

### Initial Navigation (without fromState)

```typescript
const toState = api.makeState("a.b.c", { p1: 1, p2: 2, p3: 3 });

// All activating nodes update
expect(router.shouldUpdateNode("a")(toState)).toBe(true);
expect(router.shouldUpdateNode("a.b")(toState)).toBe(true);
expect(router.shouldUpdateNode("a.b.c")(toState)).toBe(true);

// Root node always updates on initial navigation
expect(router.shouldUpdateNode("")(toState)).toBe(true);

// Unrelated nodes don't update
expect(router.shouldUpdateNode("unrelated")(toState)).toBe(false);
```

### Root Node

```typescript
// Root node ("") short-circuits to true — it has no route-level identity,
// so it represents "any route" and updates on EVERY transition.
const atC = api.makeState("a.b.c", { p1: 1, p2: 2, p3: 3 });
const atD = api.makeState("a.b.d", { p1: 1, p2: 2 });

// On initial navigation
expect(router.shouldUpdateNode("")(atC, undefined)).toBe(true);

// On transition between top-level routes
expect(
  router.shouldUpdateNode("")(api.makeState("home", {}), api.makeState("app", {})),
).toBe(true);

// On transition between nested routes — also true; the root is not subject
// to the intersection test that decides the other nodes
expect(router.shouldUpdateNode("")(atD, atC)).toBe(true);

// Contrast, same transition: an ancestor above the change stays put,
// the node at the boundary updates
expect(router.shouldUpdateNode("a")(atD, atC)).toBe(false);
expect(router.shouldUpdateNode("a.b")(atD, atC)).toBe(true);
```

This is what makes `useRouteNode("")` (and a `RouteView` at the top of the tree)
see every change.

### Complex Transitions

```typescript
const fromState = api.makeState("app.users.list", {});
const toState = api.makeState("app.settings.profile", {});

// "app" — intersection
expect(router.shouldUpdateNode("app")(toState, fromState)).toBe(true);

// Deactivating
expect(router.shouldUpdateNode("app.users")(toState, fromState)).toBe(true);
expect(router.shouldUpdateNode("app.users.list")(toState, fromState)).toBe(
  true,
);

// Activating
expect(router.shouldUpdateNode("app.settings")(toState, fromState)).toBe(true);
expect(
  router.shouldUpdateNode("app.settings.profile")(toState, fromState),
).toBe(true);

// Unrelated
expect(router.shouldUpdateNode("admin")(toState, fromState)).toBe(false);
```

### Edge Cases

- **Empty string `""`**: Valid nodeName (root node)
- **Non-existent node**: Correctly returns `false` (not in intersection, toActivate, toDeactivate)
- **Deep nesting**: Works correctly with 6+ levels
- **Same state**: Intersection = the route itself, updates

### Guarantees

- Factory pattern — each call creates new function
- nodeName validation for string type
- toState validation for object with `name`
- fromState can be `undefined` (initial navigation)
- Root node always updates on initial navigation
- reload: true updates all nodes
## 9. Performance

The transition path computation is optimized for common cases:

- **Initial navigation** (no previous state) — fast path, no comparison needed
- **Force reload** (`reload: true`) — skips parameter comparison
- **Same route with no params** — detected without full analysis
- **Typical 1-4 segment routes** — optimized path splitting

### Impact on shouldUpdateNode

Optimizations in `getTransitionPath` and `nameToIDs` directly improve `shouldUpdateNode` performance:

- **Initial navigation**: Up to 5M ops/sec thanks to fast path
- **Typical transitions**: 65-81% faster thanks to optimized `nameToIDs`
- **Validation**: Errors detected earlier with clear messages
- **Fixed bugs**: Correct handling of edge cases (empty params, root route)
