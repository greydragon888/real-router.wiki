# router.getLifecycleFunctions

## 1. Overview

- **What it does**: Returns compiled activation functions for lifecycle guards (`canDeactivate` and `canActivate`). These are ready-to-execute functions, not factories.
- **When to use**:
  - For executing guards during navigation transitions
  - For debugging and inspecting compiled handlers
- **API Status**: `@internal` — used by transition system, not part of public API

## 2. Signature

```typescript
router.getLifecycleFunctions(): [
  Record<string, ActivationFn>,
  Record<string, ActivationFn>,
]
```

### Types

```typescript
type ActivationFn = (
  toState: State,
  fromState: State | undefined,
  done: DoneFn,
) => boolean | Promise<boolean> | void;

type DoneFn = (err?: Error | boolean | null) => void;
```

### Usage Examples

```typescript
// Get compiled functions
const [deactivateFns, activateFns] = router.getLifecycleFunctions();

// Inspect registered guards
console.log("Routes with canDeactivate:", Object.keys(deactivateFns));
console.log("Routes with canActivate:", Object.keys(activateFns));

// Check if guard exists for route
if (activateFns["admin"]) {
  console.log("Admin route is protected");
}
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `[Record<string, ActivationFn>, Record<string, ActivationFn>]` — tuple of two objects
- **First element** (`[0]`): Compiled functions for `canDeactivate` handlers
- **Second element** (`[1]`): Compiled functions for `canActivate` handlers
- **Keys**: Route names (e.g., `"users"`, `"admin.dashboard"`)
- **Values**: Ready-to-execute `ActivationFn` functions

### Difference from getLifecycleFactories

| Method                    | Returns               | Purpose                            |
| ------------------------- | --------------------- | ---------------------------------- |
| `getLifecycleFactories()` | Factory functions     | Router cloning                     |
| `getLifecycleFunctions()` | Compiled ActivationFn | Guard execution during transitions |

### Characteristics

- Returned functions are already compiled (factory already called with `router` and `getDependency`)
- If no guards registered — returns empty objects `[{}, {}]`
- Boolean values (shorthand) are converted to functions returning that value

## 5. Side Effects

Method has no side effects — it's a pure function.

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method                    | When to use                           |
| ------------------------- | ------------------------------------- |
| `canActivate()`           | Register guard for route activation   |
| `canDeactivate()`         | Register guard for route deactivation |
| `getLifecycleFactories()` | Get factory functions (for cloning)   |
| `clearCanActivate()`      | Remove canActivate guard              |
| `clearCanDeactivate()`    | Remove canDeactivate guard            |

## 8. Behavior

### Main Scenarios

- **Return compiled functions**: After registering handlers via `canDeactivate()` / `canActivate()`, method returns ready functions
- **Boolean shorthand**: When registering `router.canActivate('admin', false)`, returns a function that will return `false`
- **Empty router**: If no handlers registered, returns empty objects

### Test Examples

```typescript
// Register handlers (boolean shorthand)
router.canDeactivate("orders.view", true);
router.canActivate("admin", false);

// Get compiled functions
const [deactivateFns, activateFns] = router.getLifecycleFunctions();

// Verify — functions returned (not boolean!)
expect(typeof deactivateFns["orders.view"]).toBe("function");
expect(typeof activateFns.admin).toBe("function");

// Empty router
const cleanRouter = createRouter([]);
cleanRouter.start();

const [deactivate, activate] = cleanRouter.getLifecycleFunctions();
expect(deactivate).toStrictEqual({});
expect(activate).toStrictEqual({});
```

### Edge Cases

- **Empty router**: Returns empty objects `[{}, {}]`
- **Boolean → Function**: Boolean shorthand automatically converted to function
- **Nested routes**: Keys use dot-notation (`"orders.view"`)

### Guarantees

- Returned functions are ready to execute with signature `(toState, fromState, done)`
- Boolean handlers are always converted to functions
- Result corresponds to current state of registered handlers
- Method works regardless of router state (started/stopped)

---

## Migration from router5

### Version Comparison

|               | Master                   | Current                                                              |
| ------------- | ------------------------ | -------------------------------------------------------------------- |
| **Signature** | `() => [object, object]` | `() => [Record<string, ActivationFn>, Record<string, ActivationFn>]` |
| **Storage**   | Objects (`{}`)           | `Map` (internally), `Object.fromEntries()` on return                 |
| **Typing**    | None (JavaScript)        | Full TypeScript typing                                               |
| **Snapshot**  | No (live reference)      | Yes (new objects on each call)                                       |

### 1. Breaking Changes

#### 🟡 MEDIUM — Snapshot Instead of Live Reference

**Was (master):**

```typescript
// Original objects returned — changes affect router
const [deactivate, activate] = router.getLifecycleFunctions();
activate.myRoute = myGuardFn; // ⚠️ Modifies router!
```

**Now (current):**

```typescript
// Copies returned — changes do NOT affect router
const [deactivate, activate] = router.getLifecycleFunctions();
activate.myRoute = myGuardFn; // No effect on router
```

**Impact:** Code that modified `getLifecycleFunctions()` result to change router state will stop working. This is an anti-pattern that violates encapsulation.

### 2. Implementation Changes

#### New Functionality

- **Map-based storage**: Internally uses `Map` for O(1) operations
- **Snapshot semantics**: `Object.fromEntries()` creates new object on each call
- **Typing**: Full TypeScript typing with `ActivationFn`

#### Optimizations

- **Map instead of Object**: Better performance for frequent additions/removals
- **Eager compilation**: Functions compiled on registration, not on retrieval

#### Architectural Changes

- **Encapsulation**: Internal state protected from external modifications
- **Consistency**: Snapshot guarantees predictable behavior
- **Storage separation**: Separate Maps for factories and functions

### 3. Migration Guide

#### Checklist

- [ ] Ensure `getLifecycleFunctions()` result is used read-only
- [ ] If code modified result — use `canActivate()` / `canDeactivate()` directly

#### Migration Examples

**Direct modification → Use methods**

```typescript
// ❌ Old code (worked but violated encapsulation)
const [deactivate, activate] = router.getLifecycleFunctions();
activate.admin = adminGuardFn;

// ✅ New code — register through API
router.canActivate("admin", () => adminGuardFn);
```

**Reading — no changes needed**

```typescript
// ✅ Works as before
const [deactivate, activate] = router.getLifecycleFunctions();
const hasAdminGuard = "admin" in activate;
```

### 4. Summary

| Category         | Status                                    |
| ---------------- | ----------------------------------------- |
| Breaking Changes | 🟡 MEDIUM (snapshot instead of live ref)  |
| New typing       | ✅ Full TypeScript typing                 |
| Optimizations    | ✅ Map-based storage, eager compilation   |
| Bug fixes        | ✅ Protection from external modifications |

> **Maximum severity**: 🟡 MEDIUM
>
> Change only affects code that modified returned objects directly. This is an anti-pattern, and such code is rare. For most projects no migration is required. Method is `@internal`, so impact is minimal.
