# router.getState

## 1. Overview

- **What it does**: Returns the current router state. The state contains route name, parameters, path, and metadata.
- **When to use**:
  - To get information about the current route
  - To check current route parameters
  - For conditional logic based on current state
  - For integration with UI frameworks

## 2. Signature

```typescript
router.getState<P extends Params = Params, MP extends Params = Params>(): State<P, MP> | undefined
```

### Types

```typescript
type State<P extends Params = Params, MP extends Params = Params> = {
  name: string;
  params: P;
  path: string;
  meta?: StateMeta<MP>;
};

type StateMeta<MP extends Params = Params> = {
  id: number;
  params: MP;
  options?: NavigationOptions;
  redirected: boolean;
  source?: string;
};

type Params = Record<string, unknown>;
```

### Usage Examples

```typescript
// Basic usage
const state = router.getState();
if (state) {
  console.log(state.name);   // 'users.view'
  console.log(state.params); // { id: '123' }
  console.log(state.path);   // '/users/123'
}

// With typed parameters
interface UserParams {
  id: string;
  tab?: string;
}

const state = router.getState<UserParams>();
if (state) {
  console.log(state.params.id);  // Typed as string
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

| Parameter | Default  | Description                          |
| --------- | -------- | ------------------------------------ |
| `P`       | `Params` | Route parameters type                |
| `MP`      | `Params` | meta.params type (parameter sources) |

## 4. Return Value

- **Type**: `State<P, MP> | undefined`
- **`undefined`**: If router is not started or was stopped
- **`State`**: If router is started and has current state

### State Structure

| Field    | Type             | Description                        |
| -------- | ---------------- | ---------------------------------- |
| `name`   | `string`         | Route name (dot-separated)         |
| `params` | `P`              | Route parameters                   |
| `path`   | `string`         | URL path                           |
| `meta`   | `StateMeta<MP>?` | Metadata (id, options, redirected) |

### Characteristics

- Returned state is **frozen** (deeply frozen) — modification attempts will throw error in strict mode
- This is a **cached** value — repeated calls return the same object without overhead
- State is updated only through `setState()` (internal method)

## 5. Side Effects

The method has no side effects — it's a pure getter function.

## 6. Possible Errors

The method does not throw errors.

## 7. Related Methods

| Method               | When to use                     |
| -------------------- | ------------------------------- |
| `setState()`         | Setting state (internal method) |
| `getPreviousState()` | Getting previous state          |
| `makeState()`        | Creating state object           |
| `isStarted()`        | Checking if router is started   |
| `start()`            | Starting the router             |
| `stop()`             | Stopping the router             |

## 8. Behavior

### Main Scenarios

- **Non-started router**: Returns `undefined`
- **Started router**: Returns current state
- **After stopping**: Returns `undefined`

### Test Examples

```typescript
// Returns undefined when router is not started
router.stop();
expect(router.getState()).toBe(undefined);

// Returns set state
const state = router.makeState("home", { id: 1 }, "/home");
router.setState(state);
expect(router.getState()).toStrictEqual(state);
```

### State Lifecycle

```typescript
// 1. Before start
const router = createRouter(routes);
expect(router.getState()).toBe(undefined);

// 2. After start
router.start("/home");
expect(router.getState()).toBeDefined();
expect(router.getState()?.name).toBe("home");

// 3. After navigation
router.navigate("users");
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
// Repeated calls return same object
const state1 = router.getState();
const state2 = router.getState();
expect(state1).toBe(state2); // Referential equality
```

### Edge Cases

- **Non-started router**: `undefined`
- **After `stop()`**: `undefined`
- **After `setState(undefined)`**: `undefined`
- **With generic types**: Returns typed state

### Guarantees

- Returned state is immutable (deeply frozen)
- Repeated calls return same object (caching)
- `undefined` when router is not active
- Typing through generics `P` and `MP`
- Has no side effects

---

## Migration from router5

### Version Comparison

|                         | router5 (master)      | Real Router (current)                    |
| ----------------------- | --------------------- | ---------------------------------------- |
| **Signature**           | `() => State \| null` | `<P, MP>() => State<P, MP> \| undefined` |
| **Return when absent**  | `null`                | `undefined`                              |
| **Immutability**        | No                    | Deeply frozen                            |
| **Caching**             | No (direct access)    | Cached frozen state                      |
| **TypeScript generics** | No                    | `P` and `MP` parameter types             |

### Breaking Changes

#### Return Type Change from `null` to `undefined`

**router5 (old):**

```typescript
router.getState = () => routerState; // routerState: State | null

// Check for null
const state = router.getState();
if (state === null) {
  console.log("Router not started");
}
```

**Real Router (new):**

```typescript
router.getState = (): State<P, MP> | undefined => frozenState;

// Check for undefined
const state = router.getState();
if (state === undefined) {
  console.log("Router not started");
}
```

**Impact:** Code explicitly checking `=== null` will no longer correctly detect missing state. However checks like `if (!state)` or `if (state)` will continue to work.

#### State Immutability

**router5 (old):**

```typescript
const state = router.getState();
state.params.newParam = "value"; // OK — can modify
state.name = "modified"; // OK — can modify
```

**Real Router (new):**

```typescript
const state = router.getState();
state.params.newParam = "value"; // TypeError in strict mode
state.name = "modified"; // TypeError in strict mode
```

**Impact:** Code that modifies returned state directly will get an error. This is an anti-pattern violating encapsulation. Create new object via spread or `makeState()`.

### Migration Checklist

- [ ] Replace `=== null` checks with `=== undefined` or use `!state`
- [ ] Ensure code doesn't modify returned state directly
- [ ] Use spread `{ ...state, ... }` to create modified copy

### Migration Examples

**null → undefined Check**

```typescript
// ❌ Old code
if (router.getState() === null) {
  console.log("Not started");
}

// ✅ New code — explicit check
if (router.getState() === undefined) {
  console.log("Not started");
}

// ✅ Or — universal check (works in both cases)
if (!router.getState()) {
  console.log("Not started");
}
```

**State Modification → Creating Copy**

```typescript
// ❌ Old code — direct modification
const state = router.getState();
state.params.newParam = "value";

// ✅ New code — create copy via spread
const state = router.getState();
const modified = {
  ...state,
  params: { ...state.params, newParam: "value" },
};

// ✅ Or use makeState
const modified = router.makeState(
  state.name,
  { ...state.params, newParam: "value" },
  state.path,
);
```

**TypeScript — Using Generic Types**

```typescript
// ❌ Old code — without typing
const state = router.getState();
const id = state?.params.id as string; // Type assertion

// ✅ New code — with typing
interface MyParams {
  id: string;
  filter?: string;
}
const state = router.getState<MyParams>();
const id = state?.params.id; // Typed as string
```
