# router.canNavigateTo

## 1. Overview

- **What it does**: Synchronously checks if navigation to a route would be allowed by guards, without performing actual navigation
- **When to use**:
  - For RBAC (Role-Based Access Control) — filtering navigation menus based on user permissions
  - For conditional rendering — showing/hiding UI elements based on route accessibility
  - For button state management — disabling navigation buttons when access is denied
  - For pre-navigation validation — checking access before triggering navigation

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.canNavigateTo(
  name: string,
  params?: Params,
  search?: SearchParams,
): boolean
```

> **An own `__proto__` key changes nothing here.** The predicate answers exactly
> as `navigate` would: the key is DROPPED by the router's own copy on both paths,
> so a bag carrying it is neither refused nor treated differently, and the answer
> reflects the route's guards as usual.

### Types

```typescript
interface Params {
  [key: string]: ParamValue; // a state value — see State › Params
}
type SearchParams = Record<string, ParamValue>;
```

Two channels, same split as `navigate`: **path** params in slot 2,
**query** params in slot 3. Pass a key the route declares with `?` in the
`params` bag and the predicate returns `false` — see
[Mis-channelled input](#mis-channelled-input) below.

### Usage Examples

```typescript
// RBAC menu filtering
const navigationItems = menuConfig
  .filter(item => router.canNavigateTo(item.route))
  .map(item => renderNavItem(item));

// Button disabling
<button
  disabled={!router.canNavigateTo('users.edit', { id: userId })}
  onClick={() => router.navigate('users.edit', { id: userId })}
>
  Edit User
</button>

// Pre-navigation check
function navigateToAdmin() {
  if (!router.canNavigateTo('admin')) {
    showNotification('Access denied');
    return;
  }
  router.navigate('admin');
}

// Nested route hierarchy (checks parent guards too)
const lifecycle = getLifecycleApi(router);
lifecycle.addActivateGuard('admin', () => () => ability.can('access', 'Admin'));
lifecycle.addActivateGuard('admin.users', () => () => ability.can('read', 'User'));

router.canNavigateTo('admin.users');
// Checks: admin guard → admin.users guard
// Returns false if ANY guard fails

// Forwarded routes (resolves forwarding first)
getRoutesApi(router).add([
  { name: 'old-url', path: '/old', forwardTo: 'new-url' },
  { name: 'new-url', path: '/new' },
]);
lifecycle.addActivateGuard('new-url', false);

router.canNavigateTo('old-url'); // false (checks new-url guard)

// Conditional rendering with React
function AdminLink() {
  const canAccess = router.canNavigateTo('admin');

  if (!canAccess) return null;

  return <Link routeName="admin">Admin Panel</Link>;
}
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name to check accessibility for
- **Allowed values**:
  - Empty string `""` (root route)
  - Dot-separated names (`"users.profile"`)
  - ASCII letters, digits, `_`, `-`
  - System routes with `@@` prefix (`"@@router/UNKNOWN_ROUTE"`)
  - Maximum 10,000 characters
- **Behavior**:
  - Non-existent route → returns `false`
  - Forwarded route → resolves forwarding first, then checks target route

### `params` (optional)

- **Type**: `Params` — its values are [state values](State#params)
- **Purpose**: **Path** parameters — the route's `:slot` segments
- **Default**: `{}` (empty object)
- **Usage**: Needed for routes with dynamic segments (e.g., `/users/:id`). Omitting a required path param makes the target unbuildable, so the predicate returns `false` (it does not throw) — supply the params to get a guard-based answer.

### `search` (optional)

- **Type**: `SearchParams` — its values are [state values](State#params)
- **Purpose**: **Query** parameters — the names the route declares with `?` (e.g. `/search?q&page`)
- **Default**: `{}` (empty object)
- **Usage**: The same channel `navigate(name, params, search)` takes. Query values belong here, not in `params`.

#### Mis-channelled input

Handing a **declared query** key in the **path** bag returns `false`, because
`navigate` refuses that exact argument shape with a synchronous `TypeError`
(the always-on channel guard). The predicate answers what `navigate` would do —
it does not throw, and it does not promise a navigation that would:

```typescript
// Route: { name: "search", path: "/search?q" }

router.canNavigateTo("search", { q: "shoes" }); // false — `q` is a QUERY name
router.navigate("search", { q: "shoes" }); // throws TypeError

router.canNavigateTo("search", {}, { q: "shoes" }); // true  ✅
router.navigate("search", {}, { q: "shoes" }); // navigates ✅
```

Two shapes are deliberately **not** mis-channels, in the predicate and in
`navigate` alike:

- a name that occupies both a path slot and a query declaration
  (`/items/:id?id`) is legitimately path-owned, so `canNavigateTo("item", { id: "7" })`
  stays `true`;
- an `undefined` value is the removal marker, not a value in the wrong channel.

## 4. Return Value

- **Type**: `boolean`
- **Values**:
  - `true` — navigation would be allowed (all guards pass)
  - `false` — navigation would be blocked: a guard fails, the route doesn't exist, a required path param is missing so the target can't be built, or a declared query key was handed in the `params` bag

## 5. Side Effects

- **No side effects**: Method does NOT modify router state or trigger any events
- **No navigation**: Does not perform actual navigation
- **No state change**: Current route remains unchanged
- **Async-guard diagnostic**: An async guard on the path resolves to `false`. The warning that the guard is async is logged **only** when `@real-router/validation-plugin` is registered — async-in-a-sync-predicate is a usage mismatch, and runtime DX diagnostics are opt-in via the plugin. A guard whose promise **rejects** is a crashed guard, and core logs it as it logs a throw (below), once the promise rejects — after `canNavigateTo` has returned `false`
- **Non-boolean diagnostic**: A guard that answers neither a boolean nor a promise — a string, an object, `undefined` — resolves to `false`, the answer `navigate()` gives it too (it refuses the navigation). Core stays **silent**; `@real-router/validation-plugin` names the guard and the type of its answer: `[router.canNavigateTo] Guard for "admin" must answer true or false, got string — read as a refusal.`
- **Throwing-guard diagnostic**: A guard that _throws_ — or answers a value whose `then` throws on read — resolves to `false` and core logs a `logger.warn` **directly** (no plugin required) — a crashed guard is an operational fault, not a clean block, so it is never silent. A guard whose promise rejects, or whose `then` throws when called, gets the same `logger.warn` once the promise settles. `navigate()` surfaces the same throw via `TRANSITION_ERROR`
- **Total — no input makes it throw**: the same `false` + `logger.warn` covers everything that runs user code while the predicate answers, not just guards: a dynamic `forwardTo` callback, a plugin's `forwardState` interceptor, the route's `encodeParams`, and the **argument bags themselves**. The line comes with every call, so an encoder that reads a param the caller did not pass logs on every render of a menu: `[router.canNavigateTo] Printing route "day" threw while answering the predicate; treating the route as unreachable.` — pass the param, or check it in the encoder. The bags matter because the predicate reads them key by key, so a `Proxy`, a getter, or a framework's reactive object whose read throws is answered rather than propagated into your render — and an ABSENT bag counts, in both spellings: `canNavigateTo(name, null)` answers exactly what `canNavigateTo(name, undefined)` answers, on a route that declares query params as much as on one that does not. This is bare core's property: with [`@real-router/validation-plugin`](./validation-plugin) registered, an argument its check refuses throws a `TypeError` (§6), and so does a `params` or `search` bag whose shape cannot be read.

## 6. Possible Errors

Nothing the predicate _evaluates_ can make it throw — every routing outcome, and
every crash in user code it runs while answering, comes back as `false`:

- Non-existent route → `false`
- Missing required path param (target path can't be built) → `false`, with nothing logged
- Declared query key handed in the `params` bag → `false`
- Async guard encountered → `false` (the async warning is logged only under `@real-router/validation-plugin`; core logs a rejection of its promise, as it logs a throw)
- Guard answers neither a boolean nor a promise → `false`, as `navigate()` refuses it (warning logged only under `@real-router/validation-plugin`; core is silent)
- Guard throws error, or its answer's `then` throws on read → `false` (core logs a `logger.warn` — the guard crashed rather than cleanly blocked)
- A dynamic `forwardTo`, a `forwardState` interceptor or the route's `encodeParams` that throws, or an argument bag that throws on read → `false` + `logger.warn`
- A dynamic `forwardTo` that returns **cleanly** but names a route the table does not hold, closes a cycle, or hands back a non-string → `false` + `logger.warn` as well. Nothing in user code threw here: CORE refuses from inside the same `try`, and the swallowed message is one of the four in [forwardState](./forwardState)

Two things outside that set **do** throw, and both matter because this predicate
is called from renders:

| Condition                                                                                         | Throws                  | When                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invalid `name` / `params` / `search` — **shape OR value** (not a string, malformed route name, a `params` or `search` bag that is not a plain object or whose shape cannot be read; and a param VALUE the URL cannot carry, such as a symbol or a control character) | `TypeError`             | **Only** with [`@real-router/validation-plugin`](./validation-plugin) registered. Bare core answers instead: a bad `name` → `false`, a non-object `params` or `search` is ignored outright (measured: `canNavigateTo("home", "bad")` → `true`), and a bag whose read throws answers `false` (§5). ⚠ The value half is easy to miss because the plugin runs a full walk of the bag, not only a shape check — measured on `master`, a symbol-valued param and a control character in a value each throw here while bare core answers |
| Called after `router.dispose()`                                                                   | `RouterError(DISPOSED)` | Always, plugin or not — same guard the other post-dispose methods carry                                                                                                                                                            |

So "safe to call in render" holds for a live router and a well-typed call. A
component still mounted against a disposed router throws on the next paint, and
under the validation plugin an argument-shape bug surfaces as a throw rather
than a `false`.

## 7. Related Methods

| Method                                          | When to use                                   |
| ----------------------------------------------- | --------------------------------------------- |
| `getLifecycleApi(router).addActivateGuard()`    | Register activation guard                     |
| `getLifecycleApi(router).addDeactivateGuard()`  | Register deactivation guard                   |
| `getLifecycleApi(router).removeActivateGuard()` | Remove activation guard                       |
| `router.navigate()`                             | Perform actual navigation (executes guards)   |
| `getNavigator(router)`                          | Get safe Navigator interface with this method |

## 8. Behavior

### Main Scenarios

- **All guards pass**: Returns `true`
- **Any guard fails**: Returns `false`
- **Non-existent route**: Returns `false`
- **Before `start()`**: Activation guards still run (returns their verdict) — only deactivation is skipped, since there is no current route to leave
- **Same route (current)**: Returns `true`
- **Async guard**: Returns `false` (the async warning only under `@real-router/validation-plugin`; core logs a rejection of its promise)
- **Non-boolean guard answer** (not a promise): Returns `false`, as `navigate()` refuses it (warning only under `@real-router/validation-plugin`; core is silent)

### Guard Execution Order

For navigation from `users.profile` to `admin.dashboard`:

1. **Deactivation guards** (reverse order — deepest child first):
   - `users.profile` deactivation guard
   - `users` deactivation guard
2. **Activation guards** (forward order — parent first):
   - `admin` activation guard
   - `admin.dashboard` activation guard

If **any** guard answers anything but `true`, the method immediately returns `false` without checking remaining guards.

### Parity with `navigate` — shared ancestors are not re-checked

`canNavigateTo` evaluates **exactly** the guard set `navigate()` would run — no more. A guard on a route segment that is a **shared ancestor** of the current route and the target is **not** re-run: that segment stays mounted across the transition, so `navigate()` never re-activates or deactivates it, and neither does the predicate. A segment stays shared only while every param it declares keeps its value, by the rule in [Transition Path](./navigation-lifecycle#transition-path); when one changes, the segment re-enters, and both `navigate()` and `canNavigateTo` run its guards.

```typescript
await router.start("/users/1"); // current: users.view (inside the `users` section)

// Block leaving the `users` section (e.g. an "unsaved changes" deactivate guard)
getLifecycleApi(router).addDeactivateGuard("users", false);

// `users` is the common ancestor of users.view and users.list — it stays mounted
// across an intra-section move, so its deactivate guard never runs in navigate(),
// and the predicate agrees: the in-section link is NOT wrongly disabled.
router.canNavigateTo("users.list"); // true  — mirrors navigate(), which resolves
```

This is what makes the headline `disabled={!canNavigateTo(...)}` / `onClick={() => navigate(...)}` pattern correct: whenever `navigate` would succeed, the button stays enabled.

### Test Examples

```typescript
const lifecycle = getLifecycleApi(router);

// Basic access check
lifecycle.addActivateGuard("admin", false);
expect(router.canNavigateTo("admin")).toBe(false);

lifecycle.addActivateGuard("admin", true);
expect(router.canNavigateTo("admin")).toBe(true);

// Nested route hierarchy
lifecycle.addActivateGuard("admin", () => () => true);
lifecycle.addActivateGuard("admin.users", () => () => false);

expect(router.canNavigateTo("admin")).toBe(true);
expect(router.canNavigateTo("admin.users")).toBe(false); // Child guard blocks

// With parameters
lifecycle.addActivateGuard("users.profile", (router) => {
  return (toState) => toState.params.id === "123";
});

expect(router.canNavigateTo("users.profile", { id: "123" })).toBe(true);
expect(router.canNavigateTo("users.profile", { id: "456" })).toBe(false);

// Non-existent route
expect(router.canNavigateTo("nonexistent")).toBe(false);

// Before start() — on a fresh router admin has no activation guard, so it passes
const freshRouter = createRouter(routes);
expect(freshRouter.canNavigateTo("admin")).toBe(true); // no guard → true (a blocking activate guard would return false)

// Same route (current)
await freshRouter.start("/admin");
expect(freshRouter.canNavigateTo("admin")).toBe(true);
```

### Edge Cases

#### Async Guards

```typescript
const lifecycle = getLifecycleApi(router);

// The factory returns an async guard — the factory itself stays synchronous
lifecycle.addActivateGuard("premium", () => async () => {
  const hasAccess = await checkPremiumAccess();
  return hasAccess;
});

// Async guard cannot be evaluated synchronously → returns false; core adopts its
// promise, so a later rejection is logged rather than left unhandled
expect(router.canNavigateTo("premium")).toBe(false);
// With @real-router/validation-plugin registered, logs:
//   [router.canNavigateTo] Guard for "premium" returned a Promise.
//   Sync check cannot resolve async guards — returning false.
// If checkPremiumAccess() rejects, core logs once it does:
//   [router.canNavigateTo] Guard for "premium" threw — treated as
//   navigation-blocking (returned false)   Error: …
```

**Migration path**: Pre-load authorization data and use synchronous guards:

```typescript
// Before - async guard
lifecycle.addActivateGuard("premium", () => async () => {
  const user = await fetchUser();
  return user.isPremium;
});

// After - sync guard with pre-loaded data
getDependenciesApi(router).set("currentUser", await fetchUser());

lifecycle.addActivateGuard("premium", (router, getDep) => {
  return () => getDep("currentUser").isPremium;
});
```

#### Throwing Guards

A guard that throws is caught and treated as navigation-blocking (`false`). Unlike `navigate()` — which surfaces the throw via `TRANSITION_ERROR` — the synchronous predicate has no error channel, so core logs the throw directly via `logger.warn` (no plugin required) to keep a crashed guard from vanishing silently:

```typescript
getLifecycleApi(router).addActivateGuard("admin", () => () => {
  throw new Error("permission check failed");
});

expect(router.canNavigateTo("admin")).toBe(false);
// core logs:
//   [router.canNavigateTo] Guard for "admin" threw — treated as
//   navigation-blocking (returned false)   Error: permission check failed
```

#### Forwarded Routes

```typescript
getRoutesApi(router).add([
  { name: "old-url", path: "/old", forwardTo: "new-url" },
  { name: "new-url", path: "/new" },
]);
getLifecycleApi(router).addActivateGuard("new-url", false);

// Resolves forwarding first, then checks new-url guard
expect(router.canNavigateTo("old-url")).toBe(false);
```

#### Deactivation Guards

```typescript
await router.start("/editor");
getLifecycleApi(router).addDeactivateGuard("editor", false); // Block leaving

// Checks deactivation guard for current route
expect(router.canNavigateTo("home")).toBe(false);
```

#### Non-Existent Route

```typescript
expect(router.canNavigateTo("nonexistent")).toBe(false);
```

#### Before `start()`

Activation guards run even before `start()` (the target is being _activated_); only
deactivation is skipped, because there is no current route to leave. So a route's
own activation guard is enforced, while a deactivation guard has nothing to act on.

```typescript
const router = createRouter(routes);

// A blocking ACTIVATION guard IS enforced before start() — activation always runs:
getLifecycleApi(router).addActivateGuard("admin", false);
expect(router.canNavigateTo("admin")).toBe(false); // ✅ activation guard runs → false

await router.start("/home");
expect(router.canNavigateTo("admin")).toBe(false); // still false (same activation guard)
```

A blocking _deactivation_ guard, by contrast, is not consulted before `start()` —
there is no current route to deactivate:

```typescript
const router = createRouter(routes);
getLifecycleApi(router).addDeactivateGuard("admin", false);

// No current route → nothing to deactivate → target's (absent) activation guard passes:
expect(router.canNavigateTo("admin")).toBe(true);
```

### Guarantees

- **Synchronous**: Always returns immediately (no async operations)
- **No side effects**: Does not modify router state or trigger events
- **Consistent**: Same result for same input (unless guards depend on external state)
- **Total on what it evaluates**: no routing outcome and no throw from user code it runs (guards, dynamic `forwardTo`, `forwardState` interceptors, `encodeParams`, the argument bags) escapes as an exception — all of it answers `false`. Argument-**shape** validation under `@real-router/validation-plugin`, and any call after `dispose()`, are the two exceptions — see §6
- **Parity with `navigate`**: Checks exactly the guards `navigate` would run — the parent and child guards along the transition, trimming any ancestor shared with the current route (it stays mounted, so it is not re-checked)

## Use Cases

### RBAC Menu Filtering

```typescript
// With CASL.js
const lifecycle = getLifecycleApi(router);

lifecycle.addActivateGuard("admin", (router, getDep) => {
  const ability = getDep("ability");
  return () => ability.can("access", "AdminPanel");
});

lifecycle.addActivateGuard("users", (router, getDep) => {
  const ability = getDep("ability");
  return () => ability.can("read", "User");
});

// Filter menu items
const menuItems = [
  { route: "home", label: "Home" },
  { route: "admin", label: "Admin Panel" },
  { route: "users", label: "Users" },
].filter((item) => router.canNavigateTo(item.route));
```

### Conditional Rendering

```typescript
// React component
function Navigation() {
  const canAccessAdmin = router.canNavigateTo("admin");
  const canAccessUsers = router.canNavigateTo("users");

  return (
    <nav>
      <Link routeName="home">Home</Link>
      {canAccessAdmin && <Link routeName="admin">Admin</Link>}
      {canAccessUsers && <Link routeName="users">Users</Link>}
    </nav>
  );
}
```

### Button State Management

```typescript
// Disable button if access denied
<button
  disabled={!router.canNavigateTo("premium")}
  onClick={() => router.navigate("premium")}
>
  Upgrade to Premium
</button>
```

### Pre-Navigation Validation

```typescript
function handleNavigation(routeName: string) {
  if (!router.canNavigateTo(routeName)) {
    showNotification("Access denied");
    logAccessAttempt(routeName);
    return;
  }

  router.navigate(routeName);
}
```

## Notes

- **Synchronous only**: guards are called without a `signal`, and async guards return `false` (the async warning is emitted only under `@real-router/validation-plugin`; core logs a rejection of the guard's promise, as it logs a throw)
- **No caching**: Result is not cached (guards may depend on external state that changes)
- **Parity with `navigate`**: Checks the same guards `navigate` would run for nested routes — ancestors shared with the current route are trimmed (not re-checked), exactly as `navigate` leaves them mounted
- **Forwarding resolved**: Forwarded routes are resolved before checking guards
- **Before `start()`**: Activation guards run (only deactivation is skipped — no current route to leave); returns `true` only if the target's activation guards pass
- **Same route**: Returns `true` (no transition needed)
- **Best practice**: Pre-load authorization data and use synchronous guards for best performance
