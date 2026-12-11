# @real-router/lifecycle-plugin

## 1. Overview

- **Name**: Lifecycle Plugin
- **Package**: `@real-router/lifecycle-plugin`
- **Purpose**: Route-level lifecycle hooks — `onNavigate`, `onEnter`, `onStay`, `onLeave` — declarative side-effects attached directly to route definitions.
- **Typical scenarios**:
  - **Loading data whenever the route is the navigation target** (entry OR param change) — this is the most common pattern, use `onNavigate`
  - Analytics tracking when entering a route
  - Cleaning up timers, WebSockets, or draft state when leaving a route
  - Refreshing data when route params change (same route, different params)
  - Prefetching data on route entry
  - Cancelling work a later navigation supersedes — every hook gets an `AbortSignal` ([Cancelling work](#cancelling-work-signal))

> **Start with `onNavigate`.** It covers the most common case — running the same logic whenever the route is the navigation target (data loading, analytics, UI reset). Add `onEnter` or `onStay` for extra case-specific logic — they fire alongside `onNavigate`, not instead of it.

## 2. Installation and Setup

```bash
npm install @real-router/lifecycle-plugin
# or
pnpm add @real-router/lifecycle-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { lifecyclePluginFactory } from "@real-router/lifecycle-plugin";
import type { Route } from "@real-router/core";

const routes: Route[] = [
  {
    // Recommended default — same logic on entry and param-change
    name: "catalog",
    path: "/catalog?q&sort&dir",
    // `q` / `sort` / `dir` are declared with `?`, so they arrive in
    // `toState.search`, not in `toState.params`. The signal aborts this
    // load when the next navigation commits; returned, its failure reaches
    // the router's logger.
    onNavigate: () => (toState, _fromState, signal) =>
      loadServices(toState.search, { signal }),
  },
  {
    name: "dashboard",
    path: "/dashboard",
    onEnter: () => () => analytics.track("dashboard_viewed"),
    onLeave: () => () => autosaveTimer.clear(),
  },
  {
    name: "userView",
    path: "/users/:id",
    onStay: () => (toState, fromState) => {
      console.log("User changed:", fromState?.params.id, "→", toState.params.id);
    },
  },
];

const router = createRouter(routes);
router.usePlugin(lifecyclePluginFactory());

await router.start("/dashboard");
```

## 3. Configuration

The plugin takes **no configuration**. The hooks themselves — defined on route objects — are the configuration.

### Types

```typescript
type LifecycleHook = (
  toState: State,
  fromState: State | undefined,
  signal: AbortSignal,
) => void | PromiseLike<unknown>;
type LifecycleHookFactory<Dependencies extends DefaultDependencies = DefaultDependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => LifecycleHook;
```

Route fields (`onNavigate`, `onEnter`, `onStay`, `onLeave`) accept `LifecycleHookFactory` — a factory that receives the router and DI getter. The returned `LifecycleHook` is cached per route and hook until the route leaves the tree or its config names another factory, as [Module Augmentation](#module-augmentation) details. A hook returns its load, or nothing: the plugin reads a returned thenable — see [Error Handling](#error-handling). The third argument, `signal`, aborts when the work the hook started is no longer wanted — see [Cancelling work](#cancelling-work-signal). A hook that declares fewer parameters still type-checks; code that calls a `LifecycleHook` itself must pass a signal.

### Module Augmentation

Importing the plugin package extends the `Route` interface with typed fields:

```typescript
// Automatically available after importing the plugin
interface Route<Dependencies extends DefaultDependencies> {
  onNavigate?: LifecycleHookFactory<Dependencies>;
  onEnter?: LifecycleHookFactory<Dependencies>;
  onStay?: LifecycleHookFactory<Dependencies>;
  onLeave?: LifecycleHookFactory<Dependencies>;
}
```

Each hook field is a **factory function** `(router, getDependency) => LifecycleHook`, and the hook it returns is `(toState, fromState, signal) => void | PromiseLike<unknown>` — it returns its load, or nothing. The factory runs once per route and hook; the returned hook is cached and reused until the route leaves the tree (`remove`, `clear`, a `replace` without it) or its config names another factory — `replace()` or `update()` with new functions, as a module reload hands them, runs the factory again. A factory that throws, or answers a thenable as an `async` function written in its place does, is logged and not cached — see [Error Handling](#error-handling). When you don't need DI, omit the factory params:

```typescript
// Without DI:
{
  name: "users",
  path: "/users",
  onEnter: () => (toState) => { console.log("entered", toState.name); },
}
```

```typescript
// With DI:
{
  name: "users",
  path: "/users",
  onEnter: (router, getDependency) => (toState) => {
    const api = getDependency("api");
    api.trackPageView(toState.name);
  },
}
```

`getDependency` is typed by the routes' dependency map — `const routes: Route<{ api: Api }>[]` — and reads what the third argument of `createRouter(routes, {}, { api })` registered.

## 4. Lifecycle Hooks

| Plugin Hook                 | Implemented | Description                                     |
| --------------------------- | ----------- | ----------------------------------------------- |
| `onStart`                   | ❌          |                                                 |
| `onStop`                    | ✅          | Aborts every live hook signal                   |
| `onTransitionStart`         | ❌          |                                                 |
| `onTransitionLeaveApprove`  | ❌          |                                                 |
| `onTransitionSuccess`       | ✅          | Aborts the signals the commit supersedes, then calls `onLeave` on the route being left, `onEnter` / `onStay` on the target route, plus `onNavigate` (orthogonal) |
| `onTransitionError`         | ❌          |                                                 |
| `onTransitionCancel`        | ❌          |                                                 |
| `teardown`                  | ✅          | Removes the route-tree change subscription and aborts every live hook signal |

### Route-Level Hook Semantics

| Hook         | Fires when                              | Router event                 | Route checked    | `signal` aborts when        |
| ------------ | --------------------------------------- | ---------------------------- | ---------------- | --------------------------- |
| `onNavigate` | Any successful navigation to the route  | `TRANSITION_SUCCESS`         | `toState.name`   | the next navigation commits |
| `onEnter`    | Route is entered                        | `TRANSITION_SUCCESS`         | `toState.name`   | the route is left           |
| `onStay`     | Same route name (params may be unchanged) | `TRANSITION_SUCCESS`         | `toState.name`   | the next navigation commits |
| `onLeave`    | A navigation away from the route commits | `TRANSITION_SUCCESS`        | `fromState.name` | the next navigation commits |

Every signal also aborts on `router.stop()`, `router.dispose()` and when the plugin is removed.

### Orthogonal dispatch

`onEnter` / `onStay` / `onNavigate` fire **independently** based on their own conditions — they do not override each other. On entry, both `onEnter` and `onNavigate` fire. On same-route param change, both `onStay` and `onNavigate` fire. Each hook is composable.

```typescript
{
  name: "chat",
  path: "/chat/:roomId",
  onEnter: () => () => { connectWebSocket(); }, // entry-only setup
  onNavigate: () => () => loadMessages(),       // every navigation (including entry)
}
// Entry:        onEnter fires, onNavigate also fires
// Param change: onStay absent, onNavigate fires
```

This matches how global plugin hooks work (`onTransitionStart` and `onTransitionSuccess` coexist) and removes the need to duplicate shared logic inside case-specific hooks.

### Execution Order

```
navigate("newRoute")
    │
    ├── deactivation guards pass
    ├── activation guards pass
    │
    └── TRANSITION_SUCCESS — the navigation commits
        ├── abort the previous commit's signal and the left route's onEnter signal
        ├── onLeave(toState, fromState, signal) on fromState.name
        ├── onEnter(toState, fromState, signal) on toState.name
        └── onNavigate(toState, fromState, signal) on toState.name
```

Every hook runs on the commit. A navigation that does not commit — refused by a guard, cancelled, or failed — runs none of them, so a route the user stays on is never cleaned up. When `onLeave` runs, `router.getState()` already returns the target; the route being left is the hook's `fromState`. Work that has to happen before the commit, or be undone when the navigation does not commit, belongs in [`router.subscribeLeave()`](./leave): its listeners, awaited ones included, run before `onLeave`, and their `signal` aborts when the navigation does not commit.

For same-route navigation (a channel changed, or neither on a `reload: true` navigation or a `replace()` revalidation):

```
navigate("sameRoute", { id: "2" })          // path channel
navigate("sameRoute", { id: "1" }, { page: "2" })   // query channel — same hook
    │
    └── TRANSITION_SUCCESS
        ├── abort the previous commit's signal (onEnter's lives on)
        └── onStay(toState, fromState, signal) on toState.name
```

The discriminator is the route **name**, not which bag changed: measured, a
query-only navigation on `/list/:section?page` fires `onStay` + `onNavigate`,
exactly as a path-param change does.

Note: `onLeave` does **not** fire for same-route navigation.

### Cancelling work: `signal`

The third argument of every hook is an `AbortSignal` that aborts when the work the hook started is no longer wanted:

- `onNavigate`, `onStay` and `onLeave` — when the next navigation commits. Each answers one navigation, and the next one supersedes it.
- `onEnter` — when the route is left. It answers the visit, so a param or search change on the same route keeps its signal alive.
- All four — on `router.stop()`, on `router.dispose()`, and when the plugin is removed.

A navigation that does not commit — refused by a guard, cancelled, failed, or to the current state — aborts none of them: the user stays on the route. A navigation that commits aborts the previous signals before any of its hooks runs, so a superseded load is already cancelled when the next one starts. A `replace()` that drops the active route commits too, so the route's signals abort even though its `onLeave` no longer runs.

The reason is a fresh `DOMException` named `AbortError` — the value `fetch` rejects with — so `if (error.name === "AbortError") return;` keeps a cancelled load out of your own error handling. A load the hook returns needs no such check when it rejects with that reason, as `fetch` does: the plugin does not log the hook's own abort (see [Error Handling](#error-handling)).

#### Which hook for which work

| Work | ✅ Do | ❌ Don't |
| --- | --- | --- |
| Load data that depends on params or search | `onNavigate` with its `signal`: it runs for every value, and the next navigation cancels the previous load | `onEnter`: it does not run when params change, so the data goes stale. Splitting the load between `onEnter` and `onStay`: see the example below |
| Work for the whole visit: shortcuts, a polled badge, a page subscription | `onEnter` with its `signal`: it survives param and search changes and aborts on leave, `stop()`, `dispose()` | `onNavigate`: it restarts the work on every filter change |
| A resource per param value: a socket per `:roomId` | `onNavigate` with its `signal`: switching rooms closes the previous room's socket | `onEnter`: switching rooms is a navigation to the same route, so `onEnter` does not run and the old room stays connected |
| Work that starts after leaving: an animation of shared chrome | `onLeave` with its `signal`: it aborts if the user navigates on before it ends | — |
| The exit animation of the page being left | [`router.subscribeLeave()`](./leave) / `useRouteExit`: they run before the commit and can hold it until the animation ends | `onLeave`: it runs after the commit, while the next page renders, and cannot hold anything |
| A save that must finish | `onLeave`, without the signal | Passing `onLeave`'s `signal` to it: the next navigation aborts the save |

❌ A load split between `onEnter` and `onStay` races: the first load's signal lives until the route is left, so a slow first response can land after the first `onStay` load.

```typescript
{
  name: "search",
  path: "/search?q",
  onEnter: () => (toState, _fromState, signal) => {
    showSkeleton();

    return loadResults(toState.search.q, { signal });
  },
  onStay: () => (toState, _fromState, signal) => {
    showSpinner();

    return loadResults(toState.search.q, { signal });
  },
}
```

✅ Load once, in `onNavigate`; keep only the difference in UI in `onEnter` / `onStay`.

```typescript
{
  name: "search",
  path: "/search?q",
  onEnter: () => () => {
    showSkeleton();
  },
  onStay: () => () => {
    showSpinner();
  },
  onNavigate: () => (toState, _fromState, signal) => {
    return loadResults(toState.search.q, { signal });
  },
}
```

## 5. Router Interaction

### Router Interface Extension

The plugin **does not extend** the Router interface. It's a purely observational plugin.

### Hook Resolution

Hooks are read from route custom fields via `api.getRouteConfig(routeName)`. Custom fields are any route properties beyond the standard set — the fields the `Route` type declares: `name`, `path`, `children`, `canActivate`, `canDeactivate`, `forwardTo`, `encodeParams`, `decodeParams`, `defaultParams`, `defaultSearch`.

> `defaultSearch` was missing from that set until #1738, so a route declaring it saw the core field turn up in this bag. Fixed in core — if you wrote a plugin that iterated `getRouteConfig()` and skipped `defaultSearch` by hand, the workaround is no longer needed.

### Data Flow

```
Route definition: { name: "home", path: "/", onEnter: factory }
    │
    ├── Core extracts custom fields → routeCustomFields["home"] = { onEnter: factory }
    │
    └── Plugin reads via api.getRouteConfig("home")?.onEnter
        ├── typeof === "function" → compile: hook = factory(router, getDependency)
        ├── Cache compiled hook in compiledHooks Map
        └── Call hook(toState, fromState, signal)
```

## 6. Behavior

### No Hooks for Parent Segments

Hooks fire only for the **navigation target** and the **route being left** (`toState.name` / `fromState.name`), not for their parent segments. Navigation from `home` to `users.view` calls `onLeave` on `home` and `onEnter` on `users.view` — not on `users`. A route with children gets hooks when it is one of the two: a navigation to `users` runs the hooks of `users`, and one from `users` to `users.view` calls `onLeave` on `users`, although its segment stays active.

### Error Handling

Each hook is invoked with **per-hook exception isolation**: a throwing hook is caught, and its error goes to the router's logger as `logger.error`, under the context `lifecycle-plugin` — the sink core sends its own listeners' errors to. The router continues operating — transitions are never blocked by hook errors — and, crucially, a throwing hook never swallows a *later* hook of the same transition: a throwing `onLeave`, `onEnter` or `onStay` still lets the hooks after it fire, `onNavigate` among them (the orthogonality invariant). The isolation covers a throwing hook **factory** too — a failing DI init at compile time: the compile runs inside the same `try`, so a factory throw takes the same sink and never swallows `onNavigate`; a failed compile is not cached, so the factory retries on each navigation. A factory that answers a thenable — an `async` function written in place of the factory — fails the compile the same way, with a `TypeError` that names the hook and the route, and the thenable is consumed.

The plugin reads what a hook returns. A thenable — a promise of any realm, or any object with a callable `then` — is settled, and its rejection goes to the same sink. A rejection with the reason of the hook's own `signal`, or with that reason as its `cause`, is the hook's own abort and is not logged: `fetch` rejects with the reason, and `setTimeout` of `node:timers/promises` and `events.once` with the reason as `cause`. A reason found only at `cause.cause` is logged, and so is an abort error a client makes of its own, axios's `CanceledError` among them — catch it in the hook; for axios, `.catch((error) => { if (!axios.isCancel(error)) throw error; })` on the returned load. A load the hook starts without returning it is invisible to the plugin: its rejection is the application's to handle.

The [`logger` option](./createRouter#4-logger-configuration) of `createRouter` decides where an error lands: by default it is printed to the console, and a `callback` you set receives it as well — an error tracker, say. A router clone logs with the settings of the router it was cloned from, and the `logger` option of [`cloneRouter`](./clone) is merged over them: on a server the base router's settings decide where a request's errors land, except for the keys that request's clone overrides — `callback: undefined` among them, which leaves the clone without a callback.

```typescript
const router = createRouter(routes, {
  logger: {
    callback: (level, context, message, ...args) => {
      if (level === "error") trackError(context, message, args);
    },
  },
});
```

### Edge Cases

| Scenario                              | Behavior                                  |
| ------------------------------------- | ----------------------------------------- |
| Route without hooks                   | No-op, no errors                          |
| Non-function value in hook field      | Silently skipped (`typeof` check)         |
| Initial `router.start()`             | `onEnter` fires with `fromState = undefined` |
| `onLeave` on initial start           | Does not fire (no previous route)         |
| Hook (or its factory) throws an error | Isolated and logged as `logger.error` of the router; transition continues, sibling hooks of the same transition still fire (`onNavigate` not swallowed) |
| A load the hook returned rejects | Logged as `logger.error` of the router, unless it rejects with its `signal`'s reason or with that reason as `cause` |
| Navigation refused, cancelled or failed | No hook fires, `onLeave` included, and no signal aborts — the user stays on the route |
| `navigateToNotFound()` from a route   | `onLeave` fires for the route being left, and the route's signals abort |
| A hook (or an abort listener) stops the router or removes the plugin | The rest of that commit's hooks still run, and the signal they get is already aborted |

### Redirect from a Hook

A hook runs inside the router's commit notification, so a synchronous `router.navigate()` from it throws `REENTRANT_NAVIGATION`, and the error goes to the router's logger like any hook error — the redirect does not happen. Defer it: `queueMicrotask(() => router.navigate("login"))` runs after the transition settles and works.

```typescript
const routes: Route[] = [
  {
    name: "admin",
    path: "/admin",
    onEnter: (router) => () => {
      if (!isAuthed()) {
        // deferred — a synchronous router.navigate() here is refused
        queueMicrotask(() => {
          void router.navigate("login");
        });
      }
    },
  },
];
```

## 7. Integration with Other Plugins

| Plugin                                  | Interaction                                      |
| --------------------------------------- | ------------------------------------------------ |
| `@real-router/browser-plugin`           | Works correctly, hooks fire on popstate too      |
| `@real-router/logger-plugin`            | Logger logs transition, lifecycle hooks also fire |
| `@real-router/persistent-params-plugin` | Persistent params visible in hook's `toState`    |

### Registration Order

The hooks run in this plugin's own place among the `TRANSITION_SUCCESS` listeners. A plugin or a `router.subscribe` listener registered before it sees the commit first, and if such a listener removes the route just left, `onLeave` finds no definition and does not run. On a navigation the router starts, a URL plugin registered after it has not written the history entry yet when the hooks run: register the URL plugin first when a hook reads `location` or `state.context.url` — see [Order Between Plugins](./plugin-architecture#order-between-plugins-writers-before-readers).

```typescript
router.usePlugin(browserPluginFactory()); // first: the hooks read the new entry
router.usePlugin(lifecyclePluginFactory());
router.usePlugin(loggerPluginFactory());
```

## 8. Usage Examples

### Data Loading on Navigation (recommended default)

Most routes need the same side-effect on entry and on param-change — use `onNavigate`:

```typescript
const routes: Route[] = [
  {
    name: "catalog",
    path: "/catalog?q&sort&dir",
    onNavigate: () => (toState, _fromState, signal) => {
      // Fires on entry AND on filter/sort/pagination changes.
      // Query-declared names live in `toState.search`; `toState.params`
      // carries the path slots (none on this route). The next navigation
      // aborts this request before its own load starts. Returned, a failed
      // load reaches the router's logger, and one aborted with the signal's
      // reason, as `fetch` rejects, does not.
      return loadServices(toState.search, { signal });
    },
  },
];
```

### Analytics Tracking

```typescript
const routes: Route[] = [
  {
    name: "product",
    path: "/products/:id",
    onEnter: () => (toState) => {
      analytics.track("product_viewed", { productId: toState.params.id });
    },
  },
];
```

### Cleanup

Work opened on entry closes itself through `onEnter`'s `signal` — when the route is left, and on `stop()` / `dispose()`, where `onLeave` does not run. `onLeave` stays for what happens once, on the way out:

```typescript
const routes: Route[] = [
  {
    name: "editor",
    path: "/editor/:docId",
    onEnter: () => (_toState, _fromState, signal) => {
      const timer = setInterval(autosave, 5000);

      signal.addEventListener("abort", () => {
        clearInterval(timer);
      });
    },
    onLeave: () => () => {
      saveEditorState();
    },
  },
];
```

`onLeave` runs on every commit that leaves the route, a `navigateToNotFound()` commit included. It does **not** run for a route whose definition is gone when the commit reaches the plugin: a `getRoutesApi(router).replace()` that drops the active route, or a `remove()` from a commit listener registered before the plugin, takes the hook with it, and `clear()` commits nothing — so cleanup in `onLeave` is not guaranteed across tree mutations. `onEnter`'s signal is: the commit that leaves the route aborts it whatever became of the route's definition, and `clear()` needs a stopped router, whose `stop()` already aborted it.

### React to Param Changes

```typescript
const routes: Route[] = [
  {
    name: "userView",
    path: "/users/:id",
    onStay: () => (toState) => {
      return userStore.loadUser(toState.params.id);
    },
  },
];
```

### Combined Hooks

```typescript
const routes: Route[] = [
  {
    name: "chat",
    path: "/chat/:roomId",
    onEnter: () => (toState) => {
      chatSocket.connect(toState.params.roomId);
    },
    onStay: () => (toState, fromState) => {
      chatSocket.switchRoom(fromState?.params.roomId, toState.params.roomId);
    },
    onLeave: () => () => {
      chatSocket.disconnect();
    },
  },
];
```

### Hybrid: onNavigate + onEnter (orthogonal)

Share common logic via `onNavigate`, add work for the whole visit via `onEnter`. Both fire on entry (orthogonal dispatch); on param-change, only `onNavigate` fires because `onStay` is not defined. A connection per room is per-param work, so it lives in `onNavigate` — opened in `onEnter`, switching rooms would keep the old room connected.

```typescript
const routes: Route[] = [
  {
    name: "chat",
    path: "/chat/:roomId",
    // the visit: switching rooms keeps the shortcuts, leaving the chat removes them
    onEnter: () => (_toState, _fromState, signal) => {
      window.addEventListener("keydown", onChatShortcut, { signal });
    },
    // every navigation, incl. entry: the next one closes this room's connection
    onNavigate: () => (toState, _fromState, signal) => {
      chatSocket.connect(toState.params.roomId, { signal });

      return loadMessages(toState.params.roomId, { signal });
    },
  },
];
```

## 9. Server-Side Rendering

The hooks run on the server as they do in the browser. A hook that loads into a store loads on the server too, and the server waits for that store before it renders; no loader plugin is involved. [Data Loading § Server-Rendered Data](./Data-Loading#server-rendered-data) shows the whole path — the store, both entries — and the React example [`ssr-store`](https://github.com/greydragon888/real-router/tree/master/examples/web/react/ssr-examples/ssr-store) runs it.

**Register the plugin once, in the router factory both entries import.** The server runs each request on a clone of a base router, which [`createRequestScope`](./ssr-utils#createrequestscoperequest-base-deps) makes, and a clone carries the plugins of its base: the request router runs the hooks already.

```typescript
import { createRouter } from "@real-router/core";
import { lifecyclePluginFactory } from "@real-router/lifecycle-plugin";

import { routes } from "./routes";

import type { AppDependencies } from "../types";
import type { Router } from "@real-router/core";

/**
 * The router factory both entries import. `lifecycle-plugin` is registered
 * here and nowhere else: the server's request router is a clone of the base
 * router built by this factory, and a clone carries the plugins of its base.
 *
 * The server's base router gets `api` alone; each request's scope adds that
 * request's `store`. The client's router gets both.
 */
export function createAppRouter(
  dependencies: Partial<AppDependencies>,
): Router<AppDependencies> {
  const router = createRouter<AppDependencies>(
    routes,
    { defaultRoute: "home", allowNotFound: true },
    dependencies as AppDependencies,
  );

  router.usePlugin(lifecyclePluginFactory());

  return router;
}
```

**The server waits for the work the hooks started.** A hook loads into the store it gets as a dependency and returns the load, and the store tracks it. After `start()`, the server entry waits for the store under a deadline; past it, the page goes out with what the store holds, and the browser loads the rest when the hooks run on hydration:

```typescript
import {
  LoaderTimeout,
  withTimeout,
} from "@real-router/ssr-utils";

import type { Store } from "./store";

/** How long a request waits for its store before the page goes out without what is missing. */
export const STORE_BUDGET_MS = 1000;

async function waitForStore(store: Store, routeName: string): Promise<void> {
  try {
    await withTimeout(routeName, STORE_BUDGET_MS, () => store.settled());
  } catch (error) {
    // Past the budget the page goes out with what the store holds; the
    // browser loads the rest when the hooks run on hydration.
    if (!(error instanceof LoaderTimeout)) {
      throw error;
    }
  }
}
```

On the server:

- A hook that throws, and a load it returned that rejects other than with the hook's own abort, go to the router's logger, as in the browser ([Error Handling](#error-handling)): the navigation commits, and the server goes on answering requests.
- A request is closed when its `signal` aborts. `createRequestScope` then stops the request's router, and `stop()` aborts the hooks' signals: a load that observes its signal stops, and the wait for the store ends; a load that ignores it keeps the wait going until it settles or the deadline passes. The server entry answers a closed request with neither a page nor an error: it asks `request.signal.aborted` in the `catch` around `start()` and again before the render.
- Only the plugins of the request are registered on `scope.router`: the request router already carries the base router's plugins. `scope.router.usePlugin(lifecyclePluginFactory())` throws `[@real-router/lifecycle-plugin] is already registered on this router — a clone already carries the plugins of its base router`, as every `@real-router/*` plugin refuses its own second registration. Core does not recognize the repeat of a third-party plugin as a repeat: a plugin has no name, so to core the second instance is a different plugin. The repeat is refused only by the plugin itself — with a mark of the routers it runs on, as [Writing a Custom Plugin](./plugin-architecture#writing-a-custom-plugin) shows — or by core, when the first instance already holds what core gives one owner only: a `state.context` namespace, a router property, the same hook function (`[router] Duplicate listener`), a route name. Otherwise the repeat is accepted: hooks, subscriptions and interceptors run twice, and the second instance's guards and dependencies replace the first one's ([Repeat Registration](./usePlugin#repeat-registration)).

## See Also

- [Plugin Architecture](./plugin-architecture) — How plugins integrate with the router
- [Data Loading](./Data-Loading) — Route hooks load data into a store, on the server too
- [subscribe](./subscribe) — Global transition subscription (alternative approach)
- [leave](./leave) — Global leave subscription
- [Route](./Route) — Route configuration reference
- [Navigation Lifecycle](./navigation-lifecycle) — Full transition event sequence
- [@real-router/logger-plugin](./logger-plugin) — Development logging plugin
- [@real-router/browser-plugin](./browser-plugin) — Browser History API plugin
