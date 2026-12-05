const test = require('node:test');
const assert = require('node:assert/strict');
const Calc = require('../js/calc.js');

test('parseNum accepts decimal commas, dots, spaces, and falls back to 0 on invalid input', () => {
  assert.equal(Calc.parseNum('1,5'), 1.5);
  assert.equal(Calc.parseNum(' 2.25 '), 2.25);
  assert.equal(Calc.parseNum(''), 0);
  assert.equal(Calc.parseNum('abc'), 0);
  assert.equal(Calc.parseNum(null), 0);
  assert.equal(Calc.parseNum(-5), -5);
});

test('toBaseUnit and unit compatibility handle mass, volume, and count', () => {
  assert.deepEqual(Calc.toBaseUnit(1, 'кг'), { value: 1000, group: 'mass' });
  assert.deepEqual(Calc.toBaseUnit(350, 'г'), { value: 350, group: 'mass' });
  assert.deepEqual(Calc.toBaseUnit(0.5, 'л'), { value: 500, group: 'volume' });
  assert.deepEqual(Calc.toBaseUnit(200, 'мл'), { value: 200, group: 'volume' });
  assert.deepEqual(Calc.toBaseUnit(3, 'шт'), { value: 3, group: 'count' });
  assert.equal(Calc.areUnitsCompatible('кг', 'г'), true);
  assert.equal(Calc.areUnitsCompatible('л', 'мл'), true);
  assert.equal(Calc.areUnitsCompatible('шт', 'г'), false);
  assert.deepEqual(Calc.getCompatibleUnits('кг'), ['г', 'кг']);
  assert.deepEqual(Calc.getCompatibleUnits('мл'), ['мл', 'л']);
  assert.deepEqual(Calc.getCompatibleUnits('шт'), ['шт']);
});

test('calcIngredientCost converts compatible units and safely handles invalid inputs', () => {
  assert.equal(
    Calc.calcIngredientCost({ packAmount: 1, packUnit: 'кг', packPrice: 90, usedAmount: 350, usedUnit: 'г' }),
    31.5
  );
  assert.equal(
    Calc.calcIngredientCost({ packAmount: 500, packUnit: 'мл', packPrice: 450, usedAmount: '0,2', usedUnit: 'л' }),
    180
  );
  assert.equal(
    Calc.calcIngredientCost({ packAmount: 10, packUnit: 'шт', packPrice: 140, usedAmount: 3, usedUnit: 'шт' }),
    42
  );
  // Incompatible units -> 0
  assert.equal(
    Calc.calcIngredientCost({ packAmount: 10, packUnit: 'шт', packPrice: 140, usedAmount: 100, usedUnit: 'г' }),
    0
  );
  // Zero / negative pack or used amount -> 0
  assert.equal(
    Calc.calcIngredientCost({ packAmount: 0, packUnit: 'г', packPrice: 100, usedAmount: 50, usedUnit: 'г' }),
    0
  );
  assert.equal(
    Calc.calcIngredientCost({ packAmount: 500, packUnit: 'г', packPrice: 100, usedAmount: -10, usedUnit: 'г' }),
    0
  );
});

test('calcNormalizedUnitPrice returns price per 100g, 100ml, or 1 pc', () => {
  assert.deepEqual(Calc.calcNormalizedUnitPrice(500, 'г', 300), { price: 60, label: '₽ / 100 г' });
  assert.deepEqual(Calc.calcNormalizedUnitPrice(1, 'л', 120), { price: 12, label: '₽ / 100 мл' });
  assert.deepEqual(Calc.calcNormalizedUnitPrice(10, 'шт', 140), { price: 14, label: '₽ / шт' });
  assert.deepEqual(Calc.calcNormalizedUnitPrice(0, 'г', 100), { price: 0, label: '₽ / 100 г' });
});

test('calcPurchaseTotals multiplies pack amount and pack price by packsBought', () => {
  assert.deepEqual(
    Calc.calcPurchaseTotals({ packAmount: 10, packUnit: 'шт', packPrice: 80, packsBought: 2 }),
    { packs: 2, totalAmount: 20, totalPrice: 160, unit: 'шт' }
  );
  assert.deepEqual(
    Calc.calcPurchaseTotals({ packAmount: 500, packUnit: 'мл', packPrice: 440, packsBought: '' }),
    { packs: 1, totalAmount: 500, totalPrice: 440, unit: 'мл' }
  );
  assert.deepEqual(
    Calc.calcPurchaseTotals({ packAmount: 180, packUnit: 'г', packPrice: 230, packsBought: 0 }),
    { packs: 1, totalAmount: 180, totalPrice: 230, unit: 'г' }
  );
});

test('roundPrice rounds to step and never rounds below minValue', () => {
  assert.equal(Calc.roundPrice(1230, 50), 1250);
  assert.equal(Calc.roundPrice(1220, 50), 1200);
  assert.equal(Calc.roundPrice(1230, 100), 1200);
  assert.equal(Calc.roundPrice(1260, 100), 1300);
  assert.equal(Calc.roundPrice(1230, 0), 1230);
  assert.equal(Calc.roundPrice(510, 100, 520), 600);
});

test('calcCakeSummary calculates base cost/kg, recommended price, decor, packaging, profit, and price-list comparison', () => {
  const summary = Calc.calcCakeSummary({
    baseItems: [{ cost: 600 }, { cost: 400 }],
    decorItems: [{ cost: 400 }],
    packagingItems: [{ cost: 150 }],
    weightWithoutDecor: 2,
    weightWithDecor: 2.3,
    baseMarkup: 2.5,
    roundingStep: 50,
    decorMarkup: 1.3,
    priceListPerKg: 1500
  });

  assert.equal(summary.baseCost, 1000);
  assert.equal(summary.baseCostPerKg, 500);
  assert.equal(summary.decorCost, 400);
  assert.equal(summary.packagingCost, 150);
  assert.equal(summary.totalCost, 1550);
  assert.equal(summary.decorWeight, 0.3);

  assert.equal(summary.recommendedPricePerKg, 1250);
  assert.equal(summary.recommendedBasePrice, 2500);
  assert.equal(summary.decorSellPrice, 520);
  assert.equal(summary.packagingSellPrice, 150);
  assert.equal(summary.recommendedTotal, 3170);
  assert.equal(summary.recommendedProfit, 1620);
  assert.equal(summary.recommendedMarginPercent, 51.1);

  assert.ok(summary.priceListComparison);
  assert.equal(summary.priceListComparison.pricePerKg, 1500);
  assert.equal(summary.priceListComparison.basePrice, 3000);
  assert.equal(summary.priceListComparison.total, 3670);
  assert.equal(summary.priceListComparison.profitPerKg, 1000);
  assert.equal(summary.priceListComparison.profit, 2120);
  assert.equal(summary.priceListComparison.status, 'good');
});

test('calcCakeSummary priceListComparison status thresholds (good / warn / bad)', () => {
  const warnSummary = Calc.calcCakeSummary({
    baseItems: [{ cost: 1200 }],
    decorItems: [],
    packagingItems: [],
    weightWithoutDecor: 2,
    weightWithDecor: 0,
    baseMarkup: 2.5,
    roundingStep: 50,
    decorMarkup: 1,
    priceListPerKg: 1000 // cost/kg = 600 -> 60% -> warn
  });
  assert.equal(warnSummary.priceListComparison.status, 'warn');

  const badSummary = Calc.calcCakeSummary({
    baseItems: [{ cost: 1600 }],
    decorItems: [],
    packagingItems: [],
    weightWithoutDecor: 2,
    weightWithDecor: 0,
    baseMarkup: 2.5,
    roundingStep: 50,
    decorMarkup: 1,
    priceListPerKg: 1000 // cost/kg = 800 -> 80% -> bad
  });
  assert.equal(badSummary.priceListComparison.status, 'bad');
});

test('calcCakeSummary handles zero weight and weightWithDecor < weightWithoutDecor safely', () => {
  const zeroWeight = Calc.calcCakeSummary({
    baseItems: [{ cost: 500 }],
    decorItems: [{ cost: 100 }],
    packagingItems: [],
    weightWithoutDecor: 0,
    weightWithDecor: 0,
    baseMarkup: 2.5,
    roundingStep: 50,
    decorMarkup: 1,
    priceListPerKg: 1500
  });
  assert.equal(zeroWeight.baseCostPerKg, 0);
  assert.equal(zeroWeight.recommendedPricePerKg, 0);
  assert.equal(zeroWeight.priceListComparison, null);
  assert.equal(Number.isFinite(zeroWeight.recommendedMarginPercent), true);

  const smallerTotalWeight = Calc.calcCakeSummary({
    baseItems: [{ cost: 500 }],
    decorItems: [],
    packagingItems: [],
    weightWithoutDecor: 2.0,
    weightWithDecor: 1.8,
    baseMarkup: 2,
    roundingStep: 0,
    decorMarkup: 1,
    priceListPerKg: 0
  });
  assert.equal(smallerTotalWeight.decorWeight, 0);
  assert.equal(smallerTotalWeight.priceListComparison, null);
});

test('formatClientQuote formats polite Russian message without internal cost details', () => {
  const text = Calc.formatClientQuote({
    cakeName: 'Ванильный',
    fillingName: 'Клубника',
    weightWithoutDecor: 2,
    weightWithDecor: 2.3,
    pricePerKg: 1500,
    basePrice: 3000,
    decorPrice: 500,
    packagingPrice: 150,
    total: 3650
  });

  assert.match(text, /Ванильный/);
  assert.match(text, /Клубника/);
  assert.match(text, /1 500/);
  assert.match(text, /3 650/);
  assert.doesNotMatch(text.toLowerCase(), /себестоим|закупк|прибыль/);
});
