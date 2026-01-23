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
- **Modular** — use only what you need via plugins
- **Type-safe** — full TypeScript support with generics
- **Testable** — designed for easy unit and integration testing
- **Performant** — optimized for minimal overhead

## Quick Start

### Installation

```bash
# Core router
npm install @real-router/core

# React bindings
npm install @real-router/react

# Browser plugin (for URL sync)
npm install @real-router/browser-plugin
```

### Basic Usage

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";

// Define routes
const routes = [
  { name: "home", path: "/" },
  { name: "users", path: "/users" },
  { name: "users.view", path: "/:id" },
  { name: "users.edit", path: "/:id/edit" },
];

// Create router with options
const router = createRouter(routes, {
  defaultRoute: "home",
  allowNotFound: true,
});

// Add browser plugin for URL synchronization
router.usePlugin(browserPluginFactory());

// Start the router
router.start((err, state) => {
  if (err) {
    console.error("Router start failed:", err);
  } else {
    console.log("Router started at:", state.name);
  }
});
```

### React Integration

```tsx
import { RouterProvider, Link, useRoute } from "@real-router/react";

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
  const { route } = useRoute();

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

## Packages

| Package                                                                  | Description                                                                                     |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `@real-router/core`                                                      | Core router implementation — see [createRouter](./createRouter)                                 |
| `@real-router/react`                                                     | React bindings — see [RouterProvider](./RouterProvider), [useRoute](./useRoute), [Link](./Link) |
| [`@real-router/browser-plugin`](./browser-plugin)                        | Browser history and URL synchronization                                                         |
| [`@real-router/logger-plugin`](./logger-plugin)                          | Logging plugin for debugging                                                                    |
| [`@real-router/persistent-params-plugin`](./persistent-params-plugin)    | Persist parameters across navigations                                                           |
| `@real-router/helpers`                                                   | Helper utilities                                                                                |

## Documentation Structure

### Core Router

#### Factory

- **[createRouter](./createRouter)** - Creating a router instance

#### Router Lifecycle

- [start](./start) - Starting the router
- [stop](./stop) - Stopping the router
- [isStarted](./isStarted) - Check if router is started
- [isActive](./isActive) - Check if router is active (starting or started)

#### Navigation

- [navigate](./navigate) - Programmatic navigation
- [navigateToDefault](./navigateToDefault) - Navigate to default route
- [isNavigating](./isNavigating) - Check if navigation is in progress

#### State Management

- [getState](./getState) - Get current state
- [getPreviousState](./getPreviousState) - Get previous state
- [setState](./setState) - Set current state
- [makeState](./makeState) - Create state object
- [makeNotFoundState](./makeNotFoundState) - Create not-found state
- [buildState](./buildState) - Build state from route name and params
- [forwardState](./forwardState) - Resolve forwardTo redirects
- [areStatesEqual](./areStatesEqual) - Compare two states
- [areStatesDescendants](./areStatesDescendants) - Check state hierarchy

#### Routes

- [addRoute](./addRoute) - Add route(s) dynamically
- [removeRoute](./removeRoute) - Remove a route
- [clearRoutes](./clearRoutes) - Remove all routes
- [getRoute](./getRoute) - Get route definition
- [hasRoute](./hasRoute) - Check if route exists
- [updateRoute](./updateRoute) - Update route configuration
- [forward](./forward) - Set up route forwarding
- [clone](./clone) - Clone router with routes

#### Root Path

- [setRootPath](./setRootPath) - Set base path for all routes
- [getRootPath](./getRootPath) - Get current root path

#### URL Utilities

- [buildPath](./buildPath) - Build URL path from route name
- [matchPath](./matchPath) - Match URL path to route
- [isActiveRoute](./isActiveRoute) - Check if route is active
- [shouldUpdateNode](./shouldUpdateNode) - Check if route node needs update

#### Route Lifecycle (Guards)

- [canActivate](./canActivate) - Register activation guard
- [canDeactivate](./canDeactivate) - Register deactivation guard
- [clearCanActivate](./clearCanActivate) - Clear activation guards
- [clearCanDeactivate](./clearCanDeactivate) - Clear deactivation guards
- [getLifecycleFactories](./getLifecycleFactories) - Get guard factories
- [getLifecycleFunctions](./getLifecycleFunctions) - Get guard functions

#### Options

- [getOptions](./getOptions) - Get router options
- [setOption](./setOption) - Set router option

#### Dependencies

- [getDependency](./getDependency) - Get single dependency
- [getDependencies](./getDependencies) - Get all dependencies
- [setDependency](./setDependency) - Set single dependency
- [setDependencies](./setDependencies) - Set multiple dependencies
- [hasDependency](./hasDependency) - Check if dependency exists
- [removeDependency](./removeDependency) - Remove a dependency
- [resetDependencies](./resetDependencies) - Reset all dependencies

#### Middleware

- [useMiddleware](./useMiddleware) - Add middleware
- [clearMiddleware](./clearMiddleware) - Clear all middleware
- [getMiddlewareFactories](./getMiddlewareFactories) - Get middleware factories
- [getMiddlewareFunctions](./getMiddlewareFunctions) - Get middleware functions

#### Plugins

- [usePlugin](./usePlugin) - Add plugin
- [getPlugins](./getPlugins) - Get registered plugins

#### Events & Observable

- [subscribe](./subscribe) - Subscribe to state changes
- [addEventListener](./addEventListener) - Add event listener
- [removeEventListener](./removeEventListener) - Remove event listener
- [invokeEventListeners](./invokeEventListeners) - Trigger event
- [Symbol.observable](./observable) - RxJS/Observable integration

---

### React Integration

- **[RouterProvider](./RouterProvider)** - Context provider

#### Hooks

- [useRouter](./useRouter) - Access router instance
- [useRoute](./useRoute) - Subscribe to route changes
- [useRouteNode](./useRouteNode) - Optimized re-renders for route segments

#### Components

- [Link](./Link) - Navigation links (high-level)
- [BaseLink](./BaseLink) - Low-level link component
- [ConnectedLink](./ConnectedLink) - Route-connected links

---

### Plugins

- **[Browser Plugin](./browser-plugin)** - URL synchronization with browser history
- **[Logger Plugin](./logger-plugin)** - Debug logging for transitions
- **[Persistent Params](./persistent-params-plugin)** - Persist parameters across navigations

## Migration from router5

Real Router offers significant improvements over router5, with some API differences:

| Aspect          | router5                                     | Real Router                               |
| --------------- | ------------------------------------------- | ----------------------------------------- |
| TypeScript      | Basic                                       | Full generics support                     |
| Named exports   | Default exports                             | Named exports (`import { createRouter }`) |
| Options format  | `strictTrailingSlash` + `trailingSlashMode` | Unified `trailingSlash`                   |
| Guards redirect | Supported in guards                         | Moved to middleware                       |
| Router cancel   | `router.cancel()`                           | Use returned `CancelFn`                   |
| Route addition  | `router.add()`                              | `router.addRoute()`                       |

See the migration sections in individual API documentation for detailed guidance.

## License

MIT
