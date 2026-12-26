# Hash Fragment Support

> First-class URL fragment ("hash") support in the URL plugin layer. Drives tab-style UIs, anchor links, and any state that should live in the URL after `#` — without leaving routing-core.

## Overview

A URL fragment is everything after `#` in `https://example.com/settings#profile`. Real-router treats it as **URL-layer state** owned by `@real-router/browser-plugin` and `@real-router/navigation-plugin`. The hash is published per transition via `state.context.url`, available to subscribers, sources, and `<Link>` components in every framework adapter.

**Use cases:**

- **Tab UIs** — `/settings#profile`, `/settings#account`, `/settings#billing` share one path but render different tab panes.
- **Anchor scrolling** — `<a href="#section">` integrates with scroll restoration to call `scrollIntoView` on matching `id` attributes.
- **Bookmarkable view state** — sub-views that should round-trip via copy-paste URL but don't warrant a new route.

**Plugin support:**

| Plugin | URL fragments |
| --- | --- |
| [`@real-router/browser-plugin`](browser-plugin) | ✅ Full support (tri-state, popstate, recovery, F5 priming) |
| [`@real-router/navigation-plugin`](Navigation-Plugin) | ✅ Full support (mirrors browser-plugin behavior on the Navigation API) |
| [`@real-router/hash-plugin`](hash-plugin) | ❌ Mutually exclusive — `#` is the route delimiter (warn-once on `opts.hash`) |

## Architecture

### `state.context.url` namespace

Both URL plugins claim the `"url"` namespace via `api.claimContextNamespace("url")` and write a frozen `UrlContext` on every successful transition:

```ts
interface UrlContext {
  /** Decoded URL fragment, no leading `#`. Empty string when URL has no fragment. */
  hash: string;
  /** Whether `hash` differs from the previous transition's `state.context.url.hash`. */
  hashChanged: boolean;
}
```

```ts
import { browserPluginFactory } from "@real-router/browser-plugin";

router.usePlugin(browserPluginFactory());

router.subscribe(({ route }) => {
  console.log(route.context.url?.hash); // "profile"
  console.log(route.context.url?.hashChanged); // true when the fragment changed
});
```

`state.context.url` is `undefined` in three cases:

1. No URL plugin installed (memory-plugin, custom plugin without URL semantics).
2. `@real-router/hash-plugin` is installed (it does not claim the `"url"` namespace by design).
3. The transition has not completed (during initial `router.start()`).

### Mutual exclusivity

Only one URL plugin may be installed per router instance. `browser-plugin` and `navigation-plugin` both claim `"url"` — the second `usePlugin()` call would throw on the duplicate claim. `hash-plugin` is mutually exclusive with both because it owns `#` as the route delimiter.

### Encoding contract

- **In `state.context.url.hash`**: stored **decoded**, no leading `#`. Symmetric to `state.params` (which strip `?` and decode percent-escapes).
- **In the URL bar**: encoded via `encodeURI(s).replace(/#/g, "%23")`. This preserves RFC-3986 fragment sub-delims (`&`, `=`, `?`, `:`, `@`), which `encodeURIComponent` would encode as well.
- **On read** (popstate, Navigation API event): decoded via `decodeURIComponent` with try/catch fallback to raw input for malformed `%XX` sequences.

You write decoded values everywhere — the URL plugin handles encoding at the boundary.

## API Surface

### `router.navigate(name, params, search, options)` — tri-state `hash`

Options sit at position **4**, after the query channel at position 3. Pass `undefined` (or the query bag) for `search` when you only want the option.

```ts
// undefined (default) — preserve current URL hash
router.navigate("settings");

// "" — clear the hash explicitly
router.navigate("settings", {}, undefined, { hash: "" });

// non-empty — set the hash
router.navigate("settings", {}, undefined, { hash: "billing" });

// with a query value alongside
router.navigate("settings", {}, { tab: "billing" }, { hash: "invoices" });
```

Same widening on `router.buildUrl(name, params, search?, options?)` and `router.replaceHistoryState(name, params, search?, options?)`.

### `state.context.url.hashChanged` signal

`hashChanged` is `true` when the committed fragment differs from the previous transition's, whatever started the navigation: a `<Link hash>` click, `router.navigate(..., { hash })`, back/forward, an anchor click, a scroll-spy emit. A navigation that changes the route and the fragment together sets it too. Use it to gate side effects that follow the fragment:

```ts
router.subscribe(({ route }) => {
  if (route.context.url?.hashChanged) {
    analytics.track("hash_navigation", { hash: route.context.url.hash });
  }
});
```

### `<Link hash>` prop

Every framework adapter exposes a `hash?: string` prop on `<Link>` (or `[realLink]` directive in Angular). Same tri-state semantics as `router.navigate`. See the per-framework code below.

### `navigateWithHash` helper

The click handler in every adapter routes through `navigateWithHash` from `shared/dom-utils/link-utils.ts`. When `hash` differs from `state.context.url.hash` and the link points at the location you are already on, the helper auto-adds `force: true, hashChange: true` — bypasses core's `SAME_STATES` rejection. "The location you are already on" is first asked of `router.isActiveRoute`, so it covers **both** channels (`routeParams` and `routeSearch`) and does not care how the values were written: a link with `routeSearch={{ page: "2" }}` matches a state parsed from `?page=2`, where the value is the number `2`. This is what makes tab-style UIs work: clicking `<Link hash="account">` while already on `/settings#profile` triggers a normal transition instead of a silent no-op.

When `router.isActiveRoute` answers yes, the navigation carries the **same query the helper asked about** — so a `<Link hash="…">` with no `routeSearch` keeps the query you are looking at instead of clearing it. `hashChange: true` announces "same location, different fragment", and the transition it wraps honours that. To move the fragment *and* clear the query, pass an explicit `routeSearch={{}}`.

A link can also print the URL you are on with values other than the page's — for example an empty array under any `arrayFormat`, `null` under `nullFormat: "hidden"`, a query key a plugin adds to the link, or the parent of an index route at the same URL. Unless the link's own options carry `force: true` or `reload: true`, core compares paths and refuses that link's navigation as `SAME_STATES`. The helper re-commits the page you are on with the new fragment instead: the route, params and query stay as they are, and no guard runs. A link whose options carry `force: true` or `reload: true` is navigated as written, since core does not refuse it. So is a link on a 404 page: `navigate` cannot re-commit that page.

## `<Link hash>` per Framework

### React / Preact

```tsx
<nav>
  <Link routeName="settings" hash="profile">Profile</Link>
  <Link routeName="settings" hash="account">Account</Link>
  <Link routeName="settings" hash="billing">Billing</Link>
</nav>
```

When the active tab changes, only two of these links render: the one that was active and the one that becomes active.

### Solid

```tsx
<Link routeName="settings" hash="profile">Profile</Link>
<Link routeName="settings" hash="account">Account</Link>
```

Setting `hash` forces the slow path (the fast-path `routeSelector` is hash-agnostic). `useFastPath` is captured at init — flipping `hash` between `undefined` and a value mid-session does not switch fast↔slow path. Workaround: key remount.

### Vue

```vue
<template>
  <Link routeName="settings" hash="profile">Profile</Link>
  <Link routeName="settings" hash="account">Account</Link>
</template>
```

`hash` is tracked by `computed`, so reactive `ref`/`computed` sources are picked up.

### Svelte

```svelte
<Link routeName="settings" hash="profile">Profile</Link>
<Link routeName="settings" hash="account">Account</Link>
```

`hash` is reactive via Svelte 5 `$derived` — passing a `$state` rune updates href and active class on change.

### Angular

```html
<a realLink [routeName]="'settings'" [hash]="'profile'">Profile</a>
<a realLink [routeName]="'settings'" [hash]="'account'">Account</a>
```

`hash` is a signal input — bind `signal()` / `computed()` to react to changes.

## Tab-style UI Walkthrough

The default `activeClassName="active"` is hash-aware: only the matching variant lights up. Combined with subscribing to `state.context.url.hash`, that's all you need for a tab UI:

```tsx
// React example — full pattern. See examples/web/react/hash-examples/link-hash/ for a runnable demo.
import { Link, useRoute } from "@real-router/react";

const TABS = ["profile", "account", "billing"] as const;
const DEFAULT_TAB = "profile";

function Settings() {
  const { route } = useRoute();
  const ctxHash = route.context.url?.hash;
  const activeTab =
    ctxHash !== undefined && ctxHash !== "" ? ctxHash: DEFAULT_TAB;

  return (
    <div>
      <nav>
        {TABS.map((tab) => (
          <Link key={tab} routeName="settings" hash={tab}>
            {tab}
          </Link>
))}
      </nav>
      <section>{renderTabContent(activeTab)}</section>
    </div>
);
}
```

A few subtleties worth calling out:

- **Empty-string fallback**. `browser-plugin` writes `state.context.url.hash = ""` when the URL has no fragment, not `undefined`. Use an explicit ternary instead of `?? DEFAULT_TAB` (which only fires on `undefined` / `null`) — or use `||` if your lint config allows it. ESLint's `prefer-nullish-coalescing` rule flags `||`, so the ternary is the safe portable form.
- **Hash-aware `stabilizeState`**. `useRoute()` re-renders on same-path-different-hash navigation because `@real-router/sources` compares both `path` AND `state.context.url.hash` in `stabilizeState` — without this, tab clicks would not re-render.
- **Auto-active**. The Link's default `activeClassName="active"` matches by route AND hash when `hash` is set. No `activeStrict={true}` workaround needed.

Live, runnable demo: [`examples/web/react/hash-examples/link-hash/`](https://github.com/greydragon888/real-router/tree/master/examples/web/react/hash-examples/link-hash). Behavior is identical across adapters — only template syntax differs.

## Cross-Path Hash Preservation

Click a Link **without** a `hash` prop while on `/settings#account` and the hash is preserved across the path change:

```tsx
<Link routeName="dashboard">Open Dashboard</Link>
// /settings#account → click → /dashboard#account
```

This is the tri-state `undefined` → preserve semantics. Pass `hash=""` to clear:

```tsx
<Link routeName="dashboard" hash="">Open Dashboard (clear hash)</Link>
// /settings#account → click → /dashboard
```

## F5 / Cold-Load Behavior

Both URL plugins read the URL fragment lazily in their first `onTransitionSuccess` — calling `getDecodedHash(browser)` when `fromState` is `undefined`. By that point `location.hash` already reflects the destination URL, so:

- F5 on `/page#section` — recovers `state.context.url.hash = "section"`.
- Fresh URL bar entry into `/settings#account` — same.
- Cross-document back/forward into a hashed entry — same.

This is **separate** from navigation-plugin's `navigationType` priming via `getActivationType()`. That priming is Navigation-API-only metadata (`reload` / `traverse` / `push` / `replace`) and does not touch the URL fragment.

## Browser-Driven Hash-Only Navigation

When the user clicks a regular `<a href="#section">` (or browser back/forward across a hash-only diff), the URL plugin compares two fragments:

- **`browser-plugin`**: when `popstate` fires, the fragment of the address with the published one, `state.context.url.hash`.
- **`navigation-plugin`**: when `navigate` fires, the fragment of the destination with the one in the address of the page the router shows.

When they differ, the plugin starts a transition on the same route with `{ force: true, hashChange: true, hash }`. Core normally rejects same-state navigation (`SAME_STATES`), but `force: true` bypasses this. Subscribers fire normally; `state.context.url.hashChanged` is `true` so observers can disambiguate from regular path navigation.

A regular `<a href="/settings">` followed on `/settings#account` clears the fragment: `browser-plugin` leaves the link to the browser, which loads the document anew, and `navigation-plugin` publishes `hash: ""` without a load.

## Hash-aware Active State

`@real-router/sources` exposes `ActiveRouteSourceOptions.hash`. When set, the source is active iff route matches AND `state.context.url.hash` equals expected. The cache key includes `hash` — sibling tab Links with the same `routeName` are isolated.

Every adapter's hash-aware link — `<Link hash>`, and Angular's `<a realLink [hash]>` — builds such a source for you, so you typically don't call this API directly: React, Preact, Vue, Svelte and Angular through `createActiveSource`, Solid in its `Link`.

```ts
// What `<Link routeName="settings" hash="profile">` resolves to:
const source = createActiveRouteSource(router, "settings", undefined, undefined, {
  strict: false,
  ignoreQueryParams: true,
  hash: "profile",
});
```

Hash-plugin runtime → `state.context.url === undefined` → hash-aware sources return `false` for any non-empty `hash` (`hash: ""` still matches). This is consistent with the documented hash-plugin limitation.

## Hash-aware State Stabilization

`@real-router/sources` `stabilizeState` compares both `path` AND `state.context.url.hash` for reference equality. Without this, `useRoute()` consumers (and any source built atop `createRouteSource`) would see the same reference on a same-path-different-hash transition — tab UIs would not re-render.

This applies to **render-relevant** context only. Transient transition metadata (`state.context.navigation`, `state.context.browser`) is intentionally excluded — those namespaces flip on every navigation but should not invalidate `useRoute()` snapshots.

## Hash-Plugin Limitation

`hash-plugin` uses `#` as the **route delimiter**, so URL fragments are structurally incompatible:

- `router.buildUrl(name, params, search, { hash })` and `router.replaceHistoryState(name, params, search, { hash })` accept the option for typing parity (TS interface merge) but ignore it at runtime.
- A one-time `console.warn` is emitted the first time a call passes `hash`:

  ```text
  [@real-router/hash-plugin] `hash` option is ignored — `#` is reserved for the route delimiter. URL fragments are not supported with hash-plugin; use @real-router/browser-plugin or @real-router/navigation-plugin if you need them.
  ```

- `state.context.url` is `undefined` at runtime.
- Hash-aware sources / `<Link hash>` active state never match a non-empty `hash`; `hash: ""` matches whenever the route does.

If you need URL fragments, use `browser-plugin` or `navigation-plugin` instead. See [hash-plugin](hash-plugin) for the full limitation list.

## Comparison: Hash Features

Three URL-fragment features ship under different layers — same `state.context.url.hash` source, different directions of effect:

| Aspect | `<Link hash>` (this page) | `anchorScrolling` ([Scroll Restoration](Scroll-Restoration)) | `createScrollSpy` ([Scroll Spy](Scroll-Spy)) |
| --------------- | ------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------- |
| Owned by | URL plugins (`browser-plugin` / `navigation-plugin`) | `shared/dom-utils/scroll-restore.ts` | `shared/dom-utils/scroll-spy.ts` |
| Direction | URL → user click + active class | URL → scroll position | Scroll position → URL |
| Trigger | Click / popstate | URL fragment change | `IntersectionObserver` notification |
| Side effect | URL state, active class | `element.scrollIntoView()` | `router.navigate({ hash, replace, force, hashChange })` |
| Tab UIs | ✅ Primary use case | ❌ Wrong tool — jump-scrolls on every tab click | ❌ Wrong tool — no scroll involved |
| Long-form docs | ✅ Manual section links | ✅ Anchor jump on initial / back | ✅ Primary use case (URL tracks scroll) |
| Bookmark fidelity | ✅ Copy-paste URL re-renders correct tab/section | ✅ Pair with this for "scroll to anchor on link click" | ✅ URL always reflects visible section |

When `scrollRestoration` is opted in **and** a URL fragment is set, `anchorScrolling` reads the hash from `state.context.url.hash` (decoded) rather than `globalThis.location.hash` (encoded). This avoids double-decode bugs on percent-escape edge cases and stays SSR-safe.

For tab-style UIs you typically want `<Link hash>` **without** `scrollRestoration` — see the [`link-hash` example](https://github.com/greydragon888/real-router/tree/master/examples/web/react/hash-examples/link-hash) for the no-scroll pattern. For long-form articles with TOC sidebar, pair `<Link hash>` (write path) with `scrollSpy` (read path) — see the [`scroll-spy` example](https://github.com/greydragon888/real-router/tree/master/examples/web/react/hash-examples/scroll-spy) for the full pattern.

## Filtering Hash-only Transitions

The `hashChanged: true` flag is **symmetric on the bus** — every subscriber on `router.subscribe` sees a hash-only transition identically, whether it came from a `<Link hash>` click, browser back/forward across a hash-only diff, or a `createScrollSpy` emit. Data loaders, analytics trackers, and `document.title` syncs that should **not** fire on every hash-only event need to filter:

```ts
router.subscribe(({ route }) => {
  if (route.context.url?.hashChanged) return;
  loadData(route.params);
});
```

For lifecycle-plugin route hooks, filter inside the callback:

```ts
import type { Route } from "@real-router/core";
import { lifecyclePluginFactory } from "@real-router/lifecycle-plugin";

const routes: Route[] = [
  {
    name: "users",
    path: "/users",
    onNavigate: () => (toState) => {
      if (toState.context.url?.hashChanged) return;

      return loadUsers(toState.params);
    },
  },
];

router.usePlugin(lifecyclePluginFactory());
```

**Pipeline cost on hash-only transitions.** For same-route same-params hash-only navigations, [`getTransitionPath`](https://github.com/greydragon888/real-router/blob/master/packages/core/src/transitionPath.ts) returns empty `toDeactivate` / `toActivate` arrays. As a consequence:

- `canActivate` / `canDeactivate` guards **do not run**.
- `lifecycle-plugin` `onLeave` / `onEnter` **do not fire** (different routes required).
- `lifecycle-plugin` `onStay` + `onNavigate` **do fire** — filter inside the callback as shown above.
- `router.subscribe` listeners **do fire** with full context including `route.context.url`.
- Components using `useRoute()` / `useRouteNode()` **do re-render** because `@real-router/sources` `stabilizeState` compares both path AND hash for reference equality.

This is intentional — `state.context.url.hashChanged` provides the disambiguation signal user-land needs without forcing a plugin-level branch.

## See Also

- [Link](Link) — `<Link>` component reference (props table includes `hash`)
- [State](State) — `State` and `state.context` schema (built-in namespaces table includes `url`)
- [browser-plugin](browser-plugin) — `state.context.url` writer #1
- [Navigation-Plugin](Navigation-Plugin) — `state.context.url` writer #2
- [hash-plugin](hash-plugin) — documented limitation
- [Scroll Restoration](Scroll-Restoration) — anchor scrolling sibling feature (URL → scroll)
- [Scroll Spy](Scroll-Spy) — opposite direction (scroll → URL); pair with `<Link hash>` for TOC sidebars
