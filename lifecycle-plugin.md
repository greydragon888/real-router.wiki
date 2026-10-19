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
    // `toState.search`, not in `toState.params`
    onNavigate: () => (toState) => loadServices(toState.search),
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
type LifecycleHook = (toState: State, fromState: State | undefined) => void;
type LifecycleHookFactory<Dependencies extends DefaultDependencies = DefaultDependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => LifecycleHook;
```

Route fields (`onNavigate`, `onEnter`, `onStay`, `onLeave`) accept `LifecycleHookFactory` — a factory that receives the router and DI getter. The returned `LifecycleHook` is cached per route. Return values are ignored.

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

Each hook field is a **factory function** `(router, getDependency) => LifecycleHook`. The factory runs once per route; the returned hook is cached and reused. When you don't need DI, omit the factory params:

```typescript
// Without DI:
onEnter: () => (toState) => { console.log("entered", toState.name); }

// With DI:
onEnter: (router, getDependency) => (toState) => {
  const api = getDependency("api");
  api.trackPageView(toState.name);
}
```

## 4. Lifecycle Hooks

| Plugin Hook                 | Implemented | Description                                     |
| --------------------------- | ----------- | ----------------------------------------------- |
| `onStart`                   | ❌          |                                                 |
| `onStop`                    | ❌          |                                                 |
| `onTransitionStart`         | ❌          |                                                 |
| `onTransitionLeaveApprove`  | ❌          |                                                 |
| `onTransitionSuccess`       | ✅          | Calls `onLeave` on the route being left, then `onEnter` / `onStay` on the target route, plus `onNavigate` (orthogonal) |
| `onTransitionError`         | ❌          |                                                 |
| `onTransitionCancel`        | ❌          |                                                 |
| `teardown`                  | ✅          | Removes the route-tree change subscription      |

### Route-Level Hook Semantics

| Hook         | Fires when                              | Router event                 | Route checked    |
| ------------ | --------------------------------------- | ---------------------------- | ---------------- |
| `onNavigate` | Any successful navigation to the route  | `TRANSITION_SUCCESS`         | `toState.name`   |
| `onEnter`    | Route is entered                        | `TRANSITION_SUCCESS`         | `toState.name`   |
| `onStay`     | Same route, either channel changed      | `TRANSITION_SUCCESS`         | `toState.name`   |
| `onLeave`    | A navigation away from the route commits | `TRANSITION_SUCCESS`        | `fromState.name` |

### Orthogonal dispatch

`onEnter` / `onStay` / `onNavigate` fire **independently** based on their own conditions — they do not override each other. On entry, both `onEnter` and `onNavigate` fire. On same-route param change, both `onStay` and `onNavigate` fire. Each hook is composable.

```typescript
{
  name: "chat",
  path: "/chat/:roomId",
  onEnter: () => () => connectWebSocket(),   // entry-only setup
  onNavigate: () => () => loadMessages(),    // every navigation (including entry)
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
        ├── onLeave(toState, fromState) on fromState.name
        ├── onEnter(toState, fromState) on toState.name
        └── onNavigate(toState, fromState) on toState.name
```

Every hook runs on the commit. A navigation that does not commit — refused by a guard, cancelled, or failed — runs none of them, so a route the user stays on is never cleaned up. When `onLeave` runs, `router.getState()` already returns the target; the route being left is the hook's `fromState`. Work that has to happen before the commit, or be undone when the navigation does not commit, belongs in [`router.subscribeLeave()`](./leave): its listeners, awaited ones included, run before `onLeave`, and their `signal` aborts when the navigation does not commit.

For same-route navigation (either channel changed):

```
navigate("sameRoute", { id: "2" })          // path channel
navigate("sameRoute", { id: "1" }, { page: "2" })   // query channel — same hook
    │
    └── TRANSITION_SUCCESS
        └── onStay(toState, fromState) on toState.name
```

The discriminator is the route **name**, not which bag changed: measured, a
query-only navigation on `/list/:section?page` fires `onStay` + `onNavigate`,
exactly as a path-param change does.

Note: `onLeave` does **not** fire for same-route navigation.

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
        └── Call hook(toState, fromState)
```

## 6. Behavior

### Leaf Route Only

Hooks fire only for the **leaf route** (`toState.name` / `fromState.name`), not for parent segments. Navigation from `home` to `users.view` calls `onLeave` on `home` and `onEnter` on `users.view` — not on `users`.

### Error Handling

Each hook is invoked with **per-hook exception isolation**: a throwing hook is caught and re-thrown **asynchronously** via `queueMicrotask`. The router continues operating — transitions are never blocked by hook errors — and, crucially, a throwing hook never swallows a *later* hook of the same transition: a throwing `onLeave`, `onEnter` or `onStay` still lets the hooks after it fire, `onNavigate` among them (the orthogonality invariant). The error surfaces to global error handlers as an async uncaught error, keeping the developer signal visible without aborting hook dispatch. The isolation covers a throwing hook **factory** too — a failing DI init at compile time: the compile runs inside the same `try`, so a factory throw is re-thrown on the same async channel and never swallows `onNavigate`; a failed compile is not cached, so the factory retries on each navigation.

### Edge Cases

| Scenario                              | Behavior                                  |
| ------------------------------------- | ----------------------------------------- |
| Route without hooks                   | No-op, no errors                          |
| Non-function value in hook field      | Silently skipped (`typeof` check)         |
| Initial `router.start()`             | `onEnter` fires with `fromState = undefined` |
| `onLeave` on initial start           | Does not fire (no previous route)         |
| Hook (or its factory) throws an error | Isolated and re-thrown asynchronously (`queueMicrotask`); transition continues, sibling hooks of the same transition still fire (`onNavigate` not swallowed) |
| Navigation refused, cancelled or failed | No hook fires, `onLeave` included — the user stays on the route |
| `navigateToNotFound()` from a route   | `onLeave` fires for the route being left  |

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
    onNavigate: () => (toState) => {
      // Fires on entry AND on filter/sort/pagination changes.
      // Query-declared names live in `toState.search`; `toState.params`
      // carries the path slots (none on this route).
      loadServices(toState.search);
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

### Cleanup on Leave

```typescript
const routes: Route[] = [
  {
    name: "editor",
    path: "/editor/:docId",
    onLeave: () => () => {
      autosaveTimer.clear();
      webSocket.disconnect();
    },
  },
];
```

### React to Param Changes

```typescript
const routes: Route[] = [
  {
    name: "userView",
    path: "/users/:id",
    onStay: () => (toState) => {
      userStore.loadUser(toState.params.id);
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

Share common logic via `onNavigate`, add entry-only setup via `onEnter`. Both fire on entry (orthogonal dispatch); on param-change, only `onNavigate` fires because `onStay` is not defined.

```typescript
const routes: Route[] = [
  {
    name: "chat",
    path: "/chat/:roomId",
    onEnter: () => (toState) => chatSocket.connect(toState.params.roomId), // entry-only setup
    onNavigate: () => (toState) => loadMessages(toState.params.roomId),    // every navigation, incl. entry
    onLeave: () => () => chatSocket.disconnect(),
  },
];
```

## See Also

- [Plugin Architecture](./plugin-architecture) — How plugins integrate with the router
- [subscribe](./subscribe) — Global transition subscription (alternative approach)
- [leave](./leave) — Global leave subscription
- [Route](./Route) — Route configuration reference
- [Navigation Lifecycle](./navigation-lifecycle) — Full transition event sequence
- [@real-router/logger-plugin](./logger-plugin) — Development logging plugin
- [@real-router/browser-plugin](./browser-plugin) — Browser History API plugin
