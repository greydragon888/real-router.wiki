# useRoute

## 1. Overview

- **Name**: `useRoute`
- **Purpose**: Get current route state (route, previousRoute) and navigator instance for navigation
- **When to use**: When a component needs access to the current route, parameters, or navigation. The hook narrows `route` to a non-nullable `State<P>`, so consumers don't need defensive `?.` access — see Section 8.

## 2. Signature

```typescript
function useRoute<P extends Params = Params>(): {
  navigator: Navigator;
  route: State<P>;
  previousRoute?: State | undefined;
};
```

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
| `P`     | `Params` | Shape of `route.params` — propagates into the return type                               |

Runtime is unchanged — the generic is erased at compile time and the cast happens once inside the hook body instead of at every call site.

```tsx
type SearchParams = { q: string; sort: string; dir: string } & Params;

const { route } = useRoute<SearchParams>();

route.params.q;    // typed as string — no cast or `?.` needed
route.params.sort; // typed as string
```

Supported across every adapter:

| Adapter | Call                                                                                  |
| ------- | ------------------------------------------------------------------------------------- |
| React   | `const { route } = useRoute<SearchParams>();` → `route.params.q`                      |
| Preact  | `const { route } = useRoute<SearchParams>();` → `route.params.q`                      |
| Solid   | `const state = useRoute<SearchParams>();` → `state().route.params.q`                  |
| Vue     | `const { route } = useRoute<SearchParams>();` → `route.value.params.q`                |
| Svelte  | `const { route } = useRoute<SearchParams>();` → `route.current.params.q`              |
| Angular | `const r = injectRoute<SearchParams>();` → `r.routeState().route.params.q`            |

## 4. Return Value

- **Type**: object with `{ navigator, route, previousRoute }` — see per-adapter signatures above.
- **Description**: Object with the navigator, the current route (guaranteed defined), and the previous route (still optional — `undefined` on first render).

### Return Value Structure

| Field           | Type                    | Description                                                              |
| --------------- | ----------------------- | ------------------------------------------------------------------------ |
| `navigator`     | `Navigator`             | Navigator instance for navigation and state access                       |
| `route`         | `State<P>`              | Current route state (name, params, path, transition, context)             |
| `previousRoute` | `State \| undefined`    | Previous route state — `undefined` on first render after `router.start()` |

### `route` Structure

```typescript
interface State {
  name: string; // Route name (e.g.: "users.profile")
  params: Params; // Route parameters
  path: string; // URL path
  transition: TransitionMeta; // from / redirected / segments
  context: RouteContext; // plugin-published per-route data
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
| Router not started yet               | `"useRoute called with no active route. Did you forget to await router.start() before rendering, or is the router stopped/disposed?"` | `await router.start()` **before** mounting the React/Preact/Solid/Vue/Svelte/Angular tree that contains `useRoute`. |

## 8. Behavior

### Main Scenarios

- Returns navigator instance via `result.current.navigator`
- Returns the current route via `result.current.route` (always defined when the hook returns)
- Automatically updates on navigation (`navigator.navigate()`)

### Edge Cases

- **Pre-start mount**: throws clearly instead of returning `undefined` route. Mount the provider only after `await router.start()` resolves.
- **Stop/dispose during live UI**: subsequent renders throw on `useRoute()`. Apps that stop the router should also unmount the provider.
- **Initial render**: `previousRoute` is `undefined` on the very first nav.

### Why throw instead of returning `undefined`?

`route === undefined` for `useRoute()` is a **lifecycle error**, not a data state — it can only happen pre-start, stopped, or disposed. Returning `undefined` forced every consumer to write defensive `route?.x` and `if (!route) return null` checks for an unreachable case (production code awaits `router.start()` before rendering). Throwing surfaces the misuse at the call site with a clear message instead of letting `undefined` propagate silently.

`useRouteNode(name)` is the opposite case: `route === undefined` there means "this node is not currently active" — a legitimate business state. That hook stays nullable.

| Hook                 | `route === undefined` means                            | Throws? |
| -------------------- | ------------------------------------------------------- | ------- |
| `useRoute()`         | Lifecycle: router not started / stopped / disposed      | ✅      |
| `useRouteNode(name)` | Business: the specific node is currently inactive       | ❌      |

### Guarantees

- Hook throws if no provider (fail-fast).
- Hook throws if router has no active state (fail-fast — issue #535).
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

### Typed `route.params` Without Casts

```tsx
import type { Params } from "@real-router/core";

type SearchParams = { q: string; sort: string } & Params;

function SearchPage() {
  const { route } = useRoute<SearchParams>();

  const q = route.params.q;       // string — no `as` cast, no `?.`
  const sort = route.params.sort; // string

  return <Results query={q} sort={sort} />;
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

---

## 11. Migration from router5

> Comparison of `@real-router/react/useRoute` with `react-router5/useRoute` from router5.

### Version Comparison

|                                 | router5 (react-router5)              | Real Router (@real-router/react)   |
| ------------------------------- | ------------------------------------ | ---------------------------------- |
| **Export**                      | `export default function useRoute()` | `export const useRoute`            |
| **Signature**                   | `useRoute(): RouteContext`           | `useRoute(): RouteContext`         |
| **Return type `route`**         | `State`                              | `State` (non-nullable, throws if undefined) |
| **Return type `previousRoute`** | `State \| null`                      | `State \| undefined`               |
| **Return field `router`**       | `{ router: Router, ... }`            | Replaced by `navigator: Navigator` |

### 1. Breaking Changes

| Severity | What Changed          | Was                                | Now                                                          | Impact                                         |
| -------- | --------------------- | ---------------------------------- | ------------------------------------------------------------ | ---------------------------------------------- |
| CRITICAL | Export type           | `export default`                   | `export const` (named)                                       | All imports will break                         |
| HIGH     | Context validation    | Returns `undefined` if no provider | Throws `Error`                                               | Code without provider will crash               |
| MEDIUM   | `route` type          | `State` (always defined)           | `State` (defined-or-throw — issue #535)                      | TypeScript no longer requires `undefined` checks |
| MEDIUM   | `previousRoute` type  | `State \| null`                    | `State \| undefined`                                         | Need to replace `null` checks with `undefined` |
| HIGH     | Return field `router` | `router: Router` in return value   | `navigator: Navigator`                                       | Update destructuring and method calls          |

#### Examples

```tsx
// Code that will break (import)
import useRoute from "react-router5";

// Code after migration
import { useRoute } from "@real-router/react";
```

```tsx
// router5 — route was always defined
const { route } = useRoute();
console.log(route.name);

// Real Router — route is also always defined (issue #535).
// Mount the provider only after `await router.start()` resolves;
// before that, the hook throws with a clear message.
const { route } = useRoute();
console.log(route.name);
```

```tsx
// Code that will break (previousRoute)
if (previousRoute !== null) {
  /* ... */
}

// Code after migration
if (previousRoute !== undefined) {
  /* ... */
}
// or simply
if (previousRoute) {
  /* ... */
}
```

### 2. Implementation Changes

#### New Behavior

- **Fail-fast missing provider**: Hook throws clear error `"useRoute must be used within a RouterProvider"` if called outside a provider.
- **Fail-fast unstarted router** (issue #535): Hook throws `"useRoute called with no active route. Did you forget to await router.start() before rendering, or is the router stopped/disposed?"`. Replaces silent `undefined` propagation.

#### Type Changes

- **Nullable → Optional**: Transition from `null` to `undefined` for missing values follows idiomatic TypeScript.
- **`route` non-nullable**: Issue #535 narrows the return so consumers stop writing dead defensive code.

### 3. Dependency Changes

| Dependency     | Was             | Now                  |
| -------------- | --------------- | -------------------- |
| Router package | `router5`       | `@real-router/core`  |
| React bindings | `react-router5` | `@real-router/react` |

### 4. Migration Guide

#### Checklist

- [ ] Replace `import useRoute from 'react-router5'` with `import { useRoute } from '@real-router/react'`
- [ ] Drop `route?.` / `if (!route)` defensive code (route is now guaranteed defined)
- [ ] Replace `!== null` checks with `!== undefined` for `previousRoute`
- [ ] Ensure component is wrapped in `RouterProvider` (otherwise will throw)
- [ ] Ensure provider mounts only after `await router.start()` (otherwise will throw)

#### Step-by-Step Migration

1. **Update imports**: Replace default import with named import
2. **Drop defensive checks**: `route?.x` → `route.x`; remove `if (!route) return null`
3. **Update null checks**: Replace `null` checks with `undefined` or truthiness checks for `previousRoute`
4. **Check providers**: Ensure all components with `useRoute` are inside `RouterProvider` and that the router has been started

### 5. Summary

| Category           | Status                                    |
| ------------------ | ----------------------------------------- |
| Breaking Changes   | CRITICAL (export) + MEDIUM (route narrow) |
| New parameters     | None                                      |
| Removed parameters | None                                      |
| Behavior changes   | Fail-fast validation (provider + start)   |
| Optimizations      | Dropped per-call optional-chaining noise  |

> **Maximum severity**: CRITICAL — all import changes required
