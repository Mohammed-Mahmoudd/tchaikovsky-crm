import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildTeamDateQueryString,
  countInclusiveDays,
  formatCustomRangeSummary,
  formatIsoDate,
  formatRangeDayCount,
  isValidIsoDate,
  normalizeCustomRange,
  parseIsoDateLocal,
  parseTeamDateQueryParams,
  resolveRangeShortcut,
} from "./teamDateRange.ts";

describe("teamDateRange", () => {
  const dec20 = new Date(2026, 11, 20, 14, 30, 0);

  it("validates real calendar dates strictly and rejects impossible dates", () => {
    assert.equal(isValidIsoDate("2026-12-01"), true);
    assert.equal(isValidIsoDate("2024-02-29"), true);
    assert.equal(isValidIsoDate("2026-02-29"), false);
    assert.equal(isValidIsoDate("2026-02-30"), false);
    assert.equal(isValidIsoDate("2026-13-01"), false);
    assert.equal(isValidIsoDate("2026-12-00"), false);
    assert.equal(isValidIsoDate("invalid"), false);
    assert.equal(parseIsoDateLocal(""), null);
  });

  it("normalizes exact custom range Dec 1 to Dec 19 with inclusive day bounds and count", () => {
    const norm = normalizeCustomRange("2026-12-01", "2026-12-19", dec20);
    assert.equal(norm.startIso, "2026-12-01");
    assert.equal(norm.endIso, "2026-12-19");
    assert.equal(norm.dayCount, 19);
    assert.equal(formatRangeDayCount(norm.dayCount), "19 days");
    assert.equal(formatCustomRangeSummary(norm.startDate, norm.endDate), "Dec 1 – Dec 19, 2026");

    assert.equal(norm.startDate.getHours(), 0);
    assert.equal(norm.startDate.getMinutes(), 0);
    assert.equal(norm.endDate.getHours(), 23);
    assert.equal(norm.endDate.getMinutes(), 59);
    assert.equal(norm.endDate.getMilliseconds(), 999);

    const reversed = normalizeCustomRange("2026-12-19", "2026-12-01", dec20);
    assert.equal(reversed.startIso, "2026-12-01");
    assert.equal(reversed.endIso, "2026-12-19");
    assert.equal(reversed.dayCount, 19);

    const single = normalizeCustomRange("2026-12-19", "2026-12-19", dec20);
    assert.equal(single.dayCount, 1);
    assert.equal(formatRangeDayCount(single.dayCount), "1 day");
    assert.equal(formatCustomRangeSummary(single.startDate, single.endDate), "Sat, Dec 19, 2026");
  });

  it("counts inclusive days accurately across DST transitions and year boundaries", () => {
    assert.equal(countInclusiveDays(new Date(2026, 2, 1), new Date(2026, 3, 30)), 61);
    assert.equal(countInclusiveDays(new Date(2026, 9, 1), new Date(2026, 10, 30)), 61);
    assert.equal(countInclusiveDays(new Date(2026, 11, 25), new Date(2027, 0, 5)), 12);
    assert.equal(
      formatCustomRangeSummary(new Date(2026, 11, 25), new Date(2027, 0, 5)),
      "Dec 25, 2026 – Jan 5, 2027"
    );
  });

  it("resolves month-to-date and period range shortcuts accurately", () => {
    assert.deepEqual(resolveRangeShortcut("month_to_date", dec20), {
      startIso: "2026-12-01",
      endIso: "2026-12-20",
    });
    assert.deepEqual(resolveRangeShortcut("last_month", dec20), {
      startIso: "2026-11-01",
      endIso: "2026-11-30",
    });
    assert.deepEqual(resolveRangeShortcut("last_7_days", dec20), {
      startIso: "2026-12-14",
      endIso: "2026-12-20",
    });
  });

  it("parses and serializes URL query parameters cleanly while preserving agent params", () => {
    const parsedRange = parseTeamDateQueryParams(
      new URLSearchParams("agent=Mariam&period=range&from=2026-12-01&to=2026-12-19"),
      dec20
    );
    assert.deepEqual(parsedRange, {
      filterMode: "range",
      currentDateIso: "2026-12-20",
      customStartDate: "2026-12-01",
      customEndDate: "2026-12-19",
    });

    const reversedUrl = parseTeamDateQueryParams(
      new URLSearchParams("from=2026-12-19&to=2026-12-01"),
      dec20
    );
    assert.equal(reversedUrl?.filterMode, "range");
    assert.equal(reversedUrl?.customStartDate, "2026-12-01");
    assert.equal(reversedUrl?.customEndDate, "2026-12-19");

    assert.equal(
      parseTeamDateQueryParams(new URLSearchParams("from=2026-02-30&to=bad"), dec20),
      null
    );

    const qsRange = buildTeamDateQueryString("?agent=Mariam&restore=1", {
      filterMode: "range",
      currentDateIso: "2026-12-20",
      customStartDate: "2026-12-01",
      customEndDate: "2026-12-19",
    });
    assert.equal(qsRange, "?agent=Mariam&period=range&from=2026-12-01&to=2026-12-19");

    const qsAll = buildTeamDateQueryString(qsRange, {
      filterMode: "all",
      currentDateIso: formatIsoDate(dec20),
      customStartDate: "2026-12-01",
      customEndDate: "2026-12-19",
    });
    assert.equal(qsAll, "?agent=Mariam");
  });
});
