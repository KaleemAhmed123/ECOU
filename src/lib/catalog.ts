// The catalog the LLM is allowed to choose from.
//
// The central idea of this system: the model never invents a product or a
// place. It receives the actual rows — ids, names and spoken aliases — and must
// answer with an id from that list or null. That is why there is no fuzzy
// matcher, no synonym table and no string similarity anywhere in the codebase.
// "Do you mean apples or pears?" is a question the model answers with better
// context than any edit-distance function.
//
// The catalog is small (61 products, 42 cities, 42 counties) and changes only
// when someone reseeds, so it is loaded once per process and cached.

import { prisma } from "./prisma.ts";

// Re-exported so server files that already import the catalog do not need a
// second import for the one thing they always want alongside it.
export { productName, productNameLower } from "./product-label.ts";

export type CatalogProduct = {
  id: number;
  name: string;
  /** Romanian label. Falls back to `name` when a new product has none yet. */
  nameRo: string;
  slug: string;
  category: string;
  aliases: string[];
  imported: boolean;
  seasonMonths: number[];
};

export type CatalogCity = {
  id: number;
  name: string;
  slug: string;
  countyId: number;
  countyName: string;
};

export type CatalogCounty = {
  id: number;
  name: string;
  slug: string;
};

export type Catalog = {
  products: CatalogProduct[];
  cities: CatalogCity[];
  counties: CatalogCounty[];
  productById: Map<number, CatalogProduct>;
  cityById: Map<number, CatalogCity>;
  countyById: Map<number, CatalogCounty>;
};

let cached: Catalog | null = null;
let inflight: Promise<Catalog> | null = null;

async function load(): Promise<Catalog> {
  const [products, cities, counties] = await Promise.all([
    prisma.product.findMany({ orderBy: { id: "asc" } }),
    prisma.city.findMany({ orderBy: { id: "asc" }, include: { county: true } }),
    prisma.county.findMany({ orderBy: { id: "asc" } }),
  ]);

  const p: CatalogProduct[] = products.map((r) => ({
    id: r.id,
    name: r.name,
    nameRo: r.nameRo,
    slug: r.slug,
    category: r.category,
    aliases: r.aliases,
    imported: r.imported,
    seasonMonths: r.seasonMonths,
  }));

  const c: CatalogCity[] = cities.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    countyId: r.countyId,
    countyName: r.county.name,
  }));

  const j: CatalogCounty[] = counties.map((r) => ({ id: r.id, name: r.name, slug: r.slug }));

  return {
    products: p,
    cities: c,
    counties: j,
    productById: new Map(p.map((x) => [x.id, x])),
    cityById: new Map(c.map((x) => [x.id, x])),
    countyById: new Map(j.map((x) => [x.id, x])),
  };
}

/**
 * Cached catalog. Concurrent callers during a cold start share one query via
 * `inflight` rather than each firing their own.
 */
export async function getCatalog(): Promise<Catalog> {
  if (cached) return cached;
  if (!inflight) {
    inflight = load()
      .then((c) => {
        cached = c;
        return c;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Drop the cache — used by the admin reseed path. */
export function invalidateCatalog(): void {
  cached = null;
}

/**
 * The catalog as the browser needs it: plain JSON, no Maps. The page is a
 * server component and hands this straight to the form, so the client never
 * spends a round trip fetching rows the server already had.
 */
export function toCatalogResponse(catalog: Catalog) {
  return {
    products: catalog.products.map((p) => ({
      id: p.id,
      name: p.name,
      nameRo: p.nameRo,
      slug: p.slug,
      category: p.category,
      imported: p.imported,
      seasonMonths: p.seasonMonths,
    })),
    cities: catalog.cities.map((c) => ({
      id: c.id,
      name: c.name,
      countyId: c.countyId,
      countyName: c.countyName,
    })),
    counties: catalog.counties.map((c) => ({ id: c.id, name: c.name })),
  };
}

// ------------------------------------------------------------ prompt blocks

/**
 * Product lines for the prompt.
 *
 * Both names are given, and the aliases after them, because the buyer may be
 * speaking either language — "I need apples", "am nevoie de mere" and "vreau
 * niște mere golden" all have to land on the same id. Listing the Romanian
 * label explicitly rather than leaving it buried in `aliases` also means a
 * product whose alias list is thin still resolves in Romanian.
 */
export function productPromptBlock(catalog: Catalog): string {
  return catalog.products
    .map((p) => {
      const ro = p.nameRo && p.nameRo !== p.name ? ` / ${p.nameRo}` : "";
      const aliases = p.aliases.length ? ` (also: ${p.aliases.join(", ")})` : "";
      const imported = p.imported ? " [imported]" : "";
      return `${p.id}\t${p.name}${ro}${aliases}\t${p.category}${imported}`;
    })
    .join("\n");
}

/**
 * Cities carry their county so the model can resolve "Timișoara" to the city
 * and "Timiș" to the county without us doing string surgery on the answer.
 */
export function cityPromptBlock(catalog: Catalog): string {
  return catalog.cities.map((c) => `${c.id}\t${c.name}\t${c.countyName} county`).join("\n");
}

export function countyPromptBlock(catalog: Catalog): string {
  return catalog.counties.map((c) => `${c.id}\t${c.name}`).join("\n");
}
