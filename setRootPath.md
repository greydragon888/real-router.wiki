# getPluginApi().setRootPath

## 1. Overview

- **What it does**: Sets the root path prefix used for URL matching and building. Triggers a route tree rebuild so all subsequent `buildPath` / `matchPath` operations use the new prefix.
- **When to use**:
  - In plugins that need to modify the router's base URL at runtime
  - Adding global query parameter declarations (e.g. persistent-params-plugin)
  - Adding a global **path** parameter — `setRootPath("/app/:tenant")` makes `tenant` a required path param of every route, so `buildPath("home", { tenant: "t1" })` yields `/app/t1/home` and omitting the value throws `Missing required param`
  - Dynamic base path per environment or microfrontend prefix

## 2. Signature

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

- **Type**: `boolean` — whether the change **applied**. `false` means it was refused because a navigation is in flight and the root's PATH half would move (#1755).
- Every caller may ignore it except a plugin's `teardown()`: a teardown cannot wait for the navigation to settle, so a refused restore is permanent and the return value is the only way to notice.

## 5. Possible Errors

| Condition                  | Error Type    | Message                                                      |
| -------------------------- | ------------- | ------------------------------------------------------------ |
| Router is disposed         | `RouterError` | `DISPOSED`                                            |
| `rootPath` is not a string | `TypeError`   | `[router.setRootPath] rootPath must be a string, got <type>` |
| Called from inside a [subscribeChanges](./Routes-Mutation-Event) handler | `RouterError` | `REENTRANT_TREE_MUTATION` |
| Called while a navigation is in progress, changing the root's **path** | *(no error)* | logged `router.setRootPath` error, call is a **no-op** |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, the `TypeError` validation is skipped. The other three checks — disposed, reentrancy, navigation-in-flight — always run.

`setRootPath` rebuilds the route tree **and** the matcher, so it is a structural tree mutation and carries the same reentrancy ban as the five [route-CRUD](./Routes-Mutation-Event) operations: calling it while a `TREE_CHANGED` emit is on the stack would swap what the router resolves against while the listeners still queued in that dispatch reason about the payload's tree. Defer it instead:

```typescript
getRoutesApi(router).subscribeChanges(() => {
  queueMicrotask(() => {
    getPluginApi(router).setRootPath("/app");
  });
});
```

Note the order: on a router being disposed you still get `DISPOSED` — the disposed check runs first.

It is also **refused while a navigation is in progress if it changes the root's PATH** — a logged no-op, like [`replace()`](./replaceRoutes) in the same window. ([`clear()`](./clearRoutes) is refused there too, but it *throws* `ROUTER_NOT_STOPPED`, and for a different reason: it refuses whenever a state is committed at all, navigation or none.) It rebuilds the tree *and* the matcher from the same definitions, so every route name survives while every route **path** moves: called from an activation guard it used to move the URL out from under that guard's own navigation, which then committed a state naming a route the tree no longer routed that path to — with the URL already in the address bar. Changing only the `?`-declared query names is **allowed** in that window: those declare params on every route but move no paths, and refusing them would break the restore-in-`teardown()` pattern below — `@real-router/persistent-params-plugin` uses exactly that shape. A log rather than a throw because the condition clears by itself; the reentrancy ban above throws because a `TREE_CHANGED` dispatch cannot be waited out from inside it. When both apply, the ban wins.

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

### Immediate Effect

Change takes effect immediately for all URL operations:

```typescript
api.setRootPath("/app");
console.log(router.buildPath("home")); // "/app/home"

api.setRootPath("/admin");
console.log(router.buildPath("home")); // "/admin/home"
```

### Empty String Resets

```typescript
api.setRootPath(""); // Reset to default (no prefix)
```

### Carried to clones

`rootPath` is part of what [`cloneRouter`](clone) carries over: a base configured with `setRootPath("/app")` produces clones that also build and match under `/app`. This matters for SSR sub-path deployments (one clone per request) — without it, clones would resolve every `/app/...` URL to `UNKNOWN_ROUTE`.

### Plugin Implementation Pattern

Plugins that modify root path **must** restore it in `teardown()`:

```typescript
import { getPluginApi } from "@real-router/core/api";

const myPlugin = (router) => {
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
