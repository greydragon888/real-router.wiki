# router.navigateToDefault

## 1. Overview

- **What it does**: Performs navigation to the default route (`defaultRoute`) using preset parameters (`defaultParams`). This is a convenient way to redirect the user to the main/initial route of the application.
- **When to use**:
  - During initial application load to navigate to the start page
  - When handling unknown URLs to redirect to home
  - When resetting navigation to default state
  - After user logout

> **Note**: For unknown URLs when `allowNotFound: true`, prefer `navigateToNotFound()` — it preserves the unmatched URL and sets UNKNOWN_ROUTE state. Use `navigateToDefault()` when you want to **redirect** to the default route (URL changes).

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.navigateToDefault(): Promise<State>;
router.navigateToDefault(opts: NavigationOptions): Promise<State>;
```

### Usage Examples

```typescript
import { getDependenciesApi } from "@real-router/core/api";
// Basic example - just navigate to default route
await router.navigateToDefault();

// With options
await router.navigateToDefault({ replace: true });

// Error handling
try {
  const state = await router.navigateToDefault();
  console.log("Navigated to:", state.name);
} catch (err) {
  console.error("Navigation failed:", err instanceof Error ? err.message : err);
}

// Concurrent navigation cancels previous
void router.navigateToDefault();
router.navigate("other-route"); // Previous is cancelled

// With dynamic defaultRoute callback — a second router, configured for it
const roleRouter = createRouter<MyDependencies>(routes, {
  defaultRoute: (getDependency) => {
    const role = getDependency("userRole");
    return role === "admin" ? "admin.dashboard": "home";
  },
});
getDependenciesApi(roleRouter).set("userRole", "admin");
await roleRouter.start("/some-path");
await roleRouter.navigateToDefault(); // navigates to "admin.dashboard"
```

## 3. Parameters

### Call Forms

| Form | Description |
| ------------------------- | --------------------------------- |
| `navigateToDefault()` | Simple navigation without options |
| `navigateToDefault(opts)` | Navigation with options |

### Argument Descriptions

#### `opts` (optional)

- **Purpose**: Navigation options
- **Allowed values**: `NavigationOptions` — object with navigation settings
- **Error behavior**: `TypeError` when passing invalid type (string, number, etc.)
- **Default value**: `{}`

### Options (NavigationOptions)

| Option | Type | Default | Description |
| --------- | ------------- | ----------- | ----------------------------------------------------------------------------------- |
| `replace` | `boolean` | `false` | Replace current browser history entry instead of adding new one |
| `reload` | `boolean` | `false` | Reload route even if already on it |
| `force` | `boolean` | `false` | Force navigation, ignoring same state check |
| `signal` | `AbortSignal` | `undefined` | Abort signal for external cancellation (see [NavigationOptions](NavigationOptions)) |

## 4. Return Value

- **Type**: `Promise<State>`
- **Successful result**: Promise resolves with the resulting `State` object
- **Unsuccessful result**: Promise rejects with a `RouterError` when the router refuses or cancels the navigation, and with the error itself when an option callback, a guard or another callback throws
- **Special cases**:
  - If `defaultRoute` is not set, Promise rejects with `ROUTE_NOT_FOUND`
  - If a `defaultRoute`, `defaultParams` or `defaultSearch` callback returns a thenable, Promise rejects with a `TypeError` that has no `code` (see §6)
  - Starting a new navigation cancels the in-progress one; `stop()` or `dispose()` also cancel

## 5. Side Effects

- **State change**: On successful navigation updates current router state (`router.getState()`)
- **Event triggers**:
  - `TRANSITION_START` — at transition start
  - `TRANSITION_SUCCESS` — on successful completion
  - `TRANSITION_ERROR` — on navigation error, one before the transition starts included: `defaultRoute` not set, an option callback that throws. `toState` is then `undefined`
  - `TRANSITION_CANCEL` — on navigation cancellation
- **Previous navigation cancellation**: If there was an active navigation, it is cancelled

## 6. Possible Errors

| Condition | Behavior | How to Handle |
| -------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `defaultRoute` not set | Promise rejects with `RouterError` with code `ROUTE_NOT_FOUND` | Check `getPluginApi(router).getOptions().defaultRoute` before calling |
| `defaultRoute` route doesn't exist | Promise rejects with `RouterError` with code `ROUTE_NOT_FOUND` | Ensure route is added to router |
| An option callback (`defaultRoute`, `defaultParams`, `defaultSearch`) returns a thenable | Promise rejects with `TypeError: [router.navigateToDefault] Async option callbacks are not supported: {option} returned a thenable. …` (no `code`), logged as `Unexpected navigation error`; the options after it are not resolved, and the promise is consumed | Return the value synchronously — load what the callback needs into a dependency before the call |
| Router not started | Promise rejects with `RouterError` with code `NOT_STARTED` | Call only after `router.start()` |
| Called from a plugin's `onStart` or a `$start` listener | **Throws** `RouterError` with code `REENTRANT_NAVIGATION` synchronously | The `$start` emit is a counted dispatch — defer with `queueMicrotask` / `await`, or navigate after `start()` resolves |
| Called from a **start interceptor**, before `next()` | Promise rejects with `RouterError` with code `NOT_STARTED` | The boot has not committed yet and would overwrite it — the message names that window |
| Guard returned `false` | Promise rejects with `RouterError` with code `CANNOT_ACTIVATE` | Check canActivate guards logic |
| Guard threw or rejected | Promise rejects with the guard's own error, logged as `Unexpected navigation error` | Fix the guard — see [When a guard throws](./guards#when-a-guard-throws) |
| Navigation cancelled | Promise rejects with `RouterError` with code `CANCELLED` | Expected with concurrent navigation or `stop()`/`dispose()` |
| Already at the target path (without `force`/`reload`) | Promise rejects with `RouterError` with code `SAME_STATES` | Use `{ force: true }` or `{ reload: true }` |
| Invalid options type | `TypeError` is thrown | Pass only object |

## 7. Related Methods

| Method | When to use |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `navigate(name, params?, search?, opts?)` | For navigation to specific route with parameters |
| `router.navigateToNotFound()` | Set not-found state, preserving the URL |
| `createRouter(routes, { defaultRoute })` | To set default route at creation time |
| `getPluginApi(router).getOptions()` | To get current settings including `defaultRoute` and `defaultParams` |
| `isActive()` | To check if router is active |

## 8. Behavior

### Main Scenarios

- **Delegation to `navigate()`**: Method is a wrapper over `router.navigate()`, passing `defaultRoute`, `defaultParams`, and options
- **Dynamic resolution**: If `defaultRoute` or `defaultParams` are callback functions, they are resolved at the time of the call using `getDependency`. See [RouterOptions](RouterOptions) for details
- **Using `defaultParams`**: If `defaultParams` are set (static or resolved from callback), they are passed to `navigate()` as route parameters
- **Empty `defaultParams`**: If `defaultParams` are not set, empty object `{}` is used
- **Nested routes**: Works correctly with nested routes (`settings.account`, `orders.pending`, etc.)
- **Event lifecycle**: Emits `TRANSITION_START` and `TRANSITION_SUCCESS` in correct order

### Edge Cases

- **Without `defaultRoute`**: If `defaultRoute` is not set in router options (or callback returns `""`), the returned Promise rejects with `ROUTE_NOT_FOUND`
- **Options are immutable**: `defaultRoute` and `defaultParams` are set at creation time via `createRouter()` and cannot be changed afterwards. However, callback functions allow dynamic behavior by reading dependencies at resolution time
- **Callback throws synchronously**: If a `DefaultRouteCallback` throws while resolving the default route, the Promise rejects with that error, and `onTransitionError` receives it — `navigateToDefault()` honours its declared `Promise<State>` return type and never escapes a sync exception
- **Callback returns unknown route**: If `DefaultRouteCallback` returns a name absent in the route tree, `navigate()` rejects with `ROUTE_NOT_FOUND`. With [@real-router/validation-plugin](./validation-plugin) installed, the rejection carries an explicit message identifying the `defaultRoute` callback as the source
- **Concurrent calls**: With multiple simultaneous calls previous navigations are automatically cancelled
- **After restart**: Works correctly after `router.stop()` and repeated `router.start()`
- **Call on stopped router**: Delegates to `navigate()`, which returns `NOT_STARTED` error
- **Special characters in params**: Supports unicode, URL characters, empty strings, zero and negative numbers in `defaultParams`

### Guarantees

- Promise resolves or rejects exactly once
- Guards execute in normal order
- Options validation happens before navigation starts with clear error message
- **Fire-and-forget is safe**: called without `await` (e.g. `void router.navigateToDefault()`), expected rejections — `ROUTE_NOT_FOUND` for an unset/empty `defaultRoute`, plus `SAME_STATES`, `CANCELLED`, `NOT_STARTED`, and `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` for guard blocks — are internally suppressed, so no `unhandledRejection` or spurious error log is emitted (matching `navigate()`). Callers that do `await` / `.catch()` still observe the rejection. Any other rejection is not left unhandled either: it is logged once as `[router] Unexpected navigation error`, whether or not the caller catches it
