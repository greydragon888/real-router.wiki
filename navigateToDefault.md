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
  console.error("Navigation failed:", err.message);
}

// Concurrent navigation cancels previous
void router.navigateToDefault();
router.navigate("other-route"); // Previous is cancelled

// With dynamic defaultRoute callback
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: (getDependency) => {
    const role = getDependency("userRole");
    return role === "admin" ? "admin.dashboard" : "home";
  },
});
getDependenciesApi(router).set("userRole", "admin");
await router.start("/some-path");
await router.navigateToDefault(); // navigates to "admin.dashboard"
```

## 3. Parameters

### Call Forms

| Form                      | Description                       |
| ------------------------- | --------------------------------- |
| `navigateToDefault()`     | Simple navigation without options |
| `navigateToDefault(opts)` | Navigation with options           |

### Argument Descriptions

#### `opts` (optional)

- **Purpose**: Navigation options
- **Allowed values**: `NavigationOptions` — object with navigation settings
- **Error behavior**: `TypeError` when passing invalid type (string, number, etc.)
- **Default value**: `{}`

### Options (NavigationOptions)

| Option    | Type          | Default     | Description                                                                         |
| --------- | ------------- | ----------- | ----------------------------------------------------------------------------------- |
| `replace` | `boolean`     | `false`     | Replace current browser history entry instead of adding new one                     |
| `reload`  | `boolean`     | `false`     | Reload route even if already on it                                                  |
| `force`   | `boolean`     | `false`     | Force navigation, ignoring same state check                                         |
| `signal`  | `AbortSignal` | `undefined` | Abort signal for external cancellation (see [NavigationOptions](NavigationOptions)) |

## 4. Return Value

- **Type**: `Promise<State>`
- **Successful result**: Promise resolves with the resulting `State` object
- **Unsuccessful result**: Promise rejects with `RouterError`
- **Special cases**:
  - If `defaultRoute` is not set, Promise rejects with `ROUTE_NOT_FOUND`
  - Starting a new navigation cancels the in-progress one; `stop()` or `dispose()` also cancel

## 5. Side Effects

- **State change**: On successful navigation updates current router state (`router.getState()`)
- **Event triggers**:
  - `TRANSITION_START` — at transition start
  - `TRANSITION_SUCCESS` — on successful completion
  - `TRANSITION_ERROR` — on navigation error
  - `TRANSITION_CANCEL` — on navigation cancellation
- **Previous navigation cancellation**: If there was an active navigation, it is cancelled

## 6. Possible Errors

| Condition                                          | Behavior                                                            | How to Handle                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `defaultRoute` not set                             | Promise rejects with `RouterError` with code `ROUTE_NOT_FOUND`      | Check `getPluginApi(router).getOptions().defaultRoute` before calling |
| `defaultRoute` route doesn't exist                 | Promise rejects with `RouterError` with code `ROUTE_NOT_FOUND`      | Ensure route is added to router                                       |
| Router not started                                 | Promise rejects with `RouterError` with code `ROUTER_NOT_STARTED`   | Call only after `router.start()`                                      |
| Guard returned `false`                             | Promise rejects with `RouterError` with code `CANNOT_ACTIVATE`      | Check canActivate guards logic                                        |
| Navigation cancelled                               | Promise rejects with `RouterError` with code `TRANSITION_CANCELLED` | Expected with concurrent navigation or `stop()`/`dispose()`           |
| Already on target route (without `force`/`reload`) | Promise rejects with `RouterError` with code `SAME_STATES`          | Use `{ force: true }` or `{ reload: true }`                           |
| Invalid options type                               | `TypeError` is thrown                                               | Pass only object                                                      |

## 7. Related Methods

| Method                                   | When to use                                                          |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `navigate(name, params?, opts?)`         | For navigation to specific route with parameters                     |
| `router.navigateToNotFound()`            | Set not-found state, preserving the URL                              |
| `createRouter(routes, { defaultRoute })` | To set default route at creation time                                |
| `getOptions()`                           | To get current settings including `defaultRoute` and `defaultParams` |
| `isActive()`                             | To check if router is active                                         |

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
- **Callback throws synchronously**: If a `DefaultRouteCallback` throws while resolving the default route, the error is converted to a `Promise.reject` — `navigateToDefault()` honours its declared `Promise<State>` return type and never escapes a sync exception
- **Callback returns unknown route**: If `DefaultRouteCallback` returns a name absent in the route tree, `navigate()` rejects with `ROUTE_NOT_FOUND`. With [@real-router/validation-plugin](./validation-plugin) installed, the rejection carries an explicit message identifying the `defaultRoute` callback as the source
- **Concurrent calls**: With multiple simultaneous calls previous navigations are automatically cancelled
- **After restart**: Works correctly after `router.stop()` and repeated `router.start()`
- **Call on stopped router**: Delegates to `navigate()`, which returns `ROUTER_NOT_STARTED` error
- **Special characters in params**: Supports unicode, URL characters, empty strings, zero and negative numbers in `defaultParams`

### Guarantees

- Promise resolves or rejects exactly once
- Guards execute in normal order
- Options validation happens before navigation starts with clear error message
- **Fire-and-forget is safe**: called without `await` (e.g. `void router.navigateToDefault()`), expected rejections — `ROUTE_NOT_FOUND` for an unset/empty `defaultRoute`, plus `SAME_STATES`, `TRANSITION_CANCELLED`, `ROUTER_NOT_STARTED`, and `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` for guard blocks — are internally suppressed, so no `unhandledRejection` or spurious error log is emitted (matching `navigate()`). Callers that do `await` / `.catch()` still observe the rejection

---

## Migration from router5

### Version Comparison

|                | router5 (master)                       | Real Router (current)                                         |
| -------------- | -------------------------------------- | ------------------------------------------------------------- |
| **Signature**  | `navigateToDefault(...args): () => {}` | `navigateToDefault(opts?: NavigationOptions): Promise<State>` |
| **Return**     | Cancel function                        | `Promise<State>`                                              |
| **Typing**     | Untyped rest parameter                 | Full typing with overloads                                    |
| **Validation** | Not available                          | Options validation with `TypeError`                           |
| **Cancel**     | Via returned cancel function           | Via concurrent navigation, `stop()`, or `dispose()`           |

### Breaking Changes

#### Options Validation

**router5 (old):**

```typescript
// Any invalid argument was silently ignored
router.navigateToDefault("invalid"); // Worked (as empty options)
router.navigateToDefault(123); // Worked (as empty options)
router.navigateToDefault({ replace: "true" }); // Worked
```

**Real Router (new):**

```typescript
// Invalid arguments throw TypeError
router.navigateToDefault("invalid"); // TypeError
router.navigateToDefault(123); // TypeError
router.navigateToDefault({ replace: "true" }); // TypeError
```

**Impact:** Code that accidentally passed invalid arguments will now fail with error. This improves debugging but requires checking calls.

#### Error Type Changed to RouterError

**router5 (old):**

```typescript
router.navigateToDefault((err) => {
  console.log(err); // { code: "ROUTE_NOT_FOUND" }
  console.log(err instanceof Error); // false
});
```

**Real Router (new):**

```typescript
try {
  await router.navigateToDefault();
} catch (err) {
  console.log(err); // RouterError { code: "ROUTE_NOT_FOUND", message: "ROUTE_NOT_FOUND" }
  console.log(err instanceof Error); // true
  console.log(err instanceof RouterError); // true
}
```

**Impact:** Errors are now proper `RouterError` instances thrown via Promise rejection. Code checking `err.constructor.name` or `instanceof` may behave differently.

### Migration Checklist

- [ ] **Replace callback patterns** with `async`/`await` or `.then()`/`.catch()`
- [ ] **Replace `const cancel = router.navigateToDefault(...)`** — cancel via concurrent navigation, `stop()`, or `dispose()`
- [ ] **Remove `DoneFn` callback arguments** from all `navigateToDefault()` calls
- [ ] **Check all `navigateToDefault()` calls** for invalid arguments
- [ ] **Check options field types:** `replace: true` (boolean), not `replace: "true"` (string)
- [ ] **Update error handling** to use `try`/`catch` instead of callback `err` parameter
- [ ] **Add TypeError handling** if arguments can be dynamic

### Migration Example

```typescript
// Old code (callback-based)
router.navigateToDefault({ replace: "yes" }, (err, state) => {
  if (err) console.error(err);
});

// New code (Promise-based)
try {
  const state = await router.navigateToDefault({ replace: true });
} catch (err) {
  console.error(err);
}
```
