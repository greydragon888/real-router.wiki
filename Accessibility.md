# Accessibility (A11y)

## Overview

Real-Router provides opt-in WCAG-compliant accessibility support for screen reader users. When a route changes in an SPA, screen reader users have no indication that the page content updated. The `announceNavigation` prop on `RouterProvider` solves this.

## Quick Start

```tsx
<RouterProvider router={router} announceNavigation>
  <App />
</RouterProvider>
```

When enabled:

1. A visually hidden `aria-live="assertive"` region announces each navigation
2. Focus moves to the first `<h1>` on the new page
3. Initial page load is skipped (no focus steal)

Works identically across all 6 framework adapters (React, Preact, Solid, Vue, Svelte, Angular).

## How It Works

### Announcement

On each route change, a singleton DOM element (appended to `document.body`) updates its text content:

```
"Navigated to [h1 text | document.title | route.name | pathname]"
```

Text resolution priority:

1. Custom `getAnnouncementText` callback (via the `announceNavigation` options or `createRouteAnnouncer`)
2. First `<h1>` element's text content
3. `document.title`
4. Current route name (e.g., `"users.profile"`)
5. `location.pathname`

### Focus Management

After announcing, focus moves to the first `<h1>` element:

- `tabindex="-1"` is set programmatically (does not enter tab order)
- Existing `tabindex` is preserved
- `focus({ preventScroll: true })` prevents unwanted scroll jumps

### Timing

- **Double `requestAnimationFrame`** ensures the framework has committed DOM updates
- **Safari 100ms delay** — Safari requires the live region to exist briefly before it announces
- **Auto-clear after 7 seconds** — prevents stale re-reads

### Deduplication

Navigating to the same text (e.g., same page refresh) does not re-announce.

## Framework Examples

### React / Preact

```tsx
import { RouterProvider } from "@real-router/react";

<RouterProvider router={router} announceNavigation>
  <App />
</RouterProvider>;
```

### Solid

```tsx
import { RouterProvider } from "@real-router/solid";

<RouterProvider router={router} announceNavigation>
  <App />
</RouterProvider>;
```

### Vue

```ts
import { RouterProvider } from "@real-router/vue";
import { h } from "vue";

h(RouterProvider, { router, announceNavigation: true }, () => [h(App)]);
```

### Svelte

```svelte
<script>
  import { RouterProvider } from "@real-router/svelte";
</script>

<RouterProvider {router} announceNavigation>
  <App />
</RouterProvider>
```

### Angular

Angular uses a standalone `<navigation-announcer>` component instead of a provider-level prop:

```typescript
import { Component } from "@angular/core";
import { NavigationAnnouncer } from "@real-router/angular";

@Component({
  selector: "app-root",
  imports: [NavigationAnnouncer],
  template: `
    <navigation-announcer />
    <!-- rest of your app -->
  `,
})
export class AppComponent {}
```

## Customizing the Announcement Text

`announceNavigation` accepts `boolean | RouteAnnouncerOptions`. Pass an object to
customize the announcement without dropping down to `createRouteAnnouncer`:

| Option                | Type                       | Default           | Description                                                                                                 |
| --------------------- | -------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------- |
| `prefix`              | `string`                   | `"Navigated to "` | Prefix prepended to the resolved text                                                                     |
| `getAnnouncementText` | `(route: State) => string` | —                 | Full custom text. Falls back to the default `h1 → title → route-name` chain when it returns `""` or throws |

### React / Preact / Solid

```tsx
<RouterProvider
  router={router}
  announceNavigation={{
    getAnnouncementText: (route) => `Now on the ${route.name} page`,
  }}
>
  <App />
</RouterProvider>
```

### Vue

```ts
h(
  RouterProvider,
  {
    router,
    announceNavigation: {
      getAnnouncementText: (route) => `Now on the ${route.name} page`,
    },
  },
  () => [h(App)],
);
```

### Svelte

```svelte
<RouterProvider
  {router}
  announceNavigation={{
    getAnnouncementText: (route) => `Now on the ${route.name} page`,
  }}
>
  <App />
</RouterProvider>
```

### Angular

The `<navigation-announcer>` component exposes `[prefix]` and `[getAnnouncementText]` signal inputs:

```typescript
@Component({
  imports: [NavigationAnnouncer],
  template: `<navigation-announcer [getAnnouncementText]="announce" />`,
})
export class AppComponent {
  announce = (route: State): string => `Now on the ${route.name} page`;
}
```

`getAnnouncementText` overrides the whole resolution chain; `prefix` only replaces
the `"Navigated to "` lead while keeping the `h1 → title → route-name` fallback.

## Advanced: `createRouteAnnouncer`

For manual lifecycle control — or to wire an announcer outside `RouterProvider` — use `createRouteAnnouncer` directly. For custom text alone, prefer the [`announceNavigation` options](#customizing-the-announcement-text) above:

```typescript
import { createRouteAnnouncer } from "dom-utils";

const announcer = createRouteAnnouncer(router, {
  prefix: "Перешли на ",
  getAnnouncementText: (route) => `Page: ${route.name}`,
});

// Later:
announcer.destroy();
```

### Options

| Option                | Type                       | Default           | Description                                                                                   |
| --------------------- | -------------------------- | ----------------- | --------------------------------------------------------------------------------------------- |
| `prefix`              | `string`                   | `"Navigated to "` | Prefix prepended to the announcement text                                                     |
| `getAnnouncementText` | `(route: State) => string` | —                 | Custom text callback. When provided, overrides the default h1 → title → name → pathname chain |

## Design Decisions

Based on research from [@reach/router](https://reach.tech/router/accessibility), [Gatsby RouteAnnouncer](https://www.gatsbyjs.com/blog/2020-02-10-accessible-client-side-routing-improvements/) (Fable Tech Labs user research, 2019), and [@react-aria LiveAnnouncer](https://react-spectrum.adobe.com/react-aria/):

| Decision         | Choice           | Rationale                                                       |
| ---------------- | ---------------- | --------------------------------------------------------------- |
| Live region mode | `assertive`      | Route change is a context switch, not a background update       |
| No `role`        | Omitted          | `role="log"` has implicit `polite`, conflicts with `assertive`  |
| Focus target     | `<h1>`           | Fable user research: "Best experience — saves time"             |
| Focus timing     | With announce    | Focus only moves when announcement happens — not on dedup/delay |
| Singleton        | Single element   | No wrapper div — one `<div>` with sr-only styles + aria-live    |
| Timing           | Double rAF       | Ensures framework has committed DOM before reading `<h1>`       |
| Initial load     | Skipped          | Preserves standard browser behavior on first render             |
| Auto-clear       | 7s + dedup reset | Clears text AND resets dedup — same text re-announces after 7s  |
| Destroy safety   | `isDestroyed`    | Pending rAF callbacks don't execute after `destroy()`           |
| Internal routes  | Filtered         | `@@router/UNKNOWN_ROUTE` → falls through to `location.pathname` |

## Relationship to Scroll Restoration

A11y и scroll restoration работают ортогонально. Обе фичи подключаются независимо через `RouterProvider`:

```tsx
<RouterProvider
  router={router}
  announceNavigation
  scrollRestoration={{ mode: "restore" }}
>
  <App />
</RouterProvider>
```

Interaction notes:

- `createRouteAnnouncer` moves focus to `<h1>` with `preventScroll: true` — **не** триггерит скролл страницы.
- `createScrollRestoration` вызывает `scrollIntoView()` для anchor'а (`#hash`) или `window.scrollTo()` для восстановления позиции — это **не** влияет на focus state.
- Обе утилиты используют `requestAnimationFrame` для задержки до commit'а DOM фреймворком, но таймингом не синхронизированы.

See [Scroll Restoration](./Scroll-Restoration) for full details.

## Comparison with Other Routers

|               | svelte-navigator | Real-Router                    |
| ------------- | ---------------- | ------------------------------ |
| Focus target  | Wrapper `<div>`  | `<h1>` (research-backed)       |
| Live region   | `polite`         | `assertive`                    |
| Opt-in        | Always on        | `announceNavigation` prop      |
| Customization | None             | `getAnnouncementText` callback |
| Frameworks    | Svelte only      | 6 frameworks                   |
| Status        | Abandoned        | Active                         |
