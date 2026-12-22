import assert from "node:assert/strict";
import {
  buildWhatsAppUrl,
  cleanStoredPublicLinks,
  normalizeWhatsAppDigits,
  resolvePublicLinks,
  safeHttpsUrl,
} from "./publicLinks.ts";

// Incomplete or invalid numbers must never generate broken WhatsApp links
assert.equal(normalizeWhatsAppDigits("0801 234"), null);
assert.equal(normalizeWhatsAppDigits("abc"), null);

// Nigerian 11-digit local number normalizes cleanly to 234...
assert.equal(normalizeWhatsAppDigits("0800 123 4567"), "2348001234567");
assert.equal(normalizeWhatsAppDigits("+234 800 123 4567"), "2348001234567");
assert.ok(buildWhatsAppUrl("0800 123 4567")?.startsWith("https://wa.me/2348001234567?text="));

// Only HTTPS URLs allowed
assert.equal(safeHttpsUrl("http://example.com"), null);
assert.equal(safeHttpsUrl("javascript:alert(1)"), null);
assert.equal(safeHttpsUrl("https://selar.co/frostgospel"), "https://selar.co/frostgospel");

// Clean stored links rejects invalid URLs and short bank account numbers
const cleaned = cleanStoredPublicLinks({
  whatsappNumber: "0800 123 4567",
  donationUrl: "https://selar.co/frostgospel",
  donationBankName: "GTBank",
  donationAccountName: "FrostGospel",
  donationAccountNumber: "0123456789",
  facebookUrl: "http://insecure.example",
  youtubeUrl: "https://youtube.com/@frostgospel",
});
assert.equal(cleaned.whatsappNumber, "2348001234567");
assert.equal(cleaned.facebookUrl, "");
assert.equal(cleaned.youtubeUrl, "https://youtube.com/@frostgospel");
assert.equal(cleaned.donationAccountNumber, "0123456789");

// Admin-saved values take priority over env defaults
const resolved = resolvePublicLinks(cleaned, {
  WHATSAPP_NUMBER: "2348111111111",
  FACEBOOK_URL: "https://facebook.com/frostgospel",
});
assert.ok(resolved.whatsappUrl?.includes("2348001234567"));
assert.equal(resolved.facebookUrl, "https://facebook.com/frostgospel");
assert.deepEqual(resolved.bankTransfer, {
  bankName: "GTBank",
  accountName: "FrostGospel",
  accountNumber: "0123456789",
});

// Bank transfer omitted unless all 3 fields are valid
const incomplete = resolvePublicLinks({ donationBankName: "GTBank" }, {});
assert.equal(incomplete.bankTransfer, null);

console.log("Public links and donation checks passed.");
