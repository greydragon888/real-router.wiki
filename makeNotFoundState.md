# router.makeNotFoundState

## 1. Overview

- **What it does**: Creates a state object for a non-existent route (404). Sets name to `constants.UNKNOWN_ROUTE` (`"@@router/UNKNOWN_ROUTE"`) and stores the path in parameters.
- **When to use**:
  - When handling navigation to non-existent route
  - For implementing custom 404 pages
  - For programmatic creation of "not found" state

## 2. Signature

```typescript
router.makeNotFoundState(path: string, options?: NavigationOptions): State
```

### Types

```typescript
interface NavigationOptions {
  reload?: boolean; // Reload even if already on this route
  replace?: boolean; // Replace current history entry
  skipTransition?: boolean; // Skip transition lifecycle
  force?: boolean; // Ignore canDeactivate guards
  [key: string]:
    | string
    | number
    | boolean
    | Record<string, unknown>
    | undefined;
}

// Result
interface State {
  name: string; // "@@router/UNKNOWN_ROUTE"
  params: { path: string };
  path: string;
  meta?: StateMeta;
}
```

### Usage Examples

```typescript
// Basic example — creating 404 state
const notFound = router.makeNotFoundState("/non-existent-page");
// {
//   name: "@@router/UNKNOWN_ROUTE",
//   params: { path: "/non-existent-page" },
//   path: "/non-existent-page",
//   meta: undefined
// }

// With navigation options
const notFound = router.makeNotFoundState("/missing", { reload: true });
// {
//   name: "@@router/UNKNOWN_ROUTE",
//   params: { path: "/missing" },
//   path: "/missing",
//   meta: {
//     id: 1,
//     options: { reload: true },
//     params: {},
//     redirected: false
//   }
// }

// Usage with allowNotFound
router.setOption("allowNotFound", true);
router.start("/unknown-path");
// Router will create state via makeNotFoundState internally
```

## 3. Parameters

### `path` (required)

- **Type**: `string`
- **Purpose**: URL path that was not found
- **Allowed values**: Any string
- **On error**: `TypeError` — `[router.makeNotFoundState] Invalid path: {type}. Expected string.`

### `options` (optional)

- **Type**: `NavigationOptions`
- **Default**: `undefined`
- **Purpose**: Navigation options that will be stored in `meta.options`

| Option           | Type      | Description                         |
| ---------------- | --------- | ----------------------------------- |
| `reload`         | `boolean` | Reload route even if already on it  |
| `replace`        | `boolean` | Replace browser history entry       |
| `skipTransition` | `boolean` | Skip lifecycle (middleware, guards) |
| `force`          | `boolean` | Ignore canDeactivate guards         |
| `[key: string]`  | `unknown` | Custom options                      |

- **On error**: `TypeError` — `[router.makeNotFoundState] Invalid options: {type}. Expected NavigationOptions object.`

## 4. Return Value

- **Type**: `State`
- **Structure**:
  - `name`: Always `"@@router/UNKNOWN_ROUTE"` (`constants.UNKNOWN_ROUTE`)
  - `params`: `{ path: string }` — passed path is stored in parameters
  - `path`: Same path as passed in argument
  - `meta`: `undefined` if `options` not passed, otherwise object with `id`, `options`, `params: {}`, `redirected: false`
- **Characteristics**:
  - Object is **deeply frozen** (immutable) — inherited from `makeState()`
  - `meta.redirected` is always `false`
  - `meta.params` is always empty object `{}`

## 5. Side Effects

- **Increment stateId**: If `options` is passed, internal `stateId` counter increments by 1 (via delegation to `makeState()`)

## 6. Possible Errors

| Condition         | Error Type  | Message                                                                                  |
| ----------------- | ----------- | ---------------------------------------------------------------------------------------- |
| `path` not string | `TypeError` | `[router.makeNotFoundState] Invalid path: {type}. Expected string.`                      |
| `options` invalid | `TypeError` | `[router.makeNotFoundState] Invalid options: {type}. Expected NavigationOptions object.` |

### Error Examples

```typescript
// Invalid path
router.makeNotFoundState(123);
// TypeError: [router.makeNotFoundState] Invalid path: number (123). Expected string.

router.makeNotFoundState(null);
// TypeError: [router.makeNotFoundState] Invalid path: null. Expected string.

// Invalid options
router.makeNotFoundState("/x", "invalid");
// TypeError: [router.makeNotFoundState] Invalid options: string ("invalid"). Expected NavigationOptions object.

router.makeNotFoundState("/x", { reload: "yes" });
// TypeError: [router.makeNotFoundState] Invalid options: object. Expected NavigationOptions object.
```

## 7. Related Methods

| Method                             | When to use                                                    |
| ---------------------------------- | -------------------------------------------------------------- |
| `makeState()`                      | Creating state for known route                                 |
| `setOption("allowNotFound", true)` | Allow navigation to non-existent routes                        |
| `navigate()`                       | Navigation (can result in UNKNOWN_ROUTE if allowNotFound=true) |

## 8. Behavior

### Main Scenarios

- **Creating 404 state**: Returns state with `name: constants.UNKNOWN_ROUTE`
- **Path preservation**: Passed path is stored in `params.path` and `path`
- **Navigation options**: If passed, stored in `meta.options`

### Test Examples

```typescript
// Returns state for unknown route
const state = router.makeNotFoundState("/unknown");
expect(state.name).toBe(constants.UNKNOWN_ROUTE);
expect(state.params).toStrictEqual({ path: "/unknown" });
expect(state.path).toBe("/unknown");

// Includes meta when options passed
const state = router.makeNotFoundState("/x", { reload: true });
expect(state.meta?.options).toStrictEqual({ reload: true });
expect(state.meta?.redirected).toBe(false);
```

### Argument Validation

```typescript
// TypeError for invalid path
expect(() => router.makeNotFoundState(123 as any)).toThrowError(TypeError);
expect(() => router.makeNotFoundState(null as any)).toThrowError(
  /Invalid path/,
);

// TypeError for invalid options
expect(() => router.makeNotFoundState("/x", "invalid" as any)).toThrowError(
  TypeError,
);
expect(() =>
  router.makeNotFoundState("/x", { reload: "yes" } as any),
).toThrowError(/Invalid options/);
```

### Edge Cases

- **Without options**: `meta` will be `undefined`
- **With empty options `{}`**: `meta` will be created with `options: {}`
- **Arbitrary path**: Any string is allowed, including empty

### Guarantees

- `name` is always `"@@router/UNKNOWN_ROUTE"`
- `params.path` contains passed path
- `meta.redirected` is always `false` (if meta is created)
- `meta.params` is always empty object `{}`
- Returned state is **immutable** (deeply frozen)
- Argument validation before state creation

---

## Migration from router5

### Version Comparison

|                                 | router5 (master)                      | Real Router (current)                                  |
| ------------------------------- | ------------------------------------- | ------------------------------------------------------ |
| **Signature**                   | `(path, options) => ...`              | `(path: string, options?: NavigationOptions) => State` |
| **Typing**                      | JavaScript (no types)                 | TypeScript                                             |
| **path validation**             | No                                    | `isString(path)`                                       |
| **options validation**          | No                                    | `isNavigationOptions(options)`                         |
| **meta when options=undefined** | Created with `{ options: undefined }` | `undefined` (not created)                              |
| **meta.redirected**             | Not set                               | Always `false`                                         |
| **meta.params**                 | Not set                               | Always `{}`                                            |
| **Immutability**                | Mutable (depends on makeState)        | Deeply frozen                                          |

### Breaking Changes

| Severity | What Changed                | Was                      | Now         | Impact                               |
| -------- | --------------------------- | ------------------------ | ----------- | ------------------------------------ |
| MEDIUM   | meta when options=undefined | `{ options: undefined }` | `undefined` | Code checking `state.meta` may break |

#### Example

```typescript
// Code that may break
const state = router.makeNotFoundState("/404");
console.log(state.meta.options); // router5: undefined, Real Router: TypeError!

// Code after migration
const state = router.makeNotFoundState("/404");
console.log(state.meta?.options); // Safe access
```

### Migration Checklist

- [ ] Replace `state.meta.options` with `state.meta?.options`
- [ ] Check code that relies on `meta` presence
- [ ] Update tests if they check `meta` structure

### Code Migration

```typescript
// Was (may break)
const state = router.makeNotFoundState("/404");
if (state.meta.options) { ... }

// Now (safe)
const state = router.makeNotFoundState("/404");
if (state.meta?.options) { ... }

// Or with explicit options
const state = router.makeNotFoundState("/404", {});
if (state.meta.options) { ... }  // meta is guaranteed to exist
```
