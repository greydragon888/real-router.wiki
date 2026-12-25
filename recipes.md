# Recipes

Practical patterns for using Real-Router as a **data provider** — loading data, managing side effects, and orchestrating application state through the plugin system.

> Real-Router maps URLs to **data** (`State`), not components. These recipes show how to use that data to drive your application beyond rendering.

## Table of Contents

- [Config-Driven Plugins](#config-driven-plugins) — the core pattern
- [Analytics](#analytics)
- [Route-Driven Data Loading](#route-driven-data-loading)
- [Route-Level Cleanup](#route-level-cleanup)
- [Auth Guard with Redirect](#auth-guard-with-redirect)
- [Declarative Error Handling with RouterErrorBoundary](#declarative-error-handling-with-routererrorboundary)
- [Loading Indicator](#loading-indicator)
- [Routes of a Lazily Loaded Module](#routes-of-a-lazily-loaded-module)
- [Scroll Restoration](#scroll-restoration)
- [Custom Parameter Serialization](#custom-parameter-serialization)
- [Scroll Preservation Without keepAlive](#scroll-preservation-without-keepalive)
- [Form Draft Auto-Save](#form-draft-auto-save)
- [Analytics: Time on Page](#analytics-time-on-page)
- [Combining Recipes](#combining-recipes)

## Config-Driven Plugins

The most powerful pattern in Real-Router. Add **custom fields** to your route config — plugins read them at runtime via `getRouteConfig()` and act accordingly. No hardcoded route names, no switch/case — the route config becomes the single source of truth.

### The Pattern

```typescript
import { createRouter } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";
import type { Params, SearchParams, PluginFactory } from "@real-router/core";

// The router's dependency map, and the shapes of the route fields the plugins read
interface Dependencies {
  api: ApiClient;
  store: Store;
}
type LoadData = (
  params: Params,
  search: SearchParams,
  api: ApiClient,
  signal?: AbortSignal,
) => Promise<unknown>;
type Cleanup = (store: Store) => void;

// 1. Route config with custom fields
const routes = [
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users?page&sort",
    // Filters and pagination are QUERY names, so they arrive in `search`
    loadData: (params: Params, search: SearchParams, api: ApiClient) =>
      api.getUsers(search),
    cleanup: (store: Store) => store.users.clear(),
    children: [
      {
        name: "profile", // → users.profile at /users/:id
        path: "/:id",
        loadData: (params: Params, search: SearchParams, api: ApiClient) =>
          api.getUser(params.id),
      },
    ],
  },
  {
    name: "settings",
    path: "/settings",
    // no loadData — plugin simply skips this route
  },
];

// 2. Generic plugin — reads config, no hardcoded route names.
// getRouteConfig returns the fields as `unknown`, so each read names its shape.
const dataPlugin: PluginFactory<Dependencies> = (router, getDep) => {
  const { getRouteConfig } = getPluginApi(router);

  return {
    onTransitionSuccess(toState, fromState) {
      // Cleanup previous route if it declared a cleanup function
      if (fromState) {
        const cleanup = getRouteConfig(fromState.name)?.cleanup as
          | Cleanup
          | undefined;
        cleanup?.(getDep("store"));
      }

      // Load data for new route if it declared a loader.
      // Hand over BOTH channels — a list route's filters live in `search`,
      // and `toState.params` alone would be an empty bag.
      const loadData = getRouteConfig(toState.name)?.loadData as
        | LoadData
        | undefined;

      // Return the load: the router reports its rejection through the
      // logger, and a load nobody holds becomes an unhandled rejection.
      return loadData?.(toState.params, toState.search, getDep("api"));
    },
  };
};

// 3. Register and go — the router holds the services the plugin reads
const router = createRouter(routes, {}, { api: apiClient, store: rootStore });
router.usePlugin(dataPlugin);
```

### Why This Works

- **Route config is the single source of truth** — developers see what happens on each route without reading plugin code
- **Plugins are generic** — one data plugin handles all routes, no matter how many
- **Adding a new route = adding a config entry** — no code changes in plugins
- **Removing a field = removing behavior** — no cleanup in plugin code needed
- **Custom fields are type-safe** — use TypeScript module augmentation to type them:

```typescript
declare module "@real-router/core" {
  interface Route {
    loadData?: LoadData;
    cleanup?: Cleanup;
  }
}
```

[route-meta](../tree/master/examples/web/react/route-meta) (React) runs the pattern: `title`, `breadcrumb` and `requiredPermissions` on the routes give the heading, the tab's title, the breadcrumbs, the menu's notes and one guard per route that requires something.

### Real-World Example: Full Data Lifecycle

```typescript
// Every loader takes the same arguments the plugin passes: (params, search, api, signal)
const routes = [
  {
    name: "dashboard",
    path: "/dashboard",
    loadData: (params: Params, search: SearchParams, api: ApiClient) =>
      api.getDashboardStats(),
    cleanup: (store: Store) => store.dashboard.reset(),
    abortOnLeave: true,
  },
  {
    name: "users",
    path: "/users?page&sort",
    // page and sort are query names, so they arrive in `search`
    loadData: (params: Params, search: SearchParams, api: ApiClient) =>
      api.getUsers({
        page: search.page ?? 1,
        sort: search.sort ?? "name",
      }),
    cleanup: (store: Store) => store.users.clear(),
    children: [
      {
        name: "profile", // → users.profile at /users/:id
        path: "/:id",
        loadData: (params: Params, search: SearchParams, api: ApiClient) =>
          api.getUser(params.id),
        cleanup: (store: Store) => store.users.clearProfile(),
      },
    ],
  },
];

// One plugin manages the entire data lifecycle
const dataLifecyclePlugin: PluginFactory<Dependencies> = (router, getDep) => {
  const { getRouteConfig } = getPluginApi(router);
  let abortController: AbortController | null = null;

  return {
    onTransitionSuccess(toState, fromState) {
      const store = getDep("store");
      const api = getDep("api");

      // Abort pending requests from previous route
      if (fromState) {
        const prevConfig = getRouteConfig(fromState.name);
        if (prevConfig?.abortOnLeave) abortController?.abort();
        (prevConfig?.cleanup as Cleanup | undefined)?.(store);
      }

      // Load data for new route
      const loadData = getRouteConfig(toState.name)?.loadData as
        | LoadData
        | undefined;
      if (!loadData) return;

      const controller = new AbortController();

      abortController = controller;

      // Returned, so the router logs a failed load; a load aborted on leave
      // is not a failure
      return loadData(
        toState.params,
        toState.search,
        api,
        controller.signal,
      ).catch((error: unknown) => {
        if (!controller.signal.aborted) throw error;
      });
    },
  };
};
```

## Analytics

Track page views on every navigation.

```typescript
const analyticsPlugin: PluginFactory = () => ({
  onTransitionSuccess(toState, _fromState, { revalidate }) {
    // A replace() of the route table is not a visit
    if (revalidate) return;

    gtag("event", "page_view", {
      page_title: toState.name,
      page_path: toState.path,
    });
  },
});

router.usePlugin(analyticsPlugin);
```

**With transition tracking** — measure navigation duration:

```typescript
import type { PluginFactory, State } from "@real-router/core";

const analyticsPlugin: PluginFactory = () => {
  // A not-found page and a replace() of the route table reach
  // onTransitionSuccess with no start before them. Only a transition's own
  // success carries the context its start did.
  let started: { context: State["context"]; at: number } | undefined;

  return {
    onTransitionStart(toState) {
      started = { context: toState.context, at: performance.now() };
    },
    onTransitionSuccess(toState) {
      if (toState.context !== started?.context) return;

      gtag("event", "navigation", {
        page_path: toState.path,
        duration_ms: Math.round(performance.now() - started.at),
      });
    },
  };
};
```

## Route-Driven Data Loading

Load data when entering a route, driven entirely by the route name and params.

### Basic: Loader Map

```typescript
import type { Params, SearchParams, PluginFactory, State } from "@real-router/core";

// Both channels: path slots in `params`, query names in `search`
type Loader = (params: Params, search: SearchParams) => Promise<void>;

const loaders: Record<string, Loader> = {
  users: (_params, search) => store.users.fetchList(search), // ?page&sort
  "users.profile": (params) => store.users.fetchProfile(params.id), // /:id
  dashboard: () => store.dashboard.fetchStats(),
};

const dataPlugin: PluginFactory = () => ({
  onTransitionSuccess(toState) {
    // Returned, so the router logs a failed load
    return loaders[toState.name]?.(toState.params, toState.search);
  },
});

router.usePlugin(dataPlugin);
```

### With DI: Access Services via getDependency

```typescript
// The type argument is the router's dependency map — it types getDep
const dataPlugin: PluginFactory<{ api: ApiClient; store: Store }> = (router, getDep) => ({
  async onTransitionSuccess(toState) {
    const api = getDep("api");
    const store = getDep("store");

    switch (toState.name) {
      case "users":
        store.users.setList(await api.getUsers(toState.search)); // filters
        break;
      case "users.profile":
        store.users.setProfile(await api.getUser(toState.params.id)); // path slot
        break;
    }
  },
});

// Register dependencies before start
import { getDependenciesApi } from "@real-router/core/api";

const deps = getDependenciesApi(router);
deps.set("api", apiClient);
deps.set("store", rootStore);
```

### With Param Change Detection

Only reload data when relevant params actually changed — not on every navigation:

```typescript
const dataPlugin: PluginFactory = () => ({
  onTransitionSuccess(toState, fromState) {
    // Skip if same route and same id. Compare whichever channel your loader
    // reads — a list keyed by `?page` needs `search`, not `params`.
    if (
      fromState?.name === toState.name &&
      fromState?.params.id === toState.params.id &&
      fromState?.search.page === toState.search.page
    ) {
      return;
    }

    return loaders[toState.name]?.(toState.params, toState.search);
  },
});
```

## Route-Level Cleanup

Dispose resources when leaving a route — cancel subscriptions, clear stores, abort requests.

```typescript
type Cleanup = () => void;

const cleanups: Record<string, Cleanup> = {
  "users.profile": () => store.users.clearProfile(),
  dashboard: () => store.dashboard.clearStats(),
};

const cleanupPlugin: PluginFactory = () => ({
  onTransitionSuccess(toState, fromState) {
    if (fromState) {
      cleanups[fromState.name]?.();
    }
  },
});

router.usePlugin(cleanupPlugin);
```

### Combined: Load + Cleanup

```typescript
const dataLifecyclePlugin: PluginFactory = () => ({
  onTransitionSuccess(toState, fromState) {
    // 1. Cleanup previous route
    if (fromState) {
      cleanups[fromState.name]?.();
    }

    // 2. Load new route's data
    return loaders[toState.name]?.(toState.params, toState.search);
  },
});
```

## Auth Guard with Redirect

Block navigation to protected routes and redirect to login.

```typescript
import { createRouter } from "@real-router/core";
import { getLifecycleApi, getPluginApi } from "@real-router/core/api";

// The login route declares the query name: { name: "login", path: "/login?returnTo" }
const router = createRouter(routes, {}, { authService });
const lifecycle = getLifecycleApi(router);

// Guard: block if not authenticated
lifecycle.addActivateGuard("admin", (router, getDep) => (toState) => {
  const auth = getDep("authService");
  if (!auth.isAuthenticated()) {
    // The navigation started here supersedes this one, start()'s included, so a
    // deep link reaches login too. returnTo carries the address, path and query
    void router.navigate("login", {}, { returnTo: toState.path });
    return false;
  }
  return true;
});

// After login: return to the address the user asked for, replacing the login page's entry
async function handleLogin(credentials: Credentials) {
  await authService.login(credentials);
  const returnTo = router.getState()?.search.returnTo;
  // Matched against the router's own routes, so the address cannot lead out of the app
  const target =
    typeof returnTo === "string" ? getPluginApi(router).matchPath(returnTo) : undefined;

  if (target) {
    await router.navigate(target.name, target.params, target.search, { replace: true });
  } else {
    await router.navigate("home", {}, undefined, { replace: true });
  }
}
```

A session the API ends under a page that is already open takes the same return: [session-expiry](../tree/master/examples/web/react/session-expiry) (React) reads the 401 in one request helper, signs out, and opens sign-in with the page's path and query in `returnTo`.

### Role-Based Access

```typescript
const roles: Record<string, string[]> = {
  admin: ["admin"],
  settings: ["admin", "manager"],
};

// A guard runs when its route is entered, so admin's covers admin.users too
for (const [name, allowed] of Object.entries(roles)) {
  lifecycle.addActivateGuard(name, (router, getDep) => () => {
    const user = getDep("authService").getUser();
    return allowed.includes(user.role);
  });
}
```

[route-meta](../tree/master/examples/web/react/route-meta) (React) keeps the roles on the routes instead: a plugin guards every route that declares a `requiredPermissions` field, and its guard reads the field when it runs.

## Declarative Error Handling with RouterErrorBoundary

Show navigation errors as a toast without imperative `try/catch`:

```tsx
import { RouterError } from "@real-router/core";
import { RouterErrorBoundary, Link } from "@real-router/react";

// An error a guard threw arrives as it was thrown, and may have no code
const labelOf = (error: Error): string =>
  error instanceof RouterError ? error.code : error.name;

function Navigation() {
  return (
    <RouterErrorBoundary
      fallback={(error, resetError) => (
        <div className="error-toast">
          {labelOf(error)} <button onClick={resetError}>×</button>
        </div>
      )}
      onError={(error) => console.error("Nav error:", labelOf(error))}
    >
      <nav>
        <Link routeName="home">Home</Link>
        <Link routeName="admin">Admin (guarded)</Link>
      </nav>
    </RouterErrorBoundary>
  );
}
```

Auto-resets on successful navigation. See [RouterErrorBoundary](./RouterErrorBoundary) for details.

## Loading Indicator

Show a global loading indicator during async navigations.

### With React

```tsx
import { useRouterTransition } from "@real-router/react";

function GlobalProgress() {
  const { isTransitioning } = useRouterTransition();
  if (!isTransitioning) return null;
  return <div className="progress-bar" />;
}
```

### With Vanilla JS (Plugin)

```typescript
import type { PluginFactory, State } from "@real-router/core";

const loadingPlugin: PluginFactory = () => {
  // A navigation refused before it starts (SAME_STATES, ROUTE_NOT_FOUND) is
  // reported on onTransitionError too, possibly while a transition is still
  // pending. Only that transition's own error carries a toState with the
  // context its start did.
  let shownFor: State | undefined;

  const setLoader = (display: string): void => {
    document.getElementById("loader")!.style.display = display;
  };

  const hide = (): void => {
    shownFor = undefined;
    setLoader("none");
  };

  return {
    onTransitionStart(toState) {
      shownFor = toState;
      setLoader("block");
    },
    onTransitionSuccess: hide,
    onTransitionError(toState) {
      if (toState?.context === shownFor?.context) {
        hide();
      }
    },
    onTransitionCancel: hide,
  };
};
```

## Routes of a Lazily Loaded Module

A feature's routes can ship with its code. The shell declares the feature's mount route, so its links work before the module loads, and the module, loaded with `import()`, adds the routes under it with [`getRoutesApi(router).add(routes, { parent })`](./addRoute#parent-option). Until it has, no route matches an address under the mount, so the router has to load the module before it needs the routes: at `start()`, for a deep link or a reload, and on a navigation into the feature. The router is created with `allowNotFound: true`, so an address no route matches is a 404.

```typescript
import {
  getLifecycleApi,
  getPluginApi,
  getRoutesApi,
} from "@real-router/core/api";
import { errorCodes, RouterError } from "@real-router/core";

import type { PluginFactory, Route } from "@real-router/core";
import type { Router } from "@real-router/core/types";

/** What a feature's module exports: the routes under its mount route. */
interface FeatureModule {
  routes: Route[];
}

/** Each feature by the name of its mount route, which the shell declares. */
declare const features: Record<string, () => Promise<FeatureModule>>;
// e.g. { reports: () => import("./features/reports") }

/** The feature whose mount route's path is `path` or a prefix of it. */
function featureOf(router: Router, path: string): string | undefined {
  const target = path.split(/[?#]/, 1)[0];

  return Object.keys(features).find((name) => {
    const mount = router.buildPath(name);

    return target === mount || target.startsWith(`${mount}/`);
  });
}

export const lazyRoutesPluginFactory: PluginFactory = (router) => {
  const api = getPluginApi(router);
  const lifecycle = getLifecycleApi(router);
  // Per router: each one adds the routes to its own tree.
  const loads = new Map<string, Promise<void>>();
  const loaded = new Set<string>();

  /** Loads a feature's module once and adds its routes under its mount route. */
  const loadFeature = (name: string): Promise<void> => {
    let loading = loads.get(name);

    if (loading === undefined) {
      loading = features[name]().then((module) => {
        getRoutesApi(router).add(module.routes, { parent: name });
        loaded.add(name);
      });
      // A failed load is tried again on the next call.
      loading.catch(() => loads.delete(name));
      loads.set(name, loading);
    }

    return loading;
  };

  // A deep link or a reload: load the feature before the router matches the
  // address. A failed load leaves the address unmatched, so the start lands
  // on the 404.
  const removeInterceptor = api.addInterceptor("start", async (next, path) => {
    const name =
      path === undefined || api.matchPath(path) !== undefined
        ? undefined
        : featureOf(router, path);

    if (name !== undefined) {
      await loadFeature(name).catch(() => undefined);
    }

    return next(path);
  });

  // A navigation into a feature waits for its module; the guard never
  // refuses, and it answers at once when the module has loaded.
  for (const name of Object.keys(features)) {
    lifecycle.addActivateGuard(
      name,
      () => () =>
        loaded.has(name) ||
        loadFeature(name).then(
          () => true,
          () => true,
        ),
    );
  }

  return {
    teardown() {
      removeInterceptor();

      try {
        for (const name of Object.keys(features)) {
          lifecycle.removeActivateGuard(name);
        }
      } catch (error) {
        // dispose() refuses the lifecycle API before it tears the plugins
        // down, and it drops the guards itself.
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

- **Register the plugin before the URL plugin.** `start` interceptors run last-registered first, so the URL plugin's reads the address and hands it to this one. Registered after it, this one receives no address, and a deep link starts on the 404.
- **The page on screen stays** while a navigation waits on the guard; [`useRouterTransition`](./useRouterTransition) says which route it waits for. Until the module has loaded, [`canNavigateTo()`](./canNavigateTo) answers `false` for the mount route: it asks the guards synchronously, and this guard answers with a promise.
- **An address the module does not declare** is a 404 once the module has loaded.
- **Opening the address of a 404 again** once its module has loaded — a deep link whose module failed, say — takes `reload: true`: the router refuses a navigation to the path on screen with `SAME_STATES`.

[lazy-routes](../tree/master/examples/web/react/lazy-routes) (React) runs the pattern with two features, a page that says when a module failed to load, and Retry.

## Scroll Restoration

> **Builtin utility available.** Scroll restoration is provided by `shared/dom-utils/createScrollRestoration` — opt-in via `RouterProvider.scrollRestoration` on every framework adapter. Prefer the builtin over a custom plugin; it reads the step through history from the URL plugin (browser-, navigation- or memory-plugin), persists positions to `sessionStorage`, re-applies a restore for up to ten more frames, and handles anchor scrolling and custom scroll containers.

### Recommended (builtin)

```tsx
// React / Preact / Solid
<RouterProvider router={router} scrollRestoration={{ mode: "restore" }}>
  <App />
</RouterProvider>
```

```typescript
// Angular
provideRealRouter(router, { scrollRestoration: { mode: "restore" } });
```

See [Scroll Restoration](./Scroll-Restoration) for the behavior matrix, virtual-scroll recipe, and design trade-offs.

> **Companion utility — Scroll Spy.** For long-form articles where the URL hash should *track* the visible section (opposite direction — scroll → URL), see [Scroll Spy](./Scroll-Spy). Pair `RouterProvider.scrollSpy={{ selector: "[id]:is(h2,h3)" }}` with `<Link hash>` for a TOC sidebar that auto-highlights as the user scrolls. The two utilities compose cleanly: scroll-restoration skips scroll-spy emits via the portable `state.transition.replace` flag, so they don't fight over scroll position.

### Manual plugin (for custom semantics)

Below remains as a reference if you need scroll behavior that differs from the builtin (e.g. scroll-to-top on push without hash handling, or restoration tied to a custom history model):

```typescript
const positions = new Map<string, number>();

const scrollPlugin: PluginFactory = () => ({
  onTransitionStart(toState, fromState) {
    if (fromState) {
      positions.set(fromState.name, window.scrollY);
    }
  },
  onTransitionSuccess(toState, fromState, opts) {
    if (opts?.replace) {
      // Back/forward — restore saved position
      const saved = positions.get(toState.name);
      window.scrollTo(0, saved ?? 0);
    } else {
      // New navigation — scroll to top
      window.scrollTo(0, 0);
    }
  },
});
```

## Custom Parameter Serialization

Use `encodeParams` / `decodeParams` on a route to transform values between your
application's types and their URL representation. Both receive the route's two
channels and return them: `({ params, search }) => ({ params, search })`.
`decodeParams` receives the URL's values — path slots as strings, query values
as the parser typed them (`UrlChannels`) — and returns
[state values](State#params); `encodeParams` receives state values and returns
what the URL prints.

- `params` — the path slots (`/users/:id`).
- `search` — the query params (`?page&limit`).
- `decodeParams` runs on `matchPath` (URL → state); `encodeParams` on
  `buildPath` (state → URL), and on the state `matchPath` makes: a URL whose
  state does not print is refused.

> **Three rules.** Return **both** channels — a codec that returns only one drops
> the other. Treat the input as read-only: build new objects
> (`{ ...params }`, `{ ...search }`) rather than mutating what you were handed.
> Spread them, too: `params` holds every slot of the URL, a parent route's and
> the root path's included, so a codec that rebuilds it from its own key drops
> the others — `buildPath` throws `[router.buildPath] Missing required param` for
> them, and a reload of the URL is refused with the same error. And keep the pair inverse: only the URL side runs `decodeParams` — `navigate`,
> `buildPath` and `<Link>` take params in the form it returns — so it must turn
> what `encodeParams` prints back into exactly what it was given, and add no
> key. A key only the decoder writes is in `route.params` after a reload and
> missing after a link; derive such a value in a
> [`forwardState` interceptor](forwardState#plugin-interception-via-addinterceptor)
> instead, which both directions run.

Which channel a value lives in follows from the route path, so a codec for a
query param touches `search` and leaves `params` alone:

### What Needs a Codec (and What Does Not)

The query channel already round-trips numbers and booleans on its own: the URL
parser types them on the way in, and the URL builder prints them on the way out.
No codec is involved.

```typescript
{ name: "users", path: "/users?page&limit&active" }

// buildPath("users", {}, { page: 2, limit: 50, active: true })
//   → /users?page=2&limit=50&active=true
// matchPath("/users?page=2&limit=50&active=true").search
//   → { page: 2, limit: 50, active: true }   (number, number, boolean)
```

**Path slots are different — they are always strings.** Typing one is a codec's
job, and it touches the `params` channel only:

```typescript
{
  name: "post",
  path: "/posts/:id",
  decodeParams: ({ params, search }) => ({
    params: { ...params, id: Number(params.id) },
    search,
  }),
  encodeParams: ({ params, search }) => ({
    params: { ...params, id: String(params.id) },
    search,
  }),
}

// matchPath("/posts/42").params → { id: 42 }   (number)
```

So reach for a codec when the value's shape is something the URL cannot express
on its own — a date, an object, a custom format — or when a path slot needs a
type. The recipes below are those cases.

The decoder also decides about a value that is not the route's, `/posts/abc`
above: throwing [`noMatch()`](./noMatch) sends the URL where a URL no route matches
goes, and any other throw refuses it.

### Dates

A day in the URL is the calendar day where the user is, so both halves work in
local time:

```typescript
const toDay = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

// A date-time string without an offset parses as local time. A value that is no
// day gives nothing, and the page opens without it.
const fromDay = (day: string): Date | undefined => {
  const date = new Date(`${day}T00:00`);

  return Number.isNaN(date.getTime()) ? undefined : date;
};
```

```typescript
{
  name: "events",
  path: "/events?from&to",
  decodeParams: ({ params, search }) => ({
    params,
    search: {
      ...search,
      from: search.from ? fromDay(search.from as string) : undefined,
      to: search.to ? fromDay(search.to as string) : undefined,
    },
  }),
  encodeParams: ({ params, search }) => ({
    params,
    search: {
      ...search,
      from: search.from instanceof Date ? toDay(search.from) : search.from,
      to: search.to instanceof Date ? toDay(search.to) : search.to,
    },
  }),
}

// navigate("events", {}, { from: new Date(2024, 2, 15), to: new Date(2024, 2, 30) })
// URL: /events?from=2024-03-15&to=2024-03-30
```

> **Not UTC.** `toISOString()` prints the UTC day, and east of Greenwich a local
> midnight is still the previous day in UTC: in UTC+7, `new Date(2024, 2, 15)`
> would print `2024-03-14`. A date-only string parses as UTC midnight, which west
> of Greenwich is the previous local day: `new Date("2024-03-15")` is March 14 in
> New York.

> **Keep a link's `Date` exactly as fine as its URL.** Core compares two `Date`s
> by their time, so a link built with a time of day — `new Date()` under this
> day codec — commits a state a reload of its URL does not: the reload decodes
> local midnight, and `validation-plugin` reports the key. Pass the day:
> `new Date(2024, 2, 15)`.

### JSON-Encoded Objects in Query Params

When you need to pass an object (e.g. a filter) as a single query parameter:

```typescript
// A value that is no JSON gives nothing, and the page opens without it.
const fromJson = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
```

```typescript
{
  name: "catalog",
  path: "/catalog?filter",
  decodeParams: ({ params, search }) => ({
    params,
    search: {
      ...search,
      filter: search.filter ? fromJson(search.filter as string) : undefined,
    },
  }),
  encodeParams: ({ params, search }) => ({
    params,
    search: {
      ...search,
      filter: search.filter ? JSON.stringify(search.filter) : undefined,
    },
  }),
}

// navigate("catalog", {}, { filter: { status: "active", category: "tools" } })
// URL: /catalog?filter=%7B%22status%22%3A%22active%22%2C%22category%22%3A%22tools%22%7D
// state.search: { filter: { status: "active", category: "tools" } }
```

> **Anyone can edit a URL.** A bare `JSON.parse` in the decoder throws on
> `?filter=garbage`, and the router refuses the whole URL: `start()` rejects over a
> filter the page can do without.

> **Trade-off:** JSON in a URL is compact and self-contained but produces long,
> hard-to-read URLs. Good for internal state; poor for URLs shared with users.

Core compares two plain objects by their `JSON.stringify` text, so key order
counts: `JSON.parse` keeps the order the encoder printed, and the decoded filter
equals the link's. A URL without `?filter` decodes to no `filter` at all — a
decoder that filled in `{}` would add a key a link does not carry.

### Nested Objects with `qs` (Bracket Notation)

For human-readable nested params (`?filter[status]=active&filter[role]=admin`),
use a third-party library like [`qs`](https://github.com/ljharb/qs). Keep the
work on the query channel — that is where bracket notation lives:

```typescript
import qs from "qs";

import type { ParamsSearch, SearchParams } from "@real-router/core";

// Reusable codec for a set of object-valued query params
function qsSearch(...keys: string[]) {
  const keySet = new Set(keys);

  const map = (
    search: SearchParams,
    fn: (value: unknown) => unknown,
    when: (value: unknown) => boolean,
  ): SearchParams => {
    const result: SearchParams = { ...search };

    for (const key of keySet) {
      if (when(result[key])) {
        result[key] = fn(result[key]) as SearchParams[string];
      }
    }

    return result;
  };

  return {
    decodeParams: ({ params, search }: ParamsSearch): ParamsSearch => ({
      params,
      search: map(
        search,
        (value) => qs.parse(value as string),
        (value) => typeof value === "string",
      ),
    }),
    encodeParams: ({ params, search }: ParamsSearch): ParamsSearch => ({
      params,
      search: map(
        search,
        (value) => qs.stringify(value as Record<string, unknown>),
        (value) => Boolean(value) && typeof value === "object",
      ),
    }),
  };
}
```

```typescript
// Usage
{
  name: "catalog",
  path: "/catalog?filter&sort",
  ...qsSearch("filter"),  // only "filter" goes through qs; "sort" stays as-is
}
```

### Reusable Codec Factory

If many routes need the same coercion, extract a factory. Declare which channel
each key belongs to, so one schema covers a route that types both:

```typescript
import type { ParamsSearch } from "@real-router/core";

type ValueType = "number" | "boolean" | "date" | "json";

interface CodecSchema {
  params?: Record<string, ValueType>;
  search?: Record<string, ValueType>;
}

const decodeValue = (raw: unknown, type: ValueType): unknown => {
  switch (type) {
    case "number":
      return Number(raw);
    case "boolean":
      return raw === "true";
    case "date":
      return fromDay(raw as string); // toDay and fromDay: see "Dates" above
    case "json":
      return fromJson(raw as string); // see "JSON-Encoded Objects" above
  }
};

const encodeValue = (value: unknown, type: ValueType): unknown => {
  switch (type) {
    case "number":
    case "boolean":
      return String(value);
    case "date":
      return value instanceof Date ? toDay(value) : value;
    case "json":
      return typeof value === "object" ? JSON.stringify(value) : value;
  }
};

function typedChannels(schema: CodecSchema) {
  const apply = <T extends Record<string, unknown>>(
    bag: T,
    types: Record<string, ValueType> | undefined,
    convert: (value: unknown, type: ValueType) => unknown,
  ): T => {
    if (!types) {
      return bag;
    }

    const result = { ...bag } as Record<string, unknown>;

    for (const [key, type] of Object.entries(types)) {
      if (result[key] != null) {
        result[key] = convert(result[key], type);
      }
    }

    return result as T;
  };

  return {
    decodeParams: ({ params, search }: ParamsSearch): ParamsSearch => ({
      params: apply(params, schema.params, decodeValue),
      search: apply(search, schema.search, decodeValue),
    }),
    encodeParams: ({ params, search }: ParamsSearch): ParamsSearch => ({
      params: apply(params, schema.params, encodeValue),
      search: apply(search, schema.search, encodeValue),
    }),
  };
}
```

```typescript
// Usage
{
  name: "report",
  path: "/reports/:id?from&tags",
  ...typedChannels({
    params: { id: "number" },        // path slots arrive as strings
    search: { from: "date", tags: "json" },  // richer than the URL can express
  }),
}
```

Or across several routes at once:

```typescript
const routes = [
  {
    name: "user",
    path: "/users/:id",
    ...typedChannels({ params: { id: "number" } }),
  },
  {
    name: "events",
    path: "/events?from&to",
    ...typedChannels({ search: { from: "date", to: "date" } }),
  },
  {
    name: "catalog",
    path: "/catalog?filter",
    ...typedChannels({ search: { filter: "json" } }),
  },
];
```


## Scroll Preservation Without keepAlive

When `keepAlive` isn't available (Preact, Solid, Svelte) or you prefer explicit control, use `subscribeLeave` to save scroll position on confirmed departure and `subscribe` to restore it on arrival:

```typescript
// Save when leaving (fires only after canDeactivate approves)
router.subscribeLeave(({ route }) => {
  if (route.name === "products") {
    sessionStorage.setItem("products:scroll", String(window.scrollY));
  }
});

// Restore when entering
router.subscribe(({ route }) => {
  if (route.name === "products") {
    const saved = sessionStorage.getItem("products:scroll");
    if (saved) {
      requestAnimationFrame(() => window.scrollTo(0, Number(saved)));
    }
  }
});
```

`requestAnimationFrame` defers the scroll until after the DOM has updated. Without it, the page may not have rendered yet and `scrollTo` would have no effect.

## Form Draft Auto-Save

Auto-save form drafts only when the user confirms leaving — not on every navigation attempt that gets blocked by a guard:

```typescript
router.subscribeLeave(({ route }) => {
  if (route.name === "settings") {
    const draft = document.querySelector<HTMLInputElement>("#display-name")?.value;
    if (draft) localStorage.setItem("settings:draft", draft);
  }
});
```

This pairs naturally with `canDeactivate` — the guard asks the user to confirm, and `subscribeLeave` saves the draft only if they do. If the user cancels, the draft stays in the form and nothing is written to storage.

## Analytics: Time on Page

Track accurate time-on-page. `subscribe` fires when a navigation has committed, so an attempt that a guard refuses does not end the visit:

```typescript
let enteredAt = 0;

router.subscribe(({ route, previousRoute }) => {
  // A reload and a replace() of the route table leave the user on the page.
  if (previousRoute?.path === route.path) return;

  const now = Date.now();

  if (previousRoute) {
    analytics.track("page_time", {
      page: previousRoute.name,
      duration: now - enteredAt,
    });
  }

  enteredAt = now;
});
```

`previousRoute` is the page the user has left. [`subscribeLeave`](./leave) is too early for this: it fires before the `canActivate` guards of the next page, and one of them can still refuse and keep the user where they are.

## Combining Recipes

All recipes are composable — just pass them to `usePlugin`:

```typescript
router.usePlugin(
  browserPluginFactory(),
  persistentParamsPluginFactory(["lang", "theme"]),
  dataLifecyclePlugin,
  analyticsPlugin,
  scrollPlugin,
);
```

Each plugin:

- Runs in registration order — a plugin that reads what another plugin writes goes after it: after the URL plugin when it reads `location` or `state.context.url`, after the plugin that claims a namespace it reads (see [Order Between Plugins](./plugin-architecture#order-between-plugins-writers-before-readers))
- Can be removed at any time — `usePlugin()` returns an unsubscribe function
- Is testable in isolation — just call hook methods with mock states
- Accesses shared services via `getDependency()` — no imports, no globals

See [Plugin Architecture](./plugin-architecture) for the full lifecycle, interception, and extension APIs.

## Runnable Examples

145 standalone example apps demonstrating every feature across all 6 frameworks:

| Feature                        | React                                                                | Preact                                                                | Solid                                                                | Vue                                                                | Svelte                                                                | Angular                                                              |
| ------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Basic routing                  | [basic](../tree/master/examples/web/react/basic)                         | [basic](../tree/master/examples/web/preact/basic)                         | [basic](../tree/master/examples/web/solid/basic)                         | [basic](../tree/master/examples/web/vue/basic)                         | [basic](../tree/master/examples/web/svelte/basic)                         | [basic](../tree/master/examples/web/angular/basic) |
| Nested routes + breadcrumbs    | [nested-routes](../tree/master/examples/web/react/nested-routes)         | [nested-routes](../tree/master/examples/web/preact/nested-routes)         | [nested-routes](../tree/master/examples/web/solid/nested-routes)         | [nested-routes](../tree/master/examples/web/vue/nested-routes)         | [nested-routes](../tree/master/examples/web/svelte/nested-routes)         | [nested-routes](../tree/master/examples/web/angular/nested-routes) |
| Auth guards + route tree swap  | [auth-guards](../tree/master/examples/web/react/auth-guards)             | [auth-guards](../tree/master/examples/web/preact/auth-guards)             | [auth-guards](../tree/master/examples/web/solid/auth-guards)             | [auth-guards](../tree/master/examples/web/vue/auth-guards)             | [auth-guards](../tree/master/examples/web/svelte/auth-guards)             | — |
| Plugin-based data loading      | [data-loading](../tree/master/examples/web/react/data-loading)           | [data-loading](../tree/master/examples/web/preact/data-loading)           | [data-loading](../tree/master/examples/web/solid/data-loading)           | [data-loading](../tree/master/examples/web/vue/data-loading)           | [data-loading](../tree/master/examples/web/svelte/data-loading)           | — |
| Nested routes with data        | [nested-data](../tree/master/examples/web/react/nested-data)         | —                                                                     | —                                                                    | —                                                                  | —                                                                     | —                                                                    |
| Form save and refresh          | [mutations](../tree/master/examples/web/react/mutations)             | —                                                                     | —                                                                    | —                                                                  | —                                                                     | —                                                                    |
| Session expiry and return      | [session-expiry](../tree/master/examples/web/react/session-expiry)   | —                                                                     | —                                                                    | —                                                                  | —                                                                     | —                                                                    |
| Route titles, crumbs, access   | [route-meta](../tree/master/examples/web/react/route-meta)           | —                                                                     | —                                                                    | —                                                                  | —                                                                     | —                                                                    |
| Code splitting                 | [lazy-loading](../tree/master/examples/web/react/lazy-loading)           | [lazy-loading](../tree/master/examples/web/preact/lazy-loading)           | [lazy-loading](../tree/master/examples/web/solid/lazy-loading)           | [lazy-loading](../tree/master/examples/web/vue/lazy-loading)           | [lazy-loading](../tree/master/examples/web/svelte/lazy-loading)           | [lazy-loading](../tree/master/examples/web/angular/lazy-loading) |
| Async guards + AbortController | [async-guards](../tree/master/examples/web/react/async-guards)           | [async-guards](../tree/master/examples/web/preact/async-guards)           | [async-guards](../tree/master/examples/web/solid/async-guards)           | [async-guards](../tree/master/examples/web/vue/async-guards)           | [async-guards](../tree/master/examples/web/svelte/async-guards)           | — |
| Hash-based URLs                | [hash-routing](../tree/master/examples/web/react/hash-routing)           | [hash-routing](../tree/master/examples/web/preact/hash-routing)           | [hash-routing](../tree/master/examples/web/solid/hash-routing)           | [hash-routing](../tree/master/examples/web/vue/hash-routing)           | [hash-routing](../tree/master/examples/web/svelte/hash-routing)           | [hash-routing](../tree/master/examples/web/angular/hash-routing) |
| Persistent query params        | [persistent-params](../tree/master/examples/web/react/persistent-params) | [persistent-params](../tree/master/examples/web/preact/persistent-params) | [persistent-params](../tree/master/examples/web/solid/persistent-params) | [persistent-params](../tree/master/examples/web/vue/persistent-params) | [persistent-params](../tree/master/examples/web/svelte/persistent-params) | [persistent-params](../tree/master/examples/web/angular/persistent-params) |
| Search params schema           | [search-schema](../tree/master/examples/web/react/search-schema)     | [search-schema](../tree/master/examples/web/preact/search-schema)     | [search-schema](../tree/master/examples/web/solid/search-schema)     | [search-schema](../tree/master/examples/web/vue/search-schema)     | [search-schema](../tree/master/examples/web/svelte/search-schema)     | —                                                                    |
| Search-driven list             | [search-list](../tree/master/examples/web/react/search-list)         | —                                                                     | —                                                                    | —                                                                  | —                                                                     | —                                                                    |
| Error handling                 | [error-handling](../tree/master/examples/web/react/error-handling)       | [error-handling](../tree/master/examples/web/preact/error-handling)       | [error-handling](../tree/master/examples/web/solid/error-handling)       | [error-handling](../tree/master/examples/web/vue/error-handling)       | [error-handling](../tree/master/examples/web/svelte/error-handling)       | — |
| Dynamic route management       | [dynamic-routes](../tree/master/examples/web/react/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/preact/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/solid/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/vue/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/svelte/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/angular/dynamic-routes) |
| Lazy feature routes            | [lazy-routes](../tree/master/examples/web/react/lazy-routes)         | —                                                                     | —                                                                    | —                                                                  | —                                                                     | —                                                                    |
| Router state as observables    | [rx](../tree/master/examples/web/react/rx)                           | —                                                                     | —                                                                    | —                                                                  | —                                                                     | —                                                                    |
| All features combined          | [combined](../tree/master/examples/web/react/combined)                   | [combined](../tree/master/examples/web/preact/combined)                   | [combined](../tree/master/examples/web/solid/combined)                   | [combined](../tree/master/examples/web/vue/combined)                   | [combined](../tree/master/examples/web/svelte/combined)                   | [combined](../tree/master/examples/web/angular/combined) |

**Framework-specific:** [React keepAlive](../tree/master/examples/web/react/keepAlive) · [Vue keepAlive](../tree/master/examples/web/vue/keep-alive) · [Vue plugin-installation](../tree/master/examples/web/vue/plugin-installation) · [Solid store-based-state](../tree/master/examples/web/solid/store-based-state) · [Svelte snippets-routing](../tree/master/examples/web/svelte/snippets-routing)

Run any example: `cd examples/web/react/basic && pnpm dev`
