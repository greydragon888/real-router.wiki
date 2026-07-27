# @real-router/persistent-params-plugin

## 1. Overview

- **Name**: Persistent Params Plugin
- **Package**: `@real-router/persistent-params-plugin`
- **Purpose**: Automatic preservation of certain query parameters between transitions. Parameters are added to URL on every navigation without the need to pass them manually.
- **Typical scenarios**:
  - Preserving language/locale (`lang=ru`) on all pages
  - Preserving theme (`theme=dark`)
  - Preserving debug mode (`debug=true`)
  - UTM tags and tracking parameters

## 2. Installation and Setup

```bash
npm install @real-router/persistent-params-plugin
# or
pnpm add @real-router/persistent-params-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";

const router = createRouter(routes);

// Option 1: array of parameter names (without default values)
router.usePlugin(persistentParamsPluginFactory(["lang", "theme"]));

// Option 2: object with default values
router.usePlugin(persistentParamsPluginFactory({ lang: "en", theme: "light" }));
```

## 3. Configuration Options

The plugin accepts a single parameter `params` of type `PersistentParamsConfig`:

```typescript
type PersistentParamsConfig =
  | string[] // array of parameter names
  | Record<string, string | number | boolean>; // object with default values
```

### Configuration Examples

```typescript
// Minimal configuration — empty object (plugin does nothing)
persistentParamsPluginFactory({});
persistentParamsPluginFactory([]);

// Array of parameters (values initially undefined)
persistentParamsPluginFactory(["mode", "lang"]);

// Object with default values
persistentParamsPluginFactory({
  mode: "production",
  lang: "en",
  debug: false,
  version: 2,
});
```

### Parameter Name Restrictions

Parameter names cannot contain special characters: `= & ? # % / \` and whitespace characters.

### Value Restrictions

Only primitive types are allowed:

- `string`
- `number` (except `NaN` and `Infinity`)
- `boolean`

Objects, arrays and `null` are not supported.

## 4. Lifecycle Hooks

The plugin implements the following hooks:

| Hook                  | Implemented | Description                                             |
| --------------------- | ----------- | ------------------------------------------------------- |
| `onStart`             | ❌          |                                                         |
| `onStop`              | ❌          |                                                         |
| `onTransitionStart`   | ❌          |                                                         |
| `onTransitionSuccess` | ✅          | Updates persistent parameters from new state            |
| `onTransitionError`   | ❌          |                                                         |
| `onTransitionCancel`  | ❌          |                                                         |
| `teardown`            | ✅          | Removes interceptors, releases context claim, restores rootPath |

### Hook Implementation Details

#### onTransitionSuccess

On successful navigation:

1. Iterates through all tracked parameters
2. If parameter is present in `toState.params` — updates internal state
3. If parameter is `undefined` or absent — **permanently removes** it from both the snapshot and the tracked-name set (this is the primary removal site, #803)
4. Creates new frozen object only when changes exist
5. In development mode outputs warning on frequent changes (< 1 sec)

Because removal is committed here — after guards pass and the transition commits — a `navigate({ key: undefined })` that is **rejected by a guard or superseded by a concurrent navigate** never reaches `onTransitionSuccess`, so the param stays persisted (the removal rolls back). The interceptors only inject params and record the pending removal for the current transition; they do not mutate the persisted state before the transition commits.

```typescript
onTransitionSuccess(toState) {
  // Updates persistentParams based on toState.params
  // Uses Object.freeze for immutability
}
```

#### teardown

On plugin detachment:

1. Calls unsubscribe functions returned by `addInterceptor("buildPath", fn)` and `addInterceptor("forwardState", fn)`
2. Restores original `rootPath` via `api.setRootPath()`
3. Removes initialization marker `PLUGIN_MARKER`

## 5. Router Interaction

### Interception Mechanism

The plugin uses two `PluginApi` interception points instead of monkey patching router methods:

| Interception                         | What It Does                                                         |
| ------------------------------------ | -------------------------------------------------------------------- |
| `addInterceptor("buildPath", fn)`    | Injects persistent params into `buildPath` calls                     |
| `addInterceptor("forwardState", fn)` | Injects persistent params into the **query channel** (`state.search`) of every state built (navigate, buildNavigationState) |

### Used Plugin API Methods (`getPluginApi(router)`)

| Method                               | Purpose                                                              |
| ------------------------------------ | -------------------------------------------------------------------- |
| `addInterceptor("buildPath", fn)`    | Intercept buildPath to inject persistent params (returns unsubscribe) |
| `addInterceptor("forwardState", fn)` | Intercept forwardState to inject persistent params into the query channel (returns unsubscribe) |
| `getRootPath()`                      | Get current root path                                                |
| `setRootPath(path)`                  | Set new root path with query parameters                              |

### rootPath Modification

The plugin automatically adds persistent parameter names to `rootPath`:

```typescript
// Before: rootPath = ""
// After: rootPath = "?lang&theme" (for ['lang', 'theme'])
```

## 5a. State Context: `state.context.persistentParams`

The plugin writes a snapshot of the current persistent parameters to `state.context.persistentParams` on every successful transition. This gives you access to the persistent params that were active at the time of navigation -- useful for logging, debugging, or conditional rendering.

### Module Augmentation

```typescript
declare module "@real-router/core/types" {
  interface StateContext {
    persistentParams?: Params;
  }
}
```

Import the plugin package to activate type inference:

```typescript
import "@real-router/persistent-params-plugin";
```

### Usage

```typescript
router.subscribe((state) => {
  const persisted = state.context.persistentParams;
  if (persisted) {
    console.log("Active persistent params:", persisted);
    // e.g., { lang: "en", theme: "dark" }
  }
});
```

## 6. Side Effects

- **Browser APIs**: No direct usage
- **Console**: Logging via native `console` (errors and warnings)
- **Network**: None
- **DOM**: None

### Router Modification

- Registers a `buildPath` interceptor via `api.addInterceptor("buildPath", fn)`
- Registers a `forwardState` interceptor via `api.addInterceptor("forwardState", fn)`
- Modifies router's `rootPath`
- Adds Symbol marker for double initialization protection

## 7. Integration with Other Plugins

| Plugin                               | Interaction                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `@real-router/browser-plugin`        | Compatible — parameters automatically appear in URL                                         |
| `@real-router/logger-plugin`         | Compatible — logs transitions with persistent parameters                                    |
| `@real-router/search-schema-plugin`  | Ordering-sensitive — register **before** it so injected persistent params are validated (see below) |

**Important**: Plugin must be connected before `@real-router/browser-plugin` for parameters to correctly appear in initial URL.

### Composition with `@real-router/search-schema-plugin`

`search-schema-plugin` **validates** params in a `forwardState` interceptor; this plugin **injects** persistent params in its own `forwardState` interceptor. Core composes interceptors in **LIFO** order (last-registered = outermost), so whichever plugin is registered **last** wraps the other — and that decides whether the injected persistent params pass through the schema:

- **persistent-params first, search-schema second (recommended):** search-schema is outermost → it sees the persistent params this plugin injected.
- **search-schema first, persistent-params second:** this plugin is outermost → it injects _after_ the schema already validated → persistent params bypass schema validation.

Prefer the recommended order so persistent params are validated together with route-specific params (one consistent validation point). This is a pure ordering choice — no code change; LIFO is the documented `addInterceptor` contract. See the [search-schema-plugin page](search-schema-plugin#13-interaction-with-other-plugins) (§13) for the mirror explanation.

> **Caveat — the recommended order covers one direction, not both.** `search-schema-plugin` picks the channel it validates from its `routeSearch` argument: `state.search` on the URL→State direction (`start()` / `matchPath`), the params bag on the State→URL direction (`navigate`). Since #1563 this plugin injects into `search` on both directions, so in the recommended order the schema sees persisted values when a URL is parsed and misses them on a plain `navigate`. And `state.path` is out of the schema's reach entirely — this plugin also registers a `buildPath` interceptor, which `search-schema-plugin` does not wrap. Giving the key a route default is **not** a workaround: every route default (`defaultSearch`/`defaultParams`) merges *under* the injected value. The schema-side fix is tracked as #1564.

## 8. Behavior

### Main Scenarios

- **Basic persistence**: Parameters are preserved between transitions
- **Multiple parameters**: Any number of parameters supported
- **Array configuration**: `['lang', 'mode']` — values initially `undefined`
- **Object configuration**: `{ lang: 'en' }` — default values
- **Parameter removal**: Passing `undefined` removes parameter from persistent state
- **All navigate overloads**: All `navigate()` call variants supported

### Edge Cases

- **Empty configuration**: `[]` or `{}` — plugin returns empty object, does nothing
- **Invalid configuration**: `TypeError` thrown with error description
- **Double initialization**: `Error` thrown — must unsubscribe first
- **Prototype pollution**: Protection via `Object.hasOwn` and `extractOwnParams`
- **Special characters in keys**: `= & ? # % / \` and whitespace forbidden
- **Null values**: Forbidden — `TypeError` thrown
- **Arrays/objects as values**: Forbidden — `TypeError` thrown
- **NaN/Infinity**: Forbidden — don't pass `isPrimitiveValue` validation

### Guarantees

- **Immutability**: Internal state is always `Object.freeze()`
- **Type safety**: Only primitive values (string, number, boolean)
- **Security**: Prototype pollution protection
- **Full teardown**: All interceptions (buildPath interceptor, forwardState, rootPath) are reversible
- **Reinitialization**: After `teardown` plugin can be connected again

### Development Mode

In `NODE_ENV === 'development'`:

- Tracks timestamp of last change for each parameter
- Outputs warning if parameter changes more than once per second
- Helps detect accidental update cycles

## 9. Limitations and Known Issues

- **Primitives only**: Arrays and objects not supported as parameter values
- **No automatic URL sync**: Plugin doesn't read parameters from URL on start — only from configuration
- **Plugin order**: Must be connected before browser plugin for correct operation
- **No null support**: `null` is explicitly forbidden (use `undefined` for removal)

## 10. Usage Examples

### Basic Example — Language Preservation

```typescript
import { createRouter } from "@real-router/core";
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";

const router = createRouter([
  { name: "home", path: "/" },
  { name: "users", path: "/users" },
]);

// Language will be added to all URLs
router.usePlugin(persistentParamsPluginFactory({ lang: "en" }));

await router.start();

// URL: /?lang=en
await router.navigate("users");
// URL: /users?lang=en (lang automatically added)

await router.navigate("home", { lang: "ru" });
// URL: /?lang=ru (lang updated)

await router.navigate("users");
// URL: /users?lang=ru (new value preserved)
```

### Removing Persistent Parameter

```typescript
router.usePlugin(persistentParamsPluginFactory(["mode", "debug"]));

await router.navigate("home", { mode: "dev", debug: true });
// URL: /?mode=dev&debug=true

await router.navigate("users", { debug: undefined });
// URL: /users?mode=dev (debug removed from persistent parameters)

await router.navigate("home");
// URL: /?mode=dev (debug no longer added)
```

> **Removal only commits on a successful navigation (#803).** If the `navigate({ key: undefined })` is rejected by a guard or superseded by a concurrent navigate, the removal rolls back and the param stays persisted. The param is still absent from the current transition's `state.search` (the channel persisted values ride, #1563) and `state.path`; it is re-persisted for **later** navigations only when the removal did not commit.

### Advanced Example with Unsubscription

```typescript
const unsubscribe = router.usePlugin(
  persistentParamsPluginFactory({
    utm_source: "google",
    utm_campaign: "summer2024",
  }),
);

// Usage...

// When UTM tags are no longer needed:
unsubscribe();
// Router restored to original state
// rootPath, buildPath, forwardState, navigate — original

// Can connect new configuration
router.usePlugin(persistentParamsPluginFactory({ lang: "en" }));
```

### Error Validation Example

```typescript
// TypeError: Invalid params configuration
persistentParamsPluginFactory(null);
persistentParamsPluginFactory([""]); // empty string
persistentParamsPluginFactory({ key: null }); // null not allowed
persistentParamsPluginFactory({ key: [1, 2] }); // arrays not allowed
persistentParamsPluginFactory({ "key=value": "x" }); // special chars in key

// Error: Plugin already initialized
const unsub = router.usePlugin(persistentParamsPluginFactory(["a"]));
router.usePlugin(persistentParamsPluginFactory(["b"])); // Error!
unsub(); // Unsubscribe first
router.usePlugin(persistentParamsPluginFactory(["b"])); // OK
```

---

## 11. Migration from router5

> Comparison with master version.

### Version Comparison

|                       | Master                                       | Current                                                              |
| --------------------- | -------------------------------------------- | -------------------------------------------------------------------- |
| **Factory signature** | `persistentParamsPluginFactory(params = {})` | `persistentParamsPluginFactory(params: PersistentParamsConfig = {})` |
| **Export**            | `export default`                             | `export { persistentParamsPluginFactory }`                           |
| **Structure**         | Single file `index.ts` (~55 lines)           | Modular: plugin.ts, types.ts, utils.ts, constants.ts (~650 lines)    |

### 1. Breaking Changes

#### Changes Table

| Severity | What Changed          | Was                    | Now                                  | Impact                                 |
| -------- | --------------------- | ---------------------- | ------------------------------------ | -------------------------------------- |
| CRITICAL | Export                | `export default`       | Named export                         | All imports will break                 |
| HIGH     | Parameter validation  | No validation          | Strict validation                    | Invalid configs will throw `TypeError` |
| HIGH     | rootNode access       | `router.rootNode.path` | `getPluginApi(router).getRootPath()` | Requires compatible router             |
| MEDIUM   | Double initialization | Allowed (bug)          | Forbidden (Error)                    | Code with repeated init will break     |
| MEDIUM   | null values           | Silently ignored       | TypeError                            | Code with null parameters will break   |
| LOW      | navigate override     | Not overridden         | Overridden                           | Compatible, but changes behavior       |

#### Export Changes

| Was                                            | Now                                        | Migration     |
| ---------------------------------------------- | ------------------------------------------ | ------------- |
| `export default persistentParamsPluginFactory` | `export { persistentParamsPluginFactory }` | Change import |

#### Examples

```typescript
// ❌ Code that will break
import persistentParamsPluginFactory from "@real-router/persistent-params-plugin";

// ✅ Code after migration
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";
```

```typescript
// ❌ Code that will break (invalid parameters)
router.usePlugin(persistentParamsPluginFactory(null));
router.usePlugin(persistentParamsPluginFactory({ key: null }));
router.usePlugin(persistentParamsPluginFactory({ key: { nested: true } }));

// ✅ Code after migration
router.usePlugin(persistentParamsPluginFactory({})); // empty object instead of null
router.usePlugin(persistentParamsPluginFactory({ key: "value" })); // primitives
```

```typescript
// ❌ Code that will break (double initialization)
router.usePlugin(persistentParamsPluginFactory(["a"]));
router.usePlugin(persistentParamsPluginFactory(["b"])); // Error!

// ✅ Code after migration
const unsub = router.usePlugin(persistentParamsPluginFactory(["a"]));
unsub(); // unsubscribe first
router.usePlugin(persistentParamsPluginFactory(["b"]));
```

### 2. Implementation Changes

#### New Features

- **Typing**: Full TypeScript typing with `PersistentParamsConfig`
- **Validation**: Strict parameter and value type checking
- **Immutability**: Internal state protected via `Object.freeze()`
- **teardown**: Full restoration of original router methods
- **navigate override**: `navigate` override with all overloads
- **Double initialization protection**: core `claimContextNamespace("persistentParams")` collision (`CONTEXT_NAMESPACE_ALREADY_CLAIMED`) — the plugin holds no own marker
- **Prototype pollution protection**: `Object.hasOwn` and `extractOwnParams`
- **Development warnings**: Warnings about frequent parameter changes

#### Lifecycle Hook Changes

- **onTransitionSuccess**:
  - Master: Mutated `persistentParams` directly
  - Current: Creates new frozen object on changes
  - Master: Didn't handle parameter removal
  - Current: Removes parameters on `undefined`

- **teardown**:
  - Master: Absent
  - Current: Full restoration — removes buildPath interceptor, restores forwardState, restores rootPath

#### Fixed Issues

- **State mutability**: Internal `persistentParams` object was mutable, could lead to unpredictable behavior
- **Missing teardown**: Couldn't correctly unsubscribe from plugin
- **Double initialization**: Could connect plugin multiple times without error
- **Missing validation**: Any values were accepted without checking
- **navigate not overridden**: Parameters were added only at the buildPath/state-building level, not in navigate

#### Performance Improvements

- **Batch updates**: `persistentParams` updates happen in single operation
- **Conditional freeze**: New object created only when changes exist

### 3. Dependency Changes

| Dependency          | Was                    | Now           |
| ------------------- | ---------------------- | ------------- |
| `@real-router/core` | `PluginFactory` import | `workspace:^` |
| `type-guards`       | Not used               | `workspace:*` |

### 4. Migration Guide

#### Checklist

- [ ] Change import from default to named export
- [ ] Check configuration for validity (only primitives)
- [ ] Ensure plugin isn't initialized twice
- [ ] Replace null values with undefined or primitives
- [ ] Check that code doesn't depend on persistentParams mutability

#### Step-by-Step Migration

1. **Update import**:

   ```typescript
   // Before
   import persistentParamsPluginFactory from "@real-router/persistent-params-plugin";

   // After
   import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";
   ```

2. **Check configuration**: Ensure all values are primitives (string, number, boolean)

3. **Handle double initialization**: If code repeatedly calls `usePlugin`, save unsubscribe function and call before reinitialization

4. **Testing**: Check operation with new version, especially edge cases with parameter removal

### 5. Summary

| Category         | Status                                          |
| ---------------- | ----------------------------------------------- |
| Breaking Changes | CRITICAL (export changed)                       |
| New features     | ✅ teardown, navigate override, validation      |
| Removed features | ➖ (none)                                       |
| Hook changes     | ✅ onTransitionSuccess improved, teardown added |
| Optimizations    | ✅ immutability, batch updates                  |

> **Maximum severity**: CRITICAL — Export method changed, all imports will break
