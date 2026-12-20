import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatNotificationBadgeCount,
  applyNotificationCreated,
  applyNotificationRead,
  applyNotificationReadAll,
  applyNotificationResolved,
  resolvePreselectedRecipientId,
  summarizeNotificationRecipients,
  getChannelBadgeLabel,
} from './notifications.ts';

const baseItem = (overrides = {}) => ({
  id: 'n1',
  type: 'followup_request',
  senderId: 'chair',
  senderName: 'Chairman',
  conversationId: 'c1',
  inbox: 'admissions',
  displayName: 'Sara',
  channel: 'WA',
  note: 'Call back today',
  recipientScope: 'selected',
  recipientCount: 1,
  readCount: 0,
  isRead: false,
  readAt: null,
  isResolved: false,
  resolvedBy: null,
  createdAt: '2026-12-20T12:00:00.000Z',
  ...overrides,
});

test('formatNotificationBadgeCount caps display at 99+', () => {
  assert.equal(formatNotificationBadgeCount(0), '');
  assert.equal(formatNotificationBadgeCount(-3), '');
  assert.equal(formatNotificationBadgeCount(7), '7');
  assert.equal(formatNotificationBadgeCount(99), '99');
  assert.equal(formatNotificationBadgeCount(120), '99+');
});

test('applyNotificationCreated prepends and deduplicates by id', () => {
  const existing = [baseItem({ id: 'n1' }), baseItem({ id: 'n2' })];
  const next = applyNotificationCreated(existing, baseItem({ id: 'n2', note: 'Updated' }));
  assert.deepEqual(next.map((i) => i.id), ['n2', 'n1']);
  assert.equal(next[0].note, 'Updated');
});

test('applyNotificationRead tracks viewer read state and readBy list idempotently', () => {
  const list = [baseItem({ id: 'n1', readBy: [] })];
  const first = applyNotificationRead(
    list,
    'n1',
    { userId: 'u1', name: 'Nourhan', readAt: '2026-12-20T12:05:00.000Z' },
    'u1'
  );
  assert.equal(first.becameReadForViewer, true);
  assert.equal(first.list[0].isRead, true);
  assert.equal(first.list[0].readCount, 1);

  const duplicate = applyNotificationRead(
    first.list,
    'n1',
    { userId: 'u1', name: 'Nourhan', readAt: '2026-12-20T12:06:00.000Z' },
    'u1'
  );
  assert.equal(duplicate.becameReadForViewer, false);
  assert.equal(duplicate.list[0].readCount, 1);
});

test('applyNotificationReadAll and applyNotificationResolved update state cleanly', () => {
  const readAll = applyNotificationReadAll(
    [baseItem({ id: 'n1', isRead: false, readCount: 0 }), baseItem({ id: 'n2', isRead: true, readCount: 1 })],
    '2026-12-20T12:10:00.000Z'
  );
  assert.equal(readAll[0].isRead, true);
  assert.equal(readAll[0].readCount, 1);
  assert.equal(readAll[1].readCount, 1);

  const resolved = applyNotificationResolved(readAll, 'n1', true, {
    userId: 'u1',
    name: 'Nourhan',
    resolvedAt: '2026-12-20T12:12:00.000Z',
  });
  assert.equal(resolved[0].isResolved, true);
  assert.equal(resolved[0].resolvedBy?.name, 'Nourhan');
});

test('resolvePreselectedRecipientId and summarizeNotificationRecipients handle edge cases', () => {
  const officers = [
    { id: 'u1', name: 'Nourhan Sharkawy', role: 'admission_officer', avatar: '' },
    { id: 'u2', name: 'Farouk Abdelaglil', role: 'admission_advanced', avatar: '' },
  ];
  assert.equal(resolvePreselectedRecipientId(officers, 'nourhan sharkawy'), 'u1');
  assert.equal(resolvePreselectedRecipientId(officers, 'Unassigned'), null);
  assert.equal(resolvePreselectedRecipientId(officers, 'Other'), null);

  assert.equal(
    summarizeNotificationRecipients(baseItem({ recipientScope: 'all_admissions', recipientCount: 4 })),
    'All Admissions (4)'
  );
  assert.equal(
    summarizeNotificationRecipients(baseItem({ recipients: [{ userId: 'u1', name: 'Nourhan' }] })),
    'Nourhan'
  );
  assert.equal(
    summarizeNotificationRecipients(
      baseItem({
        recipientCount: 3,
        recipients: [
          { userId: 'u1', name: 'Nourhan' },
          { userId: 'u2', name: 'Farouk' },
          { userId: 'u3', name: 'Sondos' },
        ],
      })
    ),
    'Nourhan +2'
  );
  assert.equal(getChannelBadgeLabel('WA'), 'WA');
  assert.equal(getChannelBadgeLabel('IG'), 'IG');
  assert.equal(getChannelBadgeLabel('FB'), 'FB');
});

