# RouterOptions

## Overview

The `Options` interface defines configuration options for the router. These options control default behavior, URL handling, query parameter parsing, logging, and other router-wide settings.

## Type Definition

```typescript
interface Options {
  defaultRoute: string | DefaultRouteCallback;
  defaultParams: Params | DefaultParamsCallback;
  defaultSearch: SearchParams | DefaultSearchCallback;
  trailingSlash: "strict" | "never" | "always" | "preserve";
  caseSensitive: boolean;
  urlParamsEncoding: "default" | "uri" | "uriComponent" | "none";
  queryParamsMode: QueryParamsMode;
  queryParams?: QueryParamsOptions;
  allowNotFound: boolean;
  rewritePathOnMatch: boolean;
  logger?: Partial<LoggerConfig>;
  limits?: Partial<LimitsConfig>;
}

type DefaultRouteCallback<Dependencies = object> = (
  getDependency: <K extends keyof Dependencies>(name: K) => Dependencies[K],
) => string;

type DefaultParamsCallback<Dependencies = object> = (
  getDependency: <K extends keyof Dependencies>(name: K) => Dependencies[K],
) => Params;
```

## Properties

### defaultRoute

| Property | Type | Default | Description |
| -------------- | -------------------------------- | ------- | --------------------------------------------------------------------- |
| `defaultRoute` | `string \| DefaultRouteCallback` | `""` | Target of an explicit `router.navigateToDefault()` call |

Accepts either a static string or a callback function that dynamically computes the route name using router dependencies.

```typescript
// Static value
const router = createRouter(routes, {
  defaultRoute: "home",
});

// `navigateToDefault()` navigates to "home".
await router.start("/some/path");
await router.navigateToDefault();
```

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

// Dynamic callback — resolved at point of use (start, navigateToDefault)
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: (getDependency) => {
    const role = getDependency("userRole");
    return role === "admin" ? "admin.dashboard": "home";
  },
});

getDependenciesApi(router).set("userRole", "admin");
await router.start(""); // navigates to "admin.dashboard"
```

> **Note:** `start()` does NOT consult `defaultRoute` — measured, it calls the option zero times, for an empty path, an unmatched path and `/` alike. An unmatched start raises `ROUTE_NOT_FOUND`, or commits `UNKNOWN_ROUTE` under `allowNotFound: true`. `navigateToDefault()` is the only reader.
>
> Callbacks are never cached — they are re-evaluated on every `navigateToDefault()` call. `getOptions().defaultRoute` returns the function reference, not the resolved value. A callback returning a non-string other than a thenable is refused: `navigateToDefault()` rejects with `ROUTE_NOT_FOUND` and the message `[router.navigateToDefault] defaultRoute resolved to {type}, which cannot name a route`, without ever reading the value as a route name.
>
> A callback answers synchronously — this one, `defaultParams` and `defaultSearch` alike. One that returns a thenable (an `async` callback) is refused: `navigateToDefault()` rejects with `TypeError: [router.navigateToDefault] Async option callbacks are not supported: {option} returned a thenable. …`, which has no `code`, and the options after it are not resolved. The promise is consumed.

### defaultParams

| Property | Type | Default | Description |
| --------------- | --------------------------------- | ------- | ---------------------------------------- |
| `defaultParams` | `Params \| DefaultParamsCallback` | `{}` | Default parameters for the default route |

Accepts either a static `Params` object or a callback function that dynamically computes the parameters using router dependencies.

```typescript
// Static value
const router = createRouter(routes, {
  defaultRoute: "users.view",
  defaultParams: { id: "1" },
});
```

```typescript
// Dynamic callback
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: "users.view",
  defaultParams: (getDependency) => ({
    id: getDependency("currentUserId"),
  }),
});

getDependenciesApi(router).set("currentUserId", "42");
await router.navigateToDefault(); // navigates to "users.view" with { id: "42" }
```

> **Path channel only.** `defaultParams` fills path slots and carries arbitrary
> app-level data. Query defaults belong in [`defaultSearch`](#defaultsearch) —
> see the note there for why the distinction is load-bearing rather than
> cosmetic.

### defaultSearch

| Property | Type | Default | Description |
| --------------- | --------------------------------------- | ------- | ------------------------------------------ |
| `defaultSearch` | `SearchParams \| DefaultSearchCallback` | `{}` | Default query params for the default route |

The query-channel twin of `defaultParams`, and the
router-level counterpart of a route's own `defaultSearch`. Passed to
`navigateToDefault()` in the query slot, so it lands in `state.search` and is
printed into the URL as any `search` value is — see
[`queryParamsMode`](#queryparamsmode).

```typescript
const router = createRouter(routes, {
  defaultRoute: "users.list",
  defaultSearch: { tab: "active", sort: "name" },
});

await router.navigateToDefault(); // → /users/list?tab=active&sort=name
```

Like `defaultRoute` and `defaultParams`, it also accepts a callback — the
default route can itself be chosen dynamically, so its query defaults have to be
able to follow. Callbacks are never cached; they are re-evaluated on every
`navigateToDefault()`, and `getDependency` is typed against the router's own
dependency map:

```typescript
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: "users.list",
  defaultSearch: (getDependency) => ({
    tab: getDependency("preferredTab"),
  }),
});
```

> **Why not just put query defaults in `defaultParams`?** Because the router
> never moves a key between the two channels — the slot you write IS the
> channel. A query-declared name written in `defaultParams` is a mis-channelled
> value, and it is refused rather than re-routed: on a ROUTE's config the refusal
> comes at registration (`createRouter` / `add` / `replace` / `update` /
> `setRootPath`), naming the route, the key and the slot to move it to. The
> router OPTION is checked later — `defaultRoute` and both default slots may be
> dependency-resolved callbacks, and the route they name need not exist yet — so
> there the same mistake surfaces as a `TypeError` on the first
> `navigateToDefault()`. `defaultSearch` says which channel you meant, and it
> also works for a key the route does not declare with `?` (which
> `queryParamsMode: "loose"` still prints).

### trailingSlash

| Property | Type | Default | Description |
| --------------- | ----------------------------------------------- | ------------ | -------------------------------------- |
| `trailingSlash` | `"strict" \| "never" \| "always" \| "preserve"` | `"preserve"` | How to handle trailing slashes in URLs |

| Value | Behavior |
| ------------ | ----------------------------------- |
| `"strict"` | Both directions honour the route's own form: `buildPath()` prints the trailing slash the route declares — and only that — and matching demands exactly it |
| `"never"` | Always remove trailing slash |
| `"always"` | Always add trailing slash |
| `"preserve"` | Keep the source path's trailing-slash choice |

```typescript
const router = createRouter(routes, {
  trailingSlash: "never",
});

// /users/ becomes /users
```

#### `"preserve"` + `rewritePathOnMatch: true`

When both are set (also the defaults), `matchPath()` rewrites the path via the matched route pattern — **but** the source path's trailing-slash choice is re-attached afterwards. Example:

```typescript
// defaults: trailingSlash: "preserve", rewritePathOnMatch: true
api.matchPath("/users/"); // state.path === "/users/" — trailing kept
api.matchPath("/users"); // state.path === "/users" — no trailing added
```

Rewrite semantics (forwardTo, encoders, `defaultParams` merge) still apply — only trailing-slash behaviour is respected. This preserves the contract promised by `"preserve"`.

### caseSensitive

| Property | Type | Default | Description |
| --------------- | --------- | ------- | ---------------------------------------------------- |
| `caseSensitive` | `boolean` | `true` | Whether route **path** matching is case-sensitive |

Default `true` (spec-correct — RFC 3986 §6.2.2.1 treats URL paths as case-sensitive). Set `false` to match a mixed-case URL against a lower-case route:

```typescript
const router = createRouter([{ name: "team", path: "/team" }], {
  caseSensitive: false,
});

// "/Team" and "/TEAM" now resolve to the "team" route.
// Only STATIC literal segments are compared case-insensitively —
// dynamic param VALUES keep their original case (/user/AbC → { id: "AbC" }).
```

> **Opt-in, off by default — and this diverges from some routers.** React Router, TanStack Router and vue-router all default to case-**insensitive**; real-router defaults to case-**sensitive** (matching Angular / Next.js) and makes insensitive an explicit opt-in. If you migrate expecting `/Team` to match `/team` out of the box, set `caseSensitive: false`.
>
> **Niche.** Case-insensitive client-side routing only genuinely helps where no server/edge layer can normalize the URL first — **hash routing** (the server never sees `#/Team`), **static-hosted / desktop / terminal SPAs** (SPA-fallback hosts, Electron/Tauri `file://`, Ink + `memory-plugin`), and **legacy internal-app migration** (old PascalCase URLs). For public SSR/edge apps, prefer a canonical-lowercase 301 redirect at the server (SEO / dedup) instead.

### urlParamsEncoding

| Property | Type | Default | Description |
| ------------------- | ------------------------------------------------ | ----------- | ---------------------------- |
| `urlParamsEncoding` | `"default" \| "uri" \| "uriComponent" \| "none"` | `"default"` | How to encode URL parameters |

| Value | Behavior |
| ---------------- | ----------------------------------------- |
| `"default"` | Standard encoding |
| `"uri"` | URI encoding (`encodeURI`) |
| `"uriComponent"` | Component encoding (`encodeURIComponent`) |
| `"none"` | No encoding |

### queryParamsMode

| Property | Type | Default | Description |
| ----------------- | ----------------- | --------- | ------------------------------ |
| `queryParamsMode` | `QueryParamsMode` | `"loose"` | How to handle query parameters |

```typescript
type QueryParamsMode = "default" | "strict" | "loose";
```

| Value | Undeclared key in the URL | Undeclared key in `state.search` | Undeclared key printed into `state.path` |
| ----------- | ------------------------- | -------------------------------- | ---------------------------------------- |
| `"default"` | accepted — the URL still matches | **dropped** | no |
| `"strict"` | rejected — the URL does not match | **dropped** | no |
| `"loose"` | accepted | kept | yes |

**One rule behind the table: a key the mode does not PRINT does not
enter `state.search` — from either direction.** So under `"default"` /
`"strict"` an undeclared key is not state either:

```typescript
// route: { name: "t", path: "/t" } — nothing declared with `?`
// queryParamsMode: "default"
const state = await router.navigate("t", {}, { foo: "1" });
state.search; // {} — `foo` is not printed, so it is not state either
state.path; // "/t"

// queryParamsMode: "loose"
state.search; // { foo: "1" }
state.path; // "/t?foo=1"
```

What `"default"` keeps over `"strict"` is the **match**: `/t?foo=1` still
resolves to `t` instead of failing. It simply does not turn `foo` into state.

The key is DROPPED, not moved — it does not fall back into `state.params`.

Under `"loose"` an undeclared key named like one of the route's path params is
printed like any other, and the slot keeps its own value: on a route `/u/:id`,
`start("/u/1?id=x")` commits `params` `{ id: "1" }` and `search` `{ id: "x" }`
at `path` `"/u/1?id=x"`. A navigation that changes only such a key re-enters
the route from the segment that declares the slot, so the guards of that
segment and of the segments below it run. A slot of the root path belongs to no
segment, so a change of a key named like it re-enters nothing.

The rule reads key NAMES, not values. A value the query format prints as no
key — an empty array in every `arrayFormat`, `null` under
`nullFormat: "hidden"` — and a key a route's `encodeParams` leaves out stay in
`state.search` with nothing in `state.path`:

```typescript
// route: { name: "p", path: "/p?tags" }
const state = await router.navigate("p", {}, { tags: [] });
state.search; // { tags: [] }
state.path; // "/p"
```

A reload of that URL does not bring such a key back — see
[Route](./Route#a-value-the-url-does-not-show-does-not-survive-a-reload).

**Side edge:** a `defaultSearch` entry for a key the route does not declare with
`?name` is dead config under `"default"` / `"strict"` — the default is dropped
along with the key. Install
[`@real-router/validation-plugin`](./validation-plugin) to get a one-time
warning for both cases through the router's `logger.warn` — `console.warn`
under the default logger; bare core drops silently.

### queryParams

| Property | Type | Default | Description |
| ------------- | -------------------- | ----------- | ------------------------------- |
| `queryParams` | `QueryParamsOptions` | `{ arrayFormat: "none", booleanFormat: "auto", nullFormat: "default", numberFormat: "auto" }` | Query parameter parsing options — each sub-option has its own default, so parsing is never a no-op |

```typescript
interface QueryParamsOptions {
  arrayFormat?: "none" | "brackets" | "index" | "comma";
  booleanFormat?: "none" | "auto" | "empty-true";
  nullFormat?: "default" | "hidden";
  numberFormat?: "none" | "auto";
}
```

**A value outside these unions throws at `createRouter()`.** TypeScript rejects a
literal typo at compile time, but a config assembled at runtime — read from JSON,
an env var, or a generator — is not checked, so the router refuses to be built:

```
TypeError: [router] Invalid "queryParams.numberFormat": "…" — expected "auto" | "none"
```

⚠ `null` counts as ABSENCE, not as a bad value — a config that spells an unset
format as `null` (which is what `JSON.parse` and YAML produce; they never produce
`undefined`) gets the default, exactly as omitting the key does.

The four strategies are resolved once, when the matcher is constructed, so the
error names the bad option at the line that supplied it. No later call can raise
it — `buildPath()`, `matchPath()` and `start()` are past the check, so a typo in
the config never surfaces as the failure of a URL somebody opens.
`cloneRouter()` cannot raise it either: a clone is built from
the formats its base already resolved, not from your `queryParams` object, so a
config that changes after `createRouter()` — through an accessor or a write —
changes the URLs of neither the base nor any clone. This covers ordinary typos and names that happen to belong to
`Object.prototype` (`"toString"`, `"constructor"`, `"valueOf"`) alike, so such a
name is refused rather than installing a native method as the parser. A
malformed URL is unaffected — an invalid percent sequence still resolves to
`UNKNOWN_ROUTE` rather than throwing.

#### arrayFormat

| Value | Example URL | Parsed Result |
| ------------ | ---------------- | ------------------- |
| `"none"` (default) | `?a=1&a=2` | `{ a: ["1", "2"] }` |
| `"brackets"` | `?a[]=1&a[]=2` | `{ a: ["1", "2"] }` |
| `"index"` | `?a[0]=1&a[1]=2` | `{ a: ["1", "2"] }` |
| `"comma"` | `?a=1,2` | `{ a: ["1", "2"] }` |

#### booleanFormat

| Value | Encoded (`build`) | Decoded (`parse`) |
| -------------- | ----------------------- | --------------------------------------------------------------------- |
| `"auto"` (default) | `true` → `?flag=true`, `false` → `?flag=false` | `?flag=true` → `{ flag: true }`, `?flag` → `{ flag: null }` |
| `"none"` | `true` → `?flag=true` | `?flag=true` → `{ flag: "true" }` (string), `?flag` → `{ flag: null }` |
| `"empty-true"` | `true` → `?flag`, `false` → `?flag=false` | `?flag` → `{ flag: true }`, `?flag=false` → `{ flag: false }` (boolean) |

#### nullFormat

| Value | Encoded (`build({ key: null })`) | Decoded (`parse("?key")`) |
| --------------- | -------------------------------- | ------------------------- |
| `"default"` (default) | `?key` (key-only) | `{ key: null }` (via `booleanFormat`) |
| `"hidden"` | (stripped — no segment) | — |

**`?flag` vs `?flag=` are distinct:** `?flag` parses to `null` (absent value), `?flag=` parses to `""` (explicit empty value). Three-state expressiveness.

#### numberFormat

| Value | Example URL | Parsed Result |
| -------- | ----------- | ---------------- |
| `"none"` | `?page=1` | `{ page: "1" }` |
| `"auto"` (default) | `?page=1` | `{ page: 1 }` |

Detects canonical decimal numbers — integers, decimals, and **negatives** (e.g., `42`, `12.5`, `-10`). Non-numeric strings are unaffected. Leading-zero values (`007`), exponent notation (`1e3`), unsafe integers, and negative zero (`-0`) are deliberately kept as strings to preserve their exact text and round-trip. No encoding change — numbers are serialized identically regardless of format, so a value keeps the same type whether it arrives from a URL or a programmatic `navigate()`.

```typescript
const router = createRouter(routes, {
  queryParams: { numberFormat: "auto" },
});

// /users?page=3&limit=20&offset=-5&sort=name
// → state.search: { page: 3, limit: 20, offset: -5, sort: "name" }
```

**Roundtrip gotcha:** `numberFormat: "auto"` means `{ id: "42" }` (string) round-trips as `{ id: 42 }` (number) after a navigate — type changes silently (the same applies to negatives: `"-5"` → `-5`). If you need strings to remain strings, set `numberFormat: "none"` or use `@real-router/search-schema-plugin` with explicit Zod types.

**Which values are coerced.** `"auto"` coerces a numeric-looking value **only when its text survives the round-trip** — that is, when printing the parsed number reproduces the original characters exactly. Anything else is kept as a string, so the URL you matched is the URL the router rebuilds:

| Value in the URL | Parsed as | Why |
| -------------------------------------------------- | --------- | ------------------------------------------------ |
| `?page=42`, `?page=-5`, `?page=2.5` | number | prints back identically |
| `?page=007` | string | leading zeros would be lost |
| `?page=2.0`, `?page=0.50` | string | trailing zeros would be lost |
| `?page=1e5` | string | exponent notation is never emitted by the router |
| `?page=-0` | string | `-0` prints as `0` |
| `?page=9007199254740993` | string | beyond `Number.MAX_SAFE_INTEGER` — precision loss |
| `?page=9007199254740993.5` | string | decimal precision loss |

#### Params Contract (`undefined`-strip)

`router.navigate()` and `router.buildPath()` strip `undefined` values from `params` and `search` before URL building and state storage. This is enforced at the core boundary (not by the query-string engine), so it applies regardless of `queryParams` configuration:

```typescript
router.navigate("search", {}, { q: "hello", page: undefined, sort: null, filter: "" });
// URL: /search?q=hello&sort&filter=
// state.search: { q: "hello", sort: null, filter: "" } // "page" absent
```

`null` and `""` are NOT stripped — they produce distinct URL segments. See [Params Contract](./navigate#params-contract) for the complete mapping of a value to the URL and the state.

### allowNotFound

| Property | Type | Default | Description |
| --------------- | --------- | ------- | --------------------------------------- |
| `allowNotFound` | `boolean` | `true` | Commit `UNKNOWN_ROUTE` for a URL no route matches |

```typescript
const router = createRouter(routes, {
  allowNotFound: true,
});

// A URL no route matches — at start() or on a popstate — commits
// "@@router/UNKNOWN_ROUTE" instead of failing with ROUTE_NOT_FOUND.
// navigate() to an unknown route NAME still rejects with ROUTE_NOT_FOUND.
```

When `true` (default), unmatched paths during `start()` and popstate events produce UNKNOWN_ROUTE state, committed as `navigateToNotFound()` commits it. The unmatched URL is preserved.

A URL whose route's `decodeParams` throws [`noMatch()`](./noMatch) is unmatched too, under either value, unless a catch-all route takes it. A URL that throws anything else while it is read — in `decodeParams`, `encodeParams`, `forwardTo` — is not: `start()` and a navigation to it fail with that error, under `true` as well.

When `false`, every entry point treats an unmatched URL as an error — consistently across `start()`, popstate (browser-plugin / hash-plugin), and Navigation API events (navigation-plugin):

- `router.start(path)` rejects its returned Promise with `ROUTE_NOT_FOUND`.
- Popstate events emit `$$error` (reaching the `onTransitionError` plugin hook) and take the browser back to the entry the traversal started from — or rewrite the entry it reached where the plugin cannot measure the way back. Router state is unchanged.
- Navigation API `navigate` events that stay in the document emit `$$error` the same way, take the browser back the same way and reject `event.intercept()`. Router state is unchanged.
- A `navigate` event that would load a new document — a link, redirect or GET form to a URL no route matches — is not an entry point at all: under either value the browser loads the page.

`defaultRoute` is **not** consulted as a fallback in strict mode — it is only the target of an explicit `router.navigateToDefault()` call. If you want strict-mode unmatched URLs to redirect to the default, wire it up in userland:

```ts
import { RouterError } from "@real-router/core";

router.usePlugin(() => ({
  onTransitionError(_toState, _fromState, err) {
    if (err instanceof RouterError && err.code === "ROUTE_NOT_FOUND") {
      // deferred: a navigation started inside a router event throws REENTRANT_NAVIGATION
      queueMicrotask(() => {
        void router.navigateToDefault({ replace: true }).catch(() => {});
      });
    }
  },
}));
```

### rewritePathOnMatch

| Property | Type | Default | Description |
| -------------------- | --------- | ------- | -------------------------------- |
| `rewritePathOnMatch` | `boolean` | `true` | Rewrite `state.path` on successful match to the canonical form built from the matched route's pattern |

When `true` (the default), `matchPath()` returns `state.path` rebuilt via `buildPath()` — applying `forwardTo` aliases, encoders, `defaultParams` merging, and trailing-slash normalization per `trailingSlash`. When `false`, `state.path` is the original URL verbatim.

The option decides only which path the state carries. Under either value a match prints the state it makes, through the route's `encodeParams`, and a state that does not print refuses the URL: `matchPath()` throws, and `start()` and a navigation to the URL fail with the error. See [matchPath — Path Normalization](./matchPath#path-normalization).

See [`trailingSlash: "preserve"`](#trailingslash) for how these two options interact (the source path's trailing-slash choice wins).

### logger

| Property | Type | Default | Description |
| -------- | ----------------------- | ----------- | -------------------------------------------- |
| `logger` | `Partial<LoggerConfig>` | `undefined` | Logger configuration for centralized logging |

> **Note — the logger belongs to the router.** `options.logger` configures **this instance only**: two routers built with different `level` / `callback` each log through their own, and creating a second one does not disturb the first. A clone inherits the base's resolved config and can override it per call, which is what makes a per-request `traceId` possible in SSR (see [clone](./clone)). The `options` object you pass is **not** mutated (the `logger` key is read, not deleted).

```typescript
interface LoggerConfig {
  level: "all" | "warn-error" | "error-only" | "none";
  callback?: (
    level: "log" | "warn" | "error",
    context: string,
    message: string,
    ...args: unknown[]
) => unknown;
  callbackIgnoresLevel?: boolean;
}
```

> **Note — `callback` may be `async`.** Nothing waits for it. A rejection of the promise it returns goes to `console.error` as `[router] Error in async callback:`, as a synchronous throw goes there as `[router] Error in callback:`, so neither escapes as an `unhandledRejection`.

> **Note — `context` names the call, so you can filter on it.** Every log the router itself emits opens with either `router`, where several calls reach one message, or `router.<call>` for one of them — `"router.start"`, `"router.usePlugin"`, `"router.replace"`. The console rendering is `[context] message`, and `callback` receives that same string verbatim as its second argument, so `if (context === "router.start")` is a usable filter. Navigation's own messages — an unexpected rejection, a navigation cancelled by a newer one — come under bare `router`, because several navigating calls reach each of them. The set is **not** closed: a plugin logging through the router picks its own context.

> **Note — the callback cannot navigate the router that logs.** The router logs from the middle of its own operations, so `navigate()` / `navigateToDefault()` / `navigateToNotFound()`, or a `start()` after `stop()`, called synchronously inside `callback` throws `REENTRANT_NAVIGATION`. Defer it — `queueMicrotask(() => void router.navigate(...))`. Navigating another router from the callback is unaffected.

#### Logger Level Thresholds

| Level | `log()` | `warn()` | `error()` |
| -------------- | ------- | -------- | --------- |
| `"all"` | ✅ | ✅ | ✅ |
| `"warn-error"` | ❌ | ✅ | ✅ |
| `"error-only"` | ❌ | ❌ | ✅ |
| `"none"` | ❌ | ❌ | ❌ |

```typescript
const router = createRouter(routes, {
  logger: {
    level: "error-only", // Only log errors
    callback: (level, context, message) => {
      if (level === "error") {
        Sentry.captureMessage(`[${context}] ${message}`);
      }
    },
    callbackIgnoresLevel: true, // Callback receives all logs
  },
});
```

> **Note — a `start()` rejection your code handles reaches neither the console nor `callback`.** The router logs a `start()` rejection only when nothing subscribed to the promise `start()` returned, as in `void router.start(path)`: an `await` in a `try`, a `.catch()` or a `.then(_, onRejected)` owns the error, and the router writes nothing for it. A server that catches it reports it there, to the tracker as well. One build is the exception: where `async` is compiled away and Bluebird is the global `Promise` when core loads, the router logs every unexpected `start()` rejection, caught or not ([start → Guarantees](start#guarantees)). The navigate family logs an unexpected rejection whether or not the caller catches it.

## Usage Examples

### Basic Configuration

```typescript
import { createRouter } from "@real-router/core";

const router = createRouter(routes, {
  defaultRoute: "home",
  trailingSlash: "never",
  allowNotFound: true,
});
```

### Full Configuration

```typescript
const router = createRouter(routes, {
  defaultRoute: "dashboard",
  defaultSearch: { view: "overview" },
  trailingSlash: "never",
  caseSensitive: false,
  urlParamsEncoding: "default",
  queryParamsMode: "loose",
  queryParams: {
    arrayFormat: "brackets",
    booleanFormat: "auto",
    nullFormat: "hidden",
    numberFormat: "auto",
  },
  allowNotFound: true,
  rewritePathOnMatch: false,
  logger: {
    level: "warn-error",
  },
});
```

### Production Configuration

```typescript
const router = createRouter(routes, {
  defaultRoute: "home",
  allowNotFound: true,
  logger: {
    level: "none", // Disable console output
    callback: (level, context, message) => {
      // Send to monitoring service
      if (level === "error") {
        errorTracker.capture(`[${context}] ${message}`);
      }
    },
    callbackIgnoresLevel: true,
  },
});
```

> A `start()` rejection your code handles does not reach `callback`, except in the one build the [logger](#logger) note names: report it where you catch it.

---

## limits

Resource limits to prevent memory leaks and performance degradation. All limits have sensible defaults; override only when needed.

```typescript
const router = createRouter(routes, {
  limits: {
    maxPlugins: 100,
    maxDependencies: 200,
  },
});
```

### LimitsConfig

| Property | Type | Default | Max | Description |
| ---------------------- | -------- | ------- | -------- | ------------------------------------------ |
| `maxPlugins` | `number` | `50` | `1000` | Maximum registered plugins |
| `maxDependencies` | `number` | `100` | `10000` | Maximum injected dependencies |
| `maxListeners` | `number` | `10000` | `100000` | Maximum event listeners per event type |
| `warnListeners` | `number` | `1000` | `100000` | Per-event listener count that logs a one-time memory-leak warning (once per event; the hard `maxListeners` throw takes precedence) |
| `maxLifecycleHandlers` | `number` | `200` | `10000` | Maximum canActivate/canDeactivate handlers |

Set any limit to `0` to disable the check (unlimited).

Partial configuration is supported — unspecified limits use defaults:

```typescript
createRouter(routes, {
  limits: { maxPlugins: 100 }, // Only override maxPlugins
});
```

---

### ~~noValidate~~ (removed)

This option has been removed. Validation is now opt-in via [@real-router/validation-plugin](./validation-plugin).

---

## Cross-Field Constraints

When [@real-router/validation-plugin](./validation-plugin) is installed, several cross-field combinations are diagnosed at router construction or at the first runtime use (core has no such checks without the plugin — invalid combinations become silent DX bugs).

| Combination | Diagnosis | Detected |
| ----------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------- |
| `limits.warnListeners > limits.maxListeners` (and `maxListeners > 0`) | `RangeError` thrown | At `router.usePlugin(validationPlugin())` — the retrospective pass |
| `defaultRoute: "<name>"` pointing to a route absent in the tree | Plain `Error` thrown | At `usePlugin()` retrospective pass |
| `defaultRoute: callback` returning a route name absent in the tree | Plain `Error` thrown | At runtime inside `resolveDefault()` — on `navigateToDefault()` |

Without the plugin these cases produce no warning at construction.

> **Logger config validation is not a cross-field check.** `options.logger` is consumed by the Router constructor, which builds this router's logger before any plugin runs, so the validation plugin never sees it. Logger config — including `level: "none"` and `callbackIgnoresLevel` — is validated structurally by core itself at construction (invalid types throw `TypeError`), with or without the plugin.

`{ allowNotFound: false, defaultRoute: "" }` is not a dead-end configuration: strict-mode unmatched URLs consistently raise `ROUTE_NOT_FOUND` via `onTransitionError` (popstate events, and navigate events that stay in the document) or Promise rejection (`start()`), regardless of whether `defaultRoute` is set. See [`allowNotFound`](#allownotfound) for the full error contract.

---

### Reading Options

```typescript
import { getPluginApi } from "@real-router/core/api";

// Get all options: the router's own object, frozen at createRouter()
const options = getPluginApi(router).getOptions();
```

> **Note:** All settings must be provided at creation time; the router has no setter for them. The object `getOptions()` returns is frozen, and so are the `limits`, `defaultParams` and `defaultSearch` objects you passed: the router keeps a frozen copy of each, one level deep. The defaults it uses for a `defaultParams`, `defaultSearch` or `queryParams` you did not pass are frozen too. A nested value inside one — an array, say — is still your object, and changing it changes what `navigateToDefault()` builds. A `queryParams` you passed stays your object and is not frozen; the router reads a snapshot of it taken at `createRouter()`. For `defaultRoute`, `defaultParams` and `defaultSearch`, callback functions allow dynamic behavior without mutating the options — the function reference is the option, and it is resolved at the point of use.

## Related Methods

| Method | Description |
| -------------------------------- | -------------------------- |
| [`getOptions()`](getOptions) | Get current router options |
| [`createRouter()`](createRouter) | Create router with options |
