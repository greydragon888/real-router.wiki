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
pluginApi.buildNavigationState(name: string, params?: Params): State | undefined
```

### Parameters

| Parameter | Type     | Required | Description                      |
| --------- | -------- | -------- | -------------------------------- |
| `name`    | `string` | Yes      | Route name (e.g. `'users.view'`) |
| `params`  | `Params` | No       | Route parameters (default: `{}`) |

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

| Method                         | Difference                                                          |
| ------------------------------ | ------------------------------------------------------------------- |
| [makeState](./makeState)       | Low-level State factory with custom `meta.id` -- for plugin authors |
| [buildState](./buildState)     | Returns route info (name, params, meta) -- no path, no frozen State |
| [forwardState](./forwardState) | Resolves forwarding chains only -- returns `{ name, params }`       |
| [matchPath](./matchPath)       | Matches a URL path to a route -- reverse direction                  |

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

### State Properties

The returned state contains:

```typescript
{
  name: 'users.view',         // Resolved route name
  params: { id: '123' },      // Merged params
  path: '/users/view/123',    // Built URL path
  meta: {
    id: 5,                    // Unique state ID
    params: { users: {}, 'users.view': { id: 'url' } },
    options: {},               // Always empty (no navigation options)
    redirected: false          // Always false (no actual redirect)
  }
}
```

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
