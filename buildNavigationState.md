# getPluginApi().buildNavigationState

## 1. Overview

- **What it does**: Builds a complete frozen `State` object for a route without triggering navigation, lifecycle hooks, or events
- **When to use**:
  - Preview what a navigation would produce (dry-run)
  - Pre-compute state for SSR or testing
  - Build state for external systems (analytics, logging) without side effects
  - Replacement for removed `skipTransition` option

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
pluginApi.buildNavigationState(
  name: string,
  params?: Params,
  search?: SearchParams,
): State | undefined
```

### Parameters

| Parameter | Type           | Required | Description                                              |
| --------- | -------------- | -------- | -------------------------------------------------------- |
| `name`    | `string`       | Yes      | Route name (e.g. `'users.view'`)                         |
| `params`  | `Params`       | No       | **Path** channel — route params (default: `{}`)          |
| `search`  | `SearchParams` | No       | **Query** channel; omitted behaves exactly as before     |

### Return Value

- **`State`** -- Frozen state object if route exists
- **`undefined`** -- If route does not exist (when `buildStateResolved` returns `undefined`)

## 3. Possible Errors

| Error       | Condition                       | Example                            |
| ----------- | ------------------------------- | ---------------------------------- |
| `TypeError` | `name` is not a string          | `buildNavigationState(123)`        |
| `TypeError` | `name` is `null` or `undefined` | `buildNavigationState(null)`       |
| `TypeError` | `params` is not a plain object  | `buildNavigationState('r', 'bad')` |

Error messages include `"buildNavigationState"` for easy identification:

```
[router.buildNavigationState] Invalid routeName: number. Expected string.
[router.buildNavigationState] Invalid routeParams: string. Expected plain object.
```

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, invalid input may return `undefined` instead of throwing.

## 4. Related Methods

| Method                         | Difference                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------- |
| [makeState](./makeState)       | Low-level State factory -- for plugin authors                                   |
| [forwardState](./forwardState) | Resolves forwarding chains only -- returns `{ name, params }`                   |
| [matchPath](./matchPath)       | Matches a URL path to a route -- reverse direction                              |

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
console.log(state.name); // 'new' (resolved)
```

### Default Params

Route default params are applied:

```typescript
const router = createRouter([
  { name: "page", path: "/page", defaultParams: { tab: "overview" } },
]);

const pluginApi = getPluginApi(router);
const state = pluginApi.buildNavigationState("page");
console.log(state.params); // { tab: 'overview' }
```

### Query Channel

`search` is the query channel — the same slot `navigate`, `buildPath`,
`canNavigateTo`, `isActiveRoute` and `makeState` take. Before it existed
(#1571), this was the only entry point where a query intent could not be
spelled at all.

```typescript
const routes = getRoutesApi(router);
routes.add([{ name: "q", path: "/q/:id?lang" }]);

pluginApi.buildNavigationState("q", { id: "7" }, { lang: "fr" });
// { name: 'q', params: { id: '7' }, search: { lang: 'fr' }, path: '/q/7?lang=fr' }
```

An explicit `search` value **beats** a declared query key the caller rode in the
`params` bag — the argument flows through the same `forwardState` seam the other
entry points use, so the precedence is identical everywhere:

```typescript
pluginApi.buildNavigationState("q", { id: "7", lang: "PARAM" }, { lang: "SEARCH" });
// search: { lang: 'SEARCH' },  params: { id: '7' },  path: '/q/7?lang=SEARCH'
```

Omitting `search` (or passing `undefined`) behaves exactly as before the slot
existed, so every two-argument call is unaffected.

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

Segment parameter metadata (which params came from URL vs query for each segment) is stored internally in a WeakMap — not visible on the State object.

### Frozen

The returned state is deeply frozen (`Object.isFrozen(state) === true`).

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

## 6. Migration

The method moved from the router facade to the plugin API:

```typescript
// Before
const state = router.buildNavigationState("route", params);

// After
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
const state = pluginApi.buildNavigationState("route", params);
```

### Migration from skipTransition

`buildNavigationState` replaces the removed `skipTransition` navigation option:

```typescript
// Before (removed)
router.navigate("route", params, { skipTransition: true }, (err, state) => {
  console.log(state);
});

// After
const pluginApi = getPluginApi(router);
const state = pluginApi.buildNavigationState("route", params);
console.log(state);
```

#### Key differences

| Aspect       | `skipTransition`              | `buildNavigationState` |
| ------------ | ----------------------------- | ---------------------- |
| API style    | Callback                      | Synchronous return     |
| Guards       | Skipped but code path complex | Not involved at all    |
| Return type  | `State` via callback          | `State \| undefined`   |
| Side effects | Minimal but non-zero          | Zero                   |

## See Also

- [State](./State) -- State object structure
- [navigate](./navigate) -- Full navigation method
