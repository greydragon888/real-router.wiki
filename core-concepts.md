# Core Concepts

This guide explains the mental model behind Real Router. Read it before diving into the API docs. Understanding these ideas will make everything else click.

---

## Glossary

| Term                | Definition                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Route**           | A named destination in your application, defined by a name and a URL path pattern.                                                                |
| **Route Tree**      | The hierarchical structure of all registered routes, organized by dot-separated names.                                                            |
| **Segment**         | A single node in the route tree. `users.profile` has two segments: `users` and `users.profile`.                                                   |
| **Node**            | Synonym for segment. Used especially in the context of view subscriptions (`useRouteNode`).                                                       |
| **State**           | An immutable snapshot of the current router location: name, path, and the two parameter channels — `params` (path slots) and `search` (query).    |
| **Transition**      | The process of moving from one state to another, including guard execution and segment activation/deactivation.                                   |
| **Transition Node** | The common ancestor segment where two routes diverge. Segments below it get deactivated and re-activated; segments above it stay untouched.       |
| **Guard**           | A function that can allow or block a transition. Answers `true` to allow; `false` or any other answer blocks.                                     |
| **Plugin**          | An observer that reacts to router lifecycle events (start, stop, transition success/error). Plugins cannot block transitions.                     |
| **FSM**             | Finite State Machine. The router's internal lifecycle is modeled as an FSM with states: `IDLE`, `STARTING`, `READY`, `TRANSITION_STARTED`, `LEAVE_APPROVED`, `DISPOSED`. |

For the complete list of terms, see the **[Glossary](./glossary)**.

---

## Route Tree

Routes in Real Router use dot-separated names to express hierarchy. The name `users.profile` means "the `profile` route, nested under `users`." This isn't just a naming convention — it defines the tree structure the router uses to calculate transitions.

```mermaid
graph TD
    root["(root)"]
    home["home"]
    users["users"]
    users_list["users.list"]
    users_profile["users.profile"]
    admin["admin"]
    admin_settings["admin.settings"]

    root --> home
    root --> users
    root --> admin
    users --> users_list
    users --> users_profile
    admin --> admin_settings
```

Each node in this tree corresponds to a segment. When you navigate to `users.profile`, the router activates both `users` and `users.profile` — the full path from root to destination.

### Flat list vs. children

Nest related routes with a `children` array (or the `{ parent }` option on `getRoutesApi(router).add()`). A child's `name` is the **simple segment** — the router derives the full dotted name (`users.profile`) and the full path (`/users/:id`) from the nesting.

```typescript
const routes = [
  {
    name: "users",
    path: "/users",
    children: [
      { name: "list", path: "/list" }, // → users.list at /users/list
      { name: "profile", path: "/:id" }, // → users.profile at /users/:id
    ],
  },
];
```

> **A flat dotted `name` is REJECTED.** `{ name: "users.profile", path: "/:id" }` in the list throws `[router] Route name "users.profile" cannot contain dots` — with or without `@real-router/validation-plugin`. Nest with `children` (or add later with `{ parent }`); the full dotted name `users.profile` is what the tree derives, and it is what you pass everywhere a route is ADDRESSED — `navigate`, `isActiveRoute`, `get`, `update`, `remove`. If you needed the flat spelling's URL (`/:id` rather than `/users/:id`), keep it with the absolute marker: `children: [{ name: "profile", path: "~/:id" }]` gives the same `users.profile` at the same path. Under a parent that binds a `:param` the path has to repeat it — see [Absolute Paths](./Route#absolute-paths).

---

## State

A `State` object is an immutable snapshot of where the router is right now. It's frozen with `Object.freeze()` — you can read it, but never mutate it.

```typescript
const state = router.getState();

state?.name; // "users.profile" — the active route name
state?.params; // { id: "42" } — PATH parameters, the /:id slots
state?.search; // { tab: "posts" } — QUERY parameters, the ?name ones
state?.path; // "/users/42?tab=posts" — the resolved URL, query included
```

The two channels are separate: a key never moves between them, and `state.path` prints them together — except a value the query format prints as no key, a key a route's `encodeParams` leaves out, and a `params` key the route declares nowhere, which stay in the state alone ([RouterOptions](./RouterOptions#queryparamsmode), [Route](./Route#a-key-declared-nowhere-does-not-round-trip)). Every successful navigation produces a new `State` object. The previous one is preserved and accessible via `router.getPreviousState()`.

For the full `State` type and all fields, see [State](./State).

---

## Transition and Transition Node

When you navigate from one route to another, the router calculates which segments need to change. It doesn't tear down and rebuild everything — only the parts that actually differ.

### How it works

Given a transition from `admin.users` to `home`:

1. The router finds the **intersection** — the deepest common ancestor of both routes.
2. Everything below the intersection on the current side gets **deactivated** (deepest first).
3. Everything below the intersection on the target side gets **activated** (shallowest first).

```mermaid
graph LR
    subgraph "Deactivated (leaving)"
        A2["admin"]
        A3["admin.users"]
    end

    subgraph "Transition Node"
        T["(root) — intersection"]
    end

    subgraph "Activated (entering)"
        B1["home"]
    end

    A3 --> A2 --> T --> B1
```

For a transition from `users.list` to `users.profile`, the intersection is `users`. Only `users.list` deactivates and `users.profile` activates — the `users` segment stays mounted.

```mermaid
graph LR
    subgraph "Deactivated"
        D["users.list"]
    end

    subgraph "Transition Node"
        T["users — intersection"]
    end

    subgraph "Activated"
        A["users.profile"]
    end

    D --> T --> A
```

### Why this matters for views

This is exactly why [useRouteNode](./useRouteNode) exists. A component subscribed to a node outside `users` — `"admin"`, say — won't re-render when navigating between `users.list` and `users.profile`: that node is neither a changed segment nor the intersection. Only components subscribed to the root, to the intersection (`users`, whose child view swaps) or to a node in `toActivate` or `toDeactivate` re-render — except on a `reload: true` navigation, which updates every node, `admin` included.

This makes Real Router efficient by default. Deep component trees don't re-render on every navigation — only the parts that actually changed.

---

## Router Lifecycle (FSM)

The router's lifecycle is a finite state machine. At any moment, the router is in exactly one of these states:

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> STARTING : start()
    STARTING --> READY : launch complete
    STARTING --> IDLE : stop()
    STARTING --> DISPOSED : dispose() (safety net)
    READY --> TRANSITION_STARTED : navigate()
    READY --> READY : 404 commit / replace() revalidation
    READY --> IDLE : stop()
    READY --> DISPOSED : dispose()
    TRANSITION_STARTED --> LEAVE_APPROVED : canDeactivate guards pass
    TRANSITION_STARTED --> TRANSITION_STARTED : new navigate() (cancels previous)
    TRANSITION_STARTED --> READY : cancel / fail
    TRANSITION_STARTED --> DISPOSED : dispose()
    LEAVE_APPROVED --> READY : canActivate guards pass / complete
    LEAVE_APPROVED --> READY : cancel / fail
    LEAVE_APPROVED --> TRANSITION_STARTED : new navigate() (cancels previous)
    LEAVE_APPROVED --> DISPOSED : dispose()
    IDLE --> DISPOSED : dispose()
    DISPOSED --> [*]
```

> **A transition never goes straight to `IDLE`.** `stop()` and `dispose()` first cancel whatever is in flight — the machine returns to `READY` on the current route — and only then leave it. So a `stop()` during a navigation is two steps, not one edge, and the navigation rejects with `CANCELLED`.
>
> `stop()` also works while the router is still `STARTING`: a `start()` parked in an async start interceptor is cancelled rather than ignored, and its promise rejects with `CANCELLED` — as does any `start()` whose router is stopped before its promise settles: after the commit while a start interceptor still runs, from a listener of that commit, or right after a `start()` whose chain committed synchronously. The direct `STARTING → DISPOSED` edge lets `dispose()` terminate the router while a start interceptor still waits.

### What each state means for you

**`IDLE`** — The router exists but hasn't started. Calling `navigate()` will fail with `NOT_STARTED`. This is the initial state and also where the router returns after `stop()`.

**`STARTING`** — `start()` was called and its interceptors run, a URL plugin reading the address among them. The router leaves this state before its first navigation, and whatever that navigation ends with, it runs: a first page that a guard refuses leaves the router in `READY` with no State.

**`READY`** — The router is active and ready for navigation. This is the normal operating state. `router.isActive()` returns `true` here, and in every state but `IDLE` and `DISPOSED`.

**`TRANSITION_STARTED`** — A navigation is in progress. `canDeactivate` guards are running. Starting a new navigation here cancels the current one.

**`LEAVE_APPROVED`** — An intermediate phase entered after all `canDeactivate` guards pass and before `canActivate` guards run. The current route hasn't changed yet, and departure is **approved but tentative** — an activation guard can still reject, returning to `READY` on the current route. `subscribeLeave()` callbacks and the `onTransitionLeaveApprove` plugin hook fire here. The router returns to `READY` when the transition completes, fails, or is cancelled.

**`DISPOSED`** — The router has been permanently terminated via `dispose()`. No further navigation is possible. All mutating methods throw an error. This state is terminal — there's no way back.

For starting and stopping the router, see [start](./start) and [stop](./stop).

---

## Philosophy

Real Router is built around a few ideas that shape how everything works.

### The router is a state machine

Navigation isn't a side effect — it's a state transition. When you call `navigate()`, the router moves through a well-defined sequence: deactivate guards run, the `LEAVE_APPROVED` phase fires departure hooks, activate guards run, segments activate/deactivate, state updates. The result is always a new immutable `State` object or a rejected `Promise`: with a `RouterError` and a clear code when the router refuses, with the error itself when your own code throws.

This makes the router predictable and testable. You can reason about what will happen before it happens.

### The router doesn't control the view

Real Router doesn't render anything. It doesn't know about React, Vue, or any other framework. It produces state, and your view layer subscribes to that state.

This is intentional. The router's job is to manage location state. Your view's job is to render based on that state. Keeping these concerns separate means you can use the router anywhere — browser, server, mobile, tests — without dragging in view-layer dependencies.

Subscribe to state changes with [subscribe](./subscribe), or use [useRouteNode](./useRouteNode) in React for optimized per-segment subscriptions.

### URL synchronization is a plugin

The core router has no concept of a browser URL. It works with route names and params. URL parsing and history management are handled by the [browser plugin](./browser-plugin), which is just a plugin like any other.

This means the router works identically in server-side rendering, tests, and non-browser environments. The browser plugin adds URL behavior on top — it doesn't bake it in.

### Plugins observe, guards decide

Guards (`canActivate`, `canDeactivate`) run before state changes and can block navigation. Plugins run after state changes and can only observe. This separation is deliberate: blocking logic belongs in guards, side effects belong in plugins.

See [addActivateGuard](./addActivateGuard) and [addDeactivateGuard](./addDeactivateGuard) for guard registration. See [usePlugin](./usePlugin) for plugin registration.

---

## Defining Your Routes

### Path syntax

Route paths use a pattern syntax built into Real Router's internal routing engine. The key patterns:

| Pattern    | Example            | Matches                        |
| ---------- | ------------------ | ------------------------------ |
| `:param`   | `/users/:id`       | Required URL segment           |
| `*splat`   | `/files/*path`     | Catch-all (any remaining path) |
| `?query`   | `/users?page&sort` | Declared query parameters      |
| `~` prefix | `~/absolute`       | Absolute path (ignores parent) |

The path grammar is **three tokens** — static text, `:param`, `*splat`.

> **A `:`/`*` marker must _begin_ a segment.** Write `/users/:id`, not `/users/x:id` or `/a:b` — a marker fused to a static prefix within a segment is rejected at registration, because written that way it is almost always a missing `/`. (A bare, name-less marker is likewise rejected.)

Child route paths are relative to their parent by default. A child with path `/list` under a parent with path `/users` matches `/users/list`. A missing leading `/` is normalized in: a slash-less child (`list`) or a slash-less absolute (`~dashboard`) is treated as `/list` / `~/dashboard`, so it never silently fuses onto its parent (`/userslist`) as a dead route.

An absolute path leaves the whole path above it, so it has to repeat every `:param` bound there: under `/users/:id` write `~/edit/:id`, not `~/edit`. A path that leaves one out is rejected at registration — see [Absolute Paths](./Route#absolute-paths).

For the full path syntax reference and examples, see [Route](./Route).

### Route config options

Beyond `name` and `path`, routes accept several configuration options:

**`forwardTo`** — Redirects navigation to another route. Useful for URL aliases and default child routes. Guards on the source route are skipped; only guards on the destination run. Accepts a static string or a callback `(getDependency, params) => string` for dynamic redirects.

```typescript
// Static alias — the full name of a route the table holds
{
  name: "users",
  path: "/users",
  forwardTo: "users.list",
  children: [{ name: "list", path: "/list" }],
}
```

```typescript
// Dynamic — redirect based on runtime state
{ name: "dashboard", path: "/dashboard", forwardTo: (getDependency) => {
  const role = getDependency("userRole");
  return role === "admin" ? "admin.dashboard" : "user.dashboard";
}}
```

**`defaultParams` / `defaultSearch`** — Values merged in when this route is active and the caller doesn't provide them: `defaultParams` fills path slots, `defaultSearch` fills query params. The slot decides the channel — a key declared with `?` belongs in `defaultSearch`, and putting it in `defaultParams` is refused at registration. Useful for pagination defaults, filter presets, and similar cases.

**`encodeParams` / `decodeParams`** — Custom serialization for route parameters. Both take and return **both channels** — `({ params, search }) => ({ params, search })` — so a codec can rewrite either side. `decodeParams` runs on the way in: it receives the URL's values (path slots as strings, query values as the parser typed them) and returns [state values](./State#params) — a `Date`, an object, an array. `encodeParams` runs on the way out and turns them back into what the URL prints. Useful when params carry complex types (dates, arrays, objects) that need custom URL encoding. For a value that is not the route's, such as `/day/2026-13-45`, `decodeParams` throws [`noMatch()`](./noMatch), and the URL goes to a catch-all route or to the not-found page.

**`canActivate` / `canDeactivate`** — Guards defined inline on the route config. These are factory functions: `(router, getDependency) => (toState, fromState, signal?) => boolean | Promise<boolean>`. See [addActivateGuard](./addActivateGuard) for the full guard API.

For the complete `Route` interface reference, see [Route](./Route).

### Router configuration

When creating the router with [createRouter](./createRouter), you pass options that control global behavior:

**`defaultRoute`** — The target of an explicit `navigateToDefault()` call. `start()` does NOT consult it: measured, an unmatched or empty start path reads the option zero times and raises `ROUTE_NOT_FOUND` (or commits `UNKNOWN_ROUTE` under `allowNotFound: true`). Accepts a string or a callback for dynamic resolution.

**`allowNotFound`** — When `true` (the default), a URL no route matches — at `start()` or on a popstate — commits the special `UNKNOWN_ROUTE` state at that URL instead of failing: `start("/nowhere")` lands on `"@@router/UNKNOWN_ROUTE"` at `/nowhere`. When `false`, such a URL is a `ROUTE_NOT_FOUND` error. Under either value, `navigate()` to a route name that does not exist rejects with `ROUTE_NOT_FOUND`. The special `UNKNOWN_ROUTE` state (`"@@router/UNKNOWN_ROUTE"`) is outside the route tree — it's set programmatically via `navigateToNotFound()` or automatically during `start()` and popstate events. See [navigateToNotFound](./navigateToNotFound).

**`trailingSlash`** — Controls how trailing slashes are handled: `"strict"` (exact match), `"never"` (always strip), `"always"` (always add), or `"preserve"` (keep as-is, the default).

**`queryParamsMode`** — Controls how query parameters outside declared `?param` patterns are handled. `"loose"` (default) passes them through — kept in `state.search` and printed; `"default"` drops them from `state.search` while the URL still matches; `"strict"` drops them too, and a URL carrying one does not match. See [RouterOptions](./RouterOptions#queryparamsmode).

For all options and their defaults, see [RouterOptions](./RouterOptions).
