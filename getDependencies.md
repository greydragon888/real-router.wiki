# getDependenciesApi().getAll

## Overview

- **What it does**: Returns a shallow copy of the registered dependencies. Each call creates a new object — modifying the returned object does not affect the router.

> ⚠ **One name is withheld here.** A dependency called `"__proto__"` is stored like any other — `set`, `has` and `get` all work with it — but `getAll()` leaves it out, because it hands back a container that callers merge, and a `"__proto__"` key in a plain object swaps the prototype of whatever it is merged into. So `Object.keys(getAll())` under-counts by one against `has("__proto__")`. Reach that name through `get`, not through this door.
- **When to use**:
  - For retrieving all dependencies in one call
  - For debugging and inspecting state
  - For passing dependencies to external code without risk of structural damage

## Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getDependenciesApi } from "@real-router/core/api";

const depsApi = getDependenciesApi(router);
depsApi.getAll(): Partial<Dependencies>
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

const router = createRouter(routes, options, { apiClient, analytics, store });
const depsApi = getDependenciesApi(router);

// Get all dependencies
const deps = depsApi.getAll();
console.log(deps); // { apiClient: ApiClient, analytics: Analytics, store: Store }

// Debugging
console.log("Registered dependencies:", Object.keys(depsApi.getAll()));

// Destructuring
const { apiClient: client, analytics: tracker } = depsApi.getAll();

// Check count — counts every dependency except `"__proto__"`, if one is set
const count = Object.keys(depsApi.getAll()).length;
```

## Parameters

Method takes no parameters.

## Return Value

- **Type**: `Partial<Dependencies>`
- **Description**: Shallow copy of the dependencies object — a spread, with the `"__proto__"` key deleted from the copy (see the note above)
- **Empty result**: `{}` if no dependencies are registered

### Shallow Copy Semantics

Method returns a **shallow copy**:

| Aspect           | Protection                                                             |
| ---------------- | ---------------------------------------------------------------------- |
| Object structure | Protected (add/delete on copy do not affect router)                    |
| Value contents   | Not protected (mutations to dependency objects are visible everywhere) |

```typescript
const service = { count: 0 };
const router = createRouter([], {}, { service });
const depsApi = getDependenciesApi(router);

const deps = depsApi.getAll();

// Structure is protected
// @ts-expect-error — not a declared dependency
deps.newKey = "value"; // Does NOT add dependency to router
delete deps.service; // Does NOT remove dependency from router

// Contents are NOT protected (shallow copy)
const copy = depsApi.getAll();
if (copy.service) copy.service.count = 42; // CHANGES original service
```

## Related Methods

| Method                                          | Description                                           |
| ----------------------------------------------- | ----------------------------------------------------- |
| [getDependenciesApi().get](getDependency)       | Get one dependency (`ReferenceError` if missing — needs [`@real-router/validation-plugin`](./validation-plugin); bare core returns `undefined`) |
| [getDependenciesApi().has](hasDependency)       | Check if dependency exists                            |
| [getDependenciesApi().set](setDependency)       | Set a single dependency                               |
| [getDependenciesApi().setAll](setDependencies)  | Set multiple dependencies at once                     |
| [getDependenciesApi().remove](removeDependency) | Remove a single dependency                            |
| [getDependenciesApi().reset](resetDependencies) | Clear all dependencies                                |

### Comparison with get

```typescript
// get — one dependency; ReferenceError if missing ONLY with
// @real-router/validation-plugin. Bare core returns undefined — measured.
const service = depsApi.get("service");
```

```typescript
// getAll — all dependencies, no errors
const deps = depsApi.getAll();
const service = deps.service; // undefined if missing (no error)
```

## Behavior

### Main Scenarios

- **Returns shallow copy**: Structure protection from mutations
- **New object on each call**: Different references (`deps1 !== deps2`)
- **After dispose**: Returns empty object `{}` (dependencies were cleared)

### Test Examples

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

const router = createRouter([], {}, { foo: 1 });
const depsApi = getDependenciesApi(router);

// Returns shallow copy of all dependencies
const all = depsApi.getAll();
expect(all).toStrictEqual({ foo: 1 });

// Each call returns a new object (not the same reference)
expect(all).not.toBe(depsApi.getAll());
```

### After dispose

```typescript
router.dispose();
const depsAfterDispose = getDependenciesApi(router);

// Read-only methods still work after dispose
expect(depsAfterDispose.getAll()).toStrictEqual({});
```

### After reset

```typescript
depsApi.reset();
const deps = depsApi.getAll();
expect(deps).toStrictEqual({});
```
