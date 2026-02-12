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
- [isActive](./isActive) - Check if router is active

#### Navigation

- [navigate](./navigate) - Programmatic navigation
- [navigateToDefault](./navigateToDefault) - Navigate to default route

#### State Management

- [getState](./getState) - Get current state
- [getPreviousState](./getPreviousState) - Get previous state
- [areStatesEqual](./areStatesEqual) - Compare two states

#### Routes

- [addRoute](./addRoute) - Add route(s) dynamically
- [removeRoute](./removeRoute) - Remove a route
- [clearRoutes](./clearRoutes) - Remove all routes
- [getRoute](./getRoute) - Get route definition
- [hasRoute](./hasRoute) - Check if route exists
- [updateRoute](./updateRoute) - Update route configuration
- [clone](./clone) - Clone router with routes

#### URL Utilities

- [buildPath](./buildPath) - Build URL path from route name
- [isActiveRoute](./isActiveRoute) - Check if route is active
- [shouldUpdateNode](./shouldUpdateNode) - Check if route node needs update

#### Route Lifecycle (Guards)

- [addActivateGuard](./addActivateGuard) - Register activation guard
- [addDeactivateGuard](./addDeactivateGuard) - Register deactivation guard
- [removeActivateGuard](./removeActivateGuard) - Remove activation guard
- [removeDeactivateGuard](./removeDeactivateGuard) - Remove deactivation guard
- [canNavigateTo](./canNavigateTo) - Check if navigation is allowed

#### Options

- [getOptions](./getOptions) - Get router options
- [getOption](./getOption) - Get single option value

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

#### Plugins

- [usePlugin](./usePlugin) - Add plugin

#### Events & Observable

- [subscribe](./subscribe) - Subscribe to state changes
- [addEventListener](./addEventListener) - Add event listener

#### Plugin Development API

> Methods for plugin authors, not for general use.

- [makeState](./makeState) - Create state object
- [buildState](./buildState) - Build state from route name and params
- [buildNavigationState](./buildNavigationState) - Build complete navigation state (dry-run)
- [forwardState](./forwardState) - Resolve forwardTo redirects
- [matchPath](./matchPath) - Match URL path to route
- [setRootPath](./setRootPath) - Set base path for all routes
- [getRootPath](./getRootPath) - Get current root path
- [navigateToState](./navigateToState) - Internal navigation method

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

See the [Migration Guide](migration-guide) for detailed guidance on migrating from router5, including breaking changes, renamed methods, and new features.

## License

MIT
