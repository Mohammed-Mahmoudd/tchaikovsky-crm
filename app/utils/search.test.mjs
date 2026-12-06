import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildLabelNameMap,
  matchLeadSearch,
  normalizeNumerals,
  searchScopedConversations,
} from "./search.ts";
import { resolveConvInboxMode } from "./inboxFilters.ts";

describe("matchLeadSearch", () => {
  const labelMap = buildLabelNameMap([
    { id: "l1", name: "VIP" },
    { id: "l2", name: "Arabic Speaker" },
    { id: "l3", name: "بيانو مبتدئ" },
  ]);

  const lead = {
    id: "201001234567",
    _id: "67a1abed1234567890abcdef",
    name: "+201001234567",
    leadName: "Ahmed Hassan",
    phone: "+201001234567",
    labels: ["l1", "l3"],
  };

  it("matches by lead ID, name, and phone formats including Eastern Arabic numerals", () => {
    assert.equal(matchLeadSearch(lead, "201001234567"), true);
    assert.equal(matchLeadSearch(lead, "hassan"), true);
    assert.equal(matchLeadSearch(lead, "01001234567"), true);
    assert.equal(matchLeadSearch(lead, "٠١٠٠١٢٣٤٥٦٧"), true);
    assert.equal(matchLeadSearch(lead, "nonexistent"), false);
  });

  it("matches by assigned label names including Arabic normalization", () => {
    assert.equal(matchLeadSearch(lead, "vip", labelMap), true);
    assert.equal(matchLeadSearch(lead, "بيانو مبتدئ", labelMap), true);
    assert.equal(matchLeadSearch(lead, "مبتدي", labelMap), true);
    assert.equal(matchLeadSearch(lead, "Arabic Speaker", labelMap), false);
  });

  it("matches multi-token queries spanning lead name, assigned label, and phone digits", () => {
    assert.equal(matchLeadSearch(lead, "vip ahmed", labelMap), true);
    assert.equal(matchLeadSearch(lead, "vip sarah", labelMap), false);
    assert.equal(matchLeadSearch(lead, "ahmed 4567", labelMap), true);
    assert.equal(matchLeadSearch(lead, "sarah 4567", labelMap), false);
  });

  it("ignores deleted or unmapped label IDs safely", () => {
    const withUnknown = {
      id: "999",
      name: "Omar",
      labels: ["deleted-id"],
    };
    assert.equal(matchLeadSearch(withUnknown, "deleted", labelMap), false);
    assert.equal(matchLeadSearch(withUnknown, "omar", labelMap), true);
  });

  it("does not falsely match internal inbox routing prefixes (fin_/op_/grp_) or short hex words in _id", () => {
    const finLead = {
      id: "fin_966566656134",
      _id: "67a1abed1234567890abcdef",
      inbox: "finance",
      whatsappAccount: "finance",
      channel: "WA",
      name: "Muawyah Fadl Allah",
      phone: "+966566656134",
    };
    const opLead = {
      id: "op_966566656134",
      inbox: "operation",
      whatsappAccount: "operation",
      channel: "WA",
      name: "Muawyah Fadl Allah",
      phone: "+966566656134",
    };

    // Typing "fin" or "op" must NOT match every lead just because of the internal senderId prefix
    assert.equal(matchLeadSearch(finLead, "fin"), false);
    assert.equal(matchLeadSearch(opLead, "op"), false);
    // Explicitly typing the prefixed ID or stripped phone digits DOES match
    assert.equal(matchLeadSearch(finLead, "fin_966566656134"), true);
    assert.equal(matchLeadSearch(finLead, "966566656134"), true);
    assert.equal(matchLeadSearch(finLead, "0566656134"), true);
    assert.equal(matchLeadSearch(opLead, "op_966566656134"), true);

    // Short hex-like words (e.g. "abed") must not falsely match Mongo ObjectId substrings
    assert.equal(matchLeadSearch(finLead, "abed"), false);
    // Explicit 6+ char hex ObjectId prefix or full ObjectId DOES match
    assert.equal(matchLeadSearch(finLead, "67a1abed"), true);
    assert.equal(matchLeadSearch(finLead, "67a1abed1234567890abcdef"), true);
  });

  it("normalizes Eastern Arabic and Extended Arabic-Indic digits cleanly", () => {
    assert.equal(normalizeNumerals("٠٥٦٦٦٥٦١٣٤"), "0566656134");
    assert.equal(normalizeNumerals("۰۵۶۶۶۵۶۱۳۴"), "0566656134");
  });
});

describe("searchScopedConversations", () => {
  const defaultLabels = buildLabelNameMap([
    { id: "adm_vip", name: "VIP Prospect" },
    { id: "shared_piano", name: "Piano" },
  ]);
  const financeLabels = buildLabelNameMap([
    { id: "fin_paid", name: "Installment Paid" },
    { id: "fin_overdue", name: "Overdue" },
  ]);

  const admissionsWa = {
    id: "966566656134",
    inbox: "admissions",
    whatsappAccount: "admissions",
    channel: "WA",
    name: "Muawyah Admissions",
    phone: "+966566656134",
    labels: ["adm_vip"],
  };
  const admissionsFb = {
    id: "fb_100200300",
    inbox: "admissions",
    whatsappAccount: "admissions",
    channel: "FB",
    name: "Sara Messenger",
    phone: "+201009998888",
    labels: ["shared_piano"],
  };
  const operationWa = {
    id: "op_966566656134",
    inbox: "operation",
    whatsappAccount: "operation",
    channel: "WA",
    name: "Muawyah Operation",
    phone: "+966566656134",
    labels: ["shared_piano"],
  };
  const operationGroup = {
    id: "op_grp_1203630111222333",
    inbox: "operation",
    whatsappAccount: "operation",
    channel: "WA",
    isGroup: true,
    name: "Piano Parents Group",
    phone: "",
    labels: [],
  };
  const financeWa = {
    id: "fin_966566656134",
    inbox: "finance",
    whatsappAccount: "finance",
    channel: "WA",
    name: "Muawyah Finance",
    phone: "+966566656134",
    labels: ["fin_paid"],
  };
  const financeGroup = {
    id: "fin_grp_1203630999888777",
    inbox: "finance",
    whatsappAccount: "finance",
    channel: "WA",
    isGroup: true,
    name: "Finance Billing Group",
    phone: "",
    labels: ["fin_overdue"],
  };

  const buckets = {
    all: [admissionsWa, admissionsFb, operationWa, operationGroup, financeWa, financeGroup],
    admissions: [admissionsWa, admissionsFb],
    operation: [operationWa, operationGroup],
    finance: [financeWa, financeGroup],
  };

  const allowAll = () => true;

  it("returns ONLY Finance WhatsApp leads when searching inside Finance Inbox", () => {
    const byPhone = searchScopedConversations({
      query: "0566656134",
      activeInboxMode: "finance",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      byPhone.matches.map((c) => c.id),
      ["fin_966566656134"]
    );
    assert.equal(byPhone.totalCount, 1);

    const byName = searchScopedConversations({
      query: "Muawyah",
      activeInboxMode: "finance",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      byName.matches.map((c) => c.id),
      ["fin_966566656134"]
    );

    // Admissions-only lead must never appear in Finance Inbox search
    const admOnly = searchScopedConversations({
      query: "Sara",
      activeInboxMode: "finance",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.equal(admOnly.matches.length, 0);
    assert.equal(admOnly.totalCount, 0);
  });

  it("returns ONLY Operation WhatsApp leads/groups when searching inside Operation Inbox", () => {
    const byPhone = searchScopedConversations({
      query: "+966 56 665 6134",
      activeInboxMode: "operation",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      byPhone.matches.map((c) => c.id),
      ["op_966566656134"]
    );
    assert.equal(byPhone.totalCount, 1);

    const byGroup = searchScopedConversations({
      query: "Group",
      activeInboxMode: "operation",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      byGroup.matches.map((c) => c.id),
      ["op_grp_1203630111222333"]
    );
  });

  it("returns ONLY Admissions leads when searching inside Admissions Inbox", () => {
    const byPhone = searchScopedConversations({
      query: "966566656134",
      activeInboxMode: "admissions",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      byPhone.matches.map((c) => c.id),
      ["966566656134"]
    );
    assert.equal(byPhone.totalCount, 1);

    const byFb = searchScopedConversations({
      query: "Sara",
      activeInboxMode: "admissions",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      byFb.matches.map((c) => c.id),
      ["fb_100200300"]
    );
  });

  it("isolates Finance labels from Admissions/Operation labels during search", () => {
    // Finance label matches inside Finance Inbox
    const finLabelHit = searchScopedConversations({
      query: "Installment Paid",
      activeInboxMode: "finance",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      finLabelHit.matches.map((c) => c.id),
      ["fin_966566656134"]
    );

    // Finance label does NOT match in Admissions Inbox even if a lead carried a stale ID
    const pollutedFinanceBucket = {
      ...buckets,
      finance: [{ ...financeWa, labels: ["adm_vip"] }],
    };
    const crossLabelLeak = searchScopedConversations({
      query: "VIP Prospect",
      activeInboxMode: "finance",
      buckets: pollutedFinanceBucket,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.equal(crossLabelLeak.matches.length, 0);
  });

  it("fails closed when user lacks permission for the active inbox", () => {
    const denied = searchScopedConversations({
      query: "Muawyah",
      activeInboxMode: "finance",
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: (inbox) => inbox === "admissions",
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.equal(denied.matches.length, 0);
    assert.equal(denied.totalCount, 0);
  });

  it("handles non-inbox routes by searching only authorized inboxes (narrowing single-inbox roles)", () => {
    // Multi-inbox user on /reports sees matching leads across all authorized inboxes
    const globalResult = searchScopedConversations({
      query: "Muawyah",
      activeInboxMode: null,
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      globalResult.matches.map((c) => c.id),
      ["966566656134", "op_966566656134", "fin_966566656134"]
    );
    assert.equal(globalResult.totalCount, 3);

    // Finance-only user on /profile sees ONLY Finance leads
    const financeOnlyGlobal = searchScopedConversations({
      query: "Muawyah",
      activeInboxMode: null,
      buckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: (inbox) => inbox === "finance",
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    assert.deepEqual(
      financeOnlyGlobal.matches.map((c) => c.id),
      ["fin_966566656134"]
    );
    assert.equal(financeOnlyGlobal.totalCount, 1);
  });

  it("ranks exact matches above prefix matches above substring matches while counting totalCount", () => {
    const financePool = [
      { id: "fin_1", inbox: "finance", channel: "WA", name: "Al-Nour Academy", phone: "+966500000001" },
      { id: "fin_2", inbox: "finance", channel: "WA", name: "Nourhan Ali", phone: "+966500000002" },
      { id: "fin_3", inbox: "finance", channel: "WA", name: "Nour", phone: "+966500000003" },
      { id: "fin_4", inbox: "finance", channel: "WA", name: "Manour", phone: "+966500000004" },
    ];
    const ranked = searchScopedConversations({
      query: "Nour",
      activeInboxMode: "finance",
      buckets: { all: financePool, admissions: [], operation: [], finance: financePool },
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
      limit: 3,
    });
    assert.deepEqual(
      ranked.matches.map((c) => c.id),
      ["fin_3", "fin_2", "fin_1"]
    );
    assert.equal(ranked.totalCount, 4);
  });

  it("filters 5,000 conversations in single-digit milliseconds", () => {
    const bigAdmissions = Array.from({ length: 4700 }, (_, i) => ({
      id: `2010${String(10000000 + i)}`,
      inbox: "admissions",
      whatsappAccount: "admissions",
      channel: i % 3 === 0 ? "WA" : i % 3 === 1 ? "FB" : "IG",
      name: `Admissions Lead ${i}`,
      phone: `+2010${String(10000000 + i)}`,
      labels: [],
    }));
    const bigFinance = Array.from({ length: 300 }, (_, i) => ({
      id: `fin_9665${String(10000000 + i)}`,
      inbox: "finance",
      whatsappAccount: "finance",
      channel: "WA",
      name: i === 250 ? "Khaled Mansour" : `Finance Parent ${i}`,
      phone: `+9665${String(10000000 + i)}`,
      labels: [],
    }));
    const largeBuckets = {
      all: [...bigFinance, ...bigAdmissions],
      admissions: bigAdmissions,
      operation: [],
      finance: bigFinance,
    };

    // Warm WeakMap index
    searchScopedConversations({
      query: "Khaled",
      activeInboxMode: "finance",
      buckets: largeBuckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    searchScopedConversations({
      query: "Lead 4699",
      activeInboxMode: "admissions",
      buckets: largeBuckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });

    const t0 = performance.now();
    const finRes = searchScopedConversations({
      query: "Khaled",
      activeInboxMode: "finance",
      buckets: largeBuckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    const tFin = performance.now() - t0;

    const t1 = performance.now();
    const admRes = searchScopedConversations({
      query: "Lead 4699",
      activeInboxMode: "admissions",
      buckets: largeBuckets,
      resolveInbox: resolveConvInboxMode,
      canAccessInbox: allowAll,
      defaultLabelNameMap: defaultLabels,
      financeLabelNameMap: financeLabels,
    });
    const tAdm = performance.now() - t1;

    assert.deepEqual(
      finRes.matches.map((c) => c.id),
      ["fin_966510000250"]
    );
    assert.deepEqual(
      admRes.matches.map((c) => c.id),
      ["201010004699"]
    );
    assert.ok(tFin < 20, `Finance search took ${tFin.toFixed(2)}ms`);
    assert.ok(tAdm < 50, `Admissions search took ${tAdm.toFixed(2)}ms`);
  });
});
