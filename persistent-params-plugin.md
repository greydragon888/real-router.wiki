# Persistent Params Plugin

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

| Hook                  | Implemented | Description                                  |
| --------------------- | ----------- | -------------------------------------------- |
| `onStart`             | ❌          |                                              |
| `onStop`              | ❌          |                                              |
| `onTransitionStart`   | ❌          |                                              |
| `onTransitionSuccess` | ✅          | Updates persistent parameters from new state |
| `onTransitionError`   | ❌          |                                              |
| `onTransitionCancel`  | ❌          |                                              |
| `teardown`            | ✅          | Restores original router methods             |

### Hook Implementation Details

#### onTransitionSuccess

On successful navigation:

1. Iterates through all tracked parameters
2. If parameter is present in `toState.params` — updates internal state
3. If parameter is `undefined` or absent — removes from persistent storage
4. Creates new frozen object only when changes exist
5. In development mode outputs warning on frequent changes (< 1 sec)

#### teardown

On plugin detachment:

1. Restores original methods: `buildPath`, `buildState`, `navigate`
2. Restores original `rootPath`
3. Clears change tracking (in development mode)
4. Removes initialization marker `PLUGIN_MARKER`

## 5. Router Interaction

### Overridden Router Methods

| Method       | What Override Does                                            |
| ------------ | ------------------------------------------------------------- |
| `buildPath`  | Adds persistent parameters to created path                    |
| `buildState` | Adds persistent parameters to created state                   |
| `navigate`   | Merges persistent parameters with passed ones (all overloads) |

### Used Router Methods

| Method              | Purpose                                     |
| ------------------- | ------------------------------------------- |
| `getRootPath()`     | Getting current root path                   |
| `setRootPath(path)` | Setting new root path with query parameters |

### rootPath Modification

The plugin automatically adds persistent parameter names to `rootPath`:

```typescript
// Before: rootPath = ""
// After: rootPath = "?lang&theme" (for ['lang', 'theme'])
```

## 6. Side Effects

- **Browser APIs**: No direct usage
- **Console**: Logging via native `console` (errors and warnings)
- **Network**: None
- **DOM**: None

### Router Modification

- Overrides three methods: `buildPath`, `buildState`, `navigate`
- Modifies router's `rootPath`
- Adds Symbol marker for double initialization protection

## 7. Integration with Other Plugins

| Plugin                          | Interaction                                              |
| ------------------------------- | -------------------------------------------------------- |
| `@real-router/browser-plugin`   | Compatible — parameters automatically appear in URL      |
| `@real-router/logger-plugin`    | Compatible — logs transitions with persistent parameters |

**Important**: Plugin must be connected before `@real-router/browser-plugin` for parameters to correctly appear in initial URL.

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
- **Full teardown**: All router changes are reversible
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

router.start();

// URL: /?lang=en
router.navigate("users");
// URL: /users?lang=en (lang automatically added)

router.navigate("home", { lang: "ru" });
// URL: /?lang=ru (lang updated)

router.navigate("users");
// URL: /users?lang=ru (new value preserved)
```

### Removing Persistent Parameter

```typescript
router.usePlugin(persistentParamsPluginFactory(["mode", "debug"]));

router.navigate("home", { mode: "dev", debug: true });
// URL: /?mode=dev&debug=true

router.navigate("users", { debug: undefined });
// URL: /users?mode=dev (debug removed from persistent parameters)

router.navigate("home");
// URL: /?mode=dev (debug no longer added)
```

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
// rootPath, buildPath, buildState, navigate — original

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

### Version Comparison

|                       | router5-plugin-persistent-params         | @real-router/persistent-params-plugin                        |
| --------------------- | ---------------------------------------- | ------------------------------------------------------------ |
| **Factory signature** | `persistentParamsPluginFactory(params = {})` | `persistentParamsPluginFactory(params: PersistentParamsConfig = {})` |
| **Export**            | `export default`                         | `export { persistentParamsPluginFactory }`                   |
| **Structure**         | Single file `index.ts` (~55 lines)       | Modular: plugin.ts, types.ts, utils.ts, constants.ts         |

### Breaking Changes

| Severity | What Changed          | Was                    | Now                    | Impact                                 |
| -------- | --------------------- | ---------------------- | ---------------------- | -------------------------------------- |
| CRITICAL | Export                | `export default`       | Named export           | All imports will break                 |
| HIGH     | Parameter validation  | No validation          | Strict validation      | Invalid configs will throw `TypeError` |
| MEDIUM   | Double initialization | Allowed (bug)          | Forbidden (Error)      | Code with repeated init will break     |
| MEDIUM   | null values           | Silently ignored       | TypeError              | Code with null parameters will break   |
| LOW      | navigate override     | Not overridden         | Overridden             | Compatible, but changes behavior       |

### Migration Examples

```typescript
// ❌ Old (router5)
import persistentParamsPluginFactory from "router5-plugin-persistent-params";

// ✅ New (Real Router)
import { persistentParamsPluginFactory } from "@real-router/persistent-params-plugin";
```

```typescript
// ❌ Old (invalid parameters)
router.usePlugin(persistentParamsPluginFactory(null));
router.usePlugin(persistentParamsPluginFactory({ key: null }));

// ✅ New
router.usePlugin(persistentParamsPluginFactory({}));
router.usePlugin(persistentParamsPluginFactory({ key: "value" }));
```

```typescript
// ❌ Old (double initialization)
router.usePlugin(persistentParamsPluginFactory(["a"]));
router.usePlugin(persistentParamsPluginFactory(["b"])); // Was allowed

// ✅ New
const unsub = router.usePlugin(persistentParamsPluginFactory(["a"]));
unsub(); // Must unsubscribe first
router.usePlugin(persistentParamsPluginFactory(["b"]));
```

### Migration Checklist

- [ ] Change import from default to named export
- [ ] Check configuration for validity (only primitives)
- [ ] Ensure plugin isn't initialized twice
- [ ] Replace null values with undefined or primitives
- [ ] Check that code doesn't depend on persistentParams mutability
