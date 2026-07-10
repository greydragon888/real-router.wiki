# router.start

## 1. Overview

- **What it does**: Starts the router and performs initial navigation to the specified state. This is the entry point for activating the router in an application. The method validates input data, performs transition to the initial state through guards, and marks the router as started only after a successful transition.
- **When to use**:
  - When initializing the application to activate routing
  - After `stop()` to restart the router

## 2. Signature

```typescript
router.start(path: string): Promise<State>;
```

### Usage Examples

```typescript
// Start with initial path
const state = await router.start("/users/list");

// Error handling
try {
  const state = await router.start("/users/view/123");
  console.log("Started at:", state.name);
} catch (err) {
  console.error("Start failed:", err.code);
}
```

```typescript
// Fire-and-forget — safe, expected errors are suppressed
void router.start("/home");
router.stop(); // TRANSITION_CANCELLED is silently suppressed — no unhandled rejection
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
- **Unsuccessful result**: Promise rejects with `RouterError`. The router remains not started when the failure happens **before** the initial state commits (route not found, blocked guard, already-started). A start-**interceptor** rejection **after** the commit (e.g. an SSR/RSC loader plugin whose loader throws) instead leaves the router started — the committed `TRANSITION_SUCCESS` subscribers already observed is **not** rolled back; the rejection only surfaces the interceptor error (#763)
- **Special cases**:
  - On repeated call to started router rejects with `ROUTER_ALREADY_STARTED`

## 5. Side Effects

- **State changes**:
  - FSM transitions to `READY` state (only on success)
  - `isActive() === true` during and after transition
  - Sets current state via `setState()`
- **Event triggers** (in order of invocation on success):
  1. `ROUTER_START` — start pipeline enters the navigation (two-phase: fires **before** the transition, #940)
  2. `TRANSITION_START` — transition begins
  3. `TRANSITION_LEAVE_APPROVE` — deactivation approved (emitted even on the first navigation, where `fromState` is `undefined`; `subscribeLeave` **listeners** are deliberately NOT invoked then)
  4. `TRANSITION_SUCCESS` — transition completed
- **On error** (e.g. a guard blocks the start navigation):
  - `ROUTER_START` **is still emitted first** (two-phase — it fired before the transition), then `TRANSITION_ERROR` (instead of `TRANSITION_SUCCESS`), then a balancing `ROUTER_STOP` — so a plugin sees the paired `onStart → onTransitionError → onStop`
  - **Exception** — the strict not-found path (`allowNotFound: false`, no matching route) rejects **before** `ROUTER_START`, so there `ROUTER_START` is not emitted
- **Navigation options**: All transitions in `start()` use `{ replace: true }`

## 6. Possible Errors

| Condition                        | Error Code                              | Description                                                  |
| -------------------------------- | --------------------------------------- | ------------------------------------------------------------ |
| Router already started           | `ROUTER_ALREADY_STARTED`                | Repeated `start()` call; Promise rejects immediately         |
| Path is not a string             | `TypeError` (native, no `code`)         | `start(undefined)` with no browser-plugin to inject a location; core invariant guard turns a cryptic `codePointAt` crash into `[router.start] path must be a string …` (#939) |
| Path doesn't match any route     | `ROUTE_NOT_FOUND`                       | Route not found when `allowNotFound: false`; Promise rejects |
| Guard blocked transition         | `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` | Guard returned `false`; Promise rejects                      |
| Transition cancelled             | `TRANSITION_CANCELLED`                  | `stop()` called during async transition; Promise rejects     |

## 7. Related Methods

| Method                                    | When to use                               |
| ----------------------------------------- | ----------------------------------------- |
| `stop()`                                  | To stop the router                        |
| `isActive()`                              | To check if starting or router is started |
| `navigate()`                              | For navigation after start                |
| `getState()`                              | To get current state                      |
| `createRouter(routes, { defaultRoute })`  | To set default route at creation time     |
| `createRouter(routes, { allowNotFound })` | To allow unknown routes                   |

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

- **Breaking (pre-1.0)**: When `allowNotFound: true` and the start path doesn't match any route, the resulting state now has `params: {}` instead of `params: { path: "/..." }`. The unmatched path is available via `state.path`.
- **Repeated start**: Rejects with `ROUTER_ALREADY_STARTED` immediately
- **`start(undefined)` without browser-plugin**: rejects with a `TypeError` (`[router.start] path must be a string …`). Core is platform-agnostic — a non-string path with no browser-plugin to inject a location is a programmer error, not a cryptic `codePointAt` crash (#939). The FSM still recovers (STARTING → IDLE) so a later well-formed `start()` succeeds. The guard runs **after** the start interceptor chain, so a browser-plugin's location injection is unaffected.
- **Concurrent calls**: Second `start()` during async transition gets `ROUTER_ALREADY_STARTED`
- **Error in `defaultRoute`**: If `defaultRoute` doesn't exist, rejects with `ROUTE_NOT_FOUND`
- **`stop()` during start**: Cancels transition with `TRANSITION_CANCELLED`
- **Empty string as path**: normalized to `"/"` — resolves to the root route if defined, else an `UNKNOWN_ROUTE` state (default, `allowNotFound: true`) or `ROUTE_NOT_FOUND` under `allowNotFound: false` — no `defaultRoute` fallback (see `allowNotFound`)

### Guarantees

- FSM reaches `READY` state only after successful transition
- `getState()` is defined only after successful transition
- `ROUTER_START` marks the start pipeline entering the navigation — two-phase, it fires **before** the transition (#940). A guard-blocked start still emits `ROUTER_START`, then `TRANSITION_ERROR` and a balancing `ROUTER_STOP` (plugin `onStart`/`onStop` stay paired); only the strict not-found path (`allowNotFound: false`) rejects before `ROUTER_START`
- `TRANSITION_ERROR` is emitted for ALL error types
- A start-**interceptor** rejection **after** the navigation committed does not un-start the router — the committed state stands and the observed `TRANSITION_SUCCESS` is not retracted; the rejection only surfaces the interceptor error (#763)
- An unexpected fire-and-forget `start()` rejection (e.g. a post-commit interceptor throw) is logged under the **`router.start`** logger category — not `router.navigate` — so operators can filter start failures distinctly from navigation failures (#931)
- Promise resolves or rejects exactly once
- All transitions use `replace: true` for browser history
- Guards execute in normal order
- Fire-and-forget usage is safe: expected errors (`TRANSITION_CANCELLED`, `ROUTE_NOT_FOUND`, and `CANNOT_ACTIVATE` from an initial-route guard) are suppressed, matching `navigate()` behavior

### Event Lifecycle

```
start() called
       |
   isActive() = true   (FSM: IDLE → STARTING)
       |
+-----------------------------------+
|  Success                          |
|       |                           |
|  FSM: STARTING → READY           |
|       |                           |
|  ROUTER_START                     |  (two-phase: before the transition)
|       |                           |
|  TRANSITION_START                 |
|       |                           |
|  guards execute                   |
|       |                           |
|  TRANSITION_SUCCESS               |
|       |                           |
|  Promise resolves with state      |
+-----------------------------------+
+-----------------------------------+
|  Error (e.g. no route match)      |
|       |                           |
|  FSM: STARTING → IDLE            |
|       |                           |
|  TRANSITION_ERROR                 |  (ROUTER_START NOT emitted)
|       |                           |
|  Promise rejects with error       |
+-----------------------------------+
```

---

## Migration from router5

### Version Comparison

|                | router5 (master)                            | Real Router (current)                     |
| -------------- | ------------------------------------------- | ----------------------------------------- |
| **Signature**  | `start(...args): Router` (untyped rest)     | `start(path: string): Promise<State>`     |
| **Two-phase**  | `isStarted()=true` BEFORE transition        | FSM `READY` AFTER successful transition   |
| **isActive**   | Not available                               | Added to protect against concurrent calls |
| **Redirect**   | Support for `err.redirect` from guards      | Removed                                   |
| **Fallback**   | Silent fallback to `defaultRoute` on errors | Removed                                   |
| **Validation** | Not available                               | State validation via `isState()`          |

### Breaking Changes

#### Two-phase Start

**router5 (old):**

```typescript
router.start("/users");
console.log(router.isActive()); // true (immediately!)
console.log(router.getState()); // undefined (not set yet!)
```

**Real Router (new):**

```typescript
const state = await router.start("/users");
// Here isActive() = true, state is defined
console.log(router.isActive()); // true
console.log(state); // { name: 'users', params: {}, path: '/users' }
```

**Impact:** `start()` now returns `Promise<State>` instead of `Router`. Use `await` or `.then()` to get the resolved state. The router enters FSM `READY` state only after successful transition.

#### Silent Fallback to defaultRoute Removed

**router5 (old):**

```typescript
// On guard error -> silently navigates to defaultRoute
router.start("/protected"); // guard fails -> navigates to 'home'
```

**Real Router (new):**

```typescript
// On error -> Promise rejects, NO fallback
try {
  await router.start("/protected");
} catch (err) {
  router.navigateToDefault(); // Explicit handling
}
```

#### Redirect Support from Guards Removed

**router5 (old):**

```typescript
router.canActivate("protected", () => () => ({
  redirect: { name: "login", params: {} },
}));
```

**Real Router (new):**

```typescript
// Guards return only true/false/Promise<boolean>
// Handle redirect at the application level after guard rejection
try {
  await router.start("/protected");
} catch (err) {
  if (err.code === "CANNOT_ACTIVATE") {
    await router.navigate("login");
  }
}
```

#### State Object Parameter Removed

**router5 / previous Real Router (old):**

```typescript
router.start({ name: "users", params: {}, path: "/users" }); // State object accepted
```

**Real Router (new):**

```typescript
// Only path string is accepted, State object parameter was removed
await router.start("/users");
```

#### `path` Parameter Is Now Required

**Previous Real Router:**

```typescript
router.start(); // Used defaultRoute
router.start("/users"); // Used path
```

**Real Router (current):**

```typescript
// Core: path is required
await router.start("/users");

// Browser-plugin: path is optional (injects browser URL)
await router.start(); // OK with @real-router/browser-plugin
```

**Impact:** Core is now platform-agnostic — the caller always provides the path. `@real-router/browser-plugin` overrides `start(path?)` via module augmentation to make path optional.

### Migration Checklist

- [ ] **Replace callbacks with async/await**: `start()` now returns `Promise<State>` instead of accepting `DoneFn`
- [ ] **Replace State object arguments with path strings**: `start(state)` is no longer supported
- [ ] **Always provide path to `start()`**: `start()` without arguments no longer works in core (use `@real-router/browser-plugin` if path should come from browser URL)
- [ ] **Use `isActive()` instead of `isStarted()`**: Router state is now FSM-driven
- [ ] **Add error handling to `start()`**: Use `try/catch` with `await` — no more silent fallback
- [ ] **Handle redirect logic at the application level** (guards return `boolean` only; catch guard errors and navigate explicitly)
- [ ] **Update tests**: Account for Promise-based API and new event order

### Migration Examples

**Two-phase start:**

```typescript
// Old code
router.start("/users");
if (router.isActive()) {
  doSomething(router.getState()); // May be undefined!
}

// New code
const state = await router.start("/users");
doSomething(state);
```

**Error handling:**

```typescript
// Old code (expected fallback)
router.start("/protected"); // On error -> silently to home

// New code
try {
  await router.start("/protected");
} catch (err) {
  router.navigateToDefault();
}
```
