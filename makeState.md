# router.makeState

> Method for plugin authors

## 1. Plugin Use Case

**Primary scenario**: Creating State objects with full control over metadata, especially the `meta.id`.

### Why This Method Exists for Plugins

When a browser handles a `popstate` event, `history.state` contains the full State data including `meta.id`. The plugin needs to reconstruct the exact State — including the original ID — to maintain consistent history tracking.

**Why `buildState()` doesn't work**: It generates a new ID on each call. When restoring from history, we need the exact same ID that was stored.

### Real Usage: browser-plugin

```typescript
// packages/browser-plugin/src/utils.ts:113-125
function createStateFromEvent(evt, router, browser, options, source) {
  const isNewState = !isState(evt.state);

  if (isNewState) {
    return router.matchPath(browser.getLocation(options), source);
  }

  // Reconstruct State with exact meta.id from history
  return router.makeState(
    evt.state.name,
    evt.state.params,
    evt.state.path,
    {
      ...evt.state.meta,
      params: evt.state.meta?.params ?? {},
      options: evt.state.meta?.options ?? {},
      redirected: !!evt.state.meta?.redirected,
      source,
    },
    evt.state.meta?.id, // <-- forceId: preserve original ID
  );
}
```

```typescript
// packages/browser-plugin/src/plugin.ts:253-276
router.replaceHistoryState = (name, params = {}) => {
  const state = router.buildState(name, params);

  if (!state) {
    throw new Error(`Route "${name}" is not found`);
  }

  // Create State with segment metadata for history
  const builtState = router.makeState(
    state.name,
    state.params,
    router.buildPath(state.name, state.params),
    {
      params: state.meta, // segment metadata from buildState
      options: {},
      redirected: false,
    },
    1, // forceId: use constant ID for replace operations
  );

  updateBrowserState(builtState, url, true, browser, options);
};
```

### When to Use

| Scenario | Use makeState? |
| --- | --- |
| Reconstructing State from history.state | Yes — need exact `meta.id` |
| Creating State for history replacement | Yes — need controlled `meta.id` |
| Building State for navigation | No — use `navigate()` |
| Checking route existence | No — use `buildState()` |

## 2. Signature

```typescript
router.makeState<P extends Params = Params, MP extends Params = Params>(
  name: string,
  params?: P,
  path?: string,
  meta?: StateMetaInput<MP>,
  forceId?: number
): State<P, MP>
```

### Parameters

| Parameter | Type | Purpose |
| --- | --- | --- |
| `name` | `string` | Route name |
| `params` | `P` (optional) | Route parameters (merged with `defaultParams`) |
| `path` | `string` (optional) | URL path (auto-generated via `buildPath` if omitted) |
| `meta` | `StateMetaInput<MP>` (optional) | State metadata (without `id` — added automatically) |
| `forceId` | `number` (optional) | Force specific ID instead of auto-increment |

### Meta Structure

```typescript
interface StateMetaInput<P extends Params = Params> {
  params: P; // Parameter source info (which segment each param came from)
  options: NavigationOptions; // Navigation options (reload, replace, etc.)
  redirected: boolean; // Was this State created via forwardTo redirect
  source?: string; // Navigation source identifier
}
```

### Return Value

- **Type**: `State<P, MP>` — always returns a frozen State object
- **Important**: State is deeply frozen via `Object.freeze()`

## 3. Key Behaviors

### Parameter Merging

Passed params are merged with route's `defaultParams`:

```typescript
// If defaultParams["admin"] = { lang: "en" }
router.makeState("admin", { id: 123 }, "/admin");
// state.params = { lang: "en", id: 123 }
```

### Path Auto-Generation

If `path` is omitted, it's generated via `buildPath`:

```typescript
router.makeState("users.view", { id: "123" });
// path automatically = "/users/123"
```

### ID Assignment

```typescript
// Auto-increment (when meta provided but no forceId)
router.makeState("home", {}, "/", { params: {}, options: {}, redirected: false });
// state.meta.id = 1 (increments each call)

// Forced ID (for restoration)
router.makeState("home", {}, "/", { params: {}, options: {}, redirected: false }, 999);
// state.meta.id = 999

// No meta = no ID
router.makeState("home", {}, "/");
// state.meta = undefined
```

## 4. Plugin Implementation Example

```typescript
// Plugin that syncs with external state store
export function stateStorePlugin(router: Router): Plugin {
  let lastStoredState: HistoryEntry | null = null;

  return {
    onTransitionSuccess(toState) {
      // Store state with ID for later restoration
      lastStoredState = {
        name: toState.name,
        params: toState.params,
        path: toState.path,
        meta: toState.meta,
      };
      externalStore.save(lastStoredState);
    },

    onStart() {
      const stored = externalStore.load();
      if (stored) {
        // Reconstruct exact State with original ID
        const state = router.makeState(
          stored.name,
          stored.params,
          stored.path,
          stored.meta,
          stored.meta?.id, // Preserve original ID
        );

        router.navigateToState(state, undefined, { replace: true }, () => {}, true);
      }
    },
  };
}
```

## 5. Validation and Errors

| Condition | Error |
| --- | --- |
| `name` not string | `TypeError: [router.makeState] Invalid name: {type}. Expected string.` |
| `params` not plain object | `TypeError: [router.makeState] Invalid params: {type}. Expected plain object.` |
| `path` not string | `TypeError: [router.makeState] Invalid path: {type}. Expected string.` |
| `forceId` not number | `TypeError: [router.makeState] Invalid forceId: {type}. Expected number.` |

## 6. Related Methods

| Method | When to Use |
| --- | --- |
| `navigate()` | Full navigation (builds State internally) |
| `getState()` | Get current router state |
| `buildPath()` | Generate path from name and params |

## 7. Comparison: makeState vs buildState

| Aspect | `makeState` | `buildState` |
| --- | --- | --- |
| Returns | Always `State` | `RouteTreeState \| undefined` |
| Route existence check | No | Yes |
| Meta structure | Your `StateMetaInput` | Segment parameter metadata |
| ID control | `forceId` parameter | Always auto-generated |
| Forwarding | Not resolved | Resolved |

**Rule of thumb:**

- Use `buildState()` first to validate route and get segment metadata
- Use `makeState()` to create final State with your metadata

---

## Migration from router5

### Changes

| Aspect | router5 | Real Router |
| --- | --- | --- |
| State mutability | Mutable | Frozen |
| Path parameter | Required | Optional (auto-generated) |
| `forceId` | Existed | Unchanged |
| Typing | JavaScript | TypeScript generics |

### No Breaking Changes

Method maintains backward compatibility. New features:

- Path auto-generation when omitted
- Frozen State (immutable)
- TypeScript generics for type safety
