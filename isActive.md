# router.isActive

## 1. Overview

- **What it does**: Checks if the router is active. Returns `true` if the router is either started or in the process of starting (async transition not yet completed). Used to cancel transitions on `stop()`.
- **When to use**:
  - To check if current transition can be cancelled
  - In transition to determine `isCancelled()` state
  - To understand if the router is in initialization process

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.isActive(): boolean
```

### Usage Examples

```typescript
// Check router activity
if (router.isActive()) {
  console.log("Router is active (starting or started)");
}

// During async plugin hook — the factory returns the hooks; register before start
router.usePlugin(() => ({
  async onTransitionStart(toState, fromState) {
    console.log(router.isActive()); // true — router is active
    await someAsyncOperation();
  },
}));

// After successful start
await router.start("/users");
console.log(router.isActive()); // true
```

## 3. Parameters

The method takes no parameters.

## 4. Return Value

- **Type**: `boolean`
- **`true`**: Router is active — either started or in the process of starting
- **`false`**: Router is not active — not started and not starting
- **Special cases**:
  - Returns `true` during async transition in `start()` — throughout `STARTING`, while `getState()` is still `undefined`
  - Returns `false` immediately after `stop()` (even if there was an active transition)

## 5. Side Effects

The method is a pure function and has no side effects. It only reads the router's internal state.

## 6. Possible Errors

The method does not throw exceptions and does not return errors. It always returns a `boolean`.

## 7. Related Methods

| Method    | When to use                                 |
| --------- | ------------------------------------------- |
| `start()` | Sets `isActive() === true` at the beginning |
| `stop()`  | Sets `isActive() === false`                 |

## 8. Behavior

### Main Scenarios

- **Before `start()`**: Returns `false`
- **During async transition in `start()`**: Returns `true`
- **After `start()`**: Returns `true`, whether or not the first page opened
- **After `stop()`**: Returns `false` immediately

### State Table

| State                             | isActive() |
| --------------------------------- | ---------- |
| Before `start()`                  | `false`    |
| During async `start()` transition | `true`     |
| After successful `start()`        | `true`     |
| After `start()` whose first page did not open (no match, a guard refuses) | `true` |
| After a start interceptor fails after the commit | `true` |
| After `stop()`                    | `false`    |

### Usage in Transition

```typescript
// In transition module:
const isCancelled = () => cancelled || !router.isActive();
```

`isActive()` is used to determine if transition should be cancelled:

- If `isActive() === false`, transition is considered cancelled
- This happens when `stop()` is called during async transition

### No Condition for a start() Call

`isActive()` does not say whether `start()` is allowed. A second `start()` rejects with `ALREADY_STARTED` while a navigation runs, before the first one has begun its own, and on a router that shows a page; after a first page that did not open the router is active, and `start()` begins anew. So `if (!router.isActive()) await router.start("/home")` is no retry: it does nothing there. Navigate instead, or call `start()` without the check.

### Edge Cases

- **stop() during async start()**: `isActive()` resets, transition is cancelled with `CANCELLED`
- **After a guard refusal or another failure of the first page**: `isActive()` stays `true` and `getState()` is `undefined` — the router runs, and `navigate()` opens a page. To ask whether the router shows one, read `getState()`. See [start](./start)

### Guarantees

- Always returns `boolean`
- `isActive() === true` guarantees router is either started or starting
- `isActive() === false` guarantees router is completely stopped
- Says nothing of the page: `getState()` is `undefined` on an active router until its first page opens

There is no public `isTransitioning()` on the router. A view layer reads a transition in flight from [useRouterTransition](./useRouterTransition), built on [`getTransitionSource`](./sources-package#createtransitionsourcerouter--gettransitionsourcerouter).

### Lifecycle

```
router created
       ↓
   isActive() === false
       ↓
   start() called
       ↓
   isActive() === true    ← FSM: IDLE → STARTING
       ↓
   async transition (guards, plugins)
       ↓
┌───────────────────────────────────┐
│  Success                          │
│       ↓                           │
│  isActive() === true              │
│  FSM: STARTING → READY           │
└───────────────────────────────────┘
┌───────────────────────────────────┐
│  Error                            │
│       ↓                           │
│  isActive() === true              │
│  getState() === undefined         │
│  FSM: STARTING → READY           │
└───────────────────────────────────┘
       ↓
   stop() called
       ↓
   isActive() === false   ← FSM: READY → IDLE
```
