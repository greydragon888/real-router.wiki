# Scroll Restoration

> Opt-in DOM-layer utility that preserves scroll position across navigations. Ships with every framework adapter as a `RouterProvider` prop (or `provideRealRouter` option in Angular).

## Why This Is Not a Plugin

Real-router's core is DOM-agnostic — it produces `{ name, params }` pairs, not DOM side-effects. `window.scrollY` is a DOM concern, so scroll restoration lives in `shared/dom-utils/` alongside `createRouteAnnouncer`, not in a `@real-router/scroll-plugin`. The routing-layer inputs it needs (navigation direction, navigation type) are already published by `@real-router/navigation-plugin` via `state.context.navigation`.

This parallels the layered architecture: **routing = identity**, **view adapters = DOM**. A plugin would duplicate a channel that already exists on the public router contract.

## Opt In

### React / Preact / Solid

```tsx
<RouterProvider router={router} scrollRestoration={{ mode: "restore" }}>
  {/* ... */}
</RouterProvider>
```

### Svelte

```svelte
<RouterProvider {router} scrollRestoration={{ mode: "restore" }}>
  <!-- ... -->
</RouterProvider>
```

### Vue

```vue
<RouterProvider :router="router" :scroll-restoration="{ mode: 'restore' }">
  <!-- ... -->
</RouterProvider>
```

### Angular

```ts
import { provideRealRouter } from "@real-router/angular";

bootstrapApplication(AppComponent, {
  providers: [
    provideRealRouter(router, {
      scrollRestoration: { mode: "restore" },
    }),
  ],
});
```

Omit `scrollRestoration` (or set it to `undefined`) to leave browser default restoration intact. No global side-effects until you opt in.

## Options

```ts
interface ScrollRestorationOptions {
  mode?: "restore" | "top" | "native";
  behavior?: "auto" | "instant" | "smooth";
  storageKey?: string;
  anchorScrolling?: boolean;
  scrollContainer?: () => HTMLElement | null;
}
```

| Option             | Default     | Purpose                                                                                          |
| ------------------ | ----------- | ------------------------------------------------------------------------------------------------ |
| `mode`             | `"restore"` | `restore`: save on leave, restore on back. `top`: scroll to top on every navigation. `native`: utility is disabled, browser's built-in restore (`history.scrollRestoration === "auto"`) takes over. |
| `anchorScrolling`  | `true`      | On push, scroll to `document.getElementById(hash)` if present. Hash is read from `state.context.url.hash` (decoded) when a URL plugin is installed, or from `globalThis.location.hash` (encoded, decoded with try/catch) otherwise. |
| `scrollContainer`  | `window`    | Custom scroll root for virtual scrollers. Evaluated once at init.                                |
| `behavior`         | `"auto"`    | Forwarded to `scrollTo({ behavior })` and `scrollIntoView({ behavior })`. `"auto"` = browser default (usually instant), `"instant"` = explicit instant jump, `"smooth"` = animated transition. Smooth restore on back/traverse can feel disorienting; recommended for `mode: "top"` or anchor scroll only. See [MDN](https://developer.mozilla.org/en-US/docs/Web/API/ScrollToOptions/behavior). |
| `storageKey`       | `"real-router:scroll"` | sessionStorage key used to persist saved scroll positions. Override only when multiple independent `RouterProvider` instances share the same document and you need to isolate their scroll stores (micro-frontends, embedded widgets, testing). For a single-app single-provider setup the default is fine. |

## Behavior Matrix

Push/replace/reload disambiguation is **portable**: `state.transition.replace` and `state.transition.reload` are written by core and visible under any URL plugin (browser, hash, navigation, memory, none). Direction and `traverse` classification still come from `state.context.navigation` (published by `@real-router/navigation-plugin`).

| Mode        | `push` (forward, new entry)           | `back` / `traverse`         | `replace` | `reload` |
| ----------- | ------------------------------------- | --------------------------- | --------- | -------- |
| `"restore"` | anchor (if `#hash`) else top          | restore saved position      | no-op     | restore  |
| `"top"`     | top                                   | top                         | top       | top      |
| `"native"`  | browser default                       | browser default             | browser default | browser default |

The `replace` and `reload` columns work under **any URL plugin**, including `@real-router/browser-plugin` — `route.transition.replace` and `route.transition.reload` (set by core from `NavigationOptions`) drive the disambiguation. Under `@real-router/navigation-plugin` the same columns additionally trigger on `state.context.navigation.navigationType === "replace" | "reload"`, which covers events the browser classifies without a `router.navigate(...)` call (e.g. F5 priming, see below).

Without `@real-router/navigation-plugin`, the `back` / `traverse` column degrades to `"top"` semantics — direction is browser-classified and there is no portable analogue today.

**F5 / cross-document reload** restoration is gated on browser support for [`navigation.activation`](https://developer.mozilla.org/en-US/docs/Web/API/NavigationActivation) (Baseline 2026: Chrome 123+, Firefox 147+, Safari 26.2+) **and** the navigation-plugin priming: the plugin reads `navigation.activation.navigationType` on construction and primes `state.context.navigation.navigationType = "reload"` for the first transition. `route.transition.reload` is **not** set on F5 (no `opts.reload` is passed), so the navigation-plugin priming is what makes F5 restoration work — `scroll-restore.ts` reads `route.transition.reload || nav?.navigationType === "reload"` to cover both paths. On older Chromium (102–122) the first transition reports `"replace"`, and the `"reload"` column degrades to no-op. Under `@real-router/browser-plugin` there is no equivalent priming, so F5 restoration is not available today (out of scope; would require a core-level F5 priming). See [Navigation-Plugin#cross-document-load-priming](Navigation-Plugin#cross-document-load-priming).

### Under `browser-plugin`, `mode: "restore"` reads the portable flags

`state.transition.replace` / `.reload` are written by core, so `browser-plugin` gets the same disambiguation `navigation-plugin` has:

| Transition (`mode: "restore"` under `browser-plugin`)                                          | Behaviour                        |
| ---------------------------------------------------------------------------------------------- | -------------------------------- |
| Programmatic replace (`navigate(..., { replace: true })`, OAuth callback, params canonicalization, `navigateToNotFound()`, auto-force from `UNKNOWN_ROUTE`) | **skip** (preserve scroll)       |
| Programmatic reload (`navigate(..., { reload: true })`)                                        | **restore** from `sessionStorage`|
| Forward push (`<Link>` without `replace`), browser back/forward (popstate), F5 cross-document  | anchor (if `#hash`) else top     |
| **Scroll-spy emit** (forced same-route same-channels, `replace: true`)                          | **skip** (no magnetic snap during scroll) |

Want a snap on every transition instead? Use `mode: "top"`.

The scroll-spy interaction is critical: spy emits with `replace: true`, so `state.transition.replace === true` makes scroll-restoration skip them. Without this, every spy emit would call `scrollToHashOrTop` → viewport jump on every scroll-tick → magnetic-snap loop. The same portable flag handles the interaction under both `browser-plugin` and `navigation-plugin`. See [Scroll Spy](./Scroll-Spy) for the full anti-flicker architecture.

## Hash Source Resolution

When `anchorScrolling: true`, `scroll-restore.ts` resolves the target id via two paths depending on whether a URL plugin is installed:

- **Plugin context path** — `state.context.url.hash` (populated by `browser-plugin` or `navigation-plugin`). Already decoded, no leading `#`. Used directly for `document.getElementById()` lookup; no further decoding.
- **DOM fallback path** — `globalThis.location.hash` (raw, percent-encoded). Decoded via `decodeURIComponent` with try/catch fallback to the raw substring for malformed `%XX` sequences.

Branches are kept separate to avoid double-decoding. The plugin-context value is already canonical decoded form; running `decodeURIComponent` on it would throw on a bare `%`.

Under `@real-router/hash-plugin`, `state.context.url` is `undefined` (hash-plugin owns `#` as the route delimiter — see [hash-plugin](hash-plugin)), so the fallback path is used. Under `@real-router/memory-plugin` or any non-URL runtime, `globalThis.location` does not exist; `anchorScrolling` is a no-op.

For URL-fragment routing patterns that should NOT trigger scroll (tab UIs), use `<Link hash>` without `scrollRestoration` — see [Hash](Hash) for the no-scroll pattern.

## Storage Key Strategy

The utility keys saved positions by **location** — `state.path`, the form the router prints the current URL in — not per history-entry UUID. Both channels take part, because both are in the path: paginated and filtered views keep their own positions, so on `/list/:cat?page&sort` the buckets are `/list/shoes?page=1` and `/list/shoes?page=2`. The router prints the query in a canonical order, so the bucket does not depend on the order you passed the params in.

Reading the printed path rather than rebuilding a key from the bags is what makes the bucket stable across the two ways of reaching a location (#1923). A `<Link routeSearch={{ page: "2" }}>` click hands the router the string `"2"`; the same URL typed into the address bar parses to the number `2` under the default `numberFormat: "auto"`. A key built from the bags would put those in different buckets and restore `0` on the way back — silently, because "nothing saved" and "saved at the top" are the same reading.

Two history entries at the identical URL share one bucket; the latest save wins.

This choice is deliberate: `history.state.key` (Navigation API) is plugin-internal and not part of the public router contract. Adding cross-entry UUIDs would require coordinated changes in `browser-plugin`. The location key satisfies ~99% of real-world UX (list → item → back) with zero plugin coupling.

> **Upgrading?** The key format changed in this release, so positions saved by an
> earlier version are orphaned once — the first back-navigation after the upgrade
> lands at the top of the page. Nothing else is affected; the orphaned entries are
> overwritten as the user browses.

## Virtual Scroll Recipe

Pass a function that returns the scrollable element. It is called **once** at provider mount, so ensure the element is available when the provider mounts (or wrap in a lazy container).

```tsx
<RouterProvider
  router={router}
  scrollRestoration={{
    mode: "restore",
    scrollContainer: () => document.querySelector<HTMLElement>("#virtual-list"),
  }}
>
  {/* ... */}
</RouterProvider>
```

For container DOM that mounts after the provider, keep `scrollContainer` returning `null` until ready — the utility falls back to `window` transparently.

## Capture & Restoration Timing

- **Capture on navigate:** `router.subscribe` fires on transition success **before** the framework re-renders the new route. At that moment `window.scrollY` still reflects the old DOM. The utility reads it synchronously, keyed by `previousRoute`.
- **Capture on reload / tab close:** a single `pagehide` listener saves the current route's position before unload.
- **Restore:** wrapped in double `requestAnimationFrame` so the new route's DOM is mounted before the scroll call.

No throttled scroll listener, no `setTimeout` capture loop — just two discrete event sources.

## Known Limitations

- **Mobile `pagehide`:** some mobile browsers skip `pagehide` when the app is killed. Accept the degradation — saved positions simply miss one update.
- **Multiple `RouterProvider`s:** the utility flips `history.scrollRestoration = "manual"` on create and restores the previous value on destroy. With overlapping providers, the last destroy restores the pre-first-create value. Uncommon in practice.
- **Default mode is `"restore"`:** when you opt in without options, restoration is active. Use `mode: "top"` to always scroll to top, or `mode: "native"` to disable the utility and let the browser handle restore (`history.scrollRestoration === "auto"`). Note: `mode: "native"` is the **opposite** of the DOM `"manual"` value — utility's `native` keeps the browser in charge; DOM `"manual"` puts the app in charge.

## See Also

- [Scroll Spy](./Scroll-Spy) — opposite direction (scroll position → URL hash). Composes cleanly with restoration via the portable `state.transition.replace` flag.
- [Hash](./Hash) — `<Link hash>`, `state.context.url`, hash-aware active state.
- [View Transitions](./View-Transitions) — sibling `shared/dom-utils/` utility with the same adapter pattern.
- [`shared/dom-utils/route-announcer.ts`](https://github.com/greydragon888/real-router/blob/master/shared/dom-utils/route-announcer.ts) — precedent utility (WCAG `aria-live` announcer) with the same adapter pattern.
- [`@real-router/navigation-plugin`](./Navigation-Plugin) — publishes `state.context.navigation.direction` / `navigationType`.
