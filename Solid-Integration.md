# Solid Integration

`@real-router/solid` — Solid.js adapter for Real-Router with signal-based reactivity.

```bash
npm install @real-router/solid @real-router/core @real-router/browser-plugin
```

**Peer dependency:** `solid-js` >= 1.7.0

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
} from "@real-router/solid";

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
await router.start();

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
  const routeState = useRouteNode("users");

  return (
    <Show when={routeState().route}>
      {(route) => <div>Active: {route().name}</div>}
    </Show>
  );
}
```

### Two Entry Points: main + `/ssr`

```tsx
// Client API
import { RouterProvider, RouteView, Link, useRouteNode } from "@real-router/solid";

// SSR-feature surface (defer() consumers, boundary components, HTTP status sink)
import {
  ClientOnly,
  ServerOnly,
  Await,
  Streamed,
  useDeferred,
  HttpStatusCode,
  HttpStatusProvider,
  createHttpStatusSink,
} from "@real-router/solid/ssr";
```

`useDeferred(key)` returns `Accessor<Promise<T>>`; `<Await>` wraps it in `createResource` + native `<Suspense>` for the cross-adapter render-prop shape. The Solid streaming example uses `createResource` directly because Solid's `$df()` splice protocol already serializes resolved resources — see [Streaming SSR — Solid Counterpart](./Streaming-SSR#solid-counterpart) and [@real-router/ssr-data-plugin §11](./ssr-data-plugin#11-defer-critical-deferred--critical--streamed-split).

> **`<Await>` gates on `resource.state === "ready"`, not truthiness.** Falsy resolved values (`0`, `false`, `null`, `""`) still reach `children(value)` — important when the deferred loader can legitimately yield a falsy result. A naive `value && children(value)` check inside `<Await>` would suppress those.

> **`useDeferred(key)` on a missing key returns a forever-pending promise** (`NEVER_PROMISE` sentinel). Wrapping `<Await name="typo">` in `<Suspense fallback={<Spinner/>}>` surfaces loader/consumer key drift as a visible loading state rather than silently filling in `undefined`.

---

## Key Differences from React / Preact

The Solid adapter is **not a 1:1 port** — it's designed around Solid's reactive model. Understanding these differences is essential.

### 1. Hooks Return Accessors, Not Values

In React/Preact, hooks return values directly. In Solid, reactive hooks return `Accessor<T>` — a function you call to read the current value.

```tsx
// React / Preact -- route is non-nullable (issue #535)
const { route, previousRoute } = useRoute();
return <div>{route.name}</div>;

// Solid -- call the accessor; route is non-nullable
const routeState = useRoute();
return <div>{routeState().route.name}</div>;
//                      ^^
//              call it to read
```

**Which hooks return Accessors?**

| Hook                      | React / Preact             | Solid                                                 |
| ------------------------- | -------------------------- | ----------------------------------------------------- |
| `useRouter()`             | `Router`                   | `Router` (same — stable, not reactive)                |
| `useNavigator()`          | `Navigator`                | `Navigator` (same — stable)                           |
| `useRoute()`              | `RouteContext`             | `Accessor<RouteState>`                                |
| `useRouteNode(name)`      | `RouteContext`             | `Accessor<RouteState>`                                |
| `useRouteUtils()`         | `RouteUtils`               | `RouteUtils` (same — stable)                          |
| `useRouterTransition()`   | `RouterTransitionSnapshot` | `Accessor<RouterTransitionSnapshot>`                  |
| `useRouteStore()`         | —                          | `RouteState` as a **Solid store** (not `Accessor<T>`) |
| `useRouteNodeStore(name)` | —                          | `RouteState` as a **Solid store** (not `Accessor<T>`) |

**Rule:** If it subscribes to changes → `Accessor<T>` (call it to read). If it's a stable reference → plain value. **Exception:** `useRouteStore` / `useRouteNodeStore` return a Solid store — property access (`state.route?.params.id`) is already reactive; do not call it like an accessor. See [Store-Based Granular Route State](#store-based-granular-route-state) below.

### 2. Never Destructure Props

Solid props are reactive getters. Destructuring kills reactivity:

```tsx
// WRONG — loses reactivity
function UserCard({ routeName, routeParams }: LinkProps) {
  return <Link routeName={routeName} routeParams={routeParams} />;
}

// CORRECT — access via props
function UserCard(props: LinkProps) {
  return <Link routeName={props.routeName} routeParams={props.routeParams} />;
}
```

### 3. Two Contexts Instead of Three

React and Preact use 3 contexts (Router, Navigator, Route). Solid uses **2**:

| Context         | Contains                                                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `RouterContext` | `{ router: Router, navigator: Navigator, routeSelector: (name: string) => boolean }` — all stable; `routeSelector` tracks reactively internally |
| `RouteContext`  | `Accessor<RouteState>` — reactive signal                                                                                                        |

Navigator is merged into RouterContext because Solid has no re-render penalty for bundling stable values together. `routeSelector` is a `createSelector`-backed predicate used by `<Link>` fast path for O(1) active-route detection.

### 4. No Memoization Primitives

React/Preact adapters use `memo()`, `useMemo()`, and `useCallback()`. None of these exist in Solid — components execute once, and signals handle granular updates automatically. Params stabilization lives one level below in `@real-router/sources` (via `canonicalJson` in `createActiveRouteSource`), shared by all adapters.

### 5. No keepAlive

Solid has no equivalent of React 19's `<Activity>` API. RouteView renders only the active match — the previous component disposes completely on navigation.

---

## `createSignalFromSource` — Public Primitive

Unique to the Solid adapter. Bridges `@real-router/sources` `RouterSource<T>` → Solid `Accessor<T>`:

```tsx
import { createSignalFromSource } from "@real-router/solid";
import { createRouteSource } from "@real-router/sources";

import type { Router } from "@real-router/core";

// Create a custom signal from any RouterSource
function useCustomRouteSignal(router: Router) {
  const source = createRouteSource(router);
  return createSignalFromSource(source);
}
```

This is the building block used internally by `useRoute`, `useRouteNode`, `useRouterTransition`, and `Link`. Exported for advanced use cases — building custom hooks, integrating with other Solid primitives, or creating framework adapters on top.

**Important:** Must be called inside a reactive owner (component body, `createRoot`, `createEffect`). Uses `onCleanup` for subscription teardown.

---

## RouteView: Marker Object Pattern

React/Preact RouteView identifies `Match`/`Self`/`NotFound` children by checking `child.type === Match`. Solid doesn't have element types in the same way — components execute once and return DOM nodes.

The Solid adapter uses **Symbol-based markers**: `Match`, `Self`, and `NotFound` return plain objects with a `$$type` Symbol property. `RouteView` collects these via `children()` and matches them.

This is an internal implementation detail — the JSX API is identical across all three adapters:

```tsx
// Same API in React, Preact, and Solid
<RouteView nodeName="users">
  <RouteView.Self>
    <UsersIndex /> {/* renders when active route is exactly "users" */}
  </RouteView.Self>
  <RouteView.Match segment="profile">
    <UserProfile /> {/* renders for "users.profile" and any descendant */}
  </RouteView.Match>
  <RouteView.NotFound>
    <NotFoundPage />
  </RouteView.NotFound>
</RouteView>
```

`RouteView.Self` is the exact-name counterpart of `RouteView.Match`: it fires when the active route name equals the parent's `nodeName` and **no descendant** match activates. It accepts an optional `fallback` prop (`JSX.Element`), symmetric with `Match.fallback` — wraps children in Solid's `<Suspense>` for `lazy()`-loaded index components.

**Precedence inside one `<RouteView>`** (`helpers.tsx` `buildRenderList`):

1. `<Match>` first-wins — if any `<Match>` activates, both `<Self>` and `<NotFound>` are suppressed
2. `<Self>` first-wins — only the first `<RouteView.Self>` contributes; later instances are ignored
3. `<Self>` wins over `<NotFound>` when no `<Match>` activates (rare edge — applies only when `nodeName === UNKNOWN_ROUTE`)

> **SSR caveat:** `<RouteView.NotFound>` as a sibling to multiple `<RouteView.Match>` blocks currently triggers a hydration mismatch in `vite-plugin-solid` 2.11.x. Use a top-level `<Show when={routeState().route.name !== UNKNOWN_ROUTE} fallback={<NotFoundPage />}>` instead — see the SSR section below.

---

## Build: rollup + babel-preset-solid

Unlike the React and Preact adapters (which use tsdown), the Solid adapter uses **rollup** with **babel-preset-solid** for JSX compilation. Solid's JSX transforms into fine-grained DOM operations, not virtual DOM — this requires a dedicated compiler pass.

Output structure is dual-entry (main + `/ssr` subpath), each emitted as ESM + CJS:

```
dist/
├── esm/
│   ├── index.mjs
│   ├── index.d.mts
│   ├── ssr.mjs
│   └── ssr.d.mts
└── cjs/
    ├── index.js
    ├── index.d.ts
    ├── ssr.js
    └── ssr.d.ts
```

The `/ssr` subpath (`@real-router/solid/ssr`) ships the SSR-aware boundary
components (`ClientOnly`, `ServerOnly`, `Streamed`, `Await`), the
`HttpStatusCode` / `HttpStatusProvider` + `createHttpStatusSink` utilities,
and the `useDeferred` hook. See [Server-Side Rendering](#server-side-rendering)
below.

---

## Complete API Reference

### Provider

| Export                               | Description                        |
| ------------------------------------ | ---------------------------------- |
| [`RouterProvider`](./RouterProvider) | Root provider — pass `router` prop |

`RouterProvider` accepts an optional `announceNavigation` boolean prop. When `true`, a visually hidden `aria-live="assertive"` region announces each route change and focus moves to the first `<h1>` on the new page. See [Accessibility](./Accessibility) for full details.

```tsx
<RouterProvider router={router} announceNavigation>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `scrollRestoration` prop. Options are read once on mount — `onMount` is non-reactive, so changing the prop at runtime does not reconfigure the utility. See [Scroll Restoration](./Scroll-Restoration).

```tsx
<RouterProvider router={router} scrollRestoration={{ mode: "restore" }}>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `scrollSpy` prop. When the URL hash should track the topmost visible anchor (long-form articles, TOC sidebars), pass `{ selector }`. Wired through a dedicated `onMount` block (not the shared `mountFeature` helper) so the `selector === ""` opt-out branches before the spy factory runs. Read once on mount — `onMount` is non-reactive, consistent with `scrollRestoration` / `viewTransitions`. See [Scroll Spy](./Scroll-Spy).

```tsx
<RouterProvider router={router} scrollSpy={{ selector: "[id]:is(h2,h3)" }}>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `viewTransitions` boolean prop. Read once on mount (non-reactive). When `true`, the browser's [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transitions_API) is wired into the router pipeline. URL and UI stay in lock-step. No-op on SSR and browsers without `document.startViewTransition`. See [View Transitions](./View-Transitions).

```tsx
<RouterProvider router={router} viewTransitions>
  <App />
</RouterProvider>
```

### Hooks

| Export                                           | Returns                              | Description                                                                       |
| ------------------------------------------------ | ------------------------------------ | --------------------------------------------------------------------------------- |
| [`useRouter()`](./useRouter)                     | `Router`                             | Router instance (stable)                                                          |
| [`useNavigator()`](./useNavigator)               | `Navigator`                          | Navigator for `navigate()`, `getState()` (stable)                                 |
| [`useRoute()`](./useRoute)                       | `Accessor<RouteState>`               | Current route + previousRoute (reactive)                                          |
| [`useRouteNode(name)`](./useRouteNode)           | `Accessor<RouteState>`               | Route state filtered by node — emits when the node's slice changes (activation, deactivation, or params change inside the subtree) |
| [`useRouteUtils()`](./useRouteUtils)             | `RouteUtils`                         | Route tree utilities (stable)                                                     |
| [`useRouterTransition()`](./useRouterTransition) | `Accessor<RouterTransitionSnapshot>` | Transition state (reactive)                                                       |
| `useRouteStore()`                                | `RouteState` (store)                 | Granular per-property reactivity                                                  |
| `useRouteNodeStore(name)`                        | `RouteState` (store)                 | Granular per-property, node-scoped                                                |
| [`useRouteExit(handler, opts?)`](./useRouteExit)   | `void`                               | Wrap `subscribeLeave` with abort + same-route guards; handler can return `Promise` (handler captured at hook call) |
| [`useRouteEnter(handler, opts?)`](./useRouteEnter) | `void`                               | Fire on nav-driven mount with `{ route, previousRoute }`; skip-initial built in (handler captured at hook call) |

### Components

| Export                                         | Description                                 |
| ---------------------------------------------- | ------------------------------------------- |
| [`Link`](./Link)                               | Navigation link with active state detection |
| [`RouteView`](./RouteView)                     | Declarative route matching (no keepAlive)   |
| [`RouterErrorBoundary`](./RouterErrorBoundary) | Declarative navigation error handling       |

### SSR Components & Utilities (`@real-router/solid/ssr`)

| Export | Description |
| --- | --- |
| `<ClientOnly fallback={…}>` / `<ServerOnly fallback={…}>` | SSR/CSR boundary — `createSignal(false)` + `onMount` + `<Show>`. |
| `<Streamed fallback={…}>` | Cross-adapter alias for Solid's `<Suspense fallback={…}>`. |
| `<Await<T> name="key">{(value) => …}</Await>` | Reads a deferred promise via `createResource`. Gates on `resource.state === "ready"` (falsy values reach `children`). |
| `<HttpStatusCode code={N} />` | Render-time HTTP status declaration. Writes to the nearest `<HttpStatusProvider>` sink, returns `null`. No-op without provider. **Last write wins.** Under `renderToStream`, mount in the shell (above any `<Suspense>` that could delay it) or switch to `renderToStringAsync` — otherwise the sink write may land after headers flush and be lost. |
| `<HttpStatusProvider sink={…}>` | Provides an `HttpStatusSink` to descendant `<HttpStatusCode />`. |
| `useDeferred<T>(key)` | Returns the deferred-promise accessor. Missing key → forever-pending (`NEVER_PROMISE`). |
| `createHttpStatusSink()` | Fresh `{ code: number \| undefined }`. Construct one per request; read `sink.code` after `renderToString` / `renderToStream`. Pass a valid HTTP integer (100-999) — Node's `res.end()` throws on `NaN`, `0`, negative, or `> 999`. |

### Directives

| Export | Description                                    |
| ------ | ---------------------------------------------- |
| `link` | Directive to add navigation to any DOM element |

### Primitives

| Export                   | Description                                      |
| ------------------------ | ------------------------------------------------ |
| `createSignalFromSource` | `RouterSource<T>` → `Accessor<T>` bridge         |
| `createStoreFromSource`  | `RouterSource<T>` → Solid store with `reconcile` |

### Contexts

| Export                | Description                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| `RouterContext`       | `{ router, navigator, routeSelector }` — for advanced use                                         |
| `RouteContext`        | `Accessor<RouteState>` — for advanced use                                                         |
| `RouterContextValue`  | Type alias for the `RouterContext` value shape — re-export for custom hook wrappers (advanced)    |

### Types

| Export                       | Description                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `RouteState`                 | `{ route, previousRoute }`                                                                 |
| `RouterContextValue`         | `{ router, navigator, routeSelector }` — shape of `RouterContext` (advanced)               |
| `LinkProps`                  | Props for `<Link>` (DOM)                                                                   |
| `LinkDirectiveOptions`       | Options for `use:link` directive                                                           |
| `RouteViewProps`             | Props for `<RouteView>`                                                                    |
| `RouteViewMatchProps`        | Props for `<RouteView.Match>` (`segment`, `exact?`, `fallback?`, `children`)               |
| `RouteViewSelfProps`         | Props for `<RouteView.Self>` (`fallback?`, `children`)                                     |
| `RouteViewNotFoundProps`     | Props for `<RouteView.NotFound>` (`children`)                                              |
| `RouterErrorBoundaryProps`   | Props for `<RouterErrorBoundary>` (`fallback`, `onError?`, `children`)                     |
| `RouteExitContext`           | Argument shape passed to `useRouteExit` handler                                            |
| `RouteExitHandler`           | Function signature for `useRouteExit` handler — may return `Promise` to block transition  |
| `UseRouteExitOptions`        | Options bag for `useRouteExit` (`skipSameRoute?`)                                          |
| `RouteEnterContext`          | Argument shape passed to `useRouteEnter` handler                                           |
| `RouteEnterHandler`          | Function signature for `useRouteEnter` handler — fire-and-forget                          |
| `UseRouteEnterOptions`       | Options bag for `useRouteEnter` (`skipSameRoute?`, `skipInitial?`)                         |
| `Navigator`                  | Re-exported from `@real-router/core`                                                       |
| `RouterTransitionSnapshot`   | Re-exported from `@real-router/sources` — includes `isLeaveApproved` field                 |

---

## Patterns

### Reading Route Parameters

```tsx
function UserProfile() {
  const routeState = useRouteNode("users.profile");

  // Access inside JSX — auto-tracked by Solid
  return <h1>User: {routeState().route?.params.id}</h1>;
}
```

### Typed Route Params via Generic (`useRoute<P>`)

`useRoute<P>()` accepts an optional generic so `route.params` is typed at the call site without an `as` cast. The cast happens once inside the hook — there is no runtime change.

```tsx
import { useRoute } from "@real-router/solid";
import type { Params } from "@real-router/core";

// The generic types the PATH channel; `SearchParams` is the core type of the
// query channel, so do not shadow it here
type ResultsParams = { topic: string } & Params;

function SearchView() {
  const routeState = useRoute<ResultsParams>();
  const { topic } = routeState().route.params; // typed as string
  const { q, sort } = routeState().route.search; // query channel
  return <p>{topic}: {q} ({sort})</p>;
}
```

`<Link<P>>` and `LinkDirectiveOptions<P>` accept the same generic for type-safe `routeParams`.

### Conditional Rendering with `<Show>`

```tsx
function ProtectedRoute() {
  const routeState = useRoute();

  // useRoute() throws if there is no active state (issue #535) — no
  // <Show when={routeState().route}> wrapper needed.
  return <div>Page: {routeState().route.name}</div>;
}

// For node-scoped subscriptions, route can be undefined (node inactive),
// so the fallback IS needed:
function UsersBranch() {
  const node = useRouteNode("users");

  return (
    <Show when={node().route} fallback={<div>Users branch inactive</div>}>
      {(route) => <div>Active: {route().name}</div>}
    </Show>
  );
}
```

### Navigation

```tsx
function BackButton() {
  const navigator = useNavigator();
  return <button onClick={() => navigator.navigate("home")}>Back</button>;
}
```

### Subscribing to Confirmed Departures

`subscribeLeave` fires only after a navigation is confirmed — after all `canDeactivate` guards approve. Use `createEffect` + `onCleanup` to subscribe and automatically unsubscribe when the component disposes:

```tsx
import { createEffect, createSignal, onCleanup } from "solid-js";
import { useNavigator } from "@real-router/solid";

function Settings() {
  const navigator = useNavigator();
  const [displayName, setDisplayName] = createSignal("");

  createEffect(() => {
    const unsub = navigator.subscribeLeave(({ route }) => {
      if (route.name === "settings" && displayName()) {
        localStorage.setItem("settings:draft", displayName());
      }
    });
    onCleanup(unsub);
  });

  return (
    <input
      value={displayName()}
      onInput={(e) => setDisplayName(e.target.value)}
    />
  );
}
```

Note that `displayName()` inside the `subscribeLeave` callback is called at the time the listener fires — not at subscription time. This is correct Solid signal usage: the callback closes over the signal accessor, not a snapshot.

**Key difference from `createEffect` on route state:** A `createEffect` watching route state fires on every navigation. `subscribeLeave` fires only when the current route is the one being left, and only after guards confirm the departure.

### Transition Progress Bar

```tsx
function GlobalProgress() {
  const transition = useRouterTransition();

  return (
    <Show when={transition().isTransitioning}>
      <div class="progress-bar" />
    </Show>
  );
}
```

### Using `createSignalFromSource` Directly

```tsx
import { createSignalFromSource, useRouter } from "@real-router/solid";
import { createActiveRouteSource } from "@real-router/sources";
import type { JSX } from "solid-js";

function CustomActiveIndicator(props: {
  routeName: string;
  children: JSX.Element;
}) {
  const router = useRouter();
  const isActive = createSignalFromSource(
    createActiveRouteSource(router, props.routeName, {}, {
      strict: false,
      ignoreQueryParams: true,
    }),
  );

  return <span classList={{ active: isActive() }}>{props.children}</span>;
}
```

`createActiveRouteSource` signature: `(router, routeName, routeParams, options)`. Pass `undefined` (or omit) as `routeParams` when no params are needed — it keys the cache `""` and shares one source with `<Link>` / `useIsActiveRoute(name)`; passing `{}` keys `"{}"` and creates a **separate** cached source / router subscription for the same question (#776). Pass the options object with `strict` and `ignoreQueryParams` to control matching semantics.

---

## Lazy Loading with Suspense

Use Solid's `lazy()` to code-split route components with automatic fallback rendering:

```tsx
import { lazy } from "solid-js";
import { RouteView } from "@real-router/solid";

const LazyDashboard = lazy(() => import("./Dashboard"));
const Spinner = () => <div>Loading...</div>;

<RouteView nodeName="">
  <RouteView.Match segment="dashboard" fallback={<Spinner />}>
    <LazyDashboard />
  </RouteView.Match>
</RouteView>;
```

The `fallback` prop on `Match` displays while the lazy component loads. Combine with `<Suspense>` for more control:

```tsx
import { Suspense } from "solid-js";

<Suspense fallback={<Spinner />}>
  <LazyDashboard />
</Suspense>;
```

---

## `use:link` Directive

Solid directive to turn any element into a router link without wrapping in a `<Link>` component:

```tsx
import { link } from "@real-router/solid";

<button use:link={{ routeName: "home", activeClassName: "active" }}>
  Home
</button>

<li use:link={{ routeName: "users.profile", routeParams: { id: "123" } }}>
  View Profile
</li>
```

> **Pass the options object directly — not an accessor (#976).** Solid's compiler wraps a
> directive value into an accessor at compile time (`use:link={X}` → `link(el, () => X)`), so
> the value you write *is* the options object. The **object form** `use:link={{ routeName: "home" }}`
> is canonical. The **accessor form** `use:link={() => ({ routeName: "home" })}` double-wraps into
> `() => (() => options)` — the directive then receives a function, so the element gets no `href`
> and clicks navigate nowhere; TypeScript rejects it with TS2322. The options are captured **once**
> at directive setup — reactive values inside the object are NOT tracked. See the
> "use:link Options Are Captured Once" gotcha in the package CLAUDE.md. For reactive route
> switching, use the `<Link>` component instead.

### LinkDirectiveOptions

| Option              | Type                               | Description                                                         |
| ------------------- | ---------------------------------- | ------------------------------------------------------------------- |
| `routeName`         | `string`                           | Route name to navigate to (required)                                |
| `routeParams`       | `Params` (= `Record<string, unknown>` from `@real-router/core`) | Route parameters (optional)                            |
| `routeOptions`      | `Record<string, unknown>`          | Navigation options passed through to `router.navigate()` (optional) |
| `activeClassName`   | `string`                           | CSS class applied when route is active (optional)                   |
| `activeStrict`      | `boolean`                          | Require exact match for active state (default: `false`)             |
| `ignoreQueryParams` | `boolean`                          | Ignore query params when checking active state (default: `true`)    |

---

## Store-Based Granular Route State

`useRouteStore()` and `useRouteNodeStore()` use `createStore` + `reconcile` for property-level reactivity. A component reading `state.route?.params.id` won't re-run when `state.route?.params.page` changes:

```tsx
import { useRouteStore } from "@real-router/solid";
import { createEffect } from "solid-js";

const state = useRouteStore();

createEffect(() => {
  console.log(state.route?.params.id);
});
```

Signal-based hooks (`useRoute`, `useRouteNode`) remain available for simpler use cases where full-object reactivity is acceptable.

## O(1) Active Route Detection

`RouterProvider` creates a shared `createSelector` with prefix-based route name matching. `Link` components use this selector instead of per-link subscriptions — on navigation, only the previously-active and newly-active links update (2 instead of n).

Links with `activeStrict: true`, custom `routeParams`, or `ignoreQueryParams: false` fall back to per-link `createActiveRouteSource` subscriptions.

> **Slow-path reactivity limitation**: On the slow path, `routeName`, `routeParams`, `activeStrict`, and `ignoreQueryParams` are captured at component init time and are **not reactive**. If a parent dynamically changes these props, the active class won't update. Use static props on Link, or force a fresh mount per route via `<Show keyed>` (Solid has no React-style `key` prop on components — passing `key={...}` to Link is silently ignored):
>
> ```tsx
> <Show keyed when={route()}>
>   {(routeName) => <Link routeName={routeName} activeStrict />}
> </Show>
> ```
>
> `<Show keyed>` throws away the inner subtree and creates a fresh one whenever the `when` value changes — that's the idiomatic Solid lever for forcing reinit. `<Index>` / `<For>` are the list-shaped counterparts.

> **Fire-and-forget navigation**: `Link` and `use:link` call `router.navigate().catch(() => {})` — navigation errors are silently swallowed. Use `router.navigate()` directly in an event handler if you need error handling. Navigation errors still surface via `RouterErrorBoundary` (separate event subscription).

---

## RouterErrorBoundary

Declarative error handling for navigation errors. Shows a fallback alongside children when a navigation error occurs (guard rejections, route not found, and other transition errors).

In Solid, remember not to destructure props — access them via `props.fallback`, `props.onError`, etc.:

```tsx
import { RouterErrorBoundary, Link } from "@real-router/solid";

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

## Server-Side Rendering

`@real-router/solid` is SSR-ready without a separate entry. The same `RouterProvider`, `RouteView`, `Link`, and composables work under `solid-js/web` — Solid's SSR `renderToString` / `renderToStream` consume the component tree as-is.

Three reference implementations in the monorepo, each a Solid port of the React/Vue counterparts with **zero changes to `@real-router/solid` or `@real-router/ssr-data-plugin`**:

| Example | Mode | Highlights |
| --- | --- | --- |
| [`solid/ssr-examples/ssr/`](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/ssr-examples/ssr) | Classical SSR | `renderToString` + `generateHydrationScript()`, cookie-based DI + `canActivate` guards, `?sort` query params, nested-route loaders, loader rejection → 500 |
| [`solid/ssr-examples/ssr-streaming/`](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/ssr-examples/ssr-streaming) | Streaming SSR | `renderToStream` + non-blocking `<Suspense>` + `createResource` + `<ErrorBoundary>` (true OOO placeholders + selective hydration via `<template id="...">` chunks) |
| [`solid/ssr-examples/ssg/`](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/ssr-examples/ssg) | Static site generation | `getStaticPaths()` + dynamic `entries`, per-route meta tags, dual-mode mount (`hydrate` vs `render` ternary), `404.html`, `sitemap.xml` |

### Server entry shape

```tsx
import { UNKNOWN_ROUTE } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { serializeRouterState } from "@real-router/ssr-utils";
import { RouterProvider } from "@real-router/solid";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { generateHydrationScript, renderToString } from "solid-js/web";

export async function render(url: string, ctx: { currentUser: User | null }) {
  const router = cloneRouter(baseRouter, ctx);
  router.usePlugin(ssrDataPluginFactory(loaders));

  try {
    const state = await router.start(url);
    const html = renderToString(() => (
      <RouterProvider router={router}>
        <App />
      </RouterProvider>
    ));

    return {
      html,
      hydrationScript: generateHydrationScript(),
      ssrJson: serializeRouterState(state),
      statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200,
    };
  } finally {
    router.dispose();
  }
}
```

The Express layer injects `hydrationScript` into a `<!--ssr-hydration-script-->` placeholder in `<head>` ahead of the streamed body. Without it, `_$HY` is undefined on the client and Solid emits hydration mismatch warnings.

### Client entry shape

```tsx
import { browserPluginFactory } from "@real-router/browser-plugin";
import { hydrateRouter } from "@real-router/ssr-utils";
import { RouterProvider } from "@real-router/solid";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { hydrate } from "solid-js/web";

const router = createAppRouter({ currentUser: getCurrentUserFromDocument() });
router.usePlugin(browserPluginFactory(), ssrDataPluginFactory(loaders));

const ssrState = window.__SSR_STATE__;
await (ssrState ? hydrateRouter(router, ssrState) : router.start());

hydrate(
  () => (
    <RouterProvider router={router}>
      <App />
    </RouterProvider>
  ),
  document.querySelector("#root")!,
);
```

### Solid-specific gotchas under SSR

- **`generateHydrationScript()` is mandatory.** Without injecting the returned `<script>` into `<head>` ahead of the body, `_$HY` is undefined on the client and the streamed `<template id="...">` patches have nothing to splice into.
- **`vite-plugin-solid({ ssr: true })` is mandatory.** Flips `hydratable: true` for both client and server bundles and `generate: 'ssr'` for the server. Without it, the client bundle has no hydration markers and the first render mismatches.
- **`hydrate` and `render` are different functions.** Both live in `solid-js/web`; `render(fn, node)` mounts fresh, `hydrate(fn, node)` claims existing DOM. Mixing them silently produces flicker. SSG dual-mode mount: `const factory = rootElement.firstElementChild ? hydrate : render; factory(() => <RouterProvider>…</RouterProvider>, root)`.
- **Top-level `<Show>` for UNKNOWN_ROUTE**, not `<RouteView.NotFound>`. Adding `<RouteView.NotFound>` as a sibling to multiple `<RouteView.Match>` blocks triggers a hydration mismatch in vite-plugin-solid 2.11.x ("Hydration Mismatch. Unable to find DOM nodes for hydration key"). The example apps use an app-level `<Show when={routeState().route.name !== UNKNOWN_ROUTE} fallback={<NotFound />}>` to keep RouteView free of conditional siblings.
- **Resolve adapter sources via `ssr.resolve.conditions`.** `@real-router/solid` ships compiled DOM output in `dist/` (uses `solid-js/web.template()` at module init). Set both `resolve.conditions` and `ssr.resolve.conditions` to `["@real-router/internal-source", "development"]` plus `ssr.noExternal: ["@real-router/solid"]` so Vite recompiles the source `.tsx` for the SSR codegen.
- **`onMount` is SSR-safe.** Solid guarantees that `onMount` callbacks never fire during `renderToString`/`renderToStream`. The adapter's `RouterProvider` uses `onMount` for `announceNavigation` / `scrollRestoration` / `scrollSpy` / `viewTransitions` setup; all are correctly client-only by Solid runtime contract.
- **No `browser-plugin` on the server.** Register it only in `entry-client.tsx`. The server uses bare `cloneRouter(...).start(url)` with the explicit URL; `browser-plugin` exists for client-side `popstate` + `pushState` and would touch `globalThis.history`/`window.location` during SSR.
- **Hydration ordering.** `await hydrateRouter(router, ssrState)` must complete *before* `hydrate(...)` — otherwise the first render reads an unstarted router and Solid emits mismatches.

For deeper coverage — `serializeRouterState` semantics, recovery patterns, when path-only hydration is enough — see [SSR](./ssr) and [SSR Hydration](./SSR-Hydration). For the OOO Suspense + chunked-stream comparison with React/Vue, see [Streaming SSR — Solid Counterpart](./Streaming-SSR#solid-counterpart).

---

## See Also

- [RouterProvider](./RouterProvider) · [Link](./Link) · [RouteView](./RouteView)
- [useRouter](./useRouter) · [useRoute](./useRoute) · [useRouteNode](./useRouteNode) · [useNavigator](./useNavigator) · [useRouteUtils](./useRouteUtils) · [useRouterTransition](./useRouterTransition)
- [@real-router/sources](./sources-package) — subscription layer used internally
- [Building a Framework Adapter](./sources-adapter-guide) — how adapters work
