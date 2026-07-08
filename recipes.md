# Recipes

Practical patterns for using Real-Router as a **data provider** — loading data, managing side effects, and orchestrating application state through the plugin system.

> Real-Router maps URLs to **data** (`State`), not components. These recipes show how to use that data to drive your application beyond rendering.

## Table of Contents

- [Config-Driven Plugins](#config-driven-plugins) — the core pattern
- [Document Title](#document-title)
- [Analytics](#analytics)
- [Route-Driven Data Loading](#route-driven-data-loading)
- [Route-Level Cleanup](#route-level-cleanup)
- [Auth Guard with Redirect](#auth-guard-with-redirect)
- [Declarative Error Handling with RouterErrorBoundary](#declarative-error-handling-with-routererrorboundary)
- [Loading Indicator](#loading-indicator)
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
import type { Params, PluginFactory } from "@real-router/core";

// 1. Route config with custom fields
const routes = [
  { name: "home", path: "/", title: "Home" },
  {
    name: "users",
    path: "/users",
    title: "Users",
    loadData: (params: Params, api: ApiClient) => api.getUsers(params),
    cleanup: (store: Store) => store.users.clear(),
    children: [
      {
        name: "profile", // → users.profile at /users/:id
        path: "/:id",
        title: "User Profile",
        loadData: (params: Params, api: ApiClient) => api.getUser(params.id),
      },
    ],
  },
  {
    name: "settings",
    path: "/settings",
    title: "Settings",
    // no loadData — plugin simply skips this route
  },
];

// 2. Generic plugin — reads config, no hardcoded route names
const dataPlugin: PluginFactory = (router, getDep) => {
  const { getRouteConfig } = getPluginApi(router);

  return {
    onTransitionSuccess(toState, fromState) {
      // Cleanup previous route if it declared a cleanup function
      if (fromState) {
        const prevConfig = getRouteConfig(fromState.name);
        prevConfig?.cleanup?.(getDep("store"));
      }

      // Load data for new route if it declared a loader
      const config = getRouteConfig(toState.name);
      config?.loadData?.(toState.params, getDep("api"));
    },
  };
};

// 3. Title plugin — same pattern, different field
const titlePlugin: PluginFactory = (router) => {
  const { getRouteConfig } = getPluginApi(router);

  return {
    onTransitionSuccess(toState) {
      document.title = (getRouteConfig(toState.name)?.title as string) ?? "App";
    },
  };
};

// 4. Register and go
const router = createRouter(routes);
router.usePlugin(dataPlugin, titlePlugin);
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
    title?: string;
    loadData?: (params: Params, api: ApiClient) => Promise<void>;
    cleanup?: (store: Store) => void;
  }
}
```

### Real-World Example: Full Data Lifecycle

```typescript
const routes = [
  {
    name: "dashboard",
    path: "/dashboard",
    title: "Dashboard",
    loadData: (params, api) => api.getDashboardStats(),
    cleanup: (store) => store.dashboard.reset(),
    abortOnLeave: true,
  },
  {
    name: "users",
    path: "/users?page&sort",
    title: "Users",
    loadData: (params, api) =>
      api.getUsers({
        page: params.page ?? 1,
        sort: params.sort ?? "name",
      }),
    cleanup: (store) => store.users.clear(),
    children: [
      {
        name: "profile", // → users.profile at /users/:id
        path: "/:id",
        title: "User Profile",
        loadData: (params, api) => api.getUser(params.id),
        cleanup: (store) => store.users.clearProfile(),
      },
    ],
  },
];

// One plugin manages the entire data lifecycle
const dataLifecyclePlugin: PluginFactory = (router, getDep) => {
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
        prevConfig?.cleanup?.(store);
      }

      // Load data for new route
      const config = getRouteConfig(toState.name);
      if (config?.loadData) {
        abortController = new AbortController();
        config.loadData(toState.params, api, abortController.signal);
      }
    },
  };
};
```

## Document Title

Set `document.title` on every navigation. Prefer the [config-driven approach](#config-driven-plugins) — declare `title` in route config, read it via `getRouteConfig()`:

```typescript
const routes = [
  { name: "home", path: "/", title: "Home — My App" },
  {
    name: "users",
    path: "/users",
    title: "Users — My App",
    children: [
      { name: "profile", path: "/:id", title: "User Profile — My App" }, // → users.profile
    ],
  },
];

const titlePlugin: PluginFactory = (router) => {
  const { getRouteConfig } = getPluginApi(router);
  return {
    onTransitionSuccess(toState) {
      document.title =
        (getRouteConfig(toState.name)?.title as string) ?? "My App";
    },
  };
};
```

**Dynamic titles** — use params:

```typescript
const titlePlugin: PluginFactory = (router) => {
  const { getRouteConfig } = getPluginApi(router);
  return {
    onTransitionSuccess(toState) {
      const config = getRouteConfig(toState.name);
      if (typeof config?.title === "function") {
        document.title = config.title(toState.params);
      } else {
        document.title = (config?.title as string) ?? "My App";
      }
    },
  };
};

// In route config:
// { name: "profile", path: "/:id", title: (params) => `User ${params.id} — My App` } (child of users)
      default:
        document.title = titles[toState.name] ?? "My App";
    }
  },
});
```

## Analytics

Track page views on every navigation.

```typescript
const analyticsPlugin: PluginFactory = () => ({
  onTransitionSuccess(toState) {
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
const analyticsPlugin: PluginFactory = () => {
  let startTime: number;

  return {
    onTransitionStart() {
      startTime = performance.now();
    },
    onTransitionSuccess(toState) {
      const duration = performance.now() - startTime;
      gtag("event", "navigation", {
        page_path: toState.path,
        duration_ms: Math.round(duration),
      });
    },
  };
};
```

## Route-Driven Data Loading

Load data when entering a route, driven entirely by the route name and params.

### Basic: Loader Map

```typescript
import type { Params, PluginFactory, State } from "@real-router/core";

type Loader = (params: Params) => Promise<void>;

const loaders: Record<string, Loader> = {
  users: (params) => store.users.fetchList(params),
  "users.profile": (params) => store.users.fetchProfile(params.id),
  dashboard: () => store.dashboard.fetchStats(),
};

const dataPlugin: PluginFactory = () => ({
  onTransitionSuccess(toState) {
    loaders[toState.name]?.(toState.params);
  },
});

router.usePlugin(dataPlugin);
```

### With DI: Access Services via getDependency

```typescript
const dataPlugin: PluginFactory = (router, getDep) => ({
  async onTransitionSuccess(toState) {
    const api = getDep("api");
    const store = getDep("store");

    switch (toState.name) {
      case "users":
        store.users.setList(await api.getUsers(toState.params));
        break;
      case "users.profile":
        store.users.setProfile(await api.getUser(toState.params.id));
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
    // Skip if same route and same id
    if (
      fromState?.name === toState.name &&
      fromState?.params.id === toState.params.id
    ) {
      return;
    }

    loaders[toState.name]?.(toState.params);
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
    loaders[toState.name]?.(toState.params);
  },
});
```

## Auth Guard with Redirect

Block navigation to protected routes and redirect to login.

```typescript
import { getLifecycleApi } from "@real-router/core/api";

const lifecycle = getLifecycleApi(router);

// Guard: block if not authenticated
lifecycle.addActivateGuard("admin", (router, getDep) => (toState) => {
  const auth = getDep("authService");
  if (!auth.isAuthenticated()) {
    // Navigate to login after guard rejects
    setTimeout(() => router.navigate("login", { returnTo: toState.name }), 0);
    return false;
  }
  return true;
});

// After login: return to original route
async function handleLogin(credentials: Credentials) {
  await authService.login(credentials);
  const returnTo = router.getState()?.params.returnTo ?? "home";
  router.navigate(returnTo);
}
```

### Role-Based Access

```typescript
const roles: Record<string, string[]> = {
  admin: ["admin"],
  "admin.users": ["admin"],
  settings: ["admin", "manager"],
};

lifecycle.addActivateGuard("admin", (router, getDep) => (toState) => {
  const user = getDep("authService").getUser();
  const allowed = roles[toState.name];
  return !allowed || allowed.includes(user.role);
});
```

## Declarative Error Handling with RouterErrorBoundary

Show navigation errors as a toast without imperative `try/catch`:

```tsx
import { RouterErrorBoundary, Link } from "@real-router/react";

function Navigation() {
  return (
    <RouterErrorBoundary
      fallback={(error, resetError) => (
        <div className="error-toast">
          {error.code} <button onClick={resetError}>×</button>
        </div>
      )}
      onError={(error) => console.error("Nav error:", error.code)}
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
const loadingPlugin: PluginFactory = () => ({
  onTransitionStart() {
    document.getElementById("loader")!.style.display = "block";
  },
  onTransitionSuccess() {
    document.getElementById("loader")!.style.display = "none";
  },
  onTransitionError() {
    document.getElementById("loader")!.style.display = "none";
  },
  onTransitionCancel() {
    document.getElementById("loader")!.style.display = "none";
  },
});
```

## Scroll Restoration

> **Builtin utility available.** Since 2026-04 (see [#497](https://github.com/greydragon888/real-router/issues/497)), scroll restoration is provided by `shared/dom-utils/createScrollRestoration` — opt-in via `RouterProvider.scrollRestoration` on every framework adapter. Prefer the builtin over a custom plugin; it handles direction tracking (via `@real-router/navigation-plugin`), `pagehide` persistence to `sessionStorage`, single-rAF timing, anchor scrolling, and custom scroll containers.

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

### Manual plugin (pre-#497, or for custom semantics)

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

Use `encodeParams` / `decodeParams` on a route to transform parameters between application state and URL representation. Both functions receive **all params** (path + query) and run during `buildPath` / `matchPath` respectively.

> **Key rule:** params are frozen — always return a new object (`{ ...params }`), never mutate.

### Typed Params: Numbers and Booleans

URL params are always strings. Use `decodeParams` to coerce them to the types your application expects:

```typescript
{
  name: "users",
  path: "/users?page&limit&active",
  defaultParams: { page: "1", limit: "20" },
  decodeParams: (params) => ({
    ...params,
    page: Number(params.page),
    limit: Number(params.limit),
    active: params.active === "true",
  }),
  encodeParams: (params) => ({
    ...params,
    page: String(params.page),
    limit: String(params.limit),
    active: String(params.active),
  }),
}

// URL: /users?page=2&limit=50&active=true
// State params: { page: 2, limit: 50, active: true }  (number, number, boolean)
```

### Dates

```typescript
{
  name: "events",
  path: "/events?from&to",
  decodeParams: (params) => ({
    ...params,
    from: params.from ? new Date(params.from as string) : undefined,
    to: params.to ? new Date(params.to as string) : undefined,
  }),
  encodeParams: (params) => ({
    ...params,
    from: params.from instanceof Date
      ? params.from.toISOString().slice(0, 10)   // "2024-03-15"
      : params.from,
    to: params.to instanceof Date
      ? params.to.toISOString().slice(0, 10)
      : params.to,
  }),
}

// navigate("events", { from: new Date(2024, 2, 15), to: new Date(2024, 2, 30) })
// URL: /events?from=2024-03-15&to=2024-03-30
```

### JSON-Encoded Objects in Query Params

When you need to pass an object (e.g., a filter) as a single query parameter:

```typescript
{
  name: "catalog",
  path: "/catalog?filter",
  decodeParams: (params) => ({
    ...params,
    filter: params.filter ? JSON.parse(params.filter as string) : {},
  }),
  encodeParams: (params) => ({
    ...params,
    filter: params.filter ? JSON.stringify(params.filter) : undefined,
  }),
}

// navigate("catalog", { filter: { status: "active", category: "tools" } })
// URL: /catalog?filter=%7B%22status%22%3A%22active%22%2C%22category%22%3A%22tools%22%7D
// State params: { filter: { status: "active", category: "tools" } }
```

> **Trade-off:** JSON in URL is compact and self-contained but produces long, hard-to-read URLs. Good for internal state; poor for URLs shared with users.

### Nested Objects with `qs` (Bracket Notation)

For human-readable nested params (`?filter[status]=active&filter[role]=admin`), use a third-party library like [`qs`](https://github.com/ljharb/qs):

```typescript
import qs from "qs";

{
  name: "catalog",
  path: "/catalog",  // no query params declared — qs handles them
  decodeParams: (params) => {
    // Extract the raw query string from the URL and parse with qs
    const parsed = qs.parse(location.search, { ignoreQueryPrefix: true });
    return { ...params, ...parsed };
  },
  encodeParams: (params) => {
    // qs flattens nested objects into bracket notation
    const { filter, ...rest } = params;
    return {
      ...rest,
      // qs.stringify produces "filter[status]=active&filter[role]=admin"
      // but we need individual params, so use a wrapper approach
      ...(filter ? qs.parse(qs.stringify({ filter })) : {}),
    };
  },
}
```

A simpler alternative — combine JSON encoding with `qs` only for specific params:

```typescript
import qs from "qs";

// Helper: reusable encoder/decoder for a set of object params
function qsParams(...keys: string[]) {
  const keySet = new Set(keys);

  return {
    decodeParams: (params: Params) => {
      const result = { ...params };
      for (const key of keySet) {
        if (typeof result[key] === "string") {
          result[key] = qs.parse(result[key] as string);
        }
      }
      return result;
    },
    encodeParams: (params: Params) => {
      const result = { ...params };
      for (const key of keySet) {
        if (result[key] && typeof result[key] === "object") {
          result[key] = qs.stringify(result[key] as Record<string, unknown>);
        }
      }
      return result;
    },
  };
}

// Usage
{
  name: "catalog",
  path: "/catalog?filter&sort",
  ...qsParams("filter"),  // only "filter" goes through qs; "sort" stays as-is
}
```

### Reusable Encoder/Decoder Factory

If many routes need the same type coercion, extract a factory:

```typescript
import type { Params } from "@real-router/core";

interface ParamSchema {
  [key: string]: "number" | "boolean" | "date" | "json";
}

function typedParams(schema: ParamSchema) {
  return {
    decodeParams: (params: Params) => {
      const result = { ...params };
      for (const [key, type] of Object.entries(schema)) {
        const raw = result[key];
        if (raw == null) continue;

        switch (type) {
          case "number":
            result[key] = Number(raw);
            break;
          case "boolean":
            result[key] = raw === "true";
            break;
          case "date":
            result[key] = new Date(raw as string);
            break;
          case "json":
            result[key] = JSON.parse(raw as string);
            break;
        }
      }
      return result;
    },
    encodeParams: (params: Params) => {
      const result = { ...params };
      for (const [key, type] of Object.entries(schema)) {
        const val = result[key];
        if (val == null) continue;

        switch (type) {
          case "number":
          case "boolean":
            result[key] = String(val);
            break;
          case "date":
            result[key] =
              val instanceof Date ? val.toISOString().slice(0, 10) : val;
            break;
          case "json":
            result[key] =
              typeof val === "object" ? JSON.stringify(val) : val;
            break;
        }
      }
      return result;
    },
  };
}

// Usage
const routes = [
  {
    name: "users",
    path: "/users?page&limit&active",
    ...typedParams({ page: "number", limit: "number", active: "boolean" }),
  },
  {
    name: "events",
    path: "/events?from&to",
    ...typedParams({ from: "date", to: "date" }),
  },
  {
    name: "catalog",
    path: "/catalog?filter",
    ...typedParams({ filter: "json" }),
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

Track accurate time-on-page. Because `subscribeLeave` fires only on confirmed departures, the duration reflects actual time spent — not aborted navigation attempts:

```typescript
const pageEnterTime = new Map<string, number>();

router.subscribe(({ route }) => {
  pageEnterTime.set(route.name, Date.now());
});

router.subscribeLeave(({ route }) => {
  const enter = pageEnterTime.get(route.name);
  if (enter) {
    analytics.track("page_time", {
      page: route.name,
      duration: Date.now() - enter,
    });
  }
});
```

`subscribe` records the entry time on every successful navigation. `subscribeLeave` computes the duration when the user actually leaves. If a `canDeactivate` guard blocks the departure, the timer keeps running — the user is still on the page.

## Combining Recipes

All recipes are composable — just pass them to `usePlugin`:

```typescript
router.usePlugin(
  browserPluginFactory(),
  persistentParamsPluginFactory(["lang", "theme"]),
  dataLifecyclePlugin,
  titlePlugin,
  analyticsPlugin,
  scrollPlugin,
);
```

Each plugin:

- Runs independently — no shared state between plugins
- Can be removed at any time — `usePlugin()` returns an unsubscribe function
- Is testable in isolation — just call hook methods with mock states
- Accesses shared services via `getDependency()` — no imports, no globals

See [Plugin Architecture](./plugin-architecture) for the full lifecycle, interception, and extension APIs.

## Runnable Examples

68 standalone Vite apps demonstrating every feature across all 5 frameworks:

| Feature                        | React                                                                | Preact                                                                | Solid                                                                | Vue                                                                | Svelte                                                                |
| ------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Basic routing                  | [basic](../tree/master/examples/react/basic)                         | [basic](../tree/master/examples/preact/basic)                         | [basic](../tree/master/examples/solid/basic)                         | [basic](../tree/master/examples/vue/basic)                         | [basic](../tree/master/examples/svelte/basic)                         |
| Nested routes + breadcrumbs    | [nested-routes](../tree/master/examples/react/nested-routes)         | [nested-routes](../tree/master/examples/preact/nested-routes)         | [nested-routes](../tree/master/examples/solid/nested-routes)         | [nested-routes](../tree/master/examples/vue/nested-routes)         | [nested-routes](../tree/master/examples/svelte/nested-routes)         |
| Auth guards + route tree swap  | [auth-guards](../tree/master/examples/react/auth-guards)             | [auth-guards](../tree/master/examples/preact/auth-guards)             | [auth-guards](../tree/master/examples/solid/auth-guards)             | [auth-guards](../tree/master/examples/vue/auth-guards)             | [auth-guards](../tree/master/examples/svelte/auth-guards)             |
| Plugin-based data loading      | [data-loading](../tree/master/examples/react/data-loading)           | [data-loading](../tree/master/examples/preact/data-loading)           | [data-loading](../tree/master/examples/solid/data-loading)           | [data-loading](../tree/master/examples/vue/data-loading)           | [data-loading](../tree/master/examples/svelte/data-loading)           |
| Code splitting                 | [lazy-loading](../tree/master/examples/react/lazy-loading)           | [lazy-loading](../tree/master/examples/preact/lazy-loading)           | [lazy-loading](../tree/master/examples/solid/lazy-loading)           | [lazy-loading](../tree/master/examples/vue/lazy-loading)           | [lazy-loading](../tree/master/examples/svelte/lazy-loading)           |
| Async guards + AbortController | [async-guards](../tree/master/examples/react/async-guards)           | [async-guards](../tree/master/examples/preact/async-guards)           | [async-guards](../tree/master/examples/solid/async-guards)           | [async-guards](../tree/master/examples/vue/async-guards)           | [async-guards](../tree/master/examples/svelte/async-guards)           |
| Hash-based URLs                | [hash-routing](../tree/master/examples/react/hash-routing)           | [hash-routing](../tree/master/examples/preact/hash-routing)           | [hash-routing](../tree/master/examples/solid/hash-routing)           | [hash-routing](../tree/master/examples/vue/hash-routing)           | [hash-routing](../tree/master/examples/svelte/hash-routing)           |
| Persistent query params        | [persistent-params](../tree/master/examples/react/persistent-params) | [persistent-params](../tree/master/examples/preact/persistent-params) | [persistent-params](../tree/master/examples/solid/persistent-params) | [persistent-params](../tree/master/examples/vue/persistent-params) | [persistent-params](../tree/master/examples/svelte/persistent-params) |
| Error handling                 | [error-handling](../tree/master/examples/react/error-handling)       | [error-handling](../tree/master/examples/preact/error-handling)       | [error-handling](../tree/master/examples/solid/error-handling)       | [error-handling](../tree/master/examples/vue/error-handling)       | [error-handling](../tree/master/examples/svelte/error-handling)       |
| Dynamic route management       | [dynamic-routes](../tree/master/examples/react/dynamic-routes)       | [dynamic-routes](../tree/master/examples/preact/dynamic-routes)       | [dynamic-routes](../tree/master/examples/solid/dynamic-routes)       | [dynamic-routes](../tree/master/examples/vue/dynamic-routes)       | [dynamic-routes](../tree/master/examples/svelte/dynamic-routes)       |
| All features combined          | [combined](../tree/master/examples/react/combined)                   | [combined](../tree/master/examples/preact/combined)                   | [combined](../tree/master/examples/solid/combined)                   | [combined](../tree/master/examples/vue/combined)                   | [combined](../tree/master/examples/svelte/combined)                   |

**Framework-specific:** [React keepAlive](../tree/master/examples/react/keep-alive) · [Vue keepAlive](../tree/master/examples/vue/keep-alive) · [Vue plugin-installation](../tree/master/examples/vue/plugin-installation) · [Solid store-based-state](../tree/master/examples/solid/store-based-state) · [Svelte snippets-routing](../tree/master/examples/svelte/snippets-routing) · [Svelte reactive-source](../tree/master/examples/svelte/reactive-source)

Run any example: `cd examples/react/basic && pnpm dev`
