# router.navigate

## 1. Overview

- **What it does**: Performs programmatic navigation to the specified route, triggering the full transition lifecycle (guards, events).
- **When to use**: For programmatic navigation between pages/states in response to user actions or application logic.

## 2. Signature

Two equal-standing forms — positional, and a descriptor object:

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.navigate(
  name: string,
  params?: Params,          // path channel  — /user/:id
  search?: SearchParams,    // query channel — /list?page
  opts?: NavigationOptions,
): Promise<State>;

router.navigate(
  target: { name: string; params?: Params; search?: SearchParams },
  opts?: NavigationOptions,
): Promise<State>;
```

> **An own `__proto__` key is DROPPED, not refused.** The router copies your bag
> into one of its own before committing, and that copy skips this one name
> deliberately. Every OTHER key is stored as ordinary data whatever it is called
> — `constructor`, `toString` and the rest of `Object.prototype`'s members
> included. So `state.params` and `state.search` never carry that name among
> their own keys.
>
> ⚠ **It is dropped because of what the NEXT hop does with the bag, not because
> the router cannot store it.** The router's own copy would keep the name
> happily. What it cannot make safe is your merge: `__proto__` is the only
> ACCESSOR on `Object.prototype`, so the moment anyone folds the bag into
> another object — `Object.assign(…)`, a `for…in` copy, `dst[key] = value` — an
> OBJECT value replaces that target's PROTOTYPE instead of becoming an entry,
> silently and with no error. `state.params` / `state.search` are the
> most-merged objects the router hands out, so the name is withheld from them. A
> route's own custom fields and a plugin's `state.context` namespace KEEP it,
> for the mirror reason: nobody merges those.
>
> ⚠ Keeping the name would not carry it further: `Object.assign` drops the key
> even for a harmless string value, so a `?__proto__=1` that survived the
> router's copy would be lost at the next merge anyway.
>
> ⚠ One level deep, deliberately. The copy is per key, so an object-valued entry
> is carried by REFERENCE: a bag nested inside your bag stays yours, unfrozen
> and with the keys you gave it, and `Object.assign({}, …)` or `JSON.stringify`
> still reach it there. Sanitise what you nest, or keep the channels flat.
>
> It is dropped rather than rejected because bags routinely arrive from outside
> your code — `JSON.parse` of a server response, `history.state`, a query string
> you parsed yourself — and a router that threw on them would break links and the
> Back button. Rename the field if you need to carry that name as data.
>
> ⚠ The guarantee covers an ORDINARY bag: plain data that does not change while
> the router reads it. Nothing is promised about a bag backed by accessors that
> rewrite it mid-read — that one is yours to control.

⚠ **The third positional slot is `search`, not options.** `navigate("user", { id }, { replace: true })` does not replace anything — it puts `replace=true` into the query string and navigates to `/user/1?replace=true`. Options go in the fourth slot, or in the second one when you pass a descriptor.

### Usage Examples

```typescript
import { RouterError } from "@real-router/core";

// Basic navigation (fire-and-forget)
router.navigate("users");

// Navigation with parameters
router.navigate("users.view", { id: 123 });

// Navigation with result handling
const state = await router.navigate("profile");
console.log("Navigated to:", state.name);

// Navigation with error handling
try {
  const state = await router.navigate("profile");
  console.log("Navigated to:", state.name);
} catch (err) {
  console.error("Navigation failed:", err instanceof RouterError ? err.code : err);
}

// Navigation with query params — the third slot
router.navigate("list", {}, { page: "2", sort: "name" }); // "/list?page=2&sort=name"

// Navigation with options — the fourth slot
const arrived = await router.navigate("orders.view", { id: 42 }, undefined, {
  replace: true,
  reload: true,
});
console.log("Arrived at:", arrived.path);

// The same call as a descriptor — options move to the second slot
await router.navigate(
  { name: "orders.view", params: { id: 42 } },
  { replace: true, reload: true },
);

// Concurrent navigation cancels previous
router.navigate("slow-route", { id: 1 });
router.navigate("fast-route"); // Previous promise rejects with CANCELLED

// Cancel via AbortController
const controller = new AbortController();
router.navigate("route", {}, undefined, { signal: controller.signal });
controller.abort(); // Promise rejects with CANCELLED — while the navigation is in flight (e.g. awaiting an async guard); one with nothing to wait for has already committed

// Timeout via AbortSignal.timeout()
await router.navigate("slow-route", {}, undefined, {
  signal: AbortSignal.timeout(5000),
});
```

## 3. Parameters

### Call Forms (polymorphic method)

| Form                                   | Description                             |
| -------------------------------------- | --------------------------------------- |
| `navigate(name)`                       | Simple navigation without parameters    |
| `navigate(name, params)`               | Navigation with path parameters         |
| `navigate(name, params, search)`       | Adds query parameters                   |
| `navigate(name, params, search, opts)` | Full positional form — options last     |
| `navigate(target)`                     | Descriptor `{ name, params?, search? }` |
| `navigate(target, opts)`               | Descriptor with options                 |

Pass `undefined` in the `search` slot when a positional call needs options but no query params.

### Argument Descriptions

#### `name: string` (required)

- **Purpose**: Target route name (dot notation for nested routes)
- **Allowed values**: String matching a registered route
- **Examples**: `"users"`, `"orders.view"`, `"settings.profile"`
- **Error behavior**:
  - `""` (empty string) -> `ROUTE_NOT_FOUND` via Promise rejection, with or without the validation plugin
  - `null`/`undefined`/number -> **bare core rejects with `ROUTE_NOT_FOUND`** (a non-string name simply matches nothing); **with `@real-router/validation-plugin`** it throws a `TypeError` synchronously, naming the type: `[router.navigate] Invalid route name: expected string, got null`
  - Non-existent route -> `ROUTE_NOT_FOUND` via Promise rejection + `TRANSITION_ERROR` event

#### `params?: Params` (optional)

- **Purpose**: Route parameters (substituted in URL)
- **Allowed values**: Object with string keys whose values are [state values](State#params): a JSON primitive, a `Date`, a plain object, an array of those, or `undefined`
- **Default value**: `{}`
- **On a route with a codec**: values in the form its `decodeParams` returns — `navigate` does not run the decoder ([Custom Parameter Serialization](recipes#custom-parameter-serialization))
- **Error behavior**:
  - `null`/`undefined` -> interpreted as `{}`
  - `NaN`, `Infinity`, `-Infinity` values in params -> **only with `@real-router/validation-plugin`**: throws a `TypeError` synchronously that names the key — `[router.navigate] param "id" is NaN — use a string, a boolean, a finite number, null, a Date, or an array or plain object of those.` **Bare core is tolerant** — it stringifies the value into the path (e.g. `/items/NaN`) and keeps the raw value in `state.params`, so the navigation resolves.

**`undefined` values in params are stripped.** `router.navigate("x", { a: 1, b: undefined })` produces the same URL and `state.params` as `router.navigate("x", { a: 1 })` — the `b` key is absent from both. This contract is guaranteed by `@real-router/core` itself (not by the query-string engine), so it also holds when plugins inject `undefined` via `forwardState` interceptors.

What every other value becomes in the URL and in the state: [Params Contract](#params-contract).

#### `search?: SearchParams` (optional)

- **Purpose**: Query parameters — the channel printed after `?`. A route declares them with `?name` in its path (`/list?page`).
- **Default value**: none (no query string)
- **Channel discipline**: a key the route declares as a query param must be passed here, **not** in `params`. Doing otherwise throws a `TypeError` synchronously — in bare core, before any transition starts — naming the route, the key and the remedy: ``[router.navigate] Route "list" declares `page` as a query param, but it was given in the `params` argument — the path channel. Pass it in `search` instead``

#### `opts?: NavigationOptions` (optional)

- **Purpose**: Transition control options — **fourth** positional slot, or second after a descriptor
- **Default value**: `{}`
- **Error behavior**: **only with `@real-router/validation-plugin`** — an invalid type throws `[router.navigate] Invalid options: string. Expected NavigationOptions object.` synchronously, and so does an invalid field type (e.g. `replace: "true"`). **Bare core does not inspect the object**: a malformed `opts` is ignored and the navigation resolves.

### Options (NavigationOptions)

| Option            | Type          | Default     | Description                                                                         |
| ----------------- | ------------- | ----------- | ----------------------------------------------------------------------------------- |
| `replace`         | `boolean`     | `false`     | Replace current history entry instead of adding new one                             |
| `reload`          | `boolean`     | `false`     | Reload route even if states are equal (triggers lifecycle)                          |
| `force`           | `boolean`     | `false`     | Force transition, ignoring state equality check                                     |
| `forceDeactivate` | `boolean`     | `false`     | Skip `canDeactivate` guards (data loss risk!)                                       |
| `redirected`      | `boolean`     | `undefined` | Marks the navigation as a redirect. You set it — core never does, not even on a `forwardTo` or guard redirect |
| `signal`          | `AbortSignal` | `undefined` | Abort signal for external cancellation (see [NavigationOptions](NavigationOptions)) |

### Params Contract

Path params go in `params` and land in `state.params`; query params go in
`search` and land in `state.search`. A key the route declares as a query param,
handed in `params`, is not printed by `buildPath` and makes `navigate` throw
(see [`search`](#search-searchparams-optional)). `buildPath` prints every value
the way `navigate` does:

| Value | Path param (`:id`) | Query param (`?q`) | Stored (`state.params` · `state.search`) |
| ----- | ------------------ | ------------------ | ---------------------------------------- |
| `undefined` | Error: `[router.buildPath] Missing required param 'id'` | **Stripped** — no key in the URL | Key absent (`"q" in state.search` is `false`) |
| `null` | The same error | `?q` (key-only, `nullFormat: "default"`); no key under `nullFormat: "hidden"` | `null` — under `hidden`, a reload of that URL takes the route's `defaultSearch` for the key, or none |
| `""` (empty string) | Error: `[router.buildPath] Missing required param 'id' (empty string)` | `?q=` (explicit empty value, distinct from `null`) | `""` |
| `string` | Encoded per `urlParamsEncoding` | `?q=value` (URI-encoded) | Unchanged |
| `number` | `/users/42` | `?q=42` | `42` — a reload reads a query value back as a number under `numberFormat: "auto"`, and a path slot as the string `"42"` |
| `boolean` | `/users/true` | `?q=true` / `?q=false` (`booleanFormat: "auto"`) | `true` / `false` |
| `0`, `false` | Printed, as any number or boolean | Printed, not stripped | Preserved |
| `Date`, plain object | Its JSON text, quotes included | Its `String()` (`[object Object]` for an object); inside an array, a `TypeError` | The value itself — a reload of that URL reads back a string, so such a value needs a [route codec](recipes#custom-parameter-serialization) |
| array | Its JSON text | As `arrayFormat` prints it (`?q=a&q=b` by default); `[]` prints no key in every format | The array — after `[]`, a reload of that URL takes the route's `defaultSearch` for the key, or none |

**`undefined` is stripped at the core boundary**, after the
[`forwardState`](./forwardState) interceptors run, so an `undefined` a plugin
adds there is scrubbed from the URL and the state as well.

How a query string reads back — `?flag` against `?flag=`, booleans, numbers and
arrays — and the four format options are in
[RouterOptions → queryParams](./RouterOptions#queryparams). For schema-driven
parsing, see [search-schema-plugin](./search-schema-plugin).

## 4. Return Value

- **Type**: `Promise<State>`
- **Successful result**: Resolves with `State` — the new router state after navigation
- **Unsuccessful result**: Rejects with a `RouterError` when the router refuses or cancels the navigation, and with the error itself when a guard or another callback throws. A thrown value that is not an `Error`, or that the router cannot read, is the `cause` of the `Error` it rejects with
- **Special cases**:
  - For `NOT_STARTED`, `ROUTE_NOT_FOUND`, `SAME_STATES` — Promise rejects, no events emitted for `NOT_STARTED`
  - The `NOT_STARTED` and `SAME_STATES` rejections are pre-allocated and shared process-wide (a performance optimization): under the platform `Promise` every router returns the same frozen promise with the same error, and a property set on that promise throws a `TypeError` in strict mode. Where the application replaced the global `Promise`, each call returns a new promise of that class, rejecting with the same error. The fields the router wrote on the error refuse a write: `err.code = …` throws a `TypeError` in strict mode. A field you add to the error (`err.retried = true`) lands on the one instance every later caller receives, so annotate a copy. The error's `stack` points at the allocation site, not the call site, unless a tool rewrites it
  - For cancellation — starting a new navigation cancels the previous one; `stop()`, `dispose()`, or aborting an external `AbortSignal` also cancel in-flight transitions. The Promise rejects with `CANCELLED`

## 5. Side Effects

- **State change**: on a successful transition the router's committed state becomes the new one, so `router.getState()` returns it and `getPreviousState()` returns the one departed from. There is no public setter — the commit belongs to the router
- **Event triggers** (in order):
  1. `TRANSITION_START` — before executing guards
  2. `TRANSITION_SUCCESS` — after successful transition
  3. `TRANSITION_ERROR` — on error (guard block, etc.). A failure before the transition starts — route not found, `SAME_STATES`, a missing path param, a `forwardTo` or `encodeParams` callback that throws — emits it with no `TRANSITION_START` before it
  4. `TRANSITION_CANCEL` — on transition cancellation
- **Browser impact**: When using browser plugin — URL and history changes

## 6. Possible Errors

| Condition                                                                    | Error Code             | Behavior                                                                                                       | How to Handle                                                                                                                                                            |
| ---------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Router not started                                                           | `NOT_STARTED`          | Promise rejects with error, no events                                                                          | Check `router.isActive()`                                                                                                                                                |
| Called from a plugin's `onStart` or a `$start` listener                      | `REENTRANT_NAVIGATION` | **Throws synchronously**, no events                                                                            | Defer with `queueMicrotask` / `await`, or navigate after `start()` resolves. The `$start` emit is a counted dispatch, so this is the same ban a transition listener gets |
| Called from a **start interceptor**, before `next()`                         | `NOT_STARTED`          | Promise rejects, no events                                                                                     | The message names the boot window. ⚠ `isActive()` is already `true` here — the router is starting, it just has nothing committed yet                                     |
| Route not found                                                              | `ROUTE_NOT_FOUND`      | Promise rejects + `TRANSITION_ERROR` event                                                                     | Check route name                                                                                                                                                         |
| Target route has a dynamic `forwardTo` that cannot resolve                   | none — a native `Error`/`TypeError` | **Promise rejects** + `TRANSITION_ERROR` event with no `toState`, before the transition is announced            | The forward-resolution refusals of [forwardState](./forwardState). They carry no `code`, so `error.code` matching does not catch them                                                   |
| Target resolves to the current `state.path`                                  | `SAME_STATES`          | Promise rejects + `TRANSITION_ERROR` event                                                                     | Use `reload: true` or `force: true`                                                                                                                                      |
| Guard `canActivate` answered anything but `true`                             | `CANNOT_ACTIVATE`      | Promise rejects + `TRANSITION_ERROR` event                                                                     | Check guard logic                                                                                                                                                        |
| Guard `canDeactivate` answered anything but `true`                           | `CANNOT_DEACTIVATE`    | Promise rejects + `TRANSITION_ERROR` event                                                                     | Use `forceDeactivate: true`                                                                                                                                              |
| A guard throws or rejects                                                    | none — the guard's own error | **Promise rejects** with that error, unchanged + `TRANSITION_ERROR` event; the router logs it. A `RouterError` keeps its code, and one coded `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` is not logged | Fix the guard; to refuse, answer `false` or throw such a `RouterError` — see [When a guard throws](./guards#when-a-guard-throws) |
| Transition cancelled                                                         | `CANCELLED`            | Promise rejects + `TRANSITION_CANCEL` event                                                                    | Expected with concurrent navigation, `signal.abort()`, `stop()`, or `dispose()`                                                                                          |
| Reentrant `navigate()` from a transition listener                            | `REENTRANT_NAVIGATION` | **Throws synchronously** at the call site (isolated by listener-error handling when thrown inside a listener)  | Defer with `queueMicrotask` / `await`, or move the navigation to the call site (see [Behavior](#reentrant-navigation-from-a-transition-listener-banned))                 |
| Reentrant `navigate()` from an `abort` listener of a navigation's `signal`, while the router aborts it | `REENTRANT_NAVIGATION` | **Throws synchronously** inside the listener; the platform reports it as an uncaught exception (in Node it ends the process) | Defer with `queueMicrotask` (see [Behavior](#reentrant-navigation-from-a-transition-listener-banned)) |
| Reentrant `navigate()` from an interceptor / codec / `defaultRoute` callback | `REENTRANT_NAVIGATION` | **Throws synchronously** at the call site                                                                      | Defer with `queueMicrotask` (see [Behavior](#reentrant-navigation-while-a-navigation-is-being-prepared-banned)) — guards and `matchPath()` are unaffected                |
| Reentrant `navigate()` from the logger's `callback` | `REENTRANT_NAVIGATION` | **Throws synchronously** inside the callback; the logger reports it as `[router] Error in callback:` | Defer with `queueMicrotask` |
| Reentrant `navigate()` from a `canDeactivate` guard [`navigateToNotFound()`](./navigateToNotFound) consults | `REENTRANT_NAVIGATION` | **Throws synchronously** inside the guard; a throw the guard lets escape refuses the 404 | Return `false` to stay, or defer with `queueMicrotask` |
| A field of your descriptor or bag throws when the router reads it — a getter, a `Proxy` trap | none — your own error | **Promise rejects** with that error, unchanged + `TRANSITION_ERROR` event with no `toState`. With `@real-router/validation-plugin` installed, a read its entry check makes first — an `opts` getter, say, or the prototype of a `params` `Proxy` — is refused synchronously instead: a `TypeError` with your error as its `cause` | Fix the accessor |
| Query key passed in the `params` bag                                         | —                      | **Throws a `TypeError` synchronously**, always — before any transition exists                                  | Move the key to the `search` slot; the message names the route and the key                                                                                               |
| Invalid `name` (null/undefined/number)                                       | `ROUTE_NOT_FOUND`      | Promise rejects; **with `@real-router/validation-plugin`** a `TypeError` naming the type, thrown synchronously | Validate input data                                                                                                                                                      |
| Invalid `opts` (not object)                                                  | —                      | **Only with `@real-router/validation-plugin`**: throws a `TypeError` synchronously. Bare core ignores the object | Add the validation plugin                                                                                                                                                |
| Invalid params (NaN/Infinity)                                                | —                      | **Throws a `TypeError` synchronously — only with `@real-router/validation-plugin`** (bare core builds the path, keeps the raw value) | Add the validation plugin; use finite numbers                                                                                                                            |

For declarative error handling without `try/catch`, see [RouterErrorBoundary](./RouterErrorBoundary).

## 7. Related Methods

| Method                                         | When to use                                             |
| ---------------------------------------------- | ------------------------------------------------------- |
| `router.navigateToDefault()`                   | Navigate to default route (from router settings)        |
| `router.navigateToNotFound()`                  | Set not-found state synchronously (e.g., after API 404) |
| `getLifecycleApi(router).addActivateGuard()`   | Register guard for route entry                          |
| `getLifecycleApi(router).addDeactivateGuard()` | Register guard for route exit                           |
| `router.stop()`                                | Stop router (cancels in-flight navigation)              |
| `router.dispose()`                             | Permanently terminate router                            |

## 8. Behavior

### Main Scenarios

- Successful navigation updates `router.getState()` and the returned Promise resolves with `state`
- Navigation with parameters substitutes them in URL path: `navigate("users.view", { id: 123 })` -> `/users/view/123`
- Navigation to nested routes invokes guards of all segments in chain
- With `reload: true` or `force: true` — transition executes even to current state
- Route default params are extended with passed parameters

### Edge Cases

- **Navigating from UNKNOWN_ROUTE**: When the current state is `UNKNOWN_ROUTE` (set by `navigateToNotFound()`), `navigate()` automatically forces `replace: true` even if not explicitly passed. This prevents the browser history from accumulating not-found entries that the user would cycle through with the back button.
- **Parallel navigations**: When starting new navigation during async transition — previous transition is cancelled (`CANCELLED`) and previous navigation's internal `AbortController` is aborted
- **Calling `router.stop()` during guard**: Transition is cancelled with `CANCELLED` and internal `AbortController` is aborted
- **Pre-aborted signal**: If `opts.signal` is already aborted, navigation rejects immediately without starting a transition
- **AbortError in guards**: a navigation the router has cancelled ends with `CANCELLED` whatever its guard throws or rejects with — a `fetch()` aborted by the guard's `signal` included. On a navigation still running, an `AbortError` — one from a controller of the guard's own, say — fails it like any other error a guard throws: the promise rejects with that `AbortError`. Another navigation's end, as a guard that awaited that navigation receives it, fails this one with `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE`. To cancel quietly, a guard throws `new RouterError(errorCodes.TRANSITION_CANCELLED)`
- **Promise in guard resolves after cancellation**: Ignored (Promise not resolved/rejected again)
- **Non-cooperative / never-settling guard**: an async guard whose Promise _never settles_ (and ignores its `signal`) does not wedge `navigate()` forever. The guard await is raced against the navigation's abort, so a superseding `navigate()`, `stop()`, `dispose()`, or an external `opts.signal` abort still reject the parked navigation with `CANCELLED` instead of hanging. Cooperative guards should still observe their `signal` (3rd argument) to abort their own work (e.g. `fetch(url, { signal })`)
- **External `opts.signal` abort recovers the FSM**: aborting a supplied `opts.signal` cancels the in-flight navigation through the _same_ path as `stop()` / `dispose()` / supersede — the FSM is the single owner of cancellation (FSM `CANCEL`), so the router settles back to a usable `READY` state. After the abort `router.isActive()` stays `true`, `router.isLeaveApproved()` is `false`, and route mutations (`getRoutesApi(router).replace()` / `clear()`) are not silently blocked
- **Dot notation edge cases** (`.users`, `users.`, `users..view`) — `ROUTE_NOT_FOUND`
- **Case-sensitive**: Routes are case-sensitive (`Users` != `users`)

### Reentrant navigation from a transition listener (banned)

Calling `navigate()` (or `navigateToDefault()` / `navigateToState()` / `navigateToNotFound()`) **synchronously from inside a transition-event listener** — a `subscribe` callback, a `subscribeLeave` listener, or a plugin `onTransition*` hook — _while a transition is being dispatched_ throws `RouterError(REENTRANT_NAVIGATION)`. Thrown inside a listener, it is surfaced by the router's listener-error isolation (visible, non-fatal); it does not corrupt the in-flight transition or crash the dispatch.

**Deferred navigation is allowed** — it runs after the current transition settles (FSM back in `READY`):

```ts
router.subscribe(({ route }) => {
  // ❌ throws REENTRANT_NAVIGATION — synchronous reentry during dispatch
  // router.navigate("orders");

  // ✅ defer past the dispatch
  queueMicrotask(() => void router.navigate("orders").catch(() => {}));
});

// ✅ or sequence at the call site (no reentry)
await router.navigate("users");
await router.navigate("orders");
```

An `async` listener that `await`s before navigating is likewise fine — the `await` yields past the dispatch.

**An `abort` listener counts as a listener here.** When the router aborts the `signal` it handed a guard or a `subscribeLeave` listener — the navigation is cancelled (a newer navigation, `navigateToNotFound()`, `stop()`, `dispose()`, an aborted `opts.signal`, a guard or `subscribeLeave` listener that cancels it quietly) or fails synchronously (a guard that refuses or throws, a leave listener that throws, a commit that fails) — the `abort` listeners run inside that cancel or failure, and the same four methods throw there. The router does not isolate that throw: the platform reports it as an uncaught exception, which in Node ends the process — defer exactly as above. The abort that follows an **asynchronous** guard's refusal runs after `TRANSITION_ERROR`, and a navigation from there is allowed.

A `start()` that would restart a stopped router is refused in the same windows — see [start](./start#6-possible-errors).

### Reentrant navigation while a navigation is being prepared (banned)

The same four methods also throw `REENTRANT_NAVIGATION` when called from the code that runs **before** a transition is announced:

- a `forwardState` interceptor,
- a route's `encodeParams`,
- a route's dynamic `forwardTo` callback,
- a `defaultRoute` / `defaultParams` / `defaultSearch` callback (resolved by `navigateToDefault()`).

**Not** a route's `decodeParams`: it serves the URL→state direction and runs from `matchPath`, which prepares no navigation, so a `navigate()` from a decoder is an ordinary navigation.

These all run while the router is still working out where it is going: a navigation started from them would commit underneath the outer one, and the outer transition would report departing from wherever the nested navigation had stopped. Defer, exactly as above:

```ts
getPluginApi(router).addInterceptor(
  "forwardState",
  (next, name, params, search) => {
    // ❌ throws REENTRANT_NAVIGATION — a navigation is already being prepared
    // if (needsLogin(name)) router.navigate("login");

    // ✅ defer past the preparing call
    if (needsLogin(name))
      queueMicrotask(() => void router.navigate("login").catch(() => {}));

    return next(name, params, search); // pass every argument through — a
    // two-argument `next` would drop the query channel
  },
);
```

**Guards are not affected.** A guard runs _after_ the transition is announced, so the classic guard-redirect keeps working — it is an ordinary supersede, not a reentry:

```ts
lifecycle.addActivateGuard("admin", (router) => () => {
  router.navigate("login"); // ✅ allowed — supersedes the current navigation
  return false;
});
```

`matchPath()` is not affected either: it runs the same `forwardState` interceptors, but it only answers a question — no navigation is being prepared.

### Guarantees

- Promise resolves or rejects exactly once (either with state or error)
- `TRANSITION_START` precedes every other event of the transition it starts; a navigation that fails before it starts (`ROUTE_NOT_FOUND`, `SAME_STATES`, a `forwardTo` callback that throws) emits only `TRANSITION_ERROR`
- After `TRANSITION_SUCCESS` — `router.getState()` contains new state
- Guards are replaced, not accumulated when re-registering on same route
- State objects are frozen (immutable)
- Fire-and-forget is safe: a promise nobody awaits never reaches the platform as an unhandled rejection. A refusal the router expects — `SAME_STATES`, `CANCELLED`, `NOT_STARTED`, `ROUTE_NOT_FOUND`, `CANNOT_ACTIVATE`, `CANNOT_DEACTIVATE` — is not logged; any other error, one a guard throws included, is logged once by the router's logger, `[router] Unexpected navigation error`, whether or not the caller catches it
