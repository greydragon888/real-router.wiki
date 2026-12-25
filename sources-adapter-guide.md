# Building a Framework Adapter with @real-router/sources

This guide walks through building a UI framework integration for Real-Router using `@real-router/sources`. It covers the full adapter architecture — every source type, the framework bridge pattern, the `Link` component, the `RouterErrorBoundary` pattern, and testing strategy — with real examples from all six official adapters (`@real-router/react`, `preact`, `solid`, `vue`, `svelte`, `angular`).

## Prerequisites

Your adapter package should depend on:

```json
{
  "dependencies": {
    "@real-router/sources": "workspace:^"
  },
  "peerDependencies": {
    "@real-router/core": "workspace:>=<current core version>"
  },
  "devDependencies": {
    "@real-router/core": "workspace:^"
  }
}
```

Core is a peer, never a `dependencies` entry: with it there, an application whose core is a minor ahead installs a second copy of core — under npm even beside the peer entry — and core identifies a router by identity, so the two copies do not recognise each other's routers. The `devDependencies` entry is what turbo builds the task graph from; `pnpm lint:deps` refuses core in `dependencies`.

`@real-router/sources` provides seven source factories (five create + two shared `get*`). Each returns a `RouterSource<T>` — a minimal interface with `subscribe`, `getSnapshot`, and `destroy`:

```typescript
interface RouterSource<T> {
  subscribe(listener: () => unknown): () => void;
  getSnapshot(): T;
  destroy(): void;
}
```

This interface is intentionally simple. Every major UI framework has a mechanism for subscribing to external stores — `RouterSource<T>` maps directly onto those mechanisms.

**Cached by default:** `createRouteNodeSource`, `createActiveRouteSource`, `getTransitionSource`, `getErrorSource`, `createDismissableError`, and `createActiveNameSelector` cache instances per router (and per-args where applicable). Multiple consumers produce one router subscription, not N. `destroy()` on a cached wrapper is a **no-op** — the shared source lives with the router. Framework adapters should use these by default.

Non-cached `create*` variants (`createRouteSource`, `createTransitionSource`, `createErrorSource`) remain available for advanced cases requiring isolated instances with working teardown.

---

## Source Types and When to Use Each

| Source                      | Snapshot Type              | Cached               | Use Case                                                                  |
| --------------------------- | -------------------------- | -------------------- | ------------------------------------------------------------------------- |
| `createRouteSource`         | `RouteSnapshot`            | no                   | Root provider, global route display                                       |
| `createRouteNodeSource`     | `RouteNodeSnapshot`        | per-(router, node)   | Nested layouts, scoped components                                         |
| `createActiveSource`        | `boolean`                  | delegates            | The builder adapters call for links — picks fast or slow path             |
| `createActiveRouteSource`   | `boolean`                  | per-(router, args)   | The cached slow path underneath it                                        |
| `createActiveNameSelector`  | selector API (not a `RouterSource<T>`; `subscribe(name, listener)` is two-arg, see note below) | per-router | Link fast-path — default-options Link components; O(1) shared subscribe   |
| `getTransitionSource`       | `RouterTransitionSnapshot` | per-router           | Loading indicators, progress bars                                         |
| `getErrorSource`            | `RouterErrorSnapshot`      | per-router           | Raw error feed (rare — prefer `createDismissableError` for UI)            |
| `createDismissableError`    | `DismissableErrorSnapshot` | per-router           | `RouterErrorBoundary` — error feed with integrated dismissal + resetError |

### Choosing the right source

- **"Show the current route"** → `createRouteSource`
- **"Update this section only when its routes change"** → `createRouteNodeSource`
- **"Is this link active?" (custom params / strict mode)** → `createActiveSource`
- **"Is this link active?" (default options, Link-heavy UI)** → `createActiveNameSelector`
- **"Show a loading indicator during navigations"** → `getTransitionSource`
- **"Show navigation errors to the user"** → `createDismissableError` (integrated dismissal)
- **"Stream raw navigation errors for logging"** → `getErrorSource`

---

## Step 1: Router Provider

Every adapter needs a way to provide the router instance to the component tree. The provider should create a `RouteSource` and share the reactive state.

### How @real-router/react does it

```tsx
// RouterProvider.tsx
import { createRouteSource } from "@real-router/sources";
import { getNavigator } from "@real-router/core";
import { useMemo, useSyncExternalStore } from "react";

export const RouterProvider: FC<{ router: Router; children: ReactNode }> = ({
  router,
  children,
}) => {
  const navigator = useMemo(() => getNavigator(router), [router]);

  // Create the source — one per router instance
  const store = useMemo(() => createRouteSource(router), [router]);

  // Subscribe to route changes via useSyncExternalStore
  const { route, previousRoute } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot, // SSR: same snapshot for server rendering
  );

  const routeContextValue = useMemo(
    () => ({ navigator, route, previousRoute }),
    [navigator, route, previousRoute],
  );

  return (
    <RouterContext value={router}>
      <NavigatorContext value={navigator}>
        <RouteContext value={routeContextValue}>{children}</RouteContext>
      </NavigatorContext>
    </RouterContext>
  );
};
```

**Key points:**

1. `createRouteSource` uses a lazy-connection pattern — it subscribes to the router only when the first listener attaches. In React, `useSyncExternalStore` manages this automatically. Before that, `getSnapshot()` answers from the router, so the read `useSyncExternalStore` makes during render, before it subscribes, already shows the current route.
2. The source is created via `useMemo` with `[router]` as dependency. If the router instance changes, a new source is created.
3. `getSnapshot` is passed as both the client and server snapshot — the router returns the same state on both sides.

### Adapter template for other frameworks

For any framework, the provider pattern is:

```
1. Accept a router instance
2. Create a source: createRouteSource(router)
3. Subscribe using your framework's reactivity primitive
4. Expose { route, previousRoute } to child components
```

Concrete implementations for Vue/Svelte/Solid/Angular live in the next step (Bridge utility) — once you have a bridge, the provider collapses to 3 lines.

---

## Step 2: Framework Bridge Utility

Every non-React framework needs a small helper that converts `RouterSource<T>` into the framework's native reactive primitive. The bridge is called **once per source** in each hook/composable — write it once, reuse across the adapter.

**Pattern contract:**

```
bridge(source: RouterSource<T>) → frameworkReactive<T>
```

where `frameworkReactive` is whatever your framework uses for external-store subscription: signal, ref, store, snippet getter.

### How each official adapter implements the bridge

React / Preact use React's native `useSyncExternalStore` — no custom bridge needed:

```tsx
// React / Preact
import { useSyncExternalStore } from "react"; // or preact-compat polyfill

const snapshot = useSyncExternalStore(
  source.subscribe,
  source.getSnapshot,
  source.getSnapshot,
);
```

**Solid** — `createSignalFromSource` (signal + `onCleanup`):

```tsx
// @real-router/solid — createSignalFromSource.ts
import { createSignal, onCleanup, type Accessor } from "solid-js";
import type { RouterSource } from "@real-router/sources";

export function createSignalFromSource<T>(source: RouterSource<T>): Accessor<T> {
  const [value, setValue] = createSignal(source.getSnapshot());

  const unsubscribe = source.subscribe(() => {
    setValue(() => source.getSnapshot());
  });

  onCleanup(unsubscribe); // No source.destroy() — cached sources are no-op anyway.

  return value;
}
```

**Vue** — `useRefFromSource` (shallowRef + `onScopeDispose`):

```ts
// @real-router/vue — useRefFromSource.ts
import { shallowRef, onScopeDispose, type ShallowRef } from "vue";
import type { RouterSource } from "@real-router/sources";

export function useRefFromSource<T>(source: RouterSource<T>): ShallowRef<T> {
  const ref = shallowRef(source.getSnapshot());

  const unsubscribe = source.subscribe(() => {
    ref.value = source.getSnapshot();
  });

  onScopeDispose(unsubscribe);

  return ref;
}
```

**Svelte 5** — `createReactiveSource` (runes `createSubscriber` — lazy):

```ts
// @real-router/svelte — createReactiveSource.svelte.ts
import { createSubscriber } from "svelte/reactivity";
import type { RouterSource } from "@real-router/sources";

export function createReactiveSource<T>(
  source: RouterSource<T>,
): { readonly current: T } {
  const subscribe = createSubscriber((update) => source.subscribe(update));

  return {
    get current() {
      subscribe(); // registers dependency in the reactive context
      return source.getSnapshot();
    },
  };
}
```

**Angular** — `sourceToSignal` (signal + `DestroyRef`):

```ts
// @real-router/angular — sourceToSignal.ts
import { signal, inject, DestroyRef, type Signal } from "@angular/core";
import type { RouterSource } from "@real-router/sources";

export function sourceToSignal<T>(source: RouterSource<T>): Signal<T> {
  const sig = signal<T>(source.getSnapshot());
  const destroyRef = inject(DestroyRef);

  const unsubscribe = source.subscribe(() => {
    sig.set(source.getSnapshot());
  });

  destroyRef.onDestroy(unsubscribe);

  return sig.asReadonly();
}
```

### Bridge-authoring rules

1. **Always call `source.subscribe()` first, THEN read `source.getSnapshot()` inside the listener** — mirrors the `useSyncExternalStore` contract. If your framework reads the initial value eagerly, use `source.getSnapshot()` directly as the initial state: a lazy source with no listener answers that read from the router, and a change between the read and the subscribe reaches the listener as its first callback.

2. **Call `unsubscribe()` in your framework's cleanup hook** (`onCleanup`, `onScopeDispose`, `DestroyRef.onDestroy`). This is non-negotiable — cached sources survive, but without `unsubscribe()` the listener itself leaks in the source's `#listeners` Set.

3. **`source.destroy()` is for an eager source of your own.** A cached source's `destroy()` is a no-op, and a lazy one (`createRouteSource` and the other lazy factories) lets go of the router with its last listener, so the six adapters unsubscribe and never destroy. A non-cached eager source — `createTransitionSource`, `createErrorSource` — holds its router listeners until `destroy()`.

4. **Don't cache the bridge output at the adapter level.** The source itself is cached by `@real-router/sources`; the bridge just maps one source → one framework reactive. Every hook call should produce a fresh framework-reactive object tied to the current component's lifetime.

### Provider using the bridge

With the bridge in place, `RouterProvider` becomes trivial:

```ts
// Vue
import { createRouteSource } from "@real-router/sources";
import { useRefFromSource } from "./useRefFromSource";

export function setupProvider(router: Router) {
  const source = createRouteSource(router);
  const snapshot = useRefFromSource(source);
  // provide() snapshot under RouteKey...
}
```

```ts
// Svelte 5
import { createRouteSource } from "@real-router/sources";
import { createReactiveSource } from "./createReactiveSource.svelte";

export function setupProvider(router: Router) {
  const source = createRouteSource(router);
  const { current } = createReactiveSource(source);
  // setContext() the reactive object...
}
```

---

## Step 3: Route Node Hook (Scoped Updates)

Node-scoped subscriptions are the most important optimization primitive for apps with deeply nested route trees. `createRouteNodeSource` skips updates that don't affect the observed node — critical for performance in apps with many nested route sections.

### How @real-router/react does it

```tsx
// useRouteNode.tsx
import { createRouteNodeSource } from "@real-router/sources";
import { getNavigator } from "@real-router/core";
import { useMemo, useSyncExternalStore } from "react";

export function useRouteNode(nodeName: string): RouteContext {
  const router = useRouter();

  // Recreate source when router or nodeName changes
  const store = useMemo(
    () => createRouteNodeSource(router, nodeName),
    [router, nodeName],
  );

  const { route, previousRoute } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  const navigator = useMemo(() => getNavigator(router), [router]);

  return useMemo(
    (): RouteContext => ({ navigator, route, previousRoute }),
    [navigator, route, previousRoute],
  );
}
```

**Key points:**

1. `createRouteNodeSource` caches per `(router, nodeName)` inside `@real-router/sources`. Multiple components observing the same node share one router subscription.
2. The cached source uses a **lazy-connection pattern** internally — it connects to the router on the first listener and disconnects when the last listener unsubscribes. `useSyncExternalStore` handles the lifecycle.
3. A read made while the source has no listener, and the first subscribe after one (e.g., after Activity hide/show), reconcile the snapshot with the current router state; after a navigation the source missed, `previousRoute` is `undefined`.
4. `destroy()` on the returned source is a no-op — the shared instance lives with the router. No manual teardown needed.

### Why `route` can be `undefined`

When the current route is outside the observed node's subtree, `RouteNodeSnapshot.route` is `undefined`. For example, if you observe `"users"` and the current route is `"settings"`:

```typescript
const source = createRouteNodeSource(router, "users");
source.getSnapshot();
// → { route: undefined, previousRoute: ... }
```

This allows UI components to conditionally render based on whether their section is active:

```tsx
function UsersSection() {
  const { route } = useRouteNode("users");

  if (!route) return null; // Not in users section

  return <UsersList />;
}
```

---

## Step 4: Active Route Check

`createActiveRouteSource` provides an optimized boolean check for "is this route active?". It's used primarily for navigation links that need active styling.

### How @real-router/react does it (internal hook used by Link)

```tsx
// useIsActiveRoute.tsx (internal — not exported publicly)
import { createActiveSource } from "@real-router/sources";
import { useMemo, useSyncExternalStore } from "react";

// The flags have no defaults here: each component that calls the hook (`Link`,
// `InkLink`) defaults its own `activeStrict` / `ignoreQueryParams` props.
export function useIsActiveRoute(
  routeName: string,
  params: Params | undefined,
  search: SearchParams | undefined,
  strict: boolean,
  ignoreQueryParams: boolean,
  hash?: string,
): boolean {
  const router = useRouter();

  // `createActiveSource` is the shared builder: it makes the fast/slow decision
  // and carries the empty-name guard, so every adapter resolves active state
  // identically. Arguments are positional — params and search are separate
  // channels, and the options follow them.
  const store = useMemo(
    () =>
      createActiveSource(
        router,
        routeName,
        params,
        search,
        strict,
        ignoreQueryParams,
        hash,
      ),
    [router, routeName, params, search, strict, ignoreQueryParams, hash],
  );

  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
}
```

**Two builders, and which to reach for.** `createActiveSource` is what the adapters use: it takes the options positionally and picks the fast or the slow path for you. `createActiveRouteSource(router, name, params?, search?, options?)` is the cached slow path underneath it — reach for it directly only when you need the cache and already know you want that path. In both, `search` is its own argument: the query channel never rides inside `params`.

**Key points:**

1. **No external params stabilization needed.** The builder hashes params via `canonicalJson` internally, so inline objects like `{ id: "123" }` resolve to the same cached source as long as their shape matches. `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` also hit the same entry. Wrapping the call in the framework's memo (as above) skips the hashing on renders where nothing changed.
2. The source asks `router.isActiveRoute()` on every navigation and notifies only when the answer changes — a forward outside the link's own subtree (`home` → `dashboard`) included.
3. `strict: false` (default) means `"users"` is considered active when the current route is `"users.profile"` (descendant). `strict: true` requires an exact match.
4. `destroy()` on the returned source is a no-op — shared instance per canonical args.

---

## Step 5: Transition and Error Hooks

Transition and error state are eager — their sources must be subscribed to the router from the moment the router starts, not lazily on first listener. `@real-router/sources` provides per-router cached wrappers (`getTransitionSource`, `getErrorSource`, `createDismissableError`) that framework adapters should always use — one shared source per router, safe `destroy()` (no-op), no memory leaks across mount/unmount cycles.

### Transition hook (`useRouterTransition`)

```tsx
// @real-router/react — useRouterTransition.tsx
import { getTransitionSource } from "@real-router/sources";
import { useSyncExternalStore } from "react";
import { useRouter } from "./useRouter";

export function useRouterTransition() {
  const router = useRouter();
  const store = getTransitionSource(router);

  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
}
```

For non-React adapters, plug in the bridge from Step 2:

```ts
// Vue
export function useRouterTransition() {
  return useRefFromSource(getTransitionSource(useRouter()));
}
```

```ts
// Solid
export function useRouterTransition() {
  return createSignalFromSource(getTransitionSource(useRouter()));
}
```

```ts
// Svelte 5
export function useRouterTransition() {
  return createReactiveSource(getTransitionSource(useRouter()));
}
```

```ts
// Angular
import { injectRouter } from "./injectRouter";

export function injectRouterTransition() {
  return sourceToSignal(getTransitionSource(injectRouter()));
}
```

**Snapshot shape** (`RouterTransitionSnapshot`):

```typescript
interface RouterTransitionSnapshot {
  isTransitioning: boolean;     // true during TRANSITION_START or LEAVE_APPROVED
  isLeaveApproved: boolean;     // true after deactivation guards pass, before activation
  toRoute: State | null;
  fromRoute: State | null;
}
```

Use cases: loading spinners, progress bars, blocking UI during async guards.

### Error source → `RouterErrorBoundary`

`@real-router/sources` ships a derived source that bundles the dismissal pattern: `createDismissableError(router)`. It wraps `getErrorSource` with integrated `dismissedVersion` state and exposes a `resetError` callback inside the snapshot:

```typescript
interface DismissableErrorSnapshot {
  error: RouterError | Error | null; // null while version ≤ dismissedVersion
  toRoute: State | null;
  fromRoute: State | null;
  version: number;                  // monotonic — bumps on every TRANSITION_ERROR
  resetError: () => void;           // captures current version into dismissedVersion
}
```

Per-router cached, `destroy()` is a no-op. Use this everywhere instead of handwriting `dismissedVersion` state in each adapter.

**Adapter bridge (same as any other source):**

```tsx
// @real-router/react — RouterErrorBoundary.tsx (simplified)
import { createDismissableError } from "@real-router/sources";
import { useSyncExternalStore, useEffect } from "react";
import { useRouter } from "../hooks/useRouter";

import type { RouterError, State } from "@real-router/core";
import type { ReactElement, ReactNode } from "react";

export interface RouterErrorBoundaryProps {
  readonly children: ReactNode;
  readonly fallback: (
    error: RouterError | Error,
    resetError: () => void,
  ) => ReactNode;
  readonly onError?: (
    error: RouterError | Error,
    toRoute: State | null,
    fromRoute: State | null,
  ) => void;
}

export function RouterErrorBoundary({
  fallback,
  onError,
  children,
}: RouterErrorBoundaryProps): ReactElement {
  const router = useRouter();
  const source = createDismissableError(router);

  const snapshot = useSyncExternalStore(
    source.subscribe,
    source.getSnapshot,
    source.getSnapshot,
  );

  useEffect(() => {
    if (snapshot.error) {
      onError?.(snapshot.error, snapshot.toRoute, snapshot.fromRoute);
    }
  }, [snapshot.version]);

  return (
    <>
      {children}
      {snapshot.error && fallback(snapshot.error, snapshot.resetError)}
    </>
  );
}
```

No local `useState(dismissedVersion)`. No local `resetError` closure. The shared source handles both and `N` boundaries on the same router share one subscription.

**Per-framework bridges** (replace `useSyncExternalStore` with whatever your framework uses):

| Framework | Bridge primitive |
|---|---|
| React / Preact | `useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot)` |
| Solid | `createSignalFromSource(source)` → Accessor |
| Vue | `useRefFromSource(source)` → ShallowRef |
| Svelte | `createReactiveSource(source)` → `{ current }` getter |
| Angular | `sourceToSignal(source)` → Signal |

**Why `version` and not `error` identity:** if the user clicks a link to the page already shown, and clicks it again, the router emits the same `SAME_STATES` instance both times. Without `version`, the second click wouldn't re-trigger the boundary. With `version`, every `TRANSITION_ERROR` advances the counter, so the boundary re-renders even for repeated errors.

**Reset semantics:** `snapshot.resetError()` captures the current underlying `version` into `dismissedVersion` and emits an update. Subsequent errors bump `version` beyond the captured value, making `snapshot.error` truthy again — no additional plumbing needed.

**Falling back to raw `getErrorSource`:** use the raw source if you need an `error` snapshot without dismissal semantics (e.g. pure analytics / logging sink).

---

## Step 6: Link Component

The `Link` component is the centerpiece of every adapter. It combines three concerns:

1. **URL derivation** — `buildUrl` when a URL plugin added it; without one, the route resolved through `forwardState` and printed with `buildPathResolved`, so a `forwardTo` source links to its target.
2. **Active-route tracking** — `createActiveRouteSource` via the bridge from Step 2.
3. **Click handling** — `router.navigate()` with modifier-key filtering (`shouldNavigate`) and anchor-`target` deferral (`targetsAnotherContext`), both from `shared/dom-utils`.

### How @real-router/react does it (abbreviated)

```tsx
// @real-router/react — Link.tsx (abbreviated)
import { memo } from "react";
import type { MouseEvent } from "react";
import { useRouter } from "../hooks/useRouter";
import { useIsActiveRoute } from "../hooks/useIsActiveRoute";
import {
  shouldNavigate,
  targetsAnotherContext,
  buildHref,
  buildActiveClassName,
  areLinkPropsEqual,
} from "../dom-utils";

export const Link = memo<LinkProps>(function Link(props) {
  const router = useRouter();
  const isActive = useIsActiveRoute(
    props.routeName,
    props.routeParams,
    props.routeSearch,
    props.activeStrict ?? false,
    props.ignoreQueryParams ?? true,
  );

  const href = buildHref(
    router,
    props.routeName,
    props.routeParams ?? {},
    props.routeSearch,
  );
  const className = buildActiveClassName(
    isActive,
    props.activeClassName,
    props.className,
  );

  const onClick = (evt: MouseEvent<HTMLAnchorElement>) => {
    props.onClick?.(evt);
    if (evt.defaultPrevented) return;
    if (!shouldNavigate(evt.nativeEvent)) return;
    if (targetsAnotherContext(props.target)) return;
    evt.preventDefault();
    void router.navigate(
      props.routeName,
      props.routeParams,
      props.routeSearch,
      props.routeOptions,
    );
  };

  return (
    <a {...anchorProps} href={href} className={className} onClick={onClick}>
      {props.children}
    </a>
  );
}, areLinkPropsEqual);
```

### Reusing `shared/dom-utils`

The monorepo ships these helpers in `shared/dom-utils/` (symlinked into every adapter as `src/dom-utils/`):

| Helper | Purpose |
|---|---|
| `shouldNavigate(evt)` | Returns `false` for middle-click, Ctrl/Cmd/Shift/Alt + click, non-left buttons. Prevents hijacking browser-native "open in new tab" behavior. |
| `targetsAnotherContext(target)` | Returns `true` for any anchor `target` but unset / `""` / `_self` — `_blank`, `_parent`, `_top`, a named frame. Those name a browsing context the router cannot reach, so the click belongs to the browser. Ask it only about an `<a>`: the attribute is inert elsewhere. |
| `anchorTargetsAnotherContext(element)` | The same question about an element, for a directive/action form that attaches to markup the consumer wrote and has no prop to read. Narrows with `tagName === "A"` rather than `instanceof HTMLAnchorElement`, so an anchor from an iframe `contentDocument` or a micro-frontend still answers; anything that is not an HTML anchor answers `false`. |
| `isLinkActivation(evt, element)` | Whether a click or <kbd>Enter</kbd> on an element opens its route, for a directive/action form that attaches to markup the consumer wrote. Ask it in the link's turn, after the handlers inside the element and its own. Answers `false` for a prevented event, for an `<a>` whose `target` names another browsing context, for a click on such a hyperlink inside, and for a key pressed on something inside or one that the browser turns into a click. |
| `isInHyperlink(evt, element)` | Whether the browser follows a hyperlink for the event: the element or one around it. There the directive prevents the event it takes. |
| `leadsAway(element)` | Whether the browser loads a page for a click on the element, even off the page: an `<a href>` other than `#…` and `javascript:`. |
| `isPropagationStopped(evt)` | Whether a handler has stopped the event. |
| `buildHref(router, routeName, params, search?, hash?)` | Tries `router.buildUrl` (if a URL plugin added it) first. Without one, resolves the route through `forwardState` and prints it with `buildPathResolved`; `router.buildPath` answers only for a router `getPluginApi` does not know, such as a test double. Returns `undefined` when the URL cannot be built, and logs the cause with `console.error`: a route the router does not have, or the error that stopped the build. |
| `buildActiveClassName(isActive, activeClassName, baseClassName)` | Concatenates class strings with proper whitespace handling. No double spaces. |
| `areLinkPropsEqual(prev, next)` | The comparator for a `memo()` around a link. Compares every prop of the two objects, known to the link or not, because the link hands the rest to its `<a>`: with `Object.is`, and by content for `routeParams`, `routeSearch`, `to`, `routeOptions` and `dangerouslySetInnerHTML`, which a parent often writes inline. |

Third-party adapters can depend on these via the `shared/dom-utils/` symlink (same as the official adapters) or copy the small helpers inline.

### Fast-path vs slow-path active detection

Links with default args (a non-empty name, no params, no search, no hash, `activeStrict: false`, `ignoreQueryParams: true`) take a fast path; all other configurations fall through to `createActiveRouteSource`.

The fast path is `createActiveNameSelector(router)` in `@real-router/sources` — one shared `router.subscribe` handle services any number of distinct `routeName` listeners. On each navigation it asks `router.isActiveRoute(name)` once per subscribed name and notifies only names whose answer flipped.

```typescript
interface ActiveNameSelector {
  subscribe(routeName: string, listener: () => unknown): () => void;
  isActive(routeName: string): boolean;
  destroy(): void;
}
```

> **Note:** `selector.subscribe(routeName, listener)` takes **two arguments** and is **not interchangeable** with `RouterSource<T>['subscribe'](listener)` (one-arg, `useSyncExternalStore`-shaped). The selector is a per-name registry, not a single observable — callers pass the name they care about up front, and the selector multiplexes one router subscription across all names. Adapters that bridge a name to `useSyncExternalStore` typically wrap it: `(listener) => selector.subscribe(name, listener)`.

Per-router cached. `destroy()` is a no-op.

**When to opt into the fast path:** `Link` components with default options — `activeStrict: false`, `ignoreQueryParams: true`, no custom `routeParams`. These are the common navigation-link case.

**When NOT to opt in:** custom `routeParams`, strict matching, or `ignoreQueryParams: false`. Use `createActiveRouteSource` for those — its cache handles the full argument surface.

```tsx
// @real-router/solid — Link.tsx (simplified; RouterProvider builds `routeSelector` over the selector)
const useFastPath =
  props.hash === undefined &&
  !props.activeStrict &&
  props.ignoreQueryParams &&
  props.routeParams === undefined; // raw `undefined`, NOT EMPTY_PARAMS

const isActive = useFastPath
  ? () => ctx.routeSelector(props.routeName)          // O(1), shared selector
  : createSignalFromSource(createActiveRouteSource(   // full source, cached
      router,
      props.routeName,
      props.routeParams,                              // undefined → cache key ""
      props.routeSearch,                              // the query channel — options come fifth
      { strict: props.activeStrict, ignoreQueryParams: props.ignoreQueryParams },
    ));
```

> **Pass the raw `routeParams` (possibly `undefined`) into `createActiveRouteSource`, never an `EMPTY_PARAMS` (`{}`) default.** The source keys params as `params === undefined ? "" : canonicalJson(params)`, so a no-params `<Link routeName="x">` that defaulted to `{}` would key `"{}"` and split into a second cached source — and a second router subscription — from a `createActiveRouteSource(router, "x")` (key `""`) asking the same question. Routed through `createActiveSource`, it would also miss the shared selector, whose fast path asks for `params === undefined`. Default to `EMPTY_PARAMS` only at the navigation / `buildHref` call sites that need a concrete object. All six adapters follow this rule.

React, Preact, Vue, Svelte and Angular take both paths through `createActiveSource(router, routeName, params, search, strict, ignoreQueryParams, hash)` from `@real-router/sources`: a default-options Link shares the per-router selector, any other gets a cached `createActiveRouteSource`, so N Links to `"users.profile"` with the same arguments share ONE subscription, not N. A third-party adapter can call it rather than carry its own copy of the decision.

#### When to migrate a Link component to the fast path

A Link is a fast-path candidate when ALL of:

- `activeStrict` is `false` (default) — non-strict matching with descendants.
- `ignoreQueryParams` is `true` (default).
- `routeParams` is absent or empty — no per-Link param disambiguation.
- The `Link` does NOT take an `opts.hash` — fast path is hash-agnostic.

For each Link that meets all four, replace:

```typescript
// Slow path: one cached source per (router, name, args, options) tuple.
// Each Link instance subscribes through the router.
const source = createActiveRouteSource(router, routeName, undefined);
const unsub = source.subscribe(onChange);
// ...
unsub();
```

With:

```typescript
// Fast path: ONE selector per router multiplexes all distinct routeNames.
// 1000 Links → 1 router subscription, not 1000.
const selector = createActiveNameSelector(router);
const unsub = selector.subscribe(routeName, onChange);
// ...
unsub();
```

**Concrete cost difference** at N Links spread across M distinct route names (M ≪ N):

| Metric                                     | Slow path                                  | Fast path                          |
| ------------------------------------------ | ------------------------------------------ | ---------------------------------- |
| `router.subscribe` handles                 | M (one per distinct cached source key)    | 1 (per-router shared selector)     |
| `router.isActiveRoute()` calls per navigation | M (each source asks once)              | M (once per subscribed name)       |
| `BaseSource` instances retained            | M                                          | 0 (selector has its own state)     |
| Allocation per Link mount                  | 1 cached source lookup + N=1 listener      | 1 selector lookup + 1 listener     |

The fast path wins on `router.subscribe` handle count (1 vs M), which matters when M grows — but the per-navigation work is identical (still O(M)) because both have to evaluate every watched name. The real saving is in **router-level subscription pressure** and **`BaseSource` instances retained**: for 1000 Links sharing 20 names, slow path keeps 20 BaseSource instances live, fast path keeps 0.

> **Mixing is supported.** A Link that needs custom params or strict matching can keep `createActiveRouteSource` while sibling Links use `createActiveNameSelector` — they're independent per-router caches. Adapter implementations can branch at the Link level on default-vs-custom options (`createActiveSource` in `@real-router/sources` is that branch, and React, Preact, Vue, Svelte and Angular call it).

### Click handling rules (applies to all frameworks)

1. Let user's `onClick` handler run first — they may `preventDefault()` to cancel.
2. Return early if `evt.defaultPrevented` — that handler, or one of something inside the link, called the click off. Read it whether or not the link has an `onClick` of its own. Angular's `realLink` marks the clicks that it takes instead, because Angular calls `preventDefault()` by itself.
3. Return early if `shouldNavigate(evt)` returns false — respect modifier keys.
4. Return early if `targetsAnotherContext(target)` — the markup named a browsing context the router cannot reach, so the browser owns the click.
5. `evt.preventDefault()` only when you're actually navigating.
6. Use fire-and-forget navigation (`void router.navigate(...)`) — don't block on the promise inside an event handler.

### Params stabilization

Framework comparator optimizations (React `memo` + `areLinkPropsEqual`, Vue `computed`, etc.) are adapter-level concerns. The underlying cache in `@real-router/sources` **already** ignores the order of the bag's keys via `canonicalJson(params)` — inline `<Link routeParams={{ id: "1" }} />` does not create duplicate subscriptions across re-renders.

---

## Step 6.5: Primitives Every Adapter Uses

Three exports carry behaviour that is easy to re-implement subtly differently. All six official adapters use them, and a new adapter should too.

### `primeErrorSource(router)` — prime the eager error source, tolerantly

The error source is eager: it must be subscribed from the moment the provider mounts, or an error thrown before the first render is lost. Call it once in the provider's setup:

```ts
primeErrorSource(router);
```

It swallows the failure when the router has no internals-registry entry — a stub or a mock passed in a test. That asymmetry is deliberate: the lazy route source tolerates such routers, so priming the stricter error source must not crash where the route source would not. A boundary mounting later still creates the source lazily and surfaces a genuine invalid-router error there.

### `createRouteEnterGate()` — the "did we just enter this route?" filter

Backs `useRouteEnter` in every adapter. The gate is a closure holding the last handled route:

```ts
const gate = createRouteEnterGate();
const context = gate(route, previousRoute, skipSameRoute);
if (context) dispatch(context);
```

It **returns** a context and never dispatches — dispatch stays adapter-side, because each framework delivers it differently (a latest-handler ref in React/Preact, a capture-at-init handler elsewhere). It answers `null` for a missing route and for a first navigation with no `transition.from`. Framework pre-gates — Vue's `<KeepAlive>` deactivation, say — compose **before** this gate and stay in the adapter.

### `guardLeaveListener(handler, options?)` — the `subscribeLeave` wrapper

Backs `useRouteExit`. It wraps a leave handler into the `LeaveFn` the router expects and applies three rules: skip a same-route departure (`skipSameRoute`, default `true`), hand the handler an already-aborted `signal` when the navigation was cancelled after the departure was approved, and **pass a returned promise straight through** — the leave phase awaits it, so a fire-and-forget call would silently un-block the transition.

### `createActiveSource(...)` — see Step 4

The builder behind link activity. Listed here because it is easy to miss in favour of the cached `createActiveRouteSource`.

---

## Step 7: Lifecycle Considerations

### Source cleanup

| Source                                    | `destroy()` behavior         | Cleanup pattern                                             |
| ----------------------------------------- | ---------------------------- | ----------------------------------------------------------- |
| `createRouteSource`                       | real teardown                | Call `destroy()` when owner is done                         |
| `createRouteNodeSource` (cached)          | no-op                        | Just unsubscribe — shared instance lives with the router    |
| `createActiveRouteSource` (cached)        | no-op                        | Just unsubscribe — shared instance lives with the router    |
| `getTransitionSource` (cached)            | no-op                        | Just unsubscribe — shared instance lives with the router    |
| `getErrorSource` (cached)                 | no-op                        | Just unsubscribe — shared instance lives with the router    |
| `createDismissableError` (cached)         | no-op                        | Just unsubscribe — shared instance lives with the router    |
| `createActiveNameSelector` (cached)       | no-op                        | Just unsubscribe via per-name subscribe — shared selector    |
| `createTransitionSource` (non-cached)     | real teardown                | Call `destroy()` when owner is done                         |
| `createErrorSource` (non-cached)          | real teardown                | Call `destroy()` when owner is done                         |

Cached sources share a single instance per router (and per-args where applicable) stored in `WeakMap<Router, ...>`. When the router is garbage-collected, the entry releases automatically — no manual cleanup needed in the adapter.

This design makes adapter bridges that unconditionally call `destroy()` (e.g., Angular's `sourceToSignal` in `DestroyRef.onDestroy`) safe to use with cached sources: the shared instance is unaffected.

**For frameworks without automatic cleanup** (vanilla JS, jQuery, etc.), use the non-cached `create*` variants if you need explicit teardown:

```typescript
const source = createTransitionSource(router);
const unsubscribe = source.subscribe(listener);

// When tearing down:
unsubscribe();
source.destroy();
```

### Snapshot stability

`createRouteNodeSource` and `createActiveRouteSource` guarantee referential stability — `getSnapshot()` returns the same object reference until the state actually changes (via `Object.is()` checks before updating the internal snapshot). This is critical for frameworks that use reference equality to detect changes (React, Solid).

`createRouteSource` runs `route` and `previousRoute` through `stabilizeState` (see [Snapshot deduplication](#snapshot-deduplication)): the snapshot keeps its reference across a non-reload navigation that changes the path and hash of neither, and every other navigation produces a new snapshot object.

A read made while a lazy source has no listener keeps the same guarantee: repeated with no navigation in between, it returns the same snapshot.

---

## Testing Strategy

Every official adapter has three test layers: **functional**, **property**, and **stress** (memory). Mirror this structure in your adapter — it catches both correctness regressions and silent memory leaks.

### 1. Functional tests (per hook / component)

Test each public hook and component in isolation. Minimum coverage:

- **Hook returns the initial snapshot** (before any navigation).
- **Hook updates after `router.navigate(...)`** — await navigation, assert new value.
- **Hook does NOT update on unrelated navigations** — critical for `useRouteNode` (prove the filter works).
- **Hook cleans up on unmount** — no listeners left in the source, no errors on subsequent navigations.
- **Consumers of one node share one router subscription** — mount two provider trees on one router, each with a few `useRouteNode(name)` consumers, and count the live router subscriptions with a spy on `router.subscribe` that wraps the unsubscribe it returns. The count is the providers' own plus one after mounting and after navigations, and zero once both trees unmount. Two trees, because a source cached per provider rather than per router passes with one. No heap reading can hold this; see Pattern B below.
- **Link renders correct `href`** — both with and without `@real-router/browser-plugin`.
- **Link active CSS toggles correctly** — for each combination of `strict` × `ignoreQueryParams`.
- **Link click triggers `router.navigate`** — with modifier keys respected.

Use your framework's standard testing harness (React Testing Library, Vue Test Utils, Svelte Testing Library, Solid Testing Library, Angular TestBed).

### 2. Property-based tests

Run against `createActiveRouteSource` and `createRouteNodeSource` with `@fast-check/vitest`. The invariants are:

- **Idempotent identity** — `createRouteNodeSource(r, n)` returns the same instance for the same args.
- **Canonical params equivalence** — `createActiveRouteSource(r, name, {a:1,b:2})` and `createActiveRouteSource(r, name, {b:2,a:1})` hit the same cache entry.
- **Monotonicity** — `strict: true` active implies `strict: false` active.
- **previousRoute global** — across sibling subtrees, `previousRoute` is the actual prior route, not the last prior route in the current subtree.

Reuse the helpers from `packages/sources/tests/property/helpers.ts` if your adapter lives in this monorepo.

### 3. Memory stress tests

They read the heap a mount/unmount loop leaves behind. A heap line catches only what stays reachable after the loop and outweighs the healthy reading by the rule under _Setting thresholds_ — here, a router a cache keeps once its tree unmounts. A broken source cache is not among it, be it a local `WeakMap` re-introduced or a `useMemo` with unstable deps: the source each mount builds unsubscribes at unmount and is collected before the reading. The subscription count of the functional tests holds that.

The standard pattern (used by all 6 official adapters — see `packages/<adapter>/tests/stress/memory-mount-unmount.stress.*`):

```ts
// Pseudocode — adapt to your framework's mount/unmount API
function measureMountUnmountHeap(iterations: number) {
  // Warm-up: one mount/unmount to stabilize JIT
  const w = mountConsumer(router);
  unmount(w);

  forceGC(); forceGC();
  const before = process.memoryUsage().heapUsed;

  for (let i = 0; i < iterations; i++) {
    const handle = mountConsumer(router);
    unmount(handle);
  }

  forceGC(); forceGC();
  const after = process.memoryUsage().heapUsed;

  return after - before;
}
```

Three patterns. The heap line of C catches a regression; those of A and B are throughput ceilings:

| Pattern | Setup | Heap line |
| --- | --- | --- |
| **A — Transition ×1000** | Mount/unmount one component using `useRouterTransition` × 1000 | A throughput ceiling on the cycle |
| **B — RouteNode ×1000 + nav** | 10 trees × 100 components using `useRouteNode("users")` + 50 navigations, then unmount | A throughput ceiling on the cycle. It cannot see a bridge that builds a fresh source per mount: that source unsubscribes at unmount and is collected before the reading, so the router subscription count of the functional tests holds the sharing |
| **C — ErrorBoundary ×500 fresh routers** | 500 iterations (1500 in angular, whose reading carries a larger offset from the rest of its suite): create fresh router, mount `RouterErrorBoundary`, unmount, stop router | Catches a router kept after its tree unmounts and it stops: a cache that holds its router key strongly, a `Map` where a `WeakMap` belongs |

**Release what the test harness holds**, or the reading holds it too. A Testing Library keeps each container `render` mounted until `cleanup()`, and the React and Solid ones keep the tree's router with it, so a reading taken after `unmount()` already holds every router before any leak does. The adapters tested with a Testing Library call `cleanup()` rather than `unmount()` on every iteration of C. Angular's C builds an environment injector per router rather than configuring a `TestBed` module per router: `TestBed` leaves a trace of every module it is configured with.

**Enabling `--expose-gc`:** vitest stress configs pass `--expose-gc` in `execArgv`, and `--single-threaded` beside it — it keeps V8's background GC and compilation off, so a heap reading repeats from run to run:

```ts
// vitest.config.stress.mts
export default {
  test: {
    environment: "jsdom",
    pool: "forks",
    execArgv: ["--expose-gc", "--single-threaded"],
    // ...
  },
};
```

**Setting thresholds:** first run the tests with only `console.log(formatBytes(delta))` — no `expect()` bounds — several times, and record the largest delta. A threshold sits at least 3× above it and at least 256 KB in total: a tighter one fails on healthy code whenever the framework's own allocations move. Then simulate the regression the pattern targets and check that the threshold is at most a third of that delta — if it is not, raise the iteration count while the healthy delta grows slower than the simulated one, and when no count fits, the line stays as a throughput ceiling at 8–10× the largest healthy delta, at least 256 KB, with a comment that says so. The official adapters hold theirs in `packages/<adapter>/tests/stress/memory-mount-unmount.stress.ts(x)` of the repository.

### 4. FinalizationRegistry check

For catching GC-ability regressions — verifies that after `unmount()`, the component + bridge + source reachable from the WeakMap are actually collected:

```ts
const fr = new FinalizationRegistry((label: string) => collected.add(label));
const refs: WeakRef<object>[] = [];

for (let i = 0; i < 100; i++) {
  const marker = { i };
  fr.register(marker, `iter-${i}`);
  refs.push(new WeakRef(marker));

  const handle = mountConsumer(router);
  unmount(handle);
}

// Give GC a chance
for (let i = 0; i < 5; i++) {
  forceGC();
  await new Promise((r) => setTimeout(r, 10));
}

const live = refs.filter((r) => r.deref() !== undefined).length;
expect(live).toBeLessThan(5); // 95%+ collected
```

### 5. Test organization

```
packages/<adapter>/tests/
├── functional/                # unit tests per hook/component
├── integration/               # multi-hook scenarios (RouteView, RouterErrorBoundary)
├── property/                  # fast-check property tests
├── stress/
│   ├── memory-mount-unmount.stress.*     # Patterns A/B/C + FinalizationRegistry
│   ├── subscription-fanout.stress.*      # N consumers, 1 source, M navigations
│   ├── mount-unmount-lifecycle.stress.*  # Rapid churn
│   └── ...
├── helpers.*                  # createStressRouter, forceGC, takeHeapSnapshot
└── setup.ts
```

---

## Complete Adapter Example

A minimal framework-agnostic adapter exposing the full subscription surface. Each "store" is a thin wrapper over a source — in a real adapter you'd replace these with framework-specific bridges (Step 2).

```typescript
import {
  createRouteSource,
  createRouteNodeSource,
  createActiveRouteSource,
  createActiveNameSelector,
  getTransitionSource,
  getErrorSource,
  createDismissableError,
} from "@real-router/sources";
import type {
  ActiveRouteSourceOptions,
} from "@real-router/sources";
import type { Params, SearchParams } from "@real-router/core";
// The sources factories take the Router CLASS the package root exports — a value
// typed with the /types interface is not assignable to it.
import type { Router } from "@real-router/core";

// 1. Root state — subscribe to all navigations (not cached — per-provider).
export function createRouterStore(router: Router) {
  const source = createRouteSource(router);

  return {
    subscribe: source.subscribe,
    getRoute: () => source.getSnapshot().route,
    getPreviousRoute: () => source.getSnapshot().previousRoute,
    destroy: source.destroy, // real teardown — call when provider unmounts
  };
}

// 2. Node-scoped state — cached per (router, nodeName).
export function createRouteNodeStore(router: Router, nodeName: string) {
  const source = createRouteNodeSource(router, nodeName);
  // destroy() is a no-op; multiple consumers share this instance.
  return {
    subscribe: source.subscribe,
    getRoute: () => source.getSnapshot().route,
    getPreviousRoute: () => source.getSnapshot().previousRoute,
  };
}

// 3. Active check — cached per router and canonical arguments.
// The fourth slot is the query channel; options come fifth.
export function createActiveRouteStore(
  router: Router,
  routeName: string,
  params?: Params,
  search?: SearchParams,
  options?: ActiveRouteSourceOptions,
) {
  const source = createActiveRouteSource(router, routeName, params, search, options);

  return {
    subscribe: source.subscribe,
    isActive: source.getSnapshot,
  };
}

// 4. Transition tracking — cached per router (shared eager source).
export function createTransitionStore(router: Router) {
  const source = getTransitionSource(router);

  return {
    subscribe: source.subscribe,
    getSnapshot: source.getSnapshot,
    // No destroy — shared instance lives with router.
  };
}

// 5. Raw error tracking — cached per router (shared eager source).
//    Use createDismissableError for RouterErrorBoundary; this is the raw feed.
export function createErrorStore(router: Router) {
  const source = getErrorSource(router);

  return {
    subscribe: source.subscribe,
    getSnapshot: source.getSnapshot,
  };
}

// 6. RouterErrorBoundary feed — cached per router, integrated dismissal + resetError.
export function createErrorBoundaryStore(router: Router) {
  const source = createDismissableError(router);

  return {
    subscribe: source.subscribe,
    getSnapshot: source.getSnapshot, // { error, toRoute, fromRoute, version, resetError }
  };
}

// 7. Link fast-path — one active-name selector shared across all Link components.
//    Use only for Links with default options (no custom params, non-strict, ignore query).
export function createLinkActiveSelector(router: Router) {
  const selector = createActiveNameSelector(router);

  return {
    subscribe: selector.subscribe,  // (routeName, listener) => unsubscribe
    isActive: selector.isActive,    // (routeName) => boolean
  };
}
```

---

## Performance Notes

### Snapshot deduplication

All route-state sources implement deduplication via `stabilizeState` — they only notify listeners when the snapshot actually changes:

- `createRouteSource` — preserves reference identity for `route`/`previousRoute` when `path` (and `state.context.url.hash`) are equal. A non-reload transition after which both keep their path does not produce a new snapshot and does not notify listeners — a same-path one whose `previousRoute` changes path still does. Reload navigations bypass the dedup (via `state.transition.reload`), so a forced reload always emits.
- `createRouteNodeSource` — returns the same snapshot reference if neither `route` nor `previousRoute` (post-stabilization) changed (`computeSnapshot` checks reference equality, plus `Object.is()` guard)
- `createActiveRouteSource` — only notifies when the boolean value changes (`Object.is()` comparison)

These rules cover the navigations a connected source takes. A navigation a lazy source missed while it had no listener is caught up on its next read or first subscribe without `stabilizeState`: route and node sources take the router's own state object, with `previousRoute: undefined`, a same-path navigation included.

The "no filtering" idea is inverted by `stabilizeState`, which exists for `useRoute` hook stability. The formal statement is the source-stability invariant: a source may only skip an emit when the snapshot it would publish is reference-identical to the last one.

### shouldUpdateNode caching

`createRouteNodeSource` caches the filter function per `(router, nodeName)` pair. Multiple sources for the same node on the same router share a single filter function.

### Active state asks core on every navigation

`createActiveRouteSource` and `createActiveNameSelector` ask `router.isActiveRoute()` on every navigation; neither filters by route names first. A name comparison cannot see `forwardTo`: a link to `home`, which forwards to `dashboard`, is lit on `dashboard`, a page outside its own subtree.

---

## See Also

- [@real-router/sources](./sources-package) — Package overview and full API reference
- [subscribe](./subscribe) — Core router subscription
- [shouldUpdateNode](./shouldUpdateNode) — Node-scoped update logic
- [useRouteNode](./useRouteNode) — React hook built on `createRouteNodeSource`
- [useRouterTransition](./useRouterTransition) — React hook built on `getTransitionSource`
- [RouterErrorBoundary](./RouterErrorBoundary) — React component built on `createDismissableError`
- [RouterProvider](./RouterProvider) — React provider built on `createRouteSource`
- [Preact-Integration](./Preact-Integration) · [Solid-Integration](./Solid-Integration) · [Vue-Integration](./Vue-Integration) · [Svelte-Integration](./Svelte-Integration) · [Angular-Integration](./Angular-Integration) — Reference implementations for each adapter
