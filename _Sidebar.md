# Navigation

**[Home](./Home)**

---

## Concepts

- [View-Agnostic Design](./view-agnostic-design)
- [Core Concepts](./core-concepts)
- [Navigation Lifecycle](./navigation-lifecycle)
- [Guards](./guards)
- [Plugin Architecture](./plugin-architecture)
- [Hash Fragment Support](./Hash)
- [Accessibility (A11y)](./Accessibility)
- [Server-Side Rendering](./ssr)
- [Data Loading](./Data-Loading)
- [Streaming SSR](./Streaming-SSR)
- [SSR Cancellation](./SSR-Cancellation)
- [RSC Integration](./RSC-Integration)
- [Testing](./Testing)
- [Glossary](./glossary)

---

## Getting Started

- [createRouter](./createRouter)
- [getNavigator](./getNavigator)

---

## Router Methods

### Lifecycle

- [start](./start)
- [stop](./stop)
- [dispose](./stop#dispose)
- [isActive](./isActive)

### Navigation

- [navigate](./navigate)
- [navigateToDefault](./navigateToDefault)
- [navigateToNotFound](./navigateToNotFound)
- [canNavigateTo](./canNavigateTo)

### State

- [getState](./getState)
- [getPreviousState](./getPreviousState)
- [areStatesEqual](./areStatesEqual)

### URL & Path

- [buildPath](./buildPath)
- [noMatch](./noMatch)
- [isActiveRoute](./isActiveRoute)
- [shouldUpdateNode](./shouldUpdateNode)

### Events

- [subscribe](./subscribe)
- [leave](./leave)
- [usePlugin](./usePlugin)

---

## Standalone API

> Tree-shakeable functions — import only what you need.

### Routes — `getRoutesApi(router)`

- [add (addRoute)](./addRoute)
- [remove (removeRoute)](./removeRoute)
- [replace (replaceRoutes)](./replaceRoutes)
- [clear (clearRoutes)](./clearRoutes)
- [get (getRoute)](./getRoute)
- [has (hasRoute)](./hasRoute)
- [update (updateRoute)](./updateRoute)
- [subscribeChanges (Routes Mutation Event)](./Routes-Mutation-Event)

### Dependencies — `getDependenciesApi(router)`

- [get (getDependency)](./getDependency)
- [getAll (getDependencies)](./getDependencies)
- [set (setDependency)](./setDependency)
- [setAll (setDependencies)](./setDependencies)
- [has (hasDependency)](./hasDependency)
- [remove (removeDependency)](./removeDependency)
- [reset (resetDependencies)](./resetDependencies)

### Guards — `getLifecycleApi(router)`

- [addActivateGuard](./addActivateGuard)
- [addDeactivateGuard](./addDeactivateGuard)
- [removeActivateGuard](./removeActivateGuard)
- [removeDeactivateGuard](./removeDeactivateGuard)

### Plugin Infrastructure — `getPluginApi(router)`

> For plugin authors, not for general use.

- [makeState](./makeState)
- [buildNavigationState](./buildNavigationState)
- [forwardState](./forwardState)
- [matchPath](./matchPath)
- [readPath](./readPath)
- [setRootPath](./setRootPath)
- [getRootPath](./getRootPath)
- [navigateToState](./navigateToState)
- [addEventListener](./addEventListener)
- [getRouteConfig](./plugin-architecture#getrouteconfig)
- [putField / copyFields](./plugin-architecture#storing-a-callers-params-in-a-record-of-your-own)
- [adoptThenable](./plugin-architecture#taking-what-application-code-returns)
- [reportUnawaited / isExpectedRejection](./plugin-architecture#handing-out-a-promise-of-your-own)
- [raiser / internalDefect](./plugin-architecture#raising-a-refusal)
- [getOptions](./getOptions)
- [extendRouter](./extendRouter)
- [getTree](./getTree)

### SSR / SSG

- [Server-Side Rendering](./ssr)
- [SSR Hydration](./SSR-Hydration)
- [SSR Cancellation](./SSR-Cancellation)
- [cloneRouter (clone)](./clone)
- [getStaticPaths](./ssr#static-site-generation-ssg)

---

## React / Preact / Solid / Vue / Svelte / Angular Integration

- [**React Integration Guide**](./React-Integration)
- [**Preact Integration Guide**](./Preact-Integration)
- [**Solid Integration Guide**](./Solid-Integration)
- [**Vue Integration Guide**](./Vue-Integration)
- [**Svelte Integration Guide**](./Svelte-Integration)
- [**Angular Integration Guide**](./Angular-Integration)
- [**Ink (Terminal UI) Integration Guide**](./Ink-Integration)
- [**Desktop (Electron, Tauri) Integration Guide**](./Desktop-Integration)

### Provider

- [RouterProvider](./RouterProvider)

### Hooks

- [useRouter](./useRouter)
- [useRoute](./useRoute)
- [useRouteNode](./useRouteNode)
- [useNavigator](./useNavigator)
- [useRouteUtils](./useRouteUtils)
- [useRouterTransition](./useRouterTransition)
- [useRouteExit](./useRouteExit)
- [useRouteEnter](./useRouteEnter)
- [useRouteStore](./useRouteStore) *(Solid only)*
- [useRouteNodeStore](./useRouteNodeStore) *(Solid only)*

### Components

- [Link](./Link)
- [RouteView](./RouteView)
- [RouterErrorBoundary](./RouterErrorBoundary)
- [InkLink / InkRouterProvider](./Ink-Integration#inklink) (terminal)

### SSR Components & Hooks

> SSR-feature subpath — `@real-router/{adapter}/ssr`. Symmetric across React/Preact/Solid/Vue/Svelte.

- [Lazy](./Lazy) (Svelte only — dynamic component import)
- [Await](./Await) — read deferred SSR data by key
- [Streamed](./Streamed) — Suspense-style boundary
- [ClientOnly](./ClientOnly) — server fallback → client children swap
- [ServerOnly](./ServerOnly) — server children, removed after hydration
- [HttpStatusCode](./HttpStatusCode) — render-time HTTP status declaration
- [HttpStatusProvider](./HttpStatusProvider) — provides sink to descendant `<HttpStatusCode>`
- [useDeferred](./useDeferred) — read deferred Promise by key

### DOM Utilities

- [Scroll Restoration](./Scroll-Restoration)
- [Scroll Spy](./Scroll-Spy)
- [View Transitions](./View-Transitions)

### Patterns

- [Routing Animations](./Routing-Animations)

---

## Subscription Layer (@real-router/sources)

- [@real-router/sources](./sources-package)
- [Building a Framework Adapter](./sources-adapter-guide)

---

## Reactive Streams (@real-router/rx)

- [@real-router/rx](./rx-package)

---

## Plugins

### Browser Plugin

- [@real-router/browser-plugin](./browser-plugin)

### Navigation Plugin

- [@real-router/navigation-plugin](./Navigation-Plugin)

### Hash Plugin

- [@real-router/hash-plugin](./hash-plugin)

### Memory Plugin

- [@real-router/memory-plugin](./memory-plugin)

### Lifecycle Plugin

- [@real-router/lifecycle-plugin](./lifecycle-plugin)

### Preload Plugin

- [@real-router/preload-plugin](./preload-plugin)

### Logger Plugin

- [@real-router/logger-plugin](./logger-plugin)

### Persistent Params

- [@real-router/persistent-params-plugin](./persistent-params-plugin)

### SSR Data

- [@real-router/ssr-data-plugin](./ssr-data-plugin)

### RSC Server

- [@real-router/rsc-server-plugin](./rsc-server-plugin)
- [RSC Integration Guide](./RSC-Integration)

### Validation

- [@real-router/validation-plugin](./validation-plugin)

### Search Schema

- [@real-router/search-schema-plugin](./search-schema-plugin)

### Utilities

- [@real-router/route-utils](./route-utils)
- [@real-router/ssr-utils](./ssr-utils)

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

