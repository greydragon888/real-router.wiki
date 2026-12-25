# router.usePlugin

## 1. Overview

- **What it does**: Registers one or more plugin factory functions in the router. Plugins subscribe to router lifecycle events and receive notifications about start, stop, and transitions.
- **When to use**:
  - For extending router functionality
  - For integration with external systems (analytics, logging)
  - For tracking router lifecycle and transitions
  - For adding custom methods to the router

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.usePlugin(
  ...plugins: PluginFactory<Dependencies>[]
): Unsubscribe
```

### Types

```typescript
type PluginFactory<
  Dependencies extends DefaultDependencies = DefaultDependencies, // DefaultDependencies = object
> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => Plugin;

interface Plugin {
  onStart?: () => unknown;
  onStop?: () => unknown;
  onTransitionStart?: (toState: State, fromState?: State) => unknown;
  onTransitionLeaveApprove?: (toState: State, fromState?: State) => unknown;
  onTransitionCancel?: (toState: State, fromState?: State) => unknown;
  onTransitionError?: (
    toState: State | undefined,
    fromState: State | undefined,
    err: RouterError | Error,
  ) => unknown;
  onTransitionSuccess?: (
    toState: State,
    fromState: State | undefined,
    opts: NavigationOptions,
  ) => unknown;
  teardown?: () => unknown;
}

type Unsubscribe = () => void;
```

### Usage Examples

```typescript
import type { PluginFactory } from "@real-router/core";
import { analyticsPlugin, authPlugin, loggingPlugin, myPluginFactory } from "./plugins";

// Simple plugin registration
const unsubscribe = router.usePlugin(myPluginFactory);

// Register multiple plugins
const unsubscribeAll = router.usePlugin(
  analyticsPlugin,
  loggingPlugin,
  authPlugin,
);

// Conditional registration — falsy values (undefined, null, false) are silently skipped
router.usePlugin(
  browserPluginFactory(),
  __DEV__ && validationPlugin(),
  hasConsent && analyticsPlugin,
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
  - `TypeError` if a truthy non-function is passed — core calls it, so the message is the engine's own "… is not a function"
  - `TypeError` if factory returns non-object (null, undefined, array, primitive)
  - `TypeError` if factory returns Promise (async factory)
  - With [`@real-router/validation-plugin`](./validation-plugin) registered, also:
    - `TypeError` if plugin contains unknown properties
    - `RangeError` when exceeding limit (50 plugins)
  - `Error` from a `@real-router/*` plugin the router already carries — see [Repeat Registration](#repeat-registration)

#### Falsy entries are skipped

`usePlugin` ignores `false`, `null` and `undefined`, so a plugin can be enabled
inline without a wrapper:

```typescript
router.usePlugin(
  browserPluginFactory(),
  __DEV__ && validationPlugin(), // skipped when __DEV__ is false
);
```

Measured: each falsy value alone still returns an unsubscribe function, and in a
mixed batch only the real factories run.

### PluginFactory Requirements

Factory function must:

1. Accept `(router, getDependency)` as arguments
2. Return a `Plugin` object synchronously (not Promise!)
3. Contain only allowed properties

### Allowed Plugin Properties

| Property                   | Type                                    | Description                |
| -------------------------- | --------------------------------------- | -------------------------- |
| `onStart`                  | `() => unknown`                         | Called on `router.start()` |
| `onStop`                   | `() => unknown`                         | The router stops: `stop()`, `dispose()`, or a `start()` that begins anew |
| `onTransitionStart`        | `(toState, fromState) => unknown`       | Transition start           |
| `onTransitionLeaveApprove` | `(toState, fromState) => unknown`       | Leave approved             |
| `onTransitionSuccess`      | `(toState, fromState, opts) => unknown` | Successful transition      |
| `onTransitionError`        | `(toState, fromState, err) => unknown`  | Navigation error           |
| `onTransitionCancel`       | `(toState, fromState) => unknown`       | Transition cancelled       |
| `teardown`                 | `() => unknown`                         | Called on unsubscribe      |

A hook may be `async`. Nothing waits for its promise, and a rejection is logged as a throw is.

`err` of `onTransitionError` is what the caller's promise rejects with: a `RouterError` when the router refused the navigation, otherwise what a guard or another callback threw, so ask `err instanceof RouterError` before reading `code`. The hook also hears a navigation that fails before its transition starts — a route that does not exist, a `forwardTo` callback that throws — with `toState` `undefined`.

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
- **Limits** (with `@real-router/validation-plugin`, which counts as one of them; bare core sets none):
  - 10 plugins: `console.warn`
  - 25 plugins: `console.error`
  - more than 50: throws `RangeError`
- **Duplicates**: a factory repeated in one batch is registered once — with a warning when `@real-router/validation-plugin` is registered
- **Repeat registration**: core does not look for a factory an earlier call registered, with `@real-router/validation-plugin` or without it — a second call runs it again (see [Repeat Registration](#repeat-registration))
- **Warning on onStart after start**: If router already started, warning that `onStart` won't be called

## 6. Possible Errors

| Condition                        | Error Type  | Message                                                  |
| -------------------------------- | ----------- | -------------------------------------------------------- |
| Factory is a truthy non-function | `TypeError` | The engine's own "… is not a function" — core calls the value |
| Factory returns non-object       | `TypeError` | `[router.usePlugin] Plugin factory must return an object, got {type}` |
| Factory returns Promise          | `TypeError` | `[router.usePlugin] Async plugin factories are not supported…` — core consumes the promise, so its rejection is not an unhandled one |
| Plugin contains unknown property | `TypeError` | `[router.usePlugin] Unknown property '{name}'. Plugin must only contain event handlers and optional teardown.` |
| A `@real-router/*` plugin the router already carries | `Error` | The plugin's own — see [Repeat Registration](#repeat-registration) |
| Limit exceeded (50)              | `RangeError` | `[router.usePlugin] Plugin limit exceeded ({max})…` |
| Factory throws error             | `Error`     | Original factory error                                   |

> **The unknown-property and limit rows need [`@real-router/validation-plugin`](./validation-plugin).** Bare core accepts an unknown property and sets no plugin limit. `false`, `null` and `undefined` are not errors in either mode — they are skipped.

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
```

```typescript
// Unsubscribe calls teardown
const teardown = vi.fn();
const plugin = () => ({ teardown });

const unsubscribe = router.usePlugin(plugin);
unsubscribe();

expect(teardown).toHaveBeenCalled();
```

```typescript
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

A failed call tears down the plugins it started before the failing one, not what the failing plugin registered itself — the hooks core subscribed before refusing it (`[router] Duplicate listener`), and its `PluginApi` registrations — so a router whose `usePlugin` threw is not supported for further use: fix the configuration and create the router again.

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

### Repeat Registration

Core does not recognize a second instance of a plugin as a repeat: a plugin has no name, so to core it is another plugin. A second `usePlugin` of it is accepted unless the plugin refuses it or the first instance already holds what core gives one owner only — a `state.context` namespace, a router property, the same hook function, a route name. Otherwise both instances run: hooks, subscriptions and interceptors fire twice, and the second instance's guards and dependencies replace the first one's.

Every `@real-router/*` plugin refuses that repeat itself, before it registers anything, with `@real-router/validation-plugin` or without it — on the router it is registered on and on a [clone](./clone), which re-runs the base router's factories and so already carries its plugins. The refusal is an `Error` with no `code`, under the plugin's own head; `validation-plugin` throws its `RouterError` with the code `VALIDATION_PLUGIN_ALREADY_INSTALLED`. After an unsubscribe, the router takes the plugin again.

```typescript
import { cloneRouter } from "@real-router/core/api";
import { lifecyclePluginFactory } from "@real-router/lifecycle-plugin";

const unsubscribe = router.usePlugin(lifecyclePluginFactory());

expect(() => {
  router.usePlugin(lifecyclePluginFactory());
}).toThrowError(
  "[@real-router/lifecycle-plugin] is already registered on this router — a clone already carries the plugins of its base router",
);

// A clone already carries the plugins of its base router
const clone = cloneRouter(router);

expect(() => {
  clone.usePlugin(lifecyclePluginFactory());
}).toThrowError("is already registered on this router");

// After an unsubscribe, the router takes the plugin again
unsubscribe();
router.usePlugin(lifecyclePluginFactory()); // OK

// Different factory references are allowed
const factory1 = () => ({ onStart: vi.fn() });
const factory2 = () => ({ onStart: vi.fn() });

router.usePlugin(factory1, factory2); // OK

// Duplicate in one batch — warning, registered once
// (the warning comes from @real-router/validation-plugin)
const duplicated = () => ({ onStart: vi.fn() });
const unsub = router.usePlugin(duplicated, duplicated);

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
// Hard limit of 50 plugins — enforced by @real-router/validation-plugin,
// which counts as the first of them (bare core sets no limit)
router.usePlugin(validationPlugin());

const factories = Array.from({ length: 49 }, () => () => ({}));
factories.forEach((f) => router.usePlugin(f));

// 50 plugins registered

// 51st plugin — RangeError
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
// Falsy values are skipped; any other non-function throws the engine's TypeError
router.usePlugin(null); // skipped — no error
router.usePlugin("string" as any); // TypeError: … is not a function
router.usePlugin(123 as any); // TypeError: … is not a function

// Invalid return throws TypeError
router.usePlugin(() => null as any); // TypeError: must return an object
router.usePlugin(() => undefined as any); // TypeError
router.usePlugin(() => [] as any); // TypeError (array)
router.usePlugin(() => "str" as any); // TypeError

// Async factory throws TypeError
// @ts-expect-error — a factory returns the plugin object, not a promise of one
router.usePlugin(() => Promise.resolve({ onStart: vi.fn() }));
// TypeError: Async plugin factories are not supported

// Unknown properties throw TypeError (with @real-router/validation-plugin)
router.usePlugin(() => ({ unknownProp: vi.fn() }) as any);
// TypeError: Unknown property 'unknownProp'
```

### Non-Function Methods

```typescript
// Non-function in allowed property — skipped; the warning comes from
// @real-router/validation-plugin (bare core skips it silently)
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

An `async` teardown is not awaited: `unsub()` does not wait for its Promise, and a rejection is logged the same way as a throw, after `unsub()` has returned.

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
- A factory repeated in one call is registered once
- On a failed call — the plugins it started before the failing one are torn down
- Errors in teardown don't interrupt cleanup of other plugins
- Unsubscribe is idempotent — safe for multiple calls
