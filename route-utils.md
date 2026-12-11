# @real-router/route-utils

Route tree queries and segment testing utilities. Pre-computed lookups for ancestor chains and siblings, plus regex-based segment matching with currying support.

## Overview

`@real-router/route-utils` covers two concerns:

- **Route Tree Queries** — the `RouteUtils` class with pre-computed ancestor chains and sibling lists
- **Segment Testing** — standalone functions for testing dot-separated route name relationships

### RouteUtils class

| Member                          | Type            | Description                                                      |
| ------------------------------- | --------------- | ---------------------------------------------------------------- |
| `new RouteUtils(root)`          | Constructor     | Eagerly pre-computes all chains and siblings from the route tree |
| `getChain(name)`                | Instance method | Returns cumulative ancestor chain for a route                    |
| `getSiblings(name)`             | Instance method | Returns non-absolute siblings of a route, excluding self         |
| `isDescendantOf(child, parent)` | Instance method | O(k) string prefix check for ancestry                            |

The segment testers (`startsWithSegment`, `endsWithSegment`, `includesSegment`, `areRoutesRelated`) are standalone exports of the package, not members of the class.

### getRouteUtils factory

`getRouteUtils(root)` is a cached factory — the same root reference always returns the same `RouteUtils` instance. Use this instead of `new RouteUtils()` in most cases.

---

## Installation

```bash
npm install @real-router/route-utils
```

---

## Import

```typescript
import {
  RouteUtils,
  getRouteUtils,
  startsWithSegment,
  endsWithSegment,
  includesSegment,
  areRoutesRelated,
} from "@real-router/route-utils";

import type { SegmentTestFunction } from "@real-router/route-utils";
```

---

## API Reference

### `RouteUtils`

A class that pre-computes route tree data for efficient repeated queries.

**Signature:**

```typescript
declare class RouteUtils {
  constructor(root: RouteTreeNode);
  getChain(name: string): readonly string[] | undefined;
  getSiblings(name: string): readonly string[] | undefined;
  isDescendantOf(child: string, parent: string): boolean;
}
```

**Constructor:**

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
new RouteUtils(root: RouteTreeNode)
```

Eagerly walks the entire route tree and pre-computes all ancestor chains and sibling lists. The computation happens once at construction time — subsequent method calls are O(1) map lookups.

---

#### `getChain(name)`

Returns the cumulative ancestor chain for a route — all routes from the top-level ancestor down to and including the named route.

**Signature:**

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
getChain(name: string): readonly string[] | undefined
```

**Parameters:**

| Parameter | Type     | Description                     |
| --------- | -------- | ------------------------------- |
| `name`    | `string` | Full route name (dot-separated) |

**Returns:**

- `readonly string[]` — ordered list of route names from top-level ancestor to `name` (inclusive)
- `undefined` — if the route does not exist in the tree

**Example:**

```typescript
import { getRouteUtils } from "@real-router/route-utils";
import { getPluginApi } from "@real-router/core/api";

const utils = getRouteUtils(getPluginApi(router).getTree());

utils.getChain("users.profile.edit");
// → ["users", "users.profile", "users.profile.edit"]

utils.getChain("users");
// → ["users"]

utils.getChain("");
// → [""] (root returns array with empty string)

utils.getChain("nonexistent");
// → undefined
```

**Note:** The root route (`""`) returns `[""]`. All other routes exclude the root from their chain.

---

#### `getSiblings(name)`

Returns the non-absolute siblings of a route, excluding the route itself.

**Signature:**

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
getSiblings(name: string): readonly string[] | undefined
```

**Parameters:**

| Parameter | Type     | Description                     |
| --------- | -------- | ------------------------------- |
| `name`    | `string` | Full route name (dot-separated) |

**Returns:**

- `readonly string[]` — sibling routes (same parent, non-absolute, excluding self)
- `undefined` — if the route does not exist, or if called on the root route

**Example:**

```typescript
// Given routes: users, users.list, users.view, users.edit
utils.getSiblings("users.list");
// → ["users.view", "users.edit"]

utils.getSiblings("");
// → undefined (root has no siblings)
```

---

#### `isDescendantOf(child, parent)`

Checks if `child` is a descendant of `parent` using an O(k) string prefix check.

**Signature:**

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
isDescendantOf(child: string, parent: string): boolean
```

**Parameters:**

| Parameter | Type     | Description                      |
| --------- | -------- | -------------------------------- |
| `child`   | `string` | Route name to test as descendant |
| `parent`  | `string` | Route name to test as ancestor   |

**Returns:** `boolean` — `true` if `child` is a strict descendant of `parent`.

**Example:**

```typescript
utils.isDescendantOf("users.profile.edit", "users");
// → true

utils.isDescendantOf("users.profile.edit", "users.profile");
// → true

utils.isDescendantOf("users", "users");
// → false (a route is not a descendant of itself)

utils.isDescendantOf("admin", "users");
// → false
```

**Note:** This method does NOT work with the root route (`""`) as parent — it returns `false` in that case. Use `getChain` for root-relative checks.

---

### `getRouteUtils(root)`

Cached factory for `RouteUtils`. The same root reference always returns the same instance — no redundant pre-computation.

**Signature:**

```typescript
declare function getRouteUtils(root: RouteTreeNode): RouteUtils;
```

**Parameters:**

| Parameter | Type            | Description                                                                                     |
| --------- | --------------- | ----------------------------------------------------------------------------------------------- |
| `root`    | `RouteTreeNode` | Root node of the route tree (structurally compatible with `RouteTree` from `@real-router/core`) |

**Returns:** `RouteUtils` — cached instance for this root.

**Example:**

```typescript
import { getRouteUtils } from "@real-router/route-utils";
import { getPluginApi } from "@real-router/core/api";

const tree = getPluginApi(router).getTree();

const utils1 = getRouteUtils(tree);
const utils2 = getRouteUtils(tree);

utils1 === utils2; // true — same instance
```

---

### `startsWithSegment(route, segment?)`

Tests if a route name starts with the given segment.

Supports both direct calls and a curried form: when called without a segment, returns a reusable tester function.

**Signature:**

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
startsWithSegment(route: State | string): (segment: string) => boolean;
startsWithSegment(route: State | string, segment: string): boolean;
startsWithSegment(route: State | string, segment: null): false;
```

**Parameters:**

| Parameter | Type              | Description                                                     |
| --------- | ----------------- | --------------------------------------------------------------- |
| `route`   | `State \| string` | Router state object or route name string                        |
| `segment` | `string \| null`  | Segment to test. If omitted, returns a curried tester function. |

**Returns:**

- `boolean` — when `segment` is provided: `true` if the route starts with the segment, `false` otherwise
- `(segment: string) => boolean` — when `segment` is omitted: a reusable tester function bound to the route
- `false` — when `segment` is `null` or empty string

**Example — direct call:**

```typescript
import { startsWithSegment } from "@real-router/route-utils";

startsWithSegment("users.list", "users"); // true
startsWithSegment("users.list", "admin"); // false
startsWithSegment("users2.list", "users"); // false (boundary respected)
startsWithSegment("admin.users.list", "users"); // false (not a prefix)
```

**Example — curried form:**

```typescript
const startsWithUsers = startsWithSegment("users.list");

startsWithUsers("users"); // true
startsWithUsers("users.list"); // true
startsWithUsers("admin"); // false
```

**Example — with a State object:**

```typescript
import type { State } from "@real-router/core";

// A hand-built state for the example — the testers read only its `name`
const state = {
  name: "admin.users.profile.edit",
  params: {},
  path: "/admin/users/123/profile/edit",
} as State;

startsWithSegment(state, "admin"); // true
startsWithSegment(state, "admin.users"); // true
startsWithSegment(state, "users"); // false
```

**Example — navigation menu active state:**

```typescript
const state = {
  name: "admin.users.profile.edit",
  params: {},
  path: "...",
} as State;

const menuItems = [
  { name: "admin", active: startsWithSegment(state, "admin") }, // true
  { name: "users", active: startsWithSegment(state, "users") }, // false
  { name: "settings", active: startsWithSegment(state, "settings") }, // false
];
```

**Throws:**

- `TypeError` — if segment contains invalid characters (allowed: `a-z`, `A-Z`, `0-9`, `.`, `-`, `_`)
- `TypeError` — if segment is not a string (runtime protection)
- `RangeError` — if segment exceeds 10,000 characters

---

### `endsWithSegment(route, segment?)`

Tests if a route name ends with the given segment.

Supports both direct calls and a curried form. Respects dot-separated segment boundaries.

**Signature:**

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
endsWithSegment(route: State | string): (segment: string) => boolean;
endsWithSegment(route: State | string, segment: string): boolean;
endsWithSegment(route: State | string, segment: null): false;
```

**Parameters:**

| Parameter | Type              | Description                                                     |
| --------- | ----------------- | --------------------------------------------------------------- |
| `route`   | `State \| string` | Router state object or route name string                        |
| `segment` | `string \| null`  | Segment to test. If omitted, returns a curried tester function. |

**Returns:**

- `boolean` — when `segment` is provided: `true` if the route ends with the segment, `false` otherwise
- `(segment: string) => boolean` — when `segment` is omitted: a reusable tester function bound to the route
- `false` — when `segment` is `null` or empty string

**Example — direct call:**

```typescript
import { endsWithSegment } from "@real-router/route-utils";

endsWithSegment("users.list", "list"); // true
endsWithSegment("users.profile.edit", "edit"); // true
endsWithSegment("users.list", "users"); // false
```

**Example — multi-segment suffix:**

```typescript
endsWithSegment("a.b.c.d", "c.d"); // true
endsWithSegment("a.b.c.d", "b.c"); // false (not a suffix)
endsWithSegment("a.b.c.d", "d"); // true
```

**Example — curried form:**

```typescript
const endsWithEdit = endsWithSegment("users.profile.edit");

endsWithEdit("edit"); // true
endsWithEdit("profile.edit"); // true
endsWithEdit("profile"); // false
```

**Example — checking current page type:**

```typescript
const state = {
  name: "admin.users.profile.edit",
  params: {},
  path: "...",
} as State;

endsWithSegment(state, "edit"); // true — on an edit page
endsWithSegment(state, "view"); // false
```

**Throws:**

- `TypeError` — if segment contains invalid characters
- `TypeError` — if segment is not a string
- `RangeError` — if segment exceeds 10,000 characters

---

### `includesSegment(route, segment?)`

Tests if a route name contains the given segment anywhere in its path.

Supports both direct calls and a curried form. The segment must be contiguous — `"a.c"` does not match `"a.b.c"`.

**Signature:**

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
includesSegment(route: State | string): (segment: string) => boolean;
includesSegment(route: State | string, segment: string): boolean;
includesSegment(route: State | string, segment: null): false;
```

**Parameters:**

| Parameter | Type              | Description                                                     |
| --------- | ----------------- | --------------------------------------------------------------- |
| `route`   | `State \| string` | Router state object or route name string                        |
| `segment` | `string \| null`  | Segment to test. If omitted, returns a curried tester function. |

**Returns:**

- `boolean` — when `segment` is provided: `true` if the route contains the segment, `false` otherwise
- `(segment: string) => boolean` — when `segment` is omitted: a reusable tester function bound to the route
- `false` — when `segment` is `null` or empty string

**Example — direct call:**

```typescript
import { includesSegment } from "@real-router/route-utils";

includesSegment("users.profile.edit", "profile"); // true
includesSegment("users.profile.edit", "users"); // true
includesSegment("users.profile.edit", "edit"); // true
includesSegment("users.profile.edit", "admin"); // false
```

**Example — multi-segment inclusion (must be contiguous):**

```typescript
includesSegment("a.b.c.d", "b.c"); // true  (contiguous)
includesSegment("a.b.c.d", "c.d"); // true  (contiguous)
includesSegment("a.b.c.d", "b.d"); // false (non-contiguous)
includesSegment("a.b.c.d", "a.c"); // false (non-contiguous)
```

**Example — curried form:**

```typescript
const inUsersSection = includesSegment("admin.users.profile.edit");

inUsersSection("users"); // true
inUsersSection("profile"); // true
inUsersSection("roles"); // false
```

**Example — checking section membership:**

```typescript
const state = {
  name: "admin.users.profile.edit",
  params: {},
  path: "...",
} as State;

// Check if in the users section anywhere in the hierarchy
includesSegment(state, "users"); // true
includesSegment(state, "profile"); // true
includesSegment(state, "roles"); // false
```

**Throws:**

- `TypeError` — if segment contains invalid characters
- `TypeError` — if segment is not a string
- `RangeError` — if segment exceeds 10,000 characters

---

### `areRoutesRelated(route1, route2)`

Checks if two routes are related in the route hierarchy.

Two routes are considered related if they are the same route, or if one is a direct ancestor of the other (parent or child relationship).

**Signature:**

```typescript
declare function areRoutesRelated(route1: string, route2: string): boolean;
```

**Parameters:**

| Parameter | Type     | Description       |
| --------- | -------- | ----------------- |
| `route1`  | `string` | First route name  |
| `route2`  | `string` | Second route name |

**Returns:** `boolean` — `true` if the routes are the same or one is a direct ancestor of the other.

**Example:**

```typescript
import { areRoutesRelated } from "@real-router/route-utils";

areRoutesRelated("users", "users.list"); // true  (parent-child)
areRoutesRelated("users.list", "users"); // true  (child-parent)
areRoutesRelated("users", "users"); // true  (same route)
areRoutesRelated("admin", "admin.dashboard.stats"); // true (ancestor)

areRoutesRelated("users", "admin"); // false (different branches)
areRoutesRelated("users.list", "users.view"); // false (siblings)
areRoutesRelated("user", "users"); // false (not a parent — different route names)
areRoutesRelated("admin", "administrator"); // false (not a parent — different route names)
```

**Note:** Sibling routes (e.g., `"users.list"` and `"users.view"`) are **not** considered related — they share a parent but are not ancestor-descendant pairs.

---

## Types

### `SegmentTestFunction`

The type shared by `startsWithSegment`, `endsWithSegment`, and `includesSegment`. Describes their overloaded call signatures (direct and curried forms).

```typescript
interface SegmentTestFunction {
  (route: State | string): (segment: string) => boolean;
  (route: State | string, segment: string): boolean;
  (route: State | string, segment: null): false;
  (
    route: State | string,
    segment?: string | null,
  ): boolean | ((segment: string) => boolean);
}
```

Use this type when storing or passing any of the three segment test functions:

```typescript
import type { SegmentTestFunction } from "@real-router/route-utils";
import { startsWithSegment } from "@real-router/route-utils";

function checkRoute(
  tester: SegmentTestFunction,
  route: string,
  segment: string,
): boolean {
  return tester(route, segment);
}

checkRoute(startsWithSegment, "users.list", "users"); // true
```

---

## Segment Validation

All three segment test functions (`startsWithSegment`, `endsWithSegment`, `includesSegment`) enforce the following validation rules on the `segment` argument:

| Constraint             | Detail                                                       |
| ---------------------- | ------------------------------------------------------------ |
| **Allowed characters** | `a-z`, `A-Z`, `0-9`, `.` (dot), `-` (dash), `_` (underscore) |
| **Maximum length**     | 10,000 characters                                            |
| **Empty segment**      | Returns `false` (no error thrown)                            |
| **`null` segment**     | Returns `false` (no error thrown) in a direct call; a curried tester (`f(name)(null)`, `f(name)(undefined)`) throws `TypeError` |
| **Invalid characters** | Throws `TypeError`                                           |
| **Exceeds max length** | Throws `RangeError`                                          |
| **Non-string type**    | Throws `TypeError`                                           |

```typescript
// Valid segments
startsWithSegment("route", "users"); // ok
startsWithSegment("route", "user-profile"); // ok
startsWithSegment("route", "api.v2"); // ok
startsWithSegment("route", "user_id"); // ok

// Silent false (no error)
startsWithSegment("route", ""); // false
startsWithSegment("route", null); // false

// Throws TypeError
startsWithSegment("route", "seg!ment"); // invalid character '!'
startsWithSegment("route", "тест"); // unicode not allowed

// Throws RangeError
startsWithSegment("route", "a".repeat(10_001)); // exceeds max length
```

---

## Usage Examples

### Breadcrumb Construction with RouteUtils

```typescript
import { getRouteUtils } from "@real-router/route-utils";
import { getPluginApi } from "@real-router/core/api";

const utils = getRouteUtils(getPluginApi(router).getTree());
const chain = utils.getChain("users.profile.edit");
// → ["users", "users.profile", "users.profile.edit"]

const breadcrumbs = chain?.map((name) => ({
  name,
  label: name.split(".").pop(),
}));
```

### Breadcrumb Construction with Segment Testing

```typescript
import { startsWithSegment } from "@real-router/route-utils";
import type { State } from "@real-router/core";

const state = { name: "admin.users.profile", params: {}, path: "..." } as State;

const segments = ["admin", "admin.users", "admin.users.profile"];
const breadcrumbs = segments.map((segment) => ({
  segment,
  isCurrent: state.name === segment,
  isAncestor: startsWithSegment(state, segment),
}));

// breadcrumbs[0].isAncestor === true  (admin)
// breadcrumbs[1].isAncestor === true  (admin.users)
// breadcrumbs[2].isAncestor === true  (admin.users.profile)
```

### Navigation Menu Active State

```typescript
import { startsWithSegment } from "@real-router/route-utils";
import type { State } from "@real-router/core";

function buildMenu(state: State) {
  return [
    { label: "Admin", active: startsWithSegment(state, "admin") },
    { label: "Settings", active: startsWithSegment(state, "settings") },
    { label: "Home", active: startsWithSegment(state, "home") },
  ];
}
```

### Combining Checks

```typescript
import {
  startsWithSegment,
  endsWithSegment,
  includesSegment,
} from "@real-router/route-utils";
import type { State } from "@real-router/core";

const state = {
  name: "admin.users.profile.edit",
  params: {},
  path: "...",
} as State;

const isInAdmin = startsWithSegment(state, "admin"); // true
const isEditPage = endsWithSegment(state, "edit"); // true
const touchesUsers = includesSegment(state, "users"); // true
```

### Curried Testers

```typescript
import { startsWithSegment, endsWithSegment } from "@real-router/route-utils";

// Create reusable testers for a specific route
const routeName = "admin.users.profile.edit";
const isAdmin = startsWithSegment(routeName);
const isEditPage = endsWithSegment(routeName);

isAdmin("admin"); // true
isEditPage("edit"); // true
isEditPage("view"); // false
```

Currying is safe on a dynamic route name that is an empty string or another
non-nullish non-string value: it still returns a **function** (which then
answers `false`). `undefined` and `null` throw instead, so default them first.

```typescript
const test = startsWithSegment(maybeRouteName ?? ""); // always a function
test("users"); // false when the name was empty or not a string
```

### Checking Route Hierarchy

```typescript
import { getRouteUtils } from "@real-router/route-utils";
import { getPluginApi } from "@real-router/core/api";

const utils = getRouteUtils(getPluginApi(router).getTree());

// Check ancestry
utils.isDescendantOf("users.profile.edit", "users"); // true
utils.isDescendantOf("admin.dashboard", "users"); // false

// Get siblings for a navigation section
const siblings = utils.getSiblings("users.list");
// → ["users.view", "users.edit"] (other routes under "users")
```

---

## See Also

- [useRouteUtils](./useRouteUtils) — adapter door to `RouteUtils`: a hook/composable of that name in React, Preact, Solid, Vue and Svelte; Angular exposes `injectRouteUtils` instead
- [getTree](./getTree) — Getting the RouteTree from router
- [createRouter](./createRouter) — Core router
