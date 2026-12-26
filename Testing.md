# Testing

Real-router is [thoroughly tested](https://github.com/greydragon888/real-router#quality--testing) — 100% coverage, mutation testing, property-based testing, and 522 Playwright e2e cases. You don't need to test the router. You need to test **your business logic** that uses it.

This guide shows patterns for testing the code you write on top of real-router: guards, plugins, data loaders, and UI components that react to navigation.

---

## What to Test

```
What do I want to verify?
│
├─ My guard / plugin / data-loader works correctly?
│  → Unit test the router instance (no DOM, no framework)
│
├─ My UI reacts correctly to navigation?
│  → Integration test with testing-library (jsdom)
│
└─ Everything works in a real browser?
   → E2e test with Playwright (already provided in examples)
```

**Unit tests** are fast, precise, and isolated. Use them for routing logic.

**Integration tests** verify the link between navigation and UI. Use them for components.

**E2e tests** cover the full stack. The [examples](https://github.com/greydragon888/real-router/tree/master/examples) already include Playwright suites — you rarely need to add more.

---

## Best Practices

1. **Create a fresh router instance per test.** Don't reuse a singleton from `router.ts` — tests will leak state. In integration tests, use `vi.mock` to replace the singleton or pass the router as a prop.

2. **Don't attach `browserPluginFactory` in unit tests.** There's no real browser — the plugin would fail. Attach only the plugins you're testing (data loaders, error loggers, etc.). To step Back and Forward, attach `memoryPluginFactory` — see [Testing Back and Forward](#testing-back-and-forward).

3. **Clean up shared state between tests.** If your app uses a global store, mutable state objects, or singletons, reset them in `afterEach`. The setup file is the right place: `afterEach(() => { store.clear(); })`.

4. **Always call `router.stop()` in `afterEach`.** A running router from one test will interfere with the next. Pair every `router.start()` with a cleanup.

5. **Use `vi.useFakeTimers()` for async guards** — and always restore with `vi.useRealTimers()` in `afterEach`. Use `vi.advanceTimersByTimeAsync()` (not the sync version) to let promises resolve.

6. **In integration tests: `await router.start()` before `render()`.** The router must be in a valid state before components try to read it. Rendering before start leads to null route state.

7. **Assert on rejection codes, not error messages.** Use `.rejects.toMatchObject({ code: errorCodes.CANNOT_ACTIVATE })` — codes are stable, messages may change. A guard that throws an error of its own rejects with that error: assert on its class, `.rejects.toBeInstanceOf(AuthError)`.

8. **Use `vi.spyOn(globalThis, "confirm")` for canDeactivate tests.** The guard calls `window.confirm()` — mock it to control the result without a real dialog.

9. **Test your business logic, not the router.** Guards, plugins, state transformations, UI reactions — that's your code. Navigation mechanics, state machine transitions, URL parsing — that's the router's job (already tested with 100% coverage).

---

## Unit Testing the Router Instance

Unit tests create a real router instance, exercise your business logic, and assert on state. No DOM, no framework, no browser plugin.

### Setup

```ts
import { createRouter } from "@real-router/core";
import { getDependenciesApi, getRoutesApi } from "@real-router/core/api";
import { privateRoutes } from "../src/routes";

import type { AppDependencies } from "../src/types";
import type { Router } from "@real-router/core";

let router!: Router<AppDependencies>; // assigned in each test

afterEach(() => {
  router.stop();
});
```

Create a **fresh instance per test** — don't reuse a singleton. Don't attach `browserPluginFactory` (there's no browser in unit tests). Attach only the plugins you're testing.

### Testing guard factories with DI

```ts
import { defineAbilities } from "../shared/abilities";

it("adminGuard blocks without admin abilities", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "dashboard" });
  getDependenciesApi(router).set("abilities", []);
  await router.start("/dashboard");

  await expect(router.navigate("admin")).rejects.toMatchObject({
    code: "CANNOT_ACTIVATE",
  });
  expect(router.getState()?.name).toBe("dashboard");
});

it("adminGuard allows with admin abilities", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "dashboard" });
  getDependenciesApi(router).set("abilities", defineAbilities("admin"));
  await router.start("/dashboard");

  const state = await router.navigate("admin");
  expect(state.name).toBe("admin");
});
```

### Testing async guards with fake timers

```ts
it("checkoutGuard completes after 600ms", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "dashboard" });
  await router.start("/dashboard");

  vi.useFakeTimers();
  const navPromise = router.navigate("checkout");
  await vi.advanceTimersByTimeAsync(600);

  expect((await navPromise).name).toBe("checkout");
  vi.useRealTimers();
});
```

### Testing canDeactivate with shared state

```ts
it("blocks leaving settings with unsaved changes", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "dashboard" });
  await router.start("/settings");

  store.set("settings:unsaved", true);
  vi.spyOn(globalThis, "confirm").mockReturnValue(false);

  await expect(router.navigate("dashboard")).rejects.toMatchObject({
    code: "CANNOT_DEACTIVATE",
  });
});
```

### Testing subscribeLeave

`subscribeLeave` fires only after a confirmed departure — after all `canDeactivate` guards approve. Test both the happy path (callback fires) and the blocked path (callback does not fire):

```typescript
it("subscribeLeave fires after canDeactivate approves", async () => {
  const router = createRouter([
    { name: "home", path: "/" },
    { name: "about", path: "/about" },
  ]);
  await router.start("/");

  const calls: string[] = [];
  router.subscribeLeave(({ route }) => {
    calls.push(route.name);
  });

  await router.navigate("about");
  expect(calls).toEqual(["home"]);
});

it("subscribeLeave does NOT fire when canDeactivate blocks", async () => {
  const router = createRouter([
    // canDeactivate is a factory: it returns the guard
    { name: "home", path: "/", canDeactivate: () => () => false },
    { name: "about", path: "/about" },
  ]);
  await router.start("/");

  const calls: string[] = [];
  router.subscribeLeave(({ route }) => {
    calls.push(route.name);
  });

  await router.navigate("about").catch(() => {});
  expect(calls).toEqual([]); // blocked — no departure
});
```

The second test uses `.catch(() => {})` because a blocked navigation rejects with `CANNOT_DEACTIVATE`. The assertion on `calls` being empty is the key: `subscribeLeave` must not fire when the guard blocks.

### Testing custom plugins

Install the plugins a behaviour needs and assert on what they leave behind. Here the `products` route loads its data in an `onNavigate` hook, which `lifecycle-plugin` runs:

```ts
import { lifecyclePluginFactory } from "@real-router/lifecycle-plugin";

it("loads data into the store after navigation", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "dashboard" });
  router.usePlugin(lifecyclePluginFactory());
  await router.start("/dashboard");

  vi.useFakeTimers();
  await router.navigate("products");

  // The list's first page, sorted by name: `?page` and `?sort` pick the key.
  const firstPage = "products?page=1&sort=name";

  // Not in the store yet: the page reads it as loading.
  expect(store.get(firstPage)).toBeUndefined();

  await vi.advanceTimersByTimeAsync(300);

  expect(store.get(firstPage)).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: "Laptop" })]),
  );
  vi.useRealTimers();
});
```

### Testing state shape

```ts
it("products.detail has correct state shape", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "dashboard" });
  await router.start("/dashboard");

  const state = await router.navigate("products.detail", { id: "42" });

  expect(state).toMatchObject({
    name: "products.detail",
    params: { id: "42" },
    path: "/products/42",
  });
});
```

### Testing forwardTo redirect

```ts
it("redirects / to dashboard when using private routes", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "home" });
  await router.start("/");

  expect(router.getState()?.name).toBe("dashboard");
  expect(router.getState()?.path).toBe("/dashboard");
});
```

### Testing route tree swap

```ts
it("swaps from public to private routes at runtime", async () => {
  router = createRouter(publicRoutes, { defaultRoute: "home" });
  await router.start("/");

  // Log in from the login page, as the app does. Swapping while on `/` would
  // arrive at the dashboard already — `home` forwards there in the private tree
  await router.navigate("login");

  // clear() refuses a running router; replace() swaps the tree in place
  getRoutesApi(router).replace(privateRoutes);

  const state = await router.navigate("dashboard");
  expect(state.name).toBe("dashboard");
});
```

### Testing logout (reverse swap) and 404

After logout, the route tree reverts to public routes. Navigating to a route that no longer exists yields `ROUTE_NOT_FOUND`:

```ts
it("navigating to removed route yields ROUTE_NOT_FOUND", async () => {
  router = createRouter(privateRoutes, {
    defaultRoute: "home",
    allowNotFound: true,
  });
  await router.start("/dashboard");

  getRoutesApi(router).replace(publicRoutes);

  await expect(router.navigate("dashboard")).rejects.toMatchObject({
    code: "ROUTE_NOT_FOUND",
  });
});
```

### Testing incremental add() and remove()

Unlike `replace()` (full swap), you can add and remove routes individually — useful for feature flags:

```ts
it("adds a route at runtime and navigates to it", async () => {
  router = createRouter(baseRoutes, {
    defaultRoute: "home",
    allowNotFound: true,
  });
  await router.start("/");

  getRoutesApi(router).add({ name: "analytics", path: "/analytics" });

  const state = await router.navigate("analytics");
  expect(state.name).toBe("analytics");
});

it("removing a route makes it unreachable", async () => {
  router = createRouter(baseRoutes, {
    defaultRoute: "home",
    allowNotFound: true,
  });
  await router.start("/");

  const routesApi = getRoutesApi(router);
  routesApi.add({ name: "analytics", path: "/analytics" });
  await router.navigate("analytics");
  await router.navigate("home"); // the active route cannot be removed — leave it first
  routesApi.remove("analytics");

  await expect(router.navigate("analytics")).rejects.toMatchObject({
    code: "ROUTE_NOT_FOUND",
  });
});
```

### Testing error handling with try/catch and RouterError

```ts
import { RouterError, errorCodes } from "@real-router/core";

it("catches CANNOT_ACTIVATE as RouterError", async () => {
  router = createRouter(routes, { defaultRoute: "home", allowNotFound: true });
  await router.start("/");

  try {
    await router.navigate("protected");
    expect.fail("should have thrown");
  } catch (error) {
    expect(error).toBeInstanceOf(RouterError);
    expect((error as RouterError).code).toBe(errorCodes.CANNOT_ACTIVATE);
  }
});
```

### Testing error logger plugin (onTransitionError / onTransitionCancel)

```ts
it("onTransitionError receives errors from guard rejections", async () => {
  const errors: Array<{ code: string }> = [];

  const errorLoggerPlugin: PluginFactory = () => ({
    onTransitionError(_toState, _fromState, err) {
      errors.push({ code: err instanceof RouterError ? err.code : err.name });
    },
  });

  router = createRouter(routes, { defaultRoute: "home", allowNotFound: true });
  router.usePlugin(errorLoggerPlugin);
  await router.start("/");

  await router.navigate("protected").catch(() => {});

  expect(errors).toHaveLength(1);
  expect(errors[0]?.code).toBe("CANNOT_ACTIVATE");
});
```

Note: `onTransitionError` does NOT fire for `CANCELLED` — use `onTransitionCancel` for that.

### Testing AbortSignal cancellation

```ts
it("aborts in-flight navigation", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "dashboard" });
  await router.start("/dashboard");

  vi.useFakeTimers();
  const controller = new AbortController();
  const navPromise = router.navigate(
    "checkout",
    {},
    undefined,
    {
      signal: controller.signal,
    },
  );

  controller.abort();

  await expect(navPromise).rejects.toMatchObject({
    code: "CANCELLED",
  });
  vi.useRealTimers();
});
```

### Testing guard that reads external mutable state

Guards often check external conditions — cart contents, feature flags, subscription status. Toggle the state between tests:

```ts
import { cartState } from "../src/cart-state";

afterEach(() => {
  cartState.hasItems = true;
});

it("checkout guard rejects when cart is empty", async () => {
  router = createRouter(routes, { defaultRoute: "home" });
  await router.start("/");

  cartState.hasItems = false;
  vi.useFakeTimers();

  const navPromise = router.navigate("checkout");
  await vi.advanceTimersByTimeAsync(500);

  await expect(navPromise).rejects.toMatchObject({
    code: "CANNOT_ACTIVATE",
  });
});
```

### Testing competing navigation (auto-cancellation)

When a second navigation starts while the first guard is still pending, the router cancels the first automatically:

```ts
it("second navigation cancels in-flight first", async () => {
  router = createRouter(routes, { defaultRoute: "home" });
  await router.start("/");

  vi.useFakeTimers();

  const firstNav = router.navigate("checkout");
  const secondNav = router.navigate("about");

  await vi.advanceTimersByTimeAsync(500);

  await expect(firstNav).rejects.toMatchObject({
    code: "CANCELLED",
  });
  expect((await secondNav).name).toBe("about");
});
```

This is a real-world pattern: user clicks "Checkout", then immediately clicks "About" — the checkout guard is cancelled, not both navigations waiting.

### Testing Back and Forward

[`memory-plugin`](./memory-plugin) keeps the history in an array: `back()`, `forward()` and `go()` step through it without a browser. They return nothing: wait for the state the step commits. A step runs the data hook of the page it lands on, as any navigation does — assert that the page shows what the store holds, without a second request:

```ts
import { lifecyclePluginFactory } from "@real-router/lifecycle-plugin";
import { memoryPluginFactory } from "@real-router/memory-plugin";

/** The state the next navigation commits: `back()` and `forward()` return nothing. */
function nextCommit(router: Router): Promise<State> {
  return new Promise((resolve) => {
    const unsubscribe = router.subscribe(({ route }) => {
      unsubscribe();
      resolve(route);
    });
  });
}

it("shows each page from the store on Back and Forward, without loading it again", async () => {
  router = createRouter(privateRoutes, { defaultRoute: "dashboard" });
  router.usePlugin(lifecyclePluginFactory(), memoryPluginFactory());
  await router.start("/dashboard");

  vi.useFakeTimers();
  await router.navigate("products");
  await vi.advanceTimersByTimeAsync(300);
  await router.navigate("products", {}, { page: 2, sort: "name" });
  await vi.advanceTimersByTimeAsync(300);

  const getProducts = vi.spyOn(api, "getProducts");
  let commit = nextCommit(router);

  router.back();

  await expect(commit).resolves.toMatchObject({
    path: "/products?page=1&sort=name",
  });
  expect(store.get("products?page=1&sort=name")).toHaveLength(2);

  commit = nextCommit(router);
  router.forward();

  await expect(commit).resolves.toMatchObject({
    path: "/products?page=2&sort=name",
  });
  expect(getProducts).not.toHaveBeenCalled();
  vi.useRealTimers();
});
```

A step also aborts the load of the page it leaves, as any navigation that commits does: Back while a page is loading leaves nothing in the store for it, and Forward loads it again.

---

## Integration Testing Components

Integration tests render your components in jsdom and verify that UI reacts to navigation correctly. Each framework has its own testing-library adapter.

### Framework Setup

| Framework | Testing Library            | Render                                                        | Key Difference                         |
| --------- | -------------------------- | ------------------------------------------------------------- | -------------------------------------- |
| React     | `@testing-library/react`   | `render(<RouterProvider router={r}><App /></RouterProvider>)` | `act()` for state updates              |
| Preact    | `@testing-library/preact`  | Same as React                                                 | `@preact/preset-vite` handles aliasing |
| Solid     | `@solidjs/testing-library` | `render(() => <App />)`                                       | Function form for render, no rerender  |
| Vue       | `@testing-library/vue`     | `render(Wrapper)` with `defineComponent`                      | Manual `cleanup()` in afterEach        |
| Svelte    | `@testing-library/svelte`  | `render(App, { props: { router } })`                          | `svelteTesting()` vite plugin required |

### Vitest configuration

Every example extends its existing `vite.config.ts`:

```ts
import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      include: ["./tests/**/*.test.ts?(x)"],
      setupFiles: "./tests/setup.ts",
      globals: true,
      restoreMocks: true,
    },
  }),
);
```

For Svelte, add `svelteTesting()` from `@testing-library/svelte/vite` to plugins.

For Solid, add `resolve.conditions: ["browser"]` to avoid SSR build resolution.

### Store cleanup

The shared store is a singleton. Reset it between tests:

```ts
// tests/setup.ts
import "@testing-library/jest-dom/vitest";
import { store } from "../../../shared/store";

afterEach(() => {
  store.clear();
});
```

### Testing sidebar swap after login

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

it("swaps sidebar from public to private links after login", async () => {
  const user = userEvent.setup();
  const router = createRouter(publicRoutes, {
    defaultRoute: "home",
    allowNotFound: true,
  });
  await router.start("/");

  render(
    <RouterProvider router={router}>
      <App />
    </RouterProvider>,
  );

  const sidebar = screen.getByRole("complementary");
  expect(sidebar).toHaveTextContent("Login");

  await user.click(screen.getByRole("link", { name: "Login" }));
  await user.type(
    screen.getByPlaceholderText("alice@example.com"),
    "alice@example.com",
  );
  await user.type(screen.getByPlaceholderText("any password"), "password");
  await user.click(screen.getByRole("button", { name: "Login" }));

  await waitFor(() => {
    expect(sidebar).toHaveTextContent("Dashboard");
  });
  expect(sidebar).not.toHaveTextContent("Login");
});
```

### Testing guard rejection in UI

```tsx
it("viewer stays on dashboard when admin guard rejects", async () => {
  store.set("user", {
    id: "3",
    name: "Carol",
    role: "viewer",
    email: "carol@example.com",
  });

  const router = createRouter<AppDependencies>(privateRoutes, {
    defaultRoute: "dashboard",
    allowNotFound: true,
  });
  getDependenciesApi(router).set("abilities", defineAbilities("viewer"));
  await router.start("/dashboard");

  render(
    <RouterProvider router={router}>
      <App />
    </RouterProvider>,
  );

  await waitFor(() => {
    expect(
      screen.getByRole("heading", { name: "Dashboard" }),
    ).toBeInTheDocument();
  });

  await router.navigate("admin").catch(() => {});

  expect(
    screen.queryByRole("heading", { name: /admin/i }),
  ).not.toBeInTheDocument();
});
```

### Testing data-driven rendering

```tsx
it("loads products via lifecycle plugin and renders product cards", async () => {
  store.set("user", {
    id: "1",
    name: "Alice",
    role: "admin",
    email: "alice@example.com",
  });

  const router = createRouter<AppDependencies>(privateRoutes, {
    defaultRoute: "dashboard",
    allowNotFound: true,
  });
  router.usePlugin(lifecyclePluginFactory());
  getDependenciesApi(router).set("abilities", defineAbilities("admin"));
  await router.start("/products");

  render(
    <RouterProvider router={router}>
      <App />
    </RouterProvider>,
  );

  await waitFor(() => {
    expect(screen.getByText("Laptop")).toBeInTheDocument();
  });
  expect(screen.getByText("Keyboard")).toBeInTheDocument();
  expect(screen.getByText("Monitor")).toBeInTheDocument();
});
```

### Testing nested routes — submenu and active classes

```tsx
it("shows inner sidebar on users.* routes, not on home", async () => {
  const router = createRouter(routes, {
    defaultRoute: "home",
    allowNotFound: true,
  });
  await router.start("/users/list");

  render(
    <RouterProvider router={router}>
      <App />
    </RouterProvider>,
  );

  expect(screen.getByRole("link", { name: "List" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Settings" })).toBeInTheDocument();
});

it("outer sidebar 'Users' has active class on any users.* route", async () => {
  const router = createRouter(routes, {
    defaultRoute: "home",
    allowNotFound: true,
  });
  await router.start("/users/list");

  render(
    <RouterProvider router={router}>
      <App />
    </RouterProvider>,
  );

  const sidebar = screen.getByRole("complementary");
  const usersLink = sidebar.querySelector("a[href='/users']");

  expect(usersLink).toHaveClass("active");
});
```

---

## Common Pitfalls

**`onTransitionError` does not fire for `CANCELLED`.**
Use `onTransitionCancel` instead. These are separate plugin callbacks because cancellation is not an error — it's a normal part of competing navigation.

**Store is a singleton — state leaks between tests.**
If test A sets `store.set("user", alice)` and test B assumes no user, B will fail. Always reset in `afterEach` via `store.clear()` or individual key cleanup.

**Mutable state objects need manual reset.**
Unlike the store (which has `.clear()`), plain objects like `cartState.hasItems` or `editorState.hasUnsaved` persist across tests. Reset them explicitly in `afterEach` or in the setup file.

**`vi.useFakeTimers()` affects `setTimeout` in guards and API calls.**
If your async guard uses `setTimeout` (common for simulating network delay), you must advance timers with `vi.advanceTimersByTimeAsync()`. The async version is critical — the sync `advanceTimersByTime` won't resolve promise chains.

**Vue's `@testing-library/vue` does not auto-cleanup.**
Unlike React and Preact, Vue tests require explicit `cleanup()` in `afterEach`. Without it, DOM nodes accumulate and queries return stale elements.

**On Preact 11, `unmount()` returns before the `useEffect` cleanups run.**
Preact 11 leaves them until after the next paint, so an assertion right after `unmount()` still sees what the component subscribed to. Unmount inside `act`: `act(() => { unmount(); })`. For the automatic cleanup between tests, put `afterEach(() => { act(() => { cleanup(); }); })` in the setup file. On Preact 10 the cleanups run during the unmount.

**Svelte 5 requires the `svelteTesting()` vite plugin.**
Without it, Svelte components won't resolve browser conditions correctly in jsdom, and imports from `@real-router/svelte` will fail or resolve to SSR builds.

**Solid's `render()` takes a function, not JSX directly.**
`render(() => <App />)` — not `render(<App />)`. This is because Solid's reactivity system needs to track the render as a computation.

---

## Live Examples

Every pattern shown above has a working test in the combined example across all 6 frameworks:

| Framework                                                                                         | Unit Tests                  | Integration Tests               |
| ------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------- |
| [React](https://github.com/greydragon888/real-router/tree/master/examples/web/react/combined/tests)   | `router.test.ts` (22 tests) | `components.test.tsx` (4 tests) |
| [Preact](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/combined/tests) | `router.test.ts` (22 tests) | `components.test.tsx` (3 tests) |
| [Solid](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/combined/tests)   | `router.test.ts` (22 tests) | `components.test.tsx` (3 tests) |
| [Vue](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/combined/tests)       | `router.test.ts` (22 tests) | `components.test.ts` (3 tests)  |
| [Svelte](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/combined/tests) | `router.test.ts` (22 tests) | `components.test.ts` (3 tests)  |
| [Angular](https://github.com/greydragon888/real-router/tree/master/examples/web/angular/combined/tests) | `router.test.ts` (22 tests) | `components.test.ts` (7 tests) |

Angular ships tests for `combined` only — the `async-guards` and `auth-guards` example sets below have no Angular counterpart.

The async-guards examples add patterns not covered by combined: guard state toggling, competing navigation cancellation, and progress bar testing.

|                                                                                                                    | Unit Tests                 | Integration Tests               |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------- | ------------------------------- |
| [react/async-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/react/async-guards/tests)   | `router.test.ts` (7 tests) | `components.test.tsx` (3 tests) |
| [preact/async-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/async-guards/tests) | `router.test.ts` (7 tests) | `components.test.tsx` (3 tests) |
| [solid/async-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/async-guards/tests)   | `router.test.ts` (7 tests) | `components.test.tsx` (3 tests) |
| [vue/async-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/async-guards/tests)       | `router.test.ts` (7 tests) | `components.test.ts` (3 tests)  |
| [svelte/async-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/async-guards/tests) | `router.test.ts` (7 tests) | `components.test.ts` (3 tests)  |

The auth-guards examples add patterns not covered by combined or async-guards: `forwardTo` redirect testing, logout flow (reverse route tree swap), 404 after route tree change, and the return after sign-in — a signed-out visitor sent to the login page with the address in `?returnTo`, and the page reopened after it.

|                                                                                                                      | Unit Tests                  | Integration Tests               |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------- |
| [react/auth-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/react/auth-guards/tests)   | `router.test.ts` (17 tests) | `components.test.tsx` (4 tests) |
| [preact/auth-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/auth-guards/tests) | `router.test.ts` (17 tests) | `components.test.tsx` (4 tests) |
| [solid/auth-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/auth-guards/tests)   | `router.test.ts` (17 tests) | `components.test.tsx` (4 tests) |
| [vue/auth-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/auth-guards/tests)       | `router.test.ts` (17 tests) | `components.test.ts` (4 tests)  |
| [svelte/auth-guards](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/auth-guards/tests) | `router.test.ts` (17 tests) | `components.test.ts` (4 tests)  |

The dynamic-routes examples add patterns not covered by other scenarios: incremental `add()` / `remove()`, nested children management, and feature flag toggles.

|                                                                                                                        | Unit Tests                 | Integration Tests               |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------- |
| [react/dynamic-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/react/dynamic-routes/tests)   | `router.test.ts` (6 tests) | `components.test.tsx` (2 tests) |
| [preact/dynamic-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/dynamic-routes/tests) | `router.test.ts` (6 tests) | `components.test.tsx` (2 tests) |
| [solid/dynamic-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/dynamic-routes/tests)   | `router.test.ts` (6 tests) | `components.test.tsx` (2 tests) |
| [vue/dynamic-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/dynamic-routes/tests)       | `router.test.ts` (6 tests) | `components.test.ts` (2 tests)  |
| [svelte/dynamic-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/dynamic-routes/tests) | `router.test.ts` (6 tests) | `components.test.ts` (2 tests)  |

The nested-routes examples add patterns not covered by other scenarios: nested `RouteView` rendering, submenu appearance, active class on ancestor links, and breadcrumbs via `getChain()`.

|                                                                                                                          | Unit Tests                 | Integration Tests                |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------- | -------------------------------- |
| [react/nested-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/react/nested-routes/tests)   | `router.test.ts` (4 tests) | `components.test.tsx` (10 tests) |
| [preact/nested-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/nested-routes/tests) | `router.test.ts` (4 tests) | `components.test.tsx` (10 tests) |
| [solid/nested-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/nested-routes/tests)   | `router.test.ts` (4 tests) | `components.test.tsx` (10 tests) |
| [vue/nested-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/nested-routes/tests)       | `router.test.ts` (4 tests) | `components.test.ts` (10 tests)  |
| [svelte/nested-routes](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/nested-routes/tests) | `router.test.ts` (4 tests) | `components.test.ts` (10 tests)  |

The error-handling examples add patterns not covered by other scenarios: `try/catch` with `RouterError`, custom error logger plugin (`onTransitionError` / `onTransitionCancel`), and fire-and-forget navigation.

|                                                                                                                        | Unit Tests                 | Integration Tests               |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------- |
| [react/error-handling](https://github.com/greydragon888/real-router/tree/master/examples/web/react/error-handling/tests)   | `router.test.ts` (7 tests) | `components.test.tsx` (3 tests) |
| [preact/error-handling](https://github.com/greydragon888/real-router/tree/master/examples/web/preact/error-handling/tests) | `router.test.ts` (7 tests) | `components.test.tsx` (3 tests) |
| [solid/error-handling](https://github.com/greydragon888/real-router/tree/master/examples/web/solid/error-handling/tests)   | `router.test.ts` (7 tests) | `components.test.tsx` (3 tests) |
| [vue/error-handling](https://github.com/greydragon888/real-router/tree/master/examples/web/vue/error-handling/tests)       | `router.test.ts` (7 tests) | `components.test.ts` (3 tests)  |
| [svelte/error-handling](https://github.com/greydragon888/real-router/tree/master/examples/web/svelte/error-handling/tests) | `router.test.ts` (7 tests) | `components.test.ts` (3 tests)  |

These tests are part of the CI pipeline and always reflect the current API.

Run any example's tests:

```bash
cd examples/web/react/combined
pnpm test
```
