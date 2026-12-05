const test = require('node:test');
const assert = require('node:assert/strict');
const Presets = require('../js/presets.js');
const Storage = require('../js/storage.js');

function createMockStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    }
  };
}

test('getInitialCakes contains all 6 price-list presets with valid product references', () => {
  const products = Presets.getInitialProducts();
  const productIds = new Set(products.map((p) => p.id));
  const cakes = Presets.getInitialCakes();

  assert.equal(cakes.length, 6);

  const expected = [
    ['Ванильный', 1500, true],
    ['Шоколадный', 1500, true],
    ['Красный бархат', 1500, false],
    ['Микадо', 1300, false],
    ['Медовик', 1300, false],
    ['Нутелла', 1300, false]
  ];

  expected.forEach(([name, price, hasFillings], idx) => {
    assert.equal(cakes[idx].name, name);
    assert.equal(cakes[idx].priceListPerKg, price);
    assert.equal(Boolean(cakes[idx].hasFillings), hasFillings);
    assert.ok(cakes[idx].baseItems.length > 0, `${name} should have starter ingredients`);

    for (const item of [...cakes[idx].baseItems, ...cakes[idx].decorItems, ...cakes[idx].packagingItems]) {
      if (item.mode === 'catalog') {
        assert.ok(productIds.has(item.productId), `Missing product ${item.productId} in ${name}`);
      }
    }
  });

  assert.equal(Presets.FILLINGS.length, 4);
  for (const filling of Presets.FILLINGS) {
    assert.ok(productIds.has(filling.productId), `Missing filling product ${filling.productId}`);
  }
});

test('loadState falls back to initial presets when storage is empty or corrupted', () => {
  const mock = createMockStorage();
  const fresh = Storage.loadState(mock);
  assert.equal(fresh.version, 1);
  assert.equal(fresh.cakes.length, 6);
  assert.ok(fresh.products.length >= 15);

  mock.setItem(Storage.STORAGE_KEY, '{corrupted json');
  const recovered = Storage.loadState(mock);
  assert.equal(recovered.cakes.length, 6);
  assert.equal(recovered.version, 1);
});

test('saveState and loadState persist custom edits', () => {
  const mock = createMockStorage();
  const state = Storage.loadState(mock);
  state.products[0].packPrice = 999;
  state.cakes.push({
    id: 'cake-custom',
    name: 'Наполеон',
    priceListPerKg: 1400,
    hasFillings: false,
    weightWithoutDecor: 2,
    weightWithDecor: 0,
    baseMarkup: 2.5,
    roundingStep: 50,
    decorMarkup: 1,
    baseItems: [],
    decorItems: [],
    packagingItems: []
  });

  Storage.saveState(state, mock);
  const reloaded = Storage.loadState(mock);
  assert.equal(reloaded.products[0].packPrice, 999);
  assert.equal(reloaded.cakes.length, 7);
  assert.equal(reloaded.cakes[6].name, 'Наполеон');
});

test('exportStateJson and parseImportedState round-trip cleanly and reject invalid JSON', () => {
  const mock = createMockStorage();
  const state = Storage.loadState(mock);
  const json = Storage.exportStateJson(state);

  const okRes = Storage.parseImportedState(json);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.state.cakes.length, 6);
  assert.equal(okRes.state.products.length, state.products.length);

  assert.equal(Storage.parseImportedState('not json').ok, false);
  assert.equal(Storage.parseImportedState('{"foo": 1}').ok, false);
  assert.equal(Storage.parseImportedState('{"products": "bad", "cakes": []}').ok, false);
  assert.equal(Storage.parseImportedState('{"products": [null], "cakes": [null]}').ok, false);
  assert.equal(
    Storage.parseImportedState('{"products": [], "cakes": [{"id": "1", "name": "Test", "baseItems": "bad"}]}').ok,
    false
  );
});

test('syncProductUnitInCakes updates incompatible usedUnit across all cakes when unit group changes', () => {
  const cakes = [
    {
      id: 'c1',
      name: 'Торт 1',
      baseItems: [{ mode: 'catalog', productId: 'p1', usedAmount: 200, usedUnit: 'мл' }],
      decorItems: [{ mode: 'catalog', productId: 'p1', usedAmount: 50, usedUnit: 'мл' }],
      packagingItems: []
    }
  ];
  Storage.syncProductUnitInCakes(cakes, 'p1', 'г', ['г', 'кг']);
  assert.equal(cakes[0].baseItems[0].usedUnit, 'г');
  assert.equal(cakes[0].decorItems[0].usedUnit, 'г');
});

test('resetState restores initial 6 presets and starter products', () => {
  const mock = createMockStorage();
  const state = Storage.loadState(mock);
  state.cakes = [];
  state.products = [];
  Storage.saveState(state, mock);

  const reset = Storage.resetState(mock);
  assert.equal(reset.cakes.length, 6);
  assert.ok(reset.products.length >= 15);
  assert.equal(Storage.loadState(mock).cakes.length, 6);
});

test('isCloudConfigured checks for valid Supabase URL and anonKey', () => {
  assert.equal(Storage.isCloudConfigured(null), false);
  assert.equal(Storage.isCloudConfigured({ url: '', anonKey: '' }), false);
  assert.equal(Storage.isCloudConfigured({ url: 'https://abc.supabase.co', anonKey: 'key123' }), true);
});

test('fetchCloudState reads valid state, handles empty table, and rejects bad payloads', async () => {
  const cfg = { url: 'https://abc.supabase.co/', anonKey: 'anon-key', workspaceId: 'main' };
  const sampleState = {
    version: 1,
    products: Presets.getInitialProducts(),
    cakes: Presets.getInitialCakes()
  };

  const okFetch = async (url, opts) => {
    assert.match(url, /https:\/\/abc\.supabase\.co\/rest\/v1\/tort_shared_state\?id=eq\.main/);
    assert.equal(opts.headers.apikey, 'anon-key');
    return {
      ok: true,
      json: async () => [{ id: 'main', data: sampleState, updated_at: '2026-12-05T15:00:00Z' }]
    };
  };
  const res = await Storage.fetchCloudState(cfg, okFetch);
  assert.equal(res.ok, true);
  assert.equal(res.state.cakes.length, 6);

  const emptyFetch = async () => ({ ok: true, json: async () => [] });
  const emptyRes = await Storage.fetchCloudState(cfg, emptyFetch);
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.empty, true);

  const errFetch = async () => ({ ok: false, status: 500 });
  const errRes = await Storage.fetchCloudState(cfg, errFetch);
  assert.equal(errRes.ok, false);
});

test('pushCloudState upserts state to Supabase REST API', async () => {
  const cfg = { url: 'https://abc.supabase.co', anonKey: 'anon-key', workspaceId: 'main' };
  const sampleState = {
    version: 1,
    products: Presets.getInitialProducts(),
    cakes: Presets.getInitialCakes()
  };

  let sentBody = null;
  const okFetch = async (url, opts) => {
    assert.equal(url, 'https://abc.supabase.co/rest/v1/tort_shared_state');
    assert.equal(opts.method, 'POST');
    assert.match(opts.headers.Prefer, /merge-duplicates/);
    sentBody = JSON.parse(opts.body);
    return { ok: true };
  };

  const res = await Storage.pushCloudState(cfg, sampleState, okFetch);
  assert.equal(res.ok, true);
  assert.equal(sentBody.id, 'main');
  assert.equal(sentBody.data.cakes.length, 6);
});

test('fetchCloudState and pushCloudState send x-tort-pin header when pin is provided', async () => {
  const cfg = { url: 'https://abc.supabase.co', anonKey: 'sb_publishable_123', workspaceId: 'main', pin: '2026' };
  const sampleState = {
    version: 1,
    products: Presets.getInitialProducts(),
    cakes: Presets.getInitialCakes()
  };

  let fetchHeader = null;
  const mockFetchGet = async (_url, opts) => {
    fetchHeader = opts.headers['x-tort-pin'];
    return { ok: true, json: async () => [{ id: 'main', data: sampleState }] };
  };
  await Storage.fetchCloudState(cfg, mockFetchGet);
  assert.equal(fetchHeader, '2026');

  let pushHeader = null;
  const mockFetchPost = async (_url, opts) => {
    pushHeader = opts.headers['x-tort-pin'];
    return { ok: true };
  };
  await Storage.pushCloudState(cfg, sampleState, mockFetchPost);
  assert.equal(pushHeader, '2026');
});
