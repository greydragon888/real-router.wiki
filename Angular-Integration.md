# Angular Integration

`@real-router/angular` -- Angular 22 adapter for Real-Router with signal-based reactivity.

```bash
npm install @real-router/angular @real-router/core @real-router/browser-plugin
```

**Peer dependencies:** `@real-router/core`, `@angular/core` >= 22.0.0, `@angular/common` >= 22.0.0

---

## Quick Start

Bootstrap a standalone Angular application with `provideRealRouter`:

```typescript
import { bootstrapApplication } from "@angular/platform-browser";
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { provideRealRouter } from "@real-router/angular";
import { AppComponent } from "./app.component";

const router = createRouter([
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [
      { name: "list", path: "/list" },
      { name: "profile", path: "/:id" },
    ],
  },
]);

router.usePlugin(browserPluginFactory());
await router.start();

bootstrapApplication(AppComponent, {
  providers: [provideRealRouter(router)],
});
```

Then use inject functions and components in your root component:

```typescript
import { Component } from "@angular/core";
import {
  injectRoute,
  RouteView,
  RouteMatch,
  RouteNotFound,
  RealLink,
} from "@real-router/angular";

@Component({
  selector: "app-root",
  imports: [RouteView, RouteMatch, RouteNotFound, RealLink],
  template: `
    <nav>
      <a realLink routeName="home">Home</a>
      <a realLink routeName="users">Users</a>
    </nav>

    <route-view [routeNode]="''">
      <ng-template routeMatch="home">
        <app-home />
      </ng-template>
      <ng-template routeMatch="users">
        <app-users />
      </ng-template>
      <ng-template routeNotFound>
        <app-not-found />
      </ng-template>
    </route-view>
  `,
})
export class AppComponent {
  readonly route = injectRoute();
}
```

### Two Entry Points: main + `/ssr`

```ts
// Client API
import {
  provideRealRouter,
  RouteView,
  RealLink,
  injectRoute,
} from "@real-router/angular";

// SSR-feature surface (the full export list)
import {
  startServerRouter,     // main.server.ts — starts each server render's router before the app exists
  provideClientRouter,   // main.ts — the browser's router, hydrated from the server's state
  ClientOnly,            // <client-only [fallback]="tpl"> — server emits fallback, client swaps
  ServerOnly,            // <server-only> — symmetric inverse
  HttpStatusCode,        // <http-status-code [code]="404" /> — render-time HTTP status decision
  injectDeferred,        // Signal<T | undefined> reader for state.context.ssrDataDeferred[key]
  provideHttpStatusSink, // Provider helper for HTTP_STATUS_SINK
  HTTP_STATUS_SINK,      // InjectionToken<HttpStatusSink>
  createHttpStatusSink,  // Returns { code: number | undefined } — construct one per request
  type ServerRouterSetup,   // startServerRouter's setup
  type ServerRenderContext, // startServerRouter's context — Angular's BootstrapContext is one
  type ClientRouterSetup,   // provideClientRouter's setup
  type HttpStatusSink,
} from "@real-router/angular/ssr";
```

An **entry point of its own** — sources in `packages/angular/src/ssr/`, a separate FESM2022 bundle and `.d.mts`. **Asymmetric Angular**: no `<Await>` / `<Streamed>` adapter components — Angular has no native `<Suspense>` / `use(promise)` analogue. `injectDeferred<T>(key)` returns `Signal<T | undefined>` (starts undefined, updates when the deferred promise settles); compose with `@if (signal()) { … } @else { … }`, the `async` pipe, or native `@defer` blocks. The Angular streaming example uses native `@defer` directly — see [Streaming SSR — Angular Counterpart](./Streaming-SSR#angular-counterpart) and [@real-router/ssr-data-plugin §11](./ssr-data-plugin#14-defer-critical-deferred---critical--streamed-split).

**HTTP status decision (render-time):** Drop `<http-status-code [code]="404" />` inside a not-found template — it writes to the optional `HttpStatusSink` injected via `provideHttpStatusSink(sink)`. On the server, read `sink.code` after `await bootstrapApplication(...)` to set the response status. Loader-driven errors (`LoaderNotFound`, `LoaderRedirect`) keep working as before; `<http-status-code>` covers render-time decisions only. The sink is optional: without `provideHttpStatusSink`, `<http-status-code>` renders nothing and writes nowhere, so the same template is safe on the client.

---

## Key Differences from React / Preact / Solid / Vue

The Angular adapter is **not a 1:1 port** -- it's designed around Angular's dependency injection and signal-based reactivity. Understanding these differences is essential.

### 1. Inject Functions, Not Hooks

React/Preact/Solid/Vue use hooks or composables called inside component render. Angular uses `inject*` functions that must be called within an **injection context** (constructor or field initializer).

<!-- doc-code: skip — the React, Solid, Vue and Angular forms side by side -->
```typescript
// React / Preact -- route is non-nullable
const { route, previousRoute } = useRoute();
return <div>{route.name}</div>;

// Solid -- call the accessor; route is non-nullable
const routeState = useRoute();
return <div>{routeState().route.name}</div>;

// Vue -- read .value in script, auto-unwrapped in templates; route.value is non-nullable
const { route } = useRoute();
console.log(route.value.name);

// Angular -- call the signal; routeState().route is non-nullable
readonly route = injectRoute();
// In template: route.routeState().route.name
```

**Which functions return reactive values?**

| Function                            | React / Preact             | Solid                                | Vue                                             | Angular                            |
| ----------------------------------- | -------------------------- | ------------------------------------ | ----------------------------------------------- | ---------------------------------- |
| `useRouter()` / `inject*`           | `Router`                   | `Router` (stable)                    | `Router` (stable)                               | `Router` (stable)                  |
| `useNavigator()` / `inject*`        | `Navigator`                | `Navigator` (stable)                 | `Navigator` (stable)                            | `Navigator` (stable)               |
| `useRoute()` / `inject*`            | `RouteContext`             | `Accessor<RouteState>`               | `{ navigator, route: Ref, previousRoute: Ref }` | `RouteSignals`                     |
| `useRouteNode()` / `inject*`        | `RouteContext`             | `Accessor<RouteState>`               | `{ navigator, route: Ref, previousRoute: Ref }` | `RouteSignals`                     |
| `useRouteUtils()` / `inject*`       | `RouteUtils`               | `RouteUtils` (stable)                | `RouteUtils` (stable)                           | `RouteUtils` (stable)              |
| `useRouterTransition()` / `inject*` | `RouterTransitionSnapshot` | `Accessor<RouterTransitionSnapshot>` | `ShallowRef<RouterTransitionSnapshot>`          | `Signal<RouterTransitionSnapshot>` |

**Rule:** If it subscribes to changes, Angular returns a `Signal<T>` or `RouteSignals`. If it's a stable reference, it returns the plain value.

### 2. Signal-Based Return Values

`injectRoute()` and `injectRouteNode()` return `RouteSignals` -- an object with a `routeState` signal and a stable `navigator` reference. Call `routeState()` to read the current value:

```typescript
interface RouteSignals {
  readonly routeState: Signal<RouteSnapshot>; // { route, previousRoute }
  readonly navigator: Navigator;
}
```

```typescript
// Read in template
@Component({
  template: `
    @if (route.routeState().route; as r) {
      <h1>{{ r.name }}</h1>
    }
  `,
})
export class PageComponent {
  readonly route = injectRoute();
}
```

```typescript
// Read in class code via effect
import { effect } from "@angular/core";

export class PageComponent {
  readonly route = injectRoute();

  constructor() {
    effect(() => {
      const r = this.route.routeState().route;
      if (r) {
        document.title = r.name;
      }
    });
  }
}
```

### 3. Directives Instead of Components for Links

React/Preact/Solid/Vue use a `<Link>` component. Angular uses the `realLink` directive on native `<a>` elements:

```html
<!-- React / Preact / Solid / Vue -->
<Link routeName="home">Home</Link>

<!-- Angular -->
<a realLink routeName="home">Home</a>
```

A button inside a link keeps the route closed with both calls, `preventDefault()` for the browser and `stopPropagation()` for the directive:

```html
<a realLink routeName="cart">
  Cart
  <button (click)="clear(); $event.preventDefault(); $event.stopPropagation()">Clear</button>
</a>
```

Path values go in `[routeParams]`, query values in `[routeSearch]`:

```html
<a realLink routeName="users.profile"
   [routeParams]="{ id: '42' }"
   [routeSearch]="{ tab: 'posts' }">Profile</a>
```

The `[realLinkActive]` directive applies an active class to any element (not just links):

```html
<li [realLinkActive]="'active'" routeName="users">
  <a realLink routeName="users">Users</a>
</li>
```

### 4. `ng-template` Content Projection for RouteView

React/Preact/Solid use `<RouteView.Match>` / `<RouteView.NotFound>` sub-components. Vue uses slot-based matching. Angular uses `ng-template` with structural directives:

```html
<!-- React / Preact / Solid -->
<RouteView nodeName="">
  <RouteView.Match segment="home"><HomePage /></RouteView.Match>
  <RouteView.NotFound><NotFoundPage /></RouteView.NotFound>
</RouteView>

<!-- Angular -->
<route-view [routeNode]="''">
  <ng-template routeMatch="home"><app-home /></ng-template>
  <ng-template routeNotFound><app-not-found /></ng-template>
</route-view>
```

### 5. `routeNode` Alias for `nodeName`

The input is named `routeNode` (not `nodeName`) because `nodeName` is a read-only property on `HTMLElement`. Angular's template binding would fail with the unaliased name.

### 6. Function-Based Provider Instead of Component

React/Preact/Solid/Vue/Svelte use a `<RouterProvider>` component. Angular uses `provideRealRouter()` in the application bootstrap:

```typescript
// React / Preact / Solid / Vue / Svelte
<RouterProvider router={router}>
  <App />
</RouterProvider>

// Angular
bootstrapApplication(AppComponent, {
  providers: [provideRealRouter(router)],
});
```

### 7. No Memoization Primitives

React/Preact adapters use `memo()`, `useMemo()`, and `useCallback()`. None of these are needed in Angular -- signals handle granular updates automatically and components only re-render the parts of the template that read changed signals.

One adapter-level stabilization remains, though: `RealLink` / `RealLinkActive` route `[routeParams]` through `createStableParams` (`computed` + `shallowEqual`) before their source-creation `effect()` reads it. A signal input compares by `Object.is`, so a binding that hands a fresh object of the same content — a method call in the template, a `@for` refreshed with equal items — would otherwise make the effect re-create the active-route source (`canonicalJson` cache-key churn) and re-run `buildHref` for each fresh object (the same fix the Vue `<Link>` carries). An inline literal needs none of it: Angular keeps the object of `[routeParams]="{ id: 1 }"` until a value bound inside it changes. `[routeSearch]` is not stabilized, so bind it to a field, a signal or a template literal rather than a method that builds a new object on each pass. The deeper `canonicalJson`-based stabilization in `@real-router/sources` (`createActiveRouteSource`) still applies once the content-stable reference reaches it, shared by all adapters.

### 8. No keepAlive

Angular has no built-in equivalent of React 19's `<Activity>` API or Vue's `<KeepAlive>`. RouteView renders only the active match -- the previous component is destroyed on navigation.

---

## How the inject functions subscribe — `sourceToSignal` (internal)

The providers, `injectRouteNode`, `injectIsActiveRoute`, `injectRouterTransition` and `RouterErrorBoundary` subscribe through an internal bridge from a `RouterSource<T>` to an Angular `Signal<T>`. It registers the teardown with `inject(DestroyRef)`, so these functions must run inside an injection context — a constructor, a field initializer or `runInInjectionContext`.

---

## RouteView: `ng-template` Structural Directives

React/Preact RouteView identifies `Match`/`NotFound` children by checking `child.type === Match`. Solid uses Symbol-based markers. Vue checks VNode types.

Angular uses **structural directives** on `ng-template` elements: `routeMatch`, `routeSelf` and `routeNotFound`. RouteView collects these via `contentChildren` queries and matches the active route segment against `routeMatch` values.

`routeSelf` renders when the active route name equals `routeNode` itself — the index view of a node that also has children. `routeMatch` is tried first, then `routeSelf`, then `routeNotFound` on `UNKNOWN_ROUTE`; for each of the three the first template in declaration order wins and later duplicates are ignored.

```html
<route-view [routeNode]="'users'">
  <ng-template routeSelf>
    <app-users-list />
  </ng-template>
  <ng-template routeMatch="profile">
    <app-user-profile />
  </ng-template>
</route-view>
```

```html
<!-- Same concept, Angular syntax -->
<route-view [routeNode]="''">
  <ng-template routeMatch="users">
    <app-users />
  </ng-template>
  <ng-template routeNotFound>
    <app-not-found />
  </ng-template>
</route-view>
```

---

## Build: ngc + tsdown

**ngc**, Angular's compiler, compiles the adapter in partial compilation mode, and **tsdown** bundles what it emits, one file per entry point. This produces Angular-specific output with partial Ivy compilation that gets finalized by the consuming application's build.

Output structure:

```
dist/
├── fesm2022/
│   ├── real-router-angular.mjs       # Flat ESM bundle, main entry
│   └── real-router-angular-ssr.mjs   # Flat ESM bundle, /ssr entry
└── types/
    ├── real-router-angular.d.mts
    └── real-router-angular-ssr.d.mts
```

**FESM2022 is ESM-only** -- the Angular adapter does not ship a CJS build (unlike React/Preact/Solid/Vue). Partial Ivy artifacts are linked at the consuming application's build time.

---

## Complete API Reference

### Provider

| Export                                                     | Description                                                                                                                       |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [`provideRealRouter(router, options?)`](./RouterProvider)  | Environment providers for DI -- pass to `bootstrapApplication`. **Expects a router that has already been started** (`await router.start()` before `bootstrapApplication`). `options.scrollRestoration`, `options.scrollSpy`, and `options.viewTransitions` enable opt-in DOM utilities. |
| [`startServerRouter(context, setup)`](#server-side-rendering) | From `@real-router/angular/ssr`, for `main.server.ts`. Clones a **non-started `setup.baseRouter`** for each server render, starts the clone before Angular creates the application and resolves to the `ApplicationConfig` that provides it — merge it into the server's configuration. A start that rejects rejects the promise with the same value. |
| [`provideClientRouter(setup)`](#server-side-rendering) | From `@real-router/angular/ssr`, for `main.ts` of an application `startServerRouter` renders. Clones a **non-started `setup.baseRouter`**, hydrates it from the server's state or starts it at the browser's address; takes the `options` of `provideRealRouter` in `setup`. |

`provideRealRouter` sets up three injection tokens: `ROUTER`, `NAVIGATOR`, and `ROUTE`. `startServerRouter` and `provideClientRouter` provide them through `provideRealRouter`. For screen reader announcements, add `<navigation-announcer />` as a standalone component instead of a provider-level prop. See [Accessibility](./Accessibility) for full details.

For scroll restoration, pass the second `options` arg:

```typescript
provideRealRouter(router, { scrollRestoration: { mode: "restore" } });
```

Options are a bootstrap-time snapshot — not reactive to runtime changes. The utility is wired via `provideEnvironmentInitializer` and torn down through `inject(DestroyRef)`. See [Scroll Restoration](./Scroll-Restoration).

For scroll spy (URL hash tracks the topmost visible anchor as the user scrolls), pass `scrollSpy`:

```typescript
provideRealRouter(router, { scrollSpy: { selector: "[id]:is(h2,h3)" } });
```

In an SSR/SSG application the option goes to `provideClientRouter` in `main.ts`, as do `scrollRestoration` and `viewTransitions`: the server's router takes none. The utility is wired via `provideEnvironmentInitializer` calling the shared `installScrollSpy` helper, torn down through `inject(DestroyRef)`. Options are a bootstrap-time snapshot — not reactive. See [Scroll Spy](./Scroll-Spy).

For View Transitions, pass `viewTransitions: true`:

```typescript
provideRealRouter(router, { viewTransitions: true });
```

The integration adds an `applicationRef.tick()` listener on `router.subscribe` to force synchronous change detection before VT captures the new-DOM snapshot — Angular's zoneless change detection is `rAF`-driven and is otherwise blocked while VT sits in `update-callback-called`. Both listeners are torn down through `inject(DestroyRef)`. See [View Transitions](./View-Transitions).

### Functions

| Export                                                         | Returns                            | Description                                                                       |
| -------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------- |
| [`injectRouter()`](./useRouter)                                | `Router`                           | Router instance (stable)                                                          |
| [`injectNavigator()`](./useNavigator)                          | `Navigator`                        | Navigator for `navigate()`, `getState()` (stable)                                 |
| [`injectRoute()`](./useRoute)                                  | `RouteSignals`                     | Current route state (reactive signal)                                             |
| [`injectRouteNode(name)`](./useRouteNode)                      | `RouteSignals`                     | Route state filtered by node (reactive signal)                                    |
| [`injectRouteUtils()`](./useRouteUtils)                        | `RouteUtils`                       | Route tree utilities (stable)                                                     |
| [`injectRouterTransition()`](./useRouterTransition)            | `Signal<RouterTransitionSnapshot>` | Transition state (reactive signal)                                                |
| [`injectIsActiveRoute(name, params?, search?, opts?)`](./isActiveRoute) | `Signal<boolean>`         | Active route state (reactive signal)                                              |
| [`injectRouteExit(handler, opts?)`](./useRouteExit)            | `void`                             | Wrap `subscribeLeave` with abort + same-route guards; handler can return `Promise` (handler captured at injection time, cleanup via `DestroyRef`) |
| [`injectRouteEnter(handler, opts?)`](./useRouteEnter)          | `void`                             | Fire at mount and on each later navigation, with `{ route, previousRoute }`; skip-initial built in (handler captured at injection time) |

### Components

| Export                                                                     | Description                                  |
| -------------------------------------------------------------------------- | -------------------------------------------- |
| [`RouteView` (`<route-view>`)](./RouteView)                                | Declarative route matching via `ng-template` |
| [`RouterErrorBoundary` (`<router-error-boundary>`)](./RouterErrorBoundary) | Declarative navigation error handling        |
| [`NavigationAnnouncer` (`<navigation-announcer>`)](./Accessibility)        | WCAG-compliant screen reader announcements   |

### Directives

| Export                                           | Description                                               |
| ------------------------------------------------ | --------------------------------------------------------- |
| [`RealLink` (`a[realLink]`)](./Link)             | Navigation directive for `<a>` elements with active class. Two mutually exclusive target forms: `[routeName]` + `[routeParams]` + `[routeSearch]`, or the descriptor `[to]="{ name, params?, search? }"`. Plus `[routeOptions]`, `[activeClassName]`, `[activeStrict]`, `[ignoreQueryParams]`, `[hash]` |
| `RealLinkActive` (`[realLinkActive]`)            | Active CSS class on any element when a route is active; the class is the directive's own input (default `""`). Styling-only: takes `[routeName]` (default `""`), `[routeParams]` (default `undefined`), `[activeStrict]` (default `false`) and `[ignoreQueryParams]` (default `true`), and deliberately **no** `[routeSearch]` or `[hash]` |
| [`RouteMatch` (`routeMatch`)](./RouteView)       | `ng-template` marker for route segment matching           |
| `RouteSelf` (`routeSelf`)                        | `ng-template` exact-match slot for the parent `<route-view>`'s node — renders only when the active route name equals the `routeNode` input |
| [`RouteNotFound` (`routeNotFound`)](./RouteView) | `ng-template` marker for not-found fallback (renders when `state.name === UNKNOWN_ROUTE`) |

### Injection Tokens

| Export      | Description                                        |
| ----------- | -------------------------------------------------- |
| `ROUTER`    | `InjectionToken<Router>` -- for advanced use       |
| `NAVIGATOR` | `InjectionToken<Navigator>` -- for advanced use    |
| `ROUTE`     | `InjectionToken<RouteSignals>` -- for advanced use |

### Types

| Export                     | Description                                          |
| -------------------------- | ---------------------------------------------------- |
| `RouteSignals`             | `{ routeState: Signal<RouteSnapshot>, navigator }`   |
| `ErrorContext`             | `{ $implicit: RouterError \| Error, resetError: () => void }` |
| `Navigator`                | Re-exported from `@real-router/core`                 |
| `RouterTransitionSnapshot` | Re-exported from `@real-router/sources`              |
| `RealRouterOptions`        | Options of `provideRealRouter(router, options?)`: `scrollRestoration`, `scrollSpy`, `viewTransitions` |
| `ServerRouterSetup<TDeps>` | From `/ssr`: `startServerRouter`'s `setup` — `{ baseRouter, plugins?, deps? }`, where `deps(request)` gets the render's `Request`, or `null` in a render without one |
| `ServerRenderContext`      | From `/ssr`: `startServerRouter`'s `context` — `{ platformRef }`; Angular's `BootstrapContext` is one |
| `ClientRouterSetup<TDeps>` | From `/ssr`: `provideClientRouter`'s `setup` — `{ baseRouter, plugins?, deps? }`, `deps` a value, plus the `RealRouterOptions` |

---

## Patterns

### Reading Route Parameters

```typescript
@Component({
  selector: "app-user-profile",
  template: `
    @if (route.routeState().route; as r) {
      <h1>User: {{ r.params["id"] }}</h1>
    }
  `,
})
export class UserProfileComponent {
  readonly route = injectRouteNode("users.profile");
}
```

### Watching Route Changes

```typescript
import { effect } from "@angular/core";
import { injectRouteNode } from "@real-router/angular";

@Component({
  selector: "app-users-layout",
  template: `<!-- ... -->`,
})
export class UsersLayoutComponent {
  readonly route = injectRouteNode("users");

  constructor() {
    effect(() => {
      const r = this.route.routeState().route;
      if (r) {
        document.title = `Users -- ${r.params["id"] ?? "list"}`;
      }
    });
  }
}
```

### Subscribing to Confirmed Departures

`subscribeLeave` fires only after a navigation is confirmed -- after all `canDeactivate` guards approve. Use `inject(DestroyRef)` for automatic cleanup:

```typescript
import { Component, DestroyRef, inject } from "@angular/core";
import { injectNavigator } from "@real-router/angular";

@Component({
  selector: "app-settings",
  template: `<input [(ngModel)]="displayName" />`,
})
export class SettingsComponent {
  displayName = "";
  private readonly navigator = injectNavigator();

  constructor() {
    const destroyRef = inject(DestroyRef);
    const unsub = this.navigator.subscribeLeave(({ route }) => {
      if (route.name === "settings" && this.displayName) {
        localStorage.setItem("settings:draft", this.displayName);
      }
    });
    destroyRef.onDestroy(unsub);
  }
}
```

**Key difference from `effect` on route state:** An `effect` watching route state fires on every navigation. `subscribeLeave` fires only when the current route is the one being left, and only after guards confirm the departure.

### Navigation

```typescript
@Component({
  selector: "app-back-button",
  template: `<button (click)="goHome()">Back</button>`,
})
export class BackButtonComponent {
  private readonly navigator = injectNavigator();

  goHome(): void {
    this.navigator.navigate("home");
  }
}
```

### Transition Progress Bar

```typescript
import { injectRouterTransition } from "@real-router/angular";

@Component({
  selector: "app-progress",
  template: `
    @if (transition().isTransitioning) {
      <div class="progress-bar"></div>
    }
  `,
})
export class ProgressComponent {
  readonly transition = injectRouterTransition();
}
```

### Nested RouteView

```typescript
// app.component.ts
@Component({
  selector: "app-root",
  imports: [RouteView, RouteMatch],
  template: `
    <route-view [routeNode]="''">
      <ng-template routeMatch="users">
        <app-users-layout />
      </ng-template>
    </route-view>
  `,
})
export class AppComponent {}

// users-layout.component.ts
@Component({
  selector: "app-users-layout",
  imports: [RouteView, RouteMatch],
  template: `
    <h1>Users</h1>
    <route-view [routeNode]="'users'">
      <ng-template routeMatch="list">
        <app-users-list />
      </ng-template>
      <ng-template routeMatch="profile">
        <app-user-profile />
      </ng-template>
    </route-view>
  `,
})
export class UsersLayoutComponent {}
```

---

## RouterErrorBoundary

Declarative error handling for navigation errors. Shows an error template alongside children when a navigation error occurs (guard rejections, route not found, and other transition errors).

```typescript
import { Component } from "@angular/core";
import {
  RouterErrorBoundary,
  RealLink,
  type ErrorContext,
} from "@real-router/angular";
import { RouterError } from "@real-router/core";

@Component({
  selector: "app-navigation",
  imports: [RouterErrorBoundary, RealLink],
  template: `
    <router-error-boundary
      [errorTemplate]="errorTpl"
      (onError)="handleError($event)"
    >
      <nav>
        <a realLink routeName="home">Home</a>
        <a realLink routeName="admin">Admin (guarded)</a>
      </nav>
    </router-error-boundary>

    <ng-template #errorTpl let-error let-reset="resetError">
      <div class="error-toast">
        {{ labelOf(error) }}
        <button (click)="reset()">Dismiss</button>
      </div>
    </ng-template>
  `,
})
export class NavigationComponent {
  labelOf(error: RouterError | Error): string {
    return error instanceof RouterError ? error.code : error.name;
  }

  // `onError` is an Angular output() that emits `{ error, toRoute, fromRoute }`
  // — NOT the bare error. Destructure the payload to grab the bits you
  // need.
  handleError(payload: {
    error: RouterError | Error;
    toRoute: State | null;
    fromRoute: State | null;
  }): void {
    analytics.track("navigation_error", {
      code: this.labelOf(payload.error),
      from: payload.fromRoute?.name,
      to: payload.toRoute?.name,
    });
  }
}
```

The template context is typed as `ErrorContext`:

```typescript
interface ErrorContext {
  $implicit: RouterError | Error; // the navigation error, as it was thrown
  resetError: () => void; // dismiss the error
}
```

The error template renders **alongside** children -- links remain interactive while the error is showing. The error clears automatically on the next successful navigation.

See [RouterErrorBoundary](./RouterErrorBoundary) for full API reference.

---

## Angular-Specific Patterns

### Signals, Not Observables

`injectRoute()` and `injectRouteNode()` return Angular signals, not RxJS observables. No `rxjs` or `@angular/core/rxjs-interop` dependency. Read signals in templates directly or call them in `computed`/`effect`:

```typescript
@Component({
  template: `
    @if (route.routeState().route; as r) {
      <h1>{{ r.name }}</h1>
    }
  `,
})
export class PageComponent {
  readonly route = injectRoute();
}
```

### Injection Context Requirement

All `inject*` functions must be called within an injection context. The constructor and field initializers are both valid:

```typescript
// Field initializer -- preferred
export class MyComponent {
  readonly route = injectRoute(); // valid
}
```

```typescript
// Constructor -- also valid
export class MyComponent {
  readonly route: RouteSignals;

  constructor() {
    this.route = injectRoute(); // valid
  }
}
```

```typescript
// Outside injection context -- throws
export class MyComponent {
  ngOnInit() {
    const route = injectRoute(); // ERROR: not in injection context
  }
}
```

### DestroyRef for Cleanup

Router subscriptions the adapter creates — in its providers, `inject*` functions and directives — clean up automatically via `DestroyRef.onDestroy`. No manual unsubscribe needed.

### Zoneless Compatibility

The adapter is signal-first and does not depend on Zone.js. It works with `provideZonelessChangeDetection()` out of the box.

### Reactive Source Setup via `effect()`

`RealLink`, `RealLinkActive`, and `RouteView` create their subscription sources inside `effect(...)` blocks scheduled from the **constructor** (not `ngOnInit`). Reading signal inputs inside `effect()` makes the source-creation REACTIVE — when an input the effect reads — `[routeName]`, `[to]`, `[routeParams]`, `[routeSearch]`, `[activeStrict]`, `[ignoreQueryParams]`, `[hash]` or `[routeNode]` — changes in AOT, the effect tears down the previous source via `onCleanup` and creates a new one with the current input values. Reading them in the constructor's effect is what keeps this correct under AOT, where inputs are bound after construction. Effect cleanup is bound automatically to the host directive's injection-context `DestroyRef`.

In `RealLink` / `RealLinkActive` the `[routeParams]` read is content-stabilized via `createStableParams` (`shallowEqual`) before the effect consumes it, so a binding that hands a fresh object of the same content only re-creates the source on real content change. See [No Memoization Primitives](#7-no-memoization-primitives) above.

### Empty `routeName` Emits `console.error`

`RealLink` builds its `href` from its inputs. With `routeName=""` (directive default if the input is not bound) there is no route to build it for, so the anchor gets no `href`, and a `console.error` is logged:

```
[real-router] Route "" is not defined. The element will render without an href attribute.
```

To suppress during development, always pass a non-empty `routeName`:

```html
<a realLink routeName="home">Home</a>
```

The anchor still renders correctly (without an `href`) -- only the log is noisy.

A route the router has can lack an `href` too, when its URL cannot be built: `[routeParams]` misses a path param, for one. The line is then `[real-router] The href of route "users.profile" could not be built. The element will render without an href attribute.`, with the error after it. `realLink` removes the `href` an anchor had, and sets it again with the next URL it can build. See [Link](./Link#edge-cases) for the causes.

### Active Class Deduplication

`[realLinkActive]="'active'"` and `class="active"` on the same element produce `class="active"`. `buildActiveClassName` deduplicates active tokens already present in the base class list -- so combining route-driven active class with a static one is safe.

---

> **Fire-and-forget navigation**: `realLink` calls `router.navigate().catch(() => {})` -- a refusal the router expects, such as a guard's or a cancel, is silent, and any other error is logged once as `[router] Unexpected navigation error`, whether or not anything catches it. Use `router.navigate()` directly if you need error handling. Navigation errors still surface via `RouterErrorBoundary` (separate event subscription).

---

## Server-Side Rendering

An application `@angular/ssr` renders declares its router in each entry point, as the SSR entries of the other adapters do: `startServerRouter` in `main.server.ts` starts the router of each server render before Angular creates the application, and `provideClientRouter` in `main.ts` provides the browser's. Both come from `@real-router/angular/ssr`, and the configuration `main.ts` and `main.server.ts` share provides no router. It does provide `provideClientHydration()`: a server render writes hydration data only when its own configuration has the provider, and without that data the browser renders the page again. `provideRealRouter(router)` is the provider of an SPA; the two functions provide their routers through it, so all three give the same `ROUTER`, `NAVIGATOR` and `ROUTE` tokens.

**Peer dependency.** `@angular/ssr` is an optional peer, from 22.2.6 — the first release that handles a rejection of the bootstrap function when the client went away before the render; before it, that rejection, `startServerRouter`'s among them, can reach `unhandledRejection`. Angular's full set of fixes for a client that closes its request early is `@angular/ssr` 22.3.1 with `@angular/core` 22.3.2.

### When to use which

| Use case | Provider |
|----------|----------|
| SPA: a router started before `bootstrapApplication` | `provideRealRouter(router)` |
| Angular SSR (`@angular/ssr` + `outputMode: "server"` + `AngularNodeAppEngine`), request-scoped and multi-tenant routing included | **`startServerRouter(context, { baseRouter, plugins, deps })`** in `main.server.ts` + **`provideClientRouter({ baseRouter, plugins, deps })`** in `main.ts` |
| SSG build-time (in-process `AngularNodeAppEngine` + `getStaticPaths`) | The same pair: the build fetches each page from the running server |

### Setup

```ts
// app.config.ts — the configuration main.ts and main.server.ts share; it provides no router
import { Component, provideZonelessChangeDetection, type ApplicationConfig } from "@angular/core";
import { provideClientHydration } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";

@Component({ selector: "ng-router-stub", template: "" })
class NgRouterStub {}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    // Here, not in main.ts: the server writes hydration data only when its
    // own configuration has the provider. Incremental hydration is on by
    // default since Angular 22.
    provideClientHydration(),
    // Stub Angular Router config — required for @angular/ssr URL matching.
    // Real-Router does the actual app routing via <route-view>.
    provideRouter([{ path: "**", component: NgRouterStub }]),
  ],
};
```

```ts
// app.config.server.ts — server-only additions
import { mergeApplicationConfig, type ApplicationConfig } from "@angular/core";
import { provideServerRendering, withAppShell, withRoutes } from "@angular/ssr";
import { AppComponent } from "./app.component";
import { appConfig } from "./app.config";
import { serverRoutes } from "./app.routes.server";

export const serverConfig = mergeApplicationConfig(appConfig, {
  providers: [
    provideServerRendering(withRoutes(serverRoutes), withAppShell(AppComponent)),
  ],
});
```

```ts
// main.server.ts — each server render's router
import { mergeApplicationConfig } from "@angular/core";
import { bootstrapApplication, type BootstrapContext } from "@angular/platform-browser";
import { startServerRouter } from "@real-router/angular/ssr";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";

import { AppComponent } from "./app.component";
import { serverConfig } from "./app.config.server";
import { createBaseRouter } from "./router/createBaseRouter";
import { loaders } from "./router/loaders";

// Built once, when the module loads; each render starts a clone of it.
const baseRouter = createBaseRouter();

const bootstrap = async (context: BootstrapContext) =>
  bootstrapApplication(
    AppComponent,
    mergeApplicationConfig(
      serverConfig,
      await startServerRouter(context, {
        baseRouter,
        // No browser-plugin here: it touches window.history.
        plugins: [ssrDataPluginFactory(loaders)],
        // The render's Request, or null in a render without one. The request's
        // `signal` becomes the router's `abortSignal`: deps need not return one.
        deps: (request) => ({
          currentUser: parseCookies(request?.headers.get("cookie") ?? ""),
        }),
      }),
    ),
    context,
  );

export default bootstrap;
```

```ts
// main.ts — the browser's router, hydrated from the server's state
import { mergeApplicationConfig } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { provideClientRouter } from "@real-router/angular/ssr";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { ssrDataPluginFactory } from "@real-router/ssr-data-plugin";

import { AppComponent } from "./app.component";
import { appConfig } from "./app.config";
import { createBaseRouter } from "./router/createBaseRouter";
import { loaders } from "./router/loaders";

bootstrapApplication(
  AppComponent,
  mergeApplicationConfig(appConfig, {
    providers: [
      provideClientRouter({
        baseRouter: createBaseRouter(),
        plugins: [browserPluginFactory(), ssrDataPluginFactory(loaders)],
        deps: { currentUser: parseCookies(document.cookie) },
      }),
    ],
  }),
).catch((err: unknown) => console.error(err));
```

A plugin that touches `window.history` or `window.location` — `browser-plugin`, `navigation-plugin`, `hash-plugin` — goes in `main.ts` only.

### Lifecycle per request (server)

`@angular/ssr` runs the bootstrap function `main.server.ts` exports for every server render, and `startServerRouter` runs inside it, before `bootstrapApplication`:

1. It reads the render's `REQUEST` from `context.platformRef.injector`. A request that already closed rejects the call with a `RouterError` coded `CANCELLED`, and nothing is built for it.
2. It clones `baseRouter` with `deps(request)`. The request's own `signal` is the clone's `abortSignal` dependency and replaces one `deps` returns; the base's plugin and guard factories, which the clone runs again, read it too.
3. It registers the router's disposal on the destruction of the render's platform, then applies `plugins`.
4. It starts the router at the request's path and query. Loaders run, and `state.context.data` is populated. While the start runs, the request closing stops the router, and the start rejects with `CANCELLED`. Once the start resolves, the request closing leaves the router its state, and `abortSignal` aborts, so loaders and deferred data learn that the client left.
5. It resolves to an `ApplicationConfig` that provides the router and writes `serializeRouterState(state)` to Angular's `TransferState`; `main.server.ts` merges it into the server's configuration.
6. Components render with the started router. After the render, `@angular/ssr` destroys the platform, and the router is disposed.

**A start that rejects** — a guard's refusal, a loader's not-found, redirect or timeout — rejects the bootstrap function with that same value before Angular creates the application, so no `ErrorHandler` of Angular's prints it. `@angular/ssr` destroys the platform, and with it the router, and `AngularNodeAppEngine.handle()` rejects with the value: the `.catch` of `server.ts` maps its `code` to the response — in the `ssr` example `CANNOT_ACTIVATE` → 302, `LOADER_REDIRECT` → its status, `LOADER_NOT_FOUND` → 404, `LOADER_TIMEOUT` → 504. A guard that redirects with `router.navigate()` does not reject the start: the page it opens is rendered at the address the request asked for. To answer with an HTTP redirect, let the guard refuse, and redirect in that `.catch`. When the client went away, `handle()` rejects with Angular's own `AbortError`, and a `.catch` that returns on `request.signal.aborted` prints nothing.

### Renders without a request

The build's route extraction and app shell, and each `RenderMode.Prerender` page, get no `REQUEST`. There `startServerRouter` clones the base with `deps(null)`, starts the router at `"/"` and writes nothing to `TransferState`: the CSR shell is served to many addresses, and a `RenderMode.Prerender` page renders the page of `"/"`. The `ssg` example therefore pre-renders by fetching each URL from the running server. A start that rejects here fails the build.

### Browser

`provideClientRouter(setup)` clones `baseRouter` with `deps` and applies `plugins` when `main.ts` calls it; `scrollRestoration`, `scrollSpy` and `viewTransitions` in `setup` are the options of `provideRealRouter`. Before the first render, its app initializer:

- with the server's state in `TransferState` — calls `hydrateRouter(router, json)` and removes the entry, so `ssr-data-plugin` reuses the server's `state.context.data` without running the loader again on first paint ([SSR Hydration](./SSR-Hydration));
- otherwise — a page served from the CSR shell — starts the router at the browser's address: under a URL plugin, as the plugin reads it, `base` included, or else at `location.pathname + location.search`.

**A first page that does not open** — a guard refuses it, no route matches under `allowNotFound: false`, a guard throws — does not reject `bootstrapApplication`: the application renders over a running router that shows no page, and a link or `router.navigate()` opens one, from a microtask of `onTransitionError` too. A refusal writes nothing; an error a guard or a codec threw goes to the router's logger as `[angular] the first page did not open`. `injectRoute()`, `injectRouteEnter()` and `injectDeferred()` throw until a page opens, so a component that renders before that reads the route through `injectRouteNode("")`, whose `route` may be `undefined`. A payload that does not parse, and a loader that fails after its page has opened, still reject the bootstrap.

After the application's first render, `provideRealRouter` calls `router.completeHydration()`, which moves the router to the state the address shows when it is not the server's ([SSR Hydration § Completing hydration](./SSR-Hydration#completing-hydration)). The router is disposed with the application.

### Configuration errors

| Mistake | What happens |
|---------|--------------|
| `provideClientRouter` in the shared configuration, with `startServerRouter` | Every server render throws a configuration error that names `main.ts` as its place |
| `provideClientRouter` in the shared configuration, no `startServerRouter` | A render with a request throws the same error. A build render does not, and nothing is guaranteed there: every build render of the process gets the router created when the module loaded, and its second start rejects |
| The configuration `startServerRouter` resolves to is not merged | The first render throws: "`<function>` must be used within a provideRealRouter context" |

Two applications from one `provideClientRouter` call are not supported: the router is created at the call, so a second bootstrap with the same providers gets a router already started.

### Verified patterns (from working examples)

1. **Per-request `cloneRouter` isolation** — 10+ concurrent requests for `/users/:id` return distinct correct payloads with no state bleed.
2. **Cookie-based DI through `deps(request)`** — `currentUser` derived per-request from `request.headers.get("cookie")` flows into `canActivate` guards via `getDep("currentUser")`.
3. **`@defer` incremental hydration** — the server renders the `@defer` blocks that have a hydrate trigger; the browser hydrates Reviews on interaction and RelatedItems on hover, each from its own JS chunk, and replays the click that started the hydration. Incremental hydration, on by default under `provideClientHydration()` since Angular 22, integrates with `provideClientRouter` cleanly.
4. **SSR-only loader contract** — `ssr-data-plugin` intercepts `router.start()`, NOT `router.navigate()`. After hydration, CSR navigations via `realLink` do NOT re-run loaders unless `invalidate(router, "data")` marked the data stale. Same contract as Vue/Solid/Svelte.
5. **`canActivate` guard in SSR context** — guards run during the server-side start; a refusal rejects `startServerRouter` with `CANNOT_ACTIVATE` → `handle()` rejects → the `.catch` in `server.ts` → 302 redirect.
6. **Static path generation for SSG** — `getStaticPaths(baseRouter, entries)` enumerates leaf routes; build script boots `server.mjs` in-process on a build-only port and `fetch`-es each URL to capture HTML.

### Known constraints

1. **`@angular/router` with a stub wildcard route** required to satisfy `@angular/ssr`'s URL matching: `@angular/ssr` declares `@angular/router` a peer dependency, so the app installs it. Real-Router does the actual app routing via `<route-view>`; `@angular/router` is purely a placeholder.
2. **`security.allowedHosts: ["localhost"]`** required in `angular.json` `architect.build.options.security` — Angular 22 SSR rejects unrecognized hosts by default (SSRF prevention).
3. **`server-runner.mjs` Node wrapper** for runtime SSR — `outputMode: "server"` produces a `server.mjs` whose `isMainModule` check is fragile across @angular/ssr versions. The wrapper imports `app` from the compiled bundle and explicitly calls `listen()`.
4. **SSG through `renderApplication` takes `renderApplication` and `REQUEST` from the server bundle.** The built `main.server.mjs` carries its own copy of `@angular/core`. When `main.server.ts` re-exports both and each render gets a `REQUEST` for its URL in `platformProviders`, each page renders its own route, and its state reaches `TransferState`. Imported from `node_modules`, `renderApplication` fails with NG0201 (with `@angular/compiler` loaded), with a `REQUEST` and without one: the bundle's bootstrap asks the platform built on the `node_modules` copy for a token of the bundle's copy. A `REQUEST` from `node_modules` is a token `startServerRouter` does not read, so every page renders the page of `"/"`. The SSG example boots `server.mjs` in-process during the build and `fetch`-es each URL instead.
5. **`/admin` without auth returns 302**: the guard's `CANNOT_ACTIVATE` rejects `startServerRouter`, and the `.catch` in `server.ts` answers with a redirect. **`/nonexistent` returns 404** with the NotFound page: Real-Router's `allowNotFound: true` resolves `UNKNOWN_ROUTE` without throwing, and the page's `<http-status-code [code]="404" />` sets the status.

### Working examples

- [`examples/web/angular/ssr-examples/ssr/`](https://github.com/greydragon888/real-router/tree/master/examples/web/angular/ssr-examples/ssr) — Classical SSR with Express + AngularNodeAppEngine, cookie-based DI, auth guards, nested loaders. **52 e2e scenarios.**
- [`examples/web/angular/ssr-examples/ssr-mixed/`](https://github.com/greydragon888/real-router/tree/master/examples/web/angular/ssr-examples/ssr-mixed) — Mixed SSR/CSR routes — server-rendered + CSR-only in the same app. **12 e2e scenarios.**
- [`examples/web/angular/ssr-examples/ssr-streaming/`](https://github.com/greydragon888/real-router/tree/master/examples/web/angular/ssr-examples/ssr-streaming) — Streaming SSR with incremental hydration: the server renders the `@defer` blocks that have a hydrate trigger, and the browser hydrates Reviews on interaction and RelatedItems on hover. **24 e2e scenarios.** See [Streaming SSR — Angular Counterpart](./Streaming-SSR#angular-counterpart) for the model comparison.
- [`examples/web/angular/ssr-examples/ssg/`](https://github.com/greydragon888/real-router/tree/master/examples/web/angular/ssr-examples/ssg) — Static site generation via in-process `AngularNodeAppEngine` + `getStaticPaths()` + sirv preview. **26 e2e scenarios.**

`ssr/e2e/ssr-boundaries.spec.ts` covers `<client-only>` and `<server-only>`.

See also [SSR Hydration — Same flow in Angular 22](./SSR-Hydration#same-flow-in-angular-22) for the hydration round-trip diagram.

---

## See Also

- [RouterProvider](./RouterProvider) . [Link](./Link) . [RouteView](./RouteView)
- [useRouter](./useRouter) . [useRoute](./useRoute) . [useRouteNode](./useRouteNode) . [useNavigator](./useNavigator) . [useRouteUtils](./useRouteUtils) . [useRouterTransition](./useRouterTransition)
- [@real-router/sources](./sources-package) -- subscription layer used internally
- [Building a Framework Adapter](./sources-adapter-guide) -- how adapters work
