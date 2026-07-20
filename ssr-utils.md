# @real-router/ssr-utils

Router-level SSR/SSG/hydration helpers. Serialize state for transport across the server/client boundary, hydrate a fresh router from that transport, enumerate static paths for SSG pre-rendering, and isolate per-request router clones.

## Overview

`@real-router/ssr-utils` was extracted from the former `@real-router/core/utils` subpath (#1543) — core ships as a pure router with no SSR-specific code, and the SSR surface lives outside it in two places: this package (router-level, published standalone) and `shared/ssr` (plugin-level scaffolding, inlined into `@real-router/ssr-data-plugin` / `@real-router/rsc-server-plugin`).

Five functions, all isomorphic (no platform-specific globals):

| Function | Side | Purpose |
| --- | --- | --- |
| `serializeState(data, opts?)` | server | XSS-safe JSON serialization for embedding in HTML `<script>` tags |
| `serializeRouterState(state, opts?)` | server | XSS-safe `State` serializer — strips `transition`, keeps `context` |
| `hydrateRouter(router, source, opts?)` | client | Hydrate a fresh router from server-serialized state |
| `getStaticPaths(router, entries?)` | build | Enumerate leaf routes and build URLs for SSG pre-rendering |
| `createRequestScope(request, base, deps?)` | server | Per-request SSR isolation via a cloned router |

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
  getStaticPaths,
  createRequestScope,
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
  RequestScopeSource,
  IncomingMessageLike,
  RequestLike,
} from "@real-router/ssr-utils";
```

---

## API Reference

### `serializeState(data, options?)`

XSS-safe JSON serialization for embedding arbitrary data in HTML `<script>` tags. Escapes `<`, `>`, and `&` to their Unicode equivalents (`<`, `>`, `&`) to prevent injection via `</script>` or HTML entities inside inline scripts.

**Signature:**

```typescript
function serializeState(data: unknown, options?: SerializeStateOptions): string;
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

XSS-safe `State` serializer for SSR → client transport. Strips `state.transition` (per-navigation `TransitionMeta` is meaningless after hydration — the client's hydration commit produces its own). Keeps `name`, `params`, `path`, and `context` (plugin-written namespaces travel to the client untouched, unless excluded).

**Signature:**

```typescript
function serializeRouterState(
  state: State,
  options?: SerializeRouterStateOptions,
): string;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `state` | `State` | Router state to serialize |
| `options.excludeContext` | `readonly string[]` | Plugin context namespaces to strip from the output. Use when a plugin populates `state.context.<ns>` with non-JSON-serializable values (e.g. an RSC `ReactNode` tree) |
| `options.serialize` | `Serialize` | Custom serializer for non-JSON types in `state.params` / `state.context.<ns>` (Date/Map/Set/RegExp/BigInt). Pair with the matching `deserialize` on `hydrateRouter` |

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

Hydrates a fresh router from server-serialized state. Accepts either a JSON string (parsed via `JSON.parse` by default, or `options.deserialize`) or an already-parsed `{ path: string }`-shaped object. Extracts `state.path` and delegates to `router.start(state.path)` — the canonical URL is the source of truth for the router on hydration.

**Signature:**

```typescript
function hydrateRouter(
  router: Router,
  source: string | { path: string },
  options?: HydrateRouterOptions,
): Promise<State>;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `router` | `Router` | A fresh, unstarted router instance |
| `source` | `string \| { path: string }` | Serialized state (JSON string) or an already-parsed state-shaped object |
| `options.deserialize` | `(json: string) => unknown` | Custom deserializer matching the `serialize` passed to `serializeRouterState`. Defaults to `JSON.parse`. Ignored when `source` is already an object |

**Returns:** `Promise<State>` — resolves to the committed state (same as `router.start()`).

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

**Hydration scratchpad.** The full parsed state (including `state.context.<namespace>` payloads) is deposited into a one-shot scratchpad on the router's internals before `start()` runs, and cleared afterward. SSR loader plugins (`@real-router/ssr-data-plugin`, `@real-router/rsc-server-plugin`) read this scratchpad to skip their loader call when the server-resolved value for a namespace is already present — avoiding a redundant re-fetch on first paint. Single-shot: only the *first* `start()` triggered by `hydrateRouter` consumes it; subsequent `start()` calls run loaders normally.

---

### `getStaticPaths(router, entries?)`

Enumerates the router's leaf routes (routes with no children) and builds a URL for each — the input list for a static-site-generation build step.

**Signature:**

```typescript
function getStaticPaths(
  router: Router,
  entries?: StaticPathEntries,
): Promise<string[]>;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `router` | `Router` | Router instance (need not be started) |
| `entries` | `Record<string, () => Promise<Record<string, string>[]>>` | Optional per-route-name functions returning the param sets to build paths for. A leaf route without a matching entry is built once with empty params |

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
  "users.profile": async () => [{ id: "1" }, { id: "2" }, { id: "3" }],
});
// [..., "/users/1", "/users/2", "/users/3"]
```

---

### `createRequestScope(request, base, deps?)`

Builds a per-request router scope: clones `base` (via `cloneRouter`), attaches an `AbortSignal` tied to the request's lifetime, and exposes `dispose()` (plus `Symbol.asyncDispose` for `await using`). Replaces the four-step boilerplate every server entry otherwise repeats (new `AbortController`, listen for close, `cloneRouter` with the signal injected, `try/finally` disposal).

**Signature:**

```typescript
function createRequestScope<D extends DefaultDependencies = DefaultDependencies>(
  request: RequestScopeSource,
  base: Router<D>,
  deps?: Partial<D>,
): RequestScope<D>;
```

**Parameters:**

| Parameter | Type | Description |
| --- | --- | --- |
| `request` | `IncomingMessageLike \| RequestLike` | Node's `http.IncomingMessage` (or anything with `.on("close", …)`), or a Web `Request` (or anything carrying an `AbortSignal`) |
| `base` | `Router<D>` | The base/template router to clone per request |
| `deps` | `Partial<D>` | Per-request dependency overrides, merged over `base`'s dependencies. `abortSignal` is injected automatically and wins over any caller-supplied value |

**Returns:** `RequestScope<D>` — `{ router, signal, dispose, [Symbol.asyncDispose] }`.

**Example — explicit dispose (works on every runtime):**

```typescript
import { createRequestScope } from "@real-router/ssr-utils";

export async function render(url: string, req: IncomingMessage) {
  const scope = createRequestScope(req, baseRouter, { currentUser });
  try {
    scope.router.usePlugin(ssrDataPluginFactory(loaders));
    return await renderShell(scope.router, url);
  } finally {
    await scope.dispose();
  }
}
```

**Example — `await using` (Node 24+, Bun, Deno, modern browsers):**

```typescript
export async function render(url: string, req: IncomingMessage) {
  await using scope = createRequestScope(req, baseRouter, { currentUser });
  scope.router.usePlugin(ssrDataPluginFactory(loaders));
  return await renderShell(scope.router, url);
}
```

**Example — Web runtime (signal already on the request):**

```typescript
async function handler(request: Request) {
  const scope = createRequestScope(request, baseRouter, { db });
  try {
    scope.router.usePlugin(rscServerPluginFactory(loaders));
    return await render(scope.router, request.url);
  } finally {
    await scope.dispose();
  }
}
```

The signal is injected into the router clone under `abortSignal`, so existing loaders that read `getDep("abortSignal")` and pass it to `fetch`/`withTimeout` keep working without changes.

---

## Types

### `SerializedRouterState<P>`

The parsed shape produced by `serializeRouterState()` after `JSON.parse`. Identical to `State<P>` minus `transition`. Defined in `@real-router/core/types` (re-exported here for convenience) — core owns the shape of its own hydration scratchpad.

```typescript
type SerializedRouterState<P extends Params = Params> = Omit<State<P>, "transition">;
```

### `RequestScope<D>`

```typescript
interface RequestScope<D extends DefaultDependencies = DefaultDependencies>
  extends AsyncDisposable {
  readonly router: Router<D>;
  readonly signal: AbortSignal;
  dispose: () => Promise<void>;
}
```

### `RequestScopeSource`

```typescript
type RequestScopeSource = IncomingMessageLike | RequestLike;

interface IncomingMessageLike {
  on: (event: "close", listener: () => void) => unknown;
  removeListener?: (event: "close", listener: () => void) => unknown;
}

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
    const html = await renderToString(scope.router);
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
  "blog.post": async () => (await fetchAllPostSlugs()).map((slug) => ({ slug })),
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
- [SSR Hydration](./SSR-Hydration) — Hydration lifecycle and gotchas
- [Streaming SSR](./Streaming-SSR) — Streaming responses
