# getPluginApi().makeState

## 1. Overview

- **What it does**: Creates a frozen `State` object with full control over all fields
- **Access**: `getPluginApi(router).makeState(...)` -- a plugin/infrastructure API, not available on the router instance directly
- **Primary use case**: Reconstructing `State` objects from serialized data (e.g., `history.state`) or building states for plugin operations
- **Does NOT**: Check disposed state, validate route existence, resolve forwarding, run guards, or trigger navigation

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getPluginApi } from "@real-router/core/api";

import type { Router } from "@real-router/core";
import type { PluginApi } from "@real-router/core/api";

const api: PluginApi = getPluginApi(router);

api.makeState<
  P extends Params = Params,
  S extends SearchParams = SearchParams,
>(
  name: string,
  params?: P,      // path channel — the /:id slots
  search?: S,      // query channel — the ?name params
  path?: string,   // auto-built from the two channels if omitted
): State<P, S>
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

| Parameter | Type     | Required | Description                                                   |
| --------- | -------- | -------- | ------------------------------------------------------------- |
| `name`    | `string` | Yes      | Route name (e.g. `"users.view"`)                              |
| `params`  | `P`      | No       | **Path** parameters, merged over the route's `defaultParams`  |
| `search`  | `S`      | No       | **Query** parameters, merged over the route's `defaultSearch` |
| `path`    | `string` | No       | URL path. Auto-built from both channels if omitted            |

⚠ **The third slot is `search`, not `path`.** Passing a path string there makes bare core treat it as a query bag: `makeState("users.view", { id: "123" }, "/users/123")` produces `path: "/users/123?0=%2F&1=u&2=s&3=e…"` — the string is spread character by character into query keys. The path goes in the **fourth** slot. With [@real-router/validation-plugin](./validation-plugin) installed this throws instead (`[router.makeState] search must be a plain object, got {type}`), on this door and on the six others that take both channels.

## 3. Return Value

- **Type**: `State<P, S>` -- always returns a State object (never `undefined`)
- **Frozen**: the state object and both channels are frozen; `context` is the one mutable field, so plugins can write to it

<!-- doc-code: skip — the State makeState returns, printed; { … } stands for the transition meta -->
```typescript
{
  name: "users.view",
  params: { id: "123" },   // path channel
  search: {},              // query channel — a frozen empty bag when unused
  path: "/users/123",
  transition: { … },
  context: {},
}
```

## 4. Possible Errors

| Condition                                                    | Error                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `name` is not a string                                       | `TypeError: [router.makeState] Invalid name: {type}. Expected string.`         |
| `params` is not a plain object (when provided)               | `TypeError: [router.makeState] Invalid params: {type}. Expected plain object.` |
| a `params` value it refuses: `NaN`, `Infinity`, a function, a class instance | `TypeError: [router.makeState] Invalid params: param "{key}" is {what}. Expected a string, a boolean, a finite number, null, a Date, or an array or plain object of those.` |
| `search` is a non-object, `null` or an array (when provided) | `TypeError: [router.makeState] search must be a plain object, got {type}`      |
| `path` is not a string (when provided)                       | `TypeError: [router.makeState] Invalid path: {type}. Expected string.`         |

These four require [@real-router/validation-plugin](./validation-plugin). One more `TypeError` needs **no plugin** — the always-on channel guard, raised when the `params` bag names a key the route declares as a query param: in bare core, `makeState("users", { page: "2" })` on `/users?page` throws. [error-codes](./error-codes) § `WRONG_CHANNEL` lists the doors that throw it.

## 5. Related Methods

| Method                                         | Difference                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [forwardState](./forwardState)                 | Resolves route forwarding only -- returns `{ name, params, search }`                                   |
| [buildNavigationState](./buildNavigationState) | Full pipeline: forward + build + makeState in one call. Returns a complete frozen State or `undefined` |

**Typical plugin workflow**: `buildNavigationState()` to resolve and validate the route, then `makeState()` to assemble a custom record (e.g. with a caller-supplied search channel).

## 6. Behavior

### Parameter Merging

Passed `params` are merged with the route's `defaultParams` (route defaults first, then overridden by passed params):

```typescript
// If route "admin" has defaultParams = { lang: "en" }
api.makeState("admin", { id: 123 });
// state.params = { lang: "en", id: 123 }
```

### Path Auto-Generation

If `path` is omitted, it is generated via `buildPath`:

```typescript
api.makeState("users.view", { id: "123" });
// state.path = "/users/123" (auto-generated)
```

### No Disposed Check

Unlike `navigateToState`, `setRootPath`, and `addEventListener`, `makeState` does **not** throw `DISPOSED` on a disposed router — it is a pure state factory with no side effects.

It can still fail there for a different reason: `dispose()` tears the route tree down, so **auto-building the path** finds nothing and throws `[router.buildPath] '<name>' is not defined`. Pass `path` explicitly (fourth slot) and the call succeeds on a disposed router, because nothing needs the tree.

### Real-World Usage: browser-plugin

**Reconstructing state from `popstate` event**:

```typescript
// What a Back or a Forward opens, simplified
function openEntry(
  evt: PopStateEvent,
  api: PluginApi,
  location: string,
): Promise<State> {
  const entry = evt.state;

  if (isState(entry)) {
    // An entry the plugin wrote: both channels are restored, and neither codec
    // of the route runs. An entry written before the split has no `search`,
    // and makeState reuses the frozen empty bag for it.
    const state = api.makeState(entry.name, entry.params, entry.search, entry.path);

    return api.navigateToState(state, { replace: true });
  }

  // An entry another script wrote: its URL decides
  return api.readPath(location).navigate({ replace: true });
}
```

[`readPath`](./readPath) needs no `makeState`: it reads the URL and navigates to what the URL shows.

**NOT for replacing history state.** `replaceHistoryState` needs no `makeState`:
`buildNavigationState` already returns a complete state, path included, and
re-making it would only produce a byte-identical copy.

```typescript
// shared/browser-env/plugin-utils.ts — createReplaceHistoryState
const state = api.buildNavigationState(name, params, search);

if (!state) {
  throw new Error(`[real-router] Cannot replace state: route "${name}" is not found`);
}

// `state` IS the record — and the URL is its own resolved path (prefixed by the
// plugin's `pathToUrl`), never a second derivation from the channels, so the
// two halves of one replaceState call cannot disagree.
const url = pathToUrl(state.path) + hashSegment;
```

Reach for `makeState` when you have channels and no producer to resolve them —
rebuilding a state from a `history.state` record, as above. When a producer
already resolved them for you, use what it returned.

### When to Use

| Scenario                                  | Use makeState?                                     |
| ----------------------------------------- | -------------------------------------------------- |
| Reconstructing State from `history.state` | Yes                                                |
| Creating State for history replacement    | No -- `buildNavigationState` already returns it    |
| Building State for navigation             | No -- use `navigate()` or `buildNavigationState()` |
| Checking route existence                  | No -- use `buildNavigationState()`                 |

## See Also

- [State](./State) -- State object structure
- [buildNavigationState](./buildNavigationState) -- High-level State builder (forward + build + make)
- [readPath](./readPath) -- Reads a URL and navigates to what it shows
- [NavigationOptions](./NavigationOptions) -- Navigation options reference
