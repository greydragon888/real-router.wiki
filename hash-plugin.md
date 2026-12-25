# @real-router/hash-plugin

## 1. Overview

- **Name**: Hash Plugin
- **Package**: `@real-router/hash-plugin`
- **Purpose**: Integrates Real Router with hash-based URL routing, synchronizing router state with the URL hash fragment and handling back/forward button navigation as well as external fragment changes (native anchors, address-bar edits, `location.hash =...`).
- **Typical scenarios**: SPA applications on static hosting (GitHub Pages, S3, Netlify) where server-side configuration is not available; legacy browser support; simple deployments without URL rewriting.

## 2. Installation and Setup

```bash
npm install @real-router/hash-plugin
# or
pnpm add @real-router/hash-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { hashPluginFactory } from "@real-router/hash-plugin";

const router = createRouter(routes);
router.usePlugin(hashPluginFactory(options));
```

## 3. Configuration Options

| Option | Type | Default | Description |
| ----------------- | --------- | ------- | --------------------------------------------------------------- |
| `hashPrefix` | `string` | `""` | Prefix after `#` (e.g., `"!"` for `#!/path`) |
| `base` | `string` | `""` | Base path prepended before hash (e.g., `"/app"` → `/app#/path`) |
| `forceDeactivate` | `boolean` | `false` | If `true`, a back/forward that lands on a route leaves the current route even when `canDeactivate` returns `false`; one that lands on no route under `allowNotFound: true` still asks the guard. Default `false` respects guards |

### Configuration Examples

```typescript
// Minimal configuration
hashPluginFactory();
// URL: example.com/#/users

// Hashbang routing
hashPluginFactory({ hashPrefix: "!" });
// URL: example.com/#!/users

// With base path
hashPluginFactory({ base: "/app" });
// URL: example.com/app#/users

// Hashbang with base path
hashPluginFactory({ hashPrefix: "!", base: "/app" });
// URL: example.com/app#!/users

// Opt OUT of guards on back/forward. Guards are respected by default.
// A back/forward onto a URL no route matches still asks them under
// allowNotFound: true; a catch-all route ({ name: "notFound", path: "/*rest" })
// in its place makes such a URL land on a route, which the option covers.
hashPluginFactory({ forceDeactivate: true });
```

### Options Validation

The plugin performs runtime validation at factory time and throws a plain `Error` with a descriptive message on any violation.

**Type checks**

- Validates option types against defaults (e.g., string for `hashPrefix`, boolean for `forceDeactivate`).

**`base` rules** (via `safeBaseRule`)

- Must not contain control characters (`\u0000-\u001F`, `\u007F`).
- Must not contain `..` path segments (e.g., `/app/../evil`).
- Normalised to canonical form: leading `/`, no trailing `/`, no `//` runs. `"app"` → `"/app"`, `"/app/"` → `"/app"`, `"//app//"` → `"/app"`, `"/"` → `""`.

**`hashPrefix` rules** (via `safeHashPrefixRule`)

- Must not contain `/` — the slash is added automatically before the path.
- Must not contain `#` — it is the hash delimiter.
- Must not contain `?` — it conflicts with the query delimiter.
- Must not contain control characters.

```typescript
hashPluginFactory({ hashPrefix: "/" }); // throws: must not contain '/'
hashPluginFactory({ hashPrefix: "#" }); // throws: must not contain '#'
hashPluginFactory({ hashPrefix: "?" }); // throws: must not contain '?'
hashPluginFactory({ hashPrefix: "!\n" }); // throws: must not contain control characters
hashPluginFactory({ base: "../evil" }); // throws: must not contain '..' segments
```

## 4. Lifecycle Hooks

The plugin implements the following hooks:

| Hook | Implemented | Description |
| --------------------- | ----------- | ---------------------------------------------- |
| `onStart` | ✅ | Subscribes to browser `popstate` **and** `hashchange` events |
| `onStop` | ✅ | Unsubscribes from `popstate` and `hashchange` events |
| `onTransitionStart` | ❌ | Not used |
| `onTransitionSuccess` | ✅ | Updates `history.state` and browser URL, except while the address is held ([Holding the address](#holding-the-address)) |
| `onTransitionError` | ❌ | Not used |
| `onTransitionCancel` | ❌ | Not used |
| `teardown` | ✅ | Cleans up listeners, removes router extensions |

### Hook Implementation Details

#### onStart

- Subscribes to browser `popstate` **and** `hashchange` events — `hashchange` is what makes **external** fragment changes (a native `<a href="#/x">`, a manual address-bar hash edit, or `location.hash = "..."` from app code) sync the router. A hash-changing back/forward fires both events; the plugin dedups the pair so exactly one navigation runs (see [§8 Behavior](#8-behavior))
- Removes existing listeners if plugin is restarted

#### onTransitionSuccess

- Determines: `pushState` (new entry) or `replaceState` (replacement)
- `replaceState` is used when:
  - First navigation (`fromState` is absent)
  - `replace: true` option
  - `reload: true` option with equal states
- On back/forward (`popstate`), the `replaceState` is **skipped** when it would be a value-level no-op — the browser has already restored the identical `{name, params, search, path}` and URL, so re-writing them only fires a redundant same-document-navigation event. Redirect, path normalization, corrupted/missing `history.state`, and an entry without the `position` the plugin stamps on every entry it writes still write. Shared with browser-plugin via `browser-env`
- URL is built as `base + "#" + hashPrefix + path` (only when the write actually happens)
- While the address is held, a commit of the held state writes no URL and records only the entry's `position` ([Holding the address](#holding-the-address))

#### teardown

- Removes event listeners
- Removes start interceptor
- Removes router extensions (`buildUrl`, `matchUrl`, `urlToPath`, `getLocation`, `holdAddress`, `replaceHistoryState`) via `extendRouter` unsubscribe

## 5. Router Interaction

### Router Interface Extension

The plugin adds the following methods to the router instance via [`extendRouter()`](./extendRouter) and `declare module` augmentation:

| Method/Property | Signature | Purpose |
| --------------------- | ------------------------------------------- | -------------------------------------------------------------------------- |
| `buildUrl` | `(name: string, params?: Params, search?: SearchParams, options?: { hash?: string }) => string` | Builds full URL with base and hash prefix. Query channel at position 3; `options.hash` is ignored ([§9](#9-limitations-and-known-issues)) |
| `matchUrl` | `(url: string) => State \| undefined` | Matches URL to router state. Reads the hash of any URL, one of another site included, takes a URL without a hash for the root path, and throws what reading it fails with: an error of the route's `decodeParams`, for one ([`noMatch()`](./noMatch) aside) |
| `urlToPath` | `(url: string) => string \| undefined` | The router path a link's hash holds, after the `#` and the `hashPrefix`: `/users/1` for `https://example.com/#!/users/1` under `hashPrefix: "!"`. Answers `undefined` for a URL of another origin and for one whose hash is no path: a link without a hash, an anchor of the page such as `#section`, a path under another prefix. The path before the `#` is not compared. Matches no route and calls no callback of one, so it never throws |
| `getLocation` | `() => string` | The router path the hash of the address shows — what `start()` starts from when it is given no path |
| `holdAddress` | `() => () => void` | Holds the address bar until the returned function runs or the router commits another state ([Holding the address](#holding-the-address)) |
| `replaceHistoryState` | `(name: string, params?: Params, search?: SearchParams, options?: { hash?: string }) => void` | Replaces `history.state` without navigation. Query channel at position 3; `options.hash` is ignored. Does **not** preserve the hash — the hash IS the route |

Both channels of the written record come from the same resolution that picks the target route, so a `forwardTo` chain's own defaults reach both halves — `history.state.params` AND `history.state.search`. **The URL written beside the record comes from that same resolved triple**, so one `replaceHistoryState` call cannot build the address bar from a different state than `history.state`. ⚠ **Which half a hop's default reaches is decided by the SLOT it was written in, not by the target's declaration.** `defaultParams` is the path channel and `defaultSearch` the query channel; the router never moves a key between them. A hop's `defaultParams` naming a key the resolved target declares with `?` is refused with a `TypeError` naming both routes — put it in `defaultSearch`.

### Holding the address

`router.holdAddress()` keeps the address bar as the browser opened it. The commit that follows the call, and each later commit of that same state, writes no URL: it records only the entry's `position` in `history.state`, so a refused Back or Forward still returns to that entry. The hold ends when the returned function runs, or when the router commits another state — that commit writes its URL as any commit does. [`hydrateRouter`](./ssr-utils#hydraterouterrouter-source-options) holds the address while the server's state is not the one the address shows — a server never receives the hash, so a deep link usually shows another state — until [`completeHydration()`](./ssr-utils#routercompletehydration) moves the router there.

### router.start Override

The plugin overrides `router.start(path?)` via module augmentation to make path optional:

- If path is not specified, injects the current hash-extracted path via `browser.getLocation()`
- If path is provided, uses it directly (same as core behavior)

### Used Router Methods

| Method | Purpose |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| `buildUrl` | Building full hash URL (plugin's own method) |
| `navigateToNotFound` | Restoring the not-found page an entry of the plugin recorded, on a Back or Forward to it (only when `allowNotFound: true`) |
| `getState` | Reading the entry's state: the `position` a return is measured from, and whether a write after Back/Forward would change anything |

> **No implicit default fallback.** Under `allowNotFound: false`, a Back, a Forward or an edited hash that leads to a URL no route matches is refused with `ROUTE_NOT_FOUND`, which `onTransitionError` hears. The plugin takes the browser back to the entry the traversal started from — or rewrites the entry it reached where it cannot measure the way back — and does not call `navigateToDefault`.

### Used Plugin API Methods (`getPluginApi(router)`)

| Method | Purpose |
| ------------ | ----------------------------------- |
| `buildPathResolved` | Printing the path of the route `forwardState` resolved, which `buildUrl` prefixes |
| `forwardState` | Resolving the route `buildUrl` prints: its `forwardTo` and the `forwardState` interceptors |
| `buildNavigationState` | Resolving the target route **and both channels** for `replaceHistoryState` |
| `makeState` | Creating the full state of the entry a popstate restores |
| `matchPath` | Matching the URL `matchUrl` is given |
| `navigateToState` | Restoring the state an entry of the plugin recorded, on a Back or Forward to it |
| [`readPath`](./readPath) | Reading the URL of any other entry a popstate **or** hashchange event reaches, and navigating to it |

## 5a. Additional Exports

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
import { isState } from "@real-router/hash-plugin";

if (isState(history.state)) {
  console.log("Valid router state in history:", history.state.name);
}
```

### Types

| Type | Description |
| ------------------- | ----------- |
| `HashPluginOptions` | The options of `hashPluginFactory` ([§3](#3-configuration-options)) |
| `Browser` | The history and location the plugin drives: `pushState`, `replaceState`, `addPopstateListener`, `addHashChangeListener`, `getHash`, `getLocation`, and the optional `getState`, `go` and `replaceEntryState` — without `replaceEntryState`, an entry the address hold keeps records nothing, and a refused Back or Forward onto it rewrites it. `hashPluginFactory(options?, browser?)` takes one as its second argument in place of the window's — a test double, say |

## 6. Side Effects

### Browser APIs

- **History API**: `pushState`, `replaceState`, `history.state`
- **Location**: `location.hash`, `location.search`, `location.origin`
- **Events**: `addEventListener/removeEventListener` for `popstate` **and** `hashchange`

### Console

- **Warnings**: a `popstate` or `hashchange` deferred while the transition of an earlier one runs, and its replay; the first `hash` option the plugin ignores ([§9](#9-limitations-and-known-issues))
- **Errors**: `[hash-plugin] Critical error in onPopState`, for a failure of the plugin's own, such as a `history.replaceState()` the browser refuses while the address goes back. What a Back, a Forward or an edited hash itself fails with is the router's to report, through its `logger`, as for `router.navigate()`

### SSR Compatibility

The plugin is SSR-safe:

- Automatically detects absence of `window`/`history`
- In non-browser environment returns fallback implementation with no-op methods
- Warns once on first method call in SSR
- `buildUrl` and `matchUrl` read nothing from the browser, so they answer on the server as they do in the browser. `urlToPath` answers for a path or a bare hash there, and `undefined` for an absolute URL: there is no page whose origin it could compare

## 7. Integration with Other Plugins

| Plugin | Interaction |
| --------------------------------------- | --------------------------------------- |
| `@real-router/logger-plugin` | Works correctly, logs transitions |
| `@real-router/persistent-params-plugin` | Preserves persistent params in URL |
| Custom plugins | All hooks execute in registration order |

### Execution Order

Plugins execute in registration order. The hash plugin writes the history entry in its own `onTransitionSuccess`, so a plugin registered before it reads the previous entry there. While its return after a refusal travels, the entry waits for the landing, and every plugin reads the previous one. Register it before the plugins that read `location` — see [Order Between Plugins](./plugin-architecture#order-between-plugins-writers-before-readers).

## 8. Behavior

### Main Scenarios

- **URL Building**: `buildUrl` builds `base + "#" + hashPrefix + path`, where `path` is that of the route a click lands on — the `forwardTo` target, for a forwarding route
- **URL Matching**: `matchUrl` parses URL hash, strips prefix, matches against route tree
- **Browser History**: `pushState` for new transitions, `replaceState` for replacement
- **Popstate**: Handling back/forward buttons with full lifecycle transition
- **Hashchange**: Handling **external** fragment changes — native `<a href="#/x">`, manual address-bar hash edits, and `location.hash = "..."` from app/third-party code — which fire `popstate`, then `hashchange` (measured on Chromium 153, Firefox 155 and WebKit 26.6; an address-bar edit is not measured), a pair the plugin handles once; the plugin's own `pushState`/`replaceState` writes fire neither

### Edge Cases

- **Concurrent transitions**: Deferred popstate/hashchange handling during active transition
- **popstate + hashchange dedup**: A hash-changing back/forward fires **both** events in one browser task — with a microtask checkpoint between the two listeners. The plugin dedups the pair (order-independent, **macrotask-scoped**: a microtask-scoped reset fired on that checkpoint mid-pair and double-navigated → a phantom `SAME_STATES` on every hash back/forward) so exactly one navigation runs — never a double-navigate. An external fragment change — a native anchor or `location.hash =` — fires the same pair, `popstate` first, and is handled once.
- **A refused Back or Forward returns to the entry it started from**: the plugin calls `history.go()` with the distance to it, measured by the `position` each entry it writes carries in `history.state`. Every entry stays where it was — the page a refused Back left behind is still one Back away — and a second Back pressed while a guard decides is dropped with the first. A Back a guard cancels quietly — a thrown `TRANSITION_CANCELLED` — returns the same way. A Back a newer navigation cancels — a link clicked while a guard decides — waits for that navigation's end, whenever it comes: one that commits writes its entry after the entry the Back reached — a push keeps that entry's page, a replace overwrites it; one that is refused, or cancelled with nothing newer behind it, returns the Back as a refused one does. A redirect the application commits in reaction to that end — from a `.catch()`, an `await`, a listener's `setTimeout(0)` — owns the URL: the plugin waits a task after that end, so such a redirect is there first and no `history.go()` is sent. One that commits later, behind an async guard of its own, stands too: the plugin holds its write until the return lands, a replace takes the place of the entry the Back started from, and a push comes after it. Until then `location` and `history.state` lag `router.getState()`, up to about a second when the browser ignores the return. Two Backs that overlap keep every entry's page whichever order they settle in: the transition of a traversal the browser has since left writes nothing over the entry the browser stands on. A navigation the router commits between the refusal and the recovery — a redirect a `TRANSITION_ERROR` listener queues — owns the URL, and nothing is written. Where the distance cannot be measured — an entry the browser or other code wrote, a custom `Browser` without `go` or `getState`, a `go` that throws — the plugin rewrites the entry the browser stands on with the router's state. An entry a fragment navigation creates — a native `<a href="#/x">`, an address-bar edit, `location.hash =` — is numbered on its own, so in an app that navigates by plain anchors no refusal returns. A page the router refuses to enter — an authenticated one after logout — stays in history and turns Back away each time; the user steps past it from the browser's history menu.
- **A URL that cannot be read is refused**: an edited hash, a native `<a href="#/…">` and a Back to an entry another script wrote are read from the URL. When a callback throws on that URL — the route's `decodeParams`, a `forwardTo` callback, a `forwardState` interceptor — or the state it makes [does not print](./matchPath), the router stays and the address goes back, as after a guard's refusal. `onTransitionError` hears the error once, and the router logs one line, `[router] Unexpected navigation error`. For a URL that is not the route's, throw [`noMatch()`](./noMatch) from `decodeParams`. An entry the plugin wrote is restored from `history.state`: its URL is not read, and none of these callbacks runs.
- **Missing state / unmatched URL**: When `allowNotFound: true` — the not-found page opens at the URL, as `router.navigateToNotFound()` opens it: the current route's `canDeactivate` is asked, and the page stays when the router already shows it at that URL. When `allowNotFound: false` — the navigation is refused with `ROUTE_NOT_FOUND`, which `onTransitionError` hears, and the browser goes back to the entry the traversal started from, as after any refusal. Router state is unchanged. A redirect `onTransitionError` defers with `queueMicrotask()` commits before the browser goes back: pass `{ replace: true }`, or the URL stays one Back behind the new page, and Back to it is refused again. `defaultRoute` is **not** consulted as an implicit fallback — see [RouterOptions#allowNotFound](./RouterOptions#allowNotFound) for the userland migration snippet.

  ⚑ **A 404 restored from `history.state` obeys the same option.** This plugin
  records a not-found page as a `@@router/UNKNOWN_ROUTE` entry. Under
  `allowNotFound: true` Back to such an entry restores the page without reading
  its URL, so a page `router.navigateToNotFound()` opened at a route's address
  comes back as it was. With the option off it does not: the URL is read, as a
  reload reads it. A route that matches it opens, and otherwise the Back is
  refused with `ROUTE_NOT_FOUND` — an entry written while the option was on
  included.
- **Scheme-agnostic URL parsing**: `safeParseUrl` accepts any URL scheme — `http(s)://`, `file://`, `data:`, `tauri://`, `app://` — by extracting pathname/search/hash without validating the scheme. This supports Electron, Tauri, and other webviews that ship non-HTTP origins. A scheme is read only in first position and must have the RFC 3986 shape, so a `://` carried inside the hash query is part of the value. Route matching still rejects URLs whose hash does not start with the configured prefix.
- **Error recovery**: whatever a Back, a Forward or an edited hash fails with, the address goes back to the page the router shows ([Console](#console) says who logs what)
- **Empty hash**: Treated as `"/"` (root path)
- **Query collision** (outer `?` + inner hash `?`): The inner hash query is the source of truth. For `https://example.com/?outer=1#/users?page=2`, `matchUrl` returns a state with `search.page === 2` and ignores `outer`. The outer `?...` is only used as a fallback when the hash has no query of its own.

### Guarantees

- **Race protection**: Popstate events are deferred during active transitions
- **URL encoding**: Special characters are correctly encoded in URL
- **Cleanup**: All listeners are correctly removed on stop/teardown — and so is the deferred **event**. An event queued behind an in-flight transition is dropped by `stop()` / `teardown()`; without that it replayed from the transition's own `finally`, after the listeners were gone.
- **Security**: URL protocol validation, prototype pollution protection
- **Leading-slash invariant**: Any path extracted from a `buildUrl` output always starts with `/`. Enforced by `safeHashPrefixRule` rejecting prefixes that contain `/`.
- **Query source of truth**: The hash-internal query always wins over the outer URL search.

## 9. Limitations and Known Issues

- **No hash fragment preservation**: The hash IS the route — there is no separate hash fragment concept. `replaceHistoryState` explicitly drops any pre-existing hash when rewriting the URL.
- **URL Fragments via `<Link hash>` / `opts.hash` not supported**: `browser-plugin` and `navigation-plugin` ship first-class URL-fragment support via tri-state `router.navigate(name, params, search, { hash })` and a `state.context.url` namespace. Hash-plugin uses `#` as the route delimiter, so URL fragments are structurally incompatible. The `{ hash }` option is accepted for typing parity (TS interface merge) but ignored at runtime, with a one-time `console.warn`. `state.context.url` is `undefined`. Under hash-plugin, hash-aware active state (`<Link hash>`, the `hash` option of `createActiveRouteSource`) never matches a non-empty `hash`; `hash: ""` matches whenever the route does. Mutually exclusive with the other URL plugins. See [Hash](Hash) for the supported alternative.
- **Restricted `hashPrefix` character set**: `/`, `#`, `?`, and control characters are rejected at factory time to prevent malformed URLs and silent `matchPath` failures.
- **Outer URL query is secondary**: When a URL contains both an outer query (`?a=1` before `#`) and a hash-internal query (`?b=2` inside the hash path), only the inner query is parsed into `state.search`. The outer query is used exclusively as a fallback when the hash has no query of its own.
- **Circular references**: Parameters with circular references cause error (not serializable in `history.state`)
- **Factory pool — one live router per factory (last-wins)**: A factory created by `hashPluginFactory(...)` keeps a single shared `popstate`/`hashchange` registration (both listeners share one slot via a combined remover). Each router that starts with the same factory **replaces** the previous router's listeners. This is fine for a pool where routers are created/destroyed sequentially, but if you keep **two or more routers from the same factory live at the same time** on one window, only the **last-started** one reacts to back/forward and external hash changes — earlier routers silently stop syncing with the URL. For genuinely concurrent routers, create a **separate factory** for each.

## 10. Usage Examples

### Basic Example

```typescript
import { createRouter } from "@real-router/core";
import { hashPluginFactory } from "@real-router/hash-plugin";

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

router.usePlugin(hashPluginFactory());
await router.start();

// Navigation
await router.navigate("users.view", { id: "123" });

// Building URL
const url = router.buildUrl("users.view", { id: "123" });
// → "#/users/view/123"

// Matching URL
const state = router.matchUrl("https://example.com/#/users/view/456");
// → { name: "users.view", params: { id: "456" },... }
```

### Advanced Example

```typescript
import { createRouter } from "@real-router/core";
import { hashPluginFactory } from "@real-router/hash-plugin";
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

// Hooks run in registration order: a plugin that reads the URL in
// onTransitionSuccess goes after the hash plugin
router.usePlugin(loggerPluginFactory());
router.usePlugin(persistentParamsPluginFactory(["lang", "theme"]));
router.usePlugin(
  hashPluginFactory({
    hashPrefix: "!",
  }),
);

await router.start();

// URL will be: #!/users?lang=en&theme=dark&page=1
// Query values ride the third argument — `page` is declared with `?` on the
// route, `lang`/`theme` are persistent keys. Passing them in the second
// (path) bag throws a `TypeError`.
await router.navigate("users", {}, { page: "1", lang: "en", theme: "dark" });

// Replace history without navigation
router.replaceHistoryState("users", {}, { page: "2" });
// lang/theme are re-injected by persistent-params — no need to repeat them
```

### Query Source of Truth

When a URL embeds both an outer query and a hash-internal query, only the inner one is parsed into `state.search`. The route must declare the key — under `queryParamsMode: "default"` an undeclared query key is dropped rather than stored.

```typescript
const router = createRouter(
  [
    { name: "home", path: "/" },
    { name: "users", path: "/users?page" },
  ],
  { defaultRoute: "home", queryParamsMode: "default" },
);

router.usePlugin(hashPluginFactory());

// Outer ?outer=1 is ignored — the hash owns the route's query.
router.matchUrl("https://example.com/?outer=1#/users?page=2");
// → { name: "users", params: {}, search: { page: 2 }, path: "/users?page=2" }

// If the hash has no query, the outer query is used as a fallback.
router.matchUrl("https://example.com/?page=3#/users");
// → { name: "users", params: {}, search: { page: 3 }, path: "/users?page=3" }
```

---

## See Also

- [@real-router/browser-plugin](./browser-plugin) — History API routing (clean URLs, requires server config)
- [Plugin Architecture](./plugin-architecture) — How plugins work in Real Router
- [Guards](./guards) — Navigation guards and `canDeactivate`
