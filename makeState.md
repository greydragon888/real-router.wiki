# router.makeState

## 1. Overview

- **What it does**: Creates a route state object. Combines passed parameters with route's `defaultParams`, generates path (if not passed), and returns a **frozen** (immutable) state object.
- **When to use**:
  - For programmatic creation of route states
  - When testing the router
  - For SSR hydration
  - When implementing custom navigation

## 2. Signature

```typescript
router.makeState<P extends Params = Params, MP extends Params = Params>(
  name: string,
  params?: P,
  path?: string,
  meta?: StateMetaInput<MP>,
  forceId?: number
): State<P, MP>
```

### Types

```typescript
type Params = Record<string, unknown>;

interface State<P extends Params = Params, MP extends Params = Params> {
  name: string;
  params: P;
  path: string;
  meta?: StateMeta<MP>;
}

interface StateMeta<P extends Params = Params> {
  id: number;
  params: P;
  options: NavigationOptions;
  redirected: boolean;
  source?: string;
}

// StateMetaInput = StateMeta without id (id is generated automatically)
type StateMetaInput<P extends Params = Params> = Omit<StateMeta<P>, "id">;
```

### Usage Examples

```typescript
// Basic example — creating simple state
const state = router.makeState("home", {}, "/home");
// { name: "home", params: {}, path: "/home", meta: undefined }

// With parameters
const userState = router.makeState("users.view", { id: "123" }, "/users/123");
// { name: "users.view", params: { id: "123" }, path: "/users/123" }

// With metadata
const state = router.makeState("home", {}, "/home", {
  params: {},
  options: { reload: true },
  redirected: false,
});
// state.meta.id will be automatically assigned (auto-increment)
// state.meta.options = { reload: true }

// With forced ID (for tests/restoration)
const state = router.makeState(
  "home",
  {},
  "/home",
  { params: {}, options: {}, redirected: false },
  999, // forceId
);
// state.meta.id === 999

// Auto-generation of path via buildPath
const state = router.makeState("users.view", { id: "456" });
// path will be generated: "/users/456"
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name (must exist in router configuration)
- **Allowed values**: Any string
- **On error**: `TypeError` — `[router.makeState] Invalid name: {type}. Expected string.`

### `params` (optional)

- **Type**: `P extends Params` (generic)
- **Default**: `undefined` → only `defaultParams` are used
- **Purpose**: Route parameters
- **Behavior**: Merged with `defaultParams[name]` (passed parameters take priority)
- **Allowed values**: Plain object (`Record<string, unknown>`)
- **On error**: `TypeError` — `[router.makeState] Invalid params: {type}. Expected plain object.`

### `path` (optional)

- **Type**: `string`
- **Default**: Generated via `router.buildPath(name, params)`
- **Purpose**: URL path for state
- **On error**: `TypeError` — `[router.makeState] Invalid path: {type}. Expected string.`

### `meta` (optional)

- **Type**: `StateMetaInput<MP>` (without `id` field)
- **Default**: `undefined`
- **Purpose**: State metadata (navigation options, parameter sources, redirect flag)

| Field        | Type                | Description                                                 |
| ------------ | ------------------- | ----------------------------------------------------------- |
| `params`     | `MP`                | Parameter sources (which params from URL, which from query) |
| `options`    | `NavigationOptions` | Navigation options (`reload`, `replace`, `skipTransition`)  |
| `redirected` | `boolean`           | Whether state was created as result of redirect             |
| `source?`    | `string`            | Navigation source (e.g., `"popstate"`)                      |

### `forceId` (optional)

- **Type**: `number`
- **Default**: Auto-increment ID
- **Purpose**: Forced state ID setting (for tests or state restoration)
- **On error**: `TypeError` — `[router.makeState] Invalid forceId: {type}. Expected number.`

### Generic Types

| Parameter | Default  | Description                                                          |
| --------- | -------- | -------------------------------------------------------------------- |
| `P`       | `Params` | Route parameters type. **Must include fields from `defaultParams`!** |
| `MP`      | `Params` | meta.params type (parameter sources)                                 |

## 4. Return Value

- **Type**: `State<P, MP>`
- **Successful result**: Frozen state object with fields `name`, `params`, `path`, `meta?`
- **Characteristics**:
  - Object is **deeply frozen** (`Object.isFrozen(state) === true`)
  - `params` merged with `defaultParams[name]`
  - `path` generated automatically if not passed
  - `meta.id` assigned automatically (auto-increment) or from `forceId`

## 5. Side Effects

- **Increment stateId**: If `meta` is passed and `forceId` is not specified, internal `stateId` counter increments by 1

## 6. Possible Errors

| Condition                 | Error Type  | Message                                                             |
| ------------------------- | ----------- | ------------------------------------------------------------------- |
| `name` not string         | `TypeError` | `[router.makeState] Invalid name: {type}. Expected string.`         |
| `params` not plain object | `TypeError` | `[router.makeState] Invalid params: {type}. Expected plain object.` |
| `path` not string         | `TypeError` | `[router.makeState] Invalid path: {type}. Expected string.`         |
| `forceId` not number      | `TypeError` | `[router.makeState] Invalid forceId: {type}. Expected number.`      |

### Error Examples

```typescript
// Invalid name
router.makeState(123, {});
// TypeError: [router.makeState] Invalid name: number (123). Expected string.

router.makeState(null, {});
// TypeError: [router.makeState] Invalid name: null. Expected string.

// Invalid params
router.makeState("home", "invalid");
// TypeError: [router.makeState] Invalid params: string ("invalid"). Expected plain object.

router.makeState("home", () => {});
// TypeError: [router.makeState] Invalid params: function. Expected plain object.

// Invalid path
router.makeState("home", {}, 123);
// TypeError: [router.makeState] Invalid path: number (123). Expected string.

// Invalid forceId
router.makeState(
  "home",
  {},
  "/home",
  { params: {}, options: {}, redirected: false },
  "999",
);
// TypeError: [router.makeState] Invalid forceId: string ("999"). Expected number.
```

## 7. Related Methods

| Method                | When to use                                            |
| --------------------- | ------------------------------------------------------ |
| `makeNotFoundState()` | Creating state for 404 (UNKNOWN_ROUTE)                 |
| `buildPath()`         | Generating path from name and params (used internally) |
| `setState()`          | Setting created state as current                       |
| `getState()`          | Getting current state                                  |
| `buildState()`        | Creating state with segment metadata (more low-level)  |

## 8. Behavior

### Main Scenarios

- **Creating basic state**: Returns object with `name`, `params`, `path`
- **Merging with defaultParams**: Parameters from `defaultParams[name]` are merged with passed
- **Using forceId**: `meta.id` is set forcibly
- **Path auto-generation**: If `path` not passed, `buildPath(name, params)` is called

### Test Examples

```typescript
// Returns valid state object
const state = router.makeState("home", { foo: "bar" }, "/home");
expect(state).toMatchObject({
  name: "home",
  path: "/home",
  params: { foo: "bar" },
});
expect(state.meta).toBe(undefined);

// Merges with defaultParams
getConfig(router).defaultParams.admin = { lang: "en" };
const state = router.makeState("admin", { id: 123 }, "/admin");
expect(state.params).toStrictEqual({ lang: "en", id: 123 });

// Uses forceId
const state = router.makeState(
  "home",
  {},
  "/home",
  { params: {}, options: {}, redirected: false, source: "" },
  999,
);
expect(state.meta?.id).toBe(999);
```

### Immutability

```typescript
// State is frozen immediately after creation
const state = router.makeState("home", {}, "/home");
expect(Object.isFrozen(state)).toBe(true);
```

### Edge Cases

- **Without params**: Only `defaultParams[name]` are used (or empty object)
- **Without path**: Generated via `buildPath(name, params)`
- **Without meta**: `state.meta` will be `undefined`
- **With forceId**: `meta.id` is set forcibly instead of auto-increment

### Guarantees

- Returned state is **immutable** (deeply frozen)
- `params` always merged with `defaultParams[name]`
- `meta.id` is unique (auto-increment) or equals `forceId`
- Validation of all arguments before state creation
- `undefined` params/path/meta are allowed

---

## Migration from router5

### Version Comparison

|                   | router5 (master)                             | Real Router (current)                                            |
| ----------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| **Signature**     | `(name, params, path, meta, forceId) => ...` | `<P, MP>(name, params?, path?, meta?, forceId?) => State<P, MP>` |
| **Typing**        | JavaScript (no types)                        | TypeScript with generics                                         |
| **Validation**    | No                                           | All arguments validated                                          |
| **Immutability**  | Mutable object                               | Deeply frozen                                                    |
| **path default**  | `undefined` (path required)                  | Generated via `buildPath()`                                      |
| **Config access** | `router.config.defaultParams`                | `getConfig(router).defaultParams`                                |

### Breaking Changes

No breaking changes.

Method maintains full backward compatibility — all existing calls will continue to work.
Changes concern adding new functionality (validation, immutability, path auto-generation).

### New Capabilities

```typescript
// Now you can omit path — it will be generated automatically
// Was (router5): path required
router.makeState("users.view", { id: "123" }, "/users/123");

// Now (Real Router): path optional
router.makeState("users.view", { id: "123" });
// path automatically = "/users/123"

// State is now immutable
const state = router.makeState("home", {}, "/home");
state.name = "other"; // TypeError in strict mode!

// Typing through generics
interface UserParams {
  id: string;
  tab?: string;
}
const state = router.makeState<UserParams>("users.view", { id: "123" });
// state.params typed as UserParams
```

### New Errors

If code passed invalid arguments (which were silently accepted before), now will be `TypeError`:

```typescript
// Previously worked (with undefined behavior)
router.makeState(123, {});

// Now: TypeError: [router.makeState] Invalid name: number (123). Expected string.
```
