# router.isActiveRoute

## 1. Overview

- **What it does**: Checks if the specified route is active. Supports hierarchical checking (parent is considered active if child is active) and exact comparison. Takes route's `defaultParams` into account.
- **When to use**:
  - For determining active state in navigation/menus
  - For conditional UI rendering based on current route
  - For checking if user is in a specific application section

## 2. Signature

```typescript
router.isActiveRoute(
  name: string,
  params?: Params,
  strictEquality?: boolean,
  ignoreQueryParams?: boolean
): boolean
```

### Usage Examples

```typescript
// Check current route
router.isActiveRoute("home"); // true if home is active

// Check with parameters
router.isActiveRoute("users.view", { id: "123" });

// Hierarchical check (default)
// If users.view is active, users is also considered active
router.isActiveRoute("users"); // true

// Exact comparison (strictEquality=true)
router.isActiveRoute("users", {}, true); // false if users.view is active

// Query params consideration (ignoreQueryParams=false)
router.isActiveRoute("search", { q: "test" }, false, false);
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name to check (dot-notation for nested)
- **Allowed values**: Valid route name (validated by regex)
- **On error**: `TypeError` for invalid names

| Value          | Behavior                     |
| -------------- | ---------------------------- |
| `"home"`       | ✅ Checks `home` route       |
| `"users.view"` | ✅ Checks nested route       |
| `""`           | ⚠️ Warning + returns `false` |
| `null`, `123`  | ❌ `TypeError`               |

### `params` (optional)

- **Type**: `Params`
- **Default value**: `{}`
- **Purpose**: Parameters to compare with active state
- **Validation**: Must be plain object without functions, circular references, class instances
- **On error**: `TypeError` for invalid structure

### `strictEquality` (optional)

- **Type**: `boolean`
- **Default value**: `false`
- **Purpose**: Require exact route name match
- **`false`**: Hierarchical check (parent active if child is active)
- **`true`**: Only exact name match
- **On error**: `TypeError` for non-boolean values

### `ignoreQueryParams` (optional)

- **Type**: `boolean`
- **Default value**: `true`
- **Purpose**: Ignore query parameters during comparison
- **`true`**: Only URL parameters (path params) are compared
- **`false`**: All parameters including query are compared
- **On error**: `TypeError` for non-boolean values

## 4. Return Value

- **Type**: `boolean`
- **`true`**: Route is active
- **`false`**: Route is not active

### Activity Logic

| Situation          | strictEquality=false | strictEquality=true |
| ------------------ | -------------------- | ------------------- |
| Exact name match   | `true`               | `true`              |
| Child is active    | `true`               | `false`             |
| Parent is active   | `false`              | `false`             |
| Sibling is active  | `false`              | `false`             |
| Router not started | `false`              | `false`             |

## 5. Side Effects

- **Console warning**: When called with empty string `""` outputs `console.warn`

## 6. Possible Errors

| Condition                            | Error       | Message                                                                  |
| ------------------------------------ | ----------- | ------------------------------------------------------------------------ |
| `name` not a string                  | `TypeError` | `Route name must be a string`                                            |
| `params` invalid structure           | `TypeError` | `[router.isActiveRoute] Invalid params structure`                        |
| `params` contains function           | `TypeError` | `[router.isActiveRoute] Invalid params structure`                        |
| `params` contains circular reference | `TypeError` | `[router.isActiveRoute] Invalid params structure`                        |
| `params` contains class instance     | `TypeError` | `[router.isActiveRoute] Invalid params structure`                        |
| `strictEquality` not boolean         | `TypeError` | `[router.isActiveRoute] strictEquality must be a boolean, got {type}`    |
| `ignoreQueryParams` not boolean      | `TypeError` | `[router.isActiveRoute] ignoreQueryParams must be a boolean, got {type}` |

```typescript
// Invalid route name
router.isActiveRoute(null); // TypeError: Route name must be a string

// Invalid params
router.isActiveRoute("home", "invalid"); // TypeError: Invalid params structure
router.isActiveRoute("home", { fn: () => {} }); // TypeError: Invalid params structure
router.isActiveRoute("home", { date: new Date() }); // TypeError: Invalid params structure

// Invalid boolean parameters
router.isActiveRoute("home", {}, 1); // TypeError: strictEquality must be a boolean
router.isActiveRoute("home", {}, false, "true"); // TypeError: ignoreQueryParams must be a boolean
```

## 7. Related Methods

| Method             | When to use                |
| ------------------ | -------------------------- |
| `getState()`       | Get full current state     |
| `areStatesEqual()` | Low-level state comparison |
| `navigate()`       | Navigate to route          |

## 8. Behavior

### Main Scenarios

- **Current route**: `true` for active route
- **Inactive route**: `false` for other routes
- **Router not started**: Always `false`

### Test Examples

```typescript
// Current route is active
expect(router.isActiveRoute("home")).toBe(true);

// Inactive route
expect(router.isActiveRoute("sign-in")).toBe(false);

// strictEquality
router.navigate("sign-in");
expect(router.isActiveRoute("home", {}, true)).toBe(false);

// Router not started
router.stop();
expect(router.isActiveRoute("test", {})).toBe(false);
```

### Hierarchical Check (strictEquality=false)

```typescript
router.navigate("users.view", { id: "123" });

// Parent is active if child is active
expect(router.isActiveRoute("users")).toBe(true);

// With exact match — no
expect(router.isActiveRoute("users", {}, true)).toBe(false);

// Sibling is not active
expect(router.isActiveRoute("users.list")).toBe(false);

// Parameters must match
expect(router.isActiveRoute("users", { id: "123" })).toBe(true);
expect(router.isActiveRoute("users", { id: "456" })).toBe(false);

// Multi-level hierarchy
router.navigate("section.view", { section: "section1", id: "123" });
expect(router.isActiveRoute("section", { section: "section1" })).toBe(true);
```

### Query Parameters

```typescript
router.navigate("section.query", {
  section: "section1",
  param1: "value1",
  param2: "value2",
  param3: "value3",
});

// By default query params are ignored
expect(router.isActiveRoute("section.query", { section: "section1" })).toBe(
  true,
);

// With ignoreQueryParams=false — all parameters must match
expect(
  router.isActiveRoute("section.query", { section: "section1" }, false, false),
).toBe(false);

expect(
  router.isActiveRoute(
    "section.query",
    {
      section: "section1",
      param1: "value1",
      param2: "value2",
      param3: "value3",
    },
    false,
    false,
  ),
).toBe(true);
```

### DefaultParams

```typescript
// defaultParams are used in check
router.navigate("withDefaultParam");
expect(router.isActiveRoute("withDefaultParam")).toBe(true);
expect(router.isActiveRoute("withDefaultParam", {}, true)).toBe(true);

// In hierarchical check
getConfig(router).defaultParams.users = { filter: "active" };
router.navigate("users.view", { id: "123", filter: "active" });
expect(router.isActiveRoute("users")).toBe(true);

// Explicit params override defaultParams
expect(router.isActiveRoute("users", { filter: "inactive" })).toBe(false);
```

### Hierarchical Branch — Symmetry Fixes (#536, #537)

Two adjustments landed for the ancestor-match branch so it matches the exact-match branch:

**`ignoreQueryParams` is honoured symmetrically.** When a parent route declares query-typed `defaultParams` (e.g. `path: "/products?sort"`, `defaultParams: { sort: "asc" }`) and a descendant state lacks the query value (e.g. `/products/6` → `params: { id: "6" }`), an ancestor link `<Link routeName="products" />` resolves as active under the default `ignoreQueryParams=true`. URL-typed defaults are still enforced; passing `ignoreQueryParams=false` keeps the strict comparison.

```typescript
// Route tree:
// products: /products?sort, defaultParams: { sort: "asc" }
//   detail: /:id

router.navigate("products.detail", { id: "6" });

// Default — query-typed defaults are ignored at the ancestor level
router.isActiveRoute("products"); // true

// Strict — query value must match
router.isActiveRoute("products", { sort: "asc" }, false, false); // false (no `sort` in current params)
```

**Descendant-of-active links no longer spuriously match.** When the link's `routeName` is a descendant of the active route name (e.g. you are on `/users`, the link points to `users.settings`), the link is not active — it is a navigation option, not an active state.

```typescript
router.navigate("users"); // active: "users"

router.isActiveRoute("users");          // true  (exact)
router.isActiveRoute("users.settings"); // false (descendant — was true before #537)
```

Standard ancestor-match semantics apply: only **exact match** and **ancestor-of-active** relations resolve to `true`.

### Value Comparison (provenance-tolerant since #1554)

Values are compared by the form they print into the URL, not by `===` — the URL
decode hands a path slot over as a string and parses query values (`?page=2` →
`2`), while your call keeps whatever you passed. Both describe the same location,
so both are active:

```typescript
router.navigate("users.view", { id: "123" });

// number and string print the same path (/users/123) → active
expect(router.isActiveRoute("users.view", { id: 123 })).toBe(true);
// booleans behave the same way (?flag=true)
expect(router.isActiveRoute("x", {}, { flag: "true" }, false, false)).toBe(true);
// a singleton array equals its scalar (both print ?page=1)
expect(router.isActiveRoute("x", {}, { page: ["1"] }, false, false)).toBe(true);

// A different value is still a different route target
expect(router.isActiveRoute("users.view", { id: 124 })).toBe(false);

// null / undefined / objects stay strict — they print differently
expect(router.isActiveRoute("users.view", { id: null })).toBe(false);
expect(router.isActiveRoute("users.view", { id: undefined })).toBe(false);
```

### Empty String (Root Node)

```typescript
// Root node ("") always returns false with warning
expect(router.isActiveRoute("")).toBe(false);
// console.warn: 'isActiveRoute("") called with empty string...'
```

### Edge Cases

- **Empty string `""`**: Returns `false` with warning
- **Router not started**: Always `false`
- **Invalid params**: `TypeError` for functions, circular references, class instances
- **Object.create() params**: Rejected due to non-standard prototype
- **Non-enumerable properties**: Ignored in params
- **Value comparison**: by printed URL form (`123` ≡ `"123"`, `true` ≡ `"true"`, `["1"]` ≡ `1`); `null` / `undefined` / objects stay strict (#1554)
- **undefined in params**: Means "value must be undefined", not "skip check"

### Guarantees

- Route name validation caching (optimization ~40ns per call)
- Strict boolean parameter validation (prevents truthy/falsy bugs)
- Parameter comparison is provenance-tolerant: values printing into the same URL match, regardless of whether the URL parser or your call produced them (#1554)
- defaultParams taken into account automatically
- Hierarchical check by default (convenient for menus/navigation)
## Routes that forward elsewhere

When the route you link to declares `forwardTo`, the predicate answers for **the
page the link actually lands on** (#1573):

```typescript
// s2 → d2,  s2.defaultParams = { z: "5" },  d2 = "/d2/:z"
await router.navigate("s2", {});    // commits /d2/5
router.isActiveRoute("s2", {});     // true — the link the user clicked is lit
```

It is a **fallback**, evaluated only when the literal comparison says no, so a
section link stays lit while a sibling page is open:

```typescript
// users → users.list;  active page is users.profile
router.isActiveRoute("users");      // true — via the literal (ancestor) match
```

The fallback resolves the whole `forwardTo` chain and layers every hop's
`defaultParams` into the destination's channels, so it works for dynamic
(`forwardTo: () => "…"`) chains too, and for a default the destination declares
as a query param.

**The predicate is total — it never throws from inside a render.** Anything that
runs user code while it answers resolves to `false` plus a `logger.warn`: a
dynamic `forwardTo` callback that throws, and the argument bags themselves. The
bags matter because both branches read them — the exact branch splits path from
query, the ancestor branch recombines them — so a `Proxy`, a getter, or a
framework's reactive object whose read throws is answered, not propagated. A
crashed read is an operational fault, so it is logged rather than swallowed
silently; the same policy `canNavigateTo` follows.

> `buildPath` is deliberately **not** affected: `buildPath("s2")` still prints
> `/s2`, not the destination. An `href` that is not the destination is a separate
> decision — the URL `/s2` is legal and gets rewritten on navigation.
