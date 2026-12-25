# RouterError

## Overview

The `RouterError` class represents errors that occur during router operations. It extends the native `Error` class with additional properties for error codes, route segments and paths, and it carries any custom field you attach.

Not every failed navigation carries one. A `RouterError` is the router's own answer — a guard that did not answer `true`, a route that is not there, a cancellation. An error that a guard or another callback throws arrives as it was thrown, so ask `error instanceof RouterError` before reading `code`. A thrown value that is not an `Error`, or that the router cannot read, arrives as the `cause` of an `Error`.

## Type Definition

```typescript
interface RouterError extends Error {
  [key: string]: unknown;

  readonly code: string;
  readonly segment: string | undefined;
  readonly path: string | undefined;

  setCode: (code: string) => void;
  setErrorInstance: (err: Error) => void;
  setAdditionalFields: (fields: Record<string, unknown>) => void;
  hasField: (key: string) => boolean;
  getField: (key: string) => unknown;
  toJSON: () => Record<string, unknown>;
}
```

## Properties

| Property    | Type                        | Description                                                                                                                        |
| ----------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `code`      | `string`                    | Error code identifier (see [Error Codes](error-codes))                                                                             |
| `segment`   | `string \| undefined`       | The route segment whose guard refused, on the router's own `CANNOT_ACTIVATE` / `CANNOT_DEACTIVATE`                                 |
| `path`      | `string \| undefined`       | The URL the refusal is about: one no route matches, or one `navigateToNotFound()` was refused for                                  |
| `routeName` | `string \| undefined`       | The route a NAVIGATION failure is about — `navigate()` to a name no route has, `navigateToState`'s own refusals (`ROUTE_NOT_FOUND`, `WRONG_CHANNEL`) and the commit door when a route vanished mid-navigation. ⚠ NOT on every `ROUTE_NOT_FOUND`: a URL no route matches fills `path` instead, and `navigateToDefault()` with no default route fills neither |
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

  // An error of its own that the guard threw is here as it was thrown, with no
  // code of the router's.
  return wrapped instanceof RouterError ? wrapped.code : undefined;
};
```

Use `rootCode` (or the equivalent) whenever a decision depends on WHY a navigation was cancelled rather than on the fact that it was. Once a navigation has waited on a promise — an async guard's, a leave listener's — what its guards answer or throw after the cancellation is dropped, and `reason` is absent. A navigation's own failure is not restated: a route removed by the activation guard of the navigation heading for it rejects `ROUTE_NOT_FOUND` on the synchronous and the asynchronous guard walk alike, the code `onTransitionError` reports.

## Methods

### setCode

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
setCode(code: string): void
```

Updates the error code. The message follows it when the current message is one of the standard code values. Both are checked before either is written: on an error that does not take a write to `code`, or to the message it would replace — a pre-allocated error, whose fields are locked (see the note on shared errors below) — it throws `TypeError` and leaves the error as it was.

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

Copies `message`, `cause` and `stack` from a native Error instance. All three are read from it before the first is written: when a read throws, or the error does not take a write to one of them — a pre-allocated error, whose `message` is locked, or a sealed error, which cannot add `cause` — the call throws and leaves the error as it was.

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

Adds custom fields to the error. `fields` must be a plain object, such as an object literal or an `Object.create(null)` bag: passing an array, a string, a number, a class instance, `null` or `undefined` **throws** `TypeError: [RouterError.setAdditionalFields] fields must be a plain object, got …`, and nothing is written. To add a class instance's fields, spread it first: `error.setAdditionalFields({ ...details })`. Three property names are reserved — `code`, `segment`, `path` — and passing any of them **throws** `TypeError: [RouterError.setAdditionalFields] Cannot set reserved property "{key}"`; the call is rejected outright, not partially applied. A field the error does not take a write to — one the router locked on a pre-allocated error, such as `message` or `name`, a getter-only field of its own, a new key on a sealed error — throws `TypeError: [RouterError.setAdditionalFields] Cannot set property "{key}": …` the same way: every field is checked before the first is written. `redirect` is not reserved and can be set this way. The method names `setCode`, `setErrorInstance`, `setAdditionalFields`, `hasField`, `getField` and `toJSON` are skipped silently, so a field with one of those names never shadows the method.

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

Serializes the error to a JSON-compatible object: `code` and `message`, `segment` and `path` when they are set, and every custom field.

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

// With custom fields
const error3 = new RouterError("TRANSITION_ERR", {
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
    } else if (error.code === "ROUTE_NOT_FOUND") {
      console.log("Route does not exist:", error.routeName);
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
      returnUrl: toState.path, // a custom field: it reaches the caller of navigate()
    });
  }
  return true;
};
```

The error reaches the caller of `navigate()` as the guard threw it, fields included, and with this code the router does not log it. An error of another class reaches the caller as it is too, but it has no `code`, and the router logs it.

### Error Handling with Promises

```typescript
import { RouterError } from "@real-router/core";

try {
  const state = await router.navigate("users");
  console.log("Success:", state);
} catch (error) {
  if (error instanceof RouterError) {
    console.error("Navigation failed:", error.code);
    console.error("Message:", error.message);

    // A custom field — set by whoever raised the error, typed by you
    const returnUrl = error.getField("returnUrl") as string | undefined;
    if (returnUrl) {
      console.log("Return to:", returnUrl);
    }
  } else {
    throw error; // what a guard or another callback threw
  }
}
```

### Event Listeners

```typescript
import { events, RouterError } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

// `events.TRANSITION_ERROR` is `"$$error"` — the CONSTANT KEY is not the event
// name, and core refuses a name outside the seven.
// The listener receives positional arguments: (toState, fromState, error)
getPluginApi(router).addEventListener(events.TRANSITION_ERROR, (toState, fromState, error) => {
  // Log error for monitoring. toJSON() holds code, message, segment, path and
  // the custom fields; an error a guard threw has a name and a message.
  logError(
    error instanceof RouterError
      ? error.toJSON()
      : { code: error.name, message: error.message },
  );
});
```

## Error Codes

See [Error Codes](error-codes) for a complete list of error codes and their meanings.

| Code                     | Description                 |
| ------------------------ | --------------------------- |
| `NOT_STARTED`            | Router hasn't been started  |
| `ALREADY_STARTED`        | Router already started      |
| `ROUTE_NOT_FOUND`        | Route doesn't exist         |
| `SAME_STATES`            | Navigating to current state |
| `CANNOT_DEACTIVATE`      | Deactivation guard refused  |
| `CANNOT_ACTIVATE`        | Activation guard refused    |
| `TRANSITION_ERR`         | Transition error            |
| `CANCELLED`              | Navigation cancelled        |

## Important Notes

- `RouterError` extends native `Error` class
- A custom field — `returnUrl` above, or `redirect`, or any name but the three reserved ones — is an ordinary field: writable, and an object it holds is not frozen. That holds on an error the router hands you as well, except on the pre-allocated ones (see the note on shared errors below)
- `code`, `segment` and `path` cannot be set through `setAdditionalFields` — it throws `TypeError` rather than ignoring them, and the instance is left untouched. All three are plain writable properties, so direct assignment still works, as does `setCode()` — except on the pre-allocated errors below
- `setCode(next)` updates the code, and the message follows **only when it is currently one of the standard code values** — i.e. when the message was derived from the code rather than written by hand. Measured: `new RouterError("ROUTE_NOT_FOUND")` carries `message === "ROUTE_NOT_FOUND"`, and `setCode("CANCELLED")` moves both to `"CANCELLED"`; a hand-written `{ message: "Custom text" }` survives the same call untouched; and a non-standard starting code (`new RouterError("MY_OWN_CODE")`) leaves the message alone as well, since it never looked like a code
- The six method names — `setCode`, `setErrorInstance`, `setAdditionalFields`, `hasField`, `getField`, `toJSON` — are silently skipped in `setAdditionalFields`
- Error is compatible with JSON serialization via `toJSON()`
- **An error the router hands you is an ordinary object, and the pre-allocated ones are shared.** An error the router builds for one call stays writable and extensible, so a tool that writes into an error it handles works on it: Node's `fetch` captures a stack trace onto an aborted signal's reason, and Bluebird's long stack traces rewrite `stack`. Every reader of one failure holds the same instance, so an in-place write (`err.retried = true`, `err.setCode(...)`) is seen by the caller's `.catch()`, by the other listeners, and by the router when it decides whether to log the rejection as unexpected — copy first to annotate or re-code. The errors of the `NOT_STARTED`, `SAME_STATES` and `ALREADY_STARTED` rejections are pre-allocated, once per loaded copy of the package, and shared by every router it creates: the fields the router wrote on them refuse a write and a `delete` (a `TypeError` in strict mode; `setCode`, `setErrorInstance` and `setAdditionalFields` throw it in any mode, having written nothing), and a field you add lands on the one instance every later caller receives. They also share one stack trace, captured where they are allocated unless a tool rewrites it, so rely on `code` / `message`, not `stack`, for those

## Related

- [Error Codes](error-codes) - Complete list of error codes
- [`navigate()`](navigate) - Navigation method that may throw RouterError
- [`canActivate()`](./guards#route-config-canactivate--candeactivate) - Guard that can reject with RouterError
- [`canDeactivate()`](./guards#route-config-canactivate--candeactivate) - Guard that can reject with RouterError
