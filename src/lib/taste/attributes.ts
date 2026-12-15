import type { Category } from "@/lib/constants";

/**
 * What a style IS, beyond its brand: silhouette, cut, colors, materials,
 * collab, story, aesthetic and design era. The taste model uses these to work
 * out WHY someone likes things (the colors? the suede? the Travis Scott
 * story?) instead of just counting brands.
 *
 * Staff-saved tags (products.taste_source = 'staff', 0050) always win.
 * Otherwise everything is inferred from the name, colorway, description and
 * tags, so the whole catalog works without retagging. Pure and testable.
 */

export type Cut = "low" | "mid" | "high";

export interface StyleAttributes {
  /** Shape family: "Jordan 1", "Dunk", "Samba", "Hoodie". */
  silhouette: string | null;
  cut: Cut | null;
  /** Color families: "black", "earth", "cream", "red"… */
  colors: string[];
  /** Overall palette: "earth tones", "neutrals", "bold", "monochrome", "pastel", "metallic". */
  palette: string[];
  materials: string[];
  collaborator: string | null;
  /** "collab", "OG colorway", "player exclusive", "pop culture", "holiday", "Houston"… */
  story: string[];
  /** Aesthetic: "basketball heritage", "runner", "terrace", "skate", "luxury"… */
  style: string[];
  /** Decade the silhouette was first designed: "'80s", "'90s"… */
  era: string | null;
}

export interface AttributeSource {
  brand: string;
  model: string;
  colorway: string | null;
  category: Category;
  description?: string | null;
  tags?: string[] | null;
  silhouette?: string | null;
  cut?: Cut | null;
  colors?: string[] | null;
  materials?: string[] | null;
  collaborator?: string | null;
  story_tags?: string[] | null;
  style_tags?: string[] | null;
  release_year?: number | null;
  taste_source?: "staff" | null;
}

// ---------------------------------------------------------------- colors ----

/** Shade word -> color family. Order matters only for readability. */
const SHADES: [RegExp, string[]][] = [
  [/\b(black|triple black|blackout|obsidian black|anthracite|onyx|core black|noir)\b/, ["black"]],
  [/\b(white|summit white|cloud white|ftwr white|triple white|ivory)\b/, ["white"]],
  [/\b(grey|gray|cement|smoke|wolf grey|cool grey|shadow|graphite|ash|charcoal|pewter|stealth)\b/, ["grey"]],
  [/\b(red|infrared|bred|fire red|varsity red|gym red|crimson|chili|cherry|burgundy|maroon|team red|chicago)\b/, ["red"]],
  [/\b(blue|royal|navy|obsidian|university blue|unc|carolina|powder blue|military blue|sky|cobalt|indigo|denim|teal|aqua|french blue|game royal|midnight navy)\b/, ["blue"]],
  [/\b(green|pine|lucky green|kelly|forest|emerald|mint|sage|seafoam|celtics|gorge green|stadium green)\b/, ["green"]],
  [/\b(olive|khaki|army|military|cargo|medium olive|sequoia|oil green)\b/, ["green", "earth"]],
  [/\b(yellow|maize|gold dart|tour yellow|lemon|lightning|volt|citron|sulfur)\b/, ["yellow"]],
  [/\b(orange|total orange|safety orange|starfish|mandarin|tangerine|rust|copper)\b/, ["orange"]],
  [/\b(pink|rose|blush|bubblegum|salmon|fuchsia|magenta|valentine'?s?)\b/, ["pink"]],
  [/\b(purple|court purple|grape|lilac|lavender|violet|plum|concord|field purple|aubergine)\b/, ["purple"]],
  [/\b(brown|mocha|chocolate|baroque brown|cacao|coffee|dark chocolate|tobacco|cinnamon|hazel|pecan|velvet brown|archaeo brown)\b/, ["earth"]],
  [/\b(tan|wheat|flax|desert|sand|dune|khaki|camel|tobacco|hemp|clay|terra|earth|mushroom|taupe|beige|oatmeal|stone)\b/, ["earth"]],
  [/\b(cream|sail|bone|off[- ]white|light bone|coconut milk|vanilla|pale ivory|phantom|summit|natural|ecru|muslin|light cream|oat)\b/, ["cream"]],
  [/\b(gold|metallic gold|silver|metallic silver|chrome|bronze|metallic)\b/, ["metallic"]],
  [/\b(panda|oreo|zebra)\b/, ["black", "white"]],
  [/\b(multi|multicolor|multi-color|what the|rainbow|tie[- ]dye|camo)\b/, ["multi"]],
];

const PASTELS = /\b(pastel|lilac|lavender|mint|baby blue|powder blue|blush|seafoam|ice blue|light pink|soft pink|pale)\b/;
const BOLD = new Set(["red", "blue", "green", "yellow", "orange", "pink", "purple", "multi"]);
const NEUTRAL = new Set(["black", "white", "grey", "cream"]);

export function colorFamilies(text: string): string[] {
  const t = ` ${text.toLowerCase()} `;
  const out = new Set<string>();
  for (const [re, fams] of SHADES) if (re.test(t)) fams.forEach((f) => out.add(f));
  // "Off-White" the label isn't a color; "off white" the shade is.
  if (/\boff-white\b/i.test(text) && /\bvirgil|c\/o|\boff-white\s+x\b|\bx\s+off-white\b/i.test(text)) out.delete("cream");
  return [...out];
}

export function paletteOf(colors: string[], text: string): string[] {
  const out: string[] = [];
  const set = new Set(colors);
  if (!set.size) return out;
  if (set.has("earth") || (set.has("green") && /olive|khaki|army|sequoia/i.test(text))) out.push("earth tones");
  if ([...set].every((c) => NEUTRAL.has(c) || c === "earth")) out.push("neutrals");
  if ([...set].some((c) => BOLD.has(c))) out.push("bold color");
  if (set.size === 1 || /\btriple\b|\bmonochrome\b|\bblackout\b|\bwhiteout\b/i.test(text)) out.push("monochrome");
  if (PASTELS.test(text.toLowerCase())) out.push("pastel");
  if (set.has("metallic")) out.push("metallic");
  return out;
}

// ------------------------------------------------------------- materials ----

const MATERIALS: [RegExp, string][] = [
  [/\bpatent\b/, "patent leather"],
  [/\b(hairy suede|suede|reverse suede)\b/, "suede"],
  [/\bnubuck\b/, "nubuck"],
  [/\b(tumbled leather|full[- ]grain|premium leather|leather)\b/, "leather"],
  [/\b(flyknit|primeknit|knit)\b/, "knit"],
  [/\b(mesh|ripstop)\b/, "mesh"],
  [/\bcanvas\b/, "canvas"],
  [/\b(corduroy|cord)\b/, "corduroy"],
  [/\b(satin|silk)\b/, "satin"],
  [/\b(denim|jean)\b/, "denim"],
  [/\b(gore-?tex|gtx)\b/, "Gore-Tex"],
  [/\b(reflective|3m)\b/, "reflective"],
  [/\b(croc|snakeskin|python|ostrich|exotic)\b/, "exotic print"],
  [/\b(velvet|velour)\b/, "velvet"],
  [/\b(wool|tweed|felt|sherpa|shearling|fleece)\b/, "wool / fleece"],
  [/\b(nylon|tech fleece|windbreaker|puffer)\b/, "nylon / tech"],
  [/\b(heavyweight cotton|cotton|jersey|french terry)\b/, "cotton"],
  [/\b(hemp)\b/, "hemp"],
  [/\b(gum sole|gum bottom|gum)\b/, "gum sole"],
  [/\b(translucent|icy|clear sole)\b/, "icy sole"],
];

// ---------------------------------------------------------- collaborators ----

/** Canonical name -> how it shows up in names and descriptions. */
const COLLABS: [string, RegExp][] = [
  ["Travis Scott", /\b(travis scott|cactus jack|cact\.?us)\b/],
  ["Off-White", /\b(off-white|virgil|the ten)\b/],
  ["Fragment", /\b(fragment|hiroshi fujiwara)\b/],
  ["Union LA", /\bunion\b/],
  ["A Ma Maniere", /\b(a ma mani[eè]re)\b/],
  ["sacai", /\bsacai\b/],
  ["Stussy", /\bst[uü]ssy\b/],
  ["Supreme", /\bsupreme\b/],
  ["Palace", /\bpalace\b/],
  ["J Balvin", /\bj\.? ?balvin\b/],
  ["Bad Bunny", /\bbad bunny\b/],
  ["KAWS", /\bkaws\b/],
  ["Comme des Garcons", /\b(comme des gar[cç]ons|cdg)\b/],
  ["Fear of God", /\b(fear of god|essentials)\b/],
  ["Aime Leon Dore", /\b(aim[eé] leon dore|ald)\b/],
  ["Concepts", /\bconcepts\b/],
  ["Salehe Bembury", /\bsalehe\b/],
  ["Kith", /\b(kith|ronnie fieg)\b/],
  ["BAPE", /\b(bape|a bathing ape)\b/],
  ["Undefeated", /\b(undefeated|undftd)\b/],
  ["Patta", /\bpatta\b/],
  ["Levi's", /\blevi'?s\b/],
  ["Dior", /\bdior\b/],
  ["Louis Vuitton", /\b(louis vuitton|lv)\b/],
  ["Ben & Jerry's", /\bben (&|and) jerry'?s|chunky dunky\b/],
  ["Grateful Dead", /\bgrateful dead\b/],
  ["Eminem", /\b(eminem|shady)\b/],
  ["NOCTA / Drake", /\b(nocta|drake)\b/],
  ["Pharrell", /\b(pharrell|humanrace)\b/],
  ["CLOT", /\bclot\b/],
  ["atmos", /\batmos\b/],
  ["Trophy Room", /\btrophy room\b/],
  ["Social Status", /\bsocial status\b/],
  ["Corteiz", /\b(corteiz|crtz)\b/],
  ["Tom Sachs", /\btom sachs\b/],
  ["Sean Wotherspoon", /\bwotherspoon\b/],
  ["JJJJound", /\bjjjjound\b/],
  ["Awake NY", /\bawake\b/],
  ["Wales Bonner", /\bwales bonner\b/],
  ["Jacquemus", /\bjacquemus\b/],
  ["Billie Eilish", /\bbillie eilish\b/],
  ["Futura", /\bfutura\b/],
  ["Parra", /\bparra\b/],
  ["Medicom", /\b(medicom|be@rbrick)\b/],
  ["J. Cole", /\bj\.? ?cole\b/],
  ["Tiffany & Co.", /\btiffany\b/],
  ["Kendrick Lamar", /\b(kendrick|pglang)\b/],
  ["Jarritos", /\bjarritos\b/],
  ["Size?", /\bsize\?/],
];

// ----------------------------------------------------------- silhouettes ----

interface Family {
  name: string;
  re: RegExp;
  style: string[];
  /** Year the shape first came out. */
  year?: number;
}

/** Most specific first. Matched against "brand model". */
const FAMILIES: Family[] = [
  { name: "Jordan 1", re: /\b(air )?jordan 1\b|\baj1\b|\bjordan one\b/, style: ["basketball heritage"], year: 1985 },
  { name: "Jordan 3", re: /\b(air )?jordan 3\b|\baj3\b/, style: ["basketball heritage"], year: 1988 },
  { name: "Jordan 4", re: /\b(air )?jordan 4\b|\baj4\b/, style: ["basketball heritage"], year: 1989 },
  { name: "Jordan 5", re: /\b(air )?jordan 5\b|\baj5\b/, style: ["basketball heritage"], year: 1990 },
  { name: "Jordan 6", re: /\b(air )?jordan 6\b|\baj6\b/, style: ["basketball heritage"], year: 1991 },
  { name: "Jordan 11", re: /\b(air )?jordan 11\b|\baj11\b/, style: ["basketball heritage"], year: 1995 },
  { name: "Jordan 12", re: /\b(air )?jordan 12\b|\baj12\b/, style: ["basketball heritage"], year: 1996 },
  { name: "Jordan 13", re: /\b(air )?jordan 13\b|\baj13\b/, style: ["basketball heritage"], year: 1997 },
  { name: "Jordan (other)", re: /\b(air )?jordan \d+\b/, style: ["basketball heritage"] },
  { name: "SB Dunk", re: /\bsb dunk\b|\bdunk sb\b|\bnike sb\b/, style: ["skate", "basketball heritage"], year: 2002 },
  { name: "Dunk", re: /\bdunk\b/, style: ["basketball heritage"], year: 1985 },
  { name: "Air Force 1", re: /\b(air force 1|af1|air force one)\b/, style: ["basketball heritage"], year: 1982 },
  { name: "Blazer", re: /\bblazer\b/, style: ["basketball heritage"], year: 1973 },
  { name: "Air Max 1", re: /\bair max 1\b|\bam1\b/, style: ["runner"], year: 1987 },
  { name: "Air Max 90", re: /\bair max 90\b|\bam90\b/, style: ["runner"], year: 1990 },
  { name: "Air Max 95", re: /\bair max 95\b|\bam95\b/, style: ["runner"], year: 1995 },
  { name: "Air Max 97", re: /\bair max 97\b|\bam97\b/, style: ["runner"], year: 1997 },
  { name: "Air Max Plus", re: /\bair max plus\b|\btn\b/, style: ["runner"], year: 1998 },
  { name: "Air Max (other)", re: /\bair max\b/, style: ["runner"] },
  { name: "Vomero 5", re: /\bvomero\b/, style: ["runner", "tech runner"], year: 2008 },
  { name: "Cortez", re: /\bcortez\b/, style: ["runner"], year: 1972 },
  { name: "Air Foamposite", re: /\bfoamposite\b/, style: ["basketball heritage"], year: 1997 },
  { name: "Yeezy 350", re: /\b(yeezy )?(boost )?350\b/, style: ["hype runner"], year: 2015 },
  { name: "Yeezy 700", re: /\b(yeezy )?(boost )?700\b/, style: ["hype runner", "chunky"], year: 2017 },
  { name: "Yeezy Slide / Foam", re: /\b(yeezy slide|foam runner|foam rnr)\b/, style: ["futuristic"], year: 2019 },
  { name: "Yeezy (other)", re: /\byeezy\b/, style: ["futuristic"] },
  { name: "Samba", re: /\bsamba\b/, style: ["terrace"], year: 1950 },
  { name: "Gazelle", re: /\bgazelle\b/, style: ["terrace"], year: 1966 },
  { name: "Campus", re: /\bcampus\b/, style: ["terrace", "skate"], year: 1983 },
  { name: "Spezial", re: /\bspezial\b/, style: ["terrace"], year: 1979 },
  { name: "Superstar", re: /\bsuperstar\b/, style: ["basketball heritage"], year: 1969 },
  { name: "Forum", re: /\bforum\b/, style: ["basketball heritage"], year: 1984 },
  { name: "NB 550", re: /\b(new balance )?550\b/, style: ["basketball heritage"], year: 1989 },
  { name: "NB 990", re: /\b99[0-3](v\d)?\b/, style: ["dad runner"], year: 1982 },
  { name: "NB 2002R", re: /\b2002r?\b/, style: ["tech runner"], year: 2010 },
  { name: "NB 1906R", re: /\b1906r?\b/, style: ["tech runner"], year: 2009 },
  { name: "NB 9060", re: /\b9060\b/, style: ["chunky", "tech runner"], year: 2022 },
  { name: "NB 530", re: /\b530\b/, style: ["tech runner"], year: 1992 },
  { name: "Gel-Kayano 14", re: /\bkayano\b/, style: ["tech runner"], year: 2008 },
  { name: "Gel-1130", re: /\bgel-?1130\b/, style: ["tech runner"], year: 2008 },
  { name: "Gel-Lyte III", re: /\bgel-?lyte\b/, style: ["runner"], year: 1990 },
  { name: "Salomon XT-6", re: /\bxt-?[46]\b|\bsalomon\b/, style: ["outdoor", "tech runner"], year: 2013 },
  { name: "Chuck 70", re: /\b(chuck 70|chuck taylor|all star)\b/, style: ["classic canvas"], year: 1970 },
  { name: "Old Skool", re: /\bold skool\b/, style: ["skate"], year: 1977 },
  { name: "Sk8-Hi", re: /\bsk8-?hi\b/, style: ["skate"], year: 1978 },
  { name: "Clog / Slide", re: /\b(clog|slide|crocs|birkenstock|boston)\b/, style: ["comfort"] },
  { name: "Boot", re: /\b(boot|timberland|6-inch|chelsea)\b/, style: ["boots", "outdoor"] },
  // Apparel / accessories
  { name: "Hoodie", re: /\b(hoodie|hooded sweatshirt|pullover hood)\b/, style: ["streetwear"] },
  { name: "Crewneck", re: /\b(crewneck|crew neck|sweatshirt)\b/, style: ["streetwear"] },
  { name: "Tee", re: /\b(tee|t-shirt|t shirt)\b/, style: ["streetwear"] },
  { name: "Jacket", re: /\b(jacket|puffer|parka|windbreaker|varsity|bomber|coat)\b/, style: ["outerwear"] },
  { name: "Pants", re: /\b(pants|sweatpants|joggers|cargos?|jeans|trousers)\b/, style: ["streetwear"] },
  { name: "Shorts", re: /\bshorts\b/, style: ["streetwear"] },
  { name: "Jersey", re: /\bjersey\b/, style: ["sportswear"] },
  { name: "Hat", re: /\b(hat|cap|beanie|fitted|snapback|trucker)\b/, style: ["accessories"] },
  { name: "Bag", re: /\b(bag|backpack|tote|duffle|crossbody|wallet)\b/, style: ["accessories"] },
];

const LUXURY = /\b(dior|louis vuitton|gucci|balenciaga|prada|rick owens|maison margiela|margiela|bottega|saint laurent|ysl|givenchy|amiri|alexander mcqueen|off-white|chrome hearts|celine|loewe|valentino|versace|golden goose)\b/;
const HYPE_BRANDS = /\b(yeezy|supreme|bape|fear of god|chrome hearts|travis scott|off-white|sp5der|corteiz|denim tears|hellstar|gallery dept|essentials|stussy|palace|kith)\b/;
const OUTDOOR = /\b(acg|gore-?tex|trail|salomon|arc'?teryx|the north face|tnf|hoka|on cloud|timberland)\b/;

// ----------------------------------------------------------------- story ----

const STORY: [RegExp, string][] = [
  [/\b(og|original colorway|og colorway)\b/, "OG colorway"],
  [/\b(retro|reissue|re-issue|remastered|reimagined|'85)\b/, "retro reissue"],
  [/\b(pe|player exclusive|player edition)\b/, "player exclusive"],
  [/\b(sample|f&f|friends (and|&) family|promo)\b/, "sample / F&F"],
  [/\b(space jam|spider-?man|spiderverse|toy story|simpsons|looney|marvel|star wars|batman|pokemon|sesame|sponge ?bob|stranger things|tom and jerry|lego)\b/, "pop culture"],
  [/\b(halloween|christmas|xmas|valentine'?s?|easter|chinese new year|cny|year of the|day of the dead|dia de|thanksgiving|lunar new year)\b/, "holiday"],
  [/\b(houston|h-?town|astros|rockets|texas|htx|oilers|third ward)\b/, "Houston"],
  [/\b(chicago|new york|nyc|los angeles|tokyo|london|paris|city pack|brooklyn|philly|detroit|atlanta|miami)\b/, "city story"],
  [/\b(olympic|world cup|all-?star|championship|finals|mvp|playoffs)\b/, "sports moment"],
  [/\b(reverse|what the|mismatch|split)\b/, "remix colorway"],
  [/\b(pride|be true|n7|black history|bhm)\b/, "cause / community"],
  [/\b(limited|numbered|\/\d{2,4}\b|1 of)\b/, "limited run"],
  [/\b(vintage|deadstock from|y2k|90s|80s|archive)\b/, "vintage / archive"],
];

// --------------------------------------------------------------------- api ----

const clean = (xs: (string | null | undefined)[]) =>
  [...new Set(xs.map((x) => (x ?? "").trim()).filter(Boolean))];

function decade(year: number): string {
  const d = Math.floor(year / 10) * 10;
  return d < 2000 ? `'${String(d).slice(2)}s` : `${d}s`;
}

export function inferAttributes(src: AttributeSource): StyleAttributes {
  const name = `${src.brand} ${src.model}`.toLowerCase();
  const color = (src.colorway ?? "").toLowerCase();
  const extra = `${(src.tags ?? []).join(" ")} ${src.description ?? ""}`.toLowerCase();
  const all = `${name} ${color} ${extra}`;

  const family = FAMILIES.find((f) => f.re.test(name)) ?? FAMILIES.find((f) => f.re.test(all));
  const silhouette = family?.name ?? (src.model.replace(/\b(retro|og|sp|qs|prm|premium|se|low|mid|high|hi)\b/gi, "").trim() || null);

  let cut: Cut | null = null;
  if (src.category === "sneakers") {
    if (/\b(high|hi)\b/.test(name)) cut = "high";
    else if (/\bmid\b/.test(name)) cut = "mid";
    else if (/\blow\b/.test(name)) cut = "low";
    else if (family && ["Dunk", "SB Dunk", "Samba", "Gazelle", "Campus", "Spezial", "Old Skool"].includes(family.name)) cut = "low";
    else if (family?.name === "Jordan 1") cut = "high";
    else if (family?.name === "Sk8-Hi") cut = "high";
  }

  const colors = colorFamilies(`${color} ${src.tags?.join(" ") ?? ""}`);
  const materials = clean(MATERIALS.filter(([re]) => re.test(all)).map(([, m]) => m));

  // Collaborator: dictionary first, then "Brand x Name" in the model name.
  let collaborator = COLLABS.find(([, re]) => re.test(all))?.[0] ?? null;
  if (!collaborator) {
    const m = src.model.match(/\bx\s+([A-Z][\w'&.\-]*(?:\s+[A-Z][\w'&.\-]*){0,2})/);
    if (m) collaborator = m[1].trim();
  }

  const story = STORY.filter(([re]) => re.test(all)).map(([, s]) => s);
  if (collaborator) story.unshift("collab");

  const style = [...(family?.style ?? [])];
  if (LUXURY.test(all)) style.push("luxury");
  if (HYPE_BRANDS.test(all)) style.push("hype streetwear");
  if (OUTDOOR.test(all)) style.push("outdoor");

  const designYear = src.release_year && !family?.year ? src.release_year : family?.year ?? null;

  return {
    silhouette,
    cut,
    colors,
    palette: paletteOf(colors, `${color}`),
    materials,
    collaborator,
    story: clean(story),
    style: clean(style),
    era: designYear ? decade(designYear) : null,
  };
}

/**
 * Attributes for a style: staff-saved values when the product was tagged by
 * staff, inferred values otherwise (staff values still fill any gaps).
 */
export function styleAttributes(src: AttributeSource): StyleAttributes {
  const inferred = inferAttributes(src);
  const staff = src.taste_source === "staff";
  const list = (saved: string[] | null | undefined, guess: string[]) => (saved && saved.length ? saved : guess);
  const one = <T,>(saved: T | null | undefined, guess: T): T => (saved != null && saved !== "" ? saved : guess);

  const colors = list(src.colors, inferred.colors);
  // Staff leaving "collab" blank means none: name-based guesses ("Union")
  // can be wrong, and staff know better.
  const collaborator = staff ? src.collaborator?.trim() || null : one(src.collaborator, inferred.collaborator);
  const story = list(src.story_tags, inferred.story).filter((s) => s !== "collab");
  return {
    silhouette: one(src.silhouette, inferred.silhouette),
    cut: one(src.cut, inferred.cut),
    colors,
    palette: colors === inferred.colors ? inferred.palette : paletteOf(colors, src.colorway ?? ""),
    materials: list(src.materials, inferred.materials),
    collaborator,
    story: collaborator ? ["collab", ...story] : story,
    style: list(src.style_tags, inferred.style),
    era: inferred.era ?? (src.release_year ? decade(src.release_year) : null),
  };
}

/** Suggestions for the admin tag editor ("fill from name"). */
export const TASTE_SUGGESTIONS = {
  colors: ["black", "white", "grey", "cream", "earth", "red", "blue", "green", "yellow", "orange", "pink", "purple", "metallic", "multi"],
  materials: [...new Set(MATERIALS.map(([, m]) => m))],
  story: [...new Set(["collab", ...STORY.map(([, s]) => s)])],
  style: [
    "basketball heritage", "runner", "tech runner", "dad runner", "hype runner", "terrace", "skate", "chunky",
    "futuristic", "classic canvas", "comfort", "boots", "outdoor", "luxury", "hype streetwear", "streetwear",
    "outerwear", "sportswear", "accessories",
  ],
} as const;
