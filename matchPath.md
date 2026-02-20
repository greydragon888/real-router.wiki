# router.matchPath

> Method for plugin authors

## 1. Plugin Use Case

**Primary scenario**: Matching URL paths from external sources to determine corresponding route states.

### Why This Method Exists for Plugins

When a browser fires a `popstate` event (back/forward button), the URL has already changed. The plugin needs to:

1. Parse the URL to determine which route it matches
2. Create a State object for navigation

**Why `navigate()` doesn't work**: It takes a route name, not a URL path. The plugin has a URL and needs to find which route it corresponds to.

### Real Usage: browser-plugin

```typescript
// packages/browser-plugin/src/utils.ts:109-111
function createStateFromEvent(evt, router, browser, options) {
  const isNewState = !isState(evt.state);

  if (isNewState) {
    // URL changed but no history.state — match URL to find route
    return router.matchPath(browser.getLocation(options));
  }

  // ... reconstruct from history.state
}
```

```typescript
// packages/browser-plugin/src/plugin.ts:243-247
router.matchUrl = (url) => {
  const path = urlToPath(url);

  return path ? router.matchPath(path) : undefined;
};
```

### When to Use

| Scenario                             | Use matchPath?        |
| ------------------------------------ | --------------------- |
| Popstate event with no history.state | Yes                   |
| Deep link handling                   | Yes                   |
| SSR initial state                    | Yes                   |
| User navigates via UI                | No — use `navigate()` |

## 2. Signature

```typescript
router.matchPath<P extends Params = Params, MP extends Params = Params>(
  path: string
): State<P, MP> | undefined
```

### Parameters

| Parameter | Type     | Purpose                                            |
| --------- | -------- | -------------------------------------------------- |
| `path`    | `string` | URL path to match (e.g., `/users/123?tab=profile`) |

### Return Value

- **Match found**: Frozen `State` object with route information
- **No match**: `undefined`

```typescript
// Returned State structure
{
  name: "users.profile",        // Route name
  params: { id: "123" },        // Decoded parameters
  path: "/users/123",           // URL path
  meta: {
    id: 1,                      // Auto-generated unique ID
    params: { id: "123" },      // Parameter metadata
    options: {}                 // Navigation options
  }
}
```

## 3. Behavior Details

### URL Decoding

Parameters are automatically URL-decoded:

```typescript
router.matchPath("/user/%E6%97%A5%E6%9C%AC%E8%AA%9E");
// state.params.name === "日本語"
```

### Route Decoders

If route has `decodeParams`, it's applied to the matched parameters:

```typescript
router.addRoute({
  name: "user",
  path: "/user/:id",
  decodeParams: (p) => ({ id: Number.parseInt(p.id, 10) }),
});

const state = router.matchPath("/user/123");
// state.params.id === 123 (number, not string)
```

### Forwarding

If matched route has `forwardTo`, returns the target route state. `matchPath` calls `forwardState` through the facade, so plugins that override `forwardState` (e.g., `persistent-params-plugin`) can intercept during path matching.

```typescript
router.updateRoute("old-users", { forwardTo: "users" });
const state = router.matchPath("/old-users/123");
// state.name === "users" (forwarded)
// state.meta.options.redirected === true
```

### Path Normalization

When `rewritePathOnMatch: true` (default), path is normalized via `buildPath`:

```typescript
const state = router.matchPath("/user/123/");
// state.path === "/user/123" (trailing slash removed)
```

## 4. Plugin Implementation Example

```typescript
// Custom plugin that handles popstate-like events
export function myBrowserPlugin(router: Router): Plugin {
  async function onExternalUrlChange(url: string) {
    const path = extractPath(url);
    const state = router.matchPath(path);

    if (!state) {
      // No matching route — handle 404
      router.navigateToDefault({ replace: true });
      return;
    }

    // State found — navigate to it
    try {
      await router.navigateToState(state, router.getState(), { replace: true });
    } catch (err) {
      console.error("Navigation failed:", err);
    }
  }

  return {
    onStart() {
      window.addEventListener("customnavigation", onExternalUrlChange);
    },
    teardown() {
      window.removeEventListener("customnavigation", onExternalUrlChange);
    },
  };
}
```

## 5. Validation and Errors

| Condition           | Error                                                                   |
| ------------------- | ----------------------------------------------------------------------- |
| `path` not a string | `TypeError: [real-router] matchPath: path must be a string, got {type}` |
| Decoder throws      | Error propagated (not suppressed)                                       |

## 6. Options That Affect Matching

| Option            | Effect                                                   |
| ----------------- | -------------------------------------------------------- |
| `caseSensitive`   | Whether `/Users` matches route `/users`                  |
| `trailingSlash`   | How trailing slashes are handled                         |
| `queryParamsMode` | `"default"` accepts any params, `"strict"` only declared |

## 7. Related Methods

| Method        | When to Use                                |
| ------------- | ------------------------------------------ |
| `buildPath()` | Reverse operation — route name to URL      |
| `navigate()`  | Full navigation with route name and params |
| `hasRoute()`  | Check if route exists                      |

---

## Migration from router5

### Breaking Changes

| Change             | Was                 | Now             |
| ------------------ | ------------------- | --------------- |
| Return on no match | `null`              | `undefined`     |
| State mutability   | Mutable             | Frozen          |
| Option name        | `trailingSlashMode` | `trailingSlash` |

### Bug Fix: Plugin Interception

`matchPath` now calls `forwardState` through the facade instead of at the namespace level. This means plugins that override `forwardState` (like `persistent-params-plugin`) now correctly intercept during `matchPath()` — including during `router.start()`.

### Migration Example

```typescript
// Before
const state = router.matchPath(path);
if (state === null) handleNotFound();

// After
const state = router.matchPath(path);
if (!state) handleNotFound(); // Works with both null and undefined
```
