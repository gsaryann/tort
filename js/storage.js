(function (root) {
  'use strict';

  const Presets =
    typeof module !== 'undefined' && module.exports
      ? require('./presets.js')
      : root.TortApp && root.TortApp.Presets;

  const STORAGE_KEY = 'tort_calc_state_v1';
  const SCHEMA_VERSION = 1;

  function getDefaultStorage() {
    try {
      return typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : null;
    } catch (_) {
      return null;
    }
  }

  function buildInitialState() {
    return {
      version: SCHEMA_VERSION,
      products: Presets.getInitialProducts(),
      cakes: Presets.getInitialCakes()
    };
  }

  function isValidProduct(p) {
    return Boolean(
      p &&
        typeof p === 'object' &&
        typeof p.id === 'string' &&
        typeof p.name === 'string' &&
        typeof p.packUnit === 'string'
    );
  }

  function isValidCake(c) {
    return Boolean(
      c &&
        typeof c === 'object' &&
        typeof c.id === 'string' &&
        typeof c.name === 'string' &&
        Array.isArray(c.baseItems) &&
        Array.isArray(c.decorItems) &&
        Array.isArray(c.packagingItems)
    );
  }

  function isValidStateObject(obj) {
    return Boolean(
      obj &&
        typeof obj === 'object' &&
        Array.isArray(obj.products) &&
        Array.isArray(obj.cakes) &&
        obj.products.every(isValidProduct) &&
        obj.cakes.every(isValidCake)
    );
  }

  function syncProductUnitInCakes(cakes, productId, defaultUnit, compatibleUnits) {
    if (!Array.isArray(cakes)) return;
    const keys = ['baseItems', 'decorItems', 'packagingItems'];
    for (const cake of cakes) {
      if (!cake || typeof cake !== 'object') continue;
      for (const key of keys) {
        const list = cake[key];
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          if (
            item &&
            item.mode === 'catalog' &&
            item.productId === productId &&
            !compatibleUnits.includes(item.usedUnit)
          ) {
            item.usedUnit = defaultUnit;
          }
        }
      }
    }
  }

  function loadState(storage) {
    const store = storage || getDefaultStorage();
    if (!store) return buildInitialState();

    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) return buildInitialState();
      const parsed = JSON.parse(raw);
      if (!isValidStateObject(parsed)) return buildInitialState();
      return {
        version: SCHEMA_VERSION,
        products: parsed.products,
        cakes: parsed.cakes
      };
    } catch (_) {
      return buildInitialState();
    }
  }

  function saveState(state, storage) {
    const store = storage || getDefaultStorage();
    if (!store) return;

    const payload = {
      version: SCHEMA_VERSION,
      products: Array.isArray(state.products) ? state.products : [],
      cakes: Array.isArray(state.cakes) ? state.cakes : []
    };

    try {
      store.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {
      // Ignore quota / private mode errors safely
    }
  }

  function exportStateJson(state) {
    const payload = {
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      products: Array.isArray(state.products) ? state.products : [],
      cakes: Array.isArray(state.cakes) ? state.cakes : []
    };
    return JSON.stringify(payload, null, 2);
  }

  function parseImportedState(jsonText) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) {
      return { ok: false, error: 'Файл пустой.' };
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_) {
      return { ok: false, error: 'Не удалось прочитать файл — повреждённый JSON.' };
    }

    if (!isValidStateObject(parsed)) {
      return {
        ok: false,
        error: 'Неверный формат резервной копии: не найдены списки продуктов и тортов.'
      };
    }

    return {
      ok: true,
      state: {
        version: SCHEMA_VERSION,
        products: parsed.products,
        cakes: parsed.cakes
      }
    };
  }

  function resetState(storage) {
    const fresh = buildInitialState();
    saveState(fresh, storage);
    return fresh;
  }

  const Storage = {
    STORAGE_KEY,
    SCHEMA_VERSION,
    loadState,
    saveState,
    exportStateJson,
    parseImportedState,
    resetState,
    syncProductUnitInCakes
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Storage;
  } else {
    root.TortApp = root.TortApp || {};
    root.TortApp.Storage = Storage;
  }
})(typeof window !== 'undefined' ? window : globalThis);
