# RouteView

## 1. Overview

- **Name**: `RouteView`
- **Purpose**: Declarative route matching component with optional state preservation via `keepAlive`
- **When to use**: For rendering content based on the active route segment without manual `switch/case`
- **Availability**: All 6 framework adapters — `@real-router/react` (React 19.2+ for `keepAlive` via Activity; the same component in `@real-router/react/ink`, for terminals), `@real-router/preact` (without `keepAlive`), `@real-router/solid` (without `keepAlive`), `@real-router/vue` (with `keepAlive` via native `<KeepAlive>`), `@real-router/svelte` (named snippets pattern instead of `<Match>`/`<NotFound>`), and `@real-router/angular`. Not available in `@real-router/react/legacy`.

## 2. Import and Basic Usage

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { RouteView } from "@real-router/react";
// or
import { RouteView } from "@real-router/preact";
// or
import { RouteView } from "@real-router/solid";
// or
import { RouteView } from "@real-router/vue";
// or
import { RouteView } from "@real-router/svelte";

// Angular
import { RouteView, RouteMatch, RouteNotFound } from "@real-router/angular";
```

```tsx
function App() {
  return (
    <RouteView nodeName="">
      <RouteView.Match segment="users">
        <UsersPage />
      </RouteView.Match>
      <RouteView.Match segment="settings">
        <SettingsPage />
      </RouteView.Match>
      <RouteView.NotFound>
        <NotFoundPage />
      </RouteView.NotFound>
    </RouteView>
  );
}
```

## 3. Props

### `<RouteView>`

| Prop       | Type        | Required | Default | Description                                             |
| ---------- | ----------- | -------- | ------- | ------------------------------------------------------- |
| `nodeName` | `string`    | Yes      | —       | Route tree node to subscribe to. `""` for root.         |
| `children` | `ReactNode` | Yes      | —       | `<RouteView.Match>`, `<RouteView.Self>`, and `<RouteView.NotFound>` elements |

### `<RouteView.Match>`

| Prop        | Type        | Required | Default | Description                                                |
| ----------- | ----------- | -------- | ------- | ---------------------------------------------------------- |
| `segment`   | `string`    | Yes      | —       | Route segment to match against                             |
| `exact`     | `boolean`   | No       | `false` | Exact match only (no descendants)                          |
| `keepAlive` | `boolean`   | No       | `false` | **React 19.2+ and Vue only.** Preserve component state when deactivated (React Activity; Vue native `<KeepAlive>`). **Preact / Solid / Svelte / Angular adapters do not accept this prop** — the active match unmounts on navigation. |
| `fallback`  | `ReactNode` | No       | —       | Fallback UI while content is loading (wrapped in Suspense) |
| `children`  | `ReactNode` | Yes      | —       | Content to render when matched                             |

### `<RouteView.Self>`

Renders when the active route name **exactly equals** the parent `<RouteView>`'s `nodeName`. Use for leaf pages where the parent route itself is the destination — e.g. `<RouteView nodeName="users">` rendering a directory index when the active route is `users` (not `users.profile`).

| Prop       | Type        | Required | Default | Description                                                                                |
| ---------- | ----------- | -------- | ------- | ------------------------------------------------------------------------------------------ |
| `fallback` | `ReactNode` | No       | —       | Fallback UI while content is loading (wrapped in Suspense) — symmetric with `Match.fallback`. |
| `children` | `ReactNode` | Yes      | —       | Content to render when `route.name === parent's nodeName`.                                  |

### `<RouteView.NotFound>`

| Prop       | Type        | Required | Default | Description                          |
| ---------- | ----------- | -------- | ------- | ------------------------------------ |
| `children` | `ReactNode` | Yes      | —       | Content to render on `UNKNOWN_ROUTE` |

**Precedence rules** (between Match / Self / NotFound):

1. `<Match>` first-wins — duplicate segments are short-circuited; only the first matching `<Match>` activates.
2. `<Self>` first-wins — only the first `<RouteView.Self>` element contributes if multiple are present.
3. An activating `<Match>` suppresses both `<Self>` and `<NotFound>` from the render output.
4. `<NotFound>` fires only on `UNKNOWN_ROUTE` AND when no `<Match>` activated. When both `<Self>` and `<NotFound>` would fire (edge case: `nodeName === UNKNOWN_ROUTE`), `<Self>` wins.

## 4. Children

- **Type**: `ReactNode`
- **Description**: Only `<RouteView.Match>`, `<RouteView.Self>`, and `<RouteView.NotFound>` elements are recognized. Other elements are traversed for nested Match/Self/NotFound (e.g., inside `<Fragment>`). Non-element children are ignored.

```tsx
<RouteView nodeName="">
  <RouteView.Match segment="home">
    <HomePage />
  </RouteView.Match>
  {/* Fragment wrappers are transparent — Match inside is found */}
  <>
    <RouteView.Match segment="about">
      <AboutPage />
    </RouteView.Match>
  </>
</RouteView>
```

## 4.1. Fallback Prop (Suspense Integration)

The `fallback` prop wraps matched content in a `<Suspense>` boundary, enabling async component loading:

**React/Preact:**

```tsx
<RouteView.Match segment="users" fallback={<Spinner />}>
  <UsersPage /> {/* Wrapped in <Suspense fallback={<Spinner />}> */}
</RouteView.Match>
```

**Solid:**

```tsx
<Match segment="users" fallback={<Spinner />}>
  <UsersPage /> {/* Wrapped in <Suspense fallback={<Spinner />}> */}
</Match>
```

**Vue:**

```vue
<RouteView.Match segment="users" :fallback="() => h(Spinner)">
  <UsersPage /> <!-- Wrapped in <Suspense> -->
</RouteView.Match>
```

**Svelte:**

```svelte
<Lazy loader={async () => (await import('./UsersPage')).default} fallback={Spinner} />
```

Svelte uses a different pattern -- `<Lazy>` component inside snippets instead of a `fallback` prop.

**Angular:**

```html
<!-- Angular: uses ng-template with directives instead of sub-components -->
<route-view [routeNode]="''">
  <ng-template routeMatch="home"><app-home /></ng-template>
  <ng-template routeMatch="users"><app-users /></ng-template>
  <ng-template routeNotFound><app-not-found /></ng-template>
</route-view>
```

> **Angular note**: The input is `routeNode` (aliased from `nodeName`) because `nodeName` is a read-only property on `HTMLElement`. Route matching uses `ng-template` with `routeMatch`, `routeSelf` and `routeNotFound` structural directives collected via `contentChildren`; `routeSelf` is Angular's `<RouteView.Self>`.

## 5. Rendering

### What It Renders

- **HTML element**: Does not render its own DOM element
- **Output**: A fragment containing matched children

### Matching Logic

RouteView subscribes to a route node via `useRouteNode(nodeName)` and matches children against the active route:

1. Collects all `<RouteView.Match>`, `<RouteView.Self>` and `<RouteView.NotFound>` from children (recursively unwraps fragments)
2. Iterates Match elements — **first match wins** (subsequent matches are skipped unless `keepAlive`)
3. Segment matching: constructs `fullSegmentName` as `nodeName.segment` (or just `segment` if `nodeName` is `""`)
4. Default matching uses `startsWithSegment` (prefix match). With `exact`, uses strict equality.

### Without `keepAlive`

Only the first matched segment is rendered. All others return `null`.

```tsx
// Route: "users.profile"
<RouteView nodeName="">
  <RouteView.Match segment="users">
    {" "}
    {/* Rendered (prefix match) */}
    <UsersPage />
  </RouteView.Match>
  <RouteView.Match segment="settings">
    {" "}
    {/* null */}
    <SettingsPage />
  </RouteView.Match>
</RouteView>
```

### With `keepAlive`

Active match is rendered as `<Activity mode="visible">`. Previously active `keepAlive` matches are rendered as `<Activity mode="hidden">` — hidden but not unmounted.

```tsx
// Route: "settings", previously visited "users"
<RouteView nodeName="">
  <RouteView.Match segment="users" keepAlive>
    {" "}
    {/* <Activity mode="hidden"> */}
    <UsersPage />
  </RouteView.Match>
  <RouteView.Match segment="settings" keepAlive>
    {" "}
    {/* <Activity mode="visible"> */}
    <SettingsPage />
  </RouteView.Match>
</RouteView>
```

### `keepAlive` Behavior Table

**React (Activity):**

| `keepAlive` | Route matches | Previously activated | Result                            |
| ----------- | ------------- | -------------------- | --------------------------------- |
| `true`      | Yes           | —                    | `<Activity mode="visible">`       |
| `true`      | No            | Yes                  | `<Activity mode="hidden">`        |
| `true`      | No            | No                   | `null` (lazy mount)               |
| `false`     | Yes           | —                    | `<Fragment>{children}</Fragment>` |
| `false`     | No            | —                    | `null`                            |

**Vue (native KeepAlive):**

| `keepAlive` | Route matches | Result                                          |
| ----------- | ------------- | ----------------------------------------------- |
| root `true` | Yes           | `<KeepAlive><Wrapper>...</Wrapper></KeepAlive>` |
| root `true` | No            | Vue `<KeepAlive>` caches the inactive instance  |
| per-match   | Yes           | `<KeepAlive><Wrapper>...</Wrapper></KeepAlive>` |
| per-match   | No            | Empty `<KeepAlive>` placeholder preserves cache |
| `false`     | Yes           | `<Fragment>{children}</Fragment>`               |
| `false`     | No            | `null`                                          |

### NotFound

`<RouteView.NotFound>` renders only when:

- No Match matched the active route **AND**
- The route name is `UNKNOWN_ROUTE`

If multiple `<RouteView.NotFound>` are present, the first one is used (first-wins, symmetric with `<RouteView.Match>` / `<RouteView.Self>`).

## 6. Styling

Component does not render DOM elements and does not support styling directly. Style the children instead.

## 7. Accessibility

Component does not directly affect accessibility — it's a structural routing component. Ensure child components maintain proper focus management and ARIA attributes.

## 8. Dependencies and Context

### Required Providers

| Provider         | Required | Description                             |
| ---------------- | -------- | --------------------------------------- |
| `RouterProvider` | Yes      | For accessing router via `useRouteNode` |

### Used Hooks

- `useRouteNode(nodeName)` — subscribes to the specified route node, re-renders only when that node's active/inactive state changes
- `useRef` — tracks which `keepAlive` segments have been activated (lazy mount). Used by React and Vue adapters; Preact / Solid / Svelte / Angular do not implement this path.

### Adapter-specific runtime APIs

**React** (`@real-router/react`):

- `Activity` (React 19.2+) — wraps `keepAlive` matches for state preservation
- `Children.toArray`, `isValidElement` from `react` — child element collection
- `Fragment` from `react` — key-able wrapper for non-keepAlive matches

**Preact** (`@real-router/preact`):

- `toChildArray`, `isValidElement` from `preact` — child element collection (no `Activity`)
- `Fragment` from `preact` — key-able wrapper

**Vue** (`@real-router/vue`):

- `<KeepAlive>` (native Vue 3) — wraps `keepAlive` matches; cache lifecycle matches Vue's standard `<KeepAlive>` semantics
- Component slot machinery (`<slot>`, `defineComponent`) — child collection

**Solid / Svelte / Angular**:

- Active match is unmounted on navigation (no `Activity` / `KeepAlive` equivalent in the adapter). Use the framework's own state-persistence primitives (Solid stores, Svelte stores, Angular signals) at the route-component boundary if you need to retain state across navigations.

## 9. Events

Component does not generate its own events. Route changes are handled by the router and propagated via `useRouteNode`.

## 10. Behavior

### Main Scenarios

- Renders the first matched `<RouteView.Match>` based on the active route
- Returns `null` if `useRouteNode` returns no route (node is inactive)
- Supports `keepAlive` for preserving component state across navigations
- Renders `<RouteView.NotFound>` for unknown routes
- Supports nesting — RouteView inside RouteView for hierarchical route trees

### Segment Matching

<!-- doc-code: skip — opening tags compared line by line, not markup -->
```tsx
// Route: "users.profile"
// nodeName: ""

<RouteView.Match segment="users">          {/* Match: "users" is prefix of "users.profile" */}
<RouteView.Match segment="users" exact>    {/* No match: "users" !== "users.profile" */}
<RouteView.Match segment="settings">       {/* No match: "settings" is not prefix */}
```

Segment matching is dot-boundary safe: `segment="users"` does **not** match route `"users2.list"`.

### Lazy Mount (keepAlive)

A `keepAlive` Match is **not** rendered until its route has been activated at least once. This prevents pre-rendering all `keepAlive` segments on first load.

### Edge Cases

- Empty RouteView (no children) returns `null`
- Non-Match/non-NotFound children are ignored (but traversed for nested Match/NotFound)
- When route is `undefined` (node inactive), returns `null` — all `keepAlive` hidden elements are also unmounted
- Multiple `<RouteView.NotFound>` — first one wins (first-wins, symmetric with `<RouteView.Match>` / `<RouteView.Self>`)

### Guarantees

- First match wins — only one Match is `visible` at a time
- `keepAlive` state survives navigation within the same RouteView
- Dot-boundary safe segment matching via `startsWithSegment` from `@real-router/route-utils`

## 11. Related Components

| Component/Hook   | Relationship                                  |
| ---------------- | --------------------------------------------- |
| `useRouteNode`   | Used internally for route node subscription   |
| `RouterProvider` | Required provider for router context          |
| `Link`           | Navigation component — triggers route changes |
| `useRoute`       | Alternative: full route state subscription    |

## 12. Usage Examples

### Basic Example

```tsx
import { RouteView } from "@real-router/react";

function App() {
  return (
    <RouteView nodeName="">
      <RouteView.Match segment="home">
        <HomePage />
      </RouteView.Match>
      <RouteView.Match segment="users">
        <UsersPage />
      </RouteView.Match>
      <RouteView.NotFound>
        <NotFoundPage />
      </RouteView.NotFound>
    </RouteView>
  );
}
```

### keepAlive — Preserve State

**React (Activity):**

```tsx
function App() {
  return (
    <RouteView nodeName="">
      <RouteView.Match segment="users" keepAlive>
        <UsersPage /> {/* State preserved when navigating away */}
      </RouteView.Match>
      <RouteView.Match segment="settings">
        <SettingsPage /> {/* Unmounts normally */}
      </RouteView.Match>
    </RouteView>
  );
}
```

**Vue (native KeepAlive):**

Root-level `keepAlive` — all matches are kept alive:

```vue
<template>
  <RouteView nodeName="" keepAlive>
    <RouteView.Match segment="users">
      <UsersPage />
      <!-- State preserved when navigating away -->
    </RouteView.Match>
    <RouteView.Match segment="settings">
      <SettingsPage />
      <!-- Also preserved -->
    </RouteView.Match>
  </RouteView>
</template>
```

Per-match `keepAlive` — only specific matches are kept alive:

```vue
<template>
  <RouteView nodeName="">
    <RouteView.Match segment="users" keepAlive>
      <UsersPage />
      <!-- State preserved when navigating away -->
    </RouteView.Match>
    <RouteView.Match segment="settings">
      <SettingsPage />
      <!-- Unmounts normally -->
    </RouteView.Match>
  </RouteView>
</template>
```

When navigating `users` -> `settings` -> `users`:

1. `<UsersPage />` mounts (visible)
2. Navigate to `settings`: `<UsersPage />` becomes hidden (not unmounted), `<SettingsPage />` mounts
3. Navigate back to `users`: `<UsersPage />` becomes visible instantly — scroll position, form state, etc. preserved

### Nested RouteView

```tsx
function App() {
  return (
    <RouteView nodeName="">
      <RouteView.Match segment="users" keepAlive>
        <UsersLayout>
          <RouteView nodeName="users">
            <RouteView.Match segment="list" keepAlive>
              <UsersList />
            </RouteView.Match>
            <RouteView.Match segment="profile">
              <UserProfile />
            </RouteView.Match>
          </RouteView>
        </UsersLayout>
      </RouteView.Match>
    </RouteView>
  );
}
```

`keepAlive` works independently at each nesting level.

### Exact Matching

```tsx
<RouteView nodeName="users">
  {/* Only matches "users.list" exactly, not "users.list.details" */}
  <RouteView.Match segment="list" exact>
    <UsersList />
  </RouteView.Match>
  {/* Matches "users.profile" and "users.profile.edit" */}
  <RouteView.Match segment="profile">
    <UserProfile />
  </RouteView.Match>
</RouteView>
```

### Multiple keepAlive

```tsx
<RouteView nodeName="">
  <RouteView.Match segment="users" keepAlive>
    <UsersPage />
  </RouteView.Match>
  <RouteView.Match segment="settings" keepAlive>
    <SettingsPage />
  </RouteView.Match>
  <RouteView.Match segment="about">
    <AboutPage />
  </RouteView.Match>
</RouteView>
```

Both `users` and `settings` preserve state. `about` unmounts when deactivated.

### Accessing Route Data Inside Children

```tsx
<RouteView.Match segment="profile" keepAlive>
  <UserProfile />
</RouteView.Match>;

function UserProfile() {
  const { route } = useRouteNode("users.profile");
  // route is defined when visible, undefined when hidden
  // Component is NOT unmounted when hidden — state preserved
  // params values are typed as every shape a param can hold; name the one this route uses
  return <div>User: {route?.params.id as string | undefined}</div>;
}
```

### Reacting to Hide/Show (keepAlive)

**React:**

```tsx
function UsersList() {
  useEffect(() => {
    // Called when becoming visible
    refreshData();

    return () => {
      // Called when hidden AND when unmounted
    };
  }, []);

  return <List />;
}
```

React Activity guarantees: `visible` -> `hidden` triggers effect cleanup, `hidden` -> `visible` re-runs effect setup.

**Vue:**

```vue
<script setup>
import { onActivated, onDeactivated } from "vue";

onActivated(() => {
  // Called when becoming visible (KeepAlive reactivation)
  refreshData();
});

onDeactivated(() => {
  // Called when hidden (KeepAlive deactivation)
});
</script>

<template>
  <List />
</template>
```

Vue `<KeepAlive>` provides `onActivated` / `onDeactivated` lifecycle hooks for reacting to visibility changes.

### Anti-patterns

```tsx
// Don't use RouteView outside RouterProvider
function Bad() {
  return (
    <RouteView nodeName="">
      <RouteView.Match segment="home">
        <Home />
      </RouteView.Match>
    </RouteView>
  ); // Error: useRouteNode requires RouterProvider
}

// Wrap in RouterProvider
function Good() {
  return (
    <RouterProvider router={router}>
      <RouteView nodeName="">
        <RouteView.Match segment="home">
          <Home />
        </RouteView.Match>
      </RouteView>
    </RouterProvider>
  );
}
```

```tsx
// Don't use render props — not supported
function Bad() {
  return (
    // @ts-expect-error — Match takes no render-prop child
    <RouteView.Match segment="users">{(route) => <UsersPage route={route} />}</RouteView.Match>
  );
}

// Use hooks inside child components
function Good() {
  return (
    <RouteView.Match segment="users">
      <UsersPage />
    </RouteView.Match>
  );
}

function UsersPage() {
  const { route } = useRouteNode("users");
  return <div>{route?.name}</div>;
}
```

```tsx
// Don't import from legacy entry — RouteView is not available
// @ts-expect-error — the legacy entry exports no RouteView
import { RouteView } from "@real-router/react/legacy"; // Error!
```

```tsx
// Use main entry point (React 19.2+)
import { RouteView } from "@real-router/react";
```
