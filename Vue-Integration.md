# Vue Integration

`@real-router/vue` — Vue 3 adapter for Real-Router with proxy-based reactive refs.

```bash
npm install @real-router/vue @real-router/core @real-router/browser-plugin
```

**Peer dependencies:** `@real-router/core`, `vue` >= 3.3.0

---

## Quick Start

```vue
<template>
  <RouterProvider :router="router">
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
</template>

<script setup lang="ts">
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { RouterProvider, RouteView, Link } from "@real-router/vue";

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
```

Or with `defineComponent` + `h()` (no SFC required):

```typescript
import { defineComponent, h } from "vue";
import {
  RouterProvider,
  RouteView,
  Link,
  useRouteNode,
} from "@real-router/vue";

const App = defineComponent({
  setup() {
    return () =>
      h(
        RouterProvider,
        { router },
        {
          default: () => [
            h("nav", [
              h(Link, { routeName: "home" }, { default: () => "Home" }),
              h(Link, { routeName: "users" }, { default: () => "Users" }),
            ]),
            h(
              RouteView,
              { nodeName: "" },
              {
                default: () => [
                  h(
                    RouteView.Match,
                    { segment: "home" },
                    { default: () => h(HomePage) },
                  ),
                  h(
                    RouteView.Match,
                    { segment: "users" },
                    { default: () => h(UsersLayout) },
                  ),
                  h(RouteView.NotFound, null, {
                    default: () => h(NotFoundPage),
                  }),
                ],
              },
            ),
          ],
        },
      );
  },
});
```

### Two Entry Points: main + `/ssr`

```ts
// Client API
import { RouterProvider, RouteView, Link, useRoute } from "@real-router/vue";

// SSR-feature surface (defer() consumers, ClientOnly/ServerOnly boundaries,
// HTTP status sink) — eight exports, symmetric with @real-router/react/ssr
import {
  ClientOnly,
  ServerOnly,
  Await,
  Streamed,
  useDeferred,
  HttpStatusCode,
  HttpStatusProvider,
  createHttpStatusSink,
} from "@real-router/vue/ssr";
```

`useDeferred(key)` returns `Promise<T>` for `await` inside `async setup()`; `<Await>` is the scoped-slot equivalent (`<Await name="reviews" v-slot="{ value }">…</Await>`). The Vue streaming example uses `async setup()` with per-component fetchers because Vue's `<Suspense>` is chunked-blocking — see [Streaming SSR — Vue Counterpart](./Streaming-SSR#vue-counterpart) and [@real-router/ssr-data-plugin §11](./ssr-data-plugin#14-defer-critical-deferred---critical--streamed-split).

---

## Key Differences from React / Preact / Solid

### 1. Composables Return Refs, Not Plain Values

In React/Preact, hooks return values directly. In Solid, they return `Accessor<T>`. In Vue, reactive composables return `ShallowRef<T>` — read `.value` in script, auto-unwrapped in templates.

<!-- doc-code: skip — the React, Solid and Vue forms side by side -->
```typescript
// React / Preact -- route is non-nullable
const { route, previousRoute } = useRoute();
return <div>{route.name}</div>;

// Solid -- call the accessor; route is non-nullable
const routeState = useRoute();
return <div>{routeState().route.name}</div>;

// Vue -- read .value in script, auto-unwrapped in templates; route.value is non-nullable
const { route, previousRoute } = useRoute();
console.log(route.value.name);  // in script
// <div>{{ route.name }}</div>   — in template (auto-unwrapped)
```

**Which composables return Refs?**

| Composable              | React / Preact             | Solid                                | Vue                                             |
| ----------------------- | -------------------------- | ------------------------------------ | ----------------------------------------------- |
| `useRouter()`           | `Router`                   | `Router` (stable)                    | `Router` (stable)                               |
| `useNavigator()`        | `Navigator`                | `Navigator` (stable)                 | `Navigator` (stable)                            |
| `useRoute()`            | `RouteContext`             | `Accessor<RouteState>`               | `{ navigator, route: Ref, previousRoute: Ref }` |
| `useRouteNode(name)`    | `RouteContext`             | `Accessor<RouteState>`               | `{ navigator, route: Ref, previousRoute: Ref }` |
| `useRouteUtils()`       | `RouteUtils`               | `RouteUtils` (stable)                | `RouteUtils` (stable)                           |
| `useRouterTransition()` | `RouterTransitionSnapshot` | `Accessor<RouterTransitionSnapshot>` | `ShallowRef<RouterTransitionSnapshot>`          |

**Rule:** If it subscribes to changes → `ShallowRef<T>`. If it's a stable reference → plain value.

### 2. Destructurable Unlike Solid

Vue Refs are plain objects — you can destructure safely:

```typescript
// Vue — destructuring works!
const { navigator, route, previousRoute } = useRoute();
// route and previousRoute are ShallowRef — reactivity preserved

// Solid — destructuring BREAKS reactivity
const routeState = useRoute(); // must use routeState().route
```

### 3. Three Contexts (InjectionKey)

Vue uses 3 `InjectionKey` contexts via `provide/inject`:

| InjectionKey   | Value                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| `RouterKey`    | `Router` — stable, never reactive                                                                    |
| `NavigatorKey` | `Navigator` — stable                                                                                 |
| `RouteKey`     | `RouteContext` — `{ navigator, route: Readonly<Ref<State>>, previousRoute: Readonly<Ref<State \| undefined>> }` (backed by `shallowRef`; `useRouteNode` derives via `computed`) |

A fourth `HTTP_STATUS_KEY` is `@internal` — not exported from `@real-router/vue`. It is provided/injected automatically by `<HttpStatusProvider>` / `<HttpStatusCode>` from `@real-router/vue/ssr` and never participates in the public surface.

### 4. No Memoization Primitives

React/Preact adapters use `memo()`, `useMemo()`, and `useCallback()`. None of these are needed in Vue — its proxy-based reactivity system tracks dependencies automatically with fine-grained precision. Params stabilization lives one level below in `@real-router/sources` (via `canonicalJson` in `createActiveRouteSource`), shared by all adapters.

### 5. Native keepAlive

Vue's built-in `<KeepAlive>` component is used internally by RouteView. Pass the `keepAlive` prop to preserve component state across navigations:

```vue
<RouteView nodeName="" keepAlive>
  <RouteView.Match segment="users">
    <UsersPage /> <!-- State preserved when navigating away and back -->
  </RouteView.Match>
  <RouteView.Match segment="settings">
    <SettingsPage />
  </RouteView.Match>
</RouteView>
```

Components can use `onActivated` / `onDeactivated` lifecycle hooks when kept alive.

### 6. Pure TypeScript — No JSX Required

All components are plain `.ts` files using `defineComponent` + `h()`. The adapter works with both SFC templates and render functions — no JSX transform needed, build stays simple (tsdown).

---

## `useRefFromSource` — Internal Primitive

Bridges `@real-router/sources` `RouterSource<T>` → Vue `ShallowRef<T>`:

```typescript
// Internal implementation (not exported)
function useRefFromSource<T>(source: RouterSource<T>): ShallowRef<T> {
  const ref = shallowRef(source.getSnapshot());
  const unsub = source.subscribe(() => {
    ref.value = source.getSnapshot();
  });
  onScopeDispose(unsub);
  return ref;
}
```

Uses `shallowRef`, which tracks only the reference: `.value` stays the source's own snapshot, never a reactive proxy of it. Uses `onScopeDispose` for automatic cleanup when the component unmounts.

`useRouteNode`, `useRouterTransition` and `RouterErrorBoundary` build on it. `useRoute` does not: it injects the route that `RouterProvider` (or `createRouterPlugin`) provides, kept in two `shallowRef`s over one `createRouteSource` subscription.

---

## RouteView: VNode Type Checking

React/Preact RouteView identifies `Match` / `Self` / `NotFound` children by checking `child.type === Match`. Solid uses Symbol-based markers (`$$type`).

Vue uses the same approach as React/Preact — `Match`, `Self`, and `NotFound` are real `defineComponent` instances that render `null`. RouteView reads `slots.default?.()` and checks `vnode.type === Match` (or `=== Self` / `=== NotFound`) to identify markers:

```typescript
// Same API across React, Preact, Solid, and Vue
<RouteView nodeName="users">
  <RouteView.Self>
    {/* renders only when route.name === "users" (the node itself) */}
    <UsersIndex />
  </RouteView.Self>
  <RouteView.Match segment="list">
    {/* relative to nodeName: matches users.list */}
    <UsersList />
  </RouteView.Match>
  <RouteView.NotFound>
    <NotFoundPage />
  </RouteView.NotFound>
</RouteView>
```

`<RouteView.Self>` activates when `route.name === nodeName` and outranks `<RouteView.NotFound>`. See [RouteView wiki page → RouteView.Self](./RouteView#routeviewself) for the full precedence rules.

### keepAlive Implementation

When `keepAlive` is enabled, RouteView creates a wrapper component per segment using `defineComponent` + `markRaw()`. The `markRaw` prevents Vue from proxying the component definition. Wrappers are cached in a `Map<string, Component>` — created once and reused. Vue's native `<KeepAlive>` caches the wrapper instances, preserving state when switching segments.

With `keepAlive` on `<RouteView>`, every match is kept alive and no match's own `keepAlive` is read. Without it, only the matches that set `keepAlive` are kept alive.

---

## Build: tsdown

Same as the Preact adapter — tsdown with `createIsomorphicConfig()`. No Vue-specific build transform needed since all files are pure `.ts`.

Output structure:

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

| Export                               | Description                        |
| ------------------------------------ | ---------------------------------- |
| [`RouterProvider`](./RouterProvider) | Root provider — pass `router` prop |

`RouterProvider` accepts an optional `announceNavigation` prop: `true`, or a `RouteAnnouncerOptions` object that customizes the text. When set, a visually hidden `aria-live="assertive"` region announces each route change and focus moves to the first `<h1>` on the new page. The prop is **reactive** — toggling it (e.g. via a `ref<boolean>` bound to a user setting) creates or destroys the announcer at runtime via `watch([router, announceNavigation], …)`. See [Accessibility](./Accessibility) for full details.

```vue
<RouterProvider :router="router" announceNavigation>
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `scrollRestoration` prop. Reactive — changing `mode` at runtime reconfigures the utility. The watch is keyed on primitive fields, so inline object literals with the same values do not thrash. See [Scroll Restoration](./Scroll-Restoration).

```vue
<RouterProvider :router="router" :scroll-restoration="{ mode: 'restore' }">
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `scrollSpy` prop. Reactive — toggling via `ref` creates/destroys the utility through the shared `watchToggleableUtility` helper (now wires four reactive utilities: announcer / scroll-restorer / scroll-spy / view-transitions). The watch is keyed on primitive fields (`selector`, `rootMargin`), so inline objects with the same values do not thrash. See [Scroll Spy](./Scroll-Spy).

```vue
<RouterProvider :router="router" :scroll-spy="{ selector: '[id]:is(h2,h3)' }">
  <App />
</RouterProvider>
```

`RouterProvider` also accepts an optional `viewTransitions` boolean prop. Reactive — toggling creates/destroys the utility. When `true`, the browser's [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transitions_API) is wired into the router pipeline. URL and UI stay in lock-step. No-op on SSR and browsers without `document.startViewTransition`. See [View Transitions](./View-Transitions).

```vue
<RouterProvider :router="router" :view-transitions="true">
  <App />
</RouterProvider>
```

### Composables

| Export                                           | Returns                                         | Description                                                                       |
| ------------------------------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------- |
| [`useRouter()`](./useRouter)                     | `Router`                                        | Router instance (stable)                                                          |
| [`useNavigator()`](./useNavigator)               | `Navigator`                                     | Navigator for `navigate()`, `getState()` (stable)                                 |
| [`useRoute()`](./useRoute)                       | `{ navigator, route: Ref, previousRoute: Ref }` | Current route state (reactive)                                                    |
| [`useRouteNode(name)`](./useRouteNode)           | `{ navigator, route: Ref, previousRoute: Ref }` | Route state filtered by node (reactive)                                           |
| [`useRouteUtils()`](./useRouteUtils)             | `RouteUtils`                                    | Route tree utilities (stable)                                                     |
| [`useRouterTransition()`](./useRouterTransition) | `ShallowRef<RouterTransitionSnapshot>`          | Transition state (reactive)                                                       |
| [`useRouteExit(handler, opts?)`](./useRouteExit)   | `void`                                          | Wrap `subscribeLeave` with abort + same-route guards; handler can return `Promise` (handler captured in `setup()`) |
| [`useRouteEnter(handler, opts?)`](./useRouteEnter) | `void`                                          | Fire at mount and on each later navigation, with `{ route, previousRoute }`; skip-initial built in (handler captured in `setup()`) |

### Components

| Export                     | Description                                        |
| -------------------------- | -------------------------------------------------- |
| [`Link`](./Link)                                 | Navigation link with active state detection        |
| [`RouteView`](./RouteView)                       | Declarative route matching with native `keepAlive` |
| [`RouterErrorBoundary`](./RouterErrorBoundary)   | Declarative navigation error handling              |

### Directives

| Export  | Description                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------------ |
| `vLink` | Directive to add navigation to any DOM element. Binding value is `{ name, params?, options? }` — it carries **no query channel**; for a link with query params use `<Link routeSearch={…}>` |

### Contexts

| Export         | Description                                     |
| -------------- | ----------------------------------------------- |
| `RouterKey`    | `InjectionKey<Router>` — for advanced use       |
| `NavigatorKey` | `InjectionKey<Navigator>` — for advanced use    |
| `RouteKey`     | `InjectionKey<RouteContext>` — for advanced use |

### Types

| Export                     | Description                                                                                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `RouteContext`             | `{ navigator, route: Readonly<Ref<State>>, previousRoute: Readonly<Ref<State \| undefined>> }`                                    |
| `LinkProps`                | Props for `<Link>`. Two mutually exclusive target forms: channel props (`routeName` + `routeParams` + `routeSearch`) or the descriptor `to={{ name, params?, search? }}`. Plus `routeOptions`, `class`, `activeClassName`, `activeStrict`, `ignoreQueryParams`, `target`, `hash` |
| `LinkDirectiveValue`       | Value for `v-link` directive                                                                                                      |
| `RouteViewProps`           | Props for `<RouteView>`                                                                                                           |
| `RouteViewMatchProps`      | Props for `<RouteView.Match>` — `segment`, `exact?`, `keepAlive?`, `fallback?`                                                    |
| `RouteViewSelfProps`       | Props for `<RouteView.Self>` — `fallback?` (Suspense fallback when content suspends)                                              |
| `RouteViewNotFoundProps`   | Props for `<RouteView.NotFound>`                                                                                                  |
| `Navigator`                | Re-exported from `@real-router/core`                                                                                              |
| `RouterTransitionSnapshot` | Re-exported from `@real-router/sources`                                                                                           |
| `RouterErrorBoundaryProps` | Props for `<RouterErrorBoundary>`                                                                                                 |

---

## Patterns

### Reading Route Parameters

The two channels are separate: `params` holds the route's path slots, `search` the query params it declares with `?`.

```vue
<template>
  <!-- Route "users.profile" is "/users/:id?tab" -->
  <h1>User: {{ route?.params.id }} — tab: {{ route?.search.tab }}</h1>
</template>

<script setup lang="ts">
import { useRouteNode } from "@real-router/vue";
const { route } = useRouteNode("users.profile");
</script>
```

The same split applies to `<Link>`: path values in `routeParams`, query values in `routeSearch`.

```vue
<Link routeName="users.profile" :routeParams="{ id: '42' }" :routeSearch="{ tab: 'posts' }">
  Profile
</Link>
```

### Watching Route Changes

```typescript
import { watch } from "vue";
import { useRouteNode } from "@real-router/vue";

const { route } = useRouteNode("users");

watch(route, (newRoute) => {
  if (newRoute) {
    document.title = `Users — ${newRoute.params.id ?? "list"}`;
  }
});
```

### Subscribing to Confirmed Departures

`subscribeLeave` fires only after a navigation is confirmed — after all `canDeactivate` guards approve. Use `watchEffect` with `onCleanup` to subscribe and automatically unsubscribe when the component unmounts:

```vue
<script setup lang="ts">
import { ref, watchEffect } from "vue";
import { useNavigator } from "@real-router/vue";

const displayName = ref("");
const navigator = useNavigator();

watchEffect((onCleanup) => {
  const unsub = navigator.subscribeLeave(({ route }) => {
    if (route.name === "settings" && displayName.value) {
      localStorage.setItem("settings:draft", displayName.value);
    }
  });
  onCleanup(unsub);
});
</script>
```

`watchEffect` runs immediately and re-runs when reactive dependencies change. The `onCleanup` callback receives the unsubscribe function — Vue calls it before the next run and on unmount.

**Key difference from `watch(route, ...)`:** `watch` fires on every route change. `subscribeLeave` fires only when the current route is the one being left, and only after guards confirm the departure.

### Navigation

```vue
<template>
  <button @click="navigator.navigate('home')">Back</button>
</template>

<script setup lang="ts">
import { useNavigator } from "@real-router/vue";
const navigator = useNavigator();
</script>
```

### Transition Progress Bar

```vue
<template>
  <div v-if="transition.isTransitioning" class="progress-bar" />
</template>

<script setup lang="ts">
import { useRouterTransition } from "@real-router/vue";
const transition = useRouterTransition();
</script>
```

### Nested RouteView

```vue
<template>
  <RouterProvider :router="router">
    <RouteView nodeName="">
      <RouteView.Match segment="users">
        <UsersLayout />
      </RouteView.Match>
    </RouteView>
  </RouterProvider>
</template>

<!-- UsersLayout.vue -->
<template>
  <h1>Users</h1>
  <RouteView nodeName="users">
    <RouteView.Match segment="list">
      <UsersList />
    </RouteView.Match>
    <RouteView.Match segment="profile">
      <UserProfile />
    </RouteView.Match>
  </RouteView>
</template>
```

### keepAlive with Lifecycle Hooks

```vue
<template>
  <RouteView nodeName="" keepAlive>
    <RouteView.Match segment="users">
      <UsersPage />
    </RouteView.Match>
    <RouteView.Match segment="settings">
      <SettingsPage />
    </RouteView.Match>
  </RouteView>
</template>

<!-- UsersPage.vue — state preserved across navigations -->
<script setup lang="ts">
import { onActivated, onDeactivated, ref } from "vue";

const scrollPosition = ref(0);

onActivated(() => {
  window.scrollTo(0, scrollPosition.value);
});

onDeactivated(() => {
  scrollPosition.value = window.scrollY;
});
</script>
```

### Handler Errors

A `<Link>` `@click` handler, the `useRouteEnter` handler and `RouterErrorBoundary`'s `onError` are called by the adapter, not by Vue. A synchronous throw and a rejected promise from any of them go to Vue's error pipeline — an ancestor's `onErrorCaptured`, then `app.config.errorHandler` — as if Vue had called the handler. The info string is the one Vue passes for the same error code — in a development build `"native event handler"` for `<Link>`, `"watcher callback"` for `onError`, and for `useRouteEnter` `"mounted hook"` at mount, `"activated hook"` when a component that mounted asleep fires as its kept-alive branch first wakes, and `"watcher callback"` after that — and the instance is the `Link`, the component that called `useRouteEnter`, or the `RouterErrorBoundary`.

`RouteEnterHandler` and `onError` are typed to return `unknown`, so `@typescript-eslint/no-misused-promises` does not report an `async` function in either slot. Return the promise rather than drop it: `() => void save()` hands the adapter nothing, and its rejection goes unhandled.

A failing `@click` handler does not stop the click: the other handlers of an array still run, and the Link navigates. Its error is reported after that, and an `errorHandler` can tell:

- one that navigates to an error page has the last word, but a target without async guards has already committed, so history keeps an entry for it;
- `router.getState()` may already return the Link's target;
- from Vue 3.5.45 on, an `onErrorCaptured` in a page that the navigation has unmounted is skipped, while a boundary above `RouteView` still sees the error.

With no `errorHandler`, a development build logs a failing `@click` handler — Vue's warning, then `console.error` — and does not rethrow it, while `useRouteEnter` and `onError` get Vue's default for a hook or a watch callback: the warning, then a rethrow.

---

## Server-Side Rendering

`@real-router/vue` is SSR-ready without a separate entry. The same `RouterProvider`, `RouteView`, `Link`, and composables work under `vue/server-renderer` — Vue's SSR `renderToString` / `renderToWebStream` consume the component tree as-is.

Four reference implementations in the monorepo, each a Vue port of the React counterpart with **zero changes to `@real-router/vue` or `@real-router/ssr-data-plugin`**:

| Example | Mode | Highlights |
| --- | --- | --- |
| [`vue/ssr-examples/ssr/`](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssr) | Classical SSR | `renderToString`, cookie-based DI + `canActivate` guards, `?sort` query params, nested-route loaders, loader rejection → 500 |
| [`vue/ssr-examples/ssr-streaming/`](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssr-streaming) | Streaming SSR | `renderToWebStream` + `<Suspense>` + `async setup()`, `onErrorCaptured` boundary |
| [`vue/ssr-examples/ssg/`](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssg) | Static site generation | `getStaticPaths()` + dynamic `entries`, per-route meta tags, `404.html`, `sitemap.xml` |
| [`vue/ssr-examples/ssr-mixed/`](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssr-mixed) | Per-route SSR strategy | `ssr-data-plugin`'s per-route `ssr` config from one `entry-server.ts`: a full render, `ssr: false`, `"data-only"` and a function that picks the mode |

`ssr/e2e/ssr-boundaries.spec.ts` covers `<ClientOnly>` and `<ServerOnly>`.

### Server entry shape

```ts
import { UNKNOWN_ROUTE } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { serializeRouterState } from "@real-router/ssr-utils";
import { RouterProvider } from "@real-router/vue";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";

export async function render(url: string, ctx: { currentUser: User | null }) {
  const router = cloneRouter(baseRouter, ctx);
  router.usePlugin(ssrDataPluginFactory(loaders));

  try {
    const state = await router.start(url);
    const app = createSSRApp({
      render: () => h(RouterProvider, { router }, { default: () => h(App) }),
    });
    const html = await renderToString(app);

    return {
      html,
      ssrJson: serializeRouterState(state),
      statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200,
    };
  } finally {
    router.dispose();
  }
}
```

### Client entry shape

```ts
import { browserPluginFactory } from "@real-router/browser-plugin";
import { hydrateRouter } from "@real-router/ssr-utils";
import { RouterProvider } from "@real-router/vue";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { createSSRApp, h } from "vue";

const router = createAppRouter({ currentUser: getCurrentUserFromDocument() });
router.usePlugin(browserPluginFactory(), ssrDataPluginFactory(loaders));

const ssrState = window.__SSR_STATE__;
await (ssrState ? hydrateRouter(router, ssrState) : router.start());

createSSRApp({
  render: () => h(RouterProvider, { router }, { default: () => h(App) }),
}).mount("#root");
```

### Vue-specific gotchas under SSR

- **Per-request `createSSRApp(...)`**. Never reuse a Vue app instance across requests — `RouterProvider`'s `provide()` lives on the app instance, and the router clone is per-request anyway.
- **Composables return `Ref`s on the server too**. Read with `.value` (`route.value.context.data`, not `route.context.data`).
- **`<Suspense>` in Vue 3 SSR is blocking**, not out-of-order. The render of content placed *after* a `<Suspense>` boundary waits for all `async setup()` children inside the boundary to resolve before any subsequent HTML is emitted. Streaming still helps TTFB by emitting the shell before the boundary, but you don't get React-style "fallback now, real content later" islands. See [Streaming SSR](./Streaming-SSR#vue-counterpart) for the full comparison.
- **Hydration ordering**. `await hydrateRouter(router, ssrState)` must complete *before* `createSSRApp(...).mount("#root")` — otherwise the first render reads an unstarted router: `useRoute()` throws, and Vue logs hydration mismatches.
- **SSG entry-client picks the factory**. In SSG, the client may also run during dev (no SSR content present); detect with `rootElement.firstElementChild ? createSSRApp(...) : createApp(...)` and the same `mount()` call works in both modes.

For deeper coverage — `serializeRouterState` semantics, recovery patterns, what hydration takes from the payload — see [SSR](./ssr) and [SSR Hydration](./SSR-Hydration).

---

## Lazy Loading with Suspense

Use Vue's `defineAsyncComponent` to code-split route components with automatic fallback rendering:

```vue
<template>
  <RouterProvider :router="router">
    <RouteView nodeName="">
      <RouteView.Match segment="dashboard" :fallback="() => h(Spinner)">
        <LazyDashboard />
      </RouteView.Match>
    </RouteView>
  </RouterProvider>
</template>

<script setup lang="ts">
import { defineAsyncComponent, h } from "vue";
import { RouterProvider, RouteView } from "@real-router/vue";
import Spinner from "./Spinner.vue";

const LazyDashboard = defineAsyncComponent(() => import("./Dashboard.vue"));
</script>
```

The `fallback` prop on `Match` — and on `Self` — takes a `VNode` or a function that returns one, where [RouteView](./RouteView)'s prop tables show React's `ReactNode`; a component object is neither, and renders as `[object Object]`. It displays while the async component loads; without it, no `<Suspense>` is added. Combine with `<Suspense>` for more control:

```vue
<template>
  <Suspense>
    <template #default>
      <LazyDashboard />
    </template>
    <template #fallback>
      <Spinner />
    </template>
  </Suspense>
</template>
```

---

> **Fire-and-forget navigation**: `Link` and `v-link` call `router.navigate().catch(() => {})` — a refusal the router expects, such as a guard's or a cancel, is silent, and any other error is logged once as `[router] Unexpected navigation error`, whether or not anything catches it. Use `router.navigate()` directly if you need error handling. Navigation errors still surface via `RouterErrorBoundary` (separate event subscription).

## `v-link` Directive

Vue custom directive to turn any element into a router link without wrapping in a `<Link>` component:

```vue
<template>
  <button v-link="{ name: 'home' }">Home</button>
  <li v-link="{ name: 'users.profile', params: { id: '123' } }">
    View Profile
  </li>
</template>

<script setup lang="ts">
import { vLink } from "@real-router/vue";
</script>
```

### LinkDirectiveValue

| Property  | Type                               | Description                                                |
| --------- | ---------------------------------- | ---------------------------------------------------------- |
| `name`    | `string`                           | Route name to navigate to (required)                       |
| `params`  | `Params`                           | Route parameters (optional)                                |
| `options` | `NavigationOptions`                | Navigation options like `replace` (optional) |

`v-link` also sets `cursor: pointer` on its element. `h()` takes no directive props, so a render function attaches it with `withDirectives`:

```ts
import { h, withDirectives } from "vue";
import { vLink } from "@real-router/vue";

const homeLink = withDirectives(h("a", "Home"), [[vLink, { name: "home" }]]);
```

To use `v-link` in templates without importing it, register it app-wide with `app.directive("link", vLink)`.

The route opens after the handlers of the element and of what is inside it, and stays closed if one of them has `.prevent`, or calls `preventDefault()` — see [Which clicks the router takes](./Link#which-clicks-the-router-takes):

```vue
<template>
  <li v-link="{ name: 'users.profile', params: { id: user.id } }">
    {{ user.name }}
    <button @click.prevent="follow(user)">Follow</button>
  </li>
</template>
```

### The router it navigates

A click or <kbd>Enter</kbd> navigates the router of the nearest provider above the element: the one that `useRouter()` returns to a component in that place, and that `<Link>` navigates there.

```vue
<template>
  <RouterProvider :router="page">
    <a v-link="{ name: 'home' }">Home</a>
    <!-- navigates `page` -->

    <RouterProvider :router="widget">
      <a v-link="{ name: 'home' }">Home</a>
      <!-- navigates `widget` -->
    </RouterProvider>
  </RouterProvider>
</template>
```

A library can show content outside your app, as a toast or a grid cell does. A link there navigates the router of the component that wrote it. If no provider is above that component either, the link takes the router of the provider around it on the page or, outside them all, of the provider mounted last when the link mounted or got its latest value. On a page with no provider at all `v-link` throws `v-link directive requires a RouterProvider ancestor` when it mounts; an app with [`createRouterPlugin`](#createrouterplugin--plugin-installation) counts as a provider.

---

## `createRouterPlugin` — Plugin Installation

Standard `app.use()` pattern as an alternative to `<RouterProvider>`:

```typescript
import { createApp } from "vue";
import { createRouterPlugin } from "@real-router/vue";

const app = createApp(App);
app.use(createRouterPlugin(router));
```

All composables, the `v-link` directive, and `<RouteView>` work the same way — `app.provide()` resolves the same way as component-level `provide()` — with one difference: the plugin subscribes at `app.use()`, so a navigation made between `app.use()` and `app.mount()` is the one the first render's `useRouteEnter` fires for, while `<RouterProvider>` subscribes in its own `setup()`, gives that render no `previousRoute`, and nothing fires. `<RouterProvider>` remains available for advanced cases (multiple routers, scoped routing, testing).

---

## RouterErrorBoundary

Declarative error handling for navigation errors. Shows a fallback alongside children when a navigation error occurs (guard rejections, route not found, and other transition errors).

> **`fallback` is a render-function prop, not a `<template #fallback>` slot.** The component invokes `props.fallback(error, resetError)` inside `setup()`; passing it as a slot would trigger a Vue "Missing required prop: fallback" warning and render nothing. Children of `<RouterErrorBoundary>` go into the `default` slot and are always rendered; the fallback is appended only while an error is active.

SFC template — pass `fallback` as a prop (typically via a `<script setup>` render function):

```vue
<template>
  <RouterErrorBoundary :fallback="errorFallback" :onError="handleError">
    <nav>
      <Link routeName="home">Home</Link>
      <Link routeName="admin">Admin (guarded)</Link>
    </nav>
  </RouterErrorBoundary>
</template>

<script setup lang="ts">
import { h } from "vue";
import { RouterErrorBoundary, Link } from "@real-router/vue";
import { RouterError } from "@real-router/core";

function errorFallback(error: RouterError | Error, resetError: () => void) {
  return h("div", { class: "error-toast" }, [
    error instanceof RouterError ? error.code : error.name,
    h("button", { onClick: resetError }, "×"),
  ]);
}

function handleError(error: RouterError | Error) {
  analytics.track("navigation_error", {
    code: error instanceof RouterError ? error.code : error.name,
  });
}
</script>
```

With `h()` only:

```typescript
import { defineComponent, h } from "vue";
import { RouterErrorBoundary, Link } from "@real-router/vue";
import { RouterError } from "@real-router/core";

const Navigation = defineComponent({
  setup() {
    const errorFallback = (error: RouterError | Error, resetError: () => void) =>
      h("div", { class: "error-toast" }, [
        error instanceof RouterError ? error.code : error.name,
        h("button", { onClick: resetError }, "×"),
      ]);

    return () =>
      h(
        RouterErrorBoundary,
        { fallback: errorFallback },
        {
          default: () => [
            h(Link, { routeName: "home" }, { default: () => "Home" }),
            h(Link, { routeName: "admin" }, { default: () => "Admin" }),
          ],
        },
      );
  },
});
```

The fallback renders **alongside** children — links remain interactive while the error is showing. The error clears automatically on the next successful navigation.

See [RouterErrorBoundary](./RouterErrorBoundary) for full API reference.

---

## See Also

- [RouterProvider](./RouterProvider) · [Link](./Link) · [RouteView](./RouteView)
- [useRouter](./useRouter) · [useRoute](./useRoute) · [useRouteNode](./useRouteNode) · [useNavigator](./useNavigator) · [useRouteUtils](./useRouteUtils) · [useRouterTransition](./useRouterTransition)
- [@real-router/sources](./sources-package) — subscription layer used internally
- [Building a Framework Adapter](./sources-adapter-guide) — how adapters work
