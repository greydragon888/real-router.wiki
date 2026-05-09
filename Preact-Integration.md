# Preact Integration

`@real-router/preact` — Preact adapter for Real-Router. Mirrors the React API — same hooks, same components, no legacy/modern split.

```bash
npm install @real-router/preact @real-router/core @real-router/browser-plugin
```

**Peer dependency:** `preact` >= 10.0.0

---

## Quick Start

```tsx
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import {
  RouterProvider,
  RouteView,
  Link,
  useRouteNode,
} from "@real-router/preact";

const router = createRouter([
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [
      { name: "list", path: "/list" },
      { name: "profile", path: "/:id" },
    ],
  },
]);

router.usePlugin(browserPluginFactory());
router.start();

function App() {
  return (
    <RouterProvider router={router}>
      <nav>
        <Link routeName="home">Home</Link>
        <Link routeName="users">Users</Link>
      </nav>
      <RouteView nodeName="">
        <RouteView.Match segment="home">
          <HomePage />
        </RouteView.Match>
        <RouteView.Match segment="users">
          <UsersLayout />
        </RouteView.Match>
        <RouteView.NotFound>
          <NotFoundPage />
        </RouteView.NotFound>
      </RouteView>
    </RouterProvider>
  );
}

function UsersLayout() {
  const { route } = useRouteNode("users");
  if (!route) return null;
  return <div>Active: {route.name}</div>;
}
```

---

## Key Differences from React

The Preact adapter mirrors the React API closely. Most React code works without changes. The differences are internal implementation details.

### 1. `useSyncExternalStore` Polyfill

React 18+ ships `useSyncExternalStore` natively. Preact has no native equivalent. The Preact adapter ships a custom polyfill built on `useState` + `useEffect`:

```typescript
// Internal — not exported
function useSyncExternalStore<T>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => T,
): T {
  const [state, setState] = useState(getSnapshot);
  useEffect(() => {
    setState(getSnapshot());
    return subscribe(() => setState(getSnapshot()));
  }, [subscribe, getSnapshot]);
  return state;
}
```

**Impact:** Behavior is equivalent for router use cases, but does not support concurrent rendering (Preact has no Concurrent Mode).

### 2. `Context.Provider` Syntax

Preact uses the standard `<Context.Provider value={...}>` syntax. React 19 introduced a shorthand `<Context value={...}>`. The Preact adapter uses the explicit `.Provider` form for compatibility:

```tsx
// React 19 shorthand (not available in Preact)
<RouteContext value={routeState}>...</RouteContext>

// Preact — explicit Provider
<RouteContext.Provider value={routeState}>...</RouteContext.Provider>
```

This is an internal implementation detail — the public API is identical.

### 3. `memo()`, `toChildArray`, `Suspense`

React utilities come from their respective packages:

| Utility              | React   | Preact                  |
| -------------------- | ------- | ----------------------- |
| `memo(Component)`    | `react` | `preact/compat`         |
| `Children.toArray()` | `react` | `toChildArray` (preact) |
| `Suspense`, `lazy`   | `react` | `preact/compat`         |

All are used internally. No impact on public API usage.

### 4. No `keepAlive`

Preact has no equivalent of React 19's `<Activity>` API. `RouteView.Match` does not accept a `keepAlive` prop — components unmount completely when navigating away:

```tsx
// React — keepAlive preserves component state
<RouteView.Match segment="users" keepAlive>
  <UsersPage /> {/* State preserved when navigating away */}
</RouteView.Match>

// Preact — no keepAlive, component always unmounts
<RouteView.Match segment="users">
  <UsersPage /> {/* State lost when navigating away */}
</RouteView.Match>
```

### 5. Experimental `fallback` / Suspense

React's `Suspense` and `lazy` are stable. Preact's equivalents from `preact/compat` are experimental — test thoroughly before shipping to production. See [Lazy Loading with Suspense](#lazy-loading-with-suspense-experimental) below.

### 6. Two Entry Points (main + `/ssr`)

React ships up to five entry points (main / `/ssr` / `/legacy` / `/legacy/ssr` / `/ink`). Preact ships two — `@real-router/preact` for the client API and `@real-router/preact/ssr` for SSR-feature components/hooks. Same single Preact 10+ runtime under the hood.

```tsx
// Client API
import { RouteView, useRoute, Link } from "@real-router/preact";

// SSR-feature surface (defer() consumers, ClientOnly/ServerOnly boundaries)
import {
  ClientOnly,
  ServerOnly,
  Await,
  Streamed,
  useDeferred,
} from "@real-router/preact/ssr";
```

Preact's `<Await>` implements React 19's `use(promise)` semantics via thenable-throwing + `.status`/`.value`/`.reason` tagging on the deferred promise (Preact has no native `use(promise)` hook). The wire format (`__rrDefer__("key", json)` settle scripts) is identical to the other adapters — see [Streaming SSR](./Streaming-SSR) and [@real-router/ssr-data-plugin](./ssr-data-plugin).

---

## `useSyncExternalStore` — Internal Polyfill

The polyfill (`src/useSyncExternalStore.ts`) is the primitive used by all reactive hooks. It converts the standard `useSyncExternalStore` contract into `useState` + `useEffect` subscriptions, making the `@real-router/sources` subscription layer work with Preact.

**Note:** Unlike React's native `useSyncExternalStore`, this polyfill fires subscriptions asynchronously via `useEffect`. Navigation-triggered re-renders are deferred one microtask. This is expected behavior for Preact.

---

## RouteView: Same Pattern as React

The Preact `RouteView` is functionally identical to the React version (minus `keepAlive`). Child identification uses the same `child.type === Match` check via `toChildArray` from Preact:

```tsx
// Same API in React and Preact (except no keepAlive in Preact)
<RouteView nodeName="">
  <RouteView.Match segment="users">
    <UsersPage />
  </RouteView.Match>
  <RouteView.NotFound>
    <NotFoundPage />
  </RouteView.NotFound>
</RouteView>
```

---

## Build: tsdown

Same as the Vue adapter — tsdown with `createIsomorphicConfig()`. Single entry, dual ESM/CJS output:

```
dist/
├── esm/
│   ├── index.mjs
│   └── index.d.mts
└── cjs/
    ├── index.js
    └── index.d.ts
```

---

## Complete API Reference

### Provider

| Export                               | Description                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| [`RouterProvider`](./RouterProvider) | Root provider — pass `router` prop. Supports `announceNavigation`, `scrollRestoration`, `viewTransitions`. |

`RouterProvider` accepts an optional `announceNavigation` boolean prop. When `true`, a visually hidden `aria-live="assertive"` region announces each route change and focus moves to the first `<h1>` on the new page. See [Accessibility](./Accessibility) for full details.

```tsx
<RouterProvider router={router} announceNavigation>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `scrollRestoration` prop. When set to an options object, scroll position is captured on navigation and restored on back/forward. See [Scroll Restoration](./Scroll-Restoration).

```tsx
<RouterProvider router={router} scrollRestoration={{ mode: "restore" }}>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `viewTransitions` boolean prop. When `true`, the browser's [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transitions_API) is wired into the router pipeline. URL and UI stay in lock-step (router awaits the leave snapshot). No-op on SSR and browsers without `document.startViewTransition`. See [View Transitions](./View-Transitions).

```tsx
<RouterProvider router={router} viewTransitions>
  <App />
</RouterProvider>
```

### Hooks

| Export                                           | Returns                                   | Description                                                                       |
| ------------------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------- |
| [`useRouter()`](./useRouter)                     | `Router`                                  | Router instance (stable)                                                          |
| [`useNavigator()`](./useNavigator)               | `Navigator`                               | Navigator for `navigate()`, `getState()` (stable)                                 |
| [`useRoute()`](./useRoute)                       | `{ navigator, route, previousRoute }`     | Current route + previousRoute (reactive)                                          |
| [`useRouteNode(name)`](./useRouteNode)           | `{ navigator, route, previousRoute }`     | Route state filtered by node (reactive)                                           |
| [`useRouteUtils()`](./useRouteUtils)             | `RouteUtils`                              | Route tree utilities (stable)                                                     |
| [`useRouterTransition()`](./useRouterTransition) | `{ isTransitioning, toRoute, fromRoute }` | Transition state (reactive)                                                       |
| [`useRouteExit(handler, opts?)`](./useRouteExit)   | `void`                                    | Wrap `subscribeLeave` with abort + same-route guards; handler can return `Promise` |
| [`useRouteEnter(handler, opts?)`](./useRouteEnter) | `void`                                    | Fire on nav-driven mount with `{ route, previousRoute }`; skip-initial built in   |

### Components

| Export                     | Description                                 |
| -------------------------- | ------------------------------------------- |
| [`Link`](./Link)           | Navigation link with active state detection |
| [`RouteView`](./RouteView) | Declarative route matching (no `keepAlive`) |

### Contexts

| Export             | Description                                              |
| ------------------ | -------------------------------------------------------- |
| `RouterContext`    | Raw `Router` — for advanced use                          |
| `NavigatorContext` | `Navigator` — for advanced use                           |
| `RouteContext`     | `{ navigator, route, previousRoute }` — for advanced use |

### Types

| Export                     | Description                             |
| -------------------------- | --------------------------------------- |
| `RouteState`               | `{ route, previousRoute }`              |
| `LinkProps`                | Props for `<Link>`                      |
| `RouteViewProps`           | Props for `<RouteView>`                 |
| `MatchProps`               | Props for `<RouteView.Match>`           |
| `Navigator`                | Re-exported from `@real-router/core`    |
| `RouterTransitionSnapshot` | Re-exported from `@real-router/sources` |

---

## Patterns

### Reading Route Parameters

```tsx
function UserProfile() {
  const { route } = useRouteNode("users.profile");
  return <h1>User: {route?.params.id}</h1>;
}
```

### Conditional Rendering

```tsx
function ProtectedRoute() {
  const { route } = useRoute();
  // route is non-nullable — useRoute() throws if there is no active state
  // (router unstarted/stopped/disposed). No defensive `if (!route)` needed.
  return <div>Page: {route.name}</div>;
}
```

### Navigation

```tsx
function BackButton() {
  const navigator = useNavigator();
  return <button onClick={() => navigator.navigate("home")}>Back</button>;
}
```

### Transition Progress Bar

```tsx
function GlobalProgress() {
  const { isTransitioning } = useRouterTransition();
  if (!isTransitioning) return null;
  return <div class="progress-bar" />;
}
```

### Watching Route Changes

```tsx
import { useEffect } from "preact/hooks";
import { useRouteNode } from "@real-router/preact";

function UsersPage() {
  const { route } = useRouteNode("users");

  useEffect(() => {
    if (route) {
      document.title = `Users — ${route.params.id ?? "list"}`;
    }
  }, [route]);

  return <div>{route?.name}</div>;
}
```

### Subscribing to Confirmed Departures

`subscribeLeave` fires only after a navigation is confirmed — after all `canDeactivate` guards approve. Use it for side effects that should run on departure, not on every navigation attempt.

```tsx
import { useEffect } from "preact/hooks";
import { useNavigator } from "@real-router/preact";

function Settings() {
  const navigator = useNavigator();

  useEffect(
    () =>
      navigator.subscribeLeave(({ route }) => {
        if (route.name === "settings") {
          const draft = document.querySelector<HTMLInputElement>("#display-name")?.value;
          if (draft) localStorage.setItem("settings:draft", draft);
        }
      }),
    [navigator],
  );

  return <div>{/* settings form */}</div>;
}
```

The `useEffect` returns the unsubscribe function directly — Preact calls it on unmount. The deps array contains only `[navigator]` because the navigator reference is stable.

**Key difference from `subscribe`:** `subscribe` fires on every successful navigation (including navigations that don't involve this route). `subscribeLeave` fires only when the current route is the one being left, and only after guards confirm the departure.

### Nested RouteView

```tsx
function App() {
  return (
    <RouterProvider router={router}>
      <RouteView nodeName="">
        <RouteView.Match segment="users">
          <UsersLayout />
        </RouteView.Match>
      </RouteView>
    </RouterProvider>
  );
}

function UsersLayout() {
  return (
    <>
      <h1>Users</h1>
      <RouteView nodeName="users">
        <RouteView.Match segment="list">
          <UsersList />
        </RouteView.Match>
        <RouteView.Match segment="profile">
          <UserProfile />
        </RouteView.Match>
      </RouteView>
    </>
  );
}
```

---

## Lazy Loading with Suspense (Experimental)

Preact's `lazy` and `Suspense` come from `preact/compat`. Support is experimental — test thoroughly before shipping to production:

```tsx
import { lazy } from "preact/compat";
import { RouteView } from "@real-router/preact";

const LazyDashboard = lazy(() => import("./Dashboard"));

<RouteView nodeName="">
  <RouteView.Match segment="dashboard" fallback={<Spinner />}>
    <LazyDashboard />
  </RouteView.Match>
</RouteView>;
```

The `fallback` prop on `Match` displays while the lazy component loads. Combine with explicit `<Suspense>` from `preact/compat` for more control:

```tsx
import { Suspense } from "preact/compat";

<Suspense fallback={<Spinner />}>
  <LazyDashboard />
</Suspense>;
```

> **Warning:** Preact's lazy loading support is experimental. If you encounter issues, file a bug against `preact` or use dynamic imports with manual loading state instead.

---

## RouterErrorBoundary

Declarative error handling for navigation errors. Shows a fallback alongside children when a navigation error occurs (guard rejections, route not found, and other transition errors).

```tsx
import { RouterErrorBoundary, Link } from "@real-router/preact";

function Navigation() {
  return (
    <RouterErrorBoundary
      fallback={(error, resetError) => (
        <div class="error-toast">
          {error.code} <button onClick={resetError}>×</button>
        </div>
      )}
    >
      <nav>
        <Link routeName="home">Home</Link>
        <Link routeName="admin">Admin (guarded)</Link>
      </nav>
    </RouterErrorBoundary>
  );
}
```

The fallback renders **alongside** children — links remain interactive while the error is showing. The error clears automatically on the next successful navigation.

Use `onError` for logging or analytics without affecting the UI:

```tsx
<RouterErrorBoundary
  fallback={(error, resetError) => (
    <div class="toast">
      {error.code} <button onClick={resetError}>Dismiss</button>
    </div>
  )}
  onError={(error, toRoute, fromRoute) => {
    analytics.track("navigation_error", { code: error.code });
  }}
>
  <AppNavigation />
</RouterErrorBoundary>
```

See [RouterErrorBoundary](./RouterErrorBoundary) for full API reference.

---

## See Also

- [RouterProvider](./RouterProvider) · [Link](./Link) · [RouteView](./RouteView)
- [useRouter](./useRouter) · [useRoute](./useRoute) · [useRouteNode](./useRouteNode) · [useNavigator](./useNavigator) · [useRouteUtils](./useRouteUtils) · [useRouterTransition](./useRouterTransition)
- [@real-router/sources](./sources-package) — subscription layer used internally
- [Building a Framework Adapter](./sources-adapter-guide) — how adapters work
