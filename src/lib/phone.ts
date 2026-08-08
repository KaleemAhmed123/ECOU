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
  /** Which rule set accepted it. "INTL" means it was taken on its E.164 form. */
  region?: RegionCode;
};

// Buyers are Romanian in production. During development they are not — this
// POC is being built and demoed from India, and a tester naturally speaks their
// own number, which the Romanian rules reject as "too long". Rather than make
// the tester roleplay a Romanian phone number, the buyer field understands a
// configurable home region plus anything written in full international form.
//
// Producers are a different case and stay strictly Romanian: they are Romanian
// farms by definition, and the seed asserts it.
export type RegionCode = "RO" | "IN" | "INTL";

type RegionRule = {
  /** Country calling code, no plus. */
  dialCode: string;
  /** Digits in a national number, once the trunk prefix is removed. */
  nationalLength: number;
  /** Which leading digits denote a mobile line. */
  mobile: RegExp;
  /** How the number is grouped for display. */
  groups: [number, number, number];
};

const REGIONS: Record<Exclude<RegionCode, "INTL">, RegionRule> = {
  // Mobile 07xx xxx xxx; 02xx/03xx are landlines and cannot receive SMS.
  RO: { dialCode: "40", nationalLength: 9, mobile: /^7/, groups: [3, 3, 3] },
  // Indian mobiles are ten digits starting 6-9. Landlines start 1-5.
  IN: { dialCode: "91", nationalLength: 10, mobile: /^[6-9]/, groups: [5, 5, 0] },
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

/**
 * The region a bare, plus-less buyer number is interpreted as. Set
 * BUYER_PHONE_REGION=IN while testing from India; leave it unset for Romania.
 *
 * Server-only — Next inlines nothing but NEXT_PUBLIC_* into the bundle, so on
 * the client this would silently read as RO. Client components take the region
 * as a prop instead.
 */
export function configuredBuyerRegion(): Exclude<RegionCode, "INTL"> {
  return (process.env.BUYER_PHONE_REGION || "").toUpperCase() === "IN" ? "IN" : "RO";
}

/** Apply one region's rules to a national number that has had its prefix removed. */
function resolveIn(national: string, code: Exclude<RegionCode, "INTL">): PhoneResolution {
  const rule = REGIONS[code];

  if (national.length !== rule.nationalLength) {
    const direction = national.length < rule.nationalLength ? "Too short" : "Too long";
    return {
      e164: null,
      valid: false,
      isMobile: false,
      region: code,
      reason:
        `${direction} - got ${national.length} digits, expected ${rule.nationalLength} ` +
        `after the country or trunk prefix`,
    };
  }

  const e164 = `+${rule.dialCode}${national}`;
  if (!rule.mobile.test(national)) {
    return {
      e164,
      valid: true,
      isMobile: false,
      region: code,
      reason: "This looks like a landline - it cannot receive SMS",
    };
  }

  return { e164, valid: true, isMobile: true, region: code };
}

/**
 * Strictly Romanian. Producers are Romanian farms, and the seed asserts every
 * number it generates passes this.
 *
 * The RO home region is not enough on its own: `normalizePhone` believes any
 * number written in full international form over the region it was given, which
 * is right for a buyer and wrong for a producer. So the region is checked after
 * the fact, and anything that resolved elsewhere is refused. The seed's demo
 * producer is the one deliberate exception and skips this call entirely.
 */
export function normalizeRomanianPhone(input: string | null | undefined): PhoneResolution {
  const resolved = normalizePhone(input, "RO");
  if (resolved.valid && resolved.region !== "RO") {
    return {
      e164: null,
      valid: false,
      isMobile: false,
      region: resolved.region,
      reason: `Producers must have a Romanian number - ${resolved.e164} is not one`,
    };
  }
  return resolved;
}

/**
 * The handsets that ring for real during a demo.
 *
 * A list rather than one number, because the demo is markedly better when the
 * client's own phone buzzes alongside the presenter's. Comma separated in
 * DEMO_PHONE_NUMBER; one number is simply a list of one, so nothing that
 * already worked behaves differently.
 *
 * Server only, for the same reason as `configuredBuyerRegion` — the admin form
 * takes these as a prop.
 */
export function configuredDemoPhones(): string[] {
  return parsePhoneList(process.env.DEMO_PHONE_NUMBER);
}

/** Split a comma-separated setting into numbers, dropping blanks. */
export function parsePhoneList(value: string | readonly string[] | null | undefined): string[] {
  if (!value) return [];
  const parts = Array.isArray(value) ? [...value] : String(value).split(",");
  return parts.map((part) => part.trim()).filter(Boolean);
}

/**
 * Digits only, so a stray space or dash in .env does not break the match, and
 * with a leading 00 folded away — it is the international prefix and means the
 * same thing as +, which is the other way the same number gets written.
 */
function digitsOf(value: string): string {
  const only = value.replace(/\D/g, "");
  return only.startsWith("00") ? only.slice(2) : only;
}

/**
 * Is this number one of those?
 *
 * The single definition of "that is a demo handset", used by the admin form
 * (which decides what may be saved) and by the hybrid SMS provider (which
 * decides what is really sent). The two must never disagree: a number the form
 * accepts but the provider does not recognise is a producer who silently gets a
 * mock in the middle of the live demo.
 */
export function matchesAnyPhone(
  input: string | null | undefined,
  list: string | readonly string[] | null | undefined,
): boolean {
  if (!input) return false;
  const left = digitsOf(input);
  if (!left) return false;
  return parsePhoneList(list).some((candidate) => digitsOf(candidate) === left);
}

/**
 * The rule for a producer: Romanian, with a short list of exceptions.
 *
 * Those exceptions are the demo handsets. This POC is built and demoed from
 * India, and the producers whose phones actually ring are real +91 numbers — so
 * the numbers named in DEMO_PHONE_NUMBER are taken on their own terms and
 * everything else is held to Romanian rules. Without this, the only way to
 * point the demo at a real handset is to edit .env and reseed, which throws
 * away every producer, listing and SMS log to change one row.
 *
 * `demoPhones` is an argument rather than an environment read because this also
 * runs in the browser, inside the admin form, where Next has inlined nothing
 * but NEXT_PUBLIC_*. The page passes it down.
 */
export function normalizeProducerPhone(
  input: string | null | undefined,
  demoPhones?: string | readonly string[] | null,
): PhoneResolution {
  if (matchesAnyPhone(input, demoPhones)) {
    return normalizePhone(input, "RO");
  }
  return normalizeRomanianPhone(input);
}

/**
 * The buyer's number.
 *
 * Accepts the home region's national format, and anything written in full
 * international form regardless of region — so a tester in India can put in
 * their own number without pretending to be Romanian, and a Romanian buyer
 * still just types 0722 333 444.
 */
export function normalizePhone(
  input: string | null | undefined,
  homeRegion: Exclude<RegionCode, "INTL"> = "RO",
): PhoneResolution {
  if (!input || !input.trim()) {
    return { e164: null, valid: false, isMobile: false, reason: "No phone number provided" };
  }

  const { digits, hadPlus } = digitsOnly(input);
  // 00 is the international prefix everywhere it matters, and equivalent to +.
  const international = hadPlus || digits.startsWith("00");
  const bare = digits.startsWith("00") ? digits.slice(2) : digits;

  if (international) {
    // Written in full, so believe the country code rather than the home region.
    for (const [code, rule] of Object.entries(REGIONS) as [
      Exclude<RegionCode, "INTL">,
      RegionRule,
    ][]) {
      if (bare.startsWith(rule.dialCode)) {
        return resolveIn(bare.slice(rule.dialCode.length), code);
      }
    }

    // A country we have no rules for. E.164 allows up to 15 digits including
    // the country code. We cannot tell mobile from landline here, so we accept
    // it and let the carrier decide — refusing would be worse, since the whole
    // point of the international form is to reach places we did not enumerate.
    if (bare.length >= 8 && bare.length <= 15) {
      return { e164: `+${bare}`, valid: true, isMobile: true, region: "INTL" };
    }
    return {
      e164: null,
      valid: false,
      isMobile: false,
      region: "INTL",
      reason: `An international number should be 8 to 15 digits - got ${bare.length}`,
    };
  }

  // No plus: interpret against the home region, allowing its country code or a
  // trunk zero to be present anyway.
  const rule = REGIONS[homeRegion];
  let national = bare;
  if (national.startsWith(rule.dialCode) && national.length > rule.nationalLength) {
    national = national.slice(rule.dialCode.length);
  }
  if (national.startsWith("0")) national = national.slice(1);

  return resolveIn(national, homeRegion);
}

/** Display form for the confirmation screen: +40 722 333 444, +91 63060 26859 */
export function formatPhoneForDisplay(e164: string | null | undefined): string {
  if (!e164) return "";
  for (const rule of Object.values(REGIONS)) {
    const [a, b, c] = rule.groups;
    const pattern = c
      ? new RegExp(`^\\+${rule.dialCode}(\\d{${a}})(\\d{${b}})(\\d{${c}})$`)
      : new RegExp(`^\\+${rule.dialCode}(\\d{${a}})(\\d{${b}})$`);
    const m = pattern.exec(e164);
    if (m) return `+${rule.dialCode} ${m.slice(1).join(" ")}`;
  }
  return e164;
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
