# getPluginApi().readPath

## 1. Overview

- **What it does**: Reads a URL path as `router.start()` reads its own, and returns what the URL shows together with a way to navigate there. Reading alone moves nothing and reports nothing
- **When to use**:
  - A plugin about to navigate to a URL — a `popstate` location, the destination of a `navigate` event, a message of the host application
  - A plugin that only looks at a URL — a preload, a list of history entries — and wants no `catch`
- **Who should use it**: Plugin authors. Application code navigates by name, with [`navigate()`](./navigate)
- **Access**: `getPluginApi(router).readPath(path)` — this is a plugin API method, not a router method

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { getPluginApi } from "@real-router/core/api";

const pluginApi = getPluginApi(router);

pluginApi.readPath(path: string): PathReading

interface PathReading {
  readonly state: State | undefined;
  readonly refused: Error | undefined;
  navigate: (options?: NavigationOptions) => Promise<State>;
}
```

### Parameters

| Parameter | Type     | Required | Description                                                       |
| --------- | -------- | -------- | ----------------------------------------------------------------- |
| `path`    | `string` | Yes      | URL path to read, query included (e.g., `/users/123?tab=profile`) |

The call does not throw for a `path` that is not a string either: the `TypeError` is in `refused`.

### Return Value

A frozen `PathReading`:

| The URL                               | `state`            | `refused` | `navigate()`                   |
| ------------------------------------- | ------------------ | --------- | ------------------------------ |
| is a route's                          | the matched state  | —         | commits `state`                |
| could not be read                     | —                  | the error | rejects with `refused`         |
| is no route's, `allowNotFound: true`  | the not-found page | —         | commits the not-found page     |
| is no route's, `allowNotFound: false` | —                  | —         | rejects with `ROUTE_NOT_FOUND` |

- **`state`** — what the URL shows. ⚠ The not-found page is a state too: compare `state.name` with `UNKNOWN_ROUTE`.
- **`refused`** — what reading the URL threw: the route's `decodeParams` or `encodeParams`, its `forwardTo`, a `forwardState` interceptor, or the refusal of a [state that does not print](./matchPath#path-normalization). An `Error` is handed on as it is, any other value as the `cause` of one.
- **`navigate(options)`** — navigates to the URL as it was read.

A URL whose route's `decodeParams` throws [`noMatch()`](./noMatch) is no route's, unless a catch-all route takes it.

## 3. `navigate(options)`

`navigate()` acts on the reading: the URL is not matched again, and neither codec of the route runs a second time. A route's state goes through the transition that [`navigateToState()`](./navigateToState) runs, guards included, with the [`NavigationOptions`](./NavigationOptions) you pass.

### What it rejects with

| Rejects with                                 | When                                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------------------- |
| `refused`, the same object                   | The URL could not be read                                                              |
| `ROUTE_NOT_FOUND`, with the URL in `path`    | No route matches, under `allowNotFound: false`                                         |
| what `navigateToState()` rejects with        | The transition failed: `CANNOT_ACTIVATE`, `SAME_STATES`, an error a guard threw        |
| `CANNOT_DEACTIVATE`, or what the guard threw | The current route's `canDeactivate` keeps the user from leaving for the not-found page |
| `NOT_STARTED`                                | The router is not running                                                              |

It throws synchronously where `navigateToState()` does: `DISPOSED` on a disposed router, and `REENTRANT_NAVIGATION` from inside a router event.

### Who hears the rejection

The router reports it as it reports a failed `router.navigate()`, so the plugin reports nothing itself:

- `onTransitionError` and `TRANSITION_ERROR` listeners hear it once, and an adapter's [`RouterErrorBoundary`](./RouterErrorBoundary) shows its fallback. `toState` is `undefined` for a URL that gave no state. A transition that a newer navigation cancels is heard by `onTransitionCancel` instead.
- An error the router does not expect, such as one a decoder threw, is one line of its logger: `[router] Unexpected navigation error`. A `ROUTE_NOT_FOUND` or a guard's refusal is not logged.
- `NOT_STARTED` reaches the caller alone, and so does a `RouterError` coded `CANCELLED` that a callback throws while the URL is read.

A URL that could not be read, or that no route matches under `allowNotFound: false`, leaves the router as it is: a transition in flight goes on.

### The not-found page

- **Without `options`** the page is committed as [`router.navigateToNotFound()`](./navigateToNotFound) commits it. No transition starts, the current route's `canDeactivate` is asked, and `onTransitionSuccess` gets `replace: true`. When the router already shows the not-found page at this URL, the page stays, and the promise resolves with it.
- **With `options`**, an empty object included, the page is the target of a transition, as any other state is: `onTransitionStart` fires, `SAME_STATES` rejects the URL already shown, and a URL plugin pushes a history entry unless the options say `replace: true`.

## 4. Difference from `matchPath()`

[`matchPath()`](./matchPath) reads a URL by the same rules and answers with the state alone:

| The URL           | `matchPath(path)`                                                | `readPath(path)`                                                           |
| ----------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------- |
| is a route's      | returns the state                                                | `state`                                                                    |
| is no route's     | returns `undefined`                                              | `state` is the not-found page, or `undefined` under `allowNotFound: false` |
| could not be read | throws                                                           | `refused`                                                                  |
| to navigate there | `navigateToState(state)`; a 404 and an error are yours to handle | `navigate(options)`                                                        |

Use `matchPath()` where the throw belongs to your caller, as in a `matchUrl()` of your own.

## 5. Examples

### A URL plugin: `popstate`

The half of a URL plugin that listens to the browser, simplified:

```typescript
import { getPluginApi } from "@real-router/core/api";

import type { PluginFactory } from "@real-router/core";

const urlPlugin: PluginFactory = (router) => {
  const api = getPluginApi(router);

  async function onPopState() {
    try {
      // The URL the browser shows decides the target
      await api
        .readPath(location.pathname + location.search)
        .navigate({ replace: true });
    } catch {
      // Not opened, and reported by the router: put the URL of its page back
      const current = router.getState();

      if (current) {
        history.replaceState(null, "", current.path);
      }
    }
  }

  return {
    onStart() {
      window.addEventListener("popstate", onPopState);
    },
    onStop() {
      window.removeEventListener("popstate", onPopState);
    },
    teardown() {
      window.removeEventListener("popstate", onPopState);
    },
  };
};
```

### A plugin that only looks: preload

```typescript
import { UNKNOWN_ROUTE } from "@real-router/core";
import { getPluginApi } from "@real-router/core/api";

const api = getPluginApi(router);

function preloadPath(path: string) {
  const { state, refused } = api.readPath(path);

  if (refused) {
    api.logger.warn("my-preload", `"${path}" cannot be read`, refused);

    return;
  }

  // No route of the application: nothing to preload
  if (!state || state.name === UNKNOWN_ROUTE) {
    return;
  }

  preloadData(state.name, state.params, state.search);
}
```

## See Also

- [matchPath](./matchPath) -- The state of a URL, with the error thrown
- [navigateToState](./navigateToState) -- Navigate to a state you hold, such as a recorded history entry
- [noMatch](./noMatch) -- How a route declines a URL
- [plugin-architecture](./plugin-architecture) -- Writing plugins
