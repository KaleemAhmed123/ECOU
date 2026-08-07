// Controlled produce catalog.
//
// This list is injected into the extraction prompt as an enum — the model picks
// an id from here or returns null. That is why there is no fuzzy matching or
// synonym-resolution layer anywhere else in the codebase.
//
// `aliases` covers what a buyer might actually say (including the Romanian word,
// since a Romanian speaker using the English UI will still say "mere"), and
// doubles as the index for the catalog browse page.
//
// `imported` matters more than it looks: the client's own spec uses "10 kg of
// bananas in Timișoara" as the flagship example, and bananas are not grown in
// Romania. Imported lines are stocked by DISTRIBUTOR producers rather than
// GROWERs, so that example returns real matches instead of an empty list.

export type ProductSeed = {
  name: string;
  slug: string;
  category: "FRUIT" | "VEGETABLE" | "GRAIN" | "DAIRY" | "OTHER";
  aliases: string[];
  /** Typical RON/kg range, used only to generate believable seed prices. */
  price: [number, number];
  imported?: boolean;
  /** Months (1-12) when a grower would plausibly have this. Empty = year-round. */
  season?: number[];
};

export const PRODUCTS: ProductSeed[] = [
  // ------------------------------------------------------------------ fruit
  { name: "Apples", slug: "apples", category: "FRUIT", aliases: ["apple", "mere", "măr", "mar"], price: [2.5, 6], season: [8, 9, 10, 11, 12, 1, 2, 3] },
  { name: "Pears", slug: "pears", category: "FRUIT", aliases: ["pear", "pere", "pară", "para"], price: [4, 9], season: [8, 9, 10, 11] },
  { name: "Plums", slug: "plums", category: "FRUIT", aliases: ["plum", "prune", "prună", "pruna"], price: [3, 7], season: [8, 9, 10] },
  { name: "Cherries", slug: "cherries", category: "FRUIT", aliases: ["cherry", "cireșe", "cirese"], price: [10, 22], season: [5, 6, 7] },
  { name: "Sour Cherries", slug: "sour-cherries", category: "FRUIT", aliases: ["sour cherry", "vișine", "visine"], price: [8, 16], season: [6, 7] },
  { name: "Peaches", slug: "peaches", category: "FRUIT", aliases: ["peach", "piersici", "piersică"], price: [5, 12], season: [7, 8, 9] },
  { name: "Apricots", slug: "apricots", category: "FRUIT", aliases: ["apricot", "caise", "caisă"], price: [6, 14], season: [6, 7, 8] },
  { name: "Grapes", slug: "grapes", category: "FRUIT", aliases: ["grape", "struguri", "strugure"], price: [4, 11], season: [8, 9, 10] },
  { name: "Strawberries", slug: "strawberries", category: "FRUIT", aliases: ["strawberry", "căpșuni", "capsuni", "căpșune"], price: [12, 28], season: [5, 6, 7] },
  { name: "Raspberries", slug: "raspberries", category: "FRUIT", aliases: ["raspberry", "zmeură", "zmeura"], price: [25, 50], season: [6, 7, 8] },
  { name: "Blueberries", slug: "blueberries", category: "FRUIT", aliases: ["blueberry", "afine", "afină"], price: [25, 55], season: [7, 8, 9] },
  { name: "Blackberries", slug: "blackberries", category: "FRUIT", aliases: ["blackberry", "mure", "mură"], price: [20, 40], season: [7, 8, 9] },
  { name: "Watermelon", slug: "watermelon", category: "FRUIT", aliases: ["watermelons", "pepene verde", "pepeni", "lubeniță"], price: [1.5, 4], season: [6, 7, 8, 9] },
  { name: "Melon", slug: "melon", category: "FRUIT", aliases: ["melons", "pepene galben", "cantaloupe"], price: [3, 7], season: [7, 8, 9] },
  { name: "Quince", slug: "quince", category: "FRUIT", aliases: ["gutui", "gutuie"], price: [5, 10], season: [9, 10, 11] },
  { name: "Walnuts", slug: "walnuts", category: "FRUIT", aliases: ["walnut", "nuci", "nucă"], price: [18, 35], season: [9, 10, 11] },
  { name: "Bananas", slug: "bananas", category: "FRUIT", aliases: ["banana", "banane", "banană"], price: [5, 9], imported: true },
  { name: "Oranges", slug: "oranges", category: "FRUIT", aliases: ["orange", "portocale", "portocală"], price: [4, 8], imported: true },
  { name: "Lemons", slug: "lemons", category: "FRUIT", aliases: ["lemon", "lămâi", "lamai", "lămâie"], price: [6, 12], imported: true },
  { name: "Mangoes", slug: "mangoes", category: "FRUIT", aliases: ["mango", "mangue"], price: [18, 35], imported: true },

  // -------------------------------------------------------------- vegetable
  { name: "Tomatoes", slug: "tomatoes", category: "VEGETABLE", aliases: ["tomato", "roșii", "rosii", "roșie"], price: [4, 14], season: [6, 7, 8, 9, 10] },
  { name: "Potatoes", slug: "potatoes", category: "VEGETABLE", aliases: ["potato", "cartofi", "cartof"], price: [1.8, 4.5] },
  { name: "Onions", slug: "onions", category: "VEGETABLE", aliases: ["onion", "ceapă", "ceapa"], price: [2, 5] },
  { name: "Carrots", slug: "carrots", category: "VEGETABLE", aliases: ["carrot", "morcovi", "morcov"], price: [2.5, 5.5] },
  { name: "Cabbage", slug: "cabbage", category: "VEGETABLE", aliases: ["varză", "varza"], price: [1.5, 4] },
  { name: "Bell Peppers", slug: "bell-peppers", category: "VEGETABLE", aliases: ["pepper", "peppers", "ardei", "ardei gras"], price: [5, 14], season: [6, 7, 8, 9, 10] },
  { name: "Cucumbers", slug: "cucumbers", category: "VEGETABLE", aliases: ["cucumber", "castraveți", "castravete"], price: [4, 12], season: [5, 6, 7, 8, 9] },
  { name: "Eggplant", slug: "eggplant", category: "VEGETABLE", aliases: ["aubergine", "vinete", "vânătă"], price: [4, 10], season: [7, 8, 9] },
  { name: "Zucchini", slug: "zucchini", category: "VEGETABLE", aliases: ["courgette", "dovlecei", "dovlecel"], price: [3, 8], season: [6, 7, 8, 9] },
  { name: "Garlic", slug: "garlic", category: "VEGETABLE", aliases: ["usturoi"], price: [12, 28] },
  { name: "Green Beans", slug: "green-beans", category: "VEGETABLE", aliases: ["beans", "fasole verde", "fasole"], price: [6, 14], season: [6, 7, 8, 9] },
  { name: "Peas", slug: "peas", category: "VEGETABLE", aliases: ["pea", "mazăre", "mazare"], price: [6, 13], season: [5, 6, 7] },
  { name: "Pumpkin", slug: "pumpkin", category: "VEGETABLE", aliases: ["dovleac"], price: [2, 5], season: [9, 10, 11] },
  { name: "Spinach", slug: "spinach", category: "VEGETABLE", aliases: ["spanac"], price: [6, 14], season: [3, 4, 5, 9, 10] },
  { name: "Lettuce", slug: "lettuce", category: "VEGETABLE", aliases: ["salată", "salata", "salad"], price: [3, 8], season: [4, 5, 6, 9, 10] },
  { name: "Beetroot", slug: "beetroot", category: "VEGETABLE", aliases: ["beet", "sfeclă roșie", "sfecla"], price: [2.5, 6] },
  { name: "Celery", slug: "celery", category: "VEGETABLE", aliases: ["țelină", "telina"], price: [4, 9] },
  { name: "Parsley Root", slug: "parsley-root", category: "VEGETABLE", aliases: ["parsley", "pătrunjel", "patrunjel"], price: [5, 12] },
  { name: "Cauliflower", slug: "cauliflower", category: "VEGETABLE", aliases: ["conopidă", "conopida"], price: [5, 12], season: [6, 7, 8, 9, 10] },
  { name: "Broccoli", slug: "broccoli", category: "VEGETABLE", aliases: ["brocoli"], price: [8, 18], season: [6, 7, 8, 9, 10] },
  { name: "Leek", slug: "leek", category: "VEGETABLE", aliases: ["leeks", "praz"], price: [4, 9], season: [9, 10, 11, 12] },
  { name: "Sweet Corn", slug: "sweet-corn", category: "VEGETABLE", aliases: ["corn on the cob", "porumb dulce"], price: [2, 6], season: [7, 8, 9] },
  { name: "Mushrooms", slug: "mushrooms", category: "VEGETABLE", aliases: ["mushroom", "ciuperci", "ciupercă"], price: [10, 22] },

  // ------------------------------------------------------------------ grain
  { name: "Wheat", slug: "wheat", category: "GRAIN", aliases: ["grâu", "grau"], price: [1.1, 1.9] },
  { name: "Maize", slug: "maize", category: "GRAIN", aliases: ["corn", "porumb"], price: [1, 1.7] },
  { name: "Barley", slug: "barley", category: "GRAIN", aliases: ["orz"], price: [1, 1.6] },
  { name: "Oats", slug: "oats", category: "GRAIN", aliases: ["ovăz", "ovaz"], price: [1.2, 2.2] },
  { name: "Rye", slug: "rye", category: "GRAIN", aliases: ["secară", "secara"], price: [1.1, 1.9] },
  { name: "Sunflower Seeds", slug: "sunflower-seeds", category: "GRAIN", aliases: ["sunflower", "floarea soarelui", "seminte"], price: [2, 3.6] },
  { name: "Rapeseed", slug: "rapeseed", category: "GRAIN", aliases: ["canola", "rapiță", "rapita"], price: [2.2, 3.4] },
  { name: "Soybeans", slug: "soybeans", category: "GRAIN", aliases: ["soy", "soia"], price: [2.4, 3.8] },

  // ------------------------------------------------------------------ dairy
  { name: "Cow Milk", slug: "cow-milk", category: "DAIRY", aliases: ["milk", "lapte", "lapte de vacă"], price: [3, 6] },
  { name: "Sheep Cheese", slug: "sheep-cheese", category: "DAIRY", aliases: ["telemea", "brânză de oaie", "branza de oaie"], price: [25, 45] },
  { name: "Cow Cheese", slug: "cow-cheese", category: "DAIRY", aliases: ["brânză de vacă", "branza de vaca", "cheese"], price: [18, 35] },
  { name: "Cașcaval", slug: "cascaval", category: "DAIRY", aliases: ["cascaval", "kashkaval"], price: [30, 55] },
  { name: "Urdă", slug: "urda", category: "DAIRY", aliases: ["urda", "ricotta"], price: [15, 28] },
  { name: "Butter", slug: "butter", category: "DAIRY", aliases: ["unt"], price: [35, 60] },
  { name: "Sour Cream", slug: "sour-cream", category: "DAIRY", aliases: ["smântână", "smantana"], price: [12, 24] },
  { name: "Yogurt", slug: "yogurt", category: "DAIRY", aliases: ["iaurt"], price: [6, 14] },

  // ------------------------------------------------------------------ other
  { name: "Eggs", slug: "eggs", category: "OTHER", aliases: ["egg", "ouă", "oua"], price: [0.8, 1.8] },
  { name: "Honey", slug: "honey", category: "OTHER", aliases: ["miere"], price: [25, 60] },
];

/**
 * The produce that is grown or made across most of the country, and that a
 * buyer is therefore most likely to ask for.
 *
 * This exists because real farms are not a uniform random sample of the
 * catalog. Nearly every mixed farm has potatoes and apples; almost none has
 * blackberries. Seeding without that distinction gave every product the same
 * thin spread, and "200 kg of apples in Timiș" — the query this demo is built
 * around — matched nobody.
 *
 * The seed uses this twice: staples are far likelier to appear on any given
 * grower, and every county with producers is guaranteed to carry all of them.
 */
export const STAPLE_SLUGS = [
  // fruit
  "apples", "plums", "pears", "grapes", "watermelon",
  // vegetables
  "potatoes", "tomatoes", "onions", "carrots", "cabbage",
  "bell-peppers", "cucumbers", "garlic", "zucchini", "pumpkin",
  // grain
  "wheat", "maize", "barley", "sunflower-seeds",
  // dairy and other
  "cow-milk", "cow-cheese", "sheep-cheese", "cascaval", "eggs", "honey",
];
