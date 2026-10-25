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
> | `@real-router/search-schema-plugin` | **URL search parameter content** — validates the **query channel** (`state.search`, plus any key `state.params` holds that the route does not declare as a path slot) against a Standard Schema V1 object on each route config. Strips or repairs invalid values. | **Both development and production**              |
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

For production, skip the plugin:

```typescript
const router = createRouter(routes);

if (process.env.NODE_ENV !== "production") {
  router.usePlugin(validationPlugin());
}

await router.start("/");
```

## 3. What It Validates

| Namespace     | Validated operations                                                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routes        | `buildPath`, `matchPath`, `isActiveRoute`, `shouldUpdateNode`, `addRoute`, `removeRoute`, `updateRoute`, `forwardTo` targets and cycles                                                       |
| Options       | `limits` object shape, individual limit values; cross-field `warnListeners ≤ maxListeners`; `defaultRoute` callback return value (logger config is validated by core at construction, not here)    |
| Dependencies  | `setDependency` args, dependency name format, full store structure                                                                                                                            |
| Plugins       | Plugin count vs `maxPlugins` limit, `addInterceptor` args (method enum + function type)                                                                                                       |
| Lifecycle     | Guard/hook handler type, count vs `maxLifecycleHandlers`; warns on a guard answering neither `true` nor `false`, and on an async guard in a synchronous check                                 |
| Navigation    | `navigate` args, `navigateToDefault` args, `NavigationOptions` shape, `params` validation (navigate, buildPath, canNavigateTo), `start` path validation                                       |
| State         | `makeState` args, `areStatesEqual` args                                                                                                                                                       |
| Event bus     | Event name format, listener args, listener count vs `maxListeners` — proactive `warn@20% / error@50%` on `subscribe` / `addEventListener` / `usePlugin` (a plugin's hooks)          |
| Retrospective | Existing route tree integrity, `forwardTo` consistency, decoder/encoder types, dependency store structure, limits consistency, static `defaultRoute` resolves to an existing route           |

Operation names above are the ones the **messages** print. The route-CRUD trio is not on the router object — reach it through `getRoutesApi` (see [addRoute](./addRoute)): `getRoutesApi(router).add(...)` / `.update(...)` / `.remove(...)` report as `[router.addRoute]` / `[router.updateRoute]` / `[router.removeRoute]`. Likewise `addEventListener` is a plugin-API door (`getPluginApi(router)`), both from `@real-router/core/api`.

## 4. Error Message Format

Errors this plugin raises itself follow a consistent format. Two spellings are not this — see the note below and §5:

```
[router.METHOD] descriptive message, got ${typeDescription}
```

Examples:

```
[router.navigate] params must be a plain object, got string
[router.buildPath] route must be a non-empty string, got undefined
[router.addEventListener] Invalid event name: badEvent. Must be one of: $start, $stop, $$start, $$leaveApprove, $$cancel, $$success, $$error
[router.updateRoute] route "nonexistent" does not exist
```

### Error Types

| Error type       | Semantics                                                          |
| ---------------- | ------------------------------------------------------------------ |
| `TypeError`      | Wrong argument type or structure                                   |
| `ReferenceError` | Resource not found (route, dependency)                             |
| `RangeError`     | Limit exceeded (maxPlugins, maxLifecycleHandlers, maxDependencies) |

Retrospective validation errors use `[validation-plugin]` prefix instead of `[router.METHOD]`.

The forward-chain checks are a third spelling: they hand the map to core's `resolveForwardChain`, so a cycle or an over-deep chain is refused by CORE, with core's own `[router]` prefix ([#2456](https://github.com/greydragon888/real-router/issues/2456)) — on `add`, `replace` and `update` alike.

## 5. Retrospective Validation

When you register the plugin, it immediately validates the current state of the router:

```typescript
const router = createRouter([{ name: "home", path: "/" }, { name: "a", path: "/a", forwardTo: "ghost" }]);

router.usePlugin(validationPlugin());
// throws here:
// [validation-plugin] validateForwardToConsistency: forwardTo target "ghost"
// does not exist in tree (source route: "a")
```

Duplicate route names are **not** an example of this — core rejects them at construction, before any plugin exists (`[router.addRoute] Duplicate route "home" in batch`), so `createRouter` throws and `usePlugin` is never reached. The retrospective pass covers what core lets through.

The retrospective pass validates:

- Existing route tree integrity (structure; duplicates are core's job, see above)
- `forwardTo` target existence and param compatibility
- Decoder/encoder types (must be sync functions)
- Dependency store structure
- Limits consistency
- Static `defaultRoute` value resolves to a registered route
- Cross-field `Options` constraints (see [Cross-Field Constraints](./RouterOptions#cross-field-constraints))

`DefaultRouteCallback` is **not** invoked at registration time — its return value depends on dependencies that may not be set yet. Instead, the plugin installs a runtime hook (`RouterValidator.options.validateResolvedDefaultRoute`) that core calls from `resolveDefault()` — so a callback returning a non-existent route name surfaces on the first `navigateToDefault()` / `start()` fallback with an actionable error message, not a generic `ROUTE_NOT_FOUND`.

If the pass fails, the plugin rolls back cleanly (`ctx.validator = null`), and the error propagates to your code.

## 6. Core Invariant Guards

Even **without** this plugin, core runs five invariant guards that always apply:

- **`subscribe(listener)`** — throws `TypeError` if listener is not a function. Includes hint: "For Observable pattern use observable(router) from @real-router/rx".
- **`navigateToNotFound(path)`** — throws `TypeError` if path is provided but not a string. Prevents silent state corruption (`state.path = 42`).
- **`start(path)`** — throws `TypeError` if the path is not a string, checked **after** any browser-plugin interceptor override so location injection still wins. Turns a cryptic `codePointAt` crash deep in path-matcher into an actionable error.
- **`claimContextNamespace(namespace)`** (plugin API) — throws `CONTEXT_NAMESPACE_ALREADY_CLAIMED` when two plugins claim the same `state.context` namespace.
- **channel guard** — a key the route declares as a **query** param (`/x?page`) supplied in the **path** bag. It **detects, never moves** the key.
  - `navigateToState` **rejects** with `WRONG_CHANNEL` (and emits `TRANSITION_ERROR`, exactly like its `ROUTE_NOT_FOUND` neighbour). It takes a ready-made `State`, and a hand-written one in the pre-M2 layout commits silently corrupt — the key sits in `state.params` and never reaches `state.path`, so `getState()` disagrees with the URL. `start()` commits through the same primitive, so this covers SSR hydration too; a state produced by core is channel-correct by construction, so healthy flows pay nothing.
  - `navigate`, `makeState` and `buildNavigationState` **throw** a `TypeError`, synchronously, on the caller's raw argument before interceptors. The legacy single-bag form `navigate("x", { page: 2 })` is no longer accepted — pass the value in `search`: `navigate("x", {}, { page: 2 })`. The throw is synchronous even on `navigate`, which otherwise reports failure through a rejected promise: this is an argument-shape defect at the API boundary, and a `.catch()` written for navigation failures must not swallow it.
  - The **predicates** (`buildPath` / `isActiveRoute` / `canNavigateTo`) are deliberately NOT guarded: they run on every `<Link>` render, their answer is read immediately and corrupts nothing, and throwing inside a render across six adapters is not a trade this guard is worth. An explicit `search` value still beats a params-bag twin there.

    Accepted is not the same as honoured, and this is the part worth knowing: a query key left in the params bag is **ignored**, silently, with or without this plugin. Measured on `/x?page` — `buildPath("x", { page: 2 })` returns `"/x"` while `buildPath("x", {}, { page: 2 })` returns `"/x?page=2"`; `isActiveRoute("x", { page: 2 })` answers `false` against an active `/x?page=2`. No throw, no warning, just a URL missing what you passed. The producers reject this shape outright, so it survives only on the predicate path — which is exactly where an `href` is built.
  - `undefined` is not a mis-channel (`navigate("x", { page: undefined })` — the documented persistent-key removal marker), and a name that occupies both a path slot and a query twin (`/items/:id?id`) stays legitimately path-owned.

## 6a. The mode gate's diagnostic

Core always applies one rule, in every `queryParamsMode` and from both
directions: **a key the mode does not PRINT does not enter `state.search`.** So
`state.search` only ever carries what `state.path` shows — under `default` /
`strict` an undeclared query key is dropped rather than published beside a path
that cannot show it.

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
- **Silent under the default mode.** `queryParamsMode` defaults to `"loose"`,
  which prints undeclared keys — nothing is dropped, so the gate has nothing to
  report. Measured: under `loose` an undeclared `sort` survives into
  `state.search` and `buildPath` prints `/search?sort=asc` with no warning;
  under `default` and `strict` the same call yields `/search` and raises the
  message above. This diagnostic is therefore only reachable once you opt into
  a stricter mode.

Core also has structural guards for the constructor (route structure, dependency object, options shape) and plugin registration. These are not DX validation — they prevent the router from entering an invalid internal state.

**Beyond these guards, core does not validate navigation arguments** (`navigate`, `buildPath`, etc.) without this plugin — invalid arguments produce native JavaScript errors or are silently accepted. In particular, this plugin additionally rejects param **values** that cannot round-trip through a URL path — `Symbol` / `BigInt`, and NUL / C0 / DEL control characters — with actionable messages. Bare core accepts a Symbol path-param silently (the raw Symbol is kept in `state.params` and the path never matches back) and percent-encodes control characters into `state.path` (`%00`).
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

Throws `RouterError("VALIDATION_PLUGIN_ALREADY_INSTALLED")` if the router already carries a validator. A router holds exactly one: with two registrations the first `teardown` to run switches validation off while a plugin is still registered, so the second registration is refused instead of overwriting the first. Registering again **after** `teardown()` is fine — the slot is empty by then.

```typescript
const remove = router.usePlugin(validationPlugin());

// Throws VALIDATION_PLUGIN_ALREADY_INSTALLED
router.usePlugin(validationPlugin());

// Fine — the slot is empty again
remove();
router.usePlugin(validationPlugin());
```

A clone needs no registration of its own. [`cloneRouter`](./clone) re-runs the base's plugin factories, so the per-request clone an SSR scope creates arrives validated, and calling `usePlugin(validationPlugin())` on it is refused for the same reason.

### `RouterValidator` type

```typescript
import type { RouterValidator } from "@real-router/validation-plugin";
```

The full validator interface that core calls into. Namespaced by concern: `routes`, `navigation`, `state`, `lifecycle`, `dependencies`, `plugins`, `options`, `eventBus`. Useful for building custom validators or testing.

## See Also

- [RouterOptions](./RouterOptions) — Router configuration
- [Plugin Architecture](./plugin-architecture) — How plugins work
- [search-schema-plugin](./search-schema-plugin) — Runtime URL search param validation (runs in production)
