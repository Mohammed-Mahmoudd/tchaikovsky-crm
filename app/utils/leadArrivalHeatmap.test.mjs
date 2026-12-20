import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SAUDI_WEEK_DAYS,
  assignMatrixIntensityLevels,
  buildLeadArrivalHeatmap,
  computeChartMaxTick,
  formatCompactHour,
  formatGmtOffsetLabel,
  formatHourRange,
  formatHourShort,
  formatSharePctLabel,
  formatTooltipSlotTime,
  getDayAndHour,
  getHeatmapActivityLabel,
  getHeatmapIntensityLevel,
  jsDayToSaudiWeekIndex,
  resolveLeadArrivalTimeWithSource,
} from "./leadArrivalHeatmap.ts";

describe("leadArrivalHeatmap utilities", () => {
  it("maps JS weekdays to Saudi week order (Sat=0 through Fri=6)", () => {
    assert.equal(jsDayToSaudiWeekIndex(6), 0); // Saturday
    assert.equal(jsDayToSaudiWeekIndex(0), 1); // Sunday
    assert.equal(jsDayToSaudiWeekIndex(1), 2); // Monday
    assert.equal(jsDayToSaudiWeekIndex(2), 3); // Tuesday
    assert.equal(jsDayToSaudiWeekIndex(3), 4); // Wednesday
    assert.equal(jsDayToSaudiWeekIndex(4), 5); // Thursday
    assert.equal(jsDayToSaudiWeekIndex(5), 6); // Friday
    assert.deepEqual(
      SAUDI_WEEK_DAYS.map((d) => d.shortLabel),
      ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"]
    );
  });

  it("extracts weekday and 24-hour clock hour accurately in a given timezone", () => {
    // 2026-12-19T21:15:00Z is Sunday 2026-12-20 00:15 in Asia/Riyadh (UTC+3)
    const riyadhMidnight = Date.parse("2026-12-19T21:15:00Z");
    assert.deepEqual(getDayAndHour(riyadhMidnight, "Asia/Riyadh"), {
      dayIndex: 1, // Sunday
      hour: 0,
    });

    // Same instant in UTC is Saturday 21:15
    assert.deepEqual(getDayAndHour(riyadhMidnight, "UTC"), {
      dayIndex: 0, // Saturday
      hour: 21,
    });
  });

  it("formats compact, short, and range hour labels cleanly", () => {
    assert.equal(formatCompactHour(0), "12a");
    assert.equal(formatCompactHour(9), "9a");
    assert.equal(formatCompactHour(12), "12p");
    assert.equal(formatCompactHour(20), "8p");

    assert.equal(formatHourShort(0), "12 AM");
    assert.equal(formatHourShort(12), "12 PM");
    assert.equal(formatHourShort(23), "11 PM");

    assert.equal(formatTooltipSlotTime(0), "12:00 AM");
    assert.equal(formatTooltipSlotTime(9), "09:00 AM");
    assert.equal(formatTooltipSlotTime(12), "12:00 PM");
    assert.equal(formatTooltipSlotTime(15), "03:00 PM");
    assert.equal(formatTooltipSlotTime(23), "11:00 PM");

    assert.equal(getHeatmapActivityLabel(0), "No leads recorded");
    assert.equal(getHeatmapActivityLabel(1), "Few leads reach out");
    assert.equal(getHeatmapActivityLabel(2), "Some leads reach out");
    assert.equal(getHeatmapActivityLabel(3), "Many leads reach out");
    assert.equal(getHeatmapActivityLabel(4), "Most leads reach out");

    assert.equal(formatHourRange(0), "12 AM – 1 AM");
    assert.equal(formatHourRange(11), "11 AM – 12 PM");
    assert.equal(formatHourRange(23), "11 PM – 12 AM");

    assert.equal(formatGmtOffsetLabel(120), "GMT+02:00");
    assert.equal(formatGmtOffsetLabel(180), "GMT+03:00");
    assert.equal(formatGmtOffsetLabel(-300), "GMT-05:00");
    assert.equal(formatGmtOffsetLabel(330), "GMT+05:30");

    assert.equal(computeChartMaxTick(0), 0);
    assert.equal(computeChartMaxTick(1), 2);
    assert.equal(computeChartMaxTick(3), 4);
    assert.equal(computeChartMaxTick(7), 8);
    assert.equal(computeChartMaxTick(10), 10);

    assert.equal(formatSharePctLabel(0, 100), "0%");
    assert.equal(formatSharePctLabel(1, 500), "<1%");
    assert.equal(formatSharePctLabel(12, 4453), "<1%");
    assert.equal(formatSharePctLabel(50, 100), "50%");
  });

  it("computes 0..4 heatmap intensity levels relative to maxCount", () => {
    assert.equal(getHeatmapIntensityLevel(0, 10), 0);
    assert.equal(getHeatmapIntensityLevel(2, 0), 0);
    assert.equal(getHeatmapIntensityLevel(1, 8), 1); // 12.5%
    assert.equal(getHeatmapIntensityLevel(2, 8), 1); // 25%
    assert.equal(getHeatmapIntensityLevel(4, 8), 2); // 50%
    assert.equal(getHeatmapIntensityLevel(6, 8), 3); // 75%
    assert.equal(getHeatmapIntensityLevel(7, 8), 4); // 87.5%
    assert.equal(getHeatmapIntensityLevel(8, 8), 4); // 100%
  });

  it("uses quartile scaling when >= 8 cells are active so outliers do not wash out the heatmap", () => {
    const matrix = Array.from({ length: 7 }, (_, dayIndex) =>
      Array.from({ length: 24 }, (_, hour) => ({
        dayIndex,
        hour,
        count: 0,
        level: 0,
        leads: [],
      }))
    );

    // 12 normal cells spanning 2..40 plus one huge 424 bulk-import spike
    const samples = [2, 4, 6, 8, 12, 16, 20, 24, 28, 32, 40, 424];
    samples.forEach((count, idx) => {
      matrix[idx % 7][idx].count = count;
    });

    assignMatrixIntensityLevels(matrix);

    // Zero cell stays level 0
    assert.equal(matrix[6][23].level, 0);
    // Low cell stays level 1, mid cells span levels 2 and 3, top quartile + spike hit level 4
    assert.equal(matrix[0][0].level, 1); // count 2
    assert.equal(matrix[4][4].level, 2); // count 12
    assert.equal(matrix[7 % 7][7].level, 3); // count 24
    assert.equal(matrix[10 % 7][10].level, 4); // count 40
    assert.equal(matrix[11 % 7][11].level, 4); // count 424
  });

  it("aggregates leads into the 7x24 matrix, dayparts, and peaks while excluding direct pipeline", () => {
    // All timestamps in Asia/Riyadh (UTC+3):
    // Sat 2026-12-19 10:15 KSA = 07:15Z (Morning)
    // Sun 2026-12-20 20:05 KSA = 17:05Z (Evening)
    // Sun 2026-12-20 20:40 KSA = 17:40Z (Evening)
    // Sun 2026-12-20 14:30 KSA = 11:30Z (Afternoon)
    // Tue 2026-12-22 02:10 KSA = Mon 23:10Z (Night)
    const conversations = [
      {
        id: "lead-sat-morning",
        name: "Noura",
        pipeline: "New",
        channel: "WA",
        source: { campaign: "Piano Q4" },
        createdAt: "2026-12-19T07:15:00Z",
      },
      {
        id: "lead-sun-eve-1",
        leadName: "Omar Hassan",
        pipeline: "Audition Booked",
        channel: "WA",
        metaChannel: "IG",
        source: { campaign: "Instagram Lead Form" },
        createdAt: "2026-12-20T17:05:00Z",
      },
      {
        id: "lead-sun-eve-2",
        profileName: "Laila",
        pipeline: "Contacted",
        channel: "FB",
        source: "direct",
        createdAt: "2026-12-20T17:40:00Z",
      },
      {
        id: "lead-sun-aft",
        name: "Karim",
        pipeline: "Enrolled",
        channel: "WA",
        createdAt: "2026-12-20T11:30:00Z",
      },
      {
        id: "lead-tue-night",
        name: "Sami",
        pipeline: "New",
        channel: "IG",
        createdAt: "2026-12-21T23:10:00Z",
      },
      {
        id: "ignored-direct-pipeline",
        name: "Direct Contact",
        pipeline: "direct",
        channel: "WA",
        createdAt: "2026-12-20T17:20:00Z",
      },
      {
        id: "missing-timestamp-lead",
        name: "Legacy Lead",
        pipeline: "New",
        channel: "WA",
      },
    ];

    const result = buildLeadArrivalHeatmap(conversations, {
      filterMode: "all",
      periodStartMs: 0,
      periodEndMs: 0,
      timeZone: "Asia/Riyadh",
    });

    assert.equal(result.totalLeads, 5);
    assert.equal(result.unscheduledCount, 1);

    // Sunday (index 1) 8 PM (hour 20) has 2 leads, sorted newest first
    const sun20 = result.matrix[1][20];
    assert.equal(sun20.count, 2);
    assert.equal(sun20.level, 4);
    assert.deepEqual(
      sun20.leads.map((l) => l.id),
      ["lead-sun-eve-2", "lead-sun-eve-1"]
    );
    assert.equal(sun20.leads[1].channel, "IG → WA");
    assert.equal(sun20.leads[0].campaign, "Organic / Direct");

    // Peaks
    assert.equal(result.maxCellCount, 2);
    assert.equal(result.peakHour?.hour, 20);
    assert.equal(result.peakHour?.count, 2);
    assert.equal(result.peakHour?.sharePct, 40);

    assert.equal(result.peakDay?.dayIndex, 1); // Sunday (3 leads)
    assert.equal(result.peakDay?.count, 3);
    assert.equal(result.peakDay?.sharePct, 60);

    assert.equal(result.peakSlot?.dayShortLabel, "Sun");
    assert.equal(result.peakSlot?.hour, 20);
    assert.equal(result.peakSlot?.count, 2);

    // Dayparts
    const byKey = Object.fromEntries(result.dayparts.map((d) => [d.key, d.count]));
    assert.deepEqual(byKey, {
      night: 1,
      morning: 1,
      afternoon: 1,
      evening: 2,
    });
    assert.equal(result.peakDaypart?.key, "evening");
    assert.equal(result.activeDayIndex, null);

    // Day leads sorted newest first (Sun has 3 leads: eve-2, eve-1, aft)
    assert.deepEqual(
      result.dayLeads[1].map((l) => l.id),
      ["lead-sun-eve-2", "lead-sun-eve-1", "lead-sun-aft"]
    );

    // Channel breakdown sums strictly to totalLeads
    assert.equal(
      result.channels.reduce((sum, ch) => sum + ch.count, 0),
      result.totalLeads
    );
    const chByKey = Object.fromEntries(result.channels.map((ch) => [ch.key, ch.count]));
    assert.deepEqual(chByKey, {
      wa: 2,
      ig_to_wa: 1,
      fb: 1,
      ig: 1,
    });
  });

  it("respects day and week period boundaries and resolves activeDayIndex in day mode", () => {
    const dayStartMs = Date.parse("2026-12-20T00:00:00+03:00");
    const dayEndMs = Date.parse("2026-12-20T23:59:59.999+03:00");

    const conversations = [
      {
        id: "before-day",
        name: "Sat Lead",
        pipeline: "New",
        createdAt: "2026-12-19T23:59:00+03:00",
      },
      {
        id: "in-day-1",
        name: "Sun Lead 1",
        pipeline: "New",
        createdAt: "2026-12-20T15:10:00+03:00",
      },
      {
        id: "in-day-2",
        name: "Sun Lead 2",
        pipeline: "Qualified",
        createdAt: "2026-12-20T15:45:00+03:00",
      },
      {
        id: "after-day",
        name: "Mon Lead",
        pipeline: "New",
        createdAt: "2026-12-21T00:01:00+03:00",
      },
    ];

    const result = buildLeadArrivalHeatmap(conversations, {
      filterMode: "day",
      periodStartMs: dayStartMs,
      periodEndMs: dayEndMs,
      timeZone: "Asia/Riyadh",
    });

    assert.equal(result.totalLeads, 2);
    assert.equal(result.activeDayIndex, 1); // Sunday
    assert.equal(result.hourTotals[15], 2);
    assert.equal(result.peakHour?.hour, 15);
    assert.equal(result.peakHour?.sharePct, 100);
  });

  it("returns clean empty state when no leads match", () => {
    const result = buildLeadArrivalHeatmap([], {
      filterMode: "all",
      periodStartMs: 0,
      periodEndMs: 0,
      timeZone: "UTC",
    });

    assert.equal(result.totalLeads, 0);
    assert.equal(result.maxCellCount, 0);
    assert.equal(result.peakHour, null);
    assert.equal(result.peakDay, null);
    assert.equal(result.peakSlot, null);
    assert.equal(result.peakDaypart, null);
    assert.deepEqual(result.channels, []);
  });

  it("prefers true firstIncomingAt and firstMessageAt over bulk-synced createdAt and excludes group chats", () => {
    const bulkSyncCreatedAt = "2026-12-22T15:00:00Z"; // Tue 18:00 KSA
    const sunFirstIncoming = Date.parse("2026-12-20T07:15:00Z"); // Sun 10:15 KSA
    const monFirstMessageSec = Math.floor(Date.parse("2026-12-21T18:05:00Z") / 1000); // Mon 21:05 KSA (seconds)

    assert.deepEqual(
      resolveLeadArrivalTimeWithSource({
        firstIncomingAt: sunFirstIncoming,
        firstMessageAt: sunFirstIncoming,
        createdAt: bulkSyncCreatedAt,
      }),
      { timestampMs: sunFirstIncoming, source: "firstIncomingAt" }
    );

    const result = buildLeadArrivalHeatmap(
      [
        {
          id: "synced-lead-1",
          name: "History Synced Lead",
          pipeline: "Contacted",
          channel: "WA",
          firstIncomingAt: sunFirstIncoming,
          createdAt: bulkSyncCreatedAt,
        },
        {
          id: "staff-initiated-lead",
          name: "Manual Outbound Lead",
          pipeline: "New",
          channel: "WA",
          firstIncomingAt: null,
          firstMessageAt: monFirstMessageSec,
          createdAt: bulkSyncCreatedAt,
        },
        {
          id: "legacy-fallback-lead",
          name: "No Messages Lead",
          pipeline: "New",
          channel: "IG",
          createdAt: bulkSyncCreatedAt,
        },
        {
          id: "120363000000@g.us",
          name: "Staff WhatsApp Group",
          pipeline: "New",
          isGroup: true,
          channel: "WA",
          firstIncomingAt: sunFirstIncoming,
          createdAt: bulkSyncCreatedAt,
        },
      ],
      {
        filterMode: "all",
        periodStartMs: 0,
        periodEndMs: 0,
        timeZone: "Asia/Riyadh",
      }
    );

    assert.equal(result.totalLeads, 3);
    assert.equal(result.exactFirstMessageCount, 2);
    assert.equal(result.fallbackCreatedAtCount, 1);

    // Lead 1 lands on Sunday 10:00 AM (NOT Tuesday 6:00 PM)
    assert.equal(result.matrix[1][10].count, 1);
    // Lead 2 lands on Monday 9:00 PM (seconds normalized to ms)
    assert.equal(result.matrix[2][21].count, 1);
    // Only Lead 3 (no messages) falls back to Tuesday 6:00 PM
    assert.equal(result.matrix[3][18].count, 1);

    // Every marginal total reconciles strictly to totalLeads
    assert.equal(
      result.dayTotals.reduce((a, b) => a + b, 0),
      result.totalLeads
    );
    assert.equal(
      result.hourTotals.reduce((a, b) => a + b, 0),
      result.totalLeads
    );
    assert.equal(
      result.channels.reduce((a, ch) => a + ch.count, 0),
      result.totalLeads
    );
  });
});

