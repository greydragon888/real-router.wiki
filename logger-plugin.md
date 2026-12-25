# @real-router/logger-plugin

## 1. Overview

- **Name**: Logger Plugin
- **Package**: `@real-router/logger-plugin`
- **Purpose**: Logging router events using native console API for debugging and navigation monitoring.
- **Typical scenarios**: Debugging transitions in development mode; monitoring navigation performance; analyzing route parameter changes.
- **Note**: Uses native `console` methods (log, warn, error) instead of external logger package.

## 2. Installation and Setup

```bash
npm install @real-router/logger-plugin
# or
pnpm add @real-router/logger-plugin
```

```typescript
import { createRouter } from "@real-router/core";
import { loggerPluginFactory } from "@real-router/logger-plugin";

const router = createRouter(routes);

router.usePlugin(loggerPluginFactory());
```

## 3. Configuration Options

The plugin uses default configuration from `DEFAULT_CONFIG`. All logging is done via native `console` methods.

| Option                | Type       | Default           | Description                                                       |
| --------------------- | ---------- | ----------------- | ----------------------------------------------------------------- |
| `level`               | `LogLevel` | `"all"`           | Logging level: `"all"`, `"transitions"`, `"errors"`, `"none"`     |
| `usePerformanceMarks` | `boolean`  | `false`           | Create Performance API marks/measures for DevTools                |
| `showTiming`          | `boolean`  | `true`            | Show transition execution time                                    |
| `showParamsDiff`      | `boolean`  | `true`            | Show diff of changed parameters when navigating within same route |
| `context`             | `string`   | `"logger-plugin"` | Context for console messages (useful with multiple routers)       |

### Log Levels

| Level           | Router started / stopped | Transitions | Cancellations (`console.warn`) | Errors (`console.error`) |
| --------------- | :----------------------: | :---------: | :----------------------------: | :----------------------: |
| `"all"`         | ✅                       | ✅          | ✅                             | ✅                       |
| `"transitions"` | —                        | ✅          | ✅                             | ✅                       |
| `"errors"`      | —                        | —           | —                              | ✅                       |
| `"none"`        | —                        | —           | —                              | —                        |

"Transitions" covers the transition group, the "Transition:", "Leave approved", "Transition success" and "State revalidated" lines and the params diff. At `"errors"` and `"none"` the plugin opens no console group either.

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
router.usePlugin(
  loggerPluginFactory({
    context: "main-router",
  }),
);

// Performance profiling enabled
router.usePlugin(
  loggerPluginFactory({
    usePerformanceMarks: true,
    showTiming: true,
  }),
);

// Errors only (for production-like environments)
router.usePlugin(
  loggerPluginFactory({
    level: "errors",
    showTiming: false,
  }),
);

// Minimal output
router.usePlugin(
  loggerPluginFactory({
    level: "transitions",
    showParamsDiff: false,
    showTiming: false,
  }),
);
```

## 4. Lifecycle Hooks

The plugin implements **all** lifecycle hooks:

| Hook                  | Implemented | Description                                                   |
| --------------------- | ----------- | ------------------------------------------------------------- |
| `onStart`                  | ✅          | Logs "Router started", creates performance mark               |
| `onStop`                   | ✅          | Logs "Router stopped", creates measure router:lifetime        |
| `onTransitionStart`        | ✅          | Opens console.group, logs transition start, shows params diff |
| `onTransitionLeaveApprove` | ✅          | Creates mark router:leave-approved, logs "Leave approved"     |
| `onTransitionSuccess`      | ✅          | Logs success; the transition's own also with timing, closes group |
| `onTransitionError`        | ✅          | Logs error with its code or name; the transition's own also with timing, closes group |
| `onTransitionCancel`       | ✅          | Logs cancellation with timing, closes group                   |
| `teardown`                 | ✅          | Closes open groups, resets timing, clears its marks           |

### Hook Implementation Details

#### onStart

- Creates performance mark `router:start`
- Logs "Router started"

#### onStop

- Closes open console groups
- Creates performance mark `router:stop`
- Creates measure `router:lifetime` between start and stop
- Logs "Router stopped"

A plugin registered on a running router has heard no start: it logs the line and creates neither the mark nor the measure.

#### onTransitionStart

- Opens console.group "Router transition" — only when the level logs transitions (`"all"`/`"transitions"`); suppressed at `"errors"`/`"none"` so the plugin stays completely silent (a `console.group` is itself output)
- Records start time for timing
- Creates mark `router:transition-start:{from}→{to}`
- Logs "Transition: {from} → {to}" with from/to objects
- Calls logParamsDiff if route hasn't changed

#### onTransitionLeaveApprove

- Creates mark `router:leave-approved:{label}`
- Logs "Leave approved" with to/from objects

For a navigation whose start the plugin has not heard, it logs the line alone.

#### onTransitionSuccess

For the transition's own success — the one whose `toState` has the `context` `onTransitionStart` received:

- Creates mark `router:transition-end:{label}`
- Creates measure `router:transition:{label}`
- Logs "Transition success (X.XXms)"
- Closes console.group
- Resets timing

A success can come with no start before it. It is one line with to/from objects, without timing, marks or measures:

- "State revalidated: {from} → {to}" — [`replace()`](./replaceRoutes) of the route table announces the state it revalidated
- "Transition success" — a not-found page, opened by [`navigateToNotFound()`](./navigateToNotFound), by a `start()` on a URL no route matches, or by a Back or a Forward to one

#### onTransitionCancel

- Creates mark `router:transition-cancel:{label}`
- Creates measure `router:transition-cancelled:{label}`
- Logs warning "Transition cancelled (X.XXms)"
- Closes console.group
- Resets timing

For a navigation whose start the plugin has not heard, it logs the line alone, without timing.

#### onTransitionError

For the transition's own error — the one whose `toState` has the `context` `onTransitionStart` received:

- Creates mark `router:transition-error:{label}`
- Creates measure `router:transition-failed:{label}`
- Logs error "Transition error: {code or name} (X.XXms)" with error/stack
- Closes console.group
- Resets timing

The line names the error by its own `code` when that is a string, as `CANNOT_ACTIVATE` is, and by its `name` otherwise: a `TypeError` that a guard throws is logged as "Transition error: TypeError", and an `AbortError`, whose `code` is a number, as "Transition error: AbortError".

A navigation that fails before it starts — refused with `SAME_STATES` or `ROUTE_NOT_FOUND`, or stopped by a `forwardTo` callback that throws — reaches this hook too, possibly while another transition is in flight. It is logged as "Transition error: {code or name}" without timing — inside that transition's group when one is open — and leaves the transition's marks, timing and group to its own terminal event.

#### teardown

- Closes open console groups
- Resets timing
- Clears the marks of the router's lifetime and of a transition still running

## 5. Router Interaction

### Router Interface Extension

The plugin **does not extend** the Router interface. It's a purely observational plugin.

### Used Router Methods

| Method | Purpose                            |
| ------ | ---------------------------------- |
| -      | Plugin doesn't call router methods |

### Data Received from Router

| Data        | Description                       |
| ----------- | --------------------------------- |
| `toState`   | Target transition state           |
| `fromState` | Source transition state           |
| `err`       | Error object in onTransitionError |

## 6. Side Effects

### Console APIs

- **console.log**: For regular messages (router start/stop, transitions)
- **console.warn**: For transition cancellations and warnings
- **console.error**: For transition errors
- **console.group / console.groupEnd**: Grouping transition messages

### Performance API

When `usePerformanceMarks` is enabled:

- **performance.mark()**: Creating marks
- **performance.measure()**: Creating measurements between marks
- **performance.getEntriesByName()**: Checking that the last start mark under a name is the plugin's own
- **performance.clearMarks() / clearMeasures()**: [Clearing](#buffer-cleanup) what it has made

Where `performance` lacks `mark`, `measure` or `getEntriesByName`, the plugin makes no marks and no measures.

### Console Groups Logic

- Group opens on `onTransitionStart`
- Group closes on the transition's own `onTransitionSuccess` or `onTransitionError`, on `onTransitionCancel`, `onStop` and `teardown`, and on the next `onTransitionStart` if it is still open — a refusal that starts no transition and a revalidation after `replace()` leave it open
- The console has one stack of groups: transitions of two routers that overlap are nested, and the first to end closes the inner group
- Double group opening is prevented
- Closing unclosed group is prevented

## 7. Integration with Other Plugins

| Plugin                                  | Interaction                                              |
| --------------------------------------- | -------------------------------------------------------- |
| `@real-router/browser-plugin`           | Works correctly, logs all transitions including popstate |
| `@real-router/persistent-params-plugin` | Shows persistent params in diff                          |
| Custom plugins                          | Logs all transitions regardless of source                |

### Execution Order

Logger plugin is usually registered first to capture all events:

```typescript
router.usePlugin(loggerPluginFactory()); // First
router.usePlugin(browserPluginFactory());
router.usePlugin(persistentParamsPluginFactory(["lang"]));
```

## 8. Behavior

### Main Scenarios

- **Router start/stop**: Logged with performance marks
- **Transition success**: Logged with timing and states; a not-found page that opens without a transition has no timing
- **Route table replaced**: Logged as "State revalidated: {from} → {to}" with states, without timing
- **Transition error**: Logged with the error's `code` or name and stack trace; the transition's own error also with timing
- **Transition cancel**: Logged as warning with timing
- **Nested routes**: Full route name (e.g., "users.view")
- **Parameters**: Included in logged state objects

### Timing Format

- Microseconds (`μs`) for time < 0.1ms
- Milliseconds (`ms`) for time ≥ 0.1ms
- Format: `(X.XXμs)` or `(X.XXms)`
- `(?)` for invalid time

### Params Diff Format

When navigating within the same route with different values. The two channels
are diffed **separately** and each line is labelled with the channel it belongs
to, so a query-only change (pagination, sorting) is not mistaken for a path one:

```
[logger-plugin]  params Changed: { cat: "a" → "b" }
[logger-plugin]  search Changed: { page: 1 → "2" }, Removed: {"sort":"asc"}
```

A channel with no differences prints no line at all. The `Changed` / `Added` /
`Removed` groups appear on one line per channel, in that order.

A key is listed under `Changed` when the router tells its two values apart.
Values compare as in [`areStatesEqual`](./areStatesEqual#comparison-logic), so
a new array of the same elements, or `"1"` after `1`, is not listed.

### Edge Cases

- **Missing console.group**: Graceful degradation, logging continues
- **Missing console**: Doesn't cause errors
- **Rapid transitions**: Correctly handles multiple transitions
- **Router restart**: Correctly logs repeated start
- **100 transitions**: Stable operation without leaks

### Guarantees

- **No side effects on router**: Plugin only reads, doesn't modify router
- **Group balance**: A group always closes — with its transition, with the next start, on stop or on teardown
- **Timing reset**: Timing resets after each transition
- **Single group**: Multiple groups don't open for one transition

## 9. Limitations and Known Issues

- **Production**: Recommended to disable (`level: "none"`) or use `level: "errors"` in production for performance
- **usePerformanceMarks**: Disabled by default, requires explicit enabling
- **Whole values in the diff**: A changed key prints its whole old and new value, not the element or field inside it that changed
- **Performance API**: Safe fallback if Performance API unavailable

## 10. Performance Marks and Measures

When `usePerformanceMarks: true`:

### Marks

| Mark                                   | When Created               |
| -------------------------------------- | -------------------------- |
| `router:start`                         | On router start            |
| `router:stop`                          | On router stop             |
| `router:transition-start:{from}→{to}`  | On transition start        |
| `router:leave-approved:{from}→{to}`    | On leave approval          |
| `router:transition-end:{from}→{to}`    | On successful completion   |
| `router:transition-cancel:{from}→{to}` | On transition cancellation |
| `router:transition-error:{from}→{to}`  | On transition error        |

### Measures

| Measure                               | Start            | End               |
| ------------------------------------- | ---------------- | ----------------- |
| `router:lifetime`                     | router:start     | router:stop       |
| `router:transition:{label}`           | transition-start | transition-end    |
| `router:transition-cancelled:{label}` | transition-start | transition-cancel |
| `router:transition-failed:{label}`    | transition-start | transition-error  |

A leave approval and an end are marked, and an end is measured, only when the plugin heard the start. A not-found page that opens without a transition and a revalidation after [`replace()`](./replaceRoutes) have none; a plugin registered on a running router has not heard the start of the router, nor that of the navigation in flight.

Two routers of one page that run the same transition share the names of its marks. Each of them gets a measure of its own length, and a mark that the application clears costs no measure.

### Buffer cleanup

The User Timing buffer is unbounded per spec, so the plugin clears **its own**
marks and measures by name: a transition's as it ends, the router's on stop, and
those still open when the plugin is removed. This keeps a long dev session
bounded without touching the marks the app makes under other names; the marks
of another router under the same names go too, and its measures stay right. The
trace events for an in-progress DevTools recording are emitted when the
mark/measure is created, so clearing does not remove them from the timeline —
it only affects programmatic `performance.getEntriesByType()` reads, which see
the marks of what is still running: `router:start` until the router stops, and
those of a transition in flight.

## 11. Usage Examples

### Basic Example

```typescript
import { createRouter } from "@real-router/core";
import { loggerPluginFactory } from "@real-router/logger-plugin";

const routes = [
  { name: "home", path: "/" },
  {
    name: "users",
    path: "/users",
    children: [{ name: "view", path: "/:id" }], // → users.view at /users/:id
  },
];

const router = createRouter(routes);

router.usePlugin(loggerPluginFactory());
await router.start("/");

router.navigate("users");
// Console output:
// ▼ Router transition
//   [logger-plugin] Transition: home → users {from: {...}, to: {...}}
//   [logger-plugin] Leave approved {to: {...}, from: {...}}
//   [logger-plugin] Transition success (0.15ms) {to: {...}, from: {...}}

router.navigate("users.view", { id: "123" });
// Console output:
// ▼ Router transition
//   [logger-plugin] Transition: users → users.view {from: {...}, to: {...}}
//   [logger-plugin] Leave approved {to: {...}, from: {...}}
//   [logger-plugin] Transition success (0.12ms) {to: {...}, from: {...}}

router.navigate("users.view", { id: "456" });
// Console output:
// ▼ Router transition
//   [logger-plugin] Transition: users.view → users.view {from: {...}, to: {...}}
//   [logger-plugin]  params Changed: { id: "123" → "456" }
//   [logger-plugin] Leave approved {to: {...}, from: {...}}
//   [logger-plugin] Transition success (82.10μs) {to: {...}, from: {...}}
```

### With Performance API

```typescript
import { createRouter } from "@real-router/core";
import { loggerPluginFactory } from "@real-router/logger-plugin";

const router = createRouter(routes);

// Performance marks visible in DevTools Performance tab
router.usePlugin(
  loggerPluginFactory({
    usePerformanceMarks: true,
  }),
);

await router.start("/");
router.navigate("users");
router.stop();

// In DevTools Performance tab you'll see:
// - router:start
// - router:transition-start:(none)→home  (the start transition)
// - router:leave-approved:(none)→home
// - router:transition-end:(none)→home
// - router:transition:(none)→home (measure)
// - router:transition-start:home→users
// - router:leave-approved:home→users
// - router:transition-end:home→users
// - router:transition:home→users (measure)
// - router:stop
// - router:lifetime (measure)
```
