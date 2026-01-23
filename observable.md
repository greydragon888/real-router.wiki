# Symbol.observable API

## 1. Overview

- **What it does**: Provides an Observable interface for subscribing to router state changes. Implements TC39 Observable proposal with RxJS-compatible API support, subscription deduplication, error isolation, current state replay, and AbortSignal for automatic unsubscription.
- **When to use**:
  - For integration with RxJS and other reactive libraries
  - When you need the full Observable pattern with `next`, `error`, `complete`
  - For automatic unsubscription via `AbortController`
  - When you need to replay current state to new subscribers
  - For subscription deduplication of the same observer

## 2. Signature

```typescript
router[Symbol.observable](): RouterObservable
router['@@observable'](): RouterObservable // Fallback for environments without Symbol.observable
```

### Types

```typescript
interface RouterObservable {
  subscribe(
    observer: Observer | ((value: SubscribeState) => void),
    options?: ObservableOptions,
  ): Subscription;
  [Symbol.observable](): RouterObservable;
}

interface Observer {
  next?: (value: SubscribeState) => void;
  error?: (err: unknown) => void;
  complete?: () => void;
}

interface Subscription {
  unsubscribe: () => void;
  readonly closed: boolean;
}

interface ObservableOptions {
  signal?: AbortSignal; // AbortSignal for automatic unsubscription
  replay?: boolean; // Replay current state (default: true)
}

interface SubscribeState {
  route: State;
  previousRoute: State | undefined;
}
```

### Usage Examples

```typescript
// Basic subscription with observer object
const subscription = router[Symbol.observable]().subscribe({
  next: ({ route, previousRoute }) => {
    console.log(`Navigated to ${route.name}`);
  },
  complete: () => {
    console.log("Subscription completed");
  },
});

// Subscription with function (shorthand)
const subscription = router[Symbol.observable]().subscribe(({ route }) =>
  console.log(route.name),
);

// With AbortController for automatic unsubscription
const controller = new AbortController();
router[Symbol.observable]().subscribe(
  { next: ({ route }) => console.log(route) },
  { signal: controller.signal },
);
// Later — automatic unsubscription
controller.abort();

// Without current state replay
router[Symbol.observable]().subscribe(
  { next: ({ route }) => console.log(route) },
  { replay: false },
);

// Integration with RxJS
import { from } from "rxjs";
const routerState$ = from(router);
routerState$
  .pipe(filter(({ route }) => route.name === "users"))
  .subscribe(console.log);

// Fallback for environments without Symbol.observable
const observable = router["@@observable"]();
```

## 3. `subscribe()` Method Parameters

### `observer` (required)

- **Type**: `Observer | ((value: SubscribeState) => void)`
- **Purpose**: Observer object or function for receiving events
- **Forms**:
  - Function — equivalent to `{ next: fn }`
  - Object with `next`, `error`, `complete` methods (all optional)

### `options` (optional)

- **Type**: `ObservableOptions`
- **Default**: `{ replay: true }`

| Option   | Type          | Default     | Description                              |
| -------- | ------------- | ----------- | ---------------------------------------- |
| `signal` | `AbortSignal` | `undefined` | AbortSignal for automatic unsubscription |
| `replay` | `boolean`     | `true`      | Replay current state to new subscriber   |

## 4. Return Value

### `RouterObservable` (from `router[Symbol.observable]()`)

- **Type**: Object with `subscribe()` method and `[Symbol.observable]()`
- **TC39 compatibility**: Returns `this` from `[Symbol.observable]()`

### `Subscription` (from `subscribe()`)

- **Type**: `{ unsubscribe: () => void, readonly closed: boolean }`
- **`unsubscribe()`**: Cancels subscription, calls `complete()` if defined
- **`closed`**: `true` after unsubscribe, `false` while subscription is active

## 5. Side Effects

- **Listener registration**: Internally calls `addEventListener(TRANSITION_SUCCESS, ...)`
- **Replay**: With `replay: true` (default) asynchronously sends current state via `queueMicrotask`
- **Deduplication**: Same observer object doesn't create new subscription, returns existing one
- **AbortSignal listener**: When `signal` is passed, adds `abort` listener

## 6. Possible Errors

Observable API doesn't throw errors directly. Errors in observer methods are isolated:

| Situation                      | Behavior                                      |
| ------------------------------ | --------------------------------------------- |
| Error in `observer.next()`     | `console.error`, calls `observer.error()`     |
| Error in `observer.error()`    | `console.error`, execution continues          |
| Error in `observer.complete()` | `console.error`, execution continues          |
| `signal` already aborted       | Returns `{ closed: true, unsubscribe: noop }` |

## 7. Related Methods

| Method               | When to use                                       |
| -------------------- | ------------------------------------------------- |
| `subscribe()`        | Simplified API for functions (without Observable) |
| `addEventListener()` | For subscribing to specific event types           |
| `navigate()`         | Initiates transition that will trigger observer   |

## 8. Behavior

### TC39 Observable Spec Compliance

```typescript
// Symbol.observable is available
const observable = router[Symbol.observable];
expect(typeof observable).toBe("function");

// @@observable fallback for RxJS
const observable = router["@@observable"];
expect(typeof observable).toBe("function");

// Returns object with subscribe
const obs = router[Symbol.observable]();
expect(typeof obs.subscribe).toBe("function");

// [Symbol.observable]() returns this
const obs = router[Symbol.observable]();
expect(obs[Symbol.observable]()).toBe(obs);
```

### Basic Subscription

```typescript
// Observer object
const subscription = router[Symbol.observable]().subscribe({
  next: vi.fn(),
});
expect(subscription.closed).toBe(false);
expect(typeof subscription.unsubscribe).toBe("function");

// Function shorthand
const subscription = router[Symbol.observable]().subscribe(vi.fn());
expect(subscription.closed).toBe(false);

// Receiving events
const nextSpy = vi.fn();
router[Symbol.observable]().subscribe({ next: nextSpy }, { replay: false });

router.invokeEventListeners(events.TRANSITION_SUCCESS, toState, fromState, {});

expect(nextSpy).toHaveBeenCalledWith({
  route: toState,
  previousRoute: fromState,
});
```

### Current State Replay

```typescript
// By default replay is enabled
const nextSpy = vi.fn();
const currentState = router.getState();

router[Symbol.observable]().subscribe({ next: nextSpy });

// Replay happens asynchronously via queueMicrotask
await new Promise((resolve) => queueMicrotask(resolve));

expect(nextSpy).toHaveBeenCalledWith({
  route: currentState,
  previousRoute: undefined,
});

// Disabling replay
router[Symbol.observable]().subscribe({ next: nextSpy }, { replay: false });
// nextSpy not called immediately

// No replay if router not started
const freshRouter = createRouter();
freshRouter[Symbol.observable]().subscribe({ next: nextSpy });
// nextSpy not called — no current state
```

### Subscription Deduplication

```typescript
const observer = { next: vi.fn() };

const sub1 = router[Symbol.observable]().subscribe(observer, { replay: false });
const sub2 = router[Symbol.observable]().subscribe(observer, { replay: false });

// Returns same subscription
expect(sub1.unsubscribe).toBe(sub2.unsubscribe);
// console.warn: "Duplicate subscription prevented..."

// closed is synchronized
sub1.unsubscribe();
expect(sub1.closed).toBe(true);
expect(sub2.closed).toBe(true);

// Re-subscription after unsubscribe is allowed
const sub3 = router[Symbol.observable]().subscribe(observer, { replay: false });
expect(sub3.closed).toBe(false);
```

### Error Isolation

```typescript
// Error in next() doesn't break other observers
const badObserver = {
  next: () => {
    throw new Error("boom");
  },
};
const goodObserver = { next: vi.fn() };

router[Symbol.observable]().subscribe(badObserver, { replay: false });
router[Symbol.observable]().subscribe(goodObserver, { replay: false });

router.invokeEventListeners(events.TRANSITION_SUCCESS, toState, undefined, {});

// console.error: "Error in observer.next: ..."
expect(goodObserver.next).toHaveBeenCalled();

// error handler called on error in next
const errorSpy = vi.fn();
router[Symbol.observable]().subscribe(
  {
    next: () => {
      throw new Error("next error");
    },
    error: errorSpy,
  },
  { replay: false },
);

router.invokeEventListeners(events.TRANSITION_SUCCESS, toState, undefined, {});

expect(errorSpy).toHaveBeenCalledWith(expect.any(Error));

// Error in error handler is also isolated
router[Symbol.observable]().subscribe(
  {
    next: () => {
      throw new Error("next");
    },
    error: () => {
      throw new Error("error");
    },
  },
  { replay: false },
);

expect(() => {
  router.invokeEventListeners(
    events.TRANSITION_SUCCESS,
    toState,
    undefined,
    {},
  );
}).not.toThrowError();
// console.error called twice
```

### complete Callback

```typescript
// complete() called on unsubscribe
const completeSpy = vi.fn();
const subscription = router[Symbol.observable]().subscribe({
  next: vi.fn(),
  complete: completeSpy,
});

subscription.unsubscribe();

expect(completeSpy).toHaveBeenCalledTimes(1);

// Multiple unsubscribe — complete() only once
subscription.unsubscribe();
subscription.unsubscribe();

expect(completeSpy).toHaveBeenCalledTimes(1);

// Error in complete() is isolated
const subscription = router[Symbol.observable]().subscribe({
  next: vi.fn(),
  complete: () => {
    throw new Error("complete error");
  },
});

expect(() => subscription.unsubscribe()).not.toThrowError();
// console.error: "Error in observer.complete: ..."
```

### AbortSignal Support

```typescript
// Automatic unsubscription on abort
const controller = new AbortController();
const nextSpy = vi.fn();

const subscription = router[Symbol.observable]().subscribe(
  { next: nextSpy },
  { signal: controller.signal, replay: false },
);

expect(subscription.closed).toBe(false);

controller.abort();

expect(subscription.closed).toBe(true);

// Events don't arrive after abort
router.invokeEventListeners(events.TRANSITION_SUCCESS, toState, undefined, {});
expect(nextSpy).not.toHaveBeenCalled();

// Already aborted signal — immediately closed
const abortedController = new AbortController();
abortedController.abort();

const subscription = router[Symbol.observable]().subscribe(
  { next: vi.fn() },
  { signal: abortedController.signal },
);

expect(subscription.closed).toBe(true);

// complete() called on abort
const completeSpy = vi.fn();
const controller = new AbortController();

router[Symbol.observable]().subscribe(
  { next: vi.fn(), complete: completeSpy },
  { signal: controller.signal, replay: false },
);

controller.abort();

expect(completeSpy).toHaveBeenCalledTimes(1);
```

### Observer Without next Handler

```typescript
// Observer with only complete — doesn't crash on event
const completeSpy = vi.fn();
const subscription = router[Symbol.observable]().subscribe(
  { complete: completeSpy },
  { replay: false },
);

expect(() => {
  router.invokeEventListeners(
    events.TRANSITION_SUCCESS,
    toState,
    undefined,
    {},
  );
}).not.toThrowError();

subscription.unsubscribe();
expect(completeSpy).toHaveBeenCalledTimes(1);
```

### Guarantees

- TC39 Observable spec compatibility
- RxJS interop via `@@observable` fallback
- Deduplication: one observer = one subscription
- Error isolation: error in one observer doesn't affect others
- `complete()` called exactly once on unsubscribe
- `closed` property is always current
- Replay happens asynchronously via `queueMicrotask`
- AbortSignal for declarative unsubscription

---

## Migration from router5

### Version Comparison

|                         | Master                      | Current                               |
| ----------------------- | --------------------------- | ------------------------------------- |
| **Code size**           | ~15 lines                   | ~170 lines                            |
| **Observer type**       | Object only                 | Object or function                    |
| **Observer validation** | `TypeError` for non-objects | Function normalized to `{ next: fn }` |
| **Subscription.closed** | None                        | ✅ Dynamic property                   |
| **Deduplication**       | None                        | ✅ WeakMap for tracking               |
| **Error isolation**     | None                        | ✅ try/catch + error handler          |
| **Replay**              | None                        | ✅ Enabled by default                 |
| **AbortSignal**         | None                        | ✅ Automatic unsubscription           |
| **complete callback**   | None                        | ✅ Called on unsubscribe              |

### 1. Breaking Changes

#### MEDIUM — Function now accepted as observer

**Was (master):**

```typescript
// Object only
router[Symbol.observable]().subscribe({ next: fn });

// Function — TypeError
router[Symbol.observable]().subscribe(fn);
// TypeError: Expected the observer to be an object.
```

**Now (current):**

```typescript
// Object — works
router[Symbol.observable]().subscribe({ next: fn });

// Function — also works (shorthand)
router[Symbol.observable]().subscribe(fn);
// Equivalent to { next: fn }
```

**Impact:** API extension, backward compatible. Code that previously crashed now works.

#### LOW — Delegation to subscribe() removed

**Was (master):**

```typescript
// observable().subscribe() delegated to router.subscribe()
function observable() {
  return {
    subscribe(observer) {
      return subscribe(observer); // Called router.subscribe()
    },
  };
}
```

**Now (current):**

```typescript
// Completely independent implementation
function observable() {
  return {
    subscribe(observer, options) {
      // Own logic with deduplication, replay, AbortSignal
      return router.addEventListener(events.TRANSITION_SUCCESS, ...)
    }
  }
}
```

**Impact:** Internal change. User behavior improved.

### 2. Implementation Changes

#### New Functionality

| Feature             | Master | Current | Description                                          |
| ------------------- | ------ | ------- | ---------------------------------------------------- |
| Function shorthand  | ❌     | ✅      | `subscribe(fn)` instead of `subscribe({ next: fn })` |
| `closed` property   | ❌     | ✅      | Dynamic subscription status tracking                 |
| Deduplication       | ❌     | ✅      | WeakMap prevents duplication                         |
| Error isolation     | ❌     | ✅      | try/catch for next/error/complete                    |
| Replay              | ❌     | ✅      | Async replay via queueMicrotask                      |
| AbortSignal         | ❌     | ✅      | Automatic unsubscription                             |
| complete() callback | ❌     | ✅      | Called on unsubscribe/abort                          |
| options parameter   | ❌     | ✅      | `{ signal, replay }` configuration                   |

#### Architectural Improvements

- **Independent implementation**: Doesn't delegate to `router.subscribe()`
- **WeakMap for observer tracking**: Garbage collection friendly
- **Observer normalization**: Function → `{ next: fn }`
- **Async replay**: `queueMicrotask` for TC39 compatibility

### 3. Migration Guide

#### Checklist

- [ ] Code with `router[Symbol.observable]().subscribe(fn)` now works (previously crashed)
- [ ] Use `subscription.closed` to check status
- [ ] Consider `{ replay: false }` if replay is unwanted
- [ ] Use `{ signal }` for declarative unsubscription

#### Migration Examples

**Subscription status check**

```typescript
// ❌ Old code — no way to check
const subscription = router[Symbol.observable]().subscribe({ next: fn });
// How to know if subscription is active?

// ✅ New code — closed property
const subscription = router[Symbol.observable]().subscribe({ next: fn });
if (!subscription.closed) {
  // Subscription is active
}
```

**Function as observer**

```typescript
// ❌ Old code — required object
router[Symbol.observable]().subscribe({
  next: (state) => console.log(state),
});

// ✅ New code — shorthand
router[Symbol.observable]().subscribe((state) => console.log(state));
```

**Automatic unsubscription**

```typescript
// ❌ Old code — manual unsubscription
const subscription = router[Symbol.observable]().subscribe({ next: fn });
// Somewhere later
subscription.unsubscribe();

// ✅ New code — AbortController
const controller = new AbortController();
router[Symbol.observable]().subscribe(
  { next: fn },
  { signal: controller.signal },
);
// Automatic unsubscription
controller.abort();

// Especially useful in React with useEffect
useEffect(() => {
  const controller = new AbortController();
  router[Symbol.observable]().subscribe(
    { next: setState },
    { signal: controller.signal },
  );
  return () => controller.abort();
}, []);
```

**Disabling replay**

```typescript
// New capability — disable replay
router[Symbol.observable]().subscribe(
  { next: fn },
  { replay: false }, // Don't receive current state immediately
);
```

### 4. Summary

| Category              | Status                                        |
| --------------------- | --------------------------------------------- |
| Breaking Changes      | LOW (API extension, doesn't break)            |
| New functionality     | ✅ Replay, AbortSignal, closed, deduplication |
| Error isolation       | ✅ try/catch for all observer methods         |
| TC39 compatibility    | ✅ Full                                       |
| Removed functionality | ➖ None                                       |

> **Maximum severity**: LOW
>
> All changes are backward compatible. New capabilities (replay, AbortSignal, closed, deduplication, function shorthand) extend the API without breaking changes.
> Code that worked with the master version will continue to work. Using new capabilities is recommended for improved reliability and developer experience.
