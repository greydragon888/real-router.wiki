# getPluginApi().makeState

## 1. Overview

- **What it does**: Creates a frozen `State` object with full control over all fields
- **Access**: `getPluginApi(router).makeState(...)` -- a plugin/infrastructure API, not available on the router instance directly
- **Primary use case**: Reconstructing `State` objects from serialized data (e.g., `history.state`) or building states for plugin operations
- **Does NOT**: Check disposed state, validate route existence, resolve forwarding, run guards, or trigger navigation

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

import type { Router } from "@real-router/core";
import type { PluginApi } from "@real-router/core/api";

const api: PluginApi = getPluginApi(router);

api.makeState<P extends Params = Params>(
  name: string,
  params?: P,
  path?: string,
  meta?: StateMetaInput,
): State<P>
```

### Parameters

| Parameter | Type             | Required | Description                                            |
| --------- | ---------------- | -------- | ------------------------------------------------------ |
| `name`    | `string`         | Yes      | Route name (e.g. `"users.view"`)                       |
| `params`  | `P`              | No       | Route parameters (merged with route's `defaultParams`) |
| `path`    | `string`         | No       | URL path. Auto-generated via `buildPath` if omitted    |
| `meta`    | `StateMetaInput` | No       | Segment parameter metadata (stored internally)         |

### StateMetaInput Structure

```typescript
interface StateMetaInput<P extends Params = Params> {
  params: P; // Parameter source info (which segment each param came from)
}
```

`StateMetaInput` wraps segment parameter metadata. The `params` field maps each route segment to a record of its parameter sources (e.g., `"url"` or `"query"`).

## 3. Return Value

- **Type**: `State<P>` -- always returns a State object (never `undefined`)
- **Frozen**: The returned State is deeply frozen via `Object.freeze()`

```typescript
{
  name: "users.view",
  params: { id: "123" },
  path: "/users/123",
  // meta is stored internally (WeakMap) — not visible on the State object
}
```

## 4. Possible Errors

| Condition                                      | Error                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| `name` is not a string                         | `TypeError: [router.makeState] Invalid name: {type}. Expected string.`         |
| `params` is not a plain object (when provided) | `TypeError: [router.makeState] Invalid params: {type}. Expected plain object.` |
| `path` is not a string (when provided)         | `TypeError: [router.makeState] Invalid path: {type}. Expected string.`         |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, no argument validation is performed.

## 5. Related Methods

| Method                                         | Difference                                                                                                                              |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| [forwardState](./forwardState)                 | Resolves route forwarding only -- returns `{ name, params }`                                                                            |
| [buildNavigationState](./buildNavigationState) | Full pipeline: forward + build + makeState in one call. Returns a complete frozen State or `undefined`                                  |

**Typical plugin workflow**: `buildNavigationState()` to resolve and validate the route, then `makeState()` to assemble a custom record (e.g. with a caller-supplied search channel).

## 6. Behavior

### Parameter Merging

Passed `params` are merged with the route's `defaultParams` (route defaults first, then overridden by passed params):

```typescript
// If route "admin" has defaultParams = { lang: "en" }
api.makeState("admin", { id: 123 }, "/admin");
// state.params = { lang: "en", id: 123 }
```

### Path Auto-Generation

If `path` is omitted, it is generated via `buildPath`:

```typescript
api.makeState("users.view", { id: "123" });
// state.path = "/users/123" (auto-generated)
```

### Meta Storage

When the `meta` argument is provided, segment parameter metadata is stored in a module-level `WeakMap<State, Params>` inside `@real-router/core` — it is not visible on the returned State object:

```typescript
// With meta — params stored internally in WeakMap
api.makeState("home", {}, "/", { params: { home: {} } });

// No meta = nothing stored
api.makeState("home", {}, "/");
```

### No Disposed Check

Unlike `navigateToState`, `setRootPath`, and `addEventListener`, `makeState` does **not** throw `ROUTER_DISPOSED` when called on a disposed router. It is a pure state factory with no side effects.

### Real-World Usage: browser-plugin

**Reconstructing state from `popstate` event**:

```typescript
// packages/browser-plugin/src/utils.ts
function createStateFromEvent(evt, api, browser, options) {
  const isNewState = !isState(evt.state);

  if (isNewState) {
    return api.matchPath(browser.getLocation(options));
  }

  // Reconstruct State from history.state
  return api.makeState(evt.state.name, evt.state.params, evt.state.path);
}
```

**NOT for replacing history state (#1585).** `replaceHistoryState` used to be the
second example here — it called `buildNavigationState` and then re-made the
result through `makeState` with a freshly built path. That rebuild is gone: it
produced a byte-identical state, because `buildNavigationState` already returns
the path its own canonicalization printed. `makeState` was only ever needed there
because the older `buildState` primitive built no path at all.

```typescript
// shared/browser-env/plugin-utils.ts
const state = api.buildNavigationState(name, params, search);

if (!state) {
  throw new Error(`Route "${name}" is not found`);
}

// `state` IS the record — and the URL is built from the SAME resolved triple,
// so the two halves of one replaceState call cannot disagree (#1585).
const url = buildUrlFn(state.name, state.params, state.search) + hashSegment;
```

Reach for `makeState` when you have channels and no producer to resolve them —
rebuilding a state from a `history.state` record, as above. When a producer
already resolved them for you, use what it returned.

### When to Use

| Scenario                                  | Use makeState?                                     |
| ----------------------------------------- | -------------------------------------------------- |
| Reconstructing State from `history.state` | Yes                                                |
| Creating State for history replacement    | No -- `buildNavigationState` already returns it (#1585) |
| Building State for navigation             | No -- use `navigate()` or `buildNavigationState()` |
| Checking route existence                  | No -- use `buildNavigationState()`                 |

## 7. Migration

`makeState` has been moved from the router instance to the Plugin API:

```typescript
// Before
router.makeState("home", {}, "/home", meta);

// After
import { getPluginApi } from "@real-router/core/api";

const api = getPluginApi(router);
api.makeState("home", {}, "/home", meta);
```

The access path has changed, and the `forceId` parameter has been removed. The `State` object no longer carries a `meta` field — segment parameter metadata is stored internally in a WeakMap.

## See Also

- [State](./State) -- State object structure
- [buildNavigationState](./buildNavigationState) -- High-level State builder (forward + build + make)
- [NavigationOptions](./NavigationOptions) -- Navigation options reference
