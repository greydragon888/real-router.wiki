# ConnectedLink

## 1. Overview

- **Name**: `ConnectedLink`
- **Purpose**: Navigation link connected to router state — automatically gets `router` and `route` from context
- **When to use**: When you need a link that has access to current route state for extended logic

## 2. Import and Basic Usage

```tsx
import { ConnectedLink } from "@real-router/react";

function Navigation() {
  return (
    <nav>
      <ConnectedLink routeName="home">Home</ConnectedLink>
      <ConnectedLink routeName="users">Users</ConnectedLink>
    </nav>
  );
}
```

## 3. Props

| Prop                | Type                | Required | Default    | Description                       |
| ------------------- | ------------------- | -------- | ---------- | --------------------------------- |
| `routeName`         | `string`            | Yes      | —          | Target route name                 |
| `routeParams`       | `Params`            | No       | `{}`       | Route parameters                  |
| `className`         | `string`            | No       | —          | CSS class                         |
| `activeClassName`   | `string`            | No       | `"active"` | CSS class for active state        |
| `activeStrict`      | `boolean`           | No       | `false`    | Strict activity check             |
| `ignoreQueryParams` | `boolean`           | No       | `true`     | Ignore query params               |
| `onClick`           | `MouseEventHandler` | No       | —          | Custom click handler              |
| `onMouseOver`       | `MouseEventHandler` | No       | —          | Mouse over handler                |
| `target`            | `string`            | No       | —          | HTML target attribute             |
| `children`          | `ReactNode`         | No       | —          | Link content                      |

> **Note**: `ConnectedLink` accepts all props from `BaseLink`, except `router`, `route`, and `previousRoute` — they are automatically obtained from context.

### Difference from Link and BaseLink

| Aspect             | ConnectedLink             | Link                       | BaseLink            |
| ------------------ | ------------------------- | -------------------------- | ------------------- |
| `router`           | From context (`useRouter`) | From context (`useRouter`) | Required explicitly |
| `route`            | From context (`useRoute`) | Not passed                 | Optional            |
| `routeOptions`     | Not supported             | Not supported              | Supported           |
| Route subscription | Yes                       | No                         | No                  |

## 4. Children

- **Type**: `ReactNode`
- **Description**: Link content — text, icons, components

```tsx
<ConnectedLink routeName="dashboard">
  <DashboardIcon />
  <span>Dashboard</span>
</ConnectedLink>
```

## 5. Rendering

### What It Renders

- **HTML element**: `<a>` (via `BaseLink`)
- **Attributes**: `href`, `className`, `onClick`, `data-route`, `data-active`, plus all passed props

```html
<a
  href="/users"
  class="nav-link active"
  data-route="users"
  data-active="true"
  title="Users"
>
  Users
</a>
```

## 6. Styling

### CSS Classes

| Class             | Condition       | Description           |
| ----------------- | --------------- | --------------------- |
| `className`       | Always          | Base CSS class        |
| `activeClassName` | Route is active | Default is `"active"` |

## 7. Accessibility

- **Semantics**: Native `<a>` element with correct `href`
- **Keyboard**: Tab for focus, Enter for navigation
- **Screen readers**: Read as standard link

## 8. Dependencies and Context

### Required Providers

| Provider         | Required | Description                                     |
| ---------------- | -------- | ----------------------------------------------- |
| `RouterProvider` | Yes      | For getting `router` via `useRouter` and `route` via `useRoute` |

### Used Hooks

- `useRouter` — getting router instance from context
- `useRoute` — getting current route state from context

### Internal Components

- `BaseLink` — used for rendering

## 9. Events

| Event             | Signature                              | Description           |
| ----------------- | -------------------------------------- | --------------------- |
| `onClick`         | `MouseEventHandler<HTMLAnchorElement>` | Link click            |
| `onMouseOver`     | `MouseEventHandler<HTMLAnchorElement>` | Mouse hover           |

## 10. Behavior

### Main Scenarios

- Renders `<a>` element with correct `href`
- Passes additional props (`title`, `data-testid`, `className`)
- Does not call `router.navigate()` with `target="_blank"`

### Edge Cases

- Correctly handles `target="_blank"` — does not intercept navigation

### Guarantees

- Automatic retrieval of `router` via `useRouter` and `route` via `useRoute` from context
- Inherits all optimizations from `BaseLink`

## 11. Related Components

| Component/Hook   | Relationship                          |
| ---------------- | ------------------------------------- |
| `BaseLink`       | Internal component used for rendering |
| `Link`           | Analog without `route` subscription   |
| `useRoute`       | Used for getting `router` and `route` |
| `RouterProvider` | Required provider                     |

## 12. Usage Examples

### Basic Example

```tsx
import { ConnectedLink } from "@real-router/react";

function Navigation() {
  return (
    <nav>
      <ConnectedLink routeName="home">Home</ConnectedLink>
      <ConnectedLink routeName="about">About</ConnectedLink>
    </nav>
  );
}
```

### With Route Parameters

```tsx
function UserLink({ userId, userName }) {
  return (
    <ConnectedLink
      routeName="users.profile"
      routeParams={{ id: userId }}
      activeClassName="highlighted"
    >
      {userName}
    </ConnectedLink>
  );
}
```

### With Additional HTML Attributes

```tsx
function ExternalStyleLink() {
  return (
    <ConnectedLink
      routeName="settings"
      title="Open Settings"
      data-testid="settings-link"
      className="nav-item"
    >
      Settings
    </ConnectedLink>
  );
}
```

### Opening in New Tab

```tsx
function NewTabLink() {
  return (
    <ConnectedLink routeName="docs" target="_blank">
      Documentation (new tab)
    </ConnectedLink>
  );
}
```

### Anti-patterns

```tsx
// Don't use ConnectedLink outside RouterProvider
function Bad() {
  return <ConnectedLink routeName="home">Home</ConnectedLink>; // Error!
}

// Wrap in RouterProvider
function Good() {
  return (
    <RouterProvider router={router}>
      <ConnectedLink routeName="home">Home</ConnectedLink>
    </RouterProvider>
  );
}
```

```tsx
// Don't manually pass router props — ConnectedLink gets them automatically
function Bad() {
  const router = useRouter();
  return (
    <ConnectedLink router={router} routeName="home">
      Home
    </ConnectedLink>
  );
}

// ConnectedLink gets them automatically
function Good() {
  return <ConnectedLink routeName="home">Home</ConnectedLink>;
}
```

```tsx
// routeOptions not supported
function Bad() {
  return (
    <ConnectedLink routeName="checkout" routeOptions={{ replace: true }}>
      Checkout
    </ConnectedLink>
  );
}

// Use BaseLink if you need routeOptions
function Good() {
  const { router, route } = useRoute();
  return (
    <BaseLink
      router={router}
      route={route}
      routeName="checkout"
      routeOptions={{ replace: true }}
    >
      Checkout
    </BaseLink>
  );
}
```

### When to Use ConnectedLink vs Link

```tsx
// Link — when you just need navigation
// (does not subscribe to route changes)
<Link routeName="home">Home</Link>

// ConnectedLink — when you need access to current route
// (subscribes to changes via useRoute)
<ConnectedLink routeName="home">Home</ConnectedLink>
```

> **Note**: In most cases `Link` is sufficient. `ConnectedLink` is only needed if internal `BaseLink` logic uses the passed `route` for additional functionality.

---

## 13. Migration from router5

> Comparison of `@real-router/react/ConnectedLink` with `react-router5/ConnectedLink` from router5.

### Version Comparison

|                       | router5 (react-router5)               | Real Router (@real-router/react)     |
| --------------------- | ------------------------------------- | ------------------------------------ |
| **Implementation**    | `withRoute(BaseLink)` (HOC)           | Function Component with `useRoute()` |
| **Export**            | Named                                 | Named                                |
| **BaseLink**          | Class Component                       | Function Component with `memo`       |
| **Context retrieval** | `routeContext.Consumer` (render prop) | `useRoute()` hook                    |

### 1. Breaking Changes

| Severity | What Changed            | Was                       | Now                                  | Impact                                    |
| -------- | ----------------------- | ------------------------- | ------------------------------------ | ----------------------------------------- |
| LOW      | Internal implementation | HOC `withRoute(BaseLink)` | FC with `useRoute()`                 | No API impact                             |
| LOW      | BaseLink type           | Class Component           | Function Component                   | No usage impact                           |
| MEDIUM   | `successCallback`       | Prop on link              | Removed                              | Use `router.navigate()` promise instead   |
| MEDIUM   | `errorCallback`         | Prop on link              | Removed                              | Use `router.navigate()` promise instead   |

#### Props Changes

Props remain compatible:

| Prop                | Was | Now           | Change      |
| ------------------- | --- | ------------- | ----------- |
| `routeName`         | Yes | Yes           | No change   |
| `routeParams`       | Yes | Yes           | No change   |
| `routeOptions`      | Yes | No (filtered) | **Removed** |
| `className`         | Yes | Yes           | No change   |
| `activeClassName`   | Yes | Yes           | No change   |
| `activeStrict`      | Yes | Yes           | No change   |
| `ignoreQueryParams` | Yes | Yes           | No change   |
| `onClick`           | Yes | Yes           | No change   |
| `successCallback`   | Yes | No            | **Removed** |
| `errorCallback`     | Yes | No            | **Removed** |

#### Examples

```tsx
// Code that will change (routeOptions)
// In router5 routeOptions was passed to BaseLink
<ConnectedLink routeName="checkout" routeOptions={{ replace: true }}>
  Checkout
</ConnectedLink>;

// In Real Router routeOptions is filtered — use BaseLink
import { BaseLink, useRoute } from "@real-router/react";

function CheckoutLink() {
  const { router, route } = useRoute();
  return (
    <BaseLink
      router={router}
      route={route}
      routeName="checkout"
      routeOptions={{ replace: true }}
    >
      Checkout
    </BaseLink>
  );
}
```

### 2. Implementation Changes

#### Architecture

- **Was**: HOC pattern — `withRoute(BaseLink)` creates component that gets `router`, `route`, `previousRoute` via `routeContext.Consumer`
- **Now**: Hook pattern — `ConnectedLink` uses `useRoute()` and passes `router` and `route` to `BaseLink`

#### Data from Context

| Data            | router5 (withRoute)    | Real Router (useRoute)    |
| --------------- | ---------------------- | ------------------------- |
| `router`        | from `routeContext`    | from `useRoute()`         |
| `route`         | from `routeContext`    | from `useRoute()`         |
| `previousRoute` | from `routeContext`    | not passed to BaseLink    |

#### Advantages of New Approach

- **Simpler code**: No intermediate HOC layer
- **Better typing**: TypeScript works better with hooks
- **Fewer nesting levels**: Simpler structure in DevTools
- **Modern React**: Uses hooks instead of render props/HOC

#### Removed Components

- **`withRoute` HOC**: No longer needed — use `useRoute()` hook directly

### 3. Dependency Changes

| Dependency     | Was               | Now                  |
| -------------- | ----------------- | -------------------- |
| Router package | `router5`         | `@real-router/core`  |
| React bindings | `react-router5`   | `@real-router/react` |
| Pattern        | HOC (`withRoute`) | Hook (`useRoute`)    |

### 4. Migration Guide

#### Checklist

- [ ] Update package import from `react-router5` to `@real-router/react`
- [ ] If `routeOptions` was used in `ConnectedLink` — switch to `BaseLink`
- [ ] If `successCallback`/`errorCallback` was used — use `router.navigate()` which returns `Promise<State>`
- [ ] If `withRoute` HOC was used — replace with `useRoute()` hook

#### Step-by-Step Migration

1. **Update imports**: Replace `react-router5` with `@real-router/react`
2. **Check routeOptions**: If used — switch to `BaseLink`
3. **Replace callbacks**: If `successCallback`/`errorCallback` was used — call `router.navigate()` directly and handle the returned `Promise<State>`
4. **Replace HOC**: `withRoute` → `useRoute()` hook

### 5. Summary

| Category         | Status                                                      |
| ---------------- | ----------------------------------------------------------- |
| Breaking Changes | MEDIUM (routeOptions, successCallback, errorCallback)       |
| New props        | None                                                        |
| Removed props    | `routeOptions` filtered, `successCallback`/`errorCallback`  |
| Behavior changes | Navigation results via `router.navigate()` promise          |
| Optimizations    | Hooks instead of HOC                                        |

> **Maximum severity**: MEDIUM — `routeOptions` needs attention, `successCallback`/`errorCallback` removed in favor of `router.navigate()` returning `Promise<State>`
