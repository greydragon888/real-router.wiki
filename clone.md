# router.clone

## 1. Overview

- **What it does**: Creates an independent copy of the router with the same configuration. The clone inherits routes, options, middleware, plugins, lifecycle handlers and config, but does NOT inherit current state, subscribers, or dependencies.
- **When to use**:
  - SSR: isolated router for each request
  - Testing: fresh router with mock dependencies
  - Microfrontends: multiple isolated router instances

## 2. Signature

```typescript
router.clone<Dependencies>(dependencies?: Dependencies): Router<Dependencies>
```

### Usage Examples

```typescript
// SSR: isolated router for each request
const requestRouter = baseRouter.clone();
requestRouter.start(req.url);

// Testing: fresh router with mock dependencies
const testRouter = router.clone({ api: mockApi });

// Clone preserving dependencies
const clonedRouter = router.clone(router.getDependencies());

// Chain of clones
const clone1 = router.clone();
const clone2 = clone1.clone();
```

## 3. Parameters

### `dependencies` (optional)

- **Type**: `Dependencies` (generic, defaults to `{}`)
- **Purpose**: Dependencies for the new router
- **Default value**: `{}` (empty object)
- **Important**: Original router's dependencies are NOT copied automatically

| Value                      | Result                                     |
| -------------------------- | ------------------------------------------ |
| `undefined` / not provided | Clone without dependencies                 |
| `{}`                       | Clone without dependencies                 |
| `{ api: mockApi }`         | Clone with new dependencies                |
| `router.getDependencies()` | Clone with copy of original's dependencies |

## 4. Return Value

- **Type**: `Router<Dependencies>`
- **New instance**: Completely independent router
- **State**: Not started (`isStarted() === false`), no active state (`getState() === undefined`)

### What Gets Copied

| Component     | Copied | Copy Type                     |
| ------------- | ------ | ----------------------------- |
| Routes        | ✅     | Converted from tree           |
| Options       | ✅     | By value                      |
| Middleware    | ✅     | Factory references            |
| Plugins       | ✅     | Factory references            |
| canActivate   | ✅     | Factory references            |
| canDeactivate | ✅     | Factory references            |
| decoders      | ✅     | Shallow copy                  |
| encoders      | ✅     | Shallow copy                  |
| defaultParams | ✅     | Deep copy (`structuredClone`) |
| forwardMap    | ✅     | Shallow copy                  |

### What Does NOT Get Copied

| Component             | Reason                          |
| --------------------- | ------------------------------- |
| Current state         | Clone should be "clean"         |
| Subscribers/listeners | Event isolation                 |
| Dependencies          | Passed explicitly via parameter |
| `isStarted` status    | Clone starts as not started     |

## 5. Side Effects

Method has no side effects on the original router — it's a pure operation creating a new instance.

## 6. Possible Errors

| Condition                    | Error            | Description                              |
| ---------------------------- | ---------------- | ---------------------------------------- |
| Functions in `defaultParams` | `DataCloneError` | `structuredClone` cannot clone functions |

```typescript
// ❌ Will cause error (if bypassing TypeScript)
getConfig(router).defaultParams.route = { fn: () => {} } as any;
router.clone(); // DataCloneError: functions cannot be cloned
```

## 7. Related Methods

| Method                     | When to use                       |
| -------------------------- | --------------------------------- |
| `getDependencies()`        | Get dependencies to pass to clone |
| `getOptions()`             | View router options               |
| `getMiddlewareFactories()` | View middleware                   |
| `getPlugins()`             | View plugins                      |
| `getLifecycleFactories()`  | View lifecycle handlers           |

## 8. Behavior

### Main Scenarios

- **Routes**: Clone recognizes the same routes, `buildPath` returns identical paths
- **Options**: Copied by value (different objects, same content)
- **Config**: Copied independently (changes in clone don't affect original)

### Test Examples

```typescript
// Routes work identically
const router = createRouter(routes, options);
const clonedRouter = router.clone();

expect(router.buildPath("home")).toBe(clonedRouter.buildPath("home"));
expect(router.buildPath("users.view", { id: "1" })).toBe(
  clonedRouter.buildPath("users.view", { id: "1" }),
);

// State is not transferred
router.start("/");
const clonedRouter = router.clone();

expect(router.isStarted()).toBe(true);
expect(clonedRouter.isStarted()).toBe(false);
expect(clonedRouter.getState()).toBeUndefined();

// Subscribers are isolated
const listener = vi.fn();
router.subscribe(listener);
const clonedRouter = router.clone();
clonedRouter.start("/");
expect(listener).not.toHaveBeenCalled(); // Original listener not called
```

### Clone Independence

```typescript
// Plugins are independent
const clonedRouter = router.clone();
const newPlugin = () => ({});
clonedRouter.usePlugin(newPlugin);

expect(router.getPlugins()).not.toContain(newPlugin);
expect(clonedRouter.getPlugins()).toContain(newPlugin);

// Middleware is independent
const newMiddleware = () => () => true;
clonedRouter.useMiddleware(newMiddleware);

expect(router.getMiddlewareFactories()).not.toContain(newMiddleware);
expect(clonedRouter.getMiddlewareFactories()).toContain(newMiddleware);

// Config is independent (deep copy for defaultParams)
getConfig(router).defaultParams.users = { page: 1, sort: "name" };
const clonedRouter = router.clone();

// Mutation in clone doesn't affect original
getConfig(clonedRouter).defaultParams.users.page = 2;

expect(getConfig(router).defaultParams.users.page).toBe(1); // Original unchanged
expect(getConfig(clonedRouter).defaultParams.users.page).toBe(2);
```

### Order is Preserved

```typescript
// Middleware preserves order
router.useMiddleware(middleware1, middleware2, middleware3);
const clonedRouter = router.clone();

const factories = clonedRouter.getMiddlewareFactories();
expect(factories[0]).toBe(middleware1);
expect(factories[1]).toBe(middleware2);
expect(factories[2]).toBe(middleware3);

// Plugins preserve order
router.usePlugin(plugin1, plugin2);
const clonedRouter = router.clone();

const plugins = clonedRouter.getPlugins();
expect(plugins[0]).toBe(plugin1);
expect(plugins[1]).toBe(plugin2);
```

### Chain of Clones

```typescript
const router = createRouter(routes);
router.useMiddleware(middleware1);

// First clone
const clone1 = router.clone();
clone1.useMiddleware(middleware2);
clone1.usePlugin(plugin1);

// Second clone (from clone1)
const clone2 = clone1.clone();
clone2.useMiddleware(middleware3);
clone2.usePlugin(plugin2);

// Isolation maintained at all levels
expect(router.getMiddlewareFactories()).toHaveLength(1); // [middleware1]
expect(clone1.getMiddlewareFactories()).toHaveLength(2); // [middleware1, middleware2]
expect(clone2.getMiddlewareFactories()).toHaveLength(3); // [middleware1, middleware2, middleware3]

// Routes shared for all
expect(router.buildPath("home")).toBe(clone1.buildPath("home"));
expect(clone1.buildPath("home")).toBe(clone2.buildPath("home"));
```

### Lifecycle Handlers

```typescript
// canActivate and canDeactivate are copied
router.canActivate("home", canActivateHome);
router.canDeactivate("home", canDeactivateHome);

const clonedRouter = router.clone();
const [cloneDeactivate, cloneActivate] = clonedRouter.getLifecycleFactories();

expect(cloneActivate.home).toBe(canActivateHome);
expect(cloneDeactivate.home).toBe(canDeactivateHome);

// But adding to clone doesn't affect original
clonedRouter.canActivate("users", newHandler);

expect(clonedRouter.getLifecycleFactories()[1].users).toBe(newHandler);
expect(router.getLifecycleFactories()[1].users).toBeUndefined();
```

### Edge Cases

- **Empty dependencies**: Works correctly (defaults to `{}`)
- **Router without middleware**: Clone gets empty middleware array
- **Router without plugins**: Clone gets empty plugins array
- **Complex config**: decoders/encoders copied by reference (functions), defaultParams — deep copy

### Limitations

1. **Symbol keys in dependencies are not copied**

   ```typescript
   const sym = Symbol("secret");
   router.clone({ [sym]: value }); // sym will be ignored
   ```

2. **Functions in defaultParams will cause error**

   ```typescript
   // TypeScript forbids this, but if bypassing:
   getConfig(router).defaultParams.x = { fn: () => {} } as any;
   router.clone(); // DataCloneError
   ```

3. **State of middleware/plugin factories may be shared**
   ```typescript
   // State inside (router) => { ... } is isolated
   // State in external closures — shared
   ```

### Guarantees

- Clone is completely independent from original
- Changes in clone don't affect original
- Changes in original don't affect clone
- Routes work identically
- Order of middleware and plugins is preserved
- Clone chains are supported (clone from clone)

---

## Migration from router5

### Version Comparison

|                          | Master                                                   | Current                                                     |
| ------------------------ | -------------------------------------------------------- | ----------------------------------------------------------- |
| **Location**             | Standalone function `cloneRouter(router, deps)`          | Router method `router.clone(deps)`                          |
| **File**                 | `packages/router/modules/clone.ts`                       | `packages/core/modules/core/routes/routeQuery.ts`           |
| **Routes**               | Passing `router.rootNode` directly                       | Conversion via `routeTreeToDefinitions()`                   |
| **Config**               | `clonedRouter.config = router.config` (reference)        | Copying by parts (deep/shallow)                             |
| **Resolved forward map** | ❌ Not copied                                            | ✅ Copied via Symbol                                        |
| **TypeScript**           | Basic typing                                             | ✅ Full typing                                              |

### Breaking Changes

| Severity    | What Changed   | Was                                              | Now                          | Impact           |
| ----------- | -------------- | ------------------------------------------------ | ---------------------------- | ---------------- |
| 🔴 CRITICAL | API            | `cloneRouter(router, deps)`                      | `router.clone(deps)`         | Change all calls |
| 🔴 CRITICAL | Import         | `import cloneRouter from '@real-router/core/clone'` | Method available on instance | Remove import    |
| 🟠 HIGH     | Config copying | By reference (shared object)                     | By value (independent)       | Behavior change  |

### Examples

```typescript
// ❌ Code that will break (import and call)
import cloneRouter from "@real-router/core/clone";
const clonedRouter = cloneRouter(router, { api: mockApi });

// ✅ Code after migration
const clonedRouter = router.clone({ api: mockApi });

// ❌ Code that will change behavior (config was shared)
// Master: changing config in clone AFFECTED original
const clonedRouter = cloneRouter(router, {});
clonedRouter.config.decoders.userId = newDecoder;
// In master: router.config.decoders.userId === newDecoder (shared reference!)

// ✅ Current version: config is independent
const clonedRouter = router.clone({});
getConfig(clonedRouter).decoders.userId = newDecoder;
// router config NOT changed — it's an independent copy
```

### Implementation Changes

#### Architectural Changes

| Aspect     | Master                     | Current                    | Description                 |
| ---------- | -------------------------- | -------------------------- | --------------------------- |
| **API**    | Standalone function        | Router method              | Integration into router API |
| **Routes** | `router.rootNode` directly | `routeTreeToDefinitions()` | Safe conversion             |
| **Config** | Reference assignment       | Copying by parts           | Data isolation              |

#### Fixed Bugs

- **Config sharing**: In master version `config` was copied by reference, leading to unexpected behavior — changes in clone affected original
- **Forward map**: In master version resolved forward map was not copied, which could lead to incorrect redirect behavior

### Migration Guide

#### Checklist

- [ ] Remove `import cloneRouter from '@real-router/core/clone'`
- [ ] Replace `cloneRouter(router, deps)` with `router.clone(deps)`
- [ ] **IMPORTANT**: Check code that relied on shared config between original and clone
- [ ] Ensure there was no dependency on config sharing behavior

#### Migration Examples

```typescript
// ❌ Was (master) — standalone function
import cloneRouter from "@real-router/core/clone";
import { createRouter } from "@real-router/core";

const router = createRouter(routes, options, dependencies);
const clonedRouter = cloneRouter(router, newDependencies);

// ✅ Now — router method
import { createRouter } from "@real-router/core";

const router = createRouter(routes, options, dependencies);
const clonedRouter = router.clone(newDependencies);

// ❌ Was (master) — config sharing (antipattern, but worked)
const clone = cloneRouter(router, {});
clone.config.defaultParams.home = { page: 1 };
// router.config.defaultParams.home === { page: 1 } — shared object!

// ✅ Now — config is isolated
const clone = router.clone({});
getConfig(clone).defaultParams.home = { page: 1 };
// getConfig(router).defaultParams.home — NOT changed
```

### Summary

| Category         | Status                                   |
| ---------------- | ---------------------------------------- |
| Breaking Changes | 🔴 CRITICAL (API change)                 |
| Config isolation | ✅ Fixed sharing bug                     |
| Forward map      | ✅ Now copied                            |
| TypeScript       | ✅ Full typing                           |
| API consistency  | ✅ Method instead of standalone function |

> **Maximum severity**: 🔴 CRITICAL
>
> **Main change**: Function `cloneRouter(router, deps)` replaced with method `router.clone(deps)`.
>
> **Required**:
>
> 1. Remove `cloneRouter` import
> 2. Replace calls with router method
>
> **Important bug fixed**: Config is now copied by value, not by reference.
> In master version, config changes in clone affected the original — this was a non-obvious source of bugs.
>
> **WARNING**: If your code relied on shared config between original and clone (antipattern),
> you will need to change the logic.
