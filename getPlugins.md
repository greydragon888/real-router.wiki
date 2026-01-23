# router.getPlugins

## 1. Overview

- **What it does**: Returns an array of registered plugin factory functions in registration order. These are the original factory functions, not the plugin objects they create.
- **When to use**:
  - For cloning router while preserving plugins
  - For debugging and inspecting registered plugins
  - For checking presence of specific plugin
- **API Status**: `@internal` / `@deprecated` — used internally by `router.clone()`, behavioral testing recommended over internal state inspection

## 2. Signature

```typescript
router.getPlugins(): PluginFactory<Dependencies>[]
```

### Types

```typescript
type PluginFactory<Dependencies> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => Plugin;

type Plugin = {
  onStart?: () => void;
  onStop?: () => void;
  onTransitionStart?: (toState: State, fromState: State | undefined) => void;
  onTransitionSuccess?: (toState: State, fromState: State | undefined) => void;
  onTransitionError?: (
    toState: State,
    fromState: State | undefined,
    err: Error,
  ) => void;
  onTransitionCancel?: (toState: State, fromState: State | undefined) => void;
  teardown?: () => void;
};
```

### Usage Examples

```typescript
// Get registered plugins
const plugins = router.getPlugins();

// Inspect plugin count
console.log("Registered plugins:", plugins.length);

// Check for specific plugin
const myPlugin = () => ({ onStart: () => console.log("started") });
router.usePlugin(myPlugin);

if (router.getPlugins().includes(myPlugin)) {
  console.log("myPlugin is registered");
}

// Clone plugins to another router
const newRouter = createRouter(routes);
for (const plugin of router.getPlugins()) {
  newRouter.usePlugin(plugin);
}
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `PluginFactory<Dependencies>[]` — array of factory functions
- **Element order**: Corresponds to registration order (FIFO)
- **Empty array**: If no plugins registered, returns `[]`
- **Referential equality**: Returned factories are the same objects that were registered (comparison by `===`)

### Characteristics

- Returns a **copy** of the array — changes don't affect router
- Element order guaranteed by ES2015 (Set preserves insertion order)
- Factories retain referential equality with originals

## 5. Side Effects

Method has no side effects — it's a pure function returning a data snapshot.

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method        | When to use      |
| ------------- | ---------------- |
| `usePlugin()` | Register plugins |

## 8. Behavior

### Main Scenarios

- **Empty router**: Returns empty array `[]`
- **After registration**: Contains registered factories
- **After unsubscribe**: Factory removed from array

### Test Examples

```typescript
// Empty router
expect(router.getPlugins()).toStrictEqual([]);

// After registration
router.usePlugin(myPlugin);
expect(router.getPlugins()).toContain(myPlugin);

// After unsubscribe
const unsubscribe = router.usePlugin(myPlugin);
unsubscribe();
expect(router.getPlugins()).not.toContain(myPlugin);
```

### Edge Cases

- **Empty router**: Returns empty array `[]`
- **After unsubscribe**: Plugin removed from list
- **Order**: Factories returned in registration order
- **Referential equality**: Can check presence by reference

### Connection with usePlugin

```typescript
// Factory registered when calling usePlugin
const factory = () => ({ onStart: vi.fn() });
const unsub = router.usePlugin(factory);

// Factory available immediately after registration
expect(router.getPlugins()).toContain(factory);
expect(router.getPlugins()).toHaveLength(1);

// After unsubscribe, factory is removed
unsub();
expect(router.getPlugins()).not.toContain(factory);
expect(router.getPlugins()).toHaveLength(0);
```

### Isolated Unsubscribe

```typescript
// Each unsubscribe removes only its plugins
const factory1 = () => ({ onStart: vi.fn() });
const factory2 = () => ({ onStart: vi.fn() });
const factory3 = () => ({ onStart: vi.fn() });

const unsub1 = router.usePlugin(factory1);
const unsub2 = router.usePlugin(factory2, factory3);

expect(router.getPlugins()).toHaveLength(3);

unsub1();
expect(router.getPlugins()).toHaveLength(2);
expect(router.getPlugins()).not.toContain(factory1);
expect(router.getPlugins()).toContain(factory2);
expect(router.getPlugins()).toContain(factory3);

unsub2();
expect(router.getPlugins()).toHaveLength(0);
```

### Guarantees

- Returned factories correspond to registered ones
- Result is a copy of internal state (snapshot)
- Factories retain referential equality with originals
- Method works regardless of router state (started/stopped)
- Order corresponds to registration order

---

## Migration from router5

### Version Comparison

|               | Master                  | Current                               |
| ------------- | ----------------------- | ------------------------------------- |
| **Signature** | `() => PluginFactory[]` | `() => PluginFactory<Dependencies>[]` |
| **Storage**   | Array (`[]`)            | `Set` (internally), spread on return  |
| **Typing**    | Partial                 | Full TypeScript typing with generics  |
| **Snapshot**  | No (live reference)     | Yes (new array on each call)          |

### 1. Breaking Changes

#### MEDIUM — Snapshot Instead of Live Reference

**Was (master):**

```typescript
// Original array returned — changes affect router
const plugins = router.getPlugins();
plugins.push(myPlugin); // Modifies router!
plugins.length = 0; // Clears router's plugins!
plugins.splice(0, 1); // Removes first plugin!
```

**Now (current):**

```typescript
// Copy returned — changes DON'T affect router
const plugins = router.getPlugins();
plugins.push(myPlugin); // No effect on router
plugins.length = 0; // No effect on router
plugins.splice(0, 1); // No effect on router
```

**Impact:** Code that modified `getPlugins()` result to change router state will stop working. This is an anti-pattern violating encapsulation.

### 2. Implementation Changes

#### New Functionality

- **Set-based storage**: Internally uses `Set<PluginFactory>` for O(1) operations
- **Snapshot semantics**: `[...routerPlugins]` creates new array on each call
- **Typing**: Full TypeScript typing with Dependencies generics

#### Optimizations

- **Set instead of Array**:
  - O(1) existence check (`has`) vs O(n) (`indexOf`)
  - O(1) deletion (`delete`) vs O(n) (`filter`)
  - Automatic deduplication
- **Iteration via spread**: More efficient Set traversal

#### Architectural Changes

- **Encapsulation**: Internal state protected from external modifications
- **Consistency**: Snapshot guarantees predictable behavior
- **Deduplication**: Set automatically prevents factory duplication

### 3. Migration Guide

#### Checklist

- [ ] Ensure `getPlugins()` result is used only for reading
- [ ] If code modified result — use `usePlugin()` directly

#### Migration Examples

**Direct modification → Use methods**

```typescript
// ❌ Old code (worked but violated encapsulation)
const plugins = router.getPlugins();
plugins.push(myPlugin);

// ✅ New code — register via API
router.usePlugin(myPlugin);
```

**Removal via modification → unsubscribe**

```typescript
// ❌ Old code
const plugins = router.getPlugins();
const index = plugins.indexOf(myPlugin);
if (index !== -1) plugins.splice(index, 1);

// ✅ New code — save unsubscribe on registration
const unsub = router.usePlugin(myPlugin);
// ... later
unsub();
```

**Reading — no changes**

```typescript
// ✅ Works as before
const plugins = router.getPlugins();
console.log("Count:", plugins.length);
const hasPlugin = plugins.includes(myPlugin);
```

### 4. Summary

| Category         | Status                                    |
| ---------------- | ----------------------------------------- |
| Breaking Changes | MEDIUM (snapshot instead of live ref)     |
| New typing       | ✅ Full TypeScript typing                 |
| Optimizations    | ✅ Set-based storage O(1)                 |
| Bug fixes        | ✅ Protection from external modifications |
| Deduplication    | ✅ Automatic via Set                      |

> **Maximum severity**: MEDIUM
>
> Change only affects code that modified returned array directly. This is an anti-pattern and such code is rare. For most projects, migration not required. Method is `@internal` / `@deprecated`, so impact is minimal.
