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

The [data-loading examples](https://github.com/greydragon888/real-router/tree/master/examples/web/react/data-loading) demonstrate the minimal pattern: a 56-line plugin, a shared microstore, and `loadData` in route config.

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

For SSR-driven data loading (per-route fetches resolved during `start()`, before HTML render), real-router ships two purpose-built plugins:

| Plugin | Namespace | Loader return | Use for |
| --- | --- | --- | --- |
| [@real-router/ssr-data-plugin](./ssr-data-plugin) | `state.context.data` | `Promise<unknown> \| unknown` | Plain JSON data hydrated into client React (theme, locale, user data, feature flags) |
| [@real-router/rsc-server-plugin](./rsc-server-plugin) | `state.context.rsc` | `Promise<ReactNode> \| ReactNode` | Rendered React Server Component tree streamed via Flight |

Both plugins claim distinct context namespaces and run side-by-side on the same router. For RSC applications — where the rendered Server Component tree **is** the data — see [RSC Integration](./RSC-Integration) for the end-to-end Vite + bundler setup, two-endpoint architecture, and Flight injection pattern.

For non-RSC streaming SSR — `<Suspense>` + `use(promise)` for deferred sections that arrive after the shell — see [Streaming SSR](./Streaming-SSR). React 19 native streaming primitives work with `ssr-data-plugin` for critical data without any router-specific wrapper API.

---

## Live Examples

The [data-loading examples](https://github.com/greydragon888/real-router/tree/master/examples/web/react/data-loading) use the simple approach — a minimal plugin that demonstrates the pattern without external dependencies:

| React                                                                                                | Preact                                                                                                | Solid                                                                                                | Vue                                                                                                | Svelte                                                                                                |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/react/data-loading) | [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/data-loading) | [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/data-loading) | [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/data-loading) | [data-loading](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/data-loading) |

See also: [Config-Driven Plugins](./recipes#config-driven-plugins) in Recipes for the full data lifecycle pattern with cleanup, abort, and AbortController.
