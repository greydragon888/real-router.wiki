# @real-router/hash-plugin

## 1. Overview

- **Name**: Hash Plugin
- **Package**: `@real-router/hash-plugin`
- **Purpose**: Integrates Real Router with hash-based URL routing, synchronizing router state with the URL hash fragment and handling back/forward button navigation as well as external fragment changes (native anchors, address-bar edits, `location.hash = ...`).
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

| Option            | Type      | Default | Description                                                     |
| ----------------- | --------- | ------- | --------------------------------------------------------------- |
| `hashPrefix`      | `string`  | `""`    | Prefix after `#` (e.g., `"!"` for `#!/path`)                    |
| `base`            | `string`  | `""`    | Base path prepended before hash (e.g., `"/app"` → `/app#/path`) |
| `forceDeactivate` | `boolean` | `false` | If `true`, back/forward leave the current route even when `canDeactivate` returns `false`. Default `false` respects guards (#524/#1645) |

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

- Must not contain `/` — the slash is added automatically before the path. `hashPrefix: "/"` previously produced broken `#//path` URLs and silently failed `matchPath`.
- Must not contain `#` — it is the hash delimiter.
- Must not contain `?` — it conflicts with the query delimiter.
- Must not contain control characters.

```typescript
hashPluginFactory({ hashPrefix: "/" });   // throws: must not contain '/'
hashPluginFactory({ hashPrefix: "#" });   // throws: must not contain '#'
hashPluginFactory({ hashPrefix: "?" });   // throws: must not contain '?'
hashPluginFactory({ hashPrefix: "!\n" }); // throws: must not contain control characters
hashPluginFactory({ base: "../evil" });   // throws: must not contain '..' segments
```

## 4. Lifecycle Hooks

The plugin implements the following hooks:

| Hook                  | Implemented | Description                                    |
| --------------------- | ----------- | ---------------------------------------------- |
| `onStart`             | ✅          | Subscribes to browser `popstate` **and** `hashchange` events |
| `onStop`              | ✅          | Unsubscribes from `popstate` and `hashchange` events |
| `onTransitionStart`   | ❌          | Not used                                       |
| `onTransitionSuccess` | ✅          | Updates `history.state` and browser URL        |
| `onTransitionError`   | ❌          | Not used                                       |
| `onTransitionCancel`  | ❌          | Not used                                       |
| `teardown`            | ✅          | Cleans up listeners, removes router extensions |

### Hook Implementation Details

#### onStart

- Subscribes to browser `popstate` **and** `hashchange` events ([#759](https://github.com/greydragon888/real-router/issues/759)) — `hashchange` is what makes **external** fragment changes (a native `<a href="#/x">`, a manual address-bar hash edit, or `location.hash = "..."` from app code) sync the router. A hash-changing back/forward fires both events; the plugin dedups the pair so exactly one navigation runs (see [§8 Behavior](#8-behavior))
- Removes existing listeners if plugin is restarted

#### onTransitionSuccess

- Determines: `pushState` (new entry) or `replaceState` (replacement)
- `replaceState` is used when:
  - First navigation (`fromState` is absent)
  - `replace: true` option
  - `reload: true` option with equal states
- On back/forward (`popstate`), the `replaceState` is **skipped** when it would be a value-level no-op — the browser has already restored the identical `{name, params, path}` and URL, so re-writing them only fires a redundant same-document-navigation event (#1353). Redirect, path normalization, and corrupted/missing `history.state` still write. Shared with browser-plugin via `browser-env`
- URL is built as `base + "#" + hashPrefix + path` (only when the write actually happens)

#### teardown

- Removes event listeners
- Removes start interceptor
- Removes router extensions (`buildUrl`, `matchUrl`, `replaceHistoryState`) via `extendRouter` unsubscribe

## 5. Router Interaction

### Router Interface Extension

The plugin adds the following methods to the router instance via [`extendRouter()`](./extendRouter) and `declare module` augmentation:

| Method/Property       | Signature                                   | Purpose                                                                    |
| --------------------- | ------------------------------------------- | -------------------------------------------------------------------------- |
| `buildUrl`            | `(name: string, params?: Params, search?: SearchParams) => string` | Builds full URL with base and hash prefix. Query channel at position 3 (RFC-4 M2, #1548) |
| `matchUrl`            | `(url: string) => State \| undefined`       | Matches URL to router state                                                |
| `replaceHistoryState` | `(name: string, params?: Params, search?: SearchParams) => void`   | Replaces `history.state` without navigation. Query channel at position 3 (RFC-4 M2, #1548). Does **not** preserve the hash — the hash IS the route |

Both channels of the written record come from the same resolution that picks the target route, so a `forwardTo` chain's own defaults reach both halves — `history.state.params` AND `history.state.search` (#1574). **The URL written beside the record comes from that same resolved triple (#1585)**, so one `replaceHistoryState` call cannot leave the address bar describing a different state than `history.state` does. It could before: the URL was built from the arguments you passed, which go through the plain `buildPath` — no `forwardTo` resolution and no `forwardState` seam — so a route forwarding to another wrote the source name in the URL and the target in the record, and a query key injected by `persistent-params` reached the record but not the URL. ⚠ **Which half a hop's default reaches is decided by the SLOT it was written in, not by the target's declaration (#1548).** `defaultParams` is the path channel and `defaultSearch` the query channel; the router never moves a key between them. A hop's `defaultParams` naming a key the resolved target declares with `?` is refused with a `TypeError` naming both routes — put it in `defaultSearch`.

### router.start Override

The plugin overrides `router.start(path?)` via module augmentation to make path optional:

- If path is not specified, injects the current hash-extracted path via `browser.getLocation()`
- If path is provided, uses it directly (same as core behavior)

### Used Router Methods

| Method               | Purpose                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| `buildPath`          | Building path from route name                                                                    |
| `buildUrl`           | Building full hash URL (plugin's own method)                                                     |
| `navigate`           | Navigation triggered by popstate **or** hashchange event                                          |
| `navigateToNotFound` | Set not-found state on unmatched popstate/hashchange (when `allowNotFound: true`)                 |
| `getState`           | Getting current state (error recovery path, used to restore URL via `replaceState`)              |

> **Removed after [#483](https://github.com/greydragon888/real-router/issues/483):** the popstate handler no longer calls `navigateToDefault` as an implicit fallback when a URL does not match any route under `allowNotFound: false`. Instead, it emits a `ROUTE_NOT_FOUND` `$$error` and rolls the URL back to the current router state.

### Used Plugin API Methods (`getPluginApi(router)`)

| Method       | Purpose                             |
| ------------ | ----------------------------------- |
| `buildNavigationState` | Resolving the target route **and both channels** for `replaceHistoryState` (#1574) |
| `makeState`  | Creating full state object          |
| `matchPath`  | Matching path to route              |

## 5a. Additional Exports

### Type Guard Functions

| Function  | Signature                            | Description                                       |
| --------- | ------------------------------------ | ------------------------------------------------- |
| `isState` | `(value: unknown) => value is State` | Returns `true` if value is a valid router `State` |

```typescript
import { isState } from "@real-router/hash-plugin";

if (isState(history.state)) {
  console.log("Valid router state in history:", history.state.name);
}
```

## 6. Side Effects

### Browser APIs

- **History API**: `pushState`, `replaceState`, `history.state`
- **Location**: `location.hash`, `location.search`, `location.origin`
- **Events**: `addEventListener/removeEventListener` for `popstate` **and** `hashchange` ([#759](https://github.com/greydragon888/real-router/issues/759))

### Console

- **Warnings**: URL parsing errors
- **Errors**: Critical errors in popstate handler

### SSR Compatibility

The plugin is SSR-safe:

- Automatically detects absence of `window`/`history`
- In non-browser environment returns fallback implementation with no-op methods
- Warns once on first method call in SSR

## 7. Integration with Other Plugins

| Plugin                                  | Interaction                             |
| --------------------------------------- | --------------------------------------- |
| `@real-router/logger-plugin`            | Works correctly, logs transitions       |
| `@real-router/persistent-params-plugin` | Preserves persistent params in URL      |
| Custom plugins                          | All hooks execute in registration order |

### Execution Order

Plugins execute in registration order. If hash plugin is registered last:

1. Other plugins process `onTransitionSuccess`
2. Hash plugin updates URL with changes from other plugins

## 8. Behavior

### Main Scenarios

- **URL Building**: `buildUrl` builds `base + "#" + hashPrefix + path`
- **URL Matching**: `matchUrl` parses URL hash, strips prefix, matches against route tree
- **Browser History**: `pushState` for new transitions, `replaceState` for replacement
- **Popstate**: Handling back/forward buttons with full lifecycle transition
- **Hashchange** ([#759](https://github.com/greydragon888/real-router/issues/759)): Handling **external** fragment changes — native `<a href="#/x">`, manual address-bar hash edits, and `location.hash = "..."` from app/third-party code — which fire `hashchange` **only** (never `popstate`; the plugin's own `pushState`/`replaceState` writes never fire `hashchange` either)

### Edge Cases

- **Concurrent transitions**: Deferred popstate/hashchange handling during active transition
- **popstate + hashchange dedup** ([#759](https://github.com/greydragon888/real-router/issues/759)): A hash-changing back/forward fires **both** events in one browser task — with a microtask checkpoint between the two listeners. The plugin dedups the pair (order-independent, **macrotask-scoped**: a microtask-scoped reset fired on that checkpoint mid-pair and double-navigated → a phantom `SAME_STATES` on every hash back/forward, [#1228](https://github.com/greydragon888/real-router/issues/1228)) so exactly one navigation runs — never a double-navigate. An external fragment change fires `hashchange` alone and is always handled.
- **CANNOT_DEACTIVATE**: Browser state restoration on navigation cancellation
- **Missing state / unmatched URL**: When `allowNotFound: true` — calls `navigateToNotFound(browser.getLocation())` to preserve the URL. When `allowNotFound: false` — emits `$$error` with `ROUTE_NOT_FOUND` (observable via `onTransitionError`) and rolls the URL back to the last-known router state. Router state is unchanged. `defaultRoute` is **not** consulted as an implicit fallback — see [RouterOptions#allowNotFound](./RouterOptions#allowNotFound) for the userland migration snippet.
- **Scheme-agnostic URL parsing**: `safeParseUrl` accepts any URL scheme — `http(s)://`, `file://`, `data:`, `tauri://`, `app://` — by extracting pathname/search/hash without validating the scheme. This supports Electron, Tauri, and other webviews that ship non-HTTP origins (see [#496](https://github.com/greydragon888/real-router/issues/496)). Route matching still rejects URLs whose hash does not start with the configured prefix.
- **Error recovery**: Synchronizing browser state with router state on critical errors
- **Empty hash**: Treated as `"/"` (root path)
- **Query collision** (outer `?` + inner hash `?`): The inner hash query is the source of truth. For `https://example.com/?outer=1#/users?page=2`, `matchUrl` returns a state with `params.page === 2` and ignores `outer`. The outer `?...` is only used as a fallback when the hash has no query of its own.

### Guarantees

- **Race protection**: Popstate events are deferred during active transitions
- **URL encoding**: Special characters are correctly encoded in URL
- **Cleanup**: All listeners are correctly removed on stop/teardown
- **Security**: URL protocol validation, prototype pollution protection
- **Leading-slash invariant**: Any path extracted from a `buildUrl` output always starts with `/`. Enforced by `safeHashPrefixRule` rejecting prefixes that contain `/`.
- **Query source of truth**: The hash-internal query always wins over the outer URL search.

## 9. Limitations and Known Issues

- **No hash fragment preservation**: The hash IS the route — there is no separate hash fragment concept. `replaceHistoryState` explicitly drops any pre-existing hash when rewriting the URL.
- **URL Fragments via `<Link hash>` / `opts.hash` not supported (#532)**: `browser-plugin` and `navigation-plugin` ship first-class URL-fragment support via tri-state `router.navigate(name, params, search, { hash })` and a `state.context.url` namespace. Hash-plugin uses `#` as the route delimiter, so URL fragments are structurally incompatible. The `{ hash }` option is accepted for typing parity (TS interface merge) but ignored at runtime, with a one-time `console.warn`. `state.context.url` is `undefined`. Hash-aware sources / `<Link hash>` active state always return `false` under hash-plugin. Mutually exclusive with the other URL plugins. See [Hash](Hash) for the supported alternative.
- **Restricted `hashPrefix` character set**: `/`, `#`, `?`, and control characters are rejected at factory time to prevent malformed URLs and silent `matchPath` failures.
- **Outer URL query is secondary**: When a URL contains both an outer query (`?a=1` before `#`) and a hash-internal query (`?b=2` inside the hash path), only the inner query is parsed into `state.params`. The outer query is used exclusively as a fallback when the hash has no query of its own.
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
// → { name: "users.view", params: { id: "456" }, ... }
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

// Plugin order matters!
router.usePlugin(loggerPluginFactory());
router.usePlugin(persistentParamsPluginFactory(["lang", "theme"]));
router.usePlugin(
  hashPluginFactory({
    hashPrefix: "!",
    forceDeactivate: false,
  }),
);

await router.start();

// URL will be: #!/users?lang=en&theme=dark&page=1
// Query values ride the third argument — `page` is declared with `?` on the
// route, `lang`/`theme` are persistent keys. Passing them in the second
// (path) bag still works but logs a channel warning (#1572).
await router.navigate("users", {}, { page: "1", lang: "en", theme: "dark" });

// Replace history without navigation
router.replaceHistoryState("users", {}, { page: "2" });
// lang/theme are re-injected by persistent-params — no need to repeat them
```

### Query Source of Truth

When a URL embeds both an outer query and a hash-internal query, only the inner one is parsed into `state.params`.

```typescript
const router = createRouter(
  [
    { name: "home", path: "/" },
    { name: "users", path: "/users" },
  ],
  { defaultRoute: "home", queryParamsMode: "default" },
);

router.usePlugin(hashPluginFactory());

// Outer ?outer=1 is ignored — the hash owns the route's query.
router.matchUrl("https://example.com/?outer=1#/users?page=2");
// → { name: "users", params: { page: 2 }, path: "/users" }

// If the hash has no query, the outer query is used as a fallback.
router.matchUrl("https://example.com/?page=3#/users");
// → { name: "users", params: { page: 3 }, path: "/users" }
```

---

## See Also

- [@real-router/browser-plugin](./browser-plugin) — History API routing (clean URLs, requires server config)
- [Plugin Architecture](./plugin-architecture) — How plugins work in Real Router
- [Guards](./guards) — Navigation guards and `canDeactivate`
