(function (root) {
  'use strict';

  const PRODUCT_CATEGORIES = [
    'База',
    'Молочка',
    'Начинки и ягоды',
    'Шоколад и орехи',
    'Декор',
    'Упаковка'
  ];

  const FILLINGS = [
    { id: 'strawberry', name: 'Клубника', productId: 'prod-strawberry' },
    { id: 'raspberry', name: 'Малина', productId: 'prod-raspberry' },
    { id: 'currant', name: 'Смородина', productId: 'prod-currant' },
    { id: 'cherry', name: 'Вишня', productId: 'prod-cherry' }
  ];

  const INITIAL_PRODUCTS = [
    { id: 'prod-flour', name: 'Мука пшеничная', category: 'База', packAmount: 2, packUnit: 'кг', packPrice: 97, isApprox: true },
    { id: 'prod-sugar', name: 'Сахар', category: 'База', packAmount: 1, packUnit: 'кг', packPrice: 70, isApprox: true },
    { id: 'prod-powder-sugar', name: 'Сахарная пудра', category: 'База', packAmount: 250, packUnit: 'г', packPrice: 80, isApprox: true },
    { id: 'prod-eggs', name: 'Яйца С1', category: 'База', packAmount: 10, packUnit: 'шт', packPrice: 67, isApprox: true },
    { id: 'prod-oil', name: 'Масло растительное', category: 'База', packAmount: 1, packUnit: 'л', packPrice: 150, isApprox: true },
    { id: 'prod-honey', name: 'Мёд', category: 'База', packAmount: 250, packUnit: 'г', packPrice: 170, isApprox: true },
    { id: 'prod-red-dye', name: 'Краситель красный гелевый', category: 'База', packAmount: 100, packUnit: 'г', packPrice: 260, isApprox: true },

    { id: 'prod-butter', name: 'Сливочное масло 82,5%', category: 'Молочка', packAmount: 180, packUnit: 'г', packPrice: 210, isApprox: true },
    { id: 'prod-cream33', name: 'Сливки 33%', category: 'Молочка', packAmount: 1000, packUnit: 'мл', packPrice: 495, isApprox: true },
    { id: 'prod-cream-cheese', name: 'Творожный сыр', category: 'Молочка', packAmount: 1000, packUnit: 'г', packPrice: 747, isApprox: true },
    { id: 'prod-sour-cream', name: 'Сметана 20%', category: 'Молочка', packAmount: 300, packUnit: 'г', packPrice: 100, isApprox: true },
    { id: 'prod-milk', name: 'Молоко', category: 'Молочка', packAmount: 1, packUnit: 'л', packPrice: 95, isApprox: true },
    { id: 'prod-kefir', name: 'Кефир', category: 'Молочка', packAmount: 900, packUnit: 'мл', packPrice: 110, isApprox: true },
    { id: 'prod-boiled-cond', name: 'Варёная сгущёнка', category: 'Молочка', packAmount: 380, packUnit: 'г', packPrice: 175, isApprox: true },

    { id: 'prod-strawberry', name: 'Клубника (начинка)', category: 'Начинки и ягоды', packAmount: 500, packUnit: 'г', packPrice: 320, isApprox: true },
    { id: 'prod-raspberry', name: 'Малина (начинка)', category: 'Начинки и ягоды', packAmount: 500, packUnit: 'г', packPrice: 420, isApprox: true },
    { id: 'prod-currant', name: 'Чёрная смородина (начинка)', category: 'Начинки и ягоды', packAmount: 500, packUnit: 'г', packPrice: 290, isApprox: true },
    { id: 'prod-cherry', name: 'Вишня без косточки (начинка)', category: 'Начинки и ягоды', packAmount: 500, packUnit: 'г', packPrice: 310, isApprox: true },

    { id: 'prod-cocoa', name: 'Какао-порошок алкализованный', category: 'Шоколад и орехи', packAmount: 200, packUnit: 'г', packPrice: 280, isApprox: true },
    { id: 'prod-dark-choc', name: 'Тёмный шоколад', category: 'Шоколад и орехи', packAmount: 100, packUnit: 'г', packPrice: 156, isApprox: true },
    { id: 'prod-nutella', name: 'Шоколадно-ореховая паста (Нутелла)', category: 'Шоколад и орехи', packAmount: 350, packUnit: 'г', packPrice: 460, isApprox: true },

    { id: 'prod-fresh-berries', name: 'Свежие ягоды для декора', category: 'Декор', packAmount: 250, packUnit: 'г', packPrice: 380, isApprox: true },
    { id: 'prod-sprinkles', name: 'Посыпка / бусины', category: 'Декор', packAmount: 100, packUnit: 'г', packPrice: 180, isApprox: true },

    { id: 'prod-box', name: 'Коробка для торта', category: 'Упаковка', packAmount: 1, packUnit: 'шт', packPrice: 110, isApprox: true },
    { id: 'prod-board', name: 'Усиленная подложка', category: 'Упаковка', packAmount: 1, packUnit: 'шт', packPrice: 45, isApprox: true }
  ];

  function catItem(productId, usedAmount, usedUnit, isFilling) {
    return {
      mode: 'catalog',
      productId,
      usedAmount,
      usedUnit,
      isFilling: Boolean(isFilling)
    };
  }

  const INITIAL_CAKES = [
    {
      id: 'preset-vanilla',
      name: 'Ванильный',
      priceListPerKg: 1500,
      hasFillings: true,
      defaultFillingId: 'strawberry',
      weightWithoutDecor: 2,
      weightWithDecor: 0,
      baseMarkup: 2.5,
      roundingStep: 50,
      decorMarkup: 1,
      baseItems: [
        catItem('prod-eggs', 5, 'шт'),
        catItem('prod-sugar', 200, 'г'),
        catItem('prod-flour', 220, 'г'),
        catItem('prod-cream-cheese', 400, 'г'),
        catItem('prod-cream33', 200, 'мл'),
        catItem('prod-powder-sugar', 80, 'г'),
        catItem('prod-strawberry', 250, 'г', true)
      ],
      decorItems: [],
      packagingItems: [
        catItem('prod-box', 1, 'шт'),
        catItem('prod-board', 1, 'шт')
      ]
    },
    {
      id: 'preset-chocolate',
      name: 'Шоколадный',
      priceListPerKg: 1500,
      hasFillings: true,
      defaultFillingId: 'cherry',
      weightWithoutDecor: 2,
      weightWithDecor: 0,
      baseMarkup: 2.5,
      roundingStep: 50,
      decorMarkup: 1,
      baseItems: [
        catItem('prod-eggs', 4, 'шт'),
        catItem('prod-sugar', 220, 'г'),
        catItem('prod-flour', 200, 'г'),
        catItem('prod-cocoa', 60, 'г'),
        catItem('prod-milk', 200, 'мл'),
        catItem('prod-oil', 80, 'мл'),
        catItem('prod-cream-cheese', 400, 'г'),
        catItem('prod-cream33', 200, 'мл'),
        catItem('prod-cherry', 250, 'г', true)
      ],
      decorItems: [],
      packagingItems: [
        catItem('prod-box', 1, 'шт'),
        catItem('prod-board', 1, 'шт')
      ]
    },
    {
      id: 'preset-red-velvet',
      name: 'Красный бархат',
      priceListPerKg: 1500,
      hasFillings: false,
      defaultFillingId: null,
      weightWithoutDecor: 2,
      weightWithDecor: 0,
      baseMarkup: 2.5,
      roundingStep: 50,
      decorMarkup: 1,
      baseItems: [
        catItem('prod-eggs', 4, 'шт'),
        catItem('prod-sugar', 250, 'г'),
        catItem('prod-flour', 280, 'г'),
        catItem('prod-kefir', 250, 'мл'),
        catItem('prod-oil', 120, 'мл'),
        catItem('prod-cocoa', 20, 'г'),
        catItem('prod-red-dye', 10, 'г'),
        catItem('prod-cream-cheese', 450, 'г'),
        catItem('prod-cream33', 200, 'мл'),
        catItem('prod-powder-sugar', 100, 'г')
      ],
      decorItems: [],
      packagingItems: [
        catItem('prod-box', 1, 'шт'),
        catItem('prod-board', 1, 'шт')
      ]
    },
    {
      id: 'preset-mikado',
      name: 'Микадо',
      priceListPerKg: 1300,
      hasFillings: false,
      defaultFillingId: null,
      weightWithoutDecor: 2,
      weightWithDecor: 0,
      baseMarkup: 2.5,
      roundingStep: 50,
      decorMarkup: 1,
      baseItems: [
        catItem('prod-flour', 400, 'г'),
        catItem('prod-butter', 320, 'г'),
        catItem('prod-sour-cream', 200, 'г'),
        catItem('prod-eggs', 2, 'шт'),
        catItem('prod-sugar', 150, 'г'),
        catItem('prod-boiled-cond', 380, 'г'),
        catItem('prod-cocoa', 40, 'г'),
        catItem('prod-dark-choc', 100, 'г')
      ],
      decorItems: [],
      packagingItems: [
        catItem('prod-box', 1, 'шт'),
        catItem('prod-board', 1, 'шт')
      ]
    },
    {
      id: 'preset-medovik',
      name: 'Медовик',
      priceListPerKg: 1300,
      hasFillings: false,
      defaultFillingId: null,
      weightWithoutDecor: 2,
      weightWithDecor: 0,
      baseMarkup: 2.5,
      roundingStep: 50,
      decorMarkup: 1,
      baseItems: [
        catItem('prod-flour', 450, 'г'),
        catItem('prod-sugar', 200, 'г'),
        catItem('prod-honey', 120, 'г'),
        catItem('prod-butter', 100, 'г'),
        catItem('prod-eggs', 3, 'шт'),
        catItem('prod-sour-cream', 600, 'г'),
        catItem('prod-cream33', 200, 'мл'),
        catItem('prod-powder-sugar', 120, 'г')
      ],
      decorItems: [],
      packagingItems: [
        catItem('prod-box', 1, 'шт'),
        catItem('prod-board', 1, 'шт')
      ]
    },
    {
      id: 'preset-nutella',
      name: 'Нутелла',
      priceListPerKg: 1300,
      hasFillings: false,
      defaultFillingId: null,
      weightWithoutDecor: 2,
      weightWithDecor: 0,
      baseMarkup: 2.5,
      roundingStep: 50,
      decorMarkup: 1,
      baseItems: [
        catItem('prod-eggs', 4, 'шт'),
        catItem('prod-sugar', 200, 'г'),
        catItem('prod-flour', 240, 'г'),
        catItem('prod-cocoa', 50, 'г'),
        catItem('prod-butter', 150, 'г'),
        catItem('prod-milk', 200, 'мл'),
        catItem('prod-cream-cheese', 350, 'г'),
        catItem('prod-nutella', 200, 'г')
      ],
      decorItems: [],
      packagingItems: [
        catItem('prod-box', 1, 'шт'),
        catItem('prod-board', 1, 'шт')
      ]
    }
  ];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getInitialProducts() {
    return deepClone(INITIAL_PRODUCTS);
  }

  function getInitialCakes() {
    return deepClone(INITIAL_CAKES);
  }

  const Presets = {
    PRODUCT_CATEGORIES,
    FILLINGS,
    getInitialProducts,
    getInitialCakes
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Presets;
  } else {
    root.TortApp = root.TortApp || {};
    root.TortApp.Presets = Presets;
  }
})(typeof window !== 'undefined' ? window : globalThis);
