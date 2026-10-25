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
| Property    | Type                        | Description                                                                                                                        |
| ----------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `code`      | `string`                    | Error code identifier (see [Error Codes](error-codes))                                                                             |
| `segment`   | `string \| undefined`       | Route segment where the error occurred                                                                                             |
| `path`      | `string \| undefined`       | Path being navigated to when the error occurred                                                                                    |
| `routeName` | `string \| undefined`       | The route a NAVIGATION failure is about — `navigateToState`'s own refusals (`ROUTE_NOT_FOUND`, `WRONG_CHANNEL`) and the commit door when a route vanished mid-navigation. ⚠ NOT on every `ROUTE_NOT_FOUND`: `navigate("missing")` leaves it `undefined` |
| `reason`    | `unknown`                   | **The original error, when this one is a restatement.** See [Reading a restated failure](#reading-a-restated-failure) below         |
| `message`   | `string`                    | Error message (inherited from Error)                                                                                               |
| `name`      | `string`                    | Always `"RouterError"`                                                                                                             |
| `stack`     | `string`                    | Stack trace (inherited from Error)                                                                                                 |

⚠ `code`, `segment` and `path` are declared members; `routeName` and `reason` arrive through the constructor's custom-field channel (the same one [setAdditionalFields](#setadditionalfields) uses), so TypeScript will not complete them — read them as you would any custom field.

### Reading a restated failure

When a navigation was already cancelled by the time it settles a failure — a guard that redirects and then refuses or throws, among others — the router **restates** that failure as `TRANSITION_CANCELLED` and keeps the original whole on `reason`. So `error.code` alone says that the navigation was cancelled, not what its guard decided:

```typescript
// A guard that redirects to another state and then refuses (a redirect to
// the state the router already shows is refused SAME_STATES, cancels
// nothing, and the guard's CANNOT_ACTIVATE stands):
//   navigate() → { code: "CANCELLED", reason: { code: "CANNOT_ACTIVATE", … } }
//
// The redirect owns the router, and the cancelled navigation reports no
// `onTransitionError`.
const rootCode = (error: RouterError): string | undefined => {
  if (error.code !== "CANCELLED") {
    return error.code;
  }

  // `reason` is a custom field, so read it through the accessor rather than as
  // a property — `error.reason` does not type-check.
  const wrapped = error.getField("reason");

  return wrapped instanceof RouterError ? wrapped.code : undefined;
};
```

Use `rootCode` (or the equivalent) whenever a decision depends on WHY a navigation was cancelled rather than on the fact that it was. A navigation's own failure is not restated: a route removed by the activation guard of the navigation heading for it rejects `ROUTE_NOT_FOUND` on the synchronous and the asynchronous guard walk alike, the code `onTransitionError` reports ([#2788](https://github.com/greydragon888/real-router/issues/2788)).

## Methods

### setCode

<!-- doc-code: skip — a signature listing, not a program -->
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

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
setErrorInstance(err: Error): void
```

Copies properties from a native Error instance (message, stack, etc.).

```typescript
try {
  throw new Error("Original error");
} catch (e) {
  const routerError = new RouterError("TRANSITION_ERR");
  if (e instanceof Error) routerError.setErrorInstance(e); // `e` is unknown in a catch
  console.log(routerError.message); // "Original error"
}
```

### setAdditionalFields

<!-- doc-code: skip — a signature listing, not a program -->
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

<!-- doc-code: skip — a signature listing, not a program -->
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

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
getField(key: string): unknown
```

Retrieves a custom field value.

```typescript
const userId = error.getField("userId") as string;
```

### toJSON

<!-- doc-code: skip — a signature listing, not a program -->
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

<!-- doc-code: skip — a signature listing, not a program -->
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
import { RouterError } from "@real-router/core";
import type { GuardFnFactory } from "@real-router/core";

const authGuard: GuardFnFactory = (router) => (toState, fromState) => {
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
import { RouterError } from "@real-router/core";
import type { State } from "@real-router/core";

try {
  const state = await router.navigate("users");
  console.log("Success:", state);
} catch (error) {
  if (error instanceof RouterError) {
    console.error("Navigation failed:", error.code);
    console.error("Message:", error.message);

    // A custom field — set by whoever raised the error, typed by you
    const redirect = error.redirect as State | undefined;
    if (redirect) {
      console.log("Redirect to:", redirect.name);
    }
  }
}
```

### Event Listeners

```typescript
import { events } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

// `events.TRANSITION_ERROR` is `"$$error"` — the CONSTANT KEY is not the event
// name, and since #1888 core refuses a name outside the seven.
// The listener receives positional arguments: (toState, fromState, error)
getPluginApi(router).addEventListener(events.TRANSITION_ERROR, (toState, fromState, error) => {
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
| `NO_START_PATH_OR_STATE` | Reserved — core does not raise it |
| `ROUTE_NOT_FOUND`        | Route doesn't exist         |
| `SAME_STATES`            | Navigating to current state |
| `CANNOT_DEACTIVATE`      | Deactivation guard rejected |
| `CANNOT_ACTIVATE`        | Activation guard rejected   |
| `TRANSITION_ERR`         | Transition error            |
| `CANCELLED`              | Navigation cancelled        |

## Important Notes

- `RouterError` extends native `Error` class
- `redirect` is an ordinary field on an error **you** construct — writable, and the object it holds is not frozen. On an error you CAUGHT it is not writable, because the whole instance is frozen (see the read-only note below)
- `code`, `segment` and `path` cannot be set through `setAdditionalFields` — it throws `TypeError` rather than ignoring them, and the instance is left untouched. All three are plain writable properties, so direct assignment still works, as does `setCode()`
- `setCode(next)` updates the code, and the message follows **only when it is currently one of the standard code values** — i.e. when the message was derived from the code rather than written by hand. Measured: `new RouterError("ROUTE_NOT_FOUND")` carries `message === "ROUTE_NOT_FOUND"`, and `setCode("CANCELLED")` moves both to `"CANCELLED"`; a hand-written `{ message: "Custom text" }` survives the same call untouched; and a non-standard starting code (`new RouterError("MY_OWN_CODE")`) leaves the message alone as well, since it never looked like a code
- The six method names — `setCode`, `setErrorInstance`, `setAdditionalFields`, `hasField`, `getField`, `toJSON` — are silently skipped in `setAdditionalFields`
- Error is compatible with JSON serialization via `toJSON()`
- **A caught navigation error is FROZEN, not merely to-be-treated-as read-only.** Every `RouterError` the router throws is frozen at the throw — the three pre-allocated rejections (`SAME_STATES`, `ROUTE_NOT_FOUND`, `NOT_STARTED`), every other error core raises, and since 0.113 the ones the URL and validation plugins raise as well. An in-place write (`err.retried = true`, `err.setCode(...)`, `err.redirect = …`) throws a `TypeError` in strict mode. Copy first if you need to annotate. ⚠ An error **you** build with `new RouterError(...)` is untouched and stays writable — the rule is about what the router hands you. The three cached ones additionally share one stack trace (pointing at their allocation site), so rely on `code` / `message`, not `stack`, for those

## Related

- [Error Codes](error-codes) - Complete list of error codes
- [`navigate()`](navigate) - Navigation method that may throw RouterError
- [`canActivate()`](./guards#route-config-canactivate--candeactivate) - Guard that can reject with RouterError
- [`canDeactivate()`](./guards#route-config-canactivate--candeactivate) - Guard that can reject with RouterError
