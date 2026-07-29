# subscribe

## 1. Overview

- **What it does**: Simplified API for subscribing to successful navigation transitions. Calls callback on each `TRANSITION_SUCCESS` event, passing an object with current and previous router states.
- **When to use**:
  - For reacting to route changes in the application
  - For integration with UI frameworks (React, Vue, Angular)
  - For logging and navigation analytics
  - When you need simple subscription without working with specific event types

## 2. Signature

```typescript
subscribe(listener: SubscribeFn): Unsubscribe
```

### Types

```typescript
type SubscribeFn = (state: {
  route: State;
  previousRoute: State | undefined;
}) => void;
type Unsubscribe = () => void;
```

### Usage Examples

```typescript
// Basic subscription
const unsubscribe = router.subscribe(({ route, previousRoute }) => {
  console.log(`Navigated from ${previousRoute?.name} to ${route.name}`);
});

// Analytics integration
router.subscribe(({ route }) => {
  analytics.trackPageView(route.path);
});

// Conditional logic based on transition
router.subscribe(({ route, previousRoute }) => {
  if (route.name === "checkout" && previousRoute?.name !== "cart") {
    showWarningModal();
  }
});

// Unsubscribe on component unmount
useEffect(() => {
  const unsubscribe = router.subscribe(({ route }) => {
    setCurrentRoute(route);
  });

  return () => unsubscribe();
}, []);
```

## 3. Parameters

### `listener` (required)

- **Type**: `SubscribeFn` — function accepting `{ route, previousRoute }` object
- **Purpose**: Callback invoked on each successful transition
- **Error behavior**: `TypeError` if not a function

### Callback Argument Structure

| Field           | Type                 | Description                                           |
| --------------- | -------------------- | ----------------------------------------------------- |
| `route`         | `State`              | Target state (new route)                              |
| `previousRoute` | `State \| undefined` | Previous state (may be undefined on first transition) |

## 4. Return Value

- **Type**: `Unsubscribe` (`() => void`)
- **Purpose**: Function to unsubscribe from events
- **Behavior**:
  - Call cancels subscription
  - Safe for multiple calls
  - After unsubscribe, callback won't receive new events

## 5. Side Effects

- **Listener registration**: Subscribes to successful transitions
- **Callback format**: The listener receives a `{ route, previousRoute }` object on each successful transition

## 6. Possible Errors

| Condition                  | Error Type                        | Message                                       |
| -------------------------- | --------------------------------- | --------------------------------------------- |
| Listener is not a function | `TypeError`                       | `[router.subscribe] Expected a function...`   |
| Listener is null           | `TypeError`                       | `[router.subscribe] Expected a function...`   |
| Listener is an object      | `TypeError`                       | `[router.subscribe] Expected a function...`   |
| Called after `dispose()`   | `RouterError` (`ROUTER_DISPOSED`) | also via a reference bound before disposal (#946) |
| Too many listeners on `$$success` (`maxListeners`, default 10 000) | `Error` (bare) | `Listener limit (10000) reached for "$$success"` — a structural backstop for a subscription leak (#766) |

**Proactive listener-count threshold (#1188)** — with `@real-router/validation-plugin` installed, a `[router.subscribe]` `warn` (at 20 % of `maxListeners`) then `error` (at 50 %) fires **well before** the bare-`Error` hard cap, so a subscription leak (a missing `unsubscribe`) is caught early. Core keeps the bare cap as the OOM-class backstop — the plugin only adds the early DX signal, mirroring the plugins / lifecycle / dependencies counters.

**Note**: For subscription with an observer object, use `@real-router/rx`: `observable(router).subscribe(observer)`.

**Async listener rejections are isolated by core (#944)** — a rejected Promise from an `async` listener is routed to the internal error sink, not leaked as a Node `unhandledRejection` (which would terminate the process under `--unhandled-rejections=strict`). The return value is still ignored (fire-and-forget); `navigate()` does not await the listener.

**A synchronous reentrant `router.navigate()` from inside a listener is banned (#1030, RFC §4)** — it throws `RouterError(REENTRANT_NAVIGATION)` synchronously. Inside a listener the throw is isolated per-listener (surfaced via the error sink, non-fatal: other listeners still run and the outer navigation commits), but the listener's own navigation does **not** happen. To navigate in reaction to a transition, defer it: use an `async` listener (navigate after the first `await`), `queueMicrotask(() => router.navigate(...))`, or `router.navigate(...).catch(...)` outside the listener body. (The former model — a bounded `RecursionDepthError` at the `maxEventDepth` ceiling, suppressed per #945 — was removed in #1033: re-entrant emits are now coalesced at the emitter and the depth bound no longer exists.)

## 7. Related Methods

| Method                                      | When to use                                        |
| ------------------------------------------- | -------------------------------------------------- |
| `addEventListener()`                        | For subscribing to specific event types            |
| `observable(router)` from `@real-router/rx` | For Observable API (RxJS-compatible)               |
| `navigate()`                                | Initiates transition that will trigger `subscribe` |

## 8. Behavior

### Main Scenarios

- **Successful subscription**: Returns unsubscribe function
- **Receiving events**: Callback is called on each `TRANSITION_SUCCESS`
- **Data format**: Callback receives `{ route: State, previousRoute: State | undefined }`
- **Unsubscribe**: After calling `unsubscribe()`, callback is not invoked

### Test Examples

```typescript
// Subscription returns a function
const unsubscribe = router.subscribe(() => undefined);
expect(typeof unsubscribe).toStrictEqual("function");

// Callback receives correct data
const listener = vi.fn();
router.subscribe(listener);

const startState = await router.start("/home");

// First navigation - previousRoute is undefined
expect(listener).toHaveBeenCalledWith({
  route: startState,
  previousRoute: undefined,
});

// Subsequent navigation - previousRoute is the previous state
const toState = await router.navigate("users");
expect(listener).toHaveBeenCalledWith({
  route: toState,
  previousRoute: startState,
});
```

### Multiple Subscribers

```typescript
const spy1 = vi.fn();
const spy2 = vi.fn();

router.subscribe(spy1);
router.subscribe(spy2);

await router.start("/home");
await router.navigate("users");
expect(spy1).toHaveBeenCalled();
expect(spy2).toHaveBeenCalled();
```

### Duplicate Registration — Independent

`subscribe()` does **not** deduplicate by reference. Each call registers a **distinct** subscription; passing the same function twice produces two independent subscriptions that both fire on every successful navigation. The returned `unsubscribe` is paired with its specific call.

```typescript
const spy = vi.fn();

const unsubA = router.subscribe(spy);
const unsubB = router.subscribe(spy);   // second, independent subscription

await router.navigate("users");
expect(spy).toHaveBeenCalledTimes(2);    // fired twice — both registrations active

unsubB();                                // removes only the second registration

await router.navigate("orders");
expect(spy).toHaveBeenCalledTimes(3);    // fired once more via unsubA's slot
```

This contract differs from [`addEventListener`](addEventListener), which **throws** on duplicate same-reference registration. `subscribe()` is silent because it's the end-user surface (UI bindings register from per-component effects and may legitimately re-subscribe across re-renders). If you want idempotent registration, gate yourself:

```typescript
let unsub: (() => void) | undefined;

function ensureSubscribed() {
  if (!unsub) unsub = router.subscribe(spy);
}
```

See also: [`subscribeLeave` duplicate registration](leave#duplicate-registration--independent-with-internal-quirk).

### Unsubscribe

```typescript
const spy = vi.fn();
const unsubscribe = router.subscribe(spy);

unsubscribe();

await router.start("/home");
await router.navigate("users");
expect(spy).not.toHaveBeenCalled(); // Unsubscribed, won't receive events
```

### Multiple Unsubscribe Calls

```typescript
const spy = vi.fn();
const unsubscribe = router.subscribe(spy);

unsubscribe();

expect(() => {
  unsubscribe(); // Safe
}).not.toThrowError();
```

### Edge Cases

- **First navigation**: `previousRoute` will be `undefined`
- **TypeError for non-functions**: Throws error for `null`, objects, strings, etc.
- **Object with subscribe method**: NOT supported (use `@real-router/rx`)

### Difference from Observable API

```typescript
// ❌ Does NOT work — subscribe accepts only functions
router.subscribe({ next: (state) => console.log(state) });
// TypeError: Expected a function

// ✅ For observer object use @real-router/rx
import { observable } from "@real-router/rx";
observable(router).subscribe({
  next: (state) => console.log(state),
});
```

### Guarantees

- Callback is called synchronously on `TRANSITION_SUCCESS` event
- Data is passed in `{ route, previousRoute }` format
- `route` is always a `State` object
- `previousRoute` may be `undefined` on first transition
- Unsubscribe function is safe for multiple calls
- Listener validation happens when `subscribe()` is called

---

## Symmetric Pair: subscribeLeave()

`subscribe()` and `subscribeLeave()` are symmetric — one for arrivals, one for departures:

|                     | `subscribe()`        | `subscribeLeave()`                      |
| ------------------- | -------------------- | --------------------------------------- |
| Event               | TRANSITION_SUCCESS   | TRANSITION_LEAVE_APPROVE                |
| Timing              | After state changes  | Before state changes                    |
| `router.getState()` | New route            | Still current route                     |
| Async support       | No (fire-and-forget) | Yes — `Promise<void>` blocks pipeline   |
| AbortSignal         | No                   | Yes — `signal` in callback state        |
| Use for             | Arrival side-effects | Departure side-effects, exit animations |

```typescript
// subscribe: "I arrived here"
router.subscribe(({ route, previousRoute }) => {
  analytics.trackPageView(route.name);
});

// subscribeLeave: "I'm leaving here"
router.subscribeLeave(({ route, nextRoute }) => {
  sessionStorage.setItem("scroll:" + route.name, String(window.scrollY));
});
```

`subscribeLeave()` fires when departure is **approved** — after all `canDeactivate` guards pass, but before `canActivate` guards run. A `canDeactivate` guard that blocks prevents the callback from running at all; a `canActivate` guard can still reject **after** it has run, so treat the departure as tentative — the payload `signal` aborts (with the failure reason) if the navigation does not commit.

See [leave.md](leave.md) for `subscribeLeave()` full documentation.
