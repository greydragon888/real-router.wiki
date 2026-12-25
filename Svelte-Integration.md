# Svelte Integration

`@real-router/svelte` — Svelte 5 adapter for Real-Router with compiler-driven Runes reactivity.

```bash
npm install @real-router/svelte @real-router/core @real-router/browser-plugin
```

**Peer dependencies:** `@real-router/core`, `svelte` >= 5.7.0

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

### Two Entry Points: main + `/ssr`

```ts
// Client API
import { RouterProvider, RouteView, Link, useRoute } from "@real-router/svelte";

// SSR-feature surface (defer() consumers, ClientOnly/ServerOnly boundaries)
import {
  ClientOnly,
  ServerOnly,
  Await,
  Streamed,
  useDeferred,
} from "@real-router/svelte/ssr";
```

`useDeferred(key)` returns `Promise<T>` for direct use in `{#await}` blocks; `<Await>` and `<Streamed>` are `.svelte` components that wrap the same primitive with the cross-adapter snippet shape. The Svelte streaming example uses native `{#await}` directly because Svelte 5 has no progressive HTTP-flush — `<Await>` ships for cross-framework consistency. See [Streaming SSR — Svelte Counterpart](./Streaming-SSR#svelte-counterpart) and [@real-router/ssr-data-plugin §11](./ssr-data-plugin#14-defer-critical-deferred---critical--streamed-split).

---

## Key Differences from React / Preact / Vue / Solid

The Svelte adapter is designed around Svelte 5's **compiler-driven Runes** reactivity. Understanding these differences is essential.

### 1. Composables Return `{ current }` Getter Objects

In React/Preact, hooks return values directly. In Vue, reactive hooks return `ShallowRef<T>`. In Solid, `Accessor<T>`. In Svelte, reactive composables return objects with a `.current` getter — read it in a template or `$derived` to register a reactive dependency.

<!-- doc-code: skip — the React, Vue, Solid and Svelte forms side by side -->
```typescript
// React / Preact -- route is non-nullable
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

Snippet name = segment name. A segment's snippet renders while the active route is that segment under `nodeName`, or below it. `self` renders when the active route is `nodeName` itself, and `notFound` on `UNKNOWN_ROUTE`. Both names are reserved: a route segment literally named `self` or `notFound` gets no snippet of its own. A snippet name is a JavaScript identifier, so a segment such as `user-profile` cannot have one.

```svelte
<RouteView nodeName="users">
  {#snippet self()}<UsersList />{/snippet}
  {#snippet profile()}<UserProfile />{/snippet}
</RouteView>
```

---

## How the composables subscribe — `createReactiveSource` (internal)

Bridges `@real-router/sources` `RouterSource<T>` → reactive `{ current: T }` getter using `createSubscriber` from `svelte/reactivity`:

```typescript
// Internal implementation
function createReactiveSource<T>(source: RouterSource<T>): {
  readonly current: T;
} {
  const subscribe = createSubscriber((update) => {
    return source.subscribe(() => {
      update();
    });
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

`RouterProvider` accepts an optional `announceNavigation` prop: `true`, or a `RouteAnnouncerOptions` object that customizes the text. When set, a visually hidden `aria-live="assertive"` region announces each route change and focus moves to the first `<h1>` on the new page. See [Accessibility](./Accessibility) for full details.

```svelte
<RouterProvider {router} announceNavigation>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `scrollRestoration` prop. The Svelte adapter watches the primitive fields through `$derived`, so an inline object with unchanged ones does not re-create the utility; `scrollContainer` is read whenever the utility needs the container. See [Scroll Restoration](./Scroll-Restoration).

```svelte
<RouterProvider {router} scrollRestoration={{ mode: "restore" }}>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `scrollSpy` prop. Reactive via `$effect` — primitive fields (`selector`, `rootMargin`) wrapped in `$derived`, so inline `scrollSpy={{ selector: "[id]" }}` doesn't thrash on re-renders; `scrollContainer` getter is pulled via `untrack` (identity changes don't retrigger). See [Scroll Spy](./Scroll-Spy).

```svelte
<RouterProvider {router} scrollSpy={{ selector: "[id]:is(h2,h3)" }}>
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
| [`useRoute()`](./useRoute)                       | `{ navigator, route: { current: State<P> }, previousRoute: { current } }` | Current route state (reactive). **Throws** if router has no active state (unstarted/stopped/disposed) — `route.current` is non-nullable by contract. `route.current.params` is the path channel, `route.current.search` the query one |
| [`useRouteNode(name)`](./useRouteNode)           | `{ navigator, route: { current }, previousRoute: { current } }` | Route state filtered by node (reactive)                                           |
| [`useRouteUtils()`](./useRouteUtils)             | `RouteUtils`                                                    | Route tree utilities (stable)                                                     |
| [`useRouterTransition()`](./useRouterTransition) | `{ current: RouterTransitionSnapshot }`                         | Transition state (reactive)                                                       |
| [`useRouteExit(handler, opts?)`](./useRouteExit)   | `void`                                                          | Wrap `subscribeLeave` with abort + same-route guards; handler can return `Promise` (handler captured at component init) |
| [`useRouteEnter(handler, opts?)`](./useRouteEnter) | `void`                                                          | Fire at mount and on each later navigation, with `{ route, previousRoute }`; skip-initial built in (handler captured at component init) |

### Components

**Main entry** — `@real-router/svelte`:

| Export                                            | Description                             |
| ------------------------------------------------- | --------------------------------------- |
| [`Link`](./Link)                                  | Navigation link with active state, both target forms (`routeName`/`routeParams`/`routeSearch` or `to`), `hash` prop |
| [`RouteView`](./RouteView)                        | Declarative route matching via snippets (`self`, `notFound` reserved) |
| [`Lazy`](./Lazy)                                  | Lazy-load components with fallback      |
| [`RouterErrorBoundary`](./RouterErrorBoundary)    | Declarative navigation error handling   |

**SSR entry** — `@real-router/svelte/ssr` (8 exports, see "Two Entry Points" above):

| Export                | Description                                                              |
| --------------------- | ------------------------------------------------------------------------ |
| `<ClientOnly>`        | Server emits `fallback`; `$effect` swaps in `children` after hydration   |
| `<ServerOnly>`        | Symmetric inverse — server emits `children`, client swaps to `fallback`  |
| `<Streamed>`          | Cross-adapter alias for Svelte's native `{#await}` block                 |
| `<Await name="key">`  | Reads `useDeferred(name)` and renders via `{#await}`                     |
| `<HttpStatusCode code={N}>` | Writes `sink.code = N` to nearest `<HttpStatusProvider>` at init   |
| `<HttpStatusProvider sink>` | Provides an `HttpStatusSink` via `setContext`                      |
| `useDeferred<T>(key)` | Reads the deferred Promise from `state.context.ssrDataDeferred[key]`     |
| `createHttpStatusSink()` | Returns a fresh `{ code: undefined }` sink per request                |

### Actions

| Export             | Description                             |
| ------------------ | --------------------------------------- |
| `createLinkAction` | Factory to create reusable link actions. The action's value is `{ name, params?, options? }` — path params only |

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
| `LinkProps`                | Props for `<Link>`. Two mutually exclusive target forms: channel props (`routeName` + `routeParams` + `routeSearch`) or the descriptor `to={{ name, params?, search? }}`. Plus `routeOptions`, `hash`, `onclick`, `target`, `children`, and rest-props for arbitrary `<a>` attributes |
| `LinkActionParams`         | Parameters for `createLinkAction` — `{ name, params?, options? }`. Carries **no query channel**; for a link with query params use `<Link routeSearch={…}>` |
| `RouteExitContext`, `RouteExitHandler`, `UseRouteExitOptions` | `useRouteExit` API surface — `{ signal, route, nextRoute }` context; handler signature; per-call options |
| `RouteEnterContext`, `RouteEnterHandler`, `UseRouteEnterOptions` | `useRouteEnter` API surface — `{ route, previousRoute }` context; handler signature; per-call options |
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

> **Prefer [`useRouteExit`](./useRouteExit)** for the common case (cleanup, draft autosave, exit animations). It wraps `subscribeLeave` with abort + same-route guards and accepts async handlers with an `AbortSignal`. The raw `$effect`-based pattern below stays useful for low-level / non-cleanup cases where you need direct control over the subscription lifecycle.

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

> **Performance — prefer `use:link` for link-heavy pages.** `use:link` enhances a plain element instead of instantiating a Svelte component per link, so it skips the per-instance component overhead `<Link>` pays. Mounting a large batch of `use:link` anchors costs roughly **half** the script time of the same batch of `<Link>`s (directional, measured on ~1000 links). Reach for it on nav menus, sitemaps, mega-menus and paginated lists — set `href` yourself via `router.buildUrl(name, params)` for real, middle-clickable anchors — the URL plugin's builder, which adds the base or the hash prefix and follows `forwardTo`, as `router.buildPath` does not. Keep `<Link>` for automatic active state and `hash` support on ordinary links.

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

Call `createLinkAction()` while the component initialises, where Svelte's `getContext` works. Outside a `RouterProvider` it throws `createLinkAction must be used within a RouterProvider`.

### LinkActionParams

| Property  | Type                               | Description                                                |
| --------- | ---------------------------------- | ---------------------------------------------------------- |
| `name`    | `string`                           | Route name to navigate to (required)                       |
| `params`  | `Params`                           | Route parameters (optional)                                |
| `options` | `NavigationOptions`                | Navigation options like `replace` (optional) |

### Event delegation

`use:link` does **not** attach listeners per element. All `use:link` nodes of a
page share **one** delegated set of `click` and `keydown` listeners on `document`
(O(1) listeners for any number of links — the same technique sv-router uses), which
is part of why it is the light path for link-heavy pages. An element removed from the
DOM _without_ Svelte unmount (`element.remove()`) stops navigating; under the normal
`use:` lifecycle this does not apply.

The route opens after the handlers of the page have run. It stays closed if a handler
of the link or of something inside it called `event.preventDefault()` — see [Which
clicks the router takes](./Link#which-clicks-the-router-takes) — or if:

- a handler inside the link called `event.stopPropagation()`. On an `<a href>` this is
  not enough, because the browser follows the `href`: call `event.preventDefault()`;
- a handler around the link called both, as a carousel does after a drag;
- a handler inside the link took the link off the page, as the × of a card does. This is
  not enough on an `<a href>`, or where the card stays on the page for a `transition:`:
  call `event.preventDefault()` in that handler.

The link's own handler can close the menu that the link is in: the route opens all the
same. If the item has an icon or a label inside, make it an `<a href>` with `use:link`, or
a `<Link>`. On a `<button use:link>` that has gone, a click on the icon opens nothing.

---

## RouterErrorBoundary

Declarative error handling for navigation errors. Shows a fallback alongside children when a navigation error occurs (guard rejections, route not found, and other transition errors).

Svelte uses a named `{#snippet fallback(error, resetError)}` to define the error UI:

```svelte
<script lang="ts">
  import { RouterError } from "@real-router/core";
  import { RouterErrorBoundary, Link } from "@real-router/svelte";
</script>

<RouterErrorBoundary>
  {#snippet fallback(error, resetError)}
    <div class="error-toast">
      {error instanceof RouterError ? error.code : error.name}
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

Use the `onError` prop for logging or analytics without affecting the UI. The signature is `(error, toRoute, fromRoute) => void` — you receive the destination route the user attempted to reach (`null` when the navigation failed before its target was known) and the previously active route as well as the error itself:

```svelte
<script lang="ts">
  import { RouterErrorBoundary, Link } from "@real-router/svelte";
  import { RouterError, type State } from "@real-router/core";

  function handleError(
    error: RouterError | Error,
    toRoute: State | null,
    fromRoute: State | null,
  ) {
    analytics.track("navigation_error", {
      code: error instanceof RouterError ? error.code : error.name,
      to: toRoute?.name,
      from: fromRoute?.name,
    });
  }
</script>

<RouterErrorBoundary onError={handleError}>
  {#snippet fallback(error, resetError)}
    <div class="toast">
      {error.message}
      <button onclick={resetError}>Dismiss</button>
    </div>
  {/snippet}

  <AppNavigation />
</RouterErrorBoundary>
```

Throwing inside `onError` is caught by the boundary, logged via `console.error`, and never breaks downstream reactivity.

See [RouterErrorBoundary](./RouterErrorBoundary) for full API reference.

---

## Server-Side Rendering

`@real-router/svelte` is SSR-ready without a separate entry. The same `RouterProvider`, `RouteView`, `Link`, and composables work under `svelte/server` — Svelte 5's SSR `render()` consumes the component tree as-is.

Four reference implementations in the monorepo, each a Svelte port of the React/Vue/Solid counterparts with **zero changes to `@real-router/svelte` or `@real-router/ssr-data-plugin`**:

| Example | Mode | Highlights |
| --- | --- | --- |
| [`svelte/ssr-examples/ssr/`](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/ssr-examples/ssr) | Classical SSR | `await render()` + `<svelte:head>` injection via `head` field, cookie-based DI + `canActivate` guards, `?sort` query params, nested-route loaders, loader rejection → 500 |
| [`svelte/ssr-examples/ssr-streaming/`](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/ssr-examples/ssr-streaming) | RSC-like deferred-data SSR | `{#await}` blocks ship pending UI in a single response; async resolution happens entirely on the client after `hydrate()`. **No chunked HTTP** — Svelte 5 stable does not stream. |
| [`svelte/ssr-examples/ssg/`](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/ssr-examples/ssg) | Static site generation | `getStaticPaths()` + dynamic `entries`, per-route meta tags, **explicit `if (firstElementChild) hydrate else mount`** dual-mode mount, `404.html`, `sitemap.xml` |
| [`svelte/ssr-examples/ssr-mixed/`](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/ssr-examples/ssr-mixed) | Per-route SSR strategy | `ssr-data-plugin`'s per-route `ssr` config from one `entry-server.ts`: a full render, `ssr: false`, `"data-only"` and a function that picks the mode |

`ssr/e2e/ssr-boundaries.spec.ts` covers `<ClientOnly>` and `<ServerOnly>`.

### Server entry shape

```ts
import { UNKNOWN_ROUTE } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { serializeRouterState } from "@real-router/ssr-utils";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { render } from "svelte/server";
import App from "./App.svelte";

export async function renderPage(url: string, ctx: { currentUser: User | null }) {
  const router = cloneRouter(baseRouter, ctx);
  router.usePlugin(ssrDataPluginFactory(loaders));

  try {
    const state = await router.start(url);

    // RenderOutput is `SyncRenderOutput & PromiseLike<SyncRenderOutput>`.
    // `await` covers both sync components and components with top-level
    // `await` / `<svelte:boundary pending>` / `{#await}` blocks.
    const { head, body } = await render(App, { props: { router } });

    return {
      html: body,
      head,                                                  // <svelte:head> contributions go through <!--ssr-head-->
      ssrJson: serializeRouterState(state),
      statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200,
    };
  } finally {
    router.dispose();
  }
}
```

The Express layer splices `head` into the `<!--ssr-head-->` placeholder in `<head>` ahead of the body so per-page `<svelte:head>` content survives. This is the alternative to manual `meta.ts` injection.

### Client entry shape

```ts
import { browserPluginFactory } from "@real-router/browser-plugin";
import { hydrateRouter } from "@real-router/ssr-utils";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { hydrate } from "svelte"; // ← separate function, NOT mount({ hydrate: true })
import App from "./App.svelte";

const router = createAppRouter({ currentUser: getCurrentUserFromDocument() });
router.usePlugin(browserPluginFactory(), ssrDataPluginFactory(loaders));

const ssrState = window.__SSR_STATE__;
await (ssrState ? hydrateRouter(router, ssrState) : router.start());

hydrate(App, { target: document.querySelector("#root")!, props: { router } });
```

### Svelte-specific gotchas under SSR

- **`hydrate` and `mount` are different functions in Svelte 5.** `hydrate(App, { target, props })` claims existing DOM, `mount(App, { target, props })` mounts fresh. There is **no** `mount({ hydrate: true })` option in Svelte 5 — that's the deprecated Svelte 4 compat surface via `asClassComponent`.
- **Do NOT override `resolve.conditions` in vite config.** Setting `resolve: { conditions: ["development"] }` *replaces* Vite's default condition list, so the client build loses the implicit `"browser"` condition. svelte's `package.json` maps `"."` to `index-server.js` under the `default` condition (the SSR runtime, where `hydrate()`/`mount()` throw `lifecycle_function_unavailable`). Use only `dedupe: ["svelte"]`.
- **`render()` is `PromiseLike` even for sync components.** `await render(App, { props })` covers both sync and async paths uniformly.
- **`{#await}` blocks ship pending UI on the server, real content lands on the client.** Svelte 5 stable does NOT block the SSR response on `{#await}` resolution. The server emits the pending branch and returns immediately; deferred resolution happens after hydration. This is RSC-like (server shell + client data), not React 19/Solid streaming (chunked HTTP + OOO placeholders) — see [Streaming SSR — Svelte Counterpart](./Streaming-SSR#svelte-counterpart) for the comparison.
- **SSG dual-mode mount must branch explicitly:** `if (rootElement.firstElementChild) hydrate(...) else mount(...)`. The same client entry serves both pre-rendered SSG output and dev mode (no SSG content).
- **`<Lazy>` ≠ SSR data.** `<Lazy>` uses `$effect` to fire its loader, and `$effect` does not run on the server — SSR HTML contains only the fallback. For SSR-critical data, use `state.context.data` (via `ssr-data-plugin`) or top-level `await` in `<script>`.
- **Snippet names `notFound` and `self` are reserved** in `RouteView`: they are its named props, so a route literally called either never selects its snippet as a segment.
- **No `browser-plugin` on the server.** Register it only in `entry-client.ts`.
- **Hydration ordering.** `await hydrateRouter(router, ssrState)` must complete *before* `hydrate(App, ...)` — otherwise the first render reads an unstarted router: `useRoute()` throws, and Svelte logs hydration mismatches.

For deeper coverage — `serializeRouterState` semantics, recovery patterns, what hydration takes from the payload — see [SSR](./ssr) and [SSR Hydration](./SSR-Hydration). For the full streaming-model comparison with React/Vue/Solid, see [Streaming SSR — Svelte Counterpart](./Streaming-SSR#svelte-counterpart).

---

## See Also

- [RouterProvider](./RouterProvider) · [Link](./Link) · [RouteView](./RouteView)
- [useRouter](./useRouter) · [useRoute](./useRoute) · [useRouteNode](./useRouteNode) · [useNavigator](./useNavigator) · [useRouteUtils](./useRouteUtils) · [useRouterTransition](./useRouterTransition)
- [@real-router/sources](./sources-package) — subscription layer used internally
- [Building a Framework Adapter](./sources-adapter-guide) — how adapters work
