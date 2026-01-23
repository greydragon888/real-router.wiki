# router.setRootPath

## 1. Overview

- **What it does**: Sets the root path (base path) for all router routes. All URLs will be built and matched relative to this base path.
- **When to use**:
  - For applications not hosted at domain root (e.g., `/app/`, `/admin/`)
  - For microfrontends with shared router
  - For dynamic base path changes without recreating router

## 2. Signature

```typescript
router.setRootPath(newRootPath: string): void
```

### Usage Examples

```typescript
// Set base path
router.setRootPath("/app");

// Now all paths are built relative to /app
router.buildPath("home"); // "/app/home"
router.buildPath("users.list"); // "/app/users"

// Reset base path
router.setRootPath("");

// Dynamic change
router.setRootPath("/v2");
router.buildPath("home"); // "/v2/home"
```

## 3. Parameters

### `newRootPath` (required)

- **Type**: `string`
- **Purpose**: New root path for the router
- **Allowed values**: Any string (usually starts with `/`)
- **Empty string `""`**: Resets the root path

| Value         | Result of `buildPath("home")` |
| ------------- | ----------------------------- |
| `""`          | `/home`                       |
| `"/app"`      | `/app/home`                   |
| `"/admin/v2"` | `/admin/v2/home`              |

## 4. Return Value

- **Type**: `void`
- Method returns no value

## 5. Side Effects

- **Path storage**: Root path is saved in router's internal storage
- **Tree rebuild**: Route tree is rebuilt with the new root path
- **buildPath impact**: All `buildPath` calls will use the new root path
- **matchPath impact**: Matching will consider the new root path

## 6. Possible Errors

Method does not throw errors in typical usage.

## 7. Related Methods

| Method          | When to use                     |
| --------------- | ------------------------------- |
| `getRootPath()` | Get current root path           |
| `buildPath()`   | Build URL considering root path |
| `matchPath()`   | Match URL considering root path |

## 8. Behavior

### Main Scenarios

- **Root path update**: Affects all subsequent `buildPath` calls
- **getRootPath integration**: `getRootPath()` returns the set value

### Test Examples

```typescript
// Update root path
router.setRootPath("/base");
const path = router.buildPath("home");
expect(path).toBe("/base/home");

// Get current path
expect(router.getRootPath()).toBe("");
router.setRootPath("/base");
expect(router.getRootPath()).toBe("/base");
```

### Guarantees

- Root path change immediately affects `buildPath`
- `getRootPath()` returns the current value
- Empty string resets the root path

---

## Migration from router5

### Version Comparison

|                    | Master                              | Current                          |
| ------------------ | ----------------------------------- | -------------------------------- |
| **Signature**      | `(rootPath) => void`                | `(newRootPath: string): void`    |
| **Implementation** | `router.rootNode.setPath(rootPath)` | Storage in Symbol + tree rebuild |
| **TypeScript**     | JavaScript (no types)               | ✅ Typed parameter               |

### Breaking Changes

No breaking changes.

Method maintains public API compatibility:

- Same signature
- Same effect on `buildPath` and `matchPath`

### Implementation Changes

#### Architectural Changes

| Aspect               | Master               | Current                              | Description                                 |
| -------------------- | -------------------- | ------------------------------------ | ------------------------------------------- |
| **Path storage**     | In `rootNode`        | In Symbol (`ROOT_PATH_SYMBOL`)       | Isolation from RouteNode internal structure |
| **Update mechanism** | `rootNode.setPath()` | Tree rebuild via `createRouteTree()` | Full reconstruction instead of mutation     |
| **Dependency**       | `route-node` API     | `route-tree` API                     | Migration to new routing library            |

#### Was (master)

```typescript
router.setRootPath = (rootPath) => {
  router.rootNode.setPath(rootPath);
};
```

**Characteristics:**

- Delegation to `rootNode.setPath()` — mutation of existing node
- Dependency on internal `route-node` API

#### Now (current)

```typescript
router.setRootPath = (newRootPath): void => {
  routerInternal[ROOT_PATH_SYMBOL] = newRootPath;
  // Rebuild tree with new root path
  setRouteTree(
    router,
    createRouteTree(DEFAULT_ROUTE_NAME, newRootPath, routeDefinitions, {
      skipValidation: true,
    }),
  );
};
```

**Improvements:**

- Explicit root path storage in Symbol (encapsulation)
- Tree rebuild — immutable approach
- `skipValidation: true` — optimization during rebuild (routes already valid)
- TypeScript typing

#### New Functionality

- **`getRootPath()`**: New method to get current root path (absent in master)

### Migration Guide

#### Checklist

- [x] Public API unchanged — no migration required
- [ ] Use new `getRootPath()` if needed to read current path

### Summary

| Category              | Status                              |
| --------------------- | ----------------------------------- |
| Breaking Changes      | ✅ None                             |
| Architectural changes | ✅ Tree rebuild instead of mutation |
| TypeScript            | ✅ Typed parameter                  |
| New methods           | ✅ `getRootPath()`                  |

> **Maximum severity**: ✅ No breaking changes
>
> **Internal implementation changes**:
>
> - Root path stored in Symbol instead of `rootNode`
> - Tree is rebuilt on path change (immutable approach)
> - Migration from `route-node` to `route-tree`
>
> **New method**: `getRootPath()` — allows getting current root path (absent in master)
