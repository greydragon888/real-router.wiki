# @real-router/helpers

Helper utilities for comparing and checking routes. Provides segment-aware functions for testing route name relationships and hierarchy.

## Overview

`@real-router/helpers` provides four utilities for working with dot-separated route names:

- **`startsWithSegment`** — Check if a route name begins with a given segment
- **`endsWithSegment`** — Check if a route name ends with a given segment
- **`includesSegment`** — Check if a route name contains a given segment anywhere
- **`areRoutesRelated`** — Check if two routes are in a parent-child relationship

All segment checks respect dot-separated segment boundaries — `"users"` matches `"users.list"` but not `"users2.list"`.

---

## Installation

```bash
npm install @real-router/helpers
```

---

## Import

```typescript
import {
  startsWithSegment,
  endsWithSegment,
  includesSegment,
  areRoutesRelated,
} from "@real-router/helpers";

import type { SegmentTestFunction } from "@real-router/helpers";
```

---

## API Reference

### `startsWithSegment(route, segment?)`

Tests if a route name starts with the given segment.

Supports both direct calls and a curried form: when called without a segment, returns a reusable tester function.

**Signature:**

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
import { startsWithSegment } from "@real-router/helpers";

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

const state: State = {
  name: "admin.users.profile.edit",
  params: { userId: "123" },
  path: "/admin/users/123/profile/edit",
};

startsWithSegment(state, "admin"); // true
startsWithSegment(state, "admin.users"); // true
startsWithSegment(state, "users"); // false
```

**Example — navigation menu active state:**

```typescript
const state: State = {
  name: "admin.users.profile.edit",
  params: {},
  path: "...",
};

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
import { endsWithSegment } from "@real-router/helpers";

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
const state: State = {
  name: "admin.users.profile.edit",
  params: {},
  path: "...",
};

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
import { includesSegment } from "@real-router/helpers";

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
const state: State = {
  name: "admin.users.profile.edit",
  params: {},
  path: "...",
};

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
function areRoutesRelated(route1: string, route2: string): boolean;
```

**Parameters:**

| Parameter | Type     | Description       |
| --------- | -------- | ----------------- |
| `route1`  | `string` | First route name  |
| `route2`  | `string` | Second route name |

**Returns:** `boolean` — `true` if the routes are the same or one is a direct ancestor of the other.

**Example:**

```typescript
import { areRoutesRelated } from "@real-router/helpers";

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
import type { SegmentTestFunction } from "@real-router/helpers";
import { startsWithSegment } from "@real-router/helpers";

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
| **`null` segment**     | Returns `false` (no error thrown)                            |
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

### Breadcrumb Construction

```typescript
import { startsWithSegment } from "@real-router/helpers";
import type { State } from "@real-router/core";

const state: State = { name: "admin.users.profile", params: {}, path: "..." };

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
import { startsWithSegment } from "@real-router/helpers";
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
} from "@real-router/helpers";
import type { State } from "@real-router/core";

const state: State = {
  name: "admin.users.profile.edit",
  params: {},
  path: "...",
};

const isInAdmin = startsWithSegment(state, "admin"); // true
const isEditPage = endsWithSegment(state, "edit"); // true
const touchesUsers = includesSegment(state, "users"); // true
```

### Curried Testers

```typescript
import { startsWithSegment, endsWithSegment } from "@real-router/helpers";

// Create reusable testers for a specific route
const routeName = "admin.users.profile.edit";
const isAdmin = startsWithSegment(routeName);
const isEditPage = endsWithSegment(routeName);

isAdmin("admin"); // true
isEditPage("edit"); // true
isEditPage("view"); // false
```

---

## See Also

- [@real-router/core](./createRouter) — Core router and `State` type
- [subscribe](./subscribe) — Core router subscription API
