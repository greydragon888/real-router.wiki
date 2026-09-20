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
interface State<
  P extends Params = Params,
  S extends SearchParams = SearchParams,
> {
  name: string;
  params: P;   // path channel
  search: S;   // query channel
  path: string;
}

type Params = Record<string, unknown>;
```

### Usage Examples

```typescript
import { getPluginApi } from "@real-router/core/api";
const pluginApi = getPluginApi(router);
// Route "users" is "/users/:id?page" — `id` is a path slot, `page` a query param
const state1 = pluginApi.makeState("users", { id: "1" }, { page: "1" });
const state2 = pluginApi.makeState("users", { id: "1" }, { page: "2" });
router.areStatesEqual(state1, state2); // true — the query channel is not consulted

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
- **On error**: `TypeError` — `[router.areStatesEqual] Invalid state1: {type}. Expected State object.` — the code numbers the argument, so state2 reports Invalid state2

### `state2` (required)

- **Type**: `State | null | undefined`
- **Purpose**: Second state for comparison
- **Allowed values**: Same as `state1`
- **On error**: `TypeError` — same as `state1`

### `ignoreQueryParams` (optional)

- **Type**: `boolean`
- **Default**: `true`
- **Purpose**: Determines which parameters to compare

| Value            | Behavior                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `true` (default) | Only the route's **declared path slots** are compared. `state.search` is not consulted at all, and a key sitting in `params` that the route does not declare as a slot is not compared either |
| `false`          | Both channels are compared in full — `params` and `search`, by keys and values                     |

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
3. **params** (ignoreQueryParams=true): only the names the route declares as path slots are looked up in `params`; everything else — including the whole `search` channel — is skipped
4. **both channels** (ignoreQueryParams=false): `params` and `search` are each compared by keys and values, and a key count mismatch on either side is enough to answer `false`
5. **which keys count**: only a bag's **own enumerable** keys. A parameter reached through the prototype chain, or defined as non-enumerable, is not input and takes no part in the answer — on either arm. So two states whose own parameters are disjoint are never equal, however their bags are layered, and the answer does not depend on which side you pass first. Matters only for a hand-built `State`: everything the router produces already carries plain own keys
6. **values**: compared by the form they print into the URL, not by `===`. The URL direction parses (`?page=2` → `2`, `?a=1&a=2` → `[1, 2]`, a path slot decodes to a string), an intent keeps the caller's values — so a state built from `{ page: "2" }` equals the state matched from its own `/x?page=2`. `string` / `number` / `boolean` compare by printed form, arrays element-wise, a singleton array against its scalar (`["1"]` ≡ `1`); `null`, `undefined` and objects stay strict, since they print differently (`?a` vs `?a=` vs nothing)

## 5. Side Effects

The method has no side effects — it's a pure function.

## 6. Possible Errors

| Condition                                    | Error Type  | Message                                                                   |
| -------------------------------------------- | ----------- | ------------------------------------------------------------------------- |
| `state1` invalid object (not null/undefined) | `TypeError` | `[router.areStatesEqual] Invalid state1: {type}. Expected State object.` |
| `state2` invalid object (not null/undefined) | `TypeError` | `[router.areStatesEqual] Invalid state2: {type}. Expected State object.` |

### Error Examples

```typescript
// Invalid object (not State)
router.areStatesEqual({ foo: "bar" }, validState);
// TypeError: [router.areStatesEqual] Invalid state1: object. Expected State object.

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
const s1 = pluginApi.makeState("home", { id: 1 }, undefined, "/home");
const s2 = pluginApi.makeState("home", { id: 1 }, undefined, "/home");
expect(router.areStatesEqual(s1, s2)).toBe(true);

// false for different names
const s1 = pluginApi.makeState("home", {}, undefined, "/home");
const s2 = pluginApi.makeState("admin", {}, undefined, "/admin");
expect(router.areStatesEqual(s1, s2)).toBe(false);

// false for different URL parameters
const s1 = pluginApi.makeState("items", { id: 1 }, undefined, "/items/1");
const s2 = pluginApi.makeState("items", { id: 2 }, undefined, "/items/2");
expect(router.areStatesEqual(s1, s2, true)).toBe(false);

// true when the differing key is not a declared path slot of the route
// ("home" is "/home" — it declares none, so nothing is compared but the name)
const s1 = pluginApi.makeState("home", { id: 1 });
const s2 = pluginApi.makeState("home", { id: 2 });
expect(router.areStatesEqual(s1, s2)).toBe(true);

// Comparison with undefined
expect(router.areStatesEqual(undefined, undefined)).toBe(true);
expect(router.areStatesEqual(state, undefined)).toBe(false);
expect(router.areStatesEqual(undefined, state)).toBe(false);
```

### ignoreQueryParams=false

```typescript
import { getPluginApi } from "@real-router/core/api";
const pluginApi = getPluginApi(router);
// With ignoreQueryParams=false BOTH channels are compared
const s1 = pluginApi.makeState("users", { id: "1" }, { page: "1" });
const s2 = pluginApi.makeState("users", { id: "1" }, { page: "1" });
expect(router.areStatesEqual(s1, s2, false)).toBe(true);

const s3 = pluginApi.makeState("users", { id: "1" }, { page: "2" });
expect(router.areStatesEqual(s1, s3, false)).toBe(false); // query differs

// Values are compared by printed form, so provenance does not matter
const s4 = pluginApi.makeState("users", { id: 1 }, { page: 1 });
expect(router.areStatesEqual(s2, s4, false)).toBe(true); // "1" ≡ 1
```

### Non-existent Routes

```typescript
import { getPluginApi } from "@real-router/core/api";
const pluginApi = getPluginApi(router);
// For non-existent routes getUrlParams returns []
const s1 = pluginApi.makeState("unknown.route", { x: 1 }, undefined, "/unknown");
const s2 = pluginApi.makeState("unknown.route", { x: 2 }, undefined, "/unknown");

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
- Values are compared by the form they print into the URL, never by `===` — in **both** branches
