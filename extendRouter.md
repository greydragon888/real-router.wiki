# getPluginApi().extendRouter

> Method for plugin authors

## 1. Overview

- **What it does**: Assigns properties directly to the router instance, with conflict detection and automatic cleanup. Returns an unsubscribe function that removes all added properties.
- **When to use**:
  - Adding convenience methods to the router from a plugin (e.g., `buildUrl`, `matchUrl`)
  - Extending the router's public API surface from a plugin
  - Any case where a plugin needs to add properties to the router instance

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.extendRouter(
  extensions: Record<string, unknown>,
): Unsubscribe
```

### Parameters

| Parameter    | Type                      | Required | Description                                                           |
| ------------ | ------------------------- | -------- | --------------------------------------------------------------------- |
| `extensions` | `Record<string, unknown>` | Yes      | Object whose keys and values will be assigned to the router instance. |

### Return Value

```typescript
type Unsubscribe = () => void;
```

- Returns a function that removes all added properties from the router
- Idempotent — safe to call multiple times
- Typically called during plugin `teardown()`

## 3. Behavior

### Conflict Detection

Before assigning any property, `extendRouter` validates that **none** of the keys already exist on the router instance. If any key conflicts, a `RouterError(PLUGIN_CONFLICT)` is thrown and no properties are assigned.

```typescript
const api = getPluginApi(router);

// First plugin extends router — OK
api.extendRouter({ buildUrl: () => "/url" });

// Second plugin tries the same key — throws
api.extendRouter({ buildUrl: () => "/other" });
// RouterError: PLUGIN_CONFLICT — "Cannot extend router: property "buildUrl" already exists"
```

### Atomicity

Validation and assignment run in three phases: every key is checked, then every VALUE is read, then everything is assigned. The middle phase matters because the object you pass is yours — a getter on it that throws leaves nothing installed, rather than the keys read before it. A partial install would have no unsubscribe, would survive `dispose()`, and would refuse its names to every later plugin. If any key conflicts, the entire call fails — no partial assignment occurs.

```typescript
// If "a" exists but "b" doesn't, neither is assigned
api.extendRouter({ a: 1, b: 2 }); // throws — "a" conflicts, "b" is NOT assigned
```

### Cleanup via Unsubscribe

The returned function removes all properties that were added by this specific `extendRouter` call:

```typescript
const removeExtensions = api.extendRouter({
  buildUrl: buildUrlImpl,
  matchUrl: matchUrlImpl,
});

router.buildUrl; // ✅ exists

removeExtensions();

router.buildUrl; // ❌ undefined — property removed
```

The unsubscribe function is idempotent — calling it multiple times is safe.

### Safety Net on dispose()

Extensions are tracked in `RouterInternals.routerExtensions`. During `router.dispose()`, any remaining extensions are cleaned up automatically as a safety net. This handles cases where a plugin's `teardown` fails or forgets to call its unsubscribe function.

### Disposal Guard

Calling `extendRouter` on a disposed router throws `RouterError(DISPOSED)`:

```typescript
router.dispose();
api.extendRouter({ myMethod: fn }); // throws RouterError(DISPOSED)
```

## 4. Possible Errors

| Condition          | Error         | Code              |
| ------------------ | ------------- | ----------------- |
| Key already exists | `RouterError` | `PLUGIN_CONFLICT` |
| Router disposed    | `RouterError` | `DISPOSED`        |

## 5. Type Safety with Module Augmentation

`extendRouter` assigns properties at runtime. To get TypeScript support for the added properties, use `declare module` augmentation:

```typescript
// In your plugin's index.ts
declare module "@real-router/core" {
  interface Router {
    buildUrl(name: string, params?: Params): string;
    matchUrl(url: string): State | undefined;
  }
}
```

After this augmentation, `router.buildUrl(...)` will type-check without any casts.

## 6. Example: Plugin with Router Extension

```typescript
import { getPluginApi } from "@real-router/core/api";
import type { PluginFactory } from "@real-router/core";

const myPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);

  // Add methods to router instance
  const removeExtensions = api.extendRouter({
    buildUrl: (name: string, params?: Params) => {
      return window.location.origin + router.buildPath(name, params);
    },
    matchUrl: (url: string) => {
      const path = new URL(url).pathname;
      return api.matchPath(path);
    },
  });

  return {
    onTransitionSuccess(toState) {
      // Extensions are available on router
      console.log("URL:", router.buildUrl(toState.name, toState.params));
    },
    teardown() {
      // Clean up extensions when plugin is removed
      removeExtensions();
    },
  };
};
```

## 7. Comparison with Other Extension Mechanisms

| Mechanism        | Purpose                                      | Multiplicity          | Can conflict? |
| ---------------- | -------------------------------------------- | --------------------- | ------------- |
| `extendRouter`   | Add new properties/methods to router         | Multiple (per-key)    | Yes (throws)  |
| `addInterceptor` | Wrap existing router methods (LIFO pipeline) | Multiple (per-method) | No (chains)   |

Use `extendRouter` when your plugin needs to add **new** capabilities to the router. Use `addInterceptor` when your plugin needs to **modify the behavior** of existing router methods.

---

**Related pages:** [plugin-architecture](./plugin-architecture) · [usePlugin](./usePlugin) · [browser-plugin](./browser-plugin) · [error-codes](./error-codes) · [Routes Mutation Event](./Routes-Mutation-Event)
