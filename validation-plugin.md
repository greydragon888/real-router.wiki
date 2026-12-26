# @real-router/validation-plugin

## 1. Overview

- **Name**: Validation Plugin
- **Package**: `@real-router/validation-plugin`
- **Purpose**: Opt-in runtime validation for all router operations. Adds descriptive error messages, argument shape checks, and structural consistency verification.
- **Typical scenarios**: Development builds where descriptive errors catch mistakes early; CI/test environments; any setup where runtime DX matters more than bundle size.

> **Clarification — two different kinds of validation:**
>
> | Plugin                              | What it validates                                                                                                                                                     | When it runs                                     |
> | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
> | `@real-router/validation-plugin`    | Router **API call arguments** — guards that `navigate()` receives a string, `buildPath()` receives valid params, etc. Structural consistency of the route tree.       | **Development only** — skip in production builds |
> | `@real-router/search-schema-plugin` | **URL search parameter content** — validates the **query channel** (`state.search`) against a Standard Schema V1 object on each route config. Strips or repairs invalid values. | **Both development and production**              |
>
> Use both together: `validation-plugin` catches developer mistakes at call sites; `search-schema-plugin` handles malformed URLs from real users at runtime.

## 2. Installation and Setup

```bash
npm install @real-router/validation-plugin
# or
pnpm add @real-router/validation-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { validationPlugin } from "@real-router/validation-plugin";

const router = createRouter(routes);
router.usePlugin(validationPlugin()); // register BEFORE start()
await router.start("/");
```

For production, leave it out. `usePlugin()` skips a falsy entry, so the build's development flag can gate the plugin inline:

```typescript
const router = createRouter(routes);

router.usePlugin(__DEV__ && validationPlugin());

await router.start("/");
```

`__DEV__` stands for a flag the build replaces with a constant, so the production build drops the plugin's code along with the call:

| Build                                          | Development flag                                   |
| ---------------------------------------------- | -------------------------------------------------- |
| Vite                                           | `import.meta.env.DEV`                              |
| Angular CLI                                    | `typeof ngDevMode === "undefined" \|\| ngDevMode`  |
| A bundler that replaces `process.env.NODE_ENV` | `process.env.NODE_ENV !== "production"`            |

Under the Angular CLI, `isDevMode()` turns the plugin off in production too, but it is a function call the build does not fold, so the plugin's code stays in the bundle.

The `combined` examples register it this way in every adapter: [React](../tree/master/examples/web/react/combined/src/router.ts), [Preact](../tree/master/examples/web/preact/combined/src/router.ts), [Solid](../tree/master/examples/web/solid/combined/src/router.ts), [Vue](../tree/master/examples/web/vue/combined/src/router.ts), [Svelte](../tree/master/examples/web/svelte/combined/src/main.ts) and [Angular](../tree/master/examples/web/angular/combined/src/router.ts).

## 3. What It Validates

| Namespace     | Validated operations                                                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routes        | `buildPath`, `matchPath`, `isActiveRoute`, `shouldUpdateNode`, `addRoute`, `removeRoute`, `updateRoute`, `forwardTo` targets and cycles                                                       |
| Options       | `limits` object shape, individual limit values; cross-field `warnListeners ≤ maxListeners`; `defaultRoute` callback return value (logger config is validated by core at construction, not here)    |
| Dependencies  | `setDependency` args, dependency name format, full store structure                                                                                                                            |
| Plugins       | Plugin count vs `maxPlugins` limit, plugin hook names                                                                                                                                         |
| Lifecycle     | Guard/hook handler type, count vs `maxLifecycleHandlers`; warns on a guard answering neither `true` nor `false`, and on an async guard in a synchronous check                                 |
| Navigation    | `navigate` args, `navigateToDefault` args, `NavigationOptions` shape, `params` validation (navigate, buildPath, canNavigateTo), `start` path validation; warns once per bag when a `defaultParams` / `defaultSearch` bag changed after registration, on the next `navigateToDefault` — which still uses the copy the router took at construction |
| State         | `makeState` args, `areStatesEqual` args                                                                                                                                                       |
| Event bus     | Listener count vs `maxListeners` — proactive `warn@20% / error@50%` on `subscribe` / `addEventListener` / `usePlugin` (a plugin's hooks)                                             |
| Retrospective | `forwardTo` param compatibility, async decoders/encoders, resolved limits are integers, limits consistency, static `defaultRoute` resolves to an existing route           |

Operation names above are the ones the **messages** print. The route-CRUD trio is not on the router object — reach it through `getRoutesApi` (see [addRoute](./addRoute)): `getRoutesApi(router).add(...)` / `.update(...)` / `.remove(...)` report as `[router.addRoute]` / `[router.updateRoute]` / `[router.removeRoute]`. Likewise `addEventListener` is a plugin-API door (`getPluginApi(router)`), both from `@real-router/core/api`.

## 4. Error Message Format

Errors this plugin raises itself follow a consistent format. Two spellings are not this — see the note below and §5:

```
[router.METHOD] descriptive message, got ${typeDescription}
```

Examples:

```
[router.navigate] params must be a plain object, got string
[router.navigate] param "id" is NaN — use a string, a boolean, a finite number, null, a Date, or an array or plain object of those.
[router.buildPath] route must be a non-empty string, got undefined
[router.updateRoute] route "nonexistent" does not exist
```

### Error Types

| Error type       | Semantics                                                          |
| ---------------- | ------------------------------------------------------------------ |
| `TypeError`      | Wrong argument type or structure                                   |
| `ReferenceError` | Resource not found (route, dependency)                             |
| `RangeError`     | Limit exceeded (maxPlugins, maxLifecycleHandlers, maxDependencies) |

A `forwardTo` target the route table does not hold is an `Error`, the class core
throws for it.

An argument a check cannot read — a getter, a `Proxy` trap or a revoked proxy
throws when the check reads it — is refused as a `TypeError` that names it, with
what the read threw as its `cause`: `[router.navigate] options cannot be read`.

Retrospective validation errors use `[validation-plugin]` prefix instead of `[router.METHOD]`: the pass runs over what is already registered, and no method was called.

The forward-chain checks are a third spelling: they hand the map to core's `resolveForwardChain`, so a cycle or an over-deep chain is refused by CORE, with core's own `[router]` prefix — on `add`, `replace` and `update` alike.

## 5. Retrospective Validation

When you register the plugin, it immediately validates the current state of the router:

```typescript
const router = createRouter([
  { name: "a", path: "/a", forwardTo: "b" },
  { name: "b", path: "/b/:id" },
]);

router.usePlugin(validationPlugin());
// throws here:
// [validation-plugin] validateForwardToConsistency: forwardTo target "b"
// requires params [id] not available in source route "a"
```

Route structure is **not** an example of this — core rejects a duplicate, nameless or dotted route name, an [absolute path](./Route#absolute-paths) that leaves out a param bound above it, a `forwardTo` cycle and a `forwardTo` that names no route at construction, before any plugin exists (`[router.addRoute] Duplicate route "home" in batch`), so `createRouter` throws and `usePlugin` is never reached. The retrospective pass covers what core lets through.

The retrospective pass validates:

- `forwardTo` param compatibility: the source's URL has every path param its target's URL needs, a param of the [root path](./setRootPath) included
- Decoders/encoders are synchronous — an async one registered before `usePlugin` is refused here, as `add`, `replace` and `update` refuse it once the plugin is installed
- Resolved limits are integers
- Limits consistency
- Static `defaultRoute` value resolves to a registered route
- Cross-field `Options` constraints (see [Cross-Field Constraints](./RouterOptions#cross-field-constraints))

`DefaultRouteCallback` is **not** invoked at registration time — its return value depends on dependencies that may not be set yet. Instead, the plugin registers a check at the `navigateToDefault:route` position, which core asks in `resolveDefault()` — so a callback returning a non-existent route name surfaces on the first `navigateToDefault()`, which rejects with an actionable error message rather than a generic `ROUTE_NOT_FOUND`.

If the pass fails, the plugin rolls back cleanly — it registers nothing, and a corrected retry is accepted — and the error propagates to your code.

## 6. Core Invariant Guards

Even **without** this plugin, core runs these invariant guards, and they always apply:

- **`subscribe(listener)`** — throws `TypeError` if listener is not a function. Includes hint: "For Observable pattern use observable(router) from @real-router/rx". `subscribeLeave(listener)` refuses a non-function the same way, without the hint.
- **`navigateToNotFound(path)`** — throws `TypeError` if path is provided but not a string. Prevents silent state corruption (`state.path = 42`).
- **`start(path)`** — throws `TypeError` if the path is not a string, checked **after** any browser-plugin interceptor override so location injection still wins. Turns a cryptic `codePointAt` crash deep in path-matcher into an actionable error.
- **`claimContextNamespace(namespace)`** (plugin API) — throws `CONTEXT_NAMESPACE_ALREADY_CLAIMED` when two plugins claim the same `state.context` namespace, and `TypeError` for a namespace that is not a non-empty string.
- **`subscribeChanges(handler)`** (routes API) — throws `TypeError` if handler is not a function.
- **`addEventListener(eventName, callback)`** (plugin API) — throws `TypeError` for an event name the router does not emit and for a callback that is not a function.
- **`addInterceptor(method, interceptor)`** (plugin API) — throws `TypeError` for a method that is not an interception point and for an interceptor that is not a function.
- **`addCheck(position, check)`** (plugin API) — throws `TypeError` for a position core does not ask and for a check that is not a function.
- **`addActivateGuard("")` / `addDeactivateGuard("")`** (lifecycle API) — throw `TypeError`: no navigation activates or deactivates the root node, so a guard there would never run.
- **`extendRouter(extensions)`** (plugin API) — throws `TypeError` unless the argument is a plain object.
- **channel guard** — a key the route declares as a **query** param (`/x?page`) supplied in the **path** bag. It **detects, never moves** the key.
  - `navigateToState` **rejects** with `WRONG_CHANNEL` (and emits `TRANSITION_ERROR`, exactly like its `ROUTE_NOT_FOUND` neighbour). It takes a ready-made `State`, and a hand-written one in the pre-M2 layout commits silently corrupt — the key sits in `state.params` and never reaches `state.path`, so `getState()` disagrees with the URL. `start()` commits through the same primitive, so this covers SSR hydration too; a state produced by core is channel-correct by construction, so healthy flows pay nothing.
  - `navigate`, `makeState` and `buildNavigationState` **throw** a `TypeError`, synchronously, on the caller's raw argument before interceptors. The legacy single-bag form `navigate("x", { page: 2 })` is no longer accepted — pass the value in `search`: `navigate("x", {}, { page: 2 })`. The throw is synchronous even on `navigate`, which otherwise reports failure through a rejected promise: this is an argument-shape defect at the API boundary, and a `.catch()` written for navigation failures must not swallow it.
  - The **predicates** (`buildPath` / `isActiveRoute` / `canNavigateTo`) are deliberately NOT guarded: an application asks them while it renders — is this link active, may this item be shown — their answer is read immediately and corrupts nothing, and throwing inside a render is not a trade this guard is worth. `canNavigateTo` still answers `false` for that shape, since `navigate` would throw.

    Accepted is not the same as honoured, and this is the part worth knowing: a query key left in the params bag is **ignored**. Measured on `/x?page` — `buildPath("x", { page: 2 })` returns `"/x"` while `buildPath("x", {}, { page: 2 })` returns `"/x?page=2"`; against an active `/x?page=2`, `isActiveRoute("x", { page: 2 }, undefined, false, false)` — the arm that compares the query — answers `false` where the same value in `search` answers `true`. Bare core neither throws nor warns, it hands back a URL missing what you passed; with this plugin installed, `buildPath` and `isActiveRoute` log a warning through the router's logger naming the route and the key, once per route and key:

    ```text
    [router] Route "x" declares `page` as a query param, but it was given in the
    `params` bag — the path channel. `router.buildPath` prints the URL without it
    and `router.isActiveRoute` does not compare it with the page's query, while
    `router.navigate` throws on the same arguments. Pass it in `search` instead.
    ```

    The producers reject this shape outright, and an adapter's link renders no `href` for it and logs why, so it survives only where the application calls a predicate itself.
  - `undefined` is not a mis-channel (`navigate("x", { page: undefined })` — the documented persistent-key removal marker), and a name that occupies both a path slot and a query twin (`/items/:id?id`) stays legitimately path-owned.

## 6a. The mode gate's diagnostic

Core always applies one rule, in every `queryParamsMode` and from both
directions: **a key the mode does not PRINT does not enter `state.search`.**
Under `default` / `strict` an undeclared query key is dropped rather than
published beside a path that cannot show it. The rule reads key names, not
values: a value the query format prints as no key, or a key a route's
`encodeParams` leaves out, still reaches `state.search` with nothing in
`state.path` — [§6b](#6b-the-codec-round-trip-diagnostic) reports a key a codec
loses.

Bare core drops it **silently**. This plugin makes it visible:

```text
[router] Query key "sort" is not declared on route "search" (`?sort`), so the
current `queryParamsMode` will not print it — it was dropped from
`state.search` rather than published beside a `state.path` that cannot show it.
Declare it on the route path, or use `queryParamsMode: "loose"` to keep
undeclared keys. A `defaultSearch` entry for "sort" is dead config in this mode
for the same reason.
```

- Emitted once per **route + key** — the gate runs on every navigation and every
  `matchPath`, so an un-deduped warning would flood the console on a revisit.
- Raised by **every** producer, the predicates included — `navigate`,
  `buildNavigationState`, `makeState`, `matchPath`, and also `buildPath`,
  `canNavigateTo` and `isActiveRoute`. So a `<Link>` render can raise it, and
  that is deliberate: unlike the channel guard in §6, which scans every render
  for a mistake that is usually absent, this one speaks only when a key was
  actually dropped — meaning the URL `buildPath` just returned is missing what
  you asked for. The warning is about the answer you already have.
- Names the **route and the key**, not the producer. With one warning per
  route + key, three call sites sharing the same mistake produce a single line,
  so a producer name would credit whichever ran first and say nothing about the
  rest. Your devtools stack trace points at the actual call site.
- Covers both ways to hit it: a caller's undeclared key, and a `defaultSearch`
  entry for one — **dead config** in these modes, since the default is dropped
  along with the key. One message, because core cannot tell them apart at the
  drop and a guess would be worse than the plain fact.
- **Warns, never throws.** `queryParamsMode` is a serialization option, not an
  error policy; promoting it to one would give three behaviours for a single
  rule. See [RouterOptions](./RouterOptions#queryparamsmode) for the mode table.
- **Goes through the router's logger**, channel `router`, so the `logger`
  option applies to it as to any router warning: `level: "error-only"` or
  `"none"` keeps it off the console.
- **Silent under the default mode.** `queryParamsMode` defaults to `"loose"`,
  which prints undeclared keys — nothing is dropped, so the gate has nothing to
  report. Measured: under `loose` an undeclared `sort` survives into
  `state.search` and `buildPath` prints `/search?sort=asc` with no warning;
  under `default` and `strict` the same call yields `/search` and raises the
  message above. This diagnostic is therefore only reachable once you opt into
  a stricter mode.

Core also has structural guards for the constructor (route structure, dependency object, options shape) and plugin registration. These are not DX validation — they prevent the router from entering an invalid internal state.

**Beyond these guards, core does not validate navigation arguments** (`navigate`, `buildPath`, etc.) without this plugin — invalid arguments produce native JavaScript errors or are silently accepted. In particular, this plugin additionally rejects param **values** that cannot round-trip through a URL path — `Symbol` / `BigInt`, and NUL / C0 / DEL control characters — with actionable messages. Bare core accepts a Symbol path-param silently (the raw Symbol is kept in `state.params` and the path never matches back) and percent-encodes control characters into `state.path` (`%00`).

## 6b. The codec round-trip diagnostic

`navigate` takes params in the form a route's `decodeParams` returns and never
runs the decoder; a reload of the same URL does. So a link and a reload commit
the same state only while `decodeParams` undoes `encodeParams` and adds no key —
the third rule of [Custom Parameter Serialization](./recipes#custom-parameter-serialization).
Bare core does not check it. This plugin does: for each state `navigate`,
`navigateToDefault` or `buildNavigationState` builds on a route with a codec, it reloads the state's
URL through `matchPath`, under the router's own options — the router's query
formats parse it, `decodeParams` and the `forwardState` interceptors run, the
route's defaults merge, and the state they make is printed through
`encodeParams` — and compares the answer with the state, key by key.

A decoder that derives a key — `({ params, search }) => ({ params: { ...params,
kind: "car" }, search })` on `/cars/:slug` — commits `{ slug }` after a link and
`{ slug, kind }` after a reload, and the first such `navigate` logs:

```text
[router] Route "cars": its codec adds "kind" to state.params, so a link commits
a state without it and a reload of the same URL commits one with it. Derive
"kind" in a forwardState interceptor instead: navigate and matchPath both run
it.
```

- Names the **route, the channel and the key**, and what the round trip did:
  the codec **adds** a key, **changes** a value, or **drops** a path slot or a
  query key. A message about a changed or dropped key ends with what to
  change. A path slot the decoder leaves out and the encoder does not fill in
  makes the reload throw instead, which has a message of its own below.
- **A value compares by the rule [`areStatesEqual`](./areStatesEqual)
  compares values by**, so `42` and `"42"` are one value, and a `Date` decoded
  into a fresh `Date` of the same instant is not reported. An object comes back
  only when the encoder also prints it as it printed the given value. One finer
  than the piece the encoder prints for it — a `Date` with a time under a day
  codec — is reported with a hint to pass the value `decodeParams` returns for
  that piece; one that two reloads of the same URL never decode alike, with a
  hint to give it a key.
- **The reload is the URL's own.** The decoder gets the path slots the URL
  prints, the parent route's and the root's included, each as a string, and no
  other params key. A decoder that rebuilds `params` from its own slot alone
  leaves out the parent's slot on a child route, and the state it makes does not
  print: the reload throws `[router.buildPath] Missing required param 'shopId'`,
  and the plugin reports that. Spread the rest:
  `{ ...params, id: Number(params.id) }`.
  A key the route declares nowhere is never reported as dropped: no URL carries
  it (see [Route](./Route#a-key-declared-nowhere-does-not-round-trip)). Under
  the default `numberFormat: "auto"`, `"2"` comes back as `2`. A value the
  query format prints as no key, such as an empty array or `null` under
  `nullFormat: "hidden"`, is reported as the format's loss, not the codec's,
  unless `decodeParams` or `defaultSearch` gives it back. A list holding `null`
  beside a value comes back without the `null` under `nullFormat: "hidden"` or
  `arrayFormat: "comma"`, and that is still reported as the codec's.
- **A key the `forwardState` interceptors add is theirs.** A key a reload adds
  is not reported when the interceptors, run once more over the reload without
  the keys it adds, give it back alike. A key an interceptor derives from one
  the codec adds is reported beside it; deriving the codec's key in an
  interceptor too, as the message advises, removes both warnings. Anything else
  an interceptor does differently on a reload is reported as the codec's.
- **The interceptors run again** on the reload, once more when it adds keys,
  and once more when an object prints alike without comparing equal, and their
  side effects run with them — search-schema-plugin's `onError` and its
  development `logger.error` report among them.
- **Raised by the committing producers only** — `navigate`,
  `navigateToDefault` and `buildNavigationState`. `buildPath`, `isActiveRoute`, `canNavigateTo` and
  `matchPath` raise nothing.
- **Once per route + channel + key, per router**, like §6a: a second
  `navigate` to the route with another value says nothing; a second router, a
  clone, or a registration after `teardown()` reports again.
- **Goes through the router's logger**, channel `router`, so the `logger`
  option applies to it as to any router warning: `level: "error-only"` or
  `"none"` keeps it off the console.
- **A reload that throws is reported**, once per route, under the route of
  the link, with what it threw as the warning's argument. The decoder can throw
  there, an interceptor can, the encoder can as it prints what they made, and so
  can a check that refuses what they return, this plugin's included. A state
  without a path param its route declares throws there too. Nothing else of that
  state is judged. A route `day` whose decoder refuses what its encoder prints
  logs:

  ```text
  [router] Route "day": a reload of the URL a link builds throws. The reload
  runs decodeParams and the forwardState interceptors over that URL, then prints
  the state they make through encodeParams; the error follows.
  ```

  The message names the half of the codec the route has. An encoder with no
  decoder, one that calls `params.day.toISOString()` on the URL's string, say,
  logs:

  ```text
  [router] Route "day": a reload of the URL a link builds throws. The reload
  runs the forwardState interceptors over that URL, then prints the state they
  make through encodeParams, with no decodeParams to undo it; the error follows.
  ```

- **A URL the route's own decoder declines is reported**, once per route. A
  navigation by name runs no decoder, so `navigate("user", { id: "abc" })` opens
  the page also when `decodeParams` of `user` answers [`noMatch()`](./noMatch)
  for `/users/abc`, while a reload of that page matches no route:

  ```text
  [router] Route "user": its decodeParams answers noMatch() for "/users/abc",
  the URL a link builds, so a reload of that URL matches no route. Navigate with
  params whose URL decodeParams takes, or have it take every URL a link to the
  route builds.
  ```

  With a catch-all route the message names the route the reload opens instead:
  `so a reload of that URL goes to a catch-all and opens route "notFound"`.

- **Never fails the navigation.** A codec or an interceptor that throws later
  in the check is skipped, and the navigation commits as it would without the
  plugin.
- **Not judged:** a state whose URL matches no route or another route, unless
  the route's own decoder declines that URL — `/users/new` beside `/users/:id`
  is not reported.
- **Blind to an encoder that drops a slot.** An `encodeParams` that rebuilds
  `params` from its own slot alone fails earlier: `navigate` builds the URL
  before it reaches the check and throws
  `[router.buildPath] Missing required param 'shopId'`.
- **Judged before the commit.** On the navigation that removes a param an
  interceptor carries over from the state the router is on —
  persistent-params-plugin's included — the interceptors still carry its
  previous value. A key the codec adds with that same value goes unreported,
  where the URL leaves a default out, a key can be reported though a reload
  after the commit matches the state, and the reload can throw on the value
  the navigation removes.

## 7. API

### `validationPlugin()`

```typescript
declare function validationPlugin<
  Dependencies extends DefaultDependencies = DefaultDependencies,
>(): PluginFactory<Dependencies>;
```

Returns a `PluginFactory` to pass to `router.usePlugin()`. Takes no arguments — the type parameter is inferred and normally never written out.

The dependency map is a type parameter so the factory carries **your** `D` rather than the `object` default. `keyof object` is `never`, so a bare `PluginFactory` types `getDependency` as `(key: never) => never`, which TypeScript 7 refuses to assign where `PluginFactory<D>` is expected for any `D` with an index signature — `usePlugin(validationPlugin())` would stop compiling for a consumer whose dependencies are `Record<string, T>`.

Throws `RouterError("VALIDATION_PLUGIN_AFTER_START")` if the router is already active. Always register before `router.start()`.

Throws `RouterError("VALIDATION_PLUGIN_ALREADY_INSTALLED")` if the plugin is already installed on the router. A second installation would register every check and diagnostic kind a second time, so a call that passes would run each check twice and each warning would print once per installation. Registering again **after** `teardown()` is fine.

```typescript
const remove = router.usePlugin(validationPlugin());

// Throws VALIDATION_PLUGIN_ALREADY_INSTALLED
router.usePlugin(validationPlugin());

// Fine — after teardown the router takes an installation again
remove();
router.usePlugin(validationPlugin());
```

A clone needs no registration of its own. [`cloneRouter`](./clone) re-runs the base's plugin factories, so the per-request clone an SSR scope creates arrives validated, and calling `usePlugin(validationPlugin())` on it is refused for the same reason.

## See Also

- [RouterOptions](./RouterOptions) — Router configuration
- [Plugin Architecture](./plugin-architecture) — How plugins work
- [search-schema-plugin](./search-schema-plugin) — Runtime URL search param validation (runs in production)
