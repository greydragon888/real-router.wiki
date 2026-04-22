# Desktop Integration Guide

Real-Router ships URL plugins that work in desktop WebViews — **Electron** (Chromium) and **Tauri** v2 (platform-native WebView). This guide answers one question: *my app is Electron/Tauri, which plugin and which scheme should I use?*

If your target is a browser, stop here. See [React-Integration](./React-Integration) / [Vue-Integration](./Vue-Integration) / [Angular-Integration](./Angular-Integration) / [Svelte-Integration](./Svelte-Integration) / [Solid-Integration](./Solid-Integration) / [Preact-Integration](./Preact-Integration) instead.

---

## When to use this guide

- You're building a **desktop app** with a web renderer — Electron, Tauri, or any other wrapper where `location.origin` is not `http(s)://`.
- You want to use `@real-router/browser-plugin`, `@real-router/hash-plugin`, `@real-router/navigation-plugin`, or `@real-router/memory-plugin` — and you need to know which one works on your host.
- You're hitting `TypeError: Invalid base URL` or `SecurityError: Failed to execute 'pushState'` on `file://` / custom schemes, and need to know why (or how to avoid it).

If you're targeting **React Native** or **Ink** (terminal UI) — use `@real-router/memory-plugin`; those are not covered here.

---

## Plugin × Runtime compatibility matrix

| Host                             | `browser-plugin` | `hash-plugin` | `navigation-plugin` | `memory-plugin` |
|----------------------------------|:----------------:|:-------------:|:-------------------:|:---------------:|
| Electron (`app://` custom)       | ✅               | ✅            | ✅                  | ✅              |
| Electron (`file://`)             | ❌ SecurityError | ✅            | ❌ SecurityError    | ✅              |
| Tauri Windows (WebView2)         | ✅               | ✅            | ✅                  | ✅              |
| Tauri Android (Chrome WebView)   | ✅               | ✅            | ✅                  | ✅              |
| Tauri macOS ≥ 26.2 (WKWebView)   | ✅               | ✅            | ✅                  | ✅              |
| Tauri macOS ≤ 26.1 (WKWebView)   | ✅               | ✅            | ❌                  | ✅              |
| Tauri iOS ≥ 26.2 (WKWebView)     | ✅               | ✅            | ✅                  | ✅              |
| Tauri iOS ≤ 26.1 (WKWebView)     | ✅               | ✅            | ❌                  | ✅              |
| Tauri Linux WebKitGTK ≥ 2.52     | ✅               | ✅            | ✅                  | ✅              |
| Tauri Linux WebKitGTK ≤ 2.50     | ✅               | ✅            | ❌                  | ✅              |

**Two things drive this matrix:**

- **Navigation API on WebKit** — Baseline "Newly available" as of Safari 26.2 (late 2025) and WebKitGTK 2.52 (early 2026). Until Baseline "Widely available" (~30 months later), running `navigation-plugin` on older WebKit is an informed choice — use it when you control the fleet OS (corporate desktop, kiosk, embedded) or when the exclusive methods are worth the OS requirement.
- **`SecurityError` on `file://`** — the History API (`pushState`, `replaceState`) throws `SecurityError` on `file://` origins in both Chromium and the Navigation API. Hash routing sidesteps the History API entirely; `memory-plugin` does not touch the URL at all.

> **Why does the matrix exist at all?** Many routers silently downgrade on desktop WebViews, or refuse to load. Real-Router takes the opposite stance — plugins work out of the box in desktop runtimes, and we publish the exact compatibility you can expect. The [`safeParseUrl` refactor in #496](https://github.com/greydragon888/real-router/blob/master/IMPLEMENTATION_NOTES.md#safeparseurl--scheme-agnostic-parser-496) removed the scheme whitelist that previously rejected `app://`, `tauri://`, and `file://`.

---

## Electron setup

Two supported approaches — pick one based on whether you can register a custom protocol.

### Custom protocol (`app://`) — recommended for new apps

Chromium treats `app://` as a standard origin, so `pushState`/`replaceState`/Navigation API all work normally. You get **browser-plugin** or **navigation-plugin** with no caveats.

```ts
// electron/main.ts
import { app, BrowserWindow, net, protocol } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);

app.whenReady().then(() => {
  protocol.handle("app", (request) => {
    const url = new URL(request.url);
    const filePath =
      url.pathname === "/" || url.pathname === ""
        ? path.join(__dirname, "../dist/index.html")
        : path.join(__dirname, "../dist", url.pathname);

    return net
      .fetch(pathToFileURL(filePath).toString())
      .catch(() =>
        net.fetch(
          pathToFileURL(path.join(__dirname, "../dist/index.html")).toString(),
        ),
      );
  });

  const win = new BrowserWindow({ width: 900, height: 700 });
  win.loadURL(process.env.VITE_DEV_SERVER_URL ?? "app://real-router/");
});
```

**Three things are required:**

- `registerSchemesAsPrivileged` **before** `app.whenReady()` — otherwise Chromium treats `app://` as opaque and `pushState` still throws.
- `protocol.handle` with a **SPA fallback** (`.catch(() => net.fetch(index.html))`) — deep-link reloads hit `app://real-router/users/123`, not a file on disk.
- `privileges: { standard: true, secure: true, supportFetchAPI: true }` — `standard` makes the scheme a real origin, `secure` allows service workers / mixed content, `supportFetchAPI` lets your renderer `fetch("/api/...")` relative to the app origin.

Runnable demo: [`examples/electron/react`](https://github.com/greydragon888/real-router/tree/master/examples/electron/react) (browser-plugin) · [`examples/electron/react-navigation`](https://github.com/greydragon888/real-router/tree/master/examples/electron/react-navigation) (navigation-plugin + full exclusive methods).

### `file://` + hash fallback — for existing CRA ports

If you're porting a Create-React-App style project and can't register a custom protocol, use `@real-router/hash-plugin`. Hash routing works on `file://` because hash changes don't trigger `pushState`.

```ts
// electron/main.ts
const win = new BrowserWindow({ width: 900, height: 700 });
win.loadFile(path.join(__dirname, "../dist/index.html"));
```

```ts
// vite.config.ts
export default defineConfig({ base: "./" }); // critical — relative asset paths
```

```tsx
// src/main.tsx
import { hashPluginFactory } from "@real-router/hash-plugin";

router.usePlugin(hashPluginFactory({ hashPrefix: "!" }));
// URLs become: file:///.../index.html#!/dashboard
```

Runnable demo: [`examples/electron/react-hash`](https://github.com/greydragon888/real-router/tree/master/examples/electron/react-hash).

> **Do not use `browser-plugin` with `loadFile`.** `pushState({}, "", "/dashboard")` on `file://` throws `SecurityError`. The plugin will fail at the first navigation.

---

## Tauri v2 setup

Tauri serves the frontend from a native URL that differs per-OS:

| OS              | Renderer URL                   |
|-----------------|--------------------------------|
| Windows         | `https://tauri.localhost`      |
| Linux (GTK)     | `https://tauri.localhost`      |
| macOS / iOS     | `tauri://localhost`            |
| Android         | `https://tauri.localhost`      |

All four are "real" origins in their respective WebViews, so `browser-plugin` works uniformly across every Tauri platform. The only gotcha is the `safeParseUrl` refactor (resolved in #496) — the scheme check no longer rejects `tauri://`.

### `vite.config.ts` for Tauri

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host ?? false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
});
```

- `strictPort: true` — Tauri fails to connect if Vite picks a different port.
- `watch.ignored: src-tauri/**` — prevents HMR loops when Rust recompiles the app shell.
- `clearScreen: false` — keeps `cargo` output visible during `tauri dev`.

### `tauri.conf.json` essentials

```json
{
  "productName": "real-router-tauri-react",
  "identifier": "com.real-router.tauri.react",
  "build": {
    "frontendDist": "../dist",
    "devUrl": "http://localhost:1420",
    "beforeDevCommand": "pnpm dev",
    "beforeBuildCommand": "pnpm build"
  }
}
```

- `identifier` must be unique across every Tauri app installed on the test machine, otherwise `tauri build` refuses to generate the bundle.
- `productName` must also be unique — drives the app-bundle name.

Runnable demo: [`examples/tauri/react`](https://github.com/greydragon888/real-router/tree/master/examples/tauri/react) (browser-plugin).

### Navigation API caveat (WebKit OS matrix)

If you use `@real-router/navigation-plugin` in Tauri, its availability is **gated by the host OS WebView**:

| Host                          | WebView                   | Navigation API         |
| ----------------------------- | ------------------------- | ---------------------- |
| Tauri Windows                 | WebView2 (Chromium)       | ✅ Yes                 |
| Tauri Android                 | Chrome WebView (Chromium) | ✅ Yes                 |
| Tauri macOS ≥ 26.2            | WKWebView                 | ✅ Yes                 |
| Tauri iOS ≥ 26.2              | WKWebView                 | ✅ Yes                 |
| Tauri Linux WebKitGTK ≥ 2.52  | WebKitGTK                 | ✅ Yes                 |
| Tauri macOS ≤ 26.1            | WKWebView                 | ❌ Crashes at startup  |
| Tauri iOS ≤ 26.1              | WKWebView                 | ❌ Crashes at startup  |
| Tauri Linux WebKitGTK ≤ 2.50  | WebKitGTK                 | ❌ Crashes at startup  |

**The plugin throws at startup** on unsupported WebViews:

```
Error: [navigation-plugin] Navigation API is not supported. Use @real-router/browser-plugin instead.
```

This is intentional — failing fast is better than silent degradation, because the exclusive methods (`peekBack`, `hasVisited`, `traverseToLast`, etc.) cannot be emulated without the API. For a wider OS matrix, use [`examples/tauri/react`](https://github.com/greydragon888/real-router/tree/master/examples/tauri/react) with `browser-plugin` instead.

Runnable demo: [`examples/tauri/react-navigation`](https://github.com/greydragon888/real-router/tree/master/examples/tauri/react-navigation).

---

## Plugin selection decision tree

```
Do you need peekBack / hasVisited / getVisitedRoutes / traverseToLast?
├── Yes → navigation-plugin
│         ├── Electron                          → ✅ works (Chromium always supports Navigation API since Chrome 102, 2022)
│         ├── Tauri Windows / Android           → ✅ works (Chromium WebView)
│         └── Tauri macOS/iOS/Linux             → check OS matrix above
│                                                 └─ if target includes older WebKit → fall back to browser-plugin
└── No
    ├── Electron + custom protocol (app://)     → browser-plugin
    ├── Tauri (all OS)                          → browser-plugin
    ├── Electron + file:// without protocol     → hash-plugin
    └── No URL needed (kiosk, embedded)         → memory-plugin
```

---

## Troubleshooting

### "Invalid URL protocol" warnings

**Pre-#496 behavior.** The old `safeParseUrl` rejected any scheme other than `http:` / `https:` with a `console.warn`, and plugins treated the URL as invalid. If you're seeing this warning on `app://`, `tauri://`, or `file://`, update `@real-router/browser-plugin` / `@real-router/hash-plugin` / `@real-router/navigation-plugin` to a version that contains the [#496 minor bump](https://github.com/greydragon888/real-router/issues/496). The new parser is scheme-agnostic.

### "SecurityError" on `pushState`

You're using `browser-plugin` or `navigation-plugin` on a `file://` URL. The History API refuses `pushState` on `file://` origins; neither plugin can work there.

**Fixes:**

1. **Preferred** — register an Electron custom protocol (`app://`), load with `win.loadURL("app://.../")`, keep `browser-plugin`. See [Electron setup](#custom-protocol-app-recommended-for-new-apps).
2. **Alternative** — switch to `hash-plugin` and keep `loadFile`. See [file:// + hash fallback](#file--hash-fallback--for-existing-cra-ports).

### "[navigation-plugin] Navigation API is not supported"

`navigation-plugin` requires `"navigation" in globalThis` to be true. It isn't on:

- Older WKWebView (macOS ≤ 26.1, iOS ≤ 26.1)
- Older WebKitGTK (≤ 2.50)
- Any WebView with the Navigation API disabled by policy

**Fixes:**

1. Bump your target OS matrix to the supported rows above, or
2. Switch to `browser-plugin` — same options, same URL semantics, no exclusive history methods. The [Feature Detection](./Navigation-Plugin#7-feature-detection) pattern in the Navigation-Plugin guide shows the typical runtime swap.

---

## Examples

| Example | Plugin | Scheme | Demonstrates |
| --- | --- | --- | --- |
| [`electron/react`](https://github.com/greydragon888/real-router/tree/master/examples/electron/react) | `browser-plugin` | `app://` | Custom protocol, deep-link reload, SPA fallback |
| [`electron/react-hash`](https://github.com/greydragon888/real-router/tree/master/examples/electron/react-hash) | `hash-plugin` | `file://` | `loadFile` + hash routing, CRA-port migration path |
| [`electron/react-navigation`](https://github.com/greydragon888/real-router/tree/master/examples/electron/react-navigation) | `navigation-plugin` | `app://` | All 9 exclusive methods, `HistoryPanel` UI |
| [`tauri/react`](https://github.com/greydragon888/real-router/tree/master/examples/tauri/react) | `browser-plugin` | `tauri://` / `https://tauri.localhost` | Universal Tauri setup, works on every OS |
| [`tauri/react-navigation`](https://github.com/greydragon888/real-router/tree/master/examples/tauri/react-navigation) | `navigation-plugin` | `tauri://` / `https://tauri.localhost` | Navigation API with WebKit OS matrix |

Every example is a standalone Vite project — `cd examples/electron/react && pnpm dev` launches the Electron window; `cd examples/tauri/react && pnpm tauri dev` launches Tauri (requires the Rust toolchain).

---

## See also

- [@real-router/browser-plugin](./browser-plugin) — History API plugin, first choice for desktop
- [@real-router/hash-plugin](./hash-plugin) — Hash-based routing for `file://` / no-server setups
- [@real-router/navigation-plugin](./Navigation-Plugin) — Navigation API plugin + exclusive history methods
- [@real-router/memory-plugin](./memory-plugin) — In-memory history (Ink, React Native, kiosk)
- [React-Integration](./React-Integration) — DOM React setup (same renderer as every example above)
- [Ink-Integration](./Ink-Integration) — Terminal-UI analogue (non-DOM runtime, also uses `memory-plugin`)
- [Plugin Architecture](./plugin-architecture) — How plugins compose with the core router
- [Issue #496](https://github.com/greydragon888/real-router/issues/496) — the `safeParseUrl` refactor that made this matrix possible
