# getDependenciesApi().get

## 1. Overview

- **What it does**: Returns a dependency by name. A missing dependency throws `ReferenceError` with [`@real-router/validation-plugin`](./validation-plugin) registered, and returns `undefined` without it.
- **When to use**:
  - For retrieving services, API clients, analytics and other dependencies
  - When the dependency is required and an error on absence is desirable

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

const router = createRouter<Dependencies>(routes, options, dependencies);
const depsApi = getDependenciesApi(router);

depsApi.get<K extends keyof Dependencies>(key: K): Dependencies[K]
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

interface AppDependencies {
  api: ApiClient;
  analytics: Analytics;
  store: Store;
  featureFlags?: FeatureFlags; // optional — may be absent
}

const router = createRouter<AppDependencies>(
  routes,
  {},
  {
    api: new ApiClient(),
    analytics: new Analytics(),
    store: new Store(),
  },
);

const depsApi = getDependenciesApi(router);

// Get dependency — type-safe
const api = depsApi.get("api"); // Type: ApiClient
const analytics = depsApi.get("analytics"); // Type: Analytics
```

## 3. Parameters

### `key` (required)

- **Type**: `K extends keyof Dependencies`
- **Purpose**: Name of the dependency to retrieve
- **Constraint**: Must be a string

## 4. Return Value

- **Type**: `Dependencies[K]` -- exact dependency type inferred from the key
- **Success**: The dependency value (live reference, not a copy)
- **Failure**: throws `ReferenceError` with the validation plugin; returns `undefined` without it

## 5. Possible Errors

| Condition          | Error Type       | Message                                                                |
| ------------------ | ---------------- | ---------------------------------------------------------------------- |
| `key` not a string | `TypeError`      | `[router.getDependency] dependency name must be a string, got {type}` |
| Dependency missing | `ReferenceError` | `[router.getDependency] dependency "{name}" not found`                |

> **Both rows need [`@real-router/validation-plugin`](./validation-plugin).** Bare core neither checks the argument nor reports a missing key — measured, `get(123)` and `get("ghost")` both return `undefined` instead of throwing. Under the plugin the same two calls raise the `TypeError` and the `ReferenceError` above.


### Error Examples

```typescript
// TypeError: not a string
// @ts-expect-error — a dependency name is a string
depsApi.get(123);
// TypeError: [router.getDependency] dependency name must be a string, got number

// ReferenceError: not found
// @ts-expect-error — not a declared dependency
depsApi.get("nonexistent");
// ReferenceError: [router.getDependency] dependency "nonexistent" not found
```

## 6. Related Methods

| Method                                          | When to use                         |
| ----------------------------------------------- | ----------------------------------- |
| [getDependenciesApi().set](setDependency)       | Set a dependency                    |
| [getDependenciesApi().has](hasDependency)       | Check existence (without error)     |
| [getDependenciesApi().getAll](getDependencies)  | Get all dependencies (shallow copy) |
| [getDependenciesApi().remove](removeDependency) | Remove a dependency                 |
| [getDependenciesApi().reset](resetDependencies) | Clear all dependencies              |

### Comparison with has

```typescript
const depsApi = getDependenciesApi(router);

// get — throws if missing (with the validation plugin; bare core returns undefined)
try {
  const flags = depsApi.get("featureFlags");
} catch (e) {
  // Handle ReferenceError
}

// has — safe check first
if (depsApi.has("featureFlags")) {
  const flags = depsApi.get("featureFlags");
}
```

## 7. Behavior

### From Tests

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";
import { validationPlugin } from "@real-router/validation-plugin";

interface Deps {
  foo?: number;
  bar?: string;
}

const router = createRouter<Deps>([], {}, { foo: 1 });
router.usePlugin(validationPlugin()); // the ReferenceError below is the plugin's
const depsApi = getDependenciesApi(router);

// Returns existing dependency value
expect(depsApi.get("foo")).toBe(1);

// Throws ReferenceError for missing dependency
expect(() => depsApi.get("bar")).toThrowError(ReferenceError);
```

### Read-Only -- Works After Dispose

`get` is a read-only operation. It does not check disposed state and continues to work after `router.dispose()`:

```typescript
router.dispose();
const depsApi = getDependenciesApi(router);

// Read-only methods still work
depsApi.has("foo");
depsApi.getAll();
```

Note: after `dispose()`, all dependencies are cleared by the cleanup sequence, so `get` returns `undefined` for any key — with or without the validation plugin.
