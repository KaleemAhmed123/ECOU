// Romanian phone normalization.
//
// This matters more than it looks. A mis-heard city is visibly wrong on the
// confirmation screen; a mis-heard phone number is *silently* wrong - the SMS
// still sends, the farmer still calls, and it goes nowhere. So the buyer's
// number is always shown back as editable digits, and this module decides
// whether what we have is dialable at all.
//
// Romanian numbering:
//   mobile    07xx xxx xxx      -> +407xxxxxxxx
//   landline  02xx / 03xx ...   -> +402xxxxxxxx  (cannot receive SMS)

export type PhoneResolution = {
  /** E.164 form, or null when the input cannot be salvaged. */
  e164: string | null;
  valid: boolean;
  /** Only mobile numbers can receive an SMS. */
  isMobile: boolean;
  reason?: string;
};

/**
 * Speech-to-text often renders spoken digits with spaces, dots or dashes
 * ("0 7 2 2 - 33 44 55"), and sometimes prefixes a spoken "plus". Strip
 * everything that is not a digit, keeping a leading + only.
 */
function digitsOnly(input: string): { digits: string; hadPlus: boolean } {
  const trimmed = input.trim();
  const hadPlus = trimmed.startsWith("+");
  return { digits: trimmed.replace(/\D/g, ""), hadPlus };
}

export function normalizeRomanianPhone(input: string | null | undefined): PhoneResolution {
  if (!input || !input.trim()) {
    return { e164: null, valid: false, isMobile: false, reason: "No phone number provided" };
  }

  let { digits } = digitsOnly(input);

  // 0040... -> 40...
  if (digits.startsWith("0040")) digits = digits.slice(2);

  let national: string;
  if (digits.startsWith("40")) {
    national = digits.slice(2);
  } else if (digits.startsWith("0")) {
    national = digits.slice(1);
  } else {
    national = digits;
  }

  // A Romanian national number (without the trunk 0) is 9 digits.
  if (national.length !== 9) {
    return {
      e164: null,
      valid: false,
      isMobile: false,
      reason:
        national.length < 9
          ? `Too short - got ${national.length} digits, expected 9 after the country or trunk prefix`
          : `Too long - got ${national.length} digits, expected 9 after the country or trunk prefix`,
    };
  }

  const e164 = `+40${national}`;
  const isMobile = national.startsWith("7");

  if (!isMobile) {
    return {
      e164,
      valid: true,
      isMobile: false,
      reason: "This looks like a landline - it cannot receive SMS",
    };
  }

  return { e164, valid: true, isMobile: true };
}

/** Display form for the confirmation screen: +40 722 333 444 */
export function formatPhoneForDisplay(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = /^\+40(\d{3})(\d{3})(\d{3})$/.exec(e164);
  return m ? `+40 ${m[1]} ${m[2]} ${m[3]}` : e164;
}

/**
 * wa.me deep link so a farmer can open WhatsApp with one tap instead of
 * copying the number. Included in the SMS body alongside the plain number.
 */
export function whatsappLink(e164: string | null | undefined): string | null {
  if (!e164) return null;
  const digits = e164.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}
