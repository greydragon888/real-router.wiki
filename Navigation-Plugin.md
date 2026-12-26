# @real-router/navigation-plugin

## 1. Overview

- **Name**: Navigation Plugin
- **Package**: `@real-router/navigation-plugin`
- **Purpose**: Integrates Real Router with the browser [Navigation API](https://caniuse.com/mdn-api_navigation), synchronizing router state with browser URL and providing route-level history access unavailable in the History API.
- **Typical scenarios**: SPAs targeting modern browsers where you need to inspect session history entries, check which routes a user has visited, or jump directly to a past history entry without stepping through intermediate pages.

## 2. Installation and Setup

```bash
npm install @real-router/navigation-plugin
# or
pnpm add @real-router/navigation-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { navigationPluginFactory } from "@real-router/navigation-plugin";

const router = createRouter(routes);
router.usePlugin(navigationPluginFactory(options));
```

**Peer dependency:** `@real-router/core`

## 3. Configuration Options

| Option            | Type      | Default | Description                                                                  |
| ----------------- | --------- | ------- | ---------------------------------------------------------------------------- |
| `base`            | `string`  | `""`    | Base path for all routes (e.g., `"/app"`)                                    |
| `forceDeactivate` | `boolean` | `false` | If `true`, a navigation the router did not start that lands on a route — back/forward, a link or `location.assign()`, another script's `history.pushState()` — skips `canDeactivate` guards; one that lands on no route under `allowNotFound: true` still asks them (see [§12](#12-form-protection)). Default `false` respects guards — matches `browser-plugin` on back/forward and the core router's guard contract. |

Same two options as `browser-plugin`. The plugins are interchangeable at the options level.

> **Looking for hash-based routing?** Use [`@real-router/hash-plugin`](./hash-plugin) instead.

### Configuration Examples

```typescript
// Minimal configuration — canDeactivate guards run on every navigation the router did not start
navigationPluginFactory();

// With base path
navigationPluginFactory({ base: "/app" });
// URL: example.com/app/users

// Bypass canDeactivate guards on every navigation the router did not start
navigationPluginFactory({ forceDeactivate: true });
```

### Options Validation

The plugin performs runtime validation at factory time and throws a plain `Error` with a descriptive message on any violation.

**Type checks**

- Validates option types against defaults (string for `base`, boolean for `forceDeactivate`).

**`base` rules** (via `safeBaseRule` from the shared `browser-env`)

- Must not contain control characters (`\u0000-\u001F`, `\u007F`).
- Must not contain `..` path segments (e.g., `/app/../evil`).
- Normalised to canonical form via `normalizeBase`: leading `/`, no trailing `/`, no `//` runs. `"app"` → `"/app"`, `"/app/"` → `"/app"`, `"//app//"` → `"/app"`, `"/"` → `""`.

```typescript
navigationPluginFactory({ base: "../evil" });   // throws: must not contain '..' segments
navigationPluginFactory({ base: "/app\nX" });   // throws: must not contain control characters
```

## 4. Why Navigation API?

The [Navigation API](https://caniuse.com/mdn-api_navigation) (~89% global coverage as of 2026) gives you access to the full session history as structured data. Unlike the History API, you can inspect every entry, check what routes the user has visited, and traverse directly to a specific past entry.

```typescript
// Not possible with browser-plugin:
router.peekBack(); // what's one step back?
router.hasVisited("checkout"); // did the user visit checkout?
router.getVisitedRoutes(); // all routes in this session
router.traverseToLast("users.list").catch(handleRefusal); // jump back to the last users list
```

**Browser support:** Chrome 102+, Firefox 147+, Safari 26.2+, Opera 88+. For broader support, use [`@real-router/browser-plugin`](./browser-plugin) as a fallback (see [Feature Detection](#7-feature-detection)).

### Desktop compatibility

`navigation-plugin` runs in desktop WebViews too, but availability depends on the host:

- **Electron** — always supported (Chromium ships the Navigation API since Chrome 102, 2022).
- **Tauri Windows / Android** — supported (Chromium-based WebView).
- **Tauri macOS / iOS / Linux** — depends on the WebKit version. See the full matrix in the [Desktop Integration Guide](./Desktop-Integration).

On an unsupported WebView the factory throws immediately:

```
Error: [navigation-plugin] Navigation API is not supported. Use @real-router/browser-plugin instead.
```

This is intentional (fail-fast) — the exclusive methods (`peekBack`, `hasVisited`, `traverseToLast`, etc.) cannot be emulated without the API.

## 5. Lifecycle Hooks

The plugin implements the following hooks:

| Hook                  | Implemented | Description                                            |
| --------------------- | ----------- | ------------------------------------------------------ |
| `onStart`             | ✅          | Subscribes to Navigation API `navigate` events         |
| `onStop`              | ✅          | Unsubscribes from `navigate` events                    |
| `onTransitionStart`   | ✅          | Takes the record the navigation staged — a browser navigation's or `traverseToLast()`'s, or, for the router's first transition, the activation's (under a held address, the move's, whose commit takes it) — and writes its `NavigationMeta` to `state.context.navigation` (programmatic `router.navigate()` stages none, so its guards see `toState.context.navigation` as `undefined`) |
| `onTransitionSuccess` | ✅          | Publishes the metadata of the transition that succeeded; updates `NavigationHistoryEntry` state and browser URL, except while the address is held ([Holding the address](#holding-the-address)) |
| `onTransitionError`   | —           | Not needed: a refused transition's record is never looked up again |
| `onTransitionCancel`  | —           | Not needed: a cancelled transition's record is never looked up again |
| `teardown`            | ✅          | Cleans up listeners, removes router extensions         |

### Hook Implementation Details

#### onStart

- Subscribes to the Navigation API `navigate` event
- Removes existing listener if plugin is restarted

#### onTransitionSuccess

- Determines: `push` (new entry) or `replace` (replacement) via `shouldReplaceHistory`
- `replace` is used when:
  - First navigation (`fromState` is absent) **and** `replace` is not explicitly `false`
  - `replace: true` option — every navigation the browser starts (a link, `navigation.navigate()`, `location.assign()`, Back/Forward) carries it: the browser has already committed its entry, so the plugin rewrites that entry when the router lands on another URL — a `forwardTo` source, a trailing slash `trailingSlash: "never"` strips, a query `defaultSearch` adds, among others. In a browser with precommit handlers, a navigation that leaves the document commits the router's URL in the first place: the plugin redirects it before the commit, and the write finds nothing to change
  - `reload: true` option on the same path
- Preserves the hash fragment unless the `hash` option says otherwise (tri-state, see [6a](#6a-state-context-statecontexturl))
- Note: passing `replace: false` on the first navigation forces `push` — this is an explicit user override
- While the address is held, a commit of the held state writes nothing to the entry ([Holding the address](#holding-the-address))

#### teardown

- Removes event listeners
- Removes start interceptor
- Removes router extensions (`buildUrl`, `matchUrl`, `urlToPath`, `getLocation`, `holdAddress`, `replaceHistoryState`, and all exclusive extensions) via `extendRouter` unsubscribe
- Releases `"navigation"` context namespace claim

## 6. Router Extensions

### Compatible Extensions (same as browser-plugin)

The plugin adds the following methods to the router instance via [`extendRouter()`](./extendRouter):

| Method                                                    | Returns              | Description                                                                                          |
| --------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------- |
| `buildUrl(name, params?, search?, options?: { hash? })`            | `string`             | Build full URL with base path. Query channel at position 3, options at 4. Optional `hash` (decoded) is encoded and appended.             |
| `matchUrl(url)`                                           | `State \| undefined` | Parse URL to router state. Reads the path of any URL, one of another site included, and throws what reading it fails with: an error of the route's `decodeParams`, for one ([`noMatch()`](./noMatch) aside) |
| `urlToPath(url)`                                          | `string \| undefined` | The router path of a link of the application, `base` removed. Takes an absolute URL, such as `anchor.href`, or a path, and answers `undefined` for one of another origin or outside `base`. Matches no route and calls no callback of one, so it never throws |
| `getLocation()`                                           | `string`             | The router path of the address the browser shows — what `start()` starts from when it is given no path |
| `holdAddress()`                                           | `() => void`         | Holds the address bar until the returned function runs or the router commits another state ([Holding the address](#holding-the-address)) |
| `replaceHistoryState(name, params?, search?, options?: { hash? })` | `void`               | Update browser URL without triggering navigation. Query channel at position 3, options at 4. Tri-state `hash`: `undefined` preserves, `""` clears, value sets. |

Both channels of the written record come from the same resolution that picks the target route, so a `forwardTo` chain's own defaults reach both halves — the entry state's `params` AND `search` (`entry.getState()`, [State in NavigationHistoryEntry](#state-in-navigationhistoryentry)). **The URL written beside the record comes from that same resolved triple**, so one `replaceHistoryState` call cannot build the address bar from a different state than the entry's. ⚠ **Which half a hop's default reaches is decided by the SLOT it was written in, not by the target's declaration.** `defaultParams` is the path channel and `defaultSearch` the query channel; the router never moves a key between them. A hop's `defaultParams` naming a key the resolved target declares with `?` is refused with a `TypeError` naming both routes — put it in `defaultSearch`.

```typescript
// Route: { name: "users", path: "/users/:id?tab" }, plugin base "/app"

router.buildUrl("users", { id: "123" });
// => "/app/users/123"
router.buildUrl("users", { id: "123" }, { tab: "info" });
// => "/app/users/123?tab=info"   — query channel at position 3

router.matchUrl("/app/users/123?tab=info");
// => { name: "users", params: { id: "123" }, search: { tab: "info" },
//      path: "/users/123?tab=info", context: {}, transition: { … } }
// The base is stripped from `state.path` — it belongs to the URL, not the route.

router.urlToPath("/app/users/123?tab=info");
// => "/users/123?tab=info" — the path alone, no route is matched
router.urlToPath("https://other.example/app/users/123");
// => undefined

// Update URL silently (no transition, no guards)
router.replaceHistoryState("users", { id: "456" });
```

### Holding the address

`router.holdAddress()` keeps the address bar as the browser opened it. The commit that follows the call, and each later commit of that same state, writes nothing to the entry — neither its URL nor its state. The hold ends when the returned function runs, or when the router commits another state — that commit writes as any commit does. [`hydrateRouter`](./ssr-utils#hydraterouterrouter-source-options) holds the address while the server's state is not the one the address shows, until [`completeHydration()`](./ssr-utils#routercompletehydration) moves the router there.

A held commit takes no activation record: its `state.context.navigation.navigationType` is `"replace"`, and the record of the [load](#cross-document-load-priming) goes to the commit that moves the router to the state the address shows — the one `completeHydration()` makes. A navigation to another state before it publishes its own `navigationType`, as without the hold, and once it commits the record is dropped; a navigation the router refuses — yours, or a link, a Back or a `history.pushState()` the browser starts — leaves the record to the move, and so does a move a newer navigation supersedes. A release of the hold drops the record: when the start of a hydration fails, the navigation that commits in its place publishes its own `navigationType`, as without the hold, and so does a `start()` after a hydration refused before its start began a transition, where without the hold that `start()` would publish the load's.

### `buildUrl` vs `buildPath`

```typescript
router.buildPath("users", { id: 1 }); // "/users/1"       — core, no base
router.buildUrl("users", { id: 1 }); // "/app/users/1"   — plugin, with base
```

### `replaceHistoryState` vs `navigate({ replace: true })`

```typescript
router.replaceHistoryState(name, params, search); // URL only, no transition
router.navigate(name, params, search, { replace: true }); // Full transition + URL update
```

### Exclusive Extensions (Navigation API only)

These methods are only available with `navigation-plugin`. They have no equivalent in `browser-plugin`.

| Method                          | Returns                       | Description                                     |
| ------------------------------- | ----------------------------- | ----------------------------------------------- |
| `peekBack()`                    | `State \| undefined`          | State of the previous history entry             |
| `peekForward()`                 | `State \| undefined`          | State of the next history entry                 |
| `hasVisited(routeName)`         | `boolean`                     | Whether any history entry matches the route     |
| `getVisitedRoutes()`            | `string[]`                    | Unique route names across all history entries   |
| `getRouteVisitCount(routeName)` | `number`                      | How many history entries match the route        |
| `traverseToLast(routeName)`     | `Promise<State>`              | Navigate to the last history entry for a route  |
| `canGoBack()`                   | `boolean`                     | Whether there's a previous history entry        |
| `canGoForward()`                | `boolean`                     | Whether there's a next history entry            |
| `canGoBackTo(routeName)`        | `boolean`                     | Whether any previous entry matches the route    |

**An entry whose URL cannot be read is skipped.** A callback can throw on the URL of an entry — the route's `decodeParams`, a `forwardTo` callback, a `forwardState` interceptor — or the state it makes [does not print](./matchPath). The helpers then read the entry as one no route matches: `peekBack()` and `peekForward()` answer `undefined` for it, and the others go on without it. Each reading of it logs one `warn` with the error, `[navigation-plugin] The history entry "…" cannot be read, so it is skipped`, so a helper called in a render logs it on every render. `matchUrl()` with the same URL throws the error.

#### `peekBack` / `peekForward`

Preview where back/forward would take the user without navigating:

```typescript
const prev = router.peekBack();
if (prev) {
  console.log(`Back goes to: ${prev.name}`);
}

const next = router.peekForward();
if (next) {
  console.log(`Forward goes to: ${next.name}`);
}
```

#### `hasVisited` / `getVisitedRoutes` / `getRouteVisitCount`

Inspect the session history to understand where the user has been:

```typescript
// Check if the user has been to a route in this session
if (router.hasVisited("checkout")) {
  showResumeCheckoutBanner();
}

// Get all routes visited in this session
const visited = router.getVisitedRoutes();
// => ["home", "users.list", "users.view", "checkout"]

// How many times did the user visit the product page?
const count = router.getRouteVisitCount("products.view");
```

#### `traverseToLast`

Jump directly to the last history entry of a given route. Skips intermediate entries without stepping through them one by one:

```typescript
await router.traverseToLast("users.list");
```

The router commits the state the destination entry's URL matches — the state a Back onto that entry commits. It carries the entry's **query** as well as its path — traversing back onto `/users/list?tab=a&sort=z` restores `state.search`, not just `state.params` — and the trailing slash `trailingSlash: "preserve"` keeps: a traversal onto `/users/view/1/` commits `state.path` `/users/view/1/`, the path in the address bar. A key that matching adds and the entry's URL lacks — a parameter [persistent-params-plugin](./persistent-params-plugin) persists — is in `state.path` and not in the address bar: a Back onto that entry rewrites the entry, and `traverseToLast` writes none.

Besides the current entry, `traverseToLast` skips every entry of the page the router shows: the page's path is read as each entry's URL is, and an entry whose state prints the same path is of that page — the page with another fragment, the same URL visited earlier, or the same page with or without a trailing slash under `trailingSlash: "preserve"`. From `/users/view/2#reviews`, `traverseToLast("users.view")` reaches `/users/view/1`, past the `/users/view/2` entry before the fragment; from `/users/view/2/`, it reaches `/users/view/1` past an earlier `/users/view/2`. An entry [that cannot be read](#exclusive-extensions-navigation-api-only) is skipped too. When the route has no other entry it can read, the promise rejects with `No history entry for route "<name>"`. `canGoBackTo(name)` compares route names only, so it can answer `true` where this call rejects.

The returned promise rejects when the navigation it starts is refused, and the refusal leaves nothing behind: the staged traverse is dropped, so the next, unrelated `navigate()` goes where it was asked to and carries its own metadata. The same holds when another navigation supersedes it while its guards are still running — Back, `navigation.navigate()`, `history.pushState()`, `router.navigate()`: the promise rejects with `CANCELLED`, and the newer navigation lands where it was asked, because the browser traverses only for the transition `traverseToLast()` started. This matters for the natural spelling — calling `traverseToLast` from a `router.subscribe` listener, which the router refuses as a nested navigation:

```typescript
const off = router.subscribe(() => {
  // Refused: a navigation cannot start from inside a router event listener.
  // Defer it instead — queueMicrotask(() => router.traverseToLast("users.list").catch(handleRefusal)).
  router.traverseToLast("users.list").catch(handleRefusal);
});
```

Once the navigation starts, a call nobody awaits leaves behind what an unawaited `router.navigate()` leaves: the promise is the one the router's navigation returns, so a guard's refusal or a cancel leaves nothing, and an unexpected error is logged once by the router. A refusal raised before it starts — `No history entry for route "<name>"` or the router's refusal of the nested navigation above, among others — rejects the promise as well, and is never thrown synchronously. When nothing handles it, the router's logger reports it once as `Unexpected traverseToLast error`; a refusal handled before the calling code yields is not reported, and none surfaces as an unhandled rejection.

#### `canGoBack` / `canGoForward` / `canGoBackTo`

Drive UI state for navigation controls:

```typescript
// Disable back/forward buttons when there's nowhere to go
const backDisabled = !router.canGoBack();
const forwardDisabled = !router.canGoForward();

// Show "back to list" only if the user actually came from the list
if (router.canGoBackTo("users.list")) {
  showBackToListButton();
}
```

## 6a. State Context: `state.context.url`

In addition to `state.context.navigation`, navigation-plugin claims a second namespace `state.context.url` for URL fragment support. Both namespaces are populated on every successful transition.

```ts
interface UrlContext {
  /** Decoded URL fragment, no leading `#`. Empty string when URL has no fragment. */
  hash: string;
  /** Whether `hash` differs from the previous transition's `state.context.url.hash`. */
  hashChanged: boolean;
}
```

A navigation the browser starts on the page the router shows, to another fragment than the one in its address, bypasses core's `SAME_STATES` rejection via `force: true, hashChange: true` — subscribers fire normally on tab-style URLs. That is a link to a fragment, a Back or a Forward between two of them, and a plain link to the page without its fragment, which publishes `hash: ""`. So does a link to another URL of the route the router shows when its fragment differs from the published one — `/old#part` from `/users/list`, where `old` forwards to `users.list`. A third party's History API write that changes the fragment on the router's own path and query, such as `history.replaceState(null, "", "#x")`, starts no transition and stays in the URL.

Tri-state semantics for `opts.hash` in `router.navigate(name, params, search, { hash })` (options at slot 4):

- `undefined` (default) — preserve current hash
- `""` — clear the hash
- `"value"` — set the hash

Same widening on `router.buildUrl(name, params, search, { hash })` and `router.replaceHistoryState(name, params, search, { hash })` — the option sits at position 4, after the query channel at position 3.

### Mutual Exclusivity

`navigation-plugin` and `@real-router/browser-plugin` both claim the `"url"` namespace — they cannot be installed on the same router. `@real-router/hash-plugin` is also mutually exclusive (it owns `#` as the route delimiter; see [hash-plugin](hash-plugin) for the documented limitation).

For the full surface (encoding, F5 priming, hash-aware sources, recovery paths) see [Hash](Hash).

## 6b. State Context: `state.context.navigation`

The navigation plugin writes navigation metadata to `state.context.navigation` on every transition. The metadata on a committed state is frozen. This replaces the former `getNavigationMeta()` router extension -- metadata is now directly on the state object, available in subscribe callbacks and components without calling a separate method.

### NavigationMeta Type

```typescript
interface NavigationMeta {
  /** Type of navigation: push, replace, traverse, or reload */
  navigationType: "push" | "replace" | "traverse" | "reload";
  /** Whether the navigation was initiated by the user (back/forward button, link click) */
  userInitiated: boolean;
  /** Ephemeral info passed via navigation.navigate({ info }) -- lost on page reload */
  info?: unknown;
  /** Direction of navigation in the history stack */
  direction: "forward" | "back" | "unknown";
  /** The DOM element that initiated the navigation (e.g., anchor tag), or null for programmatic */
  sourceElement: Element | null;
}
```

### Module Augmentation

The plugin augments `StateContext` from `@real-router/core/types`:

```typescript
declare module "@real-router/core/types" {
  interface StateContext {
    navigation?: NavigationMeta;
  }
}
```

Import the plugin package to activate type inference:

```typescript
import "@real-router/navigation-plugin";
```

### Usage Examples

```typescript
// In subscribe callback — the payload is { route, previousRoute }
router.subscribe(({ route }) => {
  const nav = route.context.navigation;
  if (nav) {
    console.log(nav.navigationType); // "push" | "replace" | "traverse" | "reload"
    console.log(nav.userInitiated);  // true if user clicked back/forward/link
    console.log(nav.direction);      // "forward" | "back" | "unknown"
    console.log(nav.info);           // data passed via navigation.navigate({ info })
  }
});
```

```typescript
// In a guard — a navigation the browser starts writes the metadata before
// the guards run; a router.navigate() call writes none, so they see undefined
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard("checkout", () => (toState) => {
  const nav = toState.context.navigation;
  if (nav?.userInitiated) {
    // the user clicked back/forward or a link
  }
  return true;
});
```

```typescript
// In a React component
import { useRoute } from "@real-router/react";
import "@real-router/navigation-plugin";

function NavigationIndicator() {
  const { route } = useRoute();
  const nav = route?.context.navigation;

  if (nav?.direction === "back") {
    return <SlideRightTransition />;
  }
  return <SlideLeftTransition />;
}
```

### Timing

The plugin writes context in two hooks:
- **`onTransitionStart`**: Writes captured metadata from the Navigation API `navigate` event (browser-initiated navigations) **or** from the constructor's activation priming (cross-document loads — see below)
- **`onTransitionSuccess`**: Writes or overwrites with the final metadata including derived `navigationType` and `direction` (all navigations)

Both writes are visible in `subscribe()` callbacks.

The metadata belongs to the transition the navigation starts. A browser navigation that supersedes a `router.navigate()` or `traverseToLast()` still in flight — one an async guard holds — publishes its own metadata, and its guards read it; a refusal of an unrelated call (`SAME_STATES`, `ROUTE_NOT_FOUND`) leaves the transition in flight its own.

### Cross-document load priming

After a cross-document navigation (F5, browser back/forward across the JS context boundary, fresh URL bar entry, external link click), the plugin reads [`navigation.activation.navigationType`](https://developer.mozilla.org/en-US/docs/Web/API/NavigationActivation/navigationType) once in its constructor and primes the metadata for the router's first transition or commit — a `start()` refused before it begins one, such as strict mode on a URL no route matches, leaves it to the next `start()`, and a plugin installed on a router whose `getState()` or `getPreviousState()` returns a state primes none. This makes `state.context.navigation.navigationType` correctly report `"reload"` after F5 and `"traverse"` after cross-document back/forward — values that the in-document `navigate` event handler cannot observe (the JS context that handled the outgoing navigation no longer exists).

When `hydrateRouter` holds the address, the record skips the held commit and goes to the commit that moves the router to the address ([Holding the address](#holding-the-address)).

Browser support: Chrome 123+, Edge 123+, Firefox 147+, Safari 26.2+ (Baseline 2026). On Chrome 102–122 the first transition falls back to `"replace"`.

Limitations on the primed first transition:
- `userInitiated` is always `false` (the browser does not expose F5 vs. `location.reload()`).
- `direction` is `"forward"` for `"push"`, `"unknown"` otherwise (the activation does not disclose back vs. forward for `"traverse"`).

## 6c. Additional Exports

| Export | Description |
| ------ | ----------- |
| `NavigationPluginOptions` | The options of `navigationPluginFactory` ([§3](#3-configuration-options)) |
| `NavigationMeta`, `NavigationDirection` | The shape of `state.context.navigation` and of its `direction` ([§6b](#6b-state-context-statecontextnavigation)) |
| `NavigationBrowser` | The Navigation API surface the plugin drives: `getLocation`, `getHash`, `navigate`, `replaceState`, `updateCurrentEntry`, `traverseTo`, `addNavigateListener`, `entries`, `currentEntry` and `getActivationType`. `navigationPluginFactory(options?, browser?)` takes one as its second argument in place of `globalThis.navigation` — a test double, say |
| `PLUGIN_SYNC_INFO` | The `info` the plugin's own writes carry. A custom `NavigationBrowser` passes it in its `navigate` and `traverseTo` calls ([Edge Cases](#edge-cases)) |

## 7. Feature Detection

Use `navigationPluginFactory` when the Navigation API is available, fall back to `browserPluginFactory` otherwise:

```typescript
import { browserPluginFactory } from "@real-router/browser-plugin";
import { navigationPluginFactory } from "@real-router/navigation-plugin";

const plugin =
  "navigation" in globalThis
    ? navigationPluginFactory({ base })
    : browserPluginFactory({ base });

router.usePlugin(plugin);
```

If `"navigation" in globalThis` is false and no custom `browser` is injected, the factory throws immediately:

```
Error: [navigation-plugin] Navigation API is not supported. Use @real-router/browser-plugin instead.
```

## 8. Navigation Flow

```
Router Navigation:
  navigate() → Promise<State> → onTransitionSuccess → navigation.navigate()

Browser Navigate Event:
  navigate event → handler → api.readPath() → intercept + navigate() of that reading
                             (a refusal takes the browser back and rejects the intercept)
                           → or no intercept: the browser performs it (see 9. Behavior)
                 (with precommit handlers, a navigation that leaves the document
                  is redirected to the router's URL before its commit)
```

The Navigation API serializes navigation via `event.intercept()` — only one navigation runs at a time. There's no deferred queue needed (unlike browser-plugin's popstate handling, which requires race condition protection).

### Promise-Based API

All navigation methods return `Promise<State>`:

- `router.start(path?)` — path is optional; the plugin injects `browser.getLocation()` when no path is given
- `api.readPath(path).navigate()` — what the navigate event handler calls, inside its error recovery ([readPath](./readPath)). It reads the URL before it intercepts, and the navigation commits the state a route matches, or the not-found page when `allowNotFound: true` and a navigation that stays in this document has a URL no route matches
- **strict mode unmatched URL** (`allowNotFound: false`) — for a navigation that stays in this document, that promise rejects with `ROUTE_NOT_FOUND`: `onTransitionError` hears it, the plugin takes the browser back to the entry the navigation started from, and `event.intercept()` rejects. No silent `navigateToDefault()` fallback.
- **a URL that cannot be read** — the promise rejects with what a callback threw on it, and the rest is the same, for a link too ([Edge Cases](#edge-cases))

## 9. Behavior

### Main Scenarios

- **URL Building**: `buildUrl` correctly adds `base` path
- **URL Matching**: `matchUrl` parses the URL with `safeParseUrl` — a manual, scheme-agnostic parser rather than the platform `URL` API — and supports IPv6 and Unicode. Both absolute and relative URLs are accepted; a relative one whose query or fragment happens to contain `://` is still read as relative.
- **Browser History**: `push` for new transitions, `replace` for replacement
- **Navigate Event**: Handles back/forward buttons with full lifecycle transition

### Navigations the browser keeps

The plugin does not intercept a navigation the router cannot perform; the browser carries it out exactly as it does under `browser-plugin`, which listens to `popstate` only:

| Navigation                                                                  | What happens                                    |
| --------------------------------------------------------------------------- | ----------------------------------------------- |
| a link, `location.assign()` / `replace()`, `navigation.navigate()` or GET form to a URL no route matches | the browser loads that page from the server |
| a POST form submission (`event.formData`), any URL                          | the form is submitted to the server             |
| an `<a download>` (`event.downloadRequest`), any URL                        | the file downloads; the page stays              |
| `location.reload()`, `navigation.reload()`                                  | the document reloads                            |

None of them runs a `canDeactivate` guard or, under `allowNotFound: false`, raises `ROUTE_NOT_FOUND` — the router never sees them. A navigation that stays in this document is still the router's even when its URL matches no route: `history.pushState()`, Back or Forward to an entry of this document. To keep URLs no route matches inside the application, declare a catch-all route such as `/*rest`.

A URL whose route throws [`noMatch()`](./noMatch) from `decodeParams` is one no route matches: the browser loads the page a link to it names, unless a catch-all route takes the URL. A URL whose route throws any other error is the router's, and is refused ([Edge Cases](#edge-cases)).

A newer navigation of the browser ends the one the router is still taking, whose guards or leave listeners have not answered yet and whose URL is already in the address bar. A link, a Back or a Forward the router takes goes on as it would alone, and a Back to the page the router shows ends there without a transition. When the newer one loads no page — a download, a link the server answers with a file, `window.stop()` — the plugin takes the browser back to the entry the router stands on, as it does after a refused guard. After a file or a `mailto:` that a script starts the address can stay at the URL of the ended navigation until the next one: with `location.assign()` in WebKit, with `location.replace()` in every browser (measured on Chromium 159, Firefox 159 and WebKit 27.2). A navigation the router has started itself meanwhile, such as a guard's redirect, comes first: the URL is decided when it ends.

### Edge Cases

- **Hash preservation (tri-state default)**: Hash is preserved by default across **any** navigation — same path or different — when `opts.hash` is omitted (`undefined`). Pass `opts.hash: ""` to explicitly clear the fragment on a cross-path navigation, or `opts.hash: "value"` to set a new one. Section [6a](#6a-state-context-statecontexturl) documents the full tri-state contract.
- **SSR safety**: Outside a browser, the factory takes a fallback browser (`createNavigationFallbackBrowser`) whose methods are no-ops, and the first call into it warns once. `buildUrl` and `matchUrl` read nothing from the browser, so they answer on the server as they do in the browser, `base` included. `urlToPath` answers for a path there, and `undefined` for an absolute URL: there is no page whose origin it could compare. The history extensions answer as for an empty history: `peekBack()` returns `undefined`, `canGoBack()` `false`, `getVisitedRoutes()` `[]`, and `traverseToLast()` rejects with `No history entry for route "<name>"`. On the server, pass `router.start()` the path: without one it reads a location the server does not have, warns, and starts from `/`. The path carries no `base` — `start("/users/1")` under `base: "/app"`; `start("/app/users/1")` matches no route.
- **A refused navigation returns to the entry the router stands on**: When the router refuses a navigation it took — a guard (`CANNOT_DEACTIVATE`, `CANNOT_ACTIVATE`), an error a guard or a listener throws, or any other failure — the plugin takes the browser back with `traverseTo()` to the entry the router stands on: the one the navigation started from, or, for a navigation that arrives while the router is still taking another, that one's origin. A navigation that reaches its destination drops its own record only: one the browser started after the commit, before the handler resumed, keeps its record and the origin it inherits. The return moves no entry: the page a refused Back left behind is still one Back away. A refused link to a route leaves its own entry one step ahead of the page until the next link followed from there replaces it; until then `canGoForward()` is `true` and `peekForward()` returns the refused route. The return is the plugin's own traversal and starts no transition. A refused `replace` keeps its entry, so the plugin rewrites that entry instead — `browser.navigate(url, { history: "replace" })` back to the router's current state, with the router state's own path — the query included — and its published fragment as the URL, and `search` in the buffered entry state; so does a browser whose `traverseTo` throws. A navigation the router commits between the refusal and the recovery — a redirect a `TRANSITION_ERROR` listener queues — owns the URL, and nothing is written. `CANCELLED` waits until the router navigations announced since have ended, and then moves nothing when another navigation owns the URL — a newer one the browser started, or one the router committed; a navigation a guard cancels quietly with none behind it, or one whose newer router navigation is refused or cancelled in turn, returns as a refused one does. A redirect the application commits in reaction to that end — from a `.catch()`, an `await`, a listener's `setTimeout(0)` — is there before the plugin decides, a task after that end. One that commits later — behind an async guard of its own, while the plugin's `traverseTo()` travels — stands too: the plugin holds its write until the traversal commits, and a subscriber that reads `peekBack()`, `canGoBack()` or a visit count in that moment gets the history before the write. Until the end of the newer navigation the intercept is pending, and the plugin's write of a router commit to another URL aborts it: `navigateerror` fires with `AbortError`, `finished` rejects, and the browser skips the scroll it applies when a navigation finishes. `SAME_STATES` moves nothing either, and gives the entry the router's URL when the browser landed on another path or query — `history.pushState()` to a `forwardTo` source of the route the router shows, or Back onto such an entry, as browser-plugin and hash-plugin do; in a browser with precommit handlers a link there is redirected before its commit; a navigation a newer one has aborted leaves the URL to that one. The Navigation API does not roll an intercepted navigation back when its handler rejects (measured on Chromium 153), so the plugin moves the browser itself; the intercept then rejects with the refusal — a navigation that finishes has the browser restore the scroll position of the entry it reached onto the page the router stayed on. So `finished` of a refused navigation rejects and `navigateerror` fires; the browser marks `finished` as handled, so a caller that does not await it sees no `unhandledrejection`. A page the router refuses to enter — an authenticated one after logout — stays in history and turns Back away each time; the user steps past it from the browser's history menu.
- **A navigation the router rewrites gets the browser's scroll**: the browser scrolls to the top or to the fragment when a navigation finishes, and restores the position of the entry a Back or Forward lands on, unless the page restores it itself (next item). The plugin's write of the router's URL after the transition is a navigation of its own and would abort the browser's, which skips that scroll, fires `navigateerror` with `AbortError` and rejects `finished`. So in a browser with precommit handlers — Chrome 141, Firefox 147 and Safari 27.3 (MDN) — a link, a GET form, `navigation.navigate()`, `location.assign()` or `location.replace()` to a URL the router rewrites gets the router's URL before its commit, through a precommit handler's `redirect()`: nothing interrupts it, and `finished` resolves. It commits one microtask after the call that starts it, and the router's transition starts then, where both happened within the call; a newer navigation or a download in that microtask cancels it before its commit, and a router navigation started in the same task runs first — one an async guard still holds when the redirected navigation commits is superseded by it. Where no redirect is made — `history.pushState()` and `replaceState()`, which a precommit handler would make return before the URL changes; Back and Forward, whose traversal `redirect()` refuses; a browser without precommit handlers; a navigation made while the router starts — the plugin calls `event.scroll()` after its write, as it does when the app writes the URL as the router lands, on a URL no route matches too — except on a Back or Forward the page restores and on a History API write that keeps the path and the query (next two items). There the write still ends the browser's navigation: `navigateerror` fires with `AbortError` and `finished` rejects, while the scroll is right — telemetry that records `navigateerror` sees noise there, not failures. A link the router refuses leaves the entry ahead of the page at the router's URL. Measured on Chromium 153, Firefox 155 and WebKit 26.6, and on Chromium 139, which has no precommit handlers. Under `history.scrollRestoration` `"auto"`, a Back or Forward onto an entry whose URL the router rewrites — one the plugin has not rewritten, such as an entry pushed while the router was stopped — gets its position back in Chromium only; Firefox and WebKit end at the top. `event.scroll()` scrolls even when another `navigate` listener intercepted the navigation with `scroll: "manual"`, and that listener's own `event.scroll()` then throws `InvalidStateError`: a navigation scrolls once.
- **A Back or Forward in a page that restores its own scroll gets none from the browser**: `history.scrollRestoration === "manual"` declares that the page restores a traversal's position, and an adapter's `scrollRestoration` sets it in modes `"restore"` and `"top"`. Chromium and Firefox scroll an intercepted traversal whatever the mode, Chromium after the page's own scroll, so Back in mode `"top"` ended where the page was left (measured on Chromium 153 and Firefox 157; WebKit 27.2 honours the mode). When the mode is `"manual"` as the `navigate` event fires, the plugin intercepts a Back or Forward with `scroll: "manual"` and calls no `event.scroll()` for it, also when a write aborts it as the router lands; a mode set later changes neither. A push and a replace keep the browser's scroll under either mode, unless they only write the history (next item). The mode read is the one of the entry the traversal leaves — `history.scrollRestoration` reads the current entry's alone — where the History API applies the destination's. An application that sets `"manual"` itself restores the position itself, as under the History API. A Back the router answers with `SAME_STATES` commits nothing, so nothing on the page restores it: Back from a history-backed modal opened with `history.pushState(state, "")` stays where the page is, as under browser-plugin, because the push itself gets no scroll (next item).
- **A History API write that keeps the path and the query gets no scroll**: the History API scrolls no write, and the browser scrolls a navigation the plugin intercepts when it finishes. `history.pushState()` and `replaceState()` whose URL keeps the path and the query of the entry they leave — the state of a history-backed modal, the fragment a scroll-spy writes — are intercepted with `scroll: "manual"` under either mode, and the plugin calls no `event.scroll()` for them: the page stays where it is, as under browser-plugin. The plugin tells such a write by what its `navigate` event lacks: it stays in the document, is no fragment navigation — `hashChange` is `false` for every History API write, the fragment-only one included — and comes from no link (`sourceElement` is `null`). A link to the URL with the fragment it already has keeps the browser's scroll: to the fragment in Chromium and WebKit, none in Firefox. `location.href = location.href` and `navigation.navigate(location.href)` at a URL with a fragment look like a write and get no scroll, where browser-plugin scrolls them to the fragment; call `element.scrollIntoView()` to bring the fragment into view. Measured on Chromium 153, Firefox 157 and WebKit 27.2.
- **The focus stays where it is, unless the browser would have loaded a document**: when a navigation a page intercepts finishes, the browser by default moves the focus to the first element with `autofocus`, or to the `<body>`. The plugin turns that off for `router.navigate()`, `replaceHistoryState()`, `traverseToLast()`, Back and Forward, and another script's `history.pushState()` and `replaceState()`, refused ones included: a search field that navigates on every input keeps the focus, as under browser-plugin. So does a link to a fragment no element has, `href="#"` used as a button among them. After a plain `<a href>` to a page, a GET form, `location.assign()` or `navigation.navigate()` the browser resets the focus, and it ends where the document browser-plugin loads for them starts. A link the router refuses resets it on the page that stays. A write that ends one of these navigations before it finishes — a guard's redirect to the login page, a page that writes its URL as it opens — has the browser reset the focus too, whatever has it by then: write the URL first and focus the page's heading after it, or turn on [`announceNavigation`](./Accessibility), which moves the focus to the `<h1>` later. Where the browser scrolls to a fragment, the focus goes along: after a fragment link, after another script's `history.pushState()` to a fragment of another page, and after a Back or Forward onto an entry with one — in a page that restores its own scroll, in Firefox alone. In navigations the plugin intercepts, Firefox scrolls to the first fragment of a document alone, the one it was opened with included; a later fragment link moves the focus to the `<body>`. On a page the router opens, `autofocus` works as under browser-plugin: once per document, and in Chromium and Firefox only while nothing else has the focus. Focus the element when the page mounts instead, as React does for its `autoFocus`. Measured on Chromium 159, Firefox 159 and WebKit 27.2.
- **A URL that cannot be read is refused, not loaded from the server**: when a callback throws on the destination's URL — the route's `decodeParams`, a `forwardTo` callback, a `forwardState` interceptor — or the state it makes [does not print](./matchPath), the router stays, the browser returns as after a guard's refusal, and `finished` rejects with the error. `onTransitionError` hears it once, and the router logs one line, `[router] Unexpected navigation error`. That holds for a link, a Back, a Forward and another script's `history.pushState()`. The plugin reads the URL of every navigation it takes, so a Back to a page whose URL cannot be read is refused also when a link opened that page. For a URL that is not the route's, throw [`noMatch()`](./noMatch) from `decodeParams` ([Navigations the browser keeps](#navigations-the-browser-keeps)).
- **Error recovery**: whatever a navigation fails with, the browser returns as after a refusal, and the router reports the failure through its `logger`, as for `router.navigate()`. The plugin logs `[navigation-plugin] Critical error in navigate handler` only for a call that throws before its navigation begins, which the router does not hear of — a check another plugin adds with `addCheck` that refuses the state, for one.
- **A `beforeunload` listener can cancel the plugin's write in WebKit**: a WebKit build that runs `beforeunload` for `navigation.navigate()` — Safari 26.6 among them — lets a listener that calls `preventDefault()` cancel the write of the router's URL after a click. The browser asks whether to leave, the write does not happen, and the router stands on the new route while the URL stays on the old one. The browser reports the cancelled write as an unhandled `AbortError`, and the plugin leaves that report in place: a write's `committed` rejects only for a write that did not happen, and it is the only signal of the cancel the plugin gets. Have such a listener stand down for a navigation the router has allowed. The plugin's own traversal leaves no unhandled rejection: it takes both of its promises. A navigation that commits while it travels still ends it with `navigateerror` (`AbortError`): the write runs after the traversal's commit and before its end.
- **In Firefox, a Back pressed while the plugin returns can move the URL and not the router**: after a refused Back the plugin takes the browser back with `traverseTo()`, and Firefox 155 announces no `navigate` for a `history.back()` made while that traversal travels; the browser's own Back in that moment ends the same way. A second Back then leaves the router where it was, or on a navigation committed meanwhile, and moves the URL to the Back's entry.
- **Router-driven mutations re-enter the navigate handler**: `nav.navigate(...)` and `nav.traverseTo(...)` fire navigate events. Chromium delivers them synchronously inside the call; Safari 26.2 WKWebView delivers them on a subsequent task. Detection is identity-based on `event.info`: `createNavigationBrowser` tags every router-driven mutation with `info: PLUGIN_SYNC_INFO` (a stable string constant exported from the package), and the navigate-event handler checks `event.info === PLUGIN_SYNC_INFO` to short-circuit with a noop intercept. The bare `return` is not enough — per Navigation API spec, a same-origin `canIntercept` event left un-intercepted triggers Chromium's cross-document fallback (full reload). The noop `event.intercept({ handler, scroll: "manual" })` also overrides the Navigation API default `scroll: "after-transition"` so router-driven re-emits (scroll-spy hash-only nav, scroll-restoration URL sync) don't fight the app's own scroll motion — concrete bug closed: scroll-spy emit during a slow user scroll would otherwise trigger a viewport jump on every emit. Aligns with browser-plugin (History API has no auto-scroll on programmatic URL changes). Apps that want hash-anchor auto-scroll opt in via `createScrollRestoration({ anchorScrolling: true })`. Consumers supplying a custom `NavigationBrowser` must pass `PLUGIN_SYNC_INFO` as `info` in their own `nav.navigate` / `nav.traverseTo` calls.
- **Same-URL guard in `onTransitionSuccess`**: when the destination URL of a transition is canonically equal to the browser's current URL (initial transition into a route whose path already matches the bootstrap URL, `router.navigate(name, params, search, { reload: true })` to current state, `forwardTo` redirects that don't change the path), the plugin writes router state via `browser.updateCurrentEntry({ state })` instead of `browser.navigate(url, { history: "replace" })`. Both leave a single history entry, but `updateCurrentEntry` does not fire a navigate event — avoiding both the Chromium event round-trip and a WKWebView quirk under custom protocols (`tauri://`, `app://`) where same-URL `nav.navigate({history:"replace"})` was treated as a cross-document navigation that discarded the JS context and triggered a render-loop on macOS 26.2 Tauri releases. **Behavioural consequence**: a same-URL transition fires no navigate event. To hear of state-only changes, use `router.subscribe`; `state.context.navigation.navigationType` reflects the logical type (`reload` / `replace`). URL comparison uses the `URL` constructor, so `scheme://host` and `scheme://host/` compare equal.
- **Unmatched URL**: A navigation that would load a new document is left to the browser (see [Navigations the browser keeps](#navigations-the-browser-keeps)). One that stays in this document: when `allowNotFound: true` — the not-found page opens at the URL, as `router.navigateToNotFound()` opens it; if the current route's `canDeactivate` refuses, the browser goes back to the entry the navigation started from and the intercept rejects. A navigation to the URL of the not-found page the router already shows commits nothing, one to another fragment of it included: `state.context.url.hash` stays as it was. When `allowNotFound: false` — the navigation is refused with `ROUTE_NOT_FOUND`, which `onTransitionError` hears, the browser goes back the same way and the intercept rejects. Router state is unchanged. A redirect `onTransitionError` defers with `queueMicrotask()` commits before the browser goes back: with `{ replace: true }` it takes the place of the unmatched URL, and one that pushes leaves that URL one Back behind its page, where Back is refused again. `defaultRoute` is **not** consulted as an implicit fallback — see [RouterOptions#allowNotFound](./RouterOptions#allowNotFound) for the userland migration snippet.
- **Defensive entry URL parsing**: `entryToState` and the `traverseToLast` entry lookup delegate URL parsing to `safeParseUrl` (via `extractPathFromAbsoluteUrl`). Malformed entry URLs from mocks, extensions, or non-spec sources resolve to `undefined` instead of throwing from the `navigate` event handler — the Navigation API event proceeds through the "no matching route" branch.
- **`nav.navigate` options forwarding**: `browser.navigate(url, options)` forwards the `options` object to the Navigation API and sets its `info` to `PLUGIN_SYNC_INFO`, the sentinel the navigate handler recognises — a caller's own `info` does not survive.
- **Factory pool — one live router per factory (last-wins)**: A factory created by `navigationPluginFactory(...)` keeps a single shared `navigate` registration on the one global `window.navigation`. Each router that starts with the same factory **replaces** the previous router's `navigate` listener. This is fine for a pool where routers are created/destroyed sequentially, but if you keep **two or more routers from the same factory live at the same time**, only the **last-started** one receives `navigate` events — earlier routers silently stop syncing. The mutual exclusivity is inherent to the single global Navigation API (unlike History API, there is no per-target listener). For genuinely concurrent routers, create a **separate factory** for each.

### State in NavigationHistoryEntry

```typescript
entry.getState();
// { name: "users.view", params: { id: "123" }, search: {}, path: "/users/123" }
```

Navigation metadata is available on `state.context.navigation` after each transition -- not stored in the history entry itself.

## 10. Browser Support

The plugin uses two API levels with different baselines:

| Browser | Navigation API (`navigation`) | `navigation.activation` priming |
| ------- | ----------------------------- | -------------------------------------- |
| Chrome  | 102+                          | 123+                                   |
| Edge    | 102+                          | 123+                                   |
| Opera   | 88+                           | 109+                                   |
| Firefox | 147+                          | 147+                                   |
| Safari  | 26.2+                         | 26.2+                                  |

- **Navigation API baseline (col. 2)** — `globalThis.navigation` plus `event.intercept` are present. All core flows (URL sync, `navigate` event handling, history extensions) work. Below this, the factory throws (`"Navigation API is not supported"`) and you should fall back to `browser-plugin` via [Feature Detection](#7-feature-detection).
- **Activation priming baseline (col. 3)** — `navigation.activation.navigationType` is exposed. On these browsers the first transition after a cross-document load (F5, back/forward across pages, fresh URL bar entry) reports the correct `state.context.navigation.navigationType` (`"reload"`, `"traverse"`, `"push"`, `"replace"`). On the lower tier (Chrome 102–122, Opera 88–108), `getActivationType()` returns `undefined` and the first transition falls back to the legacy `"replace"` classification. Same-document navigation is unaffected. See [§6b Cross-document load priming](#cross-document-load-priming).

~89% global coverage as of 2026 for col. 2; the priming tier (col. 3) is Baseline 2026. For the remaining ~11%, use the [Feature Detection](#7-feature-detection) pattern to fall back to `browser-plugin`.

## 11. Migration from browser-plugin

Switching from `browser-plugin` to `navigation-plugin` is a one-line import change. Options are identical.

```typescript
// Before
import { browserPluginFactory } from "@real-router/browser-plugin";
router.usePlugin(browserPluginFactory({ base: "/app" }));

// After
import { navigationPluginFactory } from "@real-router/navigation-plugin";
router.usePlugin(navigationPluginFactory({ base: "/app" }));
```

The exclusive extensions (`peekBack`, `hasVisited`, etc.) become available immediately after the swap. Behavior differs where the Navigation API shows the plugin navigations `popstate` never carries: a plain `<a href>`, `location.assign()` or GET form to a URL a route matches becomes a single-page navigation, where `browser-plugin` lets the browser load the page, and a third-party `history.pushState()` is routed. A refused Back or Forward returns to the entry it started from under both — under `browser-plugin` where it can measure the way back, see its page. A navigation that would load a new document for a URL no route matches, a form POST, a download and a reload go to the browser under both — see [Navigations the browser keeps](#navigations-the-browser-keeps).

## 12. Form Protection

`canDeactivate` guards run by default on every navigation the router did not start — back/forward, a link or `location.assign()` to a route, another script's `history.pushState()` — with no extra configuration: `forceDeactivate` defaults to `false`.

```typescript
router.usePlugin(navigationPluginFactory()); // guards respected — the default

import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.addDeactivateGuard(
  "checkout",
  (router, getDep) => (toState, fromState) => {
    return !hasUnsavedChanges(); // false blocks back/forward
  },
);
```

`forceDeactivate: true` covers a navigation that lands on a route. One that lands on a URL no route matches, under `allowNotFound: true` — a Back onto an entry whose route has left the table, another script's `history.pushState()` — opens the not-found page, whose commit takes no options and still asks the guard. A catch-all route such as `/*rest` in place of `allowNotFound: true` makes such a URL land on a route, and the option covers it. The catch-all also keeps every URL inside the application: a link or `location.assign()` to a URL no other route matches becomes a router transition instead of a page load (see [Navigations the browser keeps](#navigations-the-browser-keeps)).

Guards run for the navigations the router takes. One the browser keeps (see [Navigations the browser keeps](#navigations-the-browser-keeps)) leaves the page without them — protect unsaved work there with `beforeunload`.

## 13. Usage Examples

### Basic Example

```typescript
import { createRouter } from "@real-router/core";
import { navigationPluginFactory } from "@real-router/navigation-plugin";

const routes = [
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [{ name: "view", path: "/view/:id" }], // → users.view at /users/view/:id
  },
];

const router = createRouter(routes, {
  defaultRoute: "home",
});

router.usePlugin(navigationPluginFactory());
await router.start();

// Navigation
await router.navigate("users.view", { id: "123" });

// Building URL
const url = router.buildUrl("users.view", { id: "123" });
// => "/users/view/123"

// Matching URL
const state = router.matchUrl("https://example.com/users/view/456");
// => { name: "users.view", params: { id: "456" }, ... }

// History inspection
const prev = router.peekBack();
const visited = router.getVisitedRoutes();
```

### Advanced Example with Feature Detection

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { navigationPluginFactory } from "@real-router/navigation-plugin";
import { loggerPluginFactory } from "@real-router/logger-plugin";
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";

const routes = [
  { name: "home", path: "/" },
  { name: "users", path: "/users?page&sort" },
];

const router = createRouter(routes, {
  defaultRoute: "home",
  queryParamsMode: "default",
});

const base = "/app";
const plugin =
  "navigation" in globalThis
    ? navigationPluginFactory({ base })
    : browserPluginFactory({ base });

// Hooks run in registration order: a plugin that reads the URL,
// state.context.url or state.context.navigation in onTransitionSuccess
// goes after `plugin`
router.usePlugin(loggerPluginFactory());
router.usePlugin(persistentParamsPluginFactory(["lang", "theme"]));
router.usePlugin(plugin);

await router.start();
```

---

## See Also

- [@real-router/browser-plugin](./browser-plugin) — History API integration (broader browser support)
- [@real-router/hash-plugin](./hash-plugin) — Hash-based routing (no server config needed)
- [Plugin Architecture](./plugin-architecture) — How plugins work in Real Router
- [Guards](./guards) — Navigation guards and `canDeactivate`
- [Hash](./Hash) — URL fragment support via `state.context.url` (this plugin is one of two URL plugins that claim it)
- [Scroll Restoration](./Scroll-Restoration) — `state.transition.replace` skip path under this plugin (no magnetic snap on programmatic replaces)
- [Scroll Spy](./Scroll-Spy) — `event.intercept({ scroll: "manual" })` override eliminates viewport jumps during scroll-spy emits
