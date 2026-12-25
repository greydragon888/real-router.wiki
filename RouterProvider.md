# RouterProvider

## 1. Overview

- **Name**: `RouterProvider`
- **Purpose**: Root provider that integrates Real Router with React applications and provides context for all router hooks
- **When to use**: Required — wraps the application root or part of the tree that uses routing

## 2. Import and Basic Usage

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { RouterProvider } from "@real-router/react";
// or
import { RouterProvider } from "@real-router/preact";
// or
import { RouterProvider } from "@real-router/solid";
// or
import { RouterProvider } from "@real-router/vue";
// or
import { RouterProvider } from "@real-router/svelte";

// Angular (function-based, not a component):
import { provideRealRouter } from "@real-router/angular";
// Used in bootstrapApplication or @NgModule providers, not as a template component
```

```tsx
import { createRouter } from "@real-router/core";

const router = createRouter([
  { name: "home", path: "/" },
  { name: "users", path: "/users" },
]);

function App() {
  return (
    <RouterProvider router={router}>
      <MyApp />
    </RouterProvider>
);
}
```

## 3. Props

| Prop | Type | Required | Default | Description |
| -------------------- | --------------------------- | -------- | ----------- | -------------------------------------------------------------------------------------------------------- |
| `router` | `Router` | Yes | — | Router instance from `@real-router/core` |
| `children` | `ReactNode` | Yes | — | Application child components |
| `announceNavigation` | `boolean \| RouteAnnouncerOptions` | No | `false` | Enable WCAG-compliant screen reader announcements on route change. Pass an object to customise the text. See [Accessibility](./Accessibility) |
| `scrollRestoration` | `ScrollRestorationOptions` | No | `undefined` | Opt-in scroll capture/restore across navigations. See [Scroll Restoration](./Scroll-Restoration) |
| `scrollSpy` | `ScrollSpyOptions` | No | `undefined` | Opt-in `IntersectionObserver`-driven URL hash spy — the URL hash tracks the topmost visible anchor as the user scrolls. See [Scroll Spy](./Scroll-Spy) |
| `viewTransitions` | `boolean` | No | `false` | Opt-in browser View Transitions API integration. See [View Transitions](./View-Transitions) |

> **Angular.** `provideRealRouter(router, options?)` takes `scrollRestoration`, `scrollSpy` and `viewTransitions` in its second argument. There is no `announceNavigation` option — use the standalone `<navigation-announcer />` component instead. See [Angular-Integration](./Angular-Integration).

### Props Details

#### router

`Router` instance from the `@real-router/core` package. Must be created before rendering the provider.

```tsx
import { createRouter } from "@real-router/core";

const router = createRouter([
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [{ name: "profile", path: "/:id" }], // → users.profile at /users/:id
  },
]);

// Optional: start the router (no URL plugin here, so start() takes the path)
void router.start("/");

<RouterProvider router={router}>{/*... */}</RouterProvider>;
```

#### children

Entire component tree that will have access to router context.

```tsx
<RouterProvider router={router}>
  <Header />
  <main>
    <Routes />
  </main>
  <Footer />
</RouterProvider>
```

#### announceNavigation

When `true`, creates a WCAG-compliant screen reader announcer that:

- Announces each route change via a visually hidden `aria-live="assertive"` region
- Moves focus to the first `<h1>` on the new page (`preventScroll: true`)
- Skips the initial page load (no focus steal on first render), the commit that [completes hydration](./SSR-Hydration#completing-hydration) on the server's page included
- Auto-clears announcement text after 7 seconds

```tsx
<RouterProvider router={router} announceNavigation>
  <App />
</RouterProvider>
```

The prop also accepts an options object (`RouteAnnouncerOptions`) — same shape
in React, Preact, Solid, Vue and Svelte:

```tsx
<RouterProvider
  router={router}
  announceNavigation={{
    prefix: "Navigated to",
    getAnnouncementText: (route) => route.name,
  }}
>
  <App />
</RouterProvider>
```

`getAnnouncementText` falls back to the default `h1 → title → route-name` chain
when it returns an empty string or throws. Both options are read at each announcement,
so the text follows a language switch.

See [Accessibility](./Accessibility) for full details, customization options, and design decisions.

#### scrollRestoration

When set to an options object, enables scroll capture on transition and restoration on back/forward:

```tsx
<RouterProvider router={router} scrollRestoration={{ mode: "restore" }}>
  <App />
</RouterProvider>
```

Options:

| Field | Type | Default | Purpose |
| ------------------ | ------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------- |
| `mode` | `"restore" \| "top" \| "native"` | `"restore"` | `restore`: capture on leave, restore on back. `top`: always scroll to top. `native`: utility no-op — defer to browser's built-in `history.scrollRestoration` ("auto"). |
| `anchorScrolling` | `boolean` | `true` | On push, scroll to `document.getElementById(hash)` if `#hash` present in URL. |
| `scrollContainer` | `() => HTMLElement \| null` | `window` | Custom scroll root for virtual scrollers. Invoked lazily on every event. |

**Per-framework syntax:**

```svelte
<!-- Svelte -->
<RouterProvider {router} scrollRestoration={{ mode: "restore" }}>
  <App />
</RouterProvider>
```

```vue
<!-- Vue template -->
<RouterProvider :router="router" :scroll-restoration="{ mode: 'restore' }">
  <App />
</RouterProvider>
```

```typescript
// Angular
provideRealRouter(router, { scrollRestoration: { mode: "restore" } });
```

See [Scroll Restoration](./Scroll-Restoration) for full details, behavior matrix, virtual-scroll recipe, and trade-offs (one saved position per location, a restore re-applied for up to ten more frames).

#### scrollSpy

When set to an options object with a non-empty `selector`, enables router-coordinated `IntersectionObserver`-driven URL hash spy. The URL hash tracks the topmost visible anchor inside the configured scroll container as the user scrolls, syncing `state.context.url.hash` so sibling `<Link hash>` components re-highlight via the standard `createActiveRouteSource` pipeline.

```tsx
<RouterProvider router={router} scrollSpy={{ selector: "[id]:is(h2,h3)" }}>
  <App />
</RouterProvider>
```

Options:

| Field | Type | Default | Purpose |
| ----------------- | ------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `selector` | `string` | required | CSS selector for anchor candidates. Empty `""` → NOOP. Common values: `"[id]"`, `"[id]:is(h2,h3)"`, `"section[id]"`. |
| `rootMargin` | `string` | `"-20% 0px -60% 0px"` | `IntersectionObserver` `rootMargin`. Wider zones (`"0px 0px -20% 0px"`) feel more continuous on long-form articles. |
| `scrollContainer` | `() => HTMLElement \| null` | `window` | Custom scroll root. Re-consulted on every reconcile (DOM mutation), so a container that mounts or changes after creation is honoured — `null` returns fall back to the window viewport transparently. |

Emits a forced same-route transition with `{ hash, replace: true, force: true, hashChange: true }` — same write API as `<Link hash>`, `replace: true` so the spy doesn't pollute history. Three anti-flicker gates (`isTransitioning`, `coolingDown` cleared on `scrollend` or 500 ms fallback, `selfEmitting`).

**Per-framework syntax:**

```svelte
<!-- Svelte -->
<RouterProvider {router} scrollSpy={{ selector: "[id]:is(h2,h3)" }}>
  <App />
</RouterProvider>
```

```vue
<!-- Vue template -->
<RouterProvider :router="router" :scroll-spy="{ selector: '[id]:is(h2,h3)' }">
  <App />
</RouterProvider>
```

```typescript
// Angular
provideRealRouter(router, { scrollSpy: { selector: "[id]:is(h2,h3)" } });
```

Requires `browser-plugin` or `navigation-plugin` for `state.context.url` claim. Under `hash-plugin` / `memory-plugin` / no URL plugin → warn-once + NOOP. SSR / browsers without `IntersectionObserver` = NOOP.

See [Scroll Spy](./Scroll-Spy) for the full API, behavior matrix, anti-flicker architecture, plugin compatibility, edge cases, and three recipes (custom IO alongside spy, per-route config, TOC sidebar).

#### viewTransitions

When `true`, enables browser View Transitions API integration via `createViewTransitions(router)`:

```tsx
<RouterProvider router={router} viewTransitions>
  <App />
</RouterProvider>
```

The integration wires `router.subscribeLeave` (opens VT snapshot of old DOM) + `router.subscribe` (resolves the deferred via `setTimeout(0)` so VT snapshots the post-commit DOM). The router blocks on the leave Promise — URL and UI stay in lock-step.

No-op on SSR and browsers without `document.startViewTransition` (Firefox before 144, Safari before 18). Customisation is pure CSS via `::view-transition-*` pseudo-elements and `view-transition-name` for hero morphs.

**Per-framework syntax:**

```svelte
<!-- Svelte -->
<RouterProvider {router} viewTransitions>
  <App />
</RouterProvider>
```

```vue
<!-- Vue template -->
<RouterProvider :router="router" :view-transitions="true">
  <App />
</RouterProvider>
```

```typescript
// Angular
provideRealRouter(router, { viewTransitions: true });
```

See [View Transitions](./View-Transitions) for browser-support matrix, hero-morph patterns, direction-aware slides, and the Angular-specific `applicationRef.tick()` workaround.

## 4. Children

- **Type**: `ReactNode`
- **Description**: Any React elements. All child components get access to `RouterContext`, `NavigatorContext`, and `RouteContext`

```tsx
<RouterProvider router={router}>
  <Navigation />
  <PageContent />
</RouterProvider>
```

## 5. Rendering

### What It Renders

- **HTML element**: Does not render its own DOM element
- **Structure**: Three nested Context providers

```tsx
// Internal structure (simplified)
<RouterContext.Provider value={router}>
  <NavigatorContext.Provider value={navigator}>
    <RouteContext.Provider value={{ navigator, route, previousRoute }}>
      {children}
    </RouteContext.Provider>
  </NavigatorContext.Provider>
</RouterContext.Provider>
```

### Provided Contexts

| Context | Value | Used in |
| ------------------ | ------------------------------------- | -------------------------- |
| `RouterContext` | `Router` | `useRouter` |
| `NavigatorContext` | `Navigator` | `useNavigator` |
| `RouteContext` | `{ navigator, route, previousRoute }` | `useRoute`, `useRouteNode` |

## 6. Styling

Component does not render DOM elements and does not support styling.

## 7. Accessibility

Component does not directly affect accessibility — it's a context provider.

## 8. Dependencies and Context

### Required Providers

Does not require other providers. Is itself the root provider for all router hooks.

### Used Hooks

- `useMemo` — store memoization for subscription + navigator derivation
- `useSyncExternalStore` — router state synchronization with React
- `useEffect` — lifecycle for `announceNavigation` (WCAG aria-live region)
- `useRef` and `useInsertionEffect` — the options that the announcer and the scroll restoration read when they need them

### Provides Context For

| Hook/Component | Description |
| ----------------------- | ----------------------------------------------- |
| `useRouter` | Getting router instance |
| `useRoute` | Getting current route with subscription |
| `useRouteNode` | Subscribing to specific route node |
| `useNavigator` | Getting navigator instance |
| `useRouteUtils` | Getting pre-computed route tree utilities |
| `useRouterTransition` | Subscribing to transition lifecycle |
| `Link` | Navigation link component |
| `RouteView` | Declarative route matching |
| `RouterErrorBoundary` | Declarative navigation error handling |

## 9. Events

Component does not generate its own events. All routing events are handled via `router.subscribe()`.

## 10. Behavior

### Main Scenarios

- Provides router instance via `RouterContext`
- Provides initial route state via `RouteContext`
- Renders child components
- Updates context on router navigation
- Correctly unsubscribes on unmount

### Edge Cases

- Does not re-subscribe on re-render with same router
- Correctly handles `previousRoute` during navigation

### Guarantees

- Subscribes to the router on mount; every `useRoute()` under it reads that subscription (Solid's provider also holds the active-name selector of its `<Link>`s and a listener that delivers their answers — see [Solid Integration](./Solid-Integration#active-route-detection))
- Automatic unsubscription on unmount
- Synchronous context update on navigation

## 11. Related Components

| Component/Hook | Relationship |
| -------------- | --------------------------- |
| `useRouter` | Consumer of `RouterContext` |
| `useRoute` | Consumer of `RouteContext` |
| `useRouteNode` | Consumer of contexts |
| `Link` | Consumer of contexts |
| `RouteView` | Consumer of contexts |

## 12. Usage Examples

### Basic Example

```tsx
import { createRouter } from "@real-router/core";
import { RouterProvider } from "@real-router/react";

const router = createRouter([
  { name: "home", path: "/" },
  { name: "about", path: "/about" },
]);

void router.start("/"); // without a URL plugin, start() needs the initial path

function App() {
  return (
    <RouterProvider router={router}>
      <MainContent />
    </RouterProvider>
);
}
```

### With Plugins

```tsx
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { RouterProvider } from "@real-router/react";

const router = createRouter(routes);

router.usePlugin(browserPluginFactory());

void router.start();

function App() {
  return (
    <RouterProvider router={router}>
      <MainContent />
    </RouterProvider>
);
}
```

### Creating Router Inside Component (with useMemo)

```tsx
import { useMemo, useEffect } from "react";
import { createRouter } from "@real-router/core";
import { RouterProvider } from "@real-router/react";

function App() {
  const router = useMemo(() => createRouter(routes), []);

  useEffect(() => {
    // No URL plugin here, so start() takes the path. With browser-plugin,
    // call start() instead — a path passed here overrides the address bar.
    void router.start("/");
    return () => {
      router.stop();
    };
  }, [router]);

  return (
    <RouterProvider router={router}>
      <MainContent />
    </RouterProvider>
);
}
```

### Multiple Routers (Isolated)

```tsx
function App() {
  return (
    <div>
      {/* Main router */}
      <RouterProvider router={mainRouter}>
        <MainApp />
      </RouterProvider>

      {/* Isolated router for modal */}
      <RouterProvider router={modalRouter}>
        <ModalNavigation />
      </RouterProvider>
    </div>
);
}
```

### Anti-patterns

```tsx
// Don't create router inside render without memoization
function Bad() {
  const router = createRouter(routes); // Created on every render!
  return <RouterProvider router={router}>...</RouterProvider>;
}

// Use useMemo or create outside component
const router = createRouter(routes);
function Good() {
  return <RouterProvider router={router}>...</RouterProvider>;
}
```

```tsx
// Don't nest RouterProvider unnecessarily
function Bad() {
  return (
    <RouterProvider router={router}>
      <RouterProvider router={router}>
        {" "}
        {/* Duplication! */}
        <Content />
      </RouterProvider>
    </RouterProvider>
);
}

// One provider per component tree
function Good() {
  return (
    <RouterProvider router={router}>
      <Content />
    </RouterProvider>
);
}
```

```tsx
// Don't forget to start the router
function Bad() {
  const router = createRouter(routes);
  // router.start() not called!
  return <RouterProvider router={router}>...</RouterProvider>;
}

// Start router before or after mounting
function Good() {
  const router = useMemo(() => createRouter(routes), []);

  useEffect(() => {
    // No URL plugin here, so start() takes the path. With browser-plugin,
    // call start() instead — a path passed here overrides the address bar.
    void router.start("/");
    return () => {
      router.stop();
    };
  }, [router]);

  return <RouterProvider router={router}>...</RouterProvider>;
}
```

```tsx
// Don't use hooks outside RouterProvider
function Bad() {
  const { route } = useRoute(); // Error: must be used within RouterProvider
  return <div>{route?.name}</div>;
}

// Use hooks inside provider tree
function Good() {
  return (
    <RouterProvider router={router}>
      <Content /> {/* Can use useRoute here */}
    </RouterProvider>
);
}
```
