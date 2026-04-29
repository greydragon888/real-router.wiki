# Svelte Integration

`@real-router/svelte` — Svelte 5 adapter for Real-Router with compiler-driven Runes reactivity.

```bash
npm install @real-router/svelte @real-router/core @real-router/browser-plugin
```

**Peer dependency:** `svelte` >= 5.7.0

---

## Quick Start

```svelte
<!-- App.svelte -->
<script lang="ts">
  import { createRouter } from "@real-router/core";
  import { browserPluginFactory } from "@real-router/browser-plugin";
  import { RouterProvider, RouteView, Link } from "@real-router/svelte";
  import HomePage from "./HomePage.svelte";
  import UsersPage from "./UsersPage.svelte";
  import NotFoundPage from "./NotFoundPage.svelte";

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
</script>

<RouterProvider {router}>
  <nav>
    <Link routeName="home">Home</Link>
    <Link routeName="users">Users</Link>
  </nav>

  <RouteView nodeName="">
    {#snippet home()}
      <HomePage />
    {/snippet}
    {#snippet users()}
      <UsersPage />
    {/snippet}
    {#snippet notFound()}
      <NotFoundPage />
    {/snippet}
  </RouteView>
</RouterProvider>
```

```svelte
<!-- UsersPage.svelte -->
<script lang="ts">
  import { useRouteNode, RouteView } from "@real-router/svelte";

  const { route } = useRouteNode("users");
</script>

{#if route.current}
  <h1>Users — {route.current.name}</h1>
{/if}

<RouteView nodeName="users">
  {#snippet list()}
    <UsersList />
  {/snippet}
  {#snippet profile()}
    <UserProfile />
  {/snippet}
</RouteView>
```

---

## Key Differences from React / Preact / Vue / Solid

The Svelte adapter is designed around Svelte 5's **compiler-driven Runes** reactivity. Understanding these differences is essential.

### 1. Composables Return `{ current }` Getter Objects

In React/Preact, hooks return values directly. In Vue, reactive hooks return `ShallowRef<T>`. In Solid, `Accessor<T>`. In Svelte, reactive composables return objects with a `.current` getter — read it in a template or `$derived` to register a reactive dependency.

```typescript
// React / Preact -- route is non-nullable (issue #535)
const { route, previousRoute } = useRoute();
return <div>{route.name}</div>;

// Vue -- read .value; route.value is non-nullable
const { route } = useRoute();
console.log(route.value.name);

// Solid -- call the accessor; route is non-nullable
const routeState = useRoute();
return <div>{routeState().route.name}</div>;

// Svelte -- read .current in template or $derived; route.current is non-nullable
const { route } = useRoute();
// <p>{route.current.name}</p>
```

**Which composables are reactive?**

| Composable              | React / Preact             | Vue                    | Solid                  | Svelte                        |
| ----------------------- | -------------------------- | ---------------------- | ---------------------- | ----------------------------- |
| `useRouter()`           | `Router`                   | `Router`               | `Router`               | `Router` (stable)             |
| `useNavigator()`        | `Navigator`                | `Navigator`            | `Navigator`            | `Navigator` (stable)          |
| `useRoute()`            | `RouteContext`             | `{ Ref, Ref }`         | `Accessor<RouteState>` | `{ route: { current }, ... }` |
| `useRouteNode(name)`    | `RouteContext`             | `{ Ref, Ref }`         | `Accessor<RouteState>` | `{ route: { current }, ... }` |
| `useRouteUtils()`       | `RouteUtils`               | `RouteUtils`           | `RouteUtils`           | `RouteUtils` (stable)         |
| `useRouterTransition()` | `RouterTransitionSnapshot` | `ShallowRef<Snapshot>` | `Accessor<Snapshot>`   | `{ current: Snapshot }`       |

**Rule:** If it subscribes to changes → `{ current: T }` getter. If it's a stable reference → plain value.

### 2. Composables Must Be Called During Component Init

`getContext` (used internally by all composables) must be called synchronously during component initialization — in the `<script>` block, not inside `$effect`, event handlers, or async callbacks:

```svelte
<script>
  import { useRoute } from '@real-router/svelte';

  // CORRECT — during init
  const { route } = useRoute();

  // WRONG — inside $effect
  $effect(() => {
    const { route } = useRoute(); // throws!
  });
</script>
```

### 3. Three String-Key Contexts

Svelte uses `setContext`/`getContext` with string keys:

| Key                       | Value                                                           |
| ------------------------- | --------------------------------------------------------------- |
| `"real-router:router"`    | `Router` — stable, never reactive                               |
| `"real-router:navigator"` | `Navigator` — stable                                            |
| `"real-router:route"`     | `{ navigator, route: { current }, previousRoute: { current } }` |

### 4. No Memoization Primitives

React/Preact adapters use `memo()`, `useMemo()`, and `useCallback()`. None of these are needed in Svelte — the compiler generates fine-grained DOM updates. Only the affected DOM nodes update, not entire component trees. Params stabilization lives one level below in `@real-router/sources` (via `canonicalJson` in `createActiveRouteSource`), shared by all adapters.

### 5. No keepAlive

Svelte has no equivalent of React 19's `<Activity>` API or Vue's `<KeepAlive>`. RouteView renders only the active snippet — the previous component is destroyed on navigation.

### 6. RouteView Uses Snippets, Not Compound Components

React, Preact, Vue, and Solid use compound components (`<Match>`/`<NotFound>` markers). Svelte uses **named snippets** — the most idiomatic Svelte 5 approach:

```svelte
<!-- React / Preact / Vue / Solid -->
<RouteView nodeName="">
  <RouteView.Match segment="users"><UsersPage /></RouteView.Match>
  <RouteView.NotFound><NotFoundPage /></RouteView.NotFound>
</RouteView>

<!-- Svelte — named snippets -->
<RouteView nodeName="">
  {#snippet users()}<UsersPage />{/snippet}
  {#snippet notFound()}<NotFoundPage />{/snippet}
</RouteView>
```

Snippet name = segment name. `notFound` is reserved for the fallback.

---

## `createReactiveSource` — Subscription Primitive

Bridges `@real-router/sources` `RouterSource<T>` → reactive `{ current: T }` getter using `createSubscriber` from `svelte/reactivity`:

```typescript
// Internal implementation
function createReactiveSource<T>(source: RouterSource<T>): {
  readonly current: T;
} {
  const subscribe = createSubscriber((update) => {
    return source.subscribe(() => update());
  });

  return {
    get current(): T {
      subscribe(); // makes this getter reactive
      return source.getSnapshot();
    },
  };
}
```

Key properties:

- **Lazy subscription** — only subscribes when `.current` is read inside a reactive context (template, `$derived`, `$effect`)
- **Automatic cleanup** — `createSubscriber` handles unsubscription when all dependent effects are destroyed
- **No `$state` mutation** — reads directly from the source snapshot, avoiding unnecessary proxy overhead

This is the building block used internally by `useRoute`, `useRouteNode`, `useRouterTransition`, and `useIsActiveRoute`.

---

## Build: svelte-package

Unlike the React, Preact, and Vue adapters (which use tsdown) and Solid (which uses rollup), the Svelte adapter uses **`svelte-package`** (`@sveltejs/package`). This is the standard build tool for Svelte libraries.

Output: individual files (not a bundle) — `.svelte` components copied as-is, `.svelte.ts` compiled to `.svelte.js`, `.ts` transpiled to `.js`, plus `.d.ts` declarations. The consumer's bundler handles tree-shaking and final compilation.

```
dist/
├── index.js          # ESM barrel
├── index.d.ts
├── RouterProvider.svelte
├── components/
│   ├── Link.svelte
│   └── RouteView.svelte
└── composables/
    └── *.svelte.js   # Compiled from .svelte.ts
```

---

## Complete API Reference

### Provider

| Export                               | Description                        |
| ------------------------------------ | ---------------------------------- |
| [`RouterProvider`](./RouterProvider) | Root provider — pass `router` prop |

`RouterProvider` accepts an optional `announceNavigation` boolean prop. When `true`, a visually hidden `aria-live="assertive"` region announces each route change and focus moves to the first `<h1>` on the new page. See [Accessibility](./Accessibility) for full details.

```svelte
<RouterProvider {router} announceNavigation>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `scrollRestoration` prop. The Svelte adapter uses `$derived` + `untrack` to guard against thrash — an inline object with unchanged primitive fields does not re-create the utility. See [Scroll Restoration](./Scroll-Restoration).

```svelte
<RouterProvider {router} scrollRestoration={{ mode: "restore" }}>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `viewTransitions` boolean prop. Reactive via `$effect` — toggling creates/destroys the utility. When `true`, the browser's [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transitions_API) is wired into the router pipeline. URL and UI stay in lock-step. No-op on SSR and browsers without `document.startViewTransition`. See [View Transitions](./View-Transitions).

```svelte
<RouterProvider {router} viewTransitions>
  <App />
</RouterProvider>
```

### Composables

| Export                                           | Returns                                                         | Description                                                                       |
| ------------------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [`useRouter()`](./useRouter)                     | `Router`                                                        | Router instance (stable)                                                          |
| [`useNavigator()`](./useNavigator)               | `Navigator`                                                     | Navigator for `navigate()`, `getState()` (stable)                                 |
| [`useRoute()`](./useRoute)                       | `{ navigator, route: { current }, previousRoute: { current } }` | Current route state (reactive)                                                    |
| [`useRouteNode(name)`](./useRouteNode)           | `{ navigator, route: { current }, previousRoute: { current } }` | Route state filtered by node (reactive)                                           |
| [`useRouteUtils()`](./useRouteUtils)             | `RouteUtils`                                                    | Route tree utilities (stable)                                                     |
| [`useRouterTransition()`](./useRouterTransition) | `{ current: RouterTransitionSnapshot }`                         | Transition state (reactive)                                                       |
| [`useRouteExit(handler, opts?)`](./useRouteExit)   | `void`                                                          | Wrap `subscribeLeave` with abort + same-route guards; handler can return `Promise` (handler captured at component init) |
| [`useRouteEnter(handler, opts?)`](./useRouteEnter) | `void`                                                          | Fire on nav-driven mount with `{ route, previousRoute }`; skip-initial built in (handler captured at component init) |

### Components

| Export                                            | Description                             |
| ------------------------------------------------- | --------------------------------------- |
| [`Link`](./Link)                                  | Navigation link with active state       |
| [`RouteView`](./RouteView)                        | Declarative route matching via snippets |
| [`Lazy`](./Lazy)                                  | Lazy-load components with fallback      |
| [`RouterErrorBoundary`](./RouterErrorBoundary)    | Declarative navigation error handling   |

### Actions

| Export             | Description                             |
| ------------------ | --------------------------------------- |
| `createLinkAction` | Factory to create reusable link actions |

### Contexts

| Export          | Value                                        |
| --------------- | -------------------------------------------- |
| `ROUTER_KEY`    | `"real-router:router"` — for advanced use    |
| `NAVIGATOR_KEY` | `"real-router:navigator"` — for advanced use |
| `ROUTE_KEY`     | `"real-router:route"` — for advanced use     |

### Types

| Export                     | Description                                                     |
| -------------------------- | --------------------------------------------------------------- |
| `RouteContext`             | `{ navigator, route: { current }, previousRoute: { current } }` |
| `LinkProps`                | Props for `<Link>`                                              |
| `LinkActionParams`         | Parameters for `createLinkAction`                               |
| `Navigator`                | Re-exported from `@real-router/core`                            |
| `RouterTransitionSnapshot` | Re-exported from `@real-router/sources`                         |
| `RouterErrorSnapshot`      | Re-exported from `@real-router/sources` — used by `RouterErrorBoundary` |

---

## Patterns

### Reading Route Parameters

```svelte
<script lang="ts">
  import { useRouteNode } from "@real-router/svelte";

  const { route } = useRouteNode("users.profile");
</script>

<h1>User: {route.current?.params.id}</h1>
```

### Watching Route Changes with `$effect`

```svelte
<script lang="ts">
  import { useRouteNode } from "@real-router/svelte";

  const { route } = useRouteNode("users");

  $effect(() => {
    if (route.current) {
      document.title = `Users — ${route.current.params.id ?? "list"}`;
    }
  });
</script>
```

### Subscribing to Confirmed Departures

`subscribeLeave` fires only after a navigation is confirmed — after all `canDeactivate` guards approve. In Svelte 5, return the unsubscribe function directly from `$effect` — Svelte treats the return value as the cleanup:

```svelte
<script lang="ts">
  import { useNavigator } from "@real-router/svelte";

  const navigator = useNavigator();
  let displayName = $state("");

  $effect(() => {
    return navigator.subscribeLeave(({ route }) => {
      if (route.name === "settings" && displayName) {
        localStorage.setItem("settings:draft", displayName);
      }
    });
  });
</script>

<input
  value={displayName}
  oninput={(e) => { displayName = e.currentTarget.value; }}
/>
```

The `$effect` runs once on mount and the returned unsubscribe function runs on unmount. No explicit cleanup call needed — Svelte's rune system handles it.

**Key difference from `$effect` on route state:** A `$effect` watching `route.current` fires on every navigation. `subscribeLeave` fires only when the current route is the one being left, and only after guards confirm the departure.

### Navigation

```svelte
<script lang="ts">
  import { useNavigator } from "@real-router/svelte";

  const navigator = useNavigator();
</script>

<button onclick={() => navigator.navigate("home")}>Back</button>
```

### Transition Progress Bar

```svelte
<script lang="ts">
  import { useRouterTransition } from "@real-router/svelte";

  const transition = useRouterTransition();
</script>

{#if transition.current.isTransitioning}
  <div class="progress-bar" />
{/if}
```

### Nested RouteView

```svelte
<RouteView nodeName="">
  {#snippet users()}
    <RouteView nodeName="users">
      {#snippet list()}
        <UsersList />
      {/snippet}
      {#snippet profile()}
        <UserProfile />
      {/snippet}
    </RouteView>
  {/snippet}
</RouteView>
```

### Using `$derived` for Computed Route Data

```svelte
<script lang="ts">
  import { useRouteNode } from "@real-router/svelte";

  const { route } = useRouteNode("users.profile");

  const userId = $derived(route.current?.params.id);
  const displayName = $derived(userId ? `User #${userId}` : "Unknown");
</script>

<h1>{displayName}</h1>
```

---

## Lazy Loading

Use dynamic imports with the `Lazy` component to code-split route components:

```svelte
<script lang="ts">
  import { Lazy } from "@real-router/svelte";
  import Spinner from "./Spinner.svelte";
</script>

<RouteView nodeName="">
  {#snippet dashboard()}
    <Lazy loader={() => import("./Dashboard.svelte")} fallback={Spinner} />
  {/snippet}
</RouteView>
```

The `fallback` component displays while the lazy component loads. The `loader` function should return a dynamic import promise.

---

## `createLinkAction` Factory

Create a reusable link action for adding navigation behavior to any DOM element:

```svelte
<script lang="ts">
  import { createLinkAction } from "@real-router/svelte";

  const link = createLinkAction();
</script>

<button use:link={{ name: "home" }}>Home</button>
<li use:link={{ name: "users.profile", params: { id: "123" } }}>
  View Profile
</li>
```

### LinkActionParams

| Property  | Type                               | Description                                                |
| --------- | ---------------------------------- | ---------------------------------------------------------- |
| `name`    | `string`                           | Route name to navigate to (required)                       |
| `params`  | `Record<string, string \| number>` | Route parameters (optional)                                |
| `options` | `NavigationOptions`                | Navigation options like `replace`, `skipGuards` (optional) |

---

## `createReactiveSource` — Public Reactive Primitive

The central subscription bridge is now a public export. It converts any `RouterSource<T>` into a reactive `{ current: T }` getter using `createSubscriber`:

```svelte
<script>
  import { createReactiveSource, useRouter } from '@real-router/svelte';
  import { createActiveRouteSource } from '@real-router/sources';

  const router = useRouter();
  const isActive = createReactiveSource(
    createActiveRouteSource(router, 'users.profile', {})
  );
</script>

{#if isActive.current}
  <span class="badge">Active</span>
{/if}
```

Use cases: custom active route indicators, domain-specific composables, integration with other Svelte reactive primitives.

---

## RouterErrorBoundary

Declarative error handling for navigation errors. Shows a fallback alongside children when a navigation error occurs (guard rejections, route not found, and other transition errors).

Svelte uses a named `{#snippet fallback(error, resetError)}` to define the error UI:

```svelte
<script lang="ts">
  import { RouterErrorBoundary, Link } from "@real-router/svelte";
</script>

<RouterErrorBoundary>
  {#snippet fallback(error, resetError)}
    <div class="error-toast">
      {error.code}
      <button onclick={resetError}>×</button>
    </div>
  {/snippet}

  <nav>
    <Link routeName="home">Home</Link>
    <Link routeName="admin">Admin (guarded)</Link>
  </nav>
</RouterErrorBoundary>
```

The fallback renders **alongside** children — links remain interactive while the error is showing. The error clears automatically on the next successful navigation.

Use the `onError` prop for logging or analytics without affecting the UI. The signature is `(error, toRoute, fromRoute) => void` — you receive the destination route the user attempted to reach and the previously active route as well as the error itself:

```svelte
<script lang="ts">
  import { RouterErrorBoundary, Link } from "@real-router/svelte";
  import type { RouterError, State } from "@real-router/core";

  function handleError(
    error: RouterError,
    toRoute: State | null,
    fromRoute: State | null,
  ) {
    analytics.track("navigation_error", {
      code: error.code,
      to: toRoute?.name,
      from: fromRoute?.name,
    });
  }
</script>

<RouterErrorBoundary onError={handleError}>
  {#snippet fallback(error, resetError)}
    <div class="toast">
      {error.code}
      <button onclick={resetError}>Dismiss</button>
    </div>
  {/snippet}

  <AppNavigation />
</RouterErrorBoundary>
```

Throwing inside `onError` is caught by the boundary, logged via `console.error`, and never breaks downstream reactivity.

See [RouterErrorBoundary](./RouterErrorBoundary) for full API reference.

---

## See Also

- [RouterProvider](./RouterProvider) · [Link](./Link) · [RouteView](./RouteView)
- [useRouter](./useRouter) · [useRoute](./useRoute) · [useRouteNode](./useRouteNode) · [useNavigator](./useNavigator) · [useRouteUtils](./useRouteUtils) · [useRouterTransition](./useRouterTransition)
- [@real-router/sources](./sources-package) — subscription layer used internally
- [Building a Framework Adapter](./sources-adapter-guide) — how adapters work
