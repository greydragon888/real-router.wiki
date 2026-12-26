# Preact Integration

`@real-router/preact` — Preact adapter for Real-Router. Mirrors the React API — same hooks, same components, no legacy/modern split.

```bash
npm install @real-router/preact @real-router/core @real-router/browser-plugin
```

**Peer dependencies:** `@real-router/core`, and `preact` >= 10.28.0 or ^11.0.0-0 (Preact 11 beta and later). The adapter imports `HTMLAttributes` and `TargetedMouseEvent` from the top-level `preact` namespace, which preact exports since 10.27.2.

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
  const [value, setValue] = useState(getSnapshot);

  useEffect(() => {
    const sync = (): void => {
      // Preact's state setter skips a snapshot it already holds, so an
      // unchanged snapshot re-renders nothing.
      setValue(getSnapshot());
    };

    sync();
    return subscribe(sync);
  }, [subscribe, getSnapshot]);

  return value;
}
```

**Impact:** Behavior is equivalent for router use cases, but does not support concurrent rendering (Preact has no Concurrent Mode). The polyfill takes no server snapshot: Preact's `preact-render-to-string` calls `useState(getSnapshot)` on the server and does not commit effects, so the initial render already uses `getSnapshot()`, and Real-Router's sources return the same value on server and client given the same router.

**Stable-reference contract:** `subscribe` and `getSnapshot` are deps of the effect — passing inline closures every render would cause an unsub+resub cycle. All built-in hooks pass cached factories from `@real-router/sources`; mirror that pattern for any external use.

### 2. `Context.Provider` Syntax

React 19 introduced a shorthand `<Context value={...}>`. Preact accepts it too — a Preact context is its own `Provider`. The Preact adapter writes the explicit `.Provider` form:

```tsx
// React 19 shorthand — Preact accepts it as well
<RouteContext value={routeState}>...</RouteContext>

// The explicit Provider, as the Preact adapter writes it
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

<!-- doc-code: skip — the React form beside the Preact one -->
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

### 5. `fallback` and Suspense

`Suspense` and `lazy` come from `preact/compat`. On Preact 10 a lazy page that hydrates must render exactly one root node — see [Lazy Loading with Suspense](#lazy-loading-with-suspense) below.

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

Preact's `<Await>` throws the deferred promise to `<Suspense>` and keeps `.status`/`.value`/`.reason` on it, so it works on Preact 10 and 11. On Preact 11 `use(useDeferred("key"))`, with `use` from `preact/compat`, reads the same promise. The wire format (`__rrDefer__("key", json)` settle scripts) is identical to the other adapters — see [Streaming SSR](./Streaming-SSR) and [@real-router/ssr-data-plugin](./ssr-data-plugin).

---

## Preact 10 and Preact 11

The adapter is one build for both majors. What an application notices:

| What | Preact 10 | Preact 11 |
| --- | --- | --- |
| `ref` on `<Link>` | A component instance; its `base` is the `<a>` | The `<a>` |
| A page that suspends again and shows its `fallback` | Loses its state; `useRouteEnter` can run its handler again | Keeps its state |
| A [lazy page](#lazy-loading-with-suspense) that hydrates | Exactly one root node | Any number of root nodes |
| `use(promise)` from `preact/compat` | Not available | Reads deferred data, as [`<Await>`](./Await) does |
| Server rendering | No extra requirement | From 11.1, `preact-render-to-string` 6.8.2 or later: an older one returns an empty string, without an error |
| `require("@real-router/preact")` | Works | Needs a Node.js that can `require()` an ES module — 20.19, 22.12 or later; an older one throws `ERR_REQUIRE_ESM` |
| Cleanup of a `useEffect` | During the unmount | After the next paint; in tests, unmount [inside `act`](./Testing#common-pitfalls) |

---

## `useSyncExternalStore` — Internal Polyfill

The polyfill (`src/useSyncExternalStore.ts`) is the primitive used by all reactive hooks. It converts the standard `useSyncExternalStore` contract into `useState` + `useEffect` subscriptions, making the `@real-router/sources` subscription layer work with Preact.

**Note:** Unlike React's native `useSyncExternalStore`, this polyfill fires subscriptions asynchronously via `useEffect`. Navigation-triggered re-renders are deferred one microtask. This is expected behavior for Preact.

---

## RouteView: Same Pattern as React

The Preact `RouteView` is functionally identical to the React version (minus `keepAlive`). Child identification uses the same `child.type === Match` / `Self` / `NotFound` check via `toChildArray` from Preact:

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

### `<RouteView.Self>` and `<RouteView.NotFound>`

Three fallback slots compose inside a `<RouteView nodeName="…">`:

| Element                | Fires when                                                                            | Props                              | Render position                 |
| ---------------------- | ------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------- |
| `<RouteView.Match>`    | Active route segment matches `segment` (or descendant when `exact={false}`)           | `segment` / `exact` / `fallback` / `children` | Inline at source position       |
| `<RouteView.Self>`     | Active route name **exactly equals** parent's `nodeName`                              | `fallback` / `children`            | Appended after Match elements   |
| `<RouteView.NotFound>` | Active route name is `UNKNOWN_ROUTE` AND no Match activated                            | `children`                         | Appended after Match elements   |

`fallback` and `children` are typed `ComponentChildren`, where [RouteView](./RouteView)'s prop tables show React's `ReactNode`.

**Precedence:**

1. `<Match>` first-wins — duplicate segments short-circuit; subsequent `<Match>` with the same segment are not rendered.
2. `<Self>` first-wins — only the first `<RouteView.Self>` contributes; subsequent ones are ignored.
3. `<NotFound>` first-wins — only the first `<RouteView.NotFound>` contributes, as with `<Self>`.
4. An activating `<Match>` suppresses both `<Self>` and `<NotFound>`.
5. When no `<Match>` activates: `<Self>` wins over `<NotFound>` if both would fire (occurs only when `nodeName === UNKNOWN_ROUTE`).

```tsx
<RouteView nodeName="users">
  <RouteView.Self>
    <UsersIndex />            {/* route name === "users" → renders */}
  </RouteView.Self>
  <RouteView.Match segment="profile">
    <UserProfile />           {/* "users.profile" and descendants → renders */}
  </RouteView.Match>
  <RouteView.NotFound>
    <NotFoundPage />          {/* UNKNOWN_ROUTE → renders */}
  </RouteView.NotFound>
</RouteView>
```

---

## Build: tsdown

tsdown with `createIsomorphicConfig()`. Dual entry (main + `/ssr`), dual ESM/CJS output, with a shared chunk hoisted by tsdown:

```
dist/
├── esm/
│   ├── index.mjs
│   ├── index.d.mts
│   ├── ssr.mjs
│   ├── ssr.d.mts
│   └── <module>-<hash>.mjs  # Shared chunk
└── cjs/
    ├── index.js
    ├── index.d.ts
    ├── ssr.js
    ├── ssr.d.ts
    └── <module>-<hash>.js
```

---

## Complete API Reference

### Provider

| Export                               | Description                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| [`RouterProvider`](./RouterProvider) | Root provider — pass `router` prop. Supports `announceNavigation`, `scrollRestoration`, `scrollSpy`, `viewTransitions`. |

`RouterProvider` accepts an optional `announceNavigation` prop: `true`, or a `RouteAnnouncerOptions` object that customizes the text. When set, a visually hidden `aria-live="assertive"` region announces each route change and focus moves to the first `<h1>` on the new page. See [Accessibility](./Accessibility) for full details.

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

`RouterProvider` also accepts an optional `scrollSpy` prop. When the URL hash should track the topmost visible anchor (long-form articles, TOC sidebars), pass `{ selector }`. Wired through `useEffect` with primitive deps (`selector`, `rootMargin`), so inline objects with the same values do not re-create the utility. See [Scroll Spy](./Scroll-Spy).

```tsx
<RouterProvider router={router} scrollSpy={{ selector: "[id]:is(h2,h3)" }}>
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
| [`useRoute<P>()`](./useRoute)                    | `{ navigator, route, previousRoute }`     | Current route + previousRoute (reactive). The optional `<P extends Params>` generic types `route.params` — the path channel; `route.search` keeps the default `SearchParams` type. Throws when router has no active state |
| [`useRouteNode(name)`](./useRouteNode)           | `{ navigator, route, previousRoute }`     | Route state filtered by node (reactive)                                           |
| [`useRouteUtils()`](./useRouteUtils)             | `RouteUtils`                              | Route tree utilities (stable)                                                     |
| [`useRouterTransition()`](./useRouterTransition) | `{ isTransitioning, isLeaveApproved, toRoute, fromRoute }` | Transition state (reactive). `isLeaveApproved` flips between deactivate-guards passing and activation completing |
| [`useRouteExit(handler, opts?)`](./useRouteExit)   | `void`                                    | Wrap `subscribeLeave` with abort + same-route guards; handler can return `Promise` |
| [`useRouteEnter(handler, opts?)`](./useRouteEnter) | `void`                                    | Fire at mount and on each later navigation, with `{ route, previousRoute }`; skip-initial built in   |

### Components

| Export                                              | Description                                                                                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [`Link`](./Link)                                    | Navigation link with active state detection                                                                                                  |
| [`RouteView`](./RouteView)                          | Declarative route matching (no `keepAlive`). Compound exports: `RouteView.Match`, `RouteView.Self`, `RouteView.NotFound`                     |
| [`RouterErrorBoundary`](./RouterErrorBoundary)      | Declarative navigation-error handling — `fallback(error, resetError)`, optional `onError`. Auto-resets on next successful navigation         |

### Contexts

| Export             | Description                                              |
| ------------------ | -------------------------------------------------------- |
| `RouterContext`    | Raw `Router` — for advanced use                          |
| `NavigatorContext` | `Navigator` — for advanced use                           |
| `RouteContext`     | `{ navigator, route, previousRoute }` — for advanced use |

### Types

| Export                       | Description                                                                                                |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `LinkProps`                  | Props for `<Link>`. Two mutually exclusive target forms: channel props (`routeName` + `routeParams` + `routeSearch`) or the descriptor `to={{ name, params?, search? }}`. Plus `routeOptions`, `hash`, `activeClassName`, `activeStrict`, `ignoreQueryParams`, … |
| `RouteViewProps`             | Props for `<RouteView>` (`nodeName`, `children`)                                                            |
| `RouteViewMatchProps`        | Props for `<RouteView.Match>` (`segment`, `exact`, `fallback`, `children`)                                  |
| `RouteViewSelfProps`         | Props for `<RouteView.Self>` (`fallback`, `children`) — fires when active route name equals `nodeName`     |
| `RouteViewNotFoundProps`     | Props for `<RouteView.NotFound>` (`children`) — fires on `UNKNOWN_ROUTE`                                    |
| `RouterErrorBoundaryProps`   | Props for `<RouterErrorBoundary>` (`fallback`, `onError?`, `children`)                                     |
| `UseRouteExitOptions`        | Options for `useRouteExit` (`skipSameRoute?` default `true`)                                               |
| `RouteExitHandler`           | Signature: `(ctx: RouteExitContext) => void \| Promise<void>` — router awaits returned promise             |
| `RouteExitContext`           | `{ route, nextRoute, signal }` — passed to `useRouteExit` handler                                          |
| `UseRouteEnterOptions`       | Options for `useRouteEnter` (`skipSameRoute?` default `true`) — skip-initial behaviour is built in via `route.transition.from` (no flag exposed) |
| `RouteEnterHandler`          | Signature: `(ctx: RouteEnterContext) => void` — fire-and-forget                                            |
| `RouteEnterContext`          | `{ route, previousRoute }` — passed to `useRouteEnter` handler                                             |
| `Navigator`                  | Re-exported from `@real-router/core`                                                                       |
| `RouterTransitionSnapshot`   | Re-exported from `@real-router/sources` — shape returned by `useRouterTransition`                          |

---

## Patterns

### Reading Route Parameters

The two channels are separate: `params` holds the route's path slots, `search` the query params it declares with `?`.

```tsx
// Route "users.profile" is "/users/:id?tab"
function UserProfile() {
  const { route } = useRouteNode("users.profile");

  return (
    <h1>
      {/* values are typed as every shape a param can hold; name the one this route uses */}
      User: {route?.params.id as string | undefined} — tab:{" "}
      {route?.search.tab as string | undefined}
    </h1>
  );
}
```

The same split applies to `<Link>`: path values go in `routeParams`, query values in `routeSearch`.

```tsx
<Link routeName="users.profile" routeParams={{ id: "42" }} routeSearch={{ tab: "posts" }}>
  Profile
</Link>
```

### Conditional Rendering

```tsx
function ProtectedRoute() {
  const { route } = useRoute();
  // route is non-nullable — useRoute() throws while the router shows no page.
  // No defensive `if (!route)` needed.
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
import { useLayoutEffect } from "preact/hooks";
import { useNavigator } from "@real-router/preact";

function Settings() {
  const navigator = useNavigator();

  useLayoutEffect(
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

The effect returns the unsubscribe function directly — Preact calls it on unmount. The deps array contains only `[navigator]` because the navigator reference is stable.

Subscribe in `useLayoutEffect`, not in `useEffect`: Preact 11 runs the cleanup of a `useEffect` only after the next paint, and a navigation that starts before it can still reach the listener of the page that has left. [`useRouteExit`](./useRouteExit) does this for you.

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

## Lazy Loading with Suspense

Preact's `lazy` and `Suspense` come from `preact/compat`:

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

On the server, render such a page with `renderToStringAsync` or a streaming renderer of `preact-render-to-string`: the synchronous `renderToString` throws on a boundary that waits.

> **Preact 10:** a lazy page that hydrates must render exactly one root node. With none, what follows the boundary appears twice; with two or more, only the first is on screen until the code of the page has loaded. Preact 11 has no such limit.

---

## RouterErrorBoundary

Declarative error handling for navigation errors. Shows a fallback alongside children when a navigation error occurs (guard rejections, route not found, and other transition errors).

```tsx
import { RouterError } from "@real-router/core";
import { RouterErrorBoundary, Link } from "@real-router/preact";

function Navigation() {
  return (
    <RouterErrorBoundary
      fallback={(error, resetError) => (
        <div class="error-toast">
          {error instanceof RouterError ? error.code : error.name}
          <button onClick={resetError}>×</button>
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
      {error.message} <button onClick={resetError}>Dismiss</button>
    </div>
  )}
  onError={(error, toRoute, fromRoute) => {
    analytics.track("navigation_error", {
      code: error instanceof RouterError ? error.code : error.name,
    });
  }}
>
  <AppNavigation />
</RouterErrorBoundary>
```

See [RouterErrorBoundary](./RouterErrorBoundary) for full API reference.

---

## SSR Feature Surface — `@real-router/preact/ssr`

All SSR-aware components, hooks, and utilities live at the `/ssr` subpath — mirror of `@real-router/react/ssr` with the same API surface. Eight exports total:

| Export                              | Kind      | Purpose                                                                                                                                                  |
| ----------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<ClientOnly fallback={…}>`         | component | Server emits `fallback` (default `null`); a single `useEffect` post-hydration swaps in `children`. For browser-API consumers, ad slots, dynamic widgets   |
| `<ServerOnly fallback={…}>`         | component | Symmetric inverse — server emits `children`; client swaps to `fallback` after mount. For SEO-only meta strips                                            |
| `<Streamed fallback={…}>`           | component | Cross-adapter alias for Preact's `<Suspense>` (`preact/compat`) — symmetric naming across adapters                                                       |
| `<Await<T> name="key">{(v) => …}</Await>` | component | Reads a deferred promise published by `defer({ deferred: { <name>: Promise } })`. Throws-then-renders pattern via Preact `<Suspense>` thenable convention |
| `<HttpStatusCode code={N}/>`        | component | Render-time HTTP status declaration. Writes `code` to the nearest `<HttpStatusProvider>`'s sink during render and returns `null`. Last write wins         |
| `<HttpStatusProvider sink={...}>`   | component | Provides an `HttpStatusSink` to descendant `<HttpStatusCode />` via Preact context                                                                       |
| `useDeferred<T>(key)`               | hook      | Reads `state.context.ssrDataDeferred[key]` published by `ssr-data-plugin`'s `defer()` API. Returns the deferred Promise                                  |
| `createHttpStatusSink()`            | utility   | Returns a fresh `HttpStatusSink` (`{ code: number \| undefined }`). Construct one per request, read `sink.code` after `renderToString`                   |

```tsx
import {
  ClientOnly,
  ServerOnly,
  Streamed,
  Await,
  useDeferred,
  HttpStatusCode,
  HttpStatusProvider,
  createHttpStatusSink,
} from "@real-router/preact/ssr";

<ClientOnly fallback={<Skeleton />}>
  <BrowserApiWidget />
</ClientOnly>

<Streamed fallback={<Spinner />}>
  <Await<Review[]> name="reviews">
    {(reviews) => <ReviewList items={reviews} />}
  </Await>
</Streamed>
```

```tsx
// Render-time HTTP status decision
function NotFound() {
  return (
    <>
      <HttpStatusCode code={404} />
      <h1>Page not found</h1>
    </>
  );
}
```

```tsx
// entry-server.tsx
import { renderToString } from "preact-render-to-string";

const sink = createHttpStatusSink();
const html = renderToString(
  <HttpStatusProvider sink={sink}>
    <RouterProvider router={router}>
      <App />
    </RouterProvider>
  </HttpStatusProvider>,
);
response.status(sink.code ?? 200).send(html);
```

**Implementation notes:**

- `<ClientOnly>`/`<ServerOnly>`: `useState(false)` + `useEffect(() => setMounted(true), [])` from `preact/hooks`. The intentional post-hydration re-render keeps server HTML identical to client first paint.
- `<Streamed>`: thin wrapper over `Suspense` from `preact/compat` — pick `<Streamed>` for cross-adapter naming alignment.
- `<Await>` + `useDeferred`: pair with `defer()` from `@real-router/ssr-data-plugin` and `injectDeferredScripts` server-side wire format. End-to-end example: [`examples/web/preact/ssr-examples/ssr-streaming/`](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/ssr-examples/ssr-streaming).
- A deferred value that rejects goes to the nearest error boundary, a component that defines `componentDidCatch`. With none, the rejection is left unhandled and `<Await>` renders nothing.
- `<HttpStatusCode>` writes to `sink.code` during render via `useContext`. With no `<HttpStatusProvider>` mounted (typical client-side case) it is a silent no-op. Loader-driven errors (`LoaderNotFound` → 404, `LoaderRedirect` → 30x) keep working as before.

End-to-end dogfooding lives in [`examples/web/preact/ssr-examples/`](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/ssr-examples) (four runnable apps: `ssg`, `ssr`, `ssr-mixed`, `ssr-streaming`); `ssr/e2e/ssr-boundaries.spec.ts` covers `<ClientOnly>` and `<ServerOnly>`.

---

## See Also

- [RouterProvider](./RouterProvider) · [Link](./Link) · [RouteView](./RouteView)
- [useRouter](./useRouter) · [useRoute](./useRoute) · [useRouteNode](./useRouteNode) · [useNavigator](./useNavigator) · [useRouteUtils](./useRouteUtils) · [useRouterTransition](./useRouterTransition)
- [@real-router/sources](./sources-package) — subscription layer used internally
- [Building a Framework Adapter](./sources-adapter-guide) — how adapters work
