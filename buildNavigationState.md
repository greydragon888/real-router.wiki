# buildNavigationState

## 1. Overview

- **What it does**: Builds a complete frozen `State` object for a route without triggering navigation, lifecycle hooks, or events
- **When to use**:
  - Preview what a navigation would produce (dry-run)
  - Pre-compute state for SSR or testing
  - Build state for external systems (analytics, logging) without side effects
  - Replacement for removed `skipTransition` option

## 2. Signature

```typescript
router.buildNavigationState(name: string, params?: Params): State | undefined
```

### Parameters

| Parameter | Type     | Required | Description                  |
| --------- | -------- | -------- | ---------------------------- |
| `name`    | `string` | Yes      | Route name (e.g. `'users.view'`) |
| `params`  | `Params` | No       | Route parameters (default: `{}`) |

### Return Value

- **`State`** — Frozen state object if route exists
- **`undefined`** — If route does not exist

### Usage Examples

```typescript
// Basic usage
const state = router.buildNavigationState('users.view', { id: 123 });
if (state) {
  console.log(state.name);   // 'users.view'
  console.log(state.path);   // '/users/view/123'
  console.log(state.params); // { id: '123' }
}

// Route not found
const missing = router.buildNavigationState('nonexistent');
console.log(missing); // undefined

// Destructured usage
const { buildNavigationState } = router;
const state = buildNavigationState('home');
```

## 3. Side Effects

- **No state change**: Does not modify `router.getState()` or `router.getPreviousState()`
- **No events**: Does not emit `TRANSITION_START`, `TRANSITION_SUCCESS`, or `TRANSITION_ERROR`
- **No guards**: Does not run `canActivate` / `canDeactivate` guards
- **No middleware**: Does not execute middleware chain
- **Pure**: Safe to call at any time, including before `start()`

## 4. Possible Errors

| Error | Condition | Example |
| ----- | --------- | ------- |
| `TypeError` | `name` is not a string | `buildNavigationState(123)` |
| `TypeError` | `name` is `null` or `undefined` | `buildNavigationState(null)` |
| `TypeError` | `params` is not a plain object | `buildNavigationState('r', 'bad')` |

Error messages include `"buildNavigationState"` for easy identification.

With `noValidate: true`, validation is skipped and invalid input returns `undefined` instead of throwing.

## 5. Behavior

### Route Forwarding

Forwarded routes are resolved automatically:

```typescript
router.addRoute({ name: 'old', path: '/old', forwardTo: 'new' });
router.addRoute({ name: 'new', path: '/new' });

const state = router.buildNavigationState('old');
console.log(state.name); // 'new' (resolved)
```

### Default Params

Route default params are applied:

```typescript
router.addRoute({ name: 'page', path: '/page', defaultParams: { tab: 'overview' } });

const state = router.buildNavigationState('page');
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

### Works Before start()

```typescript
const router = createRouter(routes);
// Router not started
const state = router.buildNavigationState('home');
// Works — returns valid State
```

## 6. Migration from skipTransition

`buildNavigationState` replaces the removed `skipTransition` navigation option:

```typescript
// Before (removed)
router.navigate('route', params, { skipTransition: true }, (err, state) => {
  console.log(state);
});

// After
const state = router.buildNavigationState('route', params);
console.log(state);
```

### Key differences

| Aspect | `skipTransition` | `buildNavigationState` |
| --- | --- | --- |
| API style | Callback | Synchronous return |
| Guards/middleware | Skipped but code path complex | Not involved at all |
| Return type | `State` via callback | `State \| undefined` |
| Side effects | Minimal but non-zero | Zero |

## 7. Related Methods

| Method | Difference |
| --- | --- |
| [buildState](./buildState) | Returns route info (name, params, meta) — no path, no frozen State |
| [makeState](./makeState) | Low-level State factory with custom meta.id — for plugin authors |
| [navigate](./navigate) | Full navigation with guards, middleware, events, state change |
| [buildPath](./buildPath) | Returns only the URL path string |

## See Also

- [NavigationOptions](./NavigationOptions) — Navigation options reference
- [State](./State) — State object structure
- [navigate](./navigate) — Full navigation method
