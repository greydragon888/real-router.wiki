# Link

## 1. Overview

- **Name**: `Link`
- **Purpose**: High-level navigation link component that automatically gets router from context
- **When to use**: For creating navigation links in components inside `RouterProvider`

## 2. Import and Basic Usage

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { Link } from "@real-router/react";
// or
import { Link } from "@real-router/preact";
// or
import { Link } from "@real-router/solid";
// or
import { Link } from "@real-router/vue";
// or
import { Link } from "@real-router/svelte";

// Angular (directive, not component)
import { RealLink } from "@real-router/angular";
// Used as: <a realLink routeName="home">Home</a>
```

```tsx
function Navigation() {
  return (
    <nav>
      <Link routeName="home">Home</Link>
      <Link routeName="users">Users</Link>
      <Link routeName="users.profile" routeParams={{ id: "123" }}>
        Profile
      </Link>
    </nav>
  );
}
```

## 3. Props

| Prop                | Type                | Required | Default    | Description                                   |
| ------------------- | ------------------- | -------- | ---------- | --------------------------------------------- |
| `routeName`         | `string`            | Yes      | —          | Target route name                             |
| `routeParams`       | `Params`            | No       | `undefined`| Route parameters. Omitted → `undefined`, so a no-params `<Link>` shares one active-state router subscription with the links asking the same question |
| `routeSearch`       | `SearchParams`      | No       | `undefined`| Query parameters of the target — the `?name` channel, parallel to `routeParams`. Feeds the `href`'s query string and, with `ignoreQueryParams={false}`, the active-state check |
| `to`                | `NavigationTarget`  | No       | `undefined`| Descriptor form — `{ name, params?, search? }` in one prop. **Mutually exclusive** with `routeName` / `routeParams` / `routeSearch` |
| `routeOptions`      | `NavigationOptions` | No       | `{}`       | Navigation options (e.g. `{ replace: true }`) |
| `className`         | `string`            | No       | —          | CSS class. **Solid / Vue / Svelte** spell it `class` (matches the framework's JSX/template attribute), **React / Preact** keep `className`. The active-state class merging works the same on every adapter |
| `activeClassName`   | `string`            | No       | `"active"` | CSS class for active state                    |
| `activeStrict`      | `boolean`           | No       | `false`    | Strict activity check                         |
| `ignoreQueryParams` | `boolean`           | No       | `true`     | Ignore query params                           |
| `hash`              | `string`            | No       | `undefined`| URL fragment (decoded, no leading `#`). Tri-state: `undefined` preserves current hash, `""` clears, value sets. Active class is hash-aware when set. |
| `onClick`           | `MouseEventHandler` | No       | —          | Custom click handler                          |
| `onMouseOver`       | `MouseEventHandler` | No       | —          | Mouse over handler                            |
| `target`            | `string`            | No       | —          | HTML `target` attribute. Rendered on the `<a>`, and consulted before intercepting: see [Which clicks the router takes](#which-clicks-the-router-takes) |
| `style`             | `CSSProperties`     | No       | —          | Inline styles |
| `children`          | `ReactNode`         | No       | —          | Link content                                  |

### Two ways to name the target

The target is spelled either as **channel props** or as a **descriptor**, never both:

```tsx
// Channel props — three separate props
<Link routeName="catalog" routeParams={{ id: "7" }} routeSearch={{ tab: "specs" }} />

// Descriptor — one prop carrying the same triple
<Link to={{ name: "catalog", params: { id: "7" }, search: { tab: "specs" } }} />
```

The TypeScript union rejects mixing them at compile time. If both slip through anyway (plain JS, an object spread), `to` **wins**, the channel props are ignored, and a `console.warn` says so. `routeOptions` and `hash` are separate props under **both** forms — they are not part of the descriptor.

> **Note**: `Link` gets `router` automatically from `RouterProvider` context. All navigation props including `routeOptions` are supported directly.

## 4. Children

- **Type**: `ReactNode`
- **Description**: Link content — text, icons, components

```tsx
<Link routeName="dashboard">
  <DashboardIcon />
  <span>Dashboard</span>
</Link>
```

## 5. Rendering

### What It Renders

- **HTML element**: `<a>`
- **Attributes**: `href`, `className`, `onClick`, and every other attribute or handler that the link is given: `title`, `aria-*`, `data-*`, `onFocus`

```html
<a href="/users/123" class="nav-link active"> User Profile </a>
```

## 6. Styling

### CSS Classes

| Class             | Condition       | Description           |
| ----------------- | --------------- | --------------------- |
| `className`       | Always          | Base CSS class        |
| `activeClassName` | Route is active | Default is `"active"` |

### Examples

```tsx
<Link routeName="home" className="nav-link" activeClassName="nav-link--current">
  Home
</Link>
```

```css
.nav-link {
  color: #666;
  text-decoration: none;
}

.nav-link--current {
  color: #000;
  font-weight: bold;
}
```

## 7. Accessibility

- **Semantics**: Native `<a>` element with correct `href`
- **Keyboard**: Tab for focus, Enter for navigation
- **Screen readers**: Read as standard link

## 8. Dependencies and Context

### Required Providers

| Provider         | Required | Description                        |
| ---------------- | -------- | ---------------------------------- |
| `RouterProvider` | Yes      | For getting router via `useRouter` |

### Used Hooks

- `useRouter` — getting router instance from context

## 9. Events

| Event         | Signature                              | Description |
| ------------- | -------------------------------------- | ----------- |
| `onClick`     | `MouseEventHandler<HTMLAnchorElement>` | Link click  |
| `onMouseOver` | `MouseEventHandler<HTMLAnchorElement>` | Mouse hover |

## 10. Behavior

### Main Scenarios

- Renders `<a>` element with correct `href`
- Does not have `active` class if route is inactive
- Adds `active` class if route is active
- Works with router's default route

### Edge Cases

- Works correctly when router not started (href is generated)
- Works with `defaultRoute` router option
- Has no `href`, and so takes no focus, when its URL cannot be built. A `console.error` names the cause:
  - `[real-router] Route "user" is not defined. The element will render without an href attribute.` — the router has no route of that name
  - `[real-router] The href of route "user" could not be built. The element will render without an href attribute.`, followed by the error — a missing path param, a query param given in `routeParams` instead of `routeSearch`, an `encodeParams` or a `forwardTo` callback that throws, among others

### Guarantees

- Automatic router retrieval from context
- Memoized rendering — only re-renders when active state or props change, the attributes and handlers of its `<a>` included. What counts as a change in React and Preact: [Memoized `<Link>`](./React-Integration#memoized-link)

## 11. Related Components

| Component/Hook   | Relationship            |
| ---------------- | ----------------------- |
| `useRouter`      | Used for getting router |
| `RouterProvider` | Required provider       |

## 11.1. See Also: Directive Alternatives

For applying navigation to any element without using `Link`, framework-specific directives are available:

- **Solid**: `use:link` directive
- **Vue**: `v-link` directive
- **Svelte**: `createLinkAction` factory
- **Angular**: `realLink` directive on `<a>` elements, `[realLinkActive]` for active class on any element

These provide low-level navigation control for custom elements. On an element other than `<a>` or `<button>`, the Solid, Vue and Svelte directives add `role="link"` and `tabindex="0"`, each unless the element already carries the attribute.

> **Angular note**: Angular uses the `realLink` directive on `<a>` elements instead of a `<Link>` component. Inputs: `routeName`, `routeParams`, `routeSearch`, `to`, `routeOptions`, `activeClassName`, `activeStrict`, `ignoreQueryParams`, `hash`. The separate `realLinkActive` directive is styling-only and deliberately takes neither `routeSearch` nor `hash`. The directive reads the `target` off your own `<a>` and applies the same rule as `<Link>` — see below.

## Which clicks the router takes

A link click is the router's only when the gesture, the markup and the handlers of the page all say so.

**The gesture.** A middle- or right-click, or a click with <kbd>Ctrl</kbd> / <kbd>Cmd</kbd> / <kbd>Shift</kbd> / <kbd>Alt</kbd> held, is a browser shortcut — open in a new tab, open in a new window, save the target. The router never intercepts those.

**The destination.** An anchor's `target` names the browsing context the URL should load into, and exactly three values name the current one:

| `target` | What happens |
| --- | --- |
| absent | SPA navigation |
| `""` | SPA navigation |
| `_self` | SPA navigation |
| `_blank` | handed to the browser — new tab |
| `_parent`, `_top`, `_unfencedTop` | handed to the browser — the named context |
| any other name (`myframe`, …) | handed to the browser — that named frame or window |

The router cannot open a tab or reach a parent frame, so anything it cannot honour it leaves alone. This is the same line React Router (`shouldProcessLinkClick`) and TanStack Router draw.

⚠ The split is by **spelling**, not by where the value ends up. `_parent` and `_top` fall back to the current context when the document has no ancestor, and `_SELF` matches `_self` case-insensitively — so on an ordinary top-level page those three reach the right destination by a **full page load** instead of an SPA transition. Resolving them properly would mean reproducing frame ancestry and keyword folding inside the router; both reference routers decline, and so do we.

```tsx
// Opens a real new tab — the router stays out of the way
<Link routeName="report" target="_blank">Report</Link>

// Breaks out of an iframe — the browser loads it into the top context
<Link routeName="home" target="_top">Home</Link>
```

⚠ The rule is **anchor-only**. `target` is anchor-specific HTML, so the `use:link` / `v-link` directive forms still navigate in-app on a `<button target="_blank">` or `<div target="_blank">` — the browser would do nothing with the attribute there, and deferring would leave the activation unhandled by anyone.

⚠ Svelte's `use:link` and Vue's `v-link` also apply the rule to <kbd>Enter</kbd>, because both carry a keydown handler of their own, for elements that the browser does not click on <kbd>Enter</kbd>, such as a `<div>`. It counts the key only when it is pressed on the element itself, so <kbd>Enter</kbd> in a field inside a card does not open the card. Solid's `use:link` registers a click listener only, so it has no keyboard path to gate. The `<Link>` components need none: the browser synthesises a click from <kbd>Enter</kbd> on an anchor, which goes through the same gate.

⚠ `download` is **not** consulted. `<Link download="report.pdf">` performs a route transition rather than a download; use a plain `<a download>` for that.

**The handlers.** A link opens its route after the click handlers of what is inside it and its own have run. One that calls `preventDefault()` keeps the route closed, so a button inside a link can do something of its own:

```tsx
<Link routeName="product" routeParams={{ id: product.id }}>
  {product.title}
  <button
    onClick={(event) => {
      event.preventDefault();
      addToCart(product.id);
    }}
  >
    Add to cart
  </button>
</Link>
```

- `stopPropagation()` is not enough inside a `<Link>`: the link does not hear the click, and the browser follows the `href` by a full page load.
- Of two links that open in this tab, one inside the other, only the inner one opens its route.
- A handler of the link itself can close the menu that the link is in: the route opens all the same.
- A library that calls `preventDefault()` on the click before the link hears it keeps the route closed too, as Bootstrap does for `data-bs-dismiss` on a link. Close the panel from the link's own `onClick` instead.

⚠ Angular's `realLink` opens its route before its own `(click)` handlers run, and does not consult `preventDefault()`: Angular calls it by itself when a `(click)` handler returns `false`, as `(click)="open = false"` does, and on a click that it replays after hydrating a block. A button inside such a link calls both `$event.preventDefault()`, for the browser, and `$event.stopPropagation()`, for the directive.

## 12. Usage Examples

### Basic Example

```tsx
import { Link } from "@real-router/react";

function Navigation() {
  return (
    <nav>
      <Link routeName="home">Home</Link>
      <Link routeName="about">About</Link>
      <Link routeName="contact">Contact</Link>
    </nav>
  );
}
```

### With Route Parameters

```tsx
function UsersList({ users }: { users: { id: string; name: string }[] }) {
  return (
    <ul>
      {users.map((user) => (
        <li key={user.id}>
          <Link routeName="users.profile" routeParams={{ id: user.id }}>
            {user.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
```

### Custom Active State Styling

```tsx
function MainNav() {
  return (
    <nav className="main-nav">
      <Link
        routeName="dashboard"
        className="main-nav__link"
        activeClassName="main-nav__link--active"
      >
        Dashboard
      </Link>
      <Link
        routeName="settings"
        className="main-nav__link"
        activeClassName="main-nav__link--active"
      >
        Settings
      </Link>
    </nav>
  );
}
```

### Strict Activity Check

```tsx
function SectionNav() {
  return (
    <nav>
      {/* Active for /users, /users/list, /users/123 */}
      <Link routeName="users" activeStrict={false}>
        All Users
      </Link>

      {/* Active ONLY for /users */}
      <Link routeName="users" activeStrict={true}>
        Users Index
      </Link>
    </nav>
  );
}
```

### With Event Handling

```tsx
function TrackedLink({ routeName, children }: { routeName: string; children: ReactNode }) {
  return (
    <Link
      routeName={routeName}
      onClick={() => {
        analytics.track("link_clicked", { route: routeName });
      }}
    >
      {children}
    </Link>
  );
}
```

> **Tip**: To handle navigation results (success/error), call `router.navigate()` directly instead of using Link. The `navigate()` method returns a `Promise<State>`.

### Anti-patterns

```tsx
// Don't use Link outside RouterProvider
function Bad() {
  return <Link routeName="home">Home</Link>; // Error!
}

// Wrap in RouterProvider
function Good() {
  return (
    <RouterProvider router={router}>
      <Link routeName="home">Home</Link>
    </RouterProvider>
  );
}
```

```tsx
// Don't use for external URLs
function Bad() {
  return <Link routeName="https://google.com">Google</Link>;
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

```tsx
// Don't pass router — Link reads it from RouterProvider; `router` is not a Link prop
function Bad() {
  const myRouter = useRouter();
  return (
    // @ts-expect-error — `router` is not a Link prop
    <Link router={myRouter} routeName="home">
      Home
    </Link>
  );
}

// Link gets router automatically
function Good() {
  return <Link routeName="home">Home</Link>;
}
```

```tsx
// routeOptions supported directly on Link
function ReplaceNavigation() {
  return (
    <Link routeName="checkout" routeOptions={{ replace: true }}>
      Checkout
    </Link>
  );
}
```

### Hash Fragment Navigation

The `hash` prop is hash-aware in every adapter — only the matching variant lights up with the default `activeClassName="active"`. Tri-state semantics: `undefined` (default) preserves the current hash on click, `""` clears, a value sets. Click handler routes through `navigateWithHash`, which bypasses `SAME_STATES` when the link points at the page the router shows and asks for another fragment — see [Hash](Hash#navigatewithhash-helper).

**React / Preact:**

```tsx
<nav>
  <Link routeName="settings" hash="profile">Profile</Link>
  <Link routeName="settings" hash="account">Account</Link>
  <Link routeName="settings" hash="billing">Billing</Link>
</nav>
```

**Solid:**

```tsx
<Link routeName="settings" hash="profile">Profile</Link>
<Link routeName="settings" hash="account">Account</Link>
```

Setting `hash` forces the slow path (the fast-path `routeSelector` is hash-agnostic).

**Vue:**

```vue
<template>
  <Link routeName="settings" hash="profile">Profile</Link>
  <Link routeName="settings" hash="account">Account</Link>
</template>
```

**Svelte:**

```svelte
<Link routeName="settings" hash="profile">Profile</Link>
<Link routeName="settings" hash="account">Account</Link>
```

**Angular:**

```html
<a realLink [routeName]="'settings'" [hash]="'profile'">Profile</a>
<a realLink [routeName]="'settings'" [hash]="'account'">Account</a>
```

For the full surface (encoding contract, F5 priming, hash-aware sources, hash-plugin limitation) see [Hash](Hash). Live demo: [`examples/web/react/hash-examples/link-hash/`](https://github.com/greydragon888/real-router/tree/master/examples/web/react/hash-examples/link-hash).
