import { describe, expect, it } from "vitest";
import {
  buildProductionPlanCsv,
  classifyJakartaDate,
  computeProductionPlan,
  computeStockoutUpliftFactor,
  filterProductionPlanCategories,
  filterProductionPlanProducts,
  formatProductionWhatsApp,
  getDefaultProductionSession,
  type ForecastInputs,
  type ForecastLocation,
  type ForecastProduct,
} from "./productionForecast";

const OUTLETS: ForecastLocation[] = [
  { id: "o1", code: "SWG", name: "Sawangan" },
  { id: "o2", code: null, name: "Ciputat" },
];

const PRODUCTS: ForecastProduct[] = [
  {
    id: "p-so",
    sku: "SO",
    name: "Sapi Ori",
    unit: "box",
    category_id: "cat-ag",
    is_perishable: true,
    category: {
      id: "cat-ag",
      code: "ag",
      name: "Abon Gulung",
      icon: null,
      color: null,
    },
  },
];

describe("productionForecast", () => {
  it("classifies weekday, weekend, and national holiday dates accurately", () => {
    const holidays = [{ holiday_date: "2027-01-01", name: "Tahun Baru 2027" }];

    // 2027-01-04 Senin -> weekday
    expect(classifyJakartaDate("2027-01-04", holidays)).toMatchObject({
      dayType: "weekday",
      historyGroup: "weekday",
      holidayName: null,
    });
    // 2027-01-08 Jumat -> weekend
    expect(classifyJakartaDate("2027-01-08", holidays)).toMatchObject({
      dayType: "weekend",
      historyGroup: "weekend_or_holiday",
      holidayName: null,
    });
    // 2027-01-01 Jumat libur -> holiday takes precedence
    expect(classifyJakartaDate("2027-01-01", holidays)).toMatchObject({
      dayType: "holiday",
      historyGroup: "weekend_or_holiday",
      holidayName: "Tahun Baru 2027",
    });
  });

  it("picks default WIB session based on Jakarta hour", () => {
    // 02:00 UTC = 09:00 WIB -> morning same day
    expect(getDefaultProductionSession(new Date("2027-01-05T02:00:00Z"))).toEqual({
      date: "2027-01-05",
      shift: "morning",
    });
    // 06:00 UTC = 13:00 WIB -> afternoon same day
    expect(getDefaultProductionSession(new Date("2027-01-05T06:00:00Z"))).toEqual({
      date: "2027-01-05",
      shift: "afternoon",
    });
    // 15:00 UTC = 22:00 WIB -> morning next day
    expect(getDefaultProductionSession(new Date("2027-01-05T15:00:00Z"))).toEqual({
      date: "2027-01-06",
      shift: "morning",
    });
  });

  it("blends live WMA sales with baseline, applies holiday booster, subtracts outlet/OTW/CP stock, and honors overrides", () => {
    const inputs: ForecastInputs = {
      // 2 live weekday samples for o1 (50% live weight, 50% baseline weight)
      sales_by_day: [
        { shift_date: "2027-01-04", location_id: "o1", product_id: "p-so", qty: 10 },
        { shift_date: "2027-01-05", location_id: "o1", product_id: "p-so", qty: 10 },
      ],
      active_sale_dates: [
        { shift_date: "2027-01-04", location_id: "o1" },
        { shift_date: "2027-01-05", location_id: "o1" },
      ],
      outlet_stock: [
        { location_id: "o1", product_id: "p-so", qty: 2 },
        { location_id: "cp1", product_id: "p-so", qty: 3 },
      ],
      in_transit: [{ to_location_id: "o1", product_id: "p-so", qty: 1 }],
      holidays: [{ holiday_date: "2027-01-06", name: "Libur Uji" }],
      baselines: [
        {
          location_id: "o1",
          product_id: "p-so",
          history_group: "weekend_or_holiday",
          daily_avg: 12,
          sample_days: 30,
        },
        {
          location_id: "o2",
          product_id: "p-so",
          history_group: "weekend_or_holiday",
          daily_avg: 8,
          sample_days: 30,
        },
      ],
    };

    const plan = computeProductionPlan({
      targetDate: "2027-01-06",
      shift: "morning",
      outlets: OUTLETS,
      centralKitchenIds: ["cp1"],
      products: PRODUCTS,
      inputs,
      bufferPct: 10,
      holidayBoosterPct: 20,
      morningSharePct: 50,
      subtractCpStock: true,
      manualOverrides: { "p-so:o2": 5 },
    });

    const row = plan.rows[0];
    expect(plan.targetInfo.dayType).toBe("holiday");
    // o1 has no matching holiday live samples -> uses baseline 12 * 0.5 = 6
    // adjusted = 6 * 1.2 = 7.2, target = ceil(7.2 * 1.1) = ceil(7.92) = 8
    // recommended = 8 - 2 - 1 = 5
    expect(row.allocations.o1.forecastSource).toBe("baseline");
    expect(row.allocations.o1.targetDemand).toBe(8);
    expect(row.allocations.o1.recommendedQty).toBe(5);
    expect(row.allocations.o1.finalQty).toBe(5);

    // o2 overridden to 5
    expect(row.allocations.o2.isOverridden).toBe(true);
    expect(row.allocations.o2.finalQty).toBe(5);

    // totalOutletNeed = 10, cpStock = 3, recommendedProductionQty = 7
    expect(row.totalOutletNeed).toBe(10);
    expect(row.cpStock).toBe(3);
    expect(row.recommendedProductionQty).toBe(7);

    // Verify blended source when matching weekday samples exist (2 of 4)
    const weekdayPlan = computeProductionPlan({
      targetDate: "2027-01-07",
      shift: "morning",
      outlets: OUTLETS,
      centralKitchenIds: ["cp1"],
      products: PRODUCTS,
      inputs: {
        ...inputs,
        holidays: [],
        baselines: [
          {
            location_id: "o1",
            product_id: "p-so",
            history_group: "weekday",
            daily_avg: 12,
            sample_days: 30,
          },
        ],
      },
      bufferPct: 0,
      holidayBoosterPct: 0,
      morningSharePct: 50,
      subtractCpStock: false,
    });
    expect(weekdayPlan.rows[0].allocations.o1.forecastSource).toBe("blended");
    expect(weekdayPlan.rows[0].allocations.o1.baseForecast).toBeCloseTo(8, 1);

    const wa = formatProductionWhatsApp(plan, {
      outlets: OUTLETS,
      bufferPct: 10,
      holidayBoosterPct: 20,
      subtractCpStock: true,
      finalQtyByProductId: { "p-so": 8 },
    });
    expect(wa).toContain("*RENCANA PRODUKSI CENTRAL KITCHEN*");
    expect(wa).toContain("*8 box*");
    expect(wa).toContain("SWG - Sawangan");
    expect(wa).toContain("CIP - Ciputat");
  });

  it("filters production plan categories/products and sanitizes CSV formula cells", () => {
    const categories = [
      { id: "c1", code: "ag", name: "Abon Gulung" },
      { id: "c2", code: "box", name: "Box" },
      { id: "c3", code: "bs", name: "Bolu Susu" },
    ];
    expect(filterProductionPlanCategories(categories).map((c) => c.id)).toEqual([
      "c1",
      "c3",
    ]);

    const filtered = filterProductionPlanProducts(
      [
        { id: "p1", category_id: "c1" },
        { id: "p2", category_id: "c2" },
        { id: "p3", category_id: "c3" },
      ],
      categories,
    );
    expect(filtered.map((p) => p.id)).toEqual(["p1", "p3"]);

    const csv = buildProductionPlanCsv(
      [
        {
          product: { ...PRODUCTS[0], name: "=HYPERLINK(\"evil\")" },
          allocations: {
            o1: {
              outletId: "o1",
              baseForecast: 1,
              adjustedForecast: 1,
              targetDemand: 2,
              currentStock: 0,
              inTransitQty: 0,
              recommendedQty: 2,
              finalQty: 2,
              isOverridden: false,
              forecastSource: "live",
              stockoutCount: 0,
            },
          },
          totalOutletNeed: 2,
          cpStock: 0,
          recommendedProductionQty: 2,
        },
      ],
      OUTLETS,
      { "p-so": 4 },
    );
    expect(csv).toContain("\"'=HYPERLINK(\"\"evil\"\")\"");
    expect(csv).toContain(",4");
  });

  it("applies capped stockout uplift when enabled and disables it when toggled off", () => {
    expect(computeStockoutUpliftFactor("morning", 0.5)).toBe(1);
    expect(computeStockoutUpliftFactor("morning", 2)).toBeCloseTo(8 / 6, 3);
    expect(computeStockoutUpliftFactor("morning", 6)).toBe(1.35);
    expect(computeStockoutUpliftFactor("afternoon", 5)).toBe(1.35);

    const inputs: ForecastInputs = {
      sales_by_day: [
        { shift_date: "2027-01-04", location_id: "o1", product_id: "p-so", qty: 10 },
      ],
      active_sale_dates: [{ shift_date: "2027-01-04", location_id: "o1" }],
      outlet_stock: [],
      in_transit: [],
      holidays: [],
      stockouts: [
        {
          shift_date: "2027-01-04",
          location_id: "o1",
          product_id: "p-so",
          lost_hours: 4,
        },
      ],
    };

    const withUplift = computeProductionPlan({
      targetDate: "2027-01-05",
      shift: "morning",
      outlets: [OUTLETS[0]],
      centralKitchenIds: ["cp1"],
      products: PRODUCTS,
      inputs,
      bufferPct: 0,
      holidayBoosterPct: 0,
      subtractCpStock: false,
      adjustForStockouts: true,
    });
    expect(withUplift.rows[0].allocations.o1.baseForecast).toBeCloseTo(13.5, 2);
    expect(withUplift.rows[0].allocations.o1.stockoutCount).toBe(1);

    const withoutUplift = computeProductionPlan({
      targetDate: "2027-01-05",
      shift: "morning",
      outlets: [OUTLETS[0]],
      centralKitchenIds: ["cp1"],
      products: PRODUCTS,
      inputs,
      bufferPct: 0,
      holidayBoosterPct: 0,
      subtractCpStock: false,
      adjustForStockouts: false,
    });
    expect(withoutUplift.rows[0].allocations.o1.baseForecast).toBeCloseTo(10, 2);
    expect(withoutUplift.rows[0].allocations.o1.stockoutCount).toBe(1);
  });
});
