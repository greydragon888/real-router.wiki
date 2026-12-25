# RouterErrorBoundary

## 1. Overview

- **Name**: `RouterErrorBoundary`
- **Purpose**: Declarative error handling for navigation errors. Shows a fallback **alongside** children (not instead of) when a navigation error occurs.
- **When to use**: When you want to display navigation errors (guard rejections, route not found, and other transition errors) without imperative `try/catch` around every `router.navigate()` call.
- **Availability**: `@real-router/react` (React 18+, also `@real-router/react/legacy`), `@real-router/preact`, `@real-router/solid`, `@real-router/vue`, `@real-router/svelte`, `@real-router/angular`.

Unlike React's built-in `ErrorBoundary`, `RouterErrorBoundary` catches **asynchronous** navigation errors that don't propagate through the render tree — promise rejections from `router.navigate()` and guard failures that happen outside the component lifecycle.

## 2. Import and Basic Usage

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```tsx
// React
import { RouterErrorBoundary } from "@real-router/react";
// React 18+
import { RouterErrorBoundary } from "@real-router/react/legacy";

// Preact
import { RouterErrorBoundary } from "@real-router/preact";

// Solid
import { RouterErrorBoundary } from "@real-router/solid";

// Vue
import { RouterErrorBoundary } from "@real-router/vue";

// Svelte
import { RouterErrorBoundary } from "@real-router/svelte";

// Angular
import { RouterErrorBoundary } from "@real-router/angular";
```

### Basic Usage (React / Preact)

```tsx
import { RouterError } from "@real-router/core";
import { RouterErrorBoundary } from "@real-router/react";

function Navigation() {
  return (
    <RouterErrorBoundary
      fallback={(error, resetError) => (
        <div className="toast">
          Navigation failed: {error instanceof RouterError ? error.code : error.name}
          <button onClick={resetError}>Dismiss</button>
        </div>
      )}
    >
      <Link routeName="protected">Go to Protected</Link>
      <Link routeName="dashboard">Go to Dashboard</Link>
    </RouterErrorBoundary>
  );
}
```

When a `<Link>` triggers a navigation that fails (e.g., a guard returns `false`), the fallback appears alongside the links. The links remain interactive.

## 3. Props

| Prop       | Type                                                                             | Required | Description                                                                           |
| ---------- | -------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------- |
| `children` | `ReactNode`                                                                      | Yes      | Content to render. Remains visible even when an error occurs.                         |
| `fallback` | `(error: RouterError \| Error, resetError: () => void) => ReactNode`             | Yes      | Renders error UI alongside children. Receives the error and a function to dismiss it. |
| `onError`  | `(error: RouterError \| Error, toRoute: State \| null, fromRoute: State \| null) => void` | No       | Side-effect callback for logging or analytics. Called once per error occurrence.      |

`error` is the object the navigation's promise rejects with. A refusal of the router's own is a [`RouterError`](./RouterError) with a `code`. An error that a guard or a `forwardTo` callback throws arrives as it was thrown, so ask for its class before you read its fields: `error instanceof RouterError`, or `error instanceof AuthError` for a class of your own.

## 4. Children

- **Type**: `ReactNode`
- **Description**: Any content — links, forms, navigation menus. Children remain mounted and interactive when an error is showing. The fallback renders in addition to children, not instead of them.

```tsx
<RouterErrorBoundary fallback={(error) => <Toast message={error.message} />}>
  <nav>
    <Link routeName="home">Home</Link>
    <Link routeName="admin">Admin</Link>
  </nav>
</RouterErrorBoundary>
```

## 5. Behavior

### Auto-Reset on Successful Navigation

The error clears automatically on the next successful navigation:

1. User clicks "Go to Protected" — guard rejects — fallback appears
2. User clicks "Go to Dashboard" — navigation succeeds — fallback disappears

No manual intervention needed for the common case.

### Manual Reset

The `resetError` callback lets users dismiss the error without navigating:

```tsx
<RouterErrorBoundary
  fallback={(error, resetError) => (
    <div className="alert">
      {error instanceof RouterError ? error.code : error.name}
      <button onClick={resetError}>×</button>
    </div>
  )}
>
  <Link routeName="protected">Go to Protected</Link>
</RouterErrorBoundary>
```

After dismissal, the same error type can appear again (e.g., clicking the same protected link). This works correctly even with cached error instances thanks to version-based tracking.

### onError Callback

Use `onError` for side-effects that should not affect the UI:

```tsx
<RouterErrorBoundary
  fallback={(error) => <Toast message={error.message} />}
  onError={(error, toRoute, fromRoute) => {
    analytics.track("navigation_error", {
      code: error instanceof RouterError ? error.code : error.name,
      to: toRoute?.name,
      from: fromRoute?.name,
    });
  }}
>
  {children}
</RouterErrorBoundary>
```

`onError` fires once per error occurrence, not on every re-render. The callback reference can be an inline arrow function — it's stored in a `useRef` internally to avoid stale closures.

**StrictMode note:** In development, React calls effects twice on mount. `onError` may fire twice for the same error in development mode. This does not happen in production.

## 6. Events Captured

`RouterErrorBoundary` subscribes to `onTransitionError` events from the router:

| Error                  | Trigger                               | Captured?        |
| ---------------------- | ------------------------------------- | ---------------- |
| `CANNOT_ACTIVATE`      | Activation guard refuses (not `true`) | Yes              |
| `CANNOT_DEACTIVATE`    | Deactivation guard refuses (not `true`) | Yes            |
| The error itself       | A guard, a `forwardTo` callback or other code the navigation runs throws, or a path param is missing | Yes |
| `ROUTE_NOT_FOUND`      | Navigate to unknown route name        | Yes              |
| `SAME_STATES`          | Navigate to the current path          | Yes              |
| `CANCELLED` | New navigation replaces in-flight one | No (normal flow) |

The fallback also shows for a navigation that fails before its transition starts. If its target is not known by then — an unknown route name, `navigateToDefault()` with no default route, a `forwardTo` callback that throws, a missing path param — `onError` gets `null` for `toRoute`.

## 7. Scope

All `RouterErrorBoundary` components on a page share the same error source — they all react to the same router events. There is no scoping to "only errors from `<Link>` components inside me."

This is an architectural property of the router: navigation is global, so navigation errors are global. If you need per-action error handling, use imperative `try/catch` with `router.navigate()`.

## 8. Dependencies and Context

### Required Providers

| Provider         | Required | Description                                   |
| ---------------- | -------- | --------------------------------------------- |
| `RouterProvider` | Yes      | For accessing the router instance via context |

### Internal Mechanism

`RouterErrorBoundary` subscribes to `createDismissableError` from `@real-router/sources` — a per-router cached wrapper around `getErrorSource` with integrated `dismissedVersion` state and a `resetError` callback exposed inside the snapshot. Multiple error boundaries on the same router share one subscription; the underlying error source subscribes eagerly so no events are missed between mount and the first render.

Every framework adapter bridges this source through its standard external-store primitive (`useSyncExternalStore` for React/Preact, `createSignalFromSource` for Solid, `useRefFromSource` for Vue, `createReactiveSource` for Svelte, `sourceToSignal` for Angular). The dismissal state lives in the shared source — no local state in each boundary.

## 9. Usage Examples

### Basic: Toast on Guard Rejection

```tsx
import { RouterError } from "@real-router/core";
import { RouterErrorBoundary, Link } from "@real-router/react";

function Navigation() {
  return (
    <RouterErrorBoundary
      fallback={(error, resetError) => (
        <div className="error-toast">
          {error instanceof RouterError ? error.code : error.name}
          <button onClick={resetError}>×</button>
        </div>
      )}
    >
      <nav>
        <Link routeName="home">Home</Link>
        <Link routeName="admin">Admin (guarded)</Link>
      </nav>
    </RouterErrorBoundary>
  );
}
```

### With Analytics

```tsx
<RouterErrorBoundary
  fallback={(error, resetError) => (
    <div className="toast">
      Navigation failed: {error instanceof RouterError ? error.code : error.name}
      <button onClick={resetError}>Dismiss</button>
    </div>
  )}
  onError={(error, toRoute, fromRoute) => {
    analytics.track("navigation_error", {
      code: error instanceof RouterError ? error.code : error.name,
      to: toRoute?.name,
      from: fromRoute?.name,
    });
  }}
>
  <AppNavigation />
</RouterErrorBoundary>
```

### Inline Error Display

```tsx
// `AuthError` is your own class: the guard of "protected" throws it
function ProtectedSection() {
  return (
    <RouterErrorBoundary
      fallback={(error) => (
        <p className="error-message">
          Cannot navigate: {error instanceof AuthError ? "sign in first" : error.message}
        </p>
      )}
    >
      <Link routeName="protected.dashboard">Dashboard</Link>
      <Link routeName="protected.settings">Settings</Link>
    </RouterErrorBoundary>
  );
}
```

### Anti-patterns

```tsx
// Don't use RouterErrorBoundary outside RouterProvider
function Bad() {
  return (
    <RouterErrorBoundary fallback={(err) => <div>{err.message}</div>}>
      <Link routeName="home">Home</Link>
    </RouterErrorBoundary>
  ); // Error: requires RouterProvider
}

// Wrap in RouterProvider
function Good() {
  return (
    <RouterProvider router={router}>
      <RouterErrorBoundary fallback={(err) => <div>{err.message}</div>}>
        <Link routeName="home">Home</Link>
      </RouterErrorBoundary>
    </RouterProvider>
  );
}
```

```tsx
import { RouterError } from "@real-router/core";

// Don't expect RouterErrorBoundary to scope errors to its children
// All instances on the page receive the same navigation errors
function Bad() {
  return (
    <>
      <RouterErrorBoundary fallback={(err) => <div>Section A: {err.message}</div>}>
        <Link routeName="a">Section A</Link>
      </RouterErrorBoundary>
      <RouterErrorBoundary fallback={(err) => <div>Section B: {err.message}</div>}>
        <Link routeName="b">Section B</Link>
      </RouterErrorBoundary>
      {/* Both fallbacks show when any navigation fails */}
    </>
  );
}

// For per-action error handling, use router.navigate() directly
function Good() {
  const router = useRouter();
  const [error, setError] = useState<RouterError | null>(null);

  const handleClick = async () => {
    try {
      await router.navigate("protected");
    } catch (err) {
      if (!(err instanceof RouterError)) throw err;
      setError(err);
    }
  };

  return (
    <>
      {error && <div>{error.code}</div>}
      <button onClick={handleClick}>Go to Protected</button>
    </>
  );
}
```

## 10. Related Components

| Component/Hook   | Relationship                                                            |
| ---------------- | ----------------------------------------------------------------------- |
| `Link`           | Navigation component that triggers errors `RouterErrorBoundary` catches |
| `RouterProvider` | Required provider                                                       |
| `useRouter`      | Alternative: imperative navigation with `try/catch`                     |

## 11. Framework Examples

### React and Preact

JSX with a `fallback` render prop:

```tsx
import { RouterError } from "@real-router/core";
import { RouterErrorBoundary, Link } from "@real-router/react";
// or: import { RouterErrorBoundary, Link } from "@real-router/preact";

function Navigation() {
  return (
    <RouterErrorBoundary
      fallback={(error, resetError) => (
        <div className="error-toast">
          {error instanceof RouterError ? error.code : error.name}
          <button onClick={resetError}>×</button>
        </div>
      )}
    >
      <nav>
        <Link routeName="home">Home</Link>
        <Link routeName="admin">Admin (guarded)</Link>
      </nav>
    </RouterErrorBoundary>
  );
}
```

### Solid

JSX with `props.fallback` — remember not to destructure props:

```tsx
import { RouterError } from "@real-router/core";
import { RouterErrorBoundary, Link } from "@real-router/solid";

function Navigation() {
  return (
    <RouterErrorBoundary
      fallback={(error, resetError) => (
        <div class="error-toast">
          {error instanceof RouterError ? error.code : error.name}
          <button onClick={resetError}>×</button>
        </div>
      )}
    >
      <nav>
        <Link routeName="home">Home</Link>
        <Link routeName="admin">Admin (guarded)</Link>
      </nav>
    </RouterErrorBoundary>
  );
}
```

### Vue

> **`fallback` is a render-function prop, not a `<template #fallback>` slot.** The component invokes `props.fallback(error, resetError)` inside `setup()`; passing it as a slot triggers a Vue "Missing required prop: fallback" warning and renders nothing. Children always go into the `default` slot and remain mounted; the fallback is appended only while an error is active.

`onError` returns `unknown` here, not `void` as in the props table above: a throw or a rejection of what it returns reaches Vue's error pipeline ([Vue Integration → Handler Errors](./Vue-Integration#handler-errors)).

With `h()` only:

```typescript
import { defineComponent, h } from "vue";
import { RouterErrorBoundary, Link } from "@real-router/vue";
import { RouterError } from "@real-router/core";

const Navigation = defineComponent({
  setup() {
    const errorFallback = (error: RouterError | Error, resetError: () => void) =>
      h("div", { class: "error-toast" }, [
        error instanceof RouterError ? error.code : error.name,
        h("button", { onClick: resetError }, "×"),
      ]);

    return () =>
      h(
        RouterErrorBoundary,
        {
          fallback: errorFallback,
          onError: (error, toRoute, fromRoute) => {
            console.error(error.message, toRoute?.name, fromRoute?.name);
          },
        },
        {
          default: () => [
            h(Link, { routeName: "home" }, { default: () => "Home" }),
            h(Link, { routeName: "admin" }, { default: () => "Admin" }),
          ],
        },
      );
  },
});
```

SFC template — `fallback` passed as a prop (defined in `<script setup>` as a render function):

```vue
<template>
  <RouterErrorBoundary :fallback="errorFallback" :onError="handleError">
    <nav>
      <Link routeName="home">Home</Link>
      <Link routeName="admin">Admin (guarded)</Link>
    </nav>
  </RouterErrorBoundary>
</template>

<script setup lang="ts">
import { h } from "vue";
import { RouterErrorBoundary, Link } from "@real-router/vue";
import { RouterError } from "@real-router/core";

function errorFallback(error: RouterError | Error, resetError: () => void) {
  return h("div", { class: "error-toast" }, [
    error instanceof RouterError ? error.code : error.name,
    h("button", { onClick: resetError }, "×"),
  ]);
}

function handleError(error: RouterError | Error) {
  console.error("Navigation error:", error);
}
</script>
```

### Svelte

Named snippet `{#snippet fallback(error, resetError)}`:

```svelte
<script lang="ts">
  import { RouterError } from "@real-router/core";
  import { RouterErrorBoundary, Link } from "@real-router/svelte";
</script>

<RouterErrorBoundary>
  {#snippet fallback(error, resetError)}
    <div class="error-toast">
      {error instanceof RouterError ? error.code : error.name}
      <button onclick={resetError}>×</button>
    </div>
  {/snippet}

  <nav>
    <Link routeName="home">Home</Link>
    <Link routeName="admin">Admin (guarded)</Link>
  </nav>
</RouterErrorBoundary>
```

### Angular

Template with `[errorTemplate]` input and `ng-template`:

```html
<!-- Angular -->
<router-error-boundary [errorTemplate]="errTpl" (onError)="handleError($event.error)">
  <a realLink routeName="protected">Go to Protected</a>
</router-error-boundary>
<ng-template #errTpl let-error let-reset="resetError">
  <div class="toast">
    {{ labelOf(error) }} <button (click)="reset()">Dismiss</button>
  </div>
</ng-template>
```

```typescript
import { Component } from "@angular/core";
import { RouterErrorBoundary, RealLink } from "@real-router/angular";
import { RouterError } from "@real-router/core";

@Component({
  selector: "app-navigation",
  imports: [RouterErrorBoundary, RealLink],
  template: `<!-- see template above -->`,
})
export class NavigationComponent {
  labelOf(error: RouterError | Error): string {
    return error instanceof RouterError ? error.code : error.name;
  }

  handleError(error: RouterError | Error): void {
    console.error("Navigation error:", this.labelOf(error));
  }
}
```

## 12. See Also

- [Link](./Link) — Navigation component that works with RouterErrorBoundary
- [RouterError](./RouterError) — Error class with typed codes
- [Error Codes Reference](./error-codes) — Full list of error codes
- [createDismissableError](./sources-package#createdismissableerrorrouter) — Shared cached error source with integrated dismissal state used internally by `RouterErrorBoundary`
- [getErrorSource](./sources-package#createerrorsourcerouter--geterrorsourcerouter) — Underlying raw error source
- [navigate](./navigate) — Imperative navigation with `try/catch` as an alternative
- [guards](./guards) — Guard rejections are the most common trigger for navigation errors
