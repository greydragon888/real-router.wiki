# router.areStatesEqual

## 1. Overview

- **What it does**: Compares two states for equality. By default, compares only URL path parameters (ignoring query parameters), which matches typical navigation behavior.
- **When to use**:
  - To determine if the route has changed
  - In plugins to check if transition is needed
  - When implementing custom navigation logic
  - To compare current state with previous state

## 2. Signature

```typescript
router.areStatesEqual(
  state1: State | null | undefined,
  state2: State | null | undefined,
  ignoreQueryParams?: boolean
): boolean
```

### Types

```typescript
interface State<P extends Params = Params> {
  name: string;
  params: P;
  path: string;
}

type Params = Record<string, unknown>;
```

### Usage Examples

```typescript
import { getPluginApi } from "@real-router/core/api";
const pluginApi = getPluginApi(router);
// Basic comparison — query parameters are ignored
const state1 = pluginApi.makeState("users", { id: "1", page: "1" }, "/users/1");
const state2 = pluginApi.makeState("users", { id: "1", page: "2" }, "/users/1");
router.areStatesEqual(state1, state2); // true (page is a query param)

// Comparison considering all parameters
router.areStatesEqual(state1, state2, false); // false

// Comparison with undefined/null
router.areStatesEqual(undefined, undefined); // true
router.areStatesEqual(state1, undefined); // false
router.areStatesEqual(null, null); // true

// In a plugin
router.usePlugin({
  onTransitionStart(toState, fromState) {
    if (router.areStatesEqual(toState, fromState)) {
      // Navigation to same route, can skip
    }
  },
});
```

## 3. Parameters

### `state1` (required)

- **Type**: `State | null | undefined`
- **Purpose**: First state for comparison
- **Allowed values**:
  - Valid `State` object with `name`, `params`, `path` fields
  - `null` or `undefined`
- **On error**: `TypeError` — `[router.areStatesEqual] Invalid state: {type}. Expected State object with name, params, and path properties.`

### `state2` (required)

- **Type**: `State | null | undefined`
- **Purpose**: Second state for comparison
- **Allowed values**: Same as `state1`
- **On error**: `TypeError` — same as `state1`

### `ignoreQueryParams` (optional)

- **Type**: `boolean`
- **Default**: `true`
- **Purpose**: Determines which parameters to compare

| Value            | Behavior                                                      |
| ---------------- | ------------------------------------------------------------- |
| `true` (default) | Only URL path parameters are compared (from route definition) |
| `false`          | All parameters are compared (including query)                 |

## 4. Return Value

- **Type**: `boolean`
- **`true`**:
  - Both states are `null`/`undefined`
  - Same `name` and compared parameters are equal
- **`false`**:
  - One state is `null`/`undefined`, the other is not
  - Different `name`
  - Different values of compared parameters

### Comparison Logic

1. **null/undefined**: Both falsy → `true`, one falsy → `false`
2. **name**: Different names → `false`
3. **params** (ignoreQueryParams=true): Only URL path parameters of the route are compared
4. **params** (ignoreQueryParams=false): All parameters are compared by keys and values — plus the whole `search` (query) channel
5. **values**: compared by the form they print into the URL, not by `===` (#1554). The URL direction parses (`?page=2` → `2`, `?a=1&a=2` → `[1, 2]`, a path slot decodes to a string), an intent keeps the caller's values — so a state built from `{ page: "2" }` equals the state matched from its own `/x?page=2`. `string` / `number` / `boolean` compare by printed form, arrays element-wise, a singleton array against its scalar (`["1"]` ≡ `1`); `null`, `undefined` and objects stay strict, since they print differently (`?a` vs `?a=` vs nothing)

## 5. Side Effects

The method has no side effects — it's a pure function.

## 6. Possible Errors

| Condition                                    | Error Type  | Message                                                                   |
| -------------------------------------------- | ----------- | ------------------------------------------------------------------------- |
| `state1` invalid object (not null/undefined) | `TypeError` | `[router.areStatesEqual] Invalid state: {type}. Expected State object...` |
| `state2` invalid object (not null/undefined) | `TypeError` | `[router.areStatesEqual] Invalid state: {type}. Expected State object...` |

### Error Examples

```typescript
// Invalid object (not State)
router.areStatesEqual({ foo: "bar" }, validState);
// TypeError: [router.areStatesEqual] Invalid state: object. Expected State object...

// String instead of State
router.areStatesEqual(validState, "invalid");
// TypeError: [router.areStatesEqual] Invalid state: string ("invalid"). Expected State object...

// null/undefined do NOT throw error
router.areStatesEqual(null, null); // OK → true
router.areStatesEqual(undefined, state); // OK → false
```

## 7. Related Methods

| Method               | When to use                       |
| -------------------- | --------------------------------- |
| `getState()`         | Get current state for comparison  |
| `getPreviousState()` | Get previous state for comparison |
| `isActiveRoute()`    | Check if route is active          |

## 8. Behavior

### Main Scenarios

- **Same states**: Returns `true`
- **Different route names**: Returns `false`
- **Different URL parameters**: Returns `false`
- **Different query parameters**: Returns `true` (ignored by default)
- **null/undefined**: Both falsy → `true`, one falsy → `false`

### Test Examples

```typescript
import { getPluginApi } from "@real-router/core/api";
const pluginApi = getPluginApi(router);
// true for same name and params
const s1 = pluginApi.makeState("home", { id: 1 }, "/home");
const s2 = pluginApi.makeState("home", { id: 1 }, "/home");
expect(router.areStatesEqual(s1, s2)).toBe(true);

// false for different names
const s1 = pluginApi.makeState("home", {}, "/home");
const s2 = pluginApi.makeState("admin", {}, "/admin");
expect(router.areStatesEqual(s1, s2)).toBe(false);

// false for different URL parameters
const s1 = pluginApi.makeState("items", { id: 1 }, "/items/1");
const s2 = pluginApi.makeState("items", { id: 2 }, "/items/2");
expect(router.areStatesEqual(s1, s2, true)).toBe(false);

// true for different query parameters (ignored by default)
const s1 = pluginApi.makeState("home", { id: 1 }, "/home");
const s2 = pluginApi.makeState("home", { id: 2 }, "/home");
expect(router.areStatesEqual(s1, s2)).toBe(true); // id is query param for home

// Comparison with undefined
expect(router.areStatesEqual(undefined, undefined)).toBe(true);
expect(router.areStatesEqual(state, undefined)).toBe(false);
expect(router.areStatesEqual(undefined, state)).toBe(false);
```

### ignoreQueryParams=false

```typescript
import { getPluginApi } from "@real-router/core/api";
const pluginApi = getPluginApi(router);
// With ignoreQueryParams=false ALL parameters are compared
const s1 = pluginApi.makeState("home", { foo: "bar", q: "1" }, "/home");
const s2 = pluginApi.makeState("home", { foo: "bar", q: "1" }, "/home");
expect(router.areStatesEqual(s1, s2, false)).toBe(true);

const s3 = pluginApi.makeState("home", { foo: "bar", q: "2" }, "/home");
expect(router.areStatesEqual(s1, s3, false)).toBe(false);
```

### Non-existent Routes

```typescript
import { getPluginApi } from "@real-router/core/api";
const pluginApi = getPluginApi(router);
// For non-existent routes getUrlParams returns []
const s1 = pluginApi.makeState("unknown.route", { x: 1 }, "/unknown");
const s2 = pluginApi.makeState("unknown.route", { x: 2 }, "/unknown");

// ignoreQueryParams=true: no URL params → comparison by name only
expect(router.areStatesEqual(s1, s2, true)).toBe(true);

// ignoreQueryParams=false: all params are compared
expect(router.areStatesEqual(s1, s2, false)).toBe(false);
```

### Argument Validation

```typescript
// TypeError for invalid objects (not null/undefined)
expect(() =>
  router.areStatesEqual({ foo: "bar" } as never, validState),
).toThrowError(TypeError);

// null/undefined are allowed
expect(() => router.areStatesEqual(null, null)).not.toThrowError();
expect(() => router.areStatesEqual(undefined, undefined)).not.toThrowError();
expect(() => router.areStatesEqual(validState, null)).not.toThrowError();
```

### Edge Cases

- **Both `null`**: `true`
- **Both `undefined`**: `true`
- **One falsy, other not**: `false`
- **Non-existent route with ignoreQueryParams=true**: Comparison by `name` only (URL params are empty)
- **Different number of params with ignoreQueryParams=false**: `false`

### Guarantees

- Pure function without side effects
- `null`/`undefined` are handled correctly (don't throw error)
- Invalid objects (not `null`/`undefined` and not `State`) throw `TypeError`
- Query parameters are ignored by default
- Parameter comparison uses strict equality (`===`)

---

## Migration from router5

### Version Comparison

|                    | router5 (master)                                  | Real Router (current)                                                                                              |
| ------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Signature**      | `(state1, state2, ignoreQueryParams?) => boolean` | `(state1: State \| null \| undefined, state2: State \| null \| undefined, ignoreQueryParams?: boolean) => boolean` |
| **Typing**         | JavaScript (no types)                             | TypeScript                                                                                                         |
| **null/undefined** | Crashes with error                                | Correct handling                                                                                                   |
| **Validation**     | No                                                | `validateState()` after null/undefined check                                                                       |
| **getUrlParams**   | Internal function in method                       | Cached external function                                                                                           |
| **Optimization**   | Double getUrlParams call                          | Single call (names are equal)                                                                                      |

### Breaking Changes

| Severity | What Changed            | Was           | Now            | Impact             |
| -------- | ----------------------- | ------------- | -------------- | ------------------ |
| LOW      | null/undefined handling | Error (crash) | `true`/`false` | Code becomes safer |

**Note:** This is an improvement, not a breaking change. Code that previously crashed now works correctly.

### Implementation Changes

**Implementation issues in master branch:**

- Crashes on `null`/`undefined` (no check)
- No State structure validation
- `getUrlParams` called twice for same names
- No `urlParams` caching
- `//@ts-ignore` — bad practice

#### New Functionality

| Change                      | Description                                |
| --------------------------- | ------------------------------------------ |
| **null/undefined handling** | Both falsy → `true`, one falsy → `false`   |
| **State validation**        | `validateState()` for invalid objects      |
| **TypeScript typing**       | Full typing of parameters and return value |
| **urlParams caching**       | `Map<string, string[]>` for repeated calls |
| **Optimization**            | Single `getUrlParams` call instead of two  |

#### Optimizations

- **urlParams caching**: a `Map<string, string[]>` cache of path-param names per route gives O(1) lookups for repeated calls. The cache lives at the routes layer (alongside `getUrlParams`) and is cleared on every route-tree rebuild, so comparisons stay correct after `getRoutesApi(router).replace(...)` and other tree mutations
- **Single getUrlParams call**: Since `state1.name === state2.name` is guaranteed, single call is sufficient
- **Early return**: Quick exit on different names

### Migration Guide

No migration required — all changes are backward compatible and improve behavior.

#### New Capabilities

```typescript
// Now safe to compare with potentially missing states
const current = router.getState();
const previous = router.getPreviousState(); // May be undefined

// Master: crashes if previous is undefined
// Current: correctly returns false
router.areStatesEqual(current, previous);

// Protection from invalid objects
router.areStatesEqual({ invalid: true }, state);
// TypeError: [router.areStatesEqual] Invalid state...
```

#### Potential Behavior Changes

```typescript
// Previously crashed, now works
router.areStatesEqual(null, null); // → true
router.areStatesEqual(undefined, state); // → false

// If code relied on error — needs update
try {
  router.areStatesEqual(null, state);
} catch (e) {
  // Master: reached here
  // Current: NOT reached, returns false
}
```

### Summary

| Category          | Status                                |
| ----------------- | ------------------------------------- |
| Breaking Changes  | None (behavior improvement)           |
| New validation    | `validateState()` for invalid objects |
| New functionality | null/undefined handling               |
| Optimizations     | urlParams caching, single call        |
| TypeScript        | Full typing                           |

> **Maximum severity**: NONE
>
> All changes improve method behavior:
>
> - `null`/`undefined` are now handled correctly (previously crashed)
> - Invalid objects throw clear error
> - Performance improved through caching
> - Full TypeScript typing
