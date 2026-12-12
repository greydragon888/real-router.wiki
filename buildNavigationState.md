# getPluginApi().buildNavigationState

## 1. Overview

- **What it does**: Builds a complete frozen `State` object for a route without triggering navigation, lifecycle hooks, or events
- **When to use**:
  - Preview what a navigation would produce (dry-run)
  - Pre-compute state for SSR or testing
  - Build state for external systems (analytics, logging) without side effects
  - Replacement for removed `skipTransition` option

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
pluginApi.buildNavigationState(
  name: string,
  params?: Params,
  search?: SearchParams,
): State | undefined
```

> **An own `__proto__` key is DROPPED, not refused.** The router copies your bag
> into one of its own before committing, and that copy skips this one name
> deliberately. Every OTHER key is stored as ordinary data whatever it is called
> — `constructor`, `toString` and the rest of `Object.prototype`'s members
> included. So `state.params` and `state.search` never carry that name among
> their own keys.
>
> ⚠ **It is dropped because of what the NEXT hop does with the bag, not because
> the router cannot store it.** The router's own copy would keep the name
> happily. What it cannot make safe is your merge: `__proto__` is the only
> ACCESSOR on `Object.prototype`, so the moment anyone folds the bag into
> another object — `Object.assign(…)`, a `for…in` copy, `dst[key] = value` — an
> OBJECT value replaces that target's PROTOTYPE instead of becoming an entry,
> silently and with no error. `state.params` / `state.search` are the
> most-merged objects the router hands out, so the name is withheld from them. A
> route's own custom fields and a plugin's `state.context` namespace KEEP it,
> for the mirror reason: nobody merges those.
>
> ⚠ Keeping the name would not carry it further: `Object.assign` drops the key
> even for a harmless string value, so a `?__proto__=1` that survived the
> router's copy would be lost at the next merge anyway.
>
> ⚠ One level deep, deliberately. The copy is per key, so an object-valued entry
> is carried by REFERENCE: a bag nested inside your bag stays yours, unfrozen
> and with the keys you gave it, and `Object.assign({}, …)` or `JSON.stringify`
> still reach it there. Sanitise what you nest, or keep the channels flat.
>
> It is dropped rather than rejected because bags routinely arrive from outside
> your code — `JSON.parse` of a server response, `history.state`, a query string
> you parsed yourself — and a router that threw on them would break links and the
> Back button. Rename the field if you need to carry that name as data.
>
> ⚠ The guarantee covers an ORDINARY bag: plain data that does not change while
> the router reads it. Nothing is promised about a bag backed by accessors that
> rewrite it mid-read — that one is yours to control.

### Parameters

| Parameter | Type           | Required | Description                                          |
| --------- | -------------- | -------- | ---------------------------------------------------- |
| `name`    | `string`       | Yes      | Route name (e.g. `'users.view'`)                     |
| `params`  | `Params`       | No       | **Path** channel — route params (default: `{}`)      |
| `search`  | `SearchParams` | No       | **Query** channel; omitted behaves exactly as before |

### Return Value

- **`State`** -- Frozen state object if route exists
- **`undefined`** -- If route does not exist (when `buildStateResolved` returns `undefined`)

## 3. Possible Errors

| Error       | Condition                       | Example                            |
| ----------- | ------------------------------- | ---------------------------------- |
| `TypeError` | `name` is not a string          | `buildNavigationState(123)`        |
| `TypeError` | `name` is `null` or `undefined` | `buildNavigationState(null)`       |
| `TypeError` | `params` is not a plain object  | `buildNavigationState('r', 'bad')` |
| `TypeError` | a `params` value it refuses: `NaN`, `Infinity`, a function, a class instance — the message names the key | `buildNavigationState('r', { id: NaN })` |

One more `TypeError` needs **no plugin** — the always-on channel guard, raised
before any state is built when the `params` bag names a key the route declares
with `?` (see [Query Channel](#query-channel) below). Measured in bare core:
`buildNavigationState("list", { cat: "a", page: "2" })` on `/list/:cat?page`
throws rather than returning anything.

Error messages for the argument checks include `"buildNavigationState"` for easy identification:

```
[router.buildNavigationState] Invalid routeName: number. Expected string.
[router.buildNavigationState] Invalid routeParams: string. Expected plain object.
[router.buildNavigationState] Invalid routeParams: param "id" is NaN. Expected a string, a boolean, a finite number, null, a Date, or an array or plain object of those.
```

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, invalid input may return `undefined` instead of throwing.

## 4. Related Methods

| Method                         | Difference                                                            |
| ------------------------------ | --------------------------------------------------------------------- |
| [makeState](./makeState)       | Low-level State factory -- for plugin authors                         |
| [forwardState](./forwardState) | Resolves forwarding chains only -- returns `{ name, params, search }` |
| [matchPath](./matchPath)       | Matches a URL path to a route -- reverse direction                    |

## 5. Behavior

### Implementation Flow

`buildNavigationState` combines three internal steps into one convenience method:

1. **Forward state** -- resolves `forwardTo` chains and merges default params
2. **Build state resolved** -- looks up the route in the tree and produces route info (name, params, segment metadata). If the route is not found, returns `undefined`
3. **Build path + make state** -- constructs the URL path and creates a frozen `State` with all info

### Route Forwarding

Forwarded routes are resolved automatically:

```typescript
import { createRouter } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const router = createRouter([
  { name: "old", path: "/old", forwardTo: "new" },
  { name: "new", path: "/new" },
]);

const pluginApi = getPluginApi(router);
const state = pluginApi.buildNavigationState("old");
console.log(state?.name); // 'new' (resolved)
```

### Default Params

Route default params are applied:

```typescript
const router = createRouter([
  { name: "page", path: "/page", defaultParams: { tab: "overview" } },
]);

const pluginApi = getPluginApi(router);
const state = pluginApi.buildNavigationState("page");
console.log(state?.params); // { tab: 'overview' }
```

### Query Channel

`search` is the query channel — the same slot `navigate`, `buildPath`,
`canNavigateTo`, `isActiveRoute` and `makeState` take.

```typescript
const routesApi = getRoutesApi(router);
routesApi.add([{ name: "q", path: "/q/:id?lang" }]);

pluginApi.buildNavigationState("q", { id: "7" }, { lang: "fr" });
// { name: 'q', params: { id: '7' }, search: { lang: 'fr' }, path: '/q/7?lang=fr' }
```

A declared query key handed in the `params` bag is **refused**, not ranked: the
always-on channel guard throws before anything is built, whether or not the
caller also passed the key in `search`.

```typescript
pluginApi.buildNavigationState(
  "q",
  { id: "7", lang: "PARAM" },
  { lang: "SEARCH" },
);
// TypeError: [router.buildNavigationState] Route "q" declares `lang` as a query
// param, but it was given in the `params` argument — the path channel.
// Pass it in `search` instead.
```

So this entry point cannot express the collision at all. The **predicates**
(`isActiveRoute` / `buildPath` / `canNavigateTo`) are not guarded — they answer
instead of throwing — and none of them reads the params-bag key as a query
value either: `buildPath` and `isActiveRoute` treat it as no query value, and
`canNavigateTo` answers `false`, since `navigate` would throw.

Omitting `search` (or passing `undefined`) is fine: a two-argument call is
unaffected as long as the keys it passes are path slots.

### State Properties

The returned state contains:

```typescript
{
  name: 'q',                  // Resolved route name
  params: { id: '7' },        // Path channel (merged with route defaults)
  search: { lang: 'fr' },     // Query channel (merged with defaultSearch)
  path: '/q/7?lang=fr',       // Built URL path — encodes both channels
}
```

Segment parameter metadata (the param names each segment declares, each name tagged `url` or `query` once) lives in the route table, keyed by route name — not on the State object.

### Frozen

The returned state is frozen, and so are its `params`, `search` and `transition` (`Object.isFrozen` answers `true` for each). The channels are frozen one level deep — a value you nest inside them stays yours, unfrozen — and `context` stays writable for plugins. See [State › Important Notes](./State#important-notes).

### No Disposed Check

Unlike some other plugin API methods (e.g. `setRootPath`, `navigateToState`, `addEventListener`), `buildNavigationState` does **not** check whether the router is disposed. It is a pure read operation.

### Side Effects

- **No state change**: Does not modify `router.getState()` or `router.getPreviousState()`
- **No events**: Does not emit `TRANSITION_START`, `TRANSITION_SUCCESS`, or `TRANSITION_ERROR`
- **No guards**: Does not run `canActivate` / `canDeactivate` guards
- **Pure**: Safe to call at any time, including before `start()`

### Works Before start()

```typescript
import { createRouter } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const router = createRouter(routes);
const pluginApi = getPluginApi(router);
// Router not started
const state = pluginApi.buildNavigationState("home");
// Works -- returns valid State
```

## See Also

- [State](./State) -- State object structure
- [navigate](./navigate) -- Full navigation method
