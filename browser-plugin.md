# @real-router/browser-plugin

## 1. Overview

- **Name**: Browser Plugin
- **Package**: `@real-router/browser-plugin`
- **Purpose**: Integrates Real Router with Browser History API, synchronizing router state with browser URL and handling back/forward button navigation.
- **Typical scenarios**: SPA applications where URL should reflect current router state; browser history support; hash-based routing for legacy browsers.

## 2. Installation and Setup

```bash
npm install @real-router/browser-plugin
# or
pnpm add @real-router/browser-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";

const router = createRouter(routes);
router.usePlugin(browserPluginFactory(options));
```

## 3. Configuration Options

The plugin uses **discriminated union** for type-safe configuration:

- **Hash mode** (`useHash: true`): allows `hashPrefix`, disallows `preserveHash`
- **History mode** (`useHash: false` or not specified): allows `preserveHash`, disallows `hashPrefix`

| Option            | Type      | Default | Description                                                                  |
| ----------------- | --------- | ------- | ---------------------------------------------------------------------------- |
| `useHash`         | `boolean` | `false` | Use hash-based routing (`#/path`) instead of HTML5 History API               |
| `hashPrefix`      | `string`  | `""`    | Prefix for hash (e.g., `"!"` for `#!/path`). Only for `useHash: true`        |
| `preserveHash`    | `boolean` | `true`  | Preserve URL hash fragment during navigation. Only for `useHash: false`      |
| `base`            | `string`  | `""`    | Base path for all routes (e.g., `"/app"`)                                    |
| `forceDeactivate` | `boolean` | `true`  | Force deactivation of current route even if `canDeactivate` returned `false` |
| `mergeState`      | `boolean` | `false` | Merge new state with existing `history.state`                                |

### Configuration Examples

```typescript
// Minimal configuration (History API)
browserPluginFactory();

// Hash-based routing
browserPluginFactory({ useHash: true });

// Hash with prefix (hashbang)
browserPluginFactory({ useHash: true, hashPrefix: "!" });
// URL: example.com/#!/users

// With base path
browserPluginFactory({ base: "/app" });
// URL: example.com/app/users

// Preserve hash fragment
browserPluginFactory({ preserveHash: true });
// URL: example.com/users#section preserves #section during navigation

// Full configuration
browserPluginFactory({
  base: "/app",
  useHash: true,
  hashPrefix: "!",
  forceDeactivate: false,
  mergeState: true,
});
```

### Options Validation

The plugin performs runtime validation:

- Warns about conflicting options (`preserveHash` in hash mode, `hashPrefix` in history mode)
- Warns about incorrect types (string instead of boolean, etc.)
- Uses default values on type errors

## 4. Lifecycle Hooks

The plugin implements the following hooks:

| Hook                  | Implemented | Description                                           |
| --------------------- | ----------- | ----------------------------------------------------- |
| `onStart`             | ✅          | Subscribes to browser `popstate` events               |
| `onStop`              | ✅          | Unsubscribes from `popstate` events                   |
| `onTransitionStart`   | ❌          | Not used                                              |
| `onTransitionSuccess` | ✅          | Updates `history.state` and browser URL               |
| `onTransitionError`   | ❌          | Not used                                              |
| `onTransitionCancel`  | ❌          | Not used                                              |
| `teardown`            | ✅          | Cleans up listeners, restores original router methods |

### Hook Implementation Details

#### onStart

- Subscribes to browser `popstate` event
- For legacy IE (Trident) also subscribes to `hashchange`
- Removes existing listener if plugin is restarted

#### onTransitionSuccess

- Updates `router.lastKnownState`
- Determines: `pushState` (new entry) or `replaceState` (replacement)
- `replaceState` is used when:
  - First navigation (`fromState` is absent)
  - `replace: true` option
  - `reload: true` option with equal states
- Preserves hash fragment if `preserveHash: true`

#### teardown

- Removes event listeners
- Restores original `router.start`
- Removes added methods and properties from router

## 5. Router Interaction

### Router Interface Extension

The plugin adds the following methods and properties via module augmentation:

| Method/Property       | Signature                                                 | Purpose                                     |
| --------------------- | --------------------------------------------------------- | ------------------------------------------- |
| `buildUrl`            | `(name: string, params?: Params) => string`               | Builds full URL considering base and hash   |
| `matchUrl`            | `(url: string) => State \| undefined`                     | Matches URL to router state                 |
| `replaceHistoryState` | `(name: string, params?: Params, title?: string) => void` | Replaces `history.state` without navigation |
| `lastKnownState`      | `State \| undefined` (readonly)                           | Last known state (immutable)                |

### router.start Override

The plugin overrides `router.start(path?)` via module augmentation to make path optional:

- If path is not specified, injects the current browser URL via `browser.getLocation()`
- If path is provided, uses it directly (same as core behavior)

### Used Router Methods

| Method              | Purpose                       |
| ------------------- | ----------------------------- |
| `buildPath`         | Building path from route name |
| `navigateToDefault` | Navigation to default route   |
| `areStatesEqual`    | State comparison              |
| `getState`          | Getting current state         |

### Used Plugin API Methods (`getPluginApi(router)`)

| Method            | Purpose                             |
| ----------------- | ----------------------------------- |
| `buildState`      | Building state from name and params |
| `makeState`       | Creating full state object          |
| `matchPath`       | Matching path to route              |
| `navigateToState` | Internal navigation to state        |
| `getOptions`      | Getting router options              |

## 5a. Additional Exports

### Type Guard Functions

The package exports two type guard utilities for runtime state validation:

| Function         | Signature                                   | Description                                       |
| ---------------- | ------------------------------------------- | ------------------------------------------------- |
| `isState`        | `(value: unknown) => value is State`        | Returns `true` if value is a valid router `State` |
| `isHistoryState` | `(value: unknown) => value is HistoryState` | Returns `true` if value is a valid `HistoryState` |

```typescript
import { isState, isHistoryState } from "@real-router/browser-plugin";

// Check if browser history.state contains a valid router state
if (isHistoryState(history.state)) {
  console.log("Valid router state in history:", history.state.name);
}

// Validate an arbitrary value before treating it as State
if (isState(someValue)) {
  console.log("Route name:", someValue.name);
}
```

## 6. Side Effects

### Browser APIs

- **History API**: `pushState`, `replaceState`, `history.state`
- **Location**: `location.pathname`, `location.hash`, `location.search`, `location.origin`
- **Events**: `addEventListener/removeEventListener` for `popstate` and `hashchange`
- **Navigator**: `navigator.userAgent` for legacy IE detection

### Console

- **Warnings**: Warnings about conflicting options, invalid types, URL parsing errors
- **Errors**: Critical errors in `popstate` handler

### SSR Compatibility

The plugin is SSR-safe:

- Automatically detects absence of `window`/`history`
- In non-browser environment returns fallback implementation with no-op methods
- Warns once on first method call in SSR

## 7. Integration with Other Plugins

| Plugin                                  | Interaction                             |
| --------------------------------------- | --------------------------------------- |
| `@real-router/logger-plugin`            | Works correctly, logs transitions       |
| `@real-router/persistent-params-plugin` | Preserves persistent params in URL      |
| Custom plugins                          | All hooks execute in registration order |

### Execution Order

Plugins execute in registration order. If browser plugin is registered last:

1. Other plugins process `onTransitionSuccess`
2. Browser plugin updates URL with changes from other plugins

## 8. Behavior

### Main Scenarios

- **URL Building**: `buildUrl` correctly adds `base`, hash prefix
- **URL Matching**: `matchUrl` parses URL via URL API, supports IPv6, Unicode
- **Browser History**: `pushState` for new transitions, `replaceState` for replacement
- **Popstate**: Handling back/forward buttons with full lifecycle transition

### Edge Cases

- **Concurrent transitions**: Deferred popstate handling during active transition
- **CANNOT_DEACTIVATE**: Browser state restoration on navigation cancellation
- **Missing state**: Navigation to `defaultRoute` when state is absent
- **Invalid URL protocols**: Blocking `javascript:`, `data:`, `vbscript:` (only http/https)
- **Error recovery**: Synchronizing browser state with router state on critical errors

### Guarantees

- **Immutability**: `lastKnownState` returns frozen object
- **Race protection**: Popstate events are deferred during active transitions
- **URL encoding**: Special characters are correctly encoded in URL
- **Cleanup**: All listeners are correctly removed on stop/teardown
- **Security**: URL protocol validation, prototype pollution protection

## 9. Limitations and Known Issues

- **preserveHash vs useHash**: `preserveHash` doesn't work in hash mode (mutually exclusive options)
- **Legacy IE**: Requires additional `hashchange` listener for correct operation
- **Circular references**: Parameters with circular references cause error (not serializable in `history.state`)

## 10. Usage Examples

### Basic Example

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";

const routes = [
  { name: "home", path: "/" },
  { name: "users", path: "/users" },
  { name: "users.view", path: "/view/:id" },
];

const router = createRouter(routes, {
  defaultRoute: "home",
});

router.usePlugin(browserPluginFactory());
await router.start();

// Navigation
await router.navigate("users.view", { id: "123" });

// Building URL
const url = router.buildUrl("users.view", { id: "123" });
// → "/users/view/123"

// Matching URL
const state = router.matchUrl("https://example.com/users/view/456");
// → { name: "users.view", params: { id: "456" }, ... }
```

### Advanced Example

```typescript
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { loggerPluginFactory } from "@real-router/logger-plugin";
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";

const routes = [
  { name: "home", path: "/" },
  { name: "users", path: "/users?page&sort" },
];

const router = createRouter(routes, {
  defaultRoute: "home",
  queryParamsMode: "default",
});

// Plugin order matters!
router.usePlugin(loggerPluginFactory());
router.usePlugin(persistentParamsPluginFactory(["lang", "theme"]));
router.usePlugin(
  browserPluginFactory({
    base: "/app",
    preserveHash: true,
    forceDeactivate: false,
  }),
);

await router.start();

// URL will be: /app/users?page=1&lang=en&theme=dark
await router.navigate("users", { page: "1", lang: "en", theme: "dark" });

// Replace history without navigation
router.replaceHistoryState("users", { page: "2", lang: "en", theme: "dark" });

// Get last known state (immutable)
const lastState = router.lastKnownState;
// lastState is frozen, mutations will throw
```

### Hash-based Routing

```typescript
const router = createRouter(routes);

router.usePlugin(
  browserPluginFactory({
    useHash: true,
    hashPrefix: "!",
  }),
);

await router.start();

// URL will be: example.com/#!/users/view/123
await router.navigate("users.view", { id: "123" });
```

---

## 11. Migration from router5

> Comparison of plugin versions (master → current).

### Version Comparison

|                       | Master                                  | Current                                      |
| --------------------- | --------------------------------------- | -------------------------------------------- |
| **Factory signature** | `browserPluginFactory(opts?, browser?)` | `browserPluginFactory(opts?, browser?)`      |
| **Options type**      | `BrowserPluginOptions` (flat interface) | `BrowserPluginOptions` (discriminated union) |
| **Export**            | `export default`                        | `export { browserPluginFactory }`            |

### 1. Breaking Changes

#### Severity Levels:

- CRITICAL — Plugin will definitely break
- HIGH — Plugin will likely break
- MEDIUM — Plugin may break in some cases
- LOW — Backward compatible, but needs attention

#### Changes Table

| Severity | What Changed        | Was                                   | Now                               | Impact                             |
| -------- | ------------------- | ------------------------------------- | --------------------------------- | ---------------------------------- |
| CRITICAL | Export method       | `export default browserPluginFactory` | `export { browserPluginFactory }` | Import will break                  |
| MEDIUM   | `base` type         | `string \| null`                      | `string`                          | `base: null` will cause type error |
| MEDIUM   | Options types       | Flat interface                        | Discriminated union               | Conflicting options now type error |
| LOW      | `matchUrl` return   | `State \| null`                       | `State \| undefined`              | `=== null` checks won't work       |
| LOW      | `transitionToState` | Used                                  | Replaced with `navigateToState`   | Internal router API change         |

#### Options Changes

| Option         | Change                                         | Migration                    |
| -------------- | ---------------------------------------------- | ---------------------------- |
| `base`         | Type changed from `string \| null` to `string` | Replace `null` with `""`     |
| `preserveHash` | Disallowed in hash mode (type error)           | Remove when `useHash: true`  |
| `hashPrefix`   | Disallowed in history mode (type error)        | Remove when `useHash: false` |

#### Examples

```typescript
// ❌ Code that will break (import)
import browserPluginFactory from "@real-router/browser-plugin";

// ✅ Code after migration
import { browserPluginFactory } from "@real-router/browser-plugin";
```

```typescript
// ❌ Code that will break (base: null)
browserPluginFactory({ base: null });

// ✅ Code after migration
browserPluginFactory({ base: "" });
// or simply omit the option (default is "")
```

```typescript
// ❌ Code that will cause type error
browserPluginFactory({ useHash: true, preserveHash: true });

// ✅ Code after migration (preserveHash unavailable in hash mode)
browserPluginFactory({ useHash: true });
```

```typescript
// ❌ Code that may not work
const state = router.matchUrl(url);
if (state === null) {
  /* handle */
}

// ✅ Code after migration
const state = router.matchUrl(url);
if (!state) {
  /* handle */
}
```

### 2. Implementation Changes

#### New Options

- None

#### Removed Options

- None

#### Type Changes

- **BrowserPluginOptions**: Converted to discriminated union (`HashModeOptions | HistoryModeOptions`) for type safety
- **Browser.getState()**: Returns `HistoryState | undefined` instead of `HistoryState`
- **HistoryState**: Changed from `interface extends State` to `type = State & Record<string, unknown>`

#### Lifecycle Hook Changes

| Hook                  | Change                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------- |
| `onStart`             | Removed auto-detection of base for hash mode (`options.base = browser.getBase()`)      |
| `onStop`              | Now sets `removePopStateListener = undefined` after call                               |
| `onTransitionSuccess` | `preserveHash` logic changed: now also checks `fromState.path === toState.path`        |
| `onPopState`          | Completely rewritten: added race condition protection, deferred events, error recovery |
| `teardown`            | Now also removes `lastKnownState` from router                                          |

#### New Features

- **Race condition protection**: Popstate events are deferred during active transitions
- **Deferred events**: Only last popstate event is processed (intermediate ones skipped)
- **Error recovery**: On critical errors browser state is synchronized with router
- **Options validation**: Runtime type validation with warnings
- **Base path normalization**: Auto-adding `/` at start and removing `/` at end
- **URL protocol validation**: Blocking `javascript:`, `data:`, `vbscript:` and other unsafe protocols
- **Immutable lastKnownState**: Returns frozen object (Object.freeze)
- **SSR fallback browser**: Improved SSR support with fallback implementation and warnings

#### Fixed Bugs

- **Browser history desync**: Fixed desynchronization on rapid back/forward clicking
- **URL parsing**: Replaced regex parsing with URL API for correct handling of IPv6, Unicode and edge cases
- **Memory leaks**: Correct listener removal on repeated start/stop
- **Concurrent transitions**: Protection from simultaneous transitions

#### Performance Improvements

- **RegExp caching**: Caching RegExp for hashPrefix and base
- **Escaped string caching**: Caching escapeRegExp results
- **lastKnownState caching**: Caching frozen state (not created on every get)

### 3. Dependency Changes

| Dependency          | Was             | Now                        |
| ------------------- | --------------- | -------------------------- |
| `@real-router/core` | peer dependency | `workspace:^`              |
| `type-guards`       | absent          | `workspace:*` (new)        |
| `logger`            | absent          | Used via import (internal) |

### 4. Migration Guide

#### Checklist

- [ ] Update import: `import { browserPluginFactory } from "@real-router/browser-plugin"`
- [ ] Replace `base: null` with `base: ""`
- [ ] Remove conflicting options (`preserveHash` when `useHash: true`)
- [ ] Replace `=== null` checks with `!state` for `matchUrl`
- [ ] Check compatibility with other plugins
- [ ] Check SSR code for new warnings

#### Step-by-Step Migration

1. **Update import**

   ```typescript
   // Was
   import browserPluginFactory from "@real-router/browser-plugin";

   // Now
   import { browserPluginFactory } from "@real-router/browser-plugin";
   ```

2. **Fix options**

   ```typescript
   // Was
   browserPluginFactory({
     base: null,
     useHash: true,
     preserveHash: true, // Conflict!
   });

   // Now
   browserPluginFactory({
     base: "",
     useHash: true,
     // preserveHash removed - unavailable in hash mode
   });
   ```

3. **Update matchUrl checks**

   ```typescript
   // Was
   const state = router.matchUrl(url);
   if (state === null) { ... }

   // Now
   const state = router.matchUrl(url);
   if (state === undefined) { ... }
   // or better
   if (!state) { ... }
   ```

4. **Check SSR code**
   - New fallback browser outputs warnings to console
   - This is expected behavior, but may require log suppression

### 5. Summary

| Category         | Status                     |
| ---------------- | -------------------------- |
| Breaking Changes | CRITICAL (import)          |
| New options      | ➖ None                    |
| Removed options  | ➖ None                    |
| Hook changes     | ✅ Significant             |
| Optimizations    | ✅ RegExp/state caching    |
| Security         | ✅ URL protocol validation |
| SSR              | ✅ Improved fallback       |
| Type safety      | ✅ Discriminated union     |

> **Maximum severity**: CRITICAL — Import change required
