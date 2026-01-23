# router.matchPath

## 1. Overview

- **What it does**: Matches URL path against routes in the router tree and returns a `State` object on match. Decodes URL parameters, applies route decoders, and performs forwarding when necessary.
- **When to use**:
  - For programmatically determining which route a URL matches
  - For extracting parameters from URL
  - For server-side rendering (SSR) to determine initial state
  - For deep linking and state restoration from URL

## 2. Signature

```typescript
router.matchPath<P extends Params = Params, MP extends Params = Params>(
  path: string,
  source?: string
): State<P, MP> | undefined
```

### Usage Examples

```typescript
// Basic usage
const state = router.matchPath("/users/123");
// Returns: { name: 'users.view', params: { id: '123' }, path: '/users/123', ... }

// With query parameters
const state = router.matchPath("/search?q=hello&page=1");
// Returns: { name: 'search', params: { q: 'hello', page: '1' }, ... }

// Non-existent path
const state = router.matchPath("/unknown");
// Returns: undefined

// With source for debugging
const state = router.matchPath("/home", "browser");
// state.meta.source === "browser"

// URL-encoded parameters
const state = router.matchPath("/user/%E6%97%A5%E6%9C%AC%E8%AA%9E");
// state.params.name === "日本語"
```

## 3. Parameters

### `path` (required)

- **Type**: `string`
- **Purpose**: URL path to match against routes
- **Allowed values**: Any string
- **Important**: Path should start with `/` for successful matching
- **On error**: `TypeError` for non-string values

| Value                      | Behavior                     |
| -------------------------- | ---------------------------- |
| `"/home"`                  | ✅ Matches `home` route      |
| `""` (empty string)        | ✅ Matches index route (`/`) |
| `"home"` (without `/`)     | ❌ Won't find match          |
| `"//home"` (double slash)  | ❌ Won't find match          |
| `null`, `undefined`, `123` | ❌ `TypeError`               |

### `source` (optional)

- **Type**: `string`
- **Purpose**: Navigation source identifier for debugging
- **Default value**: `undefined`
- **Usage**: Saved in `state.meta.source`

## 4. Return Value

- **Type**: `State<P, MP> | undefined`
- **Successful result**: Frozen `State` object with route information:

```typescript
{
  name: "users.profile",        // Route name (dot-notation)
  params: { id: "123" },        // Decoded parameters
  path: "/users/123",           // URL path (possibly rewritten)
  meta: {
    params: { id: "123" },      // Meta-parameters
    options: {},                // Navigation options
    source: "browser",          // Source (if provided)
    redirected: false           // Redirect flag
  }
}
```

- **Unsuccessful result**: `undefined` — path doesn't match any route
- **Special cases**:
  - State object is frozen (immutable)
  - When `rewritePathOnMatch: true` — `path` is rebuilt via `buildPath`
  - When `forward` exists — returns target route state

## 5. Side Effects

Method has no side effects — it's a pure function (getter).

- **Does not change router state**
- **Does not trigger events**
- **Does not affect browser**

## 6. Possible Errors

| Condition           | Behavior                                                           | How to handle                     |
| ------------------- | ------------------------------------------------------------------ | --------------------------------- |
| `path` not a string | `TypeError: [real-router] matchPath: path must be a string, got {type}` | Validate input data               |
| Decoder threw error | Error is propagated up                                             | Handle in decoder or calling code |

```typescript
// TypeError for invalid path
router.matchPath(null); // TypeError: ... got object
router.matchPath(undefined); // TypeError: ... got undefined
router.matchPath(123); // TypeError: ... got number

// Decoder error is propagated
router.addRoute({
  name: "user",
  path: "/user/:id",
  decodeParams: () => {
    throw new Error("Decode failed");
  },
});
router.matchPath("/user/123"); // Error: Decode failed
```

## 7. Related Methods

| Method           | When to use                                                  |
| ---------------- | ------------------------------------------------------------ |
| `buildPath()`    | Build URL from route name and parameters (reverse operation) |
| `forward()`      | Configure route redirects                                    |
| `forwardState()` | Apply forwarding to state                                    |
| `makeState()`    | Low-level state object creation                              |
| `addRoute()`     | Add routes for matching                                      |

### Relationship with buildPath

```typescript
// buildPath — reverse operation to matchPath
const path = router.buildPath("users.view", { id: "123" });
// path === "/users/123"

const state = router.matchPath("/users/123");
// state.name === "users.view", state.params.id === "123"
```

## 8. Behavior

### Main Scenarios

- **Successful match**: Returns `State` with route name and parameters
- **Unsuccessful match**: Returns `undefined`
- **Query parameters**: Extracted into `params`
- **URL decoding**: Automatically decodes `%XX` sequences
- **Forwarding**: Applied to match result

### Test Examples

```typescript
// Basic matching
const state = router.matchPath("/home");
expect(state?.name).toBe("home");

// Not found
const state = router.matchPath("/unknown");
expect(state).toBe(undefined);

// With query parameters
router.addRoute({ name: "search", path: "/search?q" });
const state = router.matchPath("/search?q=test");
expect(state?.params.q).toBe("test");

// Forwarding
router.forward("home", "sign-in");
const state = router.matchPath("/home");
expect(state?.name).toBe("sign-in");
```

### URL Decoding

```typescript
// Unicode (Japanese)
router.addRoute({ name: "user", path: "/user/:name" });
const state = router.matchPath("/user/%E6%97%A5%E6%9C%AC%E8%AA%9E");
expect(state?.params.name).toBe("日本語");

// Special characters
const state = router.matchPath("/file/test%26data%3Dvalue");
expect(state?.params.name).toBe("test&data=value");

// Spaces
const state = router.matchPath("/search/hello%20world");
expect(state?.params.query).toBe("hello world");

// Plus sign is NOT decoded to space (only %20)
const state = router.matchPath("/plus/a+b");
expect(state?.params.value).toBe("a+b");
```

### Trailing Slash

```typescript
// trailingSlash: "preserve" | "never" | "always" — doesn't affect matching
// Both variants match
expect(router.matchPath("/page")?.name).toBe("page");
expect(router.matchPath("/page/")?.name).toBe("page");

// trailingSlash: "strict" — strict mode
// Route defined with /
expect(router.matchPath("/with/")?.name).toBe("withSlash");
expect(router.matchPath("/with")).toBeUndefined();

// Route defined without /
expect(router.matchPath("/without")?.name).toBe("withoutSlash");
expect(router.matchPath("/without/")).toBeUndefined();
```

### Case Sensitivity

```typescript
// caseSensitive: false (default) — case-insensitive
expect(router.matchPath("/page")?.name).toBe("page");
expect(router.matchPath("/PAGE")?.name).toBe("page");
expect(router.matchPath("/Page")?.name).toBe("page");

// caseSensitive: true — case-sensitive
expect(router.matchPath("/page")?.name).toBe("page");
expect(router.matchPath("/PAGE")).toBeUndefined();

// Parameter values preserve case
const state = router.matchPath("/USER/JohnDoe");
expect(state?.params.name).toBe("JohnDoe"); // Not "johndoe"
```

### Query Params Mode

```typescript
// queryParamsMode: "default" — all query parameters included
router.addRoute({ name: "search", path: "/search" }); // Without ?q
const state = router.matchPath("/search?q=test&limit=10");
expect(state?.params.q).toBe("test");
expect(state?.params.limit).toBe("10");

// queryParamsMode: "strict" — only declared parameters
router.addRoute({ name: "search", path: "/search" }); // Without ?q
const state = router.matchPath("/search?q=test");
expect(state).toBeUndefined(); // Doesn't match!

// With declared parameter
router.addRoute({ name: "search", path: "/search?q" });
const state = router.matchPath("/search?q=test");
expect(state?.params.q).toBe("test");

// Additional parameter in strict mode
const state = router.matchPath("/search?q=test&extra=ignored");
expect(state).toBeUndefined(); // Doesn't match due to extra
```

### Decoder

```typescript
// Parameter transformation via decodeParams
router.addRoute({
  name: "user",
  path: "/user/:id",
  decodeParams: (params) => ({
    id: Number.parseInt(params.id, 10),
    originalId: params.id,
  }),
});

const state = router.matchPath("/user/123");
expect(state?.params.id).toBe(123); // number!
expect(state?.params.originalId).toBe("123");

// Decoder applied BEFORE forwarding
router.forward("legacy", "newRoute");
const state = router.matchPath("/old/123");
expect(state?.params.id).toBe("decoded-123");
```

### rewritePathOnMatch

```typescript
// rewritePathOnMatch: true (default)
// path is rebuilt via buildPath
const state = router.matchPath("/user/123/");
expect(state?.path).toBe("/user/123"); // Normalized

// rewritePathOnMatch: false
// path is preserved as-is
const state = router.matchPath("/static");
expect(state?.path).toBe("/static");
```

### Edge Cases

- **Empty string `""`**: Matches index route (`/`)
- **Path without `/`**: Doesn't match (`"home"` → `undefined`)
- **Double slashes**: Doesn't match (`"//home"` → `undefined`)
- **Raw unicode**: Doesn't match (browsers automatically encode)
- **Very long paths**: Work (including splat parameters up to 5000+ characters)
- **Deep nesting**: 10+ levels work correctly

### Guarantees

- Returned `State` is always frozen (immutable)
- URL decoding is applied automatically
- Decoder errors are propagated up (not suppressed)
- Forwarding is applied after decoding
- `path` is normalized via `buildPath` (if `rewritePathOnMatch: true`)
- Query parameters are extracted according to `queryParamsMode`
- Case sensitivity is controlled by `caseSensitive` option
- Trailing slash behavior is controlled by `trailingSlash` option

---

## Migration from router5

### Version Comparison

|                           | Master                             | Current                                                               |
| ------------------------- | ---------------------------------- | --------------------------------------------------------------------- |
| **Signature**             | `(path, source?) => State \| null` | `<P, MP>(path: string, source?: string) => State<P, MP> \| undefined` |
| **Return on failure**     | `null`                             | `undefined`                                                           |
| **Path validation**       | ❌ No                              | ✅ TypeError for non-strings                                          |
| **State immutability**    | ❌ Mutable                         | ✅ Frozen (Object.freeze)                                             |
| **TypeScript**            | JavaScript (no types)              | ✅ Generic `<P, MP>`                                                  |
| **Trailing slash option** | `trailingSlashMode`                | `trailingSlash`                                                       |

### Breaking Changes

| Severity  | What Changed          | Was                 | Now             | Impact                                        |
| --------- | --------------------- | ------------------- | --------------- | --------------------------------------------- |
| 🟡 MEDIUM | Return on failure     | `null`              | `undefined`     | `=== null` checks will break                  |
| 🟡 MEDIUM | Trailing slash option | `trailingSlashMode` | `trailingSlash` | Rename option                                 |
| 🟡 MEDIUM | State immutability    | Mutable object      | Frozen object   | State mutations will throw in strict mode     |
| 🟢 LOW    | Path validation       | No validation       | TypeError       | Code with invalid path will get error earlier |

### Examples

```typescript
// ❌ Code that will break (null check)
const state = router.matchPath("/path");
if (state === null) {
  // This code will NO LONGER work!
}

// ✅ Code after migration
const state = router.matchPath("/path");
if (state === undefined) {
  // ...
}
// Or better:
if (!state) {
  // Works with both null and undefined
}

// ❌ Code that will break (state mutation)
const state = router.matchPath("/users/123");
state.params.id = "456"; // TypeError in strict mode!

// ✅ Code after migration
const state = router.matchPath("/users/123");
const modifiedParams = { ...state.params, id: "456" };

// ❌ Code that will break (option)
const router = createRouter(routes, {
  trailingSlashMode: "never", // Option doesn't exist!
});

// ✅ Code after migration
const router = createRouter(routes, {
  trailingSlash: "never",
});
```

### Implementation Changes

#### Architectural Changes

| Aspect             | Master                 | Current                                   | Description                           |
| ------------------ | ---------------------- | ----------------------------------------- | ------------------------------------- |
| **Matching API**   | `rootNode.matchPath()` | `matchSegments()` from route-tree         | Low-level API for more flexibility    |
| **State creation** | Direct `makeState()`   | `createRouteState()` + `makeState()`      | Two-stage creation via RouteTreeState |
| **Meta structure** | `{ params, source }`   | `{ params, options, source, redirected }` | Extended meta-information             |

#### New Functionality

- **Path validation**: TypeError with detailed message `[real-router] matchPath: path must be a string, got {type}`
- **Frozen state**: Returned State is immutable via `Object.freeze`
- **TypeScript generics**: `<P extends Params, MP extends Params>` for typing params and meta.params
- **Extended meta**: Added `options` and `redirected` fields

#### Improvements

| Aspect           | Description                                                    |
| ---------------- | -------------------------------------------------------------- |
| **Fail-fast**    | Early path validation with clear error message                 |
| **Type safety**  | Generic types for params and meta.params                       |
| **Immutability** | State frozen to prevent accidental mutations                   |
| **Consistency**  | `undefined` instead of `null` (matches TypeScript conventions) |

#### Options Changes

| Master                         | Current                       | Type                                            |
| ------------------------------ | ----------------------------- | ----------------------------------------------- |
| `trailingSlashMode`            | `trailingSlash`               | `"preserve" \| "never" \| "always" \| "strict"` |
| `rewritePathOnMatch === false` | `!options.rewritePathOnMatch` | Logic inverted for readability                  |

### Migration Guide

#### Checklist

- [ ] Replace `=== null` checks with `=== undefined` or `!state`
- [ ] Rename option `trailingSlashMode` → `trailingSlash`
- [ ] Remove mutations of returned state (use spread)
- [ ] Add TypeError handling for invalid path (if non-strings were passed)
- [ ] Update types: use generic `State<P, MP>`

#### Migration Examples

```typescript
// ❌ Was (master) — null check
const state = router.matchPath(path);
if (state === null) {
  handleNotFound();
}

// ✅ Now — undefined check
const state = router.matchPath(path);
if (state === undefined) {
  handleNotFound();
}

// ❌ Was (master) — state mutation
const state = router.matchPath(path);
if (state) {
  state.params.modified = true;
  state.meta.custom = "value";
}

// ✅ Now — create copy
const state = router.matchPath(path);
if (state) {
  const modified = {
    ...state,
    params: { ...state.params, modified: true },
    meta: { ...state.meta, custom: "value" },
  };
}

// ❌ Was (master) — option
createRouter(routes, { trailingSlashMode: "always" });

// ✅ Now — renamed option
createRouter(routes, { trailingSlash: "always" });

// ❌ Was (master) — without types
const state = router.matchPath("/user/123");
const id = state.params.id; // any

// ✅ Now — with types
interface UserParams {
  id: string;
}
const state = router.matchPath<UserParams>("/user/123");
const id = state?.params.id; // string | undefined
```

### Summary

| Category         | Status                                                     |
| ---------------- | ---------------------------------------------------------- |
| Breaking Changes | 🟡 MEDIUM (null → undefined, frozen state, option renamed) |
| New validation   | ✅ TypeError for non-string path                           |
| Immutability     | ✅ Frozen state                                            |
| TypeScript       | ✅ Generic types `<P, MP>`                                 |
| Extended meta    | ✅ Added `options`, `redirected`                           |

> **Maximum severity**: 🟡 MEDIUM
>
> **Main changes**:
>
> 1. `null` → `undefined` on unsuccessful match
> 2. Option `trailingSlashMode` → `trailingSlash`
> 3. Returned State is now frozen (immutable)
>
> **Positive changes**:
>
> - Early path validation with clear errors
> - TypeScript generics for type safety
> - Immutable state prevents accidental bugs
> - Extended meta-information
>
> **Recommendation**: Use `!state` instead of `=== null` for compatibility with both versions
