# getPluginApi().getRootPath

## 1. Overview

- **What it does**: Returns the current root path prefix used for URL matching and building.
- **When to use**:
  - Before calling `setRootPath` -- store the original value for restoration in `teardown()`
  - Debugging router state
  - Building absolute URLs by combining with `buildPath`

## 2. Signature

```typescript
import { getPluginApi } from "@real-router/core/api";

const api = getPluginApi(router);
api.getRootPath(): string
```

## 3. Parameters

None.

## 4. Return Value

- **Type**: `string`
- **Default**: `""` (empty string)
- **After setRootPath**: The value that was set

| Router State                    | Return Value |
| ------------------------------- | ------------ |
| Default (no setRootPath called) | `""`         |
| After `setRootPath("/app")`     | `"/app"`     |
| After `setRootPath("")`         | `""`         |
| After `setRootPath("?lang")`    | `"?lang"`    |

## 5. Possible Errors

None. This is a pure getter with no validation and no disposed check.

## 6. Related Methods

| Method                                      | When to Use                    |
| ------------------------------------------- | ------------------------------ |
| [getPluginApi().setRootPath](./setRootPath) | Modify the root path           |
| [buildPath](./buildPath)                    | Build URL (includes root path) |

## 7. Behavior

### Pure Getter

Method has no side effects -- it simply returns the current value:

```typescript
const path1 = api.getRootPath();
const path2 = api.getRootPath();
// path1 === path2 (unless setRootPath called between)
```

### Always Returns String

Never returns `undefined` or `null`:

```typescript
const router = createRouter([]);
const api = getPluginApi(router);
console.log(api.getRootPath()); // "" (not undefined)
```

### Reflects setRootPath Changes

```typescript
console.log(api.getRootPath()); // ""

api.setRootPath("/app");
console.log(api.getRootPath()); // "/app"

api.setRootPath("/admin");
console.log(api.getRootPath()); // "/admin"
```

### Plugin Implementation Pattern

Every plugin that modifies root path should follow this pattern:

```typescript
import { getPluginApi } from "@real-router/core/api";

const myPlugin = (router) => {
  const api = getPluginApi(router);

  // 1. Store original
  const originalRootPath = api.getRootPath();

  // 2. Apply modifications
  api.setRootPath(computeNewPath(originalRootPath));

  return {
    // 3. Restore in teardown
    teardown() {
      api.setRootPath(originalRootPath);
    },
  };
};
```

---

## Migration from router5

### New Method

This method is **new** in Real Router. In router5, accessing root path required internal API:

```typescript
// router5 (internal, undocumented)
const path = router.rootNode.path;

// Real Router (public API)
const api = getPluginApi(router);
const path = api.getRootPath();
```

### Benefits

| Aspect        | router5              | Real Router    |
| ------------- | -------------------- | -------------- |
| API stability | Internal, may change | Public, stable |
| Type safety   | `any`                | `string`       |
| Encapsulation | Violated             | Maintained     |

### Migration Example

```typescript
// Before (router5)
const originalPath = router.rootNode.path;
router.rootNode.setPath("/new");
// ... later
router.rootNode.setPath(originalPath);

// After (Real Router)
const api = getPluginApi(router);
const originalPath = api.getRootPath();
api.setRootPath("/new");
// ... later
api.setRootPath(originalPath);
```
