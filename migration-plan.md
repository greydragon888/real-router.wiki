# План миграции документации router6 → real-router

## Обзор

- **Источник:** `/Users/olegivanov/WebstormProjects/router6.wiki` (78 файлов)
- **Назначение:** `/Users/olegivanov/WebstormProjects/real-router.wiki`
- **Уже перенесено:** Home.md (обновлён)

---

## Глобальные изменения (применить ко ВСЕМ файлам)

### 1. Переименование пакетов

| router6 | real-router |
|---------|-------------|
| `router6` | `@real-router/core` |
| `react-router6` | `@real-router/react` |
| `router6-plugin-browser` | `@real-router/browser-plugin` |
| `router6-plugin-logger` | `@real-router/logger-plugin` |
| `router6-plugin-persistent-params` | `@real-router/persistent-params-plugin` |
| `router6-helpers` | `@real-router/helpers` |

### 2. Обновление импортов

```typescript
// OLD
import { createRouter } from "router6";
import { browserPlugin } from "router6-plugin-browser";
import { RouterProvider } from "react-router6";

// NEW
import { createRouter } from "@real-router/core";
import { browserPluginFactory } from "@real-router/browser-plugin";
import { RouterProvider } from "@real-router/react";
```

### 3. Переименование функций

| router6 | real-router |
|---------|-------------|
| `browserPlugin()` | `browserPluginFactory()` |
| `loggerPlugin()` | `loggerPluginFactory()` |
| `persistentParamsPlugin()` | `persistentParamsPluginFactory()` |

### 4. Замена "router6" → "Real Router" в тексте

---

## Приоритет 1: Критические документы (требуют значительных изменений)

### P1.1 — createRouter.md
**Статус:** Требует обновления
**Изменения:**
- [ ] Обновить imports на `@real-router/core`
- [ ] Добавить новую секцию **Logger Configuration**:
  ```typescript
  const router = createRouter(routes, {
    logger: {
      level: "warn-error",        // 'all' | 'warn-error' | 'error-only' | 'none'
      callback: (level, context, message) => {
        // Custom log handling
      },
      callbackIgnoresLevel: true  // Callback receives all logs regardless of level
    }
  });
  ```
- [ ] Обновить таблицу Options с новым полем `logger`

### P1.2 — router6-plugin-logger.md → logger-plugin.md
**Статус:** Требует значительных изменений
**Изменения:**
- [ ] Переименовать файл
- [ ] Обновить package name на `@real-router/logger-plugin`
- [ ] Обновить export: `loggerPluginFactory`, `loggerPlugin`
- [ ] Добавить **Performance Tracking** секцию:
  ```typescript
  router.usePlugin(loggerPluginFactory({
    showTiming: true,           // Default: true - показывать время выполнения
    usePerformanceMarks: true,  // Default: false - Performance API marks
    showParamsDiff: true,       // Default: true - diff параметров
    level: "all",               // 'all' | 'transitions' | 'errors' | 'none'
    context: "router"           // Префикс для логов
  }));
  ```
- [ ] Документировать Performance API marks:
  - `router:transition-start:{from}→{to}`
  - `router:transition-end:{from}→{to}`
  - `router:transition-cancel:{from}→{to}`
  - `router:transition-error:{from}→{to}`
- [ ] Документировать measures:
  - `router:transition:{from}→{to}`
  - `router:transition-cancelled:{from}→{to}`
  - `router:transition-failed:{from}→{to}`
- [ ] Добавить секцию Timing Display с адаптивными единицами (μs/ms)

### P1.3 — router6-plugin-browser.md → browser-plugin.md
**Статус:** Требует обновления
**Изменения:**
- [ ] Переименовать файл
- [ ] Обновить package name на `@real-router/browser-plugin`
- [ ] Обновить export: `browserPluginFactory`
- [ ] Обновить все примеры кода

### P1.4 — router6-plugin-persistent-params.md → persistent-params-plugin.md
**Статус:** Требует обновления
**Изменения:**
- [ ] Переименовать файл
- [ ] Обновить package name на `@real-router/persistent-params-plugin`
- [ ] Обновить export: `persistentParamsPluginFactory`

### P1.5 — RouterOptions.md
**Статус:** Требует обновления
**Изменения:**
- [ ] Добавить `logger?: Partial<LoggerConfig>` в таблицу опций
- [ ] Документировать LoggerConfig interface

### P1.6 — migration-guide.md
**Статус:** Требует полной переработки
**Изменения:**
- [ ] Обновить для миграции router5 → Real Router (не router6)
- [ ] Добавить секцию про новую систему логирования
- [ ] Обновить все package names

### P1.7 — breaking-changes.md
**Статус:** Требует переработки
**Изменения:**
- [ ] Переписать для Real Router
- [ ] Добавить информацию о centralized logger

---

## Приоритет 2: React интеграция (8 файлов)

| Файл | Изменения |
|------|-----------|
| RouterProvider.md | Обновить импорты на `@real-router/react` |
| useRouter.md | Обновить импорты |
| useRoute.md | Обновить импорты |
| useRouteNode.md | Обновить импорты |
| Link.md | Обновить импорты |
| BaseLink.md | Обновить импорты |
| ConnectedLink.md | Обновить импорты |

---

## Приоритет 3: Core Router API (45+ файлов)

### Router Lifecycle (5 файлов)
- [ ] start.md
- [ ] stop.md
- [ ] isStarted.md
- [ ] isActive.md
- [ ] isNavigating.md

### Navigation (3 файла)
- [ ] navigate.md
- [ ] navigateToDefault.md
- [ ] buildPath.md

### State Management (8 файлов)
- [ ] getState.md
- [ ] getPreviousState.md
- [ ] setState.md
- [ ] makeState.md
- [ ] makeNotFoundState.md
- [ ] buildState.md
- [ ] forwardState.md
- [ ] matchPath.md

### Route Management (8 файлов)
- [ ] addRoute.md
- [ ] removeRoute.md
- [ ] clearRoutes.md
- [ ] getRoute.md
- [ ] hasRoute.md
- [ ] updateRoute.md
- [ ] forward.md
- [ ] clone.md

### State Utilities (4 файла)
- [ ] areStatesEqual.md
- [ ] areStatesDescendants.md
- [ ] isActiveRoute.md
- [ ] shouldUpdateNode.md

### Guards (6 файлов)
- [ ] canActivate.md
- [ ] canDeactivate.md
- [ ] clearCanActivate.md
- [ ] clearCanDeactivate.md
- [ ] getLifecycleFactories.md
- [ ] getLifecycleFunctions.md

### Root Path (2 файла)
- [ ] setRootPath.md
- [ ] getRootPath.md

### Options (2 файла)
- [ ] getOptions.md
- [ ] setOption.md

### Dependencies (7 файлов)
- [ ] getDependency.md
- [ ] getDependencies.md
- [ ] setDependency.md
- [ ] setDependencies.md
- [ ] hasDependency.md
- [ ] removeDependency.md
- [ ] resetDependencies.md

### Middleware (4 файла)
- [ ] useMiddleware.md
- [ ] clearMiddleware.md
- [ ] getMiddlewareFactories.md
- [ ] getMiddlewareFunctions.md

### Plugins (2 файла)
- [ ] usePlugin.md
- [ ] getPlugins.md

### Events (4 файла)
- [ ] subscribe.md
- [ ] addEventListener.md
- [ ] removeEventListener.md
- [ ] invokeEventListeners.md

### Observable (1 файл)
- [ ] observable.md

---

## Приоритет 4: Type definitions (4 файла)

- [ ] State.md — обновить импорты
- [ ] Route.md — обновить импорты
- [ ] NavigationOptions.md — обновить импорты
- [ ] RouterError.md — обновить импорты

---

## Приоритет 5: Reference (2 файла)

- [ ] error-codes.md — проверить актуальность кодов ошибок
- [ ] _Sidebar.md — обновить ссылки на переименованные файлы
- [ ] _Footer.md — обновить если необходимо

---

## Новые документы (создать)

### N1 — Logger.md (НОВЫЙ)
Документация для глобальной системы логирования:
- Конфигурация через createRouter
- LogLevel и LogLevelConfig типы
- Callback система
- Примеры интеграции с Sentry, analytics

### N2 — internal-packages.md (ОПЦИОНАЛЬНО)
Описание внутренних пакетов для контрибьюторов:
- core-types
- logger
- route-tree
- search-params
- type-guards

---

## Порядок выполнения

```
Фаза 1: Критические документы (P1.1 - P1.7)
   ↓
Фаза 2: React интеграция (7 файлов)
   ↓
Фаза 3: Core API - batch по категориям
   ↓
Фаза 4: Types и Reference
   ↓
Фаза 5: Новые документы
   ↓
Фаза 6: Sidebar и навигация
```

---

## Чеклист для каждого файла

- [ ] Заменить `router6` → `@real-router/core`
- [ ] Заменить `react-router6` → `@real-router/react`
- [ ] Заменить `router6-plugin-*` → `@real-router/*-plugin`
- [ ] Заменить `browserPlugin` → `browserPluginFactory`
- [ ] Заменить `loggerPlugin` → `loggerPluginFactory`
- [ ] Заменить `persistentParamsPlugin` → `persistentParamsPluginFactory`
- [ ] Заменить текст "router6" → "Real Router"
- [ ] Проверить актуальность API сигнатур
- [ ] Проверить примеры кода на соответствие текущей реализации

---

## Оценка объёма

| Категория | Файлов | Сложность |
|-----------|--------|-----------|
| Критические (P1) | 7 | Высокая |
| React (P2) | 7 | Средняя |
| Core API (P3) | 45 | Низкая (шаблонные изменения) |
| Types (P4) | 4 | Низкая |
| Reference (P5) | 3 | Средняя |
| Новые (N) | 1-2 | Высокая |
| **Итого** | **~68** | — |

---

## Примечания

1. **Home.md** уже обновлён в предыдущей задаче
2. Файлы плагинов требуют переименования (router6-plugin-* → *-plugin)
3. Logger-plugin требует наибольших изменений из-за новых features
4. Core API файлы в основном требуют только замены imports
