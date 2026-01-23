# router.buildState

## 1. Overview

- **What it does**: Creates a route state from name and parameters with full segment metadata. Resolves forwarding, applies `defaultParams`, and returns state with information about parameter types (URL vs query).
- **When to use**:
  - For programmatic building of complete route state with metadata
  - Before navigation to check route existence
  - To get information about parameter types for each segment

## 2. Signature

```typescript
router.buildState<P extends Params = Params>(
  routeName: string,
  routeParams: P
): RouteTreeState<P> | undefined
```

### Types

```typescript
type Params = Record<string, unknown>;

interface RouteTreeState<P extends Params = Params> {
  name: string;
  params: P;
  meta: RouteTreeStateMeta;
}

// Segment metadata: which parameters from URL, which from query
type RouteTreeStateMeta = Record<string, ParamTypeMap>;
type ParamTypeMap = Record<string, "url" | "query">;
```

### Usage Examples

```typescript
// Building state for existing route
const state = router.buildState("users.view", { id: "123" });
if (state) {
  console.log(state.name); // "users.view"
  console.log(state.params); // { id: "123" }
  console.log(state.meta); // { "users": {}, "users.view": { id: "url" } }
}

// Checking route existence
const state = router.buildState("unknown.route", {});
if (!state) {
  console.log("Route does not exist");
}

// With forwarding — get resolved route
router.forward("old-users", "users");
const state = router.buildState("old-users", { id: "1" });
// state.name === "users" (resolved via forward)

// Metadata shows parameter source
// Config: { name: "items", path: "/items/:id?page" }
const state = router.buildState("items", { id: "5", page: "2" });
// state.meta = { "items": { id: "url", page: "query" } }
```

## 3. Parameters

### `routeName` (required)

- **Type**: `string`
- **Purpose**: Route name (may contain forwarding)
- **Allowed values**: Any string (existence check returns `undefined`)
- **On error**: `TypeError` — `[router.buildState] Invalid routeName: {type}. Expected string.`

### `routeParams` (required)

- **Type**: `P extends Params`
- **Purpose**: Route parameters
- **Allowed values**: Plain object (`Record<string, unknown>`)
- **On error**: `TypeError` — `[router.buildState] Invalid routeParams: {type}. Expected plain object.`

### Generic Types

| Parameter | Default  | Description                                                    |
| --------- | -------- | -------------------------------------------------------------- |
| `P`       | `Params` | Parameters type. **Must include fields from `defaultParams`!** |

## 4. Return Value

- **Type**: `RouteTreeState<P> | undefined`
- **Successful result** (`RouteTreeState<P>`):
  - `name`: Final route name after forwarding resolution
  - `params`: Merged parameters (defaultParams + routeParams)
  - `meta`: Segment metadata with parameter type information
- **Unsuccessful result** (`undefined`):
  - Route not found in route tree

### Meta Structure

```typescript
// Example for route "users.profile" with path "/users/:userId/profile?tab"
meta = {
  users: {
    userId: "url", // Parameter from URL path
  },
  "users.profile": {
    tab: "query", // Parameter from query string
  },
};
```

## 5. Side Effects

The method has no side effects — it's a pure function.

## 6. Possible Errors

| Condition                      | Error Type  | Message                                                                   |
| ------------------------------ | ----------- | ------------------------------------------------------------------------- |
| `routeName` not string         | `TypeError` | `[router.buildState] Invalid routeName: {type}. Expected string.`         |
| `routeParams` not plain object | `TypeError` | `[router.buildState] Invalid routeParams: {type}. Expected plain object.` |

### Error Examples

```typescript
// Invalid routeName
router.buildState(123, {});
// TypeError: [router.buildState] Invalid routeName: number (123). Expected string.

router.buildState(null, {});
// TypeError: [router.buildState] Invalid routeName: null. Expected string.

// Invalid routeParams
router.buildState("home", "invalid");
// TypeError: [router.buildState] Invalid routeParams: string ("invalid"). Expected plain object.

router.buildState("home", () => {});
// TypeError: [router.buildState] Invalid routeParams: function. Expected plain object.
```

## 7. Related Methods

| Method           | When to use                                                       |
| ---------------- | ----------------------------------------------------------------- |
| `forwardState()` | Only forwarding resolution and defaultParams (no existence check) |
| `makeState()`    | Creating state without forwarding resolution and without meta     |
| `matchPath()`    | Getting state from URL path                                       |
| `navigate()`     | Navigation (uses buildState internally)                           |

### State Building Methods Comparison

| Method           | Forwarding | defaultParams | Existence Check | Meta |
| ---------------- | ---------- | ------------- | --------------- | ---- |
| `makeState()`    | No         | Yes           | No              | No   |
| `forwardState()` | Yes        | Yes           | No              | No   |
| `buildState()`   | Yes        | Yes           | Yes             | Yes  |

## 8. Behavior

### Main Scenarios

- **Existing route**: Returns state with name, params and meta
- **Non-existent route**: Returns `undefined`

### Test Examples

```typescript
// Returns state for existing route
const state = router.buildState("home", {});
expect(state?.name).toBe("home");
expect(state?.params).toStrictEqual({});

// Returns undefined for non-existent route
const state = router.buildState("unknown.route", {});
expect(state).toBe(undefined);
```

### Argument Validation

```typescript
// TypeError for invalid routeName
expect(() => router.buildState(123 as unknown as string, {})).toThrowError(
  TypeError,
);
expect(() => router.buildState(null as unknown as string, {})).toThrowError(
  /Invalid routeName/,
);

// TypeError for invalid routeParams
expect(() => router.buildState("home", "invalid" as never)).toThrowError(
  TypeError,
);
expect(() => router.buildState("home", (() => {}) as never)).toThrowError(
  /Invalid routeParams/,
);
```

### Edge Cases

- **Non-existent route**: Returns `undefined` (doesn't throw error)
- **Forwarding**: Fully resolved, final route is returned
- **Empty routeParams `{}`**: Only defaultParams in result
- **Meta for each segment**: Contains parameter type information

### Guarantees

- Pure function without side effects
- Forwarding is fully resolved
- defaultParams merged with routeParams
- Meta contains parameter type info for each segment
- Argument validation before execution
- `undefined` for non-existent routes (without error)

---

## Migration from router5

### Version Comparison

|                           | router5 (master)                            | Real Router (current)                                                      |
| ------------------------- | ------------------------------------------- | -------------------------------------------------------------------------- |
| **Signature**             | `(routeName, routeParams) => State \| null` | `<P>(routeName: string, routeParams: P) => RouteTreeState<P> \| undefined` |
| **Typing**                | JavaScript (no types)                       | TypeScript with generics                                                   |
| **Validation**            | No                                          | `isString()`, `isParams()`                                                 |
| **Return when not found** | `null`                                      | `undefined`                                                                |
| **Return type**           | `State` (via rootNode.buildState)           | `RouteTreeState` (via createRouteState)                                    |

### Breaking Changes

| Severity | What Changed          | Was                      | Now                          | Impact                            |
| -------- | --------------------- | ------------------------ | ---------------------------- | --------------------------------- |
| MEDIUM   | Return when not found | `null`                   | `undefined`                  | Code `if (state === null)` breaks |
| LOW      | Return type           | `State`                  | `RouteTreeState`             | Different meta structure          |
| LOW      | Argument validation   | Fails with unclear error | TypeError with clear message | Improvement                       |

### Examples

```typescript
// Code that may break
const state = router.buildState("users", {});
if (state === null) {
  // Now undefined!
  console.log("Not found");
}

// Code after migration
const state = router.buildState("users", {});
if (!state) {
  // Works with both null AND undefined
  console.log("Not found");
}

// Or explicit check
if (state === undefined) {
  console.log("Not found");
}
```

### Migration Checklist

- [ ] Replace checks `=== null` with `=== undefined` or `!state`
- [ ] Update return types from `State | null` to `RouteTreeState<P> | undefined`
- [ ] Check usage of `state.meta` — structure changed

### Migration Example

```typescript
// Was
function checkRoute(name: string): State | null {
  return router.buildState(name, {});
}

if (checkRoute("users") === null) {
  console.log("Not found");
}

// Now
function checkRoute(name: string): RouteTreeState | undefined {
  return router.buildState(name, {});
}

if (!checkRoute("users")) {
  // Or === undefined
  console.log("Not found");
}
```
