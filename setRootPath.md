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
| `"?lang"`     | `/users/1?lang`                           |
| `"/app?lang"` | `/app/users/1?lang`                       |

## 4. Return Value

- **Type**: `void`

## 5. Possible Errors

| Condition                  | Error Type    | Message                                                      |
| -------------------------- | ------------- | ------------------------------------------------------------ |
| Router is disposed         | `RouterError` | `ROUTER_DISPOSED`                                            |
| `rootPath` is not a string | `TypeError`   | `[router.setRootPath] rootPath must be a string, got <type>` |

Validation requires [@real-router/validation-plugin](./validation-plugin). Without the plugin, the `TypeError` validation is skipped. The disposed check always runs.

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

---

## Migration from router5

### No Breaking Changes

Method maintains the same public API. Internal implementation changed:

| Aspect    | router5         | Real Router                          |
| --------- | --------------- | ------------------------------------ |
| Storage   | In `rootNode`   | In Symbol (encapsulated)             |
| Update    | Mutation        | Tree rebuild (immutable)             |
| Get value | `rootNode.path` | `getPluginApi(router).getRootPath()` |

### New Companion Method

`getRootPath()` is new -- allows reading current value without internal access:

```typescript
// router5
const path = router.rootNode.path; // Internal access

// Real Router
const api = getPluginApi(router);
const path = api.getRootPath(); // Public API
```
