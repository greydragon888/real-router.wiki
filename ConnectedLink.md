# ConnectedLink (Removed)

> **Deprecated**: `ConnectedLink` was removed. Use `Link` with `RouterProvider` context — it automatically gets router and route state. See [Link](./Link).

## 1. Overview

- **Name**: `ConnectedLink`
- **Status**: **Removed** — all functionality available via `Link` + `useRoute()`
- **Migration**: Replace `ConnectedLink` with `Link` inside `RouterProvider`. For route-aware logic, use `useRoute()` hook alongside `Link`.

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

| Prop                | Type                | Required | Default    | Description                |
| ------------------- | ------------------- | -------- | ---------- | -------------------------- |
| `routeName`         | `string`            | Yes      | —          | Target route name          |
| `routeParams`       | `Params`            | No       | `undefined`| Route parameters (omitted → `undefined`, #776) |
| `className`         | `string`            | No       | —          | CSS class                  |
| `activeClassName`   | `string`            | No       | `"active"` | CSS class for active state |
| `activeStrict`      | `boolean`           | No       | `false`    | Strict activity check      |
| `ignoreQueryParams` | `boolean`           | No       | `true`     | Ignore query params        |
| `onClick`           | `MouseEventHandler` | No       | —          | Custom click handler       |
| `onMouseOver`       | `MouseEventHandler` | No       | —          | Mouse over handler         |
| `target`            | `string`            | No       | —          | HTML target attribute      |
| `children`          | `ReactNode`         | No       | —          | Link content               |

> **Note**: `ConnectedLink` accepts all props from `BaseLink`, except `router`, `route`, and `previousRoute` — they are automatically obtained from context.

### Difference from Link and BaseLink

| Aspect             | ConnectedLink              | Link                       | BaseLink            |
| ------------------ | -------------------------- | -------------------------- | ------------------- |
| `router`           | From context (`useRouter`) | From context (`useRouter`) | Required explicitly |
| `route`            | From context (`useRoute`)  | Not passed                 | Optional            |
| `routeOptions`     | Not supported              | Not supported              | Supported           |
| Route subscription | Yes                        | No                         | No                  |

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

| Provider         | Required | Description                                                     |
| ---------------- | -------- | --------------------------------------------------------------- |
| `RouterProvider` | Yes      | For getting `router` via `useRouter` and `route` via `useRoute` |

### Used Hooks

- `useRouter` — getting router instance from context
- `useRoute` — getting current route state from context

### Internal Components

- `BaseLink` — used for rendering

## 9. Events

| Event         | Signature                              | Description |
| ------------- | -------------------------------------- | ----------- |
| `onClick`     | `MouseEventHandler<HTMLAnchorElement>` | Link click  |
| `onMouseOver` | `MouseEventHandler<HTMLAnchorElement>` | Mouse hover |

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
