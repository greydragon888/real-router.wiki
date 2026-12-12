# Await

## 1. Overview

- **Name**: `Await`
- **Purpose**: Render a `children` snippet with the resolved value of a deferred SSR promise, with an optional `fallback` while pending.
- **When to use**: Inside an SSR-rendered route component, read deferred data published by an SSR loader (`defer({ deferred: { <key>: Promise } })`) and surface it to the template.
- **Availability**: All 5 framework adapters ship an `<Await>` component — `@real-router/react/ssr`, `@real-router/preact/ssr`, `@real-router/solid/ssr`, `@real-router/vue/ssr`, `@real-router/svelte/ssr`. The Svelte variant wraps the native `{#await}` block. The *purpose* is the same everywhere, but the prop surface is not — see the note under Props.

## 2. Import and Basic Usage

```svelte
<script lang="ts" generics="T">
  import { Await } from "@real-router/svelte/ssr";

  interface Review {
    id: string;
    text: string;
  }
</script>

<Await<Review[]> name="reviews">
  {#snippet children(reviews)}
    <ReviewList items={reviews} />
  {/snippet}
  {#snippet fallback()}
    <Spinner />
  {/snippet}
</Await>
```

## 3. Props

| Prop       | Type                | Required | Default     | Description                                                                                          |
| ---------- | ------------------- | -------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `name`     | `string`            | Yes      | —           | Deferred key declared in the loader's `defer({ deferred: { <name>: Promise } })`                     |
| `children` | `Snippet<[T]>`      | Yes      | —           | Render snippet for the resolved value. Receives the awaited value as its single positional argument. |
| `fallback` | `Snippet`           | No       | `undefined` | Snippet rendered while the deferred promise is pending. Omit for silent loading. **Svelte only** — see below. |

> **The table above is the Svelte surface.** `fallback` is a prop only there.
> Elsewhere the pending state is expressed by the framework's own mechanism:
> React, Preact and Solid take `name` + `children` and suspend, so the pending UI
> comes from an enclosing `<Suspense>` (or `<Streamed>`); Vue takes `name` and
> renders through its default slot.

## 4. Behavior

### Underlying implementation

`Await` is a thin wrapper around `useDeferred(name)` + Svelte's native `{#await promise}…{:then value}…{/await}` block:

```svelte
<!-- conceptually equivalent to: -->
<script lang="ts">
  import { useDeferred } from "@real-router/svelte/ssr";
  const promise = useDeferred<T>(name);
</script>

{#await promise}
  <Fallback />
{:then value}
  <Children {value} />
{/await}
```

### Reactive `name`

The internal `promise` is wrapped in `$derived(useDeferred<T>(name))` — passing a `$state` rune to `name` re-resolves to a different promise reactively. Note that this is different from `<Link>`'s `routeParams` (where the underlying source is bound at mount).

### SSR streaming semantics

- **Server side**: Svelte 5 stable does NOT progressively chunk-flush the HTTP response for `{#await}` blocks. The server emits the **fallback branch** in the initial HTML and resolves the promise on the client after hydration.
- **Client side (post-hydration)**: the `{#await}` re-runs, the deferred promise resolves, and `children(value)` replaces the fallback.

This makes Svelte's `<Await>` behave like a **deferred-data** primitive: server ships the shell + pending UI in one response; client hydrates and resolves. Symmetric in API with React 19 / Solid `<Streamed>`/`<Await>` but different in network shape (no chunked streaming). See [Streaming SSR](./Streaming-SSR) for the cross-framework comparison.

### Missing key → forever-pending

`useDeferred(name)` returns a forever-pending Promise when the key is missing from `state.context.ssrDataDeferred`. The `<Await>` block will render the `fallback` indefinitely — a visible loading state, not a silent runtime error. Loader / consumer key drift is therefore visible during development.

### Rejection bubbles

If the deferred promise rejects, the error goes to the nearest `<svelte:boundary>` around `<Await>`, which renders its `failed` snippet. With none, Svelte leaves the rejection unhandled: neither the `{:catch}` of a surrounding `{#await}` nor a wrapping `<Streamed>` or `<RouterErrorBoundary>` catches it. `<Await>` itself does not provide a `{:catch}` branch.

## 5. Examples

### With SSR data loader

```ts
// routes/product.loader.ts — registered as ssrDataPluginFactory({ product: loader })
import { defer } from "@real-router/ssr-data-plugin";
import type { DataLoaderFnFactory } from "@real-router/ssr-data-plugin";

export const loader: DataLoaderFnFactory = () => async ({ params }) => {
  return defer({
    // Critical data — resolved before render.
    critical: { product: await fetchProduct(params.id) },
    deferred: {
      // Non-critical, streamed in.
      reviews: fetchReviews(params.id),
      similar: fetchSimilarProducts(params.id),
    },
  });
};
```

```svelte
<!-- routes/Product.svelte -->
<script lang="ts">
  import { Await, Streamed } from "@real-router/svelte/ssr";
  import { useRoute } from "@real-router/svelte";

  import Spinner from "./Spinner.svelte";
  import ReviewList from "./ReviewList.svelte";
  import SimilarProducts from "./SimilarProducts.svelte";

  const { route } = useRoute();
  const product = route.current.context.data?.product;
</script>

{#if product}
  <ProductHero {product} />

  <Await name="reviews">
    {#snippet children(reviews)}
      <ReviewList items={reviews} />
    {/snippet}
    {#snippet fallback()}
      <Spinner label="Loading reviews" />
    {/snippet}
  </Await>

  <Await name="similar">
    {#snippet children(items)}
      <SimilarProducts {items} />
    {/snippet}
  </Await>
{/if}
```

### Custom rejection handling via `{#await}` directly

For rich error UX, skip `<Await>` and use `{#await}` directly (gain access to `{:catch}`):

```svelte
<script lang="ts">
  import { useDeferred } from "@real-router/svelte/ssr";

  const reviews = useDeferred("reviews");
</script>

{#await reviews}
  <Spinner />
{:then list}
  <ReviewList items={list} />
{:catch error}
  <ErrorBanner message={error.message} />
{/await}
```

### Dynamic key via `$state`

```svelte
<script lang="ts">
  let selectedTab = $state("reviews");
</script>

<button onclick={() => (selectedTab = "questions")}>Questions</button>
<button onclick={() => (selectedTab = "reviews")}>Reviews</button>

<Await name={selectedTab}>
  {#snippet children(items)}
    <TabContent {items} />
  {/snippet}
  {#snippet fallback()}
    <Spinner />
  {/snippet}
</Await>
```

The `$derived` wrapper inside `<Await>` re-resolves to the new deferred when `selectedTab` changes.

## 6. Gotchas

- **No `{:catch}` branch in `<Await>` itself.** A rejection goes to the nearest `<svelte:boundary>`: wrap `<Await>` in one, or use raw `{#await}` with `{:catch}` for fine-grained handling. A wrapping `<Streamed>` does not catch it.
- **Forever-pending on missing key.** The `fallback` shows indefinitely if `name` doesn't match a deferred entry. Verify the loader and consumer agree on key names.
- **No server-side streaming.** Svelte 5 stable doesn't chunk-flush — fallback ships in the SSR HTML, real content resolves after hydration. For framework streaming comparison see [Streaming SSR](./Streaming-SSR).
- **`children` is a positional snippet.** `{#snippet children(value)}` — single argument. Snippets without `(value)` won't compile.

## 7. Dependencies

- Requires `<RouterProvider>` mounted with an `ssr-data-plugin`-aware router. `useDeferred` calls `useRoute()` internally, which throws outside a provider.
- Loader must declare the corresponding key in `defer({ deferred: { <key>: Promise } })`.

## 8. Related

- [useDeferred](./useDeferred) — the lower-level composable `<Await>` builds on
- [Streamed](./Streamed) — wrapper that pairs with `<Await>` for cross-framework symmetry (no-op in Svelte; uses `{#await}` directly)
- [Streaming SSR](./Streaming-SSR) — framework-by-framework breakdown of deferred-data semantics
- [Svelte Integration Guide](./Svelte-Integration) — overview of the SSR surface
- `@real-router/ssr-data-plugin` — the `defer()` server-side primitive
