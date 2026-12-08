# getPluginApi().forwardState

> Method for plugin authors

## 1. Overview

- **What it does**: Resolves `forwardTo` chains and returns the final route name with both channels — path params and query (`search`)
- **When to use**:
  - Resolve forwarding chains without building full state or navigating
  - Inspect where a route name ultimately resolves to
  - Plugin infrastructure that needs forwarding resolution as a standalone step

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.forwardState<P extends Params = Params, S extends SearchParams = SearchParams>(
  routeName: string,
  routeParams: P,
  routeSearch?: S,
): { name: string; params: P; search: S }
```

> **An own `__proto__` key is DROPPED, not refused — but not by this method.**
> What `forwardState` RETURNS is not copied: with no forward to resolve it hands
> your own bag straight back, key and all. The drop happens downstream, in the
> copy every producer makes before committing, so `state.params` and
> `state.search` never carry the name among their own keys. No error is raised
> at any point, and every other key is unaffected. Treat this method's return
> value as the caller's data, not as a sanitised bag.
>
> ⚠ **An interceptor on the URL direction is handed the ROUTER's bag, and since
> #1904 it is already clean.** That bag is one core parsed out of the URL and
> built itself, not your data in transit, so it is cleaned at the door in
> `matchPath` before either the route's `decodeParams` or this seam sees it —
> shipped in `@real-router/core` 0.100.0. The `buildPath(name, params, bag)`
> direction is a different question and unchanged: there the bag is the CALLER's
> own object, handed to the caller's own plugin. An interceptor that stores or
> merges what it was handed there is doing so unfiltered — `putField` /
> `copyFields` from `@real-router/core/utils` are the primitives core itself
> uses.
>
> ⚠ Why the name is singled out at all: `__proto__` is the only ACCESSOR on
> `Object.prototype`, so folding a bag that carries it into another object —
> `Object.assign(…)`, a `for…in` copy, `dst[key] = value` — replaces that
> target's PROTOTYPE instead of adding an entry, silently. `state.params` /
> `state.search` are the most-merged objects the router hands out, which is why
> they withhold it while a route's custom fields and a plugin's `state.context`
> namespace keep it.
>
> ⚠ One level deep, deliberately. The copy is per key, so an object-valued entry
> is carried by REFERENCE: a bag nested inside your bag stays yours, unfrozen
> and with the keys you gave it, and `Object.assign({}, …)` or `JSON.stringify`
> still reach it there. Sanitise what you nest, or keep the channels flat.
>
> ⚠ What the chain hands back is still CHECKED for channel correctness, and that
> check reads the bag before the copy does. A bag backed by accessors that answer
> differently on a second read can therefore pass the check and commit the other
> value — that shape is outside the guarantee and belongs to whoever wrote the
> interceptor.
>
> ⚑ **A dynamic `forwardTo` callback and the URL see the SAME read of
> `routeParams`.** The callback picks a destination from the bag and the hop
> defaults are then layered on to build that destination's params; both now come
> from one read taken before the first callback runs. Previously they were two,
> so a bag answering differently between them chose one route and shipped
> another. Closed by #2143. A route that does NOT forward is unchanged —
> nothing reads the bag, and you get your own object back.

### Parameters

| Parameter     | Type     | Required | Description                                                       |
| ------------- | -------- | -------- | ----------------------------------------------------------------- |
| `routeName`   | `string` | Yes      | Source route name (e.g. `'old-route'`)                            |
| `routeParams` | `P`      | Yes      | **Path** channel — route params                                   |
| `routeSearch` | `S`      | No       | **Query** channel; omitted becomes the frozen empty-search object |

### Return Value

```typescript
interface SimpleState<P extends Params = Params, S extends SearchParams = SearchParams> {
  name: string; // Final route name (after forwarding chain resolution)
  params: P; // Path channel
  search: S; // Query channel
}
```

- If the route has no `forwardTo`, returns the same `routeName` and both channels unchanged
- If the route has a `forwardTo` chain, returns the final resolved name
- The **target** route's own defaults are NOT merged here — they are applied downstream by the state builder

## 3. Possible Errors

| Condition                           | Error                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `routeName` is not a string         | `TypeError: [router.forwardState] Invalid routeName: {type}. Expected string.`         |
| `routeParams` is not a plain object | `TypeError: [router.forwardState] Invalid routeParams: {type}. Expected plain object.` |
| a dynamic `forwardTo` callback names a route the table does not hold | `Error: [router] Route "{name}" does not exist` |
| a dynamic `forwardTo` chain closes a cycle | `Error: [router] Circular forwardTo: {chain}` |
| a dynamic `forwardTo` callback returns a non-string | `TypeError: [router] forwardTo callback must return a string, got {type}` |
| a dynamic `forwardTo` callback returns a thenable | `TypeError: [router] Async forwardTo callbacks are not supported: the forwardTo of route "{name}" returned a thenable. A forwardTo callback returns a route name synchronously.` |
| a dynamic `forwardTo` chain is longer than 100 hops | `Error: [router] forwardTo exceeds maximum depth of 100` |
| a `forwardState` interceptor returns a thenable | `TypeError: [router] Async forwardState interceptors are not supported: an interceptor returned a thenable. A forwardState interceptor returns its state synchronously.` |

**ARGUMENT** validation requires [@real-router/validation-plugin](./validation-plugin) — without it the two rows above do not fire, and a bad argument reaches the matcher instead. The **forward-resolution** rows and the interceptor row are core's own and fire either way: resolving a callback `forwardTo` is what this method does, so a callback that returns cleanly but names a ghost route, closes a cycle or hands back a non-string or a thenable is refused here, with or without the plugin ([#2456](https://github.com/greydragon888/real-router/issues/2456)). A thenable's promise is consumed ([#3111](https://github.com/greydragon888/real-router/issues/3111)).

**Note**: `forwardState` does NOT check disposed state. It can be called even after `router.dispose()`.

## 4. Related Methods

| Method                                              | Difference                                                                          |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [buildNavigationState](./buildNavigationState)      | Builds complete frozen `State` (calls `forwardState` internally)                    |
| [navigate](./navigate)                              | Full navigation with guards, events, state change (calls `forwardState` internally) |
| `getPluginApi().addInterceptor("forwardState", fn)` | Wrap the resolution to inject or transform channels (see §5)                        |

## 5. Behavior

### Forwarding Resolution

Resolves the entire `forwardTo` chain:

```typescript
import { getPluginApi, getRoutesApi } from "@real-router/core/api";

const routes = getRoutesApi(router);
const pluginApi = getPluginApi(router);

routes.update("old", { forwardTo: "intermediate" });
routes.update("intermediate", { forwardTo: "final" });

pluginApi.forwardState("old", { id: 1 });
// { name: "final", params: { id: 1 }, search: {} }
```

### No Forwarding

When a route has no `forwardTo`, the same name and channels are returned:

```typescript
pluginApi.forwardState("home", { tab: "overview" });
// { name: "home", params: { tab: "overview" }, search: {} }
```

### Chain Defaults Are Spelled by Slot

Every **forwarding** hop layers its own defaults under the caller's values, an
earlier hop winning over a later one. The slot the hop writes them in IS the
channel: `defaultParams` is the path channel, `defaultSearch` the query channel.
Nothing is moved between them.

```typescript
// src → dst,  the hop spells its query default in defaultSearch
routes.add([
  { name: "dst", path: "/dst?lang" }, // declares `lang` as QUERY
  {
    name: "src",
    path: "/src",
    forwardTo: "dst",
    defaultSearch: { lang: "fr" },
  },
]);

pluginApi.forwardState("src", {});
// { name: "dst", params: {}, search: { lang: "fr" } }

// An explicit caller value beats the layered default, in either channel:
pluginApi.forwardState("src", {}, { lang: "de" });
// { name: "dst", params: {}, search: { lang: "de" } }

// A path slot is spelled in defaultParams, symmetrically:
routes.add([
  { name: "pdst", path: "/pdst/:lang" },
  {
    name: "psrc",
    path: "/psrc",
    forwardTo: "pdst",
    defaultParams: { lang: "es" },
  },
]);

pluginApi.forwardState("psrc", {});
// { name: "pdst", params: { lang: "es" }, search: {} }
```

A hop that spells a query default in `defaultParams` is **refused here**, not
repaired — registration cannot catch it (a dynamic `forwardTo` hides the target
until navigation time), so the seam throws and the message names both routes:

```
TypeError: [router.forwardState] Route "dst" declares `lang` as a query param,
but it was given in the `params` bag leaving the forwardState chain
(forwarded here from "src")
```

A name that occupies both a path slot and a query twin (`/dst/:id?id`) stays
path-owned.

> **Writing a `forwardState` interceptor?** This is the shape your `next(...)`
> returns, so the channels are already correct when you read them — inject into
> the channel the target declares, and downstream consumers (and the URL) agree.

### Dynamic Forwarding

Dynamic `forwardTo` callbacks are resolved per call:

```typescript
routes.add({
  name: "landing",
  path: "/landing",
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});

pluginApi.forwardState("landing", {});
// { name: "admin", params: {}, search: {} } — if isAdmin is true
// { name: "user", params: {}, search: {} }  — if isAdmin is false
```

### Plugin Interception via `addInterceptor`

Plugins wrap `forwardState` through the universal interceptor API — there is no
separate getter/setter pair. `addInterceptor` returns an unsubscribe function,
so restoring the original is a call, not a saved reference:

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

const remove = pluginApi.addInterceptor(
  "forwardState",
  (next, routeName, routeParams, routeSearch) => {
    const result = next(routeName, routeParams, routeSearch);

    return { ...result, search: { ...result.search, injected: "1" } };
  },
);

// Later, restore the original behaviour
remove();
```

⚠ **Pass every argument through to `next`.** The interceptor receives
`(next, routeName, routeParams, routeSearch)`; calling `next(routeName, routeParams)`
drops the query channel, so a `navigate("list", {}, { page: "2" })` resolves to a
state with no query at all.

Measured with the interceptor above: `navigate("list", {}, { page: "2" })` commits
`search: { page: "2", injected: "1" }` and the URL `/list?page=2&injected=1`.

Multiple interceptors run in **LIFO** order (last registered wraps the rest). This
affects all methods that use forwarding internally: `buildNavigationState`,
`navigate`, and `matchPath`.

> **`undefined` values introduced by interceptors are normalized away.** During `navigate`, `buildNavigateState` runs `normalizeParams()` **after** `forwardState` returns. If a plugin injects `{ ...result.params, lang: undefined }`, the `lang` key is stripped before the URL is built and before the state is stored. This makes the `undefined`-strip contract plugin-safe — see [navigate](./navigate) and [Params Contract in core README](https://github.com/greydragon888/real-router/blob/master/packages/core/README.md#params-contract) for details.

### Used Internally By

| Method                   | Calls `forwardState`? |
| ------------------------ | --------------------- |
| `buildNavigationState()` | Yes                   |
| `navigate()`             | Yes                   |
| `matchPath()`            | Yes                   |
| `buildPath()`            | No                    |
