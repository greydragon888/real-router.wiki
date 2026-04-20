# @real-router/search-schema-plugin

## 1. Overview

- **Name**: Search Schema Plugin
- **Package**: `@real-router/search-schema-plugin`
- **Purpose**: Runtime validation of search (query) parameters against a [Standard Schema V1](https://github.com/standard-schema/standard-schema) object declared directly on the route config. Works with any schema library that implements Standard Schema V1 — Zod 3.24+, Valibot 1.0+, ArkType, and others.
- **Typical scenarios**:
  - Ensuring `page` and `limit` are positive integers, never arbitrary strings
  - Stripping unknown query params that shouldn't reach your application code
  - Logging malformed URLs in development while silently recovering in production
  - Validating feature-flag params against an allowed enum

Unlike `@real-router/validation-plugin`, which checks the correctness of router API calls (dev-only), this plugin validates the _content_ of URL search parameters at runtime and runs in **both development and production**.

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
    defaultParams: { page: 1, limit: 20 },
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
// → validation strips invalid params (page, limit), merges defaultParams
// → state.params = { page: 1, limit: 20 }  (defaultParams restored as numbers)
// → console.error in development mode
```

### Alternative Schema Libraries

The plugin works with any [Standard Schema V1](https://github.com/standard-schema/standard-schema)-compatible library. Here are equivalent examples:

```typescript
// Zod
import { z } from "zod";
const schema = z.object({ page: z.number(), q: z.string() });

// Valibot
import * as v from "valibot";
const schema = v.object({ page: v.number(), q: v.string() });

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
| `mode`    | `"development" \| "production"`         | `"development"` | Error reporting mode. `"development"` logs `console.error` + strips. `"production"` silently strips.    |
| `strict`  | `boolean`                               | `false`         | Strip params not described in schema. `false` — unknown params pass through; `true` — unknowns removed. |
| `onError` | `(routeName, params, issues) => Params` | `undefined`     | Custom error handler. Overrides `mode` entirely. Must return clean params. No re-validation is done.    |

**Validation:** Options are validated at factory call time. Invalid values throw `TypeError`:
- `mode`: must be `"development"`, `"production"`, or `undefined`
- `strict`: must be `boolean` or `undefined`
- `onError`: must be `function` or `undefined`

## 5. API

### `searchSchemaPlugin(options?)`

```typescript
function searchSchemaPlugin(options?: SearchSchemaPluginOptions): PluginFactory;
```

Returns a `PluginFactory` to pass to `router.usePlugin()`. Options are validated immediately and frozen — changes after calling `searchSchemaPlugin()` have no effect.

The factory is registered with the router at `usePlugin()` time. On registration, it:

1. Validates `defaultParams` of all existing routes (development mode only, one-shot)
2. Registers a `forwardState` interceptor for runtime param validation
3. Registers an `add` interceptor for dev-time validation of dynamically added routes

Returns an `Unsubscribe` function (from `usePlugin()`). Calling it removes both interceptors and restores the router to its previous state.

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
| `StandardSchemaV1Result`    | Validation result: `{ value }` on success, `{ issues }` on fail |

## 6. How It Works

The plugin registers a `forwardState` interceptor via `getPluginApi(router).addInterceptor("forwardState", fn)`.

`forwardState` is the single internal function that resolves route names and params into a `{ name, params }` state object. It is called during every navigation, URL matching, and `buildState` call — making it the correct single interception point for search param validation in both directions (URL→State and State→URL).

The interceptor pipeline:

```
navigate("users", { page: "abc" })
        │
        ▼
forwardState interceptor (search-schema-plugin)
  ├── calls next(routeName, routeParams)
  │         │
  │         ▼
  │   forwardState interceptor (persistent-params-plugin, if registered)
  │     ├── calls next(routeName, routeParams)
  │     │         │
  │     │         ▼
  │     │   core forwardState
  │     │   merges defaultParams → { name: "users", params: { page: "abc", limit: "20" } }
  │     │         │
  │     └── injects persistent params → { ..., lang: "en" }
  │
  └── runs schema.validate(params)
        ├── success → returns { name, params: validatedParams }
        └── failure → error recovery (strip / console.error / onError)
```

> **Note:** The exact pipeline order depends on plugin registration order. The example above shows `persistent-params-plugin` registered before `search-schema-plugin`. See [Interaction with Other Plugins](#13-interaction-with-other-plugins) for details.

## 7. Validation Pipeline

### URL → State (matching)

```
URL /users?page=abc&limit=5
  → core matchPath()
  → core forwardState() fills defaultParams
  → search-schema forwardState interceptor validates
  → state.params = { page: "1", limit: "5" }  (page stripped → default restored)
```

### State → URL (navigation)

```
router.navigate("users", { page: 2, limit: 50 })
  → search-schema forwardState interceptor validates
  → core builds state + URL
```

> **Important**: `buildPath` is **NOT** affected by schema validation. The plugin only hooks `forwardState`, not the `buildPath` interceptor chain. Standalone `router.buildPath()` calls bypass schema entirely. During `navigate()`, core internally calls `buildPath()` with already-validated params from `forwardState`, so navigate-produced URLs are always clean.

Both URL→State (matching) and State→URL (navigation) pass through `forwardState`. Schema validation happens at application-data level, after `decodeParams` and before `encodeParams`. This means schemas see deserialized values — `z.number().positive()` validates the number `2`, not the string `"2"`.

### Schema ↔ Format Coercion

The plugin validates **decoded** values. Coercion from URL string to typed value happens at the `search-params` layer, controlled by `queryParams` on the router. Align schema types with `queryParams` options:

| Schema                   | Required `queryParams`                 | URL example          | Plugin sees           |
| ------------------------ | -------------------------------------- | -------------------- | --------------------- |
| `z.boolean()`            | `booleanFormat: "auto"` (default)      | `?compact=true`      | `{ compact: true }`   |
| `z.boolean()`            | `booleanFormat: "empty-true"`          | `?compact`           | `{ compact: true }`   |
| `z.number().int()`       | `numberFormat: "auto"` (default)       | `?page=2`            | `{ page: 2 }`         |
| `z.string()`             | any                                    | `?q=hello`           | `{ q: "hello" }`      |
| `z.array(z.string())`    | `arrayFormat: "brackets"` (or other)   | `?tags[]=a&tags[]=b` | `{ tags: ["a","b"] }` |

**Gotcha — mismatched config:** if schema declares `z.boolean()` but router is configured with `booleanFormat: "none"`, the plugin receives the string `"true"` and `z.boolean()` rejects it (silent validation failure in production, fallback to `defaultParams`). Fix by either:

- Keep `booleanFormat: "auto"` (recommended default), OR
- Use `z.coerce.boolean()` in the schema

Same applies for numbers — use `z.coerce.number()` if `numberFormat: "none"` is set.

**Recommended baseline:** keep `queryParams` defaults (`booleanFormat: "auto"`, `numberFormat: "auto"`, `nullFormat: "default"`). They align naturally with typical Zod/Valibot/ArkType schemas.

See also [Params Contract in core README](https://github.com/greydragon888/real-router/blob/master/packages/core/README.md#params-contract) for the full type → URL mapping.

## 8. Error Recovery

When schema validation fails (the schema returns `{ issues }` instead of `{ value }`):

### `mode: "development"` (default)

```
console.error("[search-schema-plugin] Route "users": invalid search params", issues)
→ extracts invalid keys from issues
→ strips them from params
→ merges route's defaultParams back in for stripped keys
```

### `mode: "production"`

```
→ silently extracts invalid keys from issues
→ strips them from params
→ merges route's defaultParams back in for stripped keys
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

When `onError` is set, `console.error` and the built-in strip logic are **never executed**. The returned params are used as-is. Exceptions from `onError` propagate up without suppression — consistent with interceptor behavior in core.

### Strip + Defaults Merge Detail

The built-in strip logic (used when `onError` is not set):

1. Collects all keys mentioned in `issues[].path` (only issues with a non-empty `path` array)
2. Removes those keys from `params`
3. If the route has `defaultParams`, merges them on top: `{ ...defaultParams, ...stripped }`

This ensures stripped params fall back to their declared defaults rather than becoming `undefined`.

> **Note**: Issues without a `path` property (e.g., root-level refinement failures from `.refine()` on the whole object) do not contribute any keys to strip. In this case, no params are removed and `defaultParams` are not merged. Use `onError` callback to handle root-level validation failures explicitly.

## 9. `strict` Mode

| `strict` | Behavior                                                                               |
| -------- | -------------------------------------------------------------------------------------- |
| `false`  | Plugin uses `{ ...originalParams, ...validation.value }` — unknown params pass through |
| `true`   | Plugin uses `validation.value` directly — unknown params are dropped                   |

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

## 10. `defaultParams` Integration

Route-level `defaultParams` play two roles with this plugin:

**1. Filled before validation** — Core's `forwardState` merges `defaultParams` into params before the schema interceptor runs. This means `.default()` in a Zod schema only fires if the param is still `undefined` after core's merge.

```typescript
{
  name: "users",
  path: "/users?page",
  defaultParams: { page: 1 },       // core fills this first (number via numberFormat: "auto")
  searchSchema: z.object({
    page: z.number().default(1),     // only fires if core didn't fill it
  }),
}
```

**2. Restored after strip** — When invalid params are stripped, the built-in strip logic merges `defaultParams` back in for the stripped keys. This ensures navigation doesn't break even when the URL contains garbage.

```
URL: /users?page=abc
→ after strip: { }
→ after defaultParams merge: { page: "1" }
→ state.params = { page: "1" }
```

## 11. Dev-Time Validation

When `mode: "development"`, the plugin validates `defaultParams` at `usePlugin()` time — before any navigation happens.

```typescript
const routes = [
  {
    name: "users",
    path: "/users?page",
    defaultParams: { page: "not-a-number" }, // violates schema (string instead of number)
    searchSchema: z.object({
      page: z.number().int().positive(),
    }),
  },
];

router.usePlugin(searchSchemaPlugin({ mode: "development" }));
// console.warn: [search-schema-plugin] Route "users": defaultParams do not pass searchSchema
```

This is a `console.warn` (not an error) — the router continues to function. The warning fires once, at plugin registration time, not on every navigation.

Production mode (`mode: "production"`) skips this check entirely.

## 12. Dynamic Routes

When routes are added dynamically via `getRoutesApi(router).add(routes)`, the plugin uses the `add` interceptor to validate their `defaultParams` in development mode:

```typescript
import { getRoutesApi } from "@real-router/core/api";

// Plugin is already registered
getRoutesApi(router).add([
  {
    name: "products",
    path: "/products?category",
    defaultParams: { category: "all" },
    searchSchema: z.object({
      category: z.enum(["all", "featured", "sale"]),
    }),
  },
]);
// In dev mode: immediately validates defaultParams.category against schema
// "all" is valid → no warning
```

The `add` interceptor calls `next()` first (routes are added to the tree), then validates the new routes' `defaultParams`. This check is dev-only — production mode skips it, matching the behavior of the initial tree walk.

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

### `@real-router/browser-plugin`

No special interaction. Browser plugin syncs state with the browser URL; search-schema validates state params. Register order doesn't matter for correctness — browser-plugin uses `start` and `buildPath` interceptors, search-schema uses `forwardState` and `add`.

### `@real-router/validation-plugin`

No conflict. `validation-plugin` validates router API arguments (guards against wrong argument types in `navigate()`, `buildPath()`, etc.) and is dev-only. `search-schema-plugin` validates URL content at runtime and runs in production too. They serve different purposes and can coexist.

## 14. Teardown

`router.usePlugin()` returns an `Unsubscribe` function. Calling it triggers `teardown` on the plugin, which removes both the `forwardState` interceptor and the `add` interceptor:

```typescript
const unsubscribe = router.usePlugin(searchSchemaPlugin());

// Later:
unsubscribe();
// → forwardState interceptor removed
// → add interceptor removed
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

> **Async schemas are not supported.** If `~standard.validate()` returns a `Promise`, the plugin throws `TypeError` immediately. `forwardState` is synchronous by design.

## 16. Related Pages

- [Plugin Architecture](./plugin-architecture) — How interceptors work, LIFO ordering, `addInterceptor` API
- [Route](./Route) — Route config reference, `searchSchema` and `defaultParams` fields
- [persistent-params-plugin](./persistent-params-plugin) — Similar `forwardState` interceptor pattern
- [validation-plugin](./validation-plugin) — Dev-time argument validation (different purpose)
- [forwardState](./forwardState) — The interceptable method this plugin wraps
