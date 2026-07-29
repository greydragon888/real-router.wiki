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

| Option            | Type      | Default | Description                                                                  |
| ----------------- | --------- | ------- | ---------------------------------------------------------------------------- |
| `base`            | `string`  | `""`    | Base path for all routes (e.g., `"/app"`)                                    |
| `forceDeactivate` | `boolean` | `true`  | Force deactivation of current route even if `canDeactivate` returned `false` |

> **Looking for hash-based routing?** Use [`@real-router/hash-plugin`](./hash-plugin) instead.

### Configuration Examples

```typescript
// Minimal configuration
browserPluginFactory();

// With base path
browserPluginFactory({ base: "/app" });
// URL: example.com/app/users

// Disable force deactivation (respect canDeactivate guards on back/forward)
browserPluginFactory({ forceDeactivate: false });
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
browserPluginFactory({ base: "../evil" });   // throws: must not contain '..' segments
browserPluginFactory({ base: "/app\nX" });   // throws: must not contain control characters
```

## 4. Lifecycle Hooks

The plugin implements the following hooks:

| Hook                  | Implemented | Description                                    |
| --------------------- | ----------- | ---------------------------------------------- |
| `onStart`             | ✅          | Subscribes to browser `popstate` events        |
| `onStop`              | ✅          | Unsubscribes from `popstate` events            |
| `onTransitionStart`   | ❌          | Not used                                       |
| `onTransitionSuccess` | ✅          | Updates `history.state` and browser URL        |
| `onTransitionError`   | ❌          | Not used                                       |
| `onTransitionCancel`  | ❌          | Not used                                       |
| `teardown`            | ✅          | Cleans up listeners, removes router extensions |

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
- On back/forward (`popstate`), the `replaceState` is **skipped** when it would be a value-level no-op — the browser has already restored the identical `{name, params, path}` and URL, so re-writing them only fires a redundant same-document-navigation event (#1353). Redirect, path normalization, and corrupted/missing `history.state` still write

#### teardown

- Removes event listeners
- Removes start interceptor
- Removes router extensions (`buildUrl`, `matchUrl`, `replaceHistoryState`) via `extendRouter` unsubscribe
- Releases `"browser"` context namespace claim

## 5. Router Interaction

### Router Interface Extension

The plugin adds the following methods to the router instance via [`extendRouter()`](./extendRouter) and `declare module` augmentation:

| Method/Property       | Signature                                                                          | Purpose                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `buildUrl`            | `(name: string, params?: Params, search?: SearchParams, options?: { hash?: string }) => string`           | Builds full URL with base path. Query channel at position 3 (RFC-4 M2, #1548); options shift to 4. Optional `hash` (decoded) is encoded and appended (#532).            |
| `matchUrl`            | `(url: string) => State \| undefined`                                              | Matches URL to router state                                                                          |
| `replaceHistoryState` | `(name: string, params?: Params, search?: SearchParams, options?: { hash?: string }) => void`             | Replaces `history.state` without navigation. Query channel at position 3 (RFC-4 M2, #1548); options shift to 4. Tri-state `hash`: `undefined` preserves, `""` clears, value sets. (#532) |

Both channels of the written record come from the same resolution that picks the target route, so a `forwardTo` chain's own defaults reach both halves — `history.state.params` AND `history.state.search` (#1574). **The URL written beside the record comes from that same resolved triple (#1585)**, so one `replaceHistoryState` call cannot leave the address bar describing a different state than `history.state` does. It could before: the URL was built from the arguments you passed, which go through the plain `buildPath` — no `forwardTo` resolution and no `forwardState` seam — so a route forwarding to another wrote the source name in the URL and the target in the record, and a query key injected by `persistent-params` reached the record but not the URL. A record written for a forwarding route therefore restores on Back with its query intact. ⚠ **Which half a hop's default reaches is decided by the SLOT it was written in, not by the target's declaration (#1548).** `defaultParams` is the path channel and `defaultSearch` the query channel; the router never moves a key between them. A hop's `defaultParams` naming a key the resolved target declares with `?` is refused with a `TypeError` naming both routes — put it in `defaultSearch`.

### router.start override

The plugin makes `path` in `router.start(path?)` optional through two independent mechanisms:

- **Runtime**: a start interceptor (`api.addInterceptor("start", ...)`) injects `browser.getLocation()` when `path` is omitted and passes it through unchanged otherwise.
- **Compile-time**: `declare module "@real-router/core"` in `index.ts` adds a `start(path?: string)` overload so TypeScript accepts the no-arg call.

The two halves are independent — the interceptor provides the runtime value, the declaration merge only updates the signature.

### Used Router Methods

| Method               | Purpose                                                                    |
| -------------------- | -------------------------------------------------------------------------- |
| `buildPath`          | Building path from route name                                              |
| `navigate`           | Navigation triggered by popstate event                                     |
| `navigateToNotFound` | Set not-found state on unmatched popstate (only when `allowNotFound: true`) |
| `getState`           | Getting current state (error recovery path)                                |

### Used Plugin API Methods (`getPluginApi(router)`)

| Method       | Purpose                             |
| ------------ | ----------------------------------- |
| `buildNavigationState` | Resolving the target route **and both channels** for `replaceHistoryState` (#1574) |
| `makeState`  | Creating full state object          |
| `matchPath`  | Matching path to route              |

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

| Value       | Meaning                                                     |
| ----------- | ----------------------------------------------------------- |
| `"popstate"` | Navigation triggered by browser back/forward buttons       |
| `"navigate"` | Navigation triggered programmatically via `router.navigate()` |

`direction` (added in #541):

| Value       | Meaning                                                                      |
| ----------- | ---------------------------------------------------------------------------- |
| `"forward"` | Programmatic `router.navigate()` (or first start) — entering a new entry     |
| `"back"`    | Any popstate — browser back, forward, hash jump, or restored history entry   |

The Web Platform does not expose a true forward-vs-back distinction in `popstate` events, so `"back"` is the heuristic for any popstate. For most UI cases — slide-aware route transitions, animation choreography — that's the meaningful signal. Consumers needing finer detail (e.g. distinguishing browser-forward from hash-jump) can still attach their own popstate listener.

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
router.subscribe((state) => {
  if (state.context.browser?.source === "popstate") {
    console.log("User pressed back/forward");
  }
});
```

### Direction-Aware UI

Read `direction` synchronously inside any router subscriber to drive slide-aware animations or breadcrumb logic:

```typescript
router.subscribe((state) => {
  const dir = state.context.browser?.direction;
  document.documentElement.dataset.navDirection = dir ?? "forward";
});
```

Or inside a framework hook (`useRouteEnter` from any adapter):

```tsx
useRouteEnter(({ route }) => {
  const direction = route.context.browser?.direction;
  ref.current?.classList.add(
    direction === "back" ? "slide-from-left" : "slide-from-right",
  );
});
```

For a ready-made `data-nav-direction="forward" | "back"` attribute on `<html>`, see the `createDirectionTracker(router)` companion utility in `shared/dom-utils/`. It must be installed **before** `router.usePlugin(browserPluginFactory())` so its popstate listener registers first.

## 5b. State Context: `state.context.url` (#532)

In addition to `state.context.browser`, browser-plugin claims a second namespace `state.context.url` for URL fragment support. Both namespaces are populated on every successful transition.

```ts
interface UrlContext {
  /** Decoded URL fragment, no leading `#`. Empty string when URL has no fragment. */
  hash: string;
  /** True only on browser-driven hash-only navigation (popstate hashChange detection). */
  hashChanged: boolean;
}
```

Browser-plugin samples `location.hash` in `onTransitionSuccess` (popstate events do not carry the URL — the plugin reads `getDecodedHash(browser)` directly) and writes the frozen `UrlContext` via `urlClaim.write(toState, ctx)`.

Tri-state semantics for `opts.hash` in `router.navigate(name, params, search, { hash })` (options at slot 4 since RFC-4 M2, #1548):

- `undefined` (default) — preserve current hash
- `""` — clear the hash
- `"value"` — set the hash

Same widening on `router.buildUrl(name, params, search, { hash })` and `router.replaceHistoryState(name, params, search, { hash })` — the option sits at position 4 since the query channel took position 3 (RFC-4 M2, #1548). Tri-state replaces the legacy `shouldPreserveHash` heuristic — there is no longer any "hash dropped on cross-path navigation" case.

### Mutual Exclusivity

`browser-plugin` and `@real-router/navigation-plugin` both claim the `"url"` namespace — they cannot be installed on the same router. `@real-router/hash-plugin` is also mutually exclusive (it owns `#` as the route delimiter; see [hash-plugin](hash-plugin) for the documented limitation).

For the full surface (encoding, F5 priming, hash-aware sources, recovery paths) see [Hash](Hash).

## 5c. Additional Exports

### Type Guard Functions

| Function  | Signature                            | Description                                       |
| --------- | ------------------------------------ | ------------------------------------------------- |
| `isState` | `(value: unknown) => value is State` | Returns `true` if value is a valid router `State` |

```typescript
import { isState } from "@real-router/browser-plugin";

if (isState(history.state)) {
  console.log("Valid router state in history:", history.state.name);
}
```

## 6. Side Effects

### Browser APIs

- **History API**: `pushState`, `replaceState`, `history.state`
- **Location**: `location.pathname`, `location.hash`, `location.search`, `location.origin`
- **Events**: `addEventListener/removeEventListener` for `popstate`

### Console

- **Warnings**: URL parsing errors
- **Errors**: Critical errors in `popstate` handler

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

Plugins execute in registration order. If browser plugin is registered last:

1. Other plugins process `onTransitionSuccess`
2. Browser plugin updates URL with changes from other plugins

## 8. Behavior

### Main Scenarios

- **URL Building**: `buildUrl` correctly adds `base` path
- **URL Matching**: `matchUrl` parses URL via URL API, supports IPv6, Unicode
- **Browser History**: `pushState` for new transitions, `replaceState` for replacement
- **Popstate**: Handling back/forward buttons with full lifecycle transition

### Edge Cases

- **Concurrent transitions**: Deferred popstate handling during active transition
- **CANNOT_DEACTIVATE**: Browser state restoration on navigation cancellation
- **Missing state / unmatched URL**: When `allowNotFound: true` — calls `navigateToNotFound(browser.getLocation())` to preserve the URL. When `allowNotFound: false` — emits `$$error` with `ROUTE_NOT_FOUND` (observable via the `onTransitionError` plugin hook) and rolls the URL back to the last-known router state. Router state is unchanged. `defaultRoute` is **not** consulted as an implicit fallback — see [RouterOptions#allowNotFound](./RouterOptions#allowNotFound) for the userland migration snippet.
- **Custom URL schemes**: `safeParseUrl` is scheme-agnostic (since [#496](https://github.com/greydragon888/real-router/pull/496)) — it extracts the path segment from any URL regardless of scheme (`http(s)://`, `tauri://`, `app://`, `file://`, etc.). Security does **not** come from a protocol allow-list — unsafe inputs like `javascript:alert(1)` simply do not match any defined route and `matchUrl` returns `undefined`. If your app defines catch-all routes (e.g. `:path*`), validate inputs at the application layer.
- **Error recovery**: Synchronizing browser state with router state on critical errors

### Guarantees

- **Race protection**: Popstate events are deferred during active transitions
- **URL encoding**: Special characters are correctly encoded in URL
- **Cleanup**: All listeners are correctly removed on stop/teardown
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
// → { name: "users.view", params: { id: "456" }, ... }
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

// Plugin order matters!
router.usePlugin(loggerPluginFactory());
router.usePlugin(persistentParamsPluginFactory(["lang", "theme"]));
router.usePlugin(
  browserPluginFactory({
    base: "/app",
    forceDeactivate: false,
  }),
);

await router.start();

// URL will be: /app/users?lang=en&theme=dark&page=1
// Query values ride the third argument — `page` is declared with `?` on the
// route, `lang`/`theme` are persistent keys. Passing them in the second
// (path) bag still works but logs a channel warning (#1572).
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

---

## 11. Migration from router5

> Comparison of router5's browser plugin → Real-Router's browser-plugin + hash-plugin.

### Version Comparison

|                       | router5                                 | Real-Router                              |
| --------------------- | --------------------------------------- | ---------------------------------------- |
| **Factory signature** | `browserPluginFactory(opts?, browser?)` | `browserPluginFactory(opts?, browser?)`  |
| **Options type**      | `BrowserPluginOptions` (flat interface) | `BrowserPluginOptions` (flat, 2 options) |
| **Export**            | `export default`                        | `export { browserPluginFactory }`        |
| **Hash routing**      | `useHash: true` option                  | Separate `@real-router/hash-plugin`      |

### 1. Breaking Changes

#### Severity Levels:

- CRITICAL — Plugin will definitely break
- HIGH — Plugin will likely break
- MEDIUM — Plugin may break in some cases
- LOW — Backward compatible, but needs attention

#### Changes Table

| Severity | What Changed      | Was                                   | Now                                 | Impact                                                     |
| -------- | ----------------- | ------------------------------------- | ----------------------------------- | ---------------------------------------------------------- |
| CRITICAL | Export method     | `export default browserPluginFactory` | `export { browserPluginFactory }`   | Import will break                                          |
| CRITICAL | Hash mode removed | `useHash: true` option                | Separate `@real-router/hash-plugin` | Hash routing users must switch packages                    |
| HIGH     | Invalid options   | Warning + silent fallback             | Throws `Error`                      | Unknown/invalid options now throw instead of being ignored |
| MEDIUM   | `base` type       | `string \| null`                      | `string`                            | `base: null` will cause type error                         |
| LOW      | `matchUrl` return | `State \| null`                       | `State \| undefined`                | `=== null` checks won't work                               |

#### Removed Options

| Option         | Migration                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| `useHash`      | Switch to `@real-router/hash-plugin`: `import { hashPluginFactory } from "@real-router/hash-plugin"` |
| `hashPrefix`   | Moved to `@real-router/hash-plugin`: `hashPluginFactory({ hashPrefix: "!" })`                        |
| `preserveHash` | Removed — hash fragment preservation is now always-on (when navigating to the same path)             |

#### Examples

```typescript
// ❌ Code that will break (import)
import browserPluginFactory from "@real-router/browser-plugin";

// ✅ Code after migration
import { browserPluginFactory } from "@real-router/browser-plugin";
```

```typescript
// ❌ Hash mode — removed from browser-plugin
browserPluginFactory({ useHash: true, hashPrefix: "!" });

// ✅ Switch to hash-plugin
import { hashPluginFactory } from "@real-router/hash-plugin";
router.usePlugin(hashPluginFactory({ hashPrefix: "!" }));
```

```typescript
// ❌ Code that will break (base: null)
browserPluginFactory({ base: null });

// ✅ Code after migration
browserPluginFactory({ base: "" });
// or simply omit the option (default is "")
```

```typescript
// ❌ preserveHash option — removed
browserPluginFactory({ preserveHash: true });

// ✅ No action needed — hash preservation is always-on
browserPluginFactory();
```

```typescript
// ❌ Code that may not work
const state = router.matchUrl(url);
if (state === null) {
  /* handle */
}

// ✅ Code after migration
const state = router.matchUrl(url);
if (!state) {
  /* handle */
}
```

### 2. Implementation Changes

#### Type Changes

- **BrowserPluginOptions**: Simplified to flat interface `{ forceDeactivate?: boolean; base?: string }`
- **Browser interface**: exposes `pushState`, `replaceState`, `addPopstateListener`, `addHashChangeListener`, `getLocation`, `getHash`, and an optional `getState`. `getState` reads `history.state` so `onTransitionSuccess` can skip a redundant popstate `replaceState` when the browser already restored the identical entry (#1353). It is optional — a custom `Browser` may omit it, in which case the write is always performed
- **HistoryState payload**: `{ name, params, path }` subset of `State` (no `transition`/`context` persisted across reloads)

#### Lifecycle Hook Changes

| Hook                  | Change                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------- |
| `onStart`             | Popstate subscription via shared `browser-env` helpers                                 |
| `onStop`              | Now sets `removePopStateListener = undefined` after call                               |
| `onTransitionSuccess` | Hash preservation always-on; checks `fromState.path === toState.path`                  |
| `onPopState`          | Completely rewritten: added race condition protection, deferred events, error recovery |
| `teardown`            | Removes added methods from router via `extendRouter` unsubscribe                       |

#### New Features

- **Race condition protection**: Popstate events are deferred during active transitions
- **Deferred events**: Only last popstate event is processed (intermediate ones skipped)
- **Error recovery**: On critical errors browser state is synchronized with router
- **Options validation**: Runtime type validation — throws `Error` on type mismatch
- **Base path normalization**: Auto-adding `/` at start and removing `/` at end
- **Scheme-agnostic URL parsing**: `safeParseUrl` handles any scheme — `http(s)://`, `tauri://`, `app://`, `file://`, etc. — routing decisions are made by path match, not by protocol allow-list (see [#496](https://github.com/greydragon888/real-router/pull/496))
- **SSR fallback browser**: Improved SSR support with fallback implementation and warnings

#### Fixed Bugs

- **Browser history desync**: Fixed desynchronization on rapid back/forward clicking
- **URL parsing**: Replaced regex parsing with URL API for correct handling of IPv6, Unicode and edge cases
- **Memory leaks**: Correct listener removal on repeated start/stop
- **Concurrent transitions**: Protection from simultaneous transitions

### 3. Dependency Changes

| Dependency          | Was             | Now                          |
| ------------------- | --------------- | ---------------------------- |
| `@real-router/core` | peer dependency | `workspace:^`                |
| `browser-env`       | absent          | `workspace:^` (new, private) |
| `type-guards`       | absent          | `workspace:^` (new, private) |

### 4. Migration Guide

#### Checklist

- [ ] Update import: `import { browserPluginFactory } from "@real-router/browser-plugin"`
- [ ] If using `useHash: true`: switch to `@real-router/hash-plugin`
- [ ] Remove `preserveHash` option (behavior is now always-on)
- [ ] Remove `hashPrefix` option (moved to hash-plugin)
- [ ] Replace `base: null` with `base: ""`
- [ ] Replace `=== null` checks with `!state` for `matchUrl`
- [ ] Check SSR code for new warnings

#### Step-by-Step Migration

1. **Update import**

   ```typescript
   // Was
   import browserPluginFactory from "@real-router/browser-plugin";

   // Now
   import { browserPluginFactory } from "@real-router/browser-plugin";
   ```

2. **Migrate hash routing to hash-plugin**

   ```typescript
   // Was
   import browserPluginFactory from "@real-router/browser-plugin";
   router.usePlugin(browserPluginFactory({ useHash: true, hashPrefix: "!" }));

   // Now
   import { hashPluginFactory } from "@real-router/hash-plugin";
   router.usePlugin(hashPluginFactory({ hashPrefix: "!" }));
   ```

3. **Simplify options**

   ```typescript
   // Was
   browserPluginFactory({
     base: null,
     preserveHash: true,
   });

   // Now
   browserPluginFactory({
     base: "",
     // preserveHash removed — always-on
   });
   ```

4. **Update matchUrl checks**

   ```typescript
   // Was
   const state = router.matchUrl(url);
   if (state === null) { ... }

   // Now
   const state = router.matchUrl(url);
   if (!state) { ... }
   ```

5. **Check SSR code**
   - New fallback browser outputs warnings to console
   - This is expected behavior, but may require log suppression

### 5. Summary

| Category         | Status                                  |
| ---------------- | --------------------------------------- |
| Breaking Changes | CRITICAL (import, hash removal)         |
| Removed options  | `useHash`, `hashPrefix`, `preserveHash` |
| New options      | None                                    |
| Hook changes     | Significant                             |
| Security         | URL protocol validation                 |
| SSR              | Improved fallback                       |
| Type safety      | Flat interface (2 options)              |

> **Maximum severity**: CRITICAL — Import change and hash mode removal
