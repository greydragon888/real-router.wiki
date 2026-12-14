# View Transitions

> Opt-in DOM-layer integration with the browser's [View Transitions API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transitions_API). Ships with every framework adapter as a `RouterProvider` prop (or `provideRealRouter` option in Angular).

## Why This Is Not a Plugin

Real-router's core is DOM-agnostic — it produces `{ name, params, search, path }` states, not DOM side-effects. `document.startViewTransition()` is a DOM concern, so the integration lives in `shared/dom-utils/createViewTransitions.ts` alongside `createRouteAnnouncer` and `createScrollRestoration`. The routing-layer inputs it needs (leave Promise, post-commit subscription) are part of the public router contract — `subscribeLeave` + `subscribe` — so a plugin would duplicate channels that already exist.

This parallels the layered architecture: **routing = identity**, **view adapters = DOM**.

## Opt In

### React / Preact / Solid

```tsx
<RouterProvider router={router} viewTransitions>
  {/* ... */}
</RouterProvider>
```

### Svelte

```svelte
<RouterProvider {router} viewTransitions>
  <!-- ... -->
</RouterProvider>
```

### Vue

```vue
<RouterProvider :router="router" :view-transitions="true">
  <!-- ... -->
</RouterProvider>
```

### Angular

```ts
import { provideRealRouter } from "@real-router/angular";

bootstrapApplication(AppComponent, {
  providers: [
    provideRealRouter(router, { viewTransitions: true }),
  ],
});
```

The prop is a boolean: utility is either enabled or no-op. It takes no options — customisation is pure CSS.

## Browser Support

`document.startViewTransition()` is required:

| Browser | Support |
| --- | --- |
| Chrome / Edge / Opera | 111+ |
| Safari | 18+ |
| Firefox | 144+ |

When the API is unavailable (older browsers, SSR, jsdom), `createViewTransitions` returns a no-op `{ destroy }` instance and the integration silently degrades. Navigations still work; they just don't animate.

## How It Works

```
router.navigate("about")
    │
    ▼
subscribeLeave fires (sync) →
    1. Open document.startViewTransition() — browser captures OLD DOM snapshot
    2. Return Promise to router (router awaits before commit)
    │
    ▼
Browser invokes updateCallback (next task) → Promise resolves →
router commits new state, framework re-renders new DOM
    │
    ▼
subscribe fires (TRANSITION_SUCCESS) →
    setTimeout(0) → resolve VT deferred → browser captures NEW DOM snapshot
    │
    ▼
Browser animates between old and new pseudo-elements
(::view-transition-old / ::view-transition-new)
```

The `setTimeout(0)` in the success path is **load-bearing**: while VT is in its `update-callback-called` phase, Chromium suppresses `requestAnimationFrame`. Using `rAF` would deadlock until VT aborts with `TimeoutError` after 4 s. `setTimeout` runs on the task queue independent of the rendering pipeline.

The commit that [completes hydration](./SSR-Hydration#completing-hydration) on the page the server rendered runs no transition: it belongs to the page load. One that moves to another page runs one, as any navigation does.

## CSS Customisation

All animation is pure CSS via VT pseudo-elements. The default browser behaviour is a 250 ms cross-fade.

### Basic per-route timing

```css
::view-transition-old(root),
::view-transition-new(root) {
  animation-duration: 600ms;
  animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
}
```

### Hero morph between routes

Pair an element on the source page with its counterpart on the destination using identical `view-transition-name`:

```tsx
// On products page
<img className="thumb" style={{ viewTransitionName: "hero" }} />

// On product-detail page
<img className="cover" style={{ viewTransitionName: "hero" }} />
```

The browser FLIP-morphs them automatically.

### Direction-aware slides

Combine with `state.context.browser.direction` (from `@real-router/browser-plugin`) or the `data-nav-direction` attribute set by `createDirectionTracker`, which every adapter exports — see [Routing Animations → Direction tracker](./Routing-Animations#direction-tracker).

```css
html[data-nav-direction="forward"] ::view-transition-old(root) {
  animation: slide-out-left 0.5s ease;
}
html[data-nav-direction="forward"] ::view-transition-new(root) {
  animation: slide-in-right 0.5s ease;
}
html[data-nav-direction="back"] ::view-transition-old(root) {
  animation: slide-out-right 0.5s ease;
}
html[data-nav-direction="back"] ::view-transition-new(root) {
  animation: slide-in-left 0.5s ease;
}
```

## Reactivity

| Adapter | `viewTransitions` reactive? |
| --- | --- |
| React / Preact | Reactive — `useEffect` recreates utility when prop toggles |
| Solid | Read once on mount — toggling at runtime requires unmount/remount of `RouterProvider` |
| Vue | Reactive — `watch` recreates utility when ref toggles |
| Svelte | Reactive — `$effect` recreates utility when prop toggles |
| Angular | Bootstrap-time snapshot — toggling requires re-bootstrap |

## Angular-Specific Tick

The Angular adapter installs an additional `router.subscribe` listener that calls `applicationRef.tick()` synchronously **before** the VT utility resolves its deferred. Angular's zoneless change detection is `rAF`-driven and is therefore blocked while VT sits in `update-callback-called`. Without a forced synchronous tick, the new DOM is not committed when the browser captures the new snapshot, so old and new snapshots end up identical and animations finish in ~0 ms with no visible work. Subscribers fire in registration order, so this listener runs before the VT utility's own subscriber.

## Reduced Motion

The utility itself does not honour `prefers-reduced-motion` — that's a CSS concern. Add the standard guard in your stylesheet:

```css
@media (prefers-reduced-motion: reduce) {
  ::view-transition-group(*),
  ::view-transition-old(*),
  ::view-transition-new(*) {
    animation-duration: 0s !important;
  }
}
```

## Lifecycle & Teardown

- **Created** when the `viewTransitions` prop is set / the option is `true`.
- **Destroyed** when the prop toggles back to `false`, the `RouterProvider` unmounts, or `provideRealRouter`'s injection context is destroyed (Angular).
- **`destroy()` skips any in-flight VT** via `currentVT?.skipTransition?.()`. No animation leaks across unmount.

The utility unsubscribes both router listeners (`subscribeLeave` + `subscribe`) on destroy.

## Coordinating With Animation Libraries

`createViewTransitions` is one strategy among several. The monorepo ships four first-class animation example sets per adapter (`examples/web/<adapter>/animation-examples/`):

| Recipe | Mechanism | When to use |
| --- | --- | --- |
| `view-transitions/` | Browser View Transitions API (this page) | Modern browsers, free hero morph + crossfade, smallest code |
| `route-animations/` | Centralised CSS-classes via `useRouteExit` + manual WAAPI for FLIP | Cross-browser, custom timing per route, full control |
| `page-animations/` | Distributed `useRouteAnimation` per page | Encapsulated entry/exit per route, no cross-page coordination |
| `motion-animations/` | Library-driven (`motion` / Vue `<Transition>` / Svelte `transition:fly` / signals) | Library ergonomics, declarative |

All four use `useRouteExit` for router-coordinated leave timing — the router awaits the Promise before committing. View Transitions is the simplest of the four when modern-browser support is acceptable.

## See Also

- [Routing Animations](./Routing-Animations) — overview of all four routing-animation patterns + decision matrix
- [RouterProvider](./RouterProvider) — the integration prop
- [useRouteExit](./useRouteExit) — router-coordinated leave hook (general-purpose)
- [useRouteEnter](./useRouteEnter) — router-coordinated mount hook
- [Scroll Restoration](./Scroll-Restoration) — sibling DOM utility with same adapter pattern
- [Browser Plugin](./browser-plugin) — `state.context.browser.direction` for direction-aware animations
