# Guards

Guards are functions that run during navigation transitions. They decide whether a navigation should proceed or be blocked. A guard answers `true` to allow the transition; any other answer stops it.

Guards are the right tool for questions like "can the user go here?" or "is it safe to leave this page?" They're not the right tool for redirecting users to a different route. That distinction matters, and this guide explains why.

## What Are Guards?

Every navigation in real-router goes through a transition pipeline. Guards sit in that pipeline, before the router commits any state change. If a guard blocks, the navigation fails with an error. The router's state stays unchanged.

Two types of guards exist:

- **Activate guards** (`canActivate`) run when a route is being entered. Use them to check whether the user is allowed to visit a route.
- **Deactivate guards** (`canDeactivate`) run when a route is being left. Use them to check whether it's safe to leave, such as when a form has unsaved changes.

Common use cases:

| Guard type | Typical use |
| ---------- | ------------------------------------------------------------- |
| Activate | Authentication checks, permission checks, subscription gating |
| Deactivate | Unsaved changes warnings, in-progress upload protection |

## Activate vs Deactivate Guards

**Activate guards** protect entry. They answer: "should this user be allowed into this route?" The guard receives the destination state and the previous state. If it answers anything but `true`, the navigation fails with `CANNOT_ACTIVATE`.

**Deactivate guards** protect exit. They answer: "is it safe to leave this route right now?" The guard receives the destination state and the current state. If it answers anything but `true`, the navigation fails with `CANNOT_DEACTIVATE`.

Here's what fires during a transition from `users.profile` to `admin.dashboard`:

```mermaid
flowchart LR
    A[navigate to admin.dashboard] --> B{deactivate guards}
    B --> C[canDeactivate: users.profile]
    C --> D[canDeactivate: users]
    D --> E{activate guards}
    E --> F[canActivate: admin]
    F --> G[canActivate: admin.dashboard]
    G --> H[state committed]
```

Deactivation runs first, then activation. If any guard answers anything but `true`, the pipeline stops immediately and the navigation fails.

## Execution Order

The order guards run in is deliberate, not arbitrary.

**Deactivation runs in reverse order** (deepest segment first). When leaving `users.profile`, the `users.profile` guard runs before the `users` guard. The reasoning: the most specific component should have the first say. If `users.profile` has unsaved changes, it should block before its parent even gets involved.

**Activation runs in forward order** (shallowest segment first). When entering `admin.dashboard`, the `admin` guard runs before `admin.dashboard`. The reasoning: parent routes act as gatekeepers. An auth boundary at `admin` should reject unauthenticated users before any child route logic runs. There's no point checking `admin.dashboard` permissions if the user can't even reach `admin`.

Here's a concrete sequence for `users.profile` to `admin.dashboard`:

```mermaid
sequenceDiagram
    participant R as Router
    participant UP as users.profile guard
    participant U as users guard
    participant A as admin guard
    participant AD as admin.dashboard guard

    R->>UP: canDeactivate(toState, fromState, signal)
    UP-->>R: true (allow)
    R->>U: canDeactivate(toState, fromState, signal)
    U-->>R: true (allow)
    R->>A: canActivate(toState, fromState, signal)
    A-->>R: true (allow)
    R->>AD: canActivate(toState, fromState, signal)
    AD-->>R: true (allow)
    R->>R: commit state
```

If `admin` returns `false`, the sequence stops there. `admin.dashboard` never runs.

## Guard Functions

A guard function receives three parameters:

```typescript
type GuardFn = (
  toState: State,
  fromState: State | undefined,
  signal?: AbortSignal,
) => boolean | Promise<boolean>;
```

- `toState` is where the router is trying to go
- `fromState` is where it's coming from (undefined on the first navigation)
- `signal` is an AbortSignal for cooperative cancellation (covered below)

A navigation passes its `signal` and waits for a promise. [`canNavigateTo`](./canNavigateTo), the leave check of [`navigateToNotFound`](./navigateToNotFound) and the revalidation of [`replace()`](./replaceRoutes) when the current path now matches another route ask a guard **synchronously**: they call it without a `signal` and cannot wait, so a promise refuses there whatever it settles to. Answer with a boolean when there is nothing to wait for: a guard that wraps every answer in a promise refuses those calls even where it would allow.

**Only `true` allows.** The router compares a guard's answer with `true`, so `false`, `undefined`, `null`, `0` and `""` block navigation — and so does every other answer that is not `true`: a string, a number, an object, an array, a `State`. A navigation awaits a promise first, and the value it settles on is held to the same rule. If your guard function doesn't explicitly return `true`, it blocks. This catches a common mistake: forgetting to return from an async guard. Under `strict`, TypeScript refuses a guard that answers anything but a boolean, so the rest of the rule matters for plain JavaScript and for values typed `any`; with [validation-plugin](./validation-plugin) installed, such an answer is reported: `[router] Guard for "admin" must answer true or false, got string — read as a refusal.`

```typescript
// This blocks navigation -- returns undefined implicitly
const badGuard = () => {
  if (isLoggedIn()) {
    return true;
  }
  // forgot the else -- returns undefined, which is not `true`
};

// This is correct
const goodGuard = () => {
  return isLoggedIn(); // returns boolean
};
```

Guards are wrapped in a factory function that receives the router and a dependency accessor. See [Guards and Dependencies](#guards-and-dependencies) below.

### When a guard throws

A guard that throws or rejects fails the navigation with what it threw. `navigate()` rejects with that error, `onTransitionError` receives it, and the router logs it as `[router] Unexpected navigation error`, whether or not the caller catches the rejection ([`start()`](./start#guarantees) logs only a rejection nothing handles). `CANNOT_ACTIVATE` and `CANNOT_DEACTIVATE` are the router's answer to a guard that does not answer `true`, so a crash does not read as a refusal. A thrown value that is not an `Error`, or that the router cannot read, arrives as the `cause` of an `Error`.

To refuse with a message or data, throw a `RouterError` with the code of the phase. It reaches the caller with its fields, and nothing is logged:

```typescript
import { errorCodes, RouterError } from "@real-router/core";

lifecycle.addActivateGuard("admin", (router, getDependency) => (toState) => {
  if (!getDependency("auth").isLoggedIn()) {
    throw new RouterError(errorCodes.CANNOT_ACTIVATE, {
      message: "Not signed in",
      returnUrl: toState.path,
    });
  }

  return true;
});
```

Two `RouterError`s end otherwise: `TRANSITION_CANCELLED` cancels the navigation quietly, and the refusal of another navigation the guard awaited fails this one with `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE`. See [Async Guards and Cancellation](#async-guards-and-cancellation).

For full API details, see [addActivateGuard](./addActivateGuard) and [addDeactivateGuard](./addDeactivateGuard).

## Two Ways to Register Guards

### Route config (canActivate / canDeactivate)

The simplest way is to put the guard directly on the route definition:

```typescript
import type { Route } from "@real-router/core";

// The type argument is the router's dependency map — it types getDependency
const routes: Route<{ auth: AuthService; formState: FormState }>[] = [
  {
    name: "dashboard",
    path: "/dashboard",
    canActivate: (router, getDependency) => (toState, fromState) => {
      return getDependency("auth").isLoggedIn();
    },
  },
  {
    name: "editor",
    path: "/editor",
    canDeactivate: (router, getDependency) => (toState, fromState) => {
      const formState = getDependency("formState");
      return !formState.isDirty(); // block if there are unsaved changes
    },
  },
];
```

Route-config guards are tied to the route. They're registered automatically when the route is added and removed when the route is removed. They're the right choice when the guard is intrinsic to the route itself.

See [Route](./Route) for the full route configuration reference.

### Standalone API (addActivateGuard / addDeactivateGuard)

You can also register guards at runtime using the lifecycle API:

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

lifecycle.addActivateGuard("admin", (router, getDependency) => {
  const auth = getDependency("auth");
  return (toState) => auth.isLoggedIn();
});

lifecycle.addDeactivateGuard("editor", (router, getDependency) => {
  const formState = getDependency("formState");
  return () => !formState.isDirty();
});
```

Standalone guards can be added and removed independently of the route definition. They survive route replacement (when you call `getRoutesApi(router).replace()`). This makes them useful for guards that are managed by a different part of your application, such as a plugin or a component that registers its own protection.

To remove a guard:

```typescript
lifecycle.removeActivateGuard("admin");
lifecycle.removeDeactivateGuard("editor");
```

See [addActivateGuard](./addActivateGuard), [addDeactivateGuard](./addDeactivateGuard), [removeActivateGuard](./removeActivateGuard), [removeDeactivateGuard](./removeDeactivateGuard).

## Async Guards and Cancellation

Guards can be async. A navigation awaits them before proceeding — the synchronous asks above cannot, and read a promise as a refusal:

```typescript
lifecycle.addActivateGuard("premium", (router, getDependency) => {
  return async (toState) => {
    const hasAccess = await checkPremiumAccess(toState.params.userId);
    return hasAccess;
  };
});
```

The optional `signal` parameter is an `AbortSignal`. When navigation is cancelled (by a concurrent navigation, `router.stop()`, or an external abort), the signal fires. Pass it to `fetch()` or any other abortable API to clean up automatically:

```typescript
lifecycle.addActivateGuard("dashboard", () => {
  return async (toState, fromState, signal) => {
    const [user, perms] = await Promise.all([
      fetch("/api/user", { signal }).then((r) => r.json()),
      fetch("/api/permissions", { signal }).then((r) => r.json()),
    ]);
    return perms.canAccess === true;
  };
});
```

If the signal fires while `fetch()` is in flight, the router has already cancelled the navigation, and it ends with `CANCELLED` whatever `fetch()` rejects with. Your guard doesn't need to handle it explicitly.

A guard can also cancel the navigation itself without reporting an error: throw, or reject with, `new RouterError(errorCodes.TRANSITION_CANCELLED)`. `navigate()` rejects with `CANCELLED`, `onTransitionCancel` fires and `onTransitionError` does not — the outcome of a navigation a newer one cancels. An `AbortError` is not that cancel: one from a controller other than the router's `signal` — a timer of the guard's own that calls `abort()`, a cache that aborts a request it shares — fails a navigation still running, which rejects with that `AbortError`, as with any other error a guard throws; catch it and throw the `RouterError` to cancel quietly instead. A guard that waits on another navigation's work — a request deduplicated across navigations, or that navigation's promise — and receives the cancellation the router created for that navigation (what it aborted that navigation's signal with when a newer navigation superseded it, or that navigation's `CANCELLED` rejection), or its refusal, `SAME_STATES` for one, fails its own navigation with `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` instead of cancelling it quietly. A cancel the application handed in stays its own: one `RouterError` a guard throws on every navigation, or one the application aborted an `opts.signal` with, is a quiet cancel wherever it comes back — and the `AbortError` of an `opts.signal` aborted without a reason fails a navigation it comes back to, as any `AbortError` does.

You can also check `signal.aborted` manually if you need to bail out of non-fetch async work:

```typescript
const canActivate: GuardFnFactory = () => async (toState, fromState, signal) => {
  const data = await loadSomeData();
  if (signal?.aborted) return false; // navigation was cancelled, don't proceed
  return validateData(data);
};
```

Guards that don't use the signal continue to work normally. The parameter is optional.

### A cancelled navigation stops calling guards

The signal is for a guard that is **already running**. Once a navigation is cancelled, the router stops walking it: the guard that was in progress when the cancellation landed finishes (it is your code, already on the stack), and **every guard after it is simply never called** — on the deactivate phase, on the activate phase, and on a navigation parked in an async guard.

```typescript
lifecycle.addDeactivateGuard("editor", () => (toState, fromState, signal) => {
  controller.abort(); // the caller's own AbortController, passed as opts.signal
  return true;
});

// canActivate on the destination is NOT called — the navigation is over.
```

So `signal.aborted` is worth checking inside a long async guard, to bail out of work already started. It is not needed to prevent a guard from running for a dead navigation: the router does that.

This holds for every cancellation source — a concurrent `navigate()`, `router.stop()`, `router.dispose()`, or an external `opts.signal`.

⚠ **`subscribeLeave` listeners are the deliberate exception** — they still fire after a cancellation, with `signal.aborted === true`. A leave listener is subscribed to an approved departure and is called so that it can wind down; a guard decides the fate of a navigation that no longer exists. See [leave](leave).

## Guards and Dependencies

Guards often need access to services: an auth service, a store, an API client. The factory pattern provides this without coupling guards to global state.

Register dependencies on the router:

```typescript
import { getDependenciesApi } from "@real-router/core/api";

const deps = getDependenciesApi(router);
deps.set("auth", authService);
deps.set("api", apiClient);
```

Then access them in the guard factory:

```typescript
lifecycle.addActivateGuard("admin", (router, getDependency) => {
  const auth = getDependency("auth"); // resolved once, when the guard is registered

  return (toState, fromState) => {
    return auth.isLoggedIn() && auth.hasRole("admin");
  };
});
```

The factory runs at registration time, and the returned `GuardFn` runs on every navigation to that route. So you can do one-time setup (like grabbing a service reference) in the factory and keep the actual guard function lean.

> **The factory runs once per registration, per router — but "per registration" is not "once ever", so keep it side-effect-free with respect to the router.** It re-runs whenever the guard is REGISTERED again: [`cloneRouter()`](./clone) compiles every definition guard afresh per clone, and route CRUD (`add` / `update` / [`replace`](./replaceRoutes)) compiles the batch it installs. It does **not** re-run when the router merely re-derives a slot internally — clearing one origin while the other survives reads the survivor's already-compiled guard, so the post-leave cleanup of a navigation does not execute your factory.
>
> Two practical consequences:
>
> - A factory that calls `navigate()`, `dispose()`, `stop()` or mutating route CRUD is **out of contract**. Keep it side-effect-free; the guarantee is about when the router calls you, not a licence to do anything in there.
> - A factory that captures a dependency at compile time (`const auth = getDependency("auth")`) keeps the instance it captured until something re-registers the guard. If you need guards to pick up fresh per-request dependencies, use [`cloneRouter()`](./clone) — that is the supported way, and it re-runs every factory.
>
> Read-only calls (`getState()`, `buildPath()`, `isActiveRoute()`) are safe.

**Auth guard example:**

```typescript
lifecycle.addActivateGuard("protected", (router, getDependency) => {
  const auth = getDependency("auth");

  return async (toState) => {
    // Check session validity on each navigation attempt
    return auth.isSessionValid();
  };
});
```

**Data-loading guard example** (pre-fetch before entering a route):

```typescript
lifecycle.addActivateGuard("user.profile", (router, getDependency) => {
  const api = getDependency("api");
  const store = getDependency("store");

  return async (toState, fromState, signal) => {
    try {
      const user = await api.getUser(toState.params.id, { signal });
      store.setUser(user); // pre-load data before the route renders
      return true;
    } catch {
      return false; // block navigation if data can't be loaded
    }
  };
});
```

This pattern keeps guards testable. In tests, you inject mock services instead of real ones. The guard logic stays the same.

See [getDependency](./getDependency) and [setDependency](./setDependency) for the dependency API.

## Guards Cannot Redirect

This is the most important constraint to understand: **guards cannot redirect**. They allow with `true` and refuse with anything else. Nothing more.

When a guard answers anything but `true`, the navigation fails with `CANNOT_ACTIVATE` or `CANNOT_DEACTIVATE`. The router doesn't go anywhere. It's up to your application code to decide what to do next.

```typescript
// WRONG -- GuardFn cannot return a state or route name
// @ts-expect-error — a guard answers a boolean, not a route name
lifecycle.addActivateGuard("admin", (router) => (toState) => {
  if (!isLoggedIn()) {
    return "login"; // NOT a redirect: the string is not `true`, so the
    // navigation is refused with CANNOT_ACTIVATE and the router stays put.
  }
  return true;
});
```

A route name or a `State` returned from a guard neither redirects nor lets the user through: it is not `true`, so the navigation is refused. The guard type is `boolean | Promise<boolean>` for a reason, and [validation-plugin](./validation-plugin) names an answer outside it: `[router] Guard for "admin" must answer true or false, got string — read as a refusal.`

**For redirect behavior, use `forwardTo` on the route definition.** It runs before guards, transparently redirecting the navigation:

```typescript
const routes: Route<{ auth: AuthService }>[] = [
  { name: "login", path: "/login" },
  {
    name: "admin",
    path: "/admin",
    // forwardTo runs before guards -- if the user isn't an admin, redirect to login
    forwardTo: (getDependency) => {
      const auth = getDependency("auth");
      return auth.isAdmin() ? "admin.dashboard": "login";
    },
    children: [{ name: "dashboard", path: "/dashboard" }], // → admin.dashboard at /admin/dashboard
  },
];
```

Note: `forwardTo` callbacks must be synchronous. They can't await async operations.

**For post-guard redirects** (when you want to redirect after a guard blocks), catch the navigation error and navigate programmatically:

```typescript
import { RouterError } from "@real-router/core";

try {
  await router.navigate("admin");
} catch (err) {
  if (err instanceof RouterError && err.code === "CANNOT_ACTIVATE") {
    await router.navigate("login");
  }
}
```

This is intentional. Guards are a binary gate: allow or block. Redirect logic belongs in `forwardTo` (declarative, synchronous) or in your application's navigation error handling (imperative, flexible).

See [Route](./Route) for `forwardTo` documentation, [error-codes](./error-codes) for the full list of error codes, and [navigate](./navigate) for navigation options.

Guard rejections (`CANNOT_ACTIVATE`, `CANNOT_DEACTIVATE`) and the errors guards throw can be handled declaratively with [RouterErrorBoundary](./RouterErrorBoundary) — no `try/catch` needed.

## navigateToNotFound() Asks canDeactivate, Skips canActivate

`navigateToNotFound()` runs **no `canActivate` guards** — there is nothing to activate at `UNKNOWN_ROUTE`. It **does** consult the current route's `canDeactivate` guards: leaving is still leaving, and the URL plugins commit the same page whenever the browser hands them a URL that no longer matches a route — under navigation-plugin, one that stays in the document; one that would load a new document is left to the browser, and no guard runs for it. A refusal throws `RouterError(CANNOT_DEACTIVATE)`, emits `TRANSITION_ERROR`, and leaves the committed state untouched. A synchronous guard that throws refuses the page too, and `navigateToNotFound()` throws the guard's own error.

An **async** `canDeactivate` resolves to *refuse*: a synchronous primitive returning a `State` cannot await one, and for a guard whose job is preventing loss "cannot ask" has to mean "do not leave" (same rule as [canNavigateTo](./canNavigateTo)).

```typescript
lifecycle.addDeactivateGuard("editor", () => () => !hasUnsavedChanges());

// URL no longer matches any route → the guard is asked, and can refuse:
try {
  router.navigateToNotFound("/removed/page");
} catch (error) {
  // error.code === "CANNOT_DEACTIVATE" — the user stays on "editor"
}
```


See: [navigateToNotFound](./navigateToNotFound)

## Related Pages

| Page | What it covers |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| [addActivateGuard](./addActivateGuard) | Full API for registering activate guards |
| [addDeactivateGuard](./addDeactivateGuard) | Full API for registering deactivate guards |
| [removeActivateGuard](./removeActivateGuard) | Removing activate guards at runtime |
| [removeDeactivateGuard](./removeDeactivateGuard) | Removing deactivate guards at runtime |
| [Route](./Route) | Route config including `canActivate`, `canDeactivate`, `forwardTo` |
| [navigate](./navigate) | Navigation API and options |
| [error-codes](./error-codes) | `CANNOT_ACTIVATE`, `CANNOT_DEACTIVATE`, and other error codes |
| [getDependency](./getDependency) | Reading dependencies from the router |
| [setDependency](./setDependency) | Registering dependencies on the router |
| [navigation-lifecycle](./navigation-lifecycle) | Full transition pipeline overview |
| [core-concepts](./core-concepts) | Router fundamentals |
