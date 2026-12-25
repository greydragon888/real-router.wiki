# useRouteNode

## 1. Overview

- **Name**: `useRouteNode`
- **Purpose**: Subscribe to changes of a specific route node with optimization — component re-renders only when the specified node is affected
- **When to use**: When a component needs to react only to changes in a specific part of the route hierarchy, avoiding unnecessary re-renders

## 2. Signature

```typescript
declare function useRouteNode(nodeName: string): RouteContext;
```

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { useRouteNode } from "@real-router/react";
// or
import { useRouteNode } from "@real-router/preact";
// or
import { useRouteNode } from "@real-router/solid";
// or
import { useRouteNode } from "@real-router/vue";
// or
import { useRouteNode } from "@real-router/svelte";

// Angular
import { injectRouteNode } from "@real-router/angular";
```

> **Solid.js note**: In Solid, `useRouteNode()` returns reactive state as `Accessor<RouteState>` — the accessor carries `{ route, previousRoute }`, without the navigator. Call it to read: `const routeState = useRouteNode("users"); routeState().route?.name`
>
> **Vue note**: In Vue, `useRouteNode()` returns `{ navigator, route, previousRoute }`, where both refs are `Readonly<Ref<State | undefined>>` — derived with `computed`, so they are read-only. Access via `.value`: `const { route } = useRouteNode("users"); route.value?.name`
>
> **Svelte note**: In Svelte, `useRouteNode()` returns `{ navigator, route: { current }, previousRoute: { current } }`. Read via `.current`: `const { route } = useRouteNode("users"); route.current?.name`
>
> **Angular note**: `injectRouteNode(name)` returns the same `RouteSignals` shape as `injectRoute()`. Must be called in injection context. The underlying source is the shared, per-`(router, nodeName)` one — what is per-component is the listener on it, removed automatically via `DestroyRef`.

### Basic Example

```tsx
function UsersLayout() {
  const { route, previousRoute, navigator } = useRouteNode("users");

  // Component updates only on navigation within users.*
  return (
    <div>
      <h1>Users Section</h1>
      {route ? <Outlet /> : <p>Select a user</p>}
    </div>
  );
}
```

## 3. Parameters

| Parameter  | Type     | Required | Description                     |
| ---------- | -------- | -------- | ------------------------------- |
| `nodeName` | `string` | Yes      | Route node name to subscribe to |

### Parameter Details

#### `nodeName`

- **Empty string `""`**: Root node — reacts to all route changes
- **Node name (e.g., `"users"`)**: Reacts only when route starts with this node
- **Nested node (e.g., `"admin.settings"`)**: Reacts to `admin.settings` and its descendants

**Value examples:**

| nodeName           | Reacts to                                   | Doesn't react to           |
| ------------------ | ------------------------------------------- | -------------------------- |
| `""`               | All routes                                  | —                          |
| `"users"`          | `users`, `users.list`, `users.view`         | `home`, `items`            |
| `"admin.settings"` | `admin.settings`, `admin.settings.security` | `admin`, `admin.dashboard` |

## 4. Return Value

- **Type**: `RouteContext`
- **Description**: Object with route state and navigator instance

### Return Value Structure

| Field           | Type                 | Description                                                      |
| --------------- | -------------------- | ---------------------------------------------------------------- |
| `navigator`     | `Navigator`          | Navigator instance for navigation and state access               |
| `route`         | `State \| undefined` | Current route if node is active; `undefined` if node is inactive |
| `previousRoute` | `State \| undefined` | Previous route                                                   |

### `route` Specifics

Unlike `useRoute` (which is non-nullable and throws when there is no active state — see [useRoute](./useRoute)#why-throw-instead-of-returning-undefined), `useRouteNode`'s `route` field is **legitimately** `undefined` when the specified node is inactive — that is the point of node-scoped subscriptions. Consumers branch on it to render only when the node is mounted on the current route:

```tsx
// At route "home"
const { route } = useRouteNode("users");
// route === undefined (node "users" is inactive)
```

```tsx
// At route "users.list"
const { route } = useRouteNode("users");
// route === { name: "users.list", ... } (node is active)
```

| Hook                 | `route === undefined` means                            | Throws? |
| -------------------- | ------------------------------------------------------- | ------- |
| `useRoute()`         | Lifecycle: the router shows no page                     | ✅      |
| `useRouteNode(name)` | Business: the specific node is currently inactive       | ❌      |

## 5. Dependencies and Context

### Required Providers

| Provider         | Required | Description                            |
| ---------------- | -------- | -------------------------------------- |
| `RouterProvider` | Yes      | Must wrap the component using the hook |

### Used Hooks

- `useRouter()` — getting router instance
- `useSyncExternalStore` — optimized subscription to router state
- `useMemo` — memoization for reference stability

## 6. Re-render Behavior

- **Reference stability**: Returned `RouteContext` object is stable between renders if state hasn't changed
- **Update triggers**: Component re-renders only when:
  - Navigation affects the specified node
  - Route parameters change within the node — path slots and declared `?query` params alike, by the rule in [Transition Path](./navigation-lifecycle#transition-path)
  - Node becomes active/inactive
  - `reload: true` option is used
- **Memoization**: Hook automatically memoizes result
- **Shared subscription**: Internally backed by `createRouteNodeSource(router, nodeName)` from `@real-router/sources`, which is **cached per `(router, nodeName)`**. `N` components calling `useRouteNode("users")` against the same router share one router subscription — not `N`.

### When Re-render Does NOT Happen

```tsx
// With useRouteNode("users"):
// - Navigation home → items — NO re-render
// - Navigation items → items.detail — NO re-render
```

### When Re-render DOES Happen

```tsx
// With useRouteNode("users"):
// - Navigation home → users.list — re-render (node became active)
// - Navigation users.list → users.view — re-render (change within node)
// - Navigation users.view → home — re-render (node became inactive)
```

## 7. Possible Errors

| Condition                            | Error                                              | How to Avoid                       |
| ------------------------------------ | -------------------------------------------------- | ---------------------------------- |
| Hook called outside `RouterProvider` | `"useRouter must be used within a RouterProvider"` | Wrap component in `RouterProvider` |

## 8. Behavior

### Main Scenarios

- Root node (`""`) receives all route updates
- Specific node receives updates only for its branch
- `route` becomes `undefined` when node is inactive
- `previousRoute` preserves last route before leaving node

### Edge Cases

- **Router not started**: `route` and `previousRoute` will be `undefined`
- **Dynamic nodeName change**: Hook correctly re-subscribes
- **Multiple hooks for same node**: All receive same values
- **Deeply nested nodes**: Correctly track activity
- **reload: true**: Triggers update even on same route

### Guarantees

- Reference stability on re-render without state changes
- Correct `previousRoute` tracking through navigation chain
- Independent operation of parallel nodes

## 9. Related Hooks

| Hook        | When to Use Instead                                     |
| ----------- | ------------------------------------------------------- |
| `useRoute`  | When you need subscription to all route changes         |
| `useRouter` | When you only need router instance without subscription |

## 10. Usage Examples

### Basic Example — Section Layout

```tsx
import { useRouteNode } from "@real-router/react";

function UsersLayout() {
  const { route, navigator } = useRouteNode("users");

  if (!route) {
    // Node is inactive — can show placeholder or redirect
    return null;
  }

  return (
    <div className="users-layout">
      <nav>
        <button onClick={() => navigator.navigate("users.list")}>List</button>
        <button onClick={() => navigator.navigate("users.create")}>
          Create
        </button>
      </nav>
      <main>{/* Content based on route.name */}</main>
    </div>
  );
}
```

### Re-render Optimization in Deep Hierarchy

```tsx
// Each Layout subscribes only to its node
function AdminLayout() {
  const { route } = useRouteNode("admin");
  // Re-renders only on changes in admin.*
  return <div>{/* ... */}</div>;
}

function SettingsLayout() {
  const { route } = useRouteNode("admin.settings");
  // Re-renders only on changes in admin.settings.*
  return <div>{/* ... */}</div>;
}

function SecuritySettings() {
  const { route } = useRouteNode("admin.settings.security");
  // Re-renders only on changes in admin.settings.security.*
  return <div>{/* ... */}</div>;
}
```

### Tracking Section Entry/Exit

```tsx
function UsersSection() {
  const { route, previousRoute } = useRouteNode("users");

  useEffect(() => {
    if (route && !previousRoute?.name?.startsWith("users")) {
      console.log("Entered users section");
      analytics.track("users_section_entered");
    }
  }, [route, previousRoute]);

  useEffect(() => {
    if (!route && previousRoute?.name?.startsWith("users")) {
      console.log("Left users section");
    }
  }, [route, previousRoute]);

  return route ? <UsersContent /> : null;
}
```

### Dynamic Node Switching

```tsx
function DynamicNodeSubscription({ section }: { section: string }) {
  const { route } = useRouteNode(section);

  // Hook automatically re-subscribes when section changes
  return (
    <div>
      <p>Watching: {section}</p>
      <p>Active route: {route?.name ?? "none"}</p>
    </div>
  );
}
```

### Anti-patterns

```tsx
// Don't use useRouteNode for all routes
function Bad() {
  const { route } = useRouteNode(""); // Equivalent to useRoute
  return <div>{route?.name}</div>;
}

// Use useRoute for global subscription
function Good() {
  const { route } = useRoute();
  return <div>{route?.name}</div>;
}
```

```tsx
// Don't check activity manually
function Bad() {
  const { route } = useRoute();
  const isUsersActive = route?.name?.startsWith("users");
  // Component re-renders on ANY navigation
}

// Use useRouteNode for optimization
function Good() {
  const { route } = useRouteNode("users");
  // route will be undefined if node is inactive
  // Component does NOT re-render on navigation outside users
}
```

```tsx
// Don't create redundant subscriptions
function Bad() {
  const { route: route1 } = useRouteNode("users");
  const { route: route2 } = useRouteNode("users"); // Duplication!
}

// Use one hook and pass data via props/context
function Good() {
  const { route } = useRouteNode("users");
  return <ChildComponent route={route} />;
}
```
