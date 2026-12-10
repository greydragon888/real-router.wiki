# getPluginApi().getOptions

## 1. Overview

- **What it does**: Returns the router's `Options` object -- the full set of resolved configuration values.
- **When to use**:
  - Reading current router settings from a plugin or infrastructure package
  - Checking option values before performing path matching or URL building
  - Passing configuration to helper functions that need to know router settings

## 2. Signature

```typescript
import type { AnyOptions } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
const options: AnyOptions = pluginApi.getOptions();
```

### Usage Examples

```typescript
import { createRouter } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const router = createRouter(routes, {
  defaultRoute: "home",
  trailingSlash: "always",
  allowNotFound: false,
});

const pluginApi = getPluginApi(router);
const options = pluginApi.getOptions();

console.log(options.defaultRoute); // "home"
console.log(options.trailingSlash); // "always"
console.log(options.allowNotFound); // false
```

### Using inside a plugin factory

```typescript
import type { PluginFactory } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const myPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);
  const options = api.getOptions();

  if (options.allowNotFound) {
    // handle not-found routes
  }

  return {
    onTransitionSuccess(toState) {
      // access options at any time
      const opts = api.getOptions();
      console.log(opts.queryParamsMode);
    },
  };
};
```

## 3. Parameters

Method takes no parameters.

## 4. Return Value

- **Type**: `AnyOptions` — [`Options`](RouterOptions) with every field visible; the resolver callbacks (`defaultRoute` and friends as functions) are typed uncallable, since a plugin has no dependency map to resolve them against
- **Structure**: Complete set of resolved router configuration values

### Options Fields

Ten keys are always present, in this order:

| Option               | Type                                             | Default        | Description                                    |
| -------------------- | ------------------------------------------------ | -------------- | ---------------------------------------------- |
| `defaultRoute`       | `string \| DefaultRouteCallback`                 | `""`           | Default route to navigate to on start          |
| `defaultParams`      | `Params \| DefaultParamsCallback`                | `{}`           | Path-channel defaults for the default route    |
| `defaultSearch`      | `SearchParams \| DefaultSearchCallback`          | `{}`           | Query-channel defaults for the default route   |
| `trailingSlash`      | `"strict" \| "never" \| "always" \| "preserve"`  | `"preserve"`   | How to handle trailing slashes in URLs         |
| `caseSensitive`      | `boolean`                                        | `true`         | Whether `/Users` matches route `/users`        |
| `queryParamsMode`    | `"default" \| "strict" \| "loose"`               | `"loose"`      | How to handle query parameters during matching |
| `queryParams`        | `QueryParamsOptions`                             | See below      | Query parameter parsing options                |
| `urlParamsEncoding`  | `"default" \| "uri" \| "uriComponent" \| "none"` | `"default"`    | How to encode URL parameters                   |
| `allowNotFound`      | `boolean`                                        | `true`         | Commit `UNKNOWN_ROUTE` for an unmatched URL    |
| `rewritePathOnMatch` | `boolean`                                        | `true`         | Rewrite path on successful match               |

Two constructor options behave differently and are **not** part of that ten:

| Option   | In the returned object?                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------ |
| `logger` | **Never** — measured, it is absent even when supplied to `createRouter`. The config is consumed at construction; read the effective behaviour through the logger itself |
| `limits` | Only when you supplied it, and only the keys you supplied — on a clone, those same keys with their resolved numeric values. Absent otherwise, so read it defensively: `getOptions().limits?.maxPlugins`        |

### `queryParams` Default Value

```typescript
{
  arrayFormat: "none",
  booleanFormat: "auto",
  nullFormat: "default",
  numberFormat: "auto",
}
```

> **Note:** If `defaultRoute`, `defaultParams` or `defaultSearch` were configured as callback functions, `getOptions()` returns the **function reference**, not the resolved value (measured). The callbacks are resolved internally at the point of use (`start()`, `navigateToDefault()`).

For full details on each option, see [RouterOptions](RouterOptions).

## 5. Related Methods

| Method                           | When to use                          |
| -------------------------------- | ------------------------------------ |
| [`createRouter()`](createRouter) | Set options when creating the router |

Options are set at `createRouter()`, and the router has no setter for them. For dynamic behavior, use callback functions for `defaultRoute`, `defaultParams` and `defaultSearch` -- they are resolved at the point of use.

## 6. Behavior

### Key Properties

- **Read-only**: Returns the frozen options object. This is a cheap operation — no cloning or object allocation.
- **No disposed check**: `getOptions()` does not check whether the router has been disposed. It is a read-only accessor that simply returns the stored reference.
- **No validation**: No argument validation is performed (the method takes no arguments).
- **Frozen where the router owns it**: the returned object is frozen, and so are the `limits`, `defaultParams` and `defaultSearch` objects you passed — the router keeps a frozen copy of each, one level deep. The defaults it uses for a `defaultParams`, `defaultSearch` or `queryParams` you did not pass are frozen too. A nested value inside one, and a `queryParams` you passed, are still your objects; the router reads `queryParams` through a snapshot taken at `createRouter()`.
- **Works in any router state**: Available before `start()`, after `start()`, and even after `dispose()`.

### Test Examples

```typescript
import { createRouter } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

// Returns a defined options object
const router = createRouter(routes, { defaultRoute: "home" });
const api = getPluginApi(router);
const opts = api.getOptions();

expect(opts).toBeDefined();
expect(opts.defaultRoute).toBe("home");
```
