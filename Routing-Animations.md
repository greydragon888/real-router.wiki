# Routing Animations

> Four architectural patterns for animating route transitions, all coordinated through the router so URL and UI stay in lock-step.

## Why Router Coordination

In a typical "subscribe to route changes and play an animation" setup, the URL flips first and the animation plays after — the user briefly sees the new URL with the old DOM. Real-router fixes this through **promise-blocking `subscribeLeave`**: a listener can return a `Promise<void>` and the router awaits it before committing the new state. URL changes only after the exit animation finishes.

`await router.navigate("about")` resolves only after the user can see the new route. This invariant is the foundation all four recipes below build on.

The two primary primitives:

- **[`useRouteExit(handler, options?)`](./useRouteExit)** — wraps `router.subscribeLeave` with abort + same-route guards. Handler can return a `Promise` — router blocks on it.
- **[`useRouteEnter(handler, options?)`](./useRouteEnter)** — fires at mount and on each later navigation while mounted, with `{ route, previousRoute }`. Skip-initial built in.

(Angular: `injectRouteExit` / `injectRouteEnter`.)

## Four Approaches at a Glance

|                                       | `view-transitions/`                            | `route-animations/`                              | `page-animations/`                  | `motion-animations/`                                |
| ------------------------------------- | ---------------------------------------------- | ------------------------------------------------ | ----------------------------------- | --------------------------------------------------- |
| Mechanism                             | `document.startViewTransition()` + VT pseudos  | Centralised CSS `@keyframes` + `useRouteExit`    | Per-page `useRouteAnimation` hook   | Animation library (`motion` / `<Transition>` / etc.) |
| Router coordination                   | Promise blocks pipeline                        | Promise blocks pipeline                          | Promise blocks pipeline             | Promise blocks pipeline                              |
| Browser support                       | Chromium 111+, Safari 18+, Firefox 144+        | Every browser with CSS animations                | Every browser with CSS animations   | Every browser with WAAPI                             |
| Exit / entry timing                   | Always parallel crossfade                      | Sequential by default                            | Sequential per page                 | Sequential (`mode="wait"` / `mode="out-in"`)        |
| Per-route customisation               | Free via `view-transition-name`                | Free via `data-route-anim` attribute             | Per-page class names                | Single page-level transition                         |
| Hero morph between routes             | **Free** (matching VT names)                   | Manual via `getBoundingClientRect` + WAAPI       | Out of scope                        | **Free** (`layoutId` in motion-react)                |
| List FLIP                             | **Free**                                       | Manual (≈80 LOC ghost recipe)                    | Local FLIP via view-local hook      | **Free** in motion-react / library-dependent         |
| External dependency                   | None                                           | None                                             | None                                | `motion` (~38 KB min+gzip at start, ~18 KB on demand) / framework's transition primitive |
| Code size                             | ~30 LOC utility + ~120 LOC policy              | ~30 LOC helper + ~250-380 LOC across hooks       | ~120 LOC hook + per-page binding    | ~85-115 LOC App + per-element library props          |

## The Four Approaches

### 1. View Transitions API

Browser-driven via `document.startViewTransition()`. Smallest code, biggest browser support gap (Firefox 143- has no API). Hero morphs and persistent-shell crossfades come free via matching `view-transition-name` pairs.

```tsx
<RouterProvider router={router} viewTransitions>
  <App />
</RouterProvider>
```

```css
::view-transition-old(root),
::view-transition-new(root) {
  animation-duration: 600ms;
}
```

The `viewTransitions` prop wires up `createViewTransitions(router)` from `shared/dom-utils/` — see [View Transitions](./View-Transitions) for the full integration story (CSS hero morphs, direction-aware slides, Angular-specific tick).

### 2. Route Animations (centralised CSS recipe)

Cross-browser. Centralised animation factories called once at the top of `App` — each wraps `useRouteExit` with its own DOM recipe. Pages stay declarative — they only mark `[data-route-root]` / `[data-flip-key]` attributes; the factories find them via DOM queries.

```tsx
function App() {
  usePageAnimator();   // page-level fade/slide via [data-route-root]
  useHeroMorph();      // products ↔ products.detail FLIP
  useListFlip();       // sort/filter list reorder + ghost exits
  return <RouteView nodeName="">...</RouteView>;
}
```

Trade-off: pays ~250-380 LOC across three factories for what View Transitions does in two CSS rules. Reward: works in Firefox 143-, custom timing per route via `data-route-anim`, full router coordination, no rendering suppression during playback.

See `examples/web/<adapter>/animation-examples/route-animations/` for the full implementation across 6 adapters (React / Preact / Solid / Vue / Svelte / Angular).

### 3. Page Animations (distributed per-page hook)

Distributed: each page mounts `useRouteAnimation(ref, { entryClass, exitClass })` in its own component. The hook is built on `useRouteExit` + `useRouteEnter` and is route-agnostic — pages declare their own class names.

```tsx
function HomePage() {
  const ref = useRef<HTMLDivElement>(null);
  useRouteAnimation(ref, { entryClass: "fade-in", exitClass: "fade-out" });
  return <div ref={ref}>...</div>;
}
```

Encapsulated, simpler mental model, less boilerplate per new page after the hook exists. Trade-off: cross-page coordination needs shared state — hero morph between routes needs source-rect handoff that a per-page hook can't see.

See `examples/web/<adapter>/animation-examples/page-animations/`.

### 4. Motion Animations (library-driven)

Router-coordinated via an animation library: `motion` (React/Preact), Vue's `<Transition>`, Svelte's `transition:fly`, Angular's signal-driven CSS classes — depends on the framework's first-class animation primitive.

```tsx
// React with motion
<AnimatePresence mode="wait" onExitComplete={onExitComplete}>
  <motion.div key={exitToken} exit={{ opacity: 0 }}>
    <RouteView nodeName="">...</RouteView>
  </motion.div>
</AnimatePresence>
```

Library-native ergonomics: declarative props for hero morph (`layoutId`), list reorder (`<motion.li layout>`), drag/gesture support. Trade-off: bundle size (`motion` adds ~38 KB min+gzip at start and ~18 KB more once the first `layout` or `layoutId` element mounts); availability of features depends on the framework's animation primitive (Vue's `<Transition>` is per-element only, no `layoutId` equivalent).

See `examples/web/<adapter>/animation-examples/motion-animations/`.

## How to Choose

```
Need hero morph or persistent-shell crossfade?
  YES ── modern browsers OK?
  │       YES → 1. View Transitions (cheapest code)
  │       NO  → 2. Route Animations (manual FLIP, cross-browser)
  │
  NO  ── per-page entry/exit, no cross-route coordination?
  │       YES ── library ergonomics preferred?
  │              NO  → 3. Page Animations (library-free, distributed)
  │              YES → 4. Motion Animations (declarative, library-driven)
  │       NO  → 2. Route Animations or 4. Motion Animations
```

Defaults that work for most apps:

- **Greenfield, modern-browser-only**: View Transitions. Smallest code, free hero morph.
- **Cross-browser, simple page-level fades**: Page Animations. ~120 LOC and you're done.
- **Cross-browser, full choreography control**: Route Animations. Pay the LOC, get the control.
- **Already using `motion` for component animations**: Motion Animations. Library is paid-for.

## Per-Adapter Notes

All four recipes ship for all six adapters — React, Preact, Solid, Vue, Svelte, Angular. The `useRouteExit` / `useRouteEnter` primitives are identical across the five hook-based adapters, and Angular ships the same pair as `injectRouteExit` / `injectRouteEnter`; the differences are in the framework's idiomatic syntax for ref binding, signal access, and library integration.

| Adapter | "Library-driven" recipe uses |
| --- | --- |
| React | `motion` (formerly Framer Motion) |
| Preact | `motion` via `preact/compat` |
| Solid | `solid-motionone` |
| Vue | Vue's built-in `<Transition>` (language feature, no external dep) |
| Svelte | Svelte's built-in `transition:` directives (language feature) |
| Angular | Signal-driven CSS classes (no `@angular/animations`, library-free) |

For full implementation details — including reduced-motion handling, abort safety on rapid clicks, query-only suppression, and skip-initial — see the example READMEs alongside the code:

- `examples/web/<adapter>/animation-examples/view-transitions/README.md`
- `examples/web/<adapter>/animation-examples/route-animations/README.md`
- `examples/web/<adapter>/animation-examples/page-animations/README.md`
- `examples/web/<adapter>/animation-examples/motion-animations/README.md`

## Common Edge Cases (Across All Approaches)

- **Skip-initial.** First-load mount should not animate (no previous route). `router.start()` does not fire `subscribeLeave`; `useRouteEnter` skips when `route.transition.from` is undefined.
- **Same-route navigations.** Sort/filter/query-only changes (`route.name === nextRoute.name`) skip the page-level animation by default. Opt out with `{ skipSameRoute: false }` when the same-route window is exactly what you want to animate (e.g. list FLIP on sort change).
- **Abort safety.** Rapid clicks fire `signal.abort` on the in-flight `LeaveState`. The handler's `signal.aborted` pre-check is built into `useRouteExit`; pass the same `signal` to fetch / element.animate / library APIs that accept it for full cancellation propagation.
- **Reduced motion.** Honour `@media (prefers-reduced-motion: reduce)` in CSS. The recipe-side fallbacks (`Promise.allSettled([])` resolving synchronously when `getAnimations()` returns `[]`) keep the router unblocked when keyframes collapse to `animation: none`.
- **Direction-aware UI.** `state.context.browser.direction` (`"forward" | "back"`) is published by `@real-router/browser-plugin` when a transition succeeds — too late for an exit animation. For the leave phase, `createDirectionTracker(router)` writes `<html data-nav-direction>`; see [Direction tracker](#direction-tracker) below.

## Direction tracker

`createDirectionTracker(router)` — exported by every adapter: `@real-router/react` and its `/legacy`, `@real-router/preact`, `@real-router/solid`, `@real-router/vue`, `@real-router/svelte`, `@real-router/angular` — writes `data-nav-direction` on `<html>` on every leave: `"back"` when the leave was caused by `popstate` (the browser's back/forward), `"forward"` otherwise. The API is unstable — it may change in a minor release.

**Install it before the URL plugin.** Both listen to `popstate`, and listeners run in registration order:

```ts
import { browserPluginFactory } from "@real-router/browser-plugin";
import { createRouter } from "@real-router/core";
import { createDirectionTracker } from "@real-router/react"; // or your adapter

const router = createRouter(routes);

const tracker = createDirectionTracker(router);
router.usePlugin(browserPluginFactory());
```

**Key CSS off the attribute:**

```css
html[data-nav-direction="forward"] .page-exit {
  animation-name: slide-out-left;
}
html[data-nav-direction="back"] .page-exit {
  animation-name: slide-out-right;
}
```

**Read it in JavaScript** — for example in a `useRouteExit` handler that drives a library animation:

```ts
useRouteExit(async ({ signal }) => {
  const back = document.documentElement.dataset.navDirection === "back";

  await animateOut(back ? "right" : "left", signal); // your animation
});
```

- **Overlapping Backs.** A Back pressed while another one is still held by a guard is labelled `back` when it lands: its `popstate` waits for the transition the URL plugin starts for it, and a refusal of a navigation to another address in between leaves it alone. When the held Back is refused or cancelled quietly, the URL plugin returns and drops the Back waiting behind it, and the next navigation is labelled `forward`.
- **Teardown.** `tracker.destroy()` removes the `popstate` listener and the attribute.
- **SSR.** Without a `document` it returns a no-op instance, so the same bootstrap code runs on the server.
- **A live router only.** The tracker follows the router's transitions through `getPluginApi`. A plain object, or a router built by another copy of `@real-router/core`, is refused.

Live demos: `examples/web/<framework>/animation-examples/route-animations/`.

## See Also

- [View Transitions](./View-Transitions) — full reference for approach #1
- [useRouteExit](./useRouteExit) — primitive used by #2, #3, #4
- [useRouteEnter](./useRouteEnter) — primitive used by #3 and #4
- [browser-plugin](./browser-plugin) — `state.context.browser.direction` for direction-aware animations
- [Scroll Restoration](./Scroll-Restoration) — sibling DOM utility with the same opt-in adapter pattern as View Transitions
