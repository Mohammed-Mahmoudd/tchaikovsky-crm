import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findExistingWhatsAppConversation,
  formatWhatsAppOpenError,
  isPhoneReadyForLiveLookup,
  normalizeWhatsAppPhone,
  resolveInboxFilterForOpenedConversation,
  validateWhatsAppContactPhone,
} from "./whatsappContactLookup.ts";

describe("whatsappContactLookup", () => {
  it("normalizes Egyptian, Saudi, UAE, international, and Arabic-Indic phone numbers", () => {
    assert.deepEqual(normalizeWhatsAppPhone("01012345678"), {
      digits: "201012345678",
      e164: "+201012345678",
    });
    assert.deepEqual(normalizeWhatsAppPhone("٠١١ ٥١٤٢ ٦١٥٦"), {
      digits: "201151426156",
      e164: "+201151426156",
    });
    assert.deepEqual(normalizeWhatsAppPhone("050 943 1000"), {
      digits: "966509431000",
      e164: "+966509431000",
    });
    assert.deepEqual(normalizeWhatsAppPhone("009710501234567"), {
      digits: "971501234567",
      e164: "+971501234567",
    });
    assert.deepEqual(normalizeWhatsAppPhone("+44 7700 900077"), {
      digits: "447700900077",
      e164: "+447700900077",
    });
    assert.equal(normalizeWhatsAppPhone("12345"), null);
    assert.equal(normalizeWhatsAppPhone(""), null);
  });

  it("validates phone input with plain-language errors", () => {
    assert.equal(validateWhatsAppContactPhone("   "), "Enter a phone number.");
    assert.match(validateWhatsAppContactPhone("abc123") || "", /valid phone number/i);
    assert.equal(validateWhatsAppContactPhone("+201012345678"), null);
  });

  it("finds existing 1:1 WhatsApp chats in the target inbox only and ignores FB/IG, groups, and other inboxes", () => {
    const conversations = [
      {
        id: "fb_1001",
        channel: "FB",
        inbox: "admissions",
        formPhone: "201012345678",
        phone: "+201012345678",
        name: "FB Lead",
      },
      {
        id: "op_201012345678",
        channel: "WA",
        inbox: "operation",
        phone: "+201012345678",
        name: "Op Chat",
      },
      {
        id: "op_grp_12345678",
        channel: "WA",
        inbox: "admissions",
        isGroup: true,
        phone: "+201012345678",
        name: "Group Chat",
      },
      {
        id: "123456789012345",
        channel: "WA",
        inbox: "admissions",
        phone: "+201099998888",
        name: "LID WA Chat",
      },
      {
        id: "966501234567",
        channel: "WA",
        inbox: "admissions",
        phone: "+966501234567",
        name: "Sara",
      },
    ];

    // Should NOT match FB or Operation chat when searching Admissions WA for 01012345678
    assert.equal(
      findExistingWhatsAppConversation(conversations, "01012345678", "admissions"),
      null
    );

    // Should match Operation WA chat when searching Operation inbox
    assert.equal(
      findExistingWhatsAppConversation(conversations, "01012345678", "operation")?.id,
      "op_201012345678"
    );

    // Should match LID-backed Admissions WA chat via phone
    assert.equal(
      findExistingWhatsAppConversation(conversations, "01099998888", "admissions")?.id,
      "123456789012345"
    );

    // Should match canonical Admissions WA chat
    assert.equal(
      findExistingWhatsAppConversation(conversations, "050 123 4567", "admissions")?.id,
      "966501234567"
    );
  });

  it("selects the right inbox filter tab so opened conversations remain visible", () => {
    assert.equal(
      resolveInboxFilterForOpenedConversation({ isArchived: true, isDone: false }, "All"),
      "Archived"
    );
    assert.equal(
      resolveInboxFilterForOpenedConversation({ isArchived: false, isDone: true }, "WA"),
      "DONE"
    );
    assert.equal(
      resolveInboxFilterForOpenedConversation({ isArchived: false, isDone: false }, "WA"),
      "WA"
    );
    assert.equal(
      resolveInboxFilterForOpenedConversation({ isArchived: false, isDone: false }, "All"),
      "All"
    );
    assert.equal(
      resolveInboxFilterForOpenedConversation({ isArchived: false, isDone: false }, "IG"),
      "All"
    );
    assert.equal(
      resolveInboxFilterForOpenedConversation({ isArchived: false, isDone: false }, "Archived"),
      "All"
    );
  });

  it("formats WhatsApp verification error codes into plain-language user messages", () => {
    assert.match(formatWhatsAppOpenError("NO_WHATSAPP_ACCOUNT"), /does not have a WhatsApp account/i);
    assert.match(formatWhatsAppOpenError("WHATSAPP_DISCONNECTED"), /not connected/i);
    assert.match(formatWhatsAppOpenError("WHATSAPP_CHECK_TIMEOUT"), /Could not verify/i);
    assert.match(formatWhatsAppOpenError("INVALID_PHONE"), /valid phone number/i);
    assert.equal(formatWhatsAppOpenError(undefined, "Custom error"), "Custom error");
  });

  it("only triggers automatic live lookup once phone numbers are complete", () => {
    // Mid-typing local prefixes must not trigger premature lookups
    assert.equal(isPhoneReadyForLiveLookup("0101234"), null);
    assert.equal(isPhoneReadyForLiveLookup("0501234"), null);
    assert.equal(isPhoneReadyForLiveLookup("+20101234"), null);
    assert.equal(isPhoneReadyForLiveLookup("+96650123"), null);

    // Complete local & international numbers trigger cleanly
    assert.deepEqual(isPhoneReadyForLiveLookup("01012345678"), {
      digits: "201012345678",
      e164: "+201012345678",
    });
    assert.deepEqual(isPhoneReadyForLiveLookup("0501234567"), {
      digits: "966501234567",
      e164: "+966501234567",
    });
    assert.deepEqual(isPhoneReadyForLiveLookup("+965 5512 3456"), {
      digits: "96555123456",
      e164: "+96555123456",
    });
    assert.deepEqual(isPhoneReadyForLiveLookup("+44 7700 900077"), {
      digits: "447700900077",
      e164: "+447700900077",
    });
  });
});

