import type {
  OperationStudentPanelProgress,
  OperationTrackKey,
  OperationTrackProgress,
} from "./operationInstructorSidebar";

export type PaymentVerificationStatus = "pending" | "paid" | "not_paid";

export type PaymentMethod =
  | "bank_transfer"
  | "card_mada"
  | "cash"
  | "tabby_tamara"
  | "other";

export interface PaymentActorSnapshot {
  id: string;
  name: string;
  role: string;
}

export interface PaymentVerificationRequest {
  id: string;
  studentId: string;
  studentName: string;
  campus: string;
  instrument: string;
  conversationId: string;
  conversationName: string;
  groupConversationId: string | null;
  directConversationId: string | null;
  amountSar: number;
  cycleLabel: string;
  tracks: OperationTrackKey[];
  paymentMethod: PaymentMethod;
  receiptUrl: string | null;
  receiptFileName: string;
  receiptMimeType: string;
  submittedReference: string;
  operationNote: string;
  status: PaymentVerificationStatus;
  requestedBy: PaymentActorSnapshot | null;
  requestedAt: string | null;
  reviewedBy: PaymentActorSnapshot | null;
  reviewedAt: string | null;
  financeReference: string;
  paidDate: string | null;
  financeNote: string;
}

export interface PaymentVerificationSummary {
  totalCount: number;
  pendingCount: number;
  pendingAmountSar: number;
  paidCount: number;
  paidAmountSar: number;
  notPaidCount: number;
  notPaidAmountSar: number;
}

export interface CreatePaymentVerificationInput {
  studentId: string;
  studentName: string;
  campus?: string;
  instrument?: string;
  conversationId: string;
  conversationName?: string;
  groupConversationId?: string | null;
  directConversationId?: string | null;
  amountSar: number;
  cycleLabel: string;
  tracks?: OperationTrackKey[];
  paymentMethod?: PaymentMethod;
  receiptUrl?: string | null;
  receiptFileName?: string;
  receiptMimeType?: string;
  submittedReference?: string;
  operationNote?: string;
}

export interface ReviewPaymentVerificationInput {
  status: "paid" | "not_paid";
  financeReference?: string;
  paidDate?: string;
  financeNote?: string;
}

export interface ReceiptCandidate {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  isImage: boolean;
  timestamp: number;
}

export const EMPTY_PAYMENT_SUMMARY: Readonly<PaymentVerificationSummary> = {
  totalCount: 0,
  pendingCount: 0,
  pendingAmountSar: 0,
  paidCount: 0,
  paidAmountSar: 0,
  notPaidCount: 0,
  notPaidAmountSar: 0,
};

export const PAYMENT_METHOD_OPTIONS: ReadonlyArray<{
  value: PaymentMethod;
  label: string;
}> = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card_mada", label: "Card / Mada" },
  { value: "cash", label: "Cash" },
  { value: "tabby_tamara", label: "Tabby / Tamara" },
  { value: "other", label: "Other" },
];

export function getPaymentMethodLabel(method: string | null | undefined): string {
  const found = PAYMENT_METHOD_OPTIONS.find((m) => m.value === method);
  return found ? found.label : "Bank transfer";
}

export interface PaymentStatusTokenStyle {
  label: string;
  shortLabel: string;
  bg: string;
  border: string;
  text: string;
}

const PAYMENT_STATUS_STYLES: Readonly<
  Record<PaymentVerificationStatus, PaymentStatusTokenStyle>
> = {
  pending: {
    label: "Pending Finance",
    shortLabel: "Pending",
    bg: "var(--label-amber-bg)",
    border: "var(--label-amber-border)",
    text: "var(--label-amber-text)",
  },
  paid: {
    label: "Paid",
    shortLabel: "Paid",
    bg: "var(--label-green-bg)",
    border: "var(--label-green-border)",
    text: "var(--label-green-text)",
  },
  not_paid: {
    label: "Not paid",
    shortLabel: "Not paid",
    bg: "var(--label-red-bg)",
    border: "var(--label-red-border)",
    text: "var(--label-red-text)",
  },
};

export function getPaymentStatusTokenStyle(
  status: PaymentVerificationStatus
): PaymentStatusTokenStyle {
  return PAYMENT_STATUS_STYLES[status] || PAYMENT_STATUS_STYLES.pending;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function formatPaymentDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = SHORT_MONTHS[d.getUTCMonth()];
  return `${day}-${month}-${d.getUTCFullYear()}`;
}

function normalizePaymentRole(role?: string | null): string {
  if (!role) return "";
  const r = role.toLowerCase().trim();
  if (r === "chairman" || r === "owner" || r === "manager") return "chairman";
  if (
    r === "operation" ||
    r === "operations" ||
    r === "operation team" ||
    r === "operation_team" ||
    r === "ops"
  ) {
    return "operation";
  }
  if (r === "finance" || r === "analyst") return "finance";
  return r;
}

export function canSubmitPaymentVerificationRole(role?: string | null): boolean {
  const norm = normalizePaymentRole(role);
  return norm === "operation" || norm === "chairman";
}

export function canReviewPaymentVerificationRole(role?: string | null): boolean {
  const norm = normalizePaymentRole(role);
  return norm === "finance" || norm === "chairman";
}

export function formatSarAmount(amount: number | null | undefined): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return "0 SAR";
  return `${num.toLocaleString("en-US", { maximumFractionDigits: 2 })} SAR`;
}

/** Formats Block 9 internal timeline text: `Paid · 2,200 SAR · 03-Dec-2026 · Ref #48213`. */
export function formatPaidTimelineText(req: PaymentVerificationRequest): string {
  const parts: string[] = [
    req.status === "paid" ? "Paid" : req.status === "not_paid" ? "Not paid" : "Pending Finance",
    formatSarAmount(req.amountSar),
  ];
  const dateText = formatPaymentDate(req.paidDate || req.reviewedAt || req.requestedAt);
  if (dateText) parts.push(dateText);
  const ref = (req.financeReference || req.submittedReference || "").trim();
  if (ref) {
    parts.push(ref.toLowerCase().startsWith("ref") ? ref : `Ref ${ref}`);
  }
  return parts.join(" · ");
}

/**
 * Returns true when at least one track on the student's package is approaching
 * its limit (`>= 75%` used or `<= 1` session remaining), exhausted (`>= 100%`),
 * or overdue (`unpaid > 0`) — e.g. `3/4`, `4/4`, `9/12`, `11/12`, `12/12`, `15/20`, `14/8`.
 */
export function studentNeedsPackageRecharge(
  student: OperationStudentPanelProgress | null | undefined
): boolean {
  if (!student) return false;
  const order: OperationTrackKey[] = ["in_person", "practice", "theory"];
  const tracks: OperationTrackProgress[] =
    Array.isArray(student.activeTracks) && student.activeTracks.length > 0
      ? student.activeTracks
      : order
          .map((k) => student.tracks?.[k])
          .filter((t): t is OperationTrackProgress => Boolean(t));

  const hasUnpaid =
    (student.totalUnpaidSessions ?? 0) > 0 ||
    tracks.some((t) => t.unpaid > 0 || t.status === "overdue");
  if (hasUnpaid || student.overallStatus === "overdue") return true;
  if (student.isFrozen || student.isPaused) return false;
  if (student.overallStatus === "renewal_due") return true;

  return tracks.some((t) => {
    if (!t || t.sessionTotal <= 0) return false;
    const pct = (t.sessionNumber / t.sessionTotal) * 100;
    return pct >= 75 || t.sessionTotal - t.sessionNumber <= 1;
  });
}

export interface StudentPaymentActionMeta {
  mode: "initial" | "add_another" | "resubmit";
  label: string;
  modalTitle: string;
  emphasis: "primary" | "secondary";
}

const RECENT_PAYMENT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const SESSION_AFTER_PAYMENT_GRACE_MS = 2 * 24 * 60 * 60 * 1000;

function getLatestTrackSessionMs(
  student: OperationStudentPanelProgress | null | undefined
): number {
  if (!student) return 0;
  const order: OperationTrackKey[] = ["in_person", "practice", "theory"];
  const tracks: OperationTrackProgress[] =
    Array.isArray(student.activeTracks) && student.activeTracks.length > 0
      ? student.activeTracks
      : order
          .map((k) => student.tracks?.[k])
          .filter((t): t is OperationTrackProgress => Boolean(t));

  let latest = 0;
  for (const t of tracks) {
    if (!t?.lastSessionDate) continue;
    const ms = new Date(t.lastSessionDate).getTime();
    if (Number.isFinite(ms) && ms > latest) latest = ms;
  }
  return latest;
}

function getPaymentActivityMs(req: PaymentVerificationRequest): number {
  const candidates = [req.reviewedAt, req.requestedAt, req.paidDate];
  let best = 0;
  for (const iso of candidates) {
    if (!iso) continue;
    const ms = new Date(iso).getTime();
    if (Number.isFinite(ms) && ms > best) best = ms;
  }
  return best;
}

/**
 * Determines the Package sidebar payment CTA wording and visual weight based on
 * the student's recent payment checks:
 * - No recent payment for this renewal cycle -> primary "Mark as Paid"
 * - Active pending payment or recently confirmed Paid -> secondary "Add another payment"
 * - Recently marked Not paid by Finance -> primary "Resubmit payment"
 * Automatically resets back to primary "Mark as Paid" on the next cycle.
 */
export function getStudentPaymentActionMeta(
  student: OperationStudentPanelProgress | null | undefined,
  studentPayments: ReadonlyArray<PaymentVerificationRequest>,
  nowMs: number = Date.now()
): StudentPaymentActionMeta {
  if (!Array.isArray(studentPayments) || studentPayments.length === 0) {
    return {
      mode: "initial",
      label: "Mark as Paid",
      modalTitle: "Mark as Paid",
      emphasis: "primary",
    };
  }

  if (studentPayments.some((p) => p.status === "pending")) {
    return {
      mode: "add_another",
      label: "Add another payment",
      modalTitle: "Add another payment",
      emphasis: "secondary",
    };
  }

  let latest = studentPayments[0];
  let latestMs = getPaymentActivityMs(latest);
  for (let i = 1; i < studentPayments.length; i += 1) {
    const ms = getPaymentActivityMs(studentPayments[i]);
    if (ms > latestMs) {
      latest = studentPayments[i];
      latestMs = ms;
    }
  }

  const isWithinRecentWindow =
    latestMs > 0 && nowMs - latestMs <= RECENT_PAYMENT_WINDOW_MS;
  const latestSessionMs = getLatestTrackSessionMs(student);
  const hasNewerSessionsAfterPayment =
    latestSessionMs > 0 &&
    latestMs > 0 &&
    latestSessionMs - latestMs > SESSION_AFTER_PAYMENT_GRACE_MS;

  if (!isWithinRecentWindow || hasNewerSessionsAfterPayment) {
    return {
      mode: "initial",
      label: "Mark as Paid",
      modalTitle: "Mark as Paid",
      emphasis: "primary",
    };
  }

  if (latest.status === "not_paid") {
    return {
      mode: "resubmit",
      label: "Resubmit payment",
      modalTitle: "Resubmit payment",
      emphasis: "primary",
    };
  }

  return {
    mode: "add_another",
    label: "Add another payment",
    modalTitle: "Add another payment",
    emphasis: "secondary",
  };
}

/** Builds a smart pre-filled cycle label from the student's current School App tracks. */
export function buildDefaultCycleLabel(
  student: OperationStudentPanelProgress | null | undefined
): string {
  if (!student) return "Package renewal";
  const order: OperationTrackKey[] = ["in_person", "practice", "theory"];
  const tracks: OperationTrackProgress[] =
    Array.isArray(student.activeTracks) && student.activeTracks.length > 0
      ? student.activeTracks
      : order
          .map((k) => student.tracks?.[k])
          .filter(
            (t): t is OperationTrackProgress =>
              Boolean(t && (t.sessionTotal > 0 || t.sessionNumber > 0))
          );
  if (tracks.length === 0) {
    return student.activePackageName || "Package renewal";
  }
  const labels = tracks.map((t) =>
    t.sessionTotal > 0 ? `${t.label} (${t.sessionTotal})` : t.label
  );
  const prefix =
    student.overallStatus === "overdue"
      ? "Overdue settlement"
      : student.overallStatus === "renewal_due"
      ? "Renewal"
      : student.activePackageName || "Package";
  return `${prefix} · ${labels.join(" + ")}`;
}

export interface MinimalChatAttachment {
  type?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
}

export interface MinimalChatMessage {
  id: string;
  timestamp?: number;
  isDeleted?: boolean;
  attachments?: ReadonlyArray<MinimalChatAttachment>;
}

/**
 * Extracts up to 6 most recent image or PDF attachments from the conversation's
 * messages so Operations can attach a parent's bank transfer screenshot in 1 click.
 */
export function extractRecentReceiptCandidates(
  messages: ReadonlyArray<MinimalChatMessage>,
  maxItems = 6
): ReceiptCandidate[] {
  const results: ReceiptCandidate[] = [];
  const seenUrls = new Set<string>();

  for (let i = messages.length - 1; i >= 0 && results.length < maxItems; i -= 1) {
    const msg = messages[i];
    if (!msg || msg.isDeleted || !Array.isArray(msg.attachments)) continue;
    for (let j = msg.attachments.length - 1; j >= 0 && results.length < maxItems; j -= 1) {
      const att = msg.attachments[j];
      if (!att?.url) continue;
      const url = att.url.trim();
      if (!url || seenUrls.has(url)) continue;
      const mime = (att.mimeType || "").toLowerCase();
      const isImage = att.type === "image" || mime.startsWith("image/");
      const isPdf = mime === "application/pdf" || /\.pdf(\?|$)/i.test(url);
      if (!isImage && !isPdf) continue;

      seenUrls.add(url);
      results.push({
        id: `${msg.id}_${j}`,
        url,
        fileName: att.fileName || (isPdf ? "Receipt.pdf" : "Transfer receipt"),
        mimeType: att.mimeType || (isPdf ? "application/pdf" : "image/jpeg"),
        isImage,
        timestamp: Number(msg.timestamp) || 0,
      });
    }
  }

  return results;
}

export type TimelineRenderEntry<TMsg> =
  | { kind: "message"; msg: TMsg; msgIdx: number }
  | { kind: "payment"; payment: PaymentVerificationRequest };

/**
 * Chronologically interleaves Finance-reviewed (`paid` / `not_paid`) internal CRM
 * payment markers alongside rendered chat messages without ever mutating WhatsApp
 * `messages[]` or sending anything to the customer.
 */
export function interleaveTimelinePayments<TMsg extends { timestamp?: number }>(
  messages: ReadonlyArray<TMsg>,
  payments: ReadonlyArray<PaymentVerificationRequest>
): TimelineRenderEntry<TMsg>[] {
  const reviewed = payments
    .filter((p) => p.status === "paid" || p.status === "not_paid")
    .map((p) => ({
      payment: p,
      ts: new Date(p.reviewedAt || p.paidDate || p.requestedAt || 0).getTime() || 0,
    }))
    .sort((a, b) => a.ts - b.ts);

  if (reviewed.length === 0) {
    return messages.map((msg, msgIdx) => ({ kind: "message", msg, msgIdx }));
  }

  const out: TimelineRenderEntry<TMsg>[] = [];
  let pIdx = 0;

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    const msgTs = Number(msg.timestamp) || 0;
    while (pIdx < reviewed.length && msgTs > 0 && reviewed[pIdx].ts <= msgTs) {
      out.push({ kind: "payment", payment: reviewed[pIdx].payment });
      pIdx += 1;
    }
    out.push({ kind: "message", msg, msgIdx: i });
  }

  while (pIdx < reviewed.length) {
    out.push({ kind: "payment", payment: reviewed[pIdx].payment });
    pIdx += 1;
  }

  return out;
}

export type PaymentPeriodFilter = "this_month" | "last_month" | "all";

export interface DueStudentTrackSummary {
  track: OperationTrackKey;
  label: string;
  sessionNumber: number;
  sessionTotal: number;
  remaining: number;
  unpaid: number;
  status: "overdue" | "renewal_due" | "active" | "no_sessions";
  lastSessionDate: string | null;
  lastInstructorName: string;
}

export interface DueStudentPaymentRow {
  studentId: string;
  studentName: string;
  crmDisplayName: string;
  campus: string;
  instrument: string;
  overallStatus: "overdue" | "renewal_due";
  unpaidSessions: number;
  nearestRemaining: number | null;
  activePackageName: string;
  activePackagePrice: number | null;
  activePackageEndDate: string | null;
  directConversationId: string | null;
  groupConversationId: string | null;
  tracks: DueStudentTrackSummary[];
}

export interface DueStudentsSnapshotResponse {
  configured: boolean;
  builtAt: number | null;
  overdueCount: number;
  renewalDueCount: number;
  totalUnpaidSessions: number;
  estimatedAtRiskSar: number;
  items: DueStudentPaymentRow[];
}

export interface PaymentCampusBreakdownRow {
  campus: string;
  paidCount: number;
  paidAmountSar: number;
  pendingCount: number;
  pendingAmountSar: number;
  notPaidCount: number;
  overdueStudents: number;
  renewalDueStudents: number;
}

export interface PaymentMethodBreakdownRow {
  method: PaymentMethod;
  label: string;
  count: number;
  paidCount: number;
  paidAmountSar: number;
  totalAmountSar: number;
  sharePct: number;
}

function normalizePaymentSearchText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .trim()
    .replace(/[إأآا]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ىي]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[\u064B-\u065F\u0670]/g, "");
}

function getPaymentEffectiveDate(req: PaymentVerificationRequest): Date | null {
  const iso =
    req.status === "paid"
      ? req.paidDate || req.reviewedAt || req.requestedAt
      : req.requestedAt || req.reviewedAt;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function matchesPaymentPeriod(
  req: PaymentVerificationRequest,
  period: PaymentPeriodFilter,
  now: Date = new Date()
): boolean {
  if (period === "all") return true;
  const d = getPaymentEffectiveDate(req);
  if (!d) return false;
  const targetYear =
    period === "this_month"
      ? now.getFullYear()
      : now.getMonth() === 0
      ? now.getFullYear() - 1
      : now.getFullYear();
  const targetMonth =
    period === "this_month" ? now.getMonth() : (now.getMonth() + 11) % 12;
  return d.getFullYear() === targetYear && d.getMonth() === targetMonth;
}

export function summarizePaymentVerifications(
  items: ReadonlyArray<PaymentVerificationRequest>
): PaymentVerificationSummary {
  const summary: PaymentVerificationSummary = {
    totalCount: 0,
    pendingCount: 0,
    pendingAmountSar: 0,
    paidCount: 0,
    paidAmountSar: 0,
    notPaidCount: 0,
    notPaidAmountSar: 0,
  };
  for (const item of items) {
    if (!item) continue;
    const amt = Number(item.amountSar) || 0;
    summary.totalCount += 1;
    if (item.status === "paid") {
      summary.paidCount += 1;
      summary.paidAmountSar += amt;
    } else if (item.status === "not_paid") {
      summary.notPaidCount += 1;
      summary.notPaidAmountSar += amt;
    } else {
      summary.pendingCount += 1;
      summary.pendingAmountSar += amt;
    }
  }
  return summary;
}

export function filterPaymentVerifications(
  items: ReadonlyArray<PaymentVerificationRequest>,
  {
    status = "all",
    campus = "all",
    method = "all",
    period = "all",
    q = "",
    now = new Date(),
  }: {
    status?: "all" | PaymentVerificationStatus;
    campus?: string;
    method?: "all" | PaymentMethod;
    period?: PaymentPeriodFilter;
    q?: string;
    now?: Date;
  } = {}
): PaymentVerificationRequest[] {
  const cleanCampus = campus && campus !== "all" ? campus.trim().toLowerCase() : "";
  const normQ = normalizePaymentSearchText(q);
  const tokens = normQ ? normQ.split(/\s+/).filter(Boolean) : [];

  return items.filter((item) => {
    if (status !== "all" && item.status !== status) return false;
    if (!matchesPaymentPeriod(item, period, now)) return false;
    if (cleanCampus && (item.campus || "").trim().toLowerCase() !== cleanCampus) {
      return false;
    }
    if (method !== "all" && item.paymentMethod !== method) return false;
    if (tokens.length > 0) {
      const hay = normalizePaymentSearchText(
        `${item.studentName} ${item.conversationName} ${item.campus} ${item.instrument} ${item.cycleLabel} ${item.submittedReference} ${item.financeReference} ${item.amountSar} ${item.requestedBy?.name || ""} ${item.reviewedBy?.name || ""}`
      );
      if (!tokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

export function extractPaymentCampuses(
  payments: ReadonlyArray<PaymentVerificationRequest>,
  dueStudents: ReadonlyArray<DueStudentPaymentRow> = []
): string[] {
  const set = new Set<string>();
  for (const p of payments) {
    if (p.campus?.trim()) set.add(p.campus.trim());
  }
  for (const st of dueStudents) {
    if (st.campus?.trim()) set.add(st.campus.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function filterDueStudents(
  students: ReadonlyArray<DueStudentPaymentRow>,
  {
    statusFilter = "all",
    campus = "all",
    q = "",
  }: {
    statusFilter?: "all" | "overdue" | "renewal_due";
    campus?: string;
    q?: string;
  } = {}
): DueStudentPaymentRow[] {
  const cleanCampus = campus && campus !== "all" ? campus.trim().toLowerCase() : "";
  const normQ = normalizePaymentSearchText(q);
  const tokens = normQ ? normQ.split(/\s+/).filter(Boolean) : [];

  return students.filter((st) => {
    if (statusFilter !== "all" && st.overallStatus !== statusFilter) return false;
    if (cleanCampus && (st.campus || "").trim().toLowerCase() !== cleanCampus) return false;
    if (tokens.length > 0) {
      const instructors = st.tracks.map((t) => t.lastInstructorName).join(" ");
      const hay = normalizePaymentSearchText(
        `${st.crmDisplayName} ${st.studentName} ${st.campus} ${st.instrument} ${st.activePackageName} ${instructors}`
      );
      if (!tokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

export function buildCampusPaymentBreakdown(
  payments: ReadonlyArray<PaymentVerificationRequest>,
  dueStudents: ReadonlyArray<DueStudentPaymentRow> = []
): PaymentCampusBreakdownRow[] {
  const map = new Map<string, PaymentCampusBreakdownRow>();

  const getBucket = (rawCampus: string | null | undefined): PaymentCampusBreakdownRow => {
    const key = (rawCampus || "").trim() || "Unspecified";
    const existing = map.get(key);
    if (existing) return existing;
    const created: PaymentCampusBreakdownRow = {
      campus: key,
      paidCount: 0,
      paidAmountSar: 0,
      pendingCount: 0,
      pendingAmountSar: 0,
      notPaidCount: 0,
      overdueStudents: 0,
      renewalDueStudents: 0,
    };
    map.set(key, created);
    return created;
  };

  for (const p of payments) {
    const b = getBucket(p.campus);
    const amt = Number(p.amountSar) || 0;
    if (p.status === "paid") {
      b.paidCount += 1;
      b.paidAmountSar += amt;
    } else if (p.status === "not_paid") {
      b.notPaidCount += 1;
    } else {
      b.pendingCount += 1;
      b.pendingAmountSar += amt;
    }
  }

  for (const st of dueStudents) {
    const b = getBucket(st.campus);
    if (st.overallStatus === "overdue") b.overdueStudents += 1;
    else if (st.overallStatus === "renewal_due") b.renewalDueStudents += 1;
  }

  return Array.from(map.values()).sort(
    (a, b) =>
      b.paidAmountSar - a.paidAmountSar ||
      b.pendingAmountSar - a.pendingAmountSar ||
      b.overdueStudents - a.overdueStudents ||
      a.campus.localeCompare(b.campus)
  );
}

export function buildMethodPaymentBreakdown(
  payments: ReadonlyArray<PaymentVerificationRequest>
): PaymentMethodBreakdownRow[] {
  const map = new Map<PaymentMethod, PaymentMethodBreakdownRow>();
  for (const opt of PAYMENT_METHOD_OPTIONS) {
    map.set(opt.value, {
      method: opt.value,
      label: opt.label,
      count: 0,
      paidCount: 0,
      paidAmountSar: 0,
      totalAmountSar: 0,
      sharePct: 0,
    });
  }

  let totalPaidSar = 0;
  let totalAllSar = 0;

  for (const p of payments) {
    const row = map.get(p.paymentMethod) || map.get("other");
    if (!row) continue;
    const amt = Number(p.amountSar) || 0;
    row.count += 1;
    row.totalAmountSar += amt;
    totalAllSar += amt;
    if (p.status === "paid") {
      row.paidCount += 1;
      row.paidAmountSar += amt;
      totalPaidSar += amt;
    }
  }

  const denominator = totalPaidSar > 0 ? totalPaidSar : totalAllSar;
  return Array.from(map.values())
    .filter((r) => r.count > 0)
    .map((r) => ({
      ...r,
      sharePct:
        denominator > 0
          ? Math.round(((totalPaidSar > 0 ? r.paidAmountSar : r.totalAmountSar) / denominator) * 100)
          : 0,
    }))
    .sort((a, b) => b.paidAmountSar - a.paidAmountSar || b.totalAmountSar - a.totalAmountSar);
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildPaymentsCsv(
  items: ReadonlyArray<PaymentVerificationRequest>
): string {
  const header = [
    "Student",
    "Campus",
    "Instrument",
    "Package / Cycle",
    "Method",
    "Amount (SAR)",
    "Status",
    "Reference",
    "Submitted By",
    "Submitted Date",
    "Reviewed By",
    "Paid Date",
    "Notes",
  ];
  const rows = items.map((item) => [
    item.studentName,
    item.campus,
    item.instrument,
    item.cycleLabel,
    getPaymentMethodLabel(item.paymentMethod),
    item.amountSar,
    getPaymentStatusTokenStyle(item.status).label,
    item.financeReference || item.submittedReference || "",
    item.requestedBy?.name || "",
    formatPaymentDate(item.requestedAt),
    item.reviewedBy?.name || "",
    formatPaymentDate(item.paidDate),
    item.financeNote || item.operationNote || "",
  ]);

  return [header, ...rows]
    .map((cols) => cols.map(escapeCsvCell).join(","))
    .join("\r\n");
}
