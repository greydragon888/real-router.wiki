# RouterError

## Overview

The `RouterError` class represents errors that occur during router operations. It extends the native `Error` class with additional properties for error codes, route segments, paths, and redirect states.

## Type Definition

```typescript
interface RouterError extends Error {
  [key: string]: unknown;

  readonly code: string;
  readonly segment: string | undefined;
  readonly path: string | undefined;
  readonly redirect: State | undefined;

  setCode: (code: string) => void;
  setErrorInstance: (err: Error) => void;
  setAdditionalFields: (fields: Record<string, unknown>) => void;
  hasField: (key: string) => boolean;
  getField: (key: string) => unknown;
  toJSON: () => Record<string, unknown>;
}
```

## Properties

| Property   | Type                  | Description                                            |
| ---------- | --------------------- | ------------------------------------------------------ |
| `code`     | `string`              | Error code identifier (see [Error Codes](error-codes)) |
| `segment`  | `string \| undefined` | Route segment where error occurred                     |
| `path`     | `string \| undefined` | Path being navigated to when error occurred            |
| `redirect` | `State \| undefined`  | Redirect state if error includes redirect info         |
| `message`  | `string`              | Error message (inherited from Error)                   |
| `name`     | `string`              | Always `"RouterError"`                                 |
| `stack`    | `string`              | Stack trace (inherited from Error)                     |

## Methods

### setCode

```typescript
setCode(code: string): void
```

Updates the error code. If the code is a standard error code, the message is also updated.

```typescript
const error = new RouterError("ROUTE_NOT_FOUND");
error.setCode("CANNOT_ACTIVATE");
console.log(error.code); // "CANNOT_ACTIVATE"
```

### setErrorInstance

```typescript
setErrorInstance(err: Error): void
```

Copies properties from a native Error instance (message, stack, etc.).

```typescript
try {
  throw new Error("Original error");
} catch (e) {
  const routerError = new RouterError("TRANSITION_ERR");
  routerError.setErrorInstance(e);
  console.log(routerError.message); // "Original error"
}
```

### setAdditionalFields

```typescript
setAdditionalFields(fields: Record<string, unknown>): void
```

Adds custom fields to the error. Three property names are reserved — `code`, `segment`, `path` — and passing any of them **throws** `TypeError: [RouterError.setAdditionalFields] Cannot set reserved property "{key}"`; the call is rejected outright, not partially applied. `redirect` is not reserved and can be set this way. The method names `setCode`, `setErrorInstance`, `setAdditionalFields`, `hasField`, `getField` and `toJSON` are skipped silently, so a field with one of those names never shadows the method.

```typescript
const error = new RouterError("TRANSITION_ERR");
error.setAdditionalFields({
  userId: "123",
  attemptedAction: "delete",
});
```

### hasField

```typescript
hasField(key: string): boolean
```

Checks if a custom field exists on the error.

```typescript
if (error.hasField("userId")) {
  console.log("User ID:", error.getField("userId"));
}
```

### getField

```typescript
getField(key: string): unknown
```

Retrieves a custom field value.

```typescript
const userId = error.getField("userId") as string;
```

### toJSON

```typescript
toJSON(): Record<string, unknown>
```

Serializes the error to a JSON-compatible object. Includes code, message, segment, path, redirect, and all custom fields.

```typescript
const error = new RouterError("ROUTE_NOT_FOUND", {
  path: "/unknown",
  segment: "unknown",
});
console.log(JSON.stringify(error.toJSON(), null, 2));
// {
//   "code": "ROUTE_NOT_FOUND",
//   "message": "ROUTE_NOT_FOUND",
//   "segment": "unknown",
//   "path": "/unknown"
// }
```

## Constructor

```typescript
constructor(
  code: string,
  options?: {
    message?: string;
    segment?: string;
    path?: string;
    redirect?: State;
    [key: string]: unknown;
  }
)
```

Creates a new RouterError with the specified code and optional properties.

```typescript
// Basic error
const error1 = new RouterError("ROUTE_NOT_FOUND");

// With message
const error2 = new RouterError("CANNOT_ACTIVATE", {
  message: "User not authenticated",
});

// With redirect
const error3 = new RouterError("CANNOT_ACTIVATE", {
  redirect: { name: "login", params: {}, path: "/login" },
});

// With custom fields
const error4 = new RouterError("TRANSITION_ERR", {
  path: "/users/123",
  segment: "users.profile",
  originalError: someError,
  context: { action: "view" },
});
```

## Usage Examples

### Handling Navigation Errors

```typescript
router
  .navigate("protected-route")
  .then((state) => {
    console.log("Navigated to:", state.name);
  })
  .catch((error) => {
    if (error.code === "CANNOT_ACTIVATE") {
      console.log("Access denied");
      if (error.redirect) {
        router.navigate(error.redirect.name, error.redirect.params);
      }
    } else if (error.code === "ROUTE_NOT_FOUND") {
      console.log("Route does not exist:", error.path);
    }
  });
```

### In Guards

```typescript
const authGuard = (router) => (toState, fromState) => {
  if (!isAuthenticated()) {
    throw new RouterError("CANNOT_ACTIVATE", {
      message: "Authentication required",
      redirect: { name: "login", params: { returnUrl: toState.path } },
    });
  }
  return true;
};
```

### Error Handling with Promises

```typescript
try {
  const state = await router.navigate("users");
  console.log("Success:", state);
} catch (error) {
  console.error("Navigation failed:", error.code);
  console.error("Message:", error.message);
  if (error.redirect) {
    console.log("Redirect to:", error.redirect.name);
  }
}
```

### Event Listeners

```typescript
import { getPluginApi } from "@real-router/core/api";

getPluginApi(router).addEventListener("TRANSITION_ERROR", ({ error }) => {
  // Log error for monitoring
  logError({
    code: error.code,
    message: error.message,
    path: error.path,
    segment: error.segment,
    ...error.toJSON(),
  });
});
```

## Error Codes

See [Error Codes](error-codes) for a complete list of error codes and their meanings.

| Code                     | Description                 |
| ------------------------ | --------------------------- |
| `NOT_STARTED`            | Router hasn't been started  |
| `ALREADY_STARTED`        | Router already started      |
| `NO_START_PATH_OR_STATE` | No initial path provided    |
| `ROUTE_NOT_FOUND`        | Route doesn't exist         |
| `SAME_STATES`            | Navigating to current state |
| `CANNOT_DEACTIVATE`      | Deactivation guard rejected |
| `CANNOT_ACTIVATE`        | Activation guard rejected   |
| `TRANSITION_ERR`         | Transition error            |
| `CANCELLED`              | Navigation cancelled        |

## Important Notes

- `RouterError` extends native `Error` class
- `redirect` is an ordinary field — measured, it is writable, and the object it holds is not frozen
- `code`, `segment` and `path` cannot be set through `setAdditionalFields` — it throws `TypeError` rather than ignoring them, and the instance is left untouched. All three are plain writable properties, so direct assignment still works, as does `setCode()`
- `setCode(next)` updates the code, and the message follows **only when it is currently one of the standard code values** — i.e. when the message was derived from the code rather than written by hand. Measured: `new RouterError("ROUTE_NOT_FOUND")` carries `message === "ROUTE_NOT_FOUND"`, and `setCode("CANCELLED")` moves both to `"CANCELLED"`; a hand-written `{ message: "Custom text" }` survives the same call untouched; and a non-standard starting code (`new RouterError("MY_OWN_CODE")`) leaves the message alone as well, since it never looked like a code
- The six method names — `setCode`, `setErrorInstance`, `setAdditionalFields`, `hasField`, `getField`, `toJSON` — are silently skipped in `setAdditionalFields`
- Error is compatible with JSON serialization via `toJSON()`
- **Treat caught navigation errors as read-only.** The common rejections (`SAME_STATES`, `ROUTE_NOT_FOUND`, `NOT_STARTED`) are pre-allocated frozen singletons shared by every router in the process — an in-place write to one (`err.retried = true`, `err.setCode(...)`) throws a `TypeError` in strict mode. They also share one stack trace (pointing at their allocation site), so rely on `code` / `message`, not `stack`, for these three

## Related

- [Error Codes](error-codes) - Complete list of error codes
- [`navigate()`](navigate) - Navigation method that may throw RouterError
- [`canActivate()`](./guards#route-config-canactivate--candeactivate) - Guard that can reject with RouterError
- [`canDeactivate()`](./guards#route-config-canactivate--candeactivate) - Guard that can reject with RouterError
