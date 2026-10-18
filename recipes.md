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
  { name: "home", path: "/", title: "Home" },
  {
    name: "users",
    path: "/users?page&sort",
    title: "Users",
    // Filters and pagination are QUERY names, so they arrive in `search`
    loadData: (params: Params, search: SearchParams, api: ApiClient) =>
      api.getUsers(search),
    cleanup: (store: Store) => store.users.clear(),
    children: [
      {
        name: "profile", // → users.profile at /users/:id
        path: "/:id",
        title: "User Profile",
        loadData: (params: Params, search: SearchParams, api: ApiClient) =>
          api.getUser(params.id),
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
      loadData?.(toState.params, toState.search, getDep("api"));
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

// 4. Register and go — the router holds the services the plugins read
const router = createRouter(routes, {}, { api: apiClient, store: rootStore });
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
    loadData?: LoadData;
    cleanup?: Cleanup;
  }
}
```

### Real-World Example: Full Data Lifecycle

```typescript
// Every loader takes the same arguments the plugin passes: (params, search, api, signal)
const routes = [
  {
    name: "dashboard",
    path: "/dashboard",
    title: "Dashboard",
    loadData: (params: Params, search: SearchParams, api: ApiClient) =>
      api.getDashboardStats(),
    cleanup: (store: Store) => store.dashboard.reset(),
    abortOnLeave: true,
  },
  {
    name: "users",
    path: "/users?page&sort",
    title: "Users",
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
        title: "User Profile",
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
      if (loadData) {
        abortController = new AbortController();
        loadData(toState.params, toState.search, api, abortController.signal);
      }
    },
  };
};
```

## Document Title

Set `document.title` from the route config. Prefer the [config-driven approach](#config-driven-plugins): declare `title` in the route, read it via `getRouteConfig()`. Five details decide whether the title is right: which segment's title applies, how the title follows data that arrives after the navigation, which history entry receives it, what the not-found state shows, and what a cancelled navigation does.

### Basic: the Deepest Titled Segment

```typescript
import { UNKNOWN_ROUTE } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";
import type { PluginFactory } from "@real-router/core";

const routes = [
  { name: "home", path: "/", title: "Home" },
  {
    name: "users",
    path: "/users",
    title: "Users",
    children: [
      { name: "profile", path: "/:id", title: "User Profile" }, // → users.profile
      { name: "settings", path: "/:id/settings" }, // no title → "Users"
    ],
  },
];

const APP = "My App";

const titlePlugin: PluginFactory = (router) => {
  const { getRouteConfig } = getPluginApi(router);

  // users.settings has no title of its own, so its parent's applies
  const titleOf = (name: string): string | undefined => {
    const segments = name.split(".");

    for (let length = segments.length; length > 0; length--) {
      const title = getRouteConfig(segments.slice(0, length).join("."))?.title;

      if (typeof title === "string") {
        return title;
      }
    }

    return undefined;
  };

  return {
    onTransitionSuccess(toState) {
      const title =
        toState.name === UNKNOWN_ROUTE ? "Page not found" : titleOf(toState.name);

      document.title = title === undefined ? APP : `${title} — ${APP}`;
    },
  };
};
```

- **The deepest segment that declares a title wins.** Looking up `toState.name` alone would give a child without a title the app name instead of its section's title.
- **The suffix lives in the plugin**, not in every route.
- **The config is read at transition time**, so routes replaced at runtime (`replaceRoutes`, HMR) bring their titles with them.
- **A cancelled navigation keeps the title.** `onTransitionSuccess` does not run when a guard refuses the transition, for example an "unsaved changes → Stay" dialog.

### Titles from Data

A profile's title should show the user's name, which the screen loads after the navigation, and which can change while the page is open. The plugin cannot wait for it. Let the field return a **live title**: a function that reads the current string and a subscription that reports changes. Keep exactly one subscription, for the current screen. The next transition, `onStop` and `teardown` release it.

```typescript
import { UNKNOWN_ROUTE } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";
import type { PluginFactory, State } from "@real-router/core";

/** A title that follows data the screen loads after the navigation */
interface LiveTitle {
  read: () => string;
  subscribe: (listener: () => void) => () => void;
}

type TitleField = string | ((state: State) => string | LiveTitle);

// The screen's store: zustand, a signal, anything with a snapshot and a subscription
declare const profileStore: {
  getState: () => { user?: { name: string } };
  subscribe: (listener: () => void) => () => void;
};

const profileTitle = (state: State): LiveTitle => ({
  // Until the user arrives, the id from the URL
  read: () => profileStore.getState().user?.name ?? `User ${state.params.id}`,
  subscribe: profileStore.subscribe,
});

const routes = [
  {
    name: "users",
    path: "/users",
    title: "Users",
    children: [{ name: "profile", path: "/:id", title: profileTitle }],
  },
];

const APP = "My App";

const titlePlugin: PluginFactory = (router) => {
  const { getRouteConfig } = getPluginApi(router);
  let release = (): void => {};

  const fieldOf = (name: string): TitleField | undefined => {
    const segments = name.split(".");

    for (let length = segments.length; length > 0; length--) {
      const field = getRouteConfig(segments.slice(0, length).join("."))?.title;

      if (field !== undefined) {
        return field as TitleField;
      }
    }

    return undefined;
  };

  const show = (title: string | undefined): void => {
    document.title = title === undefined ? APP : `${title} — ${APP}`;
  };

  return {
    onTransitionSuccess(toState) {
      release();
      release = () => {};

      const field =
        toState.name === UNKNOWN_ROUTE ? "Page not found" : fieldOf(toState.name);
      const title = typeof field === "function" ? field(toState) : field;

      if (title === undefined || typeof title === "string") {
        show(title);

        return;
      }

      show(title.read());
      release = title.subscribe(() => {
        show(title.read());
      });
    },
    onStop() {
      release();
    },
    teardown() {
      release();
    },
  };
};
```

- **While the data loads, the title says so** — here, the id from the URL — instead of keeping the previous screen's title.
- **Loading, "not found" and a failed load are data too.** A store that holds `status` and `error` lets `read()` return "User not found" after a 404.
- **A function of the state covers params and search** — ``(state) => `User ${state.params.id}` `` is a title that needs no store.
- If the store lives in the router's dependencies, pass `getDependency` from the plugin factory to the field as a second argument.

### Register After the URL Plugin

The URL plugins — [browser-plugin](./browser-plugin), [navigation-plugin](./Navigation-Plugin), [hash-plugin](./hash-plugin) — commit the history entry inside their own `onTransitionSuccess`, and core calls `onTransitionSuccess` in registration order. A title plugin registered **before** the URL plugin runs while the browser still shows the previous entry, so the new title lands on that entry: the Back menu and the history page show it against the wrong page. No error is raised.

```typescript
import { browserPluginFactory } from "@real-router/browser-plugin";

// The URL plugin first: the title then lands on the new entry
router.usePlugin(browserPluginFactory(), titlePlugin);
```

The same holds for any plugin that writes per-entry browser state — an analytics page view that reads `location.href`, a saved scroll position. Tracked in [#2756](https://github.com/greydragon888/real-router/issues/2756).

### The Not-Found State

With `allowNotFound: true`, an unknown URL commits `UNKNOWN_ROUTE`, and `onTransitionSuccess` runs for it, both on `start()` and after [navigateToNotFound](./navigateToNotFound). The state has no route config: `getRouteConfig(UNKNOWN_ROUTE)` returns `undefined`, and names starting with `@@` are reserved, so a `title` field cannot be declared for it. That is why the plugins above check `toState.name === UNKNOWN_ROUTE` themselves. Tracked in [#2757](https://github.com/greydragon888/real-router/issues/2757).

### What This Plugin Does Not Cover

- **Server rendering.** There is no `document` on the server. Put the same string into the HTML `<title>` from the resolved state, and let the plugin keep it in sync on the client.
- **Announcements.** The route announcer reads the first `<h1>` before `document.title` (see [Accessibility](./Accessibility)). A page with an `<h1>` is announced by its heading, whatever the tab shows while data loads.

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
    loaders[toState.name]?.(toState.params, toState.search);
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

    loaders[toState.name]?.(toState.params, toState.search);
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
    loaders[toState.name]?.(toState.params, toState.search);
  },
});
```

## Auth Guard with Redirect

Block navigation to protected routes and redirect to login.

```typescript
import { getLifecycleApi } from "@real-router/core/api";

// The login route declares the query name: { name: "login", path: "/login?returnTo" }
const lifecycle = getLifecycleApi(router);

// Guard: block if not authenticated
lifecycle.addActivateGuard("admin", (router, getDep) => (toState) => {
  const auth = getDep("authService");
  if (!auth.isAuthenticated()) {
    // Navigate to login after guard rejects; returnTo travels in the query channel
    setTimeout(() => router.navigate("login", {}, { returnTo: toState.name }), 0);
    return false;
  }
  return true;
});

// After login: return to original route
async function handleLogin(credentials: Credentials) {
  await authService.login(credentials);
  const returnTo = String(router.getState()?.search.returnTo ?? "home");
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

> **Builtin utility available.** Scroll restoration is provided by `shared/dom-utils/createScrollRestoration` — opt-in via `RouterProvider.scrollRestoration` on every framework adapter. Prefer the builtin over a custom plugin; it handles direction tracking (via `@real-router/navigation-plugin`), `pagehide` persistence to `sessionStorage`, single-rAF timing, anchor scrolling, and custom scroll containers.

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

- `params` — the path slots (`/users/:id`).
- `search` — the query params (`?page&limit`).
- `decodeParams` runs on `matchPath` (URL → state); `encodeParams` on
  `buildPath` (state → URL).

> **Two rules.** Return **both** channels — a codec that returns only one drops
> the other. And treat the input as read-only: build new objects
> (`{ ...params }`, `{ ...search }`) rather than mutating what you were handed.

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

### Dates

```typescript
{
  name: "events",
  path: "/events?from&to",
  decodeParams: ({ params, search }) => ({
    params,
    search: {
      ...search,
      from: search.from ? new Date(search.from as string) : undefined,
      to: search.to ? new Date(search.to as string) : undefined,
    },
  }),
  encodeParams: ({ params, search }) => ({
    params,
    search: {
      ...search,
      from:
        search.from instanceof Date
          ? search.from.toISOString().slice(0, 10) // "2024-03-15"
          : search.from,
      to:
        search.to instanceof Date
          ? search.to.toISOString().slice(0, 10)
          : search.to,
    },
  }),
}

// navigate("events", {}, { from: new Date(2024, 2, 15), to: new Date(2024, 2, 30) })
// URL: /events?from=2024-03-15&to=2024-03-30
```

### JSON-Encoded Objects in Query Params

When you need to pass an object (e.g. a filter) as a single query parameter:

```typescript
{
  name: "catalog",
  path: "/catalog?filter",
  decodeParams: ({ params, search }) => ({
    params,
    search: {
      ...search,
      filter: search.filter ? JSON.parse(search.filter as string) : {},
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

> **Trade-off:** JSON in a URL is compact and self-contained but produces long,
> hard-to-read URLs. Good for internal state; poor for URLs shared with users.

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
      return new Date(raw as string);
    case "json":
      return JSON.parse(raw as string);
  }
};

const encodeValue = (value: unknown, type: ValueType): unknown => {
  switch (type) {
    case "number":
    case "boolean":
      return String(value);
    case "date":
      return value instanceof Date ? value.toISOString().slice(0, 10) : value;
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

- Runs independently — no shared state between plugins. Hooks run in registration order, so a plugin that writes per-entry browser state — the title, a page view that reads `location` — goes after the URL plugin (see [Register After the URL Plugin](#register-after-the-url-plugin))
- Can be removed at any time — `usePlugin()` returns an unsubscribe function
- Is testable in isolation — just call hook methods with mock states
- Accesses shared services via `getDependency()` — no imports, no globals

See [Plugin Architecture](./plugin-architecture) for the full lifecycle, interception, and extension APIs.

## Runnable Examples

133 standalone example apps demonstrating every feature across all 6 frameworks:

| Feature                        | React                                                                | Preact                                                                | Solid                                                                | Vue                                                                | Svelte                                                                | Angular                                                              |
| ------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Basic routing                  | [basic](../tree/master/examples/web/react/basic)                         | [basic](../tree/master/examples/web/preact/basic)                         | [basic](../tree/master/examples/web/solid/basic)                         | [basic](../tree/master/examples/web/vue/basic)                         | [basic](../tree/master/examples/web/svelte/basic)                         | [basic](../tree/master/examples/web/angular/basic) |
| Nested routes + breadcrumbs    | [nested-routes](../tree/master/examples/web/react/nested-routes)         | [nested-routes](../tree/master/examples/web/preact/nested-routes)         | [nested-routes](../tree/master/examples/web/solid/nested-routes)         | [nested-routes](../tree/master/examples/web/vue/nested-routes)         | [nested-routes](../tree/master/examples/web/svelte/nested-routes)         | [nested-routes](../tree/master/examples/web/angular/nested-routes) |
| Auth guards + route tree swap  | [auth-guards](../tree/master/examples/web/react/auth-guards)             | [auth-guards](../tree/master/examples/web/preact/auth-guards)             | [auth-guards](../tree/master/examples/web/solid/auth-guards)             | [auth-guards](../tree/master/examples/web/vue/auth-guards)             | [auth-guards](../tree/master/examples/web/svelte/auth-guards)             | — |
| Plugin-based data loading      | [data-loading](../tree/master/examples/web/react/data-loading)           | [data-loading](../tree/master/examples/web/preact/data-loading)           | [data-loading](../tree/master/examples/web/solid/data-loading)           | [data-loading](../tree/master/examples/web/vue/data-loading)           | [data-loading](../tree/master/examples/web/svelte/data-loading)           | — |
| Code splitting                 | [lazy-loading](../tree/master/examples/web/react/lazy-loading)           | [lazy-loading](../tree/master/examples/web/preact/lazy-loading)           | [lazy-loading](../tree/master/examples/web/solid/lazy-loading)           | [lazy-loading](../tree/master/examples/web/vue/lazy-loading)           | [lazy-loading](../tree/master/examples/web/svelte/lazy-loading)           | [lazy-loading](../tree/master/examples/web/angular/lazy-loading) |
| Async guards + AbortController | [async-guards](../tree/master/examples/web/react/async-guards)           | [async-guards](../tree/master/examples/web/preact/async-guards)           | [async-guards](../tree/master/examples/web/solid/async-guards)           | [async-guards](../tree/master/examples/web/vue/async-guards)           | [async-guards](../tree/master/examples/web/svelte/async-guards)           | — |
| Hash-based URLs                | [hash-routing](../tree/master/examples/web/react/hash-routing)           | [hash-routing](../tree/master/examples/web/preact/hash-routing)           | [hash-routing](../tree/master/examples/web/solid/hash-routing)           | [hash-routing](../tree/master/examples/web/vue/hash-routing)           | [hash-routing](../tree/master/examples/web/svelte/hash-routing)           | [hash-routing](../tree/master/examples/web/angular/hash-routing) |
| Persistent query params        | [persistent-params](../tree/master/examples/web/react/persistent-params) | [persistent-params](../tree/master/examples/web/preact/persistent-params) | [persistent-params](../tree/master/examples/web/solid/persistent-params) | [persistent-params](../tree/master/examples/web/vue/persistent-params) | [persistent-params](../tree/master/examples/web/svelte/persistent-params) | [persistent-params](../tree/master/examples/web/angular/persistent-params) |
| Error handling                 | [error-handling](../tree/master/examples/web/react/error-handling)       | [error-handling](../tree/master/examples/web/preact/error-handling)       | [error-handling](../tree/master/examples/web/solid/error-handling)       | [error-handling](../tree/master/examples/web/vue/error-handling)       | [error-handling](../tree/master/examples/web/svelte/error-handling)       | — |
| Dynamic route management       | [dynamic-routes](../tree/master/examples/web/react/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/preact/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/solid/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/vue/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/svelte/dynamic-routes)       | [dynamic-routes](../tree/master/examples/web/angular/dynamic-routes) |
| All features combined          | [combined](../tree/master/examples/web/react/combined)                   | [combined](../tree/master/examples/web/preact/combined)                   | [combined](../tree/master/examples/web/solid/combined)                   | [combined](../tree/master/examples/web/vue/combined)                   | [combined](../tree/master/examples/web/svelte/combined)                   | [combined](../tree/master/examples/web/angular/combined) |

**Framework-specific:** [React keepAlive](../tree/master/examples/web/react/keepAlive) · [Vue keepAlive](../tree/master/examples/web/vue/keep-alive) · [Vue plugin-installation](../tree/master/examples/web/vue/plugin-installation) · [Solid store-based-state](../tree/master/examples/web/solid/store-based-state) · [Svelte snippets-routing](../tree/master/examples/web/svelte/snippets-routing)

Run any example: `cd examples/web/react/basic && pnpm dev`
