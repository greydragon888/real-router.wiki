# router.buildPath

## 1. Overview

- **What it does**: Builds URL path for a route by name and parameters. Applies encoders, substitutes the route's defaults (`defaultParams` on the path channel, `defaultSearch` on the query channel), performs URL encoding.
- **When to use**:
  - For programmatic URL building
  - In links `<a href={router.buildPath("route", params)}>`
  - For navigation with `window.location.href`
  - For generating redirect URLs

## 2. Signature

```typescript
router.buildPath(route: string, params?: Params, search?: SearchParams): string
```

> **Two channels since RFC-4 M2 (#1548).** `params` is the PATH channel, `search`
> the QUERY channel. Riding a `?`-declared query name in the `params` bag — the
> v1 single-bag form — no longer prints it: `buildPath` composes its URL through
> the same pipeline `navigate` uses, and the query string comes from the query
> channel alone. Spell query params in the third argument.

### Usage Examples

```typescript
// Simple route
router.buildPath("home"); // "/home"

// With path parameters
router.buildPath("user", { id: "42" }); // "/user/42"

// With query parameters — the THIRD argument, not the params bag
router.buildPath("search", {}, { q: "hello", page: "1" }); // "/search?q=hello&page=1"

// With rootPath
getPluginApi(router).setRootPath("/base");
router.buildPath("home"); // "/base/home"

// For UNKNOWN_ROUTE
router.buildPath("@@router/UNKNOWN_ROUTE", { path: "/not-found" }); // "/not-found"
```

## 3. Parameters

### `route` (required)

- **Type**: `string`
- **Purpose**: Route name (dot-notation for nested: `"users.profile"`)
- **Allowed values**: Non-empty string that exists in the route tree
- **On error**:
  - `TypeError` — empty string or not a string
  - `Error` — route not found

### `params` (optional)

- **Type**: `Params` (Record<string, unknown>)
- **Purpose**: Parameters to substitute in path and query
- **Allowed values**: Plain object or `Object.create(null)`
- **Default**: `{}`

### Type Coercion for Parameters

| Value Type   | Result               | Example                                                   |
| ------------ | -------------------- | --------------------------------------------------------- |
| `string`     | As is                | `"42"` → `"42"`                                           |
| `number`     | `String()`           | `42` → `"42"`, `NaN` → `"NaN"`, `Infinity` → `"Infinity"` |
| `boolean`    | `"true"` / `"false"` | `true` → `"true"`                                         |
| `array`      | JSON, then encoded   | `["a","b"]` → `"%5B%22a%22,%22b%22%5D"`                   |
| `""` (empty) | URL path: Error. Query: `?key=` | Does not match default path pattern            |
| `null`       | URL path: Error. Query: `?key` (key-only) | Serialized via `nullFormat`           |
| `undefined`  | **Stripped** (both path and query) | Key absent from URL                          |
| Symbol keys  | Ignored              | Only string keys are used                                 |

### `undefined` Contract

`router.buildPath("x", { a: 1, b: undefined })` produces the same URL as `router.buildPath("x", { a: 1 })`. `undefined` values are stripped at the `@real-router/core` boundary, independent of the query-string engine. The contract also applies after `addBuildPathInterceptor` callbacks run — if an interceptor injects `undefined`, it's scrubbed before the URL is built.

| Input                                    | URL output                  |
| ---------------------------------------- | --------------------------- |
| `{ q: "hello", page: undefined }`        | `/search?q=hello`           |
| `{ q: "hello", page: null }`             | `/search?q=hello&page`      |
| `{ q: "hello", page: "" }`               | `/search?q=hello&page=`     |
| `{ q: "hello", page: 0 }`                | `/search?q=hello&page=0`    |
| `{ q: "hello", page: false }`            | `/search?q=hello&page=false`|

`null`, `""`, `0`, `false` are preserved (falsy-but-defined). Only `undefined` is stripped.

See [Params Contract in core README](https://github.com/greydragon888/real-router/blob/master/packages/core/README.md#params-contract) for the full contract.

## 4. Return Value

- **Type**: `string`
- **Format**: URL path with query string (if there are query params)
- **URL encoding**: Automatic for special characters, Unicode, spaces

### Return Value Examples

```typescript
"/home"; // Simple path
"/user/42"; // Path with parameter
"/search?q=hello"; // Path with query
"/search?q=hello%20world"; // URL-encoded space
"/search?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82"; // URL-encoded Cyrillic
"/base/home"; // With rootPath
```

## 5. Side Effects

Method has no side effects — it's a pure function.

**Note**: Params are passed to encoder as frozen copy — mutation attempt will throw `TypeError`.

### Interceptor Pipeline

Before params reach the route tree, they pass through any registered **buildPath interceptors**. Interceptors are registered via [`addBuildPathInterceptor`](./addBuildPathInterceptor) and execute in FIFO order:

```typescript
// Plugin registers an interceptor
const api = getPluginApi(router);
const unsubscribe = api.addBuildPathInterceptor((routeName, params) => {
  return { ...params, lang: "en" }; // inject lang into every buildPath call
});

router.buildPath("home"); // "/home?lang=en"
```

When no interceptors are registered, params pass through unchanged (zero overhead).

## 6. Possible Errors

| Condition                      | Error Type  | Message                                                   |
| ------------------------------ | ----------- | --------------------------------------------------------- |
| `route` not a string           | `TypeError` | `buildPath: route must be a non-empty string, got {type}` |
| `route` empty string           | `TypeError` | `buildPath: route must be a non-empty string, got ""`     |
| Route not found                | `Error`     | `{route} is not defined`                                  |
| Missing required param         | `Error`     | `missing parameters: {params}`                            |
| Param doesn't match constraint | `Error`     | `invalid format for {param}`                              |
| Encoder threw error            | Propagated  | Custom error                                              |
| Encoder mutates params         | `TypeError` | Cannot assign to read only property                       |

### Error Examples

```typescript
// TypeError: not a string
router.buildPath(123); // "route must be a non-empty string, got number"
router.buildPath(""); // "route must be a non-empty string, got \"\""

// Error: route not found
router.buildPath("nonexistent"); // "nonexistent is not defined"

// Error: missing params
router.buildPath("user", {}); // "missing parameters: id"
```

## 7. Related Methods

| Method                                                                        | When to use                                       |
| ----------------------------------------------------------------------------- | ------------------------------------------------- |
| `getPluginApi(router).matchPath()`                                            | Reverse operation — URL → state                   |
| `navigate()`                                                                  | Navigation (uses buildPath internally)            |
| `getPluginApi(router).setRootPath()`                                          | Set base path                                     |
| `getPluginApi(router).getRootPath()`                                          | Get current base path                             |
| [`getPluginApi(router).addBuildPathInterceptor()`](./addBuildPathInterceptor) | Register param transformer for buildPath pipeline |

## 8. Behavior

### Main Scenarios

```typescript
// Simple path
router.buildPath("home"); // "/home"

// Path with parameters
getRoutesApi(router).add({ name: "user", path: "/user/:id" });
router.buildPath("user", { id: "42" }); // "/user/42"

// Query parameters
getRoutesApi(router).add({ name: "search", path: "/search?q" });
router.buildPath("search", {}, { q: "test" }); // "/search?q=test"
router.buildPath("search", { q: "test" }); // "/search" — retired single-bag form

// Multiple query params
getRoutesApi(router).add({ name: "search", path: "/search?q&page" });
router.buildPath("search", {}, { q: "test", page: "1" }); // "/search?q=test&page=1"
```

### UNKNOWN_ROUTE

```typescript
// Returns path from params
router.buildPath("@@router/UNKNOWN_ROUTE", { path: "/not-found" }); // "/not-found"

// Empty string if path is not string
router.buildPath("@@router/UNKNOWN_ROUTE", { path: 404 }); // ""
```

### setRootPath / getRootPath

```typescript
expect(getPluginApi(router).getRootPath()).toBe("");

getPluginApi(router).setRootPath("/base");
expect(getPluginApi(router).getRootPath()).toBe("/base");
expect(router.buildPath("home")).toBe("/base/home");
```

### Encoders (Freeze Protection)

```typescript
// The encoder receives and returns BOTH channels
getRoutesApi(router).add({
  name: "user",
  path: "/user/:id",
  encodeParams: ({ params, search }) => ({
    params: { ...params, id: `encoded-${params.id}` },
    search,
  }),
});
router.buildPath("user", { id: "42" }); // "/user/encoded-42"

// Params are passed frozen
getRoutesApi(router).add({
  name: "user",
  path: "/user/:id",
  encodeParams: ({ params, search }) => {
    // both channels arrive frozen — Object.isFrozen(params) === true
    return { params: { ...params }, search }; // build new objects
  },
});

// Mutation throws TypeError
getRoutesApi(router).add({
  name: "user",
  path: "/user/:id",
  encodeParams: ({ params, search }) => {
    params.id = "mutated"; // TypeError!
    return { params, search };
  },
});

// Original params are not modified
const originalParams = { id: "42" };
router.buildPath("user", originalParams);
expect(originalParams.id).toBe("42"); // Not changed
```

### Caching (Lifecycle-based)

```typescript
// Works before router.start() (cold call)
const coldRouter = createTestRouter();
coldRouter.buildPath("home"); // "/home" — fallback without cache

// After start() uses cache
await router.start();
router.buildPath("home"); // Uses cached buildOptions

// Options are immutable — set at creation time via createRouter(routes, options)
const router2 = createRouter(routes, { trailingSlash: "always" });
await router2.start();
router2.buildPath("home"); // "/home/"
```

### Numeric Values

```typescript
getRoutesApi(router).add({ name: "user", path: "/user/:id" });

router.buildPath("user", { id: 0 }); // "/user/0"
router.buildPath("user", { id: -1 }); // "/user/-1"
router.buildPath("user", { id: NaN }); // "/user/NaN"
router.buildPath("user", { id: Infinity }); // "/user/Infinity"
router.buildPath("user", { id: -Infinity }); // "/user/-Infinity"
router.buildPath("user", { id: -0 }); // "/user/0" (JS behavior)
```

### Boolean Values

```typescript
getRoutesApi(router).add({ name: "filter", path: "/filter/:active" });

router.buildPath("filter", { active: true }); // "/filter/true"
router.buildPath("filter", { active: false }); // "/filter/false"
```

### Arrays

```typescript
getRoutesApi(router).add({ name: "user", path: "/user/:ids" });

// An array value is JSON-serialized, then URL-encoded.
router.buildPath("user", { ids: ["1", "2", "3"] });
// → "/user/%5B%221%22,%222%22,%223%22%5D"  (decodes to /user/["1","2","3"])
```

### URL Encoding

```typescript
// Query params
getRoutesApi(router).add({ name: "search", path: "/search?q" });

router.buildPath("search", {}, { q: "hello world" }); // "/search?q=hello%20world"
router.buildPath("search", {}, { q: "a&b=c" }); // "/search?q=a%26b%3Dc"
router.buildPath("search", {}, { q: "привет" }); // URL-encoded Cyrillic
router.buildPath("search", {}, { q: "🎉" }); // URL-encoded emoji

// Path params
getRoutesApi(router).add({ name: "user", path: "/user/:name" });

router.buildPath("user", { name: "John Doe" }); // "/user/John%20Doe"
router.buildPath("user", { name: "Иван" }); // URL-encoded Cyrillic
```

### defaultParams + Encoder

```typescript
getRoutesApi(router).add({
  name: "user",
  path: "/user/:id",
  defaultParams: { id: "0" },
  encodeParams: ({ params, search }) => ({
    params: { ...params, id: `encoded-${params.id}` },
    search,
  }),
});

// Without params: defaultParams → encoder
router.buildPath("user"); // "/user/encoded-0"

// With params: override defaultParams → encoder
router.buildPath("user", { id: "42" }); // "/user/encoded-42"
```

### defaultSearch (query-channel defaults)

A route's query defaults are applied whether or not you name the query channel,
so the href a link renders is the URL a click commits:

```typescript
getRoutesApi(router).add({
  name: "search",
  path: "/search?q&page",
  defaultSearch: { page: "1" },
});

// No query channel named — the default still prints
router.buildPath("search"); // "/search?page=1"

// Other query values merge with it
router.buildPath("search", {}, { q: "shoes" }); // "/search?q=shoes&page=1"

// An explicit value outranks the default
router.buildPath("search", {}, { page: "3" }); // "/search?page=3"
```

### Deeply Nested Routes

```typescript
// 10-level deep
const deepName = "level10.level9.level8...leaf";
router.buildPath(deepName); // "/l10/l9/l8.../leaf"

// 50-level deep (stress test)
// Works correctly
```

### Prototype Pollution Protection

```typescript
// Object.create(null) params work
const nullProtoParams = Object.create(null);
nullProtoParams.id = "42";
router.buildPath("user", nullProtoParams); // "/user/42"

// Symbol keys are ignored
const params = { [Symbol("id")]: "ignored", id: "123" };
router.buildPath("user", params); // "/user/123"

// Inherited properties are ignored
const proto = { inheritedId: "inherited" };
const params = Object.create(proto);
params.id = "42";
router.buildPath("user", params); // "/user/42" (not "inherited")
```

### Edge Cases

- **Empty string param**: Error (doesn't match default pattern)
- **Whitespace-only**: URL-encoded (`"   "` → `"%20%20%20"`)
- **Extra params**: Added as query params
- **Route name validation**: Only ASCII, underscores, hyphens, dots

### Guarantees

- Pure function without side effects
- Params frozen before passing to encoder
- Original params are not mutated
- URL encoding for special characters and Unicode
- defaultParams merged with params; defaultSearch merged into the query channel
- The URL matches what `navigate` commits for the same intent — including when no query channel is named
- Encoder applied after merge with defaultParams
- Constraint checked after encoder
- Caching of buildOptions after start()
- Works before start() with fallback
- Support for Object.create(null) params
- Symbol keys are ignored

---

## Migration from router5

### Version Comparison

|                         | router5                           | Real Router                                  |
| ----------------------- | --------------------------------- | -------------------------------------------- |
| **Signature**           | `(route, params) => string`       | `(route: string, params?: Params) => string` |
| **Route validation**    | No                                | TypeError for non-strings and empty string   |
| **Freeze params**       | No                                | Frozen copy in encoder                       |
| **Options caching**     | No (getOptions() call every time) | Cache created at start()                     |
| **UNKNOWN_ROUTE**       | `params.path` directly            | Check `isString(params?.path)`               |
| **defaultParams merge** | Always spread                     | Optimization: Object.hasOwn check            |
| **TypeScript**          | JavaScript                        | Full typing                                  |

### Breaking Changes

| Severity | What Changed     | Was                               | Now                                | Impact                        |
| -------- | ---------------- | --------------------------------- | ---------------------------------- | ----------------------------- |
| MEDIUM   | Route validation | Crashed with unclear error        | TypeError with clear message       | Improvement (used to crash)   |
| MEDIUM   | Encoder mutation | Params were mutated               | TypeError on mutation attempt      | Breaks encoders with mutation |
| LOW      | UNKNOWN_ROUTE    | Returns `params.path` of any type | Returns `""` if path is not string | Safer                         |
| LOW      | Options schema   | `trailingSlashMode`               | `trailingSlash`                    | Option renamed                |

### Examples

```typescript
// Code that will break (encoder with mutation)
getRoutesApi(router).add({
  name: "user",
  path: "/user/:id",
  encodeParams: ({ params }) => {
    params.id = `encoded-${params.id}`; // Worked in master
    return { params, search: {} }; // Current: TypeError
  },
});

// Code after migration
getRoutesApi(router).add({
  name: "user",
  path: "/user/:id",
  encodeParams: ({ params, search }) => ({
    params: { ...params, id: `encoded-${params.id}` },
    search,
  }),
});

// Code that may change behavior (UNKNOWN_ROUTE with non-string path)
router.buildPath("@@router/UNKNOWN_ROUTE", { path: 404 });
// router5: "404" (converted to string)
// Real Router: "" (protection from invalid data)

// Code after migration
router.buildPath("@@router/UNKNOWN_ROUTE", { path: "/404" });
```

### Implementation Changes

#### Improvements

| Aspect                   | Description                                                   |
| ------------------------ | ------------------------------------------------------------- |
| **Route validation**     | TypeError with clear message for non-strings and empty string |
| **Freeze protection**    | Encoder receives frozen copy, original not mutated            |
| **Caching**              | buildOptions created at start(), not on every call            |
| **Optimization**         | Object.hasOwn check instead of always-spread                  |
| **UNKNOWN_ROUTE typing** | Check `isString(params?.path)`                                |
| **TypeScript**           | Full typing of parameters and return value                    |

### Options Schema Changes

| router5             | Real Router         | Description |
| ------------------- | ------------------- | ----------- |
| `trailingSlashMode` | `trailingSlash`     | Renamed     |
| `queryParamsMode`   | `queryParamsMode`   | No change   |
| `queryParams`       | `queryParams`       | No change   |
| `urlParamsEncoding` | `urlParamsEncoding` | No change   |

### Migration Guide

#### Checklist

- [ ] Rewrite encoders without params mutation (use spread or Object.assign)
- [ ] Update usage of `trailingSlashMode` → `trailingSlash`
- [ ] Check UNKNOWN_ROUTE with non-string path — now returns `""`
- [ ] Update error handling (new TypeErrors with clear messages)

#### Migration Examples

```typescript
// Was (encoder with mutation)
encodeParams: (params) => {
  params.id = String(params.id);
  return params;
};

// Now (two channels in, two channels out, new objects)
encodeParams: ({ params, search }) => ({
  params: { ...params, id: String(params.id) },
  search,
});

// Was (trailingSlashMode)
createRouter(routes, { trailingSlashMode: "always" });

// Now (trailingSlash)
createRouter(routes, { trailingSlash: "always" });
```

### Summary

| Category         | Status                                    |
| ---------------- | ----------------------------------------- |
| Breaking Changes | MEDIUM (encoder mutation, options schema) |
| New validation   | TypeError for route                       |
| Optimizations    | Caching, freeze protection                |
| Security         | Frozen params in encoder                  |
| TypeScript       | Full typing                               |

> **Maximum severity**: MEDIUM
>
> **Main changes**:
>
> 1. **Encoder mutation forbidden** — params are now frozen, need to return new object
> 2. **Options schema changed** — `trailingSlashMode` → `trailingSlash`
> 3. **Route validation** — TypeError with clear message
> 4. **Optimizations** — caching of buildOptions, conditional spread for defaultParams
>
> **Migration**: medium complexity for encoders with mutation, simple for other code.
