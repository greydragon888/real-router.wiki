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
3. Initial page load is skipped (no focus steal) — the commit of `start()` on a router that has committed nothing when the announcer is created, whether the provider mounts before or after `start()`; a `start()` after `stop()` changes the page without a load and is announced. The commit that [completes hydration](./SSR-Hydration#completing-hydration) on the page the server rendered belongs to the load and is skipped too; one that moves to another page is announced

Works identically across all 6 framework adapters (React, Preact, Solid, Vue, Svelte, Angular).

## How It Works

### Announcement

On each route change, a singleton DOM element (appended to `document.body`) updates its text content:

```
"Navigated to [h1 text | document.title | route.name | pathname]"
```

Text resolution priority:

1. Custom `getAnnouncementText` callback (via the `announceNavigation` options, or Angular's `<navigation-announcer>`)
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
customize the announcement:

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

Both are read when a page is announced, not when the provider mounts. The function can
read the state of the component that renders the provider, such as the current language:
after a language switch the next page is announced in the new one.

The adapters build the announcer with `createRouteAnnouncer`, an internal utility of `shared/dom-utils`. No package exports it, so the [`announceNavigation` options](#customizing-the-announcement-text) (or Angular's `<navigation-announcer>` inputs) are how you configure it.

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
| Initial load     | Skipped          | The `start()` commit of a router with no state when the announcer is created, and the commit that completes hydration on the server's page; preserves standard browser behavior on first render. A restart is announced |
| Auto-clear       | 7s + dedup reset | Clears text AND resets dedup — same text re-announces after 7s  |
| Destroy safety   | `isDestroyed`    | Pending rAF callbacks don't execute after `destroy()`           |
| Internal routes  | Filtered         | `@@router/UNKNOWN_ROUTE` → falls through to `location.pathname` |

## Relationship to Scroll Restoration

A11y and scroll restoration are orthogonal. Each is opted into independently on `RouterProvider`:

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

- `createRouteAnnouncer` moves focus to `<h1>` with `preventScroll: true` — it does **not** scroll the page.
- `createScrollRestoration` calls `scrollIntoView()` for an anchor (`#hash`) or `window.scrollTo()` to restore a position — neither touches focus state.
- Both utilities use `requestAnimationFrame` to wait for the framework to commit the DOM, but their timing is not synchronised with each other.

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
