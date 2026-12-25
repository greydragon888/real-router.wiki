# router.start

## 1. Overview

- **What it does**: Starts the router and performs initial navigation to the specified state. This is the entry point for activating the router in an application. The method validates input data, performs transition to the initial state through guards, and marks the router as started only after a successful transition.
- **When to use**:
  - When initializing the application to activate routing
  - After `stop()` to restart the router — from your own code, a guard or a microtask: from inside a router event listener (a `$stop` listener of a top-level `stop()` aside), the logger's `callback` or a `canDeactivate` guard that `navigateToNotFound()` consults, the restart is refused (see [Possible Errors](#6-possible-errors))

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.start(path: string): Promise<State>;
```

### Usage Examples

```typescript
import { RouterError } from "@real-router/core";

// Start with initial path
const state = await router.start("/users/list");

// Error handling
try {
  const state = await router.start("/users/view/123");
  console.log("Started at:", state.name);
} catch (err) {
  console.error("Start failed:", err instanceof RouterError ? err.code : err);
}
```

```typescript
// Fire-and-forget — safe, expected errors are suppressed
void router.start("/home");
router.stop(); // CANCELLED is silently suppressed — no unhandled rejection
```

> **Note:** `path` is required in core. When using `@real-router/browser-plugin`, the plugin overrides `start(path?)` to make path optional — it injects the current browser URL when no path is given.

## 3. Parameters

### Argument Descriptions

#### `path` (required)

- **Purpose**: Initial path for the router
- **Allowed values**: `string` — URL path (e.g., `/users/list`)
- **Validation**: Type-enforced at compile time; validated at runtime in development mode

## 4. Return Value

- **Type**: `Promise<State>`
- **Successful result**: Promise resolves with State; router is marked as started, state is set
- **Unsuccessful result**: Promise rejects with a `RouterError` when the router refuses or cancels the start, and with the error itself when a guard, a route's codec or another callback throws. The router remains not started when the failure happens **before** the initial state commits (route not found, blocked guard, a callback that throws). A start-**interceptor** rejection **after** the commit (e.g. an SSR/RSC loader plugin whose loader throws) instead leaves the router started — the committed `TRANSITION_SUCCESS` subscribers already observed is **not** rolled back; the rejection only surfaces the interceptor error — unless the router was stopped meanwhile: a `stop()` during the start rejects `start()` with `CANCELLED` (see [Edge Cases](#edge-cases)). ⚑ That interceptor case is the **only** way `start()` rejects over a router that IS started: a plugin's `onStart` hook cannot cause it, because navigation from that hook is refused until the boot commits (the `$start` emit is a counted dispatch).
- **Special cases**:
  - On repeated call to started router rejects with `ALREADY_STARTED`
  - A restart called synchronously from inside a navigation the router has not finished with **throws** `REENTRANT_NAVIGATION` instead of returning a Promise

## 5. Side Effects

- **State changes**:
  - FSM transitions to `READY` state (only on success)
  - `isActive() === true` during and after transition
  - Commits the state the start navigation produced — `getState()` returns it
- **Event triggers** (in order of invocation on success):
  1. `ROUTER_START` — start pipeline enters the navigation (two-phase: fires **before** the transition)
  2. `TRANSITION_START` — transition begins
  3. `TRANSITION_LEAVE_APPROVE` — deactivation approved (emitted even on the first navigation, where `fromState` is `undefined`; `subscribeLeave` **listeners** are deliberately NOT invoked then)
  4. `TRANSITION_SUCCESS` — transition completed
- **On error** (e.g. a guard blocks the start navigation):
  - `ROUTER_START` **is still emitted first** (two-phase — it fired before the transition), then `TRANSITION_ERROR` (instead of `TRANSITION_SUCCESS`), then a balancing `ROUTER_STOP` — so a plugin sees the paired `onStart → onTransitionError → onStop`
  - **Exception** — an address that gives no state to navigate to rejects **before** `ROUTER_START`, so there `ROUTER_START` is not emitted: no matching route under `allowNotFound: false`, or a `decodeParams`, `encodeParams` or `forwardTo` callback that throws on the address
- **Navigation options**: All transitions in `start()` use `{ replace: true }`

## 6. Possible Errors

| Condition | Error Code | Description |
| -------------------------------- | --------------------------------------- | ------------------------------------------------------------ |
| Router already started | `ALREADY_STARTED` | Repeated `start()` call; Promise rejects immediately |
| Start or restart from inside a router event listener (a `$stop` listener of a top-level `stop()` aside), an `abort` listener of a navigation's signal, the logger's `callback`, a navigation being prepared, a `canDeactivate` guard `navigateToNotFound()` consults, or `replace()`'s revalidation — a retry from a failed start's own `TRANSITION_ERROR` listener included | `REENTRANT_NAVIGATION` | **Throws synchronously** — the same windows in which [navigate](./navigate#reentrant-navigation-from-a-transition-listener-banned) is refused. `stop()` there is allowed; defer the `start()`: `queueMicrotask(() => void router.start(path))` |
| Path is not a string | `TypeError` (native, no `code`) | `start(undefined)` with no browser-plugin to inject a location; core invariant guard turns a cryptic `codePointAt` crash into `[router.start] path must be a string …` |
| Path doesn't match any route | `ROUTE_NOT_FOUND` | Route not found when `allowNotFound: false`; Promise rejects |
| Matched route has a dynamic `forwardTo` that cannot resolve | native `Error`/`TypeError`, **no `code`** | The boot matches the path, which resolves the forward; the forward-resolution refusals of [forwardState](./forwardState) **reject** the Promise. ⚠ `allowNotFound: true` does NOT rescue the ghost-route case — measured, the refusal is identical with the option on and off, because the throw is upstream of the not-found fallback |
| Matched route's `decodeParams` throws, or the state it gives does not print — `encodeParams` throws, a path param is left out | none — the error itself | The URL is refused under either value of `allowNotFound`; Promise rejects. A decoder that throws [`noMatch()`](./noMatch) instead makes it a URL no route matches |
| Guard blocked transition | `CANNOT_ACTIVATE` | Guard answered anything but `true`; Promise rejects |
| Guard threw or rejected | none — the guard's own error | Promise rejects with what the guard threw — see [When a guard throws](./guards#when-a-guard-throws) |
| Transition cancelled | `CANCELLED` | `stop()` called before the start settles — during its transition, while a start interceptor waits, from a listener of its commit, or right after a `start()` whose chain committed synchronously; Promise rejects |

## 7. Related Methods

| Method | When to use |
| ----------------------------------------- | ----------------------------------------- |
| `stop()` | To stop the router |
| `isActive()` | To check if starting or router is started |
| `navigate()` | For navigation after start |
| `getState()` | To get current state |
| `createRouter(routes, { defaultRoute })` | To set default route at creation time |
| `createRouter(routes, { allowNotFound })` | To commit `UNKNOWN_ROUTE` for an unmatched path |

## 8. Behavior

### Main Scenarios

- **Start with path**: Matches path to routes via `matchPath()`
- **Start with empty path**: `""` is normalized to the root path `"/"` and matched like any other path — it resolves to the root route if one is defined (e.g. a route at `/`), otherwise produces an `UNKNOWN_ROUTE` state (the **default** — `allowNotFound: true`) or rejects with `ROUTE_NOT_FOUND` when `allowNotFound: false`. `defaultRoute` is **not** an implicit fallback (see `allowNotFound` below)
- **Two-phase start**: `getState()` becomes defined ONLY after the successful transition (`TRANSITION_SUCCESS`)
- **Events in correct order**: `ROUTER_START` → `TRANSITION_START` → `TRANSITION_LEAVE_APPROVE` → `TRANSITION_SUCCESS`

### Options Affecting Behavior

- **`defaultRoute`**: The target of an explicit `router.navigateToDefault()` call — **not** an implicit fallback for an empty or unmatched start path (`start("")` normalizes to `/` and never consults it; see `allowNotFound` below). Supports callback functions for dynamic resolution (see [RouterOptions](RouterOptions))
- **`defaultParams`**: Parameters for `defaultRoute`. Supports callback functions for dynamic resolution
- **`allowNotFound`**: When `true`, unknown paths produce UNKNOWN_ROUTE state via `navigateToNotFound(startPath)`. State has `params: {}` and unmatched path in `state.path`. When `false`, rejects with `ROUTE_NOT_FOUND` — `defaultRoute` is **not** consulted as an implicit fallback (it is only the target of an explicit `router.navigateToDefault()` call). This matches the behaviour of popstate and Navigation API events in strict mode. See [RouterOptions#allowNotFound](./RouterOptions#allowNotFound) for the userland migration snippet if you want to redirect strict-mode unmatched URLs to the default.

### Edge Cases

- **Unmatched path**: When `allowNotFound: true` and the start path doesn't match any route, the resulting state has `params: {}`. The unmatched path is available via `state.path`.
- **Repeated start**: Rejects with `ALREADY_STARTED` immediately
- **`start(undefined)` without browser-plugin**: rejects with a `TypeError` (`[router.start] path must be a string …`). Core is platform-agnostic — a non-string path with no browser-plugin to inject a location is a programmer error, not a cryptic `codePointAt` crash. The FSM still recovers (STARTING → IDLE) so a later well-formed `start()` succeeds. The guard runs **after** the start interceptor chain, so a browser-plugin's location injection is unaffected.
- **Concurrent calls**: Second `start()` during async transition gets `ALREADY_STARTED`
- **Error in `defaultRoute`**: If `defaultRoute` doesn't exist, rejects with `ROUTE_NOT_FOUND`
- **`stop()` during start** — any `stop()` before the `start()` promise settles: during its transition, while a start interceptor waits (before `next()` or after the commit), from a listener of the start's own commit, or right after a `start()` whose chain committed synchronously. `start()` rejects with `CANCELLED`, whatever the interceptor chain settled with, and the router's logger writes nothing for it. A new `start()` in that window is unsupported. `dispose()` is not a stop: after the commit, `start()` settles as the chain does
- **Empty string as path**: normalized to `"/"` — resolves to the root route if defined, else an `UNKNOWN_ROUTE` state (default, `allowNotFound: true`) or `ROUTE_NOT_FOUND` under `allowNotFound: false` — no `defaultRoute` fallback (see `allowNotFound`)

### Guarantees

- FSM reaches `READY` state only after successful transition
- `getState()` is defined only after successful transition
- `ROUTER_START` marks the start pipeline entering the navigation — two-phase, it fires **before** the transition. A guard-blocked start still emits `ROUTER_START`, then `TRANSITION_ERROR` and a balancing `ROUTER_STOP` (plugin `onStart`/`onStop` stay paired); only an address that gives no state to navigate to, or a start interceptor that throws before `next()`, rejects before `ROUTER_START`
- `TRANSITION_ERROR` is emitted for every failure before the start commits, whatever was thrown, a cancellation aside; a call refused with `ALREADY_STARTED` or `REENTRANT_NAVIGATION` and an interceptor's error after the commit emit none
- A start-**interceptor** rejection **after** the navigation committed does not un-start the router — the committed state stands and the observed `TRANSITION_SUCCESS` is not retracted; the rejection only surfaces the interceptor error, unless `stop()` ran during the start — then `start()` rejects with `CANCELLED`
- An unexpected fire-and-forget `start()` rejection (e.g. a guard that throws, a post-commit interceptor throw) is logged under the **`router.start`** logger category, with the message `Unexpected start error` — not under the bare `router` channel, where an unexpected navigation rejection logs — so operators can filter start failures distinctly from navigation failures
- A rejection the caller handles is not logged. Whatever subscribes to the promise before the calling code yields — an `await`, `.then()`, `.catch()`, `.finally()` or a `Promise` combinator — owns the error, as with any promise, so the router's logger writes nothing for an SSR server that maps a loader's `LoaderNotFound` to a 404, and a `.then()` without a rejection handler leaves the error to the platform as an unhandled rejection. A subscription made after the line was written does not take it back. Where core cannot subclass the promise its own `async` functions build — as in a build that compiles `async` away while Bluebird is the global `Promise` when core loads — the logger writes every unexpected `start()` rejection, caught or not. The navigate family logs an unexpected rejection whether or not the caller catches it
- Promise resolves or rejects exactly once
- All transitions use `replace: true` for browser history
- Guards execute in normal order
- Fire-and-forget usage is safe: expected errors (`CANCELLED`, `ROUTE_NOT_FOUND`, `CANNOT_ACTIVATE` from an initial-route guard, and `ALREADY_STARTED` from a repeated call) are suppressed, matching `navigate()` behavior. A refused restart (`REENTRANT_NAVIGATION`) throws synchronously, so `void router.start(path)` does not swallow it

### Event Lifecycle

```
start() called
       |
   isActive() = true (FSM: IDLE → STARTING)
       |
+-----------------------------------+
| Success |
| | |
| FSM: STARTING → READY |
| | |
| ROUTER_START | (two-phase: before the transition)
| | |
| TRANSITION_START |
| | |
| guards execute |
| | |
| TRANSITION_SUCCESS |
| | |
| Promise resolves with state |
+-----------------------------------+
+-----------------------------------+
| Error (e.g. no route match) |
| | |
| FSM: STARTING → IDLE |
| | |
| TRANSITION_ERROR | (ROUTER_START NOT emitted)
| | |
| Promise rejects with error |
+-----------------------------------+
```
