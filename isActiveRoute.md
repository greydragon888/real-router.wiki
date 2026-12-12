# router.isActiveRoute

## 1. Overview

- **What it does**: Checks if the specified route is active. Supports hierarchical checking (parent is considered active if child is active) and exact comparison. Takes route's `defaultParams` into account.
- **When to use**:
  - For determining active state in navigation/menus
  - For conditional UI rendering based on current route
  - For checking if user is in a specific application section

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.isActiveRoute(
  name: string,
  params?: Params,          // path channel
  search?: SearchParams,    // query channel
  strictEquality?: boolean,
  ignoreQueryParams?: boolean
): boolean
```

The query channel sits at **position 3**; `strictEquality` and
`ignoreQueryParams` are the 4th and 5th arguments. Passing a boolean third —
the pre-channel four-argument shape — lands the boolean in the `search` slot.
Bare core checks nothing there, so the call answers the wrong question
**silently**; with `@real-router/validation-plugin` it throws, because that slot
takes a bag.

### Usage Examples

```typescript
// Check current route
router.isActiveRoute("home"); // true if home is active

// Check with parameters
router.isActiveRoute("users.view", { id: "123" });

// Hierarchical check (default)
// If users.view is active, users is also considered active
router.isActiveRoute("users"); // true

// Exact comparison (strictEquality=true) — 4th slot
router.isActiveRoute("users", {}, undefined, true); // false if users.view is active

// Query params consideration — `q` is a query key, so it rides in `search`
router.isActiveRoute("search", {}, { q: "test" }, false, false);
```

## 3. Parameters

### `name` (required)

- **Type**: `string`
- **Purpose**: Route name to check (dot-notation for nested)
- **Allowed values**: Valid route name (validated by regex)
- **On error**: `TypeError` for invalid names — **only under `@real-router/validation-plugin`**; bare core returns `false`

| Value          | Behavior                     |
| -------------- | ---------------------------- |
| `"home"`       | ✅ Checks `home` route       |
| `"users.view"` | ✅ Checks nested route       |
| `""`           | ⚠️ Warning + returns `false` |
| `null`, `123`  | ❌ `TypeError` (plugin only) |

### `params` (optional)

- **Type**: `Params`
- **Default value**: `{}`
- **Purpose**: Parameters to compare with active state
- **Validation**: Must be a plain object. Only the bag's shape is checked at this door — a value inside it is not walked
- **On error**: `TypeError` for invalid structure — **only under `@real-router/validation-plugin`** (see §6)

### `search` (optional)

- **Type**: `SearchParams`
- **Default value**: `{}`
- **Purpose**: Query-channel values to compare with the active state's `state.search`
- **Validation**: Must be an object other than an array. Only the bag's shape is checked at this door — a value inside it is not walked
- **On error**: `TypeError` for a primitive, `null` or an array — **only under `@real-router/validation-plugin`** (see §6); bare core checks nothing, so a mis-slotted argument skews the answer instead of throwing
- **Consulted only when** `ignoreQueryParams` is `false`; under the default `true` the query channel is not read at all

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
- **`true`**: Only the route's declared path params are compared
- **`false`**: The same path comparison, plus the query channel
- **On error**: `TypeError` for non-boolean values

`false` **adds the query channel and nothing else**: the path comparison is the
same one `true` performs, never a wider one.

The path comparison is over the keys the **committed state** carries, and both
branches — the exact-name one and the ancestor one — make the same comparison.

So a key you invented that no route put in `state.params` is inert: neither a
committed state carrying one, nor a link whose own `params` bag carries one,
answers differently for it.

> ⚠ Two keys that LOOK like it and are not:
>
> - a name a route's `defaultParams` mentions reaches no URL, but the state
>   carries it — so it decides, on both branches and under both values of this
>   flag, including the default one your links render with;
> - a name the route declares with `?` but you passed in `params` prints
>   nothing of its own, yet it withholds a `defaultSearch` for that slot — where
>   it does, the href really loses `?name=value` and the answer is `false`.

> ⚠ Do not read this as `areStatesEqual(s1, s2, false)`. That one answers a
> different question — state IDENTITY, over the whole `params` bag — and it is
> the right tool when you are comparing two states rather than asking where the
> user is.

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

**Every row below requires [`@real-router/validation-plugin`](./validation-plugin).**
Bare core runs no argument validation here — measured, every input below returns
a `boolean` instead of throwing (`isActiveRoute(null)` → `false`, the rest →
`true` against an active `home`). The predicate is called from render paths, so a
mis-typed argument degrades the answer rather than interrupting the render.

| Condition                        | Error       | Message                                                                  |
| -------------------------------- | ----------- | ------------------------------------------------------------------------ |
| `name` not a string              | `TypeError` | `[router.isActiveRoute] name must be a string, got {type}`               |
| `params` not a plain object      | `TypeError` | `[router.isActiveRoute] params must be a plain object, got {type}`       |
| `search` a primitive or an array | `TypeError` | `[router.isActiveRoute] search must be a plain object, got {type}`       |
| `params` or `search` that cannot be read — a `Proxy` trap or a revoked proxy throws | `TypeError` | `[router.isActiveRoute] params cannot be read` (or `search`), with the read's error as its `cause` |
| `strictEquality` not boolean     | `TypeError` | `[router.isActiveRoute] strictEquality must be a boolean, got {type}`    |
| `ignoreQueryParams` not boolean  | `TypeError` | `[router.isActiveRoute] ignoreQueryParams must be a boolean, got {type}` |

Neither bag has its values walked here: the plugin asks only what each bag is,
so a function, a cycle or a `Map` inside one answers like any other value, while
`navigate` and `buildPath` refuse them in `params`.

```typescript
// With @real-router/validation-plugin registered:

// Invalid route name
// @ts-expect-error — a route name is a string
router.isActiveRoute(null);
// TypeError: [router.isActiveRoute] name must be a string, got object

// Invalid params
// @ts-expect-error — params is a bag, not a string
router.isActiveRoute("home", "invalid");
// TypeError: [router.isActiveRoute] params must be a plain object, got string

// NOT an error — a value inside the bag is not walked here:
// @ts-expect-error — a function is not a param value; only the type catches it
router.isActiveRoute("home", { fn: () => {} }); // → true
router.isActiveRoute("home", { date: new Date() }); // → true — a Date is a state value

// Invalid boolean parameters — note the `undefined` holding the search slot
// @ts-expect-error — strictEquality is a boolean
router.isActiveRoute("home", {}, undefined, 1); // TypeError: strictEquality must be a boolean
// @ts-expect-error — ignoreQueryParams is a boolean
router.isActiveRoute("home", {}, undefined, false, "true"); // TypeError: ignoreQueryParams must be a boolean

// A boolean meant for strictEquality lands in the `search` slot:
// @ts-expect-error — the third slot is the search bag
router.isActiveRoute("home", {}, true); // TypeError: search must be a plain object, got boolean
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
expect(router.isActiveRoute("home", {}, undefined, true)).toBe(false);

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
expect(router.isActiveRoute("users", {}, undefined, true)).toBe(false);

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

Query keys live in the `search` channel — both on the state and in the call.
For `section.query` declared as `/:section?param1&param2&param3`, `section` is
the only path slot; the three `paramN` are query keys:

```typescript
router.navigate(
  "section.query",
  { section: "section1" },
  { param1: "value1", param2: "value2", param3: "value3" },
);
// state.params = { section: "section1" }
// state.search = { param1: "value1", param2: "value2", param3: "value3" }

// By default query params are ignored
expect(router.isActiveRoute("section.query", { section: "section1" })).toBe(
  true,
);

// With ignoreQueryParams=false the query channel must match too —
// an empty `search` against a state that carries three values is not active
expect(
  router.isActiveRoute("section.query", { section: "section1" }, {}, false, false),
).toBe(false);

expect(
  router.isActiveRoute(
    "section.query",
    { section: "section1" },
    { param1: "value1", param2: "value2", param3: "value3" },
    false,
    false,
  ),
).toBe(true);
```

Putting the query keys into `params` instead does **not** raise the bar — the
declared path slot still matches and the extra keys are compared against a
`params` object that never held them, so the check answers `true` in both
directions. Route the query channel through `search`.

### DefaultParams

```typescript
// defaultParams are used in check
router.navigate("withDefaultParam");
expect(router.isActiveRoute("withDefaultParam")).toBe(true);
expect(router.isActiveRoute("withDefaultParam", {}, undefined, true)).toBe(true);

// In hierarchical check — declare the default on the route itself
// users: "/users/:filter", defaultParams: { filter: "active" }
//   view: "/:id"
router.navigate("users.view", { id: "123" });
expect(router.isActiveRoute("users")).toBe(true);
expect(router.isActiveRoute("users", { filter: "active" })).toBe(true);

// Explicit params override defaultParams
expect(router.isActiveRoute("users", { filter: "inactive" })).toBe(false);
```

### Ancestor Match — Query Defaults and Descendants

The ancestor-match branch answers on the same terms as the exact-match branch:

**`ignoreQueryParams` is honoured symmetrically.** When a parent route declares a query default (`path: "/products?sort"`, `defaultSearch: { sort: "asc" }`) and a descendant state lacks the query value (`/products/6` → `params: { id: "6" }`, `search: {}`), an ancestor link `<Link routeName="products" />` resolves as active under the default `ignoreQueryParams=true`. Path-channel defaults are still enforced; passing `ignoreQueryParams=false` keeps the strict comparison.

A query default belongs in **`defaultSearch`**, not `defaultParams` — the two
channels are separate, and `addRoute` rejects a query key placed in the path
channel outright (`` TypeError: [router.addRoute] Route "products" declares
`sort` as a query param, but it was given in this route's `defaultParams` ``).

```typescript
// Route tree:
// products: /products?sort, defaultSearch: { sort: "asc" }
//   detail: /:id

router.navigate("products.detail", { id: "6" });

// Default — query-typed defaults are ignored at the ancestor level
router.isActiveRoute("products"); // true

// Strict — query value must match
router.isActiveRoute("products", {}, { sort: "asc" }, false, false); // false (no `sort` in the current query channel)
```

**A descendant of the active route is not active.** When the link's `routeName` is a descendant of the active route name (e.g. you are on `/users`, the link points to `users.settings`), the link is not active — it is a navigation option, not an active state.

```typescript
router.navigate("users"); // active: "users"

router.isActiveRoute("users");          // true  (exact)
router.isActiveRoute("users.settings"); // false (descendant, not an ancestor)
```

Standard ancestor-match semantics apply: only **exact match** and **ancestor-of-active** relations resolve to `true`.

### Value Comparison (provenance-tolerant)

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

// null / undefined stay strict — they print differently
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
- **Invalid params**: `TypeError` for a bag that is not a plain object (plugin only); a value inside it is not refused here
- **Object.create() params**: an object with a *custom* prototype is rejected (plugin only); a null-prototype object (`Object.create(null)`) is accepted as a plain object
- **Non-enumerable properties**: Ignored in params
- **Value comparison**: by printed URL form (`123` ≡ `"123"`, `true` ≡ `"true"`, `["1"]` ≡ `1`); `null` / `undefined` stay strict; two objects by a key — a `Date` by its time, a plain object by its JSON, any other object by its `toString` — and by identity without one, as [`areStatesEqual`](./areStatesEqual) compares them
- **undefined in params**: Means "value must be undefined", not "skip check"

### Guarantees

- Strict boolean parameter validation on slots 4 and 5 (prevents truthy/falsy bugs) — under the validation plugin, which checks only the shape of the `search` slot
- Parameter comparison is provenance-tolerant: values printing into the same URL match, regardless of whether the URL parser or your call produced them
- defaultParams taken into account automatically
- Hierarchical check by default (convenient for menus/navigation)
## Routes that forward elsewhere

When the route you link to declares `forwardTo`, the predicate answers for **the
page the link actually lands on**:

```typescript
// s2 → d2,  s2.defaultParams = { z: "5" },  d2 = "/d2/:z"
await router.navigate("s2", {});    // commits /d2/5
router.isActiveRoute("s2", {});     // true — d2 is the page an s2 link lands on
```

A `<Link>` to `s2` is lit there too: its active state is this predicate, asked
again on every navigation.

It is a **fallback**, evaluated only when the literal comparison says no, so a
section link stays lit while a sibling page is open:

```typescript
// users → users.list;  active page is users.profile
router.isActiveRoute("users");      // true — via the literal (ancestor) match
```

The fallback resolves the whole `forwardTo` chain and layers every hop's
defaults, each slot in its own channel — `defaultParams` the path channel,
`defaultSearch` the query channel — so it works for dynamic
(`forwardTo: () => "…"`) chains too.

⚑ On a dynamic chain the callback and the destination it is compared against
come from **one read** of the params bag, taken before the callback runs. That
matters for a reactive or accessor-backed bag: with two reads, the callback could
pick the destination from one and the comparison use the other, and a `<Link>`
pointing exactly where the user stands would report itself inactive.

**The predicate is total — it never throws from inside a render.** Anything that
runs user code while it answers resolves to `false` plus a `logger.warn`: a
dynamic `forwardTo` callback that throws, a dynamic `forwardTo` that returns
cleanly but names a ghost route, closes a cycle or hands back a non-string — that
one is CORE refusing from inside the same `try`, not user code throwing — and the
argument bags themselves. The
bags matter because both branches read them — the exact branch splits path from
query, the ancestor branch recombines them — so a `Proxy`, a getter, or a
framework's reactive object whose read throws is answered, not propagated. A
crashed read is an operational fault, so it is logged rather than swallowed
silently; the same policy `canNavigateTo` follows.

⚠ Totality is about FAULTS, not about absence. An absent params bag — omitted,
`undefined` or `null` — is not a hostile read and does not take the `false`
fallback: `isActiveRoute(name, null)` answers exactly what `isActiveRoute(name)`
answers.

⚠ **And it is BARE CORE's property, not the door's.** With
[`@real-router/validation-plugin`](./validation-plugin) registered, argument
validation runs at the top of this door — outside the net described above — so a
**non-object** params bag throws a `TypeError` where production answers, and so
does a bag whose shape cannot be read; §6 lists every such argument. Values do
not diverge: unlike `canNavigateTo`, this door is checked for shape only, so a
symbol value or a control character still answers on both arms. The throw is
deliberate — naming the offending argument is what the diagnostic is for — and
the arms are pinned in
`packages/validation-plugin/tests/functional/predicate-totality-2245.test.ts`
and, for an unreadable bag,
`packages/validation-plugin/tests/functional/unreadable-argument-3240.test.ts`.

> `buildPath` is deliberately **not** affected: `buildPath("s2")` still prints
> `/s2`, not the destination. An `href` that is not the destination is a separate
> decision — the URL `/s2` is legal and gets rewritten on navigation.
