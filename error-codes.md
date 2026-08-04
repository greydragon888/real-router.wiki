# Error Codes

## Overview

Real Router uses specific error codes to identify different types of navigation and lifecycle errors. All error codes are available via the `errorCodes` export from the `@real-router/core` package.

## Importing Error Codes

```typescript
import { errorCodes, RouterError } from "@real-router/core";

// Use error codes
if (error.code === errorCodes.ROUTE_NOT_FOUND) {
  // Handle not found
}
```

## Error Codes Reference

### ROUTER_NOT_STARTED

| Key                  | Value           |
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

| Key                      | Value               |
| ------------------------ | ------------------- |
| `ROUTER_ALREADY_STARTED` | `"ALREADY_STARTED"` |

**Description**: Router has already been started.

**When thrown**: When `router.start()` is called on an already running router.

**How to fix**: Check `router.isActive()` before calling start, or call `router.stop()` first.

```typescript
// ❌ This will throw ALREADY_STARTED
router.start("/home");
router.start("/home");

// ✅ Check first or stop
if (!router.isActive()) {
  await router.start("/home");
}
```

---

### NO_START_PATH_OR_STATE

| Key                      | Value                      |
| ------------------------ | -------------------------- |
| `NO_START_PATH_OR_STATE` | `"NO_START_PATH_OR_STATE"` |

**Description**: No initial route or path provided to start the router.

**When thrown**: When `router.start("")` is called with an empty path and no `defaultRoute` is configured.

> **Note:** In core, `path` is a required parameter (`start(path: string)`). This error occurs when an empty string is passed. When using `@real-router/browser-plugin`, `start()` without arguments injects the browser URL, so this error typically doesn't occur.

**How to fix**: Provide a non-empty path to `start()` or configure `defaultRoute` option.

```typescript
// ❌ This will throw NO_START_PATH_OR_STATE
const router = createRouter(routes);
await router.start("");

// ✅ Option 1: Provide path
await router.start("/home");

// ✅ Option 2: Configure defaultRoute (for empty path fallback)
const router = createRouter(routes, {
  defaultRoute: "home",
});
await router.start("");
```

---

### ROUTE_NOT_FOUND

| Key               | Value               |
| ----------------- | ------------------- |
| `ROUTE_NOT_FOUND` | `"ROUTE_NOT_FOUND"` |

**Description**: The requested route doesn't exist.

**When thrown / emitted**:

- When navigating to a non-existent route name
- When matching a path that doesn't correspond to any route
- When a route is removed during an async navigation
- **Strict-mode entry points** (`allowNotFound: false`) — all three surface this code consistently:
  - `router.start(path)` rejects its Promise
  - `browser-plugin` / `hash-plugin` popstate handlers emit `$$error` (via `PluginApi.emitTransitionError`) and roll the URL back to the last-known state
  - `navigation-plugin` navigate handler emits `$$error` and rejects `event.intercept()` so the Navigation API auto-rolls back the URL

**How to fix / observe**: Ensure the route exists, enable `allowNotFound`, or subscribe to `onTransitionError` for strict-mode entry-point failures.

```typescript
// ❌ This will throw ROUTE_NOT_FOUND
router.navigate("nonexistent-route");

// ✅ Option 1: Use existing route
router.navigate("home");

// ✅ Option 2: Enable allowNotFound
const router = createRouter(routes, {
  allowNotFound: true,
});
// Now creates @@router/UNKNOWN_ROUTE state instead of throwing

// ✅ Option 3: Observe via onTransitionError in strict mode
router.usePlugin(() => ({
  onTransitionError(_toState, _fromState, err) {
    if (err.code === "ROUTE_NOT_FOUND") {
      // e.g., report to analytics, or redirect:
      void router.navigateToDefault({ replace: true });
    }
  },
}));
```

---

### SAME_STATES

| Key           | Value           |
| ------------- | --------------- |
| `SAME_STATES` | `"SAME_STATES"` |

**Description**: Attempting to navigate to the current route without reload option.

**When thrown**: When navigating to the exact same route and parameters that are currently active.

**How to fix**: Use `reload: true` or `force: true` option if intentional.

```typescript
// At route "users" with params { id: "123" }

// ❌ This will throw SAME_STATES
router.navigate("users", { id: "123" });

// ✅ Use reload option
router.navigate("users", { id: "123" }, { reload: true });

// ✅ Or use force option
router.navigate("users", { id: "123" }, { force: true });
```

---

### CANNOT_DEACTIVATE

| Key                 | Value                 |
| ------------------- | --------------------- |
| `CANNOT_DEACTIVATE` | `"CANNOT_DEACTIVATE"` |

**Description**: A `canDeactivate` guard blocked the navigation.

**When thrown**: When a route's deactivation guard rejects the navigation (e.g., unsaved form changes).

**How to fix**: Satisfy guard conditions or use `forceDeactivate: true` option.

```typescript
// Guard prevents leaving with unsaved changes
// ❌ Navigation blocked by canDeactivate
router.navigate("home");

// ✅ Save changes first
await saveChanges();
router.navigate("home");

// ✅ Or force deactivation (data loss risk!)
router.navigate("home", {}, { forceDeactivate: true });
```

---

### CANNOT_ACTIVATE

| Key               | Value               |
| ----------------- | ------------------- |
| `CANNOT_ACTIVATE` | `"CANNOT_ACTIVATE"` |

**Description**: A `canActivate` guard blocked the navigation.

**When thrown**: When a route's activation guard rejects the navigation (e.g., unauthorized access).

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

| Key              | Value              |
| ---------------- | ------------------ |
| `TRANSITION_ERR` | `"TRANSITION_ERR"` |

**Description**: Reserved generic failure code.

**When thrown**: Core's navigation pipeline does **not** currently emit `TRANSITION_ERR`. Guard failures — whether a guard returns `false`, throws, or rejects — surface as `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE`; cancellations surface as `TRANSITION_CANCELLED`. You only encounter `TRANSITION_ERR` if you construct it yourself (e.g. in a plugin).

**How to fix**: Match on the specific code (`CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE` / `TRANSITION_CANCELLED`). When a guard threw, the original message is on `error.message` and its `cause` (if the thrown error had one) on `error.cause`.

```typescript
router.navigate("users").catch((error) => {
  // Guard failures arrive as CANNOT_ACTIVATE / CANNOT_DEACTIVATE — never TRANSITION_ERR
  if (error.code === "CANNOT_ACTIVATE") {
    console.error("Activation blocked:", error.message);
    if (error.cause) {
      console.error("Caused by:", error.cause);
    }
  }
});
```

---

### ROUTER_DISPOSED

| Key               | Value        |
| ----------------- | ------------ |
| `ROUTER_DISPOSED` | `"DISPOSED"` |

**Description**: Router has been permanently terminated via `dispose()`.

**When thrown**: When any mutating method is called after `router.dispose()`. Read-only methods (`getState`, `isActive`, `getOptions`, `buildPath`) remain functional.

**How to fix**: Create a new router instance or avoid calling methods after disposal.

```typescript
router.dispose(); // Permanent termination

// ❌ These will throw DISPOSED
router.navigate("home");
router.start("/");
router.usePlugin(myPlugin);

// ✅ These still work after dispose
const state = router.getState();
const path = router.buildPath("users", { id: "123" });
const active = router.isActive(); // false
```

---

### TRANSITION_CANCELLED

| Key                    | Value         |
| ---------------------- | ------------- |
| `TRANSITION_CANCELLED` | `"CANCELLED"` |

**Description**: Navigation was cancelled.

**When thrown**:

- User initiated new navigation before current one completed
- `stop()` or `dispose()` called during active transition
- External `AbortSignal` was aborted (via `opts.signal`)
- Pre-aborted signal passed to `navigate()` (immediate rejection)
- `AbortError` thrown in a guard (e.g., from `fetch()` with signal) — auto-converted
- Route was removed during navigation
- A guard blocked or threw, but the navigation had **already** been cancelled — cancellation outranks the guard verdict, so this wins over `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE`. Includes the synchronous guard-redirect (`router.navigate(...)` from inside a guard that then returns `false`). The guard's original error is kept on `error.reason`.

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
router.navigate("route", {}, { signal: controller.signal });
controller.abort(); // rejects with CANCELLED

// Timeout via AbortSignal.timeout()
router.navigate("route", {}, { signal: AbortSignal.timeout(5000) });

// Common pattern: ignore cancellation errors
router.navigate("route").catch((error) => {
  if (error.code !== "CANCELLED") {
    handleError(error);
  }
});
```

---

### PLUGIN_CONFLICT

| Key               | Value               |
| ----------------- | ------------------- |
| `PLUGIN_CONFLICT` | `"PLUGIN_CONFLICT"` |

**Description**: A plugin tried to extend the router instance with a property that already exists.

**When thrown**: When `getPluginApi(router).extendRouter(extensions)` is called and one or more keys in `extensions` already exist on the router instance.

**How to fix**: Ensure plugins don't add overlapping properties, or remove the previous extension before adding a new one.

```typescript
import { getPluginApi } from "@real-router/core/api";

const api = getPluginApi(router);

// ❌ This will throw PLUGIN_CONFLICT if buildUrl already exists
api.extendRouter({ buildUrl: myBuildUrl });

// ✅ Remove previous extension first
removeExtensions(); // from previous extendRouter() call
api.extendRouter({ buildUrl: myBuildUrl });
```

See [extendRouter](./extendRouter) for full documentation.

---

### REENTRANT_NAVIGATION

| Key                     | Value                     |
| ----------------------- | ------------------------- |
| `REENTRANT_NAVIGATION`  | `"REENTRANT_NAVIGATION"`  |

**Description**: A navigation was started synchronously from inside a navigation the router had not finished with.

**When thrown**: `navigate()` / `navigateToDefault()` / `navigateToState()` / `navigateToNotFound()` called synchronously from either side of the transition announce —

- **during dispatch**: a `subscribe` callback, a `subscribeLeave` listener, a plugin `onTransition*` hook, or — since #1647 — a plugin `onStart` hook / a raw `ROUTER_START` listener;
- **while the navigation is being prepared** (#1610): a `forwardState` or `buildPath` interceptor, a route's `encodeParams` / `decodeParams`, or a `defaultRoute` / `defaultParams` / `defaultSearch` callback.

Unlike most codes here this one **throws synchronously** rather than rejecting the promise. Thrown from inside a listener it is surfaced non-fatally by the router's listener-error isolation — so the navigation is simply never made, silently, unless you look at the log.

**How to fix**: defer past the current call. Since #1665 the error says this itself, and says which of the two windows you are in — the message differs between the dispatch half and the pre-start half, because an interceptor is not a listener.

```typescript
router.subscribe(() => {
  // ❌ throws — synchronous reentry during dispatch
  // router.navigate("orders");

  // ✅
  queueMicrotask(() => void router.navigate("orders").catch(() => {}));
});
```

**Not** thrown from a **guard** — a guard runs after the announce, so `navigate(...)` + `return false` is an ordinary supersede — nor from `matchPath()`, which runs the same interceptors but prepares no navigation.

See [navigate](./navigate) and [plugin-architecture](./plugin-architecture) for the full rules.

---

### REENTRANT_TREE_MUTATION

| Key                       | Value                       |
| ------------------------- | --------------------------- |
| `REENTRANT_TREE_MUTATION` | `"REENTRANT_TREE_MUTATION"` |

**Description**: A route-CRUD operation was called synchronously from inside a `subscribeChanges` handler — while a `TREE_CHANGED` emit was still on the stack.

**When thrown**: `add()` / `remove()` / `update()` / `clear()` / `replace()` from [getRoutesApi](./getRoutesApi), called from a [subscribeChanges](./Routes-Mutation-Event) handler. This is the route-tree twin of [REENTRANT_NAVIGATION](#reentrant_navigation), and it throws for the same reason: the tree must stay atomic, and a mutation nested inside the announcement of another one is not.

It throws **synchronously and BEFORE mutating**, so the tree is untouched. Inside a handler the throw is surfaced non-fatally by the router's listener-error isolation, and the OUTER operation completes normally — so, as with its twin, the mutation is simply never made unless you look at the log.

**How to fix**: defer past the current dispatch. The error says so itself since #1665.

```typescript
const routes = getRoutesApi(router);

routes.subscribeChanges((event) => {
  // ❌ throws — the TREE_CHANGED emit is still on the stack
  // routes.add({ name: "mirror", path: "/mirror" });

  // ✅
  queueMicrotask(() => routes.add({ name: "mirror", path: "/mirror" }));
});
```

**Not** thrown from a **transition** listener (`router.subscribe`) — that is not a `TREE_CHANGED` dispatch, so CRUD from there is allowed.

See [Routes-Mutation-Event](./Routes-Mutation-Event) for the full subscribeChanges contract.

---

### ROUTER_NOT_STOPPED

| Key                  | Value          |
| -------------------- | -------------- |
| `ROUTER_NOT_STOPPED` | `"NOT_STOPPED"` |

**Description**: A teardown-only operation was called on a router that still holds a committed state.

**When thrown**: `getRoutesApi(router).clear()` while `router.getState() !== undefined`. `clear()` is a teardown primitive — legal before `start()` and after `stop()` (#1612).

**How to fix**: to swap the route tree on a **running** router use `replace(routes)`, which is atomic, notifies subscribers and preserves external guards. To genuinely tear the router down, `stop()` first.

```typescript
// ❌ throws ROUTER_NOT_STOPPED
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

| Constant                  | Value                      |
| ------------------------- | -------------------------- |
| `constants.UNKNOWN_ROUTE` | `"@@router/UNKNOWN_ROUTE"` |

**Description**: Special route name used for 404/not found states when `allowNotFound: true`.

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
import { getPluginApi } from "@real-router/core/api";

getPluginApi(router).addEventListener(
  "TRANSITION_ERROR",
  ({ error, toState, fromState }) => {
    switch (error.code) {
      case "CANNOT_ACTIVATE":
        router.navigate("login");
        break;
      case "ROUTE_NOT_FOUND":
        router.navigate("not-found");
        break;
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
- [`getLifecycleApi()`](getLifecycleApi) - Activation and deactivation guards
