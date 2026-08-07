// The catalog, for the confirmation screen's dropdowns.
//
// The buyer can override anything the model decided, and an override has to
// resolve to a real id — so the form is populated from the same rows the
// extraction prompt saw. Nothing here is secret; it is the shop window.

import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/catalog";

export async function GET() {
  try {
    const catalog = await getCatalog();
    return NextResponse.json({
      products: catalog.products.map((p) => ({
        id: p.id,
        name: p.name,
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
    });
  } catch (err) {
    console.error("[api/catalog]", err);
    return NextResponse.json({ error: "Could not load the catalogue." }, { status: 500 });
  }
}
