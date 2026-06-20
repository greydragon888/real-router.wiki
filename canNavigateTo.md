# router.canNavigateTo

## 1. Overview

- **What it does**: Synchronously checks if navigation to a route would be allowed by guards, without performing actual navigation
- **When to use**:
  - For RBAC (Role-Based Access Control) — filtering navigation menus based on user permissions
  - For conditional rendering — showing/hiding UI elements based on route accessibility
  - For button state management — disabling navigation buttons when access is denied
  - For pre-navigation validation — checking access before triggering navigation

## 2. Signature

```typescript
router.canNavigateTo(name: string, params?: Params): boolean
```

### Types

```typescript
type Params = Record<string, string | number | boolean>;
```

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
getRoutesApi(router).add({ name: 'old-url', path: '/old', forwardTo: 'new-url' });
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

- **Type**: `Params` (Record<string, string | number | boolean>)
- **Purpose**: Route parameters for parameterized routes
- **Default**: `{}` (empty object)
- **Usage**: Needed for routes with dynamic segments (e.g., `/users/:id`). Omitting a required path param makes the target unbuildable, so the predicate returns `false` (it does not throw) — supply the params to get a guard-based answer.

## 4. Return Value

- **Type**: `boolean`
- **Values**:
  - `true` — navigation would be allowed (all guards pass)
  - `false` — navigation would be blocked (at least one guard fails, the route doesn't exist, or a required path param is missing so the target can't be built)

## 5. Side Effects

- **No side effects**: Method does NOT modify router state or trigger any events
- **No navigation**: Does not perform actual navigation
- **No state change**: Current route remains unchanged
- **Console warning**: Logs warning if async guard is encountered (returns `false` in this case)

## 6. Possible Errors

This method does **not** throw errors. All error conditions return `false`:

- Non-existent route → `false`
- Invalid route name → `false`
- Missing required path param (target path can't be built) → `false`
- Async guard encountered → `false` + console warning
- Guard throws error → `false`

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
- **Before `start()`**: Returns `true` (no current state to deactivate from)
- **Same route (current)**: Returns `true`
- **Async guard**: Returns `false` + console warning

### Guard Execution Order

For navigation from `users.profile` to `admin.dashboard`:

1. **Deactivation guards** (reverse order — deepest child first):
   - `users.profile` deactivation guard
   - `users` deactivation guard
2. **Activation guards** (forward order — parent first):
   - `admin` activation guard
   - `admin.dashboard` activation guard

If **any** guard returns `false`, the method immediately returns `false` without checking remaining guards.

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

// Before start()
const router = createRouter(routes);
expect(router.canNavigateTo("admin")).toBe(true); // No current state

// Same route (current)
await router.start("/admin");
expect(router.canNavigateTo("admin")).toBe(true);
```

### Edge Cases

#### Async Guards

```typescript
const lifecycle = getLifecycleApi(router);

lifecycle.addActivateGuard("premium", async () => {
  const hasAccess = await checkPremiumAccess();
  return hasAccess;
});

// Async guard returns false + console warning
expect(router.canNavigateTo("premium")).toBe(false);
// Console: "Guard for route 'premium' is asynchronous. Returning false for canNavigateTo."
```

**Migration path**: Pre-load authorization data and use synchronous guards:

```typescript
// Before - async guard
lifecycle.addActivateGuard("premium", async () => {
  const user = await fetchUser();
  return user.isPremium;
});

// After - sync guard with pre-loaded data
getDependenciesApi(router).set("currentUser", await fetchUser());

lifecycle.addActivateGuard("premium", (router, getDep) => {
  return () => getDep("currentUser").isPremium;
});
```

#### Forwarded Routes

```typescript
getRoutesApi(router).add({
  name: "old-url",
  path: "/old",
  forwardTo: "new-url",
});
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

```typescript
const router = createRouter(routes);
getLifecycleApi(router).addActivateGuard("admin", false);

// Before start(), no current state to deactivate from
expect(router.canNavigateTo("admin")).toBe(true); // ⚠️ Returns true!

await router.start("/home");
expect(router.canNavigateTo("admin")).toBe(false); // Now checks guard
```

### Guarantees

- **Synchronous**: Always returns immediately (no async operations)
- **No side effects**: Does not modify router state or trigger events
- **Consistent**: Same result for same input (unless guards depend on external state)
- **Safe**: Never throws errors (returns `false` on error conditions)
- **Full hierarchy**: Checks all parent and child guards in correct order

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

- **Synchronous only**: Async guards return `false` with console warning
- **No caching**: Result is not cached (guards may depend on external state that changes)
- **Full hierarchy**: Checks all parent guards for nested routes
- **Forwarding resolved**: Forwarded routes are resolved before checking guards
- **Before `start()`**: Returns `true` (no current state to deactivate from)
- **Same route**: Returns `true` (no transition needed)
- **Best practice**: Pre-load authorization data and use synchronous guards for best performance
