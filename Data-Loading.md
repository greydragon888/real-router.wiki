# Data Loading

Real-router is a state machine for URLs — not a data layer. It doesn't fetch, cache, or manage server data. Instead, it provides **lifecycle hooks** where your code does.

This page shows how to load data on route transitions using the plugin system, from a minimal approach to production-ready solutions.

---

## Architecture

Data loading involves three parts — the router, a store and the UI — and they are linked as a **triangle**, not a chain:

```
             ┌──────────────────────────────────────────┐
             │  Router (plain JS — no UI, no framework) │
             │                                          │
             │  URL → State { name, params, search }    │
             │  lifecycle hooks: onNavigate(toState)    │
             └──────┬─────────────────────────────┬─────┘
     calls actions, │                             │ route state:
   passes arguments │                             │ what is open,
      from toState, │                             │ links, active
   reads store data ▼                             ▼ items
┌──────────────────────────────┐      ┌──────────────────────────────┐
│  Store                       │      │  UI                          │
│  (reactive data container)   │ data │  (React / Vue / Solid /      │
│                              │─────▶│   Svelte / Preact)           │
│  Holds fetched data and the  │      │                              │
│  actions that load it. Keeps │      │  Renders the store's data    │
│  no copy of the route state. │      │  for the route state it      │
│                              │      │  reads. Never fetches.       │
└──────────────────────────────┘      └──────────────────────────────┘
```

- **Router → Store.** A lifecycle hook calls the store's actions and passes them arguments taken from `toState` — `params`, `search`, the id of an item. It can read the store's data too, say to skip a load the store already holds.
- **Router → UI.** The UI reads the route state from the router — [useRouteNode](./useRouteNode), [useRoute](./useRoute) — for what is open, for links and for active items.
- **Store → UI.** The store's data changes the UI: a component subscribes to the store and renders the data that belongs to the route state it read.

A chain — router → store → UI — would carry the route state to the UI through the store, as a copy of the router's answer, and the copy can disagree with the router. What is open is the router's answer; the store holds data.

**Why this separation matters:**

- The **plugin** runs in the router lifecycle — plain JS, no framework context, no `useEffect` or `onMount`. It calls the fetcher imperatively.
- The **store** is a reactive container. It needs framework-specific bridges (`useStore`, `useSyncExternalStore`, `$store`, `observer()`) so UI components re-render when data arrives.
- The **UI** only reads and renders — route state from the router, data from the store. It never triggers fetches — the router plugin does.

This means your fetching solution must work **outside the UI layer**. Libraries that only expose hooks (`useSWR`, `useQuery`) don't fit here directly — you need an imperative API callable from a plugin.

---

## Simple Approach

The minimal pattern is a small plugin, a shared microstore, and `loadData` in route config. The [data-loading examples](https://github.com/greydragon888/real-router/tree/master/examples/web/react/data-loading) build the same flow from stock plugins instead: a route's `onNavigate` hook ([lifecycle-plugin](./lifecycle-plugin)) fetches into a shared microstore on the `signal` the plugin hands it, which the next navigation that commits aborts, and its `preload` ([preload-plugin](./preload-plugin)) fetches ahead when a link to the route is hovered or touched. The hook skips what the store already holds and waits for a preload still in flight, so the click after a hover sends no second request.

### Route config with `loadData`

```typescript
const routes = [
  { name: "home", path: "/" },
  {
    name: "products",
    path: "/products",
    forwardTo: "products.list",
    children: [
      {
        name: "list",
        path: "/list",
        loadData: () => api.getProducts(),
      },
      {
        name: "detail",
        path: "/:id",
        loadData: (params: Params) => api.getProduct(params.id),
      },
    ],
  },
];
```

### Data loader plugin

```typescript
import { getPluginApi } from "@real-router/core/api";
import type { Params, PluginFactory, State } from "@real-router/core";

// getRouteConfig returns the custom fields as `unknown` — name the shape you read
type LoadData = (params: Params) => Promise<unknown>;

export function dataLoaderPluginFactory(): PluginFactory {
  return (router) => {
    const { getRouteConfig } = getPluginApi(router);

    return {
      onTransitionSuccess(toState: State) {
        const loadData = getRouteConfig(toState.name)?.loadData as
          | LoadData
          | undefined;
        if (!loadData) return;

        store.set(`${toState.name}:loading`, true);
        store.set(`${toState.name}:error`, null);

        loadData(toState.params)
          .then((data) => {
            store.set(toState.name, data);
            store.set(`${toState.name}:loading`, false);
          })
          .catch((error) => {
            store.set(`${toState.name}:error`, error.message);
            store.set(`${toState.name}:loading`, false);
          });
      },
    };
  };
}
```

### UI reads from store

<!-- doc-code: skip — the React, Vue, Solid and Svelte forms side by side -->
```tsx
// React — useSyncExternalStore
const products = useSyncExternalStore(store.subscribe, () =>
  store.get("products.list"),
);
const loading = useSyncExternalStore(store.subscribe, () =>
  store.get("products.list:loading"),
);

// Vue — shallowRef + onMounted
const products = shallowRef(store.get("products.list"));
onMounted(() =>
  store.subscribe(() => {
    products.value = store.get("products.list");
  }),
);

// Solid — createSignal + createEffect
const [products, setProducts] = createSignal(store.get("products.list"));
createEffect(() => {
  const unsub = store.subscribe(() => setProducts(store.get("products.list")));
  onCleanup(unsub);
});

// Svelte 5 — $state + $effect
let products = $state(store.get("products.list"));
$effect(() =>
  store.subscribe(() => {
    products = store.get("products.list");
  }),
);
```

### What this approach lacks

This is enough for demos and learning the plugin mechanics. For production, it's missing:

| Gap                  | Problem                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| **No cache**         | Every navigation re-fetches, even when returning to a previously visited route                      |
| **No deduplication** | Rapid transitions trigger duplicate requests for the same data                                      |
| **No SWR**           | Returning to a page shows a spinner while refetching, instead of stale data with background refresh |
| **No abort**         | Leaving a route doesn't cancel its pending request — stale responses can overwrite fresh data       |
| **No retry**         | A single network error means permanent failure until the user navigates away and back               |

---

## Compose Yourself

You can address these gaps without external libraries — by adding a thin cache layer between the fetcher and the store.

### Cache with TTL and deduplication

```typescript
interface CacheEntry {
  data: unknown;
  timestamp: number;
}

function createCache(ttl: number) {
  const entries = new Map<string, CacheEntry>();
  const pending = new Map<string, Promise<unknown>>();

  return {
    async fetch(
      key: string,
      fetcher: () => Promise<unknown>,
    ): Promise<unknown> {
      // Serve from cache if fresh
      const cached = entries.get(key);
      if (cached && Date.now() - cached.timestamp < ttl) {
        return cached.data;
      }

      // Deduplicate in-flight requests
      const inflight = pending.get(key);
      if (inflight) return inflight;

      const promise = fetcher()
        .then((data) => {
          entries.set(key, { data, timestamp: Date.now() });
          pending.delete(key);
          return data;
        })
        .catch((error) => {
          pending.delete(key);
          throw error;
        });

      pending.set(key, promise);
      return promise;
    },

    invalidate(key: string) {
      entries.delete(key);
    },

    invalidateAll() {
      entries.clear();
    },
  };
}
```

### Plugin with cache

```typescript
const cache = createCache(30_000); // 30s TTL

const dataLoaderPlugin: PluginFactory = (router) => {
  const { getRouteConfig } = getPluginApi(router);

  return {
    onTransitionSuccess(toState) {
      const loadData = getRouteConfig(toState.name)?.loadData as
        | LoadData
        | undefined;
      if (!loadData) return;

      const key = `${toState.name}:${JSON.stringify(toState.params)}`;

      store.set(`${toState.name}:loading`, true);

      cache
        .fetch(key, () => loadData(toState.params))
        .then((data) => {
          store.set(toState.name, data);
          store.set(`${toState.name}:loading`, false);
        })
        .catch((error) => {
          store.set(`${toState.name}:error`, error.message);
          store.set(`${toState.name}:loading`, false);
        });
    },
  };
};
```

This adds cache and deduplication in ~40 lines. For SWR (stale-while-revalidate), abort on leave, retry with backoff — the code grows quickly. At that point, consider an all-in-one library.

---

## All-in-One: @nanostores/query

[@nanostores/query](https://github.com/nanostores/query) (~3 KB gzip) provides fetching, caching, SWR, deduplication, retry, and a reactive store — all in one package.

### Why it fits

1. **Plain JS core** — built on [nanostores](https://github.com/nanostores/nanostores) atoms. No framework context required. The plugin calls `$store.fetch()` imperatively.
2. **Ready bridges for every framework** — `@nanostores/react`, `@nanostores/preact`, `@nanostores/vue`, `@nanostores/solid`, and native `$store` syntax in Svelte.
3. **Reactive keys** — keys can include atoms. When a key atom changes, the store refetches automatically.
4. **Small** — ~3 KB total (with nanostores peer dep).

### Setup

```typescript
import { nanoquery } from "@nanostores/query";

export const [createFetcherStore, createMutatorStore, { invalidateKeys }] =
  nanoquery({
    fetcher: (...keys) => fetch(keys.join("")).then((r) => r.json()),
    dedupeTime: 4000,
    cacheLifetime: 30_000,
  });
```

### Fetcher stores per route

```typescript
import { atom } from "nanostores";
import { createFetcherStore } from "./query";

// Route params as atoms — set from the router plugin
export const $productListParams = atom<Record<string, string> | null>(null);
export const $productId = atom<string | null>(null);

// Fetcher stores — automatically refetch when params change
// null key = fetch disabled (no active route)
export const $products = createFetcherStore<Product[]>([
  "/api/products",
  $productListParams,
]);
export const $product = createFetcherStore<Product>([
  "/api/products/",
  $productId,
]);
```

### Router plugin — sets atoms, reads from stores

```typescript
const dataPlugin: PluginFactory = (router) => {
  const { getRouteConfig } = getPluginApi(router);

  return {
    onTransitionSuccess(toState) {
      // Update param atoms — this triggers automatic refetch in fetcher stores
      if (toState.name === "products.list") {
        $productListParams.set(toState.params);
      } else {
        $productListParams.set(null); // disable fetch when not on this route
      }

      if (toState.name === "products.detail") {
        $productId.set(toState.params.id);
      } else {
        $productId.set(null);
      }
    },
  };
};
```

### UI — reads from fetcher stores

```tsx
// React
import { useStore } from "@nanostores/react";
import { $products } from "../stores/products";

function ProductList() {
  const { data, loading, error } = useStore($products);

  if (data)
    return (
      <ul>
        {data.map((p) => (
          <li key={p.id}>{p.name}</li>
        ))}
      </ul>
    );
  if (error) return <p>Error: {error.message}</p>;
  if (loading) return <p>Loading...</p>;
  return null;
}
```

```vue
<!-- Vue -->
<script setup>
import { useStore } from "@nanostores/vue";
import { $products } from "../stores/products";

const { data, loading, error } = useStore($products);
</script>

<template>
  <ul v-if="data">
    <li v-for="p in data" :key="p.id">{{ p.name }}</li>
  </ul>
  <p v-else-if="error">Error: {{ error.message }}</p>
  <p v-else-if="loading">Loading...</p>
</template>
```

```svelte
<!-- Svelte 5 -->
<script>
  import { $products } from "../stores/products";
</script>

{#if $products.data}
  <ul>{#each $products.data as p}<li>{p.name}</li>{/each}</ul>
{:else if $products.error}
  <p>Error: {$products.error.message}</p>
{:else if $products.loading}
  <p>Loading...</p>
{/if}
```

### What you get

| Feature                      | Simple plugin | Compose yourself | @nanostores/query |
| ---------------------------- | :-----------: | :--------------: | :---------------: |
| Route-driven loading         |      ✅       |        ✅        |        ✅         |
| TTL cache                    |      ❌       |        ✅        |        ✅         |
| Deduplication                |      ❌       |        ✅        |        ✅         |
| SWR (stale-while-revalidate) |      ❌       |        ❌        |        ✅         |
| Retry with backoff           |      ❌       |        ❌        |        ✅         |
| Reactive keys (auto-refetch) |      ❌       |        ❌        |        ✅         |
| Cache invalidation API       |      ❌       |        ✅        |        ✅         |
| Optimistic mutations         |      ❌       |        ❌        |        ✅         |
| Bundle size                  |     0 KB      |       0 KB       |       ~3 KB       |

---

## Purpose-Built Plugins

Two shipped plugins cover the parts this guide writes by hand.

**[@real-router/lifecycle-plugin](./lifecycle-plugin)** turns the `onTransitionSuccess` + `getRouteConfig` wiring above into route config. Declare the hooks on the route and the plugin dispatches them:

| Hook         | Fires when                                                          |
| ------------ | ------------------------------------------------------------------- |
| `onEnter`    | the active route **name** changes — a real route entry              |
| `onStay`     | the name is the same — a params or search change, a reload          |
| `onNavigate` | either case, alongside `onEnter` / `onStay` rather than instead of them |

That is the same "entered vs stayed" distinction the hand-rolled plugin has to compute from `transition.from`, so reach for it before writing the boilerplate. It also closes the **No abort** gap above: every hook gets an `AbortSignal`, and `onNavigate`'s aborts when the next navigation commits, so a superseded load is cancelled before the next one starts — [Cancelling work](./lifecycle-plugin#cancelling-work-signal).

**[@real-router/preload-plugin](./preload-plugin)** starts the fetch on navigation *intent* — a hover or touch on a link — so the data is in flight before the click. It composes with either approach below.

---

## Choosing a Fetching Solution

When evaluating a data-fetching library for use with real-router, check two things:

1. **Does it have an imperative API?** The router plugin is plain JS — it needs to trigger fetches without hooks (`useQuery`, `useSWR`). Look for something like `store.fetch()`, `client.fetchQuery()`, or `cache.fetch(key, fn)`.

2. **Does the store have bridges to your framework(s)?** The UI needs reactive subscriptions. Bridges like `@nanostores/react`, `mobx-react-lite`, or framework-native reactivity (`$store` in Svelte, `shallowRef` in Vue) connect the store to the render cycle.

HTTP clients like `ky`, `ofetch`, `axios` are **fetchers** — they handle the request/response cycle. They don't provide caching or reactive stores. You can use them as the `fetcher` function inside a caching library.

State management tools like MobX, Zustand, Jotai are **stores** — they provide reactive containers and framework bridges. They don't fetch or cache. You can use them as the store layer that holds fetched data.

Caching libraries combine both: they fetch, cache, and expose reactive stores. [@nanostores/query](https://github.com/nanostores/query) is the smallest option (~3 KB) with bridges for all 5 frameworks that real-router supports.

---

## Why Not @real-router/data-plugin?

We considered building a dedicated data-loading plugin with SWR caching. We decided against it: caching, deduplication, and request lifecycle management are complex problems already solved by specialized libraries. The router's job is to map URLs to state and provide lifecycle hooks — not to reinvent data fetching.

The plugin system gives you the hook (`onTransitionSuccess`). What you put inside it is your choice.

---

## Server-Rendered Data

A server-rendered page needs its data before its HTML renders. How the server waits for the data depends on where it lives:

- **In a store** — the [architecture](#architecture) of this page. The route hooks load on the server as they do in the browser, and the server waits for the store: [Store-Backed Data](#store-backed-data).
- **In `state.context`** — data the route itself carries, which a loader plugin resolves during `start()`: [Loader Plugins](#loader-plugins).

Keep each piece of data on one path. An `onNavigate` hook that loads what a loader also loads repeats that load on `start()`: next to the loader on a server whose router carries `lifecycle-plugin`, and on hydration, where the loader is skipped.

### Store-Backed Data

The router, the store and the UI keep their roles on the server; what changes is who waits. The server waits for its store before it renders, and the browser starts from what the server sent. The [`ssr-store` example](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-store) (React) runs this path in its end-to-end tests, and the blocks below come from it and from the examples' shared store, [`examples/shared/store.ts`](https://github.com/greydragon888/real-router/blob/master/examples/shared/store.ts).

**The store tracks what it loads.** Besides reading and writing, it counts each load it is handed as pending until the load settles, tells when none is pending, and gives its data as a plain object — the snapshot the server sends:

```typescript
export interface Store {
  get: (key: string) => unknown;
  set: (key: string, value: unknown) => void;
  subscribe: (listener: () => void) => () => void;
  clear: () => void;
  /** Counts `work` as pending until it settles, whatever its outcome. */
  track: (work: PromiseLike<unknown>) => void;
  /** Resolves once no tracked work is pending, work tracked meanwhile included. */
  settled: () => Promise<void>;
  /** The data as a plain object — what a server sends for the client's store. */
  snapshot: () => Record<string, unknown>;
}

/**
 * A store of its own, filled from `initial`: one per server request, or the
 * client's, made from the snapshot the server sent.
 */
export function createStore(initial: Record<string, unknown> = {}): Store {
  const data = new Map<string, unknown>(Object.entries(initial));
  const listeners = new Set<() => void>();
  const pending = new Set<Promise<void>>();

  const notify = (): void => {
    listeners.forEach((listener) => {
      listener();
    });
  };

  return {
    get: (key) => data.get(key),
    set: (key, value) => {
      data.set(key, value);
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);

      return (): void => {
        listeners.delete(listener);
      };
    },
    clear: () => {
      data.clear();
      notify();
    },
    track: (work) => {
      const done = Promise.resolve(work).then(
        () => {
          pending.delete(done);
        },
        () => {
          pending.delete(done);
        },
      );

      pending.add(done);
    },
    settled: async () => {
      while (pending.size > 0) {
        await Promise.all(pending);
      }
    },
    snapshot: () => Object.fromEntries(data),
  };
}
```

**The hooks load into the store they get as a dependency.** A load skips a key the store already holds, the store tracks it, and the hook returns it, so `lifecycle-plugin` reports a failed load to the router's logger:

```typescript
/**
 * Where the data comes from. The server entry reads the catalog in process
 * (`src/catalog.ts`); the client entry calls the server's JSON API
 * (`src/client-api.ts`). Every method rejects with `signal.reason` once
 * `signal` aborts.
 */
export interface CatalogApi {
  products: (signal: AbortSignal) => Promise<readonly Product[]>;
  product: (id: string, signal: AbortSignal) => Promise<Product | null>;
  report: (period: Period, signal: AbortSignal) => Promise<SalesReport>;
}

/** The router's dependencies: what the route hooks read through `getDependency`. */
export interface AppDependencies {
  api: CatalogApi;
  store: Store;
}
```

```typescript
/**
 * Loads `key` into `store`, unless the store already holds it: on the client
 * after hydration it holds what the server's snapshot carried, and after an
 * earlier visit what that visit loaded.
 *
 * The store tracks the load, so the server's `settled()` waits for it. The
 * route hook returns it, so `lifecycle-plugin` reports a failed load to the
 * router's logger and leaves out the hook's own abort.
 */
export function load(
  store: Store,
  key: string,
  fetchValue: () => Promise<unknown>,
): Promise<void> | undefined {
  if (store.get(key) !== undefined) {
    return undefined;
  }

  const work = fetchValue().then((value) => {
    // `null` keeps a missing product in the store and in its snapshot,
    // where `undefined` would drop out of the JSON.
    store.set(key, value ?? null);
  });

  store.track(work);

  return work;
}
```

```typescript
import type { Route } from "@real-router/core";

/**
 * Each route that shows data loads it in `onNavigate`, into the store it gets
 * from the router's dependencies. The hook runs on the server, where the
 * request's store waits for it, and in the browser, where the store starts
 * from what the server sent.
 */
export const routes: Route<AppDependencies>[] = [
  { name: "home", path: "/" },
  {
    name: "product",
    path: "/products/:id",
    onNavigate: (_router, getDependency) => (toState, _fromState, signal) => {
      const id = productId(toState.params);

      return load(getDependency("store"), productKey(id), () =>
        getDependency("api").product(id, signal),
      );
    },
  },
];
```

**`lifecycle-plugin` is registered once, in the router factory both entries import.** The server runs each request on a clone of a base router this factory builds, and a clone carries the plugins of its base, so the server entry registers nothing for the hooks:

```typescript
import { createRouter } from "@real-router/core";
import { lifecyclePluginFactory } from "@real-router/lifecycle-plugin";

import type { Router } from "@real-router/core";

/**
 * The router factory both entries import. `lifecycle-plugin` is registered
 * here and nowhere else: the server's request router is a clone of the base
 * router built by this factory, and a clone carries the plugins of its base.
 *
 * The server's base router gets `api` alone; each request's scope adds that
 * request's `store`. The client's router gets both.
 */
export function createAppRouter(
  dependencies: Partial<AppDependencies>,
): Router<AppDependencies> {
  const router = createRouter<AppDependencies>(
    routes,
    { defaultRoute: "home", allowNotFound: true },
    dependencies as AppDependencies,
  );

  router.usePlugin(lifecyclePluginFactory());

  return router;
}
```

**The server** gives each request a store of its own and a clone of the base router — [`createRequestScope`](./ssr-utils#createrequestscoperequest-base-deps) merges the store into the clone's dependencies — starts the clone, and waits for the store under a deadline, with `withTimeout` and `LoaderTimeout` of `@real-router/ssr-utils`. It renders one snapshot of the store and sends that snapshot next to the router state:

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

**The browser** puts the snapshot into its store before `hydrateRouter`. The hooks run on that start as on any other: they find the server's data in the store and load only what the server did not send.

```tsx
import { browserPluginFactory } from "@real-router/browser-plugin";
import { RouterProvider } from "@real-router/react";
import { hydrateRouter } from "@real-router/ssr-utils";
import { hydrateRoot } from "react-dom/client";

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

`App`, `catalog`, `clientApi`, `productId`, `productKey` and the types `Product`, `Period` and `SalesReport` are the app's own. `StoreProvider` hands the pages the store and the server's snapshot, and React hydrates from that snapshot — [SSR Hydration § Data in a Store](./SSR-Hydration#data-in-a-store).

On the server, this path gives:

- **A closed request stops its loads.** A request is closed when its `signal` aborts — the client went away. `createRequestScope` then stops the request's router, and `stop()` aborts the hooks' signals: a load that observes its signal stops, and the wait for the store ends; a load that ignores it keeps the wait going until it settles or the deadline passes. The entry answers a closed request with neither a page nor an error and asks `request.signal.aborted` twice: in the `catch` around `start()`, which rejects with `CANCELLED` when the request closes before it settles, and before the render, for a request closed while the store waited.
- **A hook that throws does not stop the server.** Its error, and the rejection of a load it returned, go to the router's logger as `logger.error`, under the context `lifecycle-plugin` — all but the hook's own abort, which a closed request and `scope.dispose()` cause ([Error Handling](./lifecycle-plugin#error-handling)). The navigation commits, and the server goes on answering requests. A load the hook starts without returning it is the application's to handle: unhandled, its rejection still ends the process under Node's default handler.
- **A route that misses the deadline renders without its data.** The page goes out with what the store holds, the hooks run again on hydration, and the browser loads the rest. A late load that observes its signal stops when `scope.dispose()` aborts it; the page renders the snapshot taken when the wait ended, so a late answer reaches neither the HTML nor the snapshot the page carries.
- **Each request has its own store.** A store shared by the requests — cleared at the start of each one or not — puts one request's data into another's snapshot when their loads overlap.

> ⚠ **The request router already carries the base router's plugins**, so only the plugins of the request are registered on `scope.router`. `scope.router.usePlugin(lifecyclePluginFactory())` throws `[@real-router/lifecycle-plugin] is already registered on this router — a clone already carries the plugins of its base router`, as every `@real-router/*` plugin refuses its own second registration. Core does not recognize the repeat of a third-party plugin as a repeat: a plugin has no name, so to core the second instance is a different plugin. The repeat is refused only by the plugin itself — with a mark of the routers it runs on, as [Writing a Custom Plugin](./plugin-architecture#writing-a-custom-plugin) shows — or by core, when the first instance already holds what core gives one owner only: a `state.context` namespace, a router property, the same hook function (`[router] Duplicate listener`), a route name. Otherwise the repeat is accepted: hooks, subscriptions and interceptors run twice, and the second instance's guards and dependencies replace the first one's ([Repeat Registration](./usePlugin#repeat-registration)).

### Loader Plugins

For SSR-driven data loading (per-route fetches resolved during `start()`, before HTML render), real-router ships two purpose-built plugins:

| Plugin | Namespace | Loader return | Use for |
| --- | --- | --- | --- |
| [@real-router/ssr-data-plugin](./ssr-data-plugin) | `state.context.data` | `Promise<unknown> \| unknown` | Plain JSON data hydrated into client React (theme, locale, user data, feature flags) |
| [@real-router/rsc-server-plugin](./rsc-server-plugin) | `state.context.rsc` | `Promise<ReactNode> \| ReactNode` | Rendered React Server Component tree streamed via Flight |

Both plugins claim distinct context namespaces and run side-by-side on the same router. For RSC applications — where the rendered Server Component tree **is** the data — see [RSC Integration](./RSC-Integration) for the end-to-end Vite + bundler setup, two-endpoint architecture, and Flight injection pattern.

For non-RSC streaming SSR — `<Suspense>` + `use(promise)` for deferred sections that arrive after the shell — see [Streaming SSR](./Streaming-SSR). React 19 native streaming primitives work with `ssr-data-plugin` for critical data without any router-specific wrapper API.

---

## Live Examples

The [data-loading examples](https://github.com/greydragon888/real-router/tree/master/examples/web/react/data-loading) load through route hooks and `preload`, with no dependency beyond the router's own plugins — see [Simple Approach](#simple-approach):

| React                                                                                                | Preact                                                                                                | Solid                                                                                                | Vue                                                                                                | Svelte                                                                                                |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/react/data-loading) | [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/data-loading) | [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/data-loading) | [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/data-loading) | [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/data-loading) |

Server-rendered with a store: [ssr-store](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-store) (React) — [Store-Backed Data](#store-backed-data) above.

Nested routes with data at every level: [nested-data](https://github.com/greydragon888/real-router/tree/master/examples/web/react/nested-data) (React). A plugin loads the data of each segment in `toState.transition.segments.activated` once the navigation commits, so a deep link to `/orders/2/payments` loads the list, the order and its payments, another tab loads only the tab, and a segment's load is aborted when a later commit deactivates it.

A list its query loads: [search-list](https://github.com/greydragon888/real-router/tree/master/examples/web/react/search-list) (React). `searchSchema` validates `?q`, `?page` and `?sort`, and `onNavigate` loads them on the hook's `signal`, which the next navigation that commits aborts. The previous rows stay on the screen until the next arrive, and the search input navigates once typing pauses, adding a history entry for the first query only.

A form that writes: [mutations](https://github.com/greydragon888/real-router/tree/master/examples/web/react/mutations) (React). The route hooks load the list and the user into a store, and the save runs outside the router, so the URL stays as it is. A field the API refuses shows its error in the form; a saved user makes the list and the user stale, and the screen requests them again, keeping the old values until the new ones arrive and aborting a load still in flight that read the data before the save.

A load the API answers with 401: [session-expiry](https://github.com/greydragon888/real-router/tree/master/examples/web/react/session-expiry) (React). One request helper reads the 401, for a load of `onNavigate` and for a request outside the router alike: it signs out, drops the data the session loaded, and opens sign-in with the page's path and query in `returnTo`. The commit that signs out aborts the page's load still in flight, and after sign-in the page opens again and loads with the new session.

Data through RxJS: [rx](https://github.com/greydragon888/real-router/tree/master/examples/web/react/rx) (React). `from(observable(router))` maps the route to the store key it needs and compares keys with `distinctUntilChanged`, so another tab of the same user sends no request. `switchMap` aborts the request in flight when the key changes or the user leaves for a page that needs none, and a failed request is a value in the store, so the chain stays open.

See also: [Config-Driven Plugins](./recipes#config-driven-plugins) in Recipes for the full data lifecycle pattern with cleanup, abort, and AbortController.
