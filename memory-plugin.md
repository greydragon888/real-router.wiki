# @real-router/memory-plugin

## 1. Overview

- **Name**: Memory Plugin
- **Package**: `@real-router/memory-plugin`
- **Purpose**: In-memory history stack providing browser-like back/forward/go navigation without any dependency on the browser History API (`window.history`).
- **Typical scenarios**:
  - React Native and other non-browser environments
  - Testing and benchmarks with deterministic navigation
  - SSR navigation simulation (multi-step user flows on server)
  - Environments where `window.history` is unavailable or its overhead is undesirable

Unlike [`@real-router/browser-plugin`](./browser-plugin) which synchronizes router state with the browser URL via `pushState`/`replaceState`, this plugin maintains a pure JavaScript array of history entries with a current index pointer. No DOM or browser globals are required.

## 2. Installation and Setup

```bash
npm install @real-router/memory-plugin
# or
pnpm add @real-router/memory-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { memoryPluginFactory } from "@real-router/memory-plugin";

const router = createRouter(routes);
router.usePlugin(memoryPluginFactory());

await router.start("/");
```

**Peer dependency:** `@real-router/core`

## 3. Configuration Options

```typescript
import { memoryPluginFactory } from "@real-router/memory-plugin";

router.usePlugin(
  memoryPluginFactory({
    maxHistoryLength: 50,
  }),
);
```

| Option             | Type     | Default | Description                                                                       |
| ------------------ | -------- | ------- | --------------------------------------------------------------------------------- |
| `maxHistoryLength` | `number` | `1000`  | Maximum number of history entries. `0` = unlimited. Non-integer, non-finite (`NaN`, `±Infinity`), and negative values throw `TypeError`. |

When the history exceeds `maxHistoryLength`, the oldest entries are trimmed from the beginning and the current index is adjusted accordingly.

### Options Validation

The factory validates `maxHistoryLength` at call time:

- Must be a number (or `undefined`)
- Must be a **non-negative integer** (rejects `NaN`, `±Infinity`, fractional, negative)
- Throws `TypeError` with descriptive message on violation

Options are frozen after validation — changes after calling `memoryPluginFactory()` have no effect.

## 4. Lifecycle Hooks

The plugin implements the following hooks:

| Hook                      | Implemented | Description                                                         |
| ------------------------- | ----------- | ------------------------------------------------------------------- |
| `onStart`                 | ---          | Not used                                                            |
| `onStop`                  | Yes          | Clears history entries and resets index                             |
| `onTransitionStart`       | ---          | Not used                                                            |
| `onTransitionLeaveApprove`| ---          | Not used                                                            |
| `onTransitionSuccess`     | Yes          | Records new entry (push or replace) into history stack              |
| `onTransitionError`       | ---          | Not used                                                            |
| `onTransitionCancel`      | ---          | Not used                                                            |
| `teardown`                | Yes          | Removes router extensions (`back`, `forward`, etc.) and clears history |

### Hook Implementation Details

#### onTransitionSuccess

Called after every successful navigation. Behavior depends on the `navigatingFromHistory` flag and the `replace` navigation option:

1. **If replaying history** (`back()`/`forward()`/`go()` in progress): Skip recording — the navigation was triggered by the plugin itself.
2. **If `replace: true`** and history is non-empty: Overwrite the current entry.
3. **Otherwise**: Discard any forward history (entries after current index), push new entry, trim oldest entries if over `maxHistoryLength`.

#### onStop

Clears all history entries and resets the index to `-1`. Router extensions (`back`, `forward`, etc.) remain callable but become no-ops — `canGoBack()` and `canGoForward()` return `false`.

#### teardown

Removes all five router extensions from the router instance, releases the `"memory"` context namespace claim, then clears history. Called when the plugin is unsubscribed via `usePlugin()` return value.

**Idempotent**: guarded by an internal `#disposed` flag. Double-dispose scenarios (e.g., `router.dispose()` after a user-level `unsubscribe()`, or vice versa) are safe — the namespace claim is released at most once.

## 5. Router Extensions

The plugin extends the router instance with five methods via [`extendRouter()`](./plugin-architecture):

| Method           | Returns   | Description                                                                   |
| ---------------- | --------- | ----------------------------------------------------------------------------- |
| `back()`         | `void`    | Navigate to the previous history entry (`go(-1)`)                             |
| `forward()`      | `void`    | Navigate to the next history entry (`go(1)`)                                  |
| `go(delta)`      | `void`    | Navigate by `delta` steps (negative = back, positive = forward, `0` = no-op) |
| `canGoBack()`    | `boolean` | `true` if there is at least one previous entry (index > 0)                    |
| `canGoForward()` | `boolean` | `true` if there is at least one next entry (index < length - 1)              |

### Fire-and-Forget Navigation

All navigation methods return `void`, not `Promise`. They call `router.navigate()` internally, but the promise is discarded. To detect completion, subscribe to state changes before calling:

```typescript
router.subscribe(({ route }) => {
  console.log("Navigated to", route.name);
});

router.back();
```

A `navigate()` fired in the **same tick** as `back()`/`forward()`/`go()` — the cancel-and-redirect pattern, e.g. `router.back(); router.navigate("login")` — is recorded as a normal forward push, not swallowed as a history replay. The history-restore commit and its bookkeeping are observed synchronously, so the immediate `navigate()` truncates the forward leg and lands at the correct index ([#807](https://github.com/greydragon888/real-router/issues/807)).

### Guard Interaction

Guards (`canActivate`, `canDeactivate`) can block `back()`/`forward()`/`go()` navigation. The plugin uses **optimistic index updates**:

1. `#go(delta)` moves `#index` **synchronously** to the target before firing `router.navigate()`.
2. While the navigation is in flight, `canGoBack()`/`canGoForward()` reflect the **intended target** (not the current router state).
3. If a guard rejects, the `.catch()` handler reverts `#index` to its previous value.
4. A `#goGeneration` counter protects against superseded reverts: if a second `#go()` runs before the first settles, the first `.catch()` finds a mismatch and skips the revert — the second call's optimistic target wins.

The end result: from the caller's perspective, a blocked navigation leaves the index unchanged and the next `back()`/`forward()` call retries the same target entry.

```typescript
// Route "admin" has a guard that rejects unauthorized users
router.back(); // tries to go to "admin" — #index moves optimistically, guard blocks, revert
// After revert: canGoBack() still true
// After user logs in:
router.back(); // retries "admin" — succeeds this time
```

### Invalid `go()` deltas

`go(NaN)`, `go(±Infinity)`, and `go(0.5)` (any non-integer) are silently ignored — same semantics as `go(0)`. No `router.navigate()` call is made, no index change, no throw.

### Short-circuit: `back()`/`forward()` to entry with same path

If `back()` or `forward()` would land on a history entry whose `path` equals the current router state path (e.g. history `[home, home]` after a `replace`), the plugin updates `#index` synchronously and skips `router.navigate()`. `canGoBack()`/`canGoForward()` reflect the new index immediately.

`state.context.memory` is rewritten in place during the short-circuit: `direction` is set to `"back"` or `"forward"` and `historyIndex` to the new index, so a **synchronous** `router.getState().context.memory` read right after `back()`/`forward()` reflects the move (fixed in [#508](https://github.com/greydragon888/real-router/issues/508)). The state object reference is preserved (no full transition).

A short-circuit emits **no transition event**, however: it returns before `navigateToState`, so `router.subscribe` listeners and framework adapters (which re-render on `TRANSITION_SUCCESS`) are **not** notified. A same-path `back()`/`forward()` is a metadata-only move — the visible route does not change — so event-based consumers read the updated `context.memory` only on the next emitted transition ([#808](https://github.com/greydragon888/real-router/issues/808)).

## 6. History Management

### Push vs Replace

```typescript
// Push — adds new entry, discards forward history
await router.navigate("users", { id: "1" });
// History: [home, users/1], index = 1

// Replace — overwrites current entry
await router.navigate("users", { id: "2" }, undefined, { replace: true });
// History: [home, users/2], index = 1 (length unchanged)
```

### Navigate After Back (Forward History Truncation)

When you navigate to a new route after going back, all forward entries are discarded:

```typescript
// History: [home, users, settings], index = 2
router.back();
// History: [home, users, settings], index = 1

await router.navigate("dashboard");
// History: [home, users, dashboard], index = 2
// "settings" truncated — no longer reachable via forward()
```

### Overflow Trimming

When `maxHistoryLength > 0` and the history exceeds the limit, oldest entries are removed from the beginning:

```typescript
// maxHistoryLength = 3
// Navigate: home → A → B → C
// History: [A, B, C], index = 2
// "home" was trimmed (oldest entry removed)
```

## 7. Usage Examples

### React Native

```typescript
import { createRouter } from "@real-router/core";
import { memoryPluginFactory } from "@real-router/memory-plugin";

const router = createRouter(routes);
router.usePlugin(memoryPluginFactory());

await router.start("/");

// Use back/forward in gesture handlers
const onSwipeRight = () => {
  if (router.canGoBack()) {
    router.back();
  }
};
```

### Testing

```typescript
import { createRouter } from "@real-router/core";
import { memoryPluginFactory } from "@real-router/memory-plugin";

const router = createRouter(routes);
router.usePlugin(memoryPluginFactory());
await router.start("/");

await router.navigate("dashboard");
await router.navigate("settings");

expect(router.canGoBack()).toBe(true);
expect(router.canGoForward()).toBe(false);

// Simulate back button
router.back();
// ... wait for state change ...
expect(router.getState()?.name).toBe("dashboard");
```

### Benchmarks (vs browser-plugin)

The memory plugin avoids JSDOM `window.history` overhead, making it ideal for performance benchmarks that need to isolate router + framework rendering time from browser API costs.

```typescript
// No JSDOM globals needed
const router = createRouter(routes);
router.usePlugin(memoryPluginFactory());
await router.start("/items/0");

// Run navigation benchmark loop
for (let i = 0; i < 10_000; i++) {
  await router.navigate("users", { id: String(i) });
}
```

## 7a. State Context: `state.context.memory`

The memory plugin writes navigation direction and history position to `state.context.memory` on every successful transition.

### MemoryContext Type

```typescript
type MemoryDirection = "back" | "forward" | "navigate";

interface MemoryContext {
  direction: MemoryDirection;
  historyIndex: number;
}
```

| Field          | Type              | Description                                                           |
| -------------- | ----------------- | --------------------------------------------------------------------- |
| `direction`    | `MemoryDirection` | `"back"` / `"forward"` for history traversal, `"navigate"` for new navigations |
| `historyIndex` | `number`          | Current position in the history stack after the transition            |

### Module Augmentation

```typescript
declare module "@real-router/core/types" {
  interface StateContext {
    memory?: MemoryContext;
  }
}
```

Import the plugin package to activate type inference:

```typescript
import "@real-router/memory-plugin";
```

### Usage

```typescript
router.subscribe((state) => {
  const mem = state.context.memory;
  if (mem) {
    console.log(`Direction: ${mem.direction}, index: ${mem.historyIndex}`);
  }
});
```

```typescript
// React Native — animate based on direction
import { useRoute } from "@real-router/react";
import "@real-router/memory-plugin";

function ScreenTransition({ children }) {
  const { route } = useRoute();
  const direction = route?.context.memory?.direction;

  return (
    <Animated.View style={direction === "back" ? slideRight : slideLeft}>
      {children}
    </Animated.View>
  );
}
```

## 8. Comparison with Other Plugins

| Feature | memory-plugin | browser-plugin | hash-plugin |
| --- | --- | --- | --- |
| History storage | JavaScript array | `window.history` | `window.history` |
| URL sync | None | `pushState`/`replaceState` | `location.hash` |
| `back()`/`forward()` | Plugin methods | Browser buttons | Browser buttons |
| Popstate handling | None | Yes | Yes |
| SSR-safe | Yes | Yes (SSR fallback) | Yes (SSR fallback) |
| Browser required | No | Yes (or JSDOM) | Yes (or JSDOM) |
| `buildUrl()` | Not available | Yes | Yes |
| `matchUrl()` | Not available | Yes | Yes |
| `start(path?)` optional | No (path required) | Yes (injects location) | Yes (injects hash) |

**Key difference:** `memory-plugin` does not synchronize with browser URL. The address bar won't update, browser back/forward buttons won't work, and `buildUrl()`/`matchUrl()` are not available. Use `browser-plugin` or `hash-plugin` for web applications where URL visibility matters.

## 9. Interaction with Other Plugins

### With browser-plugin / hash-plugin

**Do not use together.** Both `browser-plugin` and `memory-plugin` manage navigation history. Using both would cause duplicate history entries and conflicting state.

### With lifecycle-plugin, logger-plugin, persistent-params-plugin

Fully compatible. These plugins operate on the transition lifecycle or params — they don't touch history management.

### With search-schema-plugin

Fully compatible. Schema validation runs in the `forwardState` interceptor, which fires regardless of which history plugin is used.

### With validation-plugin

Fully compatible. Validation runs on router API calls, independent of history management.

## 10. Module Augmentation

`@real-router/memory-plugin` augments the `Router` interface from `@real-router/core` to add five methods:

```typescript
declare module "@real-router/core" {
  interface Router {
    back: () => void;
    forward: () => void;
    go: (delta: number) => void;
    canGoBack: () => boolean;
    canGoForward: () => boolean;
  }
}
```

Import the plugin package to activate type inference:

```typescript
import "@real-router/memory-plugin";

router.back(); // TypeScript knows about this method
router.canGoBack(); // boolean return type inferred
```

## 11. Teardown

`router.usePlugin()` returns an `Unsubscribe` function. Calling it triggers `teardown`, which removes all five router extensions and clears history:

```typescript
const unsubscribe = router.usePlugin(memoryPluginFactory());

// Later:
unsubscribe();
// back, forward, go, canGoBack, canGoForward removed from router
```

After teardown, `back`, `forward`, `go`, `canGoBack`, and `canGoForward` are removed from the router instance. Invoking them has no defined plugin behavior — it reaches a runtime error in the JS engine (`router.back is not a function`), not a guarantee from the plugin.

## 12. Related Pages

- [Plugin Architecture](./plugin-architecture) — How plugins integrate with the router, `extendRouter` API
- [browser-plugin](./browser-plugin) — Browser History API integration (alternative for web apps)
- [hash-plugin](./hash-plugin) — Hash-based routing (alternative for legacy web apps)
- [navigate](./navigate) — Router navigation API
