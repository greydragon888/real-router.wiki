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
  },
  {
    name: "users.profile",
    path: "/:id",
    title: "User Profile",
    loadData: (params: Params, api: ApiClient) => api.getUser(params.id),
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
  },
  {
    name: "users.profile",
    path: "/:id",
    title: "User Profile",
    loadData: (params, api) => api.getUser(params.id),
    cleanup: (store) => store.users.clearProfile(),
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
  { name: "users", path: "/users", title: "Users — My App" },
  { name: "users.profile", path: "/:id", title: "User Profile — My App" },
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
// { name: "users.profile", path: "/:id", title: (params) => `User ${params.id} — My App` }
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

Scroll to top on navigation, restore position on back/forward.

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
