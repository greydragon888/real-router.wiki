# Navigation

**[Home](./Home)**

---

## Getting Started

- [createRouter](./createRouter)
- [Quick Start Guide](./Home#quick-start)
- [Installation](./Home#installation)

---

## Core Router (@real-router/core)

### Factory & Standalone Functions

- [createRouter](./createRouter)
- [getNavigator](./getNavigator)

### Router Lifecycle

- [start](./start)
- [stop](./stop)
- [isActive](./isActive)

### Navigation

- [navigate](./navigate)
- [navigateToDefault](./navigateToDefault)

### State Management

- [getState](./getState)
- [getPreviousState](./getPreviousState)
- [areStatesEqual](./areStatesEqual)
- [buildNavigationState](./buildNavigationState)

### Routes

- [addRoute](./addRoute)
- [removeRoute](./removeRoute)
- [clearRoutes](./clearRoutes)
- [getRoute](./getRoute)
- [hasRoute](./hasRoute)
- [updateRoute](./updateRoute)
- [clone](./clone)

### URL Utilities

- [buildPath](./buildPath)
- [isActiveRoute](./isActiveRoute)
- [shouldUpdateNode](./shouldUpdateNode)

### Route Lifecycle (Guards)

- [addActivateGuard](./addActivateGuard)
- [addDeactivateGuard](./addDeactivateGuard)
- [removeActivateGuard](./removeActivateGuard)
- [removeDeactivateGuard](./removeDeactivateGuard)
- [canNavigateTo](./canNavigateTo)
- [canActivate](./canActivate) _(deprecated)_
- [canDeactivate](./canDeactivate) _(deprecated)_

### Options

- [getOptions](./getOptions)

### Dependencies

- [getDependency](./getDependency)
- [getDependencies](./getDependencies)
- [setDependency](./setDependency)
- [setDependencies](./setDependencies)
- [hasDependency](./hasDependency)
- [removeDependency](./removeDependency)
- [resetDependencies](./resetDependencies)

### Middleware

- [useMiddleware](./useMiddleware)
- [clearMiddleware](./clearMiddleware)

### Plugins

- [usePlugin](./usePlugin)

### Events & Observable

- [subscribe](./subscribe)
- [addEventListener](./addEventListener)
- [Symbol.observable](./observable)

### Plugin Development API

> Methods for plugin authors, not for general use.

- [makeState](./makeState)
- [buildState](./buildState)
- [forwardState](./forwardState)
- [matchPath](./matchPath)
- [setRootPath](./setRootPath)
- [getRootPath](./getRootPath)
- [navigateToState](./navigateToState)

---

## React Integration (@real-router/react)

### Provider

- [RouterProvider](./RouterProvider)

### Hooks

- [useRouter](./useRouter)
- [useRoute](./useRoute)
- [useRouteNode](./useRouteNode)

### Components

- [Link](./Link)
- [BaseLink](./BaseLink)
- [ConnectedLink](./ConnectedLink)

---

## Reactive Streams (@real-router/rx)

- [@real-router/rx](./rx-package)

---

## Plugins

### Browser Plugin

- [@real-router/browser-plugin](./browser-plugin)

### Logger Plugin

- [@real-router/logger-plugin](./logger-plugin)

### Persistent Params

- [@real-router/persistent-params-plugin](./persistent-params-plugin)

---

## Reference

### Types

- [State](./State)
- [Route](./Route)
- [RouterOptions](./RouterOptions)
- [NavigationOptions](./NavigationOptions)
- [RouterError](./RouterError)

### Error Codes

- [Error Codes Reference](./error-codes)

---

## Migration

- [Migration from router5](./migration-guide)
- [Breaking Changes](./breaking-changes)
