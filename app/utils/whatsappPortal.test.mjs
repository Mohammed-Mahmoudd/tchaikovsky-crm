import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  WHATSAPP_PORTAL_BASE_URL,
  appendWhatsAppPortalTicket,
  applyWhatsAppStatusEvent,
  buildWhatsAppPortalUrl,
  getWhatsAppDisconnectedNotice,
  parseWhatsAppAccountsStatus,
  shouldShowWhatsAppDisconnectedBanner,
} from "./whatsappPortal.ts";

describe("whatsappPortal helpers", () => {
  it("builds inbox-specific WhatsApp pairing portal URLs for all 3 inboxes", () => {
    assert.equal(
      buildWhatsAppPortalUrl("admissions"),
      `${WHATSAPP_PORTAL_BASE_URL}?account=admissions`
    );
    assert.equal(
      buildWhatsAppPortalUrl("operation"),
      `${WHATSAPP_PORTAL_BASE_URL}?account=operation`
    );
    assert.equal(
      buildWhatsAppPortalUrl("finance"),
      `${WHATSAPP_PORTAL_BASE_URL}?account=finance`
    );
  });

  it("parses multi-account status payloads safely and defaults missing accounts to disconnected", () => {
    assert.equal(parseWhatsAppAccountsStatus(null), null);
    assert.equal(parseWhatsAppAccountsStatus({ success: true }), null);

    const parsed = parseWhatsAppAccountsStatus({
      success: true,
      data: {
        accounts: {
          admissions: { status: "connected", connected: true, phone: "966501111111", name: "Admissions" },
          operation: { status: "qr_ready", connected: false, phone: null, name: null },
        },
      },
    });

    assert.deepEqual(parsed, {
      admissions: { status: "connected", connected: true, phone: "966501111111", name: "Admissions" },
      operation: { status: "qr_ready", connected: false, phone: null, name: null },
      finance: { status: "disconnected", connected: false, phone: null, name: null },
    });
  });

  it("never flashes disconnected banner before status loads and hides it once connected", () => {
    const statuses = {
      admissions: { status: "connected", connected: true, phone: null, name: null },
      operation: { status: "disconnected", connected: false, phone: null, name: null },
      finance: { status: "qr_ready", connected: false, phone: null, name: null },
    };

    assert.equal(
      shouldShowWhatsAppDisconnectedBanner({ inboxMode: "finance", statuses: null, loaded: false }),
      false
    );
    assert.equal(
      shouldShowWhatsAppDisconnectedBanner({ inboxMode: "finance", statuses, loaded: false }),
      false
    );
    assert.equal(
      shouldShowWhatsAppDisconnectedBanner({ inboxMode: "admissions", statuses, loaded: true }),
      false
    );
    assert.equal(
      shouldShowWhatsAppDisconnectedBanner({ inboxMode: "operation", statuses, loaded: true }),
      true
    );
    assert.equal(
      shouldShowWhatsAppDisconnectedBanner({ inboxMode: "finance", statuses, loaded: true }),
      true
    );
  });

  it("applies real-time SSE whatsapp_status_changed updates cleanly per account", () => {
    const initial = {
      admissions: { status: "connected", connected: true, phone: "111", name: "Adm" },
      operation: { status: "connected", connected: true, phone: "222", name: "Ops" },
      finance: { status: "disconnected", connected: false, phone: null, name: null },
    };

    const afterPair = applyWhatsAppStatusEvent(initial, {
      account: "finance",
      inbox: "finance",
      status: "connected",
      connected: true,
      phone: "333",
      name: "Finance",
    });

    assert.equal(afterPair?.finance.connected, true);
    assert.equal(afterPair?.finance.status, "connected");
    assert.equal(afterPair?.admissions.connected, true);
    assert.equal(afterPair?.operation.connected, true);

    const afterDrop = applyWhatsAppStatusEvent(afterPair, {
      account: "operation",
      status: "connecting",
      connected: false,
    });
    assert.equal(afterDrop?.operation.connected, false);
    assert.equal(afterDrop?.operation.status, "connecting");
    assert.equal(afterDrop?.finance.connected, true);
  });

  it("returns formal inbox-specific notice copy and target portal link", () => {
    const admNotice = getWhatsAppDisconnectedNotice("admissions", {
      status: "disconnected",
      connected: false,
    });
    assert.equal(admNotice.title, "Admissions WhatsApp not connected");
    assert.match(admNotice.description, /Messenger and Instagram stay active/i);
    assert.equal(admNotice.portalUrl, `${WHATSAPP_PORTAL_BASE_URL}?account=admissions`);
    assert.equal(admNotice.actionLabel, "Connect WhatsApp");

    const finNotice = getWhatsAppDisconnectedNotice("finance", {
      status: "connecting",
      connected: false,
    });
    assert.equal(finNotice.title, "Finance WhatsApp reconnecting");
    assert.equal(finNotice.isConnecting, true);
    assert.equal(finNotice.actionLabel, "Open portal");
    assert.equal(finNotice.portalUrl, `${WHATSAPP_PORTAL_BASE_URL}?account=finance`);
  });

  it("appends encoded single-use portal tickets cleanly", () => {
    const base = buildWhatsAppPortalUrl("operation");
    assert.equal(
      appendWhatsAppPortalTicket(base, "abc 123+xyz"),
      `${WHATSAPP_PORTAL_BASE_URL}?account=operation&ticket=abc%20123%2Bxyz`
    );
    assert.equal(appendWhatsAppPortalTicket(base, "   "), base);
  });
});

