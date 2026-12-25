# router.getState

## 1. Overview

- **What it does**: Returns the current router state. The state contains route name, parameters, and path.
- **When to use**:
  - To get information about the current route
  - To check current route parameters
  - For conditional logic based on current state
  - For integration with UI frameworks

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.getState<P extends Params = Params>(): State<P> | undefined
```

### Types

```typescript
type State<
  P extends Params = Params,
  S extends SearchParams = SearchParams,
> = {
  name: string;
  params: P;      // path channel — the /:id slots
  search: S;      // query channel — the ?name params
  path: string;   // the URL, query string included
  transition: TransitionMeta;
  context: StateContext & Record<string, unknown>;
};

interface Params {
  [key: string]: ParamValue; // a state value — see State › Params
}
```

### Usage Examples

```typescript
// Basic usage
const state = router.getState();
if (state) {
  console.log(state.name);   // 'users.view'
  console.log(state.params); // { id: '123' }        — path channel
  console.log(state.search); // { tab: 'posts' }     — query channel
  console.log(state.path);   // '/users/123?tab=posts'
}

// With typed parameters — the generic types the PATH channel.
// A type alias, not an interface: `P extends Params` needs the index signature
// a type alias has implicitly.
type UserParams = {
  id: string;
};

const userState = router.getState<UserParams>();
if (userState) {
  console.log(userState.params.id); // Typed as string
  console.log(userState.search.tab); // Present, but typed as the default SearchParams
}

// Check state before navigation
const currentState = router.getState();
if (currentState?.name !== 'login') {
  router.navigate('login');
}

// React integration
function CurrentRoute() {
  const [state, setState] = useState(router.getState());

  useEffect(() => {
    return router.subscribe((routeState) => {
      setState(routeState.route);
    });
  }, []);

  return state ? <div>{state.name}</div> : null;
}
```

## 3. Parameters

The method takes no parameters.

### Generic Types

| Parameter | Default  | Description                                                                 |
| --------- | -------- | ----------------------------------------------------------------------------- |
| `P`       | `Params` | Type of the **path** channel. `getState` takes this one generic only, so `state.search` keeps the default `SearchParams` type |

## 4. Return Value

- **Type**: `State<P> | undefined`
- **`undefined`**: If router is not started or was stopped, or its first page has not opened — a guard refused it, for one
- **`State`**: If router is started and has current state

### State Structure

| Field        | Type                | Description                                        |
| ------------ | ------------------- | -------------------------------------------------- |
| `name`       | `string`            | Route name (dot-separated)                         |
| `params`     | `P`                 | **Path** parameters — the `/:id` slots             |
| `search`     | `SearchParams`      | **Query** parameters — a frozen `{}` when unused   |
| `path`       | `string`            | URL path, query string included                    |
| `transition` | `TransitionMeta`    | Details of the transition that produced this state |
| `context`    | `StateContext & …`  | Plugin-published per-route data — the one mutable field |

### Characteristics

- The returned object is **frozen**, and so are `params`, `search` and `transition` — a write throws a `TypeError` in strict mode. `context` is the deliberate exception, so plugins can attach data to it
- Repeated calls return the **same object** while the state stands; a navigation replaces it with a new one
- State is updated only as a result of successful navigation or `navigateToNotFound()`

## 5. Side Effects

The method has no side effects — it's a pure getter function.

## 6. Possible Errors

The method does not throw errors.

## 7. Related Methods

| Method               | When to use            |
| -------------------- | ---------------------- |
| `getPreviousState()` | Getting previous state |
| `isActive()`         | Checking router state  |
| `start()`            | Starting the router    |
| `stop()`             | Stopping the router    |

## 8. Behavior

### Main Scenarios

- **Non-started router**: Returns `undefined`
- **Started router**: Returns current state
- **After stopping**: Returns `undefined`

### Test Examples

```typescript
// Returns undefined when the router is not started
router.stop();
expect(router.getState()).toBe(undefined);

// Returns the committed state — a navigation is what puts it there;
// there is no public setter
await router.start("/home");
expect(router.getState()?.name).toBe("home");
```

### State Lifecycle

```typescript
// 1. Before start
const router = createRouter(routes);
expect(router.getState()).toBe(undefined);

// 2. After start
await router.start("/home");
expect(router.getState()).toBeDefined();
expect(router.getState()?.name).toBe("home");

// 3. After navigation
await router.navigate("users");
expect(router.getState()?.name).toBe("users");

// 4. After stop
router.stop();
expect(router.getState()).toBe(undefined);
```

### Immutability (Freezing)

```typescript
// State is frozen
const state = router.getState();
expect(Object.isFrozen(state)).toBe(true);

// Modification attempt throws error (strict mode)
expect(() => {
  state!.name = "modified";
}).toThrowError();
```

### Caching

```typescript
// Repeated calls return the same object while the state stands
const state1 = router.getState();
const state2 = router.getState();
expect(state1).toBe(state2); // Referential equality

// A navigation replaces it — the identity is per committed state, not per router
await router.navigate("users", { id: "1" });
expect(router.getState()).not.toBe(state1);
```

### Edge Cases

- **Non-started router**: `undefined`
- **After `stop()`**: `undefined`
- **With generic types**: Returns typed state

### Guarantees

- The state object and its channels are immutable; `context` stays writable for plugins
- Repeated calls return the same object until a navigation commits a new one
- `undefined` when router is not active
- Typing through the single generic `P`, which covers the path channel
- Has no side effects
