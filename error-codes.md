# Error Codes

## Overview

Real Router uses specific error codes to identify different types of navigation and lifecycle errors. All error codes are available via the `errorCodes` export from the `@real-router/core` package.

## Importing Error Codes

```typescript
import { errorCodes, RouterError } from "@real-router/core";

// Use error codes. An error a guard threw is no RouterError and has none
if (error instanceof RouterError && error.code === errorCodes.ROUTE_NOT_FOUND) {
  // Handle not found
}
```

## Error Codes Reference

### ROUTER_NOT_STARTED

| Key | Value |
| -------------------- | --------------- |
| `ROUTER_NOT_STARTED` | `"NOT_STARTED"` |

**Description**: Router hasn't been started yet.

**When thrown**: When `navigate()`, `navigateToDefault()`, `navigateToNotFound()`, or other navigation methods are called before `router.start()`.

**How to fix**: Call `router.start()` before attempting navigation.

```typescript
const router = createRouter(routes);

// ❌ This will throw NOT_STARTED
router.navigate("home");

// ✅ Start router first
await router.start("/home");
await router.navigate("users");
```

---

### ROUTER_ALREADY_STARTED

| Key | Value |
| ------------------------ | ------------------- |
| `ROUTER_ALREADY_STARTED` | `"ALREADY_STARTED"` |

**Description**: Router has already been started.

**When thrown**: When `router.start()` is called on a router that shows a page, while a navigation runs, or before the previous `start()` has begun its own. A router whose first page did not open runs and shows none: there `start()` begins anew.

**How to fix**: Navigate instead, or call `router.stop()` first. A `stop()` + `start()` from inside a router listener is refused with [`REENTRANT_NAVIGATION`](#reentrant_navigation) — restart from a microtask instead.

```typescript
// ❌ This will throw ALREADY_STARTED
router.start("/home");
router.start("/home");

// ✅ Navigate, or stop first
await router.navigate("home");
```

---

### ROUTE_NOT_FOUND

| Key | Value |
| ----------------- | ------------------- |
| `ROUTE_NOT_FOUND` | `"ROUTE_NOT_FOUND"` |

**Description**: The requested route doesn't exist.

**When thrown / emitted**:

- When navigating to a non-existent route name
- When matching a path that doesn't correspond to any route, one whose route's `decodeParams` throws [`noMatch()`](./noMatch) included, unless a catch-all route takes it
- When the route a navigation is heading for is removed during it — on the synchronous and the asynchronous guard walk alike, as `onTransitionError` reports it
- **Strict-mode entry points** (`allowNotFound: false`) — all three surface this code consistently for the navigations they take:
  - `router.start(path)` rejects its Promise
  - `browser-plugin` / `hash-plugin` popstate handlers navigate to the address as they [read it](./readPath), which emits `$$error`, and take the browser back to the entry the traversal started from; where they cannot measure the distance to it, they rewrite the entry with the last-known state
  - `navigation-plugin` navigate handler emits `$$error`, takes the browser back to the entry the navigation started from and rejects `event.intercept()` for a navigation that stays in the document. A navigation that would load a new document is left to the browser and raises nothing

**How to fix / observe**: Ensure the route exists. For a URL no route matches, `allowNotFound` commits `UNKNOWN_ROUTE` instead; a name no route has is refused under either value. Subscribe to `onTransitionError` for strict-mode entry-point failures.

⚠ **`allowNotFound` does not reach a dynamic `forwardTo` naming a route that does not exist.** That case is refused upstream of the not-found fallback with `[router] Route "{name}" does not exist` — a plain `Error` with **no `code`**, so it is not this code at all. Measured: identical with the option on and off.

```typescript
// ❌ Rejects with ROUTE_NOT_FOUND — no route by that name
router.navigate("nonexistent-route");

// ✅ Option 1: Use existing route
router.navigate("home");

// ✅ Option 2: For unmatched PATHS, keep allowNotFound (the default, true) —
// start() and URL changes land on @@router/UNKNOWN_ROUTE instead of rejecting.
// A navigation by an unknown NAME rejects either way.
const lenientRouter = createRouter(routes, { allowNotFound: true });
await lenientRouter.start("/no-such-page"); // state.name: "@@router/UNKNOWN_ROUTE"

// ✅ Option 3: Observe via onTransitionError in strict mode
router.usePlugin(() => ({
  onTransitionError(_toState, _fromState, err) {
    if (err instanceof RouterError && err.code === "ROUTE_NOT_FOUND") {
      // e.g., report to analytics, or redirect — deferred, because a navigation
      // started inside a router event throws REENTRANT_NAVIGATION
      queueMicrotask(() => {
        void router.navigateToDefault({ replace: true }).catch(() => {});
      });
    }
  },
}));
```

---

### WRONG_CHANNEL

| Key | Value |
| --------------- | ----------------- |
| `WRONG_CHANNEL` | `"WRONG_CHANNEL"` |

**Description**: A key the route declares as a **query** param (`?name`) was supplied in the **path** bag (`params`) instead of `search`. The two channels are separate and the router never moves a key between them, so this is reported rather than repaired.

**Two reactions, and which one you get depends on the door** — this is the part worth reading before writing a `catch`:

| Door | Reaction |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `navigate` / [makeState](./makeState) / `buildNavigationState` | **Throws a `TypeError` synchronously**, on your raw argument, before interceptors |
| [navigateToState](./navigateToState) | **Rejects** with `RouterError(WRONG_CHANNEL)` and emits `TRANSITION_ERROR` |

The split is deliberate. The first group catches an argument-shape defect at the API boundary, before any transition exists — the same class as the `subscribe` / `start` guards, and rejecting would let a `.catch()` written for navigation failures swallow a programming error. `navigateToState` is the one primitive that takes a ready-made `State`, and URL plugins call it from popstate handlers, where a new synchronous throw would change an existing method's failure shape rather than add a new failure. **So `error.code === errorCodes.WRONG_CHANNEL` only ever matches the `navigateToState` path**; the others surface as a `TypeError` whose message carries the same wording.

**How to fix**: pass the key in `search`, the channel the route declared it in.

```typescript
const router = createRouter([{ name: "search", path: "/search?tab" }]);

// ❌ TypeError — `tab` is declared with `?`, so it belongs to the query channel
// router.navigate("search", { tab: "recent" });

// ✅
router.navigate("search", {}, { tab: "recent" });
```

**Not** raised on the predicates. [isActiveRoute](./isActiveRoute) and [buildPath](./buildPath) do not scan for it — it is a per-render cost for a condition that is almost always absent. [canNavigateTo](./canNavigateTo) is not blind, though: it consults the same rule and returns `false` for the shape `navigate` would throw on, so a `<Link>` never promises a navigation that would throw on the click.

Two carve-outs: an `undefined` value is not a mis-channel (it is the removal marker), and a name that also occupies a path slot (`/items/:id?id`) stays path-owned — only an explicit `search` twin reaches the query channel.

See [navigate](./navigate) and [search-schema-plugin](./search-schema-plugin) for the channel model in full.

---

### SAME_STATES

| Key | Value |
| ------------- | --------------- |
| `SAME_STATES` | `"SAME_STATES"` |

**Description**: Attempting to navigate to the current path without the `reload` or `force` option.

**When thrown**: When the target resolves to the current `state.path`, query string included. A key that prints nowhere, such as a `params` key the route does not declare, makes no difference; a different query string is a different path.

**How to fix**: Use `reload: true` or `force: true` option if intentional.

```typescript
// At route "users" with params { id: "123" }

// ❌ This will throw SAME_STATES
router.navigate("users", { id: "123" });

// ✅ Use reload option
router.navigate("users", { id: "123" }, undefined, { reload: true });

// ✅ Or use force option
router.navigate("users", { id: "123" }, undefined, { force: true });
```

---

### CANNOT_DEACTIVATE

| Key | Value |
| ------------------- | --------------------- |
| `CANNOT_DEACTIVATE` | `"CANNOT_DEACTIVATE"` |

**Description**: A `canDeactivate` guard blocked the navigation.

**When thrown**: When a route's deactivation guard answers anything but `true` (e.g., unsaved form changes), or throws a `RouterError` with this code. Any other error it throws or rejects with is not this code: the navigation fails with [that error](./guards#when-a-guard-throws).

**How to fix**: Satisfy guard conditions or use `forceDeactivate: true` option.

```typescript
// Guard prevents leaving with unsaved changes
// ❌ Navigation blocked by canDeactivate
router.navigate("home");

// ✅ Save changes first
await saveChanges();
router.navigate("home");

// ✅ Or force deactivation (data loss risk!)
router.navigate("home", {}, undefined, { forceDeactivate: true });
```

---

### CANNOT_ACTIVATE

| Key | Value |
| ----------------- | ------------------- |
| `CANNOT_ACTIVATE` | `"CANNOT_ACTIVATE"` |

**Description**: A `canActivate` guard blocked the navigation.

**When thrown**: When a route's activation guard answers anything but `true` (e.g., unauthorized access), or throws a `RouterError` with this code. Any other error it throws or rejects with is not this code: the navigation fails with [that error](./guards#when-a-guard-throws).

**How to fix**: Satisfy guard conditions (e.g., authenticate user).

```typescript
// Guard requires authentication
// ❌ Navigation blocked by canActivate
router.navigate("dashboard");

// ✅ Authenticate first
await login(credentials);
router.navigate("dashboard");

// Handle with fallback navigation
router.navigate("dashboard").catch((error) => {
  if (error.code === "CANNOT_ACTIVATE") {
    router.navigate("login");
  }
});
```

---

### TRANSITION_ERR

| Key | Value |
| ---------------- | ------------------ |
| `TRANSITION_ERR` | `"TRANSITION_ERR"` |

**Description**: Reserved generic failure code.

**When thrown**: Core's navigation pipeline does **not** currently emit `TRANSITION_ERR`. A guard that answers anything but `true` surfaces as `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE`, an error a guard throws or rejects with as that error; cancellations surface as `CANCELLED`. You only encounter `TRANSITION_ERR` if you construct it yourself (e.g. in a plugin).

**How to fix**: Match on the specific code (`CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` / `CANCELLED`). An error a guard threw arrives as it was thrown, with its own class and fields; a value that is not an `Error`, or that the router cannot read, is on the `cause` of one.

```typescript
router.navigate("users").catch((error) => {
  // A guard's refusal arrives as CANNOT_ACTIVATE / CANNOT_DEACTIVATE — never TRANSITION_ERR
  if (error instanceof RouterError && error.code === "CANNOT_ACTIVATE") {
    console.error("Activation blocked:", error.message);
  } else if (!(error instanceof RouterError)) {
    // What a guard threw, as it was thrown
    console.error("Navigation crashed:", error);
    if (error.cause) {
      console.error("Caused by:", error.cause);
    }
  }
});
```

---

### ROUTER_DISPOSED

| Key | Value |
| ----------------- | ------------ |
| `ROUTER_DISPOSED` | `"DISPOSED"` |

**Description**: Router has been permanently terminated via `dispose()`.

**When thrown**: When any mutating method is called after `router.dispose()`. `getState()` and `isActive()` still answer (`undefined` and `false`), and so does `getPluginApi(router).getOptions()`; `buildPath()` throws `[router.buildPath] '<name>' is not defined`, because `dispose()` clears the route tree.

**How to fix**: Create a new router instance or avoid calling methods after disposal.

```typescript
router.dispose(); // Permanent termination

// ❌ These will throw DISPOSED
router.navigate("home");
router.start("/");
router.usePlugin(myPlugin);

// ✅ These still answer after dispose
const state = router.getState(); // undefined
const active = router.isActive(); // false

// ❌ The route tree is gone, so building a path throws
router.buildPath("users", { id: "123" }); // [router.buildPath] 'users' is not defined
```

---

### TRANSITION_CANCELLED

| Key | Value |
| ---------------------- | ------------- |
| `TRANSITION_CANCELLED` | `"CANCELLED"` |

**Description**: Navigation was cancelled.

**When thrown**:

- User initiated new navigation before current one completed — the superseded `navigate()` rejects with it, while a superseded `start()` [settles as the newer navigation does](./start#4-return-value)
- `stop()` or `dispose()` called during active transition
- External `AbortSignal` was aborted (via `opts.signal`)
- Pre-aborted signal passed to `navigate()` (immediate rejection)
- A guard throws or rejects with `RouterError(TRANSITION_CANCELLED)` — a quiet cancel — or a `subscribeLeave` listener does. The navigation ends with `TRANSITION_CANCEL`, never `TRANSITION_ERROR`, as one a newer navigation cancels does. The exception is the cancellation the router created for another navigation — what it aborted that navigation's signal with when a newer navigation superseded it, or that navigation's rejection: a guard or a `subscribeLeave` listener holding one was waiting on that navigation's work, and its own navigation fails with `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` instead — a listener's with `CANNOT_DEACTIVATE`
- A guard blocked or threw, but the navigation had **already** been cancelled — cancellation outranks the guard verdict, so this wins over `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` and over the error the guard threw. A `fetch()` the guard's `signal` aborted is one such case, whatever it rejects with. Includes the guard-redirect (`router.navigate(...)` from inside a guard that then returns `false`), whether or not an async guard holds the redirect's target.
- ⚑ **Whatever the restatement wrapped is kept whole on [`error.reason`](./RouterError#reading-a-restated-failure)** — what a guard refused with or threw once its navigation was cancelled. Once the navigation has waited on a promise, an async guard's say, what comes after the cancellation is dropped, and the error has no `reason` for it. A navigation's own failure is not restated: a `ROUTE_NOT_FOUND` from the commit door, raised because the route it heads for was removed mid-navigation, rejects `ROUTE_NOT_FOUND` on both guard walks. Classify on `reason` when the cause of a cancellation matters.

**How to fix**: This is often intentional; handle gracefully.

```typescript
router.navigate("slow-route").catch((error) => {
  if (error.code === "CANCELLED") {
    // Navigation was superseded by another navigation
    console.log("Navigation cancelled");
  }
});

// Cancel via AbortController
const controller = new AbortController();
router.navigate("route", {}, undefined, { signal: controller.signal });
controller.abort(); // rejects with CANCELLED — while the navigation is in flight (e.g. awaiting an async guard); one with nothing to wait for has already committed

// Timeout via AbortSignal.timeout()
router.navigate("route", {}, undefined, { signal: AbortSignal.timeout(5000) });

// Common pattern: ignore cancellation errors
router.navigate("route").catch((error) => {
  if (error.code !== "CANCELLED") {
    handleError(error);
  }
});
```

---

### PLUGIN_CONFLICT

| Key | Value |
| ----------------- | ------------------- |
| `PLUGIN_CONFLICT` | `"PLUGIN_CONFLICT"` |

**Description**: A plugin tried to extend the router instance with a property that already exists.

**When thrown**: When `getPluginApi(router).extendRouter(extensions)` is called and one or more keys in `extensions` already exist on the router instance.

**How to fix**: Ensure plugins don't add overlapping properties, or remove the previous extension before adding a new one.

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

// ❌ This will throw PLUGIN_CONFLICT if buildUrl already exists
pluginApi.extendRouter({ buildUrl: myBuildUrl });

// ✅ Remove previous extension first
removeExtensions(); // from previous extendRouter() call
pluginApi.extendRouter({ buildUrl: myBuildUrl });
```

See [extendRouter](./extendRouter) for full documentation.

---

### CONTEXT_NAMESPACE_ALREADY_CLAIMED

| Key | Value |
| ----------------------------------- | ------------------------------------- |
| `CONTEXT_NAMESPACE_ALREADY_CLAIMED` | `"CONTEXT_NAMESPACE_ALREADY_CLAIMED"` |

**Description**: Two plugins tried to own the same `state.context.<namespace>` slot. The claim is what makes per-route plugin data safe to write, so the second claimant is refused rather than allowed to clobber the first one's data.

**When thrown**: `getPluginApi(router).claimContextNamespace(name)` for a `name` another plugin already claimed on this router. The message names it:

```
[router.claimContextNamespace] Cannot claim context namespace: "data" is already claimed by another plugin
```

This is the sibling of [PLUGIN_CONFLICT](#plugin_conflict) — same shape, different surface: that one guards the router INSTANCE against two plugins adding the same method, this one guards the STATE against two plugins writing the same namespace.

**The same call has a second, different failure**, and it is not this code: a namespace that is not a string, or is the empty string, throws a plain `TypeError` (`[router.claimContextNamespace] namespace must be a non-empty string, got …`) — an argument-shape defect, so it never becomes a `RouterError`. Branching on `error.code` will not see it.

**How to fix**: pick a namespace unique to your plugin, and release it on teardown so a re-registered plugin can claim it again.

```typescript
import type { PluginFactory } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

export const myPlugin: PluginFactory = (router) => {
  const pluginApi = getPluginApi(router);

  // ❌ throws if another plugin already claimed "data"
  // const claim = pluginApi.claimContextNamespace("data");

  // ✅ namespace your plugin's own slot, and give it back
  const claim = pluginApi.claimContextNamespace("my-plugin");

  return {
    onTransitionSuccess(toState) {
      claim.write(toState, { loadedAt: Date.now() });
    },
    teardown() {
      claim.release();
    },
  };
};
```

Worth knowing: `claim.write` writes the namespace by DEFINING the property rather than assigning it, so it lands as a genuine own key whatever the prototype chain says about that name. Two things that closes: a `"__proto__"` namespace would otherwise swap `state.context`'s prototype, and a namespace whose name your application happens to have put on `Object.prototype` would silently go to that accessor instead — either way the data would vanish from `Object.keys` and from the SSR transport, with no error raised. A namespace is a plugin-chosen string, so the rule covers every name and not one reserved literal.

See [plugin-architecture](./plugin-architecture) and [State](./State) for the full context-namespace contract.

---

### REENTRANT_NAVIGATION

| Key | Value |
| ----------------------- | ------------------------- |
| `REENTRANT_NAVIGATION` | `"REENTRANT_NAVIGATION"` |

**Description**: A navigation was started synchronously from inside a navigation the router had not finished with.

**When thrown**: `navigate()` / `navigateToDefault()` / `navigateToState()` / `navigateToNotFound()`, and a `start()` that would not reject with [`ALREADY_STARTED`](#router_already_started), called synchronously from inside a navigation the router has not finished with —

- **during dispatch**: a `subscribe` callback, a `subscribeLeave` listener, a plugin `onTransition*` hook, a plugin `onStart` hook / a raw `ROUTER_START` listener, a plugin `onStop` hook / a raw `ROUTER_STOP` listener while `dispose()` stops the router, or an `abort` listener of the `signal` a guard or a `subscribeLeave` listener was handed, while the router cancels that navigation (a superseding navigation, `navigateToNotFound()`, `stop()`, `dispose()`, an aborted `opts.signal`, a guard or `subscribeLeave` listener that cancels it quietly) or settles its synchronous failure (a guard that refuses or throws, a `subscribeLeave` listener that throws, a commit that fails);
- **while the navigation is being prepared**: a `forwardState` interceptor, a route's `encodeParams` or dynamic `forwardTo` callback, or a `defaultRoute` / `defaultParams` / `defaultSearch` option callback. **Not** `decodeParams` — it runs from `matchPath`, which prepares no navigation;
- **from the logger's `callback`**: the router logs from the middle of its own operations, so the callback is a window wherever it is called;
- **from a `canDeactivate` guard [`navigateToNotFound()`](./navigateToNotFound) consults**: that door commits from the state it read before asking the guard, so the guard does not redirect;
- **during [`replace()`](./replaceRoutes)'s revalidation**: a `subscribeChanges` handler, the route's `decodeParams` the revalidating `matchPath` invokes, and — on a route-identity change — the activation guards it consults.

Unlike most codes here this one **throws synchronously** rather than rejecting the promise. Thrown from inside a router listener it is surfaced non-fatally by the router's listener-error isolation — so the navigation is simply never made, silently, unless you look at the log. Thrown from inside an `abort` listener it reaches the platform, which reports it as an uncaught exception — in Node that ends the process.

**How to fix**: defer past the current call. Since the error says this itself, and says which window you are in — each has a message of its own, because an interceptor, the logger's callback and a consulted guard are not listeners.

```typescript
router.subscribe(() => {
  // ❌ throws — synchronous reentry during dispatch
  // router.navigate("orders");

  // ✅
  queueMicrotask(() => void router.navigate("orders").catch(() => {}));
});
```

**Not** thrown from a **guard** the transition runs — it runs after the announce, so calling `navigate(...)` and returning `false` is an ordinary supersede — nor from `matchPath()`, which runs the same interceptors but prepares no navigation.

See [navigate](./navigate) and [plugin-architecture](./plugin-architecture) for the full rules.

---

### REENTRANT_TREE_MUTATION

| Key | Value |
| ------------------------- | --------------------------- |
| `REENTRANT_TREE_MUTATION` | `"REENTRANT_TREE_MUTATION"` |

**Description**: A tree mutation was called synchronously from inside a `subscribeChanges` handler — while a `TREE_CHANGED` emit was still on the stack.

**When thrown**: [add()](./addRoute) / [remove()](./removeRoute) / [update()](./updateRoute) / [clear()](./clearRoutes) / [replace()](./replaceRoutes) on `getRoutesApi`, **or [setRootPath()](./setRootPath) on `getPluginApi`** — six doors in all — called from a [subscribeChanges](./Routes-Mutation-Event) handler. This is the route-tree twin of [REENTRANT_NAVIGATION](#reentrant_navigation), and it throws for the same reason: the tree must stay atomic, and a mutation nested inside the announcement of another one is not.

It throws **synchronously and BEFORE mutating**, so the tree is untouched. Inside a handler the throw is surfaced non-fatally by the router's listener-error isolation, and the OUTER operation completes normally — so, as with its twin, the mutation is simply never made unless you look at the log.

**How to fix**: defer past the current dispatch. The error message says so itself.

```typescript
const routesApi = getRoutesApi(router);

routesApi.subscribeChanges((event) => {
  // ❌ throws — the TREE_CHANGED emit is still on the stack
  // routesApi.add({ name: "mirror", path: "/mirror" });

  // ✅
  queueMicrotask(() => routesApi.add({ name: "mirror", path: "/mirror" }));
});
```

**Not** thrown from a **transition** listener (`router.subscribe`) — that is not a `TREE_CHANGED` dispatch, so CRUD from there is allowed.

See [Routes-Mutation-Event](./Routes-Mutation-Event) for the full subscribeChanges contract.

---

### ROUTER_NOT_STOPPED

| Key | Value |
| -------------------- | -------------- |
| `ROUTER_NOT_STOPPED` | `"NOT_STOPPED"` |

**Description**: A teardown-only operation was called on a router that still holds a committed state.

**When thrown**: `getRoutesApi(router).clear()` while `router.getState() !== undefined`. `clear()` is a teardown primitive — legal before `start()` and after `stop()`.

**How to fix**: to swap the route tree on a **running** router use `replace(routes)`, which is atomic, notifies subscribers and preserves external guards. To genuinely tear the router down, `stop()` first.

```typescript
// ❌ throws NOT_STOPPED
// getRoutesApi(router).clear();
// getRoutesApi(router).add(newRoutes);

// ✅ swap on a running router
getRoutesApi(router).replace(newRoutes);

// ✅ or tear down first
router.stop();
getRoutesApi(router).clear();
```

See [clear](./clearRoutes) and [replace](./replaceRoutes).

---

## Special Constants

### UNKNOWN_ROUTE

| Constant | Value |
| ------------------------- | -------------------------- |
| `constants.UNKNOWN_ROUTE` | `"@@router/UNKNOWN_ROUTE"` |

**Description**: Special route name used for 404/not found states when `allowNotFound: true`.

⚠ **This is NOT an error code.** It lives in `constants`, not in `errorCodes`, and it is a route **name** — the value of `getState().name` for a 404 state. `error.code === UNKNOWN_ROUTE` is never true, for any error. The code you want for "no route matched" is [ROUTE_NOT_FOUND](#route_not_found); `UNKNOWN_ROUTE` is what you get *instead* of that error when `allowNotFound: true` turns the miss into a committed state.

```typescript
import { constants } from "@real-router/core";

// Check if current route is unknown
if (router.getState()?.name === constants.UNKNOWN_ROUTE) {
  // Show 404 page
}
```

---

## Error Handling Patterns

### Global Error Handler

```typescript
import { events, RouterError } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

// The listener takes positional arguments, and a navigation started inside a
// router event throws REENTRANT_NAVIGATION — so the redirects are deferred.
getPluginApi(router).addEventListener(
  events.TRANSITION_ERROR,
  (toState, fromState, error) => {
    // What a guard or another callback threw: it has no code of the router's
    if (!(error instanceof RouterError)) {
      captureException(error); // your error monitoring
      return;
    }

    switch (error.code) {
      case "CANNOT_ACTIVATE":
        queueMicrotask(() => void router.navigate("login").catch(() => {}));
        break;
      case "ROUTE_NOT_FOUND": {
        // An unknown address (`error.path`) is replaced: left in the history, it is
        // refused again on Back. An unknown name (`error.routeName`) is pushed: a
        // replace would erase the user's page.
        const replace = error.path !== undefined;

        queueMicrotask(
          () =>
            void router
              .navigate("not-found", {}, undefined, { replace })
              .catch(() => {}),
        );
        break;
      }
      case "CANCELLED":
        // Ignore - user initiated new navigation
        break;
      default:
        console.error("Navigation error:", error);
    }
  },
);
```

### Try-Catch Pattern

```typescript
try {
  await router.navigate("protected-route");
} catch (error) {
  if (error instanceof RouterError) {
    handleRouterError(error);
  } else {
    throw error;
  }
}
```

## Related

- [RouterError](RouterError) - Error class documentation
- [`navigate()`](navigate) - Navigation method
- [`getLifecycleApi()`](./guards#standalone-api-addactivateguard--adddeactivateguard) - Activation and deactivation guards
