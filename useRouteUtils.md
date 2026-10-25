# useRouteUtils

> Hook — `@real-router/react` · `@real-router/preact` · `@real-router/solid` · `@real-router/vue` · `@real-router/svelte`; Angular exposes it as `injectRouteUtils`

## 1. Overview

- **What it does**: Returns a `RouteUtils` instance for the current router's route tree
- **When to use**: Building breadcrumbs, checking route hierarchy, segment testing in React components
- **Requires**: `<RouterProvider>` — must be used within a RouterProvider context

## 2. Signature

<!-- doc-code: skip — the same import from each adapter, alternatives in one fence -->
```typescript
import { useRouteUtils } from "@real-router/react";
// or
import { useRouteUtils } from "@real-router/preact";
// or
import { useRouteUtils } from "@real-router/solid";
// or
import { useRouteUtils } from "@real-router/vue";
// or
import { useRouteUtils } from "@real-router/svelte";

// Angular
import { injectRouteUtils } from "@real-router/angular";

const utils: RouteUtils = useRouteUtils();
```

### Return Value

Returns a `RouteUtils` instance with pre-computed route tree data. The instance is cached via `getRouteUtils` — same tree reference always returns same instance.

## 3. Example

```tsx
import { useRouteUtils } from "@real-router/react";
import { useRoute } from "@real-router/react";

function Breadcrumbs() {
  const utils = useRouteUtils();
  const { route } = useRoute();

  const chain = utils.getChain(route.name);
  if (!chain) return null;

  return (
    <nav>
      {chain.map((segment) => (
        <span key={segment}>{segment.split(".").pop()}</span>
      ))}
    </nav>
  );
}
```

## 4. How It Works

Internally:

```typescript
export const useRouteUtils = (): RouteUtils => {
  const router = useRouter();
  return getRouteUtils(getPluginApi(router).getTree());
};
```

1. Gets the router from context via `useRouter()`
2. Gets the route tree via `getPluginApi(router).getTree()`
3. Returns cached `RouteUtils` instance via `getRouteUtils()` — the cache is a `WeakMap` keyed by the **tree node**, not by the router

The tree keeps its identity across renders and navigations, so the same instance comes back every time. A route-CRUD call does rebuild it: measured, `routes.add()` and `routes.remove()` each replace the tree node, so the next `useRouteUtils()` returns a freshly computed instance — which is what you want, since the old one describes a tree that no longer exists.

## 5. Possible Errors

| Error                                            | When thrown                                     |
| ------------------------------------------------ | ----------------------------------------------- |
| `useRouter must be used within a RouterProvider` | Hook called outside `<RouterProvider>` ancestor |

`useRouteUtils` itself never throws; the error originates in the underlying `useRouter()` call.

## 6. Related

| Method/Hook                               | Description                |
| ----------------------------------------- | -------------------------- |
| [useRoute](./useRoute)                    | Subscribe to route changes |
| [useRouter](./useRouter)                  | Access router instance     |
| [@real-router/route-utils](./route-utils) | Standalone RouteUtils API  |
| [getTree](./getTree)                      | Get route tree structure   |
