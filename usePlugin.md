# router.usePlugin

## 1. Overview

- **What it does**: Registers one or more plugin factory functions in the router. Plugins subscribe to router lifecycle events and receive notifications about start, stop, and transitions.
- **When to use**:
  - For extending router functionality
  - For integration with external systems (analytics, logging)
  - For tracking router lifecycle and transitions
  - For adding custom methods to the router

## 2. Signature

```typescript
router.usePlugin(
  ...plugins: PluginFactory<Dependencies>[]
): Unsubscribe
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

type Unsubscribe = () => void;
```

### Usage Examples

```typescript
// Simple plugin registration
const unsubscribe = router.usePlugin(myPluginFactory);

// Register multiple plugins
const unsubscribe = router.usePlugin(
  analyticsPlugin,
  loggingPlugin,
  authPlugin,
);

// Conditional registration — falsy values (undefined, null, false) are silently skipped
router.usePlugin(
  browserPluginFactory(),
  __DEV__ && validationPlugin(),
  hasConsent && analyticsPlugin(),
);

// Plugin factory with dependency access
const myPlugin: PluginFactory<MyDeps> = (router, getDep) => {
  const analytics = getDep("analytics");

  return {
    onStart: () => analytics.track("Router started"),
    onStop: () => analytics.track("Router stopped"),
    onTransitionSuccess: (toState, fromState) => {
      analytics.track(`Navigated from ${fromState?.name} to ${toState.name}`);
    },
    teardown: () => analytics.track("Plugin cleanup"),
  };
};

router.usePlugin(myPlugin);

// Plugin extending router with new methods
const extensionPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);
  const removeExtensions = api.extendRouter({
    myCustomMethod: () => console.log("Custom!"),
  });

  return {
    onStart: () => console.log("Started"),
    teardown: () => removeExtensions(),
  };
};

// Unsubscribe from plugin
const unsub = router.usePlugin(myPlugin);
// ... later
unsub(); // Plugin removed, teardown called
```

## 3. Parameters

### `...plugins` (rest parameter)

- **Type**: `PluginFactory<Dependencies>[]`
- **Purpose**: Factory functions that create plugin objects
- **Allowed values**: Functions that return `Plugin` object
- **On error**:
  - `TypeError` if non-function is passed
  - `TypeError` if factory returns non-object (null, undefined, array, primitive)
  - `TypeError` if factory returns Promise (async factory)
  - `TypeError` if plugin contains unknown properties
  - `Error` on re-registration of same factory
  - `Error` when exceeding limit (50 plugins)

### PluginFactory Requirements

Factory function must:

1. Accept `(router, getDependency)` as arguments
2. Return a `Plugin` object synchronously (not Promise!)
3. Contain only allowed properties

### Allowed Plugin Properties

| Property              | Type                                | Description                |
| --------------------- | ----------------------------------- | -------------------------- |
| `onStart`             | `() => void`                        | Called on `router.start()` |
| `onStop`              | `() => void`                        | Called on `router.stop()`  |
| `onTransitionStart`   | `(toState, fromState) => void`      | Transition start           |
| `onTransitionSuccess` | `(toState, fromState) => void`      | Successful transition      |
| `onTransitionError`   | `(toState, fromState, err) => void` | Transition error           |
| `onTransitionCancel`  | `(toState, fromState) => void`      | Transition cancelled       |
| `teardown`            | `() => void`                        | Called on unsubscribe      |

## 4. Return Value

- **Type**: `Unsubscribe` (`() => void`)
- **Purpose**: Function to remove registered plugins
- **Characteristics**:
  - Removes only plugins from THIS call
  - Calls `teardown()` for each removed plugin
  - Unsubscribes from all router events
  - Idempotent — safe to call multiple times
  - Repeated calls are no-op (teardown called only once)

## 5. Side Effects

- **Factory registration**: Adds factories to Set
- **Plugin compilation**: Immediately calls factory and stores result
- **Event subscription**: Each plugin method subscribes to corresponding router event
- **Plugin freezing**: After creation, plugin object is frozen (`Object.freeze`)
- **Limits**:
  - 10 plugins: `console.warn`
  - 25 plugins: `console.error`
  - 50 plugins: throws `Error`
- **Warning on duplication**: Duplicate in one batch registered once with warning
- **Warning on onStart after start**: If router already started, warning that `onStart` won't be called

## 6. Possible Errors

| Condition                        | Error Type  | Message                                                  |
| -------------------------------- | ----------- | -------------------------------------------------------- |
| Factory not a function           | `TypeError` | `Expected plugin factory function, got {type}`           |
| Factory returns non-object       | `TypeError` | `Plugin factory must return an object, got {type}`       |
| Factory returns Promise          | `TypeError` | `Async plugin factories are not supported`               |
| Plugin contains unknown property | `TypeError` | `Unknown property '{name}'. Plugin must only contain...` |
| Duplicate factory                | `Error`     | `Plugin factory already registered. To re-register...`   |
| Limit exceeded (50)              | `Error`     | `Plugin limit exceeded (50)`                             |
| Factory throws error             | `Error`     | Original factory error                                   |

## 7. Related Methods

| Method    | When to use                     |
| --------- | ------------------------------- |
| `start()` | Start router (triggers onStart) |
| `stop()`  | Stop router (triggers onStop)   |

## 8. Behavior

### Main Scenarios

- **Registration and subscription**: Plugin factory called immediately, methods subscribe to events
- **Handler execution**: `onTransitionStart`, `onTransitionSuccess` etc. called on corresponding events
- **Unsubscribe and cleanup**: `unsubscribe()` removes subscriptions and calls `teardown()`

### Test Examples

```typescript
// Plugin executes on navigation
const onTransitionStart = vi.fn();
const onTransitionSuccess = vi.fn();

const plugin = () => ({ onTransitionStart, onTransitionSuccess });

router.usePlugin(plugin);
await router.navigate("users");

expect(onTransitionStart).toHaveBeenCalled();
expect(onTransitionSuccess).toHaveBeenCalled();

// Unsubscribe calls teardown
const teardown = vi.fn();
const plugin = () => ({ teardown });

const unsubscribe = router.usePlugin(plugin);
unsubscribe();

expect(teardown).toHaveBeenCalled();

// After unsubscribe, events don't arrive
const onStart = vi.fn();
const plugin = () => ({ onStart });

const unsub = router.usePlugin(plugin);
unsub();

router.stop();
await router.start();

expect(onStart).not.toHaveBeenCalled();
```

### Atomicity

```typescript
// On batch error — no plugin registered
const validPlugin1 = () => ({ onStart: vi.fn() });
const failingPlugin = () => {
  throw new Error("Init failed");
};
const validPlugin2 = () => ({ onStart: vi.fn() });

expect(() => {
  router.usePlugin(validPlugin1, failingPlugin, validPlugin2);
}).toThrowError("Init failed");

// No plugin registered — atomic rollback occurred

// Teardown called for already initialized plugins during rollback
const teardown1 = vi.fn();
const plugin1 = () => ({ onStart: vi.fn(), teardown: teardown1 });
const plugin2 = () => {
  throw new Error("Plugin2 fails");
};

expect(() => {
  router.usePlugin(plugin1, plugin2);
}).toThrowError("Plugin2 fails");

expect(teardown1).toHaveBeenCalled(); // Cleanup was performed
```

### Duplicate Protection

```typescript
// Re-registration of same factory is forbidden
const factory = () => ({ onStart: vi.fn() });

router.usePlugin(factory);

expect(() => {
  router.usePlugin(factory);
}).toThrowError("Plugin factory already registered");

// Original plugin remains registered

// Different factory references are allowed
const factory1 = () => ({ onStart: vi.fn() });
const factory2 = () => ({ onStart: vi.fn() });

router.usePlugin(factory1, factory2); // OK

// Duplicate in one batch — warning, registered once
const factory = () => ({ onStart: vi.fn() });
const unsub = router.usePlugin(factory, factory);

// Warning: "Duplicate factory in batch, will be registered once"
// Factory is registered only once
```

### Unsubscribe Isolation

```typescript
// Each unsubscribe removes only its plugins
const onStart1 = vi.fn();
const onStart2 = vi.fn();
const onStart3 = vi.fn();

const f1 = () => ({ onStart: onStart1 });
const f2 = () => ({ onStart: onStart2 });
const f3 = () => ({ onStart: onStart3 });

const unsub1 = router.usePlugin(f1);
const unsub2 = router.usePlugin(f2, f3);

// All plugins registered
await router.start("/home");
expect(onStart1).toHaveBeenCalled();
expect(onStart2).toHaveBeenCalled();
expect(onStart3).toHaveBeenCalled();

router.stop();
unsub1(); // Remove f1

await router.start("/home");
expect(onStart1).toHaveBeenCalledTimes(1); // Not called again
expect(onStart2).toHaveBeenCalledTimes(2); // Still active
```

### Idempotent Unsubscribe

```typescript
// Repeated unsubscribe calls are safe
const teardown = vi.fn();
const factory = () => ({ teardown });

const unsub = router.usePlugin(factory);

unsub();
expect(teardown).toHaveBeenCalledTimes(1);

unsub(); // No-op, doesn't throw error
unsub(); // No-op

expect(teardown).toHaveBeenCalledTimes(1); // Still 1 time
```

### Limits

```typescript
// Hard limit of 50 plugins
const factories = Array.from({ length: 50 }, () => () => ({}));
factories.forEach((f) => router.usePlugin(f));

// 50 plugins registered

// 51st plugin — error
expect(() => {
  router.usePlugin(() => ({}));
}).toThrowError("Plugin limit exceeded");

// Limit checked BEFORE initialization
const spyFactory = vi.fn(() => ({}));
expect(() => {
  router.usePlugin(spyFactory);
}).toThrowError("Plugin limit exceeded");

// Factory was not called
expect(spyFactory).not.toHaveBeenCalled();
```

### Type Validation

```typescript
// Invalid types throw TypeError
router.usePlugin(null as any); // TypeError: Expected plugin factory function
router.usePlugin("string" as any); // TypeError
router.usePlugin(123 as any); // TypeError

// Invalid return throws TypeError
router.usePlugin(() => null as any); // TypeError: must return an object
router.usePlugin(() => undefined as any); // TypeError
router.usePlugin(() => [] as any); // TypeError (array)
router.usePlugin(() => "str" as any); // TypeError

// Async factory throws TypeError
router.usePlugin(() => Promise.resolve({ onStart: vi.fn() }));
// TypeError: Async plugin factories are not supported

// Unknown properties throw TypeError
router.usePlugin(() => ({ unknownProp: vi.fn() }) as any);
// TypeError: Unknown property 'unknownProp'
```

### Non-Function Methods

```typescript
// Non-function in allowed property — warning, skip
const warnSpy = vi.spyOn(console, "warn");
const factory = () => ({ onStart: "not a function" }) as any;

router.usePlugin(factory); // Doesn't throw error

expect(warnSpy).toHaveBeenCalledWith(
  "[router.usePlugin] Property 'onStart' is not a function, skipping",
);
```

### Immutability

```typescript
// Plugin object is frozen after creation
const plugin = { onStart: vi.fn() };
const factory = () => plugin;

router.usePlugin(factory);

// Attempt to modify plugin throws error (strict mode)
expect(() => {
  (plugin as any).newProperty = "test";
}).toThrowError();
```

### Graceful Cleanup

```typescript
// Errors in teardown are logged but don't interrupt cleanup
const teardown1 = vi.fn();
const teardown2 = vi.fn(() => {
  throw new Error("Teardown2 error");
});
const teardown3 = vi.fn();

const unsub = router.usePlugin(
  () => ({ teardown: teardown1 }),
  () => ({ teardown: teardown2 }),
  () => ({ teardown: teardown3 }),
);

unsub(); // Doesn't throw error

// All teardowns were called
expect(teardown1).toHaveBeenCalled();
expect(teardown2).toHaveBeenCalled();
expect(teardown3).toHaveBeenCalled();

// All plugins removed
```

### Edge Cases

- **Empty call**: `usePlugin()` without arguments returns noop unsubscribe
- **Only teardown**: Plugin can contain only `teardown` without event handlers
- **Empty plugin**: `() => ({})` — valid plugin
- **onStart after start**: Warning if router already started

### Guarantees

- All factories validated BEFORE registration (atomicity)
- Plugin objects are frozen (immutability)
- Plugins subscribe to events in registration order
- Each unsubscribe is isolated
- Limits protect from memory leaks
- Duplicates detected and handled
- On factory error — full rollback with teardown calls
- Errors in teardown don't interrupt cleanup of other plugins
- Unsubscribe is idempotent — safe for multiple calls

---

## Migration from router5

### Version Comparison

|                            | Master                       | Current                                              |
| -------------------------- | ---------------------------- | ---------------------------------------------------- |
| **Signature**              | `(...plugins) => () => void` | `(...plugins: PluginFactory<Deps>[]) => Unsubscribe` |
| **Storage**                | Array (`[]`)                 | `Set`                                                |
| **Factory validation**     | None                         | Full validation (type, return, properties)           |
| **Plugin validation**      | None                         | Structure check, unknown properties forbidden        |
| **Duplicate protection**   | No                           | ✅ Error on re-registration                          |
| **Limits**                 | No                           | 10 warn / 25 error / 50 throw                        |
| **Atomicity**              | No (partial registration)    | ✅ Full rollback on error                            |
| **Idempotent unsubscribe** | No                           | ✅ Safe repeated calls                               |
| **Immutability**           | No                           | ✅ Object.freeze for plugin                          |

### 1. Breaking Changes

#### MEDIUM — Factory Validation

**Was (master):**

```typescript
router.usePlugin = (...plugins) => {
  const removePluginFns = plugins.map((plugin) => {
    routerPlugins.push(plugin);
    return startPlugin(plugin);
  });
  // ...
};

// Any values accepted without checking
router.usePlugin(null); // Silently failed later
router.usePlugin("string"); // undefined behavior
router.usePlugin(123); // undefined behavior
```

**Now (current):**

```typescript
// Strict validation
router.usePlugin(null); // TypeError: Expected plugin factory function
router.usePlugin("string"); // TypeError: Expected plugin factory function
router.usePlugin(123); // TypeError: Expected plugin factory function
```

**Impact:** Code with invalid factories gets clear error immediately, not undefined behavior later.

#### MEDIUM — Plugin Structure Validation

**Was (master):**

```typescript
// Any properties accepted
router.usePlugin(() => ({
  onStart: vi.fn(),
  unknownMethod: vi.fn(), // Silently ignored
  randomProp: "value", // Silently ignored
}));
```

**Now (current):**

```typescript
// Unknown properties forbidden
router.usePlugin(() => ({
  onStart: vi.fn(),
  unknownMethod: vi.fn(), // TypeError: Unknown property 'unknownMethod'
}));
```

**Impact:** Helps detect typos in method names (e.g., `onstart` instead of `onStart`).

#### MEDIUM — Duplicate Protection

**Was (master):**

```typescript
const factory = () => ({ onStart: vi.fn() });
router.usePlugin(factory);
router.usePlugin(factory); // OK — registered twice!
```

**Now (current):**

```typescript
const factory = () => ({ onStart: vi.fn() });
router.usePlugin(factory);
router.usePlugin(factory); // Error: Plugin factory already registered
```

**Impact:** Code registering same factory multiple times gets error. This prevents bugs and memory leaks.

#### MEDIUM — Async Factories Forbidden

**Was (master):**

```typescript
// Async factory — undefined behavior
router.usePlugin(async () => ({ onStart: vi.fn() }));
```

**Now (current):**

```typescript
router.usePlugin(async () => ({ onStart: vi.fn() }));
// TypeError: Async plugin factories are not supported
```

**Impact:** Explicit error instead of unpredictable behavior.

#### LOW — Plugin Count Limits

**Was (master):**

```typescript
// No limits — potential memory leak
for (let i = 0; i < 1000; i++) {
  router.usePlugin(() => ({})); // OK
}
```

**Now (current):**

```typescript
// Limits protect from memory leaks
for (let i = 0; i < 51; i++) {
  router.usePlugin(() => ({})); // Error on 51st
}
// Error: Plugin limit exceeded (50)
```

**Impact:** Architectural protection. If needed — consolidate plugins.

### 2. Implementation Changes

#### New Functionality

- **Set-based storage**: O(1) operations, automatic deduplication
- **Full validation**: Type checks for factories, plugin objects, plugin structure
- **Atomicity**: On error — full rollback, nothing registered
- **Idempotent unsubscribe**: Repeated calls safe, teardown called only once
- **Immutability**: `Object.freeze(appliedPlugin)` protects from modifications
- **Limits**: Graduated warnings (10/25/50)
- **TypeScript generics**: `Dependencies` type parameter
- **Graceful cleanup**: Errors in teardown logged but don't interrupt cleanup of other plugins

#### Optimizations

- **Set instead of Array**: O(1) existence check, O(1) deletion
- **Early validation**: Limit checks BEFORE factory initialization
- **Batch validation**: All factories validated before registration

#### Fixed Bugs

- **Partial registration**: In master, error mid-batch left some plugins registered
- **Silent duplicates**: In master, duplicates silently registered
- **Memory leaks**: Without limits, memory leak possible
- **Double cleanup**: In master, repeated unsubscribe could call teardown twice
- **Typo detection**: Unknown plugin properties now detected

#### Architectural Changes

- **Direct factory call**: Instead of `router.executeFactory(plugin)`, factory called directly with `(router, getDependency)`
- **Structured cleanup**: `initializedPlugins` array tracks successfully initialized plugins for rollback

### 3. Migration Guide

#### Checklist

- [ ] Ensure all factories are functions
- [ ] Check that factories return objects (not Promise, not null, not array)
- [ ] Ensure plugin objects contain only allowed properties
- [ ] Ensure same factory isn't registered twice
- [ ] If > 50 plugins — consolidate into fewer
- [ ] Check that code doesn't rely on repeated teardown calls

#### Migration Examples

**Invalid factories**

```typescript
// ❌ Old code — failed later
router.usePlugin(null);

// ✅ New code — fix the call
router.usePlugin(validFactory);
```

**Unknown properties**

```typescript
// ❌ Old code — silently ignored
router.usePlugin(() => ({
  onstart: vi.fn(), // Typo!
}));

// ✅ New code — error helps find typo
// TypeError: Unknown property 'onstart'

// ✅ Fixed code
router.usePlugin(() => ({
  onStart: vi.fn(), // Correct
}));
```

**Duplicates**

```typescript
// ❌ Old code — registered twice
router.usePlugin(authFactory);
router.usePlugin(authFactory);

// ✅ New code — once or via unsubscribe
const unsub = router.usePlugin(authFactory);
// ... later, if need to re-register
unsub();
router.usePlugin(authFactory);
```

**Async factory**

```typescript
// ❌ Old code — undefined behavior
router.usePlugin(async () => {
  const config = await loadConfig();
  return { onStart: () => console.log(config) };
});

// ✅ New code — sync factory
const config = await loadConfig();
router.usePlugin(() => ({
  onStart: () => console.log(config),
}));
```

**Many plugins**

```typescript
// ❌ Old code — hundreds of separate plugins
routes.forEach((route) => {
  router.usePlugin(createRoutePlugin(route));
});

// ✅ New code — one plugin with logic
router.usePlugin((router) => ({
  onTransitionSuccess: (toState) => {
    const handler = routeHandlers[toState.name];
    if (handler) handler(toState);
  },
}));
```

**Repeated unsubscribe**

```typescript
// ❌ Old code — teardown called twice
const unsub = router.usePlugin(factory);
unsub();
unsub(); // Teardown called again

// ✅ New code — safe
const unsub = router.usePlugin(factory);
unsub();
unsub(); // No-op, teardown not called again
```

### 4. Summary

| Category               | Status                                                     |
| ---------------------- | ---------------------------------------------------------- |
| Breaking Changes       | MEDIUM (validation, duplicates, plugin structure)          |
| New validation         | ✅ Factory types, plugin structure, async detection        |
| Optimizations          | ✅ Set O(1), early validation                              |
| Bug fixes              | ✅ Partial registration, silent duplicates, double cleanup |
| New limits             | ✅ 10/25/50 plugins                                        |
| Atomicity              | ✅ Full rollback on error                                  |
| Immutability           | ✅ Object.freeze for plugin                                |
| Idempotent unsubscribe | ✅ Safe repeated calls                                     |

> **Maximum severity**: MEDIUM
>
> Changes affect code with invalid factories, unknown plugin properties, duplicate registrations, or async factories.
> For most projects with correct usage, migration is minimal.
> New validation catches existing bugs earlier (typos in method names).
> Limits protect from architectural problems and memory leaks.
