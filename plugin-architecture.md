# Plugin Architecture

Plugins are the primary extension point in real-router. They observe the router lifecycle and react to events — URL synchronization, logging, analytics, and more. Unlike [guards](./guards), which make decisions about whether navigation should proceed, plugins are notified _after_ those decisions are made. They can't block or redirect; they respond.

This separation keeps the core transition pipeline clean. Guards own the "should we go?" question. Plugins own the "we went, now what?" work.

## What Are Plugins?

A plugin is a plain object with optional lifecycle methods. Each method corresponds to a router event. When the router starts, stops, or completes a navigation, it calls the matching method on every registered plugin.

The factory pattern wraps that object: instead of passing a plugin directly, you pass a function that _creates_ the plugin. The factory receives the router instance and a dependency getter, so the plugin can access both the router's state and any services your app has registered.

```typescript
import type { PluginFactory } from "@real-router/core";

const analyticsPlugin: PluginFactory = (router, getDependency) => {
  return {
    onTransitionSuccess(toState, fromState, opts) {
      console.log(`Navigated to ${toState.name}`);
    },
  };
};

router.usePlugin(analyticsPlugin);
```

Plugins are global — they receive events for every navigation, regardless of which route is involved. That's the right tool for cross-cutting concerns. For per-route logic, use guards instead.

Falsy values (`undefined`, `null`, `false`) are silently skipped, so conditional registration works inline:

```typescript
router.usePlugin(
  browserPluginFactory(),
  __DEV__ && validationPlugin(),
  hasConsent && analyticsPlugin,
);
```

See [usePlugin](./usePlugin) for registration details, limits, and error handling.

## Plugin Lifecycle Hooks

All eight hooks are optional. Implement only what you need.

| Hook                       | Signature                                                                                | When it fires                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `onStart`                  | `() => unknown`                                                                          | Once per `router.start()`, before its first navigation and whatever that ends with; not when the router is stopped or disposed while a start interceptor waits before `next()` |
| `onStop`                   | `() => unknown`                                                                          | When the router stops: `stop()`, `dispose()`, or a `start()` that begins anew       |
| `onTransitionStart`        | `(toState: State, fromState?: State) => unknown`                                         | At the beginning of navigation, before guards run                                   |
| `onTransitionLeaveApprove` | `(toState: State, fromState?: State) => unknown`                                         | After deactivation guards pass, before activation guards run (LEAVE_APPROVED phase) |
| `onTransitionSuccess`      | `(toState: State, fromState: State \| undefined, opts: NavigationOptions) => unknown`    | After successful navigation, state already updated                                  |
| `onTransitionError`        | `(toState: State \| undefined, fromState: State \| undefined, err: RouterError \| Error) => unknown` | When navigation fails, or is refused before it starts                               |
| `onTransitionCancel`       | `(toState: State, fromState?: State) => unknown`                                         | When a navigation is cancelled — by a newer navigation or `navigateToNotFound()`, `stop()` / `dispose()`, an aborted `opts.signal`, or a guard or `subscribeLeave` listener that cancels it quietly |
| `teardown`                 | `() => unknown`                                                                          | When the plugin is removed via the unsubscribe function or `router.dispose()`       |

A few things worth noting:

**`onTransitionSuccess` receives three arguments.** The third, `opts`, carries the `NavigationOptions` from the original `navigate()` call — the [browser-plugin](./browser-plugin) uses it to decide whether to push or replace the history entry. Custom keys survive the round trip, which is how [memory-plugin](./memory-plugin) recognises its own restore commit.

**It is never the application's own object, and it is frozen.** The router copies the bag once, where it first receives it, and every hook on every navigation gets that copy. Two consequences worth knowing:

- **Writing to it throws.** Annotating the hook argument — `opts.handled = true`, to pass a flag from one plugin to the next — throws on every navigation alike, and never reaches the application's own options literal. Use [`state.context` and `claimContextNamespace()`](#state-context-and-claimcontextnamespace) for plugin-to-plugin data; that channel exists for it.
- **`opts.signal` is absent.** The signal is an input to the navigation rather than part of what was committed, and by the time this hook fires there is nothing left to cancel.

Only the bag's **own enumerable** keys are carried over. An option supplied through the prototype chain (`Object.create(base)`), defined as non-enumerable, or answered by a `Proxy` whose target does not actually hold it, is not supported input. See [NavigationOptions](./NavigationOptions).

**`onTransitionLeaveApprove` fires between deactivation and activation.** `router.getState()` still returns the current route at this point, so it is the place for departure work that reads the page being left and is safe to repeat — saving a scroll position, say. The departure is tentative: a subsequent `canActivate` guard can still block the navigation, or it can be cancelled, and the user then stays on the route with the side-effects already run. Saving a scroll position is idempotent; aborting a fetch is not — the aborted load is not restarted. Run such work on the commit (`onTransitionSuccess`, where [`@real-router/lifecycle-plugin`](./lifecycle-plugin) runs `onLeave`), or use [subscribeLeave()](./leave) and undo it when its `signal` aborts.

**`onTransitionSuccess` can fire without a preceding `onTransitionStart`.** `navigateToNotFound()`, a `start()`, a Back or a Forward that opens a not-found page, and the revalidation after [`replace()`](./replaceRoutes) commit a state directly, with no `onTransitionStart` before it. The `opts` parameter has `replace: true` and no `signal`; a revalidation's has `revalidate: true` too. A plugin that pairs a start with its end — a timer, a console group — takes a success for that end only when its `toState.context` is the one `onTransitionStart` received; the [navigation-duration recipe](./recipes#analytics) does exactly that.

**`onTransitionError` receives `toState: State | undefined`.** A navigation that fails before the router has a state for it reports none: an unknown route name, a missing path param, a `forwardTo`, `encodeParams` or `default*` callback that throws, a URL no route matches. Your error handler needs to account for that. `createErrorSource` from `@real-router/sources` subscribes to `onTransitionError` events to power [RouterErrorBoundary](./RouterErrorBoundary).

**`onTransitionError` receives what failed the navigation: `err` is `RouterError | Error`.** A refusal of the router — a guard that does not answer `true`, `SAME_STATES`, an unknown route — is a `RouterError` with a `code`. An error your code throws, in a guard or a codec, arrives as it was thrown, with its own class and fields, and a thrown value that is no `Error` arrives as the `cause` of one. Ask `err instanceof RouterError` before you read `code`.

**`onTransitionError` can fire without a preceding `onTransitionStart` — and while another transition is in flight.** A navigation refused before it starts (`SAME_STATES` or an unknown route name, for instance) and a URL a plugin could not open with [`readPath`](./readPath) are reported here too, and nothing keeps them from arriving while a transition is still pending. Every event of a transition carries a `toState` with that transition's `context` — the object `onTransitionStart` received, or the committed copy of it — while a refusal's `toState` is `undefined` or a state with a `context` of its own. A plugin that tracks the transition in flight — a loading indicator, a timer, a console group — ends it only on an error whose `toState.context` is the one `onTransitionStart` received; the [loading-indicator recipe](./recipes#with-vanilla-js-plugin) does exactly that.

**Synchronous navigation from a hook is banned.** A **synchronous** `router.navigate()` (or `navigateToDefault` / `navigateToState` / `navigateToNotFound`) called from inside ANY `onTransition*` handler throws `RouterError(REENTRANT_NAVIGATION)` — plugin hooks subscribe to the same transition events as `router.subscribe`, so the reentrancy ban applies to them identically. The throw is surfaced **non-fatally** via `onListenerError`, so a naive auth-redirect (`onTransitionError` → synchronous `router.navigate("login")`) **silently never redirects**. Defer instead — `queueMicrotask`, `await`, or `.then()` on the settled promise:

<!-- doc-code: skip — a wrong and a correct version of one plugin hook, outside the plugin object -->
```typescript
// WRONG — throws REENTRANT_NAVIGATION, the redirect is silently dropped
onTransitionError(toState, fromState, err) {
  if (err instanceof RouterError && err.code === "CANNOT_ACTIVATE") router.navigate("login");
}

// CORRECT — defer past the settled transition (FSM is READY again)
onTransitionError(toState, fromState, err) {
  if (err instanceof RouterError && err.code === "CANNOT_ACTIVATE") {
    queueMicrotask(() => router.navigate("login"));
  }
}
```

The same rule governs `router.subscribe` / `subscribeLeave` listeners (they are transition listeners too), and it covers a restart: `router.stop()` from a hook is allowed, a `router.start()` after it throws `REENTRANT_NAVIGATION`.

**And from an INTERCEPTOR too.** The same ban covers the other side of the announce: a `forwardState` interceptor, a route's `encodeParams` or dynamic `forwardTo` callback, and the `defaultRoute` / `defaultParams` / `defaultSearch` callbacks all run _while a navigation is being prepared_, before any event is emitted. A navigation started from there throws `REENTRANT_NAVIGATION` synchronously — it would otherwise commit underneath the outer one and shift that transition's `fromState`. Defer with `queueMicrotask` exactly as above. A **guard** the transition runs is not affected (it runs after the announce, so the guard-redirect stays an ordinary supersede) — a `canDeactivate` guard `navigateToNotFound()` consults is, since that door commits from the state it read before asking — and neither is `matchPath()` (same interceptor chain, but it prepares no navigation) — which is also why a route's **`decodeParams` is not covered**: it serves the URL→state direction and runs from `matchPath` alone, so a `navigate()` there is an ordinary navigation, not a reentrant one.

**And `onStart` cannot navigate either — by the SAME ban.** `onStart` runs after `start()` has reached `READY` but *before* the start navigation commits, so `getState()` is still `undefined` while the boot still owes a commit. A navigation started there would run to completion and announce `TRANSITION_SUCCESS`, which the boot then overwrites — handing every subscriber a state that stops being true one tick later. `$start` is a counted dispatch like every transition event, so all four doors — `navigate` / `navigateToDefault` / `navigateToState` / `navigateToNotFound` — and a `start()` after `stop()` **throw `REENTRANT_NAVIGATION` synchronously** there, and the same holds for a raw `addEventListener(events.ROUTER_START)` listener. Inside a hook the throw is isolated to `logger.error` (see below), so the router still starts and you get a stack pointing at the offending line. Register listeners in `onStart`, and do the navigating after `start()` settles — or defer with `queueMicrotask`. A guard of the start navigation is unaffected: the classic redirect from `canActivate` still works. A **start interceptor** is the one part of the start window outside the ban (it runs before any emit); there the FSM table refuses instead, with `NOT_STARTED` and a message naming the boot window. A `stop()` + `start()` from a start interceptor is not refused: once `stop()` has returned the machine to IDLE, the table admits a start.

**A throwing or rejecting hook is isolated, not fatal.** Plugin hooks are raw event listeners, so a failure in one hook never breaks the router or the other plugins' hooks. Both a **synchronous** `throw` and an **`async` hook that rejects** are caught and routed to the router's error sink (`logger.error` / `onListenerError`); the router still starts / completes the transition. Nothing waits for an `async` hook: the router goes on once the hook has returned its promise, so `start()` can resolve before an `async onStart()` settles. In particular, a rejecting `async onStart()` does not escape as a Node `unhandledRejection` (which would terminate the process under Node's default `--unhandled-rejections=throw`) — but because the rejection is swallowed into the log, **a hook cannot signal failure by throwing/rejecting**. If a hook does async work whose failure matters, handle it inside the hook (`try/catch`, `.catch()`); don't rely on the rejection propagating.

<!-- doc-code: skip — a plugin hook, outside the plugin object -->
```typescript
// The rejection is isolated to logger.error — the router still starts.
// It does NOT abort start() or surface to the caller of router.start().
onStart() {
  void loadCriticalConfig().catch((err) => {
    // handle it HERE — the router won't see this rejection
    reportBootFailure(err);
  });
}
```

**`onStart` won't fire if the router is already running.** Register plugins before calling `router.start()`. If you register after, you'll get a warning and `onStart` will be skipped.

**`teardown` is your cleanup hook.** Remove event listeners, cancel subscriptions, clear timers. It runs when the unsubscribe function returned by `usePlugin()` is called, and also when `router.dispose()` shuts everything down. On the `dispose()` path the committed state is already gone by the time it runs — see the note on reading state below. Nothing waits for a Promise `teardown` returns: a throw, or a rejection of that Promise, is logged through `logger.error`, the same as for a hook.

### Navigation Call Timeline

This diagram shows when each plugin hook fires during a typical navigation:

```mermaid
sequenceDiagram
    participant App
    participant Router
    participant Guards
    participant Plugin

    App->>Router: router.navigate("users.profile", params)
    Router->>Plugin: onTransitionStart(toState, fromState)
    Router->>Guards: run deactivation guards
    Guards-->>Router: deactivation passed
    Router->>Plugin: onTransitionLeaveApprove(toState, fromState)
    Note over Router,Plugin: LEAVE_APPROVED phase — departure confirmed,<br/>state not yet changed, subscribeLeave() fires here
    Router->>Guards: run activation guards
    Guards-->>Router: activation passed
    Router->>Router: setState(toState)
    Router->>Plugin: onTransitionSuccess(toState, fromState, opts)
    Router-->>App: Promise resolves with toState

    Note over Router,Plugin: On guard failure or error:
    Router->>Plugin: onTransitionError(toState?, fromState, err)
    Router-->>App: Promise rejects with err

    Note over Router,Plugin: On concurrent navigation:
    Router->>Plugin: onTransitionCancel(toState, fromState)
```

The router calls `onTransitionStart` before guards run, so the plugin sees the _intent_ to navigate. By the time `onTransitionSuccess` fires, the state is already committed — `router.getState()` returns the new state.

### Order Between Plugins: Writers Before Readers

Every `onTransitionSuccess` hook and every `router.subscribe` listener gets the same frozen `toState`, in the order the listeners were registered. Two things change while that dispatch runs:

- **The history entry.** On a navigation the router starts, the URL plugins — [browser-plugin](./browser-plugin), [hash-plugin](./hash-plugin), [navigation-plugin](./Navigation-Plugin) — write the new entry in their own `onTransitionSuccess`, and [memory-plugin](./memory-plugin) moves its stack there. A listener that runs before the URL plugin reads the previous entry from `location` and `navigation.currentEntry`, and a `document.title` it sets is set while that entry is still current. While a traversal the plugin started travels — its return after a refusal, or `traverseToLast()` under navigation-plugin — it holds that write until the traversal lands, so every listener reads the previous entry.
- **`toState.context`.** `toState` is frozen; its `context` is not. A plugin that writes its namespace in `onTransitionSuccess` — see [Built-in Context Namespaces](#built-in-context-namespaces) — writes it at its own turn, so a listener that runs before it finds no such namespace.

So a plugin that writes goes before the plugins that read what it writes: the URL plugin before a plugin whose `onTransitionSuccess` reads `location` or `state.context.url`, a plugin that claims a namespace before the plugins that read that namespace. A framework adapter's subscription is registered when the adapter is set up; set the adapter up after `usePlugin`, and its subscribers see every write the URL plugin makes at its turn; one it holds for a traversal in flight lands after them.

What the screen shows for the new route — the document title among it — belongs to the view layer, not to a plugin. In React 19 that is a [`<title>`](https://react.dev/reference/react-dom/components/title) rendered from the screen component; React renders it after the transition's listeners have run.

## Plugin Factory Pattern and Dependencies

The factory signature is:

```typescript
type PluginFactory<
  Dependencies extends DefaultDependencies = DefaultDependencies, // DefaultDependencies = object
> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => Plugin;
```

Both parameters are always available. The factory runs once at registration time, not on every navigation. That's the right place to capture references, set up closures, and store anything the plugin needs across its lifetime.

### Why a Factory?

A plain object can't access the router or your app's services. The factory solves that by receiving both at creation time. The returned plugin object is then frozen — you can't modify it after registration.

### Accessing Dependencies

`getDependency` retrieves values registered with [setDependency](./setDependency). It's typed against your `Dependencies` generic, so TypeScript knows what each key returns.

```typescript
import { RouterError } from "@real-router/core";
import type { PluginFactory } from "@real-router/core";

interface AppDependencies {
  analytics: AnalyticsService;
}

const analyticsPlugin: PluginFactory<AppDependencies> = (
  router,
  getDependency,
) => {
  // Captured once at registration time
  const analytics = getDependency("analytics");

  return {
    onStart() {
      analytics.init();
    },

    onTransitionSuccess(toState, fromState, opts) {
      analytics.pageView({
        route: toState.name,
        params: toState.params,
        previousRoute: fromState?.name,
      });
    },

    onTransitionError(toState, fromState, err) {
      analytics.trackError({
        attempted: toState?.name,
        error: err instanceof RouterError ? err.code : err.name,
      });
    },

    teardown() {
      analytics.flush();
    },
  };
};
```

See [getDependency](./getDependency) and [setDependency](./setDependency) for the dependency injection API.

## Writing a Custom Plugin

The conceptual shape of a plugin follows from what you want to observe. Most plugins care about one or two hooks.

**Tracking page views** belongs in `onTransitionSuccess`. By that point, the navigation is complete and `toState` reflects where the user actually landed. Use `fromState` to detect the first navigation (it's `undefined` on the initial load).

**Cleaning up** belongs in `teardown`. If your plugin adds event listeners, holds timers, or maintains subscriptions, `teardown` is where you remove them. The router calls it exactly once, whether the plugin is removed explicitly or the router is disposed.

**Accessing current state** is straightforward — the router instance passed to the factory has the full public API. Call `router.getState()` in any of your plugin's hooks to read the current state.

⚠️ **One exception: `teardown` on the `dispose()` path.** The router zeroes its committed state as part of shutting down, and that happens _before_ plugins are torn down — so `router.getState()` inside `teardown` returns `undefined` when the router is being disposed. (After a plain `usePlugin()` unsubscribe on a live router it still returns the current state.) If your cleanup needs to know where the user ended up — flushing an analytics event, persisting a scroll position — capture the state in `onTransitionSuccess` and read your own copy in `teardown`.

⚠️ **On the same path, a call that changes the router throws.** The router is disposed by the time `teardown` runs, so removing a guard through `getLifecycleApi`, removing a route through `getRoutesApi` and `setRootPath` throw `DISPOSED`, and the router logs a throw that leaves `teardown` as `Error during cleanup`. `dispose()` clears the guards and the routes itself. A plugin that removes its guards in `teardown` — a plain unsubscribe needs it — catches `DISPOSED` around them:

```typescript
import { errorCodes, RouterError } from "@real-router/core";
import { getLifecycleApi } from "@real-router/core/api";

import type { PluginFactory } from "@real-router/core";

const guardedRoutes = ["admin", "billing"];

export const accessPluginFactory: PluginFactory = (router) => {
  const lifecycle = getLifecycleApi(router);

  for (const name of guardedRoutes) {
    lifecycle.addActivateGuard(name, guardFactory);
  }

  return {
    teardown() {
      try {
        for (const name of guardedRoutes) {
          lifecycle.removeActivateGuard(name);
        }
      } catch (error) {
        // On dispose(): the router drops the guards itself.
        if (
          !(error instanceof RouterError) ||
          error.code !== errorCodes.ROUTER_DISPOSED
        ) {
          throw error;
        }
      }
    },
  };
};
```

**Handling errors gracefully** means checking `toState` for `undefined` in `onTransitionError`. A failure before the transition starts, such as an unknown route or a `forwardTo` callback that throws, has no target state, so guard against that before accessing `toState.name`.

**Reacting to specific routes leaving or entering** requires choosing the right hook for each direction:

**Leave logic** belongs in `onTransitionLeaveApprove(toState, fromState?)` or `router.subscribeLeave()`. Both fire after deactivation guards pass but before activation guards run — the callback executes when departure is **approved**, but tentative: an activation guard can still reject (or the target route be removed mid-transition), so use the `subscribeLeave` payload `signal` to roll back non-idempotent effects. At this point `router.getState()` still returns the current route, so scroll positions, form state, and DOM are all intact.

**Enter logic** belongs in `onTransitionSuccess(toState, fromState?)`. By that point the state has changed and `toState.transition.segments` tells you exactly which segments were activated.

This separation keeps decision (guards) and side-effect (leave/enter hooks) apart — no more mixing the two in a single guard function.

```typescript
// Segments of a route name, outermost first: "users.profile" → ["users", "users.profile"]
const segmentsOf = (name: string): string[] =>
  name.split(".").map((_, i, parts) => parts.slice(0, i + 1).join("."));

const routeReactionsPlugin: PluginFactory = (router) => {
  const leaveHandlers = new Map<
    string,
    (toState: State, fromState?: State) => void
  >();
  const enterHandlers = new Map<
    string,
    (toState: State, fromState?: State) => void
  >();

  // Register per-route reactions
  leaveHandlers.set("users.profile", (toState, fromState) => {
    analytics.track("left_profile", { userId: fromState?.params.id });
  });

  enterHandlers.set("admin.dashboard", (toState) => {
    dashboardStore.prefetch(toState.params);
  });

  return {
    onTransitionLeaveApprove(toState, fromState) {
      // Departure approved, still tentative — run leave side-effects that
      // are safe to repeat.
      // toState carries the default transition, whose segments are empty —
      // the real ones arrive on the state the commit builds. So the segments
      // being left are derived from the names here (a param change on a
      // segment that stays is not a departure in this sketch), innermost
      // first like transition.segments.deactivated.
      const staying = new Set(segmentsOf(toState.name));
      const deactivated = fromState
        ? segmentsOf(fromState.name)
            .filter((segment) => !staying.has(segment))
            .reverse()
        : [];
      for (const segment of deactivated) {
        leaveHandlers.get(segment)?.(toState, fromState);
      }
    },

    onTransitionSuccess(toState, fromState) {
      // State has changed — run enter side-effects
      const { activated } = toState.transition.segments;
      for (const segment of activated) {
        enterHandlers.get(segment)?.(toState, fromState);
      }
    },
  };
};
```

A minimal but complete example:

```typescript
import { RouterError } from "@real-router/core";
import type { PluginFactory } from "@real-router/core";

const pageTrackingPlugin: PluginFactory<{ tracker: Tracker }> = (
  router,
  getDependency,
) => {
  const tracker = getDependency("tracker");
  let cleanupFn: (() => void) | undefined;

  return {
    onStart() {
      // Set up any listeners that need the router to be running
      cleanupFn = tracker.onSessionEnd(() => {
        const state = router.getState();
        if (state) tracker.recordFinalRoute(state.name);
      });
    },

    onTransitionSuccess(toState, fromState, opts) {
      tracker.recordPageView(toState.name, {
        isFirstLoad: fromState === undefined,
        replaced: opts.replace ?? false,
      });
    },

    onTransitionError(toState, fromState, err) {
      if (toState) {
        tracker.recordFailedNavigation(
          toState.name,
          err instanceof RouterError ? err.code : err.name,
        );
      }
    },

    teardown() {
      cleanupFn?.();
    },
  };
};
```

**Refusing a second registration** is the plugin's own job. The router does not recognize a second instance of your plugin as a repeat — a plugin has no name, so to the router it is another plugin — and accepts it unless the first instance already holds what the router gives one owner only: a `state.context` namespace, a router property, the same hook function, a route name. Otherwise both instances run, and their hooks fire twice. A clone is where this goes unseen: [`cloneRouter`](./clone) re-runs the base router's plugin factories, so a clone already carries every plugin of its base, and a `usePlugin` of one of them on the clone is that repeat. Every `@real-router/*` plugin refuses it with a mark of the routers it is registered on, and yours can do the same: check the mark in the factory before anything is registered, add the router after the last call that may throw, and delete it in `teardown`.

```typescript
import type { PluginFactory } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const REGISTERED = new WeakSet<object>();

export const auditPluginFactory = (): PluginFactory => (router) => {
  // Before anything is registered, so a refused repeat leaves nothing behind
  if (REGISTERED.has(router)) {
    throw new Error(
      "[audit-plugin] already runs on this router — a clone carries the plugins of its base router",
    );
  }

  // Throws when another plugin holds the namespace
  const claim = getPluginApi(router).claimContextNamespace("audit");

  // After the last call that may throw, so a throw in the factory leaves no mark
  REGISTERED.add(router);

  return {
    onTransitionSuccess(toState) {
      claim.write(toState, { at: Date.now() });
    },
    teardown() {
      claim.release();
      // After an unsubscribe, the router takes the plugin again
      REGISTERED.delete(router);
    },
  };
};
```

### Checklist

Before you ship a plugin, check it against three rules:

1. **One contract, one executor.** On a router, a route-config field, a `state.context` namespace and a router extension belong to the plugin that declares them: only that plugin runs the field, writes the namespace or defines the extension, and other plugins may read them. The router refuses a second claim of a namespace and a second `extendRouter` of a key. It does not stop a direct write to `state.context` or a run of another plugin's route-config field, so write a namespace only through your claim and run only the fields your plugin declares.
2. **Isomorphic by default.** A plugin works the same in every environment — a browser, a server, a terminal app — and reads none of it: no `window`, `document`, `process` or `console`. What depends on the environment — whether anyone waits for the work, what is serialized, where an error lands — belongs to the application's entry point. Rather than decide it in the plugin, hand the entry point a handle it can act on, such as a promise it can await: the one `router.start()` returns when your [`start` interceptor](#intercepting-start) awaits the work, or one you expose with `extendRouter`. Write diagnostics to the router's logger — `getPluginApi(router).logger.warn("my-plugin", message)` — so that the router's [`logger` option](./RouterOptions#logger) decides where they go. The exception is an environment-specific plugin, whose work is an environment API — the URL and its history, DOM events, the host console — or server rendering and hydration. Where such a plugin needs a capability of its environment, it checks the capability itself and decides what to do without it: it stays empty, works through a stand-in, or refuses with an error.
3. **The start phase is an explicit fact.** A start that hydrates is the one `hydrateRouter` runs. To tell it apart, call [`getHydrationState(router)`](./ssr-utils#gethydrationstaterouter) in your [`start` interceptor](#intercepting-start) — it returns `null` outside a hydration — rather than reading the environment.

## Built-in Plugins

Three plugins ship with real-router, each demonstrating a different use of the lifecycle hooks:

**[Browser Plugin](./browser-plugin)** (`@real-router/browser-plugin`) — Synchronizes router state with the browser's History API. Uses `onStart` to set up `popstate` listeners, `onTransitionSuccess` to call `pushState`/`replaceState`, and `teardown` to remove listeners and restore the original `router.start` method. Also adds `buildUrl`, `matchUrl`, `urlToPath`, `getLocation`, `holdAddress`, and `replaceHistoryState` to the router instance.

**[Logger Plugin](./logger-plugin)** (`@real-router/logger-plugin`) — Logs all router events to the console for debugging. Implements every hook to give a complete picture of what the router is doing during development.

**[Persistent Params](./persistent-params-plugin)** (`@real-router/persistent-params-plugin`) — Automatically carries specified query parameters across navigations. Useful for locale, theme, or debug flags that should survive route changes without being passed manually every time.

## Config-Driven Plugins

Real-Router preserves all custom fields from route definitions. Plugins access them via `getRouteConfig()` on the Plugin API, enabling a powerful pattern: **the route config becomes the single source of truth** for data loading, permissions, and any other concern.

### getRouteConfig

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getPluginApi } from "@real-router/core/api";

const { getRouteConfig } = getPluginApi(router);

getRouteConfig(routeName: string): Record<string, unknown> | undefined
```

Returns the custom (non-standard) fields for a route. Standard fields — every member the `Route` type declares: `name`, `path`, `canActivate`, `canDeactivate`, `forwardTo`, `defaultParams`, `defaultSearch`, `encodeParams`, `decodeParams`, `children` — are excluded, so only your custom fields are returned. Read a route's own config through `getRoutesApi(router).get(name)` instead.

Returns `undefined` if the route does not exist or has no custom fields.

### Example: Route Config as Application Blueprint

```typescript
import { createRouter } from "@real-router/core";
import { getLifecycleApi, getPluginApi } from "@real-router/core/api";
import type { PluginFactory, Route, State } from "@real-router/core";

type LoadData = (state: State, api: Api) => Promise<unknown>;
type Cleanup = (store: Store) => void;

interface Dependencies {
  api: Api;
  store: Store;
  auth: Auth;
}

const routes: Route<Dependencies>[] = [
  {
    name: "dashboard",
    path: "/dashboard",
    loadData: (state: State, api: Api) => api.getDashboardStats(),
    cleanup: (store: Store) => store.dashboard.reset(),
    requiredRole: "user",
  },
  {
    name: "admin",
    path: "/admin",
    loadData: (state: State, api: Api) => api.getAdminData(),
    requiredRole: "admin",
  },
];

// Generic data loading plugin — no hardcoded route names
const dataPlugin: PluginFactory<Dependencies> = (router, getDep) => {
  const { getRouteConfig } = getPluginApi(router);

  return {
    onTransitionSuccess(toState, fromState) {
      // A custom field reads back as `unknown` — the plugin names the type it expects.
      if (fromState) {
        const cleanup = getRouteConfig(fromState.name)?.cleanup as
          Cleanup | undefined;

        cleanup?.(getDep("store"));
      }

      // The whole state — both the path params and the query reach the loader
      const loadData = getRouteConfig(toState.name)?.loadData as
        LoadData | undefined;

      loadData?.(toState, getDep("api"));
    },
  };
};

const router = createRouter(routes, {}, { api, store, auth });
router.usePlugin(dataPlugin);

// One guard per route, reading that route's requiredRole — getDep is typed by
// the router's dependency map
const lifecycle = getLifecycleApi(router);
for (const { name } of routes) {
  lifecycle.addActivateGuard(name, (router, getDep) => () => {
    const { getRouteConfig } = getPluginApi(router);
    const required = getRouteConfig(name)?.requiredRole as string | undefined;
    return !required || getDep("auth").hasRole(required);
  });
}
```

Adding a route to `routes` with data loading and access control is a single config entry — no plugin code changes needed. A guard runs when its route is entered: a route nested under a guarded one is covered by its parent's guard, and a route added later with [`getRoutesApi(router).add()`](./addRoute) gets one only from the code that adds it. [route-meta](../tree/master/examples/web/react/route-meta) (React) registers the guards in a plugin that guards every route declaring the field, nested ones and later ones included.

See [Recipes — Config-Driven Plugins](./recipes#config-driven-plugins) for more examples.

## Plugin Interception

Beyond lifecycle hooks, plugins can intercept core router operations through `addInterceptor()` on [`getPluginApi()`](./forwardState). This is a single, unified mechanism for wrapping any interceptable method.

### addInterceptor

`addInterceptor(method, fn)` registers a wrapper around a core router method. Multiple interceptors per method execute in LIFO order (last-registered wraps first), forming an onion-layer chain. Each interceptor receives `next` (the next function in the chain) followed by the method's original arguments. Returns an `Unsubscribe` function.

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
type InterceptorFn<M> = (
  next: InterceptableMethodMap[M],
  ...args: Parameters<InterceptableMethodMap[M]>
) => ReturnType<InterceptableMethodMap[M]>;

addInterceptor<M extends keyof InterceptableMethodMap>(
  method: M,
  fn: InterceptorFn<M>,
): Unsubscribe;
```

Two methods are interceptable:

| Method         | Signature                                                 | What it affects                                                           |
| -------------- | --------------------------------------------------------- | ------------------------------------------------------------------------- |
| `forwardState` | `(routeName: string, routeParams: Params, search?: SearchParams) => SimpleState` | Navigation, state building, matching — and `router.buildPath()`, whose door runs the same chain on the caller's intent |
| `start`        | `(path?: string) => Promise<State>`                       | Router startup — lets plugins inject or transform the initial path        |

There is ONE injection seam, and its position is why. `forwardState` runs ABOVE the route-default merge, so what you write there reaches `state.search` and the URL build together. A seam below the merge would reach the URL alone — a link whose href no click reproduces — which is the divergence core retired one for.

Anything else is refused with a `TypeError` at registration, and so is a
non-function interceptor. Both are argument-shape mistakes the router cannot
report later: a name no seam reads would register cleanly and never fire, and a
non-function would throw from whichever navigation reached the seam first. The
refusal is part of core and needs no plugin.

### Intercepting forwardState

Wrap `forwardState` to inject or transform params during navigation. This affects all methods that resolve routes internally: `buildNavigationState`, `navigate`, and `matchPath` — **and `router.buildPath()`** — as well as the href every adapter's `<Link>` renders, which resolves through `forwardState` before it prints.

That last one matters for where an injection lands. `forwardState` runs ABOVE the route-default merge, so what you inject there outranks a route's `defaultSearch` — and it is the one seam every one of those doors runs, which is what makes the href a link renders and the URL a click commits one string.

**Your interceptor runs ONCE per operation.** Rendering one href invokes it once, and so does one navigation. That is worth stating because it was briefly untrue: a `<Link>` href resolved through `forwardState` and then printed through `router.buildPath()`, which runs the same chain again one door lower, so every interceptor fired twice for one href. An idempotent interceptor could not tell — a stateful one could. The href now prints through `PluginApi.buildPathResolved`, the printer that does not re-run the chain.

⚠ **Pass every argument through to `next`.** The interceptor receives `(next, routeName, routeParams, routeSearch)`, and an interceptor that calls `next(routeName, routeParams)` drops the query channel — `navigate("list", {}, { page: "2" })` then resolves to a state with no query and is rejected with `SAME_STATES` when the caller is already on that route.

```typescript
const pluginApi = getPluginApi(router);

const unsubscribe = pluginApi.addInterceptor(
  "forwardState",
  (next, routeName, routeParams, routeSearch) => {
    // Forward every argument you were handed — `routeSearch` is the query
    // channel, and dropping it silently strips the query from the navigation.
    const result = next(routeName, routeParams, routeSearch);
    return { ...result, params: { ...result.params, injected: true } };
  },
);

// Remove on teardown
unsubscribe();
```

### Intercepting start

Wrap `start` to make the path argument optional or inject a default. The [browser-plugin](./browser-plugin) uses this to read the current URL from the browser when no path is provided:

```typescript
const pluginApi = getPluginApi(router);

const unsubscribe = pluginApi.addInterceptor("start", (next, path) =>
  next(path ?? browser.getLocation()),
);
```

### Chain behavior

When multiple interceptors are registered for the same method, they compose into a chain. Each `next` call invokes the previous interceptor (or the original method if at the bottom of the chain). An interceptor can short-circuit by not calling `next`, or transform both inputs and outputs.

A short-circuiting interceptor must still return a value of the method's own type. For the **async `start`** method that is a `Promise<State>` (its own, or the one `next(...)` returns): a `start` interceptor that returns without calling `next()` and without returning a thenable (e.g. `undefined`) is a misuse — `router.start()` rejects with an actionable `TypeError` rather than crashing. A **`forwardState`** interceptor is synchronous: one that returns a thenable is refused with `TypeError: [router] Async forwardState interceptors are not supported: …`, and its promise is consumed. The call that reached the seam ends as the interceptor's own throw would — `navigate` rejects, `buildPath` and `matchPath` throw, `canNavigateTo` answers `false`.

The [persistent-params-plugin](./persistent-params-plugin) uses the `forwardState` interceptor to inject persistent params — one registration, and it covers navigation and URL building alike.

The [search-schema-plugin](./search-schema-plugin) uses the `forwardState` interceptor to validate and sanitize search (query) parameters against a [Standard Schema V1](https://github.com/standard-schema/standard-schema) object declared on the route config (`searchSchema` field). It also validates `defaultSearch` of dynamically added routes in development mode, through the routes API rather than an interceptor. Because `forwardState` is the single internal function that resolves route names and params into a state object — called during every navigation, URL matching, state building (`buildNavigationState`), `router.buildPath()` and every `<Link>` href — it is the correct single interception point for search param validation in both URL→State and State→URL directions. The `router.buildPath()` half arrived with core's href-door seam: the schema shapes a rendered href exactly as it shapes the URL a click commits.

## State Context and `claimContextNamespace`

Plugins often need to attach per-navigation metadata to the state object -- for example, the browser plugin records whether navigation came from a `popstate` event, and the navigation plugin records navigation type and direction. The **State Context** system provides a structured, conflict-free way to do this.

Every `State` object has a `context` field (always present, at least `{}`). Plugins write to it via a claim-based API that enforces exclusive ownership of namespaces.

### Claiming a Namespace

At registration time (inside the factory), a plugin calls `api.claimContextNamespace("ns")` to acquire exclusive write access to `state.context.ns`:

```typescript
import { getPluginApi } from "@real-router/core/api";

const myPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);
  const claim = api.claimContextNamespace("myData");

  return {
    onTransitionSuccess(toState) {
      claim.write(toState, { timestamp: Date.now() });
    },
    teardown() {
      claim.release();
    },
  };
};
```

### Claim Lifecycle

1. **Claim** at registration: `const claim = api.claimContextNamespace("ns")`
2. **Write** in hooks: `claim.write(state, value)` -- sets `state.context.ns = value`
3. **Release** in teardown: `claim.release()` -- allows another plugin to reclaim the namespace

### Conflict Protection

A namespace can be held by at most one claim at a time. If a second plugin tries to claim the same namespace, the router throws `CONTEXT_NAMESPACE_ALREADY_CLAIMED`:

```typescript
const claim1 = api.claimContextNamespace("navigation"); // OK
const claim2 = api.claimContextNamespace("navigation"); // throws CONTEXT_NAMESPACE_ALREADY_CLAIMED
```

After `claim1.release()`, the namespace becomes available again.

A released claim is **inert**: both `write()` and `release()` check that they are still the holder before acting, so a claim that has let go cannot overwrite the value of the plugin that re-claimed the namespace after it, nor free that plugin's hold. Both are silent no-ops -- `write()` runs from `onTransitionSuccess`, where the emitter's throw isolation would eat an error anyway.

```typescript
const a = api.claimContextNamespace("shared");

a.release();

const b = api.claimContextNamespace("shared"); // b is now the sole holder

b.write(state, "owner");
a.write(state, "stale"); // no-op -- state.context.shared stays "owner"
a.release(); // no-op -- b keeps its hold
```

Writing a namespace you do not hold is still possible through the direct escape hatch (`state.context.ns = value`); the claim was never the only door, only the owned one.

### Timing: When Are Context Writes Visible?

The timing of `claim.write()` depends on where the plugin calls it:

| Write Location        | Visible in `subscribe()` callbacks? | Visible in guards? | Example Plugin                                          |
| --------------------- | ----------------------------------- | ------------------ | ------------------------------------------------------- |
| `onTransitionStart`   | Yes                                 | Yes                | navigation-plugin (captured meta)                       |
| `onTransitionSuccess` | To those registered after the write | No                 | browser-plugin, memory-plugin, persistent-params-plugin |
| `start` interceptor   | No (fires after start resolves)     | No                 | ssr-data-plugin, rsc-server-plugin                      |
| `subscribeLeave` listener | Yes | Activation guards only | ssr-data-plugin, rsc-server-plugin (mode marker; loader result after `invalidate()`) |
| same-path `back()` / `forward()` / `go()`, no restore in flight | No (no transition event fires) | No | memory-plugin |

**Key rule:** a write in `onTransitionSuccess` is visible to the listeners registered after the writer — plugins and `subscribe()` callbacks alike — and not to those registered before it (see [Order Between Plugins](#order-between-plugins-writers-before-readers)). Writes in a `start` interceptor happen after the transition is complete but before the `start()` promise resolves to the caller -- they are **not** visible in `subscribe()` callbacks for that navigation.

### Type-Safe Context via Module Augmentation

Plugins declare their namespace type by augmenting `StateContext` from `@real-router/core/types`:

```typescript
declare module "@real-router/core/types" {
  interface StateContext {
    myData?: { timestamp: number };
  }
}
```

After augmentation, `state.context.myData` is typed. The intersection with `Record<string, unknown>` in `State.context` keeps the type open for untyped usage.

See [State -- State Context](./State#state-context) for the full list of built-in context namespaces and component usage examples.

### Built-in Context Namespaces

Six plugins ship with context support:

| Namespace          | Plugin                   | Writes In                               | Data Shape                                                               |
| ------------------ | ------------------------ | --------------------------------------- | ------------------------------------------------------------------------ |
| `navigation`       | navigation-plugin        | onTransitionStart + onTransitionSuccess | `{ navigationType, userInitiated, direction, sourceElement, info? }`     |
| `browser`          | browser-plugin           | onTransitionSuccess                     | `{ source: "popstate" \| "navigate", direction: "back" \| "forward" }`                                   |
| `memory`           | memory-plugin            | onTransitionSuccess + same-path `back()` / `forward()` / `go()` | `{ direction: "back" \| "forward" \| "navigate", historyIndex: number }` |
| `persistentParams` | persistent-params-plugin | onTransitionSuccess                     | `Params` (frozen snapshot of current persistent parameters)              |
| `data`             | ssr-data-plugin          | start interceptor + leave listener after `invalidate()` | `unknown` (loader result)                                                |
| `rsc`              | rsc-server-plugin        | start interceptor + leave listener after `invalidate()` | `ReactNode` (Server Component element, sync or async loader return)      |

## Router Extension

Beyond observing events and intercepting methods, plugins can add new properties and methods to the router instance via [`extendRouter()`](./extendRouter):

```typescript
import type { Params } from "@real-router/core";

const pluginApi = getPluginApi(router);

// extendRouter takes Record<string, unknown>, so the parameters carry their own types
const removeExtensions = pluginApi.extendRouter({
  buildUrl: (name: string, params?: Params) =>
    origin + router.buildPath(name, params),
  matchUrl: (url: string) => pluginApi.matchPath(new URL(url).pathname),
});
```

`extendRouter` assigns properties directly to the router instance. It checks for conflicts first — if any key already exists, it throws `RouterError(PLUGIN_CONFLICT)` without assigning anything. The returned function removes all added properties, and is typically called in `teardown()`.

For TypeScript support, combine with `declare module` augmentation so that `router.buildUrl(...)` type-checks without casts. See [extendRouter](./extendRouter) for the full API.

The [browser-plugin](./browser-plugin) uses `extendRouter` to add `buildUrl`, `matchUrl`, `urlToPath`, `getLocation`, `holdAddress`, and `replaceHistoryState` to the router.

## Opening a URL from a Plugin

Some plugins get a URL from outside the router — a `popstate` location, a link, a message of the host application. [`PluginApi.readPath(path)`](./readPath) reads it as `router.start()` reads its own, and `navigate()` of what it returns opens it:

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

async function onExternalNavigate(path: string) {
  try {
    await pluginApi.readPath(path).navigate({ replace: true });
  } catch {
    // Not opened, and the router has reported why
    // …restore URL, revert UI, etc. as appropriate
  }
}
```

The URL opens its route, or the not-found page under `allowNotFound: true`. Otherwise `navigate()` rejects: with `ROUTE_NOT_FOUND`, with the error a callback of the route threw on the URL, or with what refused the route itself, a guard for one. The router reports the rejection as it reports a failed `router.navigate()`, so the plugin reports nothing: `onTransitionError` hears it once, with `toState` `undefined` for a URL that gave no state, and an error the router does not expect is written to its logger.

A plugin that only looks at a URL, as [preload-plugin](./preload-plugin) does, calls `readPath(path)` and reads `state` and `refused` of the answer: nothing moves, nothing is reported, and nothing is thrown.

`@real-router/browser-plugin`, `@real-router/navigation-plugin`, and `@real-router/hash-plugin` open the URLs they get this way — a strict-mode (`allowNotFound: false`) unmatched URL is an error, not a silent fallback to `navigateToDefault()`, which would hide it from logs and analytics. See [RouterOptions#allowNotFound](./RouterOptions#allowNotFound).

An error of the plugin's own — a listener that failed, a storage the host refused — is not a failed navigation, and `onTransitionError` does not hear it. Write it to the router's logger: `pluginApi.logger.error("my-plugin", message, error)`.

## Storing a Caller's Params in a Record of Your Own

> **Available since `@real-router/core` 0.100.0.** Before that release the
> subpath did not exist; `{ ...bag }` and `Object.fromEntries` remain the
> dependency-free copy idioms, and both DEFINE, so neither dispatches into
> the prototype chain.

Most plugins keep a record keyed by something the application chose — a param
name, a route name, a namespace. Writing into it with `mine[key] = value` is a
`[[Set]]`, and `[[Set]]` walks the DESTINATION's prototype chain before storing.
So an application that also defines `Object.prototype.lang` — the very name your
plugin routes under — intercepts your write. No attacker required: an ordinary
library extension is enough.

Three shapes, and only one of them is loud:

| what is on the chain under that name | what happens to your write             |
| ------------------------------------ | -------------------------------------- |
| getter-only accessor                 | **throws** (`has only a getter`)       |
| getter + setter                      | **silently** goes to the foreign setter |
| non-writable data property           | **throws** (module code is strict)     |

The middle one is why a throw-shaped test does not cover this. Measured on the
shipped plugins before the fix: `persistent-params` reported success and the
parameter was simply gone from the URL; `search-schema` threw out of a
navigation.

Core publishes the two primitives it uses for this, at
`@real-router/core/utils` — a subpath that carries core's other discipline
primitives as well, the refusal [`raiser`](#raising-a-refusal) among them:

```typescript
import { copyFields, putField } from "@real-router/core/utils";

// instead of `mine[key] = value`
putField(mine, key, value);

// instead of `Object.assign(mine, bag)` — that is the same [[Set]] per key,
// in a form a `dst[key] = …` search will not find
copyFields(mine, bag);
```

`putField` asks the chain once and pays `Object.defineProperty` only where it
answers; in a pristine environment it never does. ⚠ Do not reach for
`Object.create(null)` instead — semantically it works, but V8 keeps such an
object in dictionary mode, so the price lands on every later READ, and a
plugin's record is read on every navigation.

⚠ This is about your DESTINATION. What you read OFF a caller's bag is the other
half of the rule, and there the router's contract is **own enumerable properties
only** — use `Object.entries` / `Object.keys`, and never `hasOwn` with a key the
caller chose.

## Taking What Application Code Returns

A plugin that calls application code — a hook from route config, a loader, a
schema — gets back whatever that code returns, and it may be a thenable whatever
its type declares. Its rejection is the callback failing, so it belongs where the
callback's synchronous throw goes. Core takes such a value through one function
wherever it waits for, isolates or refuses what a callback returns — listeners,
hooks, the logger's callback, guards and guard factories, the `start` and
`forwardState` interceptors, checks, teardowns, the plugin factory, option
callbacks, codecs, `forwardTo` callbacks and a param value's `toString` — and
publishes it:

```typescript
import { adoptThenable } from "@real-router/core/utils";

try {
  // a thenable becomes a promise you hold; any other value answers undefined
  adoptThenable(hook(state))?.catch(report);
} catch (error) {
  report(error); // the hook threw, or reading its `then` did
}
```

`adoptThenable(value)` answers `undefined` for a value that is not an object or a
function, or whose `then` is not callable. Otherwise it reads `then` once, calls
the function it read before it returns, and hands back a promise that settles as
the thenable does; a `then` that throws before it calls `resolve` or `reject`
rejects it. A read of `then` that throws — a
getter, a `Proxy` trap — throws out of the call.

⚠ Read `then` once. A second read is a second question to application code, and a
`then` that answers it differently is judged on one value and run on another.

## Handing Out a Promise of Your Own

A plugin method that returns a promise of its own — a refusal it raises, the
result of an `async` body — hands it to application code that awaits it or drops
it. Dropped, its rejection reaches the platform as `unhandledRejection`, or nobody
sees it. `start()` takes its own promise by one policy, and core publishes the
function it calls:

```typescript
import { getPluginApi } from "@real-router/core/api";
import { reportUnawaited } from "@real-router/core/utils";

const { logger } = getPluginApi(router);

function load(): Promise<void> {
  return reportUnawaited(loadAll(), logger, "my-plugin", "Unexpected load error");
}
```

The promise `reportUnawaited` returns settles as the one you pass and never
reaches the platform as unhandled. A rejection core does not expect goes to
`logger.error(context, message, error)` only when nothing subscribed to the
promise by then: an `await`, `.then()`, `.catch()` or `.finally()` attached
before the caller yields always counts, and that caller owns the rejection.
Where core cannot subclass the promise its own `async` functions build — as in
a build that compiles `async` away while Bluebird is the global `Promise` when
core loads — the net logs every rejection core does not expect, caught or not.

`isExpectedRejection(error)`, from the same subpath, is the predicate the net
asks: `true` for a `RouterError` of this copy of core whose code is an expected,
caller-owned outcome — a cancelled navigation, a guard's refusal, the state
already current, and others. Compose your own "expected" from it rather than
comparing codes.

⚠ Not for a promise of core's `navigate` family, nor for one that rejects with
its rejection, as an `async` function awaiting it does: core logs that rejection
whether or not anything catches it, so a second net logs it twice. Hand that
promise out as it is.

## Raising a Refusal

A refusal opens with a bracketed head that names the call the caller made —
`[router.buildPath] Missing required param 'id'` — and a reader follows that
head into their own code. `raiser(receiver, door?)`, from
`@real-router/core/utils`, writes the head once per door rather than once per
throw, and hands back one builder per constructor:

```typescript
import { raiser } from "@real-router/core/utils";

const at = raiser("router", "buildPath");

function requireParam(params: Record<string, unknown>, name: string): void {
  if (params[name] === undefined) {
    // Error: [router.buildPath] Missing required param 'id'
    throw at.plain`Missing required param '${name}'`;
  }
}
```

`type`, `plain`, `ref` and `range` build a `TypeError`, an `Error`, a
`ReferenceError` and a `RangeError`. `code(code, fields?)` builds a
`RouterError` with that code and the other fields. A builder RETURNS the error
rather than throwing it, so `throw` stays at the site.

`type` and `plain` also take `ErrorOptions` before the template —
``at.type({ cause })`reading it threw` `` — because a `cause` the constructor
takes is non-enumerable, while one assigned afterwards is enumerable.

Without a `door`, or with an empty one, the head is the bare `[receiver]`: that
form is for a raiser several doors reach. `receiver` is typed to the names core
and `@real-router/validation-plugin` raise under; the plugin's refusals of a
router call take `raiser("router", door)`, so they read like core's own.

For a defect no caller can provoke, `internalDefect.plain` writes
`Internal error (please report): …` with no bracket, because there is no door to
name.

## Plugins vs Guards

The distinction matters when you're deciding where to put logic.

|                           | Guards                                 | Plugins                                    |
| ------------------------- | -------------------------------------- | ------------------------------------------ |
| **When**                  | During transition, before state change | After transition, state already changed    |
| **Can block navigation**  | Yes                                    | No                                         |
| **Can redirect**          | No                                     | No                                         |
| **Scope**                 | Per-route                              | Global (all routes)                        |
| **Receives abort signal** | Yes (for cooperative cancellation)     | No                                         |
| **Use for**               | Access control, auth checks            | Side effects, URL sync, analytics, logging |

Guards run _during_ the transition pipeline. A guard returning `false` stops navigation entirely — the state doesn't change, and `onTransitionError` fires instead of `onTransitionSuccess`. Plugins never see the intermediate state; they only see the outcome.

If you need to check whether a user can visit a route, that's a guard. See [addActivateGuard](./addActivateGuard) and [addDeactivateGuard](./addDeactivateGuard).

If you need to react to the fact that navigation happened — update the URL, send an analytics event, write to a log — that's a plugin.

The practical rule: guards answer "should we go?", plugins answer "we went, now what?"

---

**Related pages:** [usePlugin](./usePlugin) · [navigate](./navigate) · [start](./start) · [stop](./stop) · [getDependency](./getDependency) · [setDependency](./setDependency) · [browser-plugin](./browser-plugin) · [logger-plugin](./logger-plugin) · [persistent-params-plugin](./persistent-params-plugin) · [navigation-plugin](./Navigation-Plugin) · [memory-plugin](./memory-plugin) · [ssr-data-plugin](./ssr-data-plugin) · [rsc-server-plugin](./rsc-server-plugin) · [addActivateGuard](./addActivateGuard) · [addDeactivateGuard](./addDeactivateGuard) · [State](./State) · [Routes Mutation Event](./Routes-Mutation-Event)
