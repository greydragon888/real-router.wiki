# @real-router/search-schema-plugin

## 1. Overview

- **Name**: Search Schema Plugin
- **Package**: `@real-router/search-schema-plugin`
- **Purpose**: Runtime validation of search (query) parameters against a [Standard Schema V1](https://github.com/standard-schema/standard-schema) object declared directly on the route config. Works with any schema library that implements Standard Schema V1 — Zod 3.24+, Valibot 1.0+, ArkType, and others.
- **Typical scenarios**:
  - Ensuring `page` and `limit` are positive integers, never arbitrary strings
  - Stripping unknown query params (`strict: true`) that shouldn't reach your application code
  - Logging malformed URLs in development while silently recovering in production
  - Validating feature-flag params against an allowed enum

Unlike `@real-router/validation-plugin`, which checks the correctness of router API calls (recommended for development), this plugin validates the _content_ of URL search parameters at runtime and runs in **both development and production**.

## 2. Installation

```bash
npm install @real-router/search-schema-plugin
# or
pnpm add @real-router/search-schema-plugin
```

## 3. Quick Start

The example below uses [Zod](https://zod.dev/) as the schema library, but any Standard Schema V1-compatible library works the same way.

```typescript
import { z } from "zod";
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { searchSchemaPlugin } from "@real-router/search-schema-plugin";

const routes = [
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users?page&limit&sort",
    defaultSearch: { page: 1, limit: 20 },
    searchSchema: z.object({
      page: z.number().int().positive().default(1),
      limit: z.number().int().positive().max(100).default(20),
      sort: z.enum(["name", "date", "id"]).optional(),
    }),
  },
];

// numberFormat: "auto" converts URL strings to numbers at the search-params layer,
// so schemas validate already-typed values — no z.coerce needed
const router = createRouter(routes, {
  queryParams: { numberFormat: "auto" },
});
router.usePlugin(browserPluginFactory());
router.usePlugin(searchSchemaPlugin({ mode: "development" }));

await router.start();

// /users?page=abc&limit=-5&unknown=x
// → validation strips the invalid params (page, limit), restores their route
//   defaults and validates the repaired query once more
// → state.search = { page: 1, limit: 20, unknown: "x" }  (the schema's output;
//   the unknown key stays because `strict` is false — `strict: true` drops it)
// → logger.error of the router in development mode
```

### Alternative Schema Libraries

The plugin works with any [Standard Schema V1](https://github.com/standard-schema/standard-schema)-compatible library. Here are equivalent examples:

```typescript
// Zod
import { z } from "zod";
const schema = z.object({ page: z.number(), q: z.string() });
```

```typescript
// Valibot
import * as v from "valibot";
const schema = v.object({ page: v.number(), q: v.string() });
```

```typescript
// ArkType
import { type } from "arktype";
const schema = type({ page: "number", q: "string" });
```

Use any of these as the `searchSchema` value on a route definition. The plugin calls `~standard.validate()` internally and does not depend on any specific library.

## 4. Configuration Options

```typescript
import { searchSchemaPlugin } from "@real-router/search-schema-plugin";

router.usePlugin(
  searchSchemaPlugin({
    mode: "development",
    strict: false,
    onError: (routeName, params, issues) => ({ ...params }),
  }),
);
```

| Option    | Type                                    | Default         | Description                                                                                             |
| --------- | --------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------- |
| `mode`    | `"development" \| "production"`         | `"development"` | Error reporting mode. `"development"` logs through the router's `logger.error` + strips, and logs the error of a schema that answers with a rejected Promise. `"production"` silently strips. |
| `strict`  | `boolean`                               | `false`         | Strip params not described in schema. `false` — unknown params pass through; `true` — unknowns removed from every query the schema accepts, a repaired one included (a repaired query the schema still rejects keeps them). |
| `onError` | `(routeName, params, issues) => Params` | `undefined`     | Custom error handler. Overrides `mode` logging and the built-in recovery at runtime — the dev-time `defaultSearch` check still warns. Called once each rejected number or boolean has been [tried as text](#numbers-and-booleans-are-tried-as-text), with the query that leaves and the schema's issues on it. Must return clean params. No re-validation is done. |

**Validation:** Options are validated at factory call time. Invalid values throw `TypeError`:
- `mode`: must be `"development"`, `"production"`, or `undefined`
- `strict`: must be `boolean` or `undefined`
- `onError`: must be `function` or `undefined`

## 5. API

### `searchSchemaPlugin(options?)`

```typescript
declare function searchSchemaPlugin(options?: SearchSchemaPluginOptions): PluginFactory;
```

Returns a `PluginFactory` to pass to `router.usePlugin()`. Options are validated immediately and frozen — changes after calling `searchSchemaPlugin()` have no effect.

The factory is registered with the router at `usePlugin()` time. On registration, it:

1. Validates `defaultSearch` of all existing routes (development mode only)
2. Registers a `forwardState` interceptor for runtime param validation
3. Subscribes to route-tree changes via `getRoutesApi(router).subscribeChanges()` for dev-time re-validation of `defaultSearch` on dynamically added / replaced / updated routes (development mode only)

Returns an `Unsubscribe` function (from `usePlugin()`). Calling it removes the `forwardState` interceptor and the tree-changes subscription, restoring the router to its previous state.

### Types

```typescript
import type {
  SearchSchemaPluginOptions,
  StandardSchemaV1,
  StandardSchemaV1Issue,
  StandardSchemaV1Result,
} from "@real-router/search-schema-plugin";
```

| Type                        | Description                                                     |
| --------------------------- | --------------------------------------------------------------- |
| `SearchSchemaPluginOptions` | Plugin configuration (`mode`, `strict`, `onError`)              |
| `StandardSchemaV1`          | Standard Schema V1 interface — use as type for `searchSchema`   |
| `StandardSchemaV1Issue`     | Individual validation issue (`message`, optional `path`)        |
| `StandardSchemaV1Result`    | Validation result. `issues` decides: truthy — an empty array included — is a failure, which may carry `value` too, as valibot's does; otherwise `{ value }` is a success |

## 6. How It Works

The plugin registers a `forwardState` interceptor via `getPluginApi(router).addInterceptor("forwardState", fn)`.

`forwardState` is the single internal function that resolves a route name and its two argument channels into a `{ name, params, search }` state object. It is called during every navigation, URL matching, and `buildNavigationState` call — making it the correct single interception point for search param validation in both directions (URL→State and State→URL).

The interceptor pipeline:

```
navigate("users", {}, { page: "abc" })
        │
        ▼
forwardState interceptor (search-schema-plugin)
  ├── calls next(routeName, routeParams, routeSearch)
  │         │
  │         ▼
  │   forwardState interceptor (persistent-params-plugin, if registered)
  │     ├── calls next(routeName, routeParams, routeSearch)
  │     │         │
  │     │         ▼
  │     │   core forwardState
  │     │   → { name: "users", params: {}, search: { page: "abc" } }
  │     │   (the route's own defaults merge later, under the result)
  │     │         │
  │     └── injects persistent params into the query channel → search: { ..., lang: "en" }
  │
  └── runs schema.validate(queryChannel)
        ├── success → returns { name, params, search: validatedSearch }
        └── failure naming a number or boolean → its text is tried, again for
              │   each one a staged schema names next
              ├── success → returns { name, params, search: validatedSearch }
              └── issues left → error recovery (logger.error / strip, restore, validate again / onError)
```

> **Note:** The exact pipeline order depends on plugin registration order. The example above shows `persistent-params-plugin` registered before `search-schema-plugin`. See [Interaction with Other Plugins](#13-interaction-with-other-plugins) for details.

## 7. Validation Pipeline

### URL → State (matching)

```
URL /users?page=abc&limit=5
  → core matchPath()
  → core forwardState() resolves the state
  → search-schema forwardState interceptor validates the query channel
  → page is rejected: restored from defaultSearch, then validated again
  → state.search = { page: 1, limit: 5 }  (the schema's output; core merges
    the route's defaults under it)
```

### State → URL (navigation)

```
router.navigate("users", {}, { page: 2, limit: 50 })
  → search-schema forwardState interceptor validates
  → core builds state + URL
```

> **Important**: `router.buildPath()` **IS** governed by schema validation. The href door runs the same `forwardState` chain this plugin hooks, on the caller's intent, so a standalone call is validated exactly as `navigate()` is — and no other seam sits between the schema and the printed URL.

Both URL→State (matching) and State→URL (navigation) pass through `forwardState`. Schema validation happens at application-data level, after `decodeParams` and before `encodeParams`. This means schemas see deserialized values — `z.number().positive()` validates the number `2`, not the string `"2"`.

What the schema outputs has to print. A match prints the state it makes, as `buildPath()` does, so an output the query format has no form for — a list of dates or of objects — refuses the URL: `start()` and a navigation to it fail with `TypeError: [router] Invalid query value: …`, as `navigate()` and `buildPath()` do. Print such a value as text in the route's `encodeParams`, or keep the text in the schema's output and parse it where you read it.

### Schema ↔ Format Coercion

The plugin validates **decoded** values. Coercion from URL string to typed value happens at the `search-params` layer, controlled by `queryParams` on the router. Align schema types with `queryParams` options:

| Schema                   | Required `queryParams`                 | URL example          | Plugin sees           |
| ------------------------ | -------------------------------------- | -------------------- | --------------------- |
| `z.boolean()`            | `booleanFormat: "auto"` (default)      | `?compact=true`      | `{ compact: true }`   |
| `z.boolean()`            | `booleanFormat: "empty-true"`          | `?compact`           | `{ compact: true }`   |
| `z.number().int()`       | `numberFormat: "auto"` (default)       | `?page=2`            | `{ page: 2 }`         |
| `z.string()`             | any                                    | `?q=hello`           | `{ q: "hello" }`      |
| `z.string()`             | `numberFormat: "auto"` (default)       | `?q=17`              | `{ q: 17 }`, then [as text](#numbers-and-booleans-are-tried-as-text) `{ q: "17" }` |
| `z.array(z.string())`    | `arrayFormat: "brackets"` (or other)   | `?tags[]=a&tags[]=b` | `{ tags: ["a","b"] }` |

**Gotcha — mismatched config:** if schema declares `z.boolean()` but router is configured with `booleanFormat: "none"`, the plugin receives the string `"true"` and `z.boolean()` rejects it (silent validation failure in production, fallback to `defaultSearch`). Fix by either:

- Keep `booleanFormat: "auto"` (recommended default), OR
- Use `z.coerce.boolean()` in the schema

Same applies for numbers — use `z.coerce.number()` if `numberFormat: "none"` is set.

**Recommended baseline:** keep `queryParams` defaults (`booleanFormat: "auto"`, `numberFormat: "auto"`, `nullFormat: "default"`). They align naturally with typical Zod/Valibot/ArkType schemas: a numeric or boolean field gets a typed value, and a text field gets the text back when it rejects one — the exceptions are under [Numbers and booleans are tried as text](#numbers-and-booleans-are-tried-as-text).

See also [Params Contract](./navigate#params-contract) for what each value becomes in the URL and in the state.

### Numbers and booleans are tried as text

Under `numberFormat` / `booleanFormat: "auto"` (the default) the router decodes `?q=17` to the number `17` and `?q=true` to `true`. When the schema rejects such a value — a key's value or an array element — the plugin runs it once more on the query with each one replaced by its text, `String(value)`: the text the URL holds. A schema that judges in stages — a discriminated union, a refinement that runs once the object parses — can name a number only once another value is text, so the plugin runs it again for each value it names next; no value is tried twice. A key whose text passes keeps it, every other key goes back as decoded, and [Error Recovery](#8-error-recovery) goes by the schema's issues on that query — not on the text, which a zod refinement stopped by a type issue never judges:

```
schema: z.object({ q: z.string().optional(), page: z.number().int().positive() })
defaultSearch: { page: 1 }

URL /products?q=17&page=0
  → decoded { q: 17, page: 0 }       the schema rejects both
  → as text { q: "17", page: "0" }   q passes; page's text is rejected too
  → settled { q: "17", page: 0 }     page back as decoded, which the schema rejects
  → recovery: page is restored from defaultSearch
  → state.search = { q: "17", page: 1 }
```

So under the default formats a schema whose fields accept only text settles the keys it declares as it does under `"none"`; a key it does not declare passes through with its decoded value, unless `strict` removes it. A number or boolean passed to `navigate()` or `buildPath()` is tried the same way.

- Only a rejection that names the number is tried. A top-level `z.union()` or `.or()` of objects rejects the query as a whole, so nothing is tried and `{ q: 17 }` stays; a field with `.catch()` never rejects, so its fallback replaces the number.
- The repair's run is not tried as text. A `z.discriminatedUnion("view", …)` that rejects only its discriminator — missing from the URL, or a value it does not know — names no number, so nothing is tried; the repair restores `view` from `defaultSearch: { view: "list" }`, and the number its run rejects stays as decoded: `?q=17` gives `{ view: "list", q: 17 }`, while the path the router prints, `?view=list&q=17`, gives `"17"`.
- A rule over the whole query — a `.refine()` on the object, or a `.pipe()` into a second object — judges the query the runs settle on, where each key the text did not fix holds its decoded value. zod skips such a rule after a type issue, and the second object of a `.pipe()` after any issue, so it can strip or keep a key otherwise than under `"none"`.
- A field that takes one value or many can lose its key. `z.union([z.string(), z.array(z.string())])`, or the two joined with `.or()`, names the key itself when it holds several values and one of them is a number or a boolean (`?q=17&q=x`), and a `z.preprocess` that wraps a value in an array names an element of its own copy when the key holds one (`?q=17`). Neither is a number the query holds there, so nothing is tried and the key is removed, where under `"none"` it is kept.
- A key without a value decodes to `null`, which is not tried. Under `booleanFormat: "empty-true"` it decodes to `true`, so a `z.string()` field keeps `"true"` and the URL prints `?q=true` — declare the field `z.boolean()` to read it as a flag.
- A text run is a schema run like any other: a side effect in the schema runs again, and a schema that throws, or answers with a Promise, on a query that holds a text — which every run after the first can, the repair's included — refuses the navigation, and `buildPath()` throws (zod hands a throw back as a rejected Promise, which the plugin refuses as async, handling its rejection; mode `"development"` without `onError` logs the error). Report an issue instead of throwing.

## 8. Error Recovery

When schema validation fails (the schema answers with truthy `issues` — a `value` beside them, as valibot gives one, does not make it a success) and [the text runs](#numbers-and-booleans-are-tried-as-text) leave issues:

### `mode: "development"` (default)

```
logger.error("search-schema-plugin", message, issues)   ← the router's logger
→ extracts invalid keys from issues
→ strips them from the query channel
→ merges route's defaultSearch back in for stripped keys
→ validates the repaired query once more
```

The message lists each issue with the value it is about in that query. Under a listed key the text did not fix follows what the last text run said about it, with its values as text, and each element tried as text that none of those issues names, with `no issue reported` — a rule may name only the first element it refuses, or the array as a whole. The message explains the decoding when a rejected value is a number, a boolean or `null`. A key the text fixes is listed only when an issue on that query names it. The plugin logs under the context `search-schema-plugin`, so the router's `logger` option — its `level` and its `callback` — applies to the report. The issues follow the message: a `callback` receives them as the first of its `...args`, and the default logger prints them after the message. On `/users?page=abc&limit=-5&unknown=x` from [Quick Start](#3-quick-start), zod 4 reads:

```text
[search-schema-plugin] Route "users": the schema rejected these search params; each takes its default value or is removed:
  page = "abc": Invalid input: expected number, received string
  limit = -5 (number): Too small: expected number to be >0
  limit as text "-5": Invalid input: expected number, received string
The schema gets decoded values: under queryParams numberFormat / booleanFormat "auto" (the default) ?q=17 arrives as the number 17, ?q=true as true, and a key without a value as null. A rejected number or boolean — a key's value or an array element — is tried once more as its text.
```

### `mode: "production"`

```
→ silently extracts invalid keys from issues
→ strips them from the query channel
→ merges route's defaultSearch back in for stripped keys
→ validates the repaired query once more
```

### `onError` callback (overrides both)

```typescript
router.usePlugin(
  searchSchemaPlugin({
    onError: (routeName, params, issues) => {
      myLogger.warn(`[${routeName}] invalid search params`, issues);
      // Return the params you want — no re-validation will happen
      return omitInvalidKeys(params, issues);
    },
  }),
);
```

When `onError` is set, the `logger.error` report and the built-in repair (strip, restore, validate again) are **never executed**. The text runs still come first: `onError` is called only when issues are left, with each key the text fixed as text in `params` and every other key as decoded. The `issues` are the schema's own on those `params`. The returned params are used as-is, and core merges `defaultSearch` under them, so a returned `{}` leaves the route's defaults ([§10](#10-defaultsearch-integration)). Exceptions from `onError` propagate up without suppression — consistent with interceptor behavior in core.

### Strip, Restore, Validate Again

The built-in repair (used when `onError` is not set):

1. Collects the top-level key (`path[0]`) of each issue with a non-empty `path`
2. Removes those keys from the query channel
3. Gives each removed key its `defaultSearch` value, if the route has one
4. Validates that repaired query once more and writes back the schema's output

So a rejected key falls back to its declared default rather than becoming `undefined`, and the keys around it keep the schema's coercion, transforms and `.default()`. The repair's run happens only when issues are left.

If the repaired query fails too, there is no output to write, and it is written back as the repair built it — a key the text fixed as its text — without coercion, transforms or `.default()`, and with its undeclared keys under `strict: true` as well.

> **Note**: Issues without a `path` property (e.g., root-level refinement failures from `.refine()` on the whole object) do not contribute any keys to strip. In this case nothing is removed, the repair's run rejects the same query, and it is written back without the schema's output. Give the refinement a `path` to strip the key it concerns, or use the `onError` callback to handle root-level validation failures explicitly. Navigated with `{ min: 10, max: 5 }`, `z.object({ min: z.number(), max: z.number() }).refine((v) => v.min < v.max)` leaves `{ min: 10, max: 5 }` in `state`; with `.refine((v) => v.min < v.max, { message: "min < max", path: ["max"] })` and `defaultSearch: { max: 100 }`, the repair strips `max` and restores it: `{ min: 10, max: 100 }`.

## 9. `strict` Mode

| `strict` | Behavior                                                                               |
| -------- | -------------------------------------------------------------------------------------- |
| `false`  | Plugin uses `{ ...originalParams, ...validation.value }` — unknown params pass through |
| `true`   | Plugin uses `validation.value` directly — unknown params are dropped                   |

A repair follows the same table, with the repaired query as the original and the output of the repair's run as the value. A repaired query the schema still rejects has no value, so `strict: true` drops nothing from it.

`strict: false` is the default because schemas typically only declare the fields they care about. Params not mentioned in the schema pass through untouched to the rest of the application.

### Interaction with Zod `.strip()` / `.strict()` / `.passthrough()`

Zod object schemas have their own strip/strict/passthrough behavior that operates independently of this option:

```typescript
// Zod default (.strip()): removes unknown keys from validation.value
// strict: false → merges back from original: unknowns preserved
// strict: true  → uses validation.value only: unknowns dropped

// z.object({...}).strict() throws on unknown keys
// z.object({...}).passthrough() keeps unknown keys in value

// With strict: true + z.object({...}).passthrough()
// → unknown keys pass through (Zod keeps them in value, plugin uses value directly)
```

To reliably strip unknown params at the plugin level regardless of schema behavior, use `strict: true` with a schema that does **not** use `.passthrough()`.

## 10. `defaultSearch` Integration

Query-channel defaults belong in **`defaultSearch`**. A route that names a declared query key in `defaultParams` is refused at registration — `defaultParams` is the path channel:

```
TypeError: [router.addRoute] Route "users" declares `page` as a query param,
but it was given in this route's `defaultParams` — the path channel.
Move it to `defaultSearch`
```

`defaultSearch` plays two roles with this plugin:

**1. Merged under the schema's output** — The schema runs on the query the URL or the caller supplied; core merges `defaultSearch` under the plugin's result afterwards, for the keys still absent. So `.default()` in a Zod schema fires whenever the query omits the key, and its value wins over `defaultSearch`. Measured on `start("/users")` with no query in the URL, the schema is handed `{}`.

```typescript
{
  name: "users",
  path: "/users?page",
  defaultSearch: { page: 1 },       // core merges this under the schema's output
  searchSchema: z.object({
    page: z.number().default(1),     // fires whenever the query omits page
  }),
}
```

**2. Restored after strip** — A rejected key takes its `defaultSearch` value, and the repaired query runs through the schema once more, so the restored value comes back as the schema outputs it too. This ensures navigation doesn't break even when the URL contains garbage. `defaultSearch` is the **only** source consulted here — the plugin does not mine leftovers out of `defaultParams`.

Write `defaultSearch` values in the form the schema outputs (`page: 1`, not `"1"`): a restored value goes through the schema, while role 1 merges it as written. A schema that throws on a restored value refuses the navigation.

```
URL: /users?page=abc
→ after strip: { }
→ restored: { page: 1 }
→ validated again: { page: 1 }
→ state.search = { page: 1 }, path = "/users?page=1"
```

## 11. Dev-Time Validation

When `mode: "development"`, the plugin validates `defaultSearch` at `usePlugin()` time — before any navigation happens.

```typescript
const routes = [
  {
    name: "users",
    path: "/users?page",
    defaultSearch: { page: "not-a-number" }, // violates schema (string instead of number)
    searchSchema: z.object({
      page: z.number().int().positive(),
    }),
  },
];

router.usePlugin(searchSchemaPlugin({ mode: "development" }));
// The router's logger warns — on the console by default:
// [search-schema-plugin] Route "users": defaultSearch does not pass
// searchSchema — it is trusted config and will still reach state and the URL at
// runtime (the plugin validates user input, not config). Fix the route's
// defaultSearch to satisfy its searchSchema.
```

This is a `logger.warn` of the router (not an error) — the router continues to function. It fires at plugin registration, and again when a route is added, replaced or has its `defaultSearch` updated ([Dynamic Routes](#12-dynamic-routes)) — never on a navigation. A schema that throws on the default draws a warning as well, with the error, whether it throws synchronously — an answer whose `then` throws on its read included — or through a rejected Promise of any realm or any other thenable, as zod does when a transform or a refinement throws; the check goes on to the other routes. A schema that answers with neither `issues` nor a `value`, nor a callable `then`, is not a Standard Schema result: `usePlugin()` throws a `TypeError`.

Production mode (`mode: "production"`) skips this check entirely.

### Contract: an invalid `defaultSearch` still reaches state at runtime

The dev-time check above is a **config lint**, not a runtime gate. The plugin's runtime guarantee — "invalid values never reach `state`" — is scoped to **user input** (URL / `navigate()` arguments). `defaultSearch` is **trusted developer config**: the router core injects it into `state.search`, `state.path`, `router.buildPath()`, and `isActiveRoute()` comparisons at layers _below_ the `forwardState` interceptor the plugin hooks. So a `defaultSearch` value that violates its own `searchSchema` **reaches `state` and the URL at runtime**, on every navigation, in **every** `mode` (including `mode: "production"`) — the plugin cannot strip it, and `onError` does not change it. The warning text says as much, which is why it is worth reading rather than silencing:

```typescript
// defaultSearch: { page: -5 }, searchSchema requires page > 0
await router.navigate("products", {}, {}); // no input supplied by the caller
router.getState()?.search; // { page: -5 }   ← invalid default in state
router.getState()?.path; // "/products?page=-5"
```

**Fix:** keep `defaultSearch` consistent with `searchSchema` (the dev warning flags this at authoring time). To fill _absent_ values from the schema instead, use the schema's own `.default()` — those are valid by construction.

## 12. Dynamic Routes

When the route tree is mutated at runtime via `getRoutesApi(router)` (`add` / `replace` / `update`), the plugin re-validates the affected `defaultSearch` in development mode. It subscribes to tree changes with `getRoutesApi(router).subscribeChanges()` (a `TREE_CHANGED` listener):

```typescript
import { getRoutesApi } from "@real-router/core/api";

// Plugin is already registered
getRoutesApi(router).add([
  {
    name: "products",
    path: "/products?category",
    defaultSearch: { category: "all" },
    searchSchema: z.object({
      category: z.enum(["all", "featured", "sale"]),
    }),
  },
]);
// In dev mode: immediately validates defaultSearch.category against schema
// "all" is valid → no warning
```

The subscription reacts to each mutation op after it commits:

- `add` — validates the whole added subtree (flat, full dotted names)
- `replace` — validates the whole new table, as registration does: a route declared again under a name the old table had, as an HMR update declares its routes, is checked too, and a default its schema rejects is warned about on every `replace()`
- `update` — re-validates the route when its `defaultSearch` changed
- `remove` / `clear` — no-op (routes are gone); `rootPath` — no-op too (it carries no routes)

This check is dev-only — `mode: "production"` registers no subscription and skips it, matching the initial tree walk.

A throw out of the check — a schema that answers with neither `issues` nor a `value`, nor a callable `then` — does not undo the mutation: it has committed, and core logs the error as one of a `TREE_CHANGED` listener.

> **Note:** the subscription fires on `defaultSearch` changes, not on a `searchSchema` swap. Updating a route's schema via `update(name, { searchSchema })` does not re-validate its existing `defaultSearch` — custom fields don't emit a structural `TREE_CHANGED`. Keep the two consistent when patching either.

## 13. Interaction with Other Plugins

### `@real-router/persistent-params-plugin`

Both plugins intercept `forwardState`. Because interceptors execute in **LIFO order** (last registered = outermost = runs first), the registration order determines whether persistent params are included in schema validation.

**`persistent-params` registered first, `search-schema` registered second (recommended):**

```typescript
router.usePlugin(persistentParamsPluginFactory({ lang: "en" }));
router.usePlugin(searchSchemaPlugin());
// LIFO: search-schema is outermost → it calls next() → persistent-params runs
// → persistent-params injects params BEFORE schema validates
// → schema sees lang: "en" and can validate/allow it
```

**`search-schema` registered first, `persistent-params` registered second:**

```typescript
router.usePlugin(searchSchemaPlugin());
router.usePlugin(persistentParamsPluginFactory({ lang: "en" }));
// LIFO: persistent-params is outermost → it calls next() → search-schema runs
// → schema validates BEFORE lang is injected
// → persistent params bypass schema validation
```

Choose the order based on whether persistent params should be subject to schema validation. In most cases, registering `persistent-params-plugin` first and `search-schema-plugin` second is the safer default: persistent params are declared (and presumably valid), so validating them together with route-specific params gives one consistent validation point.

> **What this plugin validates.** The route's **query channel**, `state.search`, on both directions: the explicit `search` argument, a parsed URL's query, a `forwardTo` hop's `defaultSearch`, and anything an inner interceptor injected there (e.g. `persistent-params-plugin`). The params bag — the route's **path slots**, its ancestors', and the application's own data — is never handed to the schema, so a query schema cannot rewrite it or, under `strict: true`, delete a key from it.

### `@real-router/browser-plugin`

No special interaction. Browser plugin syncs state with the browser URL; search-schema validates `state.search`. Register order doesn't matter for correctness — browser-plugin uses the `start` interceptor, search-schema uses `forwardState`.

### `@real-router/validation-plugin`

No conflict. `validation-plugin` validates router API arguments (guards against wrong argument types in `navigate()`, `buildPath()`, etc.) and is recommended for development. `search-schema-plugin` validates URL content at runtime and runs in production too. They serve different purposes and can coexist.

## 14. Teardown

`router.usePlugin()` returns an `Unsubscribe` function. Calling it triggers `teardown` on the plugin, which removes the `forwardState` interceptor and the tree-changes subscription:

```typescript
const unsubscribe = router.usePlugin(searchSchemaPlugin());

// Later:
unsubscribe();
// → forwardState interceptor removed
// → subscribeChanges (TREE_CHANGED) subscription removed (dev mode)
// → router restored to previous state
```

After unsubscription, the plugin can be re-registered with a different configuration.

## 15. Module Augmentation

`@real-router/search-schema-plugin` augments the `Route` interface from `@real-router/core` to add the `searchSchema` field. Import the package once in your app entry (or any file that processes routes) to activate type inference:

```typescript
import "@real-router/search-schema-plugin";

// Now TypeScript knows about Route.searchSchema:
const routes: Route[] = [
  {
    name: "users",
    path: "/users?page",
    searchSchema: z.object({ page: z.number() }), // ✅ typed
  },
];
```

The augmentation is:

```typescript
declare module "@real-router/core" {
  interface Route {
    searchSchema?: StandardSchemaV1;
  }
}
```

`searchSchema` accepts any object that implements the `StandardSchemaV1` interface — Zod schemas, Valibot schemas, ArkType types, or a hand-rolled object with a `~standard.validate()` method.

> **Async schemas are not supported.** If `~standard.validate()` returns a `Promise` of any realm, or any other thenable, the plugin throws `TypeError` immediately; a result object that carries a callable `then` counts as one. `forwardState` is synchronous by design. zod answers a throw in a transform or a refinement with a rejected Promise: the plugin handles that rejection, so it never reaches `unhandledRejection`, and in mode `"development"` without `onError` logs its error. A throw in an async refinement or transform leaves one more rejected Promise, which zod abandons before it answers: the plugin never sees that one, and it stays unhandled.

## 16. Related Pages

- [Plugin Architecture](./plugin-architecture) — How interceptors work, LIFO ordering, `addInterceptor` API
- [Route](./Route) — Route config reference, `searchSchema` and `defaultSearch` fields
- [persistent-params-plugin](./persistent-params-plugin) — Similar `forwardState` interceptor pattern
- [validation-plugin](./validation-plugin) — Dev-time argument validation (different purpose)
- [forwardState](./forwardState) — The interceptable method this plugin wraps
