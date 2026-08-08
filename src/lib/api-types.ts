// Shapes crossing the server/client boundary.
//
// Kept in one file the client can import without pulling in Prisma or the
// Gemini SDK — importing the route's own types would drag the whole server
// dependency graph into the bundle.

export type RequestView = {
  transcript: string;
  /** What the buyer actually spoke — drives which language we answer in. */
  language: string;
  productId: number | null;
  productName: string | null;
  rawProductText: string | null;
  quantity: number | null;
  unit: string;
  quantityKg: number | null;
  quantityApproximate: boolean;
  quantityText: string;
  cityId: number | null;
  cityName: string | null;
  countyId: number | null;
  countyName: string | null;
  rawLocationText: string | null;
  buyerPhone: string | null;
  buyerPhoneE164: string | null;
  buyerPhoneValid: boolean;
  buyerPhoneReason: string | null;
  buyerName: string | null;
  variety: string | null;
  notes: string | null;
  confidence: number;
  missing: string[];
  dispatchable: boolean;
};

export type VoiceResponse = {
  requestId: string;
  request: RequestView;
  question: string | null;
  questionField?: string | null;
  /** The language the buyer spoke — the question is already written in it. */
  language: string;
  /** BCP-47 tag for speech synthesis, e.g. "ro-RO". */
  speechTag: string;
  canAskAgain: boolean;
  followUpCount: number;
  /**
   * Nothing usable came back — silence, or a language we could not read. Stated
   * explicitly rather than inferred from an empty transcript, because the client
   * has to tell "I heard nothing" apart from "I heard you but need one more
   * detail", and those look identical in the fields alone.
   */
  heardNothing: boolean;
};

export type MatchView = {
  /** Addresses /directory/producers/[id] — never a phone number. */
  producerId: number;
  name: string;
  cityName: string;
  countyName: string;
  pricePerKg: number;
  type: string;
  tier: "same-county" | "adjacent-county";
};

export type PreviewResponse = {
  matches: MatchView[];
  count: number;
  widened: boolean;
  outOfSeason: boolean;
};

export type DispatchResponse = {
  sent: number;
  failed?: number;
  matched: number;
  matches: MatchView[];
  widened?: boolean;
  outOfSeason?: boolean;
  smsPreview?: string;
  message?: string;
};

export type CatalogResponse = {
  products: {
    id: number;
    name: string;
    nameRo: string;
    slug: string;
    category: string;
    imported: boolean;
    seasonMonths: number[];
  }[];
  cities: { id: number; name: string; countyId: number; countyName: string }[];
  counties: { id: number; name: string }[];
};

export type ApiError = { error: string };

export function isApiError(value: unknown): value is ApiError {
  return typeof value === "object" && value !== null && typeof (value as ApiError).error === "string";
}
