# router.buildState

> Method for plugin authors

## 1. Plugin Use Case

**Primary scenario**: Validating route existence and obtaining segment metadata before creating a full State.

### Why This Method Exists for Plugins

When a plugin needs to create a State for a route, it needs to:

1. Verify the route exists
2. Get segment metadata (which parameters come from URL vs query string)
3. Create a State with proper metadata

**Why `makeState()` alone doesn't work**: It doesn't validate route existence — it creates a State regardless. Using `buildState` first ensures the route is valid before creating the final State.

### Real Usage: browser-plugin

```typescript
// packages/browser-plugin/src/plugin.ts:253-276
router.replaceHistoryState = (name, params = {}) => {
  // Step 1: Validate route exists and get segment metadata
  const state = router.buildState(name, params);

  if (!state) {
    throw new Error(`Route "${name}" is not found`);
  }

  // Step 2: Create full State with segment metadata
  const builtState = router.makeState(
    state.name,        // Possibly forwarded name
    state.params,      // Merged with defaultParams
    router.buildPath(state.name, state.params),
    {
      params: state.meta,  // <-- Segment metadata from buildState
      options: {},
      redirected: false,
    },
    1,
  );

  updateBrowserState(builtState, url, true, browser, options);
};
```

### When to Use

| Scenario | Use buildState? |
| --- | --- |
| Validating route before State creation | Yes |
| Getting segment parameter metadata | Yes |
| Checking if navigation target exists | Yes |
| Creating State from history.state | No — use `makeState()` |
| Matching URL to route | No — use `matchPath()` |

## 2. Signature

```typescript
router.buildState<P extends Params = Params>(
  routeName: string,
  routeParams: P
): RouteTreeState<P> | undefined
```

### Parameters

| Parameter | Type | Purpose |
| --- | --- | --- |
| `routeName` | `string` | Route name (forwarding is resolved) |
| `routeParams` | `P` | Route parameters |

### Return Value

**Route exists**: `RouteTreeState<P>`

```typescript
{
  name: string;         // Final route name (after forwarding)
  params: P;            // Merged parameters (defaultParams + routeParams)
  meta: RouteTreeStateMeta;  // Segment parameter metadata
}
```

**Route doesn't exist**: `undefined`

### Segment Metadata Structure

```typescript
// For route "users.profile" with path "/users/:userId/profile?tab"
meta = {
  "users": {
    userId: "url",      // Parameter from URL path segment
  },
  "users.profile": {
    tab: "query",       // Parameter from query string
  }
}
```

This metadata tells plugins which parameters are URL-based vs query-based for each route segment.

## 3. Key Behaviors

### Forwarding Resolution

If route has `forwardTo`, returns the target route:

```typescript
router.updateRoute("old-users", { forwardTo: "users" });
const state = router.buildState("old-users", { id: "1" });
// state.name === "users" (forwarded)
```

### Parameter Merging

Parameters are merged with both source and target route's `defaultParams`:

```typescript
// defaultParams: { "old-users": { legacy: true }, "users": { page: 1 } }
const state = router.buildState("old-users", { filter: "active" });
// state.params = { legacy: true, page: 1, filter: "active" }
```

### Non-Existent Route

Returns `undefined` instead of throwing:

```typescript
const state = router.buildState("unknown.route", {});
// state === undefined
```

## 4. Plugin Implementation Example

```typescript
// Plugin that pre-validates navigation targets
export function navigationValidatorPlugin(router: Router): Plugin {
  // Override navigate to validate before transition
  const originalNavigate = router.navigate.bind(router);

  router.navigate = (name, params = {}, opts = {}, done) => {
    // Pre-validate route exists
    const state = router.buildState(name, params);

    if (!state) {
      console.error(`Navigation to "${name}" failed: route not found`);

      if (done) {
        done({ code: "ROUTE_NOT_FOUND", segment: name } as RouterError);
      }

      return router;
    }

    // Log segment metadata for debugging
    console.debug("Navigation metadata:", state.meta);

    return originalNavigate(state.name, state.params, opts, done);
  };

  return {
    teardown() {
      router.navigate = originalNavigate;
    },
  };
}
```

## 5. Validation and Errors

| Condition | Error |
| --- | --- |
| `routeName` not string | `TypeError: [router.buildState] Invalid routeName: {type}. Expected string.` |
| `routeParams` not plain object | `TypeError: [router.buildState] Invalid routeParams: {type}. Expected plain object.` |
| Route doesn't exist | Returns `undefined` (no error) |

## 6. Related Methods

| Method | When to Use |
| --- | --- |
| `navigate()` | Full navigation (uses buildState internally) |
| `hasRoute()` | Simple existence check (no state building) |
| `buildPath()` | Build URL path from route name |

## 7. Comparison: State Building Methods

| Aspect | `buildState` | `makeState` | `forwardState` |
| --- | --- | --- | --- |
| Route existence check | Yes | No | No |
| Forwarding resolution | Yes | No | Yes |
| Segment metadata | Yes | No | No |
| Custom meta.id | No | Yes (`forceId`) | No |
| Returns | `RouteTreeState \| undefined` | `State` | `SimpleState` |

**Typical plugin workflow:**

```typescript
// 1. Validate and get metadata
const treeState = router.buildState(name, params);
if (!treeState) throw new Error("Route not found");

// 2. Create full State with custom meta
const state = router.makeState(
  treeState.name,
  treeState.params,
  router.buildPath(treeState.name, treeState.params),
  {
    params: treeState.meta, // Segment metadata
    options: {},
    redirected: false,
  },
  forceId,
);
```

---

## Migration from router5

### Breaking Changes

| Change | Was | Now |
| --- | --- | --- |
| Return on not found | `null` | `undefined` |
| Return type | `State` | `RouteTreeState` |

### Migration Example

```typescript
// Before
const state = router.buildState("route", {});
if (state === null) handleNotFound();

// After
const state = router.buildState("route", {});
if (!state) handleNotFound();
```
