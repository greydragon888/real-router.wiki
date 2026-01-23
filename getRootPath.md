# router.getRootPath

## 1. Overview

- **What it does**: Returns the current root path (base path) of the router. This is the path relative to which all routes are built and matched.
- **When to use**:
  - To get current application base path
  - For debugging and inspecting router state
  - For conditional logic based on current root path

## 2. Signature

```typescript
router.getRootPath(): string
```

### Usage Examples

```typescript
// Get current root path
const rootPath = router.getRootPath();
console.log(rootPath); // "" (default)

// After setting root path
router.setRootPath("/app");
console.log(router.getRootPath()); // "/app"

// Use for building full URL
const fullUrl = `${window.location.origin}${router.getRootPath()}/home`;

// Conditional logic
if (router.getRootPath() === "/admin") {
  // Admin-specific logic
}
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `string`
- **Empty string `""`**: Root path not set (default)
- **Path string**: Current root path (e.g., `"/app"`, `"/admin/v2"`)

| State                       | Return Value |
| --------------------------- | ------------ |
| Default                     | `""`         |
| After `setRootPath("/app")` | `"/app"`     |
| After `setRootPath("")`     | `""`         |

## 5. Side Effects

Method has no side effects — it's a pure function (getter).

## 6. Possible Errors

Method does not throw errors.

## 7. Related Methods

| Method          | When to use                     |
| --------------- | ------------------------------- |
| `setRootPath()` | Set root path                   |
| `buildPath()`   | Build URL considering root path |
| `matchPath()`   | Match URL considering root path |

### Relationship with setRootPath

```typescript
// getRootPath returns value set via setRootPath
router.setRootPath("/base");
console.log(router.getRootPath()); // "/base"

router.setRootPath("/new");
console.log(router.getRootPath()); // "/new"

router.setRootPath("");
console.log(router.getRootPath()); // ""
```

## 8. Behavior

### Main Scenarios

- **Default**: Returns empty string `""`
- **After setRootPath**: Returns the set value

### Test Examples

```typescript
// Default — empty string
expect(router.getRootPath()).toBe("");

// After setting root path
router.setRootPath("/base");
expect(router.getRootPath()).toBe("/base");
```

### Guarantees

- Always returns string (never `undefined` or `null`)
- Returns current value set via `setRootPath`
- Default is empty string `""`

---

## Migration from router5

**New method.** Absent in master branch.

### Analog in master

In master version, getting root path was done via internal API access:

```typescript
// Master: access via rootNode
const rootPath = router.rootNode.path;
```

**Problems with master approach:**

| Problem           | Description                                   |
| ----------------- | --------------------------------------------- |
| **No public API** | Required access to internal `rootNode`        |
| **Fragility**     | Dependency on internal `route-node` structure |
| **Unsafe**        | Direct access to internal state               |

### Advantages of New Method

| Aspect            | Master (`rootNode.path`) | Current (`getRootPath()`) |
| ----------------- | ------------------------ | ------------------------- |
| **API**           | Internal access          | Explicit public method    |
| **Encapsulation** | ❌ Violated              | ✅ Maintained             |
| **TypeScript**    | `any`                    | ✅ `string`               |
| **Stability**     | Depends on `route-node`  | ✅ Stable API             |

### Migration from master

```typescript
// ❌ Was (master) — access to internal API
const rootPath = router.rootNode.path;

// ✅ Now — public method
const rootPath = router.getRootPath();
```

### Summary

| Category         | Status                                   |
| ---------------- | ---------------------------------------- |
| Breaking Changes | ✅ None (new method)                     |
| Encapsulation    | ✅ Public API instead of internal access |
| TypeScript       | ✅ `string`                              |

> **Maximum severity**: ✅ No breaking changes
>
> This is a **new method** replacing the pattern of accessing `rootNode.path`.
>
> Advantages:
>
> - Explicit public API
> - Encapsulation of internal implementation
> - Type safety via TypeScript
