# getPluginApi().getOptions

## 1. Overview

- **What it does**: Returns the router's `Options` object -- the full set of resolved configuration values.
- **When to use**:
  - Reading current router settings from a plugin or infrastructure package
  - Checking option values before performing path matching or URL building
  - Passing configuration to helper functions that need to know router settings

## 2. Signature

```typescript
import type { Router, Options } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
const options: Options = pluginApi.getOptions();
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

- **Type**: [`Options`](RouterOptions)
- **Structure**: Complete set of resolved router configuration values

### Options Fields

| Option               | Type                                             | Default                                   | Description                                    |
| -------------------- | ------------------------------------------------ | ----------------------------------------- | ---------------------------------------------- |
| `defaultRoute`       | `string \| DefaultRouteCallback`                 | `""`                                      | Default route to navigate to on start          |
| `defaultParams`      | `Params \| DefaultParamsCallback`                | `{}`                                      | Default parameters for the default route       |
| `trailingSlash`      | `"strict" \| "never" \| "always" \| "preserve"`  | `"preserve"`                              | How to handle trailing slashes in URLs         |
| `queryParamsMode`    | `"default" \| "strict" \| "loose"`               | `"loose"`                                 | How to handle query parameters during matching |
| `queryParams`        | `QueryParamsOptions`                             | See below                                 | Query parameter parsing options                |
| `urlParamsEncoding`  | `"default" \| "uri" \| "uriComponent" \| "none"` | `"default"`                               | How to encode URL parameters                   |
| `allowNotFound`      | `boolean`                                        | `true`                                    | Allow matching routes that don't exist         |
| `rewritePathOnMatch` | `boolean`                                        | `true`                                    | Rewrite path on successful match               |
| `logger`             | `Partial<LoggerConfig>`                          | `undefined`                               | Logger configuration                           |
| `limits`             | `Partial<LimitsConfig>`                          | See [RouterOptions](RouterOptions#limits) | Resource limits configuration                  |
| `noValidate`         | `boolean`                                        | `false`                                   | Disable argument validation for performance    |

### `queryParams` Default Value

```typescript
{
  arrayFormat: "none",
  booleanFormat: "none",
  nullFormat: "default",
}
```

> **Note:** If `defaultRoute` or `defaultParams` were configured as callback functions, `getOptions()` returns the **function reference**, not the resolved value. The callbacks are resolved internally at the point of use (`start()`, `navigateToDefault()`).

For full details on each option, see [RouterOptions](RouterOptions).

## 5. Related Methods

| Method                           | When to use                          |
| -------------------------------- | ------------------------------------ |
| [`createRouter()`](createRouter) | Set options when creating the router |

Options are immutable after `createRouter()`. For dynamic behavior, use callback functions for `defaultRoute` and `defaultParams` -- they are resolved at the point of use.

## 6. Behavior

### Key Properties

- **Read-only**: Returns a reference to the internal options object. This is a cheap operation -- no cloning or object allocation.
- **No disposed check**: `getOptions()` does not check whether the router has been disposed. It is a read-only accessor that simply returns the stored reference.
- **No validation**: No argument validation is performed (the method takes no arguments).
- **Options are immutable**: Set at creation time via `createRouter()`, cannot be changed afterwards.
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

## 7. Migration

### From `router.getOptions()` to `getPluginApi(router).getOptions()`

The `getOptions()` method has moved from the router instance to the Plugin API. This is part of the modular architecture where internal methods are accessed through standalone API functions.

```typescript
// Before
const opts = router.getOptions();

// After
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);
const opts = pluginApi.getOptions();
```

Inside a plugin factory, use the router parameter you already receive:

```typescript
// Before
const myPlugin: PluginFactory = (router) => {
  const opts = router.getOptions();
  // ...
};

// After
import { getPluginApi } from "@real-router/core/api";

const myPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);
  const opts = api.getOptions();
  // ...
};
```
