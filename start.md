# router.start

## 1. Overview

- **What it does**: Starts the router and performs initial navigation to the specified state. This is the entry point for activating the router in an application. The method validates input data, performs transition to the initial state through guards and middleware, and marks the router as started only after a successful transition.
- **When to use**:
  - When initializing the application to activate routing
  - After `stop()` to restart the router

## 2. Signature

```typescript
router.start(): Promise<State>;
router.start(path: string): Promise<State>;
```

### Usage Examples

```typescript
// Minimal start — uses defaultRoute
await router.start();

// With initial path
const state = await router.start("/users/list");

// Error handling
try {
  const state = await router.start("/users/view/123");
  console.log("Started at:", state.name);
} catch (err) {
  console.error("Start failed:", err.code);
}

// With dynamic defaultRoute callback (no startPath — resolved from callback)
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: (getDependency) => getDependency("defaultPage"),
});
router.setDependency("defaultPage", "dashboard");
const state = await router.start();
console.log(state.name); // "dashboard"
```

## 3. Parameters

### Call Forms

| Form           | Description                        |
| -------------- | ---------------------------------- |
| `start()`      | Start with `defaultRoute` (if set) |
| `start(path)`  | Start with specified URL path      |

### Argument Descriptions

#### `path` (optional)

- **Purpose**: Initial path for the router
- **Allowed values**: `string` — URL path (e.g., `/users/list`)
- **Behavior when absent**: Uses `defaultRoute` from router options
- **Error behavior**: Promise rejects with `RouterError`

## 4. Return Value

- **Type**: `Promise<State>`
- **Successful result**: Promise resolves with State; router is marked as started, state is set
- **Unsuccessful result**: Promise rejects with `RouterError`; router remains not started
- **Special cases**:
  - On repeated call to started router rejects with `ROUTER_ALREADY_STARTED`

## 5. Side Effects

- **State changes**:
  - Sets `isStarted() === true` (only on success)
  - Sets `isActive() === true` during transition
  - Sets current state via `setState()`
- **Event triggers** (in order of invocation on success):
  1. `TRANSITION_START` — transition begins
  2. `ROUTER_START` — router successfully started
  3. `TRANSITION_SUCCESS` — transition completed
- **On error**:
  - `TRANSITION_ERROR` — instead of `TRANSITION_SUCCESS`
  - `ROUTER_START` is NOT emitted
- **Navigation options**: All transitions in `start()` use `{ replace: true }`

## 6. Possible Errors

| Condition                          | Error Code                              | Description                                              |
| ---------------------------------- | --------------------------------------- | -------------------------------------------------------- |
| Router already started             | `ROUTER_ALREADY_STARTED`                | Repeated `start()` call; Promise rejects immediately     |
| No path and no `defaultRoute`      | `NO_START_PATH_OR_STATE`                | Cannot determine initial state; Promise rejects          |
| Path doesn't match any route       | `ROUTE_NOT_FOUND`                       | Route not found (if `allowNotFound: false`); Promise rejects |
| Guard blocked transition           | `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` | Guard returned `false`; Promise rejects                  |
| Middleware blocked transition      | `TRANSITION_ERR`                        | Middleware returned `false` or threw error; Promise rejects |
| Transition cancelled               | `TRANSITION_CANCELLED`                  | `stop()` called during async transition; Promise rejects |

## 7. Related Methods

| Method                             | When to use                               |
| ---------------------------------- | ----------------------------------------- |
| `stop()`                           | To stop the router                        |
| `isActive()`                       | To check if starting or router is started |
| `navigate()`                       | For navigation after start                |
| `getState()`                       | To get current state                      |
| `createRouter(routes, { defaultRoute })` | To set default route at creation time     |
| `createRouter(routes, { allowNotFound })` | To allow unknown routes                  |

## 8. Behavior

### Main Scenarios

- **Start without arguments**: Uses `defaultRoute` from router options. If `defaultRoute` is a callback function, it is resolved at this point using `getDependency`
- **Start with path**: Matches path to routes via `matchPath()`
- **Two-phase start**: Router is marked as started ONLY after successful transition
- **Events in correct order**: `TRANSITION_START` → `ROUTER_START` → `TRANSITION_SUCCESS`

### Options Affecting Behavior

- **`defaultRoute`**: Used if `path` is not specified. Supports callback functions for dynamic resolution (see [RouterOptions](RouterOptions))
- **`defaultParams`**: Parameters for `defaultRoute`. Supports callback functions for dynamic resolution
- **`allowNotFound`**: When `true`, unknown paths create `UNKNOWN_ROUTE` state

### Edge Cases

- **Repeated start**: Rejects with `ROUTER_ALREADY_STARTED` immediately
- **Concurrent calls**: Second `start()` during async transition gets `ROUTER_ALREADY_STARTED`
- **Error in `defaultRoute`**: If `defaultRoute` doesn't exist, rejects with `ROUTE_NOT_FOUND`
- **`stop()` during start**: Cancels transition with `TRANSITION_CANCELLED`
- **Empty string as path**: Treated as no path, uses `defaultRoute`

### Guarantees

- `isStarted() === true` only after successful transition
- `getState()` is defined only after successful transition
- `ROUTER_START` is emitted only on success
- `TRANSITION_ERROR` is emitted for ALL error types
- Promise resolves or rejects exactly once
- All transitions use `replace: true` for browser history
- Guards and middleware execute in normal order

### Event Lifecycle

```
start() called
       |
   isActive() = true
       |
  TRANSITION_START
       |
 guards execute
       |
 middleware executes
       |
+-----------------------------------+
|  Success                          |
|       |                           |
|  isStarted() = true               |
|       |                           |
|  ROUTER_START                     |
|       |                           |
|  TRANSITION_SUCCESS               |
|       |                           |
|  Promise resolves with state      |
+-----------------------------------+
+-----------------------------------+
|  Error                            |
|       |                           |
|  isActive() = false               |
|       |                           |
|  TRANSITION_ERROR                 |
|       |                           |
|  Promise rejects with error       |
|       |                           |
|  isStarted() = false              |
+-----------------------------------+
```

---

## Migration from router5

### Version Comparison

|                | router5 (master)                            | Real Router (current)                         |
| -------------- | ------------------------------------------- | --------------------------------------------- |
| **Signature**  | `start(...args): Router` (untyped rest)     | `start(path?: string): Promise<State>`        |
| **Two-phase**  | `isStarted()=true` BEFORE transition        | `isStarted()=true` AFTER successful transition|
| **isActive**   | Not available                               | Added to protect against concurrent calls     |
| **Redirect**   | Support for `err.redirect` from guards      | Removed                                       |
| **Fallback**   | Silent fallback to `defaultRoute` on errors | Removed                                       |
| **Validation** | Not available                               | State validation via `isState()`              |

### Breaking Changes

#### Two-phase Start

**router5 (old):**

```typescript
router.start("/users");
console.log(router.isStarted()); // true (immediately!)
console.log(router.getState()); // undefined (not set yet!)
```

**Real Router (new):**

```typescript
const state = await router.start("/users");
// Here isStarted() = true, state is defined
console.log(router.isStarted()); // true
console.log(state); // { name: 'users', params: {}, path: '/users' }
```

**Impact:** `start()` now returns `Promise<State>` instead of `Router`. Use `await` or `.then()` to get the resolved state. Synchronous `isStarted()` check right after `start()` will still be `false` until the Promise resolves.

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
// Redirect is performed via middleware
router.useMiddleware(() => (toState, fromState) => {
  if (toState.name === "protected" && !isAuthenticated()) {
    return router.makeState("login"); // Redirect
  }
  return true; // Allow
});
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

### Migration Checklist

- [ ] **Replace callbacks with async/await**: `start()` now returns `Promise<State>` instead of accepting `DoneFn`
- [ ] **Replace State object arguments with path strings**: `start(state)` is no longer supported
- [ ] **Update `isStarted()` checks**: Use `await` or `.then()` instead of synchronous check
- [ ] **Add error handling to `start()`**: Use `try/catch` with `await` — no more silent fallback
- [ ] **Move redirect logic from guards to middleware**
- [ ] **Update tests**: Account for Promise-based API and new event order

### Migration Examples

**Two-phase start:**

```typescript
// Old code
router.start("/users");
if (router.isStarted()) {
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
