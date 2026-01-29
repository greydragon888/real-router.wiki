# router.setRootPath

> Method for plugin authors

## 1. Plugin Use Case

**Primary scenario**: Dynamically modifying the router's base path to include plugin-specific URL components.

### Why This Method Exists for Plugins

Some plugins need to modify the URL structure globally:

- **persistent-params-plugin**: Adds query parameter declarations to the root path
- **Custom base path plugins**: Dynamically change base path based on environment

**Why direct configuration doesn't work**: The root path may need to change at runtime based on plugin configuration, not just at router creation.

### Real Usage: persistent-params-plugin

```typescript
// packages/persistent-params-plugin/src/plugin.ts:129-149
return (router): Plugin => {
  // Store original for restoration
  const originalRootPath = router.getRootPath();

  // Modify root path to include persistent param declarations
  try {
    const { basePath, queryString } = parseQueryString(originalRootPath);
    const newQueryString = buildQueryString(queryString, [...paramNamesSet]);

    // Set new root path with query params
    router.setRootPath(`${basePath}?${newQueryString}`);
    // Result: "" → "?mode&lang" (for params ['mode', 'lang'])
  } catch (error) {
    // Rollback on error
    delete (router)[PLUGIN_MARKER];
    throw new Error(`Failed to update root path: ${error.message}`);
  }

  return {
    teardown() {
      // Restore original root path
      router.setRootPath(originalRootPath);
    },
  };
};
```

### How Root Path Affects URL Building

```typescript
router.setRootPath("");
router.buildPath("users", { id: 1 }); // "/users/1"

router.setRootPath("/app");
router.buildPath("users", { id: 1 }); // "/app/users/1"

router.setRootPath("?mode&lang");
router.buildPath("users", { id: 1 }); // "/users/1?mode&lang"
// persistent-params-plugin fills in the values
```

### When to Use

| Scenario | Use setRootPath? |
| --- | --- |
| Adding global query params | Yes |
| Dynamic base path per environment | Yes |
| Microfrontend path prefixes | Yes |
| Static base path | No — use `createRouter` options |

## 2. Signature

```typescript
router.setRootPath(newRootPath: string): void
```

### Parameters

| Parameter | Type | Purpose |
| --- | --- | --- |
| `newRootPath` | `string` | New root path for the router |

### Common Values

| Value | Effect on `buildPath("users", { id: 1 })` |
| --- | --- |
| `""` | `/users/1` |
| `"/app"` | `/app/users/1` |
| `"/api/v2"` | `/api/v2/users/1` |
| `"?lang"` | `/users/1?lang` |
| `"/app?lang"` | `/app/users/1?lang` |

## 3. Key Behaviors

### Route Tree Rebuild

Setting root path triggers a route tree rebuild:

```typescript
router.setRootPath("/new-base");
// Route tree is reconstructed with new root
// All subsequent buildPath/matchPath use new base
```

### Immediate Effect

Change takes effect immediately for all URL operations:

```typescript
router.setRootPath("/app");
console.log(router.buildPath("home")); // "/app/home"

router.setRootPath("/admin");
console.log(router.buildPath("home")); // "/admin/home"
```

### Empty String Resets

```typescript
router.setRootPath(""); // Reset to default (no prefix)
```

## 4. Plugin Implementation Examples

```typescript
// Plugin that sets base path from environment
export function envBasePathPlugin(router: Router): Plugin {
  const originalRootPath = router.getRootPath();
  const envBasePath = process.env.BASE_PATH || "";

  router.setRootPath(envBasePath);

  return {
    teardown() {
      router.setRootPath(originalRootPath);
    },
  };
}
```

```typescript
// Plugin that adds version prefix
export function versionedPathPlugin(version: string): PluginFactory {
  return (router): Plugin => {
    const originalRootPath = router.getRootPath();

    router.setRootPath(`/v${version}${originalRootPath}`);

    return {
      teardown() {
        router.setRootPath(originalRootPath);
      },
    };
  };
}
```

```typescript
// Plugin that combines base path with query params
export function dynamicBasePlugin(config: { base: string; params: string[] }): PluginFactory {
  return (router): Plugin => {
    const originalRootPath = router.getRootPath();
    const queryPart = config.params.length ? `?${config.params.join("&")}` : "";

    router.setRootPath(`${config.base}${queryPart}`);

    return {
      teardown() {
        router.setRootPath(originalRootPath);
      },
    };
  };
}
```

## 5. Important: Always Restore in Teardown

Plugins that modify root path **must** restore it in `teardown()`:

```typescript
// CORRECT
return (router): Plugin => {
  const originalRootPath = router.getRootPath();
  router.setRootPath("/modified");

  return {
    teardown() {
      router.setRootPath(originalRootPath); // Restore
    },
  };
};

// WRONG - leaves router in modified state after unsubscribe
return (router): Plugin => {
  router.setRootPath("/modified");
  return {};
};
```

## 6. Related Methods

| Method | When to Use |
| --- | --- |
| `buildPath()` | Build URL using current root path |

## 7. Validation

The method doesn't throw errors for string values. Invalid types may cause issues:

```typescript
router.setRootPath("/valid");     // OK
router.setRootPath("");           // OK - resets
router.setRootPath(null as any);  // May cause issues
```

---

## Migration from router5

### No Breaking Changes

Method maintains the same public API. Internal implementation changed:

| Aspect | router5 | Real Router |
| --- | --- | --- |
| Storage | In `rootNode` | In Symbol (encapsulated) |
| Update | Mutation | Tree rebuild (immutable) |
| Get value | `rootNode.path` | `getRootPath()` (new method) |

### New Companion Method

`getRootPath()` is new — allows reading current value without internal access:

```typescript
// router5
const path = router.rootNode.path; // Internal access

// Real Router
const path = router.getRootPath(); // Public API
```
