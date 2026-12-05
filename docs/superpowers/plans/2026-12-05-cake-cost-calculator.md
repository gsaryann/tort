# Cake Cost Calculator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a zero-build, mobile-first Russian cake cost and selling-price calculator web app for a home baker, pre-populated with her 6 price-list presets and ready for GitHub Pages.

**Architecture:** Plain HTML, CSS, and vanilla JavaScript split into 4 focused scripts (`presets.js`, `calc.js`, `storage.js`, `app.js`) loaded via classic `<script>` tags under `window.TortApp` so the app works both via `file://` and on GitHub Pages without a bundler. Pure logic modules also export via `module.exports` for Node's built-in `node --test` runner.

**Tech Stack:** HTML5, CSS3 (mobile-first), Vanilla JavaScript (ES2020+), `localStorage`, Node.js `node:test` (dev testing only).

**Spec:** `docs/superpowers/specs/2026-12-05-cake-cost-calculator-design.md`

## Global Constraints

- Pure HTML + CSS + JavaScript: zero build tools, zero `node_modules`, zero external runtime dependencies.
- Works both on GitHub Pages (`https://`) and locally via `file://` (classic `<script>` tags, no ES-module CORS failure).
- Russian UI throughout; default currency is `₽`.
- Pricing model: cost and selling price per 1 kg of cake base (without decor) + decor and packaging added separately.
- No registration or backend; persistence in `localStorage` (schema `version: 1`) + `.json` export/import + full reset with confirmation.
- Pre-populated with 6 price-list presets: Ванильный (1500 ₽/кг, начинки: клубника, малина, смородина, вишня), Шоколадный (1500 ₽/кг, те же 4 начинки), Красный бархат (1500 ₽/кг), Микадо (1300 ₽/кг), Медовик (1300 ₽/кг), Нутелла (1300 ₽/кг).
- Two separate customer-quote copy buttons on the summary card (for Recommended price and for Price-list price), each showing the exact total to prevent quoting the wrong sum.

## Review Focus

1. **Decimal comma input (`"1,5"` instead of `"1.5"`):** Russian mobile keyboards frequently produce `,` — numeric parsing must accept both `,` and `.` and return `0` for empty/non-numeric strings (pinned in Task 1).
2. **Zero or empty weight without decor (`0`, `""`, `null`):** `baseCostPerKg`, `recommendedPricePerKg`, and `marginPercent` must return `0`, never `Infinity` or `NaN` (pinned in Task 1).
3. **Incompatible units or zero/negative pack size (`packAmount <= 0` or `шт` vs `г`):** `calcIngredientCost` must safely return `0`, never `Infinity` or `NaN` (pinned in Task 1).
4. **Weight with decor smaller than weight without decor (e.g. `1.8` vs `2.0`):** `decorWeight` must be `0`, never negative (pinned in Task 1).
5. **Corrupted `localStorage` or malformed backup `.json`:** `loadState` must fall back to initial presets and `parseImportedState` must return `{ ok: false, error }` without throwing or wiping valid data (pinned in Task 2).

---

### Task 1: Calculation Engine & Unit Tests

**Files:**
- Create: `js/calc.js`
- Test: `tests/calc.test.js`

**Interfaces:**
- Consumes: none
- Produces (`window.TortApp.Calc` and `module.exports`):
  - `parseNum(value) -> number`
  - `toBaseUnit(amount, unit) -> { value: number, group: 'mass' | 'volume' | 'count' } | null`
  - `areUnitsCompatible(unitA, unitB) -> boolean`
  - `getCompatibleUnits(purchaseUnit) -> string[]`
  - `calcNormalizedUnitPrice(packAmount, packUnit, packPrice) -> { price: number, label: string }`
  - `calcIngredientCost({ packAmount, packUnit, packPrice, usedAmount, usedUnit }) -> number`
  - `roundPrice(value, step, minValue?) -> number`
  - `calcCakeSummary(input) -> CakeSummary` where `input` has `{ baseItems, decorItems, packagingItems, weightWithoutDecor, weightWithDecor, baseMarkup, roundingStep, decorMarkup, priceListPerKg }` and `CakeSummary` has `{ baseCost, baseCostPerKg, decorCost, packagingCost, totalCost, weightWithoutDecor, weightWithDecor, decorWeight, recommendedPricePerKg, recommendedBasePrice, decorSellPrice, packagingSellPrice, recommendedTotal, recommendedProfit, recommendedMarginPercent, priceListComparison }`
  - `formatClientQuote({ cakeName, fillingName, weightWithoutDecor, weightWithDecor, pricePerKg, basePrice, decorPrice, packagingPrice, total }) -> string`

- [ ] **Step 1: Initialize git repo (if needed) and write failing tests in `tests/calc.test.js`**

Write `tests/calc.test.js` using `node:test` and `node:assert/strict` covering:
- `parseNum`: `'1,5' -> 1.5`, `' 2.25 ' -> 2.25`, `'' -> 0`, `'abc' -> 0`, `-5 -> -5`.
- `calcIngredientCost`:
  - `1 кг` flour for `90 ₽`, used `350 г` -> `31.5`
  - `500 мл` cream for `450 ₽`, used `0.2 л` -> `180`
  - `10 шт` eggs for `140 ₽`, used `3 шт` -> `42`
  - incompatible units (`10 шт` vs `100 г`) -> `0`
  - zero/negative `packAmount` or `usedAmount` -> `0`
- `calcNormalizedUnitPrice`:
  - `500 г`, `300 ₽` -> `{ price: 60, label: '₽ / 100 г' }`
  - `1 л`, `120 ₽` -> `{ price: 12, label: '₽ / 100 мл' }`
  - `10 шт`, `140 ₽` -> `{ price: 14, label: '₽ / шт' }`
- `roundPrice`:
  - `roundPrice(1230, 50)` -> `1250`, `roundPrice(1220, 50)` -> `1200`
  - `roundPrice(1230, 100)` -> `1200`, `roundPrice(1260, 100)` -> `1300`
  - `roundPrice(1230, 0)` -> `1230`
  - `roundPrice(510, 100, 520)` -> `600` (never rounds below `minValue`)
- `calcCakeSummary`:
  - Standard 2 kg cake (`baseCost = 1000`, `weightWithoutDecor = 2`, `weightWithDecor = 2.3`, `decorCost = 400`, `packagingCost = 150`, `baseMarkup = 2.5`, `roundingStep = 50`, `decorMarkup = 1.3`, `priceListPerKg = 1500`):
    - `baseCostPerKg === 500`, `decorWeight === 0.3`
    - `recommendedPricePerKg === 1250`, `recommendedBasePrice === 2500`
    - `decorSellPrice === 520`, `packagingSellPrice === 150`
    - `recommendedTotal === 3170`, `totalCost === 1550`, `recommendedProfit === 1620`
    - `priceListComparison.basePrice === 3000`, `priceListComparison.total === 3670`, `priceListComparison.profitPerKg === 1000`, `priceListComparison.status === 'good'`
  - Price-list status thresholds: cost share `<= 50%` -> `'good'`, `50% < share <= 70%` -> `'warn'`, `> 70%` -> `'bad'`.
  - Edge cases: `weightWithoutDecor = 0` -> `baseCostPerKg === 0`, `recommendedPricePerKg === 0`, no `NaN`/`Infinity`; `weightWithDecor = 1.8 < weightWithoutDecor = 2.0` -> `decorWeight === 0`.
- `formatClientQuote`: includes cake name, filling (when present), weight, price per kg, decor/packaging lines when > 0, and total; never includes words `себестоимость` or `закупка`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/calc.test.js`
Expected: FAIL (`Cannot find module '../js/calc.js'`)

- [ ] **Step 3: Implement `js/calc.js`**

Implement all functions listed in `Interfaces` in `js/calc.js` inside an IIFE that attaches `Calc` to `window.TortApp` in browsers and exports it via `module.exports` in Node.js. Handle floating-point rounding cleanly (`Math.round(x * 100) / 100` for currency/weight differences like `2.3 - 2.0 = 0.3`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/calc.test.js`
Expected: PASS (all assertions green)

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/specs/2026-12-05-cake-cost-calculator-design.md docs/superpowers/plans/2026-12-05-cake-cost-calculator.md js/calc.js tests/calc.test.js
git commit -m "feat: add cake cost calculation engine and unit tests"
```

---

### Task 2: Starter Presets, Product Catalog & Storage/Backup

**Files:**
- Create: `js/presets.js`
- Create: `js/storage.js`
- Test: `tests/storage.test.js`

**Interfaces:**
- Consumes: none
- Produces (`window.TortApp.Presets` / `module.exports` in `js/presets.js`):
  - `PRODUCT_CATEGORIES: string[]` (`['База', 'Молочка', 'Начинки и ягоды', 'Шоколад и орехи', 'Декор', 'Упаковка']`)
  - `FILLINGS: Array<{ id: string, name: string, productId: string }>` (клубника, малина, смородина, вишня)
  - `getInitialProducts() -> Product[]` where `Product` has `{ id, name, category, packAmount, packUnit, packPrice, isApprox }`
  - `getInitialCakes() -> Cake[]` where `Cake` has `{ id, name, priceListPerKg, hasFillings, defaultFillingId, weightWithoutDecor, weightWithDecor, baseMarkup, roundingStep, decorMarkup, baseItems, decorItems, packagingItems }`
- Produces (`window.TortApp.Storage` / `module.exports` in `js/storage.js`):
  - `STORAGE_KEY = 'tort_calc_state_v1'`
  - `SCHEMA_VERSION = 1`
  - `loadState(storage?) -> { version: 1, products: Product[], cakes: Cake[] }`
  - `saveState(state, storage?) -> void`
  - `exportStateJson(state) -> string`
  - `parseImportedState(jsonText) -> { ok: true, state } | { ok: false, error: string }`
  - `resetState(storage?) -> { version: 1, products: Product[], cakes: Cake[] }`

- [ ] **Step 1: Write failing tests in `tests/storage.test.js`**

Write `tests/storage.test.js` covering:
- `getInitialCakes()` returns exactly 6 presets matching the price list (`Ванильный` 1500, `Шоколадный` 1500, `Красный бархат` 1500, `Микадо` 1300, `Медовик` 1300, `Нутелла` 1300), with `hasFillings: true` on Ванильный and Шоколадный, and every `productId` referenced in preset `baseItems`/`packagingItems` exists in `getInitialProducts()`.
- `FILLINGS` has 4 entries (клубника, малина, смородина, вишня) whose `productId`s exist in `getInitialProducts()`.
- `loadState(mockStorage)` returns initial presets when storage is empty.
- `loadState(mockStorage)` falls back safely to initial presets when storage contains corrupted JSON (`'{bad json'`).
- `saveState` + `loadState` preserves edited products and cakes.
- `exportStateJson` + `parseImportedState` round-trips cleanly.
- `parseImportedState` returns `{ ok: false, error }` for invalid JSON, missing `products`/`cakes` arrays, or wrong types.
- `resetState(mockStorage)` restores initial 6 cakes and starter products and saves them to storage.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/storage.test.js`
Expected: FAIL (`Cannot find module '../js/presets.js'`)

- [ ] **Step 3: Implement `js/presets.js` and `js/storage.js`**

- In `js/presets.js`, define realistic ~2 kg starter recipes for all 6 cakes (Ванильный, Шоколадный, Красный бархат, Микадо, Медовик, Нутелла) and a starter product catalog (~22 common baking products across all 6 categories, plus box and cake board) so every preset immediately yields a realistic cost/kg out of the box. Return fresh clones from `getInitialProducts()` and `getInitialCakes()` so callers cannot mutate defaults.
- In `js/storage.js`, use `Presets` from `window.TortApp.Presets` (browser) or `require('./presets.js')` (Node). Default `storage` parameter to `window.localStorage` when available.

- [ ] **Step 4: Run all tests to verify they pass**

Run: `node --test`
Expected: PASS (all tests in `calc.test.js` and `storage.test.js` green)

- [ ] **Step 5: Commit**

```bash
git add js/presets.js js/storage.js tests/storage.test.js
git commit -m "feat: add price-list presets, starter products, and localStorage backup"
```

---

### Task 3: UI, Styling, App Controller & GitHub Pages Guide

**Files:**
- Create: `index.html`
- Create: `styles.css`
- Create: `js/app.js`
- Create: `README.md`

**Interfaces:**
- Consumes: `window.TortApp.Calc`, `window.TortApp.Presets`, `window.TortApp.Storage`
- Produces: Complete working 3-tab web app (`index.html`) and deployment instructions (`README.md`)

- [ ] **Step 1: Create `index.html`**

Build clean semantic Russian HTML5 with:
- Header with app title («Калькулятор тортов») and desktop tab buttons; mobile fixed bottom navigation bar with the same 3 tabs (`Калькулятор`, `Продукты`, `Мои торты`).
- Tab 1 (`#tab-calc`):
  - Preset/cake selector dropdown («Новый расчёт» + saved cakes), cake name input, optional price-list price (`₽/кг`) input, filling chips container (shown for cakes with `hasFillings` or toggleable), and «Сохранить торт» button.
  - Card «1. Продукты на основу торта»: dynamic list of ingredient rows (catalog product mode or quick one-off mode, used amount + compatible unit selector, live row cost, remove button) + «+ Из справочника» and «+ Разовый продукт» buttons + subtotal.
  - Card «2. Вес готового торта»: «Вес без декора (кг)» and optional «Итоговый вес с декором (кг)» with live badge showing calculated decor weight when applicable.
  - Card «3. Декор и упаковка (отдельно)»: decor items list (add from catalog or add fixed sum) + packaging items list (add from catalog or add fixed sum) with subtotals.
  - Card «4. Цена продажи и прибыль»:
    - Base cost & cost per 1 kg without decor.
    - Markup controls (`×2`, `×2.5`, `×3` + custom input), rounding controls (`Без округл.`, `до 50 ₽`, `до 100 ₽`), decor markup controls (`×1`, `+30%`, `+50%` + custom input).
    - Recommended price block (price/kg, base total, decor, packaging, grand total, total cost, net profit ₽ & %) + button «Скопировать цену (X ₽)».
    - Price-list comparison block (visible when `priceListPerKg > 0`): price/kg, total by price list, profit/kg, total profit, status badge (`Хорошая маржа` / `Маржа снизилась` / `Невыгодная цена`) + button «Скопировать по прайсу (Y ₽)».
- Tab 2 (`#tab-products`):
  - Search input, category filter chips, «+ Добавить продукт» expandable form, product cards with inline quick-edit for purchase amount/unit/price, auto-calculated unit price (`₽ / 100 г`, etc.), and delete button.
- Tab 3 (`#tab-cakes`):
  - Grid/list of saved cakes & 6 presets showing live `Себестоимость / кг`, `Прайс / кг`, `Прибыль / кг`, status pill, and buttons «Открыть в калькуляторе», «Дублировать», «Удалить».
  - «Резервная копия и сброс» card: «Скачать копию (.json)», «Загрузить копию (.json)», «Сбросить все данные к начальным».
- Toast notification container (`#toast`).
- Classic `<script>` tags in order: `js/presets.js`, `js/calc.js`, `js/storage.js`, `js/app.js`.

- [ ] **Step 2: Create `styles.css`**

Implement warm, inviting styling inspired by mom's price list:
- Palette: warm cream background (`#FFF9F3`), crisp white cards (`#FFFFFF`), soft peach surfaces (`#FFDFB8` / `#FFF0DC`), coral-orange primary (`#F27D52` / `#E0653A`), soft sky-blue accent (`#7CC4E0`), dark cocoa text (`#3A2618`), muted brown secondary text (`#7A6252`), status colors (green `#2E8B57`, amber `#D9822B`, red `#D64545`).
- Mobile-first layout: comfortable `>= 44px` tap targets, `16px` minimum font-size on inputs (prevents iOS Safari zoom), bottom tab bar on `< 768px`, clean 2-column summary on desktop (`>= 960px`).

- [ ] **Step 3: Implement `js/app.js`**

Wire all UI interactions cleanly:
- Load persisted state via `Storage.loadState()`, initialize active calculator state from the first preset (`Ванильный`) so mom immediately sees a working example.
- Live recalculation on every `input`/`change` event via `Calc.calcCakeSummary(...)` without losing input focus.
- Filling switcher for `Ванильный` / `Шоколадный`: swaps the filling ingredient row (e.g. strawberry -> cherry) cleanly while preserving the rest of the recipe.
- Product price edits in Tab 2 immediately persist via `Storage.saveState(...)` and automatically reflect in Tab 1 and Tab 3 calculations.
- Copy-to-clipboard buttons using `navigator.clipboard.writeText` with a textarea fallback for `file://` contexts, showing a confirmation toast.
- JSON backup download (`Blob` + temporary `<a download>`) and upload (`FileReader` + `Storage.parseImportedState` + confirmation dialog).
- Factory reset with `window.confirm` warning.

- [ ] **Step 4: Create `README.md`**

Write a concise Russian `README.md` explaining:
- What the site does and its file structure.
- How to open locally (just open `index.html`).
- How to publish on GitHub Pages in 2 minutes (push to GitHub -> Settings -> Pages -> Branch `main` / `/ (root)` -> Save).
- How to run tests (`node --test`).

- [ ] **Step 5: Verify end-to-end (tests + live browser check)**

- Run `node --test` and confirm all unit tests pass.
- Start a local static server or open `index.html` in the browser subagent to verify visually on both mobile and desktop viewports: zero console errors, all 3 tabs switch cleanly, switching presets and fillings updates calculations, editing a product price updates cake cost, and both copy buttons show the exact totals.

- [ ] **Step 6: Commit**

```bash
git add index.html styles.css js/app.js README.md
git commit -m "feat: build cake cost calculator UI, styling, and GitHub Pages guide"
```
