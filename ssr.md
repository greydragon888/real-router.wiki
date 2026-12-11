# Server-Side Rendering

Real-router's core has no browser dependencies — no `window`, no `history`, no DOM. This isn't an accident; it's a design choice that makes SSR work naturally. There's no "SSR mode" to enable, no framework-specific adapter to install. The same router, the same guards, the same plugins — they just work on the server.

This guide explains the mental model, the primitives you need, and the patterns that connect them.

---

## Why It Works

Most routers are built around browser APIs. They read `window.location`, push to `history`, listen to `popstate`. When you want SSR, they need escape hatches — mock browsers, special render modes, conditional imports.

Real-router inverts this. The core router operates on **data**: you give it a path string, it gives you a state object. Browser integration is a plugin (`browser-plugin`), not a core concern. On the server, you skip the plugin and pass the URL directly:

```typescript
// Server — no browser APIs needed
const state = await router.start("/users/42");
// => { name: "users.profile", params: { id: "42" }, search: {}, path: "/users/42" }
```

Everything that works on the client — [guards](./guards), [dependency injection](./getDependency), [plugins](./plugin-architecture) — works identically on the server. No conditional logic, no platform checks.

---

## The Three Primitives

SSR with real-router uses three operations. All exist in the core — nothing extra to install.

### 1. `cloneRouter(router, deps?, opts?)` — Per-Request Isolation

Every HTTP request needs its own router instance. You don't want request A's state leaking into request B. `cloneRouter` creates an independent copy that shares route definitions but has its own state, guards, and dependencies. The third argument carries per-clone overrides beyond dependencies — today `{ logger }`, merged over the base's resolved logger config, which is how a per-request `traceId` reaches the clone's log callback; see [clone](./clone):

```typescript
import { cloneRouter } from "@real-router/core/api";
import express from "express";

const app = express();

// Created once at server startup
const baseRouter = createRouter(routes, {
  defaultRoute: "home",
  allowNotFound: true,
});

// Per-request handler
app.get("/{*path}", async (req, res) => {
  const router = cloneRouter(baseRouter, {
    isAuthenticated: checkAuth(req),
  });
  // ... render ... dispose
});
```

The second argument merges dependencies into the clone. This is how you inject per-request context — auth state, user locale, feature flags — into guards and plugins without global mutable state.

> **SSR safety rule.** `cloneRouter` shallow-merges dependencies. Values stored in `baseRouter.dependencies` (DB clients, loggers, config) are shared **by reference** with every clone — that's how singleton pooling works. Per-request mutable state — `currentUser`, `traceId`, `sessionId` — **must** go through the second argument, not into `baseRouter.dependencies`. Cross-request data leaks are only possible when this rule is violated. See [cloneRouter — SSR multi-tenancy](./clone#ssr-multi-tenancy--dependency-reference-sharing) for the full sharing semantics.

See [cloneRouter](./clone) for full API details.

### 2. `router.start(url)` — Route Resolution

`start()` takes a URL path, matches it against the route tree, runs [activation guards](./guards), and returns the resolved state. On the server, this is your entry point:

```typescript
const state = await router.start(req.originalUrl);
// state.name => "users.profile"
// state.params => { id: "42" }
```

If guards block (e.g., auth required), `start()` rejects with `CANNOT_ACTIVATE` — you catch it and redirect. Except in the one build [start → Guarantees](start#guarantees) names, the router logs nothing for a `start()` rejection your code catches, so rethrow what you do not map:

```typescript
try {
  const state = await router.start(url);
  // render...
} catch (error) {
  const refused =
    error instanceof RouterError && error.code === errorCodes.CANNOT_ACTIVATE;

  if (!refused) throw error;

  res.redirect("/");
}
```

If `allowNotFound: true` and the URL doesn't match any route, `start()` resolves with `UNKNOWN_ROUTE` — you return HTTP 404:

```typescript
import { UNKNOWN_ROUTE } from "@real-router/core";

const statusCode = state.name === UNKNOWN_ROUTE ? 404 : 200;
```

See [start](./start) for full API details.

### 3. `router.dispose()` — Cleanup

After rendering, dispose the per-request router. This tears down all plugins, removes interceptors, and releases resources:

```typescript
try {
  const state = await router.start(url);
  const html = renderToString(<App />);
  res.send(html);
} finally {
  router.dispose(); // always clean up
}
```

Always use `finally` — you want cleanup even if rendering throws.

---

## Guards in SSR

[Guards](./guards) work identically on server and client. The key pattern is **dependency injection**: define the guard once, inject different values per environment.

### Route Config

```typescript
import type { Route } from "@real-router/core";

const routes: Route<{ isAuthenticated: boolean }>[] = [
  {
    name: "dashboard",
    path: "/dashboard",
    canActivate: (_router, getDep) => () => getDep("isAuthenticated") === true,
  },
];
```

The guard calls `getDep("isAuthenticated")` — it doesn't know or care where the value comes from.

### Server: Inject from Request

```typescript
const router = cloneRouter(baseRouter, {
  isAuthenticated: checkAuth(req), // from cookie, session, JWT
});
```

### Client: Inject from Browser State

```typescript
const router = createAppRouter({
  isAuthenticated: document.cookie.includes("auth=1"),
});
```

Same guard factory, same route config, different dependency values. No `if (typeof window !== 'undefined')` anywhere.

---

## Data Loading

Routes often need data before rendering — a user profile, a list of items, page metadata. The [`@real-router/ssr-data-plugin`](./ssr-data-plugin) handles this via a `start()` [interceptor](./plugin-architecture#intercepting-start):

```typescript
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import type { DataLoaderFactoryMap } from "@real-router/ssr-data-plugin";

// Each entry is a factory; the loader it returns receives { params, search }
const loaders: DataLoaderFactoryMap = {
  "users.profile": () => async ({ params }) => fetchUser(params.id),
  "users.list": () => async () => fetchUsers(),
};

router.usePlugin(ssrDataPluginFactory(loaders));

const state = await router.start(url); // route resolved + data loaded
const data = state.context.data; // written by the plugin's start interceptor
```

The interceptor wraps `start()`: after route resolution, it calls the matching loader and writes the result to `state.context.data`. By the time the `start()` promise resolves, data is available on the returned state object.

**SSR-only by design.** The plugin does not intercept `navigate()`. Client-side data fetching is the application's responsibility — React Query, Suspense, `useEffect`, or whatever fits your stack.

See [ssr-data-plugin](./ssr-data-plugin) for full API and configuration.

Data that lives in a store loads in the route hooks of [`lifecycle-plugin`](./lifecycle-plugin) instead, on the server as in the browser, and the server waits for the store before it renders: [Data Loading § Store-Backed Data](./Data-Loading#store-backed-data).

---

## State Serialization

After server rendering, the client needs the resolved State to hydrate without re-running the resolution pipeline against `window.location`. Use `serializeRouterState` from `@real-router/ssr-utils` to produce an XSS-safe JSON payload:

```typescript
import { serializeRouterState } from "@real-router/ssr-utils";

const state = await router.start(req.url);
const script = `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`;
```

`serializeRouterState`:

- Strips `state.transition` (per-navigation `TransitionMeta` — regenerated on commit, meaningless after hydration).
- Keeps `state.name`, `state.params`, `state.search`, `state.path`, and `state.context` (so plugin context namespaces — including `state.context.data` written by `ssr-data-plugin` — travel to the client).
- Inherits XSS escaping (`<`, `>`, `&` → unicode) from `serializeState`. Safe to embed inside `<script>`.

The lower-level `serializeState(value)` is also available for arbitrary data (e.g. a separate Redux/Zustand store snapshot) — use it when you transport something that isn't a router State.

---

## Client Hydration

On the client, create a fresh router (not a clone — the server's router was disposed), add `browser-plugin` for URL sync, and pass the server-injected payload to `hydrateRouter`:

```typescript
import { browserPluginFactory } from "@real-router/browser-plugin";
import { hydrateRouter } from "@real-router/ssr-utils";

declare global { interface Window { __SSR_STATE__?: { path: string } } }

const router = createAppRouter({
  isAuthenticated: document.cookie.includes("auth=1"),
});

router.usePlugin(browserPluginFactory());

const ssrState = window.__SSR_STATE__;
if (ssrState) {
  await hydrateRouter(router, ssrState);
} else {
  await router.start();  // dev / no SSR payload — browser-plugin injects window.location
}

hydrateRoot(document.getElementById("root")!, <App />);
```

`hydrateRouter` extracts `state.path` from the payload and delegates to `router.start(state.path)` — `matchPath`/`forwardState`/`buildPath` re-run on the client; for URL-deterministic interceptors the result matches the server snapshot exactly. No hydration mismatch.

The key invariant: **`router.start()` (or `hydrateRouter`) must complete before `hydrateRoot`** so the first React render reads the resolved state.

For the full hydration contract, recovery patterns, and `state.context` rehydration tactics, see [SSR Hydration](./SSR-Hydration).

---

## Framework Integration

### React

`RouterProvider` and all hooks use `useSyncExternalStore` — SSR-safe by design. `RouteView` works in `renderToString()` too: the `Activity` wrapper (used for `keepAlive` on the client) renders children transparently during SSR.

```tsx
import { RouterProvider, RouteView, Link } from "@real-router/react";

function App() {
  return (
    <RouterProvider router={router}>
      <nav>
        <Link routeName="home">Home</Link>
        <Link routeName="users.list">Users</Link>
      </nav>
      <RouteView nodeName="">
        <RouteView.Match segment="home">
          <Home />
        </RouteView.Match>
        <RouteView.Match segment="users">
          <UsersLayout />
        </RouteView.Match>
        <RouteView.NotFound>
          <NotFound />
        </RouteView.NotFound>
      </RouteView>
    </RouterProvider>
  );
}
```

No special SSR components. No conditional rendering. The same component tree works on both server and client.

### Vue 3

`@real-router/vue` is SSR-friendly without a dedicated entry point. `RouterProvider`, `RouteView`, `Link`, and composables (`useRoute`, `useRouter`, `useRouteNode`) work under `vue/server-renderer`'s `renderToString` / `renderToWebStream` exactly as they do in the browser — no `typeof window` shims in your app code, no separate import path. (Internally `RouterProvider` skips the client-only `v-link` directive-stack push on the server to avoid a per-request router leak; this is invisible to your code.)

```ts
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { RouterProvider } from "@real-router/vue";

const app = createSSRApp({
  render: () => h(RouterProvider, { router }, { default: () => h(App) }),
});

const html = await renderToString(app);
```

Caveats specific to Vue:

- **Per request, `createSSRApp(...)`** — never reuse a Vue app across requests; `RouterProvider`'s `provide()` is scoped to the app, and the router clone is per-request anyway.
- **Composables return `Ref`s** — read with `.value` on the server too: `route.value.context.data`, not `route.context.data`.
- **`<Suspense>` in Vue 3 SSR is blocking**, not out-of-order. See [Streaming SSR — Vue Counterpart](./Streaming-SSR#vue-counterpart) for what that means in practice.
- **Hydration boundary** — call `await hydrateRouter(router, ssrState)` *before* `createSSRApp(...).mount("#root")` so the first render reads the resolved state.

---

## Full SSR Flow

```
Server (per request):
  cloneRouter(base, deps)
    → usePlugin(ssrDataPluginFactory(loaders))
    → start(url)
      → route matched → guards run → state resolved → data loaded
    → renderToString(<RouterProvider><App /></RouterProvider>)
    → serializeRouterState(state) → embed in HTML <script>
    → dispose()

Client (once):
  createRouter(routes, deps)
    → usePlugin(browserPluginFactory())
    → hydrateRouter(router, window.__SSR_STATE__)
      → router.start(state.path) ← matchPath re-runs, deterministic on URL
    → hydrateRoot(<RouterProvider><App /></RouterProvider>)
```

---

## What You Don't Need

| Common SSR concern                 | Real-router's answer                                       |
| ---------------------------------- | ---------------------------------------------------------- |
| SSR mode / config flag             | None — core is platform-agnostic by default                |
| Mock browser for server            | None — `start(url)` takes a string, no browser needed      |
| Framework-specific SSR adapter     | None — `RouterProvider` uses `useSyncExternalStore`        |
| Special SSR components             | None — `RouteView`, `Link`, hooks work in `renderToString` |
| Request isolation mechanism        | `cloneRouter()` — built into core                          |
| Data loading framework integration | `ssr-data-plugin` — optional, uses standard interceptors   |

---

## Static Site Generation (SSG)

SSG is SSR at build time — instead of rendering per request, you pre-render all routes once and deploy static HTML files. Real-router provides `getStaticPaths()` in `@real-router/ssr-utils` to enumerate all leaf routes:

```typescript
import { getStaticPaths } from "@real-router/ssr-utils";

const paths = await getStaticPaths(router, {
  "users.profile": async () => [
    { params: { id: "1" } },
    { params: { id: "2" } },
    { params: { id: "3" } },
  ],
});
// → ["/", "/users/1", "/users/2", "/users/3"] (leaf routes only — "users" has a child)
```

`getStaticPaths` walks the route tree, finds all leaf routes (routes with no children), and builds their URLs. For static routes (no parameters), paths are built directly. For dynamic routes you provide an `entries` map, and each entry names its CHANNELS — `params` for path slots (`:id`), `search` for `?`-declared query names, both optional, so a route like `/doc/:id?rev` uses both. A key that cannot reach the URL — the wrong channel, or one the route declares nowhere that the active `queryParamsMode` will not print — throws instead of silently generating the same page for every entry that differs only in it. So do a key the route's `decodeParams` drops and a key the URL loses to another route (a static `/about` takes the URL `/:slug` builds for `about`), except, under `"loose"`, a path param whose name the entry's `search` also carries ([#3160](https://github.com/greydragon888/real-router/issues/3160)); a value in `search` the query format prints as no key, such as an empty array or `null` under `nullFormat: "hidden"`, counts as absence, as `undefined` does.

### SSG Build Script

The build script is a loop over `getStaticPaths` output — typically ~30 lines:

```typescript
const paths = await getStaticPaths(router, entries);

for (const url of paths) {
  const ssgRouter = cloneRouter(baseRouter);
  ssgRouter.usePlugin(ssrDataPluginFactory(loaders));

  await ssgRouter.start(url);
  const html = renderToString(<RouterProvider router={ssgRouter}><App /></RouterProvider>);

  writeFileSync(`dist${url === "/" ? "/index.html" : `${url}/index.html`}`, html);
  ssgRouter.dispose();
}
```

### Client Hydration

Client entry detects SSG content and hydrates instead of fresh-rendering:

```typescript
const rootElement = document.querySelector("#root")!;
const app = <RouterProvider router={router}><App /></RouterProvider>;

if (rootElement.firstElementChild) {
  hydrateRoot(rootElement, app);   // SSG build — hydrate
} else {
  createRoot(rootElement).render(app); // dev mode — fresh render
}
```

See the [SSG Example](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssg) for a complete working setup with React + Vite, or the [Vue SSG Example](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssg) for the same flow with Vue 3 (`createSSRApp` + `vue/server-renderer`).

---

## See Also

- [SSR Hydration](./SSR-Hydration) — `serializeRouterState` + `hydrateRouter` contract
- [Core Concepts](./core-concepts) — Route tree, state, transitions
- [Guards](./guards) — Activate/deactivate guards, execution order
- [Plugin Architecture](./plugin-architecture) — Hooks, interceptors, `extendRouter`
- [cloneRouter](./clone) — Per-request router cloning
- [ssr-data-plugin](./ssr-data-plugin) — Per-route data loading API
- [start](./start) — Router start method
- React examples:
  - [SSR](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr) — classical `renderToString` with cookie auth, query params, nested loaders
  - [Streaming SSR](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-streaming) — React 19 `renderToReadableStream` with out-of-order `<Suspense>` placeholders
  - [SSG](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssg) — build-time `renderToString` per route, `getStaticPaths`, `sitemap.xml`
  - [RSC](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-rsc) — React Server Components via `@vitejs/plugin-rsc`
  - [Mixed SSR](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-mixed) — the per-route `ssr` config of `ssr-data-plugin`: full, client-only, data-only and the function form on one server entry
  - [Store-backed SSR](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-store) — `lifecycle-plugin` hooks load into a store of the request's own, and the server waits for it under `withTimeout`
- Vue examples (Vue 3 ports of the same patterns, zero changes to `@real-router/vue` or `@real-router/ssr-data-plugin`):
  - [SSR](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssr) — Vue `renderToString` with the same auth + nested-loader matrix as the React example
  - [Streaming SSR](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssr-streaming) — Vue 3 `renderToWebStream` + `<Suspense>` + `async setup()` (blocking Suspense — see [Streaming SSR](./Streaming-SSR) for the differences)
  - [SSG](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssg) — same `getStaticPaths` + `meta.ts` + `sitemap.xml` flow with Vue
  - [Mixed SSR](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/ssr-examples/ssr-mixed) — the same per-route `ssr` config as the React example
