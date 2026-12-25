# Glossary

Quick reference for terms used throughout the Real Router documentation.

---

## A

### AbortSignal

A standard Web API signal passed to `navigate()` via [NavigationOptions](./NavigationOptions) that lets you cancel an in-flight navigation from outside the router. When the signal aborts, the transition is cancelled and the router returns to `READY`.

See: [NavigationOptions](./NavigationOptions), [navigation-lifecycle](./navigation-lifecycle)

### Activate Guard

A guard function that runs when a route is being **entered**. Answers `true` to allow the transition; any other answer blocks it. Can be async.

See: [addActivateGuard](./addActivateGuard), [Guards](./guards)

---

## B

### Browser Plugin

The built-in plugin that synchronizes router state with the browser's History API. Reads the current URL on `start()`, updates the URL on every successful navigation, and listens for `popstate` events (back/forward buttons).

See: [browser-plugin](./browser-plugin), [Plugin Architecture](./plugin-architecture)

---

## C

### Cancellation

The act of aborting an in-flight navigation before it completes. Triggered by starting a new `navigate()` call while one is already running, calling `stop()`, or passing an `AbortSignal` that fires. The cancelled transition rejects with a `CANCELLED` error code; a `start()` whose navigation a newer one replaced settles as that one does.

See: [navigation-lifecycle](./navigation-lifecycle), [error-codes](./error-codes)

---

## D

### Deactivate Guard

A guard function that runs when a route is being **left**. Answers `true` to allow the transition; any other answer blocks it. Useful for "unsaved changes" prompts.

See: [addDeactivateGuard](./addDeactivateGuard), [Guards](./guards)

### DefaultParams

A route config option that provides fallback parameter values when the URL doesn't supply them. Merged into `state.params` whenever the route is active.

See: [Route](./Route)

### Dependency Injection (DI)

The pattern Real Router uses to share services (auth, store, API clients) with guards and plugins. You register values with `setDependency` and retrieve them with `getDependency` inside guard factories and plugin factories.

See: [getDependency](./getDependency), [setDependency](./setDependency)

---

## E

### extendRouter

A method on the [Plugin API](./plugin-architecture) that formally adds properties to the router instance. Performs conflict detection (throws `PLUGIN_CONFLICT` if a key already exists) and returns an unsubscribe function for cleanup. Used by the [browser-plugin](./browser-plugin) to add `buildUrl`, `matchUrl`, `urlToPath`, `getLocation`, `holdAddress`, and `replaceHistoryState`.

See: [extendRouter](./extendRouter), [Plugin Architecture](./plugin-architecture)

---

## F

### ForwardTo

A route config option that redirects navigation to another route before guards run. Accepts a static route name string or a callback `(getDependency, params) => string` for dynamic redirects. Guards on the source route are skipped; only guards on the destination run.

See: [Route](./Route), [navigation-lifecycle](./navigation-lifecycle)

### FSM (Finite State Machine)

The model that governs the router's lifecycle. At any moment the router is in exactly one state: `IDLE`, `STARTING`, `READY`, `TRANSITION_STARTED`, `LEAVE_APPROVED`, or `DISPOSED`. Transitions between these states are triggered by `start()`, `stop()`, `navigate()`, and `dispose()`.

See: [core-concepts](./core-concepts)

---

## G

### Guard

A function that can allow or block a navigation transition. Answers `true` to allow; any other answer — `false`, `undefined`, a string, an object — blocks. Guards can be synchronous or return a `Promise`: a navigation waits for it and holds the value it settles on to the same rule, while a synchronous ask — [canNavigateTo](./canNavigateTo), for one — cannot wait and reads it as a refusal. They run before state changes and before plugins are notified.

See: [Guards](./guards), [addActivateGuard](./addActivateGuard), [addDeactivateGuard](./addDeactivateGuard)

---

## L

### LEAVE_APPROVED

An FSM state entered after all `canDeactivate` guards pass and before `canActivate` guards run. The route has not yet changed, and departure is **approved but tentative** — an activation guard can still reject, returning to `READY` on the current route. `subscribeLeave()` callbacks and the `onTransitionLeaveApprove` plugin hook fire during this phase.

See: [core-concepts](./core-concepts), [subscribeLeave](./leave)

### LeaveFn

The callback type for `subscribeLeave()`. Signature: `(state: LeaveState) => void`.

See: [subscribeLeave](./leave), [LeaveState](#leavestate)

### LeaveState

The argument passed to [LeaveFn](#leavefn) callbacks. Shape: `{ route: State; nextRoute: State }`, where `route` is the route being left and `nextRoute` is the destination.

See: [subscribeLeave](./leave)

### Lifecycle Hook

A method on a plugin object that the router calls at specific points in its lifecycle. Available hooks include `onStart`, `onStop`, `onTransitionStart`, `onTransitionSuccess`, `onTransitionError`, `onTransitionCancel`, and `onTransitionLeaveApprove`.

See: [plugin-architecture](./plugin-architecture)

---

## N

### NavigationOptions

The options object `navigate()` takes last: the second argument of the descriptor form `navigate(target, options)`, and the fourth of the positional form `navigate(name, params, search, options)`. Controls behavior like `replace` (replace history entry instead of push), `reload` (force re-navigation to the current route), `force` (bypass same-state check), `forceDeactivate` (skip canDeactivate guards), and `signal` (AbortSignal for cancellation).

See: [NavigationOptions](./NavigationOptions)

### Node

A synonym for [Segment](#segment). Used especially in the context of view subscriptions with `useRouteNode`, where you subscribe a component to a specific node in the route tree.

See: [useRouteNode](./useRouteNode), [core-concepts](./core-concepts)

---

## O

### onTransitionLeaveApprove

A plugin lifecycle hook that fires during the [LEAVE_APPROVED](#leave_approved) phase. The departure is approved but still tentative — an activation guard can keep the user on the route — so use it for plugin-level side effects that are safe to repeat, such as saving a scroll position or flushing analytics. One-way cleanup, like releasing a lock, belongs on the commit (`onTransitionSuccess`).

See: [plugin-architecture](./plugin-architecture), [LEAVE_APPROVED](#leave_approved)

---

## P

### Path Syntax

The URL pattern language used in route `path` definitions. Supports `:param` (required segment), `*splat` (catch-all), `?query` (declared query parameter), and `~` prefix (absolute path ignoring parent).

See: [Route](./Route)

### Plugin

An observer object that reacts to router lifecycle events. Plugins cannot block navigation — they only observe. Created via a [Plugin Factory](#plugin-factory) and registered with `usePlugin()`.

See: [plugin-architecture](./plugin-architecture), [usePlugin](./usePlugin)

### Plugin Factory

A function with the signature `(router, getDependency) => Plugin` that creates a plugin instance. The factory receives the router and a DI accessor, so plugins can access shared services without tight coupling.

See: [plugin-architecture](./plugin-architecture)

---

## R

### Route

A named destination in your application, defined by a `name` and a URL `path` pattern. Routes can have children (nested routes), guards, `forwardTo` redirects, `defaultParams`, and custom param encoders.

See: [Route](./Route), [core-concepts](./core-concepts)

### Route Tree

The hierarchical structure of all registered routes, organized by dot-separated names. `users.profile` means `profile` is a child of `users`. The tree determines which segments activate and deactivate during each navigation.

See: [core-concepts](./core-concepts)

### RouterError

The error a navigation rejects with when the router refuses it. Contains a `code` field (string), the optional fields `segment` and `path`, and any custom field whoever raised it attached. An error your own code throws, a guard's for one, arrives as it was thrown, so ask `instanceof RouterError` before reading `code`. Use the [error-codes](./error-codes) reference to handle specific failure cases.

See: [RouterError](./RouterError), [error-codes](./error-codes)

---

## S

### Segment

A single node in the route tree. The route name `users.profile` contains two segments: `users` and `users.profile`. During navigation, the router calculates which segments to deactivate and which to activate.

See: [core-concepts](./core-concepts)

### State

An immutable snapshot of the current router location. Contains `name` (active route name), `params` (path parameters), `search` (query parameters), and `path` (resolved URL string). Frozen with `Object.freeze()` — never mutated in place.

See: [State](./State), [core-concepts](./core-concepts)

### Subscriber

A callback registered with `subscribe()` that is called after every successful navigation. Receives the new state and the previous state. Returns an unsubscribe function.

See: [subscribe](./subscribe)

### subscribeLeave

`router.subscribeLeave(listener: LeaveFn): Unsubscribe` — Subscribe to confirmed route departures. The callback fires during the [LEAVE_APPROVED](#leave_approved) phase, after `canDeactivate` guards pass and before `canActivate` guards run. Returns an unsubscribe function.

See: [subscribeLeave](./leave), [LeaveFn](#leavefn), [LeaveState](#leavestate)

---

## T

### Teardown

The cleanup hook called on a plugin when it is removed or when the router is disposed. Use it to clear timers, remove event listeners, or release any resources the plugin holds.

See: [plugin-architecture](./plugin-architecture)

### Transition

The process of moving from one router state to another. Includes calculating the transition path, running deactivate guards, running activate guards, updating state, and notifying plugins and subscribers.

See: [navigation-lifecycle](./navigation-lifecycle), [core-concepts](./core-concepts)

### Transition Node (Intersection)

The deepest common ancestor segment where two routes diverge. Segments below the intersection on the current route get deactivated; segments below it on the target route get activated. Segments at or above the intersection stay mounted. A segment both routes share also diverges when a param it declares changes value — [Transition Path](./navigation-lifecycle#transition-path) gives the rule.

See: [core-concepts](./core-concepts)

### Transition Path

The calculated set of segments to deactivate and activate during a navigation. Computed from the current state and the target state by finding the [Transition Node](#transition-node-intersection) and walking the tree in both directions.

See: [navigation-lifecycle](./navigation-lifecycle)

### TRANSITION_LEAVE_APPROVE

The internal event name (`"$$leaveApprove"`) for the router event fired when [LEAVE_APPROVED](#leave_approved) is entered. Listen via `getPluginApi(router).addEventListener(events.TRANSITION_LEAVE_APPROVE, ...)`.

See: [addEventListener](./addEventListener), [LEAVE_APPROVED](#leave_approved)

---

## U

### UNKNOWN_ROUTE

A special route name (`"@@router/UNKNOWN_ROUTE"`) used when the router cannot match a URL to any registered route, a URL its route declines with [`noMatch()`](./noMatch) included.
Unlike regular routes, UNKNOWN_ROUTE is not registered in the route tree.
Set programmatically via `navigateToNotFound()` or automatically during `start()` / popstate when `allowNotFound: true`.
Import the constant from `@real-router/core`:

```typescript
import { UNKNOWN_ROUTE } from "@real-router/core";
```

See: [navigateToNotFound](./navigateToNotFound), [State](./State)
