# State

## Overview

The `State` interface represents the current navigation state of the router. It contains information about the active route, its parameters, and the computed URL path.

## Type Definition

```typescript
interface State<
  P extends Params = Params,
  S extends SearchParams = SearchParams,
> {
  name: string;
  params: P;   // path channel  — the /:id slots
  search: S;   // query channel — the ?name params
  path: string;
  transition: TransitionMeta;
  context: StateContext & Record<string, unknown>;
}
```

The two parameter channels are **separate and never mixed**: `params` holds the path slots (`/user/:id`), `search` the query (`/catalog?q`), and the router never moves a key between them. `state.path` prints what the two channels hold, except a value the query format prints as no key (`[]`, `null` under `nullFormat: "hidden"`), a key a route's `encodeParams` leaves out, and a `params` key the route declares nowhere — those stay in the state alone ([RouterOptions](./RouterOptions#queryparamsmode), [Route](./Route#a-key-declared-nowhere-does-not-round-trip)).

## Properties

| Property     | Type                                    | Required | Description                                                           |
| ------------ | --------------------------------------- | -------- | --------------------------------------------------------------------- |
| `name`       | `string`                                | Yes      | Route name (dot-separated for nested routes, e.g., `"users.profile"`) |
| `params`     | `P extends Params`                      | Yes      | **Path** parameters — the `/:id` slots of the route pattern           |
| `search`     | `S extends SearchParams`                | Yes      | **Query** parameters — the `?name` params. Always present: a frozen `{}` when the route has none |
| `path`       | `string`                                | Yes      | Computed URL path for this state, query string included               |
| `transition` | `TransitionMeta`                        | Yes      | Transition details after successful navigation (deeply frozen)        |
| `context`    | `StateContext & Record<string, unknown>` | Yes      | Plugin-extensible per-state data, populated via claim-based API       |

## State Context

The `context` field is a required property on every `State` object. It is always present as at least `{}` (empty object). Plugins attach per-navigation data to it via the [`claimContextNamespace`](./plugin-architecture#state-context-and-claimcontextnamespace) API.

Unlike every other field — `name`, `params`, `search`, `path`, `transition` — the `context` object itself is **not frozen**. This is intentional -- plugins can attach data to it without cloning the entire state object.

### StateContext Interface

`StateContext` is an empty interface that plugins extend via module augmentation:

```typescript
// Empty at baseline — extended by plugins
interface StateContext {}
```

The `State.context` type is `StateContext & Record<string, unknown>`, which means:
- **With augmentation**: typed namespaces (e.g., `state.context.navigation` has a known shape)
- **Without augmentation**: any string key is allowed (for inline plugins, tests, or plugins that skip augmentation)

### Module Augmentation Pattern

Each plugin that writes to `state.context` declares its namespace via `declare module "@real-router/core/types"`:

```typescript
// In @real-router/navigation-plugin
declare module "@real-router/core/types" {
  interface StateContext {
    navigation?: NavigationMeta;
  }
}

// In @real-router/browser-plugin
declare module "@real-router/core/types" {
  interface StateContext {
    browser?: BrowserContext;
  }
}

// In @real-router/memory-plugin
declare module "@real-router/core/types" {
  interface StateContext {
    memory?: MemoryContext;
  }
}

// In @real-router/persistent-params-plugin
declare module "@real-router/core/types" {
  interface StateContext {
    persistentParams?: Params;
  }
}

// In @real-router/ssr-data-plugin
declare module "@real-router/core/types" {
  interface StateContext {
    data?: unknown;
    ssrDataMode?: SsrMode;
    ssrDataDeferred?: Record<string, Promise<unknown>>;
    ssrDataDeferredKeys?: string[];
  }
}

// In @real-router/rsc-server-plugin
declare module "@real-router/core/types" {
  interface StateContext {
    rsc?: ReactNode;
    rscAction?: RscActionResult;
    ssrRscMode?: RscSsrMode;
  }
}
```

`browser-plugin` and `navigation-plugin` both also declare `url?: UrlContext`; they are mutually exclusive at runtime, so only one writes to this namespace.

Import the plugin package to activate the augmentation -- after that, `state.context.<namespace>` is type-safe:

```typescript
import "@real-router/navigation-plugin";
import "@real-router/memory-plugin";

router.subscribe(({ route }) => {
  route.context.navigation?.direction; // "forward" | "back" | "unknown" -- typed
  route.context.memory?.historyIndex;  // number -- typed
});
```

### Reading Context in Components

```typescript
// React example
import { useRoute } from "@real-router/react";
import "@real-router/navigation-plugin"; // activate type augmentation

function TransitionInfo() {
  const { route } = useRoute();

  const navContext = route?.context.navigation;
  if (!navContext) return null;

  return (
    <div>
      <p>Navigation type: {navContext.navigationType}</p>
      <p>Direction: {navContext.direction}</p>
      <p>User initiated: {navContext.userInitiated ? "yes" : "no"}</p>
    </div>
  );
}
```

### Built-in Context Namespaces

| Namespace          | Plugin                                                               | Type                                                                              | Description                                 |
| ------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------- |
| `navigation`       | `@real-router/navigation-plugin`                                     | `NavigationMeta` (navigationType, userInitiated, direction, sourceElement, info?) | Navigation API metadata                     |
| `browser`          | `@real-router/browser-plugin`                                        | `BrowserContext` ({ source: "popstate" \| "navigate", direction: "back" \| "forward" })                            | Whether navigation came from popstate or code |
| `url`              | `@real-router/browser-plugin` **or** `@real-router/navigation-plugin` (mutually exclusive) | `UrlContext` ({ hash, hashChanged })                                | URL fragment (decoded, no leading `#`) and hash-only-nav signal. See [Hash](Hash). |
| `memory`           | `@real-router/memory-plugin`                                         | `MemoryContext` ({ direction, historyIndex })                                      | Memory history direction and index          |
| `persistentParams` | `@real-router/persistent-params-plugin`                              | `Params`                                                                           | Snapshot of current persistent parameters   |
| `data`             | `@real-router/ssr-data-plugin`                                       | `unknown`                                                                          | Loader result from SSR data loading         |
| `ssrDataMode` | `@real-router/ssr-data-plugin` | `SsrMode` (`"full" \| "data-only" \| "client-only"`) | SSR mode of the route; read it with `getSsrDataMode` |
| `ssrDataDeferred` | `@real-router/ssr-data-plugin` | `Record<string, Promise<unknown>>` | Promises of a `defer()` payload |
| `ssrDataDeferredKeys` | `@real-router/ssr-data-plugin` | `string[]` | Keys of those promises, for client-side hydration |
| `rsc` | `@real-router/rsc-server-plugin` | `ReactNode` | Loader result from RSC loading |
| `ssrRscMode` | `@real-router/rsc-server-plugin` | `RscSsrMode` (`"full" \| "client-only"`) | SSR mode of the route; read it with `getSsrRscMode` |
| `rscAction` | `@real-router/rsc-server-plugin` (`rscActionPluginFactory`) | `RscActionResult` ({ returnValue?, formState? }) | Server Action result |

## Related Types

### Params

The path channel — path slots and app-level data. Its values are **state values**:

```typescript
interface Params {
  [key: string]: ParamValue;
}

// A JSON primitive, a Date, a plain object of state values, an array of any of
// those, or undefined. An array holds no undefined, which JSON would print as null.
type ParamValue = ParamLeaf | ParamLeaf[] | undefined;
type ParamLeaf = string | number | boolean | null | Date | Params; // not exported
```

A state value is what a route's `decodeParams` may return. A URL holds less — a
path slot is a string, a query value a [`SearchParamValue`](#searchparams) — and
a route codec converts between the two
([Custom Parameter Serialization](recipes#custom-parameter-serialization));
without one, a `Date` or an object does not survive the trip through the URL.

So a value read where a `string` is expected needs a narrowing, or a cast when
the route fixes its type:

```typescript
const q = router.getState()?.search.q;
const text = typeof q === "string" ? q : "";
```

**`state.params` never contains `undefined` values.** After `router.navigate(name, { a: 1, b: undefined })`, reading `state.params` gives `{ a: 1 }` — the `"b"` key is absent (`"b" in state.params === false`). This keeps `state.params` consistent with the resulting URL: if the parameter is not in the URL, it is not in `state.params` either.

This contract is enforced at the `@real-router/core` boundary via `normalizeParams`. It applies to user-provided `params` and to params added by plugin interceptors on `forwardState`.

| Value in input | `state.params` after navigation |
| -------------- | ------------------------------- |
| `undefined`    | key absent                      |
| `null`         | `null` (present)                |
| `""`           | `""` (present, empty string)    |
| `0`, `false`   | preserved (falsy-defined)       |

See [Params Contract in core README](https://github.com/greydragon888/real-router/blob/master/packages/core/README.md#params-contract) for the full type → URL → `state.params` mapping.

### SearchParams

The query channel — every key the route declares with `?`. Its values are state
values too:

```typescript
type SearchParams = Record<string, ParamValue>;
```

What the URL parser produces for it is narrower, and it is what a route's
`decodeParams` receives:

```typescript
type SearchParamPrimitive = string | number | boolean | null;
type SearchParamValue = SearchParamPrimitive | SearchParamPrimitive[];

// What decodeParams receives: the URL's own values
type UrlChannels = ParamsSearch<
  Record<string, string>, // path slots, as the matcher captured them
  Record<string, SearchParamValue | undefined> // query values, as the parser typed them
>;
```

`state.search` is always present, and it is a **frozen empty object** when the route declares no query params or none were supplied:

```typescript
const routes = [{ name: "catalog", path: "/catalog?q&sort" }];

await router.navigate("catalog", {}, { q: "shoes", sort: "price" });
router.getState()?.params; // {} — no path slots on this route
router.getState()?.search; // { q: "shoes", sort: "price" }
router.getState()?.path;  // "/catalog?q=shoes&sort=price"

await router.navigate("user", { id: "42" }); // path: "/user/:id"
router.getState()?.params; // { id: "42" }
router.getState()?.search; // {} — frozen, always present
```

Values arriving **from a URL are parsed**: `/c?page=2&flag=true&tag=a&tag=b` gives `page: 2` (number), `flag: true` (boolean) and `tag: ["a", "b"]` (a repeated key becomes an array). Values passed **to `navigate` keep whatever the caller supplied**. So the same location can be described by `2` or `"2"` depending on how you arrived — comparisons (`areStatesEqual`, `isActiveRoute`) treat a value and its printed form as equal for exactly this reason.

### TransitionMeta

Metadata about the last transition, written at the commit of every successful navigation:

```typescript
interface TransitionMeta {
  phase: TransitionPhase; // "deactivating" | "activating"
  reason: TransitionReason; // "success" | "blocked" | "cancelled" | "error"
  reload?: boolean; // true after navigate(..., { reload: true })
  replace?: boolean; // true after navigate(..., { replace: true }) — also set on navigateToNotFound and auto-force from UNKNOWN_ROUTE
  redirected?: boolean; // true ONLY if the caller passed { redirected: true } — core never sets it
  from?: string; // Previous route name (undefined on first navigation)
  blocker?: string; // Reserved — not yet populated by core
  segments: {
    deactivated: string[]; // Route segments that were deactivated (frozen)
    activated: string[]; // Route segments that were activated (frozen)
    intersection: string; // Common ancestor segment
  };
}
```

The `replace`, `reload`, and `redirected` flags are **portable across URL plugins**: every `router.subscribe(...)` listener can read them under `@real-router/browser-plugin`, `@real-router/hash-plugin`, `@real-router/navigation-plugin`, `@real-router/memory-plugin`, or no plugin at all. They reflect what the caller passed in `NavigationOptions`. `replace` — and only `replace` — is additionally auto-forced by core, in `forceReplaceFromUnknown` and `navigateToNotFound`; `redirected` is never set by the router at all. For browser-classified types like `traverse` (back/forward), read [`state.context.navigation.navigationType`](Navigation-Plugin) instead — that signal is `@real-router/navigation-plugin` specific and complements the core flags rather than replacing them. See [Core vs plugin signals](Navigation-Plugin#6b-state-context-statecontextnavigation).

The `transition` field and its nested objects are **deeply frozen**. Transition timing is available via `@real-router/logger-plugin`.

**`transition` is present before the commit too, so a guard's `toState.transition` is safe to read.** It used to be absent there, so `toState.transition.reload` threw — the field itself read as `undefined`, and the nested access is what failed.

What it holds depends on the arc, and a guard must not assume:

- **Ordinary navigation.** The pending `toState` a `canActivate` / `canDeactivate` guard receives — and the one `canNavigateTo()` builds — carries a neutral default: `phase: "activating"`, `reason: "success"`, empty `segments`, no optional flags. That means "no transition information yet", not a claim that anything succeeded. The real metadata arrives on the state the navigation commits — a second object, the one `getState()` returns afterwards; the `toState` a guard holds keeps the default.
- **The 404 arc.** `navigateToNotFound` builds its state by hand with real metadata and hands it to `canDeactivate` before any commit, so there a guard sees `replace: true`, a `from`, and populated `segments`. This is the arc a URL plugin drives from a `popstate` handler, so it is not exotic.

The practical rule: **do not use `transition` to decide whether you are pre-commit or post-commit, and do not read `segments` in a guard** — empty means "unknown here", not "nothing is being deactivated". Compare `toState.name` against `fromState.name` for that (a `subscribeLeave` listener has the same pair as `route` / `nextRoute`), or read [`NavigationOptions`](./NavigationOptions) at the call site. Metadata is what it says it is only on a committed state — in `router.subscribe`, `onTransitionSuccess`, or `getState()`.

```typescript
const state = await router.navigate("users.profile", { id: "123" });
console.log(state.transition);
// {
//   phase: "activating",
//   from: "home",
//   reason: "success",
//   segments: {
//     deactivated: ["home"],
//     activated: ["users", "users.profile"],
//     intersection: ""
//   }
// }
```

### Distinguishing Route Entry from Parameter Change

Compare `transition.from` with `state.name` to determine whether the user **entered** the route or **stayed** on it with different parameters:

```typescript
router.subscribe(({ route }) => {
  const { transition } = route;

  if (transition.from !== route.name) {
    // Route entry — user came from a different route (or this is the first navigation)
    // Full initialization: reset scroll, fetch initial data
  } else {
    // Parameter change — same route, different params
    // Incremental update: re-fetch with new filters/sorting
  }
});
```

Real-world example — a table with filters and sorting:

```typescript
const routes = [
  { name: "catalog", path: "/catalog?q&sort&dir" },
];

router.subscribe(({ route }) => {
  if (route.name !== "catalog") return;

  if (route.transition.from !== "catalog") {
    // Entered from another route — full page setup
    initScrollPosition();
    loadServices(route.search);
  } else {
    // Filters or sorting changed — just update the table
    loadServices(route.search);
  }
});
```

> **Note:** On the first navigation (router start), `transition.from` is `undefined`, so `from !== state.name` is `true` — correctly treated as entry.
>
> To detect explicit reloads separately, check `transition.reload`:
>
> ```typescript
> if (transition.reload) { /* forced reload */ }
> else if (transition.from !== state.name) { /* route entry */ }
> else { /* parameter change */ }
> ```

The [`@real-router/lifecycle-plugin`](./lifecycle-plugin) uses the same logic internally: `onEnter` fires when the route name changes, `onStay` fires when only parameters change, and `onNavigate` fires for both cases as a declarative fallback — so you rarely need this `subscribe()` boilerplate in real apps.

### SimpleState

A simplified state without path, used for creating states — it carries both channels too:

```typescript
interface SimpleState<
  P extends Params = Params,
  S extends SearchParams = SearchParams,
> {
  name: string;
  params: P;
  search: S;
}
```

## Usage Examples

### Accessing Current State

```typescript
import { createRouter } from "@real-router/core";

const router = createRouter(routes);
await router.start("/users/123");

const state = router.getState();
console.log(state?.name); // "users.profile"
console.log(state?.params); // { id: "123" }
console.log(state?.path); // "/users/123"
```

### With React

```typescript
import { useRoute } from "@real-router/react";

// Render after `await router.start(…)`: useRoute throws when the router has no route yet
function CurrentPage() {
  const { route } = useRoute();

  return (
    <div>
      <h1>Current Route: {route.name}</h1>
      <p>Path: {route.path}</p>
      <pre>{JSON.stringify(route.params, null, 2)}</pre>
    </div>
  );
}
```

### Type-Safe Parameters

```typescript
import type { State } from "@real-router/core";

// Route: "/users/:id?tab" — `id` is a path slot, `tab` a query param.
// Type aliases, not interfaces: an interface has no implicit index signature,
// so it does not satisfy the `Params` / `SearchParams` constraint.
type UserParams = {
  id: string;
};

type UserSearch = {
  tab?: string;
};

// State objects are created by the router, not manually.
// Both generics are optional and independent — narrow where you read:
router.subscribe(({ route }) => {
  const user = route as State<UserParams, UserSearch>;
  user.params.id;  // string
  user.search.tab; // string | undefined
});
```

## UNKNOWN_ROUTE State

When `navigateToNotFound()` is called or `start()` encounters an unmatched path with `allowNotFound: true`,
the state has a special shape:

| Property                          | Value                            | Description                                 |
| --------------------------------- | -------------------------------- | ------------------------------------------- |
| `name`                            | `"@@router/UNKNOWN_ROUTE"`       | Special constant, import as `UNKNOWN_ROUTE` |
| `params`                          | `{}`                             | Always empty                                |
| `search`                          | `{}`                             | Always empty — the failed URL lives in `path`, not in the channels |
| `path`                            | `"/failed/url"`                  | The URL that led to 404                     |
| `transition.from`                 | `"previous.route"`               | Previous route name (if any)                |
| `transition.segments.deactivated` | `["previous.route", "previous"]` | Segments that were left                     |
| `transition.segments.activated`   | `["@@router/UNKNOWN_ROUTE"]`     | Always single-element                       |

```typescript
import { UNKNOWN_ROUTE } from "@real-router/core";

const state = router.getState();
if (state?.name === UNKNOWN_ROUTE) {
  console.log(state.path); // "/items/10000" — the URL that failed
  console.log(state.params); // {} — always empty
  console.log(state.transition.from); // "items.view" — where the user was
}
```

See [navigateToNotFound](./navigateToNotFound) for full documentation.

## State Lifecycle

1. **Creation**: States are created via `makeState()` or `buildNavigationState()`
2. **Validation**: Route existence is verified
3. **Path Building**: URL path is computed from the route pattern, the path params and the query channel
4. **Context Initialization**: `context` is set to `{}` (empty object)
5. **Metadata**: Navigation ID and param source info are stored internally (not on the State object)
6. **Freezing**: the state object, each channel it carries and its `transition` are frozen, to the depth [Important Notes](#important-notes) describes; `context` stays mutable, for plugins
7. **Plugin Writes**: Plugins write to `state.context.<namespace>`
8. **Storage**: State becomes the router's current state after successful navigation

## Important Notes

- State objects are frozen via `Object.freeze`, and so are the objects they carry: `params`, `search`, `transition` and its nested `segments` (including the arrays) all refuse writes
- `params` and `search` are frozen **one level deep**. An array or object value inside them is not frozen, and one you passed in is the very object you still hold: mutate it after navigating and the state no longer matches its own `path`
- The `context` object is intentionally **not frozen** so plugins can write to it without cloning the state
- The `name` property uses dot notation for nested routes
- The `path` property is the computed URL, not the route pattern

## Related Methods

| Method                                   | Description                              |
| ---------------------------------------- | ---------------------------------------- |
| [`getState()`](getState)                 | Get current router state                 |
| [`getPreviousState()`](getPreviousState) | Get previous router state                |
| [`makeState()`](makeState)               | Create state object from name and params |
| [`areStatesEqual()`](areStatesEqual)     | Compare two states for equality          |
