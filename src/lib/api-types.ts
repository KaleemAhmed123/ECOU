// Shapes crossing the server/client boundary.
//
// Kept in one file the client can import without pulling in Prisma or the
// Gemini SDK — importing the route's own types would drag the whole server
// dependency graph into the bundle.

export type RequestView = {
  transcript: string;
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
  canAskAgain: boolean;
  followUpCount: number;
};

export type MatchView = {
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
  products: { id: number; name: string; category: string; imported: boolean; seasonMonths: number[] }[];
  cities: { id: number; name: string; countyId: number; countyName: string }[];
  counties: { id: number; name: string }[];
};

export type ApiError = { error: string };

export function isApiError(value: unknown): value is ApiError {
  return typeof value === "object" && value !== null && typeof (value as ApiError).error === "string";
}
