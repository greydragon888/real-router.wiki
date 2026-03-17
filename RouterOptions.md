# RouterOptions

## Overview

The `Options` interface defines configuration options for the router. These options control default behavior, URL handling, query parameter parsing, logging, and other router-wide settings.

## Type Definition

```typescript
interface Options {
  defaultRoute: string | DefaultRouteCallback;
  defaultParams: Params | DefaultParamsCallback;
  trailingSlash: "strict" | "never" | "always" | "preserve";
  caseSensitive: boolean;
  urlParamsEncoding: "default" | "uri" | "uriComponent" | "none";
  queryParamsMode: QueryParamsMode;
  queryParams?: QueryParamsOptions;
  allowNotFound: boolean;
  rewritePathOnMatch: boolean;
  logger?: Partial<LoggerConfig>;
  limits?: Partial<LimitsConfig>;
  noValidate?: boolean;
}

type DefaultRouteCallback<Dependencies = object> = (
  getDependency: <K extends keyof Dependencies>(name: K) => Dependencies[K],
) => string;

type DefaultParamsCallback<Dependencies = object> = (
  getDependency: <K extends keyof Dependencies>(name: K) => Dependencies[K],
) => Params;
```

## Properties

### defaultRoute

| Property       | Type                             | Default | Description                                                           |
| -------------- | -------------------------------- | ------- | --------------------------------------------------------------------- |
| `defaultRoute` | `string \| DefaultRouteCallback` | `""`    | Route to navigate to when no initial path provided or route not found |

Accepts either a static string or a callback function that dynamically computes the route name using router dependencies.

```typescript
// Static value
const router = createRouter(routes, {
  defaultRoute: "home",
});

// On start with empty path, navigates to "home"
await router.start("");
```

```typescript
import { createRouter } from "@real-router/core";
import { getDependenciesApi } from "@real-router/core/api";

// Dynamic callback — resolved at point of use (start, navigateToDefault)
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: (getDependency) => {
    const role = getDependency("userRole");
    return role === "admin" ? "admin.dashboard" : "home";
  },
});

getDependenciesApi(router).set("userRole", "admin");
await router.start(""); // navigates to "admin.dashboard"
```

> **Note:** Callbacks are never cached — they are re-evaluated on every `start()` and `navigateToDefault()` call. `getOptions().defaultRoute` returns the function reference, not the resolved value.

### defaultParams

| Property        | Type                              | Default | Description                              |
| --------------- | --------------------------------- | ------- | ---------------------------------------- |
| `defaultParams` | `Params \| DefaultParamsCallback` | `{}`    | Default parameters for the default route |

Accepts either a static `Params` object or a callback function that dynamically computes the parameters using router dependencies.

```typescript
// Static value
const router = createRouter(routes, {
  defaultRoute: "users",
  defaultParams: { page: "1", sort: "name" },
});
```

```typescript
// Dynamic callback
const router = createRouter<MyDependencies>(routes, {
  defaultRoute: "users.view",
  defaultParams: (getDependency) => ({
    id: getDependency("currentUserId"),
  }),
});

getDependenciesApi(router).set("currentUserId", "42");
await router.navigateToDefault(); // navigates to "users.view" with { id: "42" }
```

### trailingSlash

| Property        | Type                                            | Default      | Description                            |
| --------------- | ----------------------------------------------- | ------------ | -------------------------------------- |
| `trailingSlash` | `"strict" \| "never" \| "always" \| "preserve"` | `"preserve"` | How to handle trailing slashes in URLs |

| Value        | Behavior                            |
| ------------ | ----------------------------------- |
| `"strict"`   | Route must match exactly as defined |
| `"never"`    | Always remove trailing slash        |
| `"always"`   | Always add trailing slash           |
| `"preserve"` | Keep as provided                    |

```typescript
const router = createRouter(routes, {
  trailingSlash: "never",
});

// /users/ becomes /users
```

### caseSensitive

| Property        | Type      | Default | Description                            |
| --------------- | --------- | ------- | -------------------------------------- |
| `caseSensitive` | `boolean` | `false` | Whether route names are case-sensitive |

```typescript
const router = createRouter(routes, {
  caseSensitive: true,
});

// "Users" and "users" are different routes
```

### urlParamsEncoding

| Property            | Type                                             | Default     | Description                  |
| ------------------- | ------------------------------------------------ | ----------- | ---------------------------- |
| `urlParamsEncoding` | `"default" \| "uri" \| "uriComponent" \| "none"` | `"default"` | How to encode URL parameters |

| Value            | Behavior                                  |
| ---------------- | ----------------------------------------- |
| `"default"`      | Standard encoding                         |
| `"uri"`          | URI encoding (`encodeURI`)                |
| `"uriComponent"` | Component encoding (`encodeURIComponent`) |
| `"none"`         | No encoding                               |

### queryParamsMode

| Property          | Type              | Default   | Description                    |
| ----------------- | ----------------- | --------- | ------------------------------ |
| `queryParamsMode` | `QueryParamsMode` | `"loose"` | How to handle query parameters |

```typescript
type QueryParamsMode = "default" | "strict" | "loose";
```

| Value       | Behavior                              |
| ----------- | ------------------------------------- |
| `"default"` | Standard query param handling         |
| `"strict"`  | Only declared query params are parsed |
| `"loose"`   | All query params are parsed           |

### queryParams

| Property      | Type                 | Default     | Description                     |
| ------------- | -------------------- | ----------- | ------------------------------- |
| `queryParams` | `QueryParamsOptions` | `undefined` | Query parameter parsing options |

```typescript
interface QueryParamsOptions {
  arrayFormat?: "none" | "brackets" | "index" | "comma";
  booleanFormat?: "none" | "string" | "empty-true";
  nullFormat?: "default" | "hidden";
}
```

#### arrayFormat

| Value        | Example URL      | Parsed Result       |
| ------------ | ---------------- | ------------------- |
| `"none"`     | `?a=1&a=2`       | `{ a: ["1", "2"] }` |
| `"brackets"` | `?a[]=1&a[]=2`   | `{ a: ["1", "2"] }` |
| `"index"`    | `?a[0]=1&a[1]=2` | `{ a: ["1", "2"] }` |
| `"comma"`    | `?a=1,2`         | `{ a: ["1", "2"] }` |

#### booleanFormat

| Value          | Example URL  | Parsed Result      |
| -------------- | ------------ | ------------------ |
| `"none"`       | `?flag=true` | `{ flag: "true" }` |
| `"string"`     | `?flag=true` | `{ flag: true }`   |
| `"empty-true"` | `?flag`      | `{ flag: true }`   |

### allowNotFound

| Property        | Type      | Default | Description                             |
| --------------- | --------- | ------- | --------------------------------------- |
| `allowNotFound` | `boolean` | `true`  | Allow navigation to non-existent routes |

```typescript
const router = createRouter(routes, {
  allowNotFound: true,
});

// Navigation to unknown route creates "@@router/UNKNOWN_ROUTE" state
// instead of throwing ROUTE_NOT_FOUND error
```

When `true` (default), unmatched paths during `start()` and popstate events produce UNKNOWN_ROUTE state via `navigateToNotFound()`. The unmatched URL is preserved. When `false`, these cases reject with `ROUTE_NOT_FOUND` or fall back to `navigateToDefault()`.

### rewritePathOnMatch

| Property             | Type      | Default | Description                      |
| -------------------- | --------- | ------- | -------------------------------- |
| `rewritePathOnMatch` | `boolean` | `false` | Rewrite path on successful match |

### logger

| Property | Type                    | Default     | Description                                  |
| -------- | ----------------------- | ----------- | -------------------------------------------- |
| `logger` | `Partial<LoggerConfig>` | `undefined` | Logger configuration for centralized logging |

```typescript
interface LoggerConfig {
  level: "all" | "warn-error" | "error-only" | "none";
  callback?: (
    level: "log" | "warn" | "error",
    context: string,
    message: string,
  ) => void;
  callbackIgnoresLevel?: boolean;
}
```

#### Logger Level Thresholds

| Level          | `log()` | `warn()` | `error()` |
| -------------- | ------- | -------- | --------- |
| `"all"`        | ✅      | ✅       | ✅        |
| `"warn-error"` | ❌      | ✅       | ✅        |
| `"error-only"` | ❌      | ❌       | ✅        |
| `"none"`       | ❌      | ❌       | ❌        |

```typescript
const router = createRouter(routes, {
  logger: {
    level: "error-only", // Only log errors
    callback: (level, context, message) => {
      if (level === "error") {
        Sentry.captureMessage(`[${context}] ${message}`);
      }
    },
    callbackIgnoresLevel: true, // Callback receives all logs
  },
});
```

## Usage Examples

### Basic Configuration

```typescript
import { createRouter } from "@real-router/core";

const router = createRouter(routes, {
  defaultRoute: "home",
  trailingSlash: "never",
  allowNotFound: true,
});
```

### Full Configuration

```typescript
const router = createRouter(routes, {
  defaultRoute: "dashboard",
  defaultParams: { view: "overview" },
  trailingSlash: "never",
  caseSensitive: false,
  urlParamsEncoding: "default",
  queryParamsMode: "loose",
  queryParams: {
    arrayFormat: "brackets",
    booleanFormat: "string",
    nullFormat: "hidden",
  },
  allowNotFound: true,
  rewritePathOnMatch: false,
  logger: {
    level: "warn-error",
  },
});
```

### Production Configuration

```typescript
const router = createRouter(routes, {
  defaultRoute: "home",
  allowNotFound: true,
  logger: {
    level: "none", // Disable console output
    callback: (level, context, message) => {
      // Send to monitoring service
      if (level === "error") {
        errorTracker.capture(`[${context}] ${message}`);
      }
    },
    callbackIgnoresLevel: true,
  },
});
```

---

## limits

Resource limits to prevent memory leaks and performance degradation. All limits have sensible defaults; override only when needed.

```typescript
const router = createRouter(routes, {
  limits: {
    maxPlugins: 100,
    maxDependencies: 200,
  },
});
```

### LimitsConfig

| Property               | Type     | Default | Max      | Description                                |
| ---------------------- | -------- | ------- | -------- | ------------------------------------------ |
| `maxPlugins`           | `number` | `50`    | `1000`   | Maximum registered plugins                 |
| `maxDependencies`      | `number` | `100`   | `10000`  | Maximum injected dependencies              |
| `maxListeners`         | `number` | `10000` | `100000` | Maximum event listeners per event type     |
| `maxEventDepth`        | `number` | `5`     | `100`    | Maximum recursive event propagation depth  |
| `maxLifecycleHandlers` | `number` | `200`   | `10000`  | Maximum canActivate/canDeactivate handlers |

Set any limit to `0` to disable the check (unlimited).

Partial configuration is supported — unspecified limits use defaults:

```typescript
createRouter(routes, {
  limits: { maxPlugins: 100 }, // Only override maxPlugins
});
```

---

## noValidate

Disables runtime argument validation for production performance. When `true`, ~40 validation calls per navigation cycle are skipped.

```typescript
// Development (default) — all validations enabled
const router = createRouter(routes);

// Production — skip validations for performance
const router = createRouter(routes, {
  noValidate: process.env.NODE_ENV === "production",
});
```

| Property     | Type      | Default | Description                 |
| ------------ | --------- | ------- | --------------------------- |
| `noValidate` | `boolean` | `false` | Disable argument validation |

### What is skipped

- Type checks on method arguments (`navigate`, `buildPath`, route API methods, etc.)
- Range/format validation on params, options, route names
- ~10-30% improvement on hot navigation paths

### What is NOT skipped

- Constructor options validation (to validate `noValidate` itself)
- Async `forwardTo` callback rejection (always enforced)
- Route tree structural validation

### When to use

All skipped validations protect against **developer errors** (wrong argument types, invalid options), not user input. In production with tested code, these checks add overhead without benefit.

```typescript
const router = createRouter(routes, {
  noValidate: process.env.NODE_ENV === "production",
});
```

---

### Reading Options

```typescript
import { getPluginApi } from "@real-router/core/api";

// Get all options (returns a copy)
const options = getPluginApi(router).getOptions();
```

> **Note:** Options are immutable after `createRouter()`. All settings must be provided at creation time. For `defaultRoute` and `defaultParams`, callback functions allow dynamic behavior without mutating the options — the function reference is the option, and it is resolved at the point of use.

## Related Methods

| Method                           | Description                |
| -------------------------------- | -------------------------- |
| [`getOptions()`](getOptions)     | Get current router options |
| [`createRouter()`](createRouter) | Create router with options |
