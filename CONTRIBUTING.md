# Керівництво розробника LogicForge Studio

Документ описує локальне середовище розробки, структуру монорепозиторію, правила безпеки, роботу з базою даних та процедури тестування й налагодження.

---

## 1. Вимоги до середовища

- **Node.js** `>= 20.0.0` (рекомендовано Node 22 LTS) та **npm** `>= 10.0.0`
- **PostgreSQL 16** _(опційно для розробки; локально сервер автоматично переходить на `EmbeddedRepository` або за `USE_EMBEDDED_DB=true`)_
- **Chromium** _(для браузерних E2E-тестів `npm run test:e2e`)_
- **codespell** _(опційно локально; обов'язково у CI — `pip install codespell`)_

## 2. Швидкий старт

```bash
npm install
cp .env.example .env
cp server/.env.example server/.env
npm run db:generate
npm run dev
```

Команда `npm run dev` паралельно запускає:

1. `@logicforge/shared-types` у режимі `tsc -b --watch`
2. `@logicforge/server` на `http://localhost:4000` (`tsx watch`)
3. `@logicforge/client` на `http://localhost:5173` (Vite з проксі `/api` -> `localhost:4000`)

> **Важливо при змінах у `shared-types`:** сервер імпортує зібраний CommonJS-пакет `shared-types/dist/index.js`, тоді як клієнт використовує прямий Vite-alias на `shared-types/src/index.ts` для tree-shaking. Після змін у `shared-types` виконуйте `npm run build -w @logicforge/shared-types` (або `npm run test`, що перезбирає його автоматично).

---

## 3. База даних (PostgreSQL + Prisma ORM та Embedded режим)

Схема БД описана у `server/prisma/schema.prisma`, SQL-міграції зберігаються у `server/prisma/migrations/`.

Корисні команди:

- `npm run db:generate` — генерація Prisma Client у `node_modules/@prisma/client`
- `npm run db:migrate` — застосування міграцій (`prisma migrate deploy`)
- `npm run db:status -w @logicforge/server` — стан застосованих міграцій
- `npm run db:seed` — наповнення БД початковим користувачем, еталонними схемами та Custom IC

Для розробки без PostgreSQL встановіть `USE_EMBEDDED_DB=true` у `server/.env`. Стан зберігатиметься в атомарному JSON-файлі `server/.data/dev-store.json` (у режимі `NODE_ENV=test` використовується виключно пам'ять).

---

## 4. Логування та налагодження

- Серверний логер (`server/src/utils/logger.ts`) підтримує рівні `LOG_LEVEL=debug|info|warn|error`, санітизує керуючі символи й CR/LF проти log forging (CWE-117), прибирає стек у production та автоматично ротує `server/logs/app.log` після `5 MB`.
- Кожен HTTP-запит отримує заголовок трасування `X-Request-Id`.
- У `.vscode/` налаштовані:
  - `launch.json` — запуск під дебагером Node API (`Debug Server API`), окремих або всіх тестів Vitest;
  - `settings.json` — автоформатування Prettier та ESLint 9 Flat Config при збереженні;
  - `extensions.json` — рекомендовані розширення IDE.

---

## 5. Стандарти безпеки та архітектурні правила

1. **Санітизація JSON-схем (`shared-types/src/circuitSanitizer.ts`)**: усі зовнішні імпорти, API-збереження схем та запити до `/api/simulate/*` проходять `sanitizeAndValidateCircuitDocument(..., { strictPinRefs: true })` (видалення `__proto__`/`constructor`/`prototype`, перевірка унікальності ID, відсутність самопетель пінів та цілісність посилань).
2. **Custom IC без нескінченної рекурсії (`CircuitSimulator`)**: підтримується контроль глибини вкладеності, виявлення циклічних залежностей (`visitingIcIds`) і загальний бюджет суб-симуляторів на оцінювання.
3. **Автентифікація (`server/src/utils/auth.ts`, `client/src/context/AuthContext.tsx`)**: `HttpOnly; SameSite=Strict` сесійні cookie + перевірений `HS256` JWT; клієнт не активує офлайн-заглушку при реальних JSON-помилках сервера (`4xx`/`5xx`) та очищає прострочені сесії на `401/403`.
4. **Експорт файлів (`client/src/utils/fileExport.ts`)**: формування CSV виконується виключно через `sanitizeCsvCell()` з нейтралізацією префіксів формул (`=`, `+`, `-`, `@`, `\t`, `\r`) та екрануванням лапок.

---

## 6. Перевірка якості перед комітом

```bash
npm run check           # spellcheck + format:check + lint + typecheck + vitest + build
npm run test:e2e        # браузерна E2E-верифікація через Chrome DevTools Protocol
npm run audit:security  # аудит вразливостей залежностей рівня high/critical
```
