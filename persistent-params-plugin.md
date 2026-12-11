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

// Option 2: object with default values — in place of option 1, since a
// router takes the plugin once:
// router.usePlugin(persistentParamsPluginFactory({ lang: "en", theme: "light" }));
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

### Stored Values

The plugin stores what a URL query carries for a tracked parameter:

- `string`
- `number` (except `NaN` and `±Infinity`)
- `boolean`
- `null` — a bare key: under the default formats `?debug` keeps printing `?debug`
- an array of the above — a repeated key: `?tag=a&tag=b` keeps printing both

No value is refused at navigation time. A value no URL query carries — a `Date`, an object, a function, a `bigint`, `NaN`, `±Infinity`, or an array holding `NaN` or `±Infinity` — commits exactly as it does without the plugin, is not stored, and clears the stored value. A value the router itself refuses, such as a `Symbol` or an array holding a `Date`, fails as it fails without the plugin, and the stored value stays. A route's path slots and the app data in `params` are never read for a value. A default in the object config is still a `string`, a finite `number` or a `boolean`.

An array is stored as a frozen copy, and each navigation gets a copy of its own, unfrozen as a parsed URL's array is: code that sorts `state.search.tag` in place changes nothing stored.

> ⚠ **`null` is a value, not a removal.** `navigate("page", {}, { lang: null })` stores `null`, and every later navigation carries it — a bare `?lang` under the default `nullFormat`. Pass `undefined` to remove the parameter.

> ⚠ **A route codec or a schema that turns the parameter into a `Date` clears it.** A route whose `decodeParams` turns a tracked parameter into a `Date` commits that `Date` when the URL is entered — a reload, a shared link — and the stored value is cleared, a default included. A `search-schema-plugin` schema registered after this plugin that coerces the parameter into a `Date` does the same on every navigation. Keep a tracked parameter as the URL text in the codec and in the schema, and convert it where you read it, or decode it under another name.

## 4. Lifecycle Hooks

The plugin implements the following hooks:

| Hook | Implemented | Description |
| --------------------- | ----------- | ------------------------------------------------------- |
| `onStart` | ❌ | |
| `onStop` | ❌ | |
| `onTransitionStart` | ❌ | |
| `onTransitionSuccess` | ✅ | Updates persistent parameters from new state |
| `onTransitionError` | ❌ | |
| `onTransitionCancel` | ❌ | |
| `teardown` | ✅ | Removes the interceptor, releases context claim, restores rootPath, lets the router take the plugin again |

### Hook Implementation Details

#### onTransitionSuccess

On successful navigation:

1. Returns early on a committed **not-found** state, publishing the snapshot unchanged (see below)
2. Iterates through all tracked parameters
3. If parameter is present in `toState.search` with a value a URL query carries — stores it, an array as a frozen copy. `search` is the only channel a persisted value is read from: a path slot named like a tracked parameter (`/orgs/:org`) is the route's own value and is never stored
4. If parameter is `undefined`, absent, or holds a value no URL query carries — **clears** its stored value from the snapshot (this is the primary removal site). The parameter stays tracked, so a later commit that carries it stores it again
5. Creates new frozen object only when changes exist

Because removal is committed here — after guards pass and the transition commits — a `navigate({ key: undefined })` that is **rejected by a guard or superseded by a concurrent navigate** never reaches `onTransitionSuccess`, so the param stays persisted (the removal rolls back). The interceptor injects params, refuses no value, and drops a removed one from the current transition; it does not mutate the persisted state before the transition commits.

**A committed not-found state is not a removal request.** The router hand-builds the `UNKNOWN_ROUTE` state with **both channels empty** — the URL matched no route, so there is no route to declare which of its keys are query and which are path — while keeping the `path` that still carries the query string. Step 4 would read that emptiness as a removal nobody asked for, so the state is skipped entirely. Without the exemption, every way of reaching a 404 would clear the stored values — among them `start()` on an unmatched URL, pressing Back onto a dead link, a direct `router.navigateToNotFound()` call, and swapping the route set (`replace()`) while the active route is not in the new one.

<!-- doc-code: skip — a plugin hook, outside the plugin object -->
```typescript
onTransitionSuccess(toState) {
  // Skips a committed UNKNOWN_ROUTE state
  // Updates persistentParams from toState.search
  // Uses Object.freeze for immutability
}
```

#### teardown

On plugin detachment:

1. Takes the router out of the plugin's mark, so a later registration on it is accepted
2. Calls the unsubscribe function returned by `addInterceptor("forwardState", fn)`
3. Releases the `persistentParams` context-namespace claim
4. Restores original `rootPath` via `api.setRootPath()` (swallows the `DISPOSED` throw during `router.dispose()`)

## 5. Router Interaction

### Interception Mechanism

The plugin uses ONE `PluginApi` interception point instead of monkey patching router methods:

| Interception | What It Does |
| ------------------------------------ | -------------------------------------------------------------------- |
| `addInterceptor("forwardState", fn)` | Injects persistent params into the **query channel** (`state.search`) of every state built — and `router.buildPath()` runs the same chain, so the href a `<Link>` renders is built from them too |

### Used Plugin API Methods (`getPluginApi(router)`)

| Method | Purpose |
| ------------------------------------ | -------------------------------------------------------------------- |
| `addInterceptor("forwardState", fn)` | Intercept forwardState to inject persistent params into the query channel (returns unsubscribe) |
| `getRootPath()` | Get current root path |
| `setRootPath(path)` | Set new root path with query parameters |

### rootPath Modification

The plugin automatically adds persistent parameter names to `rootPath`:

```typescript
// Before: rootPath = ""
// After: rootPath = "?lang&theme" (for ['lang', 'theme'])
```

## 5a. State Context: `state.context.persistentParams`

The plugin writes a snapshot of the current persistent parameters to `state.context.persistentParams` on every successful transition. This gives you access to the persistent params that were active at the time of navigation -- useful for logging, debugging, or conditional rendering.

The snapshot holds the tracked parameters alone, not the route's own query: on `/item/42?lang=fr&theme=dark&view=grid` with `lang` and `theme` tracked, `state.search` carries `lang`, `theme` and `view`, and `persistentParams` carries `lang` and `theme`. The plugin writes it in `onTransitionSuccess`, so a `router.subscribe` listener reads the values the navigation just committed.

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
router.subscribe(({ route }) => {
  const persisted = route.context.persistentParams;
  if (persisted) {
    console.log("Active persistent params:", persisted);
    // e.g., { lang: "en", theme: "dark" }
  }
});
```

## 6. Side Effects

- **Browser APIs**: No direct usage
- **Console**: none of its own — an invalid configuration throws a `TypeError` from the factory
- **Network**: None
- **DOM**: None

### Router Modification

- Registers a `forwardState` interceptor via `api.addInterceptor("forwardState", fn)`
- Modifies router's `rootPath`
- Records the router in a `WeakSet` of the plugin's module — not on the router itself — so a second registration on it is refused

## 7. Integration with Other Plugins

| Plugin | Interaction |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `@real-router/browser-plugin` | Compatible — parameters automatically appear in URL |
| `@real-router/logger-plugin` | Compatible — logs transitions with persistent parameters |
| `@real-router/search-schema-plugin` | Ordering-sensitive — register **before** it so injected persistent params are validated (see below) |

**Important**: Plugin must be connected before `@real-router/browser-plugin` for parameters to correctly appear in initial URL.

### Composition with `@real-router/search-schema-plugin`

`search-schema-plugin` **validates** params in a `forwardState` interceptor; this plugin **injects** persistent params in its own `forwardState` interceptor. Core composes interceptors in **LIFO** order (last-registered = outermost), so whichever plugin is registered **last** wraps the other — and that decides whether the injected persistent params pass through the schema:

- **persistent-params first, search-schema second (recommended):** search-schema is outermost → it sees the persistent params this plugin injected.
- **search-schema first, persistent-params second:** this plugin is outermost → it injects _after_ the schema already validated → persistent params bypass schema validation.

Prefer the recommended order so persistent params are validated together with route-specific params (one consistent validation point). This is a pure ordering choice — no code change; LIFO is the documented `addInterceptor` contract. See the [search-schema-plugin page](search-schema-plugin#13-interaction-with-other-plugins) (§13) for the mirror explanation.

> **The order decides validation, everywhere.** `search-schema-plugin` validates the route's whole **query channel** in both directions, and this plugin injects on that same seam and nowhere else — so a stored value the schema rejects — a number or a boolean once its text is rejected too — reaches neither `state.search` nor the printed URL. Giving the key a route default is **not** a substitute: every route default (`defaultSearch`/`defaultParams`) merges *under* the injected value.

## 8. Behavior

### Main Scenarios

- **Basic persistence**: Parameters are preserved between transitions
- **Multiple parameters**: Any number of parameters supported
- **Array configuration**: `['lang', 'mode']` — values initially `undefined`
- **Object configuration**: `{ lang: 'en' }` — default values
- **Parameter removal**: Passing `undefined` clears the parameter's stored value; the parameter stays tracked
- **All navigate overloads**: All `navigate()` call variants supported

### Edge Cases

- **Empty configuration**: `[]` or `{}` — the plugin registers no interceptor and leaves `rootPath` alone; a second registration is still refused
- **Invalid configuration**: `TypeError` thrown with error description
- **Double initialization**: a registration on a router that already carries the plugin — under any config, and on a [clone](./clone), which re-runs the base's factories — throws `Error: [@real-router/persistent-params-plugin] is already registered on this router — a clone already carries the plugins of its base router`; after an unsubscribe the router takes it again
- **The prototype chain, both directions** (the WRITE half ships with
  `@real-router/core` 0.100.0): reads go through
  `Object.hasOwn` / `extractOwnParams`, so an inherited key on your bag is never
  adopted; writes go through `putField` (`@real-router/core/utils`), so a param
  name your application also defines on `Object.prototype` cannot intercept the
  plugin's own store. The write half is the one that used to bite: measured
  before it, a getter+setter under a routed name such as `lang` made the plugin
  report success while the parameter simply disappeared from the URL, with no
  error anywhere
- **Special characters in keys**: `= & ? # % / \` and whitespace forbidden
- **`__proto__` as a param name**: refused at factory time (#1810). The router
  never publishes that key into a state channel, so a persistent param named
  it could never reach a URL — it used to be accepted and then silently do
  nothing, while `state.context.persistentParams` carried it as `undefined`.
  ⚠ Narrow on purpose: measured across all twelve own members of
  `Object.prototype`, the other eleven — `toString`, `constructor`, the
  `__define*__` / `__lookup*__` accessors and the rest — are accepted and
  print `/page?<name>=V` exactly as any other name
- **`null` and arrays**: stored — a bare key and a repeated key persist as the URL carries them; an array is stored as a frozen copy
- **A value no URL query carries** (`Date`, object, `NaN`, `Infinity`): commits as without the plugin, is not stored, and clears the stored value

### Guarantees

- **Immutability**: Internal state is always `Object.freeze()`
- **What is stored**: only what a URL query carries — strings, finite numbers, booleans, `null` and arrays of them
- **Security**: neither an inherited key on a caller's bag nor an ambient
  accessor on the destination's chain can change what the plugin stores
- **Full teardown**: Every interception (the `forwardState` interceptor, rootPath) is reversible
- **Reinitialization**: After `teardown` plugin can be connected again

## 9. Limitations and Known Issues

- **Objects are not persisted**: a value no URL query carries commits but is not stored ([Stored Values](#stored-values))
- **Plugin order**: Must be connected before browser plugin for correct operation
- **`null` does not remove**: it is a bare key and persists; `undefined` removes
- **A change re-enters no route**: the plugin declares its keys on the root ([rootPath Modification](#rootpath-modification)), and a name the root declares belongs to no segment. A navigation that changes only a persistent param — a language switch on the same page — runs no guard and does not update a parent route's `useRouteNode`; `useRoute()` sees it. A route that declares the key itself (`/users?lang`) re-enters when it changes. [`setRootPath`](setRootPath#a-root-name-belongs-to-no-segment) has the rule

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

await router.start("/");

// URL: /?lang=en
await router.navigate("users");
// URL: /users?lang=en (lang automatically added)

await router.navigate("home", {}, { lang: "ru" });
// URL: /?lang=ru (lang updated)

await router.navigate("users");
// URL: /users?lang=ru (new value preserved)
```

### Removing Persistent Parameter

```typescript
router.usePlugin(persistentParamsPluginFactory(["mode", "debug"]));

await router.navigate("home", {}, { mode: "dev", debug: true });
// URL: /?mode=dev&debug=true

await router.navigate("users", {}, { debug: undefined });
// URL: /users?mode=dev (the stored debug value is cleared)

await router.navigate("home");
// URL: /?mode=dev (debug no longer added)

await router.navigate("users", {}, { debug: false });
// URL: /users?mode=dev&debug=false (debug is still tracked, so it is stored again)
```

> **Removal only commits on a successful navigation.** If the `navigate({ key: undefined })` is rejected by a guard or superseded by a concurrent navigate, the removal rolls back and the param stays persisted. The param is still absent from the current transition's `state.search` (the channel persisted values ride) and `state.path`. A removal that commits clears the stored value and leaves the param tracked: the next navigation that passes it stores it again.
>
> **Back and Forward restore the entry as it was recorded.** Under `browser-plugin`, `hash-plugin` and `memory-plugin`, a step onto an entry recorded without the param clears the stored value, and a step onto an entry that carries it stores that value. `navigation-plugin` matches the entry's URL again on a traversal, so the stored value is added to an entry recorded without it.
>
> **To stop persisting a param for good**, unsubscribe the plugin and register it again without the param; the new registration starts from its own config.
>
> **A route whose `defaultSearch` names the param** commits that default, and the plugin stores it — on the navigation that removes the param too.
>
> **A not-found route removes nothing.** The tracked params survive a dead link, a `start()` on an unmatched URL, a `router.navigateToNotFound()` call, and a `replace()` that drops the active route, and are injected again by the next navigation that matches a route.
>
> **A path slot under the parameter's name is the route's own value** (`/docs/:lang` while `lang` is tracked): it is never persisted. When the slot has a default, `{ lang: undefined }` in the path bag resets it to that default and leaves the stored value in place. Spell a removal in the query argument: `router.navigate("docs", params, { lang: undefined })`.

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
// rootPath, forwardState, navigate — original

// Can connect new configuration
router.usePlugin(persistentParamsPluginFactory({ lang: "en" }));
```

### Error Validation Example

```typescript
// TypeError: Invalid params configuration
// @ts-expect-error — the config is a list or a record, not null
persistentParamsPluginFactory(null);
persistentParamsPluginFactory([""]); // empty string
// @ts-expect-error — a default is a string, a number or a boolean
persistentParamsPluginFactory({ key: null }); // null not allowed
// @ts-expect-error — a default is a string, a number or a boolean
persistentParamsPluginFactory({ key: [1, 2] }); // arrays not allowed
persistentParamsPluginFactory({ "key=value": "x" }); // special chars in key

// Error: [@real-router/persistent-params-plugin] is already registered on this router — a clone already carries the plugins of its base router
const unsub = router.usePlugin(persistentParamsPluginFactory(["a"]));
router.usePlugin(persistentParamsPluginFactory(["b"])); // Error!
unsub(); // the router takes the plugin again
router.usePlugin(persistentParamsPluginFactory(["b"])); // OK
```
