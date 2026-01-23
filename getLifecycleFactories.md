# router.getLifecycleFactories

## 1. Overview

- **What it does**: Returns all registered factory functions for lifecycle guards (`canDeactivate` and `canActivate`). Creates a snapshot of current state, not a live reference.
- **When to use**:
  - For cloning router while preserving lifecycle handlers
  - For debugging and inspecting registered guards
  - For serializing router configuration
- **API Status**: `@internal` — used internally by `router.clone()`, not part of public API

## 2. Signature

```typescript
router.getLifecycleFactories(): [
  Record<string, ActivationFnFactory<Dependencies>>,
  Record<string, ActivationFnFactory<Dependencies>>,
]
```

### Types

```typescript
type ActivationFnFactory<Dependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => ActivationFn;

type ActivationFn = (
  toState: State,
  fromState: State | undefined,
  done: DoneFn,
) => boolean | Promise<boolean> | void;
```

### Usage Examples

```typescript
// Get all registered factories
const [deactivateFactories, activateFactories] = router.getLifecycleFactories();

// Inspect registered guards
console.log("canDeactivate routes:", Object.keys(deactivateFactories));
console.log("canActivate routes:", Object.keys(activateFactories));

// Clone guards to another router
const newRouter = createRouter(routes);
for (const [name, factory] of Object.entries(deactivateFactories)) {
  newRouter.canDeactivate(name, factory);
}
for (const [name, factory] of Object.entries(activateFactories)) {
  newRouter.canActivate(name, factory);
}
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `[Record<string, ActivationFnFactory>, Record<string, ActivationFnFactory>]` — tuple of two objects
- **First element** (`[0]`): Factories for `canDeactivate` handlers
- **Second element** (`[1]`): Factories for `canActivate` handlers
- **Keys**: Route names (e.g., `"users"`, `"admin.dashboard"`)
- **Values**: Original factory functions passed to `canDeactivate()` / `canActivate()`

### Characteristics

- Returns **snapshot** — changes to result do not affect router
- If no guards registered — returns empty objects `[{}, {}]`
- Boolean values (passed as shorthand) are converted to factory functions

## 5. Side Effects

Method has no side effects — it's a pure function returning a data snapshot.

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method                    | When to use                            |
| ------------------------- | -------------------------------------- |
| `canActivate()`           | Register guard for route activation    |
| `canDeactivate()`         | Register guard for route deactivation  |
| `getLifecycleFunctions()` | Get compiled functions (not factories) |
| `clearCanActivate()`      | Remove canActivate guard               |
| `clearCanDeactivate()`    | Remove canDeactivate guard             |

## 8. Behavior

### Main Scenarios

- **Return registered factories**: Method returns original factory functions passed to `canDeactivate()` and `canActivate()`
- **Result structure**: Tuple `[deactivateFactories, activateFactories]`
- **Reference preservation**: Returned factories are the same objects that were registered (comparison by `===`)

### Test Examples

```typescript
// Register factories
const canDeactivate = () => () => true;
const canActivate = () => () => true;

router.canDeactivate("users", canDeactivate);
router.canActivate("admin", canActivate);

// Get factories
const [deactivateFactories, activateFactories] = router.getLifecycleFactories();

// Verify — original functions are returned
expect(deactivateFactories.users).toBe(canDeactivate);
expect(activateFactories.admin).toBe(canActivate);
```

### Edge Cases

- **Empty router**: If no guards registered, returns empty objects
- **Boolean shorthand**: When using `router.canActivate('route', false)`, result will contain generated factory, not boolean
- **Snapshot semantics**: Modifying result does not affect router's internal state

### Guarantees

- Returned factories always correspond to registered handlers
- Result is a new object on each call (snapshot)
- Factories maintain referential equality with originals
- Method works regardless of router state (started/stopped)

---

## Migration from router5

### Version Comparison

|               | Master                   | Current                                                    |
| ------------- | ------------------------ | ---------------------------------------------------------- |
| **Signature** | `() => [object, object]` | `() => [Record<string, Factory>, Record<string, Factory>]` |
| **Storage**   | Objects (`{}`)           | `Map` (internally), converted to `Record` on return        |
| **Typing**    | None (JavaScript)        | Full TypeScript typing                                     |
| **Snapshot**  | No (live reference)      | Yes (new objects on each call)                             |

### 1. Breaking Changes

#### 🟡 MEDIUM — Snapshot Instead of Live Reference

**Was (master):**

```typescript
router.getLifecycleFactories = () => {
  return [canDeactivateFactories, canActivateFactories];
};

// Original objects returned — changes affect router
const [deactivate, activate] = router.getLifecycleFactories();
deactivate.myRoute = myFactory; // ⚠️ Modifies router!
```

**Now (current):**

```typescript
// Copies returned — changes do NOT affect router
const [deactivate, activate] = router.getLifecycleFactories();
deactivate.myRoute = myFactory; // No effect on router
```

**Impact:** Code that modified `getLifecycleFactories()` result to change router state will stop working. This is a rare pattern that violates encapsulation.

### 2. Implementation Changes

#### New Functionality

- **Map-based storage**: Internally uses `Map` for O(1) operations
- **Snapshot semantics**: Returns new objects on each call
- **Typing**: Full TypeScript typing with generics for Dependencies

#### Optimizations

- **Map instead of Object**: Better performance for frequent additions/removals
- **Iteration via `for...of`**: More efficient Map traversal

#### Architectural Changes

- **Encapsulation**: Internal state protected from external modifications
- **Consistency**: Snapshot guarantees predictable behavior

### 3. Migration Guide

#### Checklist

- [ ] Ensure `getLifecycleFactories()` result is used read-only
- [ ] If code modified result — use `canActivate()` / `canDeactivate()` directly

#### Migration Examples

**Direct modification → Use methods**

```typescript
// ❌ Old code (worked but violated encapsulation)
const [deactivate, activate] = router.getLifecycleFactories();
activate.admin = adminFactory;

// ✅ New code
router.canActivate("admin", adminFactory);
```

**Reading — no changes needed**

```typescript
// ✅ Works as before
const [deactivate, activate] = router.getLifecycleFactories();
console.log(Object.keys(activate)); // Inspection
```

### 4. Summary

| Category         | Status                                    |
| ---------------- | ----------------------------------------- |
| Breaking Changes | 🟡 MEDIUM (snapshot instead of live ref)  |
| New typing       | ✅ Full TypeScript typing                 |
| Optimizations    | ✅ Map-based storage                      |
| Bug fixes        | ✅ Protection from external modifications |

> **Maximum severity**: 🟡 MEDIUM
>
> Change only affects code that modified returned objects directly. This is an anti-pattern, and such code is rare. For most projects no migration is required.
