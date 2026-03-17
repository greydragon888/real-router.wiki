# getDependenciesApi().getAll

## Overview

- **What it does**: Returns a shallow copy of all registered dependencies. Each call creates a new object — modifying the returned object does not affect the router.
- **When to use**:
  - For retrieving all dependencies in one call
  - For debugging and inspecting state
  - For passing dependencies to external code without risk of structural damage

## Signature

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
const { apiClient, analytics } = depsApi.getAll();

// Check count
const count = Object.keys(depsApi.getAll()).length;
```

## Parameters

Method takes no parameters.

## Return Value

- **Type**: `Partial<Dependencies>`
- **Description**: Shallow copy of dependencies object (`{ ...store.dependencies }`)
- **Empty result**: `{}` if no dependencies are registered

### Shallow Copy Semantics

Method returns a **shallow copy**:

| Aspect           | Protection                                                             |
| ---------------- | ---------------------------------------------------------------------- |
| Object structure | Protected (add/delete on copy do not affect router)                    |
| Value contents   | Not protected (mutations to dependency objects are visible everywhere) |

```typescript
const service = { count: 0 };
depsApi.set("service", service);

const deps = depsApi.getAll();

// Structure is protected
deps.newKey = "value"; // Does NOT add dependency to router
delete deps.service; // Does NOT remove dependency from router

// Contents are NOT protected (shallow copy)
deps.service.count = 42; // CHANGES original service
```

## Related Methods

| Method                                          | Description                                           |
| ----------------------------------------------- | ----------------------------------------------------- |
| [getDependenciesApi().get](getDependency)       | Get one dependency (throws ReferenceError if missing) |
| [getDependenciesApi().has](hasDependency)       | Check if dependency exists                            |
| [getDependenciesApi().set](setDependency)       | Set a single dependency                               |
| [getDependenciesApi().setAll](setDependencies)  | Set multiple dependencies at once                     |
| [getDependenciesApi().remove](removeDependency) | Remove a single dependency                            |
| [getDependenciesApi().reset](resetDependencies) | Clear all dependencies                                |

### Comparison with get

```typescript
// get — one dependency, throws if missing
const api = depsApi.get("api"); // ReferenceError if missing

// getAll — all dependencies, no errors
const deps = depsApi.getAll();
const api = deps.api; // undefined if missing (no error)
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

---

## Migration from router5

### API Change

|                   | router5                             | real-router                                              |
| ----------------- | ----------------------------------- | -------------------------------------------------------- |
| **Import**        | N/A (method on router)              | `import { getDependenciesApi } from "@real-router/core/api"` |
| **Call**          | `router.getDependencies()`          | `getDependenciesApi(router).getAll()`                    |
| **Return type**   | `Dependencies`                      | `Partial<Dependencies>`                                  |
| **Return value**  | Direct reference to internal object | Shallow copy (`{ ...dependencies }`)                     |
| **Mutation safe** | No                                  | Yes (structure protected)                                |

### Migration Examples

```typescript
// router5
const deps = router.getDependencies();

// real-router
import { getDependenciesApi } from "@real-router/core/api";

const depsApi = getDependenciesApi(router);
const deps = depsApi.getAll();
```
