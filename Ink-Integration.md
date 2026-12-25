# Ink Integration

`@real-router/react/ink` — subpath of the React adapter for building terminal UIs with [Ink](https://github.com/vadimdemedes/ink) v8+. Same hooks and `RouteView` as the DOM adapter, plus two terminal-specific primitives: `InkRouterProvider` and `InkLink`.

```bash
npm install @real-router/react @real-router/core @real-router/memory-plugin ink
```

**Peer dependencies:** `react` >= 19.3.0 **and** `ink` >= 8.0.0 (Ink v8 itself pins React 19.3+). `ink` is an **optional** peer — DOM consumers of `@real-router/react` are not prompted to install it.

---

## Why a Terminal Adapter?

The official Ink routing recipe ([vadimdemedes/ink#874](https://github.com/vadimdemedes/ink/pull/874), merged Feb 2026) recommends pairing React Router's `MemoryRouter` with hand-rolled `useInput` / `useNavigate` for every menu item. There is no `<Link>` equivalent because React Router renders HTML anchors, which terminals cannot process.

`@real-router/react/ink` ships that recipe packaged:

- **`InkLink`** — focus-aware text link. Joins Ink's focus ring via `useFocus`, listens for Enter via `useInput`, renders colored `<Text>` reflecting focus + active state. No per-menu-item boilerplate.
- **`InkRouterProvider`** — drop-in provider with no DOM dependencies and no `aria-live` announcer.
- **`@real-router/memory-plugin`** — replaces `MemoryRouter`. Pure JS history stack, no `window.history`.
- **[`RouteView`](#composing-routes-with-routeview)** — the DOM adapter's component. With `keepAlive` a page keeps its state while another one is on the screen.
- **All the shared hooks** — `useRouter`, `useRoute`, `useRouteNode`, `useNavigator`, `useRouteUtils`, `useRouterTransition`, `useRouteExit`, `useRouteEnter`. Identical to the DOM adapter.

---

## Quick Start

```tsx
import { createRouter } from "@real-router/core";
import { memoryPluginFactory } from "@real-router/memory-plugin";
import {
  InkLink,
  InkRouterProvider,
  RouteView,
} from "@real-router/react/ink";
import { Box, Text, render, useApp, useInput } from "ink";

const router = createRouter(
  [
    { name: "home", path: "/" },
    {
      name: "users",
      path: "/users",
      children: [{ name: "view", path: "/:id" }],
    },
    { name: "about", path: "/about" },
  ],
  { defaultRoute: "home", allowNotFound: true },
);

router.usePlugin(memoryPluginFactory());
await router.start("/");

const Menu = () => (
  <Box marginTop={1} columnGap={2}>
    <InkLink routeName="home" focusColor="cyan" activeColor="green" autoFocus>
      [ Home ]
    </InkLink>
    <InkLink routeName="users" focusColor="cyan" activeColor="green">
      [ Users ]
    </InkLink>
    <InkLink routeName="about" focusColor="cyan" activeColor="green">
      [ About ]
    </InkLink>
  </Box>
);

const Body = () => (
  <RouteView nodeName="">
    <RouteView.Match segment="home">
      <Text>Home</Text>
    </RouteView.Match>
    <RouteView.Match segment="users">
      <Text>Users</Text>
    </RouteView.Match>
    <RouteView.Match segment="about">
      <Text>About</Text>
    </RouteView.Match>
    <RouteView.NotFound>
      <Text>Unknown route</Text>
    </RouteView.NotFound>
  </RouteView>
);

const App = () => {
  const { exit } = useApp();
  useInput((input, key) => {
    if (input === "q" || key.escape) exit();
  });

  return (
    <Box flexDirection="column" paddingX={1}>
      <Text bold>real-router + Ink demo</Text>
      <Text dimColor>Tab to move focus, Enter to navigate, q to quit.</Text>
      <Menu />
      <Body />
    </Box>
  );
};

render(
  <InkRouterProvider router={router}>
    <App />
  </InkRouterProvider>,
);
```

A full runnable app lives at [`examples/console/react-ink`](https://github.com/greydragon888/real-router/tree/master/examples/console/react-ink).

---

## What's Exported

```tsx
import {
  // Components
  InkRouterProvider,
  InkLink,
  RouteView,
  RouterErrorBoundary,

  // Hooks (shared with DOM adapter)
  useRouter,
  useRoute,
  useRouteNode,
  useNavigator,
  useRouteUtils,
  useRouterTransition,
  useRouteExit,
  useRouteEnter,

  // Types
  InkLinkProps,
  InkRouterProviderProps,
  RouteViewProps,
  RouteViewMatchProps,
  RouteViewSelfProps,
  RouteViewNotFoundProps,
  RouteExitContext,
  RouteExitHandler,
  UseRouteExitOptions,
  RouteEnterContext,
  RouteEnterHandler,
  UseRouteEnterOptions,
  RouterErrorBoundaryProps,
  Navigator,
  RouterTransitionSnapshot,
} from "@real-router/react/ink";
```

What is **not** exported from `/ink` (and why):

| Missing export       | Reason                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| `Link`               | DOM-only — renders `<a>` and filters `MouseEvent<HTMLAnchorElement>`. Use `InkLink`.                    |
| `RouterProvider`     | DOM-only — runs the announcer, the scroll features and view transitions. Use `InkRouterProvider`.       |
| `createDirectionTracker` | DOM-only — writes `data-nav-direction` on `<html>`.                                                 |
| `announceNavigation` | `InkRouterProvider` does not forward it; `createRouteAnnouncer` uses `document.querySelector` + `rAF`.  |
| `scrollRestoration`  | DOM-only — `createScrollRestoration` reads `window.scrollY` / `history.scrollRestoration`. No terminal equivalent. `InkRouterProvider` does not forward this prop. |
| `scrollSpy`          | DOM-only — `createScrollSpy` uses `IntersectionObserver` on viewport anchors. No terminal equivalent. `InkRouterProvider` does not forward this prop. |

---

## `<InkRouterProvider>`

Root provider for Ink apps. Composes the DOM-free provider core — the same context + `useSyncExternalStore` wiring the DOM `RouterProvider` builds on, but **without** the DOM-feature layer (`announceNavigation` / `scrollRestoration` / `scrollSpy` / `viewTransitions`), none of which has a terminal equivalent. Because the announcer / scroll / view-transition factories are pulled in only by the full `RouterProvider`, the terminal bundle behind `@real-router/react/ink` carries **none** of that DOM code.

| Prop       | Type       | Required | Description                           |
| ---------- | ---------- | -------- | ------------------------------------- |
| `router`   | `Router`   | Yes      | Router instance from `@real-router/core` |
| `children` | `ReactNode`| Yes      | Ink component tree                    |

```tsx
<InkRouterProvider router={router}>
  <App />
</InkRouterProvider>
```

Under the hood `InkRouterProvider` reuses the same three-context architecture (`RouterContext`, `NavigatorContext`, `RouteContext`) as the DOM provider — all shared hooks work unchanged.

---

## `<InkLink>`

Focusable text link. Integrates with Ink's focus manager and keyboard input:

- **Focus** — joins the focus ring via `useFocus`. Tab/Shift+Tab cycle through `InkLink`s.
- **Activation** — `useInput({ isActive: isFocused })` listens for Enter and calls `router.navigate(...)`.
- **Styling** — resolves a final `color` and `inverse` from three precedence tiers (focus → active → base).

### Props

| Prop                | Type                | Default | Description                                                                   |
| ------------------- | ------------------- | ------- | ----------------------------------------------------------------------------- |
| `routeName`         | `string`            | —       | Target route name (required)                                                  |
| `routeParams`       | `Params`            | `undefined` | Route parameters (omitted → `undefined`, so the link shares one active-state subscription with the links asking the same question) |
| `routeSearch`       | `SearchParams`      | `undefined` | Query channel — passed to `navigate()` at slot 3 and to the active-state check |
| `routeOptions`      | `NavigationOptions` | `{}`    | Navigation options (e.g. `{ replace: true }`)                                 |
| `activeStrict`      | `boolean`           | `false` | Exact-match active state (no ancestor match)                                  |
| `ignoreQueryParams` | `boolean`           | `true`  | Ignore query params when computing active state                               |
| `color`             | `string`            | —       | Base `<Text>` color when neither focused nor active                           |
| `activeColor`       | `string`            | —       | Color when the route is active                                                |
| `focusColor`        | `string`            | —       | Color when Ink focus is on this link                                          |
| `inverse`           | `boolean`           | —       | Base inverse-video                                                            |
| `activeInverse`     | `boolean`           | —       | Inverse-video when active                                                     |
| `focusInverse`      | `boolean`           | —       | Inverse-video when focused                                                    |
| `id`                | `string`            | —       | Passed to `useFocus({ id })` for explicit focus targeting                     |
| `autoFocus`         | `boolean`           | —       | Passed to `useFocus({ autoFocus })` — first link gets initial focus           |
| `onSelect`          | `() => unknown`     | —       | Fires on Enter **before** `router.navigate()` (telemetry, local UI reactions). A throw, or the rejection of a promise it returns, is logged via `console.error`; navigation still proceeds and the CLI does not crash. The navigation does not wait for the promise. Typed `() => unknown`, so typed lint accepts an `async` function here |
| `children`          | `ReactNode`         | —       | Link content — typically a `string`, `<Text>`, or composed `<Box>`            |

### Styling Precedence

For each style dimension (color, inverse) the resolution is:

```
focus     focusColor ?? activeColor ?? color
active    activeColor ?? color
default   color
```

Same rule for `inverse` / `activeInverse` / `focusInverse`. This lets you specify only what differs — e.g. `activeColor="green"` alone gives green on active and Ink's default everywhere else.

### Keyboard Contract

- **Tab / Shift+Tab** — moves focus between `InkLink`s (Ink focus ring).
- **Enter** — calls `onSelect?.()`, then `router.navigate(routeName, routeParams, routeSearch, routeOptions)`. A throwing `onSelect` is caught and logged via `console.error`, and navigation still proceeds — the throw neither swallows the navigation nor escapes into ink's stdin handler (which would surface as an `uncaughtException` and crash a real CLI: unlike the browser, Node has no event-listener safety net). A promise `onSelect` returns is not awaited — the navigation starts at once — and its rejection is logged with the same message, rather than ending the process as an unhandled rejection. A promise `onSelect` drops itself (`void work()`) never reaches `InkLink`. A synchronous throw of `router.navigate` itself — a disposed router, a declared query key passed in `routeParams`, a `validation-plugin` refusal — is a programmer error and is not caught: like any exception in a `useInput` handler, it ends the CLI. Navigate rejections are swallowed (fire-and-forget); use `RouterErrorBoundary` or call `router.navigate()` directly for per-activation handling.
- **Everything else** — passes through to your own `useInput` handlers.

### Example

```tsx
<InkLink
  routeName="users.view"
  routeParams={{ id: "alice" }}
  focusColor="cyan"
  activeColor="green"
  activeInverse
  id="menu-user-alice"
  onSelect={() => analytics.track("menu_open", { id: "alice" })}
>
  {"Alice"}
</InkLink>
```

### Memoization

`InkLink` is wrapped in `memo()` and compares its props as the DOM `Link` does:

- `routeParams`, `routeSearch` and `routeOptions` by content: `Object.is` per key, order-insensitive.
- Every other prop (`routeName`, `activeStrict`, `ignoreQueryParams`, colors, inverse flags, `id`, `autoFocus`, `onSelect`, `children`) with `Object.is`.

Inline `<InkLink routeParams={{ id: "alice" }}>` is cheap. An inline `onSelect` is a new function on every render, so a link with one renders with its parent. Nested objects inside params are not deep-compared — stabilize with `useMemo` if necessary (the standard React pattern).

---

## Composing Routes with `RouteView`

[`RouteView`](./RouteView) is the DOM adapter's component: `Match`, `Self`, `NotFound`, `fallback` and `keepAlive` work in a terminal as they do on a page.

```tsx
const Body = () => (
  <RouteView nodeName="">
    <RouteView.Match segment="home">
      <HomePage />
    </RouteView.Match>
    <RouteView.Match segment="users" keepAlive>
      <UsersPage />
    </RouteView.Match>
    <RouteView.Match segment="about">
      <AboutPage />
    </RouteView.Match>
    <RouteView.NotFound>
      <Text>Unknown route</Text>
    </RouteView.NotFound>
  </RouteView>
);
```

With `keepAlive` a page keeps its state while another one is on the screen: the selected row, the offset of a scroll view, a half-typed field. Hidden, it prints nothing, its `useInput` handlers hear no key, and Tab passes its `InkLink`s by.

### Focus after a Return

Ink's focus is not part of that state. A page that leaves takes its links out of the focus ring, and a page entered again puts them at the end of the Tab order, after the links that stayed on the screen. That holds without `keepAlive` too. Two ways to give the focus back:

- `autoFocus` on a link of the page takes the focus on return if no other link holds it.
- `focus(id)` of Ink's `useFocusManager`, called from [`useRouteEnter`](./useRouteEnter), takes it in either case:

```tsx
import { InkLink, useRouteEnter } from "@real-router/react/ink";
import { useFocusManager } from "ink";

const UsersPage = () => {
  const { focus } = useFocusManager();

  useRouteEnter(() => focus("user-alice"));

  return (
    <InkLink id="user-alice" routeName="users.view" routeParams={{ id: "alice" }}>
      Alice
    </InkLink>
  );
};
```

### A Page That Reads Its Own Node

A page can also choose what to show by itself, from the node it subscribes to:

```tsx
const UsersPage = () => {
  const { route } = useRouteNode("users");
  const id = route?.params.id;

  if (route?.name === "users.view" && typeof id === "string") {
    return <UserCard id={id} />;
  }

  return <UserList />;
};
```

Because `useRouteNode` subscribes to a specific node, `UsersPage` does **not** re-render on top-level navigations like `home ↔ about` — only when the `users.*` subtree enters/leaves or its params change.

---

## Imperative Navigation and Hotkeys

`useNavigator()` returns the stable navigator reference. Combine it with Ink's `useInput` for hotkeys:

```tsx
const UserList = () => {
  const navigator = useNavigator();
  const router = useRouter();
  const { route } = useRouteNode("users");
  const selectedId = route?.params.id;

  useInput((_input, key) => {
    if (key.backspace && selectedId !== undefined) {
      router.back(); // history-only method provided by the memory plugin
      return;
    }
    if (key.return) {
      navigator.navigate("users.view", { id: "alice" }).catch(() => {});
    }
  });

  return <Box>{/* the list */}</Box>;
};
```

`navigator.navigate()` returns a `Promise<State>` — you can `await` it for per-click error handling, or call `.catch(() => {})` for fire-and-forget like `InkLink` does.

---

## History and Back/Forward

Browser history APIs don't exist in a terminal. Use [`@real-router/memory-plugin`](./memory-plugin) — it provides `router.back()`, `router.forward()`, and `router.go(n)` over a pure in-memory stack.

```tsx
import { memoryPluginFactory } from "@real-router/memory-plugin";

router.usePlugin(memoryPluginFactory({ maxHistoryLength: 100 }));
await router.start("/");
```

See the [memory-plugin page](./memory-plugin) for full options.

---

## Error Handling

`RouterErrorBoundary` works identically to the DOM adapter — it subscribes to `createDismissableError(router)` with no DOM assumptions. Render a fallback `<Box>` + `<Text>` alongside your main tree:

```tsx
import { RouterError } from "@real-router/core";
import { RouterErrorBoundary } from "@real-router/react/ink";
import { Box, Text } from "ink";

<RouterErrorBoundary
  fallback={(error, resetError) => (
    <Box borderStyle="round" borderColor="red" paddingX={1}>
      <Text color="red">
        {error instanceof RouterError ? error.code : error.name}: {error.message}
      </Text>
      <Text dimColor>Press "r" to dismiss.</Text>
    </Box>
  )}
  onError={(error) => log(`navigation error: ${error.message}`)}
>
  <App />
</RouterErrorBoundary>;
```

Auto-resets on the next successful transition. `resetError()` is also available via the `fallback` render-prop — wire it to a key binding with `useInput` if you want manual dismissal.

---

## Constraints (at a glance)

| Constraint                              | Detail                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| React version                           | 19.3+ (Ink v8 requires it — there is no `/legacy/ink`)                                               |
| Ink version                             | 8.0.0+ (optional peer — not installed unless you use `/ink`)                                         |
| ESM-only subpath                        | `import` only — `require("@real-router/react/ink")` fails. From CommonJS, `await import("@real-router/react/ink")` resolves and type-checks |
| No `<Link>`                             | DOM-only primitive; use `InkLink`                                                                    |
| Focus on return                         | Ink drops it when a page leaves — see [Focus after a Return](#focus-after-a-return)                  |
| No `announceNavigation`                 | `createRouteAnnouncer` depends on `document.querySelector` and `requestAnimationFrame`               |
| History API                             | Unavailable in terminals — use `@real-router/memory-plugin`                                          |
| `ignoreQueryParams` default             | `true` (same as DOM `Link`)                                                                          |
| `activeClassName` → `activeColor`/etc.  | DOM styling props replaced by Ink `<Text>` props                                                     |
| `onClick` → `onSelect`                  | No mouse events; activation is Enter-while-focused                                                   |

---

## Testing

Ink's [`ink-testing-library`](https://github.com/vadimdemedes/ink-testing-library) renders to a string buffer. Enable ANSI colors in the non-TTY test stdout so color assertions work:

```ts
// tests/setup.ts
process.env.FORCE_COLOR = "3";
```

Then assert against `lastFrame()` output. Because vitest stdout is not a TTY, Ink writes ANSI escape sequences literally — which is what `FORCE_COLOR=3` forces.

The full Ink test suite lives alongside the DOM tests in [`packages/react/tests/functional/`](https://github.com/greydragon888/real-router/tree/master/packages/react/tests/functional).

---

## Related Packages

| Package                                                                                | Role                                                       |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| [@real-router/core](https://www.npmjs.com/package/@real-router/core)                   | Router engine (required)                                   |
| [@real-router/memory-plugin](./memory-plugin)                                          | History stack for terminal/SSR/RN environments (required)  |
| [@real-router/react](https://www.npmjs.com/package/@real-router/react)                 | Host package — `/ink` is one of its five entry points     |

---

## See Also

- [React Integration — Entry Points](./React-Integration#entry-points) — the `/ink` entry beside the host package's other entries, and what it leaves out
- [RouteView](./RouteView) — every prop and the matching rules
- [Link](./Link) · [RouterProvider](./RouterProvider) — DOM counterparts
- [useRouteNode](./useRouteNode) · [useNavigator](./useNavigator) · [useRouterTransition](./useRouterTransition) · [useRouteExit](./useRouteExit) · [useRouteEnter](./useRouteEnter) — shared hooks
- [memory-plugin](./memory-plugin) — required history backend for terminal apps
- [RouterErrorBoundary](./RouterErrorBoundary) — navigation error handling (works unchanged in Ink)
- [View-Agnostic Design](./view-agnostic-design) — why a single router powers DOM and terminal alike
