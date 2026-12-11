# ClientOnly

## 1. Overview

- **Name**: `ClientOnly`
- **Purpose**: Render a `fallback` (default: `null`) on the server, swap to `children` after hydration on the client.
- **When to use**: Wrap UI that depends on browser-only APIs (`window`, `localStorage`, `IntersectionObserver`, geolocation, etc.) and would crash or differ between server and client.
- **Availability**: All 6 framework adapters — `@real-router/react/ssr`, `@real-router/preact/ssr`, `@real-router/solid/ssr`, `@real-router/vue/ssr`, `@real-router/svelte/ssr`, `@real-router/angular/ssr`. Same semantics everywhere; the prop shape differs per framework (see Props).

## 2. Import and Basic Usage

```svelte
<script lang="ts">
  import { ClientOnly } from "@real-router/svelte/ssr";

  import BrowserApiWidget from "./BrowserApiWidget.svelte";
  import Skeleton from "./Skeleton.svelte";
</script>

<ClientOnly>
  {#snippet children()}
    <BrowserApiWidget />
  {/snippet}
  {#snippet fallback()}
    <Skeleton />
  {/snippet}
</ClientOnly>
```

On the server, only the `Skeleton` is emitted to HTML. Once the component hydrates on the client, an `$effect` flips an internal `mounted` flag and `BrowserApiWidget` replaces the skeleton.

## 3. Props

| Prop       | Type      | Required | Default     | Description                                                                                                                |
| ---------- | --------- | -------- | ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| `children` | `Snippet` | Yes      | —           | Snippet rendered only on the client (after hydration).                                                                     |
| `fallback` | `Snippet` | No       | `undefined` | Snippet rendered on the server and immediately after hydration before the `$effect` fires. Omit to emit nothing on the server. |

> **The table above is the Svelte surface.** The component ships in six shapes:
> React and Preact take `children` / `fallback` as props, where `fallback` defaults to
> `null`; Solid takes the same two props and renders them through `<Show>`; Vue uses its
> `default` and `fallback` slots; Svelte takes the two snippets above; Angular projects
> `<ng-content>` and takes `fallback` as a `TemplateRef` input on `<client-only>`. Angular
> flips its `mounted` signal in `afterNextRender`, which does not run on the server, so
> the server renders the fallback.


## 4. Behavior

### Implementation

```svelte
<script lang="ts">
  let mounted = $state(false);

  $effect(() => {
    mounted = true;
  });
</script>

{#if mounted}
  {@render children()}
{:else if fallback}
  {@render fallback()}
{/if}
```

- `$effect` does NOT run on the server (Svelte's SSR compiler emits the rune as a no-op).
- Initial render produces `mounted = false` → fallback (or nothing) ships.
- Client mounts the component, `$effect` fires, `mounted = true` → re-renders with `children`.

### Hydration mismatches

`ClientOnly` is **hydration-safe in Svelte 5**: the framework tolerates the `{#if mounted}` branch flipping between server (`false`) and client (`true` after effect). No `console.error` warnings, no DOM-mismatch crashes — verified by `examples/web/svelte/ssr-examples/ssr/`.

This contrasts with Vue/Solid which require symmetric provider mounting; Svelte's hydration walker accepts asymmetric branches.

### No SEO indexing

Content rendered inside `<ClientOnly>` does NOT appear in the SSR HTML. Search engines and link previewers see only the `fallback`. Move SEO-critical content out of `<ClientOnly>`.

## 5. Examples

### Browser-only widget (no SEO impact)

```svelte
<script lang="ts">
  import { ClientOnly } from "@real-router/svelte/ssr";

  import Map from "./Map.svelte"; // uses window.navigator.geolocation
</script>

<ClientOnly>
  {#snippet children()}
    <Map />
  {/snippet}
  {#snippet fallback()}
    <div class="map-skeleton" aria-label="Loading map">Loading map…</div>
  {/snippet}
</ClientOnly>
```

### Silent (no fallback) — useful when an empty server render is OK

```svelte
<ClientOnly>
  {#snippet children()}
    <PortalMount />
  {/snippet}
</ClientOnly>
```

### `localStorage`-dependent UI

```svelte
<script lang="ts">
  import { ClientOnly } from "@real-router/svelte/ssr";
</script>

<ClientOnly>
  {#snippet children()}
    {@const theme = localStorage.getItem("theme") ?? "light"}
    <ThemeToggle initial={theme} />
  {/snippet}
  {#snippet fallback()}
    <ThemeToggle initial="light" />
  {/snippet}
</ClientOnly>
```

### Pair with `<ServerOnly>` for symmetric splits

```svelte
<ServerOnly>
  {#snippet children()}
    <SeoMetaStrip />
  {/snippet}
</ServerOnly>

<ClientOnly>
  {#snippet children()}
    <InteractiveDashboard />
  {/snippet}
</ClientOnly>
```

## 6. Gotchas

- **No SSR content for SEO.** Content inside `children` only exists post-hydration. If the content matters for SEO/social previews, either move it out or duplicate critical info in the `fallback`.
- **Flash on hydration.** Users see `fallback` briefly during hydration. Use a skeleton that matches the final layout (same dimensions) to avoid CLS (Cumulative Layout Shift).
- **`$effect` is the gate.** The flip happens after the initial post-hydration tick. For "render-time" client detection, this is fine — but don't rely on `mounted` for synchronous logic in `<script>`.
- **No prop to opt out of fallback on first paint.** The fallback always renders on server + before-mount on client. If you need an empty render on the server but a synchronous detection on the client, use a `typeof window !== "undefined"` check inside a regular component (sacrificing SSR/CSR template parity).

## 7. Dependencies

- No `<RouterProvider>` requirement — `<ClientOnly>` is environment-only, not router-aware.
- The snippets above need Svelte 5.7+ for runes; every adapter carries its own baseline, taken from its `peerDependencies` — React 18+, Preact 10.28+, Solid 1.7+, Vue 3.3+, Angular 22+.

## 8. Related

- [ServerOnly](./ServerOnly) — symmetric inverse: renders on server, swaps to `fallback` after hydration
- [Svelte Integration Guide](./Svelte-Integration) — overview of the SSR surface
- [SSR Hydration](./SSR-Hydration) — full SSR/hydration lifecycle documentation
