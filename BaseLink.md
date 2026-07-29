# BaseLink (Removed)

> **Deprecated**: `BaseLink` was removed. Use `Link` directly — it supports all props including `routeOptions`. See [Link](./Link).

## 1. Overview

- **Name**: `BaseLink`
- **Status**: **Removed** — all functionality merged into `Link`
- **Migration**: Replace `BaseLink` with `Link` inside `RouterProvider`. The `routeOptions` prop is now supported directly on `Link`.

## 2. Import and Basic Usage

```tsx
import { BaseLink, useRouter } from "@real-router/react";

function Navigation() {
  const router = useRouter();

  return (
    <nav>
      <BaseLink router={router} routeName="home">
        Home
      </BaseLink>
      <BaseLink router={router} routeName="users" activeClassName="current">
        Users
      </BaseLink>
    </nav>
  );
}
```

## 3. Props

| Prop                | Type            | Required | Default    | Description                                |
| ------------------- | --------------- | -------- | ---------- | ------------------------------------------ |
| `router`            | `Router`        | Yes      | —          | Router instance                            |
| `routeName`         | `string`        | Yes      | —          | Target route name                          |
| `routeParams`       | `Params`        | No       | `undefined`| Route parameters (omitted → `undefined`; shares one active-route source with `useIsActiveRoute(name)`, #776) |
| `routeOptions`      | `object`        | No       | `{}`       | Navigation options (`reload`, `replace`)   |
| `className`         | `string`        | No       | —          | CSS class                                  |
| `activeClassName`   | `string`        | No       | `"active"` | CSS class for active state                 |
| `activeStrict`      | `boolean`       | No       | `false`    | Strict activity check                      |
| `ignoreQueryParams` | `boolean`       | No       | `true`     | Ignore query params when checking activity |
| `onClick`           | `(evt) => void` | No       | —          | Custom click handler                       |
| `target`            | `string`        | No       | —          | HTML target attribute                      |
| `children`          | `ReactNode`     | No       | —          | Link content                               |

### Props Details

#### routeName

Target route name from router configuration.

```tsx
<BaseLink router={router} routeName="users.profile">
  Profile
</BaseLink>
```

#### routeParams

Parameters for URL building. Must match parameters in route definition.

```tsx
<BaseLink router={router} routeName="users.profile" routeParams={{ id: "123" }}>
  User 123
</BaseLink>
```

#### routeOptions

Router navigation options.

```tsx
<BaseLink
  router={router}
  routeName="checkout"
  routeOptions={{ replace: true }}  // Replaces current history entry
>
  Checkout
</BaseLink>

<BaseLink
  router={router}
  routeName="dashboard"
  routeOptions={{ reload: true }}  // Forces reload
>
  Dashboard
</BaseLink>
```

#### activeClassName and activeStrict

Managing CSS class for active state.

```tsx
// Non-strict check (default): "users" active for "users", "users.list", "users.profile"
<BaseLink
  router={router}
  routeName="users"
  activeClassName="nav-active"
  activeStrict={false}
>
  Users
</BaseLink>

// Strict check: "users" active only for "users"
<BaseLink
  router={router}
  routeName="users"
  activeClassName="nav-active"
  activeStrict={true}
>
  Users
</BaseLink>
```

#### ignoreQueryParams

Managing query parameter check when determining activity.

```tsx
// Ignores query params (default): active for /users?page=1
<BaseLink
  router={router}
  routeName="users"
  routeParams={{ id: "123" }}
  ignoreQueryParams={true}
>
  User
</BaseLink>

// Checks query params: requires exact match
<BaseLink
  router={router}
  routeName="users"
  routeParams={{ id: "123", sort: "name" }}
  ignoreQueryParams={false}
>
  User
</BaseLink>
```

#### onClick

Custom click handler. Called before navigation.

```tsx
<BaseLink
  router={router}
  routeName="logout"
  onClick={(evt) => {
    // Can cancel navigation
    if (!confirm("Are you sure?")) {
      evt.preventDefault();
    }
  }}
>
  Logout
</BaseLink>
```

## 4. Children

- **Type**: `ReactNode`
- **Description**: Link content — text, icons, other components

```tsx
<BaseLink router={router} routeName="home">
  <Icon name="home" />
  <span>Home</span>
</BaseLink>
```

## 5. Rendering

### What It Renders

- **HTML element**: `<a>`
- **Attributes**: `href`, `className`, `onClick`, `data-route`, `data-active`, plus all passed props

```html
<a
  href="/users/123"
  class="nav-link active"
  data-route="users.profile"
  data-active="true"
>
  User Profile
</a>
```

### Data Attributes

| Attribute     | Value        | Description                      |
| ------------- | ------------ | -------------------------------- |
| `data-route`  | `routeName`  | Route name for event delegation  |
| `data-active` | `true/false` | Activity state for CSS selectors |

### Conditional Rendering

Component always renders an `<a>` element.

## 6. Styling

### CSS Classes

| Class             | Condition            | Description          |
| ----------------- | -------------------- | -------------------- |
| `className`       | Always               | Base CSS class       |
| `activeClassName` | When route is active | Added to `className` |

### Styling Examples

```tsx
// Basic styling
<BaseLink
  router={router}
  routeName="home"
  className="nav-link"
  activeClassName="nav-link--active"
>
  Home
</BaseLink>
```

```css
/* CSS */
.nav-link {
  color: gray;
}
.nav-link--active {
  color: blue;
  font-weight: bold;
}

/* Or using data attributes */
a[data-active="true"] {
  color: blue;
}
```

## 7. Accessibility

- **Semantics**: Renders native `<a>` element with correct `href`
- **Keyboard navigation**: Natively supported (Tab, Enter)
- **Screen readers**: Correctly read as link

## 8. Dependencies and Context

### Required Providers

| Provider         | Required | Description                        |
| ---------------- | -------- | ---------------------------------- |
| `RouterProvider` | Yes      | For active route detection to work |

### Used Hooks

- `useIsActiveRoute` — route activity check (internal hook, backed by cached `createActiveRouteSource`)
- `useMemo`, `useCallback` — render optimization

Params stabilization is handled inside `@real-router/sources` (`canonicalJson` cache key in `createActiveRouteSource`) — inline `routeParams` literals don't defeat the cache.

## 9. Events

| Event     | Signature                                      | Description |
| --------- | ---------------------------------------------- | ----------- |
| `onClick` | `(evt: MouseEvent<HTMLAnchorElement>) => void` | Link click  |

### Click Handling Logic

1. `onClick` is called (if provided)
2. If `evt.defaultPrevented` — navigation is cancelled
3. `shouldNavigate()` is checked (left button, no modifiers)
4. If `target="_blank"` — navigation is not intercepted
5. `router.navigate()` is called

## 10. Behavior

### Main Scenarios

- Renders `<a>` with correct `href` based on `routeName` and `routeParams`
- Adds `activeClassName` when route is active
- Calls `onClick` on click
- Navigates on left click without modifiers

### Edge Cases

- Does not navigate on right/middle mouse button
- Does not navigate on click with Ctrl/Cmd/Shift/Alt
- Does not navigate if `onClick` called `preventDefault()`
- Does not navigate if `target="_blank"`
- Uses `buildUrl` (if available) or `buildPath` for URL building
- Updates `href` when `routeName` or `routeParams` change

### Guarantees

- Memoization via `React.memo` with custom comparator
- Active-route cache in `@real-router/sources` is key-order-insensitive (canonical params hashing) — inline `routeParams` objects don't create duplicate subscriptions
- Correct `activeClassName` operation with query parameters

## 11. Related Components

| Component/Hook     | Relationship                                          |
| ------------------ | ----------------------------------------------------- |
| `Link`             | Wrapper over BaseLink with automatic router retrieval |
| `useIsActiveRoute` | Used for activity check (internal hook)               |
| `useRouter`        | For getting router instance                           |

## 12. Usage Examples

### Basic Example

```tsx
import { BaseLink, useRouter } from "@real-router/react";

function NavLink({ to, children }) {
  const router = useRouter();

  return (
    <BaseLink router={router} routeName={to}>
      {children}
    </BaseLink>
  );
}
```

### Navigation with Parameters

```tsx
function UserLink({ userId, userName }) {
  const router = useRouter();

  return (
    <BaseLink
      router={router}
      routeName="users.profile"
      routeParams={{ id: userId }}
      activeClassName="highlighted"
    >
      {userName}
    </BaseLink>
  );
}
```

### Navigation Result Handling

For per-navigation result handling, use `router.navigate()` directly instead of BaseLink:

```tsx
function CheckoutButton() {
  const router = useRouter();
  const [isNavigating, setIsNavigating] = useState(false);

  const handleClick = async () => {
    setIsNavigating(true);
    try {
      await router.navigate("checkout");
      analytics.track("checkout_started");
    } catch (err) {
      toast.error(`Cannot proceed: ${err.message}`);
    } finally {
      setIsNavigating(false);
    }
  };

  return (
    <button onClick={handleClick} disabled={isNavigating}>
      {isNavigating ? "Loading..." : "Proceed to Checkout"}
    </button>
  );
}
```

### Confirmation Before Navigation

```tsx
function DeleteLink({ itemId }) {
  const router = useRouter();

  return (
    <BaseLink
      router={router}
      routeName="items.delete"
      routeParams={{ id: itemId }}
      onClick={(evt) => {
        if (!window.confirm("Delete this item?")) {
          evt.preventDefault();
        }
      }}
    >
      Delete
    </BaseLink>
  );
}
```

### Anti-patterns

```tsx
// Don't pass new routeParams object on every render
function Bad({ userId }) {
  const router = useRouter();
  return (
    <BaseLink
      router={router}
      routeName="users.profile"
      routeParams={{ id: userId }} // New object every time!
    >
      Profile
    </BaseLink>
  );
}

// Optional: memoize params for custom comparators / manual subscriptions.
// For BaseLink itself, canonical-args cache in sources handles this already.
function Good({ userId }) {
  const router = useRouter();
  const params = useMemo(() => ({ id: userId }), [userId]);

  return (
    <BaseLink router={router} routeName="users.profile" routeParams={params}>
      Profile
    </BaseLink>
  );
}
```

```tsx
// Don't forget RouterProvider
function Bad() {
  const router = createRouter(routes);
  return (
    <BaseLink router={router} routeName="home">
      Home
    </BaseLink>
  );
  // Active route detection inside will throw error!
}

// Wrap in RouterProvider
function Good() {
  return (
    <RouterProvider router={router}>
      <Navigation />
    </RouterProvider>
  );
}
```

```tsx
// Don't use for external links
function Bad() {
  return (
    <BaseLink router={router} routeName="https://google.com">
      Google
    </BaseLink>
  );
}

// Use regular <a> for external links
function Good() {
  return (
    <a href="https://google.com" target="_blank" rel="noopener">
      Google
    </a>
  );
}
```
