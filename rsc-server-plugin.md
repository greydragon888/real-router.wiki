# @real-router/rsc-server-plugin

## 1. Overview

- **Name**: RSC Server Plugin
- **Package**: `@real-router/rsc-server-plugin`
- **Purpose**: Per-route React Server Component (RSC) loading during server-side rendering. Intercepts `start()` to call a matching loader after route resolution, making the resolved `ReactNode` available via `state.context.rsc` before the bundler's Flight renderer runs.
- **Bundler-agnostic**: works with `@vitejs/plugin-rsc`, `react-server-dom-webpack`, `react-server-dom-turbopack`, `react-server-dom-parcel`, `react-server-dom-esm`. The plugin **never imports** any of these — the caller chooses the renderer.
- **Typical scenarios**:
  - Resolving Server Component for `/users/:id` before Flight render
  - Per-route declarative dispatch from URL → `ReactNode`
  - Combining router lifecycle with RSC payload generation in a single async pipeline
  - Side-by-side with `@real-router/ssr-data-plugin` (their namespaces do not overlap — the loader value lands in `data` vs `rsc`; [§2](#2-why-a-sibling-of-ssr-data-plugin) lists both loader plugins' claims)

## 2. Why a sibling of `ssr-data-plugin`?

This plugin and [`@real-router/ssr-data-plugin`](./ssr-data-plugin) are thin adapters over the same shared code, and they differ in what they pass to it:

| Aspect | `ssr-data-plugin` | `rsc-server-plugin` |
| ------------------------ | ------------------------------ | -------------------------------------------- |
| Namespace claims | `"data"`, `"ssrDataMode"`, `"ssrDataDeferred"`, `"ssrDataDeferredKeys"` | `"rsc"`, `"ssrRscMode"` |
| Loader value type | `unknown` | `ReactNode` |
| SSR modes | `"full"`, `"data-only"`, `"client-only"` | `"full"`, `"client-only"` |
| `defer()` payload | critical data to `data`, promises to `ssrDataDeferred` | rejected with a `TypeError` |

The reasoning: a plugin **is** the right layer for per-route data publication via `claim.write()`. RSC payload is per-route data; its type (`ReactNode` instead of plain JSON) matters at serialization time (see [§5](#5-serialization)).

## 3. Installation and Setup

```bash
npm install @real-router/rsc-server-plugin
# or
pnpm add @real-router/rsc-server-plugin
```

**Peer dependencies:** `@real-router/core`, `react` (>=19.0.0). No bundler dependency.

```typescript
import { createRouter } from "@real-router/core";
import { cloneRouter } from "@real-router/core/api";
import { serializeRouterState } from "@real-router/ssr-utils";
import { rscServerPluginFactory } from "@real-router/rsc-server-plugin";
import type { RscLoaderFactoryMap } from "@real-router/rsc-server-plugin";
import { renderToReadableStream } from "@vitejs/plugin-rsc/rsc"; // or react-server-dom-webpack/server.edge, etc.

const loaders: RscLoaderFactoryMap = {
  home: () => () => <HomePage />,
  "users.profile": () => async ({ params }) => {
    const user = await fetchUser(params.id);
    return <UserProfile user={user} />;
  },
};

// Per-request SSR
const router = cloneRouter(baseRouter, requestDeps);
router.usePlugin(rscServerPluginFactory(loaders));

try {
  const state = await router.start(req.url);
  // state.context.rsc — ReactNode | undefined

  // 1) Pipe Flight payload (renderer is YOURS)
  if (state.context.rsc) {
    const flightStream = renderToReadableStream(state.context.rsc);
    // … write to HTTP response or inject inline into HTML
  }

  // 2) Serialize state for client hydration — strip "rsc" (not JSON-serializable)
  const ssrJson = serializeRouterState(state, { excludeContext: ["rsc"] });
} finally {
  router.dispose();
}
```

## 4. Configuration

The plugin accepts a single parameter `loaders` of type `RscLoaderFactoryMap`. Each value is either a **factory function** `(router, getDependency) => loaderFn` (short form) or an `{ ssr?, loader? }` object (long form, see [§4a](#4a-per-route-ssr-mode)). The factory receives the router instance and a DI getter:

```typescript
type RscLoaderFn = (
  target: { params: Params; search: SearchParams },
  context?: { signal: AbortSignal },
) => Promise<ReactNode> | ReactNode;

type RscLoaderFnFactory<Deps extends DefaultDependencies = DefaultDependencies> = (
  router: Router<Deps>,
  getDependency: <K extends keyof Deps>(key: K) => Deps[K],
) => RscLoaderFn;

type RscRouteEntry<Deps extends DefaultDependencies = DefaultDependencies> =
  | RscLoaderFnFactory<Deps>
  | { ssr?: RscSsrMode | boolean | ((state: State) => RscSsrMode); loader?: RscLoaderFnFactory<Deps> };

type RscLoaderFactoryMap<Deps extends DefaultDependencies = DefaultDependencies> = Record<string, RscRouteEntry<Deps>>;
```

The `context.signal` second argument is supplied by the [`subscribeLeave` revalidation handler](#8-revalidation-with-invalidaterouter-rsc) (`invalidate()` → `navigate({ reload: true })` path) so cancellation-aware loaders can abort their in-flight work when a newer navigation supersedes. The `start` interceptor calls the loader **without** a context — see [§8a](#8a-cancellation-aware-loaders) for the recommended pattern.

Keys are **route names** (e.g., `"users.profile"`), not paths. Loaders may return a `ReactNode` synchronously — `Promise.resolve` wrapping is not required:

```typescript
// The type argument is the router's dependency map — the router the plugin is
// registered on declares the same map: createRouter<{ db: Db }>(routes)
const loaders: RscLoaderFactoryMap<{ db: Db }> = {
  home: () => () => <HomePage />, // sync
  "users.profile": () => async ({ params }) => { // async
    const user = await fetchUser(params.id);
    return <UserProfile user={user} />;
  },
  "posts.list": (_router, getDep) => async () => { // DI
    const db = getDep("db");
    return <PostsList posts={await db.posts.findAll()} />;
  },
};
```

Routes without a matching loader leave `state.context.rsc` as `undefined`; on a route without an entry, `getSsrRscMode(state)` falls back to `"full"`.

A factory runs once, when `usePlugin()` registers the plugin. The loader it returns is kept and called for every load of its route.

### 4a. Per-route SSR mode

`rsc-server-plugin` accepts a strict subset of `SsrMode`: `"full"` and `"client-only"`. `"data-only"` is rejected at factory time (RSC has no semantically meaningful "data without component"):

```typescript
const loaders: RscLoaderFactoryMap = {
  home: () => () => <HomePage />, // short form, defaults to "full"
  "admin.dashboard": { ssr: false }, // false → "client-only", no loader runs
  "users.profile": {
    ssr: "full",
    loader: () => async ({ params }) => <UserProfile user={await fetchUser(params.id)} />,
  },
  "docs.detail": { // function-form resolver, per-navigation
    ssr: (state) => state.search.format === "pdf" ? "client-only": "full",
    loader: () => () => <Doc />,
  },
};
```

| `ssr` value | mode marker | loader behaviour |
| ---------------------------- | --------------- | ------------------------------- |
| omitted / `true` / `"full"` | `"full"` | runs |
| `false` / `"client-only"` | `"client-only"` | **skipped** unconditionally |
| `(state) => RscSsrMode` | resolver result | resolved per-navigation |

The mode is published to `state.context.ssrRscMode` (typed via module augmentation). Read it via `getSsrRscMode(state)`:

```typescript
import { getSsrRscMode } from "@real-router/rsc-server-plugin";

const mode = getSsrRscMode(state); // "full" | "client-only", "full" if no entry

if (mode === "full") {
  const flight = renderToReadableStream(buildRscPayload(state));
  // pipe Flight + SSR HTML
}
// mode === "client-only": no Server Component rendered server-side; the
// client requests the Flight stream over a separate /__rsc endpoint.
```

The function-form resolver receives `state` **before** the mode is written to context, so resolvers should not read `state.context.ssrRscMode`. Branch on `state.params`, `state.search`, `state.path`, or `state.name` instead.

## 5. Serialization

`state.context.rsc` is a `ReactNode` tree (functions, symbols) and **cannot be JSON-serialized**. Use `serializeRouterState`'s `excludeContext` option (added in core for this purpose) to strip it before client transport:

```typescript
import { serializeRouterState } from "@real-router/ssr-utils";

const ssrJson = serializeRouterState(state, { excludeContext: ["rsc"] });
// JSON contains state.context.data and other namespaces, but not state.context.rsc
```

The Flight payload travels via the bundler's stream renderer; the router state JSON travels alongside it. Inline-injection into HTML stream is a standard RSC pattern (see e.g. [rsc-html-stream](https://github.com/devongovett/rsc-html-stream)).

## 6. Why `ReactNode`, not Flight bytes?

The plugin publishes a `ReactNode`, not a pre-rendered Flight `Uint8Array`. This keeps the plugin:

- **Streaming-friendly** — Flight rendering happens out-of-band, in parallel with HTML SSR. Storing pre-rendered bytes would block the loader on Flight render.
- **Bundler-agnostic** — `react-server-dom-{webpack,turbopack,parcel,esm}` have incompatible `renderToReadableStream` signatures (different manifest arguments, different stream types). The caller picks the right one.
- **Aligned with industry** — both [React Router 7 `unstable_RSCStaticRouter`](https://reactrouter.com/how-to/react-server-components) and [TanStack Start `renderServerComponent`](https://tanstack.com/start) use the same model.

The Flight render itself is one line at the call site:

```typescript
const flight = renderToReadableStream(state.context.rsc);
```

## 7. SSR-Only by Design

Like `ssr-data-plugin`, this plugin intercepts `start()` only — not `navigate()`. In SSR, the flow is:

```
cloneRouter → usePlugin → start(url) → ReactNode resolved → state.context.rsc
                                                                     ↓
                                                      renderToReadableStream(node)
                                                                     ↓
                                                            Flight stream → HTTP
```

For client-side re-fetch on navigation, the application uses a `/__rsc?route=…` endpoint pattern (caller's responsibility — the plugin runs the same `cloneRouter + usePlugin + start` recipe per request).

## 8. Revalidation with `invalidate(router, "rsc")`

CSR revalidation after a mutation or Server Action is the explicit channel
the plugin opens through a single `subscribeLeave` listener. Mark the
`"rsc"` namespace stale, then any next navigation (including a same-route
reload) re-runs the RSC loader for the **destination** route and overwrites
`state.context.rsc` *before* `TRANSITION_SUCCESS` fires — so subscribers
see the fresh `ReactNode`:

```typescript
import { invalidate } from "@real-router/rsc-server-plugin";

// Fire-and-forget — stale until the user navigates somewhere.
invalidate(router, "rsc");

// Explicit await — pair with a same-route reload.
invalidate(router, "rsc");

// Options sit at slot 4 — slot 3 is the query channel, so a three-argument
// spelling puts `{ reload: true }` in `search`: the reload never happens and
// the URL is rebuilt without the page's own query.
const current = router.getState();

if (current) {
  await router.navigate(
    current.name,
    current.params,
    current.search,
    { reload: true },
  );
}
```

The flag is **preserved** until a navigation that carries the refresh
commits. A navigation that lands on a route without an entry, a
`client-only` route, a mode-only entry, one refused or cancelled — before
or after its loader ran — or whose loader rejects all leave the flag set
for the next attempt, and so does an `invalidate()` made once the
loader started, while it runs or after it ran.

> **A rejecting loader rejects the navigation.** The refresh loader runs
> in the awaited `LEAVE_APPROVE` phase with no `try/catch` around it, so
> its rejection rejects the `navigate()` that would have succeeded
> without `invalidate()`. The flag stays set, so every following
> navigation to a route with a loader runs the loader again and fails
> again until the loader recovers: a stale payload turns into "cannot
> navigate". Catch the `navigate()` rejection, or make the loader
> infallible (catch, and answer the previous payload). Catching does not
> silence the router's logger: core logs `[router] Unexpected navigation error`
> for a `navigate()` rejection it does not expect, whether or not the
> caller catches it.

Idempotent — multiple `invalidate()` calls
between refreshes collapse to a single re-run. Surgical for multi-namespace
routes — only `"rsc"` re-runs. Nothing is cached across states:
`state.context` is rebuilt empty for every navigation, so
`state.context.data` is absent unless
[`@real-router/ssr-data-plugin`](./ssr-data-plugin)'s own `invalidate()`
was also called on the same transition.

**Server-side per-request flow** (separate from the CSR revalidation
channel above) remains the canonical SSR recipe: a fresh `cloneRouter`
per request, `usePlugin(rscServerPluginFactory(loaders))`, then
`await router.start(url)` for the new URL. Each new request gets a
fresh `ReactNode` without `invalidate` ever being involved.

### 8a. Cancellation-aware loaders

The `subscribeLeave` revalidation handler passes the navigation's
`AbortController.signal` as the second loader argument so loaders can
abort their in-flight work (DB query, downstream fetch, RSC stream)
when a newer navigation supersedes:

```typescript
const loaders: RscLoaderFactoryMap<{ db: Db }> = {
  "users.profile": (_router, getDep) => async ({ params }, ctx) => {
    const db = getDep("db");
    const user = await db.users.findById(params.id, { signal: ctx?.signal });

    return <UserProfile user={user} />;
  },
};
```

The `start` interceptor calls the loader **without** a context — SSR
boot path apps that need a request-scoped signal use
`cloneRouter(base, { abortSignal })` + `getDep("abortSignal")` plus
[`withTimeout({ upstreamSignal })`](#10-typed-loader-errors-and-withtimeout).

**Robust loaders check `signal.aborted` upfront** — a signal aborted
before `addEventListener("abort", …)` does NOT auto-fire the listener.
Non-breaking via TypeScript contravariance — a loader that declares only
the first parameter, `({ params }) => …`, compiles and works unchanged; it
just doesn't observe cancellation.

## 9. Server Actions with `rscActionPluginFactory`

For RSC apps that ship Server Actions, register
`rscActionPluginFactory(getResult)` alongside `rscServerPluginFactory` —
it claims a separate `"rscAction"` namespace so the action result
(returnValue / formState) becomes part of router state and can be
serialized, inspected, or read by Server Components.

```typescript
import {
  rscActionPluginFactory,
  rscServerPluginFactory,
  buildRscPayload,
  type RscActionResult,
} from "@real-router/rsc-server-plugin";
import { decodeAction, decodeReply, loadServerAction } from "@vitejs/plugin-rsc/rsc";

let actionResult: RscActionResult | undefined;

if (request.method === "POST") {
  // … decode + execute action …
  actionResult = { returnValue: { ok: true, data: { saved: true } } };
}

const router = cloneRouter(baseRouter, requestDeps);
router.usePlugin(
  rscServerPluginFactory(loaders),
  rscActionPluginFactory(() => actionResult), // closure captures live mutation
);

const state = await router.start(pathname);

state.context.rsc; // ReactNode — Flight-stream
state.context.rscAction; // RscActionResult — JSON-serializable

const flight = renderToReadableStream(buildRscPayload(state));
```

**Rules:**

- `getResult` **must be a function** — validated at factory time. Passing
  `null`/`undefined`/non-function throws `TypeError` synchronously
  (consistent with `rscServerPluginFactory(loaders)` validation).
- `getResult()` is invoked once per `start()`, **after** `await next(path)`,
  **before** the caller reads `state`. Returning `undefined` skips the
  write — `state.context.rscAction` stays `undefined`.
- Any other answer must be an object. `null`, an array, a primitive, or a
  promise or other thenable throws a `TypeError` out of `start()`:
  `[@real-router/rsc-server-plugin] getResult must return an RscActionResult object or undefined (got <kind>)`.
  An `async` `getResult` is a function, so it passes the factory and
  `usePlugin()`, and every `start()` then refuses the promise it returns.
- The result type is `RscActionResult<TReturn, TFormState> = { returnValue?: { ok: boolean; data: TReturn }, formState?: TFormState }`.
  Both fields optional; typical flows write one or the other:
  - `returnValue` — set by the hydrated client path (`setServerCallback` →
    `loadServerAction` → `decodeReply`). Threaded into `useActionState` on
    the client.
  - `formState` — set by progressive enhancement (`<form action={fn}>` POST
    without JS) via `decodeAction(formData)` + `decodeFormState(...)`.
- Coexists with `rscServerPluginFactory` on the same router (distinct
  namespaces). Plugin order does not affect outcome.
- A second registration on a router that already carries it — a clone
  included, which re-runs the base's factories — throws
  `Error: [@real-router/rsc-server-plugin] is already registered on this router — a clone already carries the plugins of its base router`.

### 9a. `buildRscPayload(state, rootOverride?)` — wire-format helper

Removes the repeated `{ root, returnValue, formState }` boilerplate.
Reads `state.context.rsc` and `state.context.rscAction`; returns a
`RscPayload<TReturn, TFormState>`. `returnValue` and `formState` are
**omitted** (not set to `undefined`) when their source is missing —
type-checks under `exactOptionalPropertyTypes: true`.

```typescript
import { buildRscPayload } from "@real-router/rsc-server-plugin";

// Default — root = state.context.rsc:
const flight = renderToReadableStream(buildRscPayload(state));

// With wrapping override (Server Component composition):
const wrapped = (
  <>
    <NotificationBanner action={state.context.rscAction} />
    {state.context.rsc}
  </>
);
const payload = buildRscPayload<MyData, ReactFormState>(state, wrapped);
```

Pass `null` as `rootOverride` to render nothing — `null` is a valid
`ReactNode` and is preserved as-is, **not** treated as "fall back to
default" (the implementation uses `=== undefined` rather than `??`).

## 10. Typed loader errors and `withTimeout`

The plugin is HTTP-agnostic — it only awaits the loader and writes the
resulting `ReactNode` to `state.context.rsc`. To bridge loader failures
to HTTP semantics (404, 30x, 504), throw typed errors from the loader and
let your handler catch them. The `/errors` subpath re-exports the error
classes and `withTimeout` of
[`@real-router/ssr-utils`](./ssr-utils#loader-errors-and-withtimeoutroutename-ms-loader-options),
their home, as
[`@real-router/ssr-data-plugin/errors`](./ssr-data-plugin) does:

```typescript
import {
  LoaderNotFound,
  LoaderRedirect,
  LoaderTimeout,
  withTimeout,
} from "@real-router/rsc-server-plugin/errors";

const loaders: RscLoaderFactoryMap = {
  "users.profile": (_router, getDep) => ({ params }) => {
    const upstreamSignal = (
      getDep as unknown as (k: string) => AbortSignal | undefined
)("abortSignal");

    return withTimeout(
      "users.profile",
      250,
      async ({ signal }) => {
        const user = await fetchUser(params.id, { signal });
        if (!user) throw new LoaderNotFound(`user:${params.id}`);
        return <UserProfile user={user} />;
      },
      { upstreamSignal },
);
  },
  "users.legacy": () => ({ params }) => {
    throw new LoaderRedirect(`/users/${params.id}`, 301);
  },
};

// In the RSC fetch handler:
export async function handler(pathname: string, request: Request) {
  try {
    const state = await router.start(pathname);
    return new Response(renderToReadableStream(buildRscPayload(state)));
  } catch (error) {
    if (request.signal.aborted) return new Response(null); // a closed request: neither a page nor an error
    // `error` is `unknown`; each class's literal `code` narrows the union
    const failure = error as LoaderNotFound | LoaderRedirect | LoaderTimeout;

    if (failure?.code === "LOADER_NOT_FOUND") return new Response("Not Found", { status: 404 });
    if (failure?.code === "LOADER_REDIRECT") return Response.redirect(failure.target, failure.status);
    if (failure?.code === "LOADER_TIMEOUT") return new Response("Timeout", { status: 504 });
    throw error;
  }
}
```

The `code` field is the discriminator. `instanceof` holds as well, for an
error from another copy of `@real-router/ssr-utils` and from its other
build, ESM or CJS.

`withTimeout` races the loader against a deadline and passes it an
`AbortSignal` that aborts on the deadline, so the loader can cancel
cooperatively. `options.upstreamSignal` joins it via `AbortSignal.any`
(Node 20.3+) — typically the request-scoped signal threaded through
`cloneRouter(base, { abortSignal })`.

When a loader misses its deadline, it can return what arrived instead of
rejecting:
[Render what arrived instead of answering 504](./ssr-utils#render-what-arrived-instead-of-answering-504)
on the `ssr-utils` page shows the pattern.

## 11. Post-hydration loader skip

When the application uses `hydrateRouter()` from `@real-router/ssr-utils`,
the parsed server-serialized state is deposited on an internal scratchpad
while the `start()` it triggers runs. The plugin reads this
scratchpad and **reuses the server-resolved value** if `state.context.rsc`
is already present for the state being committed — skipping the redundant
client-side `ReactNode` resolution on first paint. The two plugins share the
check of that state and the `warn` that reports a payload failing it;
[`ssr-data-plugin`](./ssr-data-plugin#the-payload-must-describe-the-state-it-hydrates)
documents both, and this plugin logs under its own `rsc-server-plugin`
context.

In practice, RSC apps usually `excludeContext: ["rsc"]` from the JSON
payload (a `ReactNode` tree contains functions/symbols and isn't
JSON-serializable). In that case the scratchpad has no `rsc` namespace
and there is nothing to reuse, so register this plugin on the server only.
Registered on the client as well, it runs the loader during hydration and
says so: one `warn` on the router's logger, naming the route and the reason.
The skip path matters when the bundler-specific Flight pipeline arranges to
thread an already-resolved `ReactNode` through hydration.

The navigation [`completeHydration()`](./ssr-utils#routercompletehydration)
makes after the first render, when the address shows another state than the
server's, takes the payload's `rsc` value under the same condition as
[`ssr-data-plugin`'s](./ssr-data-plugin#10-post-hydration-loader-skip), and
runs the loader otherwise. The loader runs before the target's `canActivate` guards: a target they refuse has run its loader, and a loader that rejects rejects the step in place of the refusal. Any other `start()` runs the loader again.
Composes with per-route mode: `"client-only"` skips the loader regardless
of scratchpad contents (mode wins).

## 12. Per-request Isolation

`cloneRouter()` produces a router with its own `contextClaimRecords` — claims, interceptors, and state are per-instance. Concurrent SSR requests cannot leak `state.context.rsc` across each other. The package's stress suite verifies this with 500 concurrent `cloneRouter + start + dispose` cycles, plus another 500-cycle composition stress for `rscServerPluginFactory` + `rscActionPluginFactory` running side-by-side.

The function `usePlugin()` returns tears a plugin down. For `rscServerPluginFactory` it removes the `start` interceptor and the leave listener and releases the `"rsc"` and `"ssrRscMode"` claims; for `rscActionPluginFactory` it removes the interceptor and releases `"rscAction"`. `router.dispose()` tears down every plugin, so a per-request router needs no call of its own.

## 13. Gotchas

### Subscribers see `state.context.rsc === undefined`

`claim.write()` happens **after** `await next(path)` in the start interceptor. By that time, `subscribe()` callbacks have already fired with the resolved state. The `rsc` field is populated only when control returns to the `await router.start(url)` caller.

### Serialization requires `excludeContext: ["rsc"]`

JSON-serializing `state.context.rsc` will crash or produce garbage (functions, symbols inside ReactNode trees). Always pass `excludeContext` when transporting the router state to the client. `state.context.rscAction` is plain JSON and serializes without ceremony — but that JSON copy is for server-side inspection/logging: `hydrateRouter` restores no context namespace without a claim writer, so a serialized `rscAction` evaporates on the client (`hydrated.context.rscAction === undefined`). The action result reaches the client via the Flight payload (`buildRscPayload` → `returnValue`/`formState` → `useActionState`); strip it with `excludeContext: ["rsc", "rscAction"]` only if it carries server-only secrets.

### One `rscServerPluginFactory` (and one `rscActionPluginFactory`) per router

Each plugin refuses a second registration on a router that already carries it — a clone included, which re-runs the base's factories — before it claims anything: `Error: [@real-router/rsc-server-plugin] is already registered on this router — a clone already carries the plugins of its base router`. Each keeps a mark of its own, so one router takes both, and `ssr-data-plugin` beside them. Another plugin that holds the `"rsc"` or `"rscAction"` namespace still meets core's `RouterError(CONTEXT_NAMESPACE_ALREADY_CLAIMED)`.

### `getResult` is validated at factory time

`rscActionPluginFactory(getResult)` throws `TypeError` synchronously if `getResult` isn't a function. The check runs **before** any namespace is claimed — a bad call site can't poison the router. Mirror of the loaders-map validation in `rscServerPluginFactory` and `ssrDataPluginFactory`.

### Loader errors propagate

If a loader throws (sync or async), the error propagates through the `start()` promise — caller's `try/catch` handles it. Same for `getResult` in `rscActionPluginFactory`. On the `start()` path the loader runs *after* the state commits and `TRANSITION_SUCCESS` fires, so the rejection does **not** un-start the router: the committed state stands and `isActive()` stays `true`. If the router is stopped while the loader runs — `createRequestScope` stops it when the request closes — `start()` rejects with `CANCELLED` instead and the router is stopped ([`start()`](start#edge-cases)). On SSR the per-request router is discarded, on the client it stays consistent with the observed success. With `invalidate(...)`, a loader rejection on the next navigation rejects that `navigate()` promise and **leaves the stale flag set** so a retry re-runs the loader. See [§10](#10-typed-loader-errors-and-withtimeout) for HTTP-status mapping via the typed errors.

### `invalidate(router, "rsc")` is fire-and-forget

`invalidate()` returns `void`. The flag is read in the awaited LEAVE_APPROVE phase of the *next* navigation and cleared when that navigation commits. An in-flight transition completes unchanged; the following navigation refreshes. This preserves "one transition = one `state.context` snapshot". Survives `cloneRouter()` boundaries — each clone has its own flags (the registry is `WeakMap<Router, Map<string, number>>`).

### Post-hydration scratchpad rarely fires for RSC

The plugin honours `state.context.rsc` from the post-hydration scratchpad — but RSC apps typically `excludeContext: ["rsc"]` on the SSR JSON. With `rsc` stripped, the scratchpad has no entry, so register the plugin on the server only: on the client it runs the loader during hydration and logs a `warn` saying so. The skip path matters only when the bundler-specific Flight pipeline arranges to thread an already-resolved `ReactNode` through hydration. See [§11](#11-post-hydration-loader-skip).

### Coverage report appears empty in stdout

Vitest config uses `["text", { skipFull: true }]` — files at 100% coverage are omitted from the printed table. An empty `% Stmts` table means **all source files are at 100%**, not that coverage is missing. The full report is written to `coverage/` (lcov, json, json-summary).

## 14. End-to-end integration

For the full integration recipe — `@vitejs/plugin-rsc` setup, two-endpoint architecture (HTML + `/__rsc`), Flight injection via `rsc-html-stream`, client mount, and revalidation pattern — see the [**RSC Integration guide**](./RSC-Integration).

The reference implementation is [`examples/web/react/ssr-examples/ssr-rsc/`](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-rsc): Express server with dev/prod modes, three Server Components, Client Components for navigation and revalidation, plus a **27-scenario Playwright e2e suite** spanning initial HTML load, client navigation, revalidation roundtrip (happy path + in-flight defer), 404 routing, per-request isolation under concurrent load, `/__rsc` Flight content-type, loader-driven HTTP status (404/500), search-param flow, browser back/forward, interleaved-click abort, per-route Cache-Control, ETag absence on streamed responses, and the full Server Action lifecycle (form rendering → mutation → validation errors → `NotificationBanner` reflection via `state.context.rscAction`). The example wires `RevalidateButton` to `invalidate(router, "rsc")` and demonstrates the `cloneRouter + usePlugin + start` recipe per request.

## 15. Related

- [Data Loading](./Data-Loading) — overall data-loading patterns (router + store + UI)
- [@real-router/ssr-data-plugin](./ssr-data-plugin) — sibling plugin for plain JSON data
- [SSR Hydration](./SSR-Hydration) — `serializeRouterState` + `hydrateRouter` lifecycle
- [Plugin Architecture](./plugin-architecture) — `claimContextNamespace`, `addInterceptor`
