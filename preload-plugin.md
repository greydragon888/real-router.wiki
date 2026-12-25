# @real-router/preload-plugin

## 1. Overview

- **Name**: Preload Plugin
- **Package**: `@real-router/preload-plugin`
- **Purpose**: Trigger user-defined `preload` functions on navigation intent (hover, touch) via DOM-level event delegation — before the user actually navigates.
- **Typical scenarios**:
  - Prefetching API data when the user hovers over a link (TanStack Query, SWR, custom stores)
  - Warming up a client-side cache before navigation
  - Preloading page-specific assets (images, JSON payloads)

## 2. Installation and Setup

```bash
npm install @real-router/preload-plugin
# or
pnpm add @real-router/preload-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { preloadPluginFactory } from "@real-router/preload-plugin";
import type { Route } from "@real-router/core";

const routes: Route[] = [
  {
    name: "userProfile",
    path: "/users/:id",
    // `preload` is a FACTORY: it returns the function that actually preloads
    preload: () => async ({ params }) => {
      await queryClient.prefetchQuery({
        queryKey: ["user", params.id],
        queryFn: () => fetchUser(params.id),
      });
    },
  },
  {
    name: "productList",
    path: "/products?sort",
    // the query channel arrives as `search`, never inside `params`
    preload: () => async ({ params, search }) => {
      await productStore.prefetchList({ sort: search.sort });
    },
  },
];

const router = createRouter(routes);
router.usePlugin(browserPluginFactory(), preloadPluginFactory());

await router.start();
```

**Requirement**: a URL plugin must be registered — `@real-router/browser-plugin`, `@real-router/hash-plugin` or `@real-router/navigation-plugin`. The preload plugin reads a link's `href` with the `router.urlToPath()` that plugin adds. Without a URL plugin, preloading silently degrades to no-op. A URL plugin that adds `matchUrl()` and no `urlToPath()` preloads nothing either, and one `warn` says so when the router starts: a URL plugin of your own adds [`urlToPath()`](./browser-plugin#router-interface-extension) too.

## 3. Configuration

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
preloadPluginFactory(options?)
```

| Option         | Type      | Default | Description                                                                                        |
| -------------- | --------- | ------- | -------------------------------------------------------------------------------------------------- |
| `delay`        | `number`  | `65`    | Hover debounce delay in ms. Preload triggers only after the user stays on a link for this duration |
| `networkAware` | `boolean` | `true`  | When `true`, preloading is disabled on Save-Data or 2G connections                                 |

### Types

```typescript
interface PreloadPluginOptions {
  delay?: number;
  networkAware?: boolean;
}

// Both destination channels are handed over in ONE object
interface PreloadTarget {
  params: Params; // path channel
  search: SearchParams; // query channel
}

type PreloadFn = (target: PreloadTarget) => Promise<unknown>;

// `preload` on a route is a FACTORY — same pattern as GuardFnFactory
type PreloadFnFactory<Dependencies extends DefaultDependencies = DefaultDependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => PreloadFn;
```

The factory runs on the first hover or touch on a link to the route, and the
function it returns is cached per route. The entry goes when the route leaves
the tree or loses its `preload`, and a replaced `preload` is compiled on the
next hover or touch. A factory that throws, or answers a thenable as an `async`
function written in its place does, is not cached and preloads nothing; the
plugin calls it again on the next hover or touch.

### Module Augmentation

Importing the plugin package extends the `Route`, `RouteConfigUpdate` and `Router` interfaces:

```typescript
declare module "@real-router/core" {
  interface Route<Dependencies extends DefaultDependencies> {
    preload?: PreloadFnFactory<Dependencies>;
  }

  // makes `preload` patchable through getRoutesApi(router).update(); null removes it
  interface RouteConfigUpdate<Dependencies extends DefaultDependencies> {
    preload?: PreloadFnFactory<Dependencies> | null;
  }

  interface Router {
    getPreloadSettings(): PreloadPluginOptions;
    getPreloadedState?: (href: string) => State | undefined;
  }
}
```

`getPreloadedState` is typed as optional — it is present only while the plugin is registered. Use optional chaining at call sites to remain plugin-tolerant.

## 4. Lifecycle Hooks

| Plugin Hook                | Implemented | Description                                                         |
| -------------------------- | ----------- | ------------------------------------------------------------------- |
| `onStart`                  | ✅          | Adds `mouseover`, `touchstart`, `touchmove` listeners on `document` |
| `onStop`                   | ✅          | Removes listeners, clears pending timers, clears State cache, resets internal state |
| `onTransitionStart`        | ❌          |                                                                     |
| `onTransitionLeaveApprove` | ❌          |                                                                     |
| `onTransitionSuccess`      | ❌          |                                                                     |
| `onTransitionError`        | ❌          |                                                                     |
| `onTransitionCancel`       | ❌          |                                                                     |
| `teardown`                 | ✅          | Same as `onStop` + removes `getPreloadSettings` and `getPreloadedState` router extensions |

## 5. Router Interaction

### Router Interface Extension

| Method                       | Returns                  | Description                                                                                          |
| ---------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `getPreloadSettings()`       | `PreloadPluginOptions`   | Returns the resolved plugin options                                                                  |
| `getPreloadedState(href)`    | `State \| undefined`     | Returns the cached State for `href` if present (single-use — entry deleted on read). Optional method, present only while the plugin is active. See [Recipe](#9-recipe-pre-resolved-state-for-faster-click--commit) |

### Route Resolution Flow

```
1. mouseover / touchstart on document (capture phase)
2. event.target → closest <a href="...">
3. router.urlToPath(anchor.href) → path | undefined (another origin, outside `base`)
4. api.readPath(path) → State, or no route, or the error that reading it failed with
5. api.getRouteConfig(state.name)?.preload → factory | undefined
   → fn = the fn cached from this factory, or factory(router, getDependency), then cached
6. setTimeout(delay) → fn({ params: state.params, search: state.search })
```

### Data Flow

```
Route definition: { name: "users", path: "/users/:id", preload: factory }
    │
    ├── Core extracts custom fields → routeCustomFields["users"] = { preload: factory }
    │
    └── Plugin reads via api.getRouteConfig("users")?.preload
        ├── typeof === "function" → reuse the fn cached from this factory, or run the FACTORY: factory(router, getDependency)
        ├── cache the returned fn for this route
        └── schedule fn({ params: state.params, search: state.search })
```

## 6. Behavior

### Event Delegation (Zero Adapter Changes)

All listeners are attached to `document` with `{ capture: true, passive: true }`. No modifications to Link components in any framework adapter. The plugin works with any HTML `<a href="...">` element on the page — framework-rendered or static.

### Hover (Desktop)

1. `mouseover` fires on the hovered element
2. Plugin finds the closest `<a href>` ancestor
3. If the anchor changed from the previous hover, cancel any pending timer
4. Resolve: `urlToPath(href)` → `readPath(path)` → `getRouteConfig(name)` → check `preload` exists
5. Start a debounce timer (`delay` ms, default 65)
6. On timer fire: call the cached fn with `{ params, search }`

Moving the mouse away (to another element or non-anchor) cancels the pending timer.

### Touch (Mobile)

1. `touchstart` fires on the touched element
2. Plugin finds the closest `<a href>` ancestor
3. Resolve route + preload function (same as hover)
4. Start a short timer (100ms) for scroll detection
5. `touchmove` with >10px vertical movement cancels the timer (user is scrolling)
6. If timer fires without scroll: call the cached fn with `{ params, search }`

Touch uses a shorter, fixed delay (100ms) instead of the configurable `delay` — the ~100-300ms gap between `touchstart` and `click` is already a natural debounce.

### Ghost Mouse Event Suppression

Mobile browsers fire synthetic `mouseover` and `mousedown` events after a `touchstart` for backward compatibility. Without suppression, every mobile tap would trigger preload twice.

The plugin records the last `touchstart` target and timestamp. Any `mouseover` from the same target within 2500ms is silently ignored. The 2500ms window covers even heavily loaded devices (tested up to 1450ms delay on Samsung Galaxy S2).

### Network Awareness

When `networkAware: true` (default), preloading is completely skipped if:

- `navigator.connection.saveData` is `true` — user explicitly opted to reduce data usage
- `navigator.connection.effectiveType` matches `2g` or `slow-2g`

If the `navigator.connection` API is not available, preloading proceeds normally (fail-open).

### Per-Link Opt-Out

Add `data-no-preload` to any anchor to disable preloading for that specific link:

```html
<a href="/heavy-page" data-no-preload>Heavy Page</a>
```

Works in all frameworks via prop pass-through:

```tsx
{
  /* React / Preact / Solid */
}
<Link routeName="heavy" data-no-preload>
  Heavy Page
</Link>;
```

```vue
<!-- Vue -->
<Link route-name="heavy" data-no-preload>Heavy Page</Link>
```

```svelte
<!-- Svelte -->
<Link routeName="heavy" data-no-preload>Heavy Page</Link>
```

### Edge Cases

| Scenario                                  | Behavior                                                  |
| ----------------------------------------- | --------------------------------------------------------- |
| Route without `preload` field             | Silently skipped                                          |
| Link to another origin, or outside `base` | `urlToPath` answers `undefined` → skipped, and no route is matched |
| Link whose fragment is no path, under `hash-plugin` | `urlToPath` answers `undefined` → skipped, a link without a fragment included |
| Link to a URL no route matches            | Silently skipped                                          |
| Link whose URL cannot be read — the route's `decodeParams` or `forwardTo` throws on it, for one | Nothing is preloaded, and each hover or touch logs one `warn` with the error: `[preload-plugin] The link "…" cannot be read, so it is not preloaded` |
| Link inside an SVG image                  | Skipped                                                   |
| Link with `data-no-preload`               | Skipped before route resolution                           |
| `preload` throws an error                 | Caught silently — data-layer concern. Covers a rejected promise, a **synchronous throw**, and a **non-Promise return** |
| Hover → leave before delay                | Timer cancelled, preload never fires                      |
| Hover anchor A → hover anchor B           | A's timer cancelled, B's timer starts                     |
| Touch → scroll (>10px vertical)           | Touch timer cancelled                                     |
| Touch → synthetic mouseover               | Ghost event suppressed (2500ms window)                    |
| Save-Data enabled / 2G connection         | All preloading disabled                                   |
| No `navigator.connection` API             | Preloading works normally                                 |
| No URL plugin registered                  | Graceful no-op                                            |
| URL plugin without `urlToPath`            | Nothing is preloaded, and one `warn` says so at the router's start: ``[preload-plugin] The URL plugin of this router adds no `urlToPath`, so no link is preloaded`` |
| SSR (no `document`)                       | Factory returns a plugin with a `teardown` alone — no listener, no router method; a second registration on the router is still refused |
| `networkAware: false`                     | Network checks bypassed                                   |
| Same anchor hovered repeatedly            | Timer not restarted (dedup by tracking `currentAnchor`)   |
| Non-Element event target (text node, etc) | `closest` guard skips safely                              |

## 7. Integration with Other Plugins

| Plugin                                   | Interaction                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| `@real-router/browser-plugin`            | Provides `urlToPath`, which reads a link's URL; one URL plugin is required       |
| `@real-router/hash-plugin`               | Provides `urlToPath` too                                                        |
| `@real-router/navigation-plugin`         | Provides `urlToPath` too                                                        |
| `@real-router/lifecycle-plugin`          | Independent — preload fires on hover intent, lifecycle hooks fire on navigation |
| `@real-router/logger-plugin`             | Independent — preload is a side-effect, not a transition                        |
| `@real-router/validation-plugin`         | Independent                                                                     |

### Registration Order

No ordering constraints, but a URL plugin — `browser-plugin`, `hash-plugin` or `navigation-plugin` — must be registered for preloading to work:

```typescript
router.usePlugin(browserPluginFactory(), preloadPluginFactory({ delay: 100 }));
```

## 8. Usage Examples

### TanStack Query

```typescript
import { QueryClient } from "@tanstack/react-query";

const queryClient = new QueryClient();

const routes: Route[] = [
  {
    name: "userProfile",
    path: "/users/:id",
    preload: () => async ({ params }) => {
      await queryClient.prefetchQuery({
        queryKey: ["user", params.id],
        queryFn: () => fetchUser(params.id),
      });
    },
  },
];
```

### Zustand / Pinia Store

```typescript
// The type argument is the router's dependency map — it types getDependency
const routes: Route<{ productStore: ProductStore }>[] = [
  {
    name: "productDetail",
    path: "/products/:slug",
    // the factory receives the router and a dependency getter, so the store
    // can come from DI instead of a module-level import
    preload: (router, getDependency) => {
      const productStore = getDependency("productStore");
      return async ({ params }) => {
        await productStore.prefetch(params.slug);
      };
    },
  },
];
```

### Multiple Concerns

```typescript
const routes: Route[] = [
  {
    name: "dashboard",
    path: "/dashboard",
    preload: () => async () => {
      await Promise.all([
        queryClient.prefetchQuery({ queryKey: ["stats"], queryFn: fetchStats }),
        queryClient.prefetchQuery({
          queryKey: ["recent"],
          queryFn: fetchRecent,
        }),
      ]);
    },
  },
];
```

### Custom Delay

```typescript
router.usePlugin(
  preloadPluginFactory({
    delay: 150, // Wait 150ms before preloading (slower trigger)
  }),
);
```

### Disable Network Awareness

```typescript
router.usePlugin(
  preloadPluginFactory({
    networkAware: false, // Preload even on slow connections
  }),
);
```

### Reading Plugin Settings

```typescript
const settings = router.getPreloadSettings();
console.log(settings.delay); // 65
console.log(settings.networkAware); // true
```

## 9. Recipe: Pre-resolved State for Faster Click → Commit

When a user hovers a `<Link>`, the plugin already reads the link's URL to find the route. The resulting `State` is also cached internally by `href` so a subsequent click can skip the `forwardState` + `buildPath` round-trip in `buildNavigateState` and commit the snapshot directly via `getPluginApi(router).navigateToState(state)`.

**This is opt-in.** The framework adapter `<Link>` components are unchanged — they go through `router.navigate(...)` as before. To benefit, wrap `<Link>` in a custom `<FastLink>` consumer.

### Single-use semantics

`router.getPreloadedState(href)` deletes the cached entry on read. Re-hover repopulates. Consumers never re-use a stale snapshot. Any structural route mutation (`add`/`update`/`remove`/`replace`/`clear`, or a root-path move through [`setRootPath`](./setRootPath)) also clears the cache wholesale, so a snapshot can never outlive the config it was minted under — an `update` that changes `forwardTo`/`defaultParams`, an `add` that intercepts the href, or a root move that sends every route to a new URL invalidates it.

### When NOT to use the cached State

The cached State was minted at hover time. **Activation guards** still run on commit — that is the right place for current-world checks. But:

- If the route's `forwardFn` reads dynamic state (e.g. auth) and you want it re-evaluated **on click**, fall back to `router.navigate(...)`.
- If a `forwardState` interceptor (e.g. `persistent-params-plugin`) is supposed to re-fire on every navigation in your design — same fallback. (Under `browser-plugin` and `hash-plugin` it already does not re-fire on a Back or Forward to an entry the plugin wrote, so for most apps this is consistent.)

In short: the optimization matches the snapshot semantics of `memory-plugin`, `browser-plugin` and `hash-plugin`. If your code already works with browser back/forward, it'll work with `getPreloadedState`.

### React example

```tsx
import { useRouter } from "@real-router/react";
import { getPluginApi } from "@real-router/core/api";
import { Link, type LinkProps } from "@real-router/react";

function FastLink(props: LinkProps) {
  const router = useRouter();

  function handleClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      // Any target but unset / "" / _self names a browsing context this
      // handler cannot reach — leave that click to the browser.
      (props.target && props.target !== "_self")
    ) {
      return;
    }

    const cached = router.getPreloadedState?.(event.currentTarget.href);
    if (!cached) return;

    event.preventDefault();
    void getPluginApi(router).navigateToState(cached);
  }

  return <Link {...props} onClick={(e) => { handleClick(e); props.onClick?.(e); }} />;
}
```

The same pattern works in Preact, Solid, Vue and Svelte — adapt the click-handler binding to your framework. In Angular, put the handler on a plain `<a [href]>`: a `realLink` opens its route before its own `(click)` handlers run.

### Bound size

The cache holds at most 32 entries (insertion-order eviction). This covers viewport-visible link counts in typical lists; oldest entries are evicted on overflow. Re-hovering the same `href` refreshes recency.

### Tradeoffs

| Concern              | Cost                                                                |
| -------------------- | ------------------------------------------------------------------- |
| Memory               | Up to 32 × ~600 B = ~20 KB worst case (full State snapshots)        |
| Snapshot staleness   | Single-use read prevents drift; re-hover re-resolves                |
| Bypass guards?       | No — activation guards still run on `navigateToState`               |
| Bypass interceptors? | Yes — the `forwardState` seam does not re-fire (by design)          |

## See Also

- [Plugin Architecture](./plugin-architecture) — How plugins integrate with the router
- [Route](./Route) — Route configuration reference (`preload` is a custom field)
- [getRouteConfig](./plugin-architecture#getrouteconfig) — How plugins read custom route fields
- [extendRouter](./extendRouter) — How plugins add methods to the router
- [@real-router/browser-plugin](./browser-plugin) — One of the URL plugins that provide `urlToPath`
- [@real-router/lifecycle-plugin](./lifecycle-plugin) — Route-level lifecycle hooks (same `getRouteConfig` pattern)
- [Data Loading](./Data-Loading) — Data loading patterns in real-router
