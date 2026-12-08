# router.buildPath

## 1. Overview

- **What it does**: Builds URL path for a route by name and parameters. Applies encoders, substitutes the route's defaults (`defaultParams` on the path channel, `defaultSearch` on the query channel), performs URL encoding.
- **When to use**:
  - For programmatic URL building
  - In links `<a href={router.buildPath("route", params)}>`
  - For navigation with `window.location.href`
  - For generating redirect URLs

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
router.buildPath(route: string, params?: Params, search?: SearchParams): string
```

> **An own `__proto__` key is DROPPED, not refused.** The router copies your bag
> into one of its own before committing, and that copy skips this one name
> deliberately. Every OTHER key is stored as ordinary data whatever it is called
> — `constructor`, `toString` and the rest of `Object.prototype`'s members
> included. `buildPath` returns a string and builds no state, so what you see
> here is the URL: the name is never printed, and no state built from that path
> carries it among its own keys either.
> ⚠ **It is dropped because of what the NEXT hop does with the bag, not because
> the router cannot store it.** The router's own copy would keep the name
> happily. What it cannot make safe is your merge: `__proto__` is the only
> ACCESSOR on `Object.prototype`, so the moment anyone folds the bag into
> another object — `Object.assign(…)`, a `for…in` copy, `dst[key] = value` — an
> OBJECT value replaces that target's PROTOTYPE instead of becoming an entry,
> silently and with no error. `state.params` / `state.search` are the
> most-merged objects the router hands out, so the name is withheld from them. A
> route's own custom fields and a plugin's `state.context` namespace KEEP it,
> for the mirror reason: nobody merges those.
>
> ⚠ Preserving it instead was shipped briefly and reverted. `Object.assign`
> drops the key even for a harmless string value, so "your `?__proto__=1` is not
> discarded" held for exactly one hop and then failed somewhere else.
>
> ⚠ One level deep, deliberately. The copy is per key, so an object-valued entry
> is carried by REFERENCE: a bag nested inside your bag stays yours, unfrozen
> and with the keys you gave it, and `Object.assign({}, …)` or `JSON.stringify`
> still reach it there. Sanitise what you nest, or keep the channels flat.
>
> It is dropped rather than rejected because bags routinely arrive from outside
> your code — `JSON.parse` of a server response, `history.state`, a query string
> you parsed yourself — and a router that threw on them would break links and the
> Back button. Rename the field if you need to carry that name as data.
>
> ⚠ The guarantee covers an ORDINARY bag: plain data that does not change while
> the router reads it. Nothing is promised about a bag backed by accessors that
> rewrite it mid-read — that one is yours to control.

> **Two channels.** `params` is the PATH channel, `search` the QUERY channel.
> A `?`-declared query name riding in the `params` bag is **not printed**:
> `buildPath` composes its URL through the same pipeline `navigate` uses, and the
> query string comes from the query channel alone. Spell query params in the
> third argument.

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
  - `TypeError` — empty string or not a string, **only with `@real-router/validation-plugin`**
  - `Error` — route not found; in bare core a non-string name lands here too, since nothing checks the type first

### `params` (optional)

- **Type**: `Params` — its values are [state values](State#params)
- **Purpose**: Parameters to substitute in path and query
- **Allowed values**: Plain object or `Object.create(null)`
- **Default**: `{}`
- **An absent bag has three spellings and one meaning**: omitting the argument,
  `undefined` and `null` all mean "no params". Do not read the `null` row of the
  table below as covering this — that row is about a key's VALUE, which is a
  different thing.

### Type Coercion for Parameters

| Value Type   | Result                                    | Example                                                   |
| ------------ | ----------------------------------------- | --------------------------------------------------------- |
| `string`     | As is                                     | `"42"` → `"42"`                                           |
| `number`     | `String()`                                | `42` → `"42"`, `NaN` → `"NaN"`, `Infinity` → `"Infinity"` |
| `boolean`    | `"true"` / `"false"`                      | `true` → `"true"`                                         |
| `array`      | JSON, then encoded                        | `["a","b"]` → `"%5B%22a%22,%22b%22%5D"`                   |
| `""` (empty) | URL path: Error. Query: `?key=`           | Does not match default path pattern                       |
| `null`       | URL path: Error. Query: `?key` (key-only) | Serialized via `nullFormat`                               |
| `undefined`  | **Stripped** (both path and query)        | Key absent from URL                                       |
| Symbol keys  | Ignored                                   | Only string keys are used                                 |

### `undefined` Contract

`router.buildPath("x", { a: 1, b: undefined })` produces the same URL as `router.buildPath("x", { a: 1 })`. `undefined` values are stripped at the `@real-router/core` boundary, independent of the query-string engine. The contract also applies after the interceptor chain runs — if an interceptor injects `undefined`, it's scrubbed before the URL is built.

| Input                             | URL output                   |
| --------------------------------- | ---------------------------- |
| `{ q: "hello", page: undefined }` | `/search?q=hello`            |
| `{ q: "hello", page: null }`      | `/search?q=hello&page`       |
| `{ q: "hello", page: "" }`        | `/search?q=hello&page=`      |
| `{ q: "hello", page: 0 }`         | `/search?q=hello&page=0`     |
| `{ q: "hello", page: false }`     | `/search?q=hello&page=false` |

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

**Note**: The encoder receives a live copy — not frozen, and a write into it does not throw: it lands in the URL this call prints (see the encoder examples below). Writing its keys does not touch the caller's own bag; a nested value is still the caller's.

### Interceptor Pipeline

Before the URL is printed, the caller's intent passes through any registered **`forwardState` interceptors** — the same chain `navigate()` runs. Interceptors are registered via [`addInterceptor("forwardState", …)`](./plugin-architecture#addinterceptor). Each one receives `next` — the rest of the chain — followed by the method's own arguments, and calls it to continue. Several interceptors form an onion: the **last registered runs first** and wraps the ones before it.

```typescript
// Plugin registers an interceptor
const api = getPluginApi(router);
const unsubscribe = api.addInterceptor(
  "forwardState",
  // Persistent params are QUERY params, so they go in the search channel — the
  // one the query string is printed from.
  (next, name, params, search) => {
    const state = next(name, params, search);

    return { ...state, search: { lang: "en", ...state.search } };
  },
); // inject lang into every navigation AND every href

router.buildPath("home"); // "/home?lang=en"
```

⚠ **The seam runs ABOVE the route-default merge**, so what you inject there outranks a route's `defaultSearch` — and it is the same position the injection takes for `navigate()`. That is what makes the href a `<Link>` renders and the URL a click commits one string, rather than two answers about one intent.

When no interceptors are registered, the intent passes through unchanged (zero overhead).

## 6. Possible Errors

| Condition                                                                                      | Error Type  | Message                                                           |
| ---------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------- |
| `route` not a string — **with `@real-router/validation-plugin`**                               | `TypeError` | `[router.buildPath] route must be a non-empty string, got number` |
| `route` empty string — **with the plugin**                                                     | `TypeError` | `[router.buildPath] route must be a non-empty string, got ""`     |
| Route not found — and any non-string name in **bare core**, which never reaches the type check | `Error`     | `[router.buildPath] 'nope' is not defined`                |
| Missing required param                                                                         | `Error`     | `[router.buildPath] Missing required param 'id'`          |
| Param doesn't match constraint                                                                 | `Error`     | `invalid format for {param}`                                      |
| Encoder threw error                                                                            | Propagated  | Custom error                                                      |

### Error Examples

```typescript
// With @real-router/validation-plugin — the argument shape is checked first
// @ts-expect-error — a route name is a string
router.buildPath(123); // TypeError: [router.buildPath] route must be a non-empty string, got number
router.buildPath(""); // TypeError: [router.buildPath] route must be a non-empty string, got ""

// Bare core has no such check — a non-string name simply matches no route
// @ts-expect-error — a route name is a string
router.buildPath(123); // Error: [router.buildPath] '123' is not defined

// Route not found (both modes)
router.buildPath("nonexistent"); // Error: [router.buildPath] 'nonexistent' is not defined

// Missing required param (both modes)
router.buildPath("user", {}); // Error: [router.buildPath] Missing required param 'id'
```

## 7. Related Methods

| Method                                                                                        | When to use                            |
| --------------------------------------------------------------------------------------------- | -------------------------------------- |
| `getPluginApi(router).matchPath()`                                                            | Reverse operation — URL → state        |
| `navigate()`                                                                                  | Navigation (uses buildPath internally) |
| `getPluginApi(router).setRootPath()`                                                          | Set base path                          |
| `getPluginApi(router).getRootPath()`                                                          | Get current base path                  |
| [`getPluginApi(router).addInterceptor("forwardState", …)`](./plugin-architecture#addinterceptor) | Wrap the chain this door runs          |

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

### Encoders (Working Copy)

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

// The bag is LIVE — build a new object, do not write into this one
getRoutesApi(router).add({
  name: "user",
  path: "/user/:id",
  encodeParams: ({ params, search }) => {
    // Object.isFrozen(params) === false, through buildPath and through
    // navigate. The bag is the router's working copy: a write here changes
    // the URL it prints — not the caller's params, and not state.params.
    return { params: { ...params }, search }; // build new objects
  },
});

// A write does NOT throw — it lands in the printed path
getRoutesApi(router).add({
  name: "user",
  path: "/user/:id",
  encodeParams: ({ params, search }) => {
    params.id = "mutated"; // path → /user/mutated; state.params keeps the caller's id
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
const coldRouter = createRouter(routes);
coldRouter.buildPath("home"); // "/home" — fallback without cache

// After start() uses cache
await router.start("/home");
router.buildPath("home"); // Uses cached buildOptions

// Options are immutable — set at creation time via createRouter(routes, options)
const router2 = createRouter(routes, { trailingSlash: "always" });
await router2.start("/home/");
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
const symbolKeyed = { [Symbol("id")]: "ignored", id: "123" };
router.buildPath("user", symbolKeyed); // "/user/123"

// Inherited properties are ignored
const proto = { inheritedId: "inherited" };
const inheriting = Object.create(proto);
inheriting.id = "42";
router.buildPath("user", inheriting); // "/user/42" (not "inherited")
```

### Edge Cases

- **Empty string param**: Error (doesn't match default pattern)
- **Whitespace-only**: URL-encoded (`"   "` → `"%20%20%20"`)
- **Extra params**: a key in `params` that names no path slot is not printed — query params go in the third argument, where an undeclared one prints only under `queryParamsMode: "loose"`
- **Route name validation**: Only ASCII, underscores, hyphens, dots

### Guarantees

- Pure function without side effects
- The encoder gets a shallow copy, so writing its keys does not mutate the caller's params, while a nested value it edits in place is still the caller's (the copy itself is not frozen)
- URL encoding for special characters and Unicode
- defaultParams merged with params; defaultSearch merged into the query channel
- The URL matches what `navigate` commits for the same intent — including when no query channel is named
- Encoder applied after merge with defaultParams
- Constraint checked after encoder
- Caching of buildOptions after start()
- Works before start() with fallback
- Support for Object.create(null) params
- Symbol keys are ignored
