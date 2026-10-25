# getNavigator

## 1. Overview

- **What it does**: Returns a frozen Navigator interface with 7 safe methods for UI components
- **When to use**:
  - For passing router functionality to UI components (React, Vue, Angular)
  - For implementing the principle of least privilege (components get only what they need)
  - For preventing accidental calls to dangerous configuration methods
  - For cleaner TypeScript autocomplete in UI code

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getNavigator } from "@real-router/core";

getNavigator(router: Router): Navigator
```

### Navigator Interface

```typescript
interface Navigator {
  navigate: {
    // descriptor form
    (target: NavigationTarget, options?: NavigationOptions): Promise<State>;
    // positional form — query channel third, options fourth
    (
      routeName: string,
      routeParams?: Params,
      routeSearch?: SearchParams,
      options?: NavigationOptions,
    ): Promise<State>;
  };
  getState: () => State | undefined;
  isActiveRoute: (
    name: string,
    params?: Params,
    search?: SearchParams,
    strictEquality?: boolean,
    ignoreQueryParams?: boolean,
  ) => boolean;
  canNavigateTo: (
    name: string,
    params?: Params,
    search?: SearchParams,
  ) => boolean;
  subscribe: (listener: SubscribeFn) => Unsubscribe;
  subscribeLeave: (listener: LeaveFn) => Unsubscribe;
  isLeaveApproved: () => boolean;
}
```

The three route-taking methods carry the **path** channel in slot 2 and the
**query** channel in slot 3 — the same split the router itself uses. For
`navigate`, options move to slot 4; passing them third puts them in the query
string instead:

```typescript
nav.navigate("list", { cat: "a" }, { page: "2" }); // → /list/a?page=2
nav.navigate({ name: "list", params: { cat: "b" }, search: { page: "3" } }); // → /list/b?page=3
```

### Navigator Methods

| Method                      | Returns       | Description                                     |
| --------------------------- | ------------- | ----------------------------------------------- |
| `navigate`                  | `Promise`     | Programmatic navigation to routes               |
| `getState`                  | `State`       | Get current route state                         |
| `isActiveRoute`             | `boolean`     | Check if route is currently active              |
| `canNavigateTo`             | `boolean`     | Check if navigation would be allowed (RBAC)     |
| `subscribe`                 | `Unsubscribe` | Subscribe to successful route transitions       |
| `subscribeLeave(listener)`  | `Unsubscribe` | Subscribe to confirmed route departures         |
| `isLeaveApproved()`         | `boolean`     | True when deactivation guards have passed       |

### Usage Examples

```typescript
import { getNavigator } from "@real-router/core";

// Get Navigator instance
const navigator = getNavigator(router);

// Pass to React component
<NavigatorContext.Provider value={navigator}>
  {children}
</NavigatorContext.Provider>

// In component
const nav = useNavigator(); // Navigator type, not full Router

nav.navigate('users.profile', { id: 123 }); // Works
nav.isActiveRoute('users');                  // Works
nav.canNavigateTo('admin');                  // Works (RBAC check)
// @ts-expect-error — a Navigator carries no configuration methods
nav.setDependency('api', api);               // TypeScript Error!

// Destructure methods
const { navigate, canNavigateTo } = getNavigator(router);

if (canNavigateTo('admin')) {
  navigate('admin');
}

// Cached — same router always returns the same instance
const nav1 = getNavigator(router);
const nav2 = getNavigator(router);
console.log(nav1 === nav2); // true
```

```typescript
// Subscribe to confirmed route departures
const navigator = getNavigator(router);
const unsub = navigator.subscribeLeave(({ route, nextRoute }) => {
  console.log(`Leaving ${route.name} → ${nextRoute.name}`);
});
```

## 3. Parameters

### `router` (required)

- **Type**: `Router`
- **Purpose**: Router instance to extract navigator methods from

## 4. Return Value

- **Type**: `Navigator`
- **Properties**: Frozen object with 7 methods (see table above)
- **Frozen**: `Object.isFrozen(navigator) === true`
- **Cached**: Same router always returns the same Navigator instance

## 5. Side Effects

- **Caching**: First call creates and freezes a Navigator for the given router. Subsequent calls return the same instance.
- **No state change**: Does not modify router state

## 6. Possible Errors

This function does **not** throw errors.

## 7. Related Methods

All 7 Navigator methods are documented separately:

| Method                          | Documentation                                   |
| ------------------------------- | ----------------------------------------------- |
| `navigator.navigate()`          | See [navigate](./navigate.md)                   |
| `navigator.getState()`          | See [getState](./getState.md)                   |
| `navigator.isActiveRoute()`     | See [isActiveRoute](./isActiveRoute.md)         |
| `navigator.canNavigateTo()`     | See [canNavigateTo](./canNavigateTo.md)         |
| `navigator.subscribe()`         | See [subscribe](./subscribe.md)                 |
| `navigator.subscribeLeave()`    | See [subscribeLeave](./subscribeLeave.md)       |
| `navigator.isLeaveApproved()`   | See [isLeaveApproved](./isLeaveApproved.md)     |

## 8. Behavior

### Main Scenarios

- **First call**: Creates a new Navigator object and freezes it
- **Subsequent calls**: Returns the same cached instance (same reference)
- **Frozen object**: Cannot be modified (`Object.freeze()`)
- **Method binding**: All methods are bound to the router instance (can be destructured safely)
- **Works with cloned routers**: `getNavigator(cloneRouter(router))` creates a separate cached instance for the clone

### Test Examples

```typescript
import { getNavigator } from "@real-router/core";

// Get Navigator
const nav = getNavigator(router);

// Navigator has 7 methods
expect(typeof nav.navigate).toBe("function");
expect(typeof nav.getState).toBe("function");
expect(typeof nav.isActiveRoute).toBe("function");
expect(typeof nav.canNavigateTo).toBe("function");
expect(typeof nav.subscribe).toBe("function");
expect(typeof nav.subscribeLeave).toBe("function");
expect(typeof nav.isLeaveApproved).toBe("function");

// Navigator is frozen
expect(Object.isFrozen(nav)).toBe(true);

// Same router returns same cached instance
const nav2 = getNavigator(router);
expect(nav).toBe(nav2);

// Methods work correctly
await nav.navigate("users");
expect(nav.getState()?.name).toBe("users");
expect(nav.isActiveRoute("users")).toBe(true);
```

### Edge Cases

- **Before `start()`**: Navigator can be obtained, but `getState()` returns `undefined`
- **After `stop()`**: Navigator methods still work (router can be restarted)
- **Cloned router**: Each call creates a new Navigator bound to the given router

## Design Rationale

### Why Standalone Function?

Extracting `getNavigator` from the Router class provides:

- **Tree-shaking**: Applications that don't use Navigator don't pay for it in bundle size
- **Caching**: One frozen Navigator per router instance, automatically cleaned up when the router is garbage-collected
- **Testability**: Easy to mock and test independently
- **Stable identity**: Same router always returns the same Navigator reference — no need for external memoization

### Why Only 7 Methods?

The Router interface has 18 methods, plus standalone API functions (`getRoutesApi`, `getDependenciesApi`, `getLifecycleApi`, `getPluginApi`, `cloneRouter`). Most are not needed (and potentially dangerous) for UI components:

```typescript
// Router interface + standalone APIs
router.start("/");                            // Why does UI need this?
router.dispose();                             // Catastrophe with one call
getDependenciesApi(router).set("key", value); // Configuration, not UI
getRoutesApi(router).add(routes);             // Never needed in UI
```

Navigator provides **only** what UI needs:

- **Navigation**: `navigate()` — trigger route changes
- **State inspection**: `getState()`, `isActiveRoute()`, `isLeaveApproved()` — read current route and departure status
- **Access control**: `canNavigateTo()` — RBAC checks for conditional rendering
- **Reactivity**: `subscribe()` — react to route changes
- **Departure hooks**: `subscribeLeave()` — react to confirmed route departures

### Why Frozen?

```typescript
const nav = getNavigator(router);

// Frozen object prevents accidental mutations
// @ts-expect-error — the replacement is not a navigate signature
nav.navigate = () => {}; // TypeError in strict mode
// @ts-expect-error — a Navigator declares no customMethod
nav.customMethod = () => {}; // TypeError in strict mode
```

### React Usage

`getNavigator` returns the same cached instance for the same router, so no `useMemo` wrapper is needed:

```typescript
// Safe — returns cached instance, no extra allocation
const navigator = getNavigator(router);

// RouterProvider passes this to NavigatorContext automatically
```

## Use Cases

### React Context

```typescript
import { getNavigator } from "@real-router/core";
import type { Navigator } from "@real-router/core";
import { createContext, useContext } from "react";

// RouterProvider handles this automatically, but for custom setups:
const NavigatorContext = createContext<Navigator | null>(null);

function App() {
  const navigator = getNavigator(router); // cached — no useMemo needed

  return (
    <NavigatorContext.Provider value={navigator}>
      <Routes />
    </NavigatorContext.Provider>
  );
}

// Hook
function useNavigator() {
  const nav = useContext(NavigatorContext);
  if (!nav) throw new Error("Navigator not found");
  return nav;
}

// Component
function UserProfile() {
  const nav = useNavigator();

  return (
    <button onClick={() => nav.navigate("users.edit", { id: 123 })}>
      Edit Profile
    </button>
  );
}
```

### Vue Composition API

```typescript
import { getNavigator } from "@real-router/core";
import type { Navigator } from "@real-router/core";

// Provide Navigator
const app = createApp(App);
app.provide("navigator", getNavigator(router));

// Inject in component
export default {
  setup() {
    const nav = inject<Navigator>("navigator");

    const goToProfile = () => {
      nav?.navigate("users.profile", { id: 123 });
    };

    return { goToProfile };
  },
};
```

### Angular Service

```typescript
import { getNavigator } from "@real-router/core";
// Import the type: without it, `Navigator` is the DOM's window.navigator type
import type { Navigator } from "@real-router/core";

@Injectable({ providedIn: "root" })
export class NavigatorService {
  private navigator: Navigator;

  constructor() {
    this.navigator = getNavigator(router);
  }

  // Both channels forwarded (RFC-4 M2): path params in slot 2, query in slot 3.
  // Collapsing them into one bag is what the channel guard rejects.
  navigate(name: string, params?: Params, search?: SearchParams) {
    return this.navigator.navigate(name, params, search);
  }

  canNavigateTo(name: string, params?: Params, search?: SearchParams) {
    return this.navigator.canNavigateTo(name, params, search);
  }
}
```

### RBAC Menu Filtering

```typescript
import { getNavigator } from "@real-router/core";

function Navigation() {
  const nav = getNavigator(router);

  const menuItems = [
    { route: "home", label: "Home" },
    { route: "admin", label: "Admin Panel" },
    { route: "users", label: "Users" },
  ].filter(item => nav.canNavigateTo(item.route));

  return (
    <nav>
      {menuItems.map(item => (
        <button key={item.route} onClick={() => nav.navigate(item.route)}>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
```

## What's NOT Included

The following Router methods and standalone APIs are **intentionally excluded** from Navigator:

| Method / API                 | Reason                                              |
| ---------------------------- | --------------------------------------------------- |
| `navigateToDefault`          | Rare use case. Use `navigate('home')` explicitly.   |
| `getPreviousState`           | Rare use case. Track in `subscribe()` if needed.    |
| `buildPath`                  | Rare use case. Use `navigate()` for navigation.     |
| `isActive`                   | UI renders after router start, check not needed     |
| `start` / `stop` / `dispose` | Lifecycle management, not UI concern                |
| `usePlugin`                  | Plugin registration, not UI concern                 |
| `getRoutesApi(router)`       | Route CRUD, never needed in UI                      |
| `getDependenciesApi(router)` | Dependency management, not UI concern               |
| `getLifecycleApi(router)`    | Guard management, not UI concern                    |
| `getPluginApi(router)`       | Plugin API (addEventListener, etc.), not UI concern |

## Benefits

1. **Safety** — UI cannot break router configuration
2. **Simplicity** — 7 methods instead of 15+ (Router) plus standalone APIs
3. **Clarity** — Immediately clear what UI can do
4. **Better TypeScript DX** — Clean autocomplete
5. **Easier testing** — Simple interface to mock
6. **Principle of least privilege** — Components only get what they need
7. **RBAC support** — `canNavigateTo()` enables permission-based UI rendering
8. **Tree-shakeable** — Standalone function, not bundled if unused
## Notes

- Navigator is **frozen** — cannot be modified
- Navigator is **cached** — one instance per router, stable identity across calls
- Navigator methods are **bound** — can be destructured safely
- Navigator is **UI-safe** — no dangerous configuration methods
- Navigator is **framework-agnostic** — works with React, Vue, Angular, vanilla JS
- `subscribeLeave()` fires during the `LEAVE_APPROVED` FSM phase, after deactivation guards pass
- `isLeaveApproved()` returns `true` only while the router is in the `LEAVE_APPROVED` phase

## See Also

- [canNavigateTo](./canNavigateTo.md) — RBAC use case documentation
- [navigate](./navigate.md) — Navigation method documentation
- [subscribe](./subscribe.md) — Subscription method documentation
