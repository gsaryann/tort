(function (root) {
  'use strict';

  const Presets =
    typeof module !== 'undefined' && module.exports
      ? require('./presets.js')
      : root.TortApp && root.TortApp.Presets;

  const STORAGE_KEY = 'tort_calc_state_v1';
  const PIN_STORAGE_KEY = 'tort_cloud_pin_v1';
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

  function isCloudConfigured(config) {
    return Boolean(
      config &&
        typeof config.url === 'string' &&
        config.url.trim().startsWith('http') &&
        typeof config.anonKey === 'string' &&
        config.anonKey.trim().length > 0
    );
  }

  function cleanBaseUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  function loadCloudPin(storage) {
    const store = storage || getDefaultStorage();
    if (!store) return '';
    try {
      return String(store.getItem(PIN_STORAGE_KEY) || '').trim();
    } catch (_) {
      return '';
    }
  }

  function saveCloudPin(pin, storage) {
    const store = storage || getDefaultStorage();
    if (!store) return;
    const clean = String(pin || '').trim();
    try {
      if (clean) {
        store.setItem(PIN_STORAGE_KEY, clean);
      } else {
        store.removeItem(PIN_STORAGE_KEY);
      }
    } catch (_) {
      // Ignore storage errors
    }
  }

  function buildCloudHeaders(config, extra) {
    const key = String((config && config.anonKey) || '').trim();
    const headers = Object.assign({ apikey: key }, extra || {});
    // Legacy Supabase anon keys are JWTs (eyJ...); new sb_publishable_* keys use apikey header only.
    if (key.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${key}`;
    }
    const pin = String((config && config.pin) || '').trim();
    if (pin) {
      headers['x-tort-pin'] = pin;
    }
    return headers;
  }

  async function fetchCloudState(config, fetchImpl) {
    if (!isCloudConfigured(config)) {
      return { ok: false, error: 'Облако не настроено' };
    }
    const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!doFetch) {
      return { ok: false, error: 'fetch недоступен' };
    }

    const baseUrl = cleanBaseUrl(config.url);
    const workspaceId = encodeURIComponent(config.workspaceId || 'main');
    const endpoint = `${baseUrl}/rest/v1/tort_shared_state?id=eq.${workspaceId}&select=id,data,updated_at`;

    try {
      const resp = await doFetch(endpoint, {
        method: 'GET',
        headers: buildCloudHeaders(config, { Accept: 'application/json' })
      });

      if (!resp.ok) {
        return {
          ok: false,
          authError: resp.status === 401 || resp.status === 403,
          error: `Ошибка сервера (${resp.status})`
        };
      }

      const rows = await resp.json();
      if (!Array.isArray(rows) || rows.length === 0) {
        return { ok: false, empty: true, error: 'В облаке пока нет данных' };
      }

      const data = rows[0] && rows[0].data;
      if (!isValidStateObject(data)) {
        return { ok: false, error: 'Некорректный формат данных в облаке' };
      }

      return {
        ok: true,
        updatedAt: rows[0].updated_at || null,
        state: {
          version: SCHEMA_VERSION,
          products: data.products,
          cakes: data.cakes
        }
      };
    } catch (_) {
      return { ok: false, error: 'Нет соединения с облаком' };
    }
  }

  async function pushCloudState(config, state, fetchImpl) {
    if (!isCloudConfigured(config)) {
      return { ok: false, error: 'Облако не настроено' };
    }
    const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!doFetch) {
      return { ok: false, error: 'fetch недоступен' };
    }

    const baseUrl = cleanBaseUrl(config.url);
    const workspaceId = String(config.workspaceId || 'main');
    const endpoint = `${baseUrl}/rest/v1/tort_shared_state`;
    const nowIso = new Date().toISOString();

    const payload = {
      id: workspaceId,
      data: {
        version: SCHEMA_VERSION,
        products: Array.isArray(state.products) ? state.products : [],
        cakes: Array.isArray(state.cakes) ? state.cakes : []
      },
      updated_at: nowIso
    };

    try {
      const resp = await doFetch(endpoint, {
        method: 'POST',
        headers: buildCloudHeaders(config, {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        }),
        body: JSON.stringify(payload)
      });

      if (!resp.ok) {
        return {
          ok: false,
          authError: resp.status === 401 || resp.status === 403,
          error: `Ошибка сохранения (${resp.status})`
        };
      }

      return { ok: true, updatedAt: nowIso };
    } catch (_) {
      return { ok: false, error: 'Нет соединения с облаком' };
    }
  }

  const Storage = {
    STORAGE_KEY,
    SCHEMA_VERSION,
    loadState,
    saveState,
    exportStateJson,
    parseImportedState,
    resetState,
    syncProductUnitInCakes,
    isCloudConfigured,
    loadCloudPin,
    saveCloudPin,
    fetchCloudState,
    pushCloudState
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Storage;
  } else {
    root.TortApp = root.TortApp || {};
    root.TortApp.Storage = Storage;
  }
})(typeof window !== 'undefined' ? window : globalThis);
