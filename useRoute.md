# useRoute

## 1. Overview

- **Name**: `useRoute`
- **Purpose**: Get current route state (route, previousRoute) and navigator instance for navigation
- **When to use**: When a component needs access to the current route, parameters, or navigation. The hook narrows `route` to a non-nullable `State<P>`, so consumers don't need defensive `?.` access — see Section 8.

## 2. Signature

```typescript
declare function useRoute<P extends Params = Params>(): {
  navigator: Navigator;
  route: State<P>;
  previousRoute?: State | undefined;
};
```

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { useRoute } from "@real-router/react";
// or
import { useRoute } from "@real-router/preact";
// or
import { useRoute } from "@real-router/solid";
// or
import { useRoute } from "@real-router/vue";
// or
import { useRoute } from "@real-router/svelte";

// Angular
import { injectRoute } from "@real-router/angular";
```

> **Solid.js note**: In Solid, `useRoute()` returns reactive state as `Accessor<{ route: State<P>; previousRoute?: State }>`. Call the accessor to read: `const routeState = useRoute(); routeState().route.name` (no optional chaining).
>
> **Vue note**: In Vue, `useRoute()` returns `{ navigator, route: Readonly<Ref<State<P>>>, previousRoute: Readonly<Ref<State|undefined>> }`. Access refs via `.value`: `const { route } = useRoute(); route.value.name`.
>
> **Svelte note**: In Svelte, `useRoute()` returns `{ navigator, route: { current: State<P> }, previousRoute: { current: State|undefined } }`. Read via `.current`: `route.current.name`.
>
> **Angular note**: `injectRoute()` returns `{ routeState: Signal<{ route: State<P>; previousRoute?: State }>, navigator }`. Read the signal: `route.routeState().route.name`. Unlike React/Preact which return plain values, Angular returns a signal that must be called.

### Basic Example

```tsx
function MyComponent() {
  const { route, previousRoute, navigator } = useRoute();

  return <div>Current route: {route.name}</div>;
}
```

## 3. Parameters

Hook accepts no runtime parameters. Accepts one optional generic type parameter:

| Generic | Default  | Description                                                                             |
| ------- | -------- | --------------------------------------------------------------------------------------- |
| `P`     | `Params` | Shape of `route.params` — the **path** channel. It propagates into the return type; `route.search` keeps the default `SearchParams` type, since the hook takes no second generic |

Runtime is unchanged — the generic is erased at compile time and the cast happens once inside the hook body instead of at every call site.

```tsx
// Type the PATH channel — the /:id-style slots of the route
type ProfileParams = { id: string; section: string } & Params;

const { route } = useRoute<ProfileParams>();

route.params.id;      // typed as string — no cast or `?.` needed
route.params.section; // typed as string

route.search.tab;     // query channel — present, typed as the default SearchParams
```

> Do not name such a type `SearchParams`: that name belongs to the core type of the **query** channel (`route.search`), and shadowing it makes the two channels read as one.

Supported across every adapter:

| Adapter | Call                                                                                  |
| ------- | ------------------------------------------------------------------------------------- |
| React   | `const { route } = useRoute<ProfileParams>();` → `route.params.id`                    |
| Preact  | `const { route } = useRoute<ProfileParams>();` → `route.params.id`                    |
| Solid   | `const state = useRoute<ProfileParams>();` → `state().route.params.id`                |
| Vue     | `const { route } = useRoute<ProfileParams>();` → `route.value.params.id`              |
| Svelte  | `const { route } = useRoute<ProfileParams>();` → `route.current.params.id`            |
| Angular | `const r = injectRoute<ProfileParams>();` → `r.routeState().route.params.id`          |

## 4. Return Value

- **Type**: object with `{ navigator, route, previousRoute }` — see per-adapter signatures above.
- **Description**: Object with the navigator, the current route (guaranteed defined), and the previous route (still optional — `undefined` on first render).

### Return Value Structure

| Field           | Type                    | Description                                                              |
| --------------- | ----------------------- | ------------------------------------------------------------------------ |
| `navigator`     | `Navigator`             | Navigator instance for navigation and state access                       |
| `route`         | `State<P>`              | Current route state (name, params, search, path, transition, context)     |
| `previousRoute` | `State \| undefined`    | Previous route state — `undefined` on first render after `router.start()` |

### `route` Structure

```typescript
interface State<P extends Params = Params, S extends SearchParams = SearchParams> {
  name: string; // Route name (e.g.: "users.profile")
  params: P; // Path parameters — the /:id slots
  search: S; // Query parameters — the ?name params
  path: string; // URL path, query string included
  transition: TransitionMeta; // from / redirected / segments
  context: StateContext & Record<string, unknown>; // plugin-published per-route data
}
```

## 5. Dependencies and Context

### Required Providers

| Provider         | Required | Description                            |
| ---------------- | -------- | -------------------------------------- |
| `RouterProvider` | Yes      | Must wrap the component using the hook |

### Used Hooks

- `useContext(RouteContext)` — getting context from provider

## 6. Re-render Behavior

- **Reference stability**: `navigator` — stable reference. `route` and `previousRoute` — new objects on each navigation
- **Update triggers**: Component re-renders on every successful router navigation
- **Memoization**: Use `useMemo` for computations based on `route`

```tsx
const userName = useMemo(() => route.params.name, [route.params.name]);
```

## 7. Possible Errors

| Condition                            | Error                                                                                                                              | How to Avoid                                                                                                          |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Hook called outside `RouterProvider` | `"useRoute must be used within a RouterProvider"`                                                                                  | Wrap component in `RouterProvider`                                                                                    |
| Router not started yet, or its first page did not open | `"useRoute called with no active route. Did you forget to await router.start() before rendering, or is the router stopped/disposed?"` | `await router.start()` **before** mounting the React/Preact/Solid/Vue/Svelte/Angular tree that contains `useRoute`. |

## 8. Behavior

### Main Scenarios

- Returns navigator instance via `result.current.navigator`
- Returns the current route via `result.current.route` (always defined when the hook returns)
- Automatically updates on navigation (`navigator.navigate()`)

### Edge Cases

- **Pre-start mount**: throws clearly instead of returning `undefined` route. Mount the provider only after `await router.start()` resolves. An application that renders after a `start()` that rejected reads the page through `useRouteNode("")`, whose `route` may be `undefined`.
- **Stop/dispose during live UI**: subsequent renders throw on `useRoute()`. Apps that stop the router should also unmount the provider.
- **Initial render**: `previousRoute` is `undefined` on the very first nav.

### Why throw instead of returning `undefined`?

`route === undefined` for `useRoute()` is a **lifecycle error**, not a data state — it can only happen while the router shows no page: before the first one opens, and after `stop()` or `dispose()`. Returning `undefined` forced every consumer to write defensive `route?.x` and `if (!route) return null` checks for an unreachable case (production code awaits `router.start()` before rendering). Throwing surfaces the misuse at the call site with a clear message instead of letting `undefined` propagate silently.

`useRouteNode(name)` is the opposite case: `route === undefined` there means "this node is not currently active" — a legitimate business state. That hook stays nullable.

| Hook                 | `route === undefined` means                            | Throws? |
| -------------------- | ------------------------------------------------------- | ------- |
| `useRoute()`         | Lifecycle: the router shows no page                     | ✅      |
| `useRouteNode(name)` | Business: the specific node is currently inactive       | ❌      |

### Guarantees

- Hook throws if no provider (fail-fast).
- Hook throws if router has no active state (fail-fast).
- State synchronized with router via `useSyncExternalStore` (or per-adapter equivalent).

## 9. Related Hooks

| Hook                | When to Use Instead                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `useRouter`         | When you only need the router instance without subscription                                          |
| `useRouteNode`      | When you need a subscription scoped to a specific node, or when `undefined` is a legitimate value    |
| `useRouterTransition` | When you need transition state (in-flight navigation, fromRoute/toRoute) instead of the active state |

## 10. Usage Examples

### Basic Example

```tsx
import { useRoute } from "@real-router/react";

function CurrentPage() {
  const { route } = useRoute();

  return (
    <div>
      <h1>Page: {route.name}</h1>
      <p>Path: {route.path}</p>
    </div>
  );
}
```

### Navigation from Component

```tsx
function Navigation() {
  const { navigator, route } = useRoute();

  const goToProfile = () => {
    navigator.navigate("users.profile", { id: "123" });
  };

  return (
    <nav>
      <span>Current: {route.name}</span>
      <button onClick={goToProfile}>Go to Profile</button>
    </nav>
  );
}
```

### Conditional Rendering by Route

```tsx
function ConditionalContent() {
  const { route } = useRoute();

  if (route.name === "admin") {
    return <AdminPanel />;
  }

  return <UserDashboard />;
}
```

### Typed `route.params` Without Casts, and reading `route.search`

```tsx
import type { Params } from "@real-router/core";

// Route "search.results" is "/search/:topic?q&sort" — topic is a path slot,
// q and sort are query params
type ResultsParams = { topic: string } & Params;

function SearchPage() {
  const { route } = useRoute<ResultsParams>();

  const topic = route.params.topic;  // string — no `as` cast, no `?.`
  const q = route.search.q;          // query channel, default typing
  const sort = route.search.sort;

  return <Results topic={topic} query={q} sort={sort} />;
}
```

### Anti-patterns

```tsx
// Don't add defensive `?.` / `if (!route) return null` — useRoute() throws
// when route is undefined. The dead branches just add noise.
function Bad() {
  const { route } = useRoute();
  if (!route) return null;          // unreachable
  return <div>{route?.name}</div>;  // ?. is dead syntax
}

function Good() {
  const { route } = useRoute();
  return <div>{route.name}</div>;
}
```

```tsx
// Don't create subscription manually
function Bad() {
  const { navigator } = useRoute();
  useEffect(() => {
    navigator.subscribe(() => {
      /* ... */
    }); // Duplication!
  }, []);
}

// Use values from hook directly
function Good() {
  const { route } = useRoute(); // Already subscribed via RouterProvider
  return <div>{route.name}</div>;
}
```

```tsx
// Don't extract router to pass to deep components
function Bad() {
  const { navigator } = useRoute();
  return <DeepChild navigator={navigator} />; // Props drilling
}

// Use useRoute/useRouter in child component
function Good() {
  return <DeepChild />; // Child will call useRoute() itself
}
```
