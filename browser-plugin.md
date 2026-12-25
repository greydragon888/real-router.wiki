# @real-router/browser-plugin

## 1. Overview

- **Name**: Browser Plugin
- **Package**: `@real-router/browser-plugin`
- **Purpose**: Integrates Real Router with Browser History API, synchronizing router state with browser URL and handling back/forward button navigation.
- **Typical scenarios**: SPA applications where URL should reflect current router state; browser history support using the History API (`pushState`/`replaceState`).

> **Modern browsers:** For browsers with [Navigation API support](https://caniuse.com/mdn-api_navigation) (~89% global coverage), consider [`@real-router/navigation-plugin`](./Navigation-Plugin) which provides the same functionality plus route-level history access (peekBack, hasVisited, traverseToLast, etc.).

## 2. Installation and Setup

```bash
npm install @real-router/browser-plugin
# or
pnpm add @real-router/browser-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";

const router = createRouter(routes);
router.usePlugin(browserPluginFactory(options));
```

## 3. Configuration Options

| Option | Type | Default | Description |
| ----------------- | --------- | ------- | ---------------------------------------------------------------------------- |
| `base` | `string` | `""` | Base path for all routes (e.g., `"/app"`) |
| `forceDeactivate` | `boolean` | `false` | If `true`, a browser back/forward that lands on a route leaves the current route even when `canDeactivate` returns `false`; one that lands on no route under `allowNotFound: true` still asks the guard. Default `false` respects guards |

> **Looking for hash-based routing?** Use [`@real-router/hash-plugin`](./hash-plugin) instead.

### Configuration Examples

```typescript
// Minimal configuration
browserPluginFactory();

// With base path
browserPluginFactory({ base: "/app" });
// URL: example.com/app/users

// Opt OUT of guards on back/forward — e.g. to avoid a dead end where the
// user cannot leave with the browser buttons. Guards are respected by default.
// A back/forward onto a URL no route matches still asks them under
// allowNotFound: true; a catch-all route ({ name: "notFound", path: "/*rest" })
// in its place makes such a URL land on a route, which the option covers.
browserPluginFactory({ forceDeactivate: true });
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
browserPluginFactory({ base: "../evil" }); // throws: must not contain '..' segments
browserPluginFactory({ base: "/app\nX" }); // throws: must not contain control characters
```

## 4. Lifecycle Hooks

The plugin implements the following hooks:

| Hook | Implemented | Description |
| --------------------- | ----------- | ---------------------------------------------- |
| `onStart` | ✅ | Subscribes to browser `popstate` events |
| `onStop` | ✅ | Unsubscribes from `popstate` events |
| `onTransitionStart` | ❌ | Not used |
| `onTransitionSuccess` | ✅ | Updates `history.state` and browser URL, except while the address is held ([Holding the address](#holding-the-address)) |
| `onTransitionError` | ❌ | Not used |
| `onTransitionCancel` | ❌ | Not used |
| `teardown` | ✅ | Cleans up listeners, removes router extensions |

### Hook Implementation Details

#### onStart

- Subscribes to browser `popstate` event
- Removes existing listener if plugin is restarted

#### onTransitionSuccess

- Determines: `pushState` (new entry) or `replaceState` (replacement)
- `replaceState` is used when:
  - First navigation (`fromState` is absent) **and** `replace` is not explicitly `false`
  - `replace: true` option
  - `reload: true` option with equal states
- Preserves hash fragment when navigating to the same path
- Note: passing `replace: false` on the first navigation forces `pushState` — this is an explicit user override
- On back/forward (`popstate`), the `replaceState` is **skipped** when it would be a value-level no-op — the browser has already restored the identical `{name, params, search, path}` and URL, so re-writing them only fires a redundant same-document-navigation event. Redirect, path normalization, corrupted/missing `history.state`, and an entry without the `position` the plugin stamps on every entry it writes still write
- While the address is held, a commit of the held state writes no URL and records only the entry's `position` ([Holding the address](#holding-the-address))

#### teardown

- Removes event listeners
- Removes start interceptor
- Removes router extensions (`buildUrl`, `matchUrl`, `urlToPath`, `getLocation`, `holdAddress`, `replaceHistoryState`) via `extendRouter` unsubscribe
- Releases `"browser"` context namespace claim

## 5. Router Interaction

### Router Interface Extension

The plugin adds the following methods to the router instance via [`extendRouter()`](./extendRouter) and `declare module` augmentation:

| Method/Property | Signature | Purpose |
| --------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `buildUrl` | `(name: string, params?: Params, search?: SearchParams, options?: { hash?: string }) => string` | Builds full URL with base path. Query channel at position 3, options at 4. Optional `hash` (decoded) is encoded and appended. |
| `matchUrl` | `(url: string) => State \| undefined` | Matches URL to router state. Reads the path of any URL, one of another site included, and throws what reading it fails with: an error of the route's `decodeParams`, for one ([`noMatch()`](./noMatch) aside) |
| `urlToPath` | `(url: string) => string \| undefined` | The router path of a link of the application, `base` removed: `/app/users/1?tab=posts` is `/users/1?tab=posts` under `base: "/app"`. Takes an absolute URL, such as `anchor.href`, or a path, and answers `undefined` for one of another origin or outside `base`. Matches no route and calls no callback of one, so it never throws |
| `getLocation` | `() => string` | The router path of the address the browser shows — what `start()` starts from when it is given no path |
| `holdAddress` | `() => () => void` | Holds the address bar until the returned function runs or the router commits another state ([Holding the address](#holding-the-address)) |
| `replaceHistoryState` | `(name: string, params?: Params, search?: SearchParams, options?: { hash?: string }) => void` | Replaces `history.state` without navigation. Query channel at position 3, options at 4. Tri-state `hash`: `undefined` preserves, `""` clears, value sets. |

Both channels of the written record come from the same resolution that picks the target route, so a `forwardTo` chain's own defaults reach both halves — `history.state.params` AND `history.state.search`. **The URL written beside the record comes from that same resolved triple**, so one `replaceHistoryState` call cannot build the address bar from a different state than `history.state`. A record written for a forwarding route therefore restores on Back with its query intact. ⚠ **Which half a hop's default reaches is decided by the SLOT it was written in, not by the target's declaration.** `defaultParams` is the path channel and `defaultSearch` the query channel; the router never moves a key between them. A hop's `defaultParams` naming a key the resolved target declares with `?` is refused with a `TypeError` naming both routes — put it in `defaultSearch`.

### Holding the address

`router.holdAddress()` keeps the address bar as the browser opened it. The commit that follows the call, and each later commit of that same state, writes no URL: it records only the entry's `position` in `history.state`, so a refused Back or Forward still returns to that entry. The hold ends when the returned function runs, or when the router commits another state — that commit writes its URL as any commit does. [`hydrateRouter`](./ssr-utils#hydraterouterrouter-source-options) holds the address while the server's state is not the one the address shows, until [`completeHydration()`](./ssr-utils#routercompletehydration) moves the router there.

### router.start override

The plugin makes `path` in `router.start(path?)` optional through two independent mechanisms:

- **Runtime**: a start interceptor (`api.addInterceptor("start",...)`) injects `browser.getLocation()` when `path` is omitted and passes it through unchanged otherwise.
- **Compile-time**: `declare module "@real-router/core"` in `index.ts` adds a `start(path?: string)` overload so TypeScript accepts the no-arg call.

The two halves are independent — the interceptor provides the runtime value, the declaration merge only updates the signature.

### Used Router Methods

| Method | Purpose |
| -------------------- | -------------------------------------------------------------------------- |
| `navigateToNotFound` | Restoring the not-found page an entry of the plugin recorded, on a Back or Forward to it (only when `allowNotFound: true`) |
| `getState` | Reading the entry's state: the `position` a return is measured from, and whether a write after Back/Forward would change anything |

### Used Plugin API Methods (`getPluginApi(router)`)

| Method | Purpose |
| ------------ | ----------------------------------- |
| `buildPathResolved` | Printing the path of the route `forwardState` resolved, which `buildUrl` prefixes |
| `forwardState` | Resolving the route `buildUrl` prints: its `forwardTo` and the `forwardState` interceptors |
| `buildNavigationState` | Resolving the target route **and both channels** for `replaceHistoryState` |
| `makeState` | Creating the full state of the entry a popstate restores |
| `matchPath` | Matching the URL `matchUrl` is given |
| `navigateToState` | Restoring the state an entry of the plugin recorded, on a Back or Forward to it |
| [`readPath`](./readPath) | Reading the URL of any other entry a Back or Forward reaches, and navigating to it |

## 5a. State Context: `state.context.browser`

The browser plugin writes navigation source metadata to `state.context.browser` on every successful transition. This tells you whether the navigation was triggered programmatically or by the browser's back/forward buttons.

### BrowserContext Type

```typescript
type BrowserSource = "popstate" | "navigate";
type BrowserDirection = "forward" | "back";

interface BrowserContext {
  source: BrowserSource;
  direction: BrowserDirection;
}
```

`source`:

| Value | Meaning |
| ----------- | ----------------------------------------------------------- |
| `"popstate"` | Navigation triggered by browser back/forward buttons |
| `"navigate"` | Navigation triggered programmatically: `router.navigate()` or `router.start()` |

`direction`:

| Value | Meaning |
| ----------- | ---------------------------------------------------------------------------- |
| `"forward"` | Programmatic `router.navigate()` (or first start) — entering a new entry |
| `"back"` | Any popstate — browser back, forward, hash jump, or restored history entry |

The Web Platform does not expose a true forward-vs-back distinction in `popstate` events, so `"back"` is the heuristic for any popstate. For most UI cases — slide-aware route transitions, animation choreography — that's the meaningful signal. Consumers needing finer detail (e.g. distinguishing browser-forward from hash-jump) can still attach their own popstate listener.

`state.context.browser` is frozen, and every navigation from one source carries the same object.

### Module Augmentation

```typescript
declare module "@real-router/core/types" {
  interface StateContext {
    browser?: BrowserContext;
  }
}
```

Import the plugin package to activate type inference:

```typescript
import "@real-router/browser-plugin";
```

### Usage

```typescript
router.subscribe(({ route }) => {
  if (route.context.browser?.source === "popstate") {
    console.log("User pressed back/forward");
  }
});
```

### Direction-Aware UI

Read `direction` synchronously inside any router subscriber to drive slide-aware animations or breadcrumb logic:

```typescript
router.subscribe(({ route }) => {
  const dir = route.context.browser?.direction;
  document.documentElement.dataset.navDirection = dir ?? "forward";
});
```

Or inside a framework hook (`useRouteEnter` from any adapter):

```tsx
useRouteEnter(({ route }) => {
  const direction = route.context.browser?.direction;
  ref.current?.classList.add(
    direction === "back" ? "slide-from-left": "slide-from-right",
);
});
```

For a ready-made `data-nav-direction="forward" | "back"` attribute on `<html>`, use `createDirectionTracker(router)` from your adapter (`@real-router/react`, `preact`, `solid`, `vue`, `svelte` or `angular`). It writes the attribute in the **leave** phase, before the next state carries `context.browser`, so exit animations can read it. Install it **before** `router.usePlugin(browserPluginFactory())` so its popstate listener registers first. Recipes: [Routing Animations → Direction tracker](./Routing-Animations#direction-tracker).

## 5b. State Context: `state.context.url`

In addition to `state.context.browser`, browser-plugin claims a second namespace `state.context.url` for URL fragment support. Both namespaces are populated on every successful transition.

```ts
interface UrlContext {
  /** Decoded URL fragment, no leading `#`. Empty string when URL has no fragment. */
  hash: string;
  /** Whether `hash` differs from the previous transition's `state.context.url.hash`. */
  hashChanged: boolean;
}
```

In `onTransitionSuccess` the fragment is the one the navigation asks for, or else the one the plugin last saw: read on start, kept by its own writes and by `replaceHistoryState`, refreshed on `hashchange`. A back/forward reads `location.hash` when its `popstate` arrives, since the event does not carry the URL. The plugin writes the frozen `UrlContext` via `urlClaim.write(toState, ctx)`.

Tri-state semantics for `opts.hash` in `router.navigate(name, params, search, { hash })` (options at slot 4):

- `undefined` (default) — preserve current hash
- `""` — clear the hash
- `"value"` — set the hash

Same widening on `router.buildUrl(name, params, search, { hash })` and `router.replaceHistoryState(name, params, search, { hash })` — the option sits at position 4, after the query channel at position 3.

### Mutual Exclusivity

`browser-plugin` and `@real-router/navigation-plugin` both claim the `"url"` namespace — they cannot be installed on the same router. `@real-router/hash-plugin` is also mutually exclusive (it owns `#` as the route delimiter; see [hash-plugin](hash-plugin) for the documented limitation).

For the full surface (encoding, F5 priming, hash-aware sources, recovery paths) see [Hash](Hash).

## 5c. Additional Exports

### Type Guard Functions

| Function | Signature | Description |
| --------- | ------------------------------------ | ------------------------------------------------- |
| `isState` | `(value: unknown) => value is RestorableEntry` | Returns `true` if `value` is a `history.state` entry this plugin can restore |

⚠ It narrows to `RestorableEntry`, **not** to `State`. The two are not the same:
an entry carries the four channels a restore needs — `name`, `params`, `path`
and an optional `search` — while `State` has six members. Reading `transition`
or `context` off a guarded value is a compile error, and deliberately so: the
guard never checked them.

What it screens, and what it does not:

- `params` **and** `search` are validated by value, with the same rules. A
  function, a Symbol, a BigInt, a cycle or a class instance other than a `Date`
  or an `Array` in either is refused. A repeated query key (an array) and a
  bare `?flag` (`null`) are accepted — that is what a real query string parses
  to.
- A `Date` is a state value, and Back restores it as the entry holds it: the
  history's structured clone keeps its time, but a subclass's instance — a
  date-fns `UTCDate`, say — comes back as a plain `Date`, and the route's
  `decodeParams` does not run.
- `search` may be **absent**: entries written before the query channel existed
  carry none, and requiring it would break every Back to one.
- It **answers rather than throws**. If the entry carries accessors that throw,
  or is a `get`-trapping Proxy, the verdict is `false`.
- It is a SHAPE guard, not a membership check: it does not ask whether the route
  name exists in your tree.

```typescript
import { isState } from "@real-router/browser-plugin";

if (isState(history.state)) {
  console.log("Valid router state in history:", history.state.name);
}
```

### Types

| Type | Description |
| ---------------------- | ----------- |
| `BrowserPluginOptions` | The options of `browserPluginFactory` ([§3](#3-configuration-options)) |
| `BrowserContext`, `BrowserSource`, `BrowserDirection` | The shape of `state.context.browser` ([§5a](#5a-state-context-statecontextbrowser)) |
| `Browser` | The history and location the plugin drives: `pushState`, `replaceState`, `addPopstateListener`, `addHashChangeListener`, `getHash`, `getLocation`, and the optional `getState`, `go` and `replaceEntryState` — without `replaceEntryState`, an entry the address hold keeps records nothing, and a refused Back or Forward onto it rewrites it. `browserPluginFactory(options?, browser?)` takes one as its second argument in place of the window's — a test double, say |

## 6. Side Effects

### Browser APIs

- **History API**: `pushState`, `replaceState`, `history.state`
- **Location**: `location.pathname`, `location.hash`, `location.search`, `location.origin`
- **Events**: `addEventListener/removeEventListener` for `popstate`

### Console

- **Warnings**: a `popstate` deferred while the transition of an earlier one runs, and its replay
- **Errors**: `[browser-plugin] Critical error in onPopState`, for a failure of the plugin's own, such as a `history.replaceState()` the browser refuses while the address goes back. What a Back or Forward itself fails with is the router's to report, through its `logger`, as for `router.navigate()`

### SSR Compatibility

The plugin is SSR-safe:

- Automatically detects absence of `window`/`history`
- In non-browser environment returns fallback implementation with no-op methods
- Warns once on first method call in SSR
- `buildUrl` and `matchUrl` read nothing from the browser, so they answer on the server as they do in the browser, `base` included. `urlToPath` answers for a path there, and `undefined` for an absolute URL: there is no page whose origin it could compare
- On the server, pass `router.start()` the path: without one it reads a location the server does not have, warns, and starts from an empty path. The path carries no `base` — `start("/users/1")` under `base: "/app"`; `start("/app/users/1")` matches no route

## 7. Integration with Other Plugins

| Plugin | Interaction |
| --------------------------------------- | --------------------------------------- |
| `@real-router/logger-plugin` | Works correctly, logs transitions |
| `@real-router/persistent-params-plugin` | Preserves persistent params in URL |
| Custom plugins | All hooks execute in registration order |

### Execution Order

Plugins execute in registration order. The browser plugin writes the history entry, `state.context.url` and `state.context.browser` in its own `onTransitionSuccess`, so a plugin registered before it reads the previous entry there and neither namespace. While its return after a refusal travels, the entry waits for the landing, and every plugin reads the previous one. Register it before the plugins that read `location` or those namespaces — see [Order Between Plugins](./plugin-architecture#order-between-plugins-writers-before-readers).

## 8. Behavior

### Main Scenarios

- **URL Building**: `buildUrl` correctly adds `base` path
- **URL Matching**: `matchUrl` parses the URL with `safeParseUrl` — a manual, scheme-agnostic parser rather than the platform `URL` API — and supports IPv6 and Unicode. Both absolute and relative URLs are accepted; a relative one whose query or fragment happens to contain `://` is still read as relative.
- **Browser History**: `pushState` for new transitions, `replaceState` for replacement
- **Popstate**: Handling back/forward buttons with full lifecycle transition

### Edge Cases

- **Concurrent transitions**: Deferred popstate handling during active transition
- **A refused Back or Forward returns to the entry it started from**: the plugin calls `history.go()` with the distance to it, measured by the `position` each entry it writes carries in `history.state`. Every entry stays where it was — the page a refused Back left behind is still one Back away — and a second Back pressed while a guard decides is dropped with the first. A Back a guard cancels quietly — a thrown `TRANSITION_CANCELLED` — returns the same way. A Back a newer navigation cancels — a link clicked while a guard decides — waits for that navigation's end, whenever it comes: one that commits writes its entry after the entry the Back reached — a push keeps that entry's page, a replace overwrites it; one that is refused, or cancelled with nothing newer behind it, returns the Back as a refused one does. A redirect the application commits in reaction to that end — from a `.catch()`, an `await`, a listener's `setTimeout(0)` — owns the URL: the plugin waits a task after that end, so such a redirect is there first and no `history.go()` is sent. One that commits later, behind an async guard of its own, stands too: the plugin holds its write until the return lands, a replace takes the place of the entry the Back started from, and a push comes after it. Until then `location` and `history.state` lag `router.getState()`, up to about a second when the browser ignores the return. Two Backs that overlap keep every entry's page whichever order they settle in: the transition of a traversal the browser has since left writes nothing over the entry the browser stands on. A navigation the router commits between the refusal and the recovery — a redirect a `TRANSITION_ERROR` listener queues — owns the URL, and nothing is written. Where the distance cannot be measured — an entry the browser or other code wrote, a custom `Browser` without `go` or `getState`, a `go` that throws — the plugin rewrites the entry the browser stands on with the router's state. A page the router refuses to enter — an authenticated one after logout — stays in history and turns Back away each time; the user steps past it from the browser's history menu.
- **A URL that cannot be read is refused**: a Back or Forward to an entry another script wrote is read from its URL. When a callback throws on that URL — the route's `decodeParams`, a `forwardTo` callback, a `forwardState` interceptor — or the state it makes [does not print](./matchPath), the router stays and the address goes back, as after a guard's refusal. `onTransitionError` hears the error once, and the router logs one line, `[router] Unexpected navigation error`. For a URL that is not the route's, throw [`noMatch()`](./noMatch) from `decodeParams`. An entry the plugin wrote is restored from `history.state`: its URL is not read, and none of these callbacks runs.
- **Missing state / unmatched URL**: When `allowNotFound: true` — the not-found page opens at the URL, as `router.navigateToNotFound()` opens it: the current route's `canDeactivate` is asked, and the page stays when the router already shows it at that URL. When `allowNotFound: false` — the navigation is refused with `ROUTE_NOT_FOUND`, which the `onTransitionError` plugin hook hears, and the browser goes back to the entry the traversal started from, as after any refusal. Router state is unchanged. A redirect that hook defers with `queueMicrotask()` commits before the browser goes back: pass `{ replace: true }`, or the URL stays one Back behind the new page, and Back to it is refused again. `defaultRoute` is **not** consulted as an implicit fallback — see [RouterOptions#allowNotFound](./RouterOptions#allowNotFound) for the userland migration snippet.

  ⚑ **A 404 restored from `history.state` obeys the same option.** This plugin
  records a not-found page as a `@@router/UNKNOWN_ROUTE` entry. Under
  `allowNotFound: true` Back to such an entry restores the page without reading
  its URL, so a page `router.navigateToNotFound()` opened at a route's address
  comes back as it was. With the option off it does not: the URL is read, as a
  reload reads it. A route that matches it opens, and otherwise the Back is
  refused with `ROUTE_NOT_FOUND` — an entry written while the option was on
  included.
- **Custom URL schemes**: `safeParseUrl` is scheme-agnostic — it extracts the path segment from any URL regardless of scheme (`http(s)://`, `tauri://`, `app://`, `file://`, etc.). A scheme is only read in first position and must have the RFC 3986 shape, so a `://` inside a query or fragment is part of the value, not a scheme. Security does **not** come from a protocol allow-list — unsafe inputs like `javascript:alert(1)` simply do not match any defined route and `matchUrl` returns `undefined`. If your app defines catch-all routes (e.g. `:path*`), validate inputs at the application layer.
- **Error recovery**: whatever a Back or Forward fails with, the address goes back to the page the router shows ([Console](#console) says who logs what)

### Guarantees

- **Race protection**: Popstate events are deferred during active transitions
- **URL encoding**: Special characters are correctly encoded in URL
- **Cleanup**: All listeners are correctly removed on stop/teardown — and so is the deferred **event**. A popstate queued behind an in-flight transition is dropped by `stop()` / `teardown()`; without that it replayed from the transition's own `finally`, navigating a router the plugin no longer serves and, on the unmatched-URL branch, writing to history after the listener was gone.
- **Security**: prototype pollution protection via `isStateStrict` (rejects `history.state` with modified prototype chain)

## 9. Limitations and Known Issues

- **Server configuration required**: All paths must fallback to `index.html`. For deployments without server config, use [`@real-router/hash-plugin`](./hash-plugin) instead.
- **Circular references**: Parameters with circular references cause error (not serializable in `history.state`)
- **Factory pool — one live router per factory (last-wins)**: A factory created by `browserPluginFactory(...)` keeps a single shared `popstate` registration. Each router that starts with the same factory **replaces** the previous router's `popstate` listener. This is fine for a pool where routers are created/destroyed sequentially (the common case), but if you keep **two or more routers from the same factory live at the same time** on one window, only the **last-started** one reacts to back/forward — earlier routers silently stop syncing with the URL. There is a single `popstate` stream and one URL, so this mutual exclusivity is inherent. For genuinely concurrent routers, create a **separate factory** for each: `r1.usePlugin(browserPluginFactory())`, `r2.usePlugin(browserPluginFactory())`.

## 10. Usage Examples

### Basic Example

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";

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

router.usePlugin(browserPluginFactory());
await router.start();

// Navigation
await router.navigate("users.view", { id: "123" });

// Building URL
const url = router.buildUrl("users.view", { id: "123" });
// → "/users/view/123"

// Matching URL
const state = router.matchUrl("https://example.com/users/view/456");
// → { name: "users.view", params: { id: "456" },... }
```

### Advanced Example

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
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

// Hooks run in registration order: a plugin that reads the URL or
// state.context.url in onTransitionSuccess goes after the browser plugin
router.usePlugin(loggerPluginFactory());
router.usePlugin(persistentParamsPluginFactory(["lang", "theme"]));
router.usePlugin(
  browserPluginFactory({
    base: "/app",
  }),
);

await router.start();

// URL will be: /app/users?lang=en&theme=dark&page=1
// Query values ride the third argument — `page` is declared with `?` on the
// route, `lang`/`theme` are persistent keys. Passing them in the second
// (path) bag throws a `TypeError`.
await router.navigate("users", {}, { page: "1", lang: "en", theme: "dark" });

// Replace history without navigation
router.replaceHistoryState("users", {}, { page: "2" });
// lang/theme are re-injected by persistent-params — no need to repeat them
```

---

## See Also

- [@real-router/hash-plugin](./hash-plugin) — Hash-based routing (no server config needed)
- [Plugin Architecture](./plugin-architecture) — How plugins work in Real Router
- [Guards](./guards) — Navigation guards and `canDeactivate`
