# router.forwardState

## 1. Overview

- **What it does**: Resolves route forwarding and merges `defaultParams`. If a route has `forwardTo`, returns the target route with merged parameters from both routes.
- **When to use**:
  - Internally by navigation system to resolve forwarding
  - When programmatically building states with forwarding consideration
  - To get the final route name after the forwardTo chain

## 2. Signature

```typescript
router.forwardState<P extends Params = Params>(
  routeName: string,
  routeParams: P
): SimpleState<P>
```

### Types

```typescript
type Params = Record<string, unknown>;

interface SimpleState<P extends Params = Params> {
  name: string;
  params: P;
}
```

### Usage Examples

```typescript
// Without forwarding — returns the same route
const state = router.forwardState("home", { id: 1 });
// { name: "home", params: { id: 1 } }

// With forwarding and defaultParams
// Configuration:
// { name: "old-users", forwardTo: "users" }
// defaultParams: { "old-users": { legacy: true }, "users": { page: 1 } }

router.forward("old-users", "users");
const state = router.forwardState("old-users", { filter: "active" });
// {
//   name: "users",
//   params: { legacy: true, page: 1, filter: "active" }
// }
// Merge: defaultParams["old-users"] + defaultParams["users"] + routeParams

// Forwarding chain
// old-route → intermediate → final
router.forward("old-route", "intermediate");
router.forward("intermediate", "final");
const state = router.forwardState("old-route", {});
// { name: "final", params: { ... } }
```

## 3. Parameters

### `routeName` (required)

- **Type**: `string`
- **Purpose**: Source route name (may have `forwardTo`)
- **Allowed values**: Any string
- **On error**: `TypeError` — `[router.forwardState] Invalid routeName: {type}. Expected string.`

### `routeParams` (required)

- **Type**: `P extends Params`
- **Purpose**: Route parameters
- **Allowed values**: Plain object (`Record<string, unknown>`)
- **On error**: `TypeError` — `[router.forwardState] Invalid routeParams: {type}. Expected plain object.`

### Generic Types

| Parameter | Default  | Description                                                                   |
| --------- | -------- | ----------------------------------------------------------------------------- |
| `P`       | `Params` | Parameters type. **Must include fields from `defaultParams` of both routes!** |

## 4. Return Value

- **Type**: `SimpleState<P>`
- **Structure**:
  - `name`: Final route name after resolving the entire `forwardTo` chain
  - `params`: Merged parameters in priority order:
    1. `defaultParams[routeName]` (source route)
    2. `defaultParams[resolvedName]` (target route)
    3. `routeParams` (passed parameters) — **highest priority**

### Parameter Merge Order

```typescript
params = {
  ...defaultParams[routeName], // 1. defaultParams of source route
  ...defaultParams[resolvedName], // 2. defaultParams of target route
  ...routeParams, // 3. Passed parameters (priority)
};
```

## 5. Side Effects

The method has no side effects — it's a pure function.

## 6. Possible Errors

| Condition                      | Error Type  | Message                                                                     |
| ------------------------------ | ----------- | --------------------------------------------------------------------------- |
| `routeName` not string         | `TypeError` | `[router.forwardState] Invalid routeName: {type}. Expected string.`         |
| `routeParams` not plain object | `TypeError` | `[router.forwardState] Invalid routeParams: {type}. Expected plain object.` |

### Error Examples

```typescript
// Invalid routeName
router.forwardState(123, {});
// TypeError: [router.forwardState] Invalid routeName: number (123). Expected string.

router.forwardState(null, {});
// TypeError: [router.forwardState] Invalid routeName: null. Expected string.

// Invalid routeParams
router.forwardState("home", "invalid");
// TypeError: [router.forwardState] Invalid routeParams: string ("invalid"). Expected plain object.

router.forwardState("home", () => {});
// TypeError: [router.forwardState] Invalid routeParams: function. Expected plain object.
```

## 7. Related Methods

| Method         | When to use                                   |
| -------------- | --------------------------------------------- |
| `forward()`    | Setting up forwarding between routes          |
| `buildState()` | Creating complete state with segment metadata |
| `makeState()`  | Creating state without forwarding resolution  |
| `navigate()`   | Navigation (uses forwardState internally)     |

## 8. Behavior

### Main Scenarios

- **Without forwarding**: Returns the source route with the same parameters
- **With forwarding**: Returns the target route with merged defaultParams
- **Forwarding chain**: Fully resolved to the final route

### Test Examples

```typescript
// Returns the same route if no forwarding
const state = router.forwardState("home", { id: 1 });
expect(state.name).toBe("home");
expect(state.params.id).toBe(1);

// Forwarding with defaultParams merge
router.forward("home", "admin");
getConfig(router).defaultParams.home = { a: 1 };
getConfig(router).defaultParams.admin = { b: 2 };

const state = router.forwardState("home", { c: 3 });
expect(state.name).toBe("admin");
expect(state.params).toStrictEqual({ a: 1, b: 2, c: 3 });
```

### Argument Validation

```typescript
// TypeError for invalid routeName
expect(() => router.forwardState(123 as any, {})).toThrowError(TypeError);
expect(() => router.forwardState(null as any, {})).toThrowError(
  /Invalid routeName/,
);

// TypeError for invalid routeParams
expect(() => router.forwardState("home", "invalid" as any)).toThrowError(
  TypeError,
);
expect(() => router.forwardState("home", (() => {}) as any)).toThrowError(
  /Invalid routeParams/,
);
```

### Edge Cases

- **Non-existent route**: Returns as-is (without error)
- **Non-existent forward target**: Returns the source name
- **Empty routeParams `{}`**: Only defaultParams are merged
- **Forwarding chain**: Resolved to final route (cached)

### Guarantees

- Pure function without side effects
- Forwarding chain is fully resolved
- defaultParams are merged in correct priority order
- routeParams have highest priority
- Argument validation before execution
- Cached resolved forward map (O(1) lookup)

---

## Migration from router5

### Version Comparison

|                          | router5 (master)                               | Real Router (current)                                      |
| ------------------------ | ---------------------------------------------- | ---------------------------------------------------------- |
| **Signature**            | `(routeName, routeParams) => { name, params }` | `<P>(routeName: string, routeParams: P) => SimpleState<P>` |
| **Typing**               | JavaScript (no types)                          | TypeScript with generics                                   |
| **Validation**           | No                                             | `isString()`, `isParams()`                                 |
| **forwardMap access**    | `router.config.forwardMap`                     | `getResolvedForwardMap(router)` (cached)                   |
| **defaultParams access** | `router.config.defaultParams`                  | `getConfig(router).defaultParams`                          |

### Breaking Changes

| Severity | What Changed        | Was                      | Now                          | Impact      |
| -------- | ------------------- | ------------------------ | ---------------------------- | ----------- |
| LOW      | Argument validation | Fails with unclear error | TypeError with clear message | Improvement |

**Note:** All changes are backward compatible and improve behavior.

### Implementation Changes

**Implementation issues in master branch:**

- **No validation**: Invalid arguments cause unclear errors
- **Direct config access**: Violates encapsulation, doesn't use caching
- **No chain resolution**: `forwardMap[routeName]` doesn't resolve chain `A → B → C`
- **No typing**: JavaScript without types

#### New Functionality

| Change                     | Description                                                      |
| -------------------------- | ---------------------------------------------------------------- |
| **routeName validation**   | `isString()` with clear error message                            |
| **routeParams validation** | `isParams()` — checks for plain object                           |
| **TypeScript generics**    | `<P extends Params>` for parameter typing                        |
| **Cached forwardMap**      | `getResolvedForwardMap()` — O(1) lookup with pre-resolved chains |
| **Encapsulation**          | `getConfig()` instead of direct `router.config` access           |

#### Forwarding Chain Resolution

| Version     | Behavior                                                              |
| ----------- | --------------------------------------------------------------------- |
| **Master**  | `forwardMap[routeName]` — only one level                              |
| **Current** | `resolvedForwardMap` — fully resolved chain (A → B → C becomes A → C) |

```typescript
// Master: requires multiple lookups
// old → intermediate → final
forwardMap["old"] = "intermediate";
forwardMap["intermediate"] = "final";
// forwardMap["old"] returns "intermediate", not "final"

// Current: single lookup
resolvedForwardMap["old"] = "final"; // Pre-resolved
```

### Migration Guide

No migration required — all changes are backward compatible.

#### New Capabilities

```typescript
// ✨ Validation with clear errors
router.forwardState(123, {});
// TypeError: [router.forwardState] Invalid routeName: number (123). Expected string.

router.forwardState("home", "invalid");
// TypeError: [router.forwardState] Invalid routeParams: string ("invalid"). Expected plain object.

// ✨ Full typing
interface UserParams {
  id: string;
  page?: number;
}
const state = router.forwardState<UserParams>("old-users", { id: "123" });
// state.params is typed as UserParams

// ✨ Forwarding chains are automatically resolved
router.forward("a", "b");
router.forward("b", "c");
router.forwardState("a", {}); // { name: "c", params: {...} }
```

### Summary

| Category          | Status                             |
| ----------------- | ---------------------------------- |
| Breaking Changes  | None (behavior improvements)       |
| New validation    | `isString()`, `isParams()`         |
| New functionality | Caching, chain resolution          |
| Optimizations     | O(1) lookup via resolvedForwardMap |
| TypeScript        | Full typing with generics          |

> **Maximum severity**: NONE
>
> All changes improve method behavior:
>
> - Argument validation with clear error messages
> - Full forwarding chain resolution (A → B → C → ... → Z)
> - Caching for O(1) lookup
> - Full TypeScript typing
