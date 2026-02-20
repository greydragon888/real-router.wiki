# router.forwardState

> Method for plugin authors

## 1. Plugin Use Case

**Primary scenario**: Intercepting parameter normalization to inject or transform parameters before state creation.

### Why This Method Exists for Plugins

`forwardState` is the central point where route parameters are normalized:

1. Forwarding chain is resolved (`old-route` → `new-route`)
2. `defaultParams` from both routes are merged
3. Final `{ name, params }` is returned

**Plugin opportunity**: By overriding `forwardState`, a plugin can inject parameters into every navigation without modifying `navigate()` itself.

### Real Usage: persistent-params-plugin

```typescript
// packages/persistent-params-plugin/src/plugin.ts:128, 207-217
return (router): Plugin => {
  // Store original method
  const originalForwardState = router.forwardState.bind(router);

  // Override to inject persistent params
  router.forwardState = <P extends Params = Params>(
    routeName: string,
    routeParams: P,
  ) => {
    const result = originalForwardState(routeName, routeParams);

    return {
      ...result,
      params: withPersistentParams(result.params) as P,
    };
  };

  return {
    teardown() {
      // Restore original on cleanup
      router.forwardState = originalForwardState;
    },
  };
};
```

### Why This Works

`forwardState` is called by:

- `buildState()` — before creating `RouteTreeState`
- `navigate()` — before building target state
- `matchPath()` — when matching URL paths to route states (e.g., during `start()` or popstate handling)
- `buildPath()` — doesn't call forwardState (uses params directly)

By intercepting `forwardState`, the plugin affects all state building, path matching, and navigation.

### When to Use

| Scenario | Override forwardState? |
| --- | --- |
| Injecting global parameters | Yes |
| Transforming parameters | Yes |
| Validation before navigation | Maybe — consider middleware |
| Just resolving forwarding | No — call the method |

## 2. Signature

```typescript
router.forwardState<P extends Params = Params>(
  routeName: string,
  routeParams: P
): SimpleState<P>
```

### Parameters

| Parameter | Type | Purpose |
| --- | --- | --- |
| `routeName` | `string` | Source route name |
| `routeParams` | `P` | Route parameters |

### Return Value

```typescript
interface SimpleState<P extends Params = Params> {
  name: string;   // Final route name (after forwarding chain)
  params: P;      // Merged parameters
}
```

## 3. Key Behaviors

### Forwarding Resolution

Resolves the entire `forwardTo` chain. Supports three resolution paths:

**Static chains** — pre-resolved and cached at O(1):

```typescript
// old → intermediate → final
router.updateRoute("old", { forwardTo: "intermediate" });
router.updateRoute("intermediate", { forwardTo: "final" });

router.forwardState("old", { id: 1 });
// { name: "final", params: { id: 1, ... } }
```

**Dynamic chains** — resolved per-navigation via callback:

```typescript
router.addRoute({
  name: "landing",
  path: "/landing",
  forwardTo: (getDependency) =>
    getDependency("auth").isAdmin ? "admin" : "user",
});

router.forwardState("landing", {});
// { name: "admin", params: { ... } } — if isAdmin is true
```

**Mixed chains** — static and dynamic combined:

```typescript
// static → dynamic: A →(static) B →(dynamic fn) C
// dynamic → static: A →(dynamic fn) B →(static) C
// Both are supported. Dynamic segments are resolved at navigation time,
// static segments use the cached resolved map.
```

### Parameter Merge Order

```typescript
params = {
  ...defaultParams[routeName],       // 1. Source route defaults
  ...defaultParams[resolvedName],    // 2. Target route defaults
  ...routeParams,                    // 3. Passed params (highest priority)
};
```

### Non-Existent Route

Returns as-is without error:

```typescript
router.forwardState("nonexistent", { id: 1 });
// { name: "nonexistent", params: { id: 1 } }
```

## 4. Plugin Implementation Example

```typescript
// Plugin that adds tracking parameters to all navigations
export function trackingParamsPlugin(router: Router): Plugin {
  const originalForwardState = router.forwardState.bind(router);

  router.forwardState = <P extends Params>(routeName: string, routeParams: P) => {
    const result = originalForwardState(routeName, routeParams);

    // Inject tracking params
    return {
      ...result,
      params: {
        ...result.params,
        _ref: getTrackingRef(),
        _ts: Date.now(),
      } as P,
    };
  };

  return {
    teardown() {
      router.forwardState = originalForwardState;
    },
  };
}
```

```typescript
// Plugin that transforms parameter values
export function paramTransformPlugin(router: Router): Plugin {
  const originalForwardState = router.forwardState.bind(router);

  router.forwardState = <P extends Params>(routeName: string, routeParams: P) => {
    const result = originalForwardState(routeName, routeParams);

    // Transform specific params
    if (result.params.id && typeof result.params.id === "string") {
      result.params.id = result.params.id.toLowerCase();
    }

    return result;
  };

  return {
    teardown() {
      router.forwardState = originalForwardState;
    },
  };
}
```

## 5. Important: Plugin Override Pattern

When overriding `forwardState`:

1. **Bind the original**: `router.forwardState.bind(router)`
2. **Call original first**: Get the resolved name and merged params
3. **Transform result**: Modify params as needed
4. **Restore on teardown**: Essential for clean plugin removal

```typescript
// WRONG - don't skip calling original
router.forwardState = (name, params) => {
  return { name, params: { ...params, injected: true } };
  // Missing: forwarding resolution, defaultParams merge
};

// CORRECT - chain with original
router.forwardState = (name, params) => {
  const result = originalForwardState(name, params);
  return { ...result, params: { ...result.params, injected: true } };
};
```

## 6. Validation and Errors

| Condition | Error |
| --- | --- |
| `routeName` not string | `TypeError: [router.forwardState] Invalid routeName: {type}. Expected string.` |
| `routeParams` not plain object | `TypeError: [router.forwardState] Invalid routeParams: {type}. Expected plain object.` |

## 7. Related Methods

| Method | When to Use |
| --- | --- |
| `navigate()` | Full navigation (calls forwardState internally) |
| `buildPath()` | Build URL (doesn't call forwardState) |
| `updateRoute()` | Configure forwarding via `forwardTo` option |

## 8. Comparison with Other Methods

| Aspect | `forwardState` | `buildState` |
| --- | --- | --- |
| Route existence check | No | Yes |
| Segment metadata | No | Yes |
| Forwarding resolution | Yes | Yes |
| Returns | `SimpleState` | `RouteTreeState \| undefined` |
| Plugin override point | Yes (primary) | No |

---

## Migration from router5

### No Breaking Changes

Method maintains full backward compatibility. Improvements:

- Validation with clear error messages
- Full TypeScript generics
- Static forwarding chains are pre-resolved and cached (O(1) lookup)
- Dynamic `forwardTo` callbacks supported — resolved per-navigation with cycle detection

### New Capability

Forwarding chains are now fully resolved:

```typescript
// router5: forwardMap["old"] = "intermediate" (one level only)
// Real Router: resolvedForwardMap["old"] = "final" (full chain)
```
