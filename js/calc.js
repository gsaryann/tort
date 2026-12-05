(function (root) {
  'use strict';

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function round1(n) {
    return Math.round((n + Number.EPSILON) * 10) / 10;
  }

  function parseNum(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }
    if (value === null || value === undefined) return 0;
    const normalized = String(value).trim().replace(/\s+/g, '').replace(',', '.');
    if (!normalized) return 0;
    const num = Number(normalized);
    return Number.isFinite(num) ? num : 0;
  }

  function toBaseUnit(amount, unit) {
    const val = parseNum(amount);
    switch (unit) {
      case 'г':
        return { value: val, group: 'mass' };
      case 'кг':
        return { value: val * 1000, group: 'mass' };
      case 'мл':
        return { value: val, group: 'volume' };
      case 'л':
        return { value: val * 1000, group: 'volume' };
      case 'шт':
        return { value: val, group: 'count' };
      default:
        return null;
    }
  }

  function areUnitsCompatible(unitA, unitB) {
    const a = toBaseUnit(1, unitA);
    const b = toBaseUnit(1, unitB);
    return Boolean(a && b && a.group === b.group);
  }

  function getCompatibleUnits(purchaseUnit) {
    const info = toBaseUnit(1, purchaseUnit);
    if (!info) return ['г', 'кг'];
    if (info.group === 'mass') return ['г', 'кг'];
    if (info.group === 'volume') return ['мл', 'л'];
    return ['шт'];
  }

  function calcNormalizedUnitPrice(packAmount, packUnit, packPrice) {
    const base = toBaseUnit(packAmount, packUnit);
    const price = parseNum(packPrice);
    if (!base) return { price: 0, label: '₽ / ед.' };

    const label =
      base.group === 'mass'
        ? '₽ / 100 г'
        : base.group === 'volume'
          ? '₽ / 100 мл'
          : '₽ / шт';

    if (base.value <= 0 || price <= 0) {
      return { price: 0, label };
    }

    const factor = base.group === 'count' ? 1 : 100;
    return {
      price: round2((price / base.value) * factor),
      label
    };
  }

  function calcPurchaseTotals(item) {
    if (!item) return { packs: 1, totalAmount: 0, totalPrice: 0, unit: 'г' };
    const rawPacks = parseNum(item.packsBought);
    const packs = rawPacks > 0 ? round2(rawPacks) : 1;
    const packAmount = Math.max(0, parseNum(item.packAmount));
    const packPrice = Math.max(0, parseNum(item.packPrice));
    return {
      packs,
      totalAmount: round2(packAmount * packs),
      totalPrice: round2(packPrice * packs),
      unit: item.packUnit || 'г'
    };
  }

  function calcIngredientCost(item) {
    if (!item) return 0;
    const pack = toBaseUnit(item.packAmount, item.packUnit);
    const used = toBaseUnit(item.usedAmount, item.usedUnit);
    const packPrice = parseNum(item.packPrice);

    if (!pack || !used || pack.group !== used.group) return 0;
    if (pack.value <= 0 || used.value <= 0 || packPrice <= 0) return 0;

    return round2(packPrice * (used.value / pack.value));
  }

  function roundPrice(value, step, minValue) {
    const val = parseNum(value);
    const s = parseNum(step);
    const min = parseNum(minValue);

    if (val <= 0) return 0;

    let result = s > 0 ? Math.round(val / s) * s : round2(val);

    if (min > 0 && result < min) {
      result = s > 0 ? Math.ceil(min / s) * s : Math.ceil(min);
    }

    return result;
  }

  function sumItemCosts(items) {
    if (!Array.isArray(items)) return 0;
    let sum = 0;
    for (const item of items) {
      const c = parseNum(item && item.cost);
      if (c > 0) sum += c;
    }
    return round2(sum);
  }

  function calcCakeSummary(input) {
    const baseCost = sumItemCosts(input.baseItems);
    const decorCost = sumItemCosts(input.decorItems);
    const packagingCost = sumItemCosts(input.packagingItems);
    const totalCost = round2(baseCost + decorCost + packagingCost);

    const weightWithoutDecor = Math.max(0, parseNum(input.weightWithoutDecor));
    const weightWithDecor = Math.max(0, parseNum(input.weightWithDecor));
    const decorWeight =
      weightWithDecor > weightWithoutDecor && weightWithoutDecor > 0
        ? round2(weightWithDecor - weightWithoutDecor)
        : 0;

    const baseCostPerKg =
      weightWithoutDecor > 0 ? round2(baseCost / weightWithoutDecor) : 0;

    const baseMarkup = Math.max(0, parseNum(input.baseMarkup));
    const roundingStep = Math.max(0, parseNum(input.roundingStep));
    const decorMarkup = Math.max(0, parseNum(input.decorMarkup) || 1);

    const rawPricePerKg = baseCostPerKg * baseMarkup;
    const recommendedPricePerKg =
      weightWithoutDecor > 0
        ? roundPrice(rawPricePerKg, roundingStep, baseCostPerKg)
        : 0;

    const recommendedBasePrice = round2(recommendedPricePerKg * weightWithoutDecor);
    const decorSellPrice = round2(decorCost * decorMarkup);
    const packagingSellPrice = packagingCost;
    const recommendedTotal = round2(
      recommendedBasePrice + decorSellPrice + packagingSellPrice
    );
    const recommendedProfit = round2(recommendedTotal - totalCost);
    const recommendedMarginPercent =
      recommendedTotal > 0 ? round1((recommendedProfit / recommendedTotal) * 100) : 0;

    const priceListPerKg = Math.max(0, parseNum(input.priceListPerKg));
    let priceListComparison = null;

    if (priceListPerKg > 0 && weightWithoutDecor > 0) {
      const plBasePrice = round2(priceListPerKg * weightWithoutDecor);
      const plTotal = round2(plBasePrice + decorSellPrice + packagingSellPrice);
      const plProfit = round2(plTotal - totalCost);
      const plProfitPerKg = round2(priceListPerKg - baseCostPerKg);
      const plMarginPercent = plTotal > 0 ? round1((plProfit / plTotal) * 100) : 0;
      const costSharePercent =
        priceListPerKg > 0 ? round1((baseCostPerKg / priceListPerKg) * 100) : 0;

      let status = 'good';
      if (plProfitPerKg <= 0 || costSharePercent > 70) {
        status = 'bad';
      } else if (costSharePercent > 50) {
        status = 'warn';
      }

      priceListComparison = {
        pricePerKg: priceListPerKg,
        basePrice: plBasePrice,
        total: plTotal,
        profit: plProfit,
        profitPerKg: plProfitPerKg,
        marginPercent: plMarginPercent,
        costSharePercent,
        status
      };
    }

    return {
      baseCost,
      baseCostPerKg,
      decorCost,
      packagingCost,
      totalCost,
      weightWithoutDecor,
      weightWithDecor,
      decorWeight,
      recommendedPricePerKg,
      recommendedBasePrice,
      decorSellPrice,
      packagingSellPrice,
      recommendedTotal,
      recommendedProfit,
      recommendedMarginPercent,
      priceListComparison
    };
  }

  function formatMoney(n) {
    const rounded = Math.round(parseNum(n));
    return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽';
  }

  function formatWeight(n) {
    const val = parseNum(n);
    if (val <= 0) return '0 кг';
    return String(round2(val)).replace('.', ',') + ' кг';
  }

  function formatClientQuote(q) {
    const lines = [];
    const title = q.fillingName
      ? `Торт «${q.cakeName || 'На заказ'}» (начинка: ${q.fillingName})`
      : `Торт «${q.cakeName || 'На заказ'}»`;

    lines.push(title);

    if (parseNum(q.weightWithoutDecor) > 0) {
      lines.push(
        `• Основа: ${formatWeight(q.weightWithoutDecor)} × ${formatMoney(q.pricePerKg)}/кг = ${formatMoney(q.basePrice)}`
      );
    }

    if (parseNum(q.weightWithDecor) > parseNum(q.weightWithoutDecor)) {
      lines.push(`• Итоговый вес с декором: ~${formatWeight(q.weightWithDecor)}`);
    }

    if (parseNum(q.decorPrice) > 0) {
      lines.push(`• Декор: ${formatMoney(q.decorPrice)}`);
    }

    if (parseNum(q.packagingPrice) > 0) {
      lines.push(`• Упаковка: ${formatMoney(q.packagingPrice)}`);
    }

    lines.push(`Итого: ${formatMoney(q.total)}`);
    return lines.join('\n');
  }

  const Calc = {
    parseNum,
    toBaseUnit,
    areUnitsCompatible,
    getCompatibleUnits,
    calcNormalizedUnitPrice,
    calcPurchaseTotals,
    calcIngredientCost,
    roundPrice,
    calcCakeSummary,
    formatMoney,
    formatWeight,
    formatClientQuote
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Calc;
  } else {
    root.TortApp = root.TortApp || {};
    root.TortApp.Calc = Calc;
  }
})(typeof window !== 'undefined' ? window : globalThis);
