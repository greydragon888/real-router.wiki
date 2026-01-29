# router.useMiddleware

## 1. Overview

- **What it does**: Registers one or more middleware factory functions in the router. Middleware are executed sequentially during each navigation transition.
- **When to use**:
  - For adding authorization/authentication logic
  - For logging navigation transitions
  - For modifying state during transitions
  - For redirects based on conditions

## 2. Signature

```typescript
router.useMiddleware(
  ...middlewareFactories: MiddlewareFactory<Dependencies>[]
): Unsubscribe
```

### Types

```typescript
type MiddlewareFactory<Dependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => Middleware;

type Middleware = (
  toState: State,
  fromState: State | undefined,
  done: DoneFn,
) => boolean | Promise<boolean> | State | Promise<State> | void;

type DoneFn = (err?: Error | boolean | null, state?: State) => void;

type Unsubscribe = () => void;
```

### Usage Examples

```typescript
// Simple middleware registration
const unsubscribe = router.useMiddleware(authMiddlewareFactory);

// Register multiple middleware
const unsubscribe = router.useMiddleware(
  authMiddlewareFactory,
  loggingMiddlewareFactory,
  analyticsMiddlewareFactory,
);

// Using with dependencies
const authMiddleware: MiddlewareFactory<MyDeps> = (router, getDep) => {
  const auth = getDep("authService");

  return (toState, fromState, done) => {
    if (requiresAuth(toState) && !auth.isLoggedIn()) {
      done(new Error("Not authenticated"));
    } else {
      done();
    }
  };
};

router.useMiddleware(authMiddleware);

// Unsubscribe from middleware
const unsub = router.useMiddleware(myMiddleware);
// ... later
unsub(); // Middleware removed
```

## 3. Parameters

### `...middlewareFactories` (rest parameter)

- **Type**: `MiddlewareFactory<Dependencies>[]`
- **Purpose**: Factory functions that create middleware
- **Allowed values**: Functions that return `Middleware`
- **On error**:
  - `TypeError` if non-function is passed
  - `TypeError` if factory returns non-function
  - `Error` on re-registration of same factory
  - `Error` when exceeding limit (50 middleware)

### MiddlewareFactory Requirements

Factory function must:

1. Accept `(router, getDependency)` as arguments
2. Return a `Middleware` function (not Promise!)
3. Be synchronous (async factories not supported)

### Middleware Requirements

Middleware function can:

1. Return `true` / call `done()` — allow transition
2. Return `false` / call `done(false)` — block transition
3. Return `Error` / call `done(error)` — block with error
4. Return `State` / call `done(null, state)` — redirect
5. Return `Promise` for async operations

## 4. Return Value

- **Type**: `Unsubscribe` (`() => void`)
- **Purpose**: Function to remove registered middleware
- **Characteristics**:
  - Removes only middleware from THIS call
  - Safe to call multiple times
  - Outputs warning when called after `clearMiddleware()`

## 5. Side Effects

- **Factory registration**: Adds factories to Set
- **Middleware compilation**: Immediately calls factory and stores result in Map
- **Warning on overwrite**: Duplicates blocked with Error
- **Limits**:
  - 15 middleware: `console.warn`
  - 30 middleware: `console.error`
  - 50 middleware: throws `Error`

## 6. Possible Errors

| Condition                    | Error Type  | Message                                                         |
| ---------------------------- | ----------- | --------------------------------------------------------------- |
| Factory not a function       | `TypeError` | `Expected middleware factory function at index {n}, got {type}` |
| Factory returns non-function | `TypeError` | `Middleware factory must return a function, got {type}`         |
| Duplicate factory            | `Error`     | `Middleware factory already registered`                         |
| Limit exceeded (50)          | `Error`     | `Middleware limit exceeded (50)`                                |
| Factory throws error         | `Error`     | Original factory error                                          |

## 7. Related Methods

| Method              | When to use           |
| ------------------- | --------------------- |
| `clearMiddleware()` | Remove all middleware |

## 8. Behavior

### Main Scenarios

- **Registration and execution**: Middleware are called on each navigation
- **Execution order**: Middleware execute in registration order (FIFO)
- **Isolated unsubscribe**: Each `unsubscribe` removes only its middleware

### Test Examples

```typescript
// Middleware executes on navigation
const mware = { transition: transitionMiddleware };
spyOnFunctions(mware);

router.useMiddleware(() => mware.transition);
router.navigate("users");

expect(mware.transition).toHaveBeenCalled();
expect(router.getState().hitMware).toBe(true);

// Multiple middleware
const mock1 = vi.fn().mockReturnValue(true);
const mock2 = vi.fn().mockReturnValue(true);

router.useMiddleware(
  () => mock1,
  () => mock2,
);
router.navigate("users");

expect(mock1).toHaveBeenCalled();
expect(mock2).toHaveBeenCalled();
```

### Blocking Navigation

```typescript
// Middleware with error blocks transition
router.useMiddleware(() => (toState, fromState, done) => {
  done(new RouterError("ERR_CODE"));
});

router.navigate("users", (err) => {
  expect(err?.code).toBe(errorCodes.TRANSITION_ERR);
});
```

### Redirect

```typescript
// Middleware can return new state for redirect
const redirectMiddleware = () => (toState) => ({
  name: "home",
  params: {},
  path: "/home",
});

router.useMiddleware(redirectMiddleware);
router.navigate("index");

expect(router.getState()?.name).toBe("home");
```

### Async Middleware

```typescript
// Promise-returning middleware
const asyncMware: Middleware = (toState) =>
  Promise.resolve({ ...toState, asyncFlag: true });

router.useMiddleware(() => asyncMware);

await new Promise((resolve) => router.navigate("users", resolve));

expect(router.getState().asyncFlag).toBe(true);
```

### Atomicity

```typescript
// On batch error — no middleware registered
const valid = () => transitionMiddleware;
const failing = () => {
  throw new Error("Init failed");
};

expect(() => {
  router.useMiddleware(valid, failing);
}).toThrowError("Init failed");

// No middleware registered — atomic rollback occurred
```

### Duplicate Protection

```typescript
// Re-registration of same factory is forbidden
const factory = () => transitionMiddleware;

router.useMiddleware(factory);

expect(() => {
  router.useMiddleware(factory);
}).toThrowError("Middleware factory already registered");

// Original middleware remains registered
```

### Unsubscribe Isolation

```typescript
// Each unsubscribe removes only its middleware
const spy1 = vi.fn();
const spy2 = vi.fn();
const spy3 = vi.fn();

const f1 = () => (toState, fromState, done) => { spy1(); done(); };
const f2 = () => (toState, fromState, done) => { spy2(); done(); };
const f3 = () => (toState, fromState, done) => { spy3(); done(); };

const unsub1 = router.useMiddleware(f1);
const unsub2 = router.useMiddleware(f2, f3);

unsub1(); // Remove f1

router.start("/home", () => {
  router.navigate("users");
  expect(spy1).not.toHaveBeenCalled(); // f1 was removed
  expect(spy2).toHaveBeenCalled(); // f2 still active
  expect(spy3).toHaveBeenCalled(); // f3 still active
});
```

### Limits

```typescript
// Hard limit of 50 middleware
const factories = Array.from({ length: 49 }, () => () => middleware);
factories.forEach((f) => router.useMiddleware(f));

// 50th middleware — error
expect(() => {
  router.useMiddleware(() => middleware);
}).toThrowError("Middleware limit exceeded");
```

### Edge Cases

- **Empty call**: `useMiddleware()` without arguments returns noop unsubscribe
- **Async factory**: Async factory (`async () => ...`) throws TypeError
- **Generator factory**: Generator factory throws TypeError
- **Class constructor**: Class without `new` throws TypeError
- **Proxy/bound functions**: Work correctly
- **Reentrant registration**: Factory can call `useMiddleware` inside itself

### Guarantees

- All factories validated BEFORE registration (atomicity)
- Middleware execute in registration order
- Each unsubscribe is isolated
- Limits protect from memory leaks
- Duplicates prevented
- On factory error — full rollback

---

## Migration from router5

### Version Comparison

|                           | Master                           | Current                                                    |
| ------------------------- | -------------------------------- | ---------------------------------------------------------- |
| **Signature**             | `(...middlewares) => () => void` | `(...factories: MiddlewareFactory<Deps>[]) => Unsubscribe` |
| **Storage**               | Arrays (`[]`)                    | `Set` + `Map`                                              |
| **Factory validation**    | None                             | Full validation (type, return)                             |
| **Middleware validation** | None                             | Checks factory return value                                |
| **Duplicate protection**  | No                               | ✅ Error on re-registration                                |
| **Limits**                | No                               | 15 warn / 30 error / 50 throw                              |
| **Atomicity**             | No (partial registration)        | ✅ Full rollback on error                                  |
| **Unsubscribe isolation** | Yes                              | Yes                                                        |

### 1. Breaking Changes

#### MEDIUM — Factory Validation

**Was (master):**

```typescript
router.useMiddleware = (...middlewares) => {
  const removePluginFns = middlewares.map((middleware) => {
    const middlewareFunction = router.executeFactory(middleware);
    // ... registration
  });
  return () => removePluginFns.forEach((fn) => fn());
};

// Any values accepted without checking
router.useMiddleware(null); // Silently failed later
router.useMiddleware("string"); // undefined behavior
router.useMiddleware(123); // undefined behavior
```

**Now (current):**

```typescript
// Strict validation
router.useMiddleware(null); // TypeError: Expected middleware factory function
router.useMiddleware("string"); // TypeError: Expected middleware factory function
router.useMiddleware(123); // TypeError: Expected middleware factory function
```

**Impact:** Code with invalid factories gets clear error immediately, not undefined behavior later.

#### MEDIUM — Duplicate Protection

**Was (master):**

```typescript
const factory = () => middleware;
router.useMiddleware(factory);
router.useMiddleware(factory); // OK — registered twice!
```

**Now (current):**

```typescript
const factory = () => middleware;
router.useMiddleware(factory);
router.useMiddleware(factory); // Error: Middleware factory already registered
```

**Impact:** Code registering same factory multiple times gets error. This prevents bugs and memory leaks.

#### LOW — Middleware Count Limits

**Was (master):**

```typescript
// No limits — potential memory leak
for (let i = 0; i < 1000; i++) {
  router.useMiddleware(() => middleware); // OK
}
```

**Now (current):**

```typescript
// Limits protect from memory leaks
for (let i = 0; i < 50; i++) {
  router.useMiddleware(() => middleware); // Error on 50th
}
// Error: Middleware limit exceeded (50)
```

**Impact:** Architectural protection. If needed — consolidate middleware.

### 2. Implementation Changes

#### New Functionality

- **Set-based storage**: O(1) operations, automatic deduplication
- **Map for factory→middleware**: Direct link between factory and result
- **Full validation**: Type checks for factories and returned middleware
- **Atomicity**: On error — full rollback, nothing registered
- **Limits**: Graduated warnings (15/30/50)
- **TypeScript generics**: `Dependencies` type parameter

#### Optimizations

- **Set instead of Array**: O(1) existence check, O(1) deletion
- **Early validation**: Limit checks BEFORE factory initialization
- **Batch validation**: All factories validated before registration

#### Fixed Bugs

- **Partial registration**: In master, error mid-batch left some middleware registered
- **Silent duplicates**: In master, duplicates silently registered
- **Memory leaks**: Without limits, memory leak possible

### 3. Migration Guide

#### Checklist

- [ ] Ensure all factories are functions
- [ ] Check that factories return functions (not Promise, not objects)
- [ ] Ensure same factory isn't registered twice
- [ ] If > 50 middleware — consolidate into fewer

#### Migration Examples

**Invalid factories**

```typescript
// ❌ Old code — failed later
router.useMiddleware(null);

// ✅ New code — fix the call
router.useMiddleware(validFactory);
```

**Duplicates**

```typescript
// ❌ Old code — registered twice
router.useMiddleware(authFactory);
router.useMiddleware(authFactory);

// ✅ New code — once or via unsubscribe
const unsub = router.useMiddleware(authFactory);
// ... later, if need to re-register
unsub();
router.useMiddleware(authFactory);
```

**Many middleware**

```typescript
// ❌ Old code — hundreds of separate middleware
routes.forEach((route) => {
  router.useMiddleware(createGuardFactory(route));
});

// ✅ New code — one middleware with logic
router.useMiddleware((router) => (toState, fromState, done) => {
  const guard = guards[toState.name];
  if (guard) {
    return guard(toState, fromState, done);
  }
  done();
});
```

**Async factory**

```typescript
// ❌ Old code — undefined behavior
router.useMiddleware(async () => middleware);

// ✅ New code — sync factory, async middleware
router.useMiddleware(() => async (toState, fromState) => {
  await someAsyncCheck();
  return toState;
});
```

### 4. Summary

| Category         | Status                                     |
| ---------------- | ------------------------------------------ |
| Breaking Changes | MEDIUM (validation, duplicates)            |
| New validation   | ✅ Factory types, return values            |
| Optimizations    | ✅ Set/Map O(1), early validation          |
| Bug fixes        | ✅ Partial registration, silent duplicates |
| New limits       | ✅ 15/30/50 middleware                     |
| Atomicity        | ✅ Full rollback on error                  |

> **Maximum severity**: MEDIUM
>
> Changes affect code with invalid factories or duplicate registrations.
> For most projects with correct usage, migration is minimal.
> New validation catches existing bugs earlier. Limits protect from architectural problems.
