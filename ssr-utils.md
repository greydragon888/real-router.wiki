# @real-router/ssr-utils

Router-level SSR/SSG/hydration helpers. Serialize state for transport across the server/client boundary, hydrate a fresh router from that transport, enumerate static paths for SSG pre-rendering, isolate per-request router clones, and give loaders typed errors and a deadline.

## Overview

`@real-router/ssr-utils` holds the router-level SSR, SSG and hydration helpers. Core is a pure router with no SSR-specific code, so the SSR surface lives outside it in two places: this package, published standalone, and `shared/ssr` — plugin-level scaffolding inlined into `@real-router/ssr-data-plugin` / `@real-router/rsc-server-plugin`.

Its functions are all isomorphic (no platform-specific globals):

| Function | Side | Purpose |
| --- | --- | --- |
| `serializeState(data, opts?)` | server | XSS-safe JSON serialization for embedding in HTML `<script>` tags |
| `serializeRouterState(state, opts?)` | server | XSS-safe `State` serializer — strips `transition`, keeps `context` |
| `hydrateRouter(router, source, opts?)` | client | Hydrate a fresh router from server-serialized state |
| `getStaticPaths(router, entries?)` | build | Enumerate leaf routes and build URLs for SSG pre-rendering |
| `createRequestScope(request, base, deps?)` | server | Per-request SSR isolation via a cloned router |
| `withTimeout(routeName, ms, loader, opts?)` | server | Race a loader against a deadline; rejects with `LoaderTimeout` |

It also exports three loader error classes — `LoaderNotFound`, `LoaderRedirect` and `LoaderTimeout` — which a server handler maps to 404, 30x and 504. See [Loader errors and `withTimeout`](#loader-errors-and-withtimeoutroutename-ms-loader-options).

---

## Installation

```bash
npm install @real-router/ssr-utils
```

Requires `@real-router/core` as a peer dependency.

---

## Import

```typescript
import {
  serializeState,
  serializeRouterState,
  hydrateRouter,
  getHydrationState,
  getStaticPaths,
  createRequestScope,
  withTimeout,
  LoaderNotFound,
  LoaderRedirect,
  LoaderTimeout,
} from "@real-router/ssr-utils";

import type {
  SerializedRouterState,
  SerializeStateOptions,
  SerializeRouterStateOptions,
  HydrateRouterOptions,
  Deserialize,
  Serialize,
  StaticPathEntries,
  RequestScope,
  RequestLike,
  HydrationMark,
} from "@real-router/ssr-utils";
```

---

## API Reference

### `serializeState(data, options?)`

XSS-safe JSON serialization for embedding arbitrary data in HTML `<script>` tags. Escapes `<`, `>`, and `&` to their Unicode equivalents (`<`, `>`, `&`) to prevent injection via `</script>` or HTML entities inside inline scripts.

**Signature:**

```typescript
declare function serializeState(data: unknown, options?: SerializeStateOptions): string;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `data` | `unknown` | Any JSON-serializable value (or a value handled by a custom `serialize`) |
| `options.serialize` | `(data: unknown) => string` | Custom serializer (e.g. `devalue.stringify`). Defaults to `JSON.stringify`. Output is still XSS-escaped regardless of which serializer produced it |

**Returns:** `string` — XSS-escaped JSON string.

**Example:**

```typescript
import { serializeState } from "@real-router/ssr-utils";

const json = serializeState({ name: "home", path: "/" });
const html = `<script>window.__STATE__=${json}</script>`;
```

**Example — non-JSON types via devalue:**

```typescript
import * as devalue from "devalue";
import { serializeState } from "@real-router/ssr-utils";

const json = serializeState(
  { date: new Date(), tags: new Set(["a", "b"]) },
  { serialize: devalue.stringify },
);
```

---

### `serializeRouterState(state, options?)`

XSS-safe `State` serializer for SSR → client transport. Strips `state.transition` (per-navigation `TransitionMeta` is meaningless after hydration — the client's hydration commit produces its own). Keeps `name`, `params`, `search`, `path`, and `context` (plugin-written namespaces travel to the client untouched, unless excluded).

**Signature:**

```typescript
declare function serializeRouterState(
  state: State,
  options?: SerializeRouterStateOptions,
): string;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `state` | `State` | Router state to serialize |
| `options.excludeContext` | `readonly string[]` | Plugin context namespaces to strip from the output. Use when a plugin populates `state.context.<ns>` with non-JSON-serializable values (e.g. an RSC `ReactNode` tree) |
| `options.serialize` | `Serialize` | Custom serializer for non-JSON types in `state.params` / `state.search` / `state.context.<ns>` (Date/Map/Set/RegExp/BigInt). Pair with the matching `deserialize` on `hydrateRouter` |

**Returns:** `string` — XSS-escaped JSON string. Parsing it (`JSON.parse`) yields a `SerializedRouterState`.

**Example:**

```typescript
// Server
import { serializeRouterState } from "@real-router/ssr-utils";

const state = await router.start(req.url);
const html = `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`;
```

**Example — stripping a non-JSON plugin namespace (RSC):**

```typescript
const state = await router.start(url);
const json = serializeRouterState(state, { excludeContext: ["rsc"] });
```

**Example — custom serializer for non-JSON types:**

```typescript
import * as devalue from "devalue";

const json = serializeRouterState(state, { serialize: devalue.stringify });
// On the client:
await hydrateRouter(router, json, { deserialize: devalue.parse });
```

---

### `hydrateRouter(router, source, options?)`

Hydrates a fresh router from server-serialized state. Accepts either a JSON string (parsed via `JSON.parse` by default, or `options.deserialize`) or an already-parsed `{ path: string }`-shaped object, and reads its `name`, `params`, `search`, `path` and `context` once each, an inherited one included.

The router starts at `state.path` and commits the server's State: the State that path matches, each `params` or `search` key it lacks taken from the payload, so a key a route's `encodeParams` leaves out of the URL is hydrated as the server rendered it. A payload whose own `name`, `params` and `search` print another path than the State its `path` matches describes another State, and nothing of it is taken. Nor is anything taken from a payload whose State its route cannot print, when `encodeParams` throws on it: the router then starts on the State the URL gives, and one `warn` has the error, `[ssr-utils] The server's state of route "day" cannot be printed, so its params and search are read from the URL alone.` A route whose codec holds a `Date` gets there with the default pair, since `JSON.parse` hands the encoder a string: keep the type with [`serialize`](#serializerouterstatestate-options) on the server and `deserialize` here. The parsed state is handed to the SSR loader plugins for that first start, so `@real-router/ssr-data-plugin` reuses the server's `state.context.data` instead of running the loader again.

With a URL plugin installed, the router reads the address first. When it shows the server's State, the router starts at the address itself, and the URL plugin writes the URL that State prints, as for any start. When it shows another State, the start writes no URL — the address bar keeps what the browser opened — and the router gains [`completeHydration()`](#routercompletehydration), the step the adapters take after the first render to move the router to the address.

**Signature:**

```typescript
declare function hydrateRouter(
  router: Router,
  source: string | { path: string },
  options?: HydrateRouterOptions,
): Promise<State>;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `router` | `Router` | A fresh, unstarted router instance, or one whose first page did not open |
| `source` | `string \| { path: string }` | Serialized state (JSON string) or an already-parsed state-shaped object |
| `options.deserialize` | `(json: string) => unknown` | Custom deserializer matching the `serialize` passed to `serializeRouterState`. Defaults to `JSON.parse`. Ignored when `source` is already an object. May be async — a parser loaded on demand: a promise or another thenable it returns is awaited before the router starts, and its rejection rejects the call |

**Returns:** `Promise<State>` — resolves to the committed state (same as `router.start()`).

A call nobody awaits keeps [`start()`'s policy](./start#guarantees), and so does a failure of the call's own — the deserializer's, or a refusal `start()` throws rather than rejects, such as a disposed router's: an expected refusal is silent, any other rejection is logged once under the **`ssr-utils`** logger category with the message `Unexpected hydrateRouter error`, and none is left unhandled.

**Example:**

```typescript
// Client
import { hydrateRouter } from "@real-router/ssr-utils";

const router = createAppRouter();
router.usePlugin(browserPluginFactory());
await hydrateRouter(router, window.__SSR_STATE__);
```

**Example — with a custom deserializer:**

```typescript
import * as devalue from "devalue";

await hydrateRouter(router, window.__SSR_STATE__, {
  deserialize: devalue.parse,
});
```

**Hydration scratchpad.** The parsed state (including `state.context.<namespace>` payloads) is deposited into a scratchpad this package owns while the `start()` triggered by `hydrateRouter` runs, and again while the navigation of `completeHydration()` runs; the previous value is restored after each. SSR loader plugins (`@real-router/ssr-data-plugin`, `@real-router/rsc-server-plugin`) read it through [`getHydrationState`](#gethydrationstaterouter) to skip their loader call when the server-resolved value for a namespace is already present and the payload describes the committed state ([the conditions](./ssr-data-plugin#the-payload-must-describe-the-state-it-hydrates)) — avoiding a redundant re-fetch on first paint. A `start()` after hydration reads `null` and runs loaders normally.

`hydrateRouter` throws synchronously, before the deserializer runs, for a value that is not a router, for a `Proxy` over one (Vue `reactive()` — store the router with `markRaw`) and for a router built by another copy of `@real-router/core`: the scratchpad is keyed by router identity, and a plugin reads it with the router it was installed on. A `.catch()` on the call does not receive this error; `await` inside `try` does.

With a URL plugin and an address that shows another State, `hydrateRouter` puts the step on the router before it starts it, and the call rejects before `start()` runs — nothing registered, the address not held — when the router already has a `completeHydration` member (`PLUGIN_CONFLICT`) or [`limits.maxListeners`](./RouterOptions#limits) leaves no room for the step's listeners.

---

### `router.completeHydration()`

The step that ends hydration. `hydrateRouter` adds it when a URL plugin is installed and the address shows another State than the server's: the router then shows the server's State under the address the browser opened, and this moves it to the State the address shows. The `<RouterProvider>` of the React, Preact, Solid, Vue and Svelte adapters calls it after its first render, as does Angular's `provideRealRouter`, on which `provideClientRouter` builds; an integration of your own calls it once the UI has rendered ([SSR Hydration](./SSR-Hydration#completing-hydration)).

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.completeHydration?: () => Promise<void>
```

The member is typed through a `Router` augmentation in this package, and it is optional: call it as `router.completeHydration?.()`.

- **Present** from just before the start until the step runs, another navigation takes the start's place — a redirect from its guard, for one — the router stops, or `hydrateRouter` rejects; a rejection after the start committed — a loader that fails at boot — leaves the router on the server's State under the address the browser opened. A call made while the start runs waits for the start to end.
- **One promise.** Every call returns the same promise, and the step runs once, a microtask after the first call. It removes the member when it runs, so a later `router.completeHydration?.()` does nothing. Code that runs after the call in the same synchronous pass still sees the server's State.
- **One navigation, after yours.** The step waits for a navigation that runs, then commits the State the address `hydrateRouter` read shows — the not-found page at that address, under `allowNotFound` — with `navigateToState(target, { replace: true, force: true, forceDeactivate: true })`: its `canActivate` guards run, and the server's page is left without asking its `canDeactivate` guards. It moves only while the router is still on the server's State and the browser still shows the address it opened, so after a navigation of yours that committed it moves nothing — it only reads the address, and rejects when that cannot be read — and an address a script rewrote in place to the server's path ends it without a move. It reads the address, not the entry: under `browser-plugin` and `hash-plugin` an entry pushed at the same address before the step is the one its commit replaces. When a newer navigation supersedes the step's own and leaves the router on the server's State, the step moves once more.
- **Resolves or rejects.** The promise resolves once the router shows what the address shows, a navigation of yours has taken it elsewhere, or it has stopped. It rejects with what kept the router on the server's State: a guard's refusal or cancel, an error of its navigation such as a guard's or a loader's, an address no route matches under `allowNotFound: false`, a newer navigation that supersedes its second move, a navigation of the browser's own the router refused — a Back, a Forward, or under `navigation-plugin` a link — when the step runs before the browser shows the address it opened again, an address rewritten in place to another path, or the failure of the start the call waited for. The address keeps what the browser opened until the next navigation, which writes its URL.
- **An address that cannot be read rejects**, also when the router has left the server's State. When a callback throws on the address — the `decodeParams` of its route, a `forwardTo` callback, a `forwardState` interceptor — or the State it makes [does not print](./matchPath), the promise rejects with that error. A navigation of yours that ran before the step, such as a redirect to sign in, does not change that: the router stays on the page that navigation opened, and the promise still rejects. A call of your own that awaits the promise catches the error. For a value that is not the route's, throw [`noMatch()`](./noMatch) from `decodeParams`: the address then matches no route.
- **Who hears it.** `onTransitionError` hears what the step's navigation fails with and an address that cannot be read, as it hears a failed `router.navigate()`; under `allowNotFound: false`, `ROUTE_NOT_FOUND` for an address no route matches too. An adapter's [`RouterErrorBoundary`](./RouterErrorBoundary) shows its fallback for the error, over the page the application has gone to by then, until the next navigation or a reset.
- **Who logs it.** A failure is at most one line of the router's logger. An error the router does not expect, one thrown while the address is read included, is the router's own `[router] Unexpected navigation error`. A refusal or a cancel is a `warn`, `[ssr-utils] completeHydration: the router stays on the page the server rendered`, written only while the router is still on the server's State: none is written when a redirect of the application has committed by then, or the router has stopped. A check or a URL plugin that throws before the navigation begins is `[ssr-utils] Unexpected completeHydration error`. The start's failure rejects `hydrateRouter` too, and the step adds no line for it.
- **A dropped promise is not reported.** The adapters call the step without awaiting it, and its rejection reaches no `unhandledrejection` handler. A promise chained from it without a rejection handler is reported, as one chained from `navigate()` is.

While the listeners of its commit run, `state.context.hydration` holds a [`HydrationMark`](#hydrationmark): `{ completes: true, keepsPage }`. When another plugin holds the `hydration` context namespace, the step commits unmarked and logs a warning; the SSR loader plugins then treat it as an ordinary navigation.

---

### `getHydrationState(router)`

For plugin authors. Returns what `hydrateRouter` deposited for `router` — the payload's `name`, `params`, `search`, `path` and `context` — while the start it triggers runs and while the navigation of [`completeHydration()`](#routercompletehydration) runs, and `null` otherwise.

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
getHydrationState(router: Router): SerializedRouterState | null
```

Read it from a `start` interceptor, and for the step's navigation from a `subscribeLeave` listener that also checks `state.context.hydration?.completes`: a navigation that runs while the value is deposited and carries no mark is not the step's. A `start()` after hydration reads `null`. There is no way to write it — only `hydrateRouter` and the `completeHydration()` it installs do, so an application cannot pre-populate it to skip a loader outside hydration.

```typescript
import { getPluginApi } from "@real-router/core/api";
import { getHydrationState } from "@real-router/ssr-utils";

getPluginApi(router).addInterceptor("start", async (next, path) => {
  const state = await next(path);
  const hydrated = getHydrationState(router);

  if (hydrated?.name === state.name) {
    // reuse hydrated.context instead of loading again
  }

  return state;
});
```

> ⚠ The plugin and `hydrateRouter` must resolve the **same copy** of `@real-router/ssr-utils`. Two copies hold two scratchpads, and the read returns `null` without an error — the loader simply runs again on first paint. `@real-router/ssr-data-plugin` and `@real-router/rsc-server-plugin` depend on this package directly so that one release line resolves to one copy.

---

### `getStaticPaths(router, entries?)`

Enumerates the router's leaf routes (routes with no children) and builds a URL for each — the input list for a static-site-generation build step.

**Signature:**

```typescript
declare function getStaticPaths(
  router: Router,
  entries?: StaticPathEntries,
): Promise<string[]>;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `router` | `Router` | Router instance (need not be started) |
| `entries` | `Record<string, () => Promise<readonly StaticPathEntry[]>>` | Optional per-route-name functions returning the entry sets to build paths for. An entry names its CHANNELS — `{ params?, search? }`, both optional — and there is deliberately no single-bag form, because which channel a key belongs to is the caller's contract everywhere else in the router. A leaf route without a matching entry is built once with empty params, so a leaf whose path has a slot needs an entry: without one, building it throws `[router.buildPath] Missing required param` |

**Returns:** `Promise<string[]>` — one URL per leaf route (or per param set, for routes with an `entries` callback).

**Example:**

```typescript
import { getStaticPaths } from "@real-router/ssr-utils";

const paths = await getStaticPaths(router);
// ["/", "/about", "/contact"]
```

**Example — dynamic segments via `entries`:**

```typescript
const paths = await getStaticPaths(router, {
  // `params` for path slots, `search` for `?`-declared query names.
  "users.profile": async () => [
    { params: { id: "1" } },
    { params: { id: "2" } },
    { params: { id: "3" } },
  ],
  // `/list?sort&page` — the query channel varies the page
  list: async () => [
    { search: { sort: "asc", page: "1" } },
    { search: { sort: "desc", page: "1" } },
  ],
  // `/doc/:id?rev` — both channels at once
  doc: async () => [{ params: { id: "a" }, search: { rev: "1" } }],
});
// [..., "/users/1", "/users/2", "/users/3", "/list?sort=asc&page=1", ...]
```

**It throws rather than writing a short manifest.** Two conditions, both about a
page that would silently go missing:

- **A supplied key that cannot reach the URL** — a name the route declares with
  `?` handed in `params`, or one it declares nowhere that the active
  `queryParamsMode` will not print. Every entry differing only in that key would
  generate the same file. A query key the route's `decodeParams` drops throws as well,
  and so does one the URL loses to another route: `/:slug` given `about` builds
  `/about`, which a static `/about` takes. So does a value the route's
  `encodeParams` leaves out of the URL, unless the route's `decodeParams` or
  `defaultSearch` gives it back. Under `"loose"` a path param lost to another
  route does not throw when the entry's `search` carries a key of the same name:
  the check looks a key up by name in both channels at once. Under `"default"` and `"strict"` the same
  lookup lets a `search` key named like a path param through: the URL leaves it
  out, so entries that differ only in it build one URL. A value in `search` that
  the query format prints as no key counts as absence, as `undefined` does: an empty array under
  every `arrayFormat`, or `null` under `nullFormat: "hidden"`. So
  `{ search: { tags: [] } }` builds the URL without `tags`. The value asked
  about is the entry's own, before the route's `encodeParams`: one that prints,
  but that the encoder turns into a value the format erases, still throws. In
  `params` an empty array is a value like any other.
- **An enumerated leaf that declares `forwardTo` whose target the manifest
  lacks** — a `<Link>` renders where the click lands, so the href names the
  target's URL. An entry supplied for the source alone writes a file nobody
  visits and leaves the one they do visit missing. Enumerate the target, or drop
  the source from `entries` and let the link resolve at runtime.

**It rejects for an entry whose URL the router refuses.** Each URL built from an
entry is matched back, and what the match throws rejects the call, which fails
the build: an error of the route's `decodeParams` or `encodeParams`, or
`[router.buildPath] Missing required param` when `decodeParams` leaves out a path
param, a parent's included. `start()` at that URL rejects with the same error, so
no page could be rendered there. An entry whose URL `decodeParams` answers with
[`noMatch()`](./noMatch) is refused too, as one whose keys the URL loses.

---

### `createRequestScope(request, base, deps?)`

Builds a per-request router scope: clones `base` (via `cloneRouter`) with the request's `signal` as its `abortSignal` dependency, stops the clone when that signal aborts, and exposes `dispose()` plus an async-disposal member for `await using`.

**Signature:**

```typescript
declare function createRequestScope<D extends DefaultDependencies = DefaultDependencies>(
  request: RequestLike,
  base: Router<D>,
  deps?: Partial<D>,
): RequestScope<D>;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `request` | `RequestLike` | Anything whose `signal` is an `AbortSignal`: a Web `Request`, or Node's `http.IncomingMessage` through its `req.signal` |
| `base` | `Router<D>` | The base/template router to clone per request |
| `deps` | `Partial<D>` | Per-request dependency overrides, merged over `base`'s dependencies: a plain object of values, or `undefined` for none. Any other value — `null`, a `Map`, an array, a class instance — throws `TypeError` `[router] dependencies must be a plain object`, and an own getter throws `[router] dependencies cannot contain getters: "<key>"`, before a clone is built; with `validation-plugin` on `base`, the `TypeError` is the plugin's. The request's `signal` goes in as `abortSignal` through `cloneRouter`'s `dependencyOverrides` and wins over an `abortSignal` in `deps` |

**Returns:** `RequestScope<D>` — `{ router, signal, dispose }`, plus an
async-disposal member holding the same function as `dispose`. Its key is a
symbol on every runtime, never a stray string key; how it is chosen is in the
`createRequestScope` JSDoc.

**When the request closes.** A request is closed when its `signal` aborts, and only then. The scope then stops `scope.router`: the signals of a guard still running and of `lifecycle-plugin`'s hooks abort, and a `start()` still running rejects with `CANCELLED` — before the commit, and after it while a start interceptor such as an SSR loader still works. A `start()` of a request closed before it rejects the same way once its interceptor chain reaches the scope's own start interceptor: one added after the scope runs first, and if it settles before it calls `next()`, its outcome stands. The start interceptors of this repository's plugins call `next()` before they wait on anything. A React render started after the close throws on `useRoute`, since the stopped router has no active route. So the entries below ask `req.signal.aborted` in their `catch`, not the code of a rejection: a closed request whose `start()` or render rejects gets neither a page nor an error. If the request closes while the render runs and the render resolves, the entry returns that page to a client that is gone.

> ⚠ A Node request's `req.signal` aborts only when the client goes away from Node 24.20.0 on the 24 line and 26.7.0 on the 26 line. On 24.16–24.19 and 26.1–26.6 it also aborts once the request message completes normally, so there the scope stops `scope.router` at that moment, while the client may still wait for its response. On 26.0, before 24.16 and on Node 22 a request has no `signal`, and `createRequestScope(req)` throws a `TypeError`. On all of these versions, pass an object whose `signal` aborts only when the client goes away.

**Example — explicit dispose (works with every toolchain):**

```typescript
import { createRequestScope } from "@real-router/ssr-utils";

export async function render(url: string, req: IncomingMessage) {
  const scope = createRequestScope(req, baseRouter, { currentUser });
  try {
    scope.router.usePlugin(ssrDataPluginFactory(loaders));
    await scope.router.start(url);
    return await renderShell(scope.router);
  } catch (error) {
    if (req.signal.aborted) return undefined; // closed: neither a page nor an error
    throw error;
  } finally {
    await scope.dispose();
  }
}
```

**Example — `await using` (where the build makes the syntax available; the
JSDoc names the one toolchain it does not):**

```typescript
export async function render(url: string, req: IncomingMessage) {
  await using scope = createRequestScope(req, baseRouter, { currentUser });
  scope.router.usePlugin(ssrDataPluginFactory(loaders));
  try {
    await scope.router.start(url);
    return await renderShell(scope.router);
  } catch (error) {
    if (req.signal.aborted) return undefined; // closed: neither a page nor an error
    throw error;
  }
}
```

**Example — Web runtime (the signal is on the request):**

```typescript
async function handler(request: Request) {
  const scope = createRequestScope(request, baseRouter, { db });
  try {
    scope.router.usePlugin(rscServerPluginFactory(loaders));
    const { pathname, search } = new URL(request.url);
    await scope.router.start(pathname + search);
    return await renderShell(scope.router);
  } catch (error) {
    if (request.signal.aborted) return new Response(null); // closed: neither a page nor an error
    throw error;
  } finally {
    await scope.dispose();
  }
}
```

The signal is injected into the router clone under `abortSignal`, so existing loaders that read `getDep("abortSignal")` and pass it to `fetch`/`withTimeout` keep working without changes.

### Loader errors and `withTimeout(routeName, ms, loader, options?)`

A loader throws `LoaderNotFound` or `LoaderRedirect`, and `withTimeout` rejects with `LoaderTimeout` once the deadline passes; the server's handler maps each to an HTTP status. `@real-router/ssr-data-plugin/errors` and `@real-router/rsc-server-plugin/errors` re-export the same four names.

| Export | Kind | Fields / signature |
| --- | --- | --- |
| `LoaderNotFound` | class | `resource: string`; `code: "LOADER_NOT_FOUND"` |
| `LoaderRedirect` | class | `target: string`, `status: 301 \| 302 \| 307 \| 308` (default `302`); `code: "LOADER_REDIRECT"` |
| `LoaderTimeout` | class | `route: string`, `ms: number`; `code: "LOADER_TIMEOUT"` |
| `withTimeout` | function | `(routeName, ms, loader, options?) => Promise<T>` — passes the loader a `signal` that aborts on the deadline or on `options.upstreamSignal`, whichever comes first |

```typescript
import {
  LoaderNotFound,
  LoaderRedirect,
  LoaderTimeout,
  withTimeout,
} from "@real-router/ssr-utils";

// A loader: the deadline and the request's signal both abort `signal`.
async function loadUser(id: string, upstreamSignal: AbortSignal) {
  const user = await withTimeout(
    "users.profile",
    250,
    ({ signal }) => fetchUser(id, { signal }),
    { upstreamSignal },
  );

  if (!user) throw new LoaderNotFound(`user:${id}`);

  return { user };
}

// The handler: each loader error is an HTTP status.
function statusOf(error: unknown): number {
  if (error instanceof LoaderNotFound) return 404;
  if (error instanceof LoaderRedirect) return error.status;
  if (error instanceof LoaderTimeout) return 504;

  // The router logs nothing for a start() rejection the handler catches, so an
  // unexpected error is logged here.
  console.error(error);

  return 500;
}
```

**`instanceof` holds across copies of the package and across its two builds.** An error made by another copy of `@real-router/ssr-utils` — the one a plugin keeps when the application's own `ssr-utils` leaves the plugin's range — or by the CommonJS build while the handler imports the ES module one is still an instance: each class admits a value that carries its mark, as well as what its prototype chain admits. An application's subclass reads its own prototype chain alone, so `instanceof ProductNotFound` admits no plain `LoaderNotFound`. The `code` field tells the errors apart as well, without importing the classes.

[SSR Cancellation](./SSR-Cancellation) describes how `withTimeout` composes the deadline with the request's signal.

#### Render what arrived instead of answering 504

When a loader misses its deadline, there are two outcomes to choose from: let `LoaderTimeout` reach the handler, which answers 504 as above, or catch it in the loader and return what arrived. A loader that returns what arrived keeps each result as it comes, lets every other error through, and tells the server whether the deadline fired:

```typescript
import { LoaderTimeout, withTimeout } from "@real-router/ssr-utils";

async function loadCatalog(upstreamSignal: AbortSignal) {
  const arrived: { cars?: unknown; offices?: unknown } = {};

  try {
    await withTimeout(
      "catalog",
      3000,
      ({ signal }) =>
        Promise.all([
          fetchCars({ signal }).then((cars) => {
            arrived.cars = cars;
          }),
          fetchOffices({ signal }).then((offices) => {
            arrived.offices = offices;
          }),
        ]),
      { upstreamSignal },
    );

    return { ...arrived, timedOut: false };
  } catch (error) {
    // A not-found, a redirect, a failure and the request's close still reach
    // the handler.
    if (!(error instanceof LoaderTimeout)) throw error;

    return { ...arrived, timedOut: true };
  }
}
```

The page renders what arrived, and the client can load the rest. The server entry of a store-backed app does the same for its store after `start()`: see `waitForStore` in [Data Loading](./Data-Loading#store-backed-data).

⚠ The filter admits any `LoaderTimeout`: when a `withTimeout` inside the work misses its own deadline and the work rejects with its error, the loader returns what arrived as well. If the work has deadlines of its own, also compare `error.route` and `error.ms` with the values this call passed.

---

## Types

### `SerializedRouterState<P>`

The parsed shape produced by `serializeRouterState()` after `JSON.parse`. Identical to `State<P>` minus `transition`. Defined in `@real-router/core/types` (re-exported here for convenience) — the shape is core's own `State`.

```typescript
type SerializedRouterState<P extends Params = Params> = Omit<State<P>, "transition">;
```

Under the default serializer a `Date` in a channel comes back as its ISO string,
and an Invalid Date as `null`. `hydrateRouter` starts the router from the
payload's `path`: a key that path shows commits the value it decodes to, and a
key it does not show commits the payload's value — the string. When the route's
`encodeParams` throws on such a string, nothing is taken from the payload
([`hydrateRouter`](#hydraterouterrouter-source-options)).

### `HydrationMark`

What `state.context.hydration` holds on the commit [`completeHydration()`](#routercompletehydration) makes, while that commit's listeners run.

```typescript
interface HydrationMark {
  readonly completes: true;
  readonly keepsPage: boolean;
}
```

`keepsPage` is `true` when the commit stays on the page the server rendered — the same route with the same params, the query taken from the address; two not-found pages are one page whatever their paths. The package augments `StateContext` with `hydration?: HydrationMark`.

### `RequestScope<D>`

```typescript
interface RequestScope<D extends DefaultDependencies = DefaultDependencies>
  extends AsyncDisposable {
  readonly router: Router<D>;
  readonly signal: AbortSignal;
  dispose: () => Promise<void>;
}
```

### `RequestLike`

```typescript
interface RequestLike {
  signal: AbortSignal;
}
```

---

## Usage Examples

### Full SSR round-trip

```typescript
// Server (entry-server.ts)
import { serializeRouterState, createRequestScope } from "@real-router/ssr-utils";

export async function render(url: string, req: IncomingMessage) {
  const scope = createRequestScope(req, baseRouter);
  try {
    const state = await scope.router.start(url);
    const html = await renderApp(scope.router);
    const ssrState = `<script>window.__SSR_STATE__=${serializeRouterState(state)}</script>`;
    return `${html}${ssrState}`;
  } finally {
    await scope.dispose();
  }
}
```

```typescript
// Client (entry-client.ts)
import { hydrateRouter } from "@real-router/ssr-utils";

const router = createAppRouter();
router.usePlugin(browserPluginFactory());
await hydrateRouter(router, window.__SSR_STATE__);
hydrateRoot(document.getElementById("root")!, <App router={router} />);
```

### SSG build step

```typescript
import { getStaticPaths } from "@real-router/ssr-utils";

const router = createAppRouter();
const paths = await getStaticPaths(router, {
  "blog.post": async () =>
    (await fetchAllPostSlugs()).map((slug) => ({ params: { slug } })),
});

for (const path of paths) {
  const html = await renderPageAt(path);
  await writeStaticFile(path, html);
}
```

---

## See Also

- [@real-router/core](./core-concepts) — Core router
- [@real-router/route-utils](./route-utils) — Adapter-facing route tree queries (unrelated purpose — see the "Sibling, not merged" note in the package's own docs for why the two aren't the same thing)
- [@real-router/ssr-data-plugin](./ssr-data-plugin) — Per-route data loading, composes with the hydration scratchpad
- [@real-router/rsc-server-plugin](./rsc-server-plugin) — Per-route RSC (`ReactNode`) loading, same composition
- [SSR Overview](./ssr) — Server-side rendering guide
- [SSR Cancellation](./SSR-Cancellation) — `withTimeout` and the request's signal
- [SSR Hydration](./SSR-Hydration) — Hydration lifecycle and gotchas
- [Streaming SSR](./Streaming-SSR) — Streaming responses
