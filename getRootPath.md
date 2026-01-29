# router.getRootPath

> Method for plugin authors

## 1. Plugin Use Case

**Primary scenario**: Reading the current root path before modifying it, to enable proper restoration in `teardown()`.

### Why This Method Exists for Plugins

When a plugin needs to modify the root path via `setRootPath()`, it must:

1. Store the original value
2. Modify the root path
3. Restore the original in `teardown()`

**Why this pattern matters**: Plugins should be cleanly removable. After `unsubscribe()`, the router should return to its original state.

### Real Usage: persistent-params-plugin

```typescript
// packages/persistent-params-plugin/src/plugin.ts:129
return (router): Plugin => {
  // Step 1: Store original root path
  const originalRootPath = router.getRootPath();

  // Step 2: Modify with query params
  router.setRootPath(`${basePath}?${newQueryString}`);

  return {
    teardown() {
      // Step 3: Restore original
      router.setRootPath(originalRootPath);
    },
  };
};
```

### When to Use

| Scenario | Use getRootPath? |
| --- | --- |
| Before calling setRootPath | Yes — store for restoration |
| Debugging router state | Yes |
| Building absolute URLs | Yes — combine with buildPath |
| Reading static config | Maybe — depends on use case |

## 2. Signature

```typescript
router.getRootPath(): string
```

### Parameters

None.

### Return Value

- **Type**: `string`
- **Default**: `""` (empty string)
- **After setRootPath**: The value that was set

| Router State | Return Value |
| --- | --- |
| Default (no setRootPath called) | `""` |
| After `setRootPath("/app")` | `"/app"` |
| After `setRootPath("")` | `""` |
| After `setRootPath("?lang")` | `"?lang"` |

## 3. Key Behaviors

### Pure Getter

Method has no side effects — it simply returns the current value:

```typescript
const path1 = router.getRootPath();
const path2 = router.getRootPath();
// path1 === path2 (unless setRootPath called between)
```

### Always Returns String

Never returns `undefined` or `null`:

```typescript
const router = createRouter([]);
console.log(router.getRootPath()); // "" (not undefined)
```

### Reflects setRootPath Changes

```typescript
console.log(router.getRootPath()); // ""

router.setRootPath("/app");
console.log(router.getRootPath()); // "/app"

router.setRootPath("/admin");
console.log(router.getRootPath()); // "/admin"
```

## 4. Plugin Implementation Pattern

Every plugin that modifies root path should follow this pattern:

```typescript
export function myPathPlugin(): PluginFactory {
  return (router): Plugin => {
    // 1. Store original
    const originalRootPath = router.getRootPath();

    // 2. Apply modifications
    router.setRootPath(computeNewPath(originalRootPath));

    return {
      // 3. Restore in teardown
      teardown() {
        router.setRootPath(originalRootPath);
      },
    };
  };
}
```

### Multiple Plugins Example

When multiple plugins modify root path, proper teardown order ensures correct restoration:

```typescript
// Plugin A modifies first
const unsubA = router.usePlugin(pluginA); // "" → "/a"

// Plugin B modifies second
const unsubB = router.usePlugin(pluginB); // "/a" → "/a/b"

// Unsubscribe in reverse order
unsubB(); // "/a/b" → "/a"
unsubA(); // "/a" → ""
```

## 5. Use Cases

### Building Absolute URLs

```typescript
function getAbsoluteUrl(router: Router, routeName: string, params: object) {
  const rootPath = router.getRootPath();
  const routePath = router.buildPath(routeName, params);

  // buildPath already includes rootPath, but for custom logic:
  return `${window.location.origin}${routePath}`;
}
```

### Conditional Logic Based on Current Path

```typescript
export function conditionalPlugin(): PluginFactory {
  return (router): Plugin => {
    const currentRoot = router.getRootPath();

    if (currentRoot.startsWith("/admin")) {
      // Admin-specific plugin behavior
    }

    return {};
  };
}
```

### Debugging and Logging

```typescript
export function loggingPlugin(): PluginFactory {
  return (router): Plugin => {
    console.log("Router root path:", router.getRootPath());

    return {
      onTransitionSuccess(toState) {
        console.log(`Navigation: ${router.getRootPath()}${toState.path}`);
      },
    };
  };
}
```

## 6. Related Methods

| Method | When to Use |
| --- | --- |
| `buildPath()` | Build URL (includes root path) |

## 7. Comparison with setRootPath

| Aspect | `getRootPath()` | `setRootPath()` |
| --- | --- | --- |
| Operation | Read | Write |
| Side effects | None | Rebuilds route tree |
| Return value | Current root path | `void` |
| Called typically | Before setRootPath | To modify |

---

## Migration from router5

### New Method

This method is **new** in Real Router. In router5, accessing root path required internal API:

```typescript
// router5 (internal, undocumented)
const path = router.rootNode.path;

// Real Router (public API)
const path = router.getRootPath();
```

### Benefits

| Aspect | router5 | Real Router |
| --- | --- | --- |
| API stability | Internal, may change | Public, stable |
| Type safety | `any` | `string` |
| Encapsulation | Violated | Maintained |

### Migration Example

```typescript
// Before (router5)
const originalPath = router.rootNode.path;
router.rootNode.setPath("/new");
// ... later
router.rootNode.setPath(originalPath);

// After (Real Router)
const originalPath = router.getRootPath();
router.setRootPath("/new");
// ... later
router.setRootPath(originalPath);
```
