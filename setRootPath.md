# getPluginApi().setRootPath

## 1. Overview

- **What it does**: Sets the root path prefix used for URL matching and building. Triggers a route tree rebuild so all subsequent `buildPath` / `matchPath` operations use the new prefix.
- **When to use**:
  - In plugins that need to modify the router's base URL at runtime
  - Adding global query parameter declarations (e.g. persistent-params-plugin)
  - Adding a global **path** parameter — `setRootPath("/app/:tenant")` makes `tenant` a required path param of every route, so `buildPath("home", { tenant: "t1" })` yields `/app/t1/home` and omitting the value throws `[router.buildPath] Missing required param '{name}'`. An [absolute (`~`) path](./Route#absolute-paths) leaves the root path, so it has to repeat the param itself: `~/login/:tenant`
  - Dynamic base path per environment or microfrontend prefix

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getPluginApi } from "@real-router/core/api";

const api = getPluginApi(router);
api.setRootPath(rootPath: string): boolean
```

## 3. Parameters

### `rootPath` (required)

- **Type**: `string`
- **Purpose**: New root path for the router

### Common Values

| Value         | Effect on `buildPath("users", { id: 1 })` |
| ------------- | ----------------------------------------- |
| `""`          | `/users/1`                                |
| `"/app"`      | `/app/users/1`                            |
| `"/api/v2"`   | `/api/v2/users/1`                         |
| `"?lang"`     | `/users/1` — declaring a query name does not print it; supply a value to see it |
| `"/app?lang"` | `/app/users/1` — same, with the prefix applied                                  |

A root path may **declare** query names (`"?lang"`), and they behave exactly
like a route's own `?`-declared names: the key belongs to the **query channel**,
so its value travels in `search`, not in the params bag.

```typescript
getPluginApi(router).setRootPath("?lang");

router.buildPath("users", { id: 1 }, { lang: "fr" }); // "/users/1?lang=fr"
router.buildPath("users", { id: 1 }); // "/users/1" — nothing to print

// ⚠ Passing it in `params` is silently ignored by the URL builder:
router.buildPath("users", { id: 1, lang: "fr" }); // "/users/1"

// Matching resolves it into the query channel:
pluginApi.matchPath("/users/1?lang=fr");
// { name: "users", params: { id: "1" }, search: { lang: "fr" }, … }
```

This is how `@real-router/persistent-params-plugin` declares its keys.

## 4. Return Value

- **Type**: `boolean` — whether the change **applied**. `false` means it was refused because a navigation is in flight and the root's PATH half would move.
- Every caller may ignore it except a plugin's `teardown()`: a teardown cannot wait for the navigation to settle, so a refused restore is permanent and the return value is the only way to notice.

## 5. Possible Errors

| Condition                  | Error Type    | Message                                                      |
| -------------------------- | ------------- | ------------------------------------------------------------ |
| Router is disposed         | `RouterError` | `DISPOSED`                                            |
| `rootPath` is not a string | `TypeError`   | `[router.setRootPath] rootPath must be a string, got <type>` |
| Called from inside a [subscribeChanges](./Routes-Mutation-Event) handler | `RouterError` | `REENTRANT_TREE_MUTATION` |
| An [absolute (`~`) path](./Route#absolute-paths) in the table leaves out a `:param` of the new root path | `Error` | `[router] Path "{path}" of route "{name}" drops ':{param}' (bound by "{pathAbove}"): the route's URL would read back without the value. Repeat ':{param}' in the path, or declare the route where nothing above it binds ':{param}'.` |
| Called while a navigation is in progress, changing the root's **path** | *(no error)* | logged `router.setRootPath` error, call is a **no-op** |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, the `TypeError` validation is skipped. The other checks always run, and a call that throws leaves the root path and the routes as they were.

`setRootPath` rebuilds the route tree **and** the matcher, so it is a structural tree mutation and carries the same reentrancy ban as the five [route-CRUD](./Routes-Mutation-Event) operations: calling it while a `TREE_CHANGED` emit is on the stack would swap what the router resolves against while the listeners still queued in that dispatch reason about the payload's tree. Defer it instead:

```typescript
getRoutesApi(router).subscribeChanges(() => {
  queueMicrotask(() => {
    getPluginApi(router).setRootPath("/app");
  });
});
```

Note the order: on a router being disposed you still get `DISPOSED` — the disposed check runs first.

It is also **refused while a navigation is in progress if it changes the root's PATH** — a logged no-op, like [`replace()`](./replaceRoutes) in the same window. ([`clear()`](./clearRoutes) is refused there too, but it *throws* `ROUTER_NOT_STOPPED`, and for a different reason: it refuses whenever a state is committed at all, navigation or none.) It rebuilds the tree *and* the matcher from the same definitions, so every route name survives while every route **path** moves: called from an activation guard, it would move the URL out from under that guard's own navigation, which would then commit a state naming a route the tree no longer routes that path to — with the URL already in the address bar. Changing only the `?`-declared query names is **allowed** in that window: those declare params on every route but move no paths, and refusing them would break the restore-in-`teardown()` pattern below — `@real-router/persistent-params-plugin` uses exactly that shape. A log rather than a throw because the condition clears by itself; the reentrancy ban above throws because a `TREE_CHANGED` dispatch cannot be waited out from inside it. When both apply, the ban wins.

## 6. Related Methods

| Method                                      | When to Use                       |
| ------------------------------------------- | --------------------------------- |
| [getPluginApi().getRootPath](./getRootPath) | Read the current root path        |
| [buildPath](./buildPath)                    | Build URL using current root path |

## 7. Behavior

### Route Tree Rebuild

Setting root path triggers a route tree rebuild:

```typescript
api.setRootPath("/new-base");
// Route tree is reconstructed with new root
// All subsequent buildPath/matchPath use new base
```

A move is announced to [`subscribeChanges`](./Routes-Mutation-Event) handlers as `{ op: "rootPath", previous, next }`. Setting the root the router already has announces nothing.

### Immediate Effect

Change takes effect immediately for all URL operations:

```typescript
api.setRootPath("/app");
console.log(router.buildPath("home")); // "/app/home"

api.setRootPath("/admin");
console.log(router.buildPath("home")); // "/admin/home"
```

### The committed state goes stale until the next navigation

A root change moves every route's PATH while leaving every route NAME in place, and it does **not** rebuild the state the router is already on. On a started router a path-half change therefore leaves `getState()` holding a URL the router no longer routes anywhere:

```typescript
await router.start("/a");
api.setRootPath("/app");

router.getState()!.path;              // "/a"     — unchanged
router.buildPath("a");                // "/app/a" — where "a" lives now
api.matchPath(router.getState()!.path); // undefined — "/a" matches NOTHING
router.isActiveRoute("a");           // true — still answers about the name
```

**It is a window, not corruption.** The next navigation rebuilds under the new root and the state is consistent again:

```typescript
await router.navigate("b");
router.getState()!.path;              // "/app/b"
api.matchPath(router.getState()!.path); // matches
```

**One thing does not heal: the address bar.** A URL plugin writes the committed `state.path` into history, so the entry written before the root moved stays in the browser's history pointing at a URL that now matches nothing — a 404 on reload, after the router itself has recovered. Navigate once after moving the root if that entry matters.

⚠ **Only a PATH-half change does this.** Declaring query names (`setRootPath("?lang")`) moves no paths, so the committed state keeps round-tripping — which is why the restore-in-`teardown()` pattern below is unaffected, and why `@real-router/persistent-params-plugin` never meets this.

### A root name belongs to no segment

The root node is not a route segment, so a name the root declares — the `:tenant` slot of `"/app/:tenant"`, or a `?lang` — belongs to none. A navigation that changes only such a name re-enters nothing:

```typescript
api.setRootPath("/app/:tenant");
await router.start("/app/a/users/1/view");
const from = router.getState()!;

const to = await router.navigate("users.view", { tenant: "b", uid: "1" });

to.path; // "/app/b/users/1/view"
to.transition.segments; // { deactivated: [], activated: [], intersection: "users.view" }
router.shouldUpdateNode("users")(to, from); // false
router.areStatesEqual(to, from); // true — the default compares the route's own slots
router.areStatesEqual(to, from, false); // false
```

- **No guard runs.** A `canActivate` that refuses `users` refuses it when the navigation comes from another route, and lets `users.view` through under another `tenant`.
- **A node between the root and the route is not told.** `useRouteNode("users")` keeps its last route; `useRoute()` sees every navigation, so read a root name from there.
- **A route that declares the name itself re-enters.** With `/users?lang` declared on `users`, a `lang` change re-enters `users` and everything below it.

### Empty String Resets

```typescript
api.setRootPath(""); // Reset to default (no prefix)
```

### Carried to clones

`rootPath` is part of what [`cloneRouter`](clone) carries over: a base configured with `setRootPath("/app")` produces clones that also build and match under `/app`. This matters for SSR sub-path deployments (one clone per request) — without it, clones would resolve every `/app/...` URL to `UNKNOWN_ROUTE`.

### Plugin Implementation Pattern

Plugins that modify root path **must** restore it in `teardown()`:

```typescript
import type { PluginFactory } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const myPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);
  const originalRootPath = api.getRootPath();

  api.setRootPath("/modified");

  return {
    teardown() {
      if (!api.setRootPath(originalRootPath)) {
        // Refused — a navigation was in flight and the restore moves paths.
        // Re-apply on the next settle, or keep the plugin alive until then.
      }
    },
  };
};
```
