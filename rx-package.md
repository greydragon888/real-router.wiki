# @real-router/rx

Reactive Observable API for Real-Router. Zero-cost opt-in for reactive programming patterns.

## Overview

`@real-router/rx` provides reactive stream APIs for Real-Router without adding bundle cost to users who don't need them. The package offers:

- **State streams** — Reactive router state changes
- **Event streams** — Typed router event streams
- **TC39 Observable** — `"@@observable"` interop wrapper, aliased onto `Symbol.observable` where a host has one (TC39-style)
- **Operators** — Composable stream transformations
- **Async iteration** — `for await...of` support
- **AbortSignal** — Cancellation support

---

## API Reference

### `state$(router, options?)`

Creates a reactive stream of router state changes.

**Signature:**

```typescript
declare function state$(
  router: Router,
  options?: { replay?: boolean },
): RxObservable<SubscribeState>;
```

**Parameters:**

| Parameter        | Type      | Description                                              |
| ---------------- | --------- | -------------------------------------------------------- |
| `router`         | `Router`  | Router instance                                          |
| `options.replay` | `boolean` | Replay current state to new subscriber (default: `true`) |

**Returns:** `RxObservable<SubscribeState>`

**Type:**

```typescript
interface SubscribeState {
  route: State;
  previousRoute?: State;
}
```

**Example:**

```typescript
import { state$ } from "@real-router/rx";

state$(router).subscribe(({ route, previousRoute }) => {
  console.log("Current route:", route.name);
  console.log("Previous route:", previousRoute?.name);
});
```

**With replay disabled:**

```typescript
// Only receive future navigations, not current state
state$(router, { replay: false }).subscribe((state) => {
  console.log("Route:", state.route.name);
});
```

> **Replay ordering.** When `replay: true`, the current state is delivered via a microtask. If you navigate **synchronously** right after subscribing, the live transition is emitted first and the deferred replay is suppressed — subscribers never receive the stale pre-navigation state *after* the fresh one (no out-of-order rollback for "latest emission" consumers).

**With AbortSignal (on subscribe):**

```typescript
const controller = new AbortController();

state$(router).subscribe((state) => console.log("Route:", state.route.name), {
  signal: controller.signal,
});

// Later: unsubscribe
controller.abort();
```

---

### `events$(router)`

Creates a reactive stream of all router events.

**Signature:**

```typescript
declare function events$(router: Router): RxObservable<RouterEvent>;
```

**Parameters:**

| Parameter | Type     | Description     |
| --------- | -------- | --------------- |
| `router`  | `Router` | Router instance |

**Returns:** `RxObservable<RouterEvent>`

**Type:**

```typescript
type RouterEvent =
  | { type: "TRANSITION_START"; toState: State; fromState?: State }
  | { type: "TRANSITION_LEAVE_APPROVE"; toState: State; fromState?: State }
  | {
      type: "TRANSITION_SUCCESS";
      toState: State;
      fromState?: State;
      options: NavigationOptions;
    }
  | {
      type: "TRANSITION_ERROR";
      toState?: State;
      fromState?: State;
      error: RouterError | Error;
    }
  | { type: "TRANSITION_CANCEL"; toState: State; fromState?: State }
  | { type: "ROUTER_START" }
  | { type: "ROUTER_STOP" };
```

**Example:**

```typescript
import { events$, filter } from "@real-router/rx";

events$(router)
  .pipe(filter((e) => e.type === "TRANSITION_ERROR"))
  .subscribe((event) => {
    console.error("Navigation error:", event.error);
  });
```

> `TRANSITION_LEAVE_APPROVE` fires in the LEAVE_APPROVED phase — after all deactivation guards pass (departure confirmed) but before activation guards run. Use it to observe a confirmed route departure.

> `TRANSITION_ERROR` carries what the failed navigation rejected with: a `RouterError` when the router refused it, or the error that a guard or another route callback threw — check `event.error instanceof RouterError` before you read `code`. A navigation that fails before its transition starts, as when a `forwardTo` callback throws, emits it without a `TRANSITION_START` before it.

---

### `observable(router)`

Creates a **TC39-style** Observable wrapper for RxJS interop. It is a semantic
alias for `state$(router)` — same stream, same `SubscribeState` items; the name
signals intent at the call site.

A consumer takes the host's `Symbol.observable` when there is one and the
`"@@observable"` string otherwise — the rule RxJS applies in `from()`, spelled
`(typeof Symbol === 'function' && Symbol.observable) || '@@observable'` in
`rxjs@7.8.2`. `Symbol.observable` is not a
well-known symbol — a host has one only if something polyfilled it — so a bare
host has none and the string key is what `from()` finds. RxJS does not supply one
either: `rxjs@7.8.2` depends only on `tslib`, and its own
`internal/symbol/observable` falls back to `'@@observable'` while pointing at
the separate [`symbol-observable`](https://www.npmjs.com/package/symbol-observable)
package for anyone who wants the symbol.

`RxObservable` therefore declares `["@@observable"]()` unconditionally and
aliases **the same function** onto `Symbol.observable` when the host defines
one. Measured in bare Node: `Symbol.observable` is `undefined`,
`o["@@observable"]()` returns the observable, and the prototype's own property
names are `constructor`, `subscribe`, `pipe`, `@@observable`.

> ⚠ The alias is resolved when `@real-router/rx` is evaluated **and topped up on
> every `RxObservable` construction**: a polyfill imported after this package
> reaches the prototype at the next construction, retroactively for instances
> that already exist.

> ⚠ One window stays open — an instance constructed *before* the polyfill and
> handed to a consumer without any further construction still lacks the symbol.
> RxJS then falls through to the async-iterable protocol, which `RxObservable`
> also implements, and which delivers the latest value rather than every value.
> Constructing anything afterwards repairs it.

> On a host without a `Symbol.observable` polyfill, `o[Symbol.observable]()`
> finds nothing: use `from(observable(router))`, or the `"@@observable"` key
> directly. On a polyfilled host `o[Symbol.observable]()` answers, but the
> published type does not declare it, so TypeScript needs a cast.

**Signature:**

```typescript
declare function observable(router: Router): RxObservable<SubscribeState>;
```

**Parameters:**

| Parameter | Type     | Description     |
| --------- | -------- | --------------- |
| `router`  | `Router` | Router instance |

**Returns:** `RxObservable<SubscribeState>`

**Example:**

```typescript
import { from } from "rxjs";
import { observable } from "@real-router/rx";

from(observable(router)).subscribe(({ route }) => {
  console.log("Route:", route.name);
});
```

> **Divergence from TC39 / RxJS — `error` is non-terminal.** In the TC39 proposal and RxJS, `error` is a terminal event that completes the stream and triggers cleanup. In `@real-router/rx` the subscription stays open after `error()`: values keep flowing, multiple errors are each forwarded, and `closed` stays `false`. Only `complete()` and `unsubscribe()` are terminal. This is intentional — `state$`/`events$` are infinite router streams, so one throwing subscriber must not permanently kill the stream for everyone.
>
> ⚠ An RxJS chain over the same stream disagrees: `from(observable(router))` **does** end on `error`, because that is RxJS's own `Subscriber` contract and not something this library can change. The stream behind it keeps going, so an ended chain is no evidence that it stopped — resubscribe, or use RxJS `catchError` / `retry`, to keep receiving.

---

### `RxObservable<T>` (class)

The observable primitive returned by `state$`, `events$`, and `observable`. Construct one directly for custom sources (as in the `takeUntil` example).

**Constructor:**

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
new RxObservable<T>(subscribe: (observer: Observer<T>) => void | (() => void));
```

The `subscribe` function receives an `Observer` and may return a teardown function, run once when the subscription terminates (`unsubscribe()` or `complete()`).

**`subscribe(observerOrNext, options?)` → `Subscription`**

Accepts an `Observer` object **or** a bare `next` callback:

```typescript
const sub = state$(router).subscribe({
  next: ({ route }) => console.log(route.name),
  error: (err) => console.error(err),
  complete: () => console.log("done"),
});

// Shorthand — bare next callback:
state$(router).subscribe(({ route }) => console.log(route.name));

sub.unsubscribe(); // stop receiving; afterwards sub.closed === true
```

**Subscribe options (`ObservableOptions`):**

| Option   | Type          | Description                                                                                                                             |
| -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `signal` | `AbortSignal` | Auto-unsubscribe when the signal aborts. An already-aborted signal returns a closed subscription immediately and never runs the source. |
| `replay` | `boolean`     | `state$` only — replay the current state on subscribe (default `true`).                                                                |

**Error handling & terminal semantics** (apply to every subscription, not only `observable()`):

- An error thrown inside a `next` handler is caught and forwarded to the `error` handler; errors thrown inside `error`/`complete` handlers are swallowed.
- If the stream emits `error()` but the observer has **no** `error` handler, the error is logged via `console.error` — never re-thrown to a global handler.
- **`error` is non-terminal** (deliberate divergence from TC39/RxJS — see `observable` above): the subscription stays open, values keep flowing, multiple errors are each forwarded, and `closed` stays `false`. Only `complete()` and `unsubscribe()` are terminal; either runs the teardown **exactly once** (calling `unsubscribe()` after `complete()` is a no-op).

`RxObservable` also implements `pipe(...operators)` (see [Pipe Composition](#pipe-composition)), the TC39 interop member `["@@observable"]()` (see [`observable(router)`](#observablerouter)) and `[Symbol.asyncIterator]()` (see [Async Iteration](#async-iteration)).

---

### Types

All exported from `@real-router/rx`:

| Type                  | Shape                                                                            |
| --------------------- | -------------------------------------------------------------------------------- |
| `Observer<T>`         | `{ next?: (v: T) => void; error?: (e: unknown) => void; complete?: () => void }` |
| `Subscription`        | `{ unsubscribe(): void; readonly closed: boolean }`                              |
| `ObservableOptions`   | `{ signal?: AbortSignal; replay?: boolean }`                                     |
| `SubscribeFn<T>`      | `(observer: Observer<T>) => void \| (() => void)`                                |
| `Operator<T, R>`      | `(source: RxObservable<T>) => RxObservable<R>`                                   |
| `UnaryFunction<T, R>` | `(source: T) => R`                                                               |
| `SubscribeState`      | `{ route: State; previousRoute?: State }` (re-exported from core)                |
| `RouterEvent`         | Discriminated union of all router events (see `events$` above)                   |

---

## Operators

### `map<T, R>(project: (value: T) => R)`

Transforms emitted values using a projection function.

**Signature:**

```typescript
declare function map<T, R>(project: (value: T) => R): Operator<T, R>;
```

**Example:**

```typescript
import { state$, map } from "@real-router/rx";

state$(router)
  .pipe(map(({ route }) => route.name))
  .subscribe((name) => console.log("Route name:", name));
```

---

### `filter<T>(predicate: (value: T) => boolean)`

Filters values based on a predicate function.

**Signature:**

```typescript
declare function filter<T>(predicate: (value: T) => boolean): Operator<T, T>;
```

**Example:**

```typescript
import { state$, filter } from "@real-router/rx";

state$(router)
  .pipe(filter(({ route }) => route.name !== "home"))
  .subscribe((state) => console.log("Non-home route:", state.route.name));
```

---

### `debounceTime<T>(duration: number)`

Delays emissions by the specified duration (milliseconds), emitting only the last value. Throws `RangeError` synchronously if `duration` is negative, `NaN`, or not finite.

**Signature:**

```typescript
declare function debounceTime<T>(duration: number): Operator<T, T>;
```

**Example:**

```typescript
import { state$, debounceTime } from "@real-router/rx";

state$(router)
  .pipe(debounceTime(300))
  .subscribe((state) => console.log("Debounced:", state.route.name));
```

---

### `distinctUntilChanged<T>(comparator?: (prev: T, curr: T) => boolean)`

Filters consecutive duplicate values. Optional custom comparator.

**Signature:**

```typescript
declare function distinctUntilChanged<T>(
  comparator?: (prev: T, curr: T) => boolean,
): Operator<T, T>;
```

**Example:**

```typescript
import { state$, map, distinctUntilChanged } from "@real-router/rx";

state$(router)
  .pipe(
    map(({ route }) => route.params.userId),
    distinctUntilChanged(),
  )
  .subscribe((userId) => console.log("User ID changed:", userId));
```

---

### `takeUntil<T>(notifier: RxObservable<any>)`

Completes the stream when the notifier emits.

**Signature:**

```typescript
declare function takeUntil<T>(notifier: RxObservable<any>): Operator<T, T>;
```

**Example:**

```typescript
import { state$, takeUntil, RxObservable } from "@real-router/rx";

const stop$ = new RxObservable<void>((observer) => {
  setTimeout(() => observer.next?.(), 5000); // `next` is optional on an Observer
});

state$(router)
  .pipe(takeUntil(stop$))
  .subscribe((state) => console.log("Route:", state.route.name));
// Automatically unsubscribes after 5 seconds
```

---

## Pipe Composition

The `pipe()` method composes multiple operators into a transformation pipeline.

**Example:**

```typescript
import { state$, map, filter, distinctUntilChanged } from "@real-router/rx";

state$(router)
  .pipe(
    map(({ route }) => route.params.userId),
    filter((id) => id !== undefined),
    distinctUntilChanged(),
  )
  .subscribe((userId) => fetchUser(userId));
```

---

## Async Iteration

Observables support `for await...of` via `Symbol.asyncIterator`.

**Example:**

```typescript
import { state$ } from "@real-router/rx";

for await (const { route } of state$(router)) {
  console.log("Current route:", route.name);
  if (route.name === "logout") break;
}
```

**Note:** Uses latest-value semantics — rapid emissions may skip intermediate values. The final value emitted right before completion is still delivered, and an error (including one thrown synchronously on subscribe) is propagated to the `for await` loop.

---

## Usage Examples

[rx](../tree/master/examples/web/react/rx) (React) runs these patterns in one app: `events$` drives the bar of a pending navigation, the notice of a refused one and a log of the router's events; `state$` with `map` and `distinctUntilChanged` writes the tab's title; a search input wraps its own events in an `RxObservable` and navigates through `debounceTime`; and `from(observable(router))` loads the page's data with RxJS `switchMap`, which aborts the request of a page the user has left. Each of the router's streams ends with `takeUntil` when the router stops.

### Event Filtering

```typescript
import { events$, filter } from "@real-router/rx";

// Track navigation errors
events$(router)
  .pipe(filter((e) => e.type === "TRANSITION_ERROR"))
  .subscribe(({ error }) => {
    errorTracker.capture(error);
  });

// Track successful navigations
events$(router)
  .pipe(filter((e) => e.type === "TRANSITION_SUCCESS"))
  .subscribe(({ toState, fromState }) => {
    analytics.track("navigation", {
      from: fromState?.name,
      to: toState.name,
    });
  });
```

### RxJS Interop

```typescript
import { from } from "rxjs";
import { debounceTime, distinctUntilChanged } from "rxjs/operators";
import { observable } from "@real-router/rx";

from(observable(router))
  .pipe(
    debounceTime(100),
    distinctUntilChanged((a, b) => a.route.name === b.route.name),
  )
  .subscribe(({ route }) => {
    console.log("Route:", route.name);
  });
```
## Migration Guide

### The TC39 interop member moved off `Symbol.observable`

`RxObservable` used to declare its interop method as a computed
`[Symbol.observable]()` member. `Symbol.observable` is not a well-known symbol,
so on a host without a polyfill that key evaluated to `undefined` and the method
was installed under the **string** `"undefined"`. It now declares
`["@@observable"]()` once and aliases the same function onto the host's
`Symbol.observable` when there is one.

`from(observable(router))` needs no change. Three things do:

| Before | Now |
| --- | --- |
| `obs[Symbol.observable]()` on a host **without** a polyfill | `obs["@@observable"]()`, or just `from(observable(router))` |
| `obs[Symbol.observable]()` on a host **with** a polyfill | still answers at runtime; the published type no longer declares it, so TypeScript needs a cast |
| `Symbol.observable` typed globally because this package was in the program | declare it yourself, or take it from `rxjs` — `rxjs@7.8.2` ships the same ambient `SymbolConstructor` declaration in `internal/types.ts` |

---

## See Also

- [subscribe](./subscribe) — Core router subscription
- [addEventListener](./addEventListener) — Event-based API
- [@real-router/core](./createRouter) — Core router
