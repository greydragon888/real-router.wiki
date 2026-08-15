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
api.setRootPath(rootPath: string): void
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

- **Type**: `void`

## 5. Possible Errors

| Condition                  | Error Type    | Message                                                      |
| -------------------------- | ------------- | ------------------------------------------------------------ |
| Router is disposed         | `RouterError` | `DISPOSED`                                            |
| `rootPath` is not a string | `TypeError`   | `[router.setRootPath] rootPath must be a string, got <type>` |
| Called from inside a [subscribeChanges](./Routes-Mutation-Event) handler | `RouterError` | `REENTRANT_TREE_MUTATION` |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, the `TypeError` validation is skipped. The other two checks always run.

`setRootPath` rebuilds the route tree **and** the matcher, so it is a structural tree mutation and carries the same reentrancy ban as the five [route-CRUD](./Routes-Mutation-Event) operations: calling it while a `TREE_CHANGED` emit is on the stack would swap what the router resolves against while the listeners still queued in that dispatch reason about the payload's tree. Defer it instead:

```typescript
getRoutesApi(router).subscribeChanges(() => {
  queueMicrotask(() => {
    getPluginApi(router).setRootPath("/app");
  });
});
```

Note the order: on a router being disposed you still get `DISPOSED` — the disposed check runs first.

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
      api.setRootPath(originalRootPath);
    },
  };
};
```
