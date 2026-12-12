# NavigationOptions

## Overview

The `NavigationOptions` interface defines options that can be passed to navigation methods to control navigation behavior. These options affect how the router handles the transition, including history management, guard execution, and reload behavior.

## Type Definition

```typescript
interface NavigationOptions {
  replace?: boolean | undefined;
  reload?: boolean | undefined;
  force?: boolean | undefined;
  forceDeactivate?: boolean | undefined;
  redirected?: boolean | undefined;
  signal?: AbortSignal | undefined;
  // Set by core, never by you — it marks a `replace()` revalidation emit so a
  // plugin's `onTransitionSuccess` can tell one from a real navigation.
  revalidate?: boolean | undefined;
}
```

Plugins extend this interface through module augmentation. With a URL plugin installed you also get `hash` and `hashChange`; see [Hash](./Hash).

## What the router does with the object you pass

The router **copies your options bag once**, where it first receives them, and works from that copy. Three things follow, and they hold for every navigation method on this page.

**Your object is never modified, and never handed to anyone.** A plugin's `onTransitionSuccess(toState, fromState, opts)` receives the router's frozen copy, so a plugin cannot write into the literal you passed — nor can it pass a flag to the next plugin by annotating it, since the copy is frozen and the write throws. Reusing one options constant across navigations is therefore safe.

**Keys the router does not know are carried across.** That is how `hash` reaches a URL plugin and how [memory-plugin](./memory-plugin) recognises its own restore commit. You can attach your own key and read it back in a hook.

**Only own enumerable keys are read.** An option supplied through the prototype chain (`Object.create(base)`), defined with `enumerable: false`, or answered by a `Proxy` whose target does not actually hold it, is **not** supported input and is ignored. Frameworks' reactive objects — Vue `reactive()`, Svelte `$state` — are ordinary pass-through proxies over real objects and work normally.

**The rule holds whatever else is on the page.** An option that reaches the prototype chain — a library assigning to `Object.prototype`, an older polyfill — cannot answer a slot you did not write: the router asks `Object.hasOwn` before reading each one. That covers the no-options case too, where there is no bag of yours in the picture at all.

> ⚠ A getter on your options bag is application code, and the router calls it exactly once, before the navigation starts. If it throws, the navigation rejects with your error and nothing is committed. With `@real-router/validation-plugin` installed, its entry check calls the getter first — a second call — and a throw there is refused synchronously instead: a `TypeError` with your error as its `cause`.

## Properties

### replace

| Property  | Type      | Default | Description                                              |
| --------- | --------- | ------- | -------------------------------------------------------- |
| `replace` | `boolean` | `false` | Replace current history entry instead of pushing new one |

When `true`, replaces the current entry in browser history instead of adding a new one. Useful for redirects or form submissions where you don't want users to navigate back to the intermediate state.

```typescript
// Replace current history entry
router.navigate("confirmation", {}, undefined, { replace: true });

// User pressing back won't return to current page
```

> **Auto-forced from UNKNOWN_ROUTE**: When navigating away from a not-found state (`UNKNOWN_ROUTE`), `replace: true` is automatically applied even if not explicitly passed. This prevents browser history pollution with 404 entries.

> **Visible to subscribers via `state.transition.replace`**: after the transition resolves, the flag is lifted into `state.transition.replace` — symmetric with `reload` and `redirected`. Subscribers can portably discriminate push vs replace under any URL plugin (browser, hash, navigation, memory, or none):
>
> ```typescript
> router.subscribe(({ route }) => {
>   if (route.transition.replace) return; // skip programmatic replaces (OAuth callback, canonicalization, navigateToNotFound, auto-force from UNKNOWN_ROUTE)
>   analytics.pageView(route.path);
> });
> ```
>
> This includes the auto-forced case above (`UNKNOWN_ROUTE` → real route) and `navigateToNotFound()` itself. Reading `state.context.navigation.navigationType === "replace"` is still valid under `@real-router/navigation-plugin` — both signals complement each other. See [State#TransitionMeta](State#transitionmeta).

### reload

| Property | Type      | Default | Description                                            |
| -------- | --------- | ------- | ------------------------------------------------------ |
| `reload` | `boolean` | `false` | Force reload of current route even if states are equal |

Bypasses the "same state" check and forces full transition lifecycle execution. Useful when you need to refresh data on the current route.

```typescript
// Force reload current route. Options sit at slot 4 —
// slot 3 is the query channel, so thread the page's own `search` through it or
// the reload rebuilds the URL without it.
const current = router.getState();

if (current) {
  router.navigate(current.name, current.params, current.search, {
    reload: true,
  });
}

// Or navigate to same route with reload
router.navigate("users", { id: "123" }, undefined, { reload: true });
```

### force

| Property | Type      | Default | Description                                          |
| -------- | --------- | ------- | ---------------------------------------------------- |
| `force`  | `boolean` | `false` | Force navigation even if target equals current state |

Bypasses the equality check but still executes the full transition lifecycle. More general-purpose than `reload` — and **not** the same thing: only `reload` reaches `state.transition.reload`, which `shouldUpdateNode` reads before it looks at the transition path. Under `reload` every node re-renders; under `force` only the ones the path touches. Reach for `reload` when mounted components must refresh.

```typescript
// Force navigation even to same state
router.navigate("dashboard", {}, undefined, { force: true });
```

### forceDeactivate

| Property          | Type      | Default | Description                                   |
| ----------------- | --------- | ------- | --------------------------------------------- |
| `forceDeactivate` | `boolean` | `false` | Skip `canDeactivate` guards during transition |

Bypasses only `canDeactivate` hooks; `canActivate` guards still execute.

> **Warning**: Data loss risk - unsaved changes will be lost.

```typescript
// Skip deactivation guards (e.g., "unsaved changes" prompts)
router.navigate("home", {}, undefined, { forceDeactivate: true });
```

### redirected

| Property     | Type      | Default | Description                                            |
| ------------ | --------- | ------- | ------------------------------------------------------ |
| `redirected` | `boolean` | `undefined` | Marks the navigation as a redirect — carried to `state.transition.redirected` |

> ⚠ **The router never sets this.** It is not filled in for a `forwardTo` redirect, nor for a guard that navigates elsewhere and returns `false`. The option is the ONLY way in, so if you want the flag you have to pass it yourself — and reading it tells you what some caller passed, not what the router did.

```typescript
// YOU set it, on your own redirect:
router.navigate("login", {}, undefined, { redirected: true });

// …and only then does this read true:
const state = router.getState();
if (state?.transition.redirected) {
  console.log("This navigation was a redirect");
}

// For "where did I come from", which always works:
console.log(state?.transition.from);
```

### signal

| Property | Type          | Default     | Description                                         |
| -------- | ------------- | ----------- | --------------------------------------------------- |
| `signal` | `AbortSignal` | `undefined` | External abort signal for cancelling the navigation |

Pass an `AbortSignal` to cancel a navigation from userland. Each navigation creates an internal `AbortController`; when you pass `signal`, it is linked to this internal controller. Aborting the signal cancels the navigation and rejects the Promise with `CANCELLED`.

```typescript
// Cancel via AbortController
const controller = new AbortController();
router.navigate("route", {}, undefined, { signal: controller.signal });
controller.abort(); // rejects with CANCELLED — while the navigation is in flight (e.g. awaiting an async guard); one with nothing to wait for has already committed

// Timeout via AbortSignal.timeout()
router.navigate("route", {}, undefined, { signal: AbortSignal.timeout(5000) });

// Composition (Node.js 20+ / modern browsers)
const combined = AbortSignal.any([
  controller.signal,
  AbortSignal.timeout(10000),
]);
router.navigate("route", {}, undefined, { signal: combined });
```

**Signal in guards**: Guards receive the signal as an optional third parameter for cooperative cancellation:

```typescript
lifecycle.addActivateGuard(
  "dashboard",
  () => async (toState, fromState, signal) => {
    const res = await fetch("/api/auth", { signal }); // auto-cancelled on abort
    return res.ok;
  },
);
```

**Pre-aborted signal**: If the signal is already aborted when `navigate()` is called, the navigation rejects immediately without starting a transition.

**A guard's rejection after the abort**: once the signal aborts, the navigation ends with `CANCELLED` whatever its guard throws or rejects with — a `fetch()` on the guard's `signal` included. An `AbortError` from a controller of the guard's own, on a navigation still running, is a guard failure: `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE`.

## Usage Examples

### Basic Navigation with Options

```typescript
import { createRouter } from "@real-router/core";

const router = createRouter(routes);
await router.start("/"); // without a URL plugin, start() needs the initial path

// Simple navigation
router.navigate("users");

// With parameters
router.navigate("users.profile", { id: "123" });

// With options
router.navigate("users.profile", { id: "123" }, undefined, { replace: true });
```

### Form Submission Pattern

```typescript
async function handleFormSubmit(data: { id: string }) {
  await api.submitForm(data);

  // Replace history so back button doesn't resubmit
  router.navigate("confirmation", { orderId: data.id }, undefined, { replace: true });
}
```

### Refresh Current Route

```typescript
function refreshPage() {
  const state = router.getState();

  if (state) {
    router.navigate(state.name, state.params, state.search, { reload: true });
  }
}
```

### Force Navigation (Discard Changes)

```typescript
function discardChangesAndNavigate(targetRoute: string) {
  // Skip "unsaved changes" guards
  router.navigate(targetRoute, {}, undefined, { forceDeactivate: true });
}
```

### Combining Options

```typescript
// Replace history AND force reload
router.navigate(
  "dashboard",
  {}, undefined,
  {
    replace: true,
    reload: true,
  },
);

// Force navigation and skip deactivation guards
router.navigate(
  "home",
  {}, undefined,
  {
    force: true,
    forceDeactivate: true,
  },
);
```

> **Breaking change**: The index signature (`[key: string]: ...`) has been removed from `NavigationOptions`. Only known fields listed above are accepted at the TypeScript level. This is enforced at the type level only; the runtime guard still allows extra keys for backward compatibility with plugins that pass custom options (e.g., `browser-plugin` passes `{ source: "popstate" }`).

## Related Methods

| Method                                           | Description                                              |
| ------------------------------------------------ | -------------------------------------------------------- |
| [`navigate()`](navigate)                         | Navigate to route with options                           |
| [`navigateToDefault()`](navigateToDefault)       | Navigate to default route                                |
| [`buildNavigationState()`](buildNavigationState) | Build state without navigation (replaces skipTransition) |
| [`start()`](start)                               | Start router with initial navigation                     |
