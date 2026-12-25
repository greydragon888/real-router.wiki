# Scroll Restoration

> Opt-in DOM-layer utility that preserves scroll position across navigations. Ships with every framework adapter as a `RouterProvider` prop (or `provideRealRouter` option in Angular).

## Why This Is Not a Plugin

Real-router's core is DOM-agnostic — it produces `{ name, params, search }` states, not DOM side-effects. `window.scrollY` is a DOM concern, so scroll restoration lives in `shared/dom-utils/` alongside `createRouteAnnouncer`, not in a `@real-router/scroll-plugin`. The routing-layer inputs it needs are already published: `state.transition.replace` / `.reload` by core, and a step through history by three URL plugins, each in a namespace of its own — `state.context.navigation` (`@real-router/navigation-plugin`), `state.context.browser` (`@real-router/browser-plugin`), `state.context.memory` (`@real-router/memory-plugin`). `@real-router/hash-plugin` publishes none.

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
| `scrollContainer`  | `window`    | Custom scroll root for virtual scrollers. Called whenever the utility reads or writes the position; `null` falls back to `window`. |
| `behavior`         | `"auto"`    | Forwarded to `scrollTo({ behavior })` and `scrollIntoView({ behavior })`. `"auto"` = browser default (usually instant), `"instant"` = explicit instant jump, `"smooth"` = animated transition. Smooth restore on back/traverse can feel disorienting; recommended for `mode: "top"` or anchor scroll only. See [MDN](https://developer.mozilla.org/en-US/docs/Web/API/ScrollToOptions/behavior). |
| `storageKey`       | `"real-router:scroll"` | sessionStorage key used to persist saved scroll positions. Override only when multiple independent `RouterProvider` instances share the same document and you need to isolate their scroll stores (micro-frontends, embedded widgets, testing). For a single-app single-provider setup the default is fine. |

## Behavior Matrix

Push/replace/reload disambiguation is **portable**: `state.transition.replace` and `state.transition.reload` are written by core and visible under any URL plugin (browser, hash, navigation, memory, none). A step through history — the `back` / `traverse` column — is read from the URL plugin's own namespace: `state.context.navigation` (`direction === "back"` or `navigationType === "traverse"`), `state.context.browser.source === "popstate"`, or `state.context.memory.direction` (`"back"` / `"forward"`).

| Mode        | `push` (forward, new entry)           | `back` / `traverse`         | `replace` | `reload` |
| ----------- | ------------------------------------- | --------------------------- | --------- | -------- |
| `"restore"` | anchor (if `#hash`) else top          | restore saved position      | no-op     | restore  |
| `"top"`     | top                                   | top                         | top       | top      |
| `"native"`  | browser default                       | browser default             | browser default | browser default |

The `replace` and `reload` columns work under **any URL plugin**, including `@real-router/browser-plugin` — `route.transition.replace` and `route.transition.reload` (set by core from `NavigationOptions`) drive the disambiguation. Under `@real-router/navigation-plugin` the `reload` column additionally triggers on `state.context.navigation.navigationType === "reload"`, which covers a reload the browser classifies without a `router.navigate(...)` call (F5 priming, see below); the plugin's `"replace"` always comes with `route.transition.replace`.

Under `@real-router/hash-plugin` the `back` / `traverse` column reads as `replace`: the plugin publishes no step through history and commits a popstate as a replace, so Back and Forward leave the scroll where it was.

Under `@real-router/navigation-plugin` the utility's write is the only one on a Back or Forward from an entry whose mode is `"manual"`: in modes `"restore"` and `"top"` the utility sets `history.scrollRestoration` to `"manual"`, and the plugin intercepts such a traversal with `scroll: "manual"`, so the browser restores nothing after it. The mode is kept per entry — see "Switching the mode within a document" under [Known Limitations](#known-limitations).

**F5 / cross-document reload** restoration is gated on browser support for [`navigation.activation`](https://developer.mozilla.org/en-US/docs/Web/API/NavigationActivation) (Baseline 2026: Chrome 123+, Firefox 147+, Safari 26.2+) **and** the navigation-plugin priming: the plugin reads `navigation.activation.navigationType` on construction and primes `state.context.navigation.navigationType = "reload"` for the first transition. `route.transition.reload` is **not** set on F5 (no `opts.reload` is passed), so the navigation-plugin priming is what makes F5 restoration work — `scroll-restore.ts` reads `route.transition.reload || nav?.navigationType === "reload"` to cover both paths. On older Chromium (102–122) the first transition reports `"replace"`, and the `"reload"` column degrades to no-op. Under `@real-router/browser-plugin` there is no equivalent priming: the first transition is a plain replace, so after F5 the scroll stays where the browser put it (out of scope; would require a core-level F5 priming). See [Navigation-Plugin#cross-document-load-priming](Navigation-Plugin#cross-document-load-priming).

### Under `browser-plugin`, `mode: "restore"` reads the portable flags

`state.transition.replace` / `.reload` are written by core, and the plugin marks every popstate as `state.context.browser.source === "popstate"`:

| Transition (`mode: "restore"` under `browser-plugin`)                                          | Behaviour                        |
| ---------------------------------------------------------------------------------------------- | -------------------------------- |
| Programmatic replace (`navigate(..., { replace: true })`, OAuth callback, params canonicalization, `navigateToNotFound()`, auto-force from `UNKNOWN_ROUTE`) | **skip** (preserve scroll)       |
| Programmatic reload (`navigate(..., { reload: true })`)                                        | **restore** from `sessionStorage`|
| Forward push (`<Link>` without `replace`)                                                      | anchor (if `#hash`) else top     |
| Browser back / forward (popstate)                                                              | **restore** from `sessionStorage`|
| Fragment navigation (an in-page anchor, `location.hash = …`), and Back from its entry onto the page it was made on | **skip** (the scroll stays where it is; two quick Backs: see below) |
| F5 cross-document                                                                              | **skip** (no priming, see above) |
| **Scroll-spy emit** (forced same-route same-channels, `replace: true`)                          | **skip** (no magnetic snap during scroll) |

The plugin writes state into every history entry it commits, so a popstate onto an entry without state lands on one the plugin did not commit — a fragment navigation, or an entry other code pushed (see [Known Limitations](#known-limitations)) — rather than stepping through history. The utility reads that from the `state` of the `popstate` event. Back from an anchor's entry onto the page it was made on keeps the scroll only once the frame after the previous navigation has run: the second of two quick Backs across that entry, pressed while the landing route's async guard still holds the first, restores the page's saved position.

Want a snap on every transition instead? Use `mode: "top"`.

The scroll-spy interaction is critical: spy emits with `replace: true`, so `state.transition.replace === true` makes scroll-restoration skip them. Without this, every spy emit would call `scrollToHashOrTop` → viewport jump on every scroll-tick → magnetic-snap loop. The same portable flag handles the interaction under both `browser-plugin` and `navigation-plugin`. See [Scroll Spy](./Scroll-Spy) for the full anti-flicker architecture.

## Hash Source Resolution

When `anchorScrolling: true`, `scroll-restore.ts` resolves the target id via two paths depending on whether a URL plugin is installed:

- **Plugin context path** — `state.context.url.hash` (populated by `browser-plugin` or `navigation-plugin`). Already decoded, no leading `#`. Used directly for `document.getElementById()` lookup; no further decoding.
- **DOM fallback path** — `globalThis.location.hash` (raw, percent-encoded). Decoded via `decodeURIComponent` with try/catch fallback to the raw substring for malformed `%XX` sequences.

Branches are kept separate to avoid double-decoding. The plugin-context value is already canonical decoded form; running `decodeURIComponent` on it would throw on a bare `%`.

Under `@real-router/hash-plugin`, `state.context.url` is `undefined` (hash-plugin owns `#` as the route delimiter — see [hash-plugin](hash-plugin)), so the fallback path is used. Under `@real-router/memory-plugin`, which publishes no `state.context.url` either, the fallback path reads the document's own `location.hash`, which the memory router does not write.

For URL-fragment routing patterns that should NOT trigger scroll (tab UIs), use `<Link hash>` without `scrollRestoration` — see [Hash](Hash) for the no-scroll pattern.

## Storage Key Strategy

The utility keys saved positions by **location** — `state.path`, the form the router prints the current URL in — not per history-entry UUID. Both channels take part, because both are in the path: paginated and filtered views keep their own positions, so on `/list/:cat?page&sort` the buckets are `/list/shoes?page=1` and `/list/shoes?page=2`. The router prints declared query keys in the order the route declares them, so the bucket does not depend on the order you passed them in. An undeclared key, which the default `queryParamsMode: "loose"` prints, follows the order of your bag, and two orders are two buckets.

Reading the printed path rather than rebuilding a key from the bags is what makes the bucket stable across the two ways of reaching a location. A `<Link routeSearch={{ page: "2" }}>` click hands the router the string `"2"`; the same URL typed into the address bar parses to the number `2` under the default `numberFormat: "auto"`. A key built from the bags would put those in different buckets and restore `0` on the way back — silently, because "nothing saved" and "saved at the top" are the same reading.

Two history entries at the identical URL share one bucket; the latest save wins.

This choice is deliberate: `history.state.key` (Navigation API) is plugin-internal and not part of the public router contract. Adding cross-entry UUIDs would require coordinated changes in `browser-plugin`. The location key satisfies ~99% of real-world UX (list → item → back) with zero plugin coupling.

## Virtual Scroll Recipe

Pass a function that returns the scrollable element. It is called whenever the utility reads or writes the position, so an element that mounts after the provider is picked up once it exists. The function can also return an element that your component keeps in its state.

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

- **Lifecycle:** the provider creates the utility when it mounts with the option set and destroys it when it unmounts; under Angular the utility lives as long as the injection context of `provideRealRouter`.
- **Capture on navigate:** `router.subscribe` fires on transition success **before** the framework re-renders the new route. At that moment `window.scrollY` still reflects the old DOM. The utility reads it synchronously, keyed by `previousRoute`.
- **Capture on reload / tab close:** a single `pagehide` listener saves the current route's position before unload.
- **The commit that completes a hydration** — the navigation `router.completeHydration()` makes after the first render ([SSR Hydration](./SSR-Hydration#completing-hydration)) — captures nothing: the position on screen belongs to the entry the browser opened, and `previousRoute` is the state the server rendered, whose path names another entry.
- **Before a hydration completes**, while `hydrateRouter` holds the address, the page on screen belongs to the entry the browser opened: a navigation that leaves the server's State, such as a redirect an application makes on mount, and a `pagehide` save the position under that entry as well as under the server's State, and under `browser-plugin` and `navigation-plugin` a Back to it restores the position there, also after a script rewrites the address in place to the server's path.
- **Restore:** runs in a `requestAnimationFrame` after the commit and is re-applied on each following frame, up to ten more, until the page — or the container — is tall enough to hold the saved position; while a `scrollContainer` getter returns `null`, each frame writes to `window` and none ends the loop. A later navigation stops it, unless it is a replace on the same route that neither steps through history nor reloads, such as a scroll-spy update.

No scroll listener and no `setTimeout` capture loop: positions are captured at the two moments above. A `popstate` listener captures nothing — it tells a fragment navigation from a step through history.

## Known Limitations

- **Mobile `pagehide`:** some mobile browsers skip `pagehide` when the app is killed. Accept the degradation — saved positions simply miss one update.
- **`@real-router/hash-plugin`:** Back and Forward do not restore — the plugin publishes no step through history (see the [Behavior Matrix](#behavior-matrix)).
- **One position per location** ([Storage Key Strategy](#storage-key-strategy)): Back from a fragment's entry onto the page it was made on does not bring back the position the page had before the fragment navigation.
- **History entries other code creates:** under `browser-plugin`, Back onto an entry another library pushed (a history-backed modal), or one whose state it cleared with `history.replaceState(null, …)`, reads as a fragment navigation and is not restored.
- **Leaving during a restore:** a navigation made before the page is tall enough to hold the saved position captures the position reached so far.
- **Leaving before a hydration completes, after a reload (`navigation-plugin`):** a reload of an entry whose address shows another State than the server's restores its position with the commit of `router.completeHydration()`. A navigation that leaves the page before that commit saves the position on screen in place of the one the reload would have restored.
- **Scrolling during a restore:** while a restore re-applies the saved position — for at most ten frames after its first write — a scroll the user makes is pulled back.
- **Switching the mode within a document:** the browser keeps `history.scrollRestoration` per entry. The utility sets `"manual"` on the entry active when it is created, every entry pushed while it runs copies it, and `destroy()` restores the previous value on the active entry only. The History API applies the mode of the entry a Back or Forward lands on, `navigation-plugin` the mode of the entry it leaves, and a switch ends the same way under both plugins:
  - From `"restore"` or `"top"` to `"native"`: the entries pushed while the utility ran keep `"manual"`, and the browser restores no Back or Forward between two of them. The second Back onto a list left at 3000 does not return there (measured on Chromium 153, Firefox 157 and WebKit 27.2).
  - From `"native"` to `"restore"` or `"top"`: the entries made before the switch keep `"auto"`, and Chromium restores a Back or Forward between two of them about 10 ms after the utility's write. In mode `"top"` such a Back ends where the page was left (measured on Chromium 153; Firefox 157 and WebKit 27.2 end at the top).
- **Multiple `RouterProvider`s:** the utility flips `history.scrollRestoration = "manual"` on create and restores the previous value on destroy. With overlapping providers, the last destroy restores the pre-first-create value. Uncommon in practice.
- **Default mode is `"restore"`:** when you opt in without options, restoration is active. Use `mode: "top"` to always scroll to top, or `mode: "native"` to disable the utility and let the browser handle restore (`history.scrollRestoration === "auto"`). Note: `mode: "native"` is the **opposite** of the DOM `"manual"` value — utility's `native` keeps the browser in charge; DOM `"manual"` puts the app in charge.

## See Also

- [Scroll Spy](./Scroll-Spy) — opposite direction (scroll position → URL hash). Composes cleanly with restoration via the portable `state.transition.replace` flag.
- [Hash](./Hash) — `<Link hash>`, `state.context.url`, hash-aware active state.
- [View Transitions](./View-Transitions) — sibling `shared/dom-utils/` utility with the same adapter pattern.
- [`shared/dom-utils/route-announcer.ts`](https://github.com/greydragon888/real-router/blob/master/shared/dom-utils/route-announcer.ts) — precedent utility (WCAG `aria-live` announcer) with the same adapter pattern.
- [`@real-router/navigation-plugin`](./Navigation-Plugin) — publishes `state.context.navigation.direction` / `navigationType`.
