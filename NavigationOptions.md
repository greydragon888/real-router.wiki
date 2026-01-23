# NavigationOptions

## Overview

The `NavigationOptions` interface defines options that can be passed to navigation methods to control navigation behavior. These options affect how the router handles the transition, including history management, guard execution, and reload behavior.

## Type Definition

```typescript
interface NavigationOptions {
  [key: string]:
    | string
    | number
    | boolean
    | Record<string, unknown>
    | undefined;

  replace?: boolean | undefined;
  reload?: boolean | undefined;
  skipTransition?: boolean | undefined;
  force?: boolean | undefined;
  forceDeactivate?: boolean | undefined;
  redirected?: boolean | undefined;
}
```

## Properties

### replace

| Property  | Type      | Default | Description                                              |
| --------- | --------- | ------- | -------------------------------------------------------- |
| `replace` | `boolean` | `false` | Replace current history entry instead of pushing new one |

When `true`, replaces the current entry in browser history instead of adding a new one. Useful for redirects or form submissions where you don't want users to navigate back to the intermediate state.

```typescript
// Replace current history entry
router.navigate("confirmation", {}, { replace: true });

// User pressing back won't return to current page
```

### reload

| Property | Type      | Default | Description                                            |
| -------- | --------- | ------- | ------------------------------------------------------ |
| `reload` | `boolean` | `false` | Force reload of current route even if states are equal |

Bypasses the "same state" check and forces full transition lifecycle execution. Useful when you need to refresh data on the current route.

```typescript
// Force reload current route
router.navigate(router.getState().name, router.getState().params, {
  reload: true,
});

// Or navigate to same route with reload
router.navigate("users", { id: "123" }, { reload: true });
```

### skipTransition

| Property         | Type      | Default | Description                                       |
| ---------------- | --------- | ------- | ------------------------------------------------- |
| `skipTransition` | `boolean` | `false` | Preview navigation without side effects (dry-run) |

> **Deprecated**: Consider using `router.buildState()` + `router.makeState()` instead.

When `true`, returns the would-be target state WITHOUT:

- Executing `canDeactivate`/`canActivate` guards
- Executing middleware
- Updating router state
- Emitting transition events

```typescript
// Preview what state navigation would produce
const previewState = await router.navigate(
  "users.profile",
  { id: "123" },
  {
    skipTransition: true,
  },
);
console.log("Would navigate to:", previewState);
```

### force

| Property | Type      | Default | Description                                          |
| -------- | --------- | ------- | ---------------------------------------------------- |
| `force`  | `boolean` | `false` | Force navigation even if target equals current state |

Bypasses the equality check but still executes the full transition lifecycle. Similar to `reload` but more general-purpose.

```typescript
// Force navigation even to same state
router.navigate("dashboard", {}, { force: true });
```

### forceDeactivate

| Property          | Type      | Default | Description                                   |
| ----------------- | --------- | ------- | --------------------------------------------- |
| `forceDeactivate` | `boolean` | `false` | Skip `canDeactivate` guards during transition |

Bypasses only `canDeactivate` hooks; `canActivate` guards and middleware still execute.

> **Warning**: Data loss risk - unsaved changes will be lost.

```typescript
// Skip deactivation guards (e.g., "unsaved changes" prompts)
router.navigate("home", {}, { forceDeactivate: true });
```

### redirected

| Property     | Type      | Default | Description                                            |
| ------------ | --------- | ------- | ------------------------------------------------------ |
| `redirected` | `boolean` | `false` | Internal flag indicating navigation is from a redirect |

> **Internal**: This flag is automatically set by the router when a redirect is triggered from middleware or lifecycle hooks. You should not set this manually.

```typescript
// Automatically set by router during redirects
// Check if current navigation was redirected:
const state = router.getState();
if (state?.meta?.redirected) {
  console.log("This navigation was a redirect");
}
```

## Usage Examples

### Basic Navigation with Options

```typescript
import { createRouter } from "@real-router/core";

const router = createRouter(routes);
router.start();

// Simple navigation
router.navigate("users");

// With parameters
router.navigate("users.profile", { id: "123" });

// With options
router.navigate("users.profile", { id: "123" }, { replace: true });
```

### Form Submission Pattern

```typescript
async function handleFormSubmit(data) {
  await api.submitForm(data);

  // Replace history so back button doesn't resubmit
  router.navigate("confirmation", { orderId: data.id }, { replace: true });
}
```

### Refresh Current Route

```typescript
function refreshPage() {
  const { name, params } = router.getState();
  router.navigate(name, params, { reload: true });
}
```

### Force Navigation (Discard Changes)

```typescript
function discardChangesAndNavigate(targetRoute) {
  // Skip "unsaved changes" guards
  router.navigate(targetRoute, {}, { forceDeactivate: true });
}
```

### Combining Options

```typescript
// Replace history AND force reload
router.navigate(
  "dashboard",
  {},
  {
    replace: true,
    reload: true,
  },
);

// Force navigation and skip deactivation guards
router.navigate(
  "home",
  {},
  {
    force: true,
    forceDeactivate: true,
  },
);
```

### Custom Options

The interface allows custom options via index signature:

```typescript
// Pass custom options to middleware/plugins
router.navigate(
  "analytics",
  { page: "home" },
  {
    trackEvent: true,
    source: "sidebar",
  },
);

// Access in middleware
const middleware = (router) => (toState, fromState, done) => {
  if (toState.meta?.options?.trackEvent) {
    analytics.track("navigation", { source: toState.meta.options.source });
  }
  done();
};
```

## Options in State Metadata

Navigation options are stored in the state's metadata and can be accessed after navigation:

```typescript
const state = router.getState();
console.log(state.meta.options);
// {
//   replace: false,
//   reload: false,
//   force: false,
//   forceDeactivate: false,
//   redirected: false,
//   ...customOptions
// }
```

## Related Methods

| Method                                     | Description                          |
| ------------------------------------------ | ------------------------------------ |
| [`navigate()`](navigate)                   | Navigate to route with options       |
| [`navigateToDefault()`](navigateToDefault) | Navigate to default route            |
| [`start()`](start)                         | Start router with initial navigation |
