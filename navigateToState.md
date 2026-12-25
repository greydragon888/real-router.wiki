# getPluginApi().navigateToState

## 1. Overview

- **What it does**: Navigates the router to a pre-built `State` object, running the full transition pipeline (guards, events, state update)
- **When to use**:
  - Popstate handling with a `State` object restored from `history.state`
  - SSR hydration with a pre-built `State`
  - Restoring state from external storage (session, localStorage, etc.)
  - Any plugin scenario where the `State` is already constructed and should not be rebuilt
- **When not to use**: a plugin that holds a URL rather than a `State` reads it with [`readPath()`](./readPath), whose `navigate()` commits what the URL shows
- **Who should use it**: Plugin authors. Application code should use [`navigate()`](./navigate) instead

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.navigateToState(
  state: State,
  options?: NavigationOptions,
): Promise<State>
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
>
> ⚑ **This door also copies.** It commits a State you already built, so both of
> its channels are re-copied into the router's own frozen bags before the commit.
> `getState().params` is therefore NOT the object you handed in, writing into it
> throws in strict mode, `undefined`-valued and symbol-keyed entries are dropped,
> and a later mutation of your own object no longer reaches the committed state.
> `context` is copied too — it stays mutable, but it is the router's object now.
>
> A bag comes back identical only if it WAS one of the shared `EMPTY_PARAMS` /
> `EMPTY_SEARCH` singletons going in — measured, both channels do this. Reuse
> keys on that identity, not on emptiness: a `{}` you minted yourself comes back
> as a fresh frozen `{}`.

> The router derives the previous state internally from `router.getState()` —
> there is **no** `fromState` parameter.

### Parameters

| Parameter | Type                | Required | Description                                               |
| --------- | ------------------- | -------- | --------------------------------------------------------- |
| `state`   | `State`             | Yes      | Target state to navigate to (must have `name` and `path`) |
| `options` | `NavigationOptions` | No       | Navigation options (defaults to `{}`)                     |

### NavigationOptions

| Option            | Type          | Default     | Description                              |
| ----------------- | ------------- | ----------- | ---------------------------------------- |
| `replace`         | `boolean`     | `false`     | Replace history entry instead of pushing |
| `reload`          | `boolean`     | `false`     | Force reload even if states are equal    |
| `force`           | `boolean`     | `false`     | Bypass same-state equality check         |
| `forceDeactivate` | `boolean`     | `false`     | Skip `canDeactivate` guards              |
| `signal`          | `AbortSignal` | `undefined` | Abort signal for external cancellation   |

See [NavigationOptions](./NavigationOptions) for full reference.

## 3. Return Value

- **On success**: `Promise` resolves with the final `State` after navigation
- **On error**: `Promise` rejects — with a `RouterError` when the router refuses or cancels the navigation, and with the error itself, unchanged, when a guard throws or reading the `State` you passed does (a getter, a `Proxy` trap)

## 4. Side Effects

- Updates `router.getState()` and `router.getPreviousState()`
- Emits `TRANSITION_START` and `TRANSITION_SUCCESS` events (or `TRANSITION_ERROR` on failure)
- Runs `canDeactivate` and `canActivate` guards (unless bypassed via options)

## 5. Possible Errors

### Synchronous Errors (thrown immediately)

| Error                      | Condition                                                         |
| -------------------------- | ----------------------------------------------------------------- |
| `RouterError` (`DISPOSED`) | Router has been disposed via `dispose()`                          |
| `TypeError`                | `state` is not a valid State object (missing `name` or `path`)    |
| `TypeError`                | `options` is not a plain object (e.g. `null`, `string`, `number`) |
| `TypeError`                | Reading `state.name`, `state.params`, `state.path` or `options` throws — a getter, a `Proxy` trap. Your error is its `cause` |
| `RouterError` (`REENTRANT_NAVIGATION`) | Called while the router is dispatching — from a `subscribe` listener, say. The same ban as [`navigate()`](./navigate) |

The `DISPOSED` check runs synchronously before the async body, so it throws (not rejects):

```typescript
router.dispose();
const api = getPluginApi(router);

// Throws synchronously --- not a rejected Promise
try {
  void api.navigateToState(state, {});
} catch (err) {
  // RouterError with code DISPOSED
}
```

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, `TypeError` validation is skipped, and a `state` the router cannot read rejects the promise instead (below).

### Async Errors (Promise rejection)

| Code                | When                                                         |
| ------------------- | ------------------------------------------------------------ |
| `CANNOT_ACTIVATE`   | A `canActivate` guard answered anything but `true`           |
| `CANNOT_DEACTIVATE` | A `canDeactivate` guard answered anything but `true`         |
| — the guard's own error | A guard threw or rejected                                |
| `CANCELLED`         | Another navigation started before this one completed         |
| `NOT_STARTED`       | The router has not started                                   |
| `ROUTE_NOT_FOUND`   | `state.name` names a route the router does not have — removed since the `State` was built, say. Also emits `TRANSITION_ERROR` |
| `WRONG_CHANNEL`     | `state.params` carries a key the route declares as a query param. Also emits `TRANSITION_ERROR` |
| — your own error    | Reading the `State` you passed throws — a getter, a `Proxy` trap. Also emits `TRANSITION_ERROR`, with no `toState`. With `@real-router/validation-plugin` installed, its entry check reads `name`, `params` and `path` first, and a read there that throws is refused synchronously instead (above) |

A guard that throws (or rejects) surfaces as **what it threw**, for the caller and for `onTransitionError` alike; a value that is not an `Error`, or that the router cannot read, as the `cause` of one. See [When a guard throws](./guards#when-a-guard-throws).

## 6. Related Methods

| Method                                         | Difference                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| [navigate](./navigate)                         | Takes route name + params, builds State internally. For application code |
| [navigateToDefault](./navigateToDefault)       | Navigates to the configured default route                                |
| [readPath](./readPath)                         | Reads a URL and navigates to what it shows. For a URL without a `State`  |
| [makeState](./makeState)                       | Creates a `State` object for use with `navigateToState`                  |
| [buildNavigationState](./buildNavigationState) | Builds a complete frozen `State` without triggering navigation           |

## 7. Behavior

### Transition Pipeline

`navigateToState` runs the full transition pipeline:

```
pluginApi.navigateToState(state, opts)
       |
   FSM send(NAVIGATE) --> emitTransitionStart()
       |
   AbortController setup (internal controller, link external opts.signal)
       |
   canDeactivate guards (innermost first, signal as 3rd param)
       |
   canActivate guards (outermost first, signal as 3rd param)
       |
   FSM send(COMPLETE) --> commit + emitTransitionSuccess()
       |
   Promise resolves with final State
```

On error at any step: FSM send(`FAIL`) --> `TRANSITION_ERROR` --> Promise rejects with the same error.

### Options Passed to Events

The `options` object is available to plugins via the `TRANSITION_SUCCESS` event:

```typescript
await pluginApi.navigateToState(state, {
  replace: true,
  source: "popstate",
});
// TRANSITION_SUCCESS event receives opts: { replace: true, source: "popstate" }
```

### The Previous State Is Resolved Automatically

`navigateToState` does not take a `fromState` argument. The router uses its own current state (`router.getState()`) as the transition origin, deriving guard execution order and the segment diff from it. On the very first navigation the current state is `undefined` and the router handles that internally:

```typescript
const newState = pluginApi.makeState("users", {}, undefined, "/users");
await pluginApi.navigateToState(newState); // options are optional
```

### State Must Be Valid

The `state` must have at least `name` (string) and `path` (string). Use [`makeState()`](./makeState) to create valid State objects:

```typescript
const api = getPluginApi(router);
const state = api.makeState("users", {}, undefined, "/users");
await api.navigateToState(state);
```

## 8. Plugin Usage Example

```typescript
// Browser plugin handling popstate
import { getPluginApi } from "@real-router/core/api";

import type { PluginFactory } from "@real-router/core";

const browserPlugin: PluginFactory = (router) => {
  const pluginApi = getPluginApi(router);

  async function onPopState({ state: recorded }: PopStateEvent) {
    try {
      if (isRecordedState(recorded)) {
        // The entry holds a State this plugin wrote: it is the target
        await pluginApi.navigateToState(recorded, { replace: true });
      } else {
        // The entry has only its URL: read it as start() reads its own. One no
        // route matches shows the not-found page, or rejects under
        // allowNotFound: false
        await pluginApi
          .readPath(location.pathname + location.search)
          .navigate({ replace: true });
      }
    } catch (err) {
      handleNavigationError(err);
    }
  }

  return {
    onStart() {
      window.addEventListener("popstate", onPopState);
    },
    teardown() {
      window.removeEventListener("popstate", onPopState);
    },
  };
};
```

### When to Use

| Scenario                           | Use `navigateToState`?                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Popstate with State from history   | Yes                                                                                                          |
| Popstate with a URL alone          | No -- use [`readPath()`](./readPath) and its `navigate()`                                                    |
| SSR hydration with pre-built State | Yes                                                                                                          |
| Restoring state from storage       | Yes                                                                                                          |
| User navigates via UI              | No -- use [`navigate()`](./navigate)                                                                         |
| Need to build State first          | Use [`makeState()`](./makeState) or [`buildNavigationState()`](./buildNavigationState) + `navigateToState()` |

### navigate vs navigateToState

| Aspect         | `navigate()`           | `navigateToState()`                         |
| -------------- | ---------------------- | ------------------------------------------- |
| Access         | `router.navigate(...)` | `getPluginApi(router).navigateToState(...)` |
| Input          | Route name + params    | Pre-built `State`                           |
| State building | Automatic (internal)   | Manual (caller provides)                    |
| Forwarding     | Resolved automatically | Already resolved in the provided State      |
| Typical caller | Application code       | Plugins                                     |
| Return type    | `Promise<State>`       | `Promise<State>`                            |

## See Also

- [NavigationOptions](./NavigationOptions) -- Navigation options reference
- [State](./State) -- State object structure
- [error-codes](./error-codes) -- Router error codes
- [browser-plugin](./browser-plugin) -- Primary consumer of this method
