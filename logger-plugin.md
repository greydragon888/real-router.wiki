# Logger Plugin

## 1. Overview

- **Name**: Logger Plugin
- **Package**: `@real-router/logger-plugin`
- **Purpose**: Logging router events with performance tracking for debugging and navigation monitoring.
- **Typical scenarios**: Debugging transitions in development mode; monitoring navigation performance; analyzing route parameter changes; profiling with browser DevTools.

## 2. Installation and Setup

```bash
npm install @real-router/logger-plugin
# or
pnpm add @real-router/logger-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { loggerPluginFactory, loggerPlugin } from "@real-router/logger-plugin";

const router = createRouter(routes);

// Option 1: Using factory with configuration (recommended)
router.usePlugin(loggerPluginFactory({
  showTiming: true,
  usePerformanceMarks: true,
}));

// Option 2: Ready-made instance with defaults
router.usePlugin(loggerPlugin);
```

## 3. Configuration Options

| Option                | Type       | Default            | Description                                                       |
| --------------------- | ---------- | ------------------ | ----------------------------------------------------------------- |
| `level`               | `LogLevel` | `"all"`            | Logging level: `"all"`, `"transitions"`, `"errors"`, `"none"`     |
| `usePerformanceMarks` | `boolean`  | `false`            | Create Performance API marks/measures for DevTools                |
| `showTiming`          | `boolean`  | `true`             | Show transition execution time                                    |
| `showParamsDiff`      | `boolean`  | `true`             | Show diff of changed parameters when navigating within same route |
| `context`             | `string`   | `"logger-plugin"`  | Context prefix for log messages                                   |

### Types

```typescript
type LogLevel = "all" | "transitions" | "errors" | "none";

interface LoggerPluginConfig {
  usePerformanceMarks?: boolean;
  level?: LogLevel;
  showTiming?: boolean;
  showParamsDiff?: boolean;
  context?: string;
}
```

### Configuration Examples

```typescript
// Minimal configuration (all default values)
router.usePlugin(loggerPluginFactory());

// With custom context for multiple routers
router.usePlugin(loggerPluginFactory({
  context: "main-router",
}));

// Performance profiling enabled
router.usePlugin(loggerPluginFactory({
  usePerformanceMarks: true,
  showTiming: true,
}));

// Errors only (for production-like environments)
router.usePlugin(loggerPluginFactory({
  level: "errors",
  showTiming: false,
}));
```

## 4. Performance Tracking

### Timing Display

The plugin measures transition execution time with adaptive units:

```
Transition success (15.00ms)   // Normal transitions (≥ 0.1ms)
Transition success (27.29μs)   // Fast transitions (< 0.1ms)
```

**Timing Provider**:
- Browser: `performance.now()` (high resolution)
- Node.js 16+: `performance.now()` from `perf_hooks`
- Node.js <16: `Date.now()` with monotonic emulation (handles NTP sync, DST)

### Performance API Integration

When `usePerformanceMarks: true`, the plugin creates marks and measures visible in browser DevTools Performance tab.

#### Marks

| Mark                                   | When Created               |
| -------------------------------------- | -------------------------- |
| `router:start`                         | On router start            |
| `router:stop`                          | On router stop             |
| `router:transition-start:{from}→{to}`  | On transition start        |
| `router:transition-end:{from}→{to}`    | On successful completion   |
| `router:transition-cancel:{from}→{to}` | On transition cancellation |
| `router:transition-error:{from}→{to}`  | On transition error        |

#### Measures

| Measure                               | Start            | End               |
| ------------------------------------- | ---------------- | ----------------- |
| `router:lifetime`                     | router:start     | router:stop       |
| `router:transition:{label}`           | transition-start | transition-end    |
| `router:transition-cancelled:{label}` | transition-start | transition-cancel |
| `router:transition-failed:{label}`    | transition-start | transition-error  |

### Using Performance Marks

```typescript
import { createRouter } from "@real-router/core";
import { loggerPluginFactory } from "@real-router/logger-plugin";

const router = createRouter(routes);

router.usePlugin(loggerPluginFactory({
  usePerformanceMarks: true,
}));

router.start();
router.navigate("users");
router.stop();

// In DevTools Performance tab you'll see:
// - router:start
// - router:transition-start:home→users
// - router:transition-end:home→users
// - router:transition:home→users (measure)
// - router:stop
// - router:lifetime (measure)
```

## 5. Params Diff

When navigating within the same route with different parameters, the plugin shows what changed:

```typescript
router.navigate("users.view", { id: "123" });
router.navigate("users.view", { id: "456", tab: "settings" });

// Console output:
// [logger-plugin]   Changed: { id: "123" → "456" }
// [logger-plugin]   Added: { tab: "settings" }
```

### Diff Format

```
Changed: { id: "123" → "456" }
Added: { newParam: "value" }
Removed: { oldParam: "value" }
```

## 6. Lifecycle Hooks

The plugin implements **all** lifecycle hooks:

| Hook                  | Implemented | Description                                                   |
| --------------------- | ----------- | ------------------------------------------------------------- |
| `onStart`             | ✅          | Logs "Router started", creates performance mark               |
| `onStop`              | ✅          | Logs "Router stopped", creates measure router:lifetime        |
| `onTransitionStart`   | ✅          | Opens console.group, logs transition start, shows params diff |
| `onTransitionSuccess` | ✅          | Logs success with timing, closes group                        |
| `onTransitionError`   | ✅          | Logs error with code and timing, closes group                 |
| `onTransitionCancel`  | ✅          | Logs cancellation with timing, closes group                   |
| `teardown`            | ✅          | Closes open groups, resets timing                             |

### Hook Details

#### onStart
- Creates performance mark `router:start`
- Logs "Router started"

#### onStop
- Closes open console groups
- Creates performance mark `router:stop`
- Creates measure `router:lifetime` between start and stop
- Logs "Router stopped"

#### onTransitionStart
- Opens console.group "Router transition"
- Records start time for timing
- Creates mark `router:transition-start:{from}→{to}`
- Logs "Transition: {from} → {to}" with from/to objects
- Calls logParamsDiff if route hasn't changed

#### onTransitionSuccess
- Creates mark `router:transition-end:{label}`
- Creates measure `router:transition:{label}`
- Logs "Transition success (X.XXms)"
- Closes console.group
- Resets timing

#### onTransitionCancel
- Creates mark `router:transition-cancel:{label}`
- Creates measure `router:transition-cancelled:{label}`
- Logs warning "Transition cancelled (X.XXms)"
- Closes console.group
- Resets timing

#### onTransitionError
- Creates mark `router:transition-error:{label}`
- Creates measure `router:transition-failed:{label}`
- Logs error "Transition error: {code} (X.XXms)" with error/stack
- Closes console.group
- Resets timing

#### teardown
- Closes open console groups
- Resets transitionStartTime

## 7. Console Output

### Console APIs Used

- **console.log**: For regular messages (router start/stop, transitions)
- **console.warn**: For transition cancellations and warnings
- **console.error**: For transition errors
- **console.group / console.groupEnd**: Grouping transition messages

### Output Examples

```typescript
router.usePlugin(loggerPluginFactory());
router.start();

// Console:
// [logger-plugin] Router started

router.navigate("users");

// Console:
// ▼ Router transition
//   [logger-plugin] Transition: home → users { from: {...}, to: {...} }
//   [logger-plugin] Transition success (0.15ms) { to: {...}, from: {...} }

router.navigate("users.view", { id: "123" });

// Console:
// ▼ Router transition
//   [logger-plugin] Transition: users → users.view { from: {...}, to: {...} }
//   [logger-plugin] Transition success (0.12ms) { to: {...}, from: {...} }

router.navigate("users.view", { id: "456" });

// Console:
// ▼ Router transition
//   [logger-plugin] Transition: users.view → users.view { from: {...}, to: {...} }
//   [logger-plugin]   Changed: { id: "123" → "456" }
//   [logger-plugin] Transition success (0.08ms) { to: {...}, from: {...} }
```

## 8. Integration with Other Plugins

| Plugin                                | Interaction                                              |
| ------------------------------------- | -------------------------------------------------------- |
| `@real-router/browser-plugin`         | Works correctly, logs all transitions including popstate |
| `@real-router/persistent-params-plugin` | Shows persistent params in diff                        |
| Custom plugins                        | Logs all transitions regardless of source                |

### Execution Order

Logger plugin is usually registered first to capture all events:

```typescript
router.usePlugin(loggerPluginFactory()); // First
router.usePlugin(browserPluginFactory());
router.usePlugin(persistentParamsPluginFactory(["lang"]));
```

## 9. Behavior

### Main Scenarios

- **Router start/stop**: Logged with performance marks
- **Transition success**: Logged with timing and states
- **Transition error**: Logged with error code, stack trace and timing
- **Transition cancel**: Logged as warning with timing
- **Nested routes**: Full route name (e.g., "users.view")
- **Parameters**: Included in logged state objects

### Timing Format

- Microseconds (`μs`) for time < 0.1ms
- Milliseconds (`ms`) for time ≥ 0.1ms
- Format: `(X.XXμs)` or `(X.XXms)`
- `(?)` for invalid time

### Edge Cases

- **Missing console.group**: Graceful degradation, logging continues
- **Missing console**: Doesn't cause errors
- **Rapid transitions**: Correctly handles multiple transitions
- **Router restart**: Correctly logs repeated start
- **100 transitions**: Stable operation without leaks

### Guarantees

- **No side effects on router**: Plugin only reads, doesn't modify router
- **Group balance**: Groups always close (success, error, cancel, stop, teardown)
- **Timing reset**: Timing resets after each transition
- **Single group**: Multiple groups don't open for one transition

## 10. Limitations and Known Issues

- **Production**: Recommended to disable in production for performance
- **usePerformanceMarks**: Disabled by default, requires explicit enabling
- **Shallow diff**: Params diff performs only shallow comparison
- **Performance API**: Safe fallback if Performance API unavailable

## 11. Internal Structure

### Modules

| Module                          | Purpose                                              |
| ------------------------------- | ---------------------------------------------------- |
| `plugin.ts`                     | Main plugin logic                                    |
| `types.ts`                      | TypeScript types                                     |
| `constants.ts`                  | DEFAULT_CONFIG                                       |
| `internal/console-groups.ts`    | Console.group management                             |
| `internal/formatting.ts`        | Route names and timing formatting                    |
| `internal/params-diff.ts`       | Calculating and logging params diff                  |
| `internal/performance-marks.ts` | Performance API wrapper                              |
| `internal/timing.ts`            | High-resolution timing (performance.now or Date.now) |

### Exports

```typescript
// Public API
export { loggerPluginFactory, loggerPlugin } from "./plugin";
export type { LoggerPluginConfig, LogLevel } from "./types";
```

---

## 12. Migration from router5

### Version Comparison

|                       | router5-plugin-logger             | @real-router/logger-plugin                           |
| --------------------- | --------------------------------- | ---------------------------------------------------- |
| **Factory signature** | `loggerPlugin` (constant)         | `loggerPluginFactory()` + `loggerPlugin`             |
| **Options**           | None                              | `LoggerPluginConfig` (5 options)                     |
| **Export**            | `export default loggerPlugin`     | `export { loggerPluginFactory, loggerPlugin }`       |
| **Performance API**   | Not available                     | Full integration with marks and measures             |
| **Timing**            | Not available                     | High-resolution with adaptive units                  |
| **Params diff**       | Not available                     | Shallow comparison with formatted output             |

### Breaking Changes

| Severity | What Changed   | Was                           | Now                                        | Impact            |
| -------- | -------------- | ----------------------------- | ------------------------------------------ | ----------------- |
| CRITICAL | Export method  | `export default loggerPlugin` | `export { loggerPluginFactory, loggerPlugin }` | Import will break |
| LOW      | Message format | `"Router started"`            | `"[logger-plugin] Router started"`         | Log appearance    |

### Migration Examples

```typescript
// ❌ Old (router5)
import loggerPlugin from "router5-plugin-logger";
router.usePlugin(loggerPlugin);

// ✅ New (Real Router)
import { loggerPlugin } from "@real-router/logger-plugin";
router.usePlugin(loggerPlugin);

// ✅ Or with configuration
import { loggerPluginFactory } from "@real-router/logger-plugin";
router.usePlugin(loggerPluginFactory({
  usePerformanceMarks: true,
  showTiming: true,
}));
```

### Migration Checklist

- [ ] Update import: `import { loggerPlugin } from "@real-router/logger-plugin"`
- [ ] Or use factory: `import { loggerPluginFactory } from "@real-router/logger-plugin"`
- [ ] Account for log format change (context at message start)
- [ ] Account for new timing messages
- [ ] If Performance API needed, pass `{ usePerformanceMarks: true }`
