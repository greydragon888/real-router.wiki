# SSR Hydration

> Transport server-resolved State to the client for hydration

## Why

In SSR, the server resolves a URL into a State (running `matchPath`, `forwardState`, `buildPath`) and renders HTML. The client needs to commit the same State on hydration so that the first React/Vue render matches server-rendered HTML.

`hydrateRouter` starts the client's router at the server's `state.path`, and `start(path)` deterministically reproduces the server's State there, **provided your interceptors are deterministic on URL alone**. If they read async client-only state (auth that loads asynchronously, A/B group from a non-cookie source, persistent params from localStorage), that's a design issue: server and client must see the same input given the same URL, otherwise hydration mismatches will appear regardless of how you start the router. What the URL does not show comes from the payload: each `params` or `search` key the payload holds and the State its path matches lacks takes the payload's value, so a key a route's `encodeParams` leaves out of the URL is hydrated as the server rendered it. A reload has only the URL and does not keep such a key ([Route](./Route#a-value-the-url-does-not-show-does-not-survive-a-reload)). A payload whose State its route cannot print gives nothing, and one `warn` says so: `encodeParams` that expects a `Date` throws on the string JSON made of it, unless a [serializer pair](#non-json-types-via-devalue--superjson) keeps the type.

Hydration writes no URL of its own: the address bar keeps the URL the browser opened, as a `start()` at that URL would leave it. When that URL shows another State than the server's — a page built once and served for `/products?page=2`, a hash route the server never receives — the first render still shows the server's State, and the router then moves to the address: see [Completing hydration](#completing-hydration).

This page covers three helpers of `@real-router/ssr-utils` for the SSR transport layer:

| Helper                                            | Purpose                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| `serializeRouterState(state, options?)`           | XSS-safe JSON of State, strips per-navigation `transition` meta. `options.serialize` plugs a custom serializer (`devalue.stringify` / `superjson.stringify`) for non-JSON types — see [Non-JSON types](#non-json-types-via-devalue--superjson). |
| `serializeState(data, options?)`                  | XSS-safe JSON of data for a `<script>` — a store's snapshot, say ([Data in a Store](#data-in-a-store)). `options.serialize` plugs a custom serializer the same way. |
| `hydrateRouter(router, source, options?)`         | Parses JSON (if string) and starts the router on the server's State; when a URL plugin's address shows another State, adds `router.completeHydration()`, which moves the router there after the first render. `options.deserialize` matches the custom serializer (`devalue.parse` / `superjson.parse`). |

## Quick Start

### Server (`entry-server.tsx`)

```tsx
import { UNKNOWN_ROUTE } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { RouterProvider } from "@real-router/react";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { serializeRouterState } from "@real-router/ssr-utils";
import { renderToString } from "react-dom/server";

export async function render(url: string, ctx: RenderContext) {
  const router = cloneRouter(baseRouter, ctx);
  router.usePlugin(ssrDataPluginFactory(loaders));

  try {
    const state = await router.start(url);
    const html = renderToString(
      <RouterProvider router={router}>
        <App />
      </RouterProvider>,
    );

    return {
      html,
      // Inject server-resolved State for client hydration
      script: `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`,
      statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200,
    };
  } finally {
    router.dispose();
  }
}
```

### Client (`entry-client.tsx`)

```tsx
import { browserPluginFactory } from "@real-router/browser-plugin";
import { RouterProvider } from "@real-router/react";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { hydrateRouter } from "@real-router/ssr-utils";
import { hydrateRoot } from "react-dom/client";

declare global {
  interface Window {
    // the object injected raw, or the string a custom serializer produced
    __SSR_STATE__?: string | { path: string };
  }
}

const router = createAppRouter({ /* client deps */ });
// The server's route entries: hydration takes context.data from the payload
router.usePlugin(browserPluginFactory(), ssrDataPluginFactory(loaders));

const ssrState = window.__SSR_STATE__;

if (ssrState) {
  await hydrateRouter(router, ssrState);
} else {
  await router.start();
}

// The same tree the server rendered — the provider included
hydrateRoot(
  document.getElementById("root")!,
  <RouterProvider router={router}>
    <App />
  </RouterProvider>,
);
```

`hydrateRouter` starts the router on the server's State after handing the parsed state to the SSR loader plugins, so they reuse the server's data on that first start, and `<RouterProvider>` takes the [step that completes hydration](#completing-hydration) after its first render. A bare `start` resolves the same route but skips the hand-off, the keys the URL does not show and the step:

```ts
await router.start(JSON.parse(rawJson).path); // same route — but the SSR loaders run again
```

### Same flow in Vue 3

The hydration contract is framework-agnostic — `serializeRouterState` and `hydrateRouter` know nothing about React. The Vue 3 version just swaps the renderer and the mount call:

```ts
// entry-server.ts
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { RouterProvider } from "@real-router/vue";

export async function render(url: string, ctx: RenderContext) {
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
      script: `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`,
      statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200,
    };
  } finally {
    router.dispose();
  }
}
```

```ts
// entry-client.ts
import { createSSRApp, h } from "vue";
import { hydrateRouter } from "@real-router/ssr-utils";
import { RouterProvider } from "@real-router/vue";

const router = createAppRouter({ /* client deps */ });
// The server's route entries: hydration takes context.data from the payload
router.usePlugin(browserPluginFactory(), ssrDataPluginFactory(loaders));

const ssrState = window.__SSR_STATE__;
if (ssrState) {
  await hydrateRouter(router, ssrState);
} else {
  await router.start();
}

createSSRApp({
  render: () => h(RouterProvider, { router }, { default: () => h(App) }),
}).mount("#root");
```

The same invariant holds: `await hydrateRouter(...)` must complete *before* `mount("#root")`, otherwise Vue's first render reads an unstarted router: `useRoute()` throws, and Vue logs hydration mismatches. See [Vue Integration — Server-Side Rendering](./Vue-Integration#server-side-rendering) for Vue-specific gotchas (per-request `createSSRApp`, blocking `<Suspense>` in SSR, SSG dev-mode factory detection).

### Same flow in Solid

The hydration contract is identical for Solid; what changes is the renderer (`solid-js/web`) and the mandatory `generateHydrationScript()` injection that Solid requires in `<head>` ahead of the body:

```tsx
// entry-server.tsx
import { generateHydrationScript, renderToString } from "solid-js/web";
import { RouterProvider } from "@real-router/solid";

export async function render(url: string, ctx: RenderContext) {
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
      script: `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`,
      statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200,
    };
  } finally {
    router.dispose();
  }
}
```

```tsx
// entry-client.tsx
import { hydrate } from "solid-js/web"; // separate function, NOT render(...)
import { hydrateRouter } from "@real-router/ssr-utils";
import { RouterProvider } from "@real-router/solid";

const router = createAppRouter({ /* client deps */ });
// The server's route entries: hydration takes context.data from the payload
router.usePlugin(browserPluginFactory(), ssrDataPluginFactory(loaders));

const ssrState = window.__SSR_STATE__;
if (ssrState) {
  await hydrateRouter(router, ssrState);
} else {
  await router.start();
}

hydrate(
  () => (
    <RouterProvider router={router}>
      <App />
    </RouterProvider>
  ),
  document.querySelector("#root")!,
);
```

Two ordering invariants combine on the client: `await hydrateRouter(...)` must complete *before* `hydrate(...)`, **and** the server must inject the `generateHydrationScript()` output into `<head>` before any body chunk that contains hydration markers. Without the script `_$HY` is undefined: `hydrate()` throws a `TypeError`, and under `renderToStream` each `<template id="...">` patch removes its placeholder and throws before inserting the content. See [Solid Integration — Server-Side Rendering](./Solid-Integration#server-side-rendering) for Solid-specific gotchas (`hydrate` ≠ `render`, `<RouteView.NotFound>` hydration-key gap, `vite-plugin-solid({ ssr: true })` requirement).

### Same flow in Svelte 5

The hydration contract is identical for Svelte 5; what changes is the renderer (`svelte/server.render`), the **separate** `hydrate()` function (Svelte 5 has no `mount({ hydrate: true })` opt-in), and the `head` field that ships `<svelte:head>` content from rendered components:

```ts
// entry-server.ts
import { render } from "svelte/server";
import App from "./App.svelte";

export async function renderPage(url: string, ctx: RenderContext) {
  const router = cloneRouter(baseRouter, ctx);
  router.usePlugin(ssrDataPluginFactory(loaders));

  try {
    const state = await router.start(url);

    // RenderOutput is `SyncRenderOutput & PromiseLike<SyncRenderOutput>` —
    // `await` covers both sync and async paths.
    const { head, body } = await render(App, { props: { router } });

    return {
      html: body,
      head,
      script: `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`,
      statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200,
    };
  } finally {
    router.dispose();
  }
}
```

```ts
// entry-client.ts
import { hydrate } from "svelte"; // ← separate function, NOT mount({ hydrate: true })
import { hydrateRouter } from "@real-router/ssr-utils";
import App from "./App.svelte";

const router = createAppRouter({ /* client deps */ });
// The server's route entries: hydration takes context.data from the payload
router.usePlugin(browserPluginFactory(), ssrDataPluginFactory(loaders));

const ssrState = window.__SSR_STATE__;
if (ssrState) {
  await hydrateRouter(router, ssrState);
} else {
  await router.start();
}

hydrate(App, { target: document.querySelector("#root")!, props: { router } });
```

The same invariant holds: `await hydrateRouter(...)` must complete *before* `hydrate(App, ...)`, otherwise the first render reads an unstarted router: `useRoute()` throws, and Svelte's hydration emits `[svelte] hydration_*` warnings. SSG dual-mode mount must branch explicitly (`if (firstElementChild) hydrate(...) else mount(...)`) — `mount({ hydrate: true })` does not exist in Svelte 5.

A second platform-specific constraint: do **not** override `resolve.conditions` in `vite.config.ts` (e.g. with `["development"]`). Vite's defaults include `"browser"` for client builds, which is what routes `import { hydrate } from "svelte"` to the client runtime. Replacing the default conditions makes the client build resolve to `index-server.js` and throw `lifecycle_function_unavailable` at boot. See [Svelte Integration — Server-Side Rendering](./Svelte-Integration#server-side-rendering) for Svelte-specific gotchas (`hydrate` ≠ `mount`, `{#await}` ships pending UI not real content, `<svelte:head>` head injection).

### Same flow in Angular 22

The hydration contract is identical for Angular 22, and each entry point declares its router, as in the flows above. `startServerRouter` in `main.server.ts` starts the router of each server render before Angular creates the application and writes the state it reached to Angular's `TransferState`; `provideClientRouter` in `main.ts` hydrates the browser's router from that state. Both come from `@real-router/angular/ssr`, which takes `@angular/ssr` 22.2.6 or later ([Angular Integration — Server-Side Rendering](./Angular-Integration#server-side-rendering) names the versions with Angular's full set of fixes for a client that closes its request early). The configuration `main.ts` and `main.server.ts` share provides no router. It does provide `provideClientHydration()`: without it in the server's configuration, the server writes no hydration data, and the browser renders the page again.

```ts
// main.server.ts — the server bootstrap accepts BootstrapContext
import { mergeApplicationConfig } from "@angular/core";
import { bootstrapApplication, type BootstrapContext } from "@angular/platform-browser";
import { startServerRouter } from "@real-router/angular/ssr";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { AppComponent } from "./app.component";
import { serverConfig } from "./app.config.server";

const baseRouter = createBaseRouter();

const bootstrap = async (context: BootstrapContext) =>
  bootstrapApplication(
    AppComponent,
    mergeApplicationConfig(
      serverConfig,
      await startServerRouter(context, {
        baseRouter,
        plugins: [ssrDataPluginFactory(loaders)],
        // The render's Request, or null in a render without one.
        deps: (request) => ({
          currentUser: parseCookies(request?.headers.get("cookie") ?? ""),
        }),
      }),
    ),
    context,
  );

export default bootstrap;
```

```ts
// server.ts — Express + AngularNodeAppEngine
import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  writeResponseToNodeResponse,
} from "@angular/ssr/node";
import express from "express";

export const app = express();
const angularApp = new AngularNodeAppEngine();

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch((error: unknown) => {
      // A closed request gets no answer and logs no error: the client is gone.
      if (req.signal.aborted) {
        return;
      }
      // A start that rejects rejects `startServerRouter`, the bootstrap
      // function and `handle()` with the same value. Translate it to a 302
      // redirect at the Express layer (Angular SSR has no built-in
      // redirect-on-guard hook).
      if ((error as { code?: string } | null)?.code === "CANNOT_ACTIVATE") {
        res.redirect(302, "/");
        return;
      }
      next(error);
    });
});

export const reqHandler = createNodeRequestHandler(app);
```

```ts
// main.ts — client entry; appConfig provides provideClientHydration()
import { mergeApplicationConfig } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { provideClientRouter } from "@real-router/angular/ssr";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";
import { AppComponent } from "./app.component";
import { appConfig } from "./app.config";

bootstrapApplication(
  AppComponent,
  mergeApplicationConfig(appConfig, {
    providers: [
      provideClientRouter({
        baseRouter: createBaseRouter(),
        plugins: [browserPluginFactory(), ssrDataPluginFactory(loaders)],
        deps: { currentUser: parseCookies(document.cookie) },
      }),
    ],
  }),
).catch((err: unknown) => console.error(err));
```

The same hydration invariant holds, and Angular keeps it without an external step. On the server the router has started, and its state is in `TransferState`, before `bootstrapApplication` runs. On the client the app initializer `provideClientRouter` registers awaits `hydrateRouter(...)` with that state before the first component renders, so `<route-view>` already sees the server's state when Angular claims the server-rendered DOM, and the step that [completes hydration](#completing-hydration) runs after the first render. When the browser's own guards refuse that state, the application renders [over a router that shows no page](./Angular-Integration#browser). A start that rejects on the server rejects the bootstrap function before the application exists, so Angular's `ErrorHandler` prints nothing, and `server.ts` answers the rejection's code. For SSG (build-time render), the `ssg-build.ts` script boots the same `server.mjs` in-process on a build-only port and `fetch`-es each URL, then writes static HTML — see [`examples/web/angular/ssr-examples/ssg/`](https://github.com/greydragon888/real-router/tree/master/examples/web/angular/ssr-examples/ssg) for the pattern.

A platform-specific constraint: `@angular/ssr` requires `@angular/router` (a peer dependency of it), with a stub `path: "**"` route to satisfy `@angular/ssr`'s URL matching pipeline; the actual app routing uses Real-Router via `<route-view>`, so `@angular/router` is purely a placeholder. See [Angular Integration — Server-Side Rendering](./Angular-Integration#server-side-rendering) for Angular-specific gotchas (`startServerRouter` + `provideClientRouter` vs `provideRealRouter` decision matrix, `BootstrapContext` requirement, renders without a request, configuration errors, `withRoutes` + `withAppShell` shape, `security.allowedHosts: ["localhost"]` requirement).

## What gets serialized

`serializeRouterState(state)` keeps:

- `state.name`
- `state.params` — path channel
- `state.search` — query channel
- `state.path` — canonical URL; hydration starts the client's router there
- `state.context` — plugin context namespaces (e.g. `state.context.data` from `ssr-data-plugin`)

`serializeRouterState(state)` strips:

- `state.transition` — per-navigation `TransitionMeta`. Regenerated on commit.
- Any namespace listed in `options.excludeContext` (second optional argument). Use this when a plugin populates `state.context.<ns>` with non-JSON-serializable values (e.g. `@real-router/rsc-server-plugin` writes a `ReactNode` to `state.context.rsc`):

  ```ts
  const json = serializeRouterState(state, { excludeContext: ["rsc"] });
  ```

XSS escapes (`<`, `>`, `&` → `\u003c`, `\u003e`, `\u0026`) are inherited from the underlying `serializeState`, so the JSON is safe to embed inside `<script>`.

## Reading server-side context payloads

`hydrateRouter` hands the parsed state to the SSR loader plugins: with `@real-router/ssr-data-plugin` registered on the client, the first start reuses the server's `state.context.data` instead of running the loader, when the payload describes the state the client commits ([the conditions](./ssr-data-plugin#the-payload-must-describe-the-state-it-hydrates)). When it does not, the loader runs, `start()` waits for it, and the plugin logs one `warn` that names the route and the reasons. Read the payload yourself when the data also belongs outside the router — a store, a cache:

```ts
const ssrState = window.__SSR_STATE__ as
  | { path: string; context?: { data?: unknown } }
  | undefined;

const initialData = ssrState?.context?.data;
// hand initialData to your store / cache / data layer

if (ssrState) await hydrateRouter(router, ssrState);
```

Outside the SSR loader plugins the router does not carry `state.context` across hydration — plugins write context on the client during their own lifecycle hooks. For server-rendered data that lives outside the router, manage it at the data layer (TanStack Query `dehydrate`/`hydrate`, store rehydration, or a plugin's own initial-data option); [Data in a Store](#data-in-a-store) shows a store.

## Completing hydration

The first render has to match the server's HTML, so the router starts on the server's State even when the address shows another one: a page built once and served for `/products?page=2`, a page a CDN caches whatever the query, a hash route the server never receives. With a URL plugin installed, `hydrateRouter` then commits the server's State without writing its URL and puts [`completeHydration()`](./ssr-utils#routercompletehydration) on the router. Called after the UI's first render, it moves the router to the State the address shows, in one navigation that replaces the entry.

The `<RouterProvider>` of the React, Preact, Solid, Vue and Svelte adapters calls it after its first render, and so does Angular's `provideRealRouter`, on which `provideClientRouter` builds: an application on an adapter calls nothing. An integration of your own calls it once the UI has rendered; until then the router stays on the server's State under the address the browser opened.

What the rest of the app sees of that navigation; a part not named here sees a navigation like any other:

- **Guards.** The target's `canActivate` guards run; the server's page is left without asking its `canDeactivate` guards. A refusal keeps the server's page: one `warn` of the router's logger says so, the promise `completeHydration()` returns rejects with it, and the address keeps what the browser opened until the next navigation. A guard that throws is logged as an error of the router instead.
- **Your own navigations** come first: the step waits for one that runs, and after one that commits elsewhere it moves nothing.
- **An address that cannot be read.** When a callback throws on the address — the route's `decodeParams`, for one — the promise rejects with that error, also after a navigation of yours has committed elsewhere. `onTransitionError` hears it, and an adapter's [`RouterErrorBoundary`](./RouterErrorBoundary) shows its fallback over the page the application went to, until the next navigation or a reset. For a value that is not the route's, throw [`noMatch()`](./noMatch) from `decodeParams` ([who hears and logs what](./ssr-utils#routercompletehydration)).
- **Route announcer and view transitions.** A commit that stays on the page the server rendered — the same route with the same params, the query taken from the address — belongs to the page load, and the adapters' announcer and view transitions skip it. A commit that moves to another page is a navigation to them.
- **Scroll restoration** saves no position on that commit: the position on screen belongs to the entry the browser opened.
- **SSR loader plugins** answer the navigation from the payload when the payload describes the State the address shows, and otherwise run the route's loader unless its mode is `"client-only"`.
- **Your own listeners** can tell it apart by `state.context.hydration`, set while they run: `{ completes: true, keepsPage }` (type `HydrationMark`, exported by `@real-router/ssr-utils`).

## Data in a Store

When the data lives in a store and the route hooks load it — [Data Loading § Server-Rendered Data](./Data-Loading#server-rendered-data) — the page carries two payloads: the router state and the store's snapshot. The client puts the snapshot into its store before the router starts.

The server waits for the request's store, renders one snapshot of it, and writes that snapshot into the page next to `serializeRouterState(state)`; `serializeState` escapes it the same way:

```tsx
import { UNKNOWN_ROUTE } from "@real-router/core";
import { RouterProvider } from "@real-router/react";
import {
  LoaderTimeout,
  createRequestScope,
  serializeRouterState,
  serializeState,
  withTimeout,
} from "@real-router/ssr-utils";
import { renderToString } from "react-dom/server";

import { App } from "./App";
import { catalog } from "./catalog";
import { createAppRouter } from "./router/createAppRouter";
import { StoreProvider } from "./StoreProvider";
import { createStore } from "./store";

import type { Store } from "./store";
import type { State } from "@real-router/core";
import type { RequestLike } from "@real-router/ssr-utils";

/** How long a request waits for its store before the page goes out without what is missing. */
export const STORE_BUDGET_MS = 1000;

/** Never started: each request runs on a clone of it, made by `createRequestScope`. */
const baseRouter = createAppRouter({ api: catalog });

export interface RenderResult {
  html: string;
  /** The router state and the store snapshot, as a `<script>` for the client entry. */
  state: string;
  statusCode: number;
}

async function waitForStore(store: Store, routeName: string): Promise<void> {
  try {
    await withTimeout(routeName, STORE_BUDGET_MS, () => store.settled());
  } catch (error) {
    // Past the budget the page goes out with what the store holds; the
    // browser loads the rest when the hooks run on hydration.
    if (!(error instanceof LoaderTimeout)) {
      throw error;
    }
  }
}

/**
 * Renders `url` for `request`, or resolves `undefined` when the request is
 * closed — when its `signal` aborts: the client went away, and a closed
 * request gets neither a page nor an error.
 */
export async function render(
  url: string,
  request: RequestLike,
): Promise<RenderResult | undefined> {
  // A store of the request's own: one shared by the requests would put one
  // request's data into another's snapshot.
  const store = createStore();
  const scope = createRequestScope(request, baseRouter, { store });

  try {
    let state: State;

    try {
      // `start()` commits the route and runs its `onNavigate` hook, which
      // starts the load into the store.
      state = await scope.router.start(url);
    } catch (error) {
      // Closed already: `start()` rejects with `CANCELLED`.
      if (request.signal.aborted) {
        return undefined;
      }

      throw error;
    }

    await waitForStore(store, state.name);

    // Closed while the store waited: the request's router is stopped, and
    // the page is not rendered.
    if (request.signal.aborted) {
      return undefined;
    }

    // One snapshot for what the page renders and what it carries for the
    // client's store, so the two cannot differ.
    const snapshot = store.snapshot();
    const html = renderToString(
      <StoreProvider store={store} serverSnapshot={snapshot}>
        <RouterProvider router={scope.router}>
          <App />
        </RouterProvider>
      </StoreProvider>,
    );

    return {
      html,
      state: `<script>window.__SSR_STATE__=${serializeRouterState(state)};window.__STORE_STATE__=${serializeState(snapshot)}</script>`,
      statusCode: state.name === UNKNOWN_ROUTE ? 404 : 200,
    };
  } finally {
    await scope.dispose();
  }
}
```

The client builds its store from the snapshot, then calls `hydrateRouter`. The hooks run on that start as on any other: they find the server's data in the store and load only what the server did not send — a route that missed the server's deadline, say:

```tsx
import { browserPluginFactory } from "@real-router/browser-plugin";
import { RouterProvider } from "@real-router/react";
import { hydrateRouter } from "@real-router/ssr-utils";
import { hydrateRoot } from "react-dom/client";

import { App } from "./App";
import { clientApi } from "./client-api";
import { createAppRouter } from "./router/createAppRouter";
import { StoreProvider } from "./StoreProvider";
import { createStore } from "./store";

import type { SerializedRouterState } from "@real-router/ssr-utils";

declare global {
  var __SSR_STATE__: SerializedRouterState | undefined;

  var __STORE_STATE__: Record<string, unknown> | undefined;
}

// The snapshot goes into the store before the router starts: the hooks that
// run on hydration find the server's data there and load only what the
// server did not send.
const serverSnapshot = globalThis.__STORE_STATE__ ?? {};
const store = createStore(serverSnapshot);
const router = createAppRouter({ api: clientApi, store });

router.usePlugin(browserPluginFactory());

const ssrState = globalThis.__SSR_STATE__;

await (ssrState ? hydrateRouter(router, ssrState) : router.start());

const rootElement = document.querySelector("#root");

if (rootElement) {
  hydrateRoot(
    rootElement,
    <StoreProvider store={store} serverSnapshot={serverSnapshot}>
      <RouterProvider router={router}>
        <App />
      </RouterProvider>
    </StoreProvider>,
  );
}
```

React hydrates from the snapshot too. A load can land in the store before `hydrateRoot` renders — one that a client-side cache answers at once, say — and a page that read the live store would then render other markup than the server sent. The third argument of `useSyncExternalStore` reads the server's snapshot: React calls it while it hydrates and reads the store after:

```tsx
import { createContext, use, useMemo, useSyncExternalStore } from "react";

import type { Store } from "./store";
import type { JSX, ReactNode } from "react";

interface StoreContextValue {
  store: Store;
  serverSnapshot: Record<string, unknown>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

/**
 * Hands the pages the store of this render — on the server the request's own,
 * in the browser the one made from the server's snapshot — and that snapshot.
 */
export function StoreProvider({
  store,
  serverSnapshot,
  children,
}: {
  store: Store;
  /** The data the server rendered the page with. */
  serverSnapshot: Record<string, unknown>;
  children: ReactNode;
}): JSX.Element {
  const value = useMemo(
    () => ({ store, serverSnapshot }),
    [store, serverSnapshot],
  );

  return <StoreContext value={value}>{children}</StoreContext>;
}

/**
 * Reads `key` from the store, and renders again when the store changes.
 * Hydration reads it from the server's snapshot instead, so a load that lands
 * before hydration does not change what hydration renders.
 */
export function useStoreValue(key: string): unknown {
  const context = use(StoreContext);

  if (!context) {
    throw new Error("useStoreValue must be used within a StoreProvider");
  }

  const { store, serverSnapshot } = context;

  return useSyncExternalStore(
    store.subscribe,
    () => store.get(key),
    () => serverSnapshot[key],
  );
}
```

The [`ssr-store` example](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-store) holds the rest of the app.

## Non-JSON types via devalue / superjson

`JSON.stringify` silently loses `Map`, `Set`, `RegExp` (replaced with `{}`), pre-converts `Date` to ISO string, and throws on `BigInt`. Real-router's defaults match this contract — fine for plain JSON-shaped payloads, insufficient when your loader returns `Map` / `Set` / `Date` / `BigInt` and you want them back as live types on the client, or when a route's codec holds a `Date` in `params` or `search`.

Both helpers accept a custom serializer pair via `options.serialize` / `options.deserialize`. The defaults are `JSON.stringify` / `JSON.parse`; pass `devalue.stringify` / `devalue.parse` (broad type support) or `superjson.stringify` / `superjson.parse` (readable `{json, meta}` shape) — both produce valid JSON strings that travel through the same XSS-escape pipeline.

`devalue` and `superjson` are **not bundled**. Install whichever you prefer in your application:

```bash
pnpm add devalue
# or
pnpm add superjson
```

### Round-trip Date / Map / Set with devalue

```ts
// entry-server.ts
import * as devalue from "devalue";
import { serializeRouterState } from "@real-router/ssr-utils";

export async function render(url: string) {
  const state = await router.start(url);

  // state.context.data was produced by ssr-data-plugin's loader and may contain
  // Date / Map / Set / RegExp instances — devalue preserves their types.
  const json = serializeRouterState(state, { serialize: devalue.stringify });

  return {
    html,
    // Inject devalue's output as a STRING: injected raw it evaluates to an array,
    // and hydrateRouter only deserializes a string source
    script: `<script>window.__SSR_STATE__=${JSON.stringify(json)}</script>`,
  };
}
```

```ts
// entry-client.ts
import * as devalue from "devalue";
import { hydrateRouter } from "@real-router/ssr-utils";

const router = createAppRouter(/* ... */);
router.usePlugin(browserPluginFactory(), ssrDataPluginFactory(loaders));

const ssrState = window.__SSR_STATE__;

if (ssrState) {
  await hydrateRouter(router, ssrState, { deserialize: devalue.parse });
}
```

`deserialize` may also return a promise — a parser loaded on demand, `async (json) => (await import("devalue")).parse(json)` — and `hydrateRouter` awaits it; its rejection rejects `hydrateRouter` with the parser's reason.

After hydration — with ssr-data-plugin registered on the client, which writes the server's data back into `state.context.data` — `state.context.data.fetchedAt instanceof Date === true`, `state.context.data.tags instanceof Set === true`, etc.

### superjson alternative

```ts
import { stringify, parse } from "superjson";

// Server — inject `json` as a string, as above
const json = serializeRouterState(state, { serialize: stringify });

// Client
const ssrState = window.__SSR_STATE__;

if (ssrState) await hydrateRouter(router, ssrState, { deserialize: parse });
```

`superjson`'s output shape is `{ json, meta }` — a typed envelope that's easier to inspect manually. Both round-trip identically through real-router.

### XSS safety with custom serializers

XSS-escape (`<` / `>` / `&` → `\u003c` / `\u003e` / `\u0026`) is applied to the serializer's output regardless of which serializer produced it. `JSON.parse` natively decodes those escapes back inside string values, so neither `devalue.parse` nor `superjson.parse` see the encoded form — the round-trip is lossless. The escape pass exists purely to make the `<script>` tag injection-safe; it does not require coordination with the serializer choice.

### When to use which

| Concern                                                 | Default `JSON`              | `devalue`                                     | `superjson`                                   |
| ------------------------------------------------------- | --------------------------- | --------------------------------------------- | --------------------------------------------- |
| `Date`                                                  | Lost (ISO string only)      | ✓ `Date` instance preserved                   | ✓ `Date` instance preserved                   |
| `Map` / `Set` / `RegExp`                                | Lost (becomes `{}`)         | ✓ preserved                                   | ✓ preserved                                   |
| `BigInt`                                                | Throws `TypeError`          | ✓ preserved                                   | ✓ preserved                                   |
| `undefined` round-trip                                  | dropped from an object, `null` in an array | ✓ preserved                    | ✓ preserved                                   |
| Wire size                                               | smallest                    | slightly larger                               | slightly larger                               |
| Inspection                                              | familiar JSON               | flat array (harder to read by hand)           | `{ json, meta }` (readable)                   |
| Cycles                                                  | throws                      | ✓ supported via reference-by-index            | ✓ supported                                   |
| Peer-dep weight                                         | 0                           | ~4 KB gzip                                    | ~5 KB gzip                                    |

If your loader payload is JSON-shape (no `Date`/`Map`/`Set`/`BigInt`), stick with the default — fewer dependencies, smaller wire.

### Composability with `excludeContext`

`options.excludeContext` filtering runs **before** the custom serializer. When a plugin populates a namespace with non-serializable values that even devalue can't handle (e.g. `@real-router/rsc-server-plugin` writes a `ReactNode` to `state.context.rsc`), strip the namespace first:

```ts
const json = serializeRouterState(state, {
  excludeContext: ["rsc"],     // applied first
  serialize: devalue.stringify, // sees state without `rsc`
});
```

## Why start from the server's path?

`state.path` is the canonical URL produced by the server's full pipeline (`matchPath` → `forwardState` → `buildPath`). Starting the client on it:

- The same URL is fed to the same route tree → `matchPath` produces the same name and the same two channels (`params` + `search`), and the payload fills in what the URL does not show.
- Client-side `forwardState` interceptors run; if they're deterministic on URL (the only correct design), they produce identical results to the server's.
- Activation guards run normally — that's where current-world checks belong (live session, permissions).

Skipping those interceptors on the client would mask non-idempotent interceptor design rather than fix it. A `forwardFn` that depends on async client state is a bug; the fix is to make it synchronous on a shared input (cookie, header) — not to skip it on hydration.

## Related

- [Plugin Architecture](./plugin-architecture)
- [@real-router/ssr-data-plugin](./ssr-data-plugin) — Per-route data loading on `start()`
- [@real-router/rsc-server-plugin](./rsc-server-plugin) — Per-route ReactNode (RSC payload) loading on `start()`
- [Server-Side Rendering](./ssr) — Full SSR overview
- [Data Loading § Server-Rendered Data](./Data-Loading#server-rendered-data) — Data in a store, loaded by the route hooks on the server and in the browser
