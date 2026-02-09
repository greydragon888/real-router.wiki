# router.start

## 1. Overview

- **What it does**: Starts the router and performs initial navigation to the specified state. This is the entry point for activating the router in an application. The method validates input data, performs transition to the initial state through guards and middleware, and marks the router as started only after a successful transition.
- **When to use**:
  - When initializing the application to activate routing
  - For state restoration in SSR (Server-Side Rendering)
  - After `stop()` to restart the router

## 2. Signature

```typescript
router.start(): Router
router.start(done: DoneFn): Router
router.start(startPathOrState: string | State): Router
router.start(startPathOrState: string | State, done: DoneFn): Router
```

### Usage Examples

```typescript
// Minimal start — uses defaultRoute
router.start();

// With callback to track result
router.start((err, state) => {
  if (err) {
    console.error("Start failed:", err.code);
  } else {
    console.log("Started at:", state.name);
  }
});

// With initial path (URL)
router.start("/users/list");

// With initial path and callback
router.start("/users/view/123", (err, state) => {
  if (!err) {
    console.log("Router started at", state.path);
  }
});

// With state object (for SSR/hydration)
router.start({
  name: "users.view",
  params: { id: "123" },
  path: "/users/view/123",
});

// With state and callback
router.start({ name: "home", params: {}, path: "/home" }, (err, state) => {
  console.log("Hydrated state:", state);
});

// With dynamic defaultRoute callback (no startPath — resolved from callback)
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: (getDependency) => getDependency("defaultPage"),
});
router.setDependency("defaultPage", "dashboard");
router.start((err, state) => {
  console.log(state.name); // "dashboard"
});
```

## 3. Parameters

### Call Forms

| Form                     | Description                            |
| ------------------------ | -------------------------------------- |
| `start()`                | Start with `defaultRoute` (if set)     |
| `start(callback)`        | Start with `defaultRoute` and callback |
| `start(path)`            | Start with specified URL path          |
| `start(path, callback)`  | Start with path and callback           |
| `start(state)`           | Start with state object                |
| `start(state, callback)` | Start with state and callback          |

### Argument Descriptions

#### `startPathOrState` (optional)

- **Purpose**: Initial path or state for the router
- **Allowed values**:
  - `string` — URL path (e.g., `/users/list`)
  - `State` — state object with `name`, `params`, `path` fields
- **Behavior when absent**: Uses `defaultRoute` from router options
- **Error behavior**: Callback receives `RouterError`

#### `done` (optional)

- **Purpose**: Callback to notify about start result
- **Allowed values**: `(err?: RouterError, state?: State) => void`
- **Default value**: `noop`

### State Object Structure

```typescript
interface State {
  name: string; // Route name (e.g., 'users.view')
  params: Params; // Route parameters
  path: string; // URL path
  meta?: StateMeta; // Metadata (added by router)
}
```

## 4. Return Value

- **Type**: `Router` (for chaining)
- **Successful result**: Router is marked as started, state is set
- **Unsuccessful result**: Router remains not started, callback receives error
- **Special cases**:
  - On repeated call to started router returns `ROUTER_ALREADY_STARTED`
  - Always returns the same router instance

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

| Condition                          | Error Code                              | Description                                 |
| ---------------------------------- | --------------------------------------- | ------------------------------------------- |
| Router already started             | `ROUTER_ALREADY_STARTED`                | Repeated `start()` call                     |
| No path and no `defaultRoute`      | `NO_START_PATH_OR_STATE`                | Cannot determine initial state              |
| Path/state doesn't match any route | `ROUTE_NOT_FOUND`                       | Route not found (if `allowNotFound: false`) |
| Guard blocked transition           | `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` | Guard returned `false`                      |
| Middleware blocked transition      | `TRANSITION_ERR`                        | Middleware returned `false` or threw error  |
| Transition cancelled               | `TRANSITION_CANCELLED`                  | `stop()` called during async transition     |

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
- **Start with state**: Validates state via `isState()` and checks route existence
- **Two-phase start**: Router is marked as started ONLY after successful transition
- **Events in correct order**: `TRANSITION_START` → `ROUTER_START` → `TRANSITION_SUCCESS`

### Options Affecting Behavior

- **`defaultRoute`**: Used if `startPathOrState` is not specified. Supports callback functions for dynamic resolution (see [RouterOptions](RouterOptions))
- **`defaultParams`**: Parameters for `defaultRoute`. Supports callback functions for dynamic resolution
- **`allowNotFound`**: When `true`, unknown paths create `UNKNOWN_ROUTE` state

### Edge Cases

- **Repeated start**: Returns `ROUTER_ALREADY_STARTED` immediately
- **Concurrent calls**: Second `start()` during async transition gets `ROUTER_ALREADY_STARTED`
- **Error in `defaultRoute`**: If `defaultRoute` doesn't exist, returns `ROUTE_NOT_FOUND`
- **`stop()` during start**: Cancels transition with `TRANSITION_CANCELLED`
- **Invalid state object**: State without `name`, `params`, or `path` returns `ROUTE_NOT_FOUND`
- **Functions/classes in params**: Rejected by `isState()` validation
- **Empty string as path**: Treated as no path, uses `defaultRoute`
- **Callback protection**: Callback is called only once, even on errors

### Guarantees

- `isStarted() === true` only after successful transition
- `getState()` is defined only after successful transition
- `ROUTER_START` is emitted only on success
- `TRANSITION_ERROR` is emitted for ALL error types
- Callback is called exactly once
- All transitions use `replace: true` for browser history
- Guards and middleware execute in normal order

### Event Lifecycle

```
start() called
       ↓
   isActive() = true
       ↓
  TRANSITION_START
       ↓
 guards execute
       ↓
 middleware executes
       ↓
┌───────────────────────────────────┐
│  Success                          │
│       ↓                           │
│  isStarted() = true               │
│       ↓                           │
│  ROUTER_START                     │
│       ↓                           │
│  TRANSITION_SUCCESS               │
│       ↓                           │
│  callback(undefined, state)       │
└───────────────────────────────────┘
┌───────────────────────────────────┐
│  Error                            │
│       ↓                           │
│  isActive() = false               │
│       ↓                           │
│  TRANSITION_ERROR                 │
│       ↓                           │
│  callback(error, undefined)       │
│       ↓                           │
│  isStarted() = false              │
└───────────────────────────────────┘
```

---

## Migration from router5

### Version Comparison

|                | router5 (master)                            | Real Router (current)                                              |
| -------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| **Signature**  | `start(...args): Router` (untyped rest)     | `start(startPathOrState?: string \| State, done?: DoneFn): Router` |
| **Two-phase**  | `isStarted()=true` BEFORE transition        | `isStarted()=true` AFTER successful transition                     |
| **isActive**   | Not available                               | Added to protect against concurrent calls                          |
| **Redirect**   | Support for `err.redirect` from guards      | Removed                                                            |
| **Fallback**   | Silent fallback to `defaultRoute` on errors | Removed                                                            |
| **Validation** | Not available                               | State validation via `isState()`                                   |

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
router.start("/users", (err, state) => {
  // Here isStarted() = true, state is defined
});
console.log(router.isStarted()); // false (until transition completes)
```

**Impact:** Only affects code with synchronous `isStarted()` check right after `start()` — this is an anti-pattern. Typical code with callback or events works without changes.

#### Silent Fallback to defaultRoute Removed

**router5 (old):**

```typescript
// On guard error → silently navigates to defaultRoute
router.start("/protected"); // guard fails → navigates to 'home'
```

**Real Router (new):**

```typescript
// On error → callback receives error, NO fallback
router.start("/protected", (err) => {
  if (err) router.navigateToDefault(); // Explicit handling
});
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
router.useMiddleware(() => (toState, fromState, done) => {
  if (toState.name === "protected" && !isAuthenticated()) {
    router.navigate("login");
    return false; // Block current transition
  }
  done();
});
```

#### State Object Validation

**router5 (old):**

```typescript
router.start({ name: "users" }); // Worked (without params, path)
```

**Real Router (new):**

```typescript
router.start({ name: "users", params: {}, path: "/users" }); // Full object required
```

### Migration Checklist

- [ ] **Update `isStarted()` checks**: Use callback or events instead of synchronous check
- [ ] **Add error handling to `start()`**: No more silent fallback
- [ ] **Move redirect logic from guards to middleware**
- [ ] **Check State objects**: Add missing `params`, `path` fields
- [ ] **Update tests**: Account for new event order

### Migration Examples

**Two-phase start:**

```typescript
// Old code
router.start("/users");
if (router.isStarted()) {
  doSomething(router.getState()); // May be undefined!
}

// New code
router.start("/users", (err, state) => {
  if (!err) {
    doSomething(state);
  }
});
```

**Error handling:**

```typescript
// Old code (expected fallback)
router.start("/protected"); // On error → silently to home

// New code
router.start("/protected", (err) => {
  if (err) {
    router.navigateToDefault();
  }
});
```
