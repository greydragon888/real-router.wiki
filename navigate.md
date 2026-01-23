# router.navigate

## 1. Overview

- **What it does**: Performs programmatic navigation to the specified route, triggering the full transition lifecycle (guards, middleware, events).
- **When to use**: For programmatic navigation between pages/states in response to user actions or application logic.

## 2. Signature

```typescript
router.navigate(name: string, callback?: DoneFn): CancelFn;
router.navigate(name: string, params: Params, callback?: DoneFn): CancelFn;
router.navigate(name: string, params: Params, opts: NavigationOptions, callback?: DoneFn): CancelFn;
```

### Usage Examples

```typescript
// Basic navigation
router.navigate("users");

// Navigation with parameters
router.navigate("users.view", { id: 123 });

// Navigation with callback for result handling
router.navigate("profile", (err, state) => {
  if (err) {
    console.error("Navigation failed:", err.code);
  } else {
    console.log("Navigated to:", state.name);
  }
});

// Navigation with options and callback
router.navigate(
  "orders.view",
  { id: 42 },
  { replace: true, reload: true },
  (err, state) => {
    if (!err) console.log("Arrived at:", state.path);
  },
);

// Cancel navigation
const cancel = router.navigate("slow-route", { id: 1 });
cancel(); // Will cancel if transition not yet completed
```

## 3. Parameters

### Call Forms (polymorphic method)

| Form                                     | Description                             |
| ---------------------------------------- | --------------------------------------- |
| `navigate(name)`                         | Simple navigation without parameters    |
| `navigate(name, callback)`               | Navigation with callback                |
| `navigate(name, params)`                 | Navigation with route parameters        |
| `navigate(name, params, callback)`       | Navigation with parameters and callback |
| `navigate(name, params, opts)`           | Navigation with parameters and options  |
| `navigate(name, params, opts, callback)` | Full form with all arguments            |

### Argument Descriptions

#### `name: string` (required)

- **Purpose**: Target route name (dot notation for nested routes)
- **Allowed values**: String matching a registered route
- **Examples**: `"users"`, `"orders.view"`, `"settings.profile"`
- **Error behavior**:
  - `""` (empty string) -> `ROUTE_NOT_FOUND` via callback
  - `null`/`undefined`/number -> `TypeError` (synchronous throw)
  - Non-existent route -> `ROUTE_NOT_FOUND` via callback + `TRANSITION_ERROR` event

#### `params?: Params` (optional)

- **Purpose**: Route parameters (substituted in URL)
- **Allowed values**: Object with string keys and values: `string | number | boolean | array`
- **Default value**: `{}`
- **Error behavior**:
  - `null`/`undefined` -> interpreted as `{}`
  - `NaN`, `Infinity`, `-Infinity` values in params -> `TypeError` (not serializable)

#### `opts?: NavigationOptions` (optional)

- **Purpose**: Transition control options
- **Default value**: `{}`
- **Error behavior**:
  - Invalid type (string, number, array) -> `TypeError` with message `[router.navigate] Invalid options`
  - Invalid field types (e.g., `replace: "true"`) -> `TypeError`

#### `callback?: DoneFn` (optional)

- **Purpose**: Callback invoked after navigation completes
- **Signature**: `(error?: RouterError, state?: State) => void`
- **Behavior**: Callback is called safely — exceptions in it are logged but don't break the router

### Options (NavigationOptions)

| Option            | Type      | Default | Description                                                          |
| ----------------- | --------- | ------- | -------------------------------------------------------------------- |
| `replace`         | `boolean` | `false` | Replace current history entry instead of adding new one              |
| `reload`          | `boolean` | `false` | Reload route even if states are equal (triggers lifecycle)           |
| `force`           | `boolean` | `false` | Force transition, ignoring state equality check                      |
| `skipTransition`  | `boolean` | `false` | Return state without executing transition (dry-run) — **deprecated** |
| `forceDeactivate` | `boolean` | `false` | Skip `canDeactivate` guards (data loss risk!)                        |
| `redirected`      | `boolean` | `false` | **Internal**: redirect flag (set automatically)                      |
| `[key: string]`   | `any`     | —       | Arbitrary custom fields are preserved in `state.meta.options`        |

## 4. Return Value

- **Type**: `CancelFn` — function `() => void`
- **Successful result**: Function to cancel current transition
- **Unsuccessful result**: Returns noop function (safe to call multiple times)
- **Special cases**:
  - For `ROUTER_NOT_STARTED`, `ROUTE_NOT_FOUND`, `SAME_STATES`, `skipTransition: true` — returns noop
  - Calling cancel after transition completes is safe (does nothing)

## 5. Side Effects

- **State change**: On successful transition `router.setState(newState)` is called
- **Event triggers** (in order):
  1. `TRANSITION_START` — before executing guards
  2. `TRANSITION_SUCCESS` — after successful transition (not with `skipTransition`)
  3. `TRANSITION_ERROR` — on error (guard block, route not found, etc.)
  4. `TRANSITION_CANCEL` — on transition cancellation
- **Browser impact**: When using browser plugin — URL and history changes
- **`isNavigating()` flag state**: `true` between `TRANSITION_START` and completion

## 6. Possible Errors

| Condition                              | Error Code             | Behavior                                      | How to Handle                       |
| -------------------------------------- | ---------------------- | --------------------------------------------- | ----------------------------------- |
| Router not started                     | `ROUTER_NOT_STARTED`   | Callback with error, noop function, no events | Check `router.isStarted()`          |
| Route not found                        | `ROUTE_NOT_FOUND`      | Callback + `TRANSITION_ERROR` event           | Check route name                    |
| Current and target states equal        | `SAME_STATES`          | Callback + `TRANSITION_ERROR` event           | Use `reload: true` or `force: true` |
| Guard `canActivate` returned `false`   | `CANNOT_ACTIVATE`      | Callback + `TRANSITION_ERROR` event           | Check guard logic                   |
| Guard `canDeactivate` returned `false` | `CANNOT_DEACTIVATE`    | Callback + `TRANSITION_ERROR` event           | Use `forceDeactivate: true`         |
| Transition cancelled                   | `TRANSITION_CANCELLED` | Callback + `TRANSITION_CANCEL` event          | Expected when calling cancel()      |
| Invalid `name` (null/undefined)        | —                      | **Synchronous throw TypeError**               | Validate input data                 |
| Invalid `opts` (not object)            | —                      | **Synchronous throw TypeError**               | Validate options                    |
| Invalid params (NaN/Infinity)          | —                      | **Synchronous throw TypeError**               | Use finite numbers                  |

## 7. Related Methods

| Method              | When to use                                        |
| ------------------- | -------------------------------------------------- |
| `navigateToDefault` | Navigate to default route (from router settings)   |
| `buildState`        | Build state object without navigation (validation) |
| `matchPath`         | Determine route by URL path                        |
| `isNavigating`      | Check if transition is in progress                 |
| `canActivate`       | Register guard for route entry                     |
| `canDeactivate`     | Register guard for route exit                      |
| `useMiddleware`     | Add middleware for transition handling             |

## 8. Behavior

### Main Scenarios

- Successful navigation updates `router.getState()` and calls callback with `(undefined, state)`
- Navigation with parameters substitutes them in URL path: `navigate("users.view", { id: 123 })` -> `/users/view/123`
- Navigation to nested routes invokes guards of all segments in chain
- With `reload: true` or `force: true` — transition executes even to current state
- Navigation options are preserved in `state.meta.options`
- Route default params are extended with passed parameters

### Edge Cases

- **Parallel navigations**: When starting new navigation during async transition — previous transition is cancelled (`TRANSITION_CANCELLED`)
- **Calling `router.stop()` during guard**: Transition is cancelled with `TRANSITION_CANCELLED`
- **Promise in guard resolves after cancellation**: Ignored (callback not called again)
- **Dot notation edge cases** (`.users`, `users.`, `users..view`) — `ROUTE_NOT_FOUND`
- **Case-sensitive**: Routes are case-sensitive (`Users` != `users`)
- **Callback throws exception**: Exception is logged but doesn't break router

### Guarantees

- Callback is called exactly once (either with error or state)
- `TRANSITION_START` always precedes other transition events
- After `TRANSITION_SUCCESS` — `router.getState()` contains new state
- `isNavigating()` returns `true` during `TRANSITION_START` handlers
- With `skipTransition: true` — router state is NOT changed, callback receives preview-state
- Guards are replaced, not accumulated when re-registering on same route
- State objects are frozen (immutable)

---

## Migration from router5

### Version Comparison

|               | router5 (master)                         | Real Router (current)                                                                                                        |
| ------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Signature** | `navigate(...args): void \| CancelFn`    | `navigate(name: string, paramsOrDone?: Params \| DoneFn, optsOrDone?: NavigationOptions \| DoneFn, done?: DoneFn): CancelFn` |
| **Typing**    | JavaScript (no types)                    | Full TypeScript typing                                                                                                       |
| **Export**    | `export default function withNavigation` | `export function withNavigation`                                                                                             |

### Breaking Changes

| Severity     | What Changed               | Was                                                               | Now                                       | Impact                                               |
| ------------ | -------------------------- | ----------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------- |
| **CRITICAL** | Redirects from guards      | Guards could return `{ redirect: { name, params } }` for redirect | Guards CANNOT redirect                    | Code with redirects in guards will break             |
| **CRITICAL** | Error format               | `{ code: string }` — plain object                                 | `RouterError` — class with methods        | Check `err.code` works, but `instanceof` will change |
| **HIGH**     | `router.cancel()` method   | Public method on router                                           | Removed, use CancelFn from navigate()     | Direct `router.cancel()` calls will break            |
| **HIGH**     | `transitionToState` method | Public method on router                                           | Renamed to `navigateToState`              | Code with `router.transitionToState()` will break    |
| **MEDIUM**   | Options validation         | No validation — any values accepted                               | Strict field type validation              | Invalid options will throw TypeError                 |
| **MEDIUM**   | Params validation          | No validation                                                     | NaN/Infinity rejected with TypeError      | Code with NaN in params will break                   |
| **MEDIUM**   | Name validation            | No validation — silently failed                                   | null/undefined throw TypeError            | Early error detection                                |
| **LOW**      | TRANSITION_START event     | After cancel() of previous                                        | Before cancel(), with navigating flag set | isNavigating() = true in START handlers              |
| **LOW**      | meta.redirected            | Always false                                                      | Reflects opts.redirected                  | More accurate redirect information                   |
| **LOW**      | Return from navigate       | void or CancelFn (inconsistent)                                   | Always CancelFn (noop if no transition)   | Consistent API                                       |

### Migration Examples

#### Redirects from Guards (CRITICAL)

```typescript
// Code that will break (router5)
router.canActivate("protected", () => (toState, fromState, done) => {
  if (!isAuthenticated) {
    // In router5 this triggered navigation to login
    done({ redirect: { name: "login", params: {} } });
    return;
  }
  done();
});

// Code after migration (Real Router)
// Use middleware for redirects
router.useMiddleware(() => (toState, fromState, done) => {
  if (toState.name === "protected" && !isAuthenticated) {
    // Middleware can return redirect
    return { name: "login", params: {} };
  }
  return true;
});
```

#### router.cancel() Method (HIGH)

```typescript
// Code that will break (router5)
router.navigate("slow-page", { id: 1 });
// ... later
router.cancel(); // Method removed!

// Code after migration (Real Router)
const cancel = router.navigate("slow-page", { id: 1 });
// ... later
cancel(); // Use returned function
```

#### transitionToState Method (HIGH)

```typescript
// Code that will break (router5)
router.transitionToState(toState, fromState, opts, callback);

// Code after migration (Real Router)
router.navigateToState(toState, fromState, opts, callback, emitSuccess);
// Note: 5th parameter emitSuccess added
```

#### Options Validation (MEDIUM)

```typescript
// Code that will break (Real Router)
router.navigate("users", {}, { replace: "true" }); // TypeError!
router.navigate("users", {}, "options"); // TypeError!

// Correct code
router.navigate("users", {}, { replace: true }); // boolean, not string
```

### Migration Checklist

- [ ] **Remove redirects from guards** — move to middleware
- [ ] **Replace `router.cancel()`** with saving CancelFn from navigate()
- [ ] **Replace `transitionToState`** with `navigateToState`
- [ ] **Check options types** — `replace`, `reload`, `force` must be boolean
- [ ] **Check params for NaN/Infinity** — will be rejected
- [ ] **Update error handling** — err is now RouterError (but err.code works)

### Finding Problematic Code

```bash
# Find redirects in guards
grep -r "redirect:" --include="*.ts" --include="*.js" | grep -E "canActivate|canDeactivate"

# Find router.cancel()
grep -r "router.cancel()" --include="*.ts" --include="*.js"

# Find transitionToState
grep -r "transitionToState" --include="*.ts" --include="*.js"

# Find invalid options
grep -r "replace: ['\"]" --include="*.ts" --include="*.js"
```
