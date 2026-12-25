# noMatch

## 1. Overview

- **What it does**: Makes the answer a route's `decodeParams` throws to say that a URL is not the route's
- **When to use**: A URL has the shape of the route's path and a value the route cannot have — `/day/2026-13-45`, or `/users/abc` where ids are numbers. A path pattern has no constraints of its own, so the decoder is the place for the check
- **What it is for**: The URL goes where a URL no route matches goes, and the 404 is decided before the page renders
- **Access**: `import { noMatch } from "@real-router/core"` — a function of the package, not a router method

## 2. Signature

<!-- doc-code: skip — a signature listing, not a program -->
```typescript
import { noMatch } from "@real-router/core";

noMatch(): Error
```

It takes no arguments and returns the answer. The answer counts when `decodeParams` throws it.

## 3. Example

```typescript
import { createRouter, noMatch, type Route } from "@real-router/core";

const day: Route = {
  name: "day",
  path: "/day/:date",
  decodeParams: ({ params, search }) => {
    const date = new Date(`${params.date}T00:00:00Z`);

    // Date reads 2026-02-30 as March 2, so compare what it made of the text.
    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== params.date
    ) {
      throw noMatch();
    }

    return { params: { ...params, date }, search };
  },
  encodeParams: ({ params, search }) => ({
    params: {
      ...params,
      date: (params.date as Date).toISOString().slice(0, 10),
    },
    search,
  }),
};

const router = createRouter([{ name: "home", path: "/" }, day]);

const state = await router.start("/day/2026-13-45");
// state.name === "@@router/UNKNOWN_ROUTE", state.path === "/day/2026-13-45"
```

## 4. Where the URL Goes

| Routes and options                            | What `/day/2026-13-45` opens                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| A catch-all route takes the URL (`/*rest`)    | That route, with `params.rest` `"day/2026-13-45"`                                     |
| No catch-all, `allowNotFound: true` (default) | The [not-found page](./navigateToNotFound): `UNKNOWN_ROUTE` at the URL                |
| No catch-all, `allowNotFound: false`          | Nothing: `start()`, or the navigation of a URL plugin, rejects with `ROUTE_NOT_FOUND` |

- **Only a catch-all takes the URL.** No other route is tried, the parent of an index route included: when the index child of `users` declines `/users`, the URL does not open `users`.
- **The nearest catch-all comes first.** With `/docs/*rest` beside `/*rest`, `/docs/…` goes to the first. A catch-all with a decoder may throw `noMatch()` too, and the URL goes on to an outer one.
- **The route is not entered.** Its guards do not run, and no transition to it starts.

[`matchPath()`](./matchPath) answers with the catch-all's state or with `undefined`, and [`readPath()`](./readPath) with what the table says.

## 5. Which Decoder Is Asked

The router asks the decoder of the route the URL matched, not those of its parents, nor that of a route it forwards to. A child that carries the param, and a route that forwards here, need the check too:

```typescript
import { noMatch, type Route, type UrlChannels } from "@real-router/core";

const numericId = ({ params, search }: UrlChannels) => {
  if (!/^\d+$/.test(params.id)) {
    throw noMatch();
  }

  return { params, search };
};

const routes: Route[] = [
  {
    name: "users",
    path: "/users/:id",
    decodeParams: numericId,
    children: [
      // /users/abc/edit asks this decoder alone
      { name: "edit", path: "/edit", decodeParams: numericId },
    ],
  },
  // /people/abc asks this decoder, not the one of `users`
  {
    name: "people",
    path: "/people/:id",
    forwardTo: "users",
    decodeParams: numericId,
  },
];
```

Without the check, `/users/abc/edit` opens `users.edit` with `id: "abc"`, and `/people/abc` opens `users` with it.

## 6. A Navigation by Name Asks No Decoder

`router.navigate("users", { id: "abc" })` and a `<Link>` take params in the form `decodeParams` returns, so no decoder runs and the page opens. The check for params that arrive this way is a [guard](./guards).

A reload of such a page asks the decoder and is a 404. [@real-router/validation-plugin](./validation-plugin) warns about it, once per route:

```text
[router] Route "users": its decodeParams answers noMatch() for "/users/abc", the URL a link builds, so a reload of that URL matches no route. Navigate with params whose URL decodeParams takes, or have it take every URL a link to the route builds.
```

With a catch-all route the warning names the route the reload opens.

## 7. What Is Not This Answer

- **A query value the route can do without** needs no `noMatch()`: leave the key out of `search`, and the URL opens as one without the key.
- **Any other error `decodeParams` throws** refuses the URL, under `allowNotFound: true` too: `start()`, or the navigation that read the URL, fails with that error, and `matchPath()` throws it.
- **`noMatch()` thrown anywhere else** — in a guard, in `encodeParams`, in a `forwardTo` callback — is an ordinary error, and its message says where it belongs: `[router] noMatch() is an answer for a route's decodeParams to throw: the URL is not the route's. …`. So is an answer that another copy of `@real-router/core` made.

A plugin hears each `noMatch()` a match gets through `getPluginApi(router).subscribeDiagnostic("CODEC_DECLINED", (routeName, path) => …)`.

## See Also

- [Route](./Route#with-parameter-encodingdecoding) -- `decodeParams` and `encodeParams`
- [matchPath](./matchPath) -- What a match returns and what it throws
- [readPath](./readPath) -- Reading a URL in a plugin
- [RouterOptions](./RouterOptions#allownotfound) -- `allowNotFound`
- [navigateToNotFound](./navigateToNotFound) -- The not-found page
