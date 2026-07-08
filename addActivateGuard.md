# getLifecycleApi().addActivateGuard

## Overview

Registers a guard that runs before a route is activated. The guard can allow or block navigation to the route.

Use cases:

- Protecting routes from unauthorized access
- Checking conditions before navigation (permissions, subscription status, etc.)
- Validating route parameters before entering a route

**Important:** Guards can only return `boolean` (or `Promise<boolean>`). They cannot redirect to another route. If you need redirect behavior, use `canActivate` in the route configuration instead.

## Signature

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

lifecycle.addActivateGuard(name: string, handler: GuardFnFactory<Dependencies> | boolean): void
```

### Types

```typescript
import type { GuardFnFactory } from "@real-router/core";
import type { LifecycleApi } from "@real-router/core/api";

type GuardFn = (
  toState: State,
  fromState: State | undefined,
  signal?: AbortSignal,
) => boolean | Promise<boolean>;

type GuardFnFactory<Dependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => GuardFn;
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getLifecycleApi } from "@real-router/core/api";

const router = createRouter(routes, options);
const lifecycle = getLifecycleApi(router);

// Boolean shorthand -- always allow
lifecycle.addActivateGuard("public", true);

// Boolean shorthand -- always block
lifecycle.addActivateGuard("admin", false);

// Factory function with auth check
lifecycle.addActivateGuard("profile", (router, getDependency) => {
  const auth = getDependency("auth");

  return (toState, fromState) => {
    return auth.isLoggedIn(); // true = allow, false = block
  };
});

// Async guard
lifecycle.addActivateGuard("premium", (router, getDependency) => {
  return async (toState) => {
    const hasAccess = await checkPremiumAccess(toState.params.userId);
    return hasAccess;
  };
});

// Guard with AbortSignal — cooperative cancellation
lifecycle.addActivateGuard("dashboard", () => {
  return async (toState, fromState, signal) => {
    const res = await fetch("/api/auth", { signal }); // auto-cancelled on abort
    return res.ok;
  };
});
```

## Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name for which the guard is registered
- **Allowed values**:
  - Empty string `""` (root route)
  - Dot-separated names (`"users.profile"`)
  - Each segment must start with a letter or underscore, followed by letters, numbers, underscores, or hyphens
  - System routes with `@@` prefix (`"@@router/UNKNOWN_ROUTE"`)
  - Maximum 10,000 characters
- **Throws `TypeError`**:
  - Non-strings (`null`, `undefined`, numbers, objects)
  - Invalid names (spaces, `/`, Unicode, `.route`, `route.`, `route..name`)
  - Names exceeding maximum length

### `handler` (required)

- **Type**: `GuardFnFactory<Dependencies> | boolean`
- **Purpose**: Guard logic -- factory function or boolean shorthand
- **Allowed values**:
  - `true` -- always allow activation
  - `false` -- always block activation
  - Factory function `(router, getDependency) => GuardFn` -- the returned `GuardFn` must return `boolean | Promise<boolean>`
- **Throws `TypeError`**:
  - `null`, `undefined`, numbers, strings, objects, arrays

## Return Value

- **Type**: `void`
- This method does not return anything. There is no fluent chaining.

## Side Effects

- The guard is registered and will be called during navigation when the route activates.
- If a guard for the same route name already exists, it is overwritten.

## Possible Errors

| Condition                       | Error Type    | Message                                                                                                         |
| ------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------- |
| Router is disposed              | `RouterError` | `DISPOSED` (error code: `ROUTER_DISPOSED`)                                                                      |
| `name` is not a string          | `TypeError`   | `[router.addActivateGuard] Route name must be a string, got {type}`                                             |
| Invalid route name format       | `TypeError`   | `[router.addActivateGuard] Invalid route name "{name}". Each segment must start with a letter or underscore...` |
| Name is whitespace only         | `TypeError`   | `[router.addActivateGuard] Route name cannot contain only whitespace`                                           |
| Name exceeds 10,000 chars       | `TypeError`   | `[router.addActivateGuard] Route name exceeds maximum length of 10000 characters...`                            |
| Handler is not boolean/function | `TypeError`   | `[router.addActivateGuard] Handler must be a boolean or factory function, got {type}`                           |

Name and handler validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, no argument validation is performed (the disposed check still applies).

## Related Methods

| Method                                                | Purpose                                            | Wiki Page                                      |
| ----------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| `getLifecycleApi().removeActivateGuard(name)`         | Remove a previously registered activate guard      | [removeActivateGuard](removeActivateGuard)     |
| `getLifecycleApi().addDeactivateGuard(name, handler)` | Register a guard for route deactivation            | [addDeactivateGuard](addDeactivateGuard)       |
| `getLifecycleApi().removeDeactivateGuard(name)`       | Remove a previously registered deactivate guard    | [removeDeactivateGuard](removeDeactivateGuard) |
| `router.canNavigateTo(name)`                          | Check if navigation to a route is allowed          | --                                             |
| `router.navigate(name, params)`                       | Navigate to a route (guards run during navigation) | --                                             |

## Behavior

### Blocking Navigation

When a guard returns `false` (or the boolean shorthand `false` is used), navigation is rejected with error code `CANNOT_ACTIVATE`:

```typescript
const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard("admin", false);

await router.start("/home");

try {
  await router.navigate("admin");
} catch (err) {
  err.code; // "CANNOT_ACTIVATE"
}
```

### Allowing Navigation

When a guard returns `true` (or the boolean shorthand `true` is used), navigation proceeds normally:

```typescript
lifecycle.addActivateGuard("admin", true);

await router.start("/home");
const state = await router.navigate("admin");
state.name; // "admin"
```

### Synchronous Check with canNavigateTo

`canNavigateTo` reflects whether a guard would block navigation:

```typescript
lifecycle.addActivateGuard("admin", false);
router.canNavigateTo("admin"); // false

lifecycle.removeActivateGuard("admin");
router.canNavigateTo("admin"); // true
```

### Removing a Guard Restores Access

After removing a guard, navigation is allowed again:

```typescript
lifecycle.addActivateGuard("admin", false);
lifecycle.removeActivateGuard("admin");

await router.start("/home");
const state = await router.navigate("admin");
state.name; // "admin"
```

### Signal in Guards

Guards receive an optional `AbortSignal` as the third parameter. Use it for cooperative cancellation with `fetch()` or other abortable APIs:

```typescript
lifecycle.addActivateGuard(
  "dashboard",
  () => async (toState, fromState, signal) => {
    const [user, perms] = await Promise.all([
      fetch("/api/user", { signal }).then((r) => r.json()),
      fetch("/api/permissions", { signal }).then((r) => r.json()),
    ]);
    return perms.canAccess;
  },
);
```

- If the signal is aborted (concurrent navigation, `stop()`, `dispose()`, or external `AbortController.abort()`), `fetch()` throws `AbortError`, which the router auto-converts to `TRANSITION_CANCELLED`.
- Guards that don't use the signal continue to work as before — the parameter is optional.

### External guards win over config guards (#1174)

When a route carries **both** a `canActivate`/`canDeactivate` in its route config (a _definition_ guard) and a guard added via `addActivateGuard`/`addDeactivateGuard` (an _external_ guard), the **external** guard is the effective one — regardless of the order they were registered. External guards also survive `replace()` (definition guards are cleared by it). This keeps app-added authorization guards authoritative over config defaults, and makes [`cloneRouter`](clone) deterministic: the clone runs the same effective guard as the base.

### Guards Return Boolean Only -- No Redirect

Both `canActivate` in route configuration and guards registered via `addActivateGuard` use `GuardFnFactory` producing a `GuardFn` that only returns `boolean | Promise<boolean>`. Neither can return a `State` for redirect:

```typescript
// WRONG -- GuardFn cannot return State for redirect
lifecycle.addActivateGuard("admin", (router) => (toState) => {
  return getPluginApi(router).makeState("login"); // This is NOT valid for guards
});

// CORRECT -- return boolean
lifecycle.addActivateGuard("admin", (router, getDependency) => (toState) => {
  const auth = getDependency("auth");
  return auth.isLoggedIn(); // true = allow, false = block
});
```

### Validation

Name and handler validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, no argument validation is performed (the disposed check still applies).

### Disposed Router

Calling `addActivateGuard` after `router.dispose()` throws a `RouterError` with code `ROUTER_DISPOSED`:

```typescript
const router = createRouter(routes);
const lifecycle = getLifecycleApi(router);

router.dispose();

lifecycle.addActivateGuard("home", true); // throws RouterError("DISPOSED")
```

## Migration

The standalone lifecycle API replaces the old `router.addActivateGuard()` method.

**Before (removed):**

```typescript
router.addActivateGuard("admin", guardFactory);
```

**After:**

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard("admin", guardFactory);
```

Key differences:

- Access via `getLifecycleApi(router)` instead of directly on the router instance
- Returns `void` instead of `Router` (no fluent chaining)
- The handler type is `GuardFnFactory` (returns `boolean | Promise<boolean>` only) -- no redirect capability
