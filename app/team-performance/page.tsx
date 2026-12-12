"use client";

import React, { useState, useMemo, useCallback, useEffect, useLayoutEffect, useRef, useDeferredValue, memo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCRM, Conversation, ActivityLogEntry } from '../context/CRMContext';
import { isAutomatedTemplateMsg } from '../utils/conversationMessages';
import {
  formatRoleLabel,
  getTeamActivityGroupForRole,
  matchesTeamActivityGroup,
  normalizeTeamActivityGroup,
  TEAM_ACTIVITY_GROUP_OPTIONS,
  type TeamActivityGroup,
} from '../utils/roles';
import {
  buildAssignedLeadsAgentPool,
  buildSettingsStaffLookup,
  clampRatePct,
  collectLoggedMessageKeys,
  computeTeamFunnelSummary,
  type FunnelAuditTarget,
  type FunnelCounts,
  getAttendedTime,
  getBookedTime,
  getConvertedTime,
  getCreatedTime,
  getUpdatedTime,
  isAttendedLead,
  isBookedLead,
  isConvertedLead,
  isMessageAlreadyInActivityLog,
  isRealAssignedAgent,
  matchesAssignedLeadAgentFilter,
  parseValidTs,
} from '../utils/teamMetrics';
import {
  computeActiveCashTotal,
  type ResolvedCashPayment,
  resolveConversationCashPayments,
} from '../utils/leadCash';
import { FunnelAuditModal } from '../components/FunnelAuditModal';
import { ResponseAuditModal, type ResponseAuditTarget } from '../components/ResponseAuditModal';
import { useMobileBackLayer } from '../hooks/useMobileBackLayer';
import { ScreenTimeAuditModal } from '../components/ScreenTimeAuditModal';
import { ScreenTimeBreakdownCard } from '../components/ScreenTimeBreakdownCard';
import { MetricsErrorBanner } from '../components/MetricsErrorBanner';
import { SlideOverChatDrawer, useSlideOverChatDrawer } from '../components/SlideOverChatDrawer';
import { useTeamPerformanceMetrics } from '../hooks/useTeamPerformanceMetrics';
import {
  buildAgentMetricsLookup,
  formatOnlineDuration,
  formatPresenceWithScreen,
  formatResponseDuration,
  getPresenceStatusMeta,
  getResponseSpeedTone,
  pickHeadlineDurationMs,
  type AgentPerformanceStats,
} from '../utils/agentMetrics';
import {
  activateTeamAuditRestoreFromDraft,
  formatAuditReturnLabel,
  FunnelAuditModalSnapshot,
  getMemoryTeamSnapshot,
  getStorageTeamSnapshot,
  resolveLeadSourceRoute,
  saveTeamActivitiesSnapshot,
  TeamActivitiesSnapshot,
  type TeamActivitiesTab,
  updateTeamActivitiesDraft,
  wasTeamSidebarNavigation,
} from '../utils/teamAuditNav';
import {
  Calendar,
  MessageSquare,
  Search,
  CheckCircle2,
  Clock,
  ArrowRight,
  UserCheck,
  Banknote,
  Award,
  Users,
  X,
  List,
  GitCommit,
  Mail,
  Activity,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Timer,
  Zap,
} from 'lucide-react';

/* ── Date Helpers (Saudi / Cairo week: Sat–Fri) ── */

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const FULL_DAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const TIME_12_FORMATTER = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});
const COMPACT_TIME_12_FORMATTER = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoDateFromMs(timestamp: number): string {
  return isoDate(new Date(timestamp));
}

function parseIsoInputDate(val: string, fallback: Date): Date {
  if (!val) return getDayStart(fallback);
  const parts = val.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return getDayStart(fallback);
  const [y, m, d] = parts;
  const parsed = new Date(y, m - 1, d);
  if (isNaN(parsed.getTime())) return getDayStart(fallback);
  parsed.setHours(0, 0, 0, 0);
  return parsed;
}

function formatRangeLabel(start: Date, end: Date): string {
  const yr = start.getFullYear() !== end.getFullYear() ? `, ${start.getFullYear()}` : '';
  const endYr = `, ${end.getFullYear()}`;
  return `${SHORT_DATE_FORMATTER.format(start)}${yr} – ${SHORT_DATE_FORMATTER.format(end)}${endYr}`;
}

function formatDayLabel(d: Date): string {
  return FULL_DAY_FORMATTER.format(d);
}

function formatTime24Or12(timestamp: number): string {
  if (!timestamp || isNaN(timestamp)) return '—';
  return TIME_12_FORMATTER.format(timestamp);
}

function formatCompactRelativeTime(timestamp?: number, todayStartOverride?: number): string {
  if (!timestamp || isNaN(timestamp)) return '—';
  let todayStart = todayStartOverride;
  if (todayStart === undefined) {
    const now = new Date();
    todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }
  const yesterdayStart = todayStart - 86400000;

  if (timestamp >= todayStart) {
    return COMPACT_TIME_12_FORMATTER.format(timestamp);
  }
  if (timestamp >= yesterdayStart) {
    return 'Yesterday';
  }
  return SHORT_DATE_FORMATTER.format(timestamp);
}

function formatDayGroupHeader(dateKey: string, todayKey: string, yesterdayKey: string): string {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === yesterdayKey) return 'Yesterday';
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return FULL_DAY_FORMATTER.format(new Date(y, m - 1, d));
}

function getDayStart(from: Date): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getDayEnd(from: Date): Date {
  const d = new Date(from);
  d.setHours(23, 59, 59, 999);
  return d;
}

function getWeekStart(from: Date): Date {
  const d = new Date(from);
  const day = d.getDay();
  const diff = day === 6 ? 0 : day + 1;
  d.setDate(d.getDate() - diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getWeekEnd(start: Date): Date {
  const d = new Date(start);
  d.setDate(d.getDate() + 6);
  d.setHours(23, 59, 59, 999);
  return d;
}

/* ── Conversation Display & Attribution Helpers ── */

function getDisplayName(c: Conversation): string {
  return c.leadName || c.profileName || c.name || c.phone || c.id;
}

function getCampaignName(c: Conversation): string {
  if (typeof c.source === 'object' && c.source?.campaign) {
    return c.source.campaign;
  }
  if (typeof c.source === 'string' && c.source.trim() && c.source.trim() !== 'direct') {
    return c.source.trim();
  }
  return 'Direct';
}

function formatOutcomeLabel(outcome?: string): string {
  if (!outcome) return '';
  const map: Record<string, string> = {
    registered: 'Registered (Enrolled)',
    'paid-trial': 'Paid Trial',
    'schedule-followup': 'Attended · Follow-up',
    'joining-later': 'Joining Later',
    'no-show': 'No-Show',
    booked: 'Booked',
  };
  return map[outcome] || outcome;
}

// ── Stage Colors (Matching /pipeline, /leads, and / inbox) ──
const STAGE_COLORS: Record<string, string> = {
  New: '#007AFF',
  Contacted: '#5856D6',
  Qualified: '#30B0C7',
  'Audition Booked': '#FF9500',
  Attended: '#34C759',
  Enrolled: '#30D158',
  'Joining Later': '#F59E0B',
  Unqualified: '#8E8E93',
  Lost: '#FF3B30',
};

function getStageColor(stage?: string): string {
  if (!stage) return '#8E8E93';
  const clean = stage.trim();
  if (STAGE_COLORS[clean]) return STAGE_COLORS[clean];
  const lower = clean.toLowerCase();
  for (const [key, color] of Object.entries(STAGE_COLORS)) {
    if (key.toLowerCase() === lower) return color;
  }
  return '#8E8E93';
}

function getStageBadgeStyle(stage?: string): React.CSSProperties {
  const color = getStageColor(stage);
  return {
    backgroundColor: `${color}18`,
    color: color,
    border: `1px solid ${color}35`,
  };
}

function getChannelColor(channel?: string): string {
  if (!channel) return '#0084FF';
  const norm = channel.trim().toLowerCase();
  if (norm.includes('wa') || norm.includes('whats')) {
    return '#25D366';
  }
  if (norm.includes('ig') || norm.includes('insta')) {
    return '#E1306C';
  }
  if (norm.includes('fb') || norm.includes('mess') || norm.includes('face')) {
    return '#0084FF';
  }
  return '#0084FF';
}

/* ── Unified Activity Model ── */

export type ActivityCategory =
  | 'all'
  | 'messages'
  | 'pipeline'
  | 'auditions'
  | 'followups'
  | 'payments'
  | 'assignments';

export type EnrichedActivity = {
  id: string;
  conversationId: string;
  leadName: string;
  leadPhone: string;
  channel: string;
  branch: string;
  pipeline: string;
  type: ActivityLogEntry['type'];
  category: Exclude<ActivityCategory, 'all'>;
  actor: string;
  actorRole: string;
  summary: string;
  detail: string;
  fromValue?: string;
  toValue?: string;
  timestamp: number;
  dateKey: string;
};

export type StaffSummary = {
  name: string;
  role: string;
  active: boolean;
  email?: string;
  avatar?: string;
  periodActivitiesCount: number;
  totalLeadsAssigned: number;
  periodLeadsAssigned: number;
  waitingReplyCount: number;
  bookedInPeriod: number;
  attendedInPeriod: number;
  enrolledInPeriod: number;
  cashInPeriod: number;
  messagesInPeriod: number;
  lastActiveAt: number;
  allTimeLeads: number;
  allTimeBooked: number;
  allTimeAttended: number;
  allTimeEnrolled: number;
  allTimeCash: number;
};

export type TeamFunnelMetrics = {
  totalLeads: number;
  totalBooked: number;
  totalAttended: number;
  totalEnrolled: number;
  totalCash: number;
  activeStaffCount: number;
  bookingRate: number;
  showRate: number;
  closingRate: number;
};

function mapTypeToCategory(type: ActivityLogEntry['type']): Exclude<ActivityCategory, 'all'> {
  switch (type) {
    case 'message_sent':
      return 'messages';
    case 'stage_changed':
    case 'note_updated':
    case 'branch_changed':
      return 'pipeline';
    case 'audition_booked':
    case 'audition_outcome':
      return 'auditions';
    case 'followup_scheduled':
    case 'followup_completed':
      return 'followups';
    case 'cash_recorded':
      return 'payments';
    case 'lead_assigned':
      return 'assignments';
    default:
      return 'pipeline';
  }
}

function getNaturalActionPhrase(act: EnrichedActivity): string {
  switch (act.type) {
    case 'message_sent':
      return act.channel.includes('WA')
        ? 'sent a WhatsApp reply to'
        : act.channel.includes('IG')
        ? 'replied on Instagram to'
        : 'replied on Messenger to';
    case 'audition_booked':
      return 'booked an audition for';
    case 'audition_outcome':
      return 'marked audition outcome for';
    case 'cash_recorded':
      return 'recorded payment for';
    case 'stage_changed':
      return 'moved pipeline stage for';
    case 'followup_completed':
      return 'completed follow-up with';
    case 'followup_scheduled':
      return 'scheduled a follow-up for';
    case 'lead_assigned':
      return act.toValue && act.toValue !== act.actor
        ? `assigned lead to ${act.toValue}:`
        : 'claimed new lead:';
    case 'note_updated':
      return 'added note for';
    case 'branch_changed':
      return 'updated branch for';
    default:
      return 'updated';
  }
}

/* ── Per-Conversation WeakMap Cache (Zero Re-parse Across Polls & Staff Switches) ── */

type RawConvEvent = {
  id: string;
  type: ActivityLogEntry['type'];
  category: Exclude<ActivityCategory, 'all'>;
  rawActor: string;
  actorLower: string;
  rawRole?: string;
  summary: string;
  detail: string;
  fromValue?: string;
  toValue?: string;
  timestamp: number;
};

type ConvActorStats = {
  actorLower: string;
  sampleActor: string;
  sampleRole?: string;
  maxTimestamp: number;
  count: number;
  messages: number;
};

type ParsedConversationData = {
  leadName: string;
  leadNameLower: string;
  leadPhone: string;
  leadPhoneLower: string;
  channel: string;
  branch: string;
  branchLower: string;
  pipeline: string;
  pipelineLower: string;
  assignedAgent: string;
  assignedAgentLower: string;
  createdTs: number;
  waitingReply: boolean;
  bookedLead: boolean;
  bookedTs: number | null;
  bookActor: string;
  attendedLead: boolean;
  attTs: number | null;
  attActor: string;
  convertedLead: boolean;
  convTs: number | null;
  convActor: string;
  cashInNum: number;
  cashPayments: ResolvedCashPayment[];
  events: RawConvEvent[];
  actorStats: ConvActorStats[];
  involvedActors: Set<string>;
};

const conversationParseCache = new WeakMap<Conversation, ParsedConversationData>();

function getParsedConversationData(c: Conversation): ParsedConversationData {
  const cached = conversationParseCache.get(c);
  if (cached) return cached;

  const leadName = getDisplayName(c);
  const leadPhone = c.phone || '';
  const channel = c.isGroup ? 'WA Group' : c.metaChannel ? `${c.channel} · ${c.metaChannel}` : (c.channel || 'WA');
  const branch = c.branch || '';
  const pipeline = c.pipeline || 'New';
  const assignedAgent = (c.agent || 'Unassigned').trim();
  const assignedAgentLower = assignedAgent.toLowerCase();
  const createdTs = getCreatedTime(c);
  const cashPayments = resolveConversationCashPayments(c);
  const cashInNum = cashPayments.length > 0 ? computeActiveCashTotal(c) : Number(c.cashIn) || 0;

  const events: RawConvEvent[] = [];
  const actorStats: ConvActorStats[] = [];
  const involvedActors = new Set<string>();
  const seenTypes = new Set<string>();

  const findOrCreateStat = (actorLower: string, sampleActor: string, sampleRole?: string): ConvActorStats => {
    for (let i = 0; i < actorStats.length; i++) {
      if (actorStats[i].actorLower === actorLower) {
        if (!actorStats[i].sampleRole && sampleRole) {
          actorStats[i].sampleRole = sampleRole;
        }
        return actorStats[i];
      }
    }
    const created: ConvActorStats = {
      actorLower,
      sampleActor,
      sampleRole,
      maxTimestamp: 0,
      count: 0,
      messages: 0,
    };
    actorStats.push(created);
    return created;
  };

  const pushRawEvent = (
    id: string,
    type: ActivityLogEntry['type'],
    rawActor: string,
    rawRole: string | undefined,
    summary: string,
    detail: string,
    timestamp: number,
    fromValue?: string,
    toValue?: string
  ) => {
    if (!timestamp || isNaN(timestamp) || timestamp <= 0) return;
    const cleanActor = (rawActor || assignedAgent || 'Unassigned').trim();
    if (!cleanActor || cleanActor === 'Unassigned' || cleanActor === 'Staff') return;

    const actorLower = cleanActor.toLowerCase();
    involvedActors.add(actorLower);

    const stat = findOrCreateStat(actorLower, cleanActor, rawRole);
    if (timestamp > stat.maxTimestamp) stat.maxTimestamp = timestamp;
    stat.count += 1;
    if (type === 'message_sent') stat.messages += 1;

    events.push({
      id,
      type,
      category: mapTypeToCategory(type),
      rawActor: cleanActor,
      actorLower,
      rawRole,
      summary,
      detail,
      fromValue,
      toValue,
      timestamp,
    });
  };

  if (Array.isArray(c.activityLog) && c.activityLog.length > 0) {
    for (let i = 0; i < c.activityLog.length; i++) {
      const entry = c.activityLog[i];
      seenTypes.add(entry.type);
      const entryActor = entry.actor && entry.actor !== 'Staff' ? entry.actor : assignedAgent;
      pushRawEvent(
        `${c.id}_${entry.id}`,
        entry.type,
        entryActor,
        entry.actorRole,
        entry.summary,
        entry.detail || '',
        entry.timestamp,
        entry.fromValue,
        entry.toValue
      );
    }
  }

  const channelLabel = c.isGroup ? 'WhatsApp Group' : c.channel === 'WA' ? 'WhatsApp' : c.channel === 'IG' ? 'Instagram' : 'Messenger';
  if (Array.isArray(c.messages) && c.messages.length > 0) {
    const loggedMsgs = collectLoggedMessageKeys(c.activityLog);
    for (let i = 0; i < c.messages.length; i++) {
      const m = c.messages[i];
      if (m.isIncoming || !m.timestamp) continue;
      if (isAutomatedTemplateMsg(m)) continue;
      if (isMessageAlreadyInActivityLog(m, loggedMsgs)) continue;
      const sender = m.senderName && m.senderName !== 'Staff' ? m.senderName : assignedAgent;
      pushRawEvent(
        `${c.id}_msg_${m.id}`,
        'message_sent',
        sender,
        undefined,
        `Sent ${channelLabel} reply`,
        (m.text || '').slice(0, 160),
        m.timestamp
      );
    }
  } else if (!seenTypes.has('message_sent')) {
    if (c.lastOutgoingAt && assignedAgent !== 'Unassigned') {
      pushRawEvent(
        `${c.id}_lastout_${c.lastOutgoingAt}`,
        'message_sent',
        assignedAgent,
        undefined,
        `Sent ${channelLabel} reply`,
        c.lastMessageDirection === 'outgoing' ? (c.lastMessageText || '').slice(0, 160) : '',
        c.lastOutgoingAt
      );
    } else if (c.lastMessageDirection === 'outgoing' && c.lastMessageAt && assignedAgent !== 'Unassigned') {
      pushRawEvent(
        `${c.id}_lastdir_${c.lastMessageAt}`,
        'message_sent',
        assignedAgent,
        undefined,
        `Sent ${channelLabel} reply`,
        (c.lastMessageText || '').slice(0, 160),
        c.lastMessageAt
      );
    }
  }

  if (!seenTypes.has('lead_assigned') && assignedAgent !== 'Unassigned') {
    pushRawEvent(
      `${c.id}_assigned`,
      'lead_assigned',
      assignedAgent,
      undefined,
      'Claimed lead',
      `Campaign: ${getCampaignName(c)}`,
      createdTs,
      'Unassigned',
      assignedAgent
    );
  }

  if (
    !seenTypes.has('stage_changed') &&
    assignedAgent !== 'Unassigned' &&
    ['Contacted', 'Qualified', 'Joining Later', 'Unqualified', 'Lost'].includes(c.pipeline)
  ) {
    pushRawEvent(
      `${c.id}_stage_${c.pipeline}`,
      'stage_changed',
      assignedAgent,
      undefined,
      `Moved stage to ${c.pipeline}`,
      `New → ${c.pipeline}`,
      getUpdatedTime(c),
      'New',
      c.pipeline
    );
  }

  const bookedLead = isBookedLead(c);
  const bookedTs = bookedLead ? getBookedTime(c) : null;
  const bookActor = (c.bookedBy || assignedAgent).trim();
  if (!seenTypes.has('audition_booked') && bookedLead && bookedTs) {
    pushRawEvent(
      `${c.id}_booked`,
      'audition_booked',
      bookActor,
      undefined,
      c.auditionDate ? `Booked audition for ${c.auditionDate}` : 'Booked Audition',
      c.branch ? `Branch: ${c.branch}` : 'Audition Booked',
      bookedTs,
      'Contacted',
      'Audition Booked'
    );
  }

  const attendedLead = isAttendedLead(c);
  const attTs = attendedLead ? getAttendedTime(c) : null;
  const attActor = (c.attendedBy || assignedAgent).trim();
  if (!seenTypes.has('audition_outcome') && attendedLead && attTs) {
    const outLabel = c.auditionOutcome
      ? `Marked outcome: ${formatOutcomeLabel(c.auditionOutcome)}`
      : 'Marked audition attended';
    pushRawEvent(
      `${c.id}_attended`,
      'audition_outcome',
      attActor,
      undefined,
      outLabel,
      c.branch ? `Branch: ${c.branch}` : '',
      attTs,
      'Audition Booked',
      c.auditionOutcome ? formatOutcomeLabel(c.auditionOutcome) : 'Attended'
    );
  }

  if (c.followUpCompleted && !seenTypes.has('followup_completed')) {
    const compTs = c.followUpCompletedAt ? parseValidTs(c.followUpCompletedAt) : getUpdatedTime(c);
    pushRawEvent(
      `${c.id}_fu_done`,
      'followup_completed',
      assignedAgent,
      undefined,
      'Completed follow-up task',
      c.followUpNote || '',
      compTs,
      'Pending',
      'Completed'
    );
  } else if (
    !c.followUpCompleted &&
    !seenTypes.has('followup_scheduled') &&
    (c.followUpDate || c.followUpNote) &&
    c.pipeline !== 'Audition Booked'
  ) {
    pushRawEvent(
      `${c.id}_fu_sched`,
      'followup_scheduled',
      assignedAgent,
      undefined,
      c.followUpDate ? `Scheduled follow-up for ${c.followUpDate}` : 'Added follow-up task',
      c.followUpNote || '',
      getUpdatedTime(c),
      '',
      c.followUpDate || ''
    );
  }

  const convertedLead = isConvertedLead(c);
  const convTs = convertedLead ? getConvertedTime(c) : null;
  const convActor = (c.enrolledBy || assignedAgent).trim();
  if (!seenTypes.has('cash_recorded')) {
    if (cashPayments.length > 0) {
      for (let i = 0; i < cashPayments.length; i++) {
        const payment = cashPayments[i];
        const paymentTs = payment.timestamp || convTs;
        if (!paymentTs || !payment.actor) continue;
        pushRawEvent(
          `${c.id}_cash_${payment.id}`,
          'cash_recorded',
          payment.actor,
          undefined,
          `Recorded payment: ${payment.amount.toLocaleString()} SAR`,
          payment.note || (c.branch ? `Branch: ${c.branch}` : 'Payment logged'),
          paymentTs,
          'Attended',
          `${payment.amount.toLocaleString()} SAR`
        );
      }
    } else if (convertedLead && convTs) {
      pushRawEvent(
        `${c.id}_enrolled`,
        'cash_recorded',
        convActor,
        undefined,
        'Enrolled student',
        c.branch ? `Branch: ${c.branch}` : 'Enrolled',
        convTs,
        'Attended',
        'Enrolled'
      );
    }
  }

  if (!seenTypes.has('note_updated') && c.notes && c.notes.trim() && assignedAgent !== 'Unassigned') {
    pushRawEvent(
      `${c.id}_note`,
      'note_updated',
      assignedAgent,
      undefined,
      'Updated lead notes',
      c.notes.trim().slice(0, 160),
      getUpdatedTime(c)
    );
  }

  const parsed: ParsedConversationData = {
    leadName,
    leadNameLower: leadName.toLowerCase(),
    leadPhone,
    leadPhoneLower: leadPhone.toLowerCase(),
    channel,
    branch,
    branchLower: branch.toLowerCase(),
    pipeline,
    pipelineLower: pipeline.toLowerCase(),
    assignedAgent,
    assignedAgentLower,
    createdTs,
    waitingReply: Boolean((c.unreadCount && c.unreadCount > 0) || c.pipeline === 'New'),
    bookedLead,
    bookedTs,
    bookActor,
    attendedLead,
    attTs,
    attActor,
    convertedLead,
    convTs,
    convActor,
    cashInNum,
    cashPayments,
    events,
    actorStats,
    involvedActors,
  };

  conversationParseCache.set(c, parsed);
  return parsed;
}

const ALL_AGENTS_ID = '__all__';
const TIMELINE_BATCH_SIZE = 50;
const LEADS_BATCH_SIZE = 50;

const TimelineSkeleton = memo(function TimelineSkeleton() {
  return (
    <div className="w-full space-y-6" aria-busy="true" aria-label="Loading timeline activities">
      <div className="flex items-center gap-3">
        <div className="h-5 w-20 rounded-md animate-pulse" style={{ background: 'var(--bg-pill)' }} />
        <div className="h-[1px] flex-1" style={{ background: 'var(--border-main)' }} />
      </div>
      <div className="space-y-4 pl-1 sm:pl-2">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div key={idx} className="relative pl-8 sm:pl-10">
            <div
              className="absolute left-0 top-0.5 w-[26px] sm:w-[28px] h-[26px] sm:h-[28px] rounded-full animate-pulse"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
            />
            <div
              className="p-3.5 rounded-xl space-y-2.5 animate-pulse"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-1">
                  <div className="h-3.5 w-36 rounded" style={{ background: 'var(--bg-pill)' }} />
                  <div className="h-3.5 w-24 rounded" style={{ background: 'var(--bg-pill)' }} />
                </div>
                <div className="h-5 w-16 rounded" style={{ background: 'var(--bg-pill)' }} />
              </div>
              <div className="h-8 w-3/4 rounded-lg" style={{ background: 'var(--bg-pill)' }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

const TimelineEventCard = memo(function TimelineEventCard({
  act,
  showActor = false,
  onOpenChat,
  onOpenSource,
  onSelectAgent,
}: {
  act: EnrichedActivity;
  showActor?: boolean;
  onOpenChat: (conversationId: string) => void;
  onOpenSource?: (act: EnrichedActivity) => void;
  onSelectAgent?: (name: string) => void;
}) {
  const actionPhrase = getNaturalActionPhrase(act);
  const phraseText = showActor
    ? actionPhrase
    : actionPhrase.charAt(0).toUpperCase() + actionPhrase.slice(1);
  const isMessage = act.type === 'message_sent';
  const isAudition = act.type === 'audition_booked' || act.type === 'audition_outcome';
  const isPayment = act.type === 'cash_recorded';
  const isStage = act.type === 'stage_changed';
  const isFollowup = act.type === 'followup_scheduled' || act.type === 'followup_completed';
  const isAssignment = act.type === 'lead_assigned';

  let NodeIcon = Clock;
  if (isPayment) NodeIcon = Banknote;
  else if (isAudition) NodeIcon = act.type === 'audition_outcome' ? Award : Calendar;
  else if (isMessage) NodeIcon = MessageSquare;
  else if (isStage) NodeIcon = ArrowRight;
  else if (isAssignment) NodeIcon = UserCheck;
  else if (isFollowup) NodeIcon = act.type === 'followup_completed' ? CheckCircle2 : Clock;

  return (
    <div
      className="relative pl-8 sm:pl-10 group"
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 88px' }}
    >
      {/* Vertical connecting spine */}
      <div
        className="absolute left-[13px] sm:left-[15px] top-7 bottom-[-16px] w-[1.5px] group-last:hidden"
        style={{ background: 'var(--border-main)' }}
      />

      {/* Node icon pill on the spine */}
      <div
        className="absolute left-0 top-0.5 w-[26px] sm:w-[28px] h-[26px] sm:h-[28px] rounded-full flex items-center justify-center shrink-0 z-10 transition-colors"
        style={{
          background: 'var(--bg-card)',
          color: 'var(--text-secondary)',
          border: '1px solid var(--border-main)',
        }}
      >
        <NodeIcon className="w-3.5 h-3.5" />
      </div>

      {/* Event Main Block */}
      <div
        className="p-3.5 rounded-xl transition-all"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-main)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        {/* Top Bar: Actor (Team mode) + Natural Action + Lead + Timestamp + Chat Hover Button */}
        <div className="flex items-start sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            {showActor && (
              <button
                type="button"
                onClick={() => onSelectAgent?.(act.actor)}
                className="text-[11px] font-bold px-2 py-0.5 rounded-md hover:underline cursor-pointer shrink-0"
                style={{
                  background: 'var(--bg-pill)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-input)',
                }}
                title={`Filter by ${act.actor}`}
              >
                {act.actor}
              </button>
            )}
            <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {phraseText}
            </span>
            <button
              type="button"
              onClick={() => (onOpenSource ? onOpenSource(act) : onOpenChat(act.conversationId))}
              className="font-bold text-[12px] hover:text-[#0066FF] hover:underline cursor-pointer truncate max-w-[220px]"
              style={{ color: 'var(--text-primary)' }}
              title={
                act.type === 'audition_booked' || act.type === 'audition_outcome'
                  ? 'Open audition slot in Auditions'
                  : 'Open lead in Pipeline'
              }
            >
              {act.leadName}
            </button>
            <span
              className="text-[9px] font-bold px-1.5 py-0.2 rounded"
              style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
            >
              {act.channel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
              {formatTime24Or12(act.timestamp)}
            </span>
            <button
              type="button"
              onClick={() => onOpenChat(act.conversationId)}
              className="h-6 px-2.5 rounded-[5px] text-[10px] font-semibold flex items-center gap-1 transition-opacity opacity-75 group-hover:opacity-100 cursor-pointer"
              style={{
                background: 'var(--bg-pill)',
                border: '1px solid var(--border-input)',
                color: 'var(--text-primary)',
              }}
            >
              <MessageSquare className="w-3 h-3" />
              Chat
            </button>
          </div>
        </div>

        {/* Substance / Detail Box (Indented & Elegant) */}
        {isMessage && act.detail && (
          <div
            className="mt-2.5 p-2.5 rounded-lg text-[11px] leading-relaxed max-w-3xl"
            style={{
              background: 'var(--bg-pill)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-input)',
            }}
          >
            <span className="italic select-none opacity-60 mr-1">“</span>
            <span>{act.detail}</span>
            <span className="italic select-none opacity-60 ml-1">”</span>
          </div>
        )}

        {isAudition && (
          <div className="mt-2.5 flex items-center gap-2 flex-wrap text-[11px]">
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold"
              style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)', border: '1px solid var(--border-input)' }}
            >
              <Calendar className="w-3 h-3 text-[var(--text-muted)]" />
              <span>{act.summary}</span>
            </div>
            {act.branch && (
              <div
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md"
                style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
              >
                <span>{act.branch}</span>
              </div>
            )}
            <span
              className="text-[10px] font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1"
              style={getStageBadgeStyle(act.pipeline)}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: getStageColor(act.pipeline) }}
              />
              {act.pipeline}
            </span>
          </div>
        )}

        {isPayment && (
          <div className="mt-2.5 flex items-center gap-2.5 flex-wrap text-[11px]">
            <div
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-bold"
              style={{
                background: 'var(--bg-pill)',
                border: '1px solid var(--border-input)',
                color: 'var(--text-primary)',
              }}
            >
              <Banknote className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>{act.summary}</span>
            </div>
            {act.branch && (
              <span style={{ color: 'var(--text-secondary)' }}>· {act.branch}</span>
            )}
            {act.detail && act.detail !== act.summary && (
              <span style={{ color: 'var(--text-muted)' }}>({act.detail})</span>
            )}
          </div>
        )}

        {isStage && (
          <div className="mt-2 flex items-center gap-1.5 text-[11px]">
            <span
              className="px-2 py-0.5 rounded-md font-semibold"
              style={getStageBadgeStyle(act.fromValue || 'New')}
            >
              {act.fromValue || 'New'}
            </span>
            <ArrowRight className="w-3 h-3" style={{ color: 'var(--text-muted)' }} />
            <span
              className="px-2.5 py-0.5 rounded-md font-semibold"
              style={getStageBadgeStyle(act.toValue || act.pipeline)}
            >
              {act.toValue || act.pipeline}
            </span>
          </div>
        )}

        {isFollowup && (
          <div className="mt-2 flex items-center gap-2 text-[11px]">
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium"
              style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
            >
              {act.type === 'followup_completed' ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
              ) : (
                <Clock className="w-3 h-3 text-amber-500 shrink-0" />
              )}
              <span>{act.summary}</span>
            </div>
            {act.detail && (
              <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                {act.detail}
              </span>
            )}
          </div>
        )}

        {!isMessage && !isAudition && !isPayment && !isStage && !isFollowup && act.detail && (
          <div className="mt-2 text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
            {act.detail}
          </div>
        )}
      </div>
    </div>
  );
});

const CompactEventRow = memo(function CompactEventRow({
  act,
  showActor = false,
  onOpenChat,
  onOpenSource,
  onSelectAgent,
}: {
  act: EnrichedActivity;
  showActor?: boolean;
  onOpenChat: (conversationId: string) => void;
  onOpenSource?: (act: EnrichedActivity) => void;
  onSelectAgent?: (name: string) => void;
}) {
  const actionPhrase = getNaturalActionPhrase(act);
  const phraseText = showActor
    ? actionPhrase
    : actionPhrase.charAt(0).toUpperCase() + actionPhrase.slice(1);

  return (
    <div
      className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-black/5 dark:hover:bg-white/5 transition-colors group"
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 42px' }}
    >
      {/* Time + Actor (Team mode) + Action Phrase + Lead Name */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span
          className="text-[11px] font-mono shrink-0 w-[58px]"
          style={{ color: 'var(--text-muted)' }}
        >
          {formatTime24Or12(act.timestamp)}
        </span>

        <div className="min-w-0 flex items-center gap-1.5 flex-wrap flex-1 text-[12px]">
          {showActor && (
            <button
              type="button"
              onClick={() => onSelectAgent?.(act.actor)}
              className="text-[10px] font-bold px-1.5 py-0.5 rounded hover:underline cursor-pointer shrink-0"
              style={{
                background: 'var(--bg-pill)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-input)',
              }}
              title={`Filter by ${act.actor}`}
            >
              {act.actor}
            </button>
          )}
          <span style={{ color: 'var(--text-secondary)' }}>
            {phraseText}
          </span>
          <button
            type="button"
            onClick={() => (onOpenSource ? onOpenSource(act) : onOpenChat(act.conversationId))}
            className="font-bold hover:text-[#0066FF] hover:underline cursor-pointer truncate max-w-[180px]"
            style={{ color: 'var(--text-primary)' }}
            title={
              act.type === 'audition_booked' || act.type === 'audition_outcome'
                ? 'Open audition slot in Auditions'
                : 'Open lead in Pipeline'
            }
          >
            {act.leadName}
          </button>
          <span
            className="text-[9px] font-bold px-1.5 py-0.2 rounded shrink-0"
            style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
          >
            {act.channel}
          </span>

          {/* Short substance tag */}
          {act.type === 'cash_recorded' && (
            <span className="font-bold shrink-0" style={{ color: 'var(--text-primary)' }}>
              · {act.summary}
            </span>
          )}
          {act.type === 'message_sent' && act.detail && (
            <span className="text-[11px] truncate max-w-xs" style={{ color: 'var(--text-muted)' }}>
              — “{act.detail}”
            </span>
          )}
          {act.type === 'audition_booked' && (
            <span className="text-[11px] font-medium shrink-0" style={{ color: 'var(--text-secondary)' }}>
              · {act.summary}
            </span>
          )}
          {act.type === 'stage_changed' && (
            <span className="inline-flex items-center gap-1 text-[10px] shrink-0">
              <span
                className="px-1.5 py-0.2 rounded font-semibold"
                style={getStageBadgeStyle(act.fromValue || 'New')}
              >
                {act.fromValue || 'New'}
              </span>
              <ArrowRight className="w-2.5 h-2.5" style={{ color: 'var(--text-muted)' }} />
              <span
                className="px-1.5 py-0.2 rounded font-semibold"
                style={getStageBadgeStyle(act.toValue || act.pipeline)}
              >
                {act.toValue || act.pipeline}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Quick chat button */}
      <button
        type="button"
        onClick={() => onOpenChat(act.conversationId)}
        className="h-6 px-2 rounded text-[10px] font-semibold flex items-center gap-1 transition-opacity opacity-100 sm:opacity-0 sm:group-hover:opacity-100 touch-visible focus:opacity-100 cursor-pointer shrink-0"
        style={{
          background: 'var(--bg-pill)',
          border: '1px solid var(--border-input)',
          color: 'var(--text-primary)',
        }}
      >
        <MessageSquare className="w-2.5 h-2.5" />
        Chat
      </button>
    </div>
  );
});

const StaffSidebarRow = memo(function StaffSidebarRow({
  st,
  perfStats,
  isSelected,
  isAllTime,
  isPresenceOnlyGroup = false,
  periodDescription,
  todayStartMs,
  onSelect,
}: {
  st: StaffSummary;
  perfStats?: AgentPerformanceStats;
  isSelected: boolean;
  isAllTime: boolean;
  isPresenceOnlyGroup?: boolean;
  periodDescription: string;
  todayStartMs: number;
  onSelect: (name: string) => void;
}) {
  const effectiveLastTs = isPresenceOnlyGroup
    ? perfStats?.lastSeenAt || 0
    : Math.max(st.lastActiveAt, perfStats?.lastSeenAt || 0);
  const lastTimeStr = formatCompactRelativeTime(effectiveLastTs, todayStartMs);
  const statusMeta = getPresenceStatusMeta(perfStats?.status);
  const leadCount = isAllTime ? st.totalLeadsAssigned : st.periodLeadsAssigned;
  const activeTimeLabel = perfStats ? formatOnlineDuration(perfStats.activeMs) : '0m';

  return (
    <button
      type="button"
      onClick={() => onSelect(st.name)}
      className={`w-full text-left flex items-center justify-between px-3 py-2.5 cursor-pointer transition-colors ${
        st.active ? '' : 'opacity-70'
      }`}
      style={{
        borderBottom: '1px solid var(--border-main)',
        background: isSelected ? 'var(--bg-selected)' : undefined,
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0 pr-2 flex-1">
        <div className="relative shrink-0">
          <img
            src={st.avatar || '/logo.png'}
            alt={st.name}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/logo.png';
            }}
            className="w-9 h-9 rounded-xl object-cover shadow-xs"
            style={{ border: '1px solid var(--border-input)' }}
          />
          {st.active && perfStats && perfStats.status !== 'offline' && (
            <span
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full"
              style={{
                background: statusMeta.dotVar,
                border: '2px solid var(--bg-panel)',
              }}
              title={formatPresenceWithScreen(perfStats.status, perfStats.currentScreenLabel)}
              aria-label={formatPresenceWithScreen(perfStats.status, perfStats.currentScreenLabel)}
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <span
            className="block text-[12px] font-semibold leading-tight truncate"
            style={{ color: 'var(--text-primary)' }}
          >
            {st.name}
          </span>
          <span
            className="block text-[10px] truncate mt-0.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            {!st.active
              ? `Deactivated · ${formatRoleLabel(st.role)}`
              : isPresenceOnlyGroup
                ? `${formatRoleLabel(st.role)} · ${formatPresenceWithScreen(perfStats?.status, perfStats?.currentScreenLabel)}`
                : `${formatRoleLabel(st.role)} · ${leadCount} leads`}
          </span>
        </div>
      </div>

      <div className="flex flex-col items-end justify-between shrink-0 self-stretch gap-1">
        <span
          className="text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded tabular-nums"
          style={{
            background: isSelected ? 'var(--bg-card)' : 'var(--bg-pill)',
            color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
          title={
            isPresenceOnlyGroup
              ? `${activeTimeLabel} active CRM time in ${periodDescription}`
              : `${st.periodActivitiesCount} events in ${periodDescription}`
          }
        >
          {isPresenceOnlyGroup ? activeTimeLabel : `${st.periodActivitiesCount} act`}
        </span>
        {effectiveLastTs > 0 && (
          <span
            className="text-[9px] font-medium mt-auto"
            style={{ color: 'var(--text-muted)' }}
          >
            {lastTimeStr}
          </span>
        )}
      </div>
    </button>
  );
});

const AllAgentsSidebarRow = memo(function AllAgentsSidebarRow({
  label = 'All Agents',
  staffCount,
  activeStaffCount,
  onlineCount,
  totalActivitiesCount,
  activeOnlineLabel,
  isPresenceOnlyGroup = false,
  lastActiveAt,
  isSelected,
  periodDescription,
  todayStartMs,
  onSelect,
}: {
  label?: string;
  staffCount: number;
  activeStaffCount: number;
  onlineCount?: number;
  totalActivitiesCount: number;
  activeOnlineLabel?: string;
  isPresenceOnlyGroup?: boolean;
  lastActiveAt: number;
  isSelected: boolean;
  periodDescription: string;
  todayStartMs: number;
  onSelect: (name: string) => void;
}) {
  const lastTimeStr = formatCompactRelativeTime(lastActiveAt, todayStartMs);

  return (
    <button
      type="button"
      onClick={() => onSelect(ALL_AGENTS_ID)}
      className="w-full text-left flex items-center justify-between px-3 py-2.5 cursor-pointer transition-colors"
      style={{
        borderBottom: '1px solid var(--border-main)',
        background: isSelected ? 'var(--bg-selected)' : undefined,
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0 pr-2 flex-1">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs"
          style={{
            background: 'var(--bg-pill)',
            border: '1px solid var(--border-input)',
            color: 'var(--text-primary)',
          }}
        >
          <Users className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <span
            className="block text-[12px] font-bold leading-tight truncate"
            style={{ color: 'var(--text-primary)' }}
          >
            {label}
          </span>
          <span
            className="block text-[10px] truncate mt-0.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            {staffCount} staff · {onlineCount !== undefined && onlineCount > 0 ? `${onlineCount} online` : isPresenceOnlyGroup ? '0 online' : `${activeStaffCount} active`}
          </span>
        </div>
      </div>

      <div className="flex flex-col items-end justify-between shrink-0 self-stretch gap-1">
        <span
          className="text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded tabular-nums"
          style={{
            background: isSelected ? 'var(--bg-card)' : 'var(--bg-pill)',
            color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
          title={
            isPresenceOnlyGroup
              ? `${activeOnlineLabel || '0m'} active CRM time in ${periodDescription}`
              : `${totalActivitiesCount} team events in ${periodDescription}`
          }
        >
          {isPresenceOnlyGroup ? activeOnlineLabel || '0m' : `${totalActivitiesCount} act`}
        </span>
        {lastActiveAt > 0 && (
          <span
            className="text-[9px] font-medium mt-auto"
            style={{ color: 'var(--text-muted)' }}
          >
            {lastTimeStr}
          </span>
        )}
      </div>
    </button>
  );
});

type TimelineEventRef = {
  conversationId: string;
  parsed: ParsedConversationData;
  ev: RawConvEvent;
  actor: string;
  actorRole: string;
};

type TeamAggregateSummary = {
  totalActivitiesCount: number;
  totalLeadsAssigned: number;
  periodLeadsAssigned: number;
  waitingReplyCount: number;
  booked: number;
  attended: number;
  enrolled: number;
  cash: number;
  lastActiveAt: number;
  activeStaffCount: number;
};

function TeamActivitiesPageInner() {
  const { admissionsConversations: conversations, assignableAgents, teamMembers, loading, openChat } = useCRM();
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlAgent = searchParams.get('agent') || searchParams.get('officer');
  const urlRestore = searchParams.get('restore') === '1';

  const cleanUrlAgent = (urlAgent || '').trim();
  const initialMemorySnap = getMemoryTeamSnapshot(cleanUrlAgent, urlRestore);

  // Date filter state
  const [filterMode, setFilterMode] = useState<'all' | 'day' | 'week' | 'range'>(
    () => initialMemorySnap?.filterMode ?? 'all'
  );
  const [currentDate, setCurrentDate] = useState<Date>(() =>
    initialMemorySnap?.currentDateIso
      ? parseIsoInputDate(initialMemorySnap.currentDateIso, getDayStart(new Date()))
      : getDayStart(new Date())
  );
  const [customStartDate, setCustomStartDate] = useState<string>(
    () => initialMemorySnap?.customStartDate ?? isoDate(getWeekStart(new Date()))
  );
  const [customEndDate, setCustomEndDate] = useState<string>(
    () => initialMemorySnap?.customEndDate ?? isoDate(getDayStart(new Date()))
  );

  // Selected agent in the right sidebar (derived from URL param unless user explicitly clicked another staff member)
  const [userPickedAgent, setUserPickedAgent] = useState<{ agent: string; urlAtPick: string } | null>(
    () => initialMemorySnap?.userPickedAgent ?? null
  );
  const selectedAgent =
    userPickedAgent && userPickedAgent.urlAtPick === cleanUrlAgent
      ? userPickedAgent.agent
      : cleanUrlAgent;

  // Main view mode: 'timeline' | 'funnel' | 'leads' | 'response'
  const [mainTab, setMainTab] = useState<TeamActivitiesTab>(
    () => initialMemorySnap?.mainTab ?? 'timeline'
  );
  const [auditTarget, setAuditTarget] = useState<FunnelAuditTarget | null>(
    () => initialMemorySnap?.auditTarget ?? null
  );
  const [responseAuditTarget, setResponseAuditTarget] = useState<ResponseAuditTarget | null>(null);
  const [screenAuditTarget, setScreenAuditTarget] = useState<{ agentName?: string } | null>(null);
  const [restoredAuditModal, setRestoredAuditModal] = useState<FunnelAuditModalSnapshot | null>(
    () => initialMemorySnap?.auditModal ?? null
  );
  const [pendingScrollTop, setPendingScrollTop] = useState<number>(
    () => initialMemorySnap?.scrollTop ?? 0
  );

  // Activity presentation mode: 'timeline' (rich storytelling cards) vs 'compact' (borderless dense scanner)
  const [feedViewStyle, setFeedViewStyle] = useState<'timeline' | 'compact'>(
    () => initialMemorySnap?.feedViewStyle ?? 'timeline'
  );

  // Activity category filter
  const [categoryFilter] = useState<ActivityCategory>('all');

  // Search queries & active role group (defaults to Admissions: Chairman + Admissions staff)
  const [activitySearch, setActivitySearch] = useState<string>(
    () => initialMemorySnap?.activitySearch ?? ''
  );
  const [agentSearch, setAgentSearch] = useState<string>(
    () => initialMemorySnap?.agentSearch ?? ''
  );
  const [userPickedGroup, setUserPickedGroup] = useState<{
    group: TeamActivityGroup;
    urlAtPick: string;
  } | null>(() => {
    if (initialMemorySnap?.activeRoleGroup) {
      return {
        group: normalizeTeamActivityGroup(initialMemorySnap.activeRoleGroup),
        urlAtPick: cleanUrlAgent,
      };
    }
    if (initialMemorySnap?.agentRoleFilter && initialMemorySnap.agentRoleFilter !== 'all') {
      return {
        group: normalizeTeamActivityGroup(initialMemorySnap.agentRoleFilter),
        urlAtPick: cleanUrlAgent,
      };
    }
    return null;
  });
  const [leadsAgentFilter, setLeadsAgentFilter] = useState<string>(
    () => initialMemorySnap?.leadsAgentFilter ?? 'all'
  );

  const deferredActivitySearch = useDeferredValue(activitySearch);
  const deferredAgentSearch = useDeferredValue(agentSearch);

  // Incremental windowing counts + scroll refs
  const [visibleTimelineCount, setVisibleTimelineCount] = useState<number>(
    () => initialMemorySnap?.visibleTimelineCount ?? TIMELINE_BATCH_SIZE
  );
  const [visibleLeadsCount, setVisibleLeadsCount] = useState<number>(
    () => initialMemorySnap?.visibleLeadsCount ?? LEADS_BATCH_SIZE
  );
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const timelineSentinelRef = useRef<HTMLDivElement>(null);
  const leadsSentinelRef = useRef<HTMLDivElement>(null);
  const funnelModalDraftRef = useRef<FunnelAuditModalSnapshot | null>(
    initialMemorySnap?.auditModal ?? null
  );
  const didRestorePageScrollRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(false);
  const hadMemoryInitRef = useRef<boolean>(Boolean(initialMemorySnap));

  // Mobile drawer state for right sidebar
  const [mobileAgentsOpen, setMobileAgentsOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!mobileAgentsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileAgentsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileAgentsOpen]);

  useMobileBackLayer({
    id: 'team-mobile-agents-drawer',
    active: mobileAgentsOpen,
    onBack: () => setMobileAgentsOpen(false),
    scope: 'mobile',
  });

  // In-screen slide-over chat drawer for Assigned Leads (matches Pipeline design)
  const {
    chatId: leadsDrawerChatId,
    showDetails: leadsShowChatDetails,
    setShowDetails: setLeadsShowChatDetails,
    isClosing: isLeadsDrawerClosing,
    panelRef: leadsDrawerPanelRef,
    open: openLeadsDrawer,
    close: closeLeadsDrawer,
    resetImmediate: resetLeadsDrawer,
    restore: restoreLeadsDrawer,
    handleAnimationEnd: handleLeadsDrawerAnimationEnd,
  } = useSlideOverChatDrawer({
    initialChatId: initialMemorySnap?.leadsDrawerChatId ?? null,
    initialShowDetails: initialMemorySnap?.leadsShowChatDetails ?? false,
  });

  // Date boundaries
  const todayStart = useMemo(() => getDayStart(new Date()), []);
  const todayStartMs = useMemo(() => todayStart.getTime(), [todayStart]);
  const yesterdayStart = useMemo(() => addDays(todayStart, -1), [todayStart]);
  const thisWeekStart = useMemo(() => getWeekStart(todayStart), [todayStart]);
  const lastWeekStart = useMemo(() => addDays(thisWeekStart, -7), [thisWeekStart]);

  const todayKey = useMemo(() => isoDate(todayStart), [todayStart]);
  const yesterdayKey = useMemo(() => isoDate(yesterdayStart), [yesterdayStart]);

  const dayStart = useMemo(() => getDayStart(currentDate), [currentDate]);
  const dayEnd = useMemo(() => getDayEnd(currentDate), [currentDate]);
  const weekStart = useMemo(() => getWeekStart(currentDate), [currentDate]);
  const weekEnd = useMemo(() => getWeekEnd(weekStart), [weekStart]);

  const { rangeStart, rangeEnd } = useMemo(() => {
    const a = parseIsoInputDate(customStartDate, todayStart);
    const b = parseIsoInputDate(customEndDate, todayStart);
    const start = a.getTime() <= b.getTime() ? a : b;
    const end = a.getTime() <= b.getTime() ? b : a;
    return { rangeStart: getDayStart(start), rangeEnd: getDayEnd(end) };
  }, [customStartDate, customEndDate, todayStart]);

  const periodStartMs = useMemo(() => {
    if (filterMode === 'day') return dayStart.getTime();
    if (filterMode === 'week') return weekStart.getTime();
    if (filterMode === 'range') return rangeStart.getTime();
    return 0;
  }, [filterMode, dayStart, weekStart, rangeStart]);

  const periodEndMs = useMemo(() => {
    if (filterMode === 'day') return dayEnd.getTime();
    if (filterMode === 'week') return weekEnd.getTime();
    if (filterMode === 'range') return rangeEnd.getTime();
    return 0;
  }, [filterMode, dayEnd, weekEnd, rangeEnd]);

  const isToday = filterMode === 'day' && dayStart.getTime() === todayStart.getTime();
  const isYesterday = filterMode === 'day' && dayStart.getTime() === yesterdayStart.getTime();
  const isThisWeek = filterMode === 'week' && weekStart.getTime() === thisWeekStart.getTime();
  const isLastWeek = filterMode === 'week' && weekStart.getTime() === lastWeekStart.getTime();

  const resetPagedWindows = () => {
    setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
    setVisibleLeadsCount(LEADS_BATCH_SIZE);
  };

  const goAllTime = () => {
    setFilterMode('all');
    resetPagedWindows();
  };

  const goToday = () => {
    setCurrentDate(todayStart);
    setFilterMode('day');
    resetPagedWindows();
  };

  const goYesterday = () => {
    setCurrentDate(yesterdayStart);
    setFilterMode('day');
    resetPagedWindows();
  };

  const goThisWeek = () => {
    setCurrentDate(thisWeekStart);
    setFilterMode('week');
    resetPagedWindows();
  };

  const goLastWeek = () => {
    setCurrentDate(lastWeekStart);
    setFilterMode('week');
    resetPagedWindows();
  };

  const goCustomRange = () => {
    setFilterMode('range');
    resetPagedWindows();
  };

  const stepPeriod = (dir: -1 | 1) => {
    if (filterMode === 'day') {
      setCurrentDate((prev) => addDays(prev, dir));
    } else if (filterMode === 'week') {
      setCurrentDate((prev) => addDays(prev, dir * 7));
    }
    resetPagedWindows();
  };

  const periodDescription = useMemo(() => {
    if (filterMode === 'day') {
      const prefix = isToday ? 'Today · ' : isYesterday ? 'Yesterday · ' : '';
      return `${prefix}${formatDayLabel(dayStart)}`;
    }
    if (filterMode === 'week') {
      return formatRangeLabel(weekStart, weekEnd);
    }
    if (filterMode === 'range') {
      return isoDate(rangeStart) === isoDate(rangeEnd)
        ? formatDayLabel(rangeStart)
        : formatRangeLabel(rangeStart, rangeEnd);
    }
    return 'All Time';
  }, [filterMode, isToday, isYesterday, dayStart, weekStart, weekEnd, rangeStart, rangeEnd]);

  // Role lookup map from both teamMembers and assignableAgents
  const roleMap = useMemo(() => {
    const map = new Map<string, string>();
    const sourceList = teamMembers && teamMembers.length > 0 ? teamMembers : assignableAgents;
    sourceList.forEach((m) => {
      if (m.name) {
        map.set(m.name.trim().toLowerCase(), m.role || 'admission_officer');
      }
    });
    return map;
  }, [teamMembers, assignableAgents]);

  /* ── Step 1: Fast Staff Summary across all Settings staff (Admissions Inbox only, WeakMap Cached) ── */
  const allStaffList = useMemo(() => {
    const isAllTime = filterMode === 'all';
    const inPeriod = (ts: number | null | undefined): boolean => {
      if (!ts || ts <= 0) return false;
      if (isAllTime) return true;
      return ts >= periodStartMs && ts <= periodEndMs;
    };

    const seedMembers = teamMembers && teamMembers.length > 0 ? teamMembers : assignableAgents;
    const settingsMemberMap = buildSettingsStaffLookup(seedMembers, { includeInactive: true });

    if (settingsMemberMap.size === 0) {
      return [] as StaffSummary[];
    }

    const staffMap = new Map<string, StaffSummary>();
    const canonicalNameMap = new Map<string, string>();

    settingsMemberMap.forEach((m, lower) => {
      canonicalNameMap.set(lower, m.name);
      staffMap.set(m.name, {
        name: m.name,
        role: roleMap.get(lower) || m.role || 'admission_officer',
        active: m.active !== false,
        email: m.email,
        avatar: m.avatar,
        periodActivitiesCount: 0,
        totalLeadsAssigned: 0,
        periodLeadsAssigned: 0,
        waitingReplyCount: 0,
        bookedInPeriod: 0,
        attendedInPeriod: 0,
        enrolledInPeriod: 0,
        cashInPeriod: 0,
        messagesInPeriod: 0,
        lastActiveAt: 0,
        allTimeLeads: 0,
        allTimeBooked: 0,
        allTimeAttended: 0,
        allTimeEnrolled: 0,
        allTimeCash: 0,
      });
    });

    const ensureStaff = (rawName?: string): StaffSummary | null => {
      const clean = (rawName || '').trim();
      if (!clean || !isRealAssignedAgent(clean)) return null;
      const canonical = canonicalNameMap.get(clean.toLowerCase());
      if (!canonical) return null;
      return staffMap.get(canonical) || null;
    };

    for (let i = 0; i < conversations.length; i++) {
      const p = getParsedConversationData(conversations[i]);

      if (p.assignedAgent && p.assignedAgent !== 'Unassigned') {
        const st = ensureStaff(p.assignedAgent);
        if (st) {
          st.totalLeadsAssigned += 1;
          st.allTimeLeads += 1;
          if (inPeriod(p.createdTs)) {
            st.periodLeadsAssigned += 1;
            if (p.waitingReply) {
              st.waitingReplyCount += 1;
            }
          }
        }
      }

      if (p.bookedLead) {
        const bSt = ensureStaff(p.bookActor);
        if (bSt) {
          bSt.allTimeBooked += 1;
          if (isAllTime || inPeriod(p.bookedTs)) {
            bSt.bookedInPeriod += 1;
          }
        }
      }
      if (p.attendedLead) {
        const aSt = ensureStaff(p.attActor);
        if (aSt) {
          aSt.allTimeAttended += 1;
          if (isAllTime || inPeriod(p.attTs)) {
            aSt.attendedInPeriod += 1;
          }
        }
      }
      if (p.convertedLead) {
        const cSt = ensureStaff(p.convActor);
        if (cSt) {
          cSt.allTimeEnrolled += 1;
          if (isAllTime || inPeriod(p.convTs)) {
            cSt.enrolledInPeriod += 1;
          }
        }
      }
      for (let j = 0; j < p.cashPayments.length; j++) {
        const payment = p.cashPayments[j];
        const cashSt = ensureStaff(payment.actor);
        if (cashSt) {
          cashSt.allTimeCash = Math.round((cashSt.allTimeCash + payment.amount) * 100) / 100;
          if (isAllTime || inPeriod(payment.timestamp)) {
            cashSt.cashInPeriod = Math.round((cashSt.cashInPeriod + payment.amount) * 100) / 100;
          }
        }
      }

      if (isAllTime) {
        for (let j = 0; j < p.actorStats.length; j++) {
          const stat = p.actorStats[j];
          const st = ensureStaff(stat.sampleActor);
          if (!st) continue;
          if (stat.maxTimestamp > st.lastActiveAt) {
            st.lastActiveAt = stat.maxTimestamp;
          }
          st.periodActivitiesCount += stat.count;
          st.messagesInPeriod += stat.messages;
        }
      } else {
        for (let j = 0; j < p.events.length; j++) {
          const ev = p.events[j];
          const st = ensureStaff(ev.rawActor);
          if (!st) continue;
          if (ev.timestamp > st.lastActiveAt) {
            st.lastActiveAt = ev.timestamp;
          }
          if (ev.timestamp >= periodStartMs && ev.timestamp <= periodEndMs) {
            st.periodActivitiesCount += 1;
            if (ev.type === 'message_sent') st.messagesInPeriod += 1;
          }
        }
      }
    }

    return Array.from(staffMap.values()).sort((a, b) => {
      if (a.active !== b.active) {
        return a.active ? -1 : 1;
      }
      if (b.periodActivitiesCount !== a.periodActivitiesCount) {
        return b.periodActivitiesCount - a.periodActivitiesCount;
      }
      if (b.lastActiveAt !== a.lastActiveAt) {
        return b.lastActiveAt - a.lastActiveAt;
      }
      return b.totalLeadsAssigned - a.totalLeadsAssigned;
    });
  }, [conversations, assignableAgents, teamMembers, roleMap, filterMode, periodStartMs, periodEndMs]);

  // Role-group counts & active group resolution (default: 'admissions' = Chairman + Admissions staff)
  const groupCounts = useMemo<Record<TeamActivityGroup, number>>(() => {
    const counts: Record<TeamActivityGroup, number> = {
      admissions: 0,
      operation: 0,
      other: 0,
    };
    for (let i = 0; i < allStaffList.length; i++) {
      counts[getTeamActivityGroupForRole(allStaffList[i].role)] += 1;
    }
    return counts;
  }, [allStaffList]);

  const urlAgentGroup = useMemo<TeamActivityGroup | null>(() => {
    if (!cleanUrlAgent) return null;
    const clean = cleanUrlAgent.toLowerCase();
    const matched =
      allStaffList.find((s) => s.name.toLowerCase() === clean) ||
      allStaffList.find((s) => {
        const sName = s.name.toLowerCase();
        return sName.includes(clean) || clean.includes(sName);
      });
    return matched ? getTeamActivityGroupForRole(matched.role) : null;
  }, [cleanUrlAgent, allStaffList]);

  const activeRoleGroup: TeamActivityGroup =
    userPickedGroup && userPickedGroup.urlAtPick === cleanUrlAgent
      ? userPickedGroup.group
      : urlAgentGroup ?? 'admissions';

  const isAdmissionsGroup = activeRoleGroup === 'admissions';
  const isOperationGroup = activeRoleGroup === 'operation';
  const effectiveMainTab: TeamActivitiesTab = isOperationGroup ? 'response' : mainTab;

  const activeGroupMeta = useMemo(
    () =>
      TEAM_ACTIVITY_GROUP_OPTIONS.find((opt) => opt.id === activeRoleGroup) ||
      TEAM_ACTIVITY_GROUP_OPTIONS[0],
    [activeRoleGroup]
  );

  const activeGroupAllLabel = isAdmissionsGroup
    ? 'All Agents'
    : isOperationGroup
      ? 'All Operation'
      : 'All Other Roles';

  const { staffList, staffByLower, teamAggregate } = useMemo(() => {
    const isAllTime = filterMode === 'all';
    const scoped = allStaffList.filter((st) => matchesTeamActivityGroup(st.role, activeRoleGroup));
    const byLower = new Map<string, StaffSummary>();
    const aggregate: TeamAggregateSummary = {
      totalActivitiesCount: 0,
      totalLeadsAssigned: 0,
      periodLeadsAssigned: 0,
      waitingReplyCount: 0,
      booked: 0,
      attended: 0,
      enrolled: 0,
      cash: 0,
      lastActiveAt: 0,
      activeStaffCount: 0,
    };

    for (let i = 0; i < scoped.length; i++) {
      const st = scoped[i];
      byLower.set(st.name.toLowerCase(), st);
      aggregate.totalActivitiesCount += st.periodActivitiesCount;
      aggregate.totalLeadsAssigned += st.totalLeadsAssigned;
      aggregate.periodLeadsAssigned += st.periodLeadsAssigned;
      aggregate.waitingReplyCount += st.waitingReplyCount;
      aggregate.booked += isAllTime ? st.allTimeBooked : st.bookedInPeriod;
      aggregate.attended += isAllTime ? st.allTimeAttended : st.attendedInPeriod;
      aggregate.enrolled += isAllTime ? st.allTimeEnrolled : st.enrolledInPeriod;
      aggregate.cash += isAllTime ? st.allTimeCash : st.cashInPeriod;
      if (st.lastActiveAt > aggregate.lastActiveAt) aggregate.lastActiveAt = st.lastActiveAt;
      if (st.periodActivitiesCount > 0) aggregate.activeStaffCount += 1;
    }

    return { staffList: scoped, staffByLower: byLower, teamAggregate: aggregate };
  }, [allStaffList, activeRoleGroup, filterMode]);

  const groupStaffNames = useMemo(() => staffList.map((st) => st.name), [staffList]);

  const {
    metrics: perfMetrics,
    loading: perfLoading,
    error: perfError,
    unsupported: perfUnsupported,
    refresh: refreshPerfMetrics,
  } = useTeamPerformanceMetrics({
    startMs: periodStartMs,
    endMs: periodEndMs,
    inbox: 'admissions',
    group: activeRoleGroup,
  });

  const { byNameLower: perfByNameLower } = useMemo(
    () => buildAgentMetricsLookup(perfMetrics?.agents),
    [perfMetrics]
  );

  const groupLastSeenAt = useMemo(() => {
    let maxTs = 0;
    const agents = perfMetrics?.agents || [];
    for (let i = 0; i < agents.length; i++) {
      const ts = agents[i].lastSeenAt || 0;
      if (ts > maxTs) maxTs = ts;
    }
    return maxTs;
  }, [perfMetrics]);

  // Filter agents in the Right Sidebar (already scoped to activeRoleGroup)
  const filteredStaff = useMemo(() => {
    const q = deferredAgentSearch.toLowerCase().trim();
    if (!q) return staffList;
    return staffList.filter(
      (st) => st.name.toLowerCase().includes(q) || formatRoleLabel(st.role).toLowerCase().includes(q)
    );
  }, [staffList, deferredAgentSearch]);

  // Active agent resolution: defaults to ALL_AGENTS_ID unless URL or user specifies a staff member in active group
  const effectiveAgent = useMemo(() => {
    if (!selectedAgent) return ALL_AGENTS_ID;
    const clean = selectedAgent.trim().toLowerCase();
    if (!clean || clean === 'all' || clean === ALL_AGENTS_ID) {
      return ALL_AGENTS_ID;
    }
    const exact = staffList.find((s) => s.name.toLowerCase() === clean);
    if (exact) return exact.name;
    const partial = staffList.find((s) => {
      const sName = s.name.toLowerCase();
      return sName.includes(clean) || clean.includes(sName);
    });
    if (partial) return partial.name;
    return ALL_AGENTS_ID;
  }, [selectedAgent, staffList]);

  const isAllAgents = effectiveAgent === ALL_AGENTS_ID;

  const selectedStaffObj = useMemo(() => {
    if (isAllAgents || !effectiveAgent) return null;
    const clean = effectiveAgent.trim().toLowerCase();
    return (
      staffByLower.get(clean) ||
      staffList.find((s) => {
        const sName = s.name.toLowerCase();
        return sName.includes(clean) || clean.includes(sName);
      }) ||
      null
    );
  }, [isAllAgents, effectiveAgent, staffByLower, staffList]);

  /* ── Conversion Funnel: Milestone-Date & Actor-Attributed (Admissions Inbox only) ──
   * In the default Admissions group, team totals match Reports (including Enrollment Director
   * attendance and Finance tuition recorded on Admissions leads). In Other Roles, totals
   * sum strictly across that group's staff.
   */
  const funnelCohort = useMemo(
    () =>
      computeTeamFunnelSummary(conversations, {
        filterMode,
        periodStartMs,
        periodEndMs,
      }),
    [conversations, filterMode, periodStartMs, periodEndMs]
  );

  // Sum of Admissions funnel milestones credited to staff outside the active Admissions group
  // (e.g., Enrollment Director attendance or Finance tuition recorded on Admissions leads)
  const otherRolesFunnel = useMemo<FunnelCounts>(() => {
    const sums: FunnelCounts = { leads: 0, booked: 0, attended: 0, enrolled: 0, cash: 0 };
    if (!isAdmissionsGroup) return sums;
    funnelCohort.byAgent.forEach((counts, agentLower) => {
      if (staffByLower.has(agentLower)) return;
      sums.leads += counts.leads;
      sums.booked += counts.booked;
      sums.attended += counts.attended;
      sums.enrolled += counts.enrolled;
      sums.cash = Math.round((sums.cash + counts.cash) * 100) / 100;
    });
    return sums;
  }, [isAdmissionsGroup, funnelCohort, staffByLower]);

  const selectedMetrics = useMemo(() => {
    let counts: FunnelCounts;
    if (isAllAgents) {
      if (isAdmissionsGroup) {
        counts = funnelCohort.team;
      } else {
        counts = { leads: 0, booked: 0, attended: 0, enrolled: 0, cash: 0 };
        staffByLower.forEach((_st, agentLower) => {
          const c = funnelCohort.byAgent.get(agentLower);
          if (!c) return;
          counts.leads += c.leads;
          counts.booked += c.booked;
          counts.attended += c.attended;
          counts.enrolled += c.enrolled;
          counts.cash = Math.round((counts.cash + c.cash) * 100) / 100;
        });
      }
    } else {
      counts = funnelCohort.byAgent.get(effectiveAgent.trim().toLowerCase()) || {
        leads: 0,
        booked: 0,
        attended: 0,
        enrolled: 0,
        cash: 0,
      };
    }
    return {
      totalLeads: counts.leads,
      totalBooked: counts.booked,
      totalAttended: counts.attended,
      totalEnrolled: counts.enrolled,
      totalCash: counts.cash,
    };
  }, [isAllAgents, isAdmissionsGroup, effectiveAgent, funnelCohort, staffByLower]);

  // Funnel calculations derived from selectedMetrics
  const funnelCalcs = useMemo(() => {
    const leads = selectedMetrics.totalLeads;
    const booked = selectedMetrics.totalBooked;
    const attended = selectedMetrics.totalAttended;
    const enrolled = selectedMetrics.totalEnrolled;
    const cash = selectedMetrics.totalCash;

    const bookingRate = clampRatePct(booked, leads);
    const bookingRateStr = bookingRate > 0 && bookingRate < 10 ? bookingRate.toFixed(1) : Math.round(bookingRate).toString();
    const bookingDrop = leads > 0 ? Math.max(0, 100 - bookingRate).toFixed(1) : '0';

    const showRate = clampRatePct(attended, booked);
    const showRateStr = Math.round(showRate).toString();
    const showDrop = booked > 0 ? Math.round(Math.max(0, 100 - showRate)).toString() : '0';

    const closeRate = clampRatePct(enrolled, attended);
    const closeRateStr = Math.round(closeRate).toString();
    const closeDrop = attended > 0 ? Math.round(Math.max(0, 100 - closeRate)).toString() : '0';

    const overallWinRatePct = clampRatePct(enrolled, leads);
    const overallWinRate = leads > 0 ? overallWinRatePct.toFixed(1) : '0';

    const avgPerStudent = enrolled > 0 ? Math.round(cash / enrolled) : 0;
    const avgPerLead = leads > 0 ? Math.round(cash / leads) : 0;

    return {
      leads,
      booked,
      attended,
      enrolled,
      cash,
      bookingRateStr,
      bookingDrop,
      showRateStr,
      showDrop,
      closeRateStr,
      closeDrop,
      overallWinRate,
      avgPerStudent,
      avgPerLead,
    };
  }, [selectedMetrics]);

  /* ── Step 2: Lightweight Event-Ref Index (Single Staff OR All Agents; Hydrated Only for Visible Slice) ── */
  const effectiveAgentLower = isAllAgents ? '' : effectiveAgent.trim().toLowerCase();
  const selectedPerfStats = useMemo(
    () => (isAllAgents || !effectiveAgentLower ? null : perfByNameLower.get(effectiveAgentLower) || null),
    [isAllAgents, effectiveAgentLower, perfByNameLower]
  );
  const matchedActorName =
    selectedStaffObj && selectedStaffObj.name.toLowerCase() === effectiveAgentLower
      ? selectedStaffObj.name
      : effectiveAgent;
  const matchedActorRole =
    selectedStaffObj && selectedStaffObj.name.toLowerCase() === effectiveAgentLower
      ? selectedStaffObj.role
      : roleMap.get(effectiveAgentLower) || 'admission_officer';

  const timelineRefs = useMemo(() => {
    if (isOperationGroup) return [];
    const isAllTime = filterMode === 'all';
    const startMs = isAllTime ? 0 : periodStartMs;
    const endMs = isAllTime ? 0 : periodEndMs;

    const list: TimelineEventRef[] = [];
    if (isAllAgents) {
      for (let i = 0; i < conversations.length; i++) {
        const c = conversations[i];
        const p = getParsedConversationData(c);
        for (let j = 0; j < p.events.length; j++) {
          const ev = p.events[j];
          const staffInfo = staffByLower.get(ev.actorLower);
          if (!staffInfo) continue;
          if (!isAllTime && (ev.timestamp < startMs || ev.timestamp > endMs)) continue;
          list.push({
            conversationId: c.id,
            parsed: p,
            ev,
            actor: staffInfo.name,
            actorRole: staffInfo.role,
          });
        }
      }
    } else if (effectiveAgentLower) {
      for (let i = 0; i < conversations.length; i++) {
        const c = conversations[i];
        const p = getParsedConversationData(c);
        if (!p.involvedActors.has(effectiveAgentLower)) continue;

        for (let j = 0; j < p.events.length; j++) {
          const ev = p.events[j];
          if (ev.actorLower !== effectiveAgentLower) continue;
          if (!isAllTime && (ev.timestamp < startMs || ev.timestamp > endMs)) continue;
          list.push({
            conversationId: c.id,
            parsed: p,
            ev,
            actor: matchedActorName || ev.rawActor,
            actorRole: matchedActorRole,
          });
        }
      }
    }

    list.sort((a, b) => b.ev.timestamp - a.ev.timestamp);
    return list;
  }, [
    isOperationGroup,
    conversations,
    isAllAgents,
    effectiveAgentLower,
    matchedActorName,
    matchedActorRole,
    staffByLower,
    filterMode,
    periodStartMs,
    periodEndMs,
  ]);

  const visibleTimelineRefs = useMemo(() => {
    if (effectiveMainTab !== 'timeline') return [];
    const q = deferredActivitySearch.toLowerCase().trim();
    if (categoryFilter === 'all' && !q) {
      return timelineRefs;
    }
    return timelineRefs.filter((ref) => {
      if (categoryFilter !== 'all' && ref.ev.category !== categoryFilter) return false;
      if (q) {
        return (
          ref.parsed.leadNameLower.includes(q) ||
          ref.parsed.leadPhoneLower.includes(q) ||
          ref.ev.summary.toLowerCase().includes(q) ||
          ref.ev.detail.toLowerCase().includes(q) ||
          ref.actor.toLowerCase().includes(q) ||
          ref.parsed.branchLower.includes(q)
        );
      }
      return true;
    });
  }, [effectiveMainTab, timelineRefs, categoryFilter, deferredActivitySearch]);

  const displayedActivities = useMemo(() => {
    const slice = visibleTimelineRefs.slice(0, visibleTimelineCount);
    const out: EnrichedActivity[] = new Array(slice.length);
    for (let i = 0; i < slice.length; i++) {
      const ref = slice[i];
      const p = ref.parsed;
      const ev = ref.ev;
      out[i] = {
        id: ev.id,
        conversationId: ref.conversationId,
        leadName: p.leadName,
        leadPhone: p.leadPhone,
        channel: p.channel,
        branch: p.branch,
        pipeline: p.pipeline,
        type: ev.type,
        category: ev.category,
        actor: ref.actor,
        actorRole: ref.actorRole,
        summary: ev.summary,
        detail: ev.detail,
        fromValue: ev.fromValue,
        toValue: ev.toValue,
        timestamp: ev.timestamp,
        dateKey: '',
      };
    }
    return out;
  }, [visibleTimelineRefs, visibleTimelineCount]);

  const hasMoreTimeline = visibleTimelineCount < visibleTimelineRefs.length;

  const groupedActivities = useMemo(() => {
    if (effectiveMainTab !== 'timeline' || displayedActivities.length === 0) return [];
    const groups: { dateKey: string; label: string; items: EnrichedActivity[] }[] = [];
    const map = new Map<string, EnrichedActivity[]>();
    for (let i = 0; i < displayedActivities.length; i++) {
      const item = displayedActivities[i];
      const dateKey = isoDateFromMs(item.timestamp);
      let bucket = map.get(dateKey);
      if (!bucket) {
        bucket = [];
        map.set(dateKey, bucket);
      }
      bucket.push(item);
    }
    map.forEach((items, dateKey) => {
      groups.push({
        dateKey,
        label: formatDayGroupHeader(dateKey, todayKey, yesterdayKey),
        items,
      });
    });
    return groups;
  }, [effectiveMainTab, displayedActivities, todayKey, yesterdayKey]);

  const settingsAgentNames = useMemo(
    () =>
      staffList
        .filter((a) => a.active && isRealAssignedAgent(a.name))
        .map((a) => a.name.trim()),
    [staffList]
  );

  const effectiveLeadsAgentFilter = useMemo(() => {
    if (!leadsAgentFilter || leadsAgentFilter === 'all') return 'all';
    if (settingsAgentNames.length === 0) return 'all';
    const lower = leadsAgentFilter.trim().toLowerCase();
    const matched = settingsAgentNames.find((name) => name.toLowerCase() === lower);
    return matched ?? 'all';
  }, [leadsAgentFilter, settingsAgentNames]);

  const assignedLeadsAgentPool = useMemo(() => {
    if (!isAllAgents || effectiveMainTab !== 'leads') {
      return { total: 0, options: [] };
    }
    const leadAgents: string[] = [];
    for (let i = 0; i < conversations.length; i++) {
      const p = getParsedConversationData(conversations[i]);
      if (!isRealAssignedAgent(p.assignedAgent)) continue;
      if (!staffByLower.has(p.assignedAgentLower)) continue;
      if (filterMode !== 'all' && (!p.createdTs || p.createdTs < periodStartMs || p.createdTs > periodEndMs)) {
        continue;
      }
      leadAgents.push(p.assignedAgent);
    }
    return buildAssignedLeadsAgentPool(leadAgents, settingsAgentNames);
  }, [isAllAgents, effectiveMainTab, conversations, staffByLower, filterMode, periodStartMs, periodEndMs, settingsAgentNames]);

  const selectedLeadsAgentValue = effectiveLeadsAgentFilter;

  const agentAssignedLeads = useMemo(() => {
    if (isOperationGroup) return [];
    if (!isAllAgents && !effectiveAgentLower) return [];
    const q = deferredActivitySearch.toLowerCase().trim();
    const res: Conversation[] = [];
    for (let i = 0; i < conversations.length; i++) {
      const c = conversations[i];
      const p = getParsedConversationData(c);
      if (isAllAgents) {
        if (!staffByLower.has(p.assignedAgentLower)) continue;
        if (!matchesAssignedLeadAgentFilter(p.assignedAgent, effectiveLeadsAgentFilter)) continue;
      } else if (p.assignedAgentLower !== effectiveAgentLower) {
        continue;
      }
      if (filterMode !== 'all' && (!p.createdTs || p.createdTs < periodStartMs || p.createdTs > periodEndMs)) {
        continue;
      }
      if (q) {
        if (
          !p.leadNameLower.includes(q) &&
          !p.leadPhoneLower.includes(q) &&
          !p.pipelineLower.includes(q) &&
          !p.branchLower.includes(q) &&
          !(isAllAgents && p.assignedAgentLower.includes(q))
        ) {
          continue;
        }
      }
      res.push(c);
    }
    return res;
  }, [conversations, isOperationGroup, isAllAgents, staffByLower, effectiveAgentLower, effectiveLeadsAgentFilter, filterMode, periodStartMs, periodEndMs, deferredActivitySearch]);

  const displayedLeads = useMemo(() => {
    if (effectiveMainTab !== 'leads') return [];
    return agentAssignedLeads.slice(0, visibleLeadsCount);
  }, [effectiveMainTab, agentAssignedLeads, visibleLeadsCount]);

  const hasMoreLeads = visibleLeadsCount < agentAssignedLeads.length;

  // Operational breakdown: Computed only when Funnel tab is active
  const agentPipelineBreakdown = useMemo(() => {
    if (effectiveMainTab !== 'funnel' || (!isAllAgents && !effectiveAgentLower)) {
      return { stages: [], channels: [], total: 0 };
    }

    let total = 0;
    const stageMap: Record<string, number> = {};
    const channelCounts: Record<'WhatsApp' | 'Instagram' | 'Messenger', number> = {
      WhatsApp: 0,
      Instagram: 0,
      Messenger: 0,
    };

    for (let i = 0; i < conversations.length; i++) {
      const c = conversations[i];
      const p = getParsedConversationData(c);
      if (isAllAgents) {
        if (!isRealAssignedAgent(p.assignedAgent)) continue;
        if (!isAdmissionsGroup && !staffByLower.has(p.assignedAgentLower)) continue;
      } else if (p.assignedAgentLower !== effectiveAgentLower) {
        continue;
      }
      if (filterMode !== 'all' && (!p.createdTs || p.createdTs < periodStartMs || p.createdTs > periodEndMs)) {
        continue;
      }

      total += 1;
      const s = p.pipeline.trim();
      stageMap[s] = (stageMap[s] || 0) + 1;

      const ch = (c.channel || '').toLowerCase();
      if (ch.includes('wa') || ch.includes('whatsapp')) channelCounts.WhatsApp += 1;
      else if (ch.includes('ig') || ch.includes('instagram')) channelCounts.Instagram += 1;
      else if (ch.includes('fb') || ch.includes('messenger') || ch.includes('facebook')) channelCounts.Messenger += 1;
    }

    const orderedStages = ['New', 'Contacted', 'Qualified', 'Audition Booked', 'Attended', 'Enrolled', 'Joining Later', 'Unqualified', 'Lost'];
    Object.keys(stageMap).forEach((s) => {
      if (!orderedStages.includes(s)) orderedStages.push(s);
    });

    const stages = orderedStages
      .filter((s) => (stageMap[s] || 0) > 0)
      .map((s) => ({
        stage: s,
        count: stageMap[s] || 0,
        percentage: total > 0 ? Math.round(((stageMap[s] || 0) / total) * 100) : 0,
      }));

    const channelTotal =
      channelCounts.WhatsApp + channelCounts.Instagram + channelCounts.Messenger || total || 1;

    const channels = (['WhatsApp', 'Instagram', 'Messenger'] as const).map((channel) => ({
      channel,
      count: channelCounts[channel],
      percentage: channelTotal > 0 ? Math.round((channelCounts[channel] / channelTotal) * 100) : 0,
    }));

    return { stages, channels, total };
  }, [effectiveMainTab, conversations, isAllAgents, isAdmissionsGroup, staffByLower, effectiveAgentLower, filterMode, periodStartMs, periodEndMs]);

  // Incremental loading via IntersectionObserver for Timeline and Leads tabs
  useEffect(() => {
    if (effectiveMainTab !== 'timeline' || !hasMoreTimeline) return;
    const root = scrollContainerRef.current;
    const target = timelineSentinelRef.current;
    if (!root || !target || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleTimelineCount((prev) => Math.min(prev + TIMELINE_BATCH_SIZE, visibleTimelineRefs.length));
        }
      },
      { root, rootMargin: '400px 0px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [effectiveMainTab, hasMoreTimeline, visibleTimelineRefs.length, feedViewStyle]);

  useEffect(() => {
    if (effectiveMainTab !== 'leads' || !hasMoreLeads) return;
    const root = scrollContainerRef.current;
    const target = leadsSentinelRef.current;
    if (!root || !target || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLeadsCount((prev) => Math.min(prev + LEADS_BATCH_SIZE, agentAssignedLeads.length));
        }
      },
      { root, rootMargin: '400px 0px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [effectiveMainTab, hasMoreLeads, agentAssignedLeads.length]);

  const handleSelectRoleGroup = useCallback(
    (group: TeamActivityGroup) => {
      if (group === activeRoleGroup) return;
      setUserPickedGroup({ group, urlAtPick: cleanUrlAgent });
      setUserPickedAgent({ agent: ALL_AGENTS_ID, urlAtPick: cleanUrlAgent });
      setLeadsAgentFilter('all');
      setAgentSearch('');
      setAuditTarget(null);
      setResponseAuditTarget(null);
      setScreenAuditTarget(null);
      setRestoredAuditModal(null);
      funnelModalDraftRef.current = null;
      resetLeadsDrawer();
      setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
      setVisibleLeadsCount(LEADS_BATCH_SIZE);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    },
    [activeRoleGroup, cleanUrlAgent, resetLeadsDrawer]
  );

  const handleSelectAgent = useCallback((name: string) => {
    setUserPickedAgent({ agent: name, urlAtPick: cleanUrlAgent });
    setLeadsAgentFilter('all');
    setMobileAgentsOpen(false);
    setAuditTarget(null);
    setResponseAuditTarget(null);
    setRestoredAuditModal(null);
    funnelModalDraftRef.current = null;
    resetLeadsDrawer();
    setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
    setVisibleLeadsCount(LEADS_BATCH_SIZE);
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [cleanUrlAgent, resetLeadsDrawer]);

  const handleMainTabChange = useCallback((tab: TeamActivitiesTab) => {
    setMainTab(tab);
    if (tab !== 'funnel') {
      setAuditTarget(null);
      setRestoredAuditModal(null);
      funnelModalDraftRef.current = null;
    }
    if (tab !== 'leads') {
      resetLeadsDrawer();
    }
    if (tab === 'timeline') setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
    if (tab === 'leads') setVisibleLeadsCount(LEADS_BATCH_SIZE);
  }, [resetLeadsDrawer]);

  const conversationsById = useMemo(() => {
    const map = new Map<string, Conversation>();
    for (const c of conversations) map.set(c.id, c);
    return map;
  }, [conversations]);

  const buildCurrentDraftSnapshot = useCallback(
    (overrideModalSnap?: FunnelAuditModalSnapshot | null): Omit<TeamActivitiesSnapshot, 'restoreActive' | 'cameInSameSpaSession'> => ({
      returnLabel: formatAuditReturnLabel(auditTarget),
      urlAgentAtSave: cleanUrlAgent,
      filterMode,
      currentDateIso: isoDate(currentDate),
      customStartDate,
      customEndDate,
      userPickedAgent,
      mainTab,
      feedViewStyle,
      activitySearch,
      agentSearch,
      agentRoleFilter: activeRoleGroup,
      activeRoleGroup,
      leadsAgentFilter: effectiveLeadsAgentFilter,
      visibleTimelineCount,
      visibleLeadsCount,
      scrollTop: scrollContainerRef.current?.scrollTop ?? 0,
      auditTarget,
      auditModal: overrideModalSnap !== undefined ? overrideModalSnap : funnelModalDraftRef.current,
      leadsDrawerChatId,
      leadsShowChatDetails,
    }),
    [
      auditTarget,
      cleanUrlAgent,
      filterMode,
      currentDate,
      customStartDate,
      customEndDate,
      userPickedAgent,
      mainTab,
      feedViewStyle,
      activitySearch,
      agentSearch,
      activeRoleGroup,
      effectiveLeadsAgentFilter,
      visibleTimelineCount,
      visibleLeadsCount,
      leadsDrawerChatId,
      leadsShowChatDetails,
    ]
  );

  // Sync live draft snapshot so drawer links (Inbox / Calendar) also preserve state on Back
  useEffect(() => {
    updateTeamActivitiesDraft(buildCurrentDraftSnapshot());
  }, [buildCurrentDraftSnapshot]);

  // Prefetch /pipeline and /auditions routes so lead clicks navigate with zero chunk delay
  useEffect(() => {
    router.prefetch('/pipeline');
    router.prefetch('/auditions');
  }, [router]);

  // Restore sessionStorage snapshot after a full browser reload if in-memory snapshot was cleared
  useEffect(() => {
    if (hadMemoryInitRef.current) return;
    const stored = getStorageTeamSnapshot(cleanUrlAgent, urlRestore);
    if (!stored) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setFilterMode(stored.filterMode);
      setCurrentDate(parseIsoInputDate(stored.currentDateIso, getDayStart(new Date())));
      setCustomStartDate(stored.customStartDate);
      setCustomEndDate(stored.customEndDate);
      setUserPickedAgent(stored.userPickedAgent);
      setMainTab(stored.mainTab);
      setFeedViewStyle(stored.feedViewStyle);
      setActivitySearch(stored.activitySearch);
      setAgentSearch(stored.agentSearch);
      const restoredGroup = stored.activeRoleGroup
        ? normalizeTeamActivityGroup(stored.activeRoleGroup)
        : stored.agentRoleFilter && stored.agentRoleFilter !== 'all'
          ? normalizeTeamActivityGroup(stored.agentRoleFilter)
          : null;
      if (restoredGroup) {
        setUserPickedGroup({ group: restoredGroup, urlAtPick: cleanUrlAgent });
      }
      setLeadsAgentFilter(stored.leadsAgentFilter ?? 'all');
      setVisibleTimelineCount(stored.visibleTimelineCount);
      setVisibleLeadsCount(stored.visibleLeadsCount);
      setAuditTarget(stored.auditTarget);
      setRestoredAuditModal(stored.auditModal);
      funnelModalDraftRef.current = stored.auditModal;
      restoreLeadsDrawer(stored.leadsDrawerChatId ?? null, stored.leadsShowChatDetails ?? false);
      setPendingScrollTop(stored.scrollTop || 0);
      didRestorePageScrollRef.current = false;
    });
    return () => {
      cancelled = true;
    };
  }, [cleanUrlAgent, urlRestore, restoreLeadsDrawer]);

  // Restore scroll position cleanly before paint
  useLayoutEffect(() => {
    if (pendingScrollTop > 0 && !didRestorePageScrollRef.current && scrollContainerRef.current) {
      didRestorePageScrollRef.current = true;
      scrollContainerRef.current.scrollTop = pendingScrollTop;
    }
  }, [pendingScrollTop]);

  // Preserve state automatically if user jumps out via Chat Drawer Inbox/Calendar links
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      queueMicrotask(() => {
        if (
          !mountedRef.current &&
          typeof window !== 'undefined' &&
          window.location.pathname !== '/team-performance' &&
          !wasTeamSidebarNavigation()
        ) {
          activateTeamAuditRestoreFromDraft();
        }
      });
    };
  }, []);

  const handleSyncModalDraft = useCallback(
    (snap: FunnelAuditModalSnapshot) => {
      funnelModalDraftRef.current = snap;
      updateTeamActivitiesDraft(buildCurrentDraftSnapshot(snap));
    },
    [buildCurrentDraftSnapshot]
  );

  const handleNavigateFromAuditSource = useCallback(
    (href: string, latestModalSnapshot: FunnelAuditModalSnapshot) => {
      funnelModalDraftRef.current = latestModalSnapshot;
      saveTeamActivitiesSnapshot({
        ...buildCurrentDraftSnapshot(latestModalSnapshot),
        restoreActive: true,
        cameInSameSpaSession: true,
      });
      router.push(href);
    },
    [buildCurrentDraftSnapshot, router]
  );

  const handleOpenChatWithPreserve = useCallback(
    (conversationId: string) => {
      saveTeamActivitiesSnapshot({
        ...buildCurrentDraftSnapshot(),
        restoreActive: true,
        cameInSameSpaSession: true,
      });
      openChat(conversationId);
    },
    [buildCurrentDraftSnapshot, openChat]
  );

  const handleOpenLeadsChatDrawer = useCallback(
    (conversationId: string) => {
      setMobileAgentsOpen(false);
      openLeadsDrawer(conversationId);
    },
    [openLeadsDrawer]
  );

  const handleOpenTimelineSource = useCallback(
    (act: EnrichedActivity) => {
      const conv = conversationsById.get(act.conversationId);
      const isAuditionEvent =
        act.type === 'audition_booked' || act.type === 'audition_outcome';
      const route = resolveLeadSourceRoute({
        id: act.conversationId,
        pipeline: conv?.pipeline || act.pipeline,
        auditionDate: conv?.auditionDate,
        followUpDate: conv?.followUpDate,
        auditionOutcome: conv?.auditionOutcome,
        preferredTarget: isAuditionEvent ? 'auditions' : 'pipeline',
        from: 'team-performance',
      });
      saveTeamActivitiesSnapshot({
        ...buildCurrentDraftSnapshot(),
        restoreActive: true,
        cameInSameSpaSession: true,
      });
      router.push(route.href);
    },
    [conversationsById, buildCurrentDraftSnapshot, router]
  );

  const handleOpenLeadRowSource = useCallback(
    (conv: Conversation, preferredTarget: 'auto' | 'pipeline' | 'auditions' = 'pipeline') => {
      const route = resolveLeadSourceRoute({
        id: conv.id,
        pipeline: conv.pipeline,
        auditionDate: conv.auditionDate,
        followUpDate: conv.followUpDate,
        auditionOutcome: conv.auditionOutcome,
        preferredTarget,
        from: 'team-performance',
      });
      saveTeamActivitiesSnapshot({
        ...buildCurrentDraftSnapshot(),
        restoreActive: true,
        cameInSameSpaSession: true,
      });
      router.push(route.href);
    },
    [buildCurrentDraftSnapshot, router]
  );

  const handleFeedViewStyleChange = useCallback((style: 'timeline' | 'compact') => {
    setFeedViewStyle(style);
    setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
  }, []);

  const handleActivitySearchChange = useCallback((value: string) => {
    setActivitySearch(value);
    setVisibleTimelineCount(TIMELINE_BATCH_SIZE);
    setVisibleLeadsCount(LEADS_BATCH_SIZE);
  }, []);

  const handleLeadsAgentFilterChange = useCallback((value: string) => {
    setLeadsAgentFilter(value || 'all');
    setVisibleLeadsCount(LEADS_BATCH_SIZE);
  }, []);

  return (
    <div
      className="flex h-full min-h-0 overflow-hidden relative"
      style={{ background: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      {/* ── MAIN PAGE (LEFT / CENTER): Selected Agent's Activities & Leads ── */}
      <div
        ref={scrollContainerRef}
        className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto mobile-dock-pad"
        style={{ background: 'var(--bg-page)', color: 'var(--text-primary)', WebkitOverflowScrolling: 'touch' }}
      >
        {/* ── Space on Left, Right & Top Container ── */}
        <div className="px-5 sm:px-7 lg:px-8 pt-4 sm:pt-5 shrink-0 space-y-3">
          {/* ── Role Group Switcher (Admissions default | Operation | Other Roles) ── */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Team Activities role groups"
              className="inline-flex items-center gap-1 p-1 rounded-xl max-w-full overflow-x-auto"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-main)',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {TEAM_ACTIVITY_GROUP_OPTIONS.map((opt) => {
                const active = activeRoleGroup === opt.id;
                const count = groupCounts[opt.id];
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectRoleGroup(opt.id)}
                    className="min-h-[38px] sm:min-h-0 sm:h-[30px] px-3 text-[12px] font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                    style={
                      active
                        ? { background: 'var(--text-primary)', color: 'var(--bg-card)' }
                        : { background: 'transparent', color: 'var(--text-secondary)' }
                    }
                    title={opt.description}
                  >
                    <span>{opt.label}</span>
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                      style={
                        active
                          ? { background: 'var(--bg-card)', color: 'var(--text-primary)' }
                          : { background: 'var(--bg-pill)', color: 'var(--text-secondary)' }
                      }
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <span
              className="text-[11px] font-medium px-2.5 py-1 rounded-lg"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-main)',
                color: 'var(--text-secondary)',
              }}
            >
              {isOperationGroup
                ? 'CRM online & screen time only'
                : 'Admissions Inbox data only'}
            </span>
          </div>

          {/* ── AGENT DETAILS & PROFILE CARD (Clean White Container with Space on Top, Left & Right) ── */}
          <div
            className="w-full rounded-2xl p-6 sm:p-7 transition-all shadow-xs"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-main)',
            }}
          >
            {/* Top Profile Header: All Agents Team Summary OR Selected Staff Profile */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="flex items-center gap-5 sm:gap-6 min-w-0 flex-1">
                {/* Profile Picture / Team Icon Container */}
                <div className="shrink-0">
                  {isAllAgents ? (
                    <div
                      className="w-24 h-24 sm:w-[104px] sm:h-[104px] md:w-[108px] md:h-[108px] rounded-2xl flex items-center justify-center shrink-0 shadow-xs"
                      style={{
                        background: 'var(--bg-pill)',
                        border: '1px solid var(--border-main)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Users className="w-10 h-10" />
                    </div>
                  ) : (
                    <img
                      src={selectedStaffObj?.avatar || '/logo.png'}
                      alt={selectedStaffObj?.name || effectiveAgent}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/logo.png';
                      }}
                      className="w-24 h-24 sm:w-[104px] sm:h-[104px] md:w-[108px] md:h-[108px] rounded-2xl object-cover shrink-0 shadow-xs"
                      style={{ border: '1px solid var(--border-main)' }}
                    />
                  )}
                </div>

                {/* Identity & Contact/Activity Summary */}
                <div className="min-w-0 flex-1 flex flex-col justify-center gap-1 sm:gap-1.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h1 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-[var(--text-primary)] leading-tight">
                      {isAllAgents ? activeGroupAllLabel : selectedStaffObj?.name || effectiveAgent}
                    </h1>
                    {!isAllAgents && selectedStaffObj && !selectedStaffObj.active && (
                      <span
                        className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                        style={{
                          background: 'var(--bg-pill)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border-input)',
                        }}
                      >
                        Deactivated
                      </span>
                    )}
                    {!isAllAgents && selectedStaffObj?.active !== false && selectedPerfStats && (() => {
                      const statusMeta = getPresenceStatusMeta(selectedPerfStats.status);
                      return (
                        <span
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                          style={{
                            background: statusMeta.bgVar,
                            color: statusMeta.textVar,
                            border: `1px solid ${statusMeta.borderVar}`,
                          }}
                        >
                          {selectedPerfStats.status !== 'offline' && (
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ background: statusMeta.dotVar }}
                            />
                          )}
                          {formatPresenceWithScreen(
                            selectedPerfStats.status,
                            selectedPerfStats.currentScreenLabel
                          )}
                        </span>
                      );
                    })()}
                  </div>

                  {isAllAgents ? (
                    <p
                      className="text-[13px] font-medium leading-none"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {isAdmissionsGroup
                        ? 'Chairman & Admissions'
                        : isOperationGroup
                          ? 'Operation Team'
                          : 'Enrollment Director, Finance & Marketing'}{' '}
                      · {staffList.length} staff
                      {perfMetrics && perfMetrics.team.onlineCount > 0 && (
                        <span> · {perfMetrics.team.onlineCount} online</span>
                      )}
                    </p>
                  ) : (
                    selectedStaffObj && (
                      <p
                        className="text-[13px] font-medium leading-none"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {formatRoleLabel(selectedStaffObj.role)}
                      </p>
                    )
                  )}

                  <div className="flex items-center gap-3 text-[12px] flex-wrap mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {isAllAgents ? (
                      isOperationGroup ? (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <Activity className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                            <span>
                              {perfMetrics
                                ? `${formatOnlineDuration(perfMetrics.team.activeMs)} active in ${periodDescription}`
                                : `Tracking CRM presence (${periodDescription})`}
                            </span>
                          </span>
                          <span style={{ color: 'var(--border-input)' }}>•</span>
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                            <span>
                              {perfMetrics
                                ? `${perfMetrics.team.onlineCount} online · ${perfMetrics.team.awayCount} away`
                                : 'Live status loading'}
                            </span>
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                            <span>{teamAggregate.activeStaffCount} active in {periodDescription}</span>
                          </span>
                          <span style={{ color: 'var(--border-input)' }}>•</span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                            <span>
                              {teamAggregate.lastActiveAt > 0
                                ? `Last active ${formatCompactRelativeTime(teamAggregate.lastActiveAt, todayStartMs)}`
                                : 'No recent activity'}
                            </span>
                          </span>
                        </>
                      )
                    ) : (
                      <>
                        {selectedStaffObj?.email && (
                          <a
                            href={`mailto:${selectedStaffObj.email}`}
                            className="inline-flex items-center gap-1.5 hover:underline truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <Mail className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                            <span className="truncate">{selectedStaffObj.email}</span>
                          </a>
                        )}

                        {selectedStaffObj?.email && (
                          <span style={{ color: 'var(--border-input)' }}>•</span>
                        )}

                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                          <span>
                            {Math.max(isOperationGroup ? 0 : selectedStaffObj?.lastActiveAt || 0, selectedPerfStats?.lastSeenAt || 0) > 0
                              ? `Last seen ${formatCompactRelativeTime(
                                  Math.max(isOperationGroup ? 0 : selectedStaffObj?.lastActiveAt || 0, selectedPerfStats?.lastSeenAt || 0),
                                  todayStartMs
                                )}`
                              : 'No recent activity'}
                          </span>
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Mobile button to open right-side Agents drawer on small screens */}
              <button
                type="button"
                onClick={() => setMobileAgentsOpen(true)}
                className="md:hidden self-start min-h-[38px] px-3 text-[11px] font-semibold rounded-[8px] flex items-center gap-1.5 cursor-pointer shrink-0"
                style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)', color: 'var(--text-primary)' }}
              >
                <Users className="w-3.5 h-3.5" />
                {activeGroupMeta.label} ({staffList.length})
              </button>
            </div>

            {/* Date Filter Strip */}
            <div
              className="mt-5 pt-4 flex flex-wrap items-center justify-between gap-2.5"
              style={{ borderTop: '1px solid var(--border-main)' }}
            >
              {/* Quick Date Presets */}
              <div
                className="flex items-center gap-1 p-1 rounded-xl flex-wrap"
                style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)' }}
              >
                {[
                  { id: 'all', label: 'All Time', active: filterMode === 'all', onClick: goAllTime },
                  { id: 'today', label: 'Today', active: isToday, onClick: goToday },
                  { id: 'yesterday', label: 'Yesterday', active: isYesterday, onClick: goYesterday },
                  { id: 'this_week', label: 'This Week', active: isThisWeek, onClick: goThisWeek },
                  { id: 'last_week', label: 'Last Week', active: isLastWeek, onClick: goLastWeek },
                  { id: 'range', label: 'Custom', active: filterMode === 'range', onClick: goCustomRange },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={preset.onClick}
                    className="h-[26px] px-2.5 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer"
                    style={
                      preset.active
                        ? { background: 'var(--text-primary)', color: 'var(--bg-card)' }
                        : { background: 'transparent', color: 'var(--text-secondary)' }
                    }
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Date Stepper / Date Picker / Custom Range Inputs */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {filterMode === 'all' ? (
                  <span
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 h-[28px] rounded-[7px]"
                    style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
                  >
                    <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    Showing all dates
                  </span>
                ) : filterMode === 'range' ? (
                  <>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        From
                      </span>
                      <input
                        type="date"
                        value={customStartDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val) return;
                          setCustomStartDate(val);
                          if (val > customEndDate) setCustomEndDate(val);
                          resetPagedWindows();
                        }}
                        className="h-[28px] text-[11px] font-medium rounded-[7px] px-2 outline-none cursor-pointer transition-colors"
                        style={{
                          background: 'var(--bg-pill)',
                          border: '1px solid var(--border-input)',
                          color: 'var(--text-primary)',
                        }}
                        aria-label="Start date"
                        title="Range start date"
                      />
                      <ArrowRight className="w-3 h-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        To
                      </span>
                      <input
                        type="date"
                        value={customEndDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val) return;
                          setCustomEndDate(val);
                          if (val < customStartDate) setCustomStartDate(val);
                          resetPagedWindows();
                        }}
                        className="h-[28px] text-[11px] font-medium rounded-[7px] px-2 outline-none cursor-pointer transition-colors"
                        style={{
                          background: 'var(--bg-pill)',
                          border: '1px solid var(--border-input)',
                          color: 'var(--text-primary)',
                        }}
                        aria-label="End date"
                        title="Range end date"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => stepPeriod(-1)}
                      className="h-[28px] w-[28px] flex items-center justify-center rounded-[7px] transition-colors cursor-pointer hover:opacity-80"
                      style={{
                        background: 'var(--bg-pill)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-secondary)',
                      }}
                      title={filterMode === 'day' ? 'Previous Day' : 'Previous Week'}
                      aria-label={filterMode === 'day' ? 'Previous Day' : 'Previous Week'}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>

                    <div
                      className="h-[28px] px-2.5 flex items-center gap-1.5 text-[11px] font-semibold rounded-[7px]"
                      style={{
                        background: 'var(--bg-pill)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-primary)',
                      }}
                      title={periodDescription}
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                      <span className="whitespace-nowrap">
                        {filterMode === 'day' ? formatDayLabel(dayStart) : formatRangeLabel(weekStart, weekEnd)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => stepPeriod(1)}
                      className="h-[28px] w-[28px] flex items-center justify-center rounded-[7px] transition-colors cursor-pointer hover:opacity-80"
                      style={{
                        background: 'var(--bg-pill)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-secondary)',
                      }}
                      title={filterMode === 'day' ? 'Next Day' : 'Next Week'}
                      aria-label={filterMode === 'day' ? 'Next Day' : 'Next Week'}
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    <input
                      type="date"
                      value={isoDate(currentDate)}
                      onChange={(e) => {
                        if (e.target.value) {
                          setCurrentDate(parseIsoInputDate(e.target.value, todayStart));
                          resetPagedWindows();
                        }
                      }}
                      className="h-[28px] text-[11px] font-medium rounded-[7px] px-2 outline-none cursor-pointer transition-colors"
                      style={{
                        background: 'var(--bg-pill)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-primary)',
                      }}
                      title={filterMode === 'day' ? 'Jump to date' : 'Jump to week containing date'}
                      aria-label="Pick date"
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── TABS & STREAM CONTROLS (Moved down below the card, sticky) ── */}
        <div
          className="sticky top-0 z-20 px-5 sm:px-7 lg:px-8 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 flex-wrap shrink-0"
          style={{
            background: 'var(--bg-page)',
            borderBottom: '1px solid var(--border-main)',
          }}
        >
          {/* Left: Navigation Tabs (Operation focuses strictly on CRM Online & Screen Time) */}
          {isOperationGroup ? (
            <div className="flex items-center gap-2.5 flex-wrap min-w-0">
              <div
                className="inline-flex items-center gap-2 min-h-[34px] sm:h-[32px] px-3.5 text-[12px] font-semibold rounded-xl shrink-0"
                style={{
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-input)',
                }}
              >
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span>CRM Online &amp; Screen Time</span>
              </div>
              <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Operation Inbox chats are excluded from Team Activities.
              </span>
            </div>
          ) : (
          <div
            className="flex items-center gap-1 p-1 rounded-xl shrink-0 overflow-x-auto max-w-full"
            style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)', WebkitOverflowScrolling: 'touch' }}
          >
            <button
              type="button"
              onClick={() => handleMainTabChange('timeline')}
              className="min-h-[34px] sm:h-[30px] px-3.5 text-[12px] font-semibold rounded-lg flex items-center gap-2 cursor-pointer transition-all shrink-0 whitespace-nowrap"
              style={
                effectiveMainTab === 'timeline'
                  ? { background: 'var(--bg-card)', color: 'var(--text-primary)', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }
                  : { background: 'transparent', color: 'var(--text-secondary)' }
              }
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Timeline</span>
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                style={{
                  background: effectiveMainTab === 'timeline' ? 'var(--bg-pill)' : 'transparent',
                  color: effectiveMainTab === 'timeline' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  border: effectiveMainTab === 'timeline' ? '1px solid var(--border-input)' : 'none',
                }}
              >
                {timelineRefs.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleMainTabChange('funnel')}
              className="min-h-[34px] sm:h-[30px] px-3.5 text-[12px] font-semibold rounded-lg flex items-center gap-2 cursor-pointer transition-all shrink-0 whitespace-nowrap"
              style={
                effectiveMainTab === 'funnel'
                  ? { background: 'var(--bg-card)', color: 'var(--text-primary)', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }
                  : { background: 'transparent', color: 'var(--text-secondary)' }
              }
            >
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              <span>Conversion Funnel</span>
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                style={{
                  background: effectiveMainTab === 'funnel' ? 'var(--bg-pill)' : 'transparent',
                  color: effectiveMainTab === 'funnel' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  border: effectiveMainTab === 'funnel' ? '1px solid var(--border-input)' : 'none',
                }}
              >
                {funnelCalcs.overallWinRate}% Win Rate
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleMainTabChange('leads')}
              className="min-h-[34px] sm:h-[30px] px-3.5 text-[12px] font-semibold rounded-lg flex items-center gap-2 cursor-pointer transition-all shrink-0 whitespace-nowrap"
              style={
                effectiveMainTab === 'leads'
                  ? { background: 'var(--bg-card)', color: 'var(--text-primary)', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }
                  : { background: 'transparent', color: 'var(--text-secondary)' }
              }
            >
              <Users className="w-3.5 h-3.5" />
              <span>Assigned Leads</span>
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                style={{
                  background: effectiveMainTab === 'leads' ? 'var(--bg-pill)' : 'transparent',
                  color: effectiveMainTab === 'leads' ? 'var(--text-primary)' : 'var(--text-secondary)',
                  border: effectiveMainTab === 'leads' ? '1px solid var(--border-input)' : 'none',
                }}
              >
                {agentAssignedLeads.length}
              </span>
            </button>

            {(() => {
              const scopePerf = isAllAgents ? perfMetrics?.team : selectedPerfStats;
              const badgeReplyMs = pickHeadlineDurationMs(
                scopePerf?.medianReplyMs,
                scopePerf?.avgReplyMs
              );
              const badgeText = !perfUnsupported && badgeReplyMs !== null
                ? formatResponseDuration(badgeReplyMs)
                : !perfUnsupported && scopePerf && scopePerf.activeMs > 0
                  ? formatOnlineDuration(scopePerf.activeMs)
                  : null;
              return (
                <button
                  type="button"
                  onClick={() => handleMainTabChange('response')}
                  className="min-h-[34px] sm:h-[30px] px-3.5 text-[12px] font-semibold rounded-lg flex items-center gap-2 cursor-pointer transition-all shrink-0 whitespace-nowrap"
                  style={
                    effectiveMainTab === 'response'
                      ? { background: 'var(--bg-card)', color: 'var(--text-primary)', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }
                      : { background: 'transparent', color: 'var(--text-secondary)' }
                  }
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Response Time</span>
                  {badgeText && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                      style={{
                        background: effectiveMainTab === 'response' ? 'var(--bg-pill)' : 'transparent',
                        color: effectiveMainTab === 'response' ? 'var(--text-primary)' : 'var(--text-secondary)',
                        border: effectiveMainTab === 'response' ? '1px solid var(--border-input)' : 'none',
                      }}
                    >
                      {badgeText}
                    </span>
                  )}
                </button>
              );
            })()}
          </div>
          )}

          {/* Right: Active Date Pill + Presentation Toggle + Agent Filter + Search */}
          <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto min-w-0 max-w-full">
            {filterMode !== 'all' && (
              <div
                className="h-[28px] pl-2.5 pr-1.5 rounded-[7px] flex items-center gap-1.5 text-[11px] font-semibold shrink-0"
                style={{
                  background: 'var(--bg-pill)',
                  border: '1px solid var(--border-input)',
                  color: 'var(--text-primary)',
                }}
                title={`Filtered by date: ${periodDescription}`}
              >
                <Calendar className="w-3 h-3 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                <span className="max-w-[165px] truncate">{periodDescription}</span>
                <button
                  type="button"
                  onClick={goAllTime}
                  className="p-0.5 rounded hover:opacity-70 cursor-pointer"
                  title="Clear date filter (show All Time)"
                  aria-label="Clear date filter"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {effectiveMainTab === 'timeline' && (
              <div
                className="flex items-center gap-0.5 p-0.5 rounded-[7px] shrink-0"
                style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)' }}
              >
                <button
                  type="button"
                  onClick={() => handleFeedViewStyleChange('timeline')}
                  className="h-[26px] px-2.5 text-[11px] font-semibold rounded-[5px] flex items-center gap-1 cursor-pointer transition-colors"
                  style={
                    feedViewStyle === 'timeline'
                      ? { background: 'var(--bg-card)', color: 'var(--text-primary)', boxShadow: '0 1px 2px rgba(0,0,0,0.06)' }
                      : { background: 'transparent', color: 'var(--text-secondary)' }
                  }
                  title="Timeline storytelling view"
                >
                  <GitCommit className="w-3 h-3 text-[var(--text-secondary)]" />
                  Timeline
                </button>
                <button
                  type="button"
                  onClick={() => handleFeedViewStyleChange('compact')}
                  className="h-[26px] px-2.5 text-[11px] font-semibold rounded-[5px] flex items-center gap-1 cursor-pointer transition-colors"
                  style={
                    feedViewStyle === 'compact'
                      ? { background: 'var(--bg-card)', color: 'var(--text-primary)', boxShadow: '0 1px 2px rgba(0,0,0,0.06)' }
                      : { background: 'transparent', color: 'var(--text-secondary)' }
                  }
                  title="Compact scanning view"
                >
                  <List className="w-3 h-3" />
                  Compact
                </button>
              </div>
            )}

            {effectiveMainTab === 'leads' && isAllAgents && (
              <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0 max-w-full">
                <label
                  htmlFor="assigned-leads-agent-filter"
                  className="text-[10px] font-bold uppercase tracking-wider shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Agent
                </label>
                <select
                  id="assigned-leads-agent-filter"
                  value={selectedLeadsAgentValue}
                  onChange={(e) => handleLeadsAgentFilterChange(e.target.value)}
                  aria-label="Filter assigned leads by agent"
                  className="flex-1 sm:flex-initial min-w-0 max-w-full sm:max-w-[200px] h-11 sm:h-7 px-2.5 text-base sm:text-[11px] font-medium rounded-lg outline-none cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]"
                  style={{
                    background: selectedLeadsAgentValue !== 'all' ? 'var(--bg-selected)' : 'var(--bg-card)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="all">All agents ({assignedLeadsAgentPool.total})</option>
                  {assignedLeadsAgentPool.options.map((opt) => (
                    <option key={opt.name} value={opt.name}>
                      {opt.name} ({opt.count})
                    </option>
                  ))}
                </select>
                {selectedLeadsAgentValue !== 'all' && (
                  <button
                    type="button"
                    onClick={() => handleLeadsAgentFilterChange('all')}
                    aria-label="Clear agent filter"
                    title="Show all agents"
                    className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:h-7 sm:w-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors hover:opacity-80 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]"
                    style={{
                      background: 'var(--bg-pill)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <X className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  </button>
                )}
              </div>
            )}

            {(effectiveMainTab === 'timeline' || effectiveMainTab === 'leads') && (
              <div className="relative w-full sm:w-56 max-w-full min-w-0">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={activitySearch}
                  onChange={(e) => handleActivitySearchChange(e.target.value)}
                  placeholder={
                    effectiveMainTab === 'timeline'
                      ? isAllAgents
                        ? 'Search event, lead, staff...'
                        : 'Search event, lead...'
                      : isAllAgents && selectedLeadsAgentValue === 'all'
                      ? 'Search lead, phone, staff...'
                      : 'Search lead, phone...'
                  }
                  className="w-full h-[28px] pl-8 pr-6 text-[11px] rounded-[7px] outline-none transition-colors"
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-primary)',
                  }}
                />
                {activitySearch && (
                  <button
                    type="button"
                    onClick={() => handleActivitySearchChange('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Content Body (Full Width: Timeline Stream OR Conversion Funnel OR Assigned Leads) ── */}
        <div className="flex-1 px-5 sm:px-7 lg:px-8 py-6">
          {loading ? (
            <TimelineSkeleton />
          ) : effectiveMainTab === 'timeline' ? (
                groupedActivities.length === 0 ? (
                  <div
                    className="w-full rounded-2xl p-12 text-center"
                    style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                  >
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-3"
                      style={{ background: 'var(--bg-pill)', color: 'var(--text-muted)' }}
                    >
                      <Clock className="w-5 h-5" />
                    </div>
                    <p className="text-[14px] font-bold" style={{ color: 'var(--text-primary)' }}>
                      No activities recorded
                    </p>
                    <p className="text-[12px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                      No actions recorded for {isAllAgents ? 'the team' : selectedStaffObj?.name || effectiveAgent || 'this staff member'} in {periodDescription}.
                    </p>
                    {filterMode !== 'all' && (
                      <button
                        type="button"
                        onClick={goAllTime}
                        className="mt-4 text-[11px] font-semibold px-3 py-1.5 rounded-[6px] cursor-pointer inline-flex items-center gap-1"
                        style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)', color: 'var(--text-primary)' }}
                      >
                        View All Time Operations
                      </button>
                    )}
                  </div>
                ) : feedViewStyle === 'timeline' ? (
                  /* ── 1. TIMELINE FEED: Incremental Windowed Stream ── */
                  <div className="w-full space-y-8">
                {groupedActivities.map((group) => (
                  <div key={group.dateKey}>
                    {/* Day Group Header */}
                    <div className="flex items-center gap-3 mb-5">
                      <span
                        className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md"
                        style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)', border: '1px solid var(--border-input)' }}
                      >
                        {group.label}
                      </span>
                      <div className="h-[1px] flex-1" style={{ background: 'var(--border-main)' }} />
                      <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                        {group.items.length} {group.items.length === 1 ? 'event' : 'events'}
                      </span>
                    </div>

                    {/* Timeline Node Thread */}
                    <div className="space-y-4 pl-1 sm:pl-2">
                      {group.items.map((act) => (
                        <TimelineEventCard
                          key={act.id}
                          act={act}
                          showActor={isAllAgents}
                          onOpenChat={handleOpenChatWithPreserve}
                          onOpenSource={handleOpenTimelineSource}
                          onSelectAgent={handleSelectAgent}
                        />
                      ))}
                    </div>
                  </div>
                ))}

                <div
                  ref={timelineSentinelRef}
                  className="pt-2 pb-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span>
                    Showing {displayedActivities.length} of {visibleTimelineRefs.length}{' '}
                    {visibleTimelineRefs.length === 1 ? 'event' : 'events'}
                  </span>
                  {hasMoreTimeline && (
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleTimelineCount((prev) =>
                          Math.min(prev + TIMELINE_BATCH_SIZE, visibleTimelineRefs.length)
                        )
                      }
                      className="h-8 px-3.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                      style={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      Show {Math.min(TIMELINE_BATCH_SIZE, visibleTimelineRefs.length - visibleTimelineCount)} more (
                      {visibleTimelineRefs.length - visibleTimelineCount} remaining)
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* ── 2. COMPACT STREAM: Borderless, High-Density Scanning View (Full Width) ── */
              <div className="w-full space-y-4">
                <div
                  className="w-full rounded-xl overflow-hidden shadow-xs"
                  style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                >
                  {groupedActivities.map((group, groupIdx) => (
                    <div key={group.dateKey}>
                      {/* Compact Section Divider */}
                      <div
                        className="px-4 py-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider"
                        style={{
                          background: 'var(--bg-table-header)',
                          color: 'var(--text-secondary)',
                          borderTop: groupIdx > 0 ? '1px solid var(--border-main)' : undefined,
                        }}
                      >
                        <span>{group.label}</span>
                        <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                          {group.items.length} events
                        </span>
                      </div>

                      <div className="divide-y" style={{ borderColor: 'var(--border-main)' }}>
                        {group.items.map((act) => (
                          <CompactEventRow
                            key={act.id}
                            act={act}
                            showActor={isAllAgents}
                            onOpenChat={handleOpenChatWithPreserve}
                            onOpenSource={handleOpenTimelineSource}
                            onSelectAgent={handleSelectAgent}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  ref={timelineSentinelRef}
                  className="pb-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span>
                    Showing {displayedActivities.length} of {visibleTimelineRefs.length}{' '}
                    {visibleTimelineRefs.length === 1 ? 'event' : 'events'}
                  </span>
                  {hasMoreTimeline && (
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleTimelineCount((prev) =>
                          Math.min(prev + TIMELINE_BATCH_SIZE, visibleTimelineRefs.length)
                        )
                      }
                      className="h-8 px-3.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                      style={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      Show {Math.min(TIMELINE_BATCH_SIZE, visibleTimelineRefs.length - visibleTimelineCount)} more (
                      {visibleTimelineRefs.length - visibleTimelineCount} remaining)
                    </button>
                  )}
                </div>
              </div>
            )
          ) : effectiveMainTab === 'funnel' ? (
            /* ── CONVERSION FUNNEL & REVENUE VIEW (Minimal, Normal & Highly Useful) ── */
            <div className="w-full space-y-5">
              {(() => {
                const {
                  leads,
                  booked,
                  attended,
                  enrolled,
                  cash,
                  bookingRateStr,
                  showRateStr,
                  closeRateStr,
                  overallWinRate,
                  avgPerStudent,
                } = funnelCalcs;

                const { stages, channels, total: breakdownTotal } = agentPipelineBreakdown;

                return (
                  <>
                    {/* 1. Core Performance Metrics Grid (5 Clean Minimal Cards — Click Any Card to Audit) */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-3.5">
                      {/* Metric 1: Total Leads */}
                      <button
                        type="button"
                        onClick={() => setAuditTarget({ metric: 'leads' })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 group shadow-xs flex flex-col justify-between"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                        title="Audit how Assigned Leads are counted"
                      >
                        <div>
                          <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            <span className="uppercase tracking-wider">Assigned Leads</span>
                            <Users className="w-3.5 h-3.5" />
                          </div>
                          <div className="text-[26px] font-bold mt-1.5 tracking-tight" style={{ color: 'var(--text-primary)' }}>
                            {leads}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                            {filterMode === 'all' ? 'All assigned leads' : `Created ${periodDescription}`}
                          </p>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                            Audit
                            <ChevronRight className="w-3 h-3" />
                          </span>
                        </div>
                      </button>

                      {/* Metric 2: Auditions Booked */}
                      <button
                        type="button"
                        onClick={() => setAuditTarget({ metric: 'booked' })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 group shadow-xs flex flex-col justify-between"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                        title="Audit why Booked equals this count"
                      >
                        <div>
                          <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            <span className="uppercase tracking-wider">Booked</span>
                            <Calendar className="w-3.5 h-3.5" />
                          </div>
                          <div className="text-[26px] font-bold mt-1.5 tracking-tight" style={{ color: 'var(--text-primary)' }}>
                            {booked}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>{bookingRateStr}%</strong> booking rate
                          </p>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-500 shrink-0">
                            Audit
                            <ChevronRight className="w-3 h-3" />
                          </span>
                        </div>
                      </button>

                      {/* Metric 3: Auditions Attended */}
                      <button
                        type="button"
                        onClick={() => setAuditTarget({ metric: 'attended' })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 group shadow-xs flex flex-col justify-between"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                        title="Audit why Attended equals this count"
                      >
                        <div>
                          <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            <span className="uppercase tracking-wider">Attended</span>
                            <UserCheck className="w-3.5 h-3.5" />
                          </div>
                          <div className="text-[26px] font-bold mt-1.5 tracking-tight" style={{ color: 'var(--text-primary)' }}>
                            {attended}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>{showRateStr}%</strong> show-up rate
                          </p>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-teal-500 shrink-0">
                            Audit
                            <ChevronRight className="w-3 h-3" />
                          </span>
                        </div>
                      </button>

                      {/* Metric 4: Enrolled Students */}
                      <button
                        type="button"
                        onClick={() => setAuditTarget({ metric: 'enrolled' })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 group shadow-xs flex flex-col justify-between"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                        title="Audit why Enrolled equals this count"
                      >
                        <div>
                          <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            <span className="uppercase tracking-wider">Enrolled</span>
                            <Award className="w-3.5 h-3.5" />
                          </div>
                          <div className="text-[26px] font-bold mt-1.5 tracking-tight" style={{ color: 'var(--text-primary)' }}>
                            {enrolled}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>{closeRateStr}%</strong> close ({overallWinRate}% win)
                          </p>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-500 shrink-0">
                            Audit
                            <ChevronRight className="w-3 h-3" />
                          </span>
                        </div>
                      </button>

                      {/* Metric 5: Cash Collected */}
                      <button
                        type="button"
                        onClick={() => setAuditTarget({ metric: 'cash' })}
                        className="p-4 rounded-xl text-left w-full cursor-pointer transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 group shadow-xs col-span-2 sm:col-span-1 flex flex-col justify-between"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                        title="Audit Revenue collections lead by lead"
                      >
                        <div>
                          <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                            <span className="uppercase tracking-wider">Revenue</span>
                            <Banknote className="w-3.5 h-3.5" />
                          </div>
                          <div className="text-[26px] font-bold mt-1.5 tracking-tight flex items-baseline gap-1" style={{ color: 'var(--text-primary)' }}>
                            <span>{cash.toLocaleString()}</span>
                            <span className="text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>SAR</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                            {enrolled > 0 ? `${avgPerStudent.toLocaleString()} SAR / student` : 'Direct collections'}
                          </p>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-500 shrink-0">
                            Audit
                            <ChevronRight className="w-3 h-3" />
                          </span>
                        </div>
                      </button>
                    </div>

                    {/* 2. Clean Conversion Funnel Journey (Stepped Progress) */}
                    <div
                      className="p-5 sm:p-6 rounded-xl shadow-xs"
                      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                    >
                      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                        <div>
                          <h3 className="text-[14px] font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                            Conversion Funnel Journey
                          </h3>
                          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                            Step-by-step conversion from assigned lead to enrolled student
                          </p>
                        </div>
                        <span
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5"
                          style={{
                            background: 'var(--bg-pill)',
                            border: '1px solid var(--border-input)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          Overall Win Rate: <strong className="text-emerald-500">{overallWinRate}%</strong>
                        </span>
                      </div>

                      {/* 4 Stepped Funnel Boxes */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {/* Step 1: Leads Pool */}
                        <button
                          type="button"
                          onClick={() => setAuditTarget({ metric: 'leads' })}
                          className="p-4 rounded-xl flex flex-col justify-between text-left w-full cursor-pointer transition-all hover:border-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)' }}
                          title="Audit Leads Pool"
                        >
                          <div>
                            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              <span className="font-semibold uppercase tracking-wider text-[10px]">1. Leads Pool</span>
                              <span className="text-[10px] font-bold">100%</span>
                            </div>
                            <div className="text-[24px] font-bold mt-1 tracking-tight" style={{ color: 'var(--text-primary)' }}>
                              {leads}
                            </div>
                          </div>
                          <div className="mt-3">
                            <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                              <div className="h-full rounded-full bg-[var(--text-primary)]" style={{ width: '100%' }} />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[10px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
                              <span className="truncate">Total assigned pool</span>
                              <span className="inline-flex items-center gap-0.5 font-semibold shrink-0" style={{ color: 'var(--text-secondary)' }}>
                                Audit
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            </div>
                          </div>
                        </button>

                        {/* Step 2: Booked Auditions */}
                        <button
                          type="button"
                          onClick={() => setAuditTarget({ metric: 'booked' })}
                          className="p-4 rounded-xl flex flex-col justify-between text-left w-full cursor-pointer transition-all hover:border-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)' }}
                          title="Audit Booked Auditions"
                        >
                          <div>
                            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              <span className="font-semibold uppercase tracking-wider text-[10px]">2. Booked Auditions</span>
                              <span className="text-[10px] font-bold text-blue-500">{bookingRateStr}%</span>
                            </div>
                            <div className="text-[24px] font-bold mt-1 tracking-tight" style={{ color: 'var(--text-primary)' }}>
                              {booked}
                            </div>
                          </div>
                          <div className="mt-3">
                            <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-500 transition-all"
                                style={{ width: `${Math.min(100, Math.max(booked > 0 ? 6 : 0, (booked / (leads || 1)) * 100))}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[10px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
                              <span className="truncate">{leads > 0 ? `${bookingRateStr}% of assigned leads` : `${booked} booked`}</span>
                              <span className="inline-flex items-center gap-0.5 font-semibold text-blue-500 shrink-0">
                                Audit
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            </div>
                          </div>
                        </button>

                        {/* Step 3: Attended Auditions */}
                        <button
                          type="button"
                          onClick={() => setAuditTarget({ metric: 'attended' })}
                          className="p-4 rounded-xl flex flex-col justify-between text-left w-full cursor-pointer transition-all hover:border-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)' }}
                          title="Audit Attended Auditions"
                        >
                          <div>
                            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              <span className="font-semibold uppercase tracking-wider text-[10px]">3. Attended</span>
                              <span className="text-[10px] font-bold text-teal-500">{showRateStr}%</span>
                            </div>
                            <div className="text-[24px] font-bold mt-1 tracking-tight" style={{ color: 'var(--text-primary)' }}>
                              {attended}
                            </div>
                          </div>
                          <div className="mt-3">
                            <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-teal-500 transition-all"
                                style={{ width: `${Math.min(100, Math.max(attended > 0 ? 6 : 0, (attended / (booked || 1)) * 100))}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[10px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
                              <span className="truncate">{booked > 0 ? `${showRateStr}% show-up rate` : `${attended} attended`}</span>
                              <span className="inline-flex items-center gap-0.5 font-semibold text-teal-500 shrink-0">
                                Audit
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            </div>
                          </div>
                        </button>

                        {/* Step 4: Enrolled Students */}
                        <button
                          type="button"
                          onClick={() => setAuditTarget({ metric: 'enrolled' })}
                          className="p-4 rounded-xl flex flex-col justify-between text-left w-full cursor-pointer transition-all hover:border-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)' }}
                          title="Audit Enrolled Students"
                        >
                          <div>
                            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              <span className="font-semibold uppercase tracking-wider text-[10px]">4. Enrolled Students</span>
                              <span className="text-[10px] font-bold text-emerald-500">{closeRateStr}%</span>
                            </div>
                            <div className="text-[24px] font-bold mt-1 tracking-tight" style={{ color: 'var(--text-primary)' }}>
                              {enrolled}
                            </div>
                          </div>
                          <div className="mt-3">
                            <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all"
                                style={{ width: `${Math.min(100, Math.max(enrolled > 0 ? 6 : 0, (enrolled / (attended || booked || 1)) * 100))}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[10px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
                              <span className="truncate">{attended > 0 ? `${closeRateStr}% closing conversion` : `${enrolled} enrolled`}</span>
                              <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-500 shrink-0">
                                Audit
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            </div>
                          </div>
                        </button>
                      </div>
                    </div>

                    {/* 3. Highly Useful Actionable Breakdowns: Current Stages & Acquisition Channels */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Left: Pipeline Stage Distribution */}
                      <div
                        className="p-5 sm:p-6 rounded-xl shadow-xs flex flex-col justify-between"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <div>
                              <h3 className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                                Current Pipeline Distribution
                              </h3>
                              <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                                Where {breakdownTotal} {breakdownTotal === 1 ? 'lead stands' : 'leads stand'} ({periodDescription})
                              </p>
                            </div>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}>
                              {stages.length} active stages
                            </span>
                          </div>

                          {/* Multi-color Proportional Progress Bar */}
                          {stages.length > 0 && (
                            <div className="h-2 w-full rounded-full overflow-hidden flex bg-black/5 dark:bg-white/5 my-3.5">
                              {stages.map((st) => (
                                <div
                                  key={st.stage}
                                  className="h-full first:rounded-l-full last:rounded-r-full"
                                  style={{
                                    width: `${st.percentage}%`,
                                    background: getStageColor(st.stage),
                                  }}
                                  title={`${st.stage}: ${st.count} leads (${st.percentage}%)`}
                                />
                              ))}
                            </div>
                          )}

                          {/* Stage List Grid */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                            {stages.map((st) => (
                              <button
                                key={st.stage}
                                type="button"
                                onClick={() => setAuditTarget({ metric: 'stage', stage: st.stage })}
                                className="w-full min-h-[44px] p-2.5 rounded-lg flex items-center justify-between gap-1.5 cursor-pointer hover:opacity-85 transition-opacity text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                style={getStageBadgeStyle(st.stage)}
                                title={`Audit ${st.stage} stage leads`}
                              >
                                <span className="text-[11px] font-semibold truncate">{st.stage}</span>
                                <span className="inline-flex items-center gap-0.5 text-[11px] font-bold shrink-0">
                                  {st.count}
                                  <ChevronRight className="w-3 h-3 opacity-75" />
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {(() => {
                          const waitingCount = isAllAgents
                            ? teamAggregate.waitingReplyCount
                            : selectedStaffObj?.waitingReplyCount || 0;
                          if (waitingCount <= 0) return null;
                          return (
                            <div
                              className="mt-4 pt-3 flex items-center justify-between gap-2 text-[11px]"
                              style={{ borderTop: '1px solid var(--border-main)', color: 'var(--text-secondary)' }}
                            >
                              <button
                                type="button"
                                onClick={() => setAuditTarget({ metric: 'awaiting_reply' })}
                                className="inline-flex items-center gap-1.5 text-amber-500 font-semibold hover:underline cursor-pointer py-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                title="Audit leads currently awaiting reply"
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                <span>{waitingCount} leads awaiting reply</span>
                                <ChevronRight className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMainTabChange('leads')}
                                className="text-[11px] font-semibold text-[var(--text-primary)] hover:underline cursor-pointer py-1.5"
                              >
                                Review in leads →
                              </button>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Right: Lead Channels & Operational Activity */}
                      <div
                        className="p-5 sm:p-6 rounded-xl shadow-xs flex flex-col justify-between"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <div>
                              <h3 className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                                Lead Channels & Source Mix
                              </h3>
                              <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                                Volume breakdown across inbound messaging channels
                              </p>
                            </div>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}>
                              {channels.length} channels
                            </span>
                          </div>

                          {/* Channels Stack */}
                          <div className="space-y-4 my-3.5">
                            {channels.length === 0 ? (
                              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>No channel data available.</p>
                            ) : (
                              channels.map((ch) => {
                                const channelColor = getChannelColor(ch.channel);
                                return (
                                  <button
                                    key={ch.channel}
                                    type="button"
                                    onClick={() => setAuditTarget({ metric: 'channel', channel: ch.channel })}
                                    className="w-full text-left space-y-1.5 px-2.5 py-2 rounded-lg transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                                    title={`Audit ${ch.channel} channel leads`}
                                  >
                                    <div className="flex items-center justify-between text-[12px] font-medium">
                                      <span style={{ color: 'var(--text-primary)' }}>{ch.channel}</span>
                                      <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                                        <span>
                                          {ch.count} leads ({ch.percentage}%)
                                        </span>
                                        <ChevronRight className="w-3.5 h-3.5 opacity-70" />
                                      </span>
                                    </div>
                                    <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg-pill)' }}>
                                      <div
                                        className="h-full rounded-full transition-all"
                                        style={{
                                          width: `${ch.percentage}%`,
                                          background: channelColor,
                                        }}
                                      />
                                    </div>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>

                        {/* Agent Quick Activity Footnote */}
                        <div
                          className="mt-4 pt-3 flex items-center justify-between text-[11px]"
                          style={{ borderTop: '1px solid var(--border-main)', color: 'var(--text-secondary)' }}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Activity className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                            Total actions logged: <strong style={{ color: 'var(--text-primary)' }}>{timelineRefs.length}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleMainTabChange('timeline')}
                            className="text-[11px] font-semibold text-[var(--text-primary)] hover:underline cursor-pointer"
                          >
                            View timeline stream →
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 4. Team-wide Per-Agent Comparison Breakdown (only in All Agents mode) */}
                    {isAllAgents && staffList.length > 0 && (
                      <div
                        className="rounded-xl overflow-hidden shadow-xs"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                      >
                        <div
                          className="px-5 py-4 flex flex-wrap items-center justify-between gap-2"
                          style={{ borderBottom: '1px solid var(--border-main)' }}
                        >
                          <div>
                            <h3 className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                              {isAdmissionsGroup ? 'Admissions Performance Breakdown' : 'Other Roles Breakdown'}
                            </h3>
                            <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                              Comparing {staffList.length} {isAdmissionsGroup ? 'Chairman & Admissions' : 'Other Roles'} staff ({periodDescription})
                            </p>
                          </div>
                          <span
                            className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full"
                            style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
                          >
                            Select a name to inspect · click a number to audit
                          </span>
                        </div>
                        {/* Mobile Stacked Comparison Cards */}
                        <div className="sm:hidden divide-y" style={{ borderColor: 'var(--border-main)' }}>
                          {staffList.map((st) => {
                            const stCounts = funnelCohort.byAgent.get(st.name.toLowerCase());
                            const stPerf = perfByNameLower.get(st.name.toLowerCase());
                            const statusMeta = getPresenceStatusMeta(stPerf?.status);
                            const stLeads = stCounts?.leads || 0;
                            const stBooked = stCounts?.booked || 0;
                            const stEnrolled = stCounts?.enrolled || 0;
                            const stCash = stCounts?.cash || 0;

                            return (
                              <div key={`${st.name}_card`} className="p-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => handleSelectAgent(st.name)}
                                      className="text-sm font-semibold truncate hover:underline text-left"
                                      style={{ color: 'var(--text-primary)' }}
                                    >
                                      {st.name}
                                    </button>
                                    {!st.active ? (
                                      <span
                                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                                        style={{ background: 'var(--bg-pill)', color: 'var(--text-muted)' }}
                                      >
                                        Deactivated
                                      </span>
                                    ) : stPerf && stPerf.status !== 'offline' ? (
                                      <span
                                        className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                                        style={{
                                          background: statusMeta.bgVar,
                                          color: statusMeta.textVar,
                                          border: `1px solid ${statusMeta.borderVar}`,
                                        }}
                                      >
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: statusMeta.dotVar }} />
                                        {formatPresenceWithScreen(stPerf.status, stPerf.currentScreenLabel)}
                                      </span>
                                    ) : null}
                                  </div>
                                  <span
                                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                                    style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
                                  >
                                    {formatRoleLabel(st.role)}
                                  </span>
                                </div>

                                <div className="grid grid-cols-3 gap-2 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => setResponseAuditTarget({ kind: 'first', agentName: st.name })}
                                    className="p-2 rounded-lg text-left"
                                    style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-main)' }}
                                  >
                                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>First Reply</div>
                                    <div className="font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                                      {formatResponseDuration(pickHeadlineDurationMs(stPerf?.firstResponseMedianMs, stPerf?.firstResponseAvgMs))}
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setResponseAuditTarget({ kind: 'all', agentName: st.name })}
                                    className="p-2 rounded-lg text-left"
                                    style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-main)' }}
                                  >
                                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Median Reply</div>
                                    <div className="font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                                      {formatResponseDuration(pickHeadlineDurationMs(stPerf?.medianReplyMs, stPerf?.avgReplyMs))}
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                    className="p-2 rounded-lg text-left"
                                    style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-main)' }}
                                  >
                                    <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>CRM Online</div>
                                    <div className="font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                                      {stPerf ? formatOnlineDuration(stPerf.activeMs) : '—'}
                                    </div>
                                  </button>
                                </div>

                                <div className="flex items-center justify-between text-[11px] pt-0.5" style={{ color: 'var(--text-secondary)' }}>
                                  <span>{stLeads} leads · {stBooked} booked · {stEnrolled} enrolled</span>
                                  <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                    {stCash.toLocaleString()} SAR
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                          {isAdmissionsGroup &&
                            (otherRolesFunnel.leads > 0 ||
                              otherRolesFunnel.booked > 0 ||
                              otherRolesFunnel.attended > 0 ||
                              otherRolesFunnel.enrolled > 0 ||
                              otherRolesFunnel.cash > 0) && (
                            <div className="p-3.5 space-y-1.5" style={{ background: 'var(--bg-table-alt)' }}>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                                  Other Roles (Director / Finance)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleSelectRoleGroup('other')}
                                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full cursor-pointer hover:underline"
                                  style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
                                >
                                  View group
                                </button>
                              </div>
                              <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                <span>
                                  {otherRolesFunnel.leads} leads · {otherRolesFunnel.booked} booked · {otherRolesFunnel.attended} attended · {otherRolesFunnel.enrolled} enrolled
                                </span>
                                <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                  {otherRolesFunnel.cash.toLocaleString()} SAR
                                </span>
                              </div>
                            </div>
                          )}
                          {isAdmissionsGroup &&
                            (funnelCohort.unassigned.leads > 0 ||
                              funnelCohort.unassigned.booked > 0 ||
                              funnelCohort.unassigned.attended > 0 ||
                              funnelCohort.unassigned.enrolled > 0 ||
                              funnelCohort.unassigned.cash > 0) && (
                            <div className="p-3.5 space-y-1.5" style={{ background: 'var(--bg-table-alt)' }}>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                                  Unassigned / Unattributed
                                </span>
                                <span
                                  className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                                  style={{ background: 'var(--bg-pill)', color: 'var(--text-muted)' }}
                                >
                                  No staff actor
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                <span>
                                  {funnelCohort.unassigned.leads} leads · {funnelCohort.unassigned.booked} booked · {funnelCohort.unassigned.attended} attended · {funnelCohort.unassigned.enrolled} enrolled
                                </span>
                                <span className="font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                  {funnelCohort.unassigned.cash.toLocaleString()} SAR
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="hidden sm:block overflow-x-auto w-full" style={{ WebkitOverflowScrolling: 'touch' }}>
                          <table className="w-full text-left border-collapse min-w-[980px]">
                            <thead
                              className="text-[10px] uppercase tracking-widest font-bold"
                              style={{ background: 'var(--bg-table-header)', color: 'var(--text-secondary)' }}
                            >
                              <tr>
                                <th className="py-2.5 px-4">Staff Member</th>
                                <th className="py-2.5 px-3">Role</th>
                                <th className="py-2.5 px-3 text-right">CRM Online</th>
                                <th className="py-2.5 px-3 text-right">First Response</th>
                                <th className="py-2.5 px-3 text-right">Median Reply</th>
                                <th className="py-2.5 px-3 text-right">Actions</th>
                                <th className="py-2.5 px-3 text-right">Leads</th>
                                <th className="py-2.5 px-3 text-right">Booked</th>
                                <th className="py-2.5 px-3 text-right">Attended / Show %</th>
                                <th className="py-2.5 px-3 text-right">Enrolled / Win %</th>
                                <th className="py-2.5 px-4 text-right">Revenue (SAR)</th>
                              </tr>
                            </thead>
                            <tbody
                              className="text-[12px] divide-y"
                              style={{ color: 'var(--text-primary)', borderColor: 'var(--border-main)' }}
                            >
                              {staffList.map((st, idx) => {
                                // Same milestone-date & actor-attributed summary as the funnel above,
                                // so the rows add up to the Team Total row.
                                const stCounts = funnelCohort.byAgent.get(st.name.toLowerCase());
                                const stPerf = perfByNameLower.get(st.name.toLowerCase());
                                const statusMeta = getPresenceStatusMeta(stPerf?.status);
                                const stLeads = stCounts?.leads || 0;
                                const stBooked = stCounts?.booked || 0;
                                const stAttended = stCounts?.attended || 0;
                                const stEnrolled = stCounts?.enrolled || 0;
                                const stCash = stCounts?.cash || 0;
                                const stShowPct = Math.round(clampRatePct(stAttended, stBooked));
                                const stWinPct = Math.round(clampRatePct(stEnrolled, stLeads));

                                return (
                                  <tr
                                    key={st.name}
                                    className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                                    style={{ background: idx % 2 === 0 ? 'transparent' : 'var(--bg-table-alt)' }}
                                  >
                                    <td className="py-2.5 px-4">
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => handleSelectAgent(st.name)}
                                          className="font-semibold text-left hover:underline cursor-pointer"
                                          style={{ color: 'var(--text-primary)' }}
                                          title={`Inspect ${st.name}`}
                                        >
                                          {st.name}
                                        </button>
                                        {!st.active ? (
                                          <span
                                            className="text-[9px] font-semibold px-1.5 py-0.2 rounded-full shrink-0"
                                            style={{ background: 'var(--bg-pill)', color: 'var(--text-muted)' }}
                                          >
                                            Deactivated
                                          </span>
                                        ) : stPerf && stPerf.status !== 'offline' ? (
                                          <span
                                            className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.2 rounded-full shrink-0"
                                            style={{
                                              background: statusMeta.bgVar,
                                              color: statusMeta.textVar,
                                              border: `1px solid ${statusMeta.borderVar}`,
                                            }}
                                          >
                                            <span
                                              className="w-1.5 h-1.5 rounded-full"
                                              style={{ background: statusMeta.dotVar }}
                                            />
                                            {formatPresenceWithScreen(stPerf.status, stPerf.currentScreenLabel)}
                                          </span>
                                        ) : null}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <span
                                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                        style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
                                      >
                                        {formatRoleLabel(st.role)}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={!stPerf || perfUnsupported}
                                        onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                        className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent disabled:cursor-default cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                                        title={`Inspect ${st.name}'s screen time breakdown`}
                                      >
                                        <span className="font-semibold underline decoration-dotted underline-offset-2" style={{ color: 'var(--text-primary)' }}>
                                          {stPerf ? formatOnlineDuration(stPerf.activeMs) : '—'}
                                        </span>
                                        {stPerf && (stPerf.screens?.[0]?.label || stPerf.connectedMs > 0) && (
                                          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                            {stPerf.screens?.[0]?.label
                                              ? `${stPerf.screens[0].label} (${stPerf.screens[0].activeMs > 0 ? formatOnlineDuration(stPerf.screens[0].activeMs) : 'Visited'})`
                                              : `${formatOnlineDuration(stPerf.connectedMs)} open`}
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={!stPerf || stPerf.firstResponseCount === 0}
                                        onClick={() => setResponseAuditTarget({ kind: 'first', agentName: st.name })}
                                        className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent disabled:cursor-default cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                                        title={`Audit ${st.name}'s first response times`}
                                      >
                                        <span className="font-semibold underline decoration-dotted underline-offset-2">
                                          {formatResponseDuration(pickHeadlineDurationMs(stPerf?.firstResponseMedianMs, stPerf?.firstResponseAvgMs))}
                                        </span>
                                        {stPerf && stPerf.firstResponseCount > 0 && (
                                          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                            avg {formatResponseDuration(stPerf.firstResponseAvgMs)}
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={!stPerf || stPerf.replyTurnsCount === 0}
                                        onClick={() => setResponseAuditTarget({ kind: 'all', agentName: st.name })}
                                        className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent disabled:cursor-default cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)]"
                                        title={`Audit ${st.name}'s reply speed across all turns`}
                                      >
                                        <span className="font-semibold underline decoration-dotted underline-offset-2">
                                          {formatResponseDuration(pickHeadlineDurationMs(stPerf?.medianReplyMs, stPerf?.avgReplyMs))}
                                        </span>
                                        {stPerf && stPerf.replyTurnsCount > 0 && (
                                          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                            {stPerf.replyTurnsCount} replies
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                                      {st.periodActivitiesCount.toLocaleString()}
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                      <button
                                        type="button"
                                        onClick={() => setAuditTarget({ metric: 'leads', agentName: st.name })}
                                        className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                        title={`Audit ${st.name}'s assigned leads`}
                                      >
                                        {stLeads.toLocaleString()}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        onClick={() => setAuditTarget({ metric: 'booked', agentName: st.name })}
                                        className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                        title={`Audit ${st.name}'s booked leads`}
                                      >
                                        {stBooked.toLocaleString()}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        onClick={() => setAuditTarget({ metric: 'attended', agentName: st.name })}
                                        className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                        title={`Audit ${st.name}'s attended leads`}
                                      >
                                        <span>{stAttended.toLocaleString()}</span>
                                        <span className="ml-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                          ({stShowPct}%)
                                        </span>
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        onClick={() => setAuditTarget({ metric: 'enrolled', agentName: st.name })}
                                        className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                        title={`Audit ${st.name}'s enrolled leads`}
                                      >
                                        <span>{stEnrolled.toLocaleString()}</span>
                                        <span className="ml-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                          ({stWinPct}%)
                                        </span>
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                                      <button
                                        type="button"
                                        onClick={() => setAuditTarget({ metric: 'cash', agentName: st.name })}
                                        className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                        title={`Audit ${st.name}'s revenue collections`}
                                      >
                                        {stCash.toLocaleString()}
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                              {isAdmissionsGroup &&
                                (otherRolesFunnel.leads > 0 ||
                                  otherRolesFunnel.booked > 0 ||
                                  otherRolesFunnel.attended > 0 ||
                                  otherRolesFunnel.enrolled > 0 ||
                                  otherRolesFunnel.cash > 0) && (
                                <tr
                                  style={{
                                    borderBottom: '1px solid var(--border-main)',
                                    background: 'var(--bg-table-alt)',
                                  }}
                                >
                                  <td className="py-2.5 px-4">
                                    <div className="flex items-center gap-2">
                                      <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                                        Other Roles (Director / Finance)
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleSelectRoleGroup('other')}
                                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full cursor-pointer hover:underline"
                                        style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
                                      >
                                        View
                                      </button>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>—</span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {otherRolesFunnel.leads.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {otherRolesFunnel.booked.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {otherRolesFunnel.attended.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {otherRolesFunnel.enrolled.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-semibold tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {otherRolesFunnel.cash.toLocaleString()}
                                  </td>
                                </tr>
                              )}
                              {isAdmissionsGroup &&
                                (funnelCohort.unassigned.leads > 0 ||
                                  funnelCohort.unassigned.booked > 0 ||
                                  funnelCohort.unassigned.attended > 0 ||
                                  funnelCohort.unassigned.enrolled > 0 ||
                                  funnelCohort.unassigned.cash > 0) && (
                                <tr
                                  style={{
                                    borderBottom: '1px solid var(--border-main)',
                                    background: 'var(--bg-table-alt)',
                                  }}
                                >
                                  <td className="py-2.5 px-4">
                                    <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                                      Unassigned / Unattributed
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>—</span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-muted)' }}>—</td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {funnelCohort.unassigned.leads.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {funnelCohort.unassigned.booked.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {funnelCohort.unassigned.attended.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {funnelCohort.unassigned.enrolled.toLocaleString()}
                                  </td>
                                  <td className="py-2.5 px-4 text-right font-semibold tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                    {funnelCohort.unassigned.cash.toLocaleString()}
                                  </td>
                                </tr>
                              )}
                            </tbody>
                            <tfoot
                              className="text-[11px] font-bold"
                              style={{
                                background: 'var(--bg-table-header)',
                                borderTop: '1px solid var(--border-main)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <tr>
                                <td className="py-2.5 px-4" colSpan={2}>
                                  {isAdmissionsGroup ? `Admissions Total (${staffList.length} staff)` : `Other Roles Total (${staffList.length} staff)`}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  <button
                                    type="button"
                                    disabled={!perfMetrics || perfUnsupported}
                                    onClick={() => setScreenAuditTarget({})}
                                    className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer disabled:cursor-default"
                                    title="Inspect Team Screen Time Breakdown"
                                  >
                                    {perfMetrics ? formatOnlineDuration(perfMetrics.team.activeMs) : '—'}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() => setResponseAuditTarget({ kind: 'first' })}
                                    className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer"
                                    title="Audit Team First Response Time"
                                  >
                                    {formatResponseDuration(pickHeadlineDurationMs(perfMetrics?.team.firstResponseMedianMs, perfMetrics?.team.firstResponseAvgMs))}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() => setResponseAuditTarget({ kind: 'all' })}
                                    className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer"
                                    title="Audit Team Median Reply Time"
                                  >
                                    {formatResponseDuration(pickHeadlineDurationMs(perfMetrics?.team.medianReplyMs, perfMetrics?.team.avgReplyMs))}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  {teamAggregate.totalActivitiesCount.toLocaleString()}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() => setAuditTarget({ metric: 'leads' })}
                                    className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                    title="Audit Team Total assigned leads"
                                  >
                                    {leads.toLocaleString()}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() => setAuditTarget({ metric: 'booked' })}
                                    className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                    title="Audit Team Total booked leads"
                                  >
                                    {booked.toLocaleString()}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() => setAuditTarget({ metric: 'attended' })}
                                    className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                    title="Audit Team Total attended leads"
                                  >
                                    <span>{attended.toLocaleString()}</span>
                                    <span className="ml-1 text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                                      ({showRateStr}%)
                                    </span>
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() => setAuditTarget({ metric: 'enrolled' })}
                                    className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                    title="Audit Team Total enrolled leads"
                                  >
                                    <span>{enrolled.toLocaleString()}</span>
                                    <span className="ml-1 text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                                      ({overallWinRate}%)
                                    </span>
                                  </button>
                                </td>
                                <td className="py-2.5 px-4 text-right tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() => setAuditTarget({ metric: 'cash' })}
                                    className="inline-flex items-center justify-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] underline decoration-dotted underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                    title="Audit Team Total revenue collections"
                                  >
                                    {cash.toLocaleString()}
                                  </button>
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          ) : effectiveMainTab === 'response' ? (
            /* ── RESPONSE & SCREEN ACTIVITY VIEW ── */
            <div className="w-full space-y-5">
              {(() => {
                const respSummary = isAllAgents ? perfMetrics?.team : selectedPerfStats;
                const scopedAgentArg = isAllAgents ? undefined : selectedStaffObj?.name || effectiveAgent;
                const firstHeadlineMs = pickHeadlineDurationMs(
                  respSummary?.firstResponseMedianMs,
                  respSummary?.firstResponseAvgMs
                );
                const replyHeadlineMs = pickHeadlineDurationMs(
                  respSummary?.medianReplyMs,
                  respSummary?.avgReplyMs
                );
                const firstTone = getResponseSpeedTone(firstHeadlineMs);
                const replyTone = getResponseSpeedTone(replyHeadlineMs);
                const activeMs = isAllAgents
                  ? perfMetrics?.team.activeMs ?? 0
                  : selectedPerfStats?.activeMs ?? 0;
                const connectedMs = isAllAgents
                  ? perfMetrics?.team.connectedMs ?? 0
                  : selectedPerfStats?.connectedMs ?? 0;

                return (
                  <>
                    {/* Error state with Retry */}
                    {perfError && !perfMetrics && !perfLoading && (
                      <MetricsErrorBanner
                        message={perfError}
                        onRetry={() => { void refreshPerfMetrics(); }}
                      />
                    )}

                    {/* Responsiveness & CRM Online Time Strip */}
                    {perfLoading && !perfMetrics ? (
                      <div
                        className={`grid grid-cols-2 ${isOperationGroup ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-3 sm:gap-3.5`}
                        aria-busy="true"
                      >
                        {(isOperationGroup ? [0, 1, 2] : [0, 1, 2, 3]).map((idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-xl h-28 animate-pulse"
                            style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                          />
                        ))}
                      </div>
                    ) : isOperationGroup ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-3.5">
                        {/* CRM Online Time */}
                        <button
                          type="button"
                          disabled={perfUnsupported}
                          onClick={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                          className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                          title="Inspect live CRM locations and time spent per screen"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              <span className="uppercase tracking-wider truncate">CRM Online Time</span>
                              <Activity className="w-3.5 h-3.5 shrink-0" />
                            </div>
                            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                              <span className="text-[24px] font-bold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                {perfUnsupported ? '—' : formatOnlineDuration(activeMs)}
                              </span>
                              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                                active
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-2">
                            <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                              {perfUnsupported
                                ? 'Backend update pending'
                                : isAllAgents
                                  ? `${formatOnlineDuration(connectedMs)} open`
                                  : `${formatOnlineDuration(connectedMs)} open${selectedPerfStats?.daysActiveCount ? ` · ${selectedPerfStats.daysActiveCount}d` : ''}`}
                            </p>
                            {!perfUnsupported && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                                Screens
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </button>

                        {/* Live Presence Status */}
                        <div
                          className="p-4 rounded-xl text-left w-full shadow-xs flex flex-col justify-between"
                          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              <span className="uppercase tracking-wider truncate">Live Presence</span>
                              <Users className="w-3.5 h-3.5 shrink-0" />
                            </div>
                            {isAllAgents ? (
                              <div className="flex items-baseline gap-2 mt-1.5 flex-wrap">
                                <span className="text-[24px] font-bold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                  {perfMetrics?.team.onlineCount || 0}
                                </span>
                                <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                                  of {staffList.length} online
                                </span>
                              </div>
                            ) : (() => {
                              const stMeta = getPresenceStatusMeta(selectedPerfStats?.status);
                              return (
                                <div className="mt-2">
                                  <span
                                    className="inline-flex items-center gap-1.5 text-[12px] font-semibold px-2.5 py-1 rounded-full"
                                    style={{
                                      background: stMeta.bgVar,
                                      color: stMeta.textVar,
                                      border: `1px solid ${stMeta.borderVar}`,
                                    }}
                                  >
                                    {selectedPerfStats && selectedPerfStats.status !== 'offline' && (
                                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: stMeta.dotVar }} />
                                    )}
                                    {formatPresenceWithScreen(
                                      selectedPerfStats?.status,
                                      selectedPerfStats?.currentScreenLabel
                                    )}
                                  </span>
                                </div>
                              );
                            })()}
                          </div>
                          <p className="text-[11px] truncate mt-2" style={{ color: 'var(--text-secondary)' }}>
                            {isAllAgents
                              ? `${perfMetrics?.team.awayCount || 0} away · ${Math.max(0, staffList.length - (perfMetrics?.team.onlineCount || 0) - (perfMetrics?.team.awayCount || 0))} offline`
                              : selectedPerfStats?.lastSeenAt
                                ? `Last seen ${formatCompactRelativeTime(selectedPerfStats.lastSeenAt, todayStartMs)}`
                                : 'No recorded sessions'}
                          </p>
                        </div>

                        {/* Top Screen */}
                        {(() => {
                          const screensList = isAllAgents ? perfMetrics?.team.screens : selectedPerfStats?.screens;
                          const topScreen = screensList?.[0];
                          return (
                            <button
                              type="button"
                              disabled={perfUnsupported}
                              onClick={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                              className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                              title="Inspect screen time breakdown"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                                  <span className="uppercase tracking-wider truncate">Top Screen</span>
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                </div>
                                <div className="text-[20px] font-bold mt-1.5 tracking-tight truncate" style={{ color: 'var(--text-primary)' }}>
                                  {topScreen ? topScreen.label : '—'}
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-2">
                                <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                                  {topScreen
                                    ? topScreen.activeMs > 0
                                      ? `${formatOnlineDuration(topScreen.activeMs)} active`
                                      : 'Visited'
                                    : `No screen activity in ${periodDescription}`}
                                </p>
                                {!perfUnsupported && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                                    Audit
                                    <ChevronRight className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
                        {/* First Response Time */}
                        <button
                          type="button"
                          disabled={perfUnsupported}
                          onClick={() => setResponseAuditTarget({ kind: 'first', agentName: scopedAgentArg })}
                          className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                          title="Inspect lead-by-lead first response times"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              <span className="uppercase tracking-wider truncate">First Response</span>
                              <Timer className="w-3.5 h-3.5 shrink-0" />
                            </div>
                            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                              <span className="text-[24px] font-bold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                {formatResponseDuration(firstHeadlineMs)}
                              </span>
                              {respSummary && respSummary.firstResponseCount > 0 && (
                                <span
                                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                  style={{
                                    background: firstTone.bgVar,
                                    color: firstTone.textVar,
                                    border: `1px solid ${firstTone.borderVar}`,
                                  }}
                                >
                                  {firstTone.label}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-2">
                            <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                              Avg {formatResponseDuration(respSummary?.firstResponseAvgMs)} · {respSummary?.firstResponseCount || 0} leads
                            </p>
                            {!perfUnsupported && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                                Audit
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </button>

                        {/* Median Reply Time (All Turns) */}
                        <button
                          type="button"
                          disabled={perfUnsupported}
                          onClick={() => setResponseAuditTarget({ kind: 'all', agentName: scopedAgentArg })}
                          className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                          title="Inspect all incoming-to-reply turn times"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              <span className="uppercase tracking-wider truncate">Median Reply Time</span>
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                            </div>
                            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                              <span className="text-[24px] font-bold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                {formatResponseDuration(replyHeadlineMs)}
                              </span>
                              {respSummary && respSummary.replyTurnsCount > 0 && (
                                <span
                                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                  style={{
                                    background: replyTone.bgVar,
                                    color: replyTone.textVar,
                                    border: `1px solid ${replyTone.borderVar}`,
                                  }}
                                >
                                  {replyTone.label}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-2">
                            <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                              Avg {formatResponseDuration(respSummary?.avgReplyMs)} · {respSummary?.replyTurnsCount || 0} replies
                            </p>
                            {!perfUnsupported && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                                Audit
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </button>

                        {/* Replies Under 15 Minutes */}
                        <button
                          type="button"
                          disabled={perfUnsupported}
                          onClick={() => setResponseAuditTarget({ kind: 'all', agentName: scopedAgentArg })}
                          className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                          title="Percentage of lead messages answered within 15 minutes"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              <span className="uppercase tracking-wider truncate">Replies Within 15m</span>
                              <Zap className="w-3.5 h-3.5 shrink-0" />
                            </div>
                            <div className="text-[24px] font-bold mt-1.5 tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                              {respSummary && respSummary.replyTurnsCount > 0 ? `${respSummary.fastReply15mPct}%` : '—'}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-2">
                            <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                              {respSummary?.fastReply15mCount || 0} of {respSummary?.replyTurnsCount || 0} replies
                              {(respSummary?.currentlyWaitingCount || 0) > 0
                                ? ` · ${respSummary?.currentlyWaitingCount} waiting`
                                : ''}
                            </p>
                          </div>
                        </button>

                        {/* CRM Online Time */}
                        <button
                          type="button"
                          disabled={perfUnsupported}
                          onClick={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                          className="p-4 rounded-xl text-left w-full cursor-pointer disabled:cursor-default transition-all hover:border-[var(--border-input)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bg-banner)] shadow-xs flex flex-col justify-between"
                          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                          title="Inspect live CRM locations and time spent per screen"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              <span className="uppercase tracking-wider truncate">CRM Online Time</span>
                              <Activity className="w-3.5 h-3.5 shrink-0" />
                            </div>
                            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                              <span className="text-[24px] font-bold tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                {perfUnsupported ? '—' : formatOnlineDuration(activeMs)}
                              </span>
                              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                                active
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-2">
                            <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                              {perfUnsupported
                                ? 'Backend update pending'
                                : isAllAgents
                                  ? `${formatOnlineDuration(connectedMs)} open · ${perfMetrics?.team.onlineCount || 0} online`
                                  : `${formatOnlineDuration(connectedMs)} open${selectedPerfStats?.daysActiveCount ? ` · ${selectedPerfStats.daysActiveCount}d` : ''}`}
                            </p>
                            {!perfUnsupported && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                                Screens
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </button>
                      </div>
                    )}

                    {/* Screen Activity Breakdown */}
                    {!(perfLoading && !perfMetrics) && (
                      <ScreenTimeBreakdownCard
                        title={isAllAgents ? 'Team Screen Activity' : 'Screen Activity'}
                        activeMs={activeMs}
                        connectedMs={connectedMs}
                        screens={isAllAgents ? perfMetrics?.team.screens : selectedPerfStats?.screens}
                        unsupported={perfUnsupported}
                        onOpenAudit={() => setScreenAuditTarget({ agentName: scopedAgentArg })}
                      />
                    )}

                    {/* Focused Staff Response & Screen Comparison (All Agents) */}
                    {isAllAgents && staffList.length === 0 && isOperationGroup && (
                      <div
                        className="rounded-xl p-10 text-center shadow-xs"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                      >
                        <p className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          No Operation staff configured
                        </p>
                        <p className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                          Add or assign staff with the Operation role in Settings to view their CRM online and screen time here.
                        </p>
                      </div>
                    )}
                    {isAllAgents && staffList.length > 0 && (
                      <div
                        className="rounded-xl overflow-hidden shadow-xs"
                        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
                      >
                        <div
                          className="px-5 py-4 flex flex-wrap items-center justify-between gap-2"
                          style={{ borderBottom: '1px solid var(--border-main)' }}
                        >
                          <div>
                            <h3 className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                              {isOperationGroup ? 'Operation Staff Online & Screen Time' : 'Staff Response & Screen Time'}
                            </h3>
                            <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                              {isOperationGroup
                                ? `Active CRM time and visited screens for Operation staff (${periodDescription})`
                                : `Verified Admissions Inbox response speed and active screen time (${periodDescription})`}
                            </p>
                          </div>
                          <span
                            className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full"
                            style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
                          >
                            Click a metric to audit
                          </span>
                        </div>

                        {/* Mobile Stacked Cards */}
                        <div className="sm:hidden divide-y" style={{ borderColor: 'var(--border-main)' }}>
                          {staffList.map((st) => {
                            const stPerf = perfByNameLower.get(st.name.toLowerCase());
                            const statusMeta = getPresenceStatusMeta(stPerf?.status);
                            const stFirstMs = pickHeadlineDurationMs(
                              stPerf?.firstResponseMedianMs,
                              stPerf?.firstResponseAvgMs
                            );
                            const stReplyMs = pickHeadlineDurationMs(
                              stPerf?.medianReplyMs,
                              stPerf?.avgReplyMs
                            );
                            const topScreen = stPerf?.screens?.[0];
                            return (
                              <div key={`${st.name}_resp_m`} className="p-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectAgent(st.name)}
                                    className="text-sm font-semibold truncate hover:underline text-left cursor-pointer"
                                    style={{ color: 'var(--text-primary)' }}
                                  >
                                    {st.name}
                                  </button>
                                  {!st.active ? (
                                    <span
                                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                                      style={{ background: 'var(--bg-pill)', color: 'var(--text-muted)' }}
                                    >
                                      Deactivated
                                    </span>
                                  ) : stPerf && (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                                      style={{
                                        background: statusMeta.bgVar,
                                        color: statusMeta.textVar,
                                        border: `1px solid ${statusMeta.borderVar}`,
                                      }}
                                    >
                                      {stPerf.status !== 'offline' && (
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: statusMeta.dotVar }} />
                                      )}
                                      {formatPresenceWithScreen(stPerf.status, stPerf.currentScreenLabel)}
                                    </span>
                                  )}
                                </div>
                                {isOperationGroup ? (
                                  <div className="grid grid-cols-2 gap-2 text-xs">
                                    <button
                                      type="button"
                                      onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                      className="p-2 rounded-lg text-left"
                                      style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-main)' }}
                                    >
                                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>CRM Online</div>
                                      <div className="font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                                        {stPerf ? formatOnlineDuration(stPerf.activeMs) : '—'}
                                      </div>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                      className="p-2 rounded-lg text-left"
                                      style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-main)' }}
                                    >
                                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Top Screen</div>
                                      <div className="font-bold truncate mt-0.5" style={{ color: 'var(--text-primary)' }}>
                                        {topScreen ? topScreen.label : '—'}
                                      </div>
                                    </button>
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-3 gap-2 text-xs">
                                    <button
                                      type="button"
                                      onClick={() => setResponseAuditTarget({ kind: 'first', agentName: st.name })}
                                      className="p-2 rounded-lg text-left"
                                      style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-main)' }}
                                    >
                                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>First Reply</div>
                                      <div className="font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                                        {formatResponseDuration(stFirstMs)}
                                      </div>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setResponseAuditTarget({ kind: 'all', agentName: st.name })}
                                      className="p-2 rounded-lg text-left"
                                      style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-main)' }}
                                    >
                                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Median Reply</div>
                                      <div className="font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                                        {formatResponseDuration(stReplyMs)}
                                      </div>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                      className="p-2 rounded-lg text-left"
                                      style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-main)' }}
                                    >
                                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>CRM Online</div>
                                      <div className="font-bold tabular-nums mt-0.5" style={{ color: 'var(--text-primary)' }}>
                                        {stPerf ? formatOnlineDuration(stPerf.activeMs) : '—'}
                                      </div>
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden sm:block overflow-x-auto w-full" style={{ WebkitOverflowScrolling: 'touch' }}>
                          <table className={`w-full text-left border-collapse ${isOperationGroup ? 'min-w-[560px]' : 'min-w-[720px]'}`}>
                            <thead
                              className="text-[10px] uppercase tracking-widest font-bold"
                              style={{ background: 'var(--bg-table-header)', color: 'var(--text-secondary)' }}
                            >
                              <tr>
                                <th className="py-2.5 px-4">Staff Member</th>
                                <th className="py-2.5 px-3">Status</th>
                                <th className="py-2.5 px-3 text-right">CRM Online</th>
                                {isOperationGroup ? (
                                  <>
                                    <th className="py-2.5 px-3 text-right">Open Time</th>
                                    <th className="py-2.5 px-3 text-right">Active Days</th>
                                  </>
                                ) : (
                                  <>
                                    <th className="py-2.5 px-3 text-right">First Response</th>
                                    <th className="py-2.5 px-3 text-right">Median Reply</th>
                                    <th className="py-2.5 px-3 text-right">Within 15m</th>
                                  </>
                                )}
                                <th className="py-2.5 px-4 text-right">Top Screen</th>
                              </tr>
                            </thead>
                            <tbody className="text-[12px] divide-y" style={{ borderColor: 'var(--border-main)' }}>
                              {staffList.map((st, idx) => {
                                const stPerf = perfByNameLower.get(st.name.toLowerCase());
                                const statusMeta = getPresenceStatusMeta(stPerf?.status);
                                const stFirstMs = pickHeadlineDurationMs(
                                  stPerf?.firstResponseMedianMs,
                                  stPerf?.firstResponseAvgMs
                                );
                                const stReplyMs = pickHeadlineDurationMs(
                                  stPerf?.medianReplyMs,
                                  stPerf?.avgReplyMs
                                );
                                const topScreen = stPerf?.screens?.[0];
                                return (
                                  <tr
                                    key={`${st.name}_resp`}
                                    className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                                    style={{ background: idx % 2 === 0 ? 'transparent' : 'var(--bg-table-alt)' }}
                                  >
                                    <td className="py-2.5 px-4">
                                      <button
                                        type="button"
                                        onClick={() => handleSelectAgent(st.name)}
                                        className="font-semibold text-left hover:underline cursor-pointer"
                                        style={{ color: 'var(--text-primary)' }}
                                      >
                                        {st.name}
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-3">
                                      {!st.active ? (
                                        <span
                                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                          style={{ background: 'var(--bg-pill)', color: 'var(--text-muted)' }}
                                        >
                                          Deactivated
                                        </span>
                                      ) : stPerf ? (
                                        <span
                                          className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                          style={{
                                            background: statusMeta.bgVar,
                                            color: statusMeta.textVar,
                                            border: `1px solid ${statusMeta.borderVar}`,
                                          }}
                                        >
                                          {stPerf.status !== 'offline' && (
                                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: statusMeta.dotVar }} />
                                          )}
                                          {formatPresenceWithScreen(stPerf.status, stPerf.currentScreenLabel)}
                                        </span>
                                      ) : (
                                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>—</span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-right tabular-nums">
                                      <button
                                        type="button"
                                        disabled={!stPerf || perfUnsupported}
                                        onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                        className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent disabled:cursor-default cursor-pointer"
                                      >
                                        <span className={stPerf && !perfUnsupported ? 'font-semibold underline decoration-dotted underline-offset-2' : 'font-semibold'}>
                                          {stPerf ? formatOnlineDuration(stPerf.activeMs) : '—'}
                                        </span>
                                        {!isOperationGroup && stPerf && stPerf.connectedMs > 0 && (
                                          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                            {formatOnlineDuration(stPerf.connectedMs)} open
                                          </span>
                                        )}
                                      </button>
                                    </td>
                                    {isOperationGroup ? (
                                      <>
                                        <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                          {stPerf ? formatOnlineDuration(stPerf.connectedMs) : '—'}
                                        </td>
                                        <td className="py-2.5 px-3 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                          {stPerf?.daysActiveCount ? `${stPerf.daysActiveCount}d` : '—'}
                                        </td>
                                      </>
                                    ) : (
                                      <>
                                        <td className="py-2.5 px-3 text-right tabular-nums">
                                          <button
                                            type="button"
                                            disabled={!stPerf || stPerf.firstResponseCount === 0}
                                            onClick={() => setResponseAuditTarget({ kind: 'first', agentName: st.name })}
                                            className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent disabled:cursor-default cursor-pointer"
                                          >
                                            <span className={stPerf && stPerf.firstResponseCount > 0 ? 'font-semibold underline decoration-dotted underline-offset-2' : 'font-semibold'}>
                                              {formatResponseDuration(stFirstMs)}
                                            </span>
                                            {stPerf && stPerf.firstResponseCount > 0 && (
                                              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                                avg {formatResponseDuration(stPerf.firstResponseAvgMs)}
                                              </span>
                                            )}
                                          </button>
                                        </td>
                                        <td className="py-2.5 px-3 text-right tabular-nums">
                                          <button
                                            type="button"
                                            disabled={!stPerf || stPerf.replyTurnsCount === 0}
                                            onClick={() => setResponseAuditTarget({ kind: 'all', agentName: st.name })}
                                            className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] disabled:hover:bg-transparent disabled:cursor-default cursor-pointer"
                                          >
                                            <span className={stPerf && stPerf.replyTurnsCount > 0 ? 'font-semibold underline decoration-dotted underline-offset-2' : 'font-semibold'}>
                                              {formatResponseDuration(stReplyMs)}
                                            </span>
                                            {stPerf && stPerf.replyTurnsCount > 0 && (
                                              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                                {stPerf.replyTurnsCount} replies
                                              </span>
                                            )}
                                          </button>
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                                          {stPerf && stPerf.replyTurnsCount > 0 ? `${stPerf.fastReply15mPct}%` : '—'}
                                        </td>
                                      </>
                                    )}
                                    <td className="py-2.5 px-4 text-right tabular-nums">
                                      {topScreen ? (
                                        <button
                                          type="button"
                                          onClick={() => setScreenAuditTarget({ agentName: st.name })}
                                          className="inline-flex flex-col items-end px-2 py-1 rounded-md hover:bg-[var(--bg-pill)] cursor-pointer"
                                        >
                                          <span className="font-medium">{topScreen.label}</span>
                                          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                            {topScreen.activeMs > 0 ? formatOnlineDuration(topScreen.activeMs) : 'Visited'}
                                          </span>
                                        </button>
                                      ) : (
                                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          ) : (
            /* ── ASSIGNED LEADS VIEW (Full Width) ── */
            <div
              className="w-full rounded-xl overflow-hidden shadow-xs"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}
            >
              {agentAssignedLeads.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    No assigned leads
                  </p>
                  <p className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {isAllAgents
                      ? selectedLeadsAgentValue !== 'all'
                        ? `${selectedLeadsAgentValue} has no assigned leads matching this filter in ${periodDescription}.`
                        : `No assigned leads match this filter across the team in ${periodDescription}.`
                      : `${selectedStaffObj?.name || effectiveAgent || 'This staff member'} has no leads matching this filter in ${periodDescription}.`}
                  </p>
                  {(filterMode !== 'all' || (isAllAgents && selectedLeadsAgentValue !== 'all') || activitySearch.trim()) && (
                    <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                      {isAllAgents && selectedLeadsAgentValue !== 'all' && (
                        <button
                          type="button"
                          onClick={() => handleLeadsAgentFilterChange('all')}
                          className="min-h-[44px] sm:min-h-0 sm:h-[30px] text-xs sm:text-[11px] font-semibold px-3 py-1.5 rounded-lg cursor-pointer inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]"
                          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)', color: 'var(--text-primary)' }}
                        >
                          Show all agents
                        </button>
                      )}
                      {activitySearch.trim() && (
                        <button
                          type="button"
                          onClick={() => handleActivitySearchChange('')}
                          className="min-h-[44px] sm:min-h-0 sm:h-[30px] text-xs sm:text-[11px] font-semibold px-3 py-1.5 rounded-lg cursor-pointer inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]"
                          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)', color: 'var(--text-primary)' }}
                        >
                          Clear search
                        </button>
                      )}
                      {filterMode !== 'all' && (
                        <button
                          type="button"
                          onClick={goAllTime}
                          className="min-h-[44px] sm:min-h-0 sm:h-[30px] text-xs sm:text-[11px] font-semibold px-3 py-1.5 rounded-lg cursor-pointer inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]"
                          style={{ background: 'var(--bg-pill)', border: '1px solid var(--border-input)', color: 'var(--text-primary)' }}
                        >
                          View All Time Operations
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto w-full" style={{ WebkitOverflowScrolling: 'touch' }}>
                  {/* Mobile Assigned Leads Cards (< md) */}
                  <div className="md:hidden divide-y divide-[var(--border-main)]">
                    {displayedLeads.map((conv) => {
                      const leadAgent = isAllAgents ? getParsedConversationData(conv).assignedAgent : '';
                      const isChatOpen = leadsDrawerChatId === conv.id;
                      return (
                        <div
                          key={conv.id}
                          className="p-3.5 space-y-2"
                          style={{ background: isChatOpen ? 'var(--bg-selected)' : 'transparent' }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => handleOpenLeadRowSource(conv, 'pipeline')}
                                className="font-semibold text-[13px] text-left hover:text-[#0066FF] hover:underline cursor-pointer truncate block max-w-full"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {getDisplayName(conv)}
                              </button>
                              <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                                {conv.phone || conv.id}
                                {conv.branch ? ` · ${conv.branch}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenLeadsChatDrawer(conv.id)}
                              aria-label={`Open chat with ${getDisplayName(conv)}`}
                              className="min-h-[36px] px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                              style={{
                                background: 'var(--bg-pill)',
                                border: '1px solid var(--border-input)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              Chat
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span
                              className="font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                              style={getStageBadgeStyle(conv.pipeline)}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ background: getStageColor(conv.pipeline) }}
                              />
                              {conv.pipeline}
                              {conv.unreadCount && conv.unreadCount > 0 ? ` (${conv.unreadCount})` : ''}
                            </span>
                            <span
                              className="font-bold px-2 py-0.5 rounded-full"
                              style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
                            >
                              {conv.metaChannel ? `${conv.channel} · ${conv.metaChannel}` : conv.channel}
                            </span>
                            {isAllAgents && leadAgent && (
                              <button
                                type="button"
                                onClick={() => handleSelectAgent(leadAgent)}
                                className="font-semibold px-2 py-0.5 rounded-full cursor-pointer"
                                style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
                              >
                                {leadAgent}
                              </button>
                            )}
                            <span className="ml-auto text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {formatCompactRelativeTime(conv.lastMessageAt, todayStartMs)}
                            </span>
                          </div>

                          {(conv.auditionDate || conv.followUpDate) && (
                            <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              {conv.auditionDate ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenLeadRowSource(conv, 'auditions')}
                                  className="text-[#0066FF] hover:underline cursor-pointer"
                                >
                                  Audition: {conv.auditionDate}
                                </button>
                              ) : (
                                <span>Follow-up: {conv.followUpDate}</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (md+) */}
                  <table className="hidden md:table w-full text-left border-collapse min-w-[680px]">
                    <thead
                      className="text-[10px] uppercase tracking-widest font-bold"
                      style={{ background: 'var(--bg-table-header)', color: 'var(--text-secondary)' }}
                    >
                      <tr>
                        <th className="py-2.5 px-4">Lead</th>
                        {isAllAgents && <th className="py-2.5 px-3">Agent</th>}
                        <th className="py-2.5 px-3">Channel</th>
                        <th className="py-2.5 px-3">Stage</th>
                        <th className="py-2.5 px-3">Audition / Follow-up</th>
                        <th className="py-2.5 px-3 text-right">Last Active</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="text-[12px] divide-y" style={{ color: 'var(--text-primary)', borderColor: 'var(--border-main)' }}>
                      {displayedLeads.map((conv, idx) => {
                        const leadAgent = isAllAgents ? getParsedConversationData(conv).assignedAgent : '';
                        const isChatOpen = leadsDrawerChatId === conv.id;
                        return (
                          <tr
                            key={conv.id}
                            className="hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                            style={{
                              background: isChatOpen
                                ? 'var(--bg-selected)'
                                : idx % 2 === 0
                                  ? 'transparent'
                                  : 'var(--bg-table-alt)',
                            }}
                          >
                            <td className="py-2.5 px-4">
                              <button
                                type="button"
                                onClick={() => handleOpenLeadRowSource(conv, 'pipeline')}
                                className="font-semibold text-left hover:text-[#0066FF] hover:underline cursor-pointer"
                                style={{ color: 'var(--text-primary)' }}
                                title="Open lead in Pipeline"
                              >
                                {getDisplayName(conv)}
                              </button>
                              <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                                {conv.phone || conv.id}
                                {conv.branch ? ` · ${conv.branch}` : ''}
                              </div>
                            </td>
                            {isAllAgents && (
                              <td className="py-2.5 px-3">
                                <button
                                  type="button"
                                  onClick={() => handleSelectAgent(leadAgent)}
                                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full hover:underline cursor-pointer"
                                  style={{ background: 'var(--bg-pill)', color: 'var(--text-primary)' }}
                                  title={`View ${leadAgent}'s activity`}
                                >
                                  {leadAgent}
                                </button>
                              </td>
                            )}
                            <td className="py-2.5 px-3">
                              <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                                style={{ background: 'var(--bg-pill)', color: 'var(--text-secondary)' }}
                              >
                                {conv.metaChannel ? `${conv.channel} · ${conv.metaChannel}` : conv.channel}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1.5"
                                style={getStageBadgeStyle(conv.pipeline)}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ background: getStageColor(conv.pipeline) }}
                                />
                                {conv.pipeline}
                                {conv.unreadCount && conv.unreadCount > 0 ? ` (${conv.unreadCount} unread)` : ''}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              {conv.auditionDate ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenLeadRowSource(conv, 'auditions')}
                                  className="hover:text-[#0066FF] hover:underline cursor-pointer"
                                  title={`Open audition slot (${conv.auditionDate})`}
                                >
                                  Audition: {conv.auditionDate}
                                </button>
                              ) : conv.followUpDate ? (
                                <span>Follow-up: {conv.followUpDate}</span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              {formatCompactRelativeTime(conv.lastMessageAt, todayStartMs)}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleOpenLeadsChatDrawer(conv.id)}
                                aria-label={`Open chat with ${getDisplayName(conv)}`}
                                title="Open chat"
                                className="h-[26px] px-2.5 rounded-[6px] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                                style={{
                                  background: 'var(--bg-pill)',
                                  border: '1px solid var(--border-input)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <MessageSquare className="w-3 h-3" />
                                Chat
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div
                    ref={leadsSentinelRef}
                    className="px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]"
                    style={{ borderTop: '1px solid var(--border-main)', color: 'var(--text-secondary)' }}
                  >
                    <span>
                      Showing {displayedLeads.length} of {agentAssignedLeads.length}{' '}
                      {agentAssignedLeads.length === 1 ? 'lead' : 'leads'}
                    </span>
                    {hasMoreLeads && (
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleLeadsCount((prev) => Math.min(prev + LEADS_BATCH_SIZE, agentAssignedLeads.length))
                        }
                        className="h-8 px-3.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                        style={{
                          background: 'var(--bg-pill)',
                          border: '1px solid var(--border-input)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        Show {Math.min(LEADS_BATCH_SIZE, agentAssignedLeads.length - visibleLeadsCount)} more (
                        {agentAssignedLeads.length - visibleLeadsCount} remaining)
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── RIGHT SIDEBAR: All Staff Members (Compact small font matching /page.tsx) ── */}
      {mobileAgentsOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          onClick={() => setMobileAgentsOpen(false)}
        />
      )}

      <aside
        className={`
          flex flex-col h-full shrink-0 overflow-hidden
          fixed md:relative right-0 top-0 z-50 md:z-auto
          w-[270px] lg:w-[285px]
          transform transition-transform duration-200 ease-in-out
          ${mobileAgentsOpen ? 'translate-x-0' : 'translate-x-full md:translate-x-0'}
        `}
        style={{
          background: 'var(--bg-panel)',
          borderLeft: '1px solid var(--border-main)',
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {/* Right Sidebar Header */}
        <div
          className="p-3 shrink-0"
          style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border-main)' }}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--text-secondary)' }}>
              {activeGroupMeta.label} ({staffList.length})
            </span>
            <button
              type="button"
              onClick={() => setMobileAgentsOpen(false)}
              className="md:hidden p-1 rounded cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
              aria-label="Close staff drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Drawer Group Switcher (Desktop uses the top group switcher) */}
          <div
            className="flex md:hidden items-center gap-1 overflow-x-auto flex-nowrap pb-2 mb-2"
            style={{ WebkitOverflowScrolling: 'touch', borderBottom: '1px solid var(--border-main)' }}
          >
            {TEAM_ACTIVITY_GROUP_OPTIONS.map((opt) => {
              const active = activeRoleGroup === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectRoleGroup(opt.id)}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0 transition-colors cursor-pointer"
                  style={
                    active
                      ? { background: 'var(--text-primary)', color: 'var(--bg-card)' }
                      : { background: 'var(--bg-pill)', color: 'var(--text-secondary)' }
                  }
                >
                  {opt.label} ({groupCounts[opt.id]})
                </button>
              );
            })}
          </div>

          {/* Compact Agent Search */}
          <div className="relative">
            <Search
              className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={agentSearch}
              onChange={(e) => setAgentSearch(e.target.value)}
              placeholder={`Filter ${activeGroupMeta.label.toLowerCase()}...`}
              className="w-full h-[28px] pl-7 pr-6 text-[11px] rounded-[6px] outline-none"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-input)',
                color: 'var(--text-primary)',
              }}
            />
            {agentSearch && (
              <button
                type="button"
                onClick={() => setAgentSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Clear staff search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Staff List */}
        <div
          className="flex-1 min-h-0 overflow-y-auto mobile-dock-pad"
          style={{ WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}
        >
          {/* Pinned Group Summary Row */}
          <AllAgentsSidebarRow
            label={activeGroupAllLabel}
            staffCount={staffList.length}
            activeStaffCount={teamAggregate.activeStaffCount}
            onlineCount={perfMetrics?.team.onlineCount}
            totalActivitiesCount={teamAggregate.totalActivitiesCount}
            activeOnlineLabel={perfMetrics ? formatOnlineDuration(perfMetrics.team.activeMs) : '0m'}
            isPresenceOnlyGroup={isOperationGroup}
            lastActiveAt={isOperationGroup ? groupLastSeenAt : teamAggregate.lastActiveAt}
            isSelected={isAllAgents}
            periodDescription={periodDescription}
            todayStartMs={todayStartMs}
            onSelect={handleSelectAgent}
          />

          {/* Individual Staff Rows */}
          {filteredStaff.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {staffList.length === 0
                  ? `No ${activeGroupMeta.label.toLowerCase()} staff configured`
                  : 'No staff match filter'}
              </p>
            </div>
          ) : (() => {
            const activeFiltered = filteredStaff.filter((s) => s.active);
            const deactivatedFiltered = filteredStaff.filter((s) => !s.active);
            return (
              <>
                {activeFiltered.map((st) => (
                  <StaffSidebarRow
                    key={st.name}
                    st={st}
                    perfStats={perfByNameLower.get(st.name.toLowerCase())}
                    isSelected={!isAllAgents && effectiveAgentLower === st.name.toLowerCase()}
                    isAllTime={filterMode === 'all'}
                    isPresenceOnlyGroup={isOperationGroup}
                    periodDescription={periodDescription}
                    todayStartMs={todayStartMs}
                    onSelect={handleSelectAgent}
                  />
                ))}
                {deactivatedFiltered.length > 0 && (
                  <>
                    <div
                      className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest"
                      style={{
                        background: 'var(--bg-table-header)',
                        color: 'var(--text-muted)',
                        borderBottom: '1px solid var(--border-main)',
                      }}
                    >
                      Deactivated Accounts ({deactivatedFiltered.length})
                    </div>
                    {deactivatedFiltered.map((st) => (
                      <StaffSidebarRow
                        key={st.name}
                        st={st}
                        perfStats={perfByNameLower.get(st.name.toLowerCase())}
                        isSelected={!isAllAgents && effectiveAgentLower === st.name.toLowerCase()}
                        isAllTime={filterMode === 'all'}
                        isPresenceOnlyGroup={isOperationGroup}
                        periodDescription={periodDescription}
                        todayStartMs={todayStartMs}
                        onSelect={handleSelectAgent}
                      />
                    ))}
                  </>
                )}
              </>
            );
          })()}
        </div>
      </aside>

      <SlideOverChatDrawer
        chatId={leadsDrawerChatId}
        showDetails={leadsShowChatDetails}
        isClosing={isLeadsDrawerClosing}
        panelRef={leadsDrawerPanelRef}
        onToggleDetails={() => setLeadsShowChatDetails((prev) => !prev)}
        onCloseDetails={() => setLeadsShowChatDetails(false)}
        onClose={closeLeadsDrawer}
        onAnimationEnd={handleLeadsDrawerAnimationEnd}
        enableEscapeClose={!auditTarget && !responseAuditTarget && !screenAuditTarget && !mobileAgentsOpen}
      />

      {screenAuditTarget && perfMetrics && (
        <ScreenTimeAuditModal
          agents={perfMetrics.agents}
          teamSummary={perfMetrics.team}
          initialAgentName={screenAuditTarget.agentName}
          periodDescription={periodDescription}
          onClose={() => setScreenAuditTarget(null)}
        />
      )}

      {responseAuditTarget && (
        <ResponseAuditModal
          target={responseAuditTarget}
          startMs={periodStartMs}
          endMs={periodEndMs}
          periodDescription={periodDescription}
          inbox="admissions"
          roleGroup={activeRoleGroup}
          onChangeTarget={setResponseAuditTarget}
          onClose={() => setResponseAuditTarget(null)}
        />
      )}

      {auditTarget && (
        <FunnelAuditModal
          target={auditTarget}
          conversations={conversations}
          selectedAgent={effectiveAgent}
          allowedAgentNames={isAdmissionsGroup ? null : groupStaffNames}
          groupScopeLabel={activeGroupAllLabel}
          filterMode={filterMode}
          periodStartMs={periodStartMs}
          periodEndMs={periodEndMs}
          periodDescription={periodDescription}
          getStageColor={getStageColor}
          getStageBadgeStyle={getStageBadgeStyle}
          onChangeTarget={(next) => {
            setRestoredAuditModal(null);
            funnelModalDraftRef.current = null;
            setAuditTarget(next);
          }}
          onClose={() => {
            setAuditTarget(null);
            setRestoredAuditModal(null);
            funnelModalDraftRef.current = null;
          }}
          onOpenAssignedLeadsTab={() => handleMainTabChange('leads')}
          initialSnapshot={restoredAuditModal}
          onSyncDraft={handleSyncModalDraft}
          onNavigateToSource={handleNavigateFromAuditSource}
        />
      )}
    </div>
  );
}

export default function TeamActivitiesPage() {
  return (
    <Suspense fallback={null}>
      <TeamActivitiesPageInner />
    </Suspense>
  );
}
