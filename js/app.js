(function () {
  'use strict';

  const { Calc, Presets, Storage, CloudConfig } = window.TortApp;

  let appState = Storage.loadState();
  let activeTab = 'calc';
  let activeProductCategory = 'Все';
  let productSearchQuery = '';
  let currentCake = null;
  let hasUnsavedCalcChanges = false;
  let toastTimer = null;
  let cloudPushTimer = null;
  const cloudEnabled = Storage.isCloudConfigured(CloudConfig);
  const pinRequired = Boolean(cloudEnabled && CloudConfig && CloudConfig.requirePin);
  let cloudPin = Storage.loadCloudPin();
  let cloudAuthFailed = false;

  const $ = (id) => document.getElementById(id);

  function getCloudConfigWithPin() {
    return Object.assign({}, CloudConfig, { pin: cloudPin });
  }

  function setCloudBadge(mode, text) {
    const el = $('cloud-status-btn');
    if (!el) return;
    el.className = `cloud-badge${mode ? ' ' + mode : ''}`;
    el.textContent = text;
  }

  function showLockScreen(errorMsg) {
    const screen = $('lock-screen');
    const errEl = $('lock-error');
    const input = $('lock-pin-input');
    if (!screen) return;
    screen.classList.remove('hidden');
    if (errorMsg) {
      errEl.textContent = errorMsg;
      errEl.classList.remove('hidden');
    } else {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    if (input) {
      input.value = '';
      setTimeout(() => input.focus(), 50);
    }
  }

  function hideLockScreen() {
    const screen = $('lock-screen');
    if (screen) screen.classList.add('hidden');
  }

  async function verifyAndUnlock(candidatePin) {
    const pin = String(candidatePin || '').trim();
    if (!pin) {
      showLockScreen('Введите код доступа');
      return false;
    }

    const submitBtn = $('lock-submit-btn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Проверяю...';
    }

    const testCfg = Object.assign({}, CloudConfig, { pin });
    let res = await Storage.fetchCloudState(testCfg);
    let verified = false;

    if (res.ok) {
      verified = true;
      appState = res.state;
      Storage.saveState(appState);
    } else if (res.empty) {
      // Если таблица пуста, проверяем право записи; при неверном коде RLS вернёт 401/403
      const pushRes = await Storage.pushCloudState(testCfg, appState);
      if (pushRes.ok) {
        verified = true;
      }
    }

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Войти';
    }

    if (verified) {
      cloudPin = pin;
      cloudAuthFailed = false;
      Storage.saveCloudPin(pin);
      hideLockScreen();
      setCloudBadge('synced', '☁ Синхронизировано');
      loadCakeIntoCalc(appState.cakes[0] ? appState.cakes[0].id : '');
      if (activeTab === 'products') renderProductsTab();
      if (activeTab === 'cakes') renderCakesTab();
      return true;
    }

    cloudPin = '';
    cloudAuthFailed = true;
    Storage.saveCloudPin('');
    showLockScreen(res.ok === false && !res.empty && !res.authError ? res.error : 'Неверный код доступа');
    return false;
  }

  function promptForCloudPin() {
    showLockScreen();
    return false;
  }

  function persistState() {
    Storage.saveState(appState);
    if (!cloudEnabled) return;
    if (pinRequired && !cloudPin) {
      setCloudBadge('error', '🔒 Ввести код');
      return;
    }

    setCloudBadge('syncing', '☁ Сохраняю...');
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(async () => {
      cloudPushTimer = null;
      const res = await Storage.pushCloudState(getCloudConfigWithPin(), appState);
      if (res.ok) {
        cloudAuthFailed = false;
        setCloudBadge('synced', '☁ Синхронизировано');
      } else if (res.authError) {
        cloudAuthFailed = true;
        setCloudBadge('error', '🔒 Неверный код');
        showToast('Неверный семейный код — нажмите на значок в шапке, чтобы ввести заново');
      } else {
        setCloudBadge('error', '⚠ Офлайн');
      }
    }, 600);
  }

  async function pullFromCloud(notifyUser) {
    if (!cloudEnabled) {
      if (notifyUser) {
        showToast('Облако не подключено — настройте js/cloud-config.js (см. README)');
      }
      return;
    }
    if (pinRequired && !cloudPin) {
      setCloudBadge('error', '🔒 Ввести код');
      if (notifyUser && promptForCloudPin()) {
        pullFromCloud(true);
      }
      return;
    }
    if (cloudPushTimer) return;

    setCloudBadge('syncing', '☁ Обновляю...');
    const res = await Storage.fetchCloudState(getCloudConfigWithPin());
    if (res.ok) {
      cloudAuthFailed = false;
      appState = res.state;
      Storage.saveState(appState);

      if (hasUnsavedCalcChanges && !notifyUser) {
        // Не стираем несохранённый расчёт пользователя — обновляем только цены и итоги
        refreshAllVisibleRowCosts();
        updateSummaryUI();
      } else {
        const keepId = currentCake && currentCake.id;
        const exists = keepId && appState.cakes.some((c) => c.id === keepId);
        loadCakeIntoCalc(exists ? keepId : appState.cakes[0] ? appState.cakes[0].id : '');
      }

      if (activeTab === 'products') renderProductsTab();
      if (activeTab === 'cakes') renderCakesTab();
      setCloudBadge('synced', '☁ Синхронизировано');
      if (notifyUser) showToast('Данные обновлены из облака');
    } else if (res.empty) {
      // Если код неверный, RLS возвращает пустой массив [] и при записи вернёт 403/401
      const pushRes = await Storage.pushCloudState(getCloudConfigWithPin(), appState);
      if (pushRes.ok) {
        cloudAuthFailed = false;
        setCloudBadge('synced', '☁ Синхронизировано');
        if (notifyUser) showToast('Данные синхронизированы');
      } else if (pushRes.authError) {
        cloudAuthFailed = true;
        setCloudBadge('error', '🔒 Неверный код');
        if (notifyUser) showToast('Неверный семейный код — нажмите на значок, чтобы ввести снова');
      } else {
        setCloudBadge('error', '⚠ Офлайн');
      }
    } else if (res.authError) {
      cloudAuthFailed = true;
      setCloudBadge('error', '🔒 Неверный код');
      if (notifyUser) showToast('Неверный семейный код');
    } else {
      setCloudBadge('error', '⚠ Нет связи');
      if (notifyUser) showToast(res.error || 'Не удалось связаться с облаком');
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function uid(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function showToast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function findProduct(productId) {
    return appState.products.find((p) => p.id === productId) || null;
  }

  function resolveItemCost(item) {
    if (!item) return 0;
    if (item.mode === 'fixed') {
      return Math.max(0, Calc.parseNum(item.fixedPrice));
    }
    if (item.mode === 'custom') {
      return Calc.calcIngredientCost({
        packAmount: item.packAmount,
        packUnit: item.packUnit,
        packPrice: item.packPrice,
        usedAmount: item.usedAmount,
        usedUnit: item.usedUnit
      });
    }
    const prod = findProduct(item.productId);
    if (!prod) return 0;
    return Calc.calcIngredientCost({
      packAmount: prod.packAmount,
      packUnit: prod.packUnit,
      packPrice: prod.packPrice,
      usedAmount: item.usedAmount,
      usedUnit: item.usedUnit
    });
  }

  function resolveItemPurchaseCost(item) {
    if (!item) return 0;
    if (item.mode === 'fixed') {
      return Math.max(0, Calc.parseNum(item.fixedPrice));
    }
    if (item.mode === 'custom') {
      return Calc.calcPurchaseTotals({
        packAmount: item.packAmount,
        packUnit: item.packUnit,
        packPrice: item.packPrice,
        packsBought: item.packsBought
      }).totalPrice;
    }
    const prod = findProduct(item.productId);
    if (!prod) return 0;
    return Calc.calcPurchaseTotals({
      packAmount: prod.packAmount,
      packUnit: prod.packUnit,
      packPrice: prod.packPrice,
      packsBought: item.packsBought
    }).totalPrice;
  }

  function computeCakeSummary(cake) {
    return Calc.calcCakeSummary({
      baseItems: (cake.baseItems || []).map((it) => ({ cost: resolveItemCost(it) })),
      decorItems: (cake.decorItems || []).map((it) => ({ cost: resolveItemCost(it) })),
      packagingItems: (cake.packagingItems || []).map((it) => ({ cost: resolveItemCost(it) })),
      weightWithoutDecor: cake.weightWithoutDecor,
      weightWithDecor: cake.weightWithDecor,
      baseMarkup: cake.baseMarkup,
      roundingStep: cake.roundingStep,
      decorMarkup: cake.decorMarkup,
      priceListPerKg: cake.priceListPerKg
    });
  }

  function createBlankCake() {
    return {
      id: null,
      name: 'Новый торт',
      priceListPerKg: 0,
      hasFillings: false,
      defaultFillingId: null,
      weightWithoutDecor: 2,
      weightWithDecor: 0,
      baseMarkup: 2.5,
      roundingStep: 50,
      decorMarkup: 1,
      baseItems: [],
      decorItems: [],
      packagingItems: []
    };
  }

  function loadCakeIntoCalc(cakeId) {
    const found = appState.cakes.find((c) => c.id === cakeId);
    currentCake = found ? clone(found) : createBlankCake();
    hasUnsavedCalcChanges = false;
    renderCalcAll();
  }

  /* ==================== NAVIGATION ==================== */

  function switchTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    if (tabName === 'calc') {
      renderCalcAll();
    } else if (tabName === 'products') {
      renderProductsTab();
    } else if (tabName === 'cakes') {
      renderCakesTab();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ==================== TAB 1: CALCULATOR ==================== */

  function renderCakeSelector() {
    const sel = $('calc-cake-select');
    const options = ['<option value="">— Новый расчёт —</option>'];
    for (const c of appState.cakes) {
      const priceHint =
        c.priceListPerKg > 0 ? ` (${escapeHtml(c.priceListPerKg)} ₽/кг)` : '';
      const selected = currentCake && currentCake.id === c.id ? ' selected' : '';
      options.push(
        `<option value="${escapeHtml(c.id)}"${selected}>${escapeHtml(c.name)}${priceHint}</option>`
      );
    }
    sel.innerHTML = options.join('');
  }

  function renderFillingChips() {
    const box = $('filling-box');
    const container = $('filling-chips');
    if (!currentCake.hasFillings) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    container.innerHTML = Presets.FILLINGS.map((f) => {
      const active = currentCake.defaultFillingId === f.id ? ' active' : '';
      return `<button type="button" class="chip${active}" data-filling-id="${escapeHtml(f.id)}">${escapeHtml(f.name)}</button>`;
    }).join('');
  }

  function buildProductOptions(selectedId, preferredCategories) {
    const sorted = [...appState.products].sort((a, b) => {
      const aPref = preferredCategories && preferredCategories.includes(a.category) ? 0 : 1;
      const bPref = preferredCategories && preferredCategories.includes(b.category) ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      return a.name.localeCompare(b.name, 'ru');
    });

    return sorted
      .map((p) => {
        const sel = p.id === selectedId ? ' selected' : '';
        const meta = `${escapeHtml(p.packAmount)} ${escapeHtml(p.packUnit)} — ${escapeHtml(p.packPrice)} ₽`;
        return `<option value="${escapeHtml(p.id)}"${sel}>${escapeHtml(p.name)} (${meta})</option>`;
      })
      .join('');
  }

  function buildUnitOptions(units, selected) {
    return units
      .map((u) => `<option value="${u}"${u === selected ? ' selected' : ''}>${u}</option>`)
      .join('');
  }

  function renderItemList(listKey, containerId, preferredCategories) {
    const list = currentCake[listKey] || [];
    const container = $(containerId);

    if (list.length === 0) {
      const emptyMsg =
        listKey === 'baseItems'
          ? 'Добавьте продукты для основы торта'
          : listKey === 'decorItems'
            ? 'Декор не добавлен (можно оставить пустым)'
            : 'Упаковка не добавлена';
      container.innerHTML = `<p class="empty-hint">${emptyMsg}</p>`;
      return;
    }

    container.innerHTML = list
      .map((item, idx) => {
        const cost = resolveItemCost(item);
        const costStr = Calc.formatMoney(cost);

        if (item.mode === 'fixed') {
          return `
            <div class="item-row" data-list="${listKey}" data-idx="${idx}">
              <div class="item-row-fixed">
                <input type="text" class="input" data-field="name" value="${escapeHtml(item.name || '')}" placeholder="Название (напр. Топпер)">
                <input type="text" inputmode="decimal" class="input" data-field="fixedPrice" value="${escapeHtml(item.fixedPrice ?? '')}" placeholder="Сумма ₽">
                <button type="button" class="btn-icon" data-action="remove-item" aria-label="Удалить">×</button>
              </div>
            </div>
          `;
        }

        if (item.mode === 'custom') {
          const allUnits = ['г', 'кг', 'мл', 'л', 'шт'];
          const compatUnits = Calc.getCompatibleUnits(item.packUnit || 'г');
          const pt = Calc.calcPurchaseTotals({
            packAmount: item.packAmount,
            packUnit: item.packUnit || 'г',
            packPrice: item.packPrice,
            packsBought: item.packsBought
          });
          const packHint =
            pt.packs > 1
              ? `Итого куплено: ${pt.totalAmount} ${pt.unit} на ${Calc.formatMoney(pt.totalPrice)}`
              : '';
          return `
            <div class="item-row" data-list="${listKey}" data-idx="${idx}">
              <div class="item-row-top">
                <input type="text" class="input" data-field="name" value="${escapeHtml(item.name || '')}" placeholder="Разовый продукт (напр. Фисташки)">
                <button type="button" class="btn-icon" data-action="remove-item" aria-label="Удалить">×</button>
              </div>
              <div class="item-inline-group">
                <span class="item-submeta">Закупка (1 пачка × кол-во пачек × цена пачки):</span>
                <div class="item-row-pack-4">
                  <input type="text" inputmode="decimal" class="input input-sm" data-field="packAmount" value="${escapeHtml(item.packAmount ?? '')}" placeholder="Вес">
                  <select class="input input-sm" data-field="packUnit">${buildUnitOptions(allUnits, item.packUnit || 'г')}</select>
                  <div class="input-suffix-wrap">
                    <input type="text" inputmode="decimal" class="input input-sm" data-field="packsBought" value="${escapeHtml(item.packsBought ?? 1)}" aria-label="Сколько пачек куплено" placeholder="1">
                    <span class="input-suffix">пач</span>
                  </div>
                  <div class="input-suffix-wrap">
                    <input type="text" inputmode="decimal" class="input input-sm" data-field="packPrice" value="${escapeHtml(item.packPrice ?? '')}" placeholder="Цена">
                    <span class="input-suffix">₽</span>
                  </div>
                </div>
                <span class="pack-total-hint${packHint ? '' : ' hidden'}" data-role="pack-hint">${escapeHtml(packHint)}</span>
              </div>
              <div class="item-inline-group">
                <span class="item-submeta">В торт:</span>
                <div class="item-row-bottom-all">
                  <input type="text" inputmode="decimal" class="input input-sm" data-field="usedAmount" value="${escapeHtml(item.usedAmount ?? '')}" placeholder="Потрачено">
                  <select class="input input-sm" data-field="usedUnit">${buildUnitOptions(compatUnits, item.usedUnit || compatUnits[0])}</select>
                  <button type="button" class="btn-mini" data-action="use-all" title="Подставить весь купленный объём">Всё</button>
                  <span class="item-cost" data-role="row-cost">${costStr}</span>
                </div>
              </div>
            </div>
          `;
        }

        // Catalog mode
        const prod = findProduct(item.productId);
        const isMissing = !prod;
        const allUnits = ['г', 'кг', 'мл', 'л', 'шт'];
        const compatUnits = prod ? Calc.getCompatibleUnits(prod.packUnit) : allUnits;
        const displayUnit = compatUnits.includes(item.usedUnit) ? item.usedUnit : compatUnits[0];
        if (prod && item.usedUnit !== displayUnit) {
          item.usedUnit = displayUnit;
        }
        const missingOption = isMissing
          ? '<option value="" disabled selected>⚠ Продукт удалён — выберите другой</option>'
          : '';
        let packHtml = '';
        if (prod) {
          const pt = Calc.calcPurchaseTotals({
            packAmount: prod.packAmount,
            packUnit: prod.packUnit,
            packPrice: prod.packPrice,
            packsBought: item.packsBought
          });
          const packHint =
            pt.packs > 1
              ? `Итого куплено: ${pt.totalAmount} ${pt.unit} на ${Calc.formatMoney(pt.totalPrice)}`
              : '';
          packHtml = `
            <div class="item-inline-group">
              <span class="item-submeta">Закупка (1 пачка × сколько пачек купил × цена 1 пачки):</span>
              <div class="item-row-pack-4">
                <input type="text" inputmode="decimal" class="input input-sm" data-pfield="packAmount" value="${escapeHtml(prod.packAmount)}" aria-label="Вес 1 пачки" placeholder="Вес">
                <select class="input input-sm" data-pfield="packUnit" aria-label="Ед. закупки">${buildUnitOptions(allUnits, prod.packUnit)}</select>
                <div class="input-suffix-wrap">
                  <input type="text" inputmode="decimal" class="input input-sm" data-field="packsBought" value="${escapeHtml(item.packsBought ?? 1)}" aria-label="Сколько пачек куплено" placeholder="1">
                  <span class="input-suffix">пач</span>
                </div>
                <div class="input-suffix-wrap">
                  <input type="text" inputmode="decimal" class="input input-sm" data-pfield="packPrice" value="${escapeHtml(prod.packPrice)}" aria-label="Цена 1 пачки" placeholder="Цена">
                  <span class="input-suffix">₽</span>
                </div>
              </div>
              <span class="pack-total-hint${packHint ? '' : ' hidden'}" data-role="pack-hint">${escapeHtml(packHint)}</span>
            </div>
          `;
        }

        return `
          <div class="item-row" data-list="${listKey}" data-idx="${idx}">
            <div class="item-row-top">
              <select class="input" data-field="productId">
                ${missingOption}${buildProductOptions(isMissing ? '' : item.productId, preferredCategories)}
              </select>
              <button type="button" class="btn-icon" data-action="remove-item" aria-label="Удалить">×</button>
            </div>
            ${packHtml}
            <div class="item-inline-group">
              <span class="item-submeta">В торт:</span>
              <div class="item-row-bottom-all">
                <input type="text" inputmode="decimal" class="input input-sm" data-field="usedAmount" value="${escapeHtml(item.usedAmount ?? '')}" placeholder="Сколько потрачено">
                <select class="input input-sm" data-field="usedUnit">${buildUnitOptions(compatUnits, displayUnit)}</select>
                <button type="button" class="btn-mini" data-action="use-all" title="Подставить весь купленный объём">Всё</button>
                <span class="item-cost" data-role="row-cost">${costStr}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderCalcControls() {
    $('calc-cake-name').value = currentCake.name || '';
    $('calc-pricelist-input').value =
      currentCake.priceListPerKg > 0 ? String(currentCake.priceListPerKg) : '';
    $('calc-weight-base').value =
      currentCake.weightWithoutDecor > 0 ? String(currentCake.weightWithoutDecor) : '';
    $('calc-weight-total').value =
      currentCake.weightWithDecor > 0 ? String(currentCake.weightWithDecor) : '';
    $('calc-markup-custom').value = String(currentCake.baseMarkup || 2.5);

    document.querySelectorAll('#markup-chips .chip').forEach((btn) => {
      btn.classList.toggle(
        'active',
        Calc.parseNum(btn.dataset.markup) === Calc.parseNum(currentCake.baseMarkup)
      );
    });
    document.querySelectorAll('#rounding-chips .chip').forEach((btn) => {
      btn.classList.toggle(
        'active',
        Calc.parseNum(btn.dataset.round) === Calc.parseNum(currentCake.roundingStep)
      );
    });
    document.querySelectorAll('#decor-markup-chips .chip').forEach((btn) => {
      btn.classList.toggle(
        'active',
        Calc.parseNum(btn.dataset.decorMarkup) === Calc.parseNum(currentCake.decorMarkup)
      );
    });
  }

  function updateSummaryUI() {
    const s = computeCakeSummary(currentCake);

    $('base-subtotal-pill').textContent = Calc.formatMoney(s.baseCost);
    $('decor-subtotal-pill').textContent = Calc.formatMoney(s.decorCost);
    $('packaging-subtotal-pill').textContent = Calc.formatMoney(s.packagingCost);

    const decorBadge = $('decor-weight-badge');
    if (s.decorWeight > 0) {
      decorBadge.textContent = `Вес декора: ${Calc.formatWeight(s.decorWeight)}`;
      decorBadge.classList.remove('hidden');
    } else {
      decorBadge.classList.add('hidden');
    }

    $('sum-base-cost').textContent = Calc.formatMoney(s.baseCost);
    $('sum-cost-per-kg').textContent = Calc.formatMoney(s.baseCostPerKg);

    $('sum-rec-per-kg').textContent = `${Calc.formatMoney(s.recommendedPricePerKg)} / кг`;
    $('sum-weight-label').textContent = Calc.formatWeight(s.weightWithoutDecor);
    $('sum-rec-base').textContent = Calc.formatMoney(s.recommendedBasePrice);
    $('sum-rec-decor').textContent = Calc.formatMoney(s.decorSellPrice);
    $('sum-rec-pack').textContent = Calc.formatMoney(s.packagingSellPrice);
    $('sum-rec-total').textContent = Calc.formatMoney(s.recommendedTotal);
    $('sum-total-cost').textContent = Calc.formatMoney(s.totalCost);
    $('sum-rec-profit').textContent = Calc.formatMoney(s.recommendedProfit);
    $('sum-rec-margin').textContent = `${s.recommendedMarginPercent}%`;
    const allItems = [
      ...(currentCake.baseItems || []),
      ...(currentCake.decorItems || []),
      ...(currentCake.packagingItems || [])
    ];
    const purchaseTotal = allItems.reduce((acc, it) => acc + resolveItemPurchaseCost(it), 0);
    $('sum-purchase-total').textContent = Calc.formatMoney(purchaseTotal);
    $('btn-copy-recommended').textContent = `Скопировать цену (${Calc.formatMoney(s.recommendedTotal)})`;

    const plPanel = $('pricelist-panel');
    if (s.priceListComparison) {
      const pl = s.priceListComparison;
      plPanel.classList.remove('hidden');
      $('sum-pl-per-kg').textContent = `${Calc.formatMoney(pl.pricePerKg)} / кг`;
      $('sum-pl-total').textContent = Calc.formatMoney(pl.total);
      $('sum-pl-profit-kg').textContent = Calc.formatMoney(pl.profitPerKg);
      $('sum-pl-profit').textContent = `${Calc.formatMoney(pl.profit)} (${pl.marginPercent}%)`;
      $('btn-copy-pricelist').textContent = `Скопировать по прайсу (${Calc.formatMoney(pl.total)})`;

      const statusEl = $('sum-pl-status');
      statusEl.className = `status-pill status-${pl.status}`;
      if (pl.status === 'good') {
        statusEl.textContent = 'Хорошая маржа';
        $('sum-pl-advice').textContent = `Себестоимость составляет ${pl.costSharePercent}% от цены прайса — комфортный запас прибыли.`;
      } else if (pl.status === 'warn') {
        statusEl.textContent = 'Маржа снизилась';
        $('sum-pl-advice').textContent = `Продукты съедают ${pl.costSharePercent}% от цены прайса. При желании можно поднять цену до ${Calc.formatMoney(s.recommendedPricePerKg)}/кг.`;
      } else {
        statusEl.textContent = 'Невыгодная цена';
        $('sum-pl-advice').textContent = `Себестоимость уже ${pl.costSharePercent}% от прайса! Рекомендуется поднять цену минимум до ${Calc.formatMoney(s.recommendedPricePerKg)}/кг.`;
      }
    } else {
      plPanel.classList.add('hidden');
    }
  }

  function updateRowPackHint(row, item) {
    const hintEl = row.querySelector('[data-role="pack-hint"]');
    if (!hintEl) return;
    let pt;
    if (item.mode === 'custom') {
      pt = Calc.calcPurchaseTotals({
        packAmount: item.packAmount,
        packUnit: item.packUnit || 'г',
        packPrice: item.packPrice,
        packsBought: item.packsBought
      });
    } else if (item.mode === 'catalog') {
      const prod = findProduct(item.productId);
      if (!prod) return;
      pt = Calc.calcPurchaseTotals({
        packAmount: prod.packAmount,
        packUnit: prod.packUnit,
        packPrice: prod.packPrice,
        packsBought: item.packsBought
      });
    } else {
      return;
    }
    if (pt.packs > 1) {
      hintEl.textContent = `Итого куплено: ${pt.totalAmount} ${pt.unit} на ${Calc.formatMoney(pt.totalPrice)}`;
      hintEl.classList.remove('hidden');
    } else {
      hintEl.textContent = '';
      hintEl.classList.add('hidden');
    }
  }

  function refreshAllVisibleRowCosts() {
    document.querySelectorAll('.calc-inputs .item-row').forEach((r) => {
      const lk = r.dataset.list;
      const i = Number(r.dataset.idx);
      const it = currentCake && currentCake[lk] && currentCake[lk][i];
      if (!it) return;
      const costEl = r.querySelector('[data-role="row-cost"]');
      if (costEl) {
        costEl.textContent = Calc.formatMoney(resolveItemCost(it));
      }
      updateRowPackHint(r, it);
    });
  }

  function renderCalcAll() {
    renderCakeSelector();
    renderCalcControls();
    renderFillingChips();
    renderItemList('baseItems', 'base-items-list', ['База', 'Молочка', 'Начинки и ягоды', 'Шоколад и орехи']);
    renderItemList('decorItems', 'decor-items-list', ['Декор', 'Начинки и ягоды', 'Шоколад и орехи']);
    renderItemList('packagingItems', 'packaging-items-list', ['Упаковка']);
    updateSummaryUI();
  }

  function handleFillingSwitch(fillingId) {
    const filling = Presets.FILLINGS.find((f) => f.id === fillingId);
    if (!filling) return;
    currentCake.defaultFillingId = filling.id;

    const fillingProductIds = new Set(Presets.FILLINGS.map((f) => f.productId));
    const existing = currentCake.baseItems.find(
      (it) => it.mode === 'catalog' && (it.isFilling || fillingProductIds.has(it.productId))
    );

    if (existing) {
      existing.productId = filling.productId;
      existing.isFilling = true;
    } else {
      currentCake.baseItems.push({
        mode: 'catalog',
        productId: filling.productId,
        usedAmount: 250,
        usedUnit: 'г',
        isFilling: true
      });
    }

    renderFillingChips();
    hasUnsavedCalcChanges = true;
    renderItemList('baseItems', 'base-items-list', ['База', 'Молочка', 'Начинки и ягоды', 'Шоколад и орехи']);
    updateSummaryUI();
  }

  function saveCurrentCake() {
    const name = ($('calc-cake-name').value || '').trim() || 'Без названия';
    currentCake.name = name;

    const existingIdx = currentCake.id
      ? appState.cakes.findIndex((c) => c.id === currentCake.id)
      : -1;

    if (existingIdx >= 0) {
      appState.cakes[existingIdx] = clone(currentCake);
      showToast(`Торт «${name}» обновлён`);
    } else {
      currentCake.id = uid('cake');
      appState.cakes.push(clone(currentCake));
      showToast(`Торт «${name}» сохранён в «Мои торты»`);
    }

    hasUnsavedCalcChanges = false;
    persistState();
    renderCakeSelector();
  }

  function copyQuote(mode) {
    const s = computeCakeSummary(currentCake);
    const filling = currentCake.hasFillings
      ? Presets.FILLINGS.find((f) => f.id === currentCake.defaultFillingId)
      : null;

    const isPriceList = mode === 'pricelist' && s.priceListComparison;
    const text = Calc.formatClientQuote({
      cakeName: currentCake.name,
      fillingName: filling ? filling.name : '',
      weightWithoutDecor: s.weightWithoutDecor,
      weightWithDecor: s.weightWithDecor,
      pricePerKg: isPriceList ? s.priceListComparison.pricePerKg : s.recommendedPricePerKg,
      basePrice: isPriceList ? s.priceListComparison.basePrice : s.recommendedBasePrice,
      decorPrice: s.decorSellPrice,
      packagingPrice: s.packagingSellPrice,
      total: isPriceList ? s.priceListComparison.total : s.recommendedTotal
    });

    const onSuccess = () => showToast('Расчёт для клиента скопирован!');

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onSuccess).catch(() => fallbackCopy(text, onSuccess));
    } else {
      fallbackCopy(text, onSuccess);
    }
  }

  function fallbackCopy(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      cb();
    } catch (_) {
      showToast('Не удалось скопировать автоматически');
    }
    document.body.removeChild(ta);
  }

  /* ==================== TAB 2: PRODUCTS ==================== */

  function renderProductCategoryChips() {
    const cats = ['Все', ...Presets.PRODUCT_CATEGORIES];
    $('product-cat-chips').innerHTML = cats
      .map((cat) => {
        const active = cat === activeProductCategory ? ' active' : '';
        return `<button type="button" class="chip${active}" data-prod-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`;
      })
      .join('');
  }

  function renderProductsTab() {
    renderProductCategoryChips();
    const q = productSearchQuery.trim().toLowerCase();
    const filtered = appState.products.filter((p) => {
      const catOk = activeProductCategory === 'Все' || p.category === activeProductCategory;
      const qOk = !q || p.name.toLowerCase().includes(q);
      return catOk && qOk;
    });

    const listEl = $('products-list');
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="card"><p class="empty-hint">Ничего не найдено. Попробуйте другой запрос или добавьте новый продукт.</p></div>';
      return;
    }

    const units = ['г', 'кг', 'мл', 'л', 'шт'];
    listEl.innerHTML = filtered
      .map((p) => {
        const norm = Calc.calcNormalizedUnitPrice(p.packAmount, p.packUnit, p.packPrice);
        return `
          <div class="product-card" data-product-id="${escapeHtml(p.id)}">
            <div class="product-card-head">
              <div>
                <h3 class="product-name">${escapeHtml(p.name)}</h3>
                <span class="product-cat">${escapeHtml(p.category)}</span>
              </div>
              <span class="product-unit-price" data-role="unit-price">${norm.price} ${norm.label}</span>
            </div>
            <div class="product-edit-row">
              <input type="text" inputmode="decimal" class="input" data-pfield="packAmount" value="${escapeHtml(p.packAmount)}" aria-label="Вес или количество">
              <select class="input" data-pfield="packUnit" aria-label="Единица">${buildUnitOptions(units, p.packUnit)}</select>
              <input type="text" inputmode="decimal" class="input" data-pfield="packPrice" value="${escapeHtml(p.packPrice)}" aria-label="Цена закупки в рублях" placeholder="₽">
              <button type="button" class="btn-icon" data-action="delete-product" aria-label="Удалить продукт">×</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  /* ==================== TAB 3: MY CAKES ==================== */

  function renderCakesTab() {
    const grid = $('cakes-grid');
    if (appState.cakes.length === 0) {
      grid.innerHTML = '<div class="card"><p class="empty-hint">Пока нет сохранённых тортов. Нажмите «+ Новый торт».</p></div>';
      return;
    }

    grid.innerHTML = appState.cakes
      .map((cake) => {
        const s = computeCakeSummary(cake);
        const pl = s.priceListComparison;
        const statusHtml = pl
          ? `<span class="status-pill status-${pl.status}">${
              pl.status === 'good'
                ? 'Хорошая маржа'
                : pl.status === 'warn'
                  ? 'Маржа снизилась'
                  : 'Невыгодно'
            }</span>`
          : '';
        const fillingsNote = cake.hasFillings
          ? 'Начинки: клубника, малина, смородина, вишня'
          : `Вес основы: ${Calc.formatWeight(cake.weightWithoutDecor)}`;

        return `
          <div class="cake-card" data-cake-id="${escapeHtml(cake.id)}">
            <div class="cake-card-head">
              <div>
                <h3 class="cake-card-title">${escapeHtml(cake.name)}</h3>
                <p class="cake-card-sub">${fillingsNote}</p>
              </div>
              ${statusHtml}
            </div>

            <div class="cake-stats">
              <div class="cake-stat">
                <span>Себест. / кг</span>
                <strong>${Calc.formatMoney(s.baseCostPerKg)}</strong>
              </div>
              <div class="cake-stat">
                <span>Прайс / кг</span>
                <strong>${cake.priceListPerKg > 0 ? Calc.formatMoney(cake.priceListPerKg) : '—'}</strong>
              </div>
              <div class="cake-stat">
                <span>Прибыль / кг</span>
                <strong>${pl ? Calc.formatMoney(pl.profitPerKg) : Calc.formatMoney(s.recommendedPricePerKg - s.baseCostPerKg)}</strong>
              </div>
            </div>

            <div class="btn-row wrap">
              <button type="button" class="btn btn-primary btn-sm" data-action="open-cake">Открыть в калькуляторе</button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="duplicate-cake">Дублировать</button>
              <button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete-cake">Удалить</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  /* ==================== EVENT WIRING ==================== */

  function bindEvents() {
    // Tab navigation
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Cake select & meta inputs
    $('calc-cake-select').addEventListener('change', (e) => {
      loadCakeIntoCalc(e.target.value);
    });

    $('calc-cake-name').addEventListener('input', (e) => {
      currentCake.name = e.target.value;
      hasUnsavedCalcChanges = true;
    });

    $('calc-pricelist-input').addEventListener('input', (e) => {
      currentCake.priceListPerKg = Math.max(0, Calc.parseNum(e.target.value));
      hasUnsavedCalcChanges = true;
      updateSummaryUI();
    });

    $('calc-weight-base').addEventListener('input', (e) => {
      currentCake.weightWithoutDecor = Math.max(0, Calc.parseNum(e.target.value));
      hasUnsavedCalcChanges = true;
      updateSummaryUI();
    });

    $('calc-weight-total').addEventListener('input', (e) => {
      currentCake.weightWithDecor = Math.max(0, Calc.parseNum(e.target.value));
      hasUnsavedCalcChanges = true;
      updateSummaryUI();
    });

    $('btn-save-cake').addEventListener('click', saveCurrentCake);
    $('btn-new-calc').addEventListener('click', () => {
      currentCake = createBlankCake();
      renderCalcAll();
      showToast('Начат новый расчёт');
    });

    // Filling chips
    $('filling-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filling-id]');
      if (!btn) return;
      handleFillingSwitch(btn.dataset.fillingId);
    });

    // Add item buttons
    $('btn-add-base-catalog').addEventListener('click', () => {
      const first = appState.products[0];
      currentCake.baseItems.push({
        mode: 'catalog',
        productId: first ? first.id : '',
        usedAmount: 100,
        usedUnit: first ? Calc.getCompatibleUnits(first.packUnit)[0] : 'г'
      });
      hasUnsavedCalcChanges = true;
      renderItemList('baseItems', 'base-items-list', ['База', 'Молочка', 'Начинки и ягоды', 'Шоколад и орехи']);
      updateSummaryUI();
    });

    $('btn-add-base-custom').addEventListener('click', () => {
      currentCake.baseItems.push({
        mode: 'custom',
        name: '',
        packAmount: 500,
        packUnit: 'г',
        packPrice: 0,
        usedAmount: 100,
        usedUnit: 'г'
      });
      renderItemList('baseItems', 'base-items-list', ['База', 'Молочка', 'Начинки и ягоды', 'Шоколад и орехи']);
      updateSummaryUI();
    });

    $('btn-add-decor-fixed').addEventListener('click', () => {
      currentCake.decorItems.push({ mode: 'fixed', name: '', fixedPrice: '' });
      hasUnsavedCalcChanges = true;
      renderItemList('decorItems', 'decor-items-list', ['Декор', 'Начинки и ягоды', 'Шоколад и орехи']);
      updateSummaryUI();
    });

    $('btn-add-decor-catalog').addEventListener('click', () => {
      const decorProd =
        appState.products.find((p) => p.category === 'Декор') || appState.products[0];
      currentCake.decorItems.push({
        mode: 'catalog',
        productId: decorProd ? decorProd.id : '',
        usedAmount: 100,
        usedUnit: decorProd ? Calc.getCompatibleUnits(decorProd.packUnit)[0] : 'г'
      });
      renderItemList('decorItems', 'decor-items-list', ['Декор', 'Начинки и ягоды', 'Шоколад и орехи']);
      updateSummaryUI();
    });

    $('btn-add-pack-catalog').addEventListener('click', () => {
      const packProd =
        appState.products.find((p) => p.category === 'Упаковка') || appState.products[0];
      currentCake.packagingItems.push({
        mode: 'catalog',
        productId: packProd ? packProd.id : '',
        usedAmount: 1,
        usedUnit: packProd ? Calc.getCompatibleUnits(packProd.packUnit)[0] : 'шт'
      });
      renderItemList('packagingItems', 'packaging-items-list', ['Упаковка']);
      updateSummaryUI();
    });

    $('btn-add-pack-fixed').addEventListener('click', () => {
      currentCake.packagingItems.push({ mode: 'fixed', name: '', fixedPrice: '' });
      renderItemList('packagingItems', 'packaging-items-list', ['Упаковка']);
      updateSummaryUI();
    });

    // Delegated item edits inside Calculator
    function updateCatalogOptionLabels(prod) {
      const text = `${prod.name} (${prod.packAmount} ${prod.packUnit} — ${prod.packPrice} ₽)`;
      document
        .querySelectorAll(`.calc-inputs select[data-field="productId"] option[value="${CSS.escape(prod.id)}"]`)
        .forEach((opt) => {
          opt.textContent = text;
        });
    }

    const calcInputs = document.querySelector('.calc-inputs');
    calcInputs.addEventListener('input', (e) => {
      const row = e.target.closest('.item-row');
      if (!row) return;
      const listKey = row.dataset.list;
      const idx = Number(row.dataset.idx);
      const item = currentCake[listKey][idx];
      if (!item) return;

      const pfield = e.target.dataset.pfield;
      if (pfield && item.mode === 'catalog') {
        const prod = findProduct(item.productId);
        if (!prod) return;
        prod[pfield] = Calc.parseNum(e.target.value);
        prod.isApprox = false;
        persistState();
        updateCatalogOptionLabels(prod);
        refreshAllVisibleRowCosts();
        updateSummaryUI();
        return;
      }

      const field = e.target.dataset.field;
      if (!field) return;

      item[field] = e.target.value;
      hasUnsavedCalcChanges = true;

      const costEl = row.querySelector('[data-role="row-cost"]');
      if (costEl) {
        costEl.textContent = Calc.formatMoney(resolveItemCost(item));
      }
      updateRowPackHint(row, item);
      updateSummaryUI();
    });

    calcInputs.addEventListener('change', (e) => {
      const row = e.target.closest('.item-row');
      if (!row) return;
      const listKey = row.dataset.list;
      const idx = Number(row.dataset.idx);
      const item = currentCake[listKey][idx];
      if (!item) return;

      const pfield = e.target.dataset.pfield;
      if (pfield === 'packUnit' && item.mode === 'catalog') {
        const prod = findProduct(item.productId);
        if (!prod) return;
        prod.packUnit = e.target.value;
        const compat = Calc.getCompatibleUnits(prod.packUnit);
        Storage.syncProductUnitInCakes(appState.cakes, prod.id, compat[0], compat);
        Storage.syncProductUnitInCakes([currentCake], prod.id, compat[0], compat);
        persistState();
        renderItemList('baseItems', 'base-items-list', ['База', 'Молочка', 'Начинки и ягоды', 'Шоколад и орехи']);
        renderItemList('decorItems', 'decor-items-list', ['Декор', 'Начинки и ягоды', 'Шоколад и орехи']);
        renderItemList('packagingItems', 'packaging-items-list', ['Упаковка']);
        updateSummaryUI();
        return;
      }

      const field = e.target.dataset.field;
      if (!field) return;

      item[field] = e.target.value;
      hasUnsavedCalcChanges = true;

      if (field === 'productId' || field === 'packUnit') {
        const refUnit =
          field === 'productId'
            ? (findProduct(item.productId) || {}).packUnit || 'г'
            : item.packUnit;
        const compat = Calc.getCompatibleUnits(refUnit);
        if (!compat.includes(item.usedUnit)) {
          item.usedUnit = compat[0];
        }
        const map = {
          baseItems: ['base-items-list', ['База', 'Молочка', 'Начинки и ягоды', 'Шоколад и орехи']],
          decorItems: ['decor-items-list', ['Декор', 'Начинки и ягоды', 'Шоколад и орехи']],
          packagingItems: ['packaging-items-list', ['Упаковка']]
        };
        renderItemList(listKey, map[listKey][0], map[listKey][1]);
      } else {
        const costEl = row.querySelector('[data-role="row-cost"]');
        if (costEl) {
          costEl.textContent = Calc.formatMoney(resolveItemCost(item));
        }
      }
      updateSummaryUI();
    });

    calcInputs.addEventListener('click', (e) => {
      const useAllBtn = e.target.closest('[data-action="use-all"]');
      if (useAllBtn) {
        const row = useAllBtn.closest('.item-row');
        const listKey = row.dataset.list;
        const idx = Number(row.dataset.idx);
        const item = currentCake[listKey][idx];
        if (!item) return;

        let pt;
        if (item.mode === 'custom') {
          pt = Calc.calcPurchaseTotals({
            packAmount: item.packAmount,
            packUnit: item.packUnit || 'г',
            packPrice: item.packPrice,
            packsBought: item.packsBought
          });
        } else if (item.mode === 'catalog') {
          const prod = findProduct(item.productId);
          if (!prod) return;
          pt = Calc.calcPurchaseTotals({
            packAmount: prod.packAmount,
            packUnit: prod.packUnit,
            packPrice: prod.packPrice,
            packsBought: item.packsBought
          });
        }
        if (pt) {
          item.usedAmount = pt.totalAmount;
          item.usedUnit = pt.unit;
          hasUnsavedCalcChanges = true;
          const usedInput = row.querySelector('[data-field="usedAmount"]');
          const unitSel = row.querySelector('[data-field="usedUnit"]');
          if (usedInput) usedInput.value = String(pt.totalAmount);
          if (unitSel) unitSel.value = pt.unit;
          const costEl = row.querySelector('[data-role="row-cost"]');
          if (costEl) costEl.textContent = Calc.formatMoney(resolveItemCost(item));
          updateSummaryUI();
        }
        return;
      }

      const btn = e.target.closest('[data-action="remove-item"]');
      if (!btn) return;
      const row = btn.closest('.item-row');
      const listKey = row.dataset.list;
      const idx = Number(row.dataset.idx);
      currentCake[listKey].splice(idx, 1);
      hasUnsavedCalcChanges = true;
      const map = {
        baseItems: ['base-items-list', ['База', 'Молочка', 'Начинки и ягоды', 'Шоколад и орехи']],
        decorItems: ['decor-items-list', ['Декор', 'Начинки и ягоды', 'Шоколад и орехи']],
        packagingItems: ['packaging-items-list', ['Упаковка']]
      };
      renderItemList(listKey, map[listKey][0], map[listKey][1]);
      updateSummaryUI();
    });

    // Markup, rounding, decor markup chips
    $('markup-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-markup]');
      if (!btn) return;
      currentCake.baseMarkup = Calc.parseNum(btn.dataset.markup);
      $('calc-markup-custom').value = String(currentCake.baseMarkup);
      renderCalcControls();
      updateSummaryUI();
    });

    $('calc-markup-custom').addEventListener('input', (e) => {
      currentCake.baseMarkup = Math.max(0, Calc.parseNum(e.target.value));
      document.querySelectorAll('#markup-chips .chip').forEach((btn) => {
        btn.classList.toggle(
          'active',
          Calc.parseNum(btn.dataset.markup) === currentCake.baseMarkup
        );
      });
      updateSummaryUI();
    });

    $('rounding-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-round]');
      if (!btn) return;
      currentCake.roundingStep = Calc.parseNum(btn.dataset.round);
      renderCalcControls();
      updateSummaryUI();
    });

    $('decor-markup-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-decor-markup]');
      if (!btn) return;
      currentCake.decorMarkup = Calc.parseNum(btn.dataset.decorMarkup);
      renderCalcControls();
      updateSummaryUI();
    });

    // Copy buttons
    $('btn-copy-recommended').addEventListener('click', () => copyQuote('recommended'));
    $('btn-copy-pricelist').addEventListener('click', () => copyQuote('pricelist'));

    // Products Tab
    $('new-prod-cat').innerHTML = Presets.PRODUCT_CATEGORIES.map(
      (c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
    ).join('');

    $('btn-toggle-add-product').addEventListener('click', () => {
      $('add-product-form').classList.toggle('hidden');
      $('new-prod-name').focus();
    });

    $('btn-cancel-add-product').addEventListener('click', () => {
      $('add-product-form').classList.add('hidden');
    });

    $('add-product-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('new-prod-name').value.trim();
      const category = $('new-prod-cat').value;
      const packPrice = Calc.parseNum($('new-prod-price').value);
      const packAmount = Calc.parseNum($('new-prod-amount').value);
      const packUnit = $('new-prod-unit').value;

      if (!name || packAmount <= 0 || packPrice <= 0) {
        showToast('Заполните название, вес и цену продукта');
        return;
      }

      appState.products.unshift({
        id: uid('prod'),
        name,
        category,
        packAmount,
        packUnit,
        packPrice,
        isApprox: false
      });

      persistState();
      e.target.reset();
      $('add-product-form').classList.add('hidden');
      renderProductsTab();
      showToast(`Продукт «${name}» добавлен`);
    });

    $('product-search').addEventListener('input', (e) => {
      productSearchQuery = e.target.value;
      renderProductsTab();
    });

    $('product-cat-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-prod-cat]');
      if (!btn) return;
      activeProductCategory = btn.dataset.prodCat;
      renderProductsTab();
    });

    $('products-list').addEventListener('input', (e) => {
      const card = e.target.closest('.product-card');
      if (!card) return;
      const field = e.target.dataset.pfield;
      if (!field) return;
      const prod = findProduct(card.dataset.productId);
      if (!prod) return;

      prod[field] = field === 'packUnit' ? e.target.value : Calc.parseNum(e.target.value);
      prod.isApprox = false;
      persistState();

      const norm = Calc.calcNormalizedUnitPrice(prod.packAmount, prod.packUnit, prod.packPrice);
      const upEl = card.querySelector('[data-role="unit-price"]');
      if (upEl) upEl.textContent = `${norm.price} ${norm.label}`;
    });

    $('products-list').addEventListener('change', (e) => {
      const card = e.target.closest('.product-card');
      if (!card) return;
      const field = e.target.dataset.pfield;
      if (field !== 'packUnit') return;
      const prod = findProduct(card.dataset.productId);
      if (!prod) return;

      prod.packUnit = e.target.value;
      const compat = Calc.getCompatibleUnits(prod.packUnit);
      Storage.syncProductUnitInCakes(appState.cakes, prod.id, compat[0], compat);
      if (currentCake) {
        Storage.syncProductUnitInCakes([currentCake], prod.id, compat[0], compat);
      }
      persistState();
      const norm = Calc.calcNormalizedUnitPrice(prod.packAmount, prod.packUnit, prod.packPrice);
      const upEl = card.querySelector('[data-role="unit-price"]');
      if (upEl) upEl.textContent = `${norm.price} ${norm.label}`;
    });

    $('products-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="delete-product"]');
      if (!btn) return;
      const card = btn.closest('.product-card');
      const prod = findProduct(card.dataset.productId);
      if (!prod) return;
      if (!window.confirm(`Удалить продукт «${prod.name}»?`)) return;

      appState.products = appState.products.filter((p) => p.id !== prod.id);
      persistState();
      renderProductsTab();
      showToast(`Продукт «${prod.name}» удалён`);
    });

    // My Cakes Tab
    $('btn-create-cake-from-tab').addEventListener('click', () => {
      currentCake = createBlankCake();
      switchTab('calc');
    });

    $('cakes-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.cake-card');
      if (!card) return;
      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;

      const cakeId = card.dataset.cakeId;
      const cake = appState.cakes.find((c) => c.id === cakeId);
      if (!cake) return;

      const action = actionBtn.dataset.action;
      if (action === 'open-cake') {
        loadCakeIntoCalc(cake.id);
        switchTab('calc');
      } else if (action === 'duplicate-cake') {
        const copy = clone(cake);
        copy.id = uid('cake');
        copy.name = `${cake.name} (копия)`;
        appState.cakes.push(copy);
        persistState();
        renderCakesTab();
        showToast(`Создана копия «${copy.name}»`);
      } else if (action === 'delete-cake') {
        if (!window.confirm(`Удалить торт «${cake.name}»?`)) return;
        appState.cakes = appState.cakes.filter((c) => c.id !== cake.id);
        persistState();
        if (currentCake && currentCake.id === cake.id) {
          currentCake.id = null;
        }
        renderCakesTab();
        showToast(`Торт «${cake.name}» удалён`);
      }
    });

    // Backup & Reset
    $('btn-export-json').addEventListener('click', () => {
      const json = Storage.exportStateJson(appState);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tort-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Резервная копия скачана');
    });

    $('input-import-json').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        const res = Storage.parseImportedState(String(reader.result || ''));
        if (!res.ok) {
          showToast(res.error);
          return;
        }
        if (
          !window.confirm(
            `Загрузить копию (${res.state.products.length} продуктов, ${res.state.cakes.length} тортов)? Текущие данные будут заменены.`
          )
        ) {
          return;
        }
        appState = res.state;
        persistState();
        loadCakeIntoCalc(appState.cakes[0] ? appState.cakes[0].id : '');
        renderCakesTab();
        showToast('Резервная копия успешно загружена');
      };
      reader.readAsText(file);
    });

    $('btn-reset-all').addEventListener('click', () => {
      if (
        !window.confirm(
          'Сбросить все продукты и торты к начальным значениям? Ваши изменения будут удалены.'
        )
      ) {
        return;
      }
      appState = Storage.resetState();
      persistState();
      loadCakeIntoCalc(appState.cakes[0] ? appState.cakes[0].id : '');
      renderCakesTab();
      showToast('Данные сброшены к начальным');
    });
    $('lock-form').addEventListener('submit', (e) => {
      e.preventDefault();
      verifyAndUnlock($('lock-pin-input').value);
    });

    const logoutBtn = $('btn-logout-pin');
    if (logoutBtn && pinRequired) {
      logoutBtn.classList.remove('hidden');
      logoutBtn.addEventListener('click', () => {
        if (!window.confirm('Выйти и забыть код доступа на этом устройстве?')) return;
        cloudPin = '';
        Storage.saveCloudPin('');
        showLockScreen();
      });
    }

    $('cloud-status-btn').addEventListener('click', () => {
      if (pinRequired && (!cloudPin || cloudAuthFailed)) {
        showLockScreen();
      } else {
        pullFromCloud(true);
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && cloudEnabled && (!pinRequired || cloudPin)) {
        pullFromCloud(false);
      }
    });
  }

  function init() {
    bindEvents();
    loadCakeIntoCalc(appState.cakes[0] ? appState.cakes[0].id : '');
    if (pinRequired) {
      if (cloudPin) {
        // Проверяем сохранённый код при входе; пока проверяем — не показываем чужие данные
        showLockScreen();
        verifyAndUnlock(cloudPin);
      } else {
        showLockScreen();
      }
    } else if (cloudEnabled) {
      pullFromCloud(false);
    } else {
      setCloudBadge('', 'Локально');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
