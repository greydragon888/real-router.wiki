# router.navigateToDefault

## 1. Overview

- **What it does**: Performs navigation to the default route (`defaultRoute`) using preset parameters (`defaultParams`). This is a convenient way to redirect the user to the main/initial route of the application.
- **When to use**:
  - During initial application load to navigate to the start page
  - When handling unknown URLs to redirect to home
  - When resetting navigation to default state
  - After user logout

## 2. Signature

```typescript
router.navigateToDefault(optsOrDone?: NavigationOptions | DoneFn, done?: DoneFn): CancelFn
```

### Usage Examples

```typescript
// Basic example - just navigate to default route
router.navigateToDefault();

// With callback to track result
router.navigateToDefault((err, state) => {
  if (err) {
    console.error("Navigation failed:", err.message);
  } else {
    console.log("Navigated to:", state.name);
  }
});

// With navigation options
router.navigateToDefault({ replace: true });

// With options and callback
router.navigateToDefault({ replace: true, force: true }, (err, state) => {
  if (!err) {
    console.log("Successfully navigated to default route");
  }
});

// Cancel navigation
const cancel = router.navigateToDefault((err) => {
  if (err?.code === "CANCELLED") {
    console.log("Navigation was cancelled");
  }
});

// Cancel after some time
setTimeout(() => cancel(), 100);

// With dynamic defaultRoute callback
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: (getDependency) => {
    const role = getDependency("userRole");
    return role === "admin" ? "admin.dashboard" : "home";
  },
});
router.setDependency("userRole", "admin");
router.start("/some-path");
router.navigateToDefault(); // navigates to "admin.dashboard"
```

## 3. Parameters

### Call Forms

| Form                                | Description                                   |
| ----------------------------------- | --------------------------------------------- |
| `navigateToDefault()`               | Simple navigation without options or callback |
| `navigateToDefault(callback)`       | Navigation with callback for result           |
| `navigateToDefault(opts)`           | Navigation with options                       |
| `navigateToDefault(opts, callback)` | Navigation with options and callback          |

### Argument Descriptions

#### `optsOrDone` (optional)

- **Purpose**: Navigation options or callback function
- **Allowed values**:
  - `NavigationOptions` — object with navigation settings
  - `DoneFn` — callback function `(err?: RouterError, state?: State) => void`
- **Error behavior**: `TypeError` when passing invalid type (string, number, etc.)
- **Default value**: `{}` for options, `noop` for callback

#### `done` (optional)

- **Purpose**: Callback function if first argument is options
- **Allowed values**: `(err?: RouterError, state?: State) => void`
- **Default value**: `noop`

### Options (NavigationOptions)

| Option           | Type      | Default | Description                                                                                                      |
| ---------------- | --------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| `replace`        | `boolean` | `false` | Replace current browser history entry instead of adding new one                                                  |
| `reload`         | `boolean` | `false` | Reload route even if already on it                                                                               |
| `force`          | `boolean` | `false` | Force navigation, ignoring same state check                                                                      |
| `skipTransition` | `boolean` | `false` | Skip transition execution (guards, middleware) — callback receives state but `TRANSITION_SUCCESS` is not emitted |
| `source`         | `string`  | —       | Arbitrary navigation source identifier for debugging                                                             |
| `[key: string]`  | `any`     | —       | Arbitrary additional fields for use in middleware/guards                                                         |

## 4. Return Value

- **Type**: `CancelFn` (function `() => void`)
- **Successful result**: Cancel function that when called interrupts current navigation with `TRANSITION_CANCELLED` error
- **Unsuccessful result**: If `defaultRoute` is not set, returns `noop` — a stub function that does nothing
- **Special cases**:
  - Safe to call cancel function after navigation completes — nothing happens
  - Multiple cancel function calls are safe — callback is called only once

## 5. Side Effects

- **State change**: On successful navigation updates current router state (`router.getState()`)
- **Event triggers**:
  - `TRANSITION_START` — at transition start
  - `TRANSITION_SUCCESS` — on successful completion (unless `skipTransition` is set)
  - `TRANSITION_ERROR` — on navigation error
  - `TRANSITION_CANCEL` — on navigation cancellation
- **Previous navigation cancellation**: If there was an active navigation, it is cancelled

## 6. Possible Errors

| Condition                                          | Behavior                                                         | How to Handle                                           |
| -------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| `defaultRoute` not set                             | Returns `noop`, callback not called, navigation doesn't happen   | Check `router.getOptions().defaultRoute` before calling |
| `defaultRoute` route doesn't exist                 | Callback receives `RouterError` with code `ROUTE_NOT_FOUND`      | Ensure route is added to router                         |
| Router not started                                 | Callback receives `RouterError` with code `ROUTER_NOT_STARTED`   | Call only after `router.start()`                        |
| Guard returned `false`                             | Callback receives `RouterError` with code `CANNOT_ACTIVATE`      | Check canActivate guards logic                          |
| Middleware returned `false`                        | Callback receives `RouterError` with code `TRANSITION_ERR`       | Check middleware logic                                  |
| Navigation cancelled                               | Callback receives `RouterError` with code `TRANSITION_CANCELLED` | Expected behavior when calling cancel function          |
| Already on target route (without `force`/`reload`) | Callback receives `RouterError` with code `SAME_STATES`          | Use `{ force: true }` or `{ reload: true }`             |
| Invalid options type                               | `TypeError` is thrown                                            | Pass only object or callback                            |

## 7. Related Methods

| Method                                  | When to use                                                          |
| --------------------------------------- | -------------------------------------------------------------------- |
| `navigate(name, params?, opts?, done?)` | For navigation to specific route with parameters                     |
| `createRouter(routes, { defaultRoute })` | To set default route at creation time                               |
| `getOptions()`                          | To get current settings including `defaultRoute` and `defaultParams` |
| `isActive()`                            | To check if router is active                                         |

## 8. Behavior

### Main Scenarios

- **Delegation to `navigate()`**: Method is a wrapper over `router.navigate()`, passing `defaultRoute`, `defaultParams`, options and callback
- **Dynamic resolution**: If `defaultRoute` or `defaultParams` are callback functions, they are resolved at the time of the call using `getDependency`. See [RouterOptions](RouterOptions) for details
- **Using `defaultParams`**: If `defaultParams` are set (static or resolved from callback), they are passed to `navigate()` as route parameters
- **Empty `defaultParams`**: If `defaultParams` are not set, empty object `{}` is used
- **Nested routes**: Works correctly with nested routes (`settings.account`, `orders.pending`, etc.)
- **Event lifecycle**: Emits `TRANSITION_START` and `TRANSITION_SUCCESS` in correct order

### Edge Cases

- **Without `defaultRoute`**: If `defaultRoute` is not set in router options (or callback returns `""`), method immediately returns `noop` without calling callback
- **Options are immutable**: `defaultRoute` and `defaultParams` are set at creation time via `createRouter()` and cannot be changed afterwards. However, callback functions allow dynamic behavior by reading dependencies at resolution time
- **Concurrent calls**: With multiple simultaneous calls each returns its own cancel function; previous navigations are automatically cancelled
- **After restart**: Works correctly after `router.stop()` and repeated `router.start()`
- **Call on stopped router**: Delegates to `navigate()`, which returns `ROUTER_NOT_STARTED` error
- **Special characters in params**: Supports unicode, URL characters, empty strings, zero and negative numbers in `defaultParams`

### Guarantees

- Callback is called exactly once (success or error)
- Cancel function is safe for multiple calls
- Navigation options are preserved in `state.meta.options` of resulting state
- Guards and middleware execute in normal order
- Options validation happens before navigation starts with clear error message

---

## Migration from router5

### Version Comparison

|                | router5 (master)                       | Real Router (current)                                                                  |
| -------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
| **Signature**  | `navigateToDefault(...args): () => {}` | `navigateToDefault(optsOrDone?: NavigationOptions \| DoneFn, done?: DoneFn): CancelFn` |
| **Typing**     | Untyped rest parameter                 | Full typing with overloads                                                             |
| **Validation** | Not available                          | Options validation with `TypeError`                                                    |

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
router.navigateToDefault((err) => {
  console.log(err); // RouterError { code: "ROUTE_NOT_FOUND", message: "ROUTE_NOT_FOUND" }
  console.log(err instanceof Error); // true
  console.log(err instanceof RouterError); // true
});
```

**Impact:** Backwards compatible (`code` field preserved), but code checking `err.constructor.name` or `instanceof` may behave differently.

### Migration Checklist

- [ ] **Check all `navigateToDefault()` calls** for invalid arguments
- [ ] **Check options field types:** `replace: true` (boolean), not `replace: "true"` (string)
- [ ] **Update error handling** if using `instanceof Error` or `err.message`
- [ ] **Add TypeError handling** if arguments can be dynamic

### Migration Example

```typescript
// Old code (worked accidentally)
router.navigateToDefault({ replace: "yes" });

// New code (correct)
router.navigateToDefault({ replace: true });
```
