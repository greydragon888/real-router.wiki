# getLifecycleApi().addDeactivateGuard

## 1. Overview

- **What it does**: Registers a guard (protective function) that is called before route deactivation. The guard can allow or block leaving the route.
- **When to use**:
  - For preventing loss of unsaved data
  - For confirming page leave (confirm dialog)
  - For cleaning up resources before leaving (with cancel option)

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

lifecycle.addDeactivateGuard(
  name: string,
  canDeactivateHandler: GuardFnFactory<Dependencies> | boolean,
): void
```

### Types

```typescript
type GuardFnFactory<
  Dependencies extends DefaultDependencies = DefaultDependencies, // DefaultDependencies = object
> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => GuardFn;

type GuardFn = (
  toState: State,
  fromState: State | undefined,
  signal?: AbortSignal,
) => boolean | Promise<boolean>;
```

### Usage Examples

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

// Boolean shorthand -- always allow leaving
lifecycle.addDeactivateGuard("public", true);

// Boolean shorthand -- block leaving
lifecycle.addDeactivateGuard("editor", false);

// Factory function with confirmation
lifecycle.addDeactivateGuard("editor", (router, getDependency) => {
  const formState = getDependency("formState");

  return (toState, fromState) => {
    if (formState.hasUnsavedChanges()) {
      return confirm("Discard unsaved changes?");
    }
    return true; // Allow leaving
  };
});

// Async guard with autosave
lifecycle.addDeactivateGuard("document", (router) => {
  return async (toState, fromState) => {
    await autosave();
    return true; // Allow leaving after save
  };
});
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard is registered
- **Allowed values**:
  - Dot-separated names (`"users.profile"`)
  - ASCII letters, digits, `_`, `-`
  - System routes with `@@` prefix (`"@@notFound"`)
  - Maximum 10,000 characters
- **On error**:
  - `TypeError` for non-strings (`null`, `undefined`, numbers, objects)
  - `TypeError` for the empty string `""` — the root node, which no navigation deactivates, so a guard there would never run
  - `TypeError` for invalid names (spaces, `/`, Unicode, `.route`, `route.`, `route..name`)
  - `TypeError` for names with null-bytes (injection protection)

### `canDeactivateHandler` (required)

- **Type**: `GuardFnFactory<Dependencies> | boolean`
- **Purpose**: Guard logic -- factory function or boolean shorthand
- **Allowed values**:
  - `true` -- always allow deactivation
  - `false` -- always block deactivation
  - Factory function `(router, getDependency) => GuardFn` -- guards return `boolean | Promise<boolean>` (no redirect, no done callback)
- **On error**:
  - `TypeError` for `null`, `undefined`, numbers, strings, objects
  - Error message: `[router.addDeactivateGuard] Handler must be a boolean or factory function, got {type}`

## 4. Return Value

- **Type**: `void`

## 5. Side Effects

- **Guard registration**: Handler is saved in Map and immediately compiled
- **Warning on overwrite**: If guard for route already exists, warning is logged to console
- **Warning/Error on limit reached**:
  - 50 handlers: `console.warn`
  - 100 handlers: `console.error`
  - 200 handlers: throws `Error`

## 6. Possible Errors

| Condition                    | Error Type    | Message                                                                                 |
| ---------------------------- | ------------- | --------------------------------------------------------------------------------------- |
| Router disposed              | `RouterError` | `DISPOSED`                                                                       |
| `name` not a string          | `TypeError`   | `[router.addDeactivateGuard] Route name must be a string, got {type}`                                               |
| `name` is `""` (the root node) | `TypeError` | `[router.addDeactivateGuard] A guard on the root node "" never runs: no navigation activates or deactivates the root` |
| Invalid route name           | `TypeError`   | `[router.addDeactivateGuard] Invalid route name "{name}". Each segment must start with a letter or underscore...`                                                               |
| Name > 10,000 characters     | `TypeError`   | `[router.addDeactivateGuard] Route name exceeds maximum length of 10000 characters. This is a technical safety limit.` |
| Handler not boolean/function | `TypeError`   | `[router.addDeactivateGuard] Handler must be a boolean or factory function, got {type}` |
| Factory returns non-function | `TypeError`   | `[router.canDeactivate] Factory must return a function, got {type}` — the prefix names the guard KIND, not this door |
| Factory returns a thenable — an `async` guard passed where the factory goes | `TypeError` | `[router.canDeactivate] Async guard factories are not supported: the factory returned a thenable. A guard factory returns its guard function synchronously; an async guard is the function it returns.` — core's own, with or without the plugin; the promise is consumed |
| Factory throws error         | `Error`       | Original factory error                                                                  |
| Self-modification attempt    | `Error`       | `Cannot modify route "{name}" during its own registration`                              |
| Limit exceeded (200)         | `RangeError`  | `[router.canDeactivate] Lifecycle handler limit exceeded (200). This indicates too many routes with individual handlers…` — the count is **routes that have a handler**, not handlers on one route: 201 guards on a single route do not reach it, one guard on each of 201 routes does |

## 7. Related Methods

| Method                                      | When to use                          |
| ------------------------------------------- | ------------------------------------ |
| `getLifecycleApi().addActivateGuard()`      | Protection when entering route       |
| `getLifecycleApi().removeDeactivateGuard()` | Remove a previously registered guard |
| `router.canNavigateTo()`                    | Check if navigation would be allowed |
| `router.navigate()`                         | Calls guards during navigation       |

> **Important**: Registering a deactivate guard on a route does NOT block navigating TO that route -- it only blocks navigating FROM it. To block entering a route, use `addActivateGuard()`.

## 8. Behavior

### Main Scenarios

- **Blocking navigation**: If guard answers anything but `true` — `false`, a non-boolean, or a Promise that settles on either — navigation FROM the route is cancelled with `CANNOT_DEACTIVATE` error code
- **A guard that throws or rejects**: navigation FROM the route fails with what it threw, not with `CANNOT_DEACTIVATE` — see [When a guard throws](./guards#when-a-guard-throws)
- **Allowing navigation**: If guard returns `true` or a Promise that resolves to `true`, navigation continues
- **The synchronous asks**: [`navigateToNotFound()`](./navigateToNotFound) — the URL plugins commit its page under `allowNotFound` when the browser lands on a URL no route matches — and [`canNavigateTo()`](./canNavigateTo) call the guard without a `signal` and cannot wait: only `true` allows there, so a Promise refuses even when it would resolve to `true`. A guard like the autosave one above refuses every such departure; one that answers `true` synchronously when there is nothing to save lets them through
- **Overwriting**: New guard replaces previous one (with warning)
- **Guards return boolean only**: No redirect support -- guards can only allow (`true`) or block (anything else)

### Test Examples

```typescript
import { errorCodes } from "@real-router/core";
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

// Blocking navigation FROM a route
await router.start("/home");
await router.navigate("admin");

lifecycle.addDeactivateGuard("admin", false);

let err: any;
try {
  await router.navigate("home");
} catch (error) {
  err = error;
}
expect(err?.code).toBe(errorCodes.CANNOT_DEACTIVATE);

// Boolean false does NOT block navigating TO the route
lifecycle.addDeactivateGuard("admin", false);
expect(router.canNavigateTo("admin")).toBe(true); // Still navigable!

// After removeDeactivateGuard, navigation is allowed again
// (the router is still on "admin" — the navigation above was blocked)
lifecycle.addDeactivateGuard("admin", false);
lifecycle.removeDeactivateGuard("admin");

const state = await router.navigate("home");
expect(state.name).toBe("home"); // Passes
```

### Edge Cases

- **Empty string**: refused with a `TypeError` — `""` is the root node, which no navigation deactivates
- **Non-existent route**: Guard is registered without error (just not called)
- **Boolean shorthand**: `true`/`false` are converted to functions
- **Guards cannot redirect**: Returning a State object does not redirect — it is not `true`, so the navigation is refused with `CANNOT_DEACTIVATE`
- **System routes**: `@@notFound` and other `@@` prefixes are allowed
- **Validation**: Bare core refuses a non-string `name` and the root name `""` itself (`TypeError`); [@real-router/validation-plugin](./validation-plugin) adds the pattern, length and handler checks on top

### Route Name Validation

```typescript
// Valid
lifecycle.addDeactivateGuard("users", true); // Simple name
lifecycle.addDeactivateGuard("users.list", true); // Nested route
lifecycle.addDeactivateGuard("@@notFound", true); // System route

// Invalid
lifecycle.addDeactivateGuard("", true); // TypeError: the root node never deactivates
lifecycle.addDeactivateGuard("   ", true); // TypeError: whitespace only
lifecycle.addDeactivateGuard("route name", true); // TypeError: space in name
lifecycle.addDeactivateGuard("route.", true); // TypeError: ends with dot
lifecycle.addDeactivateGuard("route..name", true); // TypeError: double dot
```

### Atomicity and Consistency

```typescript
// Rollback on factory error
expect(() => {
  // @ts-expect-error — a factory returns a guard function, not null
  lifecycle.addDeactivateGuard("route", () => null); // Factory returns null
}).toThrowError(TypeError);

// Guard is NOT registered -- navigation will proceed without blocking
await router.start("/route");
const state = await router.navigate("other");
// No CANNOT_DEACTIVATE error -- guard wasn't registered
expect(state.name).toBe("other");

// Invalid handler types are rejected
// @ts-expect-error — a handler is a guard factory or a boolean
expect(() => lifecycle.addDeactivateGuard("bad", "string")).toThrowError(
  TypeError,
);
```

### Disposed Router

```typescript
const freshRouter = createRouter(routes);
const freshLifecycle = getLifecycleApi(freshRouter);

freshRouter.dispose();

expect(() => {
  freshLifecycle.addDeactivateGuard("home", true);
}).toThrowError(expect.objectContaining({ code: errorCodes.ROUTER_DISPOSED }));
```

### Limits

```typescript
// 50 handlers -> console.warn
// 100 handlers -> console.error
// 200 handlers -> throw Error

for (let i = 0; i < 200; i++) {
  lifecycle.addDeactivateGuard(`route${i}`, true); // Error on 200th
}
// Error: Lifecycle handler limit exceeded (200)

// Overwriting doesn't increase counter
lifecycle.addDeactivateGuard("route1", false); // Overwrite -- OK

// Limits are separate for addActivateGuard and addDeactivateGuard
// Can have 199 addActivateGuard + 199 addDeactivateGuard
```

### Guarantees

- Factory is called immediately on registration (eager compilation)
- On factory error, rollback occurs (handler is not saved)
- Self-modification is blocked to prevent desync
- Limits are separate for addActivateGuard and addDeactivateGuard (200 each)
- Boolean shorthand is compiled to function
- Throws `RouterError(DISPOSED)` if the router has been disposed
