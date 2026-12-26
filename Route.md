# Route

## Overview

The `Route` interface defines the structure of a route configuration object. Routes describe how URL paths map to named destinations in your application, including path patterns, guards, redirects, and nested children.

## Type Definition

```typescript
interface Route<
  Dependencies extends DefaultDependencies = DefaultDependencies,
> {
  [key: string]: unknown;

  name: string;
  path: string;
  canActivate?: GuardFnFactory<Dependencies>;
  canDeactivate?: GuardFnFactory<Dependencies>;
  forwardTo?: string | ForwardToCallback<Dependencies>;
  children?: Route<Dependencies>[];
  encodeParams?: (channels: ParamsSearch) => ParamsSearch;
  decodeParams?: (channels: UrlChannels) => ParamsSearch;
  defaultParams?: Params;
  defaultSearch?: SearchParams;
  // Extended by @real-router/search-schema-plugin:
  searchSchema?: StandardSchemaV1;
}

// The state's two channels
interface ParamsSearch<
  P extends Params = Params,
  S extends SearchParams = SearchParams,
> {
  params: P; // path slots — /users/:id
  search: S; // query params — ?page&limit
}

// The URL's two channels: what decodeParams receives
type UrlChannels = ParamsSearch<
  Record<string, string>, // path slots, as the matcher captured them
  Record<string, SearchParamValue | undefined> // query values, as the parser typed them
>;
```

## Properties

| Property        | Type                          | Required | Description                                                                                                      |
| --------------- | ----------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------- |
| `name`          | `string`                      | Yes      | Route name — no dots; nesting through `children` builds the full name (`users.profile`)                          |
| `path`          | `string`                      | Yes      | URL path pattern for this route                                                                                  |
| `canActivate`   | `GuardFnFactory`              | No       | Factory function returning activation guard                                                                      |
| `canDeactivate` | `GuardFnFactory`              | No       | Factory function returning deactivation guard                                                                    |
| `forwardTo`     | `string \| ForwardToCallback` | No       | Redirect to another route (static or dynamic)                                                                    |
| `children`      | `Route[]`                     | No       | Nested child routes                                                                                              |
| `encodeParams`  | `(channels: ParamsSearch) => ParamsSearch` | No | State → URL. Receives the state's two channels `{ params, search }` and returns what the URL prints. A URL that matches is printed too, so it must take whatever `decodeParams` returns |
| `decodeParams`  | `(channels: UrlChannels) => ParamsSearch`  | No | URL → state. Receives the URL's values — path slots as strings, query values as the parser typed them — and returns [state values](State#params): a `Date`, an object, any `ParamValue`. For a value that is not the route's it throws [`noMatch()`](./noMatch) |
| `defaultParams` | `Params`                      | No       | Default values for this route's parameters — see **Default values and channels** below                           |
| `defaultSearch` | `SearchParams`                | No       | Default values for the route's **query** parameters                                                              |
| `searchSchema`  | `StandardSchemaV1`            | No       | Standard Schema V1 object for runtime search parameter validation (requires `@real-router/search-schema-plugin`) |

### Default values and channels

Since the path/query split, a route has two default slots, and **the slot decides
the channel**: `defaultParams` is the path channel, `defaultSearch` the query one,
whatever the route declares.

```ts
{ name: "search", path: "/search?page", defaultSearch: { page: "1" } }
// state.params {}            state.search { page: "1" }        state.path "/search?page=1"
```

Spelling a query default in the wrong slot is **refused, not repaired**. A route
whose `defaultParams` names a key it declares with `?` is rejected at
registration, with a message naming the key and the slot to move it to:

```ts
createRouter([{ name: "search", path: "/search?page", defaultParams: { page: "1" } }]);
// throws: [router.addRoute] Route "search" declares `page` as a query param,
//         but it was given in this route's `defaultParams` — the path channel.
```

A `forwardTo` hop obeys the same rule, and is refused too — only later. Registration
cannot see through a dynamic `forwardTo`, so the check runs where the destination is
finally known, on the `forwardState` chain, and the message names both routes.

Precedence is simple once the slot is fixed: **the caller outranks the route's default**,
and `undefined` from the caller means "I said nothing", so the default survives it.

Three shapes deliberately stay in `state.params`:

- a **path** default (`{ path: "/u/:id", defaultParams: { id: "9" } }`);
- an **arbitrary** default, named by neither a path slot nor a `?` declaration
  (`{ path: "/s", defaultParams: { theme: "dark" } }`) — it is app-level data,
  not part of the URL;
- a name that occupies **both** a path slot and a query declaration
  (`/items/:id?id`) — it is path-owned, so `defaultParams: { id: "9" }` is accepted
  there, and only an explicit `search` value reaches the query channel.

### A key declared nowhere does not round-trip

An **arbitrary** key — one the route names neither as a path slot nor with `?` —
lives in `state.params` and never reaches the URL. That is the point when it is
app-level data, but it has a consequence worth knowing: the state cannot be
rebuilt from its own address. Reopen `state.path` and the key is gone.

```ts
const router = createRouter([
  { name: "home", path: "/" },
  { name: "t", path: "/t" },
]);
await router.start("/");

const state = await router.navigate("t", { foo: "1" });
state.params; // { foo: "1" }
state.path;   // "/t"  — no trace of foo

getPluginApi(router).matchPath(state.path)?.params; // {} — the key is lost
```

If the value belongs in the URL, declare it — `/t?foo` for a query param or
`/t/:foo` for a path slot — or pass it through the `search` channel. If it is
genuinely app-level state, keep it here and know it will not survive a reload.

Install [`@real-router/validation-plugin`](./validation-plugin) to be told once
per route + key when this happens; core itself stays silent and keeps the key.

### A value the URL does not show does not survive a reload

A `search` value reaches the URL as the query format prints it, through the
route's `encodeParams`. A value that prints as no key — an empty array in every
`arrayFormat`, `null` under `nullFormat: "hidden"` — and a key an `encodeParams`
leaves out stay in `state.search`, but a reload of `state.path` does not bring
them back: the key comes back as the route's `defaultSearch`, or not at all.

```ts
const routes = [
  { name: "home", path: "/" },
  { name: "products", path: "/products?tags", defaultSearch: { tags: ["x"] } },
];
const router = createRouter(routes);
await router.start("/");

const state = await router.navigate("products", {}, { tags: [] });
state.search; // { tags: [] }
state.path;   // "/products" — an empty list prints no key

const reloaded = createRouter(routes);
(await reloaded.start(state.path)).search; // { tags: ["x"] } — the default is back
```

To keep such a value across a reload, print it as text with `encodeParams` and
read it back with `decodeParams` — here the empty list as `none`:

```ts
{
  name: "products",
  path: "/products?tags",
  defaultSearch: { tags: ["x"] },
  encodeParams: ({ params, search }) => ({
    params,
    search: {
      ...search,
      tags: Array.isArray(search.tags) && search.tags.length === 0 ? "none" : search.tags,
    },
  }),
  decodeParams: ({ params, search }) => ({
    params,
    search: { ...search, tags: search.tags === "none" ? [] : search.tags },
  }),
}
// state.path "/products?tags=none" — a reload gives back { tags: [] }
```

## Path Pattern Syntax

### URL Parameters

The path grammar has **three tokens**: static text, a named parameter `:id`, and a named splat `*path`.

```typescript
// Required parameter
{ name: "user", path: "/users/:id" }
// Matches: /users/123 → { id: "123" }
```

```typescript
// Splat (catch-all)
{ name: "files", path: "/files/*path" }
// Matches: /files/a/b/c → { path: "a/b/c" }
```

> **A marker must be named.** A bare `:` or `*` with no name (e.g. `/files/*`, `/users/:`) is rejected at registration — a name-less marker would capture under an empty key while building emits a literal `:`/`*`. Always give the parameter a name: `*path`, `:id`.

> **A marker must _begin_ its segment.** Put `:`/`*` at the start of a segment (`/users/:id`), not fused to a static prefix (`/users/x:id`, `/a:b`). A fused mid-segment marker is rejected at registration, because written that way it is almost always a missing `/`. Use a boundary marker (`/users/:id`).

> **A splat captures only at the end of a path.** A splat route may still have children — the child then wins over the catch-all, which is the point of the pattern:
>
> ```typescript
> { name: "notes", path: "/notes", children: [
>     { name: "all",  path: "/*rest", children: [
>         { name: "edit", path: "/edit" },
>     ]},
> ]}
> // /notes/edit    → notes.all.edit          (the specific child wins)
> // /notes/x/y     → notes.all, { rest: "x/y" }  (falls back to the catch-all)
> ```
>
> For a route sitting **after** a splat, the splat therefore captures nothing, and `buildPath` omits it: `buildPath("notes.all.edit")` is `/notes/edit` — no value needed, and none accepted into the path. The same holds when the segments come from a parent chain, from the route's own path (`/a/*rest/b` builds `/a/b`), or from `setRootPath("/app/*rest")`. Only where the splat really is the last segment does it bind: `buildPath("notes.all", { rest: "x/y" })` → `/notes/x/y`.

### Absolute Paths

A path that starts with `~` leaves the whole path above it — the parent's, every ancestor's and the [root path](./setRootPath) — while the route keeps its place in the tree and its name:

```typescript
{ name: "users", path: "/users", children: [
    { name: "archive", path: "~/archive" },
]}
// Matches: /archive → users.archive
```

> **An absolute path repeats every `:param` bound above it.** The route's URL carries only what its own path declares, so a path that leaves a param out is rejected at registration, with or without `@real-router/validation-plugin`:
>
> ```typescript
> { name: "users", path: "/users/:id", children: [
>     { name: "edit", path: "~/edit/:id" }, // ✅ users.edit at /edit/42
>     { name: "print", path: "~/print" },   // ❌ throws: drops ':id'
> ]}
> ```
>
> The same holds for a param of the root path: under `setRootPath("/:lang")` a `~/login` route is rejected and `~/login/:lang` is not. Only the path decides: a `forwardTo`, a `defaultParams` or a codec of the route does not replace the param. A `*splat` above needs no repeating, because it captures only at the end of a path, so a child never gets it from there. For the same reason repeat a param as `:id` rather than `*id` when the route has children: below `~/edit/*id` nothing captures the value, and a child that does not repeat `:id` is rejected.
>
> A route that only groups pages is a route too. To lift several pages out of `/users/:id`, put the `~` on each page (`~/edit/:id`, `~/print/:id`), not on the route that groups them.

### Query Parameters

```typescript
// Declared query params
{ name: "users", path: "/users?page&sort" }
// Matches: /users?page=1&sort=name → state.search { page: 1, sort: "name" }
//          (numberFormat "auto" by default, so page is a number)
```

## Usage Examples

### Basic Routes

```typescript
import { createRouter } from "@real-router/core";

const routes = [
  { name: "home", path: "/" },
  { name: "about", path: "/about" },
  {
    name: "users",
    path: "/users",
    children: [{ name: "profile", path: "/:id" }], // → users.profile at /users/:id
  },
];

const router = createRouter(routes);
```

### Nested Routes

```typescript
const routes = [
  { name: "home", path: "/" },
  {
    name: "admin",
    path: "/admin",
    children: [
      { name: "dashboard", path: "/dashboard" }, // → admin.dashboard
      {
        name: "users",
        path: "/users",
        children: [{ name: "edit", path: "/:id/edit" }], // → admin.users.edit
      },
    ],
  },
];

// URLs:
// /admin/dashboard → admin.dashboard
// /admin/users → admin.users
// /admin/users/123/edit → admin.users.edit { id: "123" }
```

### With Guards

```typescript
import type { Route } from "@real-router/core";

// The type argument is the router's dependency map — it types getDependency
const routes: Route<{ auth: AuthService }>[] = [
  {
    name: "dashboard",
    path: "/dashboard",
    canActivate: (router, getDependency) => (toState, fromState) => {
      const isAuthenticated = getDependency("auth").isLoggedIn();
      return isAuthenticated;
    },
  },
];
```

### With Deactivation Guards

```typescript
const routes: Route<{ formState: FormState }>[] = [
  {
    name: "editor",
    path: "/editor",
    canDeactivate: (router, getDependency) => (toState, fromState) => {
      const hasUnsaved = getDependency("formState").isDirty();
      return !hasUnsaved;
    },
  },
];
```

### With Redirects

```typescript
const routes = [
  { name: "home", path: "/" },
  { name: "dashboard", path: "/dashboard" },
  // Old URL redirects to new location (static)
  { name: "old-dashboard", path: "/app", forwardTo: "dashboard" },
];

// Navigation to "old-dashboard" or /app redirects to /dashboard
```

### With Dynamic Redirects

```typescript
const routes: Route<{ auth: AuthService }>[] = [
  { name: "home", path: "/" },
  { name: "admin", path: "/admin" },
  { name: "user", path: "/user" },
  {
    name: "landing",
    path: "/landing",
    // Dynamic redirect based on dependencies
    forwardTo: (getDependency) =>
      getDependency("auth").isAdmin ? "admin" : "user",
  },
];

// Navigation to "landing" resolves at runtime based on auth dependency
```

> **Callback contract.** The callback must be **synchronous** and **side-effect-free**.
> Unlike static `forwardTo` strings — whose chains are resolved once and cached — a
> callback is **not** cached by the router: it runs on every navigation through the
> source route, and on every `isActiveRoute()` call that names the source route while
> the literal comparison says no. `isActiveRoute` resolves `forwardTo` to answer for
> the page the source route lands on ([isActiveRoute](./isActiveRoute#routes-that-forward-elsewhere)),
> and a dynamic target is only knowable by calling the callback. A name without
> `forwardTo` skips that step by an O(1) check. Keep the callback cheap, and memoize
> inside it if resolving the target is expensive.
>
> A `<Link>`'s active state is the same predicate, asked again on every navigation
> while the link is mounted, so a link pointing at a forwarding route is lit on its
> destination page.

### With Parameter Encoding/Decoding

```typescript
const routes: Route[] = [
  {
    name: "search",
    path: "/search/:query",
    // Encode spaces as + for URL
    encodeParams: ({ params, search }) => ({
      params: { ...params, query: (params.query as string)?.replace(/ /g, "+") },
      search,
    }),
    // Decode + back to spaces; a path slot arrives as a string
    decodeParams: ({ params, search }) => ({
      params: { ...params, query: params.query?.replace(/\+/g, " ") },
      search,
    }),
  },
];
```

**Spread the rest of the params**, in both codecs. `params` holds every path slot of the URL, a parent route's included. A codec that returns only its own key leaves out a param the URL needs, and the URL is refused with `[router.buildPath] Missing required param`.

**A value that is not the route's** — `/day/2026-13-45`, or `/users/abc` where ids are numbers — is `decodeParams`'s to answer, in one of three ways:

- Throw [`noMatch()`](./noMatch): the URL is not this route's. It goes to a catch-all route, or else to the not-found page.
- Leave the key out: for a query value the route can do without. The URL opens as one without the key.
- Throw any other error: the URL is refused, and `start()` or the navigation that read it fails with that error.

Only the decoder of the route the URL matches runs. A child route whose URL carries the param, and a route that forwards here, need the same check.

### With Default Parameters

```typescript
const routes = [
  {
    name: "users",
    path: "/users?page&limit",
    // page and limit are query names, so their defaults go in defaultSearch
    defaultSearch: {
      page: "1",
      limit: "20",
    },
  },
];

// router.navigate("users") → /users?page=1&limit=20
```

## Related Types

### GuardFnFactory

Factory function that creates guards:

```typescript
type GuardFnFactory<
  Dependencies extends DefaultDependencies = DefaultDependencies, // DefaultDependencies = object
> = (
  router: Router<Dependencies>,
  getDependency: <K extends keyof Dependencies>(key: K) => Dependencies[K],
) => GuardFn;

type GuardFn = (
  toState: State,
  fromState: State | undefined,
  signal?: AbortSignal,
) => boolean | Promise<boolean>;
```

## Important Notes

- Route names must be unique across the entire route tree
- Child routes inherit parent path prefix automatically
- `forwardTo` creates URL aliases, not redirect chains
- `forwardTo` can be a callback `(getDependency, params) => string` for runtime-conditional routing
- `forwardTo` must be a string or a function — any other truthy value throws `TypeError` at registration, with or without the validation plugin
- A string `forwardTo` is the full dotted name of a route in the table: registration throws on one that names no route, with or without the validation plugin. The order of the routes in one table or one `add` does not matter; for a target a later `add` brings, set the forward with [`update`](./updateRoute#forwardto) after it, or use a callback
- Dynamic `forwardTo` callbacks must be synchronous: an `async` one throws `TypeError` at registration, and one that returns a thenable throws it at its call (`[router] Async forwardTo callbacks are not supported`)
- Static `forwardTo` chains are cached (O(1)), dynamic chains are resolved per-navigation
- A dynamic `forwardTo` callback is never cached by the router — it must be side-effect-free and cheap; memoize inside it if resolution is expensive ([contract](#with-dynamic-redirects))
- Guards (`canActivate`, `canDeactivate`) on `forwardTo` source routes are NOT executed (warning emitted)
- `encodeParams` is called whenever a URL is built — `buildPath`, every navigation, and every `matchPath`, which prints the state it makes of a URL whatever `rewritePathOnMatch` is — so it runs more than once over the same values. It receives copies of the two bags, not of the values in them: return new arrays and objects (`[...ids].sort()`) instead of changing the ones it is handed
- `decodeParams` is called when matching URLs, and only then: `navigate` and `buildPath` take params in the form it returns, so it must undo `encodeParams` and add no key ([the rules](recipes#custom-parameter-serialization))
- A URL whose state `encodeParams` cannot print is refused: `matchPath` throws the encoder's error, and `start()` rejects with it. Unless the encoder takes the URL's own strings, the route needs a `decodeParams` that returns what the encoder takes, and so does a route that forwards to it
- `encodeParams` and `decodeParams` answer synchronously. A thenable answer is refused with `TypeError: [router] Async codecs are not supported: …` and its promise is consumed; `canNavigateTo` answers `false` to the refusal, as it does to an encoder's own throw, and logs a `warn` with it
- `encodeParams` / `decodeParams` must be functions — any other truthy value throws `TypeError` at registration, with or without the validation plugin

## Related Methods

Route management is available via `getRoutesApi(router)`:

| Method                                      | Description             |
| ------------------------------------------- | ----------------------- |
| [`add(routes)`](./addRoute)                 | Add routes dynamically  |
| [`remove(name)`](./removeRoute)             | Remove a route          |
| [`get(name)`](./getRoute)                   | Get route by name       |
| [`has(name)`](./hasRoute)                   | Check if route exists   |
| [`update(name, patch)`](./updateRoute)      | Update route properties |
| [`replace(routes)`](./replaceRoutes)        | Swap the whole tree atomically |
| [`clear()`](./clearRoutes)                  | Remove all routes       |
| [`subscribeChanges(handler)`](./Routes-Mutation-Event) | Observe tree mutations |
