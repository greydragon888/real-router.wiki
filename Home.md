# Real Router

> A simple, powerful, view-agnostic, modular and extensible router for JavaScript applications.

## About

Real Router is an independent project inspired by the ideas of [router5](https://router5.js.org/), but **not a fork**.
It is a ground-up rewrite with a different architecture and ambitious goals for the future.

### Vision

The ultimate goal of Real Router is to build a **simple and performant ecosystem of routing tools** that work seamlessly in any environment:

- **Browser** — SPA routing with History API or hash-based navigation
- **Server** — SSR and API routing
- **Mobile** — React Native and other mobile frameworks
- **Desktop** — Electron and similar platforms

### Philosophy

- **View-agnostic** — works with React, Vue, Svelte, vanilla JS, or any framework
- **Modular** — use only what you need via plugins and standalone API
- **Tree-shakeable** — standalone API functions are only bundled when imported
- **Type-safe** — full TypeScript support with generics
- **Testable** — designed for easy unit and integration testing
- **Performant** — optimized for minimal overhead

## Quick Start

### Installation

#### npm

```bash
npm install @real-router/core
npm install @real-router/react
npm install @real-router/browser-plugin
```

#### pnpm

```bash
pnpm add @real-router/core
pnpm add @real-router/react
pnpm add @real-router/browser-plugin
```

#### Yarn

```bash
yarn add @real-router/core
yarn add @real-router/react
yarn add @real-router/browser-plugin
```

#### Bun

```bash
bun add @real-router/core
bun add @real-router/react
bun add @real-router/browser-plugin
```

> **Note:** `@real-router/core` is the only required package. React bindings and plugins are optional — install only what you need.

### Basic Usage

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";

// Define routes
const routes = [
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [
      { name: "view", path: "/:id" }, // → users.view at /users/:id
      { name: "edit", path: "/:id/edit" }, // → users.edit at /users/:id/edit
    ],
  },
];

// Create router with options
const router = createRouter(routes, {
  defaultRoute: "home",
  allowNotFound: true,
});

// Add browser plugin for URL synchronization
router.usePlugin(browserPluginFactory());

// Start the router (browser-plugin injects current URL)
const state = await router.start();
console.log("Router started at:", state.name);
```

### React Integration

```tsx
import { RouterProvider, Link, useRouteNode } from "@real-router/react";

function App() {
  return (
    <RouterProvider router={router}>
      <Navigation />
      <Content />
    </RouterProvider>
  );
}

function Navigation() {
  return (
    <nav>
      <Link routeName="home">Home</Link>
      <Link routeName="users">Users</Link>
    </nav>
  );
}

function Content() {
  const { route } = useRouteNode(""); // root — re-renders on any route change

  switch (route?.name) {
    case "home":
      return <HomePage />;
    case "users":
      return <UsersPage />;
    case "users.view":
      return <UserViewPage id={route.params.id} />;
    default:
      return <NotFoundPage />;
  }
}
```

## Concepts

New to Real Router? Start with the conceptual guides:

- **[View-Agnostic Design](./view-agnostic-design)** — Why routing has nothing to do with UI, and what you get from separating them
- **[Core Concepts](./core-concepts)** — Route tree, state, transitions, and the router lifecycle
- **[Navigation Lifecycle](./navigation-lifecycle)** — What happens step-by-step when you call `navigate()`
- **[Guards](./guards)** — How activation and deactivation guards control navigation flow
- **[Plugin Architecture](./plugin-architecture)** — Plugin hooks, the factory pattern, and writing custom plugins
- **[Scroll Restoration](./Scroll-Restoration)** — Opt-in scroll capture/restore across navigations via `RouterProvider.scrollRestoration`
- **[Scroll Spy](./Scroll-Spy)** — Opt-in `IntersectionObserver`-driven URL hash spy via `RouterProvider.scrollSpy` — the URL tracks the topmost visible anchor as the user scrolls
- **[Glossary](./glossary)** — Quick reference for all key terms used in the documentation

---

## Packages

| Package                                                               | Description                                                                                                                      |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `@real-router/core`                                                   | Core router implementation — see [createRouter](./createRouter)                                                                  |
| `@real-router/react`                                                  | React 19.2+ bindings (`./legacy` for React 18+) — see [RouterProvider](./RouterProvider), [useRoute](./useRoute), [Link](./Link) |
| [`@real-router/browser-plugin`](./browser-plugin)                     | Browser history and URL synchronization                                                                                          |
| [`@real-router/logger-plugin`](./logger-plugin)                       | Logging plugin for debugging                                                                                                     |
| [`@real-router/persistent-params-plugin`](./persistent-params-plugin) | Persist parameters across navigations                                                                                            |
| [`@real-router/rx`](./rx-package)                                     | Reactive extensions — Observable API, `state$()`, operators                                                                      |
| [`@real-router/route-utils`](./route-utils)                           | Route tree queries and segment testing utilities                                                                                 |

## API Overview

The router has two layers: **Router methods** (directly on the router instance) and **Standalone API** (tree-shakeable functions imported separately).

### Router Methods

Methods on the router instance — always available.

#### Lifecycle

- [start](./start) - Start the router with a path
- [stop](./stop) - Stop the router
- [dispose](./stop#dispose) - Permanently terminate the router
- [isActive](./isActive) - Check if router is active

#### Navigation

- [navigate](./navigate) - Programmatic navigation (`Promise<State>`)
- [navigateToDefault](./navigateToDefault) - Navigate to default route
- [navigateToNotFound](./navigateToNotFound) - Set not-found state synchronously
- [canNavigateTo](./canNavigateTo) - Check if navigation is allowed (sync)

#### State

- [getState](./getState) - Get current state
- [getPreviousState](./getPreviousState) - Get previous state
- [areStatesEqual](./areStatesEqual) - Compare two states

#### URL & Path

- [buildPath](./buildPath) - Build URL path from route name
- [isActiveRoute](./isActiveRoute) - Check if route is active
- [shouldUpdateNode](./shouldUpdateNode) - Check if route node needs update

#### Events

- [subscribe](./subscribe) - Subscribe to state changes
- [usePlugin](./usePlugin) - Register plugins

---

### Standalone API

Tree-shakeable functions — import only what you need. Each function takes a `router` instance and returns a domain-specific API object.

```typescript
import {
  getRoutesApi,
  getDependenciesApi,
  getLifecycleApi,
} from "@real-router/core";

const routes = getRoutesApi(router);
const deps = getDependenciesApi(router);
const lifecycle = getLifecycleApi(router);
```

#### Routes — `getRoutesApi(router)`

- [add (addRoute)](./addRoute) - Add route(s) dynamically
- [remove (removeRoute)](./removeRoute) - Remove a route
- [clear (clearRoutes)](./clearRoutes) - Remove all routes
- [get (getRoute)](./getRoute) - Get route definition
- [has (hasRoute)](./hasRoute) - Check if route exists
- [update (updateRoute)](./updateRoute) - Update route configuration
- [replace (replaceRoutes)](./replaceRoutes) - Atomically replace all routes

#### Dependencies — `getDependenciesApi(router)`

- [get (getDependency)](./getDependency) - Get single dependency
- [getAll (getDependencies)](./getDependencies) - Get all dependencies
- [set (setDependency)](./setDependency) - Set single dependency
- [setAll (setDependencies)](./setDependencies) - Set multiple dependencies
- [has (hasDependency)](./hasDependency) - Check if dependency exists
- [remove (removeDependency)](./removeDependency) - Remove a dependency
- [reset (resetDependencies)](./resetDependencies) - Reset all dependencies

#### Guards — `getLifecycleApi(router)`

- [addActivateGuard](./addActivateGuard) - Register activation guard
- [addDeactivateGuard](./addDeactivateGuard) - Register deactivation guard
- [removeActivateGuard](./removeActivateGuard) - Remove activation guard
- [removeDeactivateGuard](./removeDeactivateGuard) - Remove deactivation guard

#### Plugin Infrastructure — `getPluginApi(router)`

> For plugin authors, not for general use.

- [makeState](./makeState) - Create state object
- [buildState](./buildState) - Build state from route name and params
- [buildNavigationState](./buildNavigationState) - Build complete navigation state (dry-run)
- [forwardState](./forwardState) - Resolve forwardTo redirects
- [getForwardState](./forwardState) - Get the underlying forwarding function
- [setForwardState](./forwardState) - Replace the forwarding function (plugin interception)
- [matchPath](./matchPath) - Match URL path to route
- [setRootPath](./setRootPath) - Set base path for all routes
- [getRootPath](./getRootPath) - Get current root path
- [navigateToState](./navigateToState) - Internal navigation method
- [addEventListener](./addEventListener) - Add event listener
- [getRouteConfig](./getRoute#getrouteconfig) - Get custom route config fields
- [getOptions](./getOptions) - Get router options
- [addBuildPathInterceptor](./addBuildPathInterceptor) - Register buildPath param interceptor
- [getTree](./getTree) - Get route tree structure

#### SSR — `cloneRouter(router, deps?)`

- [cloneRouter (clone)](./clone) - Clone router for server-side rendering
- [SSR Hydration](./SSR-Hydration) - `serializeRouterState` + `hydrateRouter` for transport

---

### React Integration

- **[RouterProvider](./RouterProvider)** - Context provider

#### Hooks

- [useRouter](./useRouter) - Access router instance (no re-renders)
- [useRoute](./useRoute) - Subscribe to all route changes
- [useRouteNode](./useRouteNode) - Optimized re-renders for route segments
- [useNavigator](./useNavigator) - Access Navigator instance for programmatic navigation
- [useRouteUtils](./useRouteUtils) - Access RouteUtils instance
- [useRouterTransition](./useRouterTransition) - Track transition lifecycle (loading states)

#### Components

- [Link](./Link) - Navigation links (high-level)
- [BaseLink](./BaseLink) - Low-level link component
- [ConnectedLink](./ConnectedLink) - Route-connected links

---

### Plugins

- **[Browser Plugin](./browser-plugin)** - URL synchronization with browser history
- **[Logger Plugin](./logger-plugin)** - Debug logging for transitions
- **[Persistent Params](./persistent-params-plugin)** - Persist parameters across navigations
- **[Validation Plugin](./validation-plugin)** - Opt-in runtime argument validation for development

## License

MIT
