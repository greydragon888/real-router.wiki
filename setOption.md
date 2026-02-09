# router.setOption (Removed)

> **Removed in v0.x.** Options are now immutable after initialization.

## Migration

All options must be set at creation time via `createRouter()`:

```typescript
// Before (removed)
const router = createRouter(routes);
router.setOption("caseSensitive", true);
router.setOption("trailingSlash", "never");
router.start();

// After (current)
const router = createRouter(routes, {
  caseSensitive: true,
  trailingSlash: "never",
});
router.start();
```

Options cannot be changed after `createRouter()`. Use `getOptions()` to read current values.

## See Also

- [createRouter](./createRouter) — Create router with options
- [getOptions](./getOptions) — Read current options
- [RouterOptions](./RouterOptions) — Available options reference
