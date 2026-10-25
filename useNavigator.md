# useNavigator

## 1. Overview

- **Name**: `useNavigator`
- **Purpose**: Get navigator instance for navigation and state access without full router access
- **When to use**: When a component needs navigation capabilities (navigate, getState, isActiveRoute, canNavigateTo, subscribe, subscribeLeave, isLeaveApproved) but NOT full router access (start, stop, plugins)

## 2. Signature

```typescript
declare function useNavigator(): Navigator;
```

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
import { useNavigator } from "@real-router/react";
// or
import { useNavigator } from "@real-router/preact";
// or
import { useNavigator } from "@real-router/solid";
// or
import { useNavigator } from "@real-router/vue";
// or
import { useNavigator } from "@real-router/svelte";

// Angular
import { injectNavigator } from "@real-router/angular";
```

### Basic Example

```tsx
function MyComponent() {
  const navigator = useNavigator();

  const handleClick = () => {
    navigator.navigate("users.profile", { id: "123" });
  };

  return <button onClick={handleClick}>Go to Profile</button>;
}
```

## 3. Parameters

Hook accepts no parameters.

## 4. Return Value

- **Type**: `Navigator`
- **Description**: Navigator instance from `@real-router/core` — a subset of Router methods for navigation and state access

### Main Navigator Methods

| Method                                                                | Description                                                  |
| ---------------------------------------------------------------------- | -------------------------------------------------------------- |
| `navigate(name, params?, search?, options?)` or `navigate(target, options?)` | Navigate to a route. Two forms: positional — **`search` is the third slot, options the fourth** — or a descriptor `{ name, params?, search? }` |
| `getState()`                                                          | Get current state                                            |
| `isActiveRoute(name, params?, search?, strictEquality?, ignoreQueryParams?)` | Check if a route is active                             |
| `canNavigateTo(name, params?, search?)`                               | Check if navigation is possible — **synchronous, returns `boolean`** |
| `subscribe(listener)`                                                 | Subscribe to state changes; the listener receives `{ route, previousRoute }` |
| `subscribeLeave(listener)`                                            | Subscribe to confirmed departures                            |
| `isLeaveApproved()`                                                   | True in LEAVE_APPROVED phase                                 |

## 5. Dependencies and Context

### Required Providers

| Provider         | Required | Description                            |
| ---------------- | -------- | -------------------------------------- |
| `RouterProvider` | Yes      | Must wrap the component using the hook |

### Used Hooks

- `useContext(NavigatorContext)` — getting navigator instance from context

## 6. Re-render Behavior

- **Reference stability**: `navigator` — stable reference, doesn't change between renders
- **Update triggers**: Hook does NOT cause re-renders on navigation
- **Memoization**: Not required — return value is already stable

> **Important**: Unlike `useRoute`, the `useNavigator` hook does not subscribe to navigator state changes. A component using only `useNavigator` will not re-render on navigation.

## 7. Possible Errors

| Condition                            | Error                                                 | How to Avoid                       |
| ------------------------------------ | ----------------------------------------------------- | ---------------------------------- |
| Hook called outside `RouterProvider` | `"useNavigator must be used within a RouterProvider"` | Wrap component in `RouterProvider` |

## 8. Behavior

### Main Scenarios

- Returns the navigator instance created from the router passed to `RouterProvider`
- Throws error when provider is missing
- Navigator is a frozen object with 7 methods: `navigate`, `getState`, `isActiveRoute`, `canNavigateTo`, `subscribe`, `subscribeLeave`, `isLeaveApproved`

### Edge Cases

- Router doesn't need to be started (`start()`) for hook to work
- Navigator methods work the same as their Router counterparts

### Guarantees

- Hook returns referentially stable navigator instance
- Fail-fast behavior when provider is missing

## 9. Related Hooks

| Hook           | When to Use Instead                                                       |
| -------------- | ------------------------------------------------------------------------- |
| `useRouter`    | When you need full router access (start, stop, plugins)                   |
| `useRoute`     | When you need current route access and automatic re-renders on navigation |
| `useRouteNode` | When you need subscription only to specific route node                    |

## 10. Usage Examples

### Basic Example — Button Navigation

```tsx
import { useNavigator } from "@real-router/react";

function LogoutButton() {
  const navigator = useNavigator();

  const handleLogout = async () => {
    await api.logout();
    navigator.navigate("auth.login");
  };

  return <button onClick={handleLogout}>Logout</button>;
}
```

### Checking Route Activity

```tsx
function NavLink({ routeName, label }: { routeName: string; label: string }) {
  const navigator = useNavigator();

  const isActive = navigator.isActiveRoute(routeName);

  return (
    <a href="#" className={isActive ? "active" : ""}>
      {label}
    </a>
  );
}
```

### Conditional Navigation

```tsx
import type { FormEvent } from "react";

function FormComponent() {
  const navigator = useNavigator();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // canNavigateTo is synchronous — it answers with a boolean, not a promise
    const canNavigate = navigator.canNavigateTo("success");

    if (canNavigate) {
      await navigator.navigate("success", {}, undefined, { replace: true });
    } else {
      console.error("Cannot navigate to success route");
    }
  };

  return <form onSubmit={handleSubmit}>...</form>;
}
```

### Getting Current State

```tsx
function StateDisplay() {
  const navigator = useNavigator();

  const handleClick = () => {
    const state = navigator.getState();
    console.log("Current route:", state?.name);
    console.log("Current params:", state?.params);
  };

  return <button onClick={handleClick}>Show State</button>;
}
```

### Subscribing to State Changes

```tsx
function StateSubscriber() {
  const navigator = useNavigator();
  const [state, setState] = useState(navigator.getState());

  useEffect(() => {
    return navigator.subscribe(({ route }) => {
      setState(route);
    });
  }, [navigator]);

  return <div>Current route: {state?.name}</div>;
}
```

### Anti-patterns

```tsx
// Don't use useNavigator to get current route reactively
function Bad() {
  const navigator = useNavigator();
  const state = navigator.getState(); // Not reactive! Component won't update on navigation
  return <div>{state?.name}</div>;
}

// Use useRoute for reactive route access
function Good() {
  const { route } = useRoute();
  return <div>{route?.name}</div>;
}
```

```tsx
// Don't use useNavigator when you need full router access
function Bad() {
  const navigator = useNavigator();
  // navigator.start() — ERROR! Not available on Navigator
  // navigator.stop() — ERROR! Not available on Navigator
  // navigator.usePlugin() — ERROR! Not available on Navigator
}

// Use useRouter for full router access
function Good() {
  const router = useRouter();
  router.start("/"); // without a URL plugin, start() needs the initial path
  router.stop();
  router.usePlugin(myPlugin);
}
```

```tsx
// Don't pass navigator via props to deep components
function Bad() {
  const navigator = useNavigator();
  return <DeepChild navigator={navigator} />;
}

// Use useNavigator in child component
function Good() {
  return <DeepChild />; // DeepChild will call useNavigator() itself
}
```

---

## 11. Difference: useNavigator vs useRouter vs useRoute

| Feature                      | useNavigator    | useRouter      | useRoute               |
| ---------------------------- | --------------- | -------------- | ---------------------- |
| **Returns**                  | Navigator       | Router         | RouteContext           |
| **Re-renders on navigation** | No              | No             | Yes                    |
| **navigate()**               | ✓               | ✓              | ✓ (via navigator)      |
| **getState()**               | ✓               | ✓              | ✓ (via navigator)      |
| **isActiveRoute()**          | ✓               | ✓              | ✗                      |
| **canNavigateTo()**          | ✓               | ✓              | ✗                      |
| **subscribe()**              | ✓               | ✓              | ✗                      |
| **start()**                  | ✗               | ✓              | ✗                      |
| **stop()**                   | ✗               | ✓              | ✗                      |
| **usePlugin()**              | ✗               | ✓              | ✗                      |
| **Current route access**     | Via getState()  | Via getState() | Direct via `route`     |
| **Best for**                 | Navigation only | Full control   | Reactive route display |
