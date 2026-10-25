# HttpStatusProvider

## 1. Overview

- **Name**: `HttpStatusProvider`
- **Purpose**: Wrap an SSR tree with a render-scoped `HttpStatusSink`, exposed via context for descendant [`<HttpStatusCode>`](./HttpStatusCode) instances to write into.
- **When to use**: Once per server-side `render()` call, around the root tree, before rendering. The SSR entry reads `sink.code` after `await render()` to set the HTTP response status.
- **Availability**: All 5 framework adapters — `@real-router/react/ssr`, `@real-router/preact/ssr`, `@real-router/solid/ssr`, `@real-router/vue/ssr`, `@real-router/svelte/ssr`. Semantics identical across adapters; Svelte uses `setContext`. **Angular has no provider component**: it supplies the sink through DI instead — `provideHttpStatusSink(sink)` returns `EnvironmentProviders` for the server bootstrap, and `<http-status-code>` injects `HTTP_STATUS_SINK`.

## 2. Import and Basic Usage

```svelte
<script lang="ts">
  import { HttpStatusProvider, createHttpStatusSink } from "@real-router/svelte/ssr";

  const sink = createHttpStatusSink();
</script>

<HttpStatusProvider {sink}>
  {#snippet children()}
    <App />
  {/snippet}
</HttpStatusProvider>
```

Descendant `<HttpStatusCode code={404} />` writes `404` into `sink.code`. The SSR entry reads `sink.code` after `await render(...)`:

```typescript
const { body } = await render(App, { props: { sink } }); // svelte/server returns { head, body }
res.status(sink.code ?? 200).send(body);
```

## 3. Props

| Prop       | Type              | Required | Default | Description                                                                                       |
| ---------- | ----------------- | -------- | ------- | ------------------------------------------------------------------------------------------------- |
| `sink`     | `HttpStatusSink`  | Yes      | —       | Mutable sink to capture the status. Construct one per request via `createHttpStatusSink()`.        |
| `children` | `Snippet`         | Yes      | —       | Tree to render inside the provider.                                                               |

## 4. Behavior

### Provider mechanism

```svelte
<script lang="ts">
  import { setContext } from "svelte";

  import { HTTP_STATUS_KEY } from "../context";

  setContext(HTTP_STATUS_KEY, sink);
</script>

{@render children()}
```

The provider calls `setContext(HTTP_STATUS_KEY, sink)` synchronously during init. Descendant `<HttpStatusCode>` instances read via `getContext<HttpStatusSink | undefined>(HTTP_STATUS_KEY)` and write `sink.code = code` once each.

### Sink lifecycle (per-request only)

The sink is **render-scoped**. Construct one per request via `createHttpStatusSink()`:

```typescript
import type * as express from "express";

export async function handler(req: express.Request, res: express.Response) {
  const sink = createHttpStatusSink(); // fresh per request
  const { body } = await render(App, { props: { sink } }); // svelte/server returns { head, body }
  res.status(sink.code ?? 200).send(body);
}
```

Do NOT share a sink across requests. Module-level singletons would leak status between concurrent requests.

### Don't `Object.freeze` the sink

`<HttpStatusCode>` writes `sink.code = code` during render. A frozen sink would throw `TypeError: Cannot assign to read only property 'code'` under ESM strict mode. Locked by property test `tests/property/httpStatusSink.properties.ts` Inv4.

### Nested providers — innermost wins

`getContext` walks the context chain, finds the **innermost** matching key. Nesting providers is supported but uncommon — typical setup has one provider at the root:

```svelte
<HttpStatusProvider sink={outerSink}>
  {#snippet children()}
    <!-- Outer sink available here. -->
    <HttpStatusProvider sink={innerSink}>
      {#snippet children()}
        <!-- Inner sink wins; <HttpStatusCode> writes here. -->
        <HttpStatusCode code={404} />  <!-- innerSink.code = 404 -->
      {/snippet}
    </HttpStatusProvider>
  {/snippet}
</HttpStatusProvider>
```

Tests pin nested-provider behavior — see `tests/functional/HttpStatusCode.test.ts:82-91`.

### Server-only mounting is the common pattern

Typical SSR + CSR setup mounts the provider only on the server:

```svelte
<!-- App.svelte -->
<script lang="ts">
  let { router, sink } = $props();
</script>

{#if sink}
  <HttpStatusProvider {sink}>
    {#snippet children()}
      <RootRoute {router} />
    {/snippet}
  </HttpStatusProvider>
{:else}
  <RootRoute {router} />
{/if}
```

Svelte 5's hydration walker tolerates the asymmetric `{#if sink}` branch — the server tree includes the provider, the client tree doesn't, and hydration succeeds without warnings. This is verified by `examples/web/svelte/ssr-examples/ssr/` e2e tests.

Vue/Solid require **symmetric** provider mounting; Svelte's tolerance is a feature of its hydration walker.

## 5. Examples

### Full SSR entry

```typescript
// entry-server.ts
import { render } from "svelte/server";
import App from "./App.svelte";
import { createHttpStatusSink } from "@real-router/svelte/ssr";

import { createRouter } from "@real-router/core";

export async function handle(url: string): Promise<Response> {
  const router = createRouter(routes);
  await router.start(url);

  const sink = createHttpStatusSink();
  const output = await render(App, {
    props: { router, sink },
  });

  return new Response(output.body, {
    status: sink.code ?? 200,
    headers: { "content-type": "text/html" },
  });
}
```

```svelte
<!-- App.svelte -->
<script lang="ts">
  import {
    HttpStatusProvider,
    type HttpStatusSink,
  } from "@real-router/svelte/ssr";

  import { RouterProvider } from "@real-router/svelte";

  import RootRoutes from "./RootRoutes.svelte";

  import type { Router } from "@real-router/core";

  let {
    router,
    sink,
  }: { router: Router; sink?: HttpStatusSink } = $props();
</script>

{#if sink}
  <HttpStatusProvider {sink}>
    {#snippet children()}
      <RouterProvider {router}>
        <RootRoutes />
      </RouterProvider>
    {/snippet}
  </HttpStatusProvider>
{:else}
  <RouterProvider {router}>
    <RootRoutes />
  </RouterProvider>
{/if}
```

### Conditional 404 inside a route component

```svelte
<!-- routes/Product.svelte -->
<script lang="ts">
  import { HttpStatusCode } from "@real-router/svelte/ssr";

  import { useRoute } from "@real-router/svelte";

  const { route } = useRoute();
  const product = route.current.context.data?.product;
</script>

{#if !product}
  <HttpStatusCode code={404} />
  <h1>Product not found</h1>
{:else}
  <ProductPage {product} />
{/if}
```

### Reusing the sink across multiple render passes (NOT supported)

```typescript
// WRONG — sink is per-request.
import type * as express from "express";

const sink = createHttpStatusSink(); // module-level

export async function handler(req: express.Request, res: express.Response) {
  // sink leaks between concurrent requests.
  const { body } = await render(App, { props: { sink } }); // svelte/server returns { head, body }
  res.status(sink.code ?? 200).send(body);
}
```

```typescript
// RIGHT — fresh sink per request.
import type * as express from "express";

export async function handler(req: express.Request, res: express.Response) {
  const sink = createHttpStatusSink();
  const { body } = await render(App, { props: { sink } }); // svelte/server returns { head, body }
  res.status(sink.code ?? 200).send(body);
}
```

## 6. Gotchas

- **Per-request only.** Don't reuse the sink. Module-level singletons leak status between concurrent requests. Pinned by property test Inv1 (fresh per call, cross-write isolation).
- **Don't freeze.** `Object.freeze(sink)` causes write failures under ESM strict mode.
- **Provider runs once at component init.** Replacing `sink` mid-render isn't a supported pattern — the `setContext` call is captured once. To switch sinks, remount the provider.
- **Last write wins.** Multiple `<HttpStatusCode />` in the same render write to the same sink in template order; later writes overwrite earlier ones.
- **`getContext` is read by descendants once per instance.** Once a `<HttpStatusCode>` reads the sink at init, it doesn't re-read on reactivity. Replace the sink → no effect on already-mounted `<HttpStatusCode>` instances.

## 7. Dependencies

- `HttpStatusSink` type from `@real-router/svelte/ssr` (factory: `createHttpStatusSink`).
- Svelte 5.x for `setContext` + runes.
- No `<RouterProvider>` requirement — `<HttpStatusProvider>` is independent of routing.

## 8. Related

- [HttpStatusCode](./HttpStatusCode) — the descendant component that writes to the sink
- [Svelte Integration Guide](./Svelte-Integration) — overview of the SSR surface
- [Server-Side Rendering](./ssr) — full SSR setup guide
- `createHttpStatusSink()` — sink factory; construct one per request
