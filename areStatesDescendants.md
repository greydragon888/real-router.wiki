# router.areStatesDescendants

## 1. Overview

- **What it does**: Checks if `childState` is a descendant of `parentState` in the route hierarchy. The descendant must have a name starting with `parentState.name.`, and all parent parameters must match.
- **When to use**:
  - To determine hierarchical relationships between routes
  - When implementing breadcrumbs or navigation menus
- **Status**: **DEPRECATED** — will be removed in the next major version. Use `router.isActiveRoute()` instead.

## 2. Signature

```typescript
router.areStatesDescendants(parentState: State, childState: State): boolean
```

### Types

```typescript
interface State<P extends Params = Params> {
  name: string;
  params: P;
  path: string;
  meta?: StateMeta;
}

type Params = Record<string, unknown>;
```

### Usage Examples

```typescript
// DEPRECATED: Use isActiveRoute() instead

// Checking route hierarchy
const parent = router.makeState("users", { org: "acme" }, "/users");
const child = router.makeState(
  "users.view",
  { org: "acme", id: "123" },
  "/users/123",
);

router.areStatesDescendants(parent, child); // true
// Because:
// - child.name ("users.view") starts with "users."
// - parent.params.org === child.params.org

// Alternative with isActiveRoute()
router.isActiveRoute("users", { org: "acme" }); // Checks against current state
```

## 3. Parameters

### `parentState` (required)

- **Type**: `State`
- **Purpose**: Potential parent route
- **Allowed values**: Valid `State` object with `name`, `params`, `path` fields
- **On error**: `TypeError` — `[areStatesDescendants] Invalid state: {type}. Expected State object with name, params, and path properties.`

### `childState` (required)

- **Type**: `State`
- **Purpose**: Potential child route
- **Allowed values**: Valid `State` object with `name`, `params`, `path` fields
- **On error**: `TypeError` — same as `parentState`

## 4. Return Value

- **Type**: `boolean`
- **`true`**:
  - `childState.name` starts with `parentState.name.` (including the dot)
  - All parameters in `parentState.params` exist in `childState.params` with same values
- **`false`**:
  - `childState.name` doesn't start with `parentState.name.`
  - At least one parent parameter doesn't match the corresponding child parameter

### Check Logic

1. **Name check**: `childState.name.startsWith(parentState.name + ".")`
2. **Parameters check**: All keys in `parentState.params` have same values in `childState.params`

## 5. Side Effects

- **Deprecation warning**: Outputs warning to console on each call:
  ```
  [real-router] areStatesDescendants is deprecated and will be removed in the next major version. Use router.isActiveRoute() instead.
  ```

## 6. Possible Errors

| Condition                | Error Type  | Message                                                                  |
| ------------------------ | ----------- | ------------------------------------------------------------------------ |
| `parentState` is invalid | `TypeError` | `[areStatesDescendants] Invalid state: {type}. Expected State object...` |
| `childState` is invalid  | `TypeError` | `[areStatesDescendants] Invalid state: {type}. Expected State object...` |

### Error Examples

```typescript
// null instead of State
router.areStatesDescendants(null, child);
// TypeError: [areStatesDescendants] Invalid state: null. Expected State object...

// String instead of State
router.areStatesDescendants("invalid", child);
// TypeError: [areStatesDescendants] Invalid state: string ("invalid"). Expected State object...

// Incomplete object
router.areStatesDescendants(parent, { name: "x" });
// TypeError: [areStatesDescendants] Invalid state: object. Expected State object...
```

## 7. Related Methods

| Method             | When to use                                                |
| ------------------ | ---------------------------------------------------------- |
| `isActiveRoute()`  | **Recommended replacement** — checks against current state |
| `areStatesEqual()` | Compare states for equality                                |
| `getState()`       | Get current state                                          |

### Migration to isActiveRoute()

```typescript
// Was (deprecated)
const parent = router.makeState("users", { org: "acme" }, "/users");
const current = router.getState();
router.areStatesDescendants(parent, current);

// Now (recommended)
router.isActiveRoute("users", { org: "acme" });
// Automatically checks against current state
```

## 8. Behavior

### Main Scenarios

- **Descendant extends parent name**: `index` → `index.home` — `true`
- **Names are not hierarchically related**: `home` → `admin.sign-in` — `false`
- **Parameters don't match**: `home{x:1}` → `home.nested{x:2}` — `false`

### Test Examples

```typescript
// true if child extends parent and params match
const parent = router.makeState("index", { x: 1 }, "/");
const child = router.makeState("index.home", { x: 1, y: 2 }, "/home");
expect(router.areStatesDescendants(parent, child)).toBe(true);

// false if child name doesn't extend parent
const parent = router.makeState("home", {}, "/home");
const child = router.makeState("admin.sign-in", {}, "/sign-in");
expect(router.areStatesDescendants(parent, child)).toBe(false);

// false if parent params don't match
const parent = router.makeState("home", { x: 1 }, "/home");
const child = router.makeState("home.nested", { x: 2 }, "/home/nested");
expect(router.areStatesDescendants(parent, child)).toBe(false);
```

### Deprecation Warning

```typescript
// Outputs warning on call
router.areStatesDescendants(parent, child);
// console.warn: "[real-router] areStatesDescendants is deprecated..."
```

### Argument Validation

```typescript
// TypeError for invalid parentState
expect(() => router.areStatesDescendants(null as never, child)).toThrowError(
  TypeError,
);
expect(() =>
  router.areStatesDescendants("invalid" as never, child),
).toThrowError(/Invalid state/);

// TypeError for invalid childState
expect(() => router.areStatesDescendants(parent, null as never)).toThrowError(
  TypeError,
);
expect(() =>
  router.areStatesDescendants(parent, { name: "x" } as never),
).toThrowError(/Invalid state/);
```

### Edge Cases

- **Exact name match**: `home` → `home` — `false` (dot required after)
- **Partial match**: `home` → `homepage` — `false` (dot required)
- **Empty parent params**: Always `true` if names are hierarchical
- **Additional child params**: Allowed (only parent params are checked)

### Guarantees

- Checks hierarchy by names with dot separator
- All parent parameters must match corresponding child parameters
- Validation of both arguments before execution
- Outputs deprecation warning on each call
- Uses `startsWith()` instead of regex (safer from ReDoS)

---

## Migration from router5

### Version Comparison

|                         | router5 (master)                       | Real Router (current)                                |
| ----------------------- | -------------------------------------- | ---------------------------------------------------- |
| **Signature**           | `(parentState, childState) => boolean` | `(parentState: State, childState: State) => boolean` |
| **Typing**              | JavaScript (no types)                  | TypeScript                                           |
| **Validation**          | No                                     | `validateState()` for both arguments                 |
| **Deprecation warning** | No                                     | `console.warn()` on each call                        |
| **Name check**          | `new RegExp('^' + name + '\\.(.*)$')`  | `startsWith(name + '.')` (safer)                     |

### Breaking Changes

| Severity | What Changed        | Was                      | Now                           | Impact        |
| -------- | ------------------- | ------------------------ | ----------------------------- | ------------- |
| LOW      | Argument validation | Fails with unclear error | TypeError with clear message  | Improvement   |
| LOW      | Deprecation warning | No                       | `console.warn()` on each call | Informational |

**Note:** The method is marked as **deprecated** and will be removed in the next major version.

### Implementation Changes

**Implementation issues in master branch:**

- **ReDoS vulnerability**: `new RegExp('^' + parentState.name + '\\.(.*)$')` — if `parentState.name` contains special regex characters, catastrophic backtracking may occur
- **No validation**: Fails with unclear errors on invalid arguments
- **Regex overhead**: RegExp creation on each call

#### New Functionality

| Change                          | Description                          |
| ------------------------------- | ------------------------------------ |
| **Argument validation**         | `validateState()` for both states    |
| **Deprecation warning**         | Informs about need to migrate        |
| **startsWith instead of regex** | Safer (no ReDoS), faster             |
| **TypeScript typing**           | Full typing of parameters and return |

#### Security

- **ReDoS prevention**: `startsWith()` instead of `new RegExp()` — eliminates attack possibility through specially crafted route name
- **Input validation**: State structure validation before use

### Migration Guide

#### Recommended Migration

The method is marked as **deprecated**. Recommended to migrate to `isActiveRoute()`:

```typescript
// Deprecated
const parent = router.makeState("users", { org: "acme" }, "/users");
const current = router.getState();
const isDescendant = router.areStatesDescendants(parent, current);

// Recommended
const isActive = router.isActiveRoute("users", { org: "acme" });
// Automatically checks against current state
// Returns true if current route is descendant of "users"
```

#### If You Need to Compare Two Arbitrary States

```typescript
// If you really need to compare two arbitrary states
// (not with current), you can implement manually:
function areStatesDescendants(parent: State, child: State): boolean {
  if (!child.name.startsWith(parent.name + ".")) {
    return false;
  }
  return Object.keys(parent.params).every(
    (p) => parent.params[p] === child.params[p],
  );
}
```

### Summary

| Category          | Status                               |
| ----------------- | ------------------------------------ |
| Breaking Changes  | None (behavior improvements)         |
| New validation    | `validateState()` for both arguments |
| New functionality | Deprecation warning                  |
| Security          | ReDoS vulnerability eliminated       |
| TypeScript        | Full typing                          |
| Status            | **DEPRECATED**                       |

> **Maximum severity**: NONE
>
> All changes improve security and method behavior:
>
> - Eliminated potential ReDoS vulnerability via `startsWith()`
> - Argument validation with clear error messages
> - Deprecation warning informs about need to migrate
>
> **IMPORTANT**: Method is deprecated. Migrate to `router.isActiveRoute()`.
