// ─────────────────────────────────────────────────────────────────────────────
// PERSISTENCE KEY
//
// localStorage is a browser built-in key/value store that survives page reloads
// and browser restarts (unlike variables, which reset every time the page loads).
// We use a versioned key ("…-v1") so that if we ever change the data shape in a
// breaking way, we can bump to "-v2" and old saved data won't be misread as
// the new format.  It's a simple future-proofing habit.
// ─────────────────────────────────────────────────────────────────────────────
const STORAGE_KEY = "garden-planner-state-v1";

// ─────────────────────────────────────────────────────────────────────────────
// LOOKUP TABLES  (arrays of objects — never raw strings scattered through code)
//
// Each constant is an array of objects with at least { value, label }.
//   value  — the machine-readable key that gets SAVED in state and data-attributes.
//   label  — the human-readable string shown in <select> and legend elements.
//
// Keeping both in one place is the "single source of truth" principle:
// if you rename a terrain type you touch this array and NOWHERE else.
// Functions like optionsMarkup() and validValue() consume these arrays directly.
// ─────────────────────────────────────────────────────────────────────────────
const TERRAIN_TYPES = [
  { value: "empty", label: "Open soil", color: "#e0d0a8" },
  { value: "bed", label: "Raised bed", color: "#7b572b" },
  { value: "path", label: "Path", color: "#b7a48b" },
  { value: "water", label: "Water", color: "#5f97b2" },
  { value: "compost", label: "Compost", color: "#5f563d" },
  { value: "structure", label: "Structure", color: "#8d6e58" },
  { value: "fence", label: "Fence", color: "#6b5544" },
  { value: "pergola", label: "Pergola/Arch", color: "#7d6045" }
];

const SUN_EXPOSURES = [
  { value: "full", label: "Full sun", short: "Full" },
  { value: "partial", label: "Partial sun", short: "Part" },
  { value: "shade", label: "Shade", short: "Shade" }
];

const CROP_FAMILIES = [
  { value: "", label: "None" },
  { value: "allium", label: "Allium" },
  { value: "brassica", label: "Brassica" },
  { value: "cucurbit", label: "Cucurbit" },
  { value: "fruiting", label: "Fruiting" },
  { value: "leafy", label: "Leafy" },
  { value: "legume", label: "Legume" },
  { value: "root", label: "Root" },
  { value: "perennial", label: "Perennial" },
  { value: "cover", label: "Cover crop" }
];

const IRRIGATION_METHODS = [
  { value: "drip", label: "Drip" },
  { value: "sprinkler", label: "Sprinkler" },
  { value: "soaker", label: "Soaker hose" },
  { value: "hand", label: "Hand water" }
];

const WATER_FREQUENCIES = [
  { value: "daily", label: "Daily" },
  { value: "twice-week", label: "Twice/week" },
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Bi-weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "as-needed", label: "As needed" }
];

// USDA hardiness zones rank cold-hardiness from 2 (coldest) to 11 (tropical).
// Zone 6 = average annual minimum around -10°F — common in the US Midwest.
// Each plant in PLANT_LIBRARY lists the zones where it reliably overwinters or
// grows as an annual.  The zone filter in the library uses this number.
const USDA_ZONES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

// ─────────────────────────────────────────────────────────────────────────────
// STRUCTURE LOOKUP TABLES  (added alongside the fence/pergola/elevation features)
//
// These mirror the TERRAIN_TYPES pattern above.  CSS classes are generated from
// the `value` field (e.g. "wood" → class "bed-wood", "picket" → "fence-picket").
// That means every value here must have a matching rule in styles.css.
// ─────────────────────────────────────────────────────────────────────────────
const BED_MATERIALS = [
  { value: "none", label: "No border" },
  { value: "wood", label: "Wood boards" },
  { value: "metal", label: "Cor-Ten metal" },
  { value: "stone", label: "Stone/brick" },
  { value: "galvanized", label: "Galvanized" },
  { value: "plastic", label: "Plastic edging" }
];

const FENCE_TYPES = [
  { value: "picket", label: "Picket" },
  { value: "privacy", label: "Privacy board" },
  { value: "split-rail", label: "Split rail" },
  { value: "chain-link", label: "Chain link" },
  { value: "wire", label: "Wire/livestock" },
  { value: "bamboo", label: "Bamboo" }
];

const PERGOLA_TYPES = [
  { value: "pergola", label: "Pergola" },
  { value: "arch", label: "Gate arch" },
  { value: "arbor", label: "Arbor" },
  { value: "trellis", label: "Trellis" }
];

const ELEVATION_LEVELS = [
  { value: 0, label: "Ground level" },
  { value: 1, label: "+6 in" },
  { value: 2, label: "+12 in (raised)" },
  { value: 3, label: "+18 in (high raised)" },
  { value: 4, label: "+24 in (berm/wall)" }
];

const ROW_DIRECTIONS = [
  { value: "none", label: "No rows" },
  { value: "n-s", label: "N\u2013S (vertical)" },
  { value: "e-w", label: "E\u2013W (horizontal)" },
  { value: "diagonal", label: "Diagonal" }
];

// ─────────────────────────────────────────────────────────────────────────────
// PLANT LIBRARY  (the built-in database of ~48 plants)
//
// Each plant is a plain JS object.  Key fields:
//   spacingIn        — in-row plant spacing (inches).  Used for the visual ring.
//   rowSpacingIn     — space between rows (inches).  Imported as schedule default.
//   spreadIn         — canopy diameter at each growth stage { seedling, midlife, mature }.
//                      renderGrid() uses this to size the translucent ring on each cell.
//   zones            — array of USDA zones where this plant reliably grows.
//   indoorWeeksBefore — weeks before last frost to start indoors (null = direct sow).
//   transplantOffset  — week offset from last frost (negative = sow BEFORE last frost).
//   daysToMaturity   — { min, max } days from transplant to first harvest.
//
// The eslint-disable wraps it because each plant is intentionally one long line
// so the library is easy to compare/scan without scrolling vertically.
// ─────────────────────────────────────────────────────────────────────────────
/* eslint-disable max-len */
const PLANT_LIBRARY = [
  // ── VEGETABLES ──
  { id: "tomato", name: "Tomato", emoji: "🍅", category: "vegetable", cropFamily: "fruiting", sun: "full", water: "moderate", zones: [4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 24, rowSpacingIn: 36, spreadIn: { seedling: 4, midlife: 12, mature: 24 }, daysToMaturity: { min: 70, max: 85 }, indoorWeeksBefore: 8, transplantOffset: 0, desc: "Warm-season fruiting crop. Stake or cage indeterminate varieties." },
  { id: "cherry-tomato", name: "Cherry Tomato", emoji: "🍒", category: "vegetable", cropFamily: "fruiting", sun: "full", water: "moderate", zones: [4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 18, rowSpacingIn: 30, spreadIn: { seedling: 3, midlife: 10, mature: 18 }, daysToMaturity: { min: 60, max: 70 }, indoorWeeksBefore: 8, transplantOffset: 0, desc: "Prolific small-fruited tomato. Ideal in containers." },
  { id: "bell-pepper", name: "Bell Pepper", emoji: "🫑", category: "vegetable", cropFamily: "fruiting", sun: "full", water: "moderate", zones: [5, 6, 7, 8, 9, 10, 11], spacingIn: 18, rowSpacingIn: 24, spreadIn: { seedling: 3, midlife: 10, mature: 16 }, daysToMaturity: { min: 70, max: 90 }, indoorWeeksBefore: 10, transplantOffset: 0, desc: "Sweet peppers need long warm seasons. Start early indoors." },
  { id: "hot-pepper", name: "Hot Pepper", emoji: "🌶️", category: "vegetable", cropFamily: "fruiting", sun: "full", water: "moderate", zones: [5, 6, 7, 8, 9, 10, 11], spacingIn: 18, rowSpacingIn: 24, spreadIn: { seedling: 3, midlife: 9, mature: 15 }, daysToMaturity: { min: 70, max: 100 }, indoorWeeksBefore: 10, transplantOffset: 0, desc: "Jalapeño, habanero, cayenne. Needs full heat season." },
  { id: "eggplant", name: "Eggplant", emoji: "🍆", category: "vegetable", cropFamily: "fruiting", sun: "full", water: "moderate", zones: [5, 6, 7, 8, 9, 10, 11], spacingIn: 18, rowSpacingIn: 30, spreadIn: { seedling: 3, midlife: 10, mature: 18 }, daysToMaturity: { min: 70, max: 85 }, indoorWeeksBefore: 10, transplantOffset: 0, desc: "Heat-loving. Harvest when skin is glossy and firm." },
  { id: "cucumber", name: "Cucumber", emoji: "🥒", category: "vegetable", cropFamily: "cucurbit", sun: "full", water: "high", zones: [4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 12, rowSpacingIn: 48, spreadIn: { seedling: 6, midlife: 18, mature: 24 }, daysToMaturity: { min: 50, max: 70 }, indoorWeeksBefore: 3, transplantOffset: 1, desc: "Train up trellis to save space. Direct sow after last frost." },
  { id: "zucchini", name: "Zucchini", emoji: "🥬", category: "vegetable", cropFamily: "cucurbit", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 24, rowSpacingIn: 48, spreadIn: { seedling: 6, midlife: 24, mature: 36 }, daysToMaturity: { min: 50, max: 65 }, indoorWeeksBefore: 3, transplantOffset: 1, desc: "Very productive. Harvest young for best flavor." },
  { id: "winter-squash", name: "Winter Squash", emoji: "🎃", category: "vegetable", cropFamily: "cucurbit", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 36, rowSpacingIn: 60, spreadIn: { seedling: 6, midlife: 24, mature: 48 }, daysToMaturity: { min: 80, max: 110 }, indoorWeeksBefore: 3, transplantOffset: 1, desc: "Butternut, acorn, spaghetti. Vines spread widely." },
  { id: "watermelon", name: "Watermelon", emoji: "🍉", category: "vegetable", cropFamily: "cucurbit", sun: "full", water: "high", zones: [4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 36, rowSpacingIn: 72, spreadIn: { seedling: 6, midlife: 24, mature: 60 }, daysToMaturity: { min: 80, max: 100 }, indoorWeeksBefore: 3, transplantOffset: 2, desc: "Needs heat and space. Compact varieties for small gardens." },
  { id: "broccoli", name: "Broccoli", emoji: "🥦", category: "vegetable", cropFamily: "brassica", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 18, rowSpacingIn: 24, spreadIn: { seedling: 4, midlife: 12, mature: 18 }, daysToMaturity: { min: 80, max: 100 }, indoorWeeksBefore: 6, transplantOffset: -3, desc: "Cool-season. Spring and fall plantings preferred." },
  { id: "cauliflower", name: "Cauliflower", emoji: "🌿", category: "vegetable", cropFamily: "brassica", sun: "full", water: "high", zones: [3, 4, 5, 6, 7, 8, 9], spacingIn: 18, rowSpacingIn: 24, spreadIn: { seedling: 4, midlife: 12, mature: 18 }, daysToMaturity: { min: 80, max: 100 }, indoorWeeksBefore: 6, transplantOffset: -3, desc: "Blanch heads by tying leaves over curds." },
  { id: "cabbage", name: "Cabbage", emoji: "🥬", category: "vegetable", cropFamily: "brassica", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 12, rowSpacingIn: 24, spreadIn: { seedling: 4, midlife: 10, mature: 14 }, daysToMaturity: { min: 70, max: 120 }, indoorWeeksBefore: 6, transplantOffset: -3, desc: "Cool-season; tolerates light frost." },
  { id: "kale", name: "Kale", emoji: "🌱", category: "vegetable", cropFamily: "brassica", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 12, rowSpacingIn: 18, spreadIn: { seedling: 3, midlife: 8, mature: 14 }, daysToMaturity: { min: 50, max: 70 }, indoorWeeksBefore: 5, transplantOffset: -4, desc: "Extremely cold-hardy. Flavor improves after frost." },
  { id: "lettuce", name: "Lettuce", emoji: "🥗", category: "vegetable", cropFamily: "leafy", sun: "partial", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 8, rowSpacingIn: 12, spreadIn: { seedling: 2, midlife: 6, mature: 10 }, daysToMaturity: { min: 45, max: 75 }, indoorWeeksBefore: 4, transplantOffset: -4, desc: "Bolt-prone in heat. Sow successionally every 2 weeks." },
  { id: "spinach", name: "Spinach", emoji: "🌿", category: "vegetable", cropFamily: "leafy", sun: "partial", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9], spacingIn: 6, rowSpacingIn: 12, spreadIn: { seedling: 2, midlife: 4, mature: 8 }, daysToMaturity: { min: 40, max: 55 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Best in cool weather. Direct sow early spring or fall." },
  { id: "swiss-chard", name: "Swiss Chard", emoji: "🌈", category: "vegetable", cropFamily: "leafy", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 12, rowSpacingIn: 18, spreadIn: { seedling: 3, midlife: 8, mature: 14 }, daysToMaturity: { min: 50, max: 60 }, indoorWeeksBefore: null, transplantOffset: -2, desc: "Colorful stems. Heat and cold tolerant." },
  { id: "arugula", name: "Arugula", emoji: "🌿", category: "vegetable", cropFamily: "leafy", sun: "partial", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 6, rowSpacingIn: 10, spreadIn: { seedling: 2, midlife: 4, mature: 6 }, daysToMaturity: { min: 30, max: 45 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Fast-maturing peppery green. Direct sow." },
  { id: "carrot", name: "Carrot", emoji: "🥕", category: "vegetable", cropFamily: "root", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 3, rowSpacingIn: 12, spreadIn: { seedling: 1, midlife: 2, mature: 3 }, daysToMaturity: { min: 70, max: 90 }, indoorWeeksBefore: null, transplantOffset: -3, desc: "Needs deep loose soil. Thin seedlings diligently." },
  { id: "radish", name: "Radish", emoji: "🌰", category: "vegetable", cropFamily: "root", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 2, rowSpacingIn: 6, spreadIn: { seedling: 1, midlife: 1, mature: 2 }, daysToMaturity: { min: 22, max: 35 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Fastest garden crop. Excellent interplanting companion." },
  { id: "beet", name: "Beet", emoji: "🟣", category: "vegetable", cropFamily: "root", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 4, rowSpacingIn: 12, spreadIn: { seedling: 1, midlife: 3, mature: 5 }, daysToMaturity: { min: 55, max: 70 }, indoorWeeksBefore: null, transplantOffset: -3, desc: "Both roots and greens edible. Thin when 2 in tall." },
  { id: "potato", name: "Potato", emoji: "🥔", category: "vegetable", cropFamily: "root", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 12, rowSpacingIn: 30, spreadIn: { seedling: 4, midlife: 10, mature: 18 }, daysToMaturity: { min: 70, max: 120 }, indoorWeeksBefore: null, transplantOffset: 0, desc: "Plant seed potatoes 2–4 weeks before last frost. Hill as plants grow." },
  { id: "sweet-potato", name: "Sweet Potato", emoji: "🍠", category: "vegetable", cropFamily: "root", sun: "full", water: "moderate", zones: [7, 8, 9, 10, 11], spacingIn: 12, rowSpacingIn: 36, spreadIn: { seedling: 4, midlife: 12, mature: 24 }, daysToMaturity: { min: 90, max: 120 }, indoorWeeksBefore: null, transplantOffset: 2, desc: "Tropical crop needing long warm season." },
  { id: "onion", name: "Onion", emoji: "🧅", category: "vegetable", cropFamily: "allium", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9], spacingIn: 4, rowSpacingIn: 12, spreadIn: { seedling: 1, midlife: 3, mature: 4 }, daysToMaturity: { min: 100, max: 175 }, indoorWeeksBefore: 10, transplantOffset: -4, desc: "Plant sets or transplants early. Match day-length type to zone." },
  { id: "garlic", name: "Garlic", emoji: "🧄", category: "vegetable", cropFamily: "allium", sun: "full", water: "low", zones: [3, 4, 5, 6, 7, 8, 9], spacingIn: 6, rowSpacingIn: 12, spreadIn: { seedling: 1, midlife: 3, mature: 6 }, daysToMaturity: { min: 200, max: 260 }, indoorWeeksBefore: null, transplantOffset: -28, desc: "Plant cloves in fall. Hardneck for cold zones, softneck for mild." },
  { id: "leek", name: "Leek", emoji: "🌿", category: "vegetable", cropFamily: "allium", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9], spacingIn: 6, rowSpacingIn: 12, spreadIn: { seedling: 1, midlife: 3, mature: 6 }, daysToMaturity: { min: 120, max: 150 }, indoorWeeksBefore: 10, transplantOffset: -4, desc: "Mound soil around stalks to blanch. Very cold hardy." },
  { id: "bush-bean", name: "Bush Bean", emoji: "🫘", category: "vegetable", cropFamily: "legume", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 6, rowSpacingIn: 18, spreadIn: { seedling: 2, midlife: 5, mature: 8 }, daysToMaturity: { min: 50, max: 60 }, indoorWeeksBefore: null, transplantOffset: 1, desc: "No staking needed. Direct sow after last frost." },
  { id: "pole-bean", name: "Pole Bean", emoji: "🫘", category: "vegetable", cropFamily: "legume", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 6, rowSpacingIn: 24, spreadIn: { seedling: 2, midlife: 6, mature: 10 }, daysToMaturity: { min: 60, max: 70 }, indoorWeeksBefore: null, transplantOffset: 1, desc: "Grows 5–8 ft. Needs trellis. More productive over longer season." },
  { id: "peas", name: "Peas", emoji: "🫛", category: "vegetable", cropFamily: "legume", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 3, rowSpacingIn: 18, spreadIn: { seedling: 1, midlife: 4, mature: 6 }, daysToMaturity: { min: 60, max: 75 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Direct sow in early spring. Climbing types need trellis." },
  { id: "corn", name: "Sweet Corn", emoji: "🌽", category: "vegetable", cropFamily: "fruiting", sun: "full", water: "high", zones: [3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 12, rowSpacingIn: 30, spreadIn: { seedling: 4, midlife: 10, mature: 16 }, daysToMaturity: { min: 70, max: 90 }, indoorWeeksBefore: null, transplantOffset: 1, desc: "Plant in blocks of 4+ rows for pollination." },
  { id: "okra", name: "Okra", emoji: "🌿", category: "vegetable", cropFamily: "fruiting", sun: "full", water: "low", zones: [6, 7, 8, 9, 10, 11], spacingIn: 12, rowSpacingIn: 24, spreadIn: { seedling: 4, midlife: 10, mature: 18 }, daysToMaturity: { min: 50, max: 65 }, indoorWeeksBefore: 4, transplantOffset: 2, desc: "Heat-lover. Harvest pods every 2 days before they toughen." },
  // ── HERBS ──
  { id: "basil", name: "Basil", emoji: "🌿", category: "herb", cropFamily: "leafy", sun: "full", water: "moderate", zones: [4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 12, rowSpacingIn: 16, spreadIn: { seedling: 3, midlife: 8, mature: 12 }, daysToMaturity: { min: 60, max: 80 }, indoorWeeksBefore: 6, transplantOffset: 1, desc: "Pinch flower buds to prolong leaves. Companion to tomatoes." },
  { id: "parsley", name: "Parsley", emoji: "🌿", category: "herb", cropFamily: "leafy", sun: "full", water: "moderate", zones: [4, 5, 6, 7, 8, 9], spacingIn: 8, rowSpacingIn: 12, spreadIn: { seedling: 2, midlife: 6, mature: 10 }, daysToMaturity: { min: 70, max: 90 }, indoorWeeksBefore: 10, transplantOffset: -2, desc: "Biennial. Soak seeds overnight to speed germination." },
  { id: "cilantro", name: "Cilantro", emoji: "🌿", category: "herb", cropFamily: "leafy", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 6, rowSpacingIn: 12, spreadIn: { seedling: 2, midlife: 4, mature: 8 }, daysToMaturity: { min: 45, max: 70 }, indoorWeeksBefore: null, transplantOffset: -2, desc: "Bolts in heat. Succession sow every 2–3 weeks." },
  { id: "mint", name: "Mint", emoji: "🌿", category: "herb", cropFamily: "perennial", sun: "partial", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 24, rowSpacingIn: 24, spreadIn: { seedling: 4, midlife: 14, mature: 24 }, daysToMaturity: { min: 90, max: 120 }, indoorWeeksBefore: 10, transplantOffset: -1, desc: "Invasive spreader. Contain in pots or use root barriers." },
  { id: "thyme", name: "Thyme", emoji: "🌿", category: "herb", cropFamily: "perennial", sun: "full", water: "low", zones: [4, 5, 6, 7, 8, 9], spacingIn: 12, rowSpacingIn: 16, spreadIn: { seedling: 3, midlife: 8, mature: 14 }, daysToMaturity: { min: 90, max: 150 }, indoorWeeksBefore: 10, transplantOffset: -1, desc: "Drought-tolerant once established. Excellent edging plant." },
  { id: "rosemary", name: "Rosemary", emoji: "🌿", category: "herb", cropFamily: "perennial", sun: "full", water: "low", zones: [7, 8, 9, 10, 11], spacingIn: 24, rowSpacingIn: 24, spreadIn: { seedling: 4, midlife: 14, mature: 30 }, daysToMaturity: { min: 180, max: 365 }, indoorWeeksBefore: 12, transplantOffset: 0, desc: "Mediterranean shrub. Grow in container in zones below 7." },
  { id: "dill", name: "Dill", emoji: "🌿", category: "herb", cropFamily: "leafy", sun: "full", water: "moderate", zones: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 12, rowSpacingIn: 18, spreadIn: { seedling: 3, midlife: 8, mature: 14 }, daysToMaturity: { min: 40, max: 60 }, indoorWeeksBefore: null, transplantOffset: -1, desc: "Direct sow in succession every 2–3 weeks. Do not plant near fennel." },
  // ── FRUIT TREES ──
  { id: "apple-dwarf", name: "Apple (Dwarf)", emoji: "🍎", category: "fruit", cropFamily: "perennial", sun: "full", water: "moderate", zones: [4, 5, 6, 7, 8], spacingIn: 96, rowSpacingIn: 120, spreadIn: { seedling: 12, midlife: 60, mature: 96 }, daysToMaturity: { min: 1095, max: 1825 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Dwarf stays 8–10 ft. Needs 500–1000 chill hours. Plant 2 varieties for pollination." },
  { id: "pear-dwarf", name: "Pear (Dwarf)", emoji: "🍐", category: "fruit", cropFamily: "perennial", sun: "full", water: "moderate", zones: [4, 5, 6, 7, 8], spacingIn: 96, rowSpacingIn: 120, spreadIn: { seedling: 12, midlife: 60, mature: 96 }, daysToMaturity: { min: 1095, max: 1825 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Harvest before fully ripe and ripen indoors." },
  { id: "peach", name: "Peach", emoji: "🍑", category: "fruit", cropFamily: "perennial", sun: "full", water: "moderate", zones: [5, 6, 7, 8, 9], spacingIn: 144, rowSpacingIn: 180, spreadIn: { seedling: 12, midlife: 84, mature: 144 }, daysToMaturity: { min: 1095, max: 1460 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "600–1000 chill hours needed. Thin fruit early for larger peaches." },
  { id: "fig", name: "Fig", emoji: "🍋", category: "fruit", cropFamily: "perennial", sun: "full", water: "moderate", zones: [7, 8, 9, 10, 11], spacingIn: 120, rowSpacingIn: 144, spreadIn: { seedling: 10, midlife: 72, mature: 120 }, daysToMaturity: { min: 1095, max: 1825 }, indoorWeeksBefore: null, transplantOffset: 0, desc: "Cold-sensitive. Brown Turkey and Chicago Hardy most cold-tolerant." },
  // ── SHRUBS ──
  { id: "blueberry", name: "Blueberry", emoji: "🫐", category: "shrub", cropFamily: "perennial", sun: "full", water: "moderate", zones: [4, 5, 6, 7], spacingIn: 48, rowSpacingIn: 84, spreadIn: { seedling: 8, midlife: 28, mature: 48 }, daysToMaturity: { min: 730, max: 1095 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Needs acid soil pH 4.5–5.5. Plant 2+ varieties for cross-pollination." },
  { id: "raspberry", name: "Raspberry", emoji: "🍓", category: "shrub", cropFamily: "perennial", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9], spacingIn: 18, rowSpacingIn: 60, spreadIn: { seedling: 6, midlife: 14, mature: 24 }, daysToMaturity: { min: 365, max: 730 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Everbearing or summer-bearing. Prune canes after fruiting." },
  { id: "blackberry", name: "Blackberry", emoji: "🫐", category: "shrub", cropFamily: "perennial", sun: "full", water: "moderate", zones: [4, 5, 6, 7, 8, 9], spacingIn: 24, rowSpacingIn: 72, spreadIn: { seedling: 8, midlife: 18, mature: 30 }, daysToMaturity: { min: 365, max: 730 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Thornless varieties available. Train on trellis." },
  { id: "strawberry", name: "Strawberry", emoji: "🍓", category: "shrub", cropFamily: "perennial", sun: "full", water: "high", zones: [3, 4, 5, 6, 7, 8, 9, 10], spacingIn: 12, rowSpacingIn: 24, spreadIn: { seedling: 4, midlife: 8, mature: 14 }, daysToMaturity: { min: 180, max: 365 }, indoorWeeksBefore: null, transplantOffset: -2, desc: "Remove runners to encourage fruiting." },
  { id: "grape-vine", name: "Grape Vine", emoji: "🍇", category: "shrub", cropFamily: "perennial", sun: "full", water: "low", zones: [5, 6, 7, 8, 9], spacingIn: 96, rowSpacingIn: 120, spreadIn: { seedling: 10, midlife: 48, mature: 96 }, daysToMaturity: { min: 1095, max: 2190 }, indoorWeeksBefore: null, transplantOffset: -2, desc: "Needs sturdy trellis/arbor. Annual pruning essential. Fruit in 3–5 years." },
  { id: "elderberry", name: "Elderberry", emoji: "🌸", category: "shrub", cropFamily: "perennial", sun: "full", water: "moderate", zones: [3, 4, 5, 6, 7, 8, 9, 10, 11], spacingIn: 72, rowSpacingIn: 96, spreadIn: { seedling: 12, midlife: 40, mature: 72 }, daysToMaturity: { min: 730, max: 1095 }, indoorWeeksBefore: null, transplantOffset: -4, desc: "Highly ornamental. Plant 2 for cross-pollination." }
];
/* eslint-enable max-len */

// ─────────────────────────────────────────────────────────────────────────────
// DOM REFERENCES
//
// We grab every element once here at module load time (top-level code runs
// immediately when the browser parses the <script> tag).  Storing references
// avoids calling querySelector() repeatedly inside event handlers.
//
// querySelector("#id") returns null if the element doesn't exist in the HTML.
// That's why you'll see the ?. (optional chaining) operator throughout:
//   element?.addEventListener(...)   → only runs if element is non-null.
// This prevents silent crashes when a feature adds DOM elements later.
// ─────────────────────────────────────────────────────────────────────────────
const summaryGrid = document.querySelector("#summary-grid");
const plannerGrid = document.querySelector("#planner-grid");
const terrainLegend = document.querySelector("#terrain-legend");
const canvasTitle = document.querySelector("#canvas-title");
const saveStatus = document.querySelector("#save-status");
const rotationInsights = document.querySelector("#rotation-insights");
const rotationHistory = document.querySelector("#rotation-history");
const selectedCellTitle = document.querySelector("#selected-cell-title");
const inspectorEmpty = document.querySelector("#inspector-empty");
const inspectorFields = document.querySelector("#inspector-fields");

const planNameInput = document.querySelector("#plan-name");
const seasonYearInput = document.querySelector("#season-year");
const planNotesInput = document.querySelector("#plan-notes");
const rowsInput = document.querySelector("#rows");
const colsInput = document.querySelector("#cols");
const cellSizeInput = document.querySelector("#cell-size");
const showGridInput = document.querySelector("#show-grid");
const showPlantsInput = document.querySelector("#show-plants");
const showSunInput = document.querySelector("#show-sun");
const showRotationInput = document.querySelector("#show-rotation");
const applyTypeInput = document.querySelector("#apply-type");
const applySunInput = document.querySelector("#apply-sun");
const applyCropInput = document.querySelector("#apply-crop");
const brushTypeInput = document.querySelector("#brush-type");
const brushSunInput = document.querySelector("#brush-sun");
const brushCropFamilyInput = document.querySelector("#brush-crop-family");
const brushPlantNameInput = document.querySelector("#brush-plant-name");
const importPlanInput = document.querySelector("#import-plan");
const installAppButton = document.querySelector("#install-app");

// Plant library
const plantSearchInput = document.querySelector("#plant-search");
const libraryCategorySelect = document.querySelector("#library-category");
const filterByZoneInput = document.querySelector("#filter-by-zone");
const zoneBadgeLabel = document.querySelector("#zone-badge-label");
const plantLibraryList = document.querySelector("#plant-library-list");
const stageSeedlingBtn = document.querySelector("#stage-seedling");
const stageMidlifeBtn = document.querySelector("#stage-midlife");
const stageMatureBtn = document.querySelector("#stage-mature");
const usdaZoneSelect = document.querySelector("#usda-zone");
const gridUnitInput = document.querySelector("#grid-unit");

// Structure brush inputs
const applyStructureInput = document.querySelector("#apply-structure");
const brushBedMaterialInput = document.querySelector("#brush-bed-material");
const brushElevationInput = document.querySelector("#brush-elevation");
const brushFenceTypeInput = document.querySelector("#brush-fence-type");
const brushPergolaTypeInput = document.querySelector("#brush-pergola-type");
const brushRowDirectionInput = document.querySelector("#brush-row-direction");
const brushRowSpacingInput = document.querySelector("#brush-row-spacing");

// Structure inspector inputs
const tabStructure = document.querySelector("#tab-structure");
const cellBedMaterialInput = document.querySelector("#cell-bed-material");
const cellElevationInput = document.querySelector("#cell-elevation");
const cellFenceTypeInput = document.querySelector("#cell-fence-type");
const cellPergolaTypeInput = document.querySelector("#cell-pergola-type");
const cellRowDirectionInput = document.querySelector("#cell-row-direction");
const cellRowSpacingInput = document.querySelector("#cell-row-spacing");
const layerTerrainBtn = document.querySelector("#layer-terrain");
const layerIrrigationBtn = document.querySelector("#layer-irrigation");
const layerSunBtn = document.querySelector("#layer-sun");

// Show-irrigation toggle
const showIrrigationInput = document.querySelector("#show-irrigation");

// Irrigation brush
const applyIrrigationInput = document.querySelector("#apply-irrigation");
const brushIrrigationZoneInput = document.querySelector("#brush-irrigation-zone");
const brushIrrigationMethodInput = document.querySelector("#brush-irrigation-method");
const brushWaterFreqInput = document.querySelector("#brush-water-freq");

// Inspector tabs
const inspectorTabsEl = document.querySelector("#inspector-tabs");
const tabBase = document.querySelector("#tab-base");
const tabWater = document.querySelector("#tab-water");
const tabSchedule = document.querySelector("#tab-schedule");

// Cell water fields
const cellIrrigationZoneInput = document.querySelector("#cell-irrigation-zone");
const cellIrrigationMethodInput = document.querySelector("#cell-irrigation-method");
const cellWaterFreqInput = document.querySelector("#cell-water-freq");
const cellWaterNotesInput = document.querySelector("#cell-water-notes");
const irrigationZoneSummaryEl = document.querySelector("#irrigation-zone-summary");

// Cell schedule fields
const cellIndoorStartInput = document.querySelector("#cell-indoor-start");
const cellTransplantOffsetInput = document.querySelector("#cell-transplant-offset");
const cellHarvestMinInput = document.querySelector("#cell-harvest-min");
const cellHarvestMaxInput = document.querySelector("#cell-harvest-max");
const cellSchedulePreviewEl = document.querySelector("#cell-schedule-preview");

// Calendar view
const calendarView = document.querySelector("#calendar-view");
const lastFrostDateInput = document.querySelector("#last-frost-date");
const firstFrostDateInput = document.querySelector("#first-frost-date");
const calendarDescEl = document.querySelector("#calendar-desc");
const calendarTimelineEl = document.querySelector("#calendar-timeline");

// App bar extras
const appBarPlanName = document.querySelector("#app-bar-plan-name");
const saveDot = document.querySelector("#save-dot");
const navCalendarButton = document.querySelector("#nav-calendar");
const refreshAppButton = document.querySelector("#refresh-app");
const pwaStatus = document.querySelector("#pwa-status");
const printPlanButton = document.querySelector("#print-plan");
const navPlannerButton = document.querySelector("#nav-planner");
const navSettingsButton = document.querySelector("#nav-settings");
const plannerView = document.querySelector("#planner-view");
const settingsView = document.querySelector("#settings-view");
const themeToggleInput = document.querySelector("#theme-toggle");
const themeStatus = document.querySelector("#theme-status");

const cellTypeInput = document.querySelector("#cell-type");
const cellSunInput = document.querySelector("#cell-sun");
const cellCropFamilyInput = document.querySelector("#cell-crop-family");
const cellPlantNameInput = document.querySelector("#cell-plant-name");
const cellNotesInput = document.querySelector("#cell-notes");

// ─────────────────────────────────────────────────────────────────────────────
// MODULE-LEVEL MUTABLE VARIABLES
//
// These are variables that change at runtime but are NOT part of the saved state.
// paintActive tracks drag-paint (is the user currently holding the mouse button
// while moving across the grid?).  We can't put it in `state` because it's
// purely transient UI state — it means nothing across reloads.
//
// deferredInstallPrompt is set by the browser when a PWA install prompt is
// available; we store it so we can trigger it later on button click.
// ─────────────────────────────────────────────────────────────────────────────
let paintActive = false;
let lastSaveLabel = "Ready";
let deferredInstallPrompt = null;

// ─────────────────────────────────────────────────────────────────────────────
// CELL DATA MODEL
//
// createCell() is the authoritative definition of what one grid square looks like.
// If you add a feature that needs per-cell data, add a new field HERE first.
//
// The grid is stored as a FLAT array (not a 2-D array of arrays).  Each cell
// knows its own row and col, so we never need index math.  ID = "row-col" is
// used as a dictionary key (see getCellById).
//
// Why a flat array?  It's simpler to iterate (one loop vs nested loops) and
// easy to serialize with JSON.stringify().
// ─────────────────────────────────────────────────────────────────────────────
function createCell(row, col) {
  return {
    id: `${row}-${col}`,
    row,
    col,
    type: "empty",
    sun: "full",
    cropFamily: "",
    plantName: "",
    plantId: null,
    bedMaterial: "none",
    fenceType: "picket",
    pergolaType: "pergola",
    elevation: 0,
    rowDirection: "none",
    rowSpacingIn: 12,
    notes: "",
    irrigationZone: "",
    irrigationMethod: "drip",
    waterFreq: "weekly",
    waterNotes: "",
    schedule: {
      indoorWeeksBefore: null,
      transplantOffset: 0,
      daysToHarvestMin: null,
      daysToHarvestMax: null
    },
    rotationHistory: []
  };
}

function createCells(rows, cols) {
  const cells = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      cells.push(createCell(row, col));
    }
  }
  return cells;
}

// ─────────────────────────────────────────────────────────────────────────────
// APPLICATION STATE  (the single object that drives all UI)
//
// All UI is DERIVED from `state`.  We never store truth inside the DOM.
// This pattern is called "one-way data flow":
//   1. User interacts → event listener fires
//   2. Event listener writes the new value into `state`
//   3. render() reads `state` and rebuilds the DOM
//
// If you want to know what the app looks like, look at state.  You can even
// paste a state object into the console to set the whole app at once.
//
// state.meta    — grid settings, display toggles, frost dates, plan name
// state.brush   — what properties will be applied when painting cells
// state.cells   — flat array of all cell objects (the grid's data)
// state.selectedCellId — null or "row-col" of the inspector's current cell
// ─────────────────────────────────────────────────────────────────────────────
function defaultState() {
  return {
    meta: {
      planName: "Kitchen Garden",
      seasonYear: "Spring 2026",
      notes: "",
      rows: 12,
      cols: 16,
      cellSize: 58,
      theme: "light",
      showGrid: true,
      showPlants: true,
      showSun: true,
      showRotation: true,
      showIrrigation: false,
      lastFrostDate: "",
      firstFrostDate: "",
      canvasLayer: "terrain",
      usdaZone: 6,
      growthStage: "mature",
      gridUnit: 12
    },
    brush: {
      applyType: true,
      type: "bed",
      applySun: false,
      sun: "full",
      applyCrop: false,
      cropFamily: "leafy",
      plantName: "",
      applyIrrigation: false,
      irrigationZone: "Zone A",
      irrigationMethod: "drip",
      waterFreq: "weekly",
      applyStructure: false,
      bedMaterial: "none",
      fenceType: "picket",
      pergolaType: "pergola",
      elevation: 0,
      rowDirection: "none",
      rowSpacingIn: 12
    },
    selectedCellId: null,
    cells: createCells(12, 16)
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// NORMALIZATION — defensive loading from any untrusted data source
//
// Data coming from localStorage, an imported JSON file, or a future API call
// could have been written by:
//   • An older version of the app (missing fields we added later)
//   • A user who hand-edited the JSON
//   • Corrupted storage
//
// normalizeCell() and normalizeState() rebuild every field from scratch,
// replacing missing/invalid values with safe defaults.  After this function
// runs, all downstream code can trust the data shape without null-checking.
//
// rawCell?.type uses optional chaining: if rawCell is null/undefined, the
// whole expression short-circuits to undefined (and validValue() uses the fallback).
// ─────────────────────────────────────────────────────────────────────────────
function normalizeCell(rawCell, row, col) {
  return {
    id: `${row}-${col}`,
    row,
    col,
    type: validValue(rawCell?.type, TERRAIN_TYPES.map((item) => item.value), "empty"),
    sun: validValue(rawCell?.sun, SUN_EXPOSURES.map((item) => item.value), "full"),
    cropFamily: validValue(rawCell?.cropFamily, CROP_FAMILIES.map((item) => item.value), ""),
    plantName: typeof rawCell?.plantName === "string" ? rawCell.plantName.slice(0, 40) : "",
    plantId: typeof rawCell?.plantId === "string" ? rawCell.plantId : null,
    notes: typeof rawCell?.notes === "string" ? rawCell.notes : "",
    rotationHistory: Array.isArray(rawCell?.rotationHistory)
      ? rawCell.rotationHistory
          .map((entry) => ({
            seasonYear: typeof entry?.seasonYear === "string" ? entry.seasonYear : "Unknown season",
            cropFamily: validValue(entry?.cropFamily, CROP_FAMILIES.map((item) => item.value), ""),
            plantName: typeof entry?.plantName === "string" ? entry.plantName.slice(0, 40) : ""
          }))
          .filter((entry) => entry.cropFamily || entry.plantName)
      : [],
    irrigationZone: typeof rawCell?.irrigationZone === "string" ? rawCell.irrigationZone.slice(0, 20) : "",
    irrigationMethod: validValue(rawCell?.irrigationMethod, IRRIGATION_METHODS.map((m) => m.value), "drip"),
    waterFreq: validValue(rawCell?.waterFreq, WATER_FREQUENCIES.map((f) => f.value), "weekly"),
    waterNotes: typeof rawCell?.waterNotes === "string" ? rawCell.waterNotes : "",
    schedule: {
      indoorWeeksBefore: typeof rawCell?.schedule?.indoorWeeksBefore === "number" ? rawCell.schedule.indoorWeeksBefore : null,
      transplantOffset: typeof rawCell?.schedule?.transplantOffset === "number" ? rawCell.schedule.transplantOffset : 0,
      daysToHarvestMin: typeof rawCell?.schedule?.daysToHarvestMin === "number" ? rawCell.schedule.daysToHarvestMin : null,
      daysToHarvestMax: typeof rawCell?.schedule?.daysToHarvestMax === "number" ? rawCell.schedule.daysToHarvestMax : null
    },
    bedMaterial: validValue(rawCell?.bedMaterial, BED_MATERIALS.map((m) => m.value), "none"),
    fenceType: validValue(rawCell?.fenceType, FENCE_TYPES.map((t) => t.value), "picket"),
    pergolaType: validValue(rawCell?.pergolaType, PERGOLA_TYPES.map((t) => t.value), "pergola"),
    elevation: clampInteger(rawCell?.elevation, 0, 4, 0),
    rowDirection: validValue(rawCell?.rowDirection, ROW_DIRECTIONS.map((d) => d.value), "none"),
    rowSpacingIn: clampInteger(rawCell?.rowSpacingIn, 3, 60, 12)
  };
}

function normalizeState(rawState) {
  const fallback = defaultState();
  const rows = clampInteger(rawState?.meta?.rows, 1, 40, fallback.meta.rows);
  const cols = clampInteger(rawState?.meta?.cols, 1, 60, fallback.meta.cols);
  const sourceMap = new Map();

  if (Array.isArray(rawState?.cells)) {
    rawState.cells.forEach((cell) => {
      if (Number.isInteger(cell?.row) && Number.isInteger(cell?.col)) {
        sourceMap.set(`${cell.row}-${cell.col}`, cell);
      }
    });
  }

  const cells = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      cells.push(normalizeCell(sourceMap.get(`${row}-${col}`), row, col));
    }
  }

  const normalized = {
    meta: {
      planName: typeof rawState?.meta?.planName === "string" ? rawState.meta.planName.slice(0, 80) : fallback.meta.planName,
      seasonYear: typeof rawState?.meta?.seasonYear === "string" ? rawState.meta.seasonYear.slice(0, 40) : fallback.meta.seasonYear,
      notes: typeof rawState?.meta?.notes === "string" ? rawState.meta.notes : fallback.meta.notes,
      rows,
      cols,
      cellSize: clampInteger(rawState?.meta?.cellSize, 34, 90, fallback.meta.cellSize),
      theme: validValue(rawState?.meta?.theme, ["light", "dark"], fallback.meta.theme),
      showGrid: Boolean(rawState?.meta?.showGrid ?? fallback.meta.showGrid),
      showPlants: Boolean(rawState?.meta?.showPlants ?? fallback.meta.showPlants),
      showSun: Boolean(rawState?.meta?.showSun ?? fallback.meta.showSun),
      showRotation: Boolean(rawState?.meta?.showRotation ?? fallback.meta.showRotation),
      showIrrigation: Boolean(rawState?.meta?.showIrrigation ?? fallback.meta.showIrrigation),
      lastFrostDate: typeof rawState?.meta?.lastFrostDate === "string" ? rawState.meta.lastFrostDate : fallback.meta.lastFrostDate,
      firstFrostDate: typeof rawState?.meta?.firstFrostDate === "string" ? rawState.meta.firstFrostDate : fallback.meta.firstFrostDate,
      canvasLayer: validValue(rawState?.meta?.canvasLayer, ["terrain", "irrigation", "sun"], fallback.meta.canvasLayer),
      usdaZone: clampInteger(rawState?.meta?.usdaZone, 2, 11, fallback.meta.usdaZone),
      growthStage: validValue(rawState?.meta?.growthStage, ["seedling", "midlife", "mature"], fallback.meta.growthStage),
      gridUnit: clampInteger(rawState?.meta?.gridUnit, 3, 60, fallback.meta.gridUnit)
    },
    brush: {
      applyType: Boolean(rawState?.brush?.applyType ?? fallback.brush.applyType),
      type: validValue(rawState?.brush?.type, TERRAIN_TYPES.map((item) => item.value), fallback.brush.type),
      applySun: Boolean(rawState?.brush?.applySun ?? fallback.brush.applySun),
      sun: validValue(rawState?.brush?.sun, SUN_EXPOSURES.map((item) => item.value), fallback.brush.sun),
      applyCrop: Boolean(rawState?.brush?.applyCrop ?? fallback.brush.applyCrop),
      cropFamily: validValue(rawState?.brush?.cropFamily, CROP_FAMILIES.map((item) => item.value), fallback.brush.cropFamily),
      plantName: typeof rawState?.brush?.plantName === "string" ? rawState.brush.plantName.slice(0, 40) : fallback.brush.plantName,
      applyIrrigation: Boolean(rawState?.brush?.applyIrrigation ?? fallback.brush.applyIrrigation),
      irrigationZone: typeof rawState?.brush?.irrigationZone === "string" ? rawState.brush.irrigationZone.slice(0, 20) : fallback.brush.irrigationZone,
      irrigationMethod: validValue(rawState?.brush?.irrigationMethod, IRRIGATION_METHODS.map((m) => m.value), fallback.brush.irrigationMethod),
      waterFreq: validValue(rawState?.brush?.waterFreq, WATER_FREQUENCIES.map((f) => f.value), fallback.brush.waterFreq),
      applyStructure: Boolean(rawState?.brush?.applyStructure ?? fallback.brush.applyStructure),
      bedMaterial: validValue(rawState?.brush?.bedMaterial, BED_MATERIALS.map((m) => m.value), fallback.brush.bedMaterial),
      fenceType: validValue(rawState?.brush?.fenceType, FENCE_TYPES.map((t) => t.value), fallback.brush.fenceType),
      pergolaType: validValue(rawState?.brush?.pergolaType, PERGOLA_TYPES.map((t) => t.value), fallback.brush.pergolaType),
      elevation: clampInteger(rawState?.brush?.elevation, 0, 4, fallback.brush.elevation),
      rowDirection: validValue(rawState?.brush?.rowDirection, ROW_DIRECTIONS.map((d) => d.value), fallback.brush.rowDirection),
      rowSpacingIn: clampInteger(rawState?.brush?.rowSpacingIn, 3, 60, fallback.brush.rowSpacingIn)
    },
    selectedCellId: typeof rawState?.selectedCellId === "string" ? rawState.selectedCellId : null,
    cells
  };

  if (!cells.some((cell) => cell.id === normalized.selectedCellId)) {
    normalized.selectedCellId = null;
  }

  return normalized;
}

// ─────────────────────────────────────────────────────────────────────────────
// PURE UTILITY FUNCTIONS
//
// A "pure" function has no side-effects: given the same inputs it always
// returns the same output, and it doesn't modify anything outside itself.
// These are the easiest functions to understand, test, and reuse.
//
// validValue(value, allowedList, fallback)
//   — whitelists a value; if not in the allowed list, returns the fallback.
//   — This is the primary defense against bad data in loaded state.
//
// clampInteger(value, min, max, fallback)
//   — safely parses a value to an integer within [min, max].
//   — Number.parseInt with radix 10 avoids accidental octal parsing ("08" etc).
// ─────────────────────────────────────────────────────────────────────────────
function validValue(value, validValues, fallback) {
  return validValues.includes(value) ? value : fallback;
}

function clampInteger(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, parsed));
}

// ─────────────────────────────────────────────────────────────────────────────
// PERSISTENCE — reading and writing to localStorage
//
// JSON.stringify(state) converts the entire JS object tree into a string.
// JSON.parse(raw)       converts it back.  This round-trip loses:
//   • Functions (methods)
//   • undefined values (converted to null or dropped)
//   • Dates (converted to strings)
//
// That's why our data model only uses plain values (strings, numbers,
// booleans, arrays, and nested plain objects) — they all survive the trip.
//
// The try/catch in loadState() handles two cases:
//   1. JSON.parse fails because the stored string is malformed.
//   2. normalizeState throws unexpectedly.
// In either case we silently return a fresh default state rather than crashing.
// ─────────────────────────────────────────────────────────────────────────────
function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultState();
    }
    return normalizeState(JSON.parse(raw));
  } catch {
    return defaultState();
  }
}

let state = loadState();

function saveState(label = "Autosaved") {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  lastSaveLabel = `${label} at ${time}`;
  saveStatus.textContent = lastSaveLabel;
}

// ─────────────────────────────────────────────────────────────────────────────
// HTML TEMPLATE HELPERS
//
// These functions return HTML *strings* (not DOM nodes).
// We use template literals (backtick strings) with ${} to interpolate values:
//   `<option value="${item.value}">${item.label}</option>`
//
// Why strings instead of document.createElement()?
// Strings are batched and injected in one shot via innerHTML = ...
// A single innerHTML assignment is far faster than hundreds of individual
// appendChild() calls because the browser parses the whole chunk at once.
// ─────────────────────────────────────────────────────────────────────────────
function optionsMarkup(items) {
  return items.map((item) => `<option value="${item.value}">${item.label}</option>`).join("");
}

function terrainLabel(value) {
  return TERRAIN_TYPES.find((item) => item.value === value)?.label ?? "Unknown";
}

function cropLabel(value) {
  return CROP_FAMILIES.find((item) => item.value === value)?.label ?? "None";
}

function sunLabel(value, short = false) {
  const match = SUN_EXPOSURES.find((item) => item.value === value);
  if (!match) {
    return "Unknown";
  }
  return short ? match.short : match.label;
}

function getCellById(cellId) {
  return state.cells.find((cell) => cell.id === cellId) ?? null;
}

function getPlantById(id) {
  return PLANT_LIBRARY.find((p) => p.id === id) ?? null;
}

// Returns all cell ids whose centers fall within the plant's spacing circle.
// We use Euclidean distance (Math.hypot) measured in cell-units.
// radius = spacingIn / gridUnit / 2  converts inches to cell-lengths, then halves
// it (spacing is a diameter; we want a radius for the circle check).
// The bounding box (maxR) limits our search to a small square before the
// circle test, which is more expensive.
function getSpacingCellIds(centerRow, centerCol, plant) {
  const radiusCells = plant.spacingIn / state.meta.gridUnit / 2;
  const maxR = Math.ceil(radiusCells);
  const result = [];
  for (let dr = -maxR; dr <= maxR; dr += 1) {
    for (let dc = -maxR; dc <= maxR; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      if (Math.hypot(dr, dc) <= radiusCells) {
        const r = centerRow + dr;
        const c = centerCol + dc;
        if (r >= 0 && r < state.meta.rows && c >= 0 && c < state.meta.cols) {
          result.push(`${r}-${c}`);
        }
      }
    }
  }
  return result;
}

function getLastRotation(cell) {
  return cell.rotationHistory[cell.rotationHistory.length - 1] ?? null;
}

function hasRotationConflict(cell) {
  const lastRotation = getLastRotation(cell);
  return Boolean(cell.cropFamily && lastRotation?.cropFamily && lastRotation.cropFamily === cell.cropFamily);
}

// Converts a 0-based column index to a spreadsheet-style letter label:
// 0→A, 1→B, …, 25→Z, 26→AA, 27→AB, etc.
// This is essentially a base-26 number system (but 1-indexed, hence the "-1" trick).
function colToLabel(col) {
  let value = col + 1;
  let label = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }
  return label;
}

function coordinateLabel(cell) {
  return `${colToLabel(cell.col)}${cell.row + 1}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// BRUSH PAINTING — applying the current brush settings to a cell
//
// The "brush" concept: each property group (terrain type, sun, crop, irrigation,
// structure) has an independent "apply" checkbox.  Only checked groups are
// written to the cell, so you can paint irrigation zones without overwriting the
// terrain types you already placed — like layers in image editors.
//
// After mutating the cell, render() is called to re-derive the DOM from state.
// We never reach into the DOM to patch an individual cell element directly.
// ─────────────────────────────────────────────────────────────────────────────
function paintCell(cellId) {
  const cell = getCellById(cellId);
  if (!cell) {
    return;
  }

  if (state.brush.applyType) {
    cell.type = state.brush.type;
  }
  if (state.brush.applySun) {
    cell.sun = state.brush.sun;
  }
  if (state.brush.applyCrop) {
    cell.cropFamily = state.brush.cropFamily;
    cell.plantName = state.brush.plantName.trim();
    cell.plantId = null; // manual brush clears library association
  }
  if (state.brush.applyIrrigation) {
    cell.irrigationZone = state.brush.irrigationZone.trim();
    cell.irrigationMethod = state.brush.irrigationMethod;
    cell.waterFreq = state.brush.waterFreq;
  }
  if (state.brush.applyStructure) {
    cell.bedMaterial = state.brush.bedMaterial;
    cell.fenceType = state.brush.fenceType;
    cell.pergolaType = state.brush.pergolaType;
    cell.elevation = state.brush.elevation;
    cell.rowDirection = state.brush.rowDirection;
    cell.rowSpacingIn = state.brush.rowSpacingIn;
  }

  state.selectedCellId = cell.id;
  render();
  saveState("Updated cell");
}

// Handles grid dimension changes (rows/cols inputs + Resize button).
// We rebuild the cell array from scratch for the new dimensions.
// A Map keyed by "row-col" gives O(1) lookup so existing cell data is
// preserved when a resize keeps a cell in bounds.  Cells outside the new
// bounds are dropped; cells that are new get default values from normalizeCell(null).
function resizeGrid(rows, cols) {
  const sourceMap = new Map(state.cells.map((cell) => [`${cell.row}-${cell.col}`, cell]));
  const cells = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const sourceCell = sourceMap.get(`${row}-${col}`);
      cells.push(normalizeCell(sourceCell, row, col));
    }
  }

  state.meta.rows = rows;
  state.meta.cols = cols;
  state.cells = cells;

  if (!cells.some((cell) => cell.id === state.selectedCellId)) {
    state.selectedCellId = null;
  }

  render();
  saveState("Resized grid");
}

// Guards against duplicate history entries by comparing the incoming entry
// against the last one already recorded.  Same season + crop + plant = no-op.
// Returns true if an entry was actually added (used to count archived cells).
function appendRotationEntry(cell) {
  if (!cell.cropFamily && !cell.plantName.trim()) {
    return false;
  }

  const entry = {
    seasonYear: state.meta.seasonYear.trim() || "Unknown season",
    cropFamily: cell.cropFamily,
    plantName: cell.plantName.trim()
  };

  const lastEntry = getLastRotation(cell);
  if (
    lastEntry &&
    lastEntry.seasonYear === entry.seasonYear &&
    lastEntry.cropFamily === entry.cropFamily &&
    lastEntry.plantName === entry.plantName
  ) {
    return false;
  }

  cell.rotationHistory.push(entry);
  return true;
}

function archiveSeason() {
  let archivedCount = 0;
  state.cells.forEach((cell) => {
    if (appendRotationEntry(cell)) {
      archivedCount += 1;
    }
    cell.cropFamily = "";
    cell.plantName = "";
  });

  render();
  saveState("Archived season");
  if (!archivedCount) {
    saveStatus.textContent = `No planted cells to archive. ${lastSaveLabel}`;
  }
}

// Copies plant library data into a cell and sets it to type "bed".
// This is the canonical way to plant a library item — one function keeps
// all the field assignments in sync when the plant data model changes.
function applyPlantToCell(cell, plant) {
  cell.type = "bed";
  cell.cropFamily = plant.cropFamily;
  cell.plantName = plant.name;
  cell.sun = plant.sun;
  cell.plantId = plant.id;
  cell.schedule.indoorWeeksBefore = plant.indoorWeeksBefore;
  cell.schedule.transplantOffset = plant.transplantOffset;
  cell.schedule.daysToHarvestMin = plant.daysToMaturity.min;
  cell.schedule.daysToHarvestMax = plant.daysToMaturity.max;
}

function clearCell(cell) {
  cell.type = "empty";
  cell.sun = "full";
  cell.cropFamily = "";
  cell.plantName = "";
  cell.plantId = null;
  cell.notes = "";
  cell.irrigationZone = "";
  cell.irrigationMethod = "drip";
  cell.waterFreq = "weekly";
  cell.waterNotes = "";
  cell.schedule = { indoorWeeksBefore: null, transplantOffset: 0, daysToHarvestMin: null, daysToHarvestMax: null };
  cell.bedMaterial = "none";
  cell.fenceType = "picket";
  cell.pergolaType = "pergola";
  cell.elevation = 0;
  cell.rowDirection = "none";
  cell.rowSpacingIn = 12;
}

// Derived statistics re-computed from state.cells on every render.
// No separate counter variables to keep in sync — just filter and count.
function buildSummary() {
  const planted = state.cells.filter((cell) => cell.cropFamily || cell.plantName).length;
  const bedCount = state.cells.filter((cell) => cell.type === "bed").length;
  const fullSunCount = state.cells.filter((cell) => cell.sun === "full").length;
  const conflictCount = state.cells.filter((cell) => hasRotationConflict(cell)).length;

  const tiles = [
    { label: "Cells", value: state.cells.length },
    { label: "Beds", value: bedCount },
    { label: "Planted", value: planted },
    { label: "Full sun", value: fullSunCount },
    { label: "Rotation conflicts", value: conflictCount },
    { label: "Season", value: state.meta.seasonYear || "Unset" }
  ];

  summaryGrid.innerHTML = tiles
    .map(
      (tile) => `
        <article class="summary-tile">
          <span>${tile.label}</span>
          <strong>${tile.value}</strong>
        </article>
      `
    )
    .join("");
}

function buildLegend() {
  terrainLegend.innerHTML = TERRAIN_TYPES.map(
    (item) => `
      <div class="legend-chip">
        <span class="legend-swatch" style="background:${item.color}"></span>
        <span>${item.label}</span>
      </div>
    `
  ).join("");
}

// Deterministically maps a zone name string to an HSL color.
// The same zone name always produces the same hue, so the grid overlay is
// consistent between renders.  Uses a djb2-style hash:
//   hash = (hash * 31 + charCode) & 0xffffff  (keep bottom 24 bits)
// The % 360 converts the result to a hue angle for hsl().
function zoneColor(zoneName) {
  if (!zoneName) return "#9aa4a0";
  let hash = 0;
  for (const ch of zoneName) hash = ((hash * 31) + ch.charCodeAt(0)) & 0xffffff;
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue} 52% 58%)`;
}

// ─────────────────────────────────────────────────────────────────────────────
// GRID RENDERER — converts state into the visual grid
//
// How it works:
//   1. Compute spacing conflicts between all planted cells (O(n²) on planted set).
//   2. state.cells.map()  — turns every cell object into an HTML string.
//   3. .join("")          — concatenates all strings into one big string.
//   4. plannerGrid.innerHTML = …  — hands the whole string to the browser in
//      one shot.  This is much faster than appending 600 individual elements.
//
// The grid is completely re-created on every render.  This "naive" approach is
// simple to reason about and fast enough for ~600 cells.  At much larger scale
// you'd use a virtual DOM (React, Vue, Solid, etc.) to diff and patch
// only the cells that actually changed.
//
// CSS classes are built as an array, then filtered with .filter(Boolean) to
// drop empty strings / false values before joining.  This prevents class lists
// like "plot-cell  show-grid" with an accidental double space.
// ─────────────────────────────────────────────────────────────────────────────
function renderGrid() {
  plannerGrid.style.setProperty("--cols", state.meta.cols);
  plannerGrid.style.setProperty("--cell-size", `${state.meta.cellSize}px`);

  const layer = state.meta.canvasLayer;
  const SUN_COLORS = { full: "#f5d06a", partial: "#a8c88e", shade: "#6fa3be" };

  // Spacing conflict detection: compare every pair of planted cells.
  // Two plants conflict if their spacing circles (radii in cell-units) overlap.
  // O(n²) is fine here — with 50 planted cells that's only 1,225 comparisons.
  // A spatial index would be needed only at scales far larger than a home garden.
  const spacingConflictIds = new Set();
  {
    const plantedWithId = state.cells.filter((c) => c.plantId);
    for (let i = 0; i < plantedWithId.length; i++) {
      for (let j = i + 1; j < plantedWithId.length; j++) {
        const a = plantedWithId[i];
        const b = plantedWithId[j];
        const pa = getPlantById(a.plantId);
        const pb = getPlantById(b.plantId);
        if (!pa || !pb) continue;
        const dist = Math.hypot(a.row - b.row, a.col - b.col);
        const ra = pa.spacingIn / state.meta.gridUnit / 2;
        const rb = pb.spacingIn / state.meta.gridUnit / 2;
        if (dist < ra + rb) {
          spacingConflictIds.add(a.id);
          spacingConflictIds.add(b.id);
        }
      }
    }
  }

  plannerGrid.innerHTML = state.cells
    .map((cell) => {
      const lastRotation = getLastRotation(cell);
      // Only show crop/plant text when something is actually planted.
      // cropLabel("") returns "None" (it finds the empty-string entry in CROP_FAMILIES),
      // which is truthy — so without the cropFamily guard every empty cell shows "None".
      const plantText = state.meta.showPlants ? (cell.plantName || (cell.cropFamily ? cropLabel(cell.cropFamily) : "")) : "";
      // Only show sun label when the cell has something planted — showing "Full" on
      // every bare cell clutters the grid and confuses it with meaningful data.
      const sunText = state.meta.showSun && (cell.plantName || cell.cropFamily) ? sunLabel(cell.sun, true) : "";
      const rotationText = state.meta.showRotation && lastRotation?.cropFamily ? `Prev ${cropLabel(lastRotation.cropFamily)}` : "";

      let cellStyle = "";
      let subLabel = "";

      if (layer === "irrigation") {
        const color = zoneColor(cell.irrigationZone);
        cellStyle = ` style="background:${color}"`;
        subLabel = cell.irrigationZone || "Unzoned";
      } else if (layer === "sun") {
        const color = SUN_COLORS[cell.sun] ?? SUN_COLORS.full;
        cellStyle = ` style="background:${color}"`;
        subLabel = sunLabel(cell.sun, true);
      }

      const metaBits = layer === "terrain"
        ? [sunText, rotationText].filter(Boolean).join(" | ")
        : subLabel;

      const zoneDot = state.meta.showIrrigation && cell.irrigationZone && layer === "terrain"
        ? `<span class="cell-zone-dot" style="background:${zoneColor(cell.irrigationZone)}"></span>`
        : "";

      const plantRingPlant = cell.plantId ? getPlantById(cell.plantId) : null;
      const plantRing = plantRingPlant ? (() => {
        const spread = plantRingPlant.spreadIn[state.meta.growthStage] ?? plantRingPlant.spreadIn.mature;
        const pct = Math.min(92, (spread / state.meta.gridUnit) * 100);
        const sz = Math.round(state.meta.cellSize * pct / 100);
        const conflictClass = spacingConflictIds.has(cell.id) ? " ring-conflict" : "";
        return `<div class="cell-plant-ring${conflictClass}" style="width:${sz}px;height:${sz}px"></div>`;
      })() : "";

      // Structure, elevation, and row direction visuals
      // CSS class names are built from the stored `value` strings.
      // Example: bedMaterial "wood" → class "bed-wood" → matched by .terrain-bed.bed-wood in CSS.
      const elevClass = cell.elevation > 0 ? `elevation-${cell.elevation}` : "";
      const rowClass = cell.rowDirection !== "none" ? `row-${cell.rowDirection}` : "";
      const bedMatClass = cell.type === "bed" && cell.bedMaterial !== "none" ? `bed-${cell.bedMaterial}` : "";
      const fenceTypeClass = cell.type === "fence" ? `fence-${cell.fenceType}` : "";
      const pergolaTypeClass = cell.type === "pergola" ? `pergola-${cell.pergolaType}` : "";

      // rowGapPx converts the row spacing from inches to screen pixels so the
      // repeating-linear-gradient pattern in CSS scales correctly with cell size.
      // CSS can't do this arithmetic itself, so we inject it as a custom property.
      const rowGapPx = cell.rowDirection !== "none"
        ? Math.max(6, Math.round(state.meta.cellSize * cell.rowSpacingIn / state.meta.gridUnit))
        : 0;
      if (rowGapPx > 0) {
        cellStyle = (cellStyle ? cellStyle.slice(0, -1) + "; " : ` style="`) + `--row-gap:${rowGapPx}px"`;
      }

      // Text labels for fence/pergola cells and elevation badge
      const elevLabel = cell.elevation > 0 ? `+${cell.elevation * 6}"` : "";
      let structureOverlay = "";
      if (cell.type === "fence") {
        structureOverlay = FENCE_TYPES.find((f) => f.value === cell.fenceType)?.label ?? "Fence";
      } else if (cell.type === "pergola") {
        structureOverlay = PERGOLA_TYPES.find((p) => p.value === cell.pergolaType)?.label ?? "Pergola";
      }

      const classNames = [
        "plot-cell",
        layer === "terrain" ? `terrain-${cell.type}` : "",
        elevClass,
        rowClass,
        bedMatClass,
        fenceTypeClass,
        pergolaTypeClass,
        state.meta.showGrid ? "show-grid" : "",
        state.selectedCellId === cell.id ? "selected" : "",
        hasRotationConflict(cell) ? "rotation-conflict" : "",
        spacingConflictIds.has(cell.id) ? "spacing-conflict" : ""
      ]
        .filter(Boolean)
        .join(" ");

      return `
        <button
          type="button"
          class="${classNames}"${cellStyle}
          data-cell-id="${cell.id}"
          aria-label="Cell ${coordinateLabel(cell)}"
        >
          ${zoneDot}
          ${plantRing}
          ${elevLabel ? `<span class="cell-elev">${elevLabel}</span>` : ""}
          <span class="cell-coord">${coordinateLabel(cell)}</span>
          <span class="cell-plant">${plantText || structureOverlay || " "}</span>
          <span class="cell-meta">${metaBits || (layer === "terrain" ? terrainLabel(cell.type) : "")}</span>
        </button>
      `;
    })
    .join("");
}

// ─────────────────────────────────────────────────────────────────────────────
// INSPECTOR RENDERER — syncing state → the right-side inspector form
//
// When a cell is selected this reads its data from state and fills every
// inspector field.  This is the OPPOSITE direction of the inspector event
// listeners (which read the form and write into state).
//
// Key rule: the form NEVER holds the real value — state does.
// renderInspector() overwrites the form completely each time.  You can never
// get out of sync between the form and the data.
// ─────────────────────────────────────────────────────────────────────────────
function renderInspector() {
  const cell = getCellById(state.selectedCellId);
  if (!cell) {
    selectedCellTitle.textContent = "Select a cell to edit.";
    inspectorEmpty.hidden = false;
    inspectorFields.hidden = true;
    if (inspectorTabsEl) inspectorTabsEl.hidden = true;
    rotationInsights.textContent = "Rotation guidance appears here once a cell is selected.";
    rotationHistory.innerHTML = "";
    return;
  }

  selectedCellTitle.textContent = `Editing ${coordinateLabel(cell)}`;
  inspectorEmpty.hidden = true;
  inspectorFields.hidden = false;
  if (inspectorTabsEl) inspectorTabsEl.hidden = false;

  // Base tab
  cellTypeInput.value = cell.type;
  cellSunInput.value = cell.sun;
  cellCropFamilyInput.value = cell.cropFamily;
  cellPlantNameInput.value = cell.plantName;
  cellNotesInput.value = cell.notes;

  // Water tab
  if (cellIrrigationZoneInput) cellIrrigationZoneInput.value = cell.irrigationZone;
  if (cellIrrigationMethodInput) cellIrrigationMethodInput.value = cell.irrigationMethod;
  if (cellWaterFreqInput) cellWaterFreqInput.value = cell.waterFreq;
  if (cellWaterNotesInput) cellWaterNotesInput.value = cell.waterNotes;
  if (irrigationZoneSummaryEl) {
    const zoneCount = state.cells.filter((c) => c.irrigationZone === cell.irrigationZone && cell.irrigationZone).length;
    irrigationZoneSummaryEl.innerHTML = cell.irrigationZone
      ? `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${zoneColor(cell.irrigationZone)};vertical-align:middle;margin-right:6px"></span>${cell.irrigationZone} &mdash; ${zoneCount} cell${zoneCount !== 1 ? "s" : ""} in this zone`
      : "No zone assigned.";
  }

  // Schedule tab
  if (cellIndoorStartInput) cellIndoorStartInput.value = cell.schedule.indoorWeeksBefore ?? "";
  if (cellTransplantOffsetInput) cellTransplantOffsetInput.value = cell.schedule.transplantOffset ?? "";
  if (cellHarvestMinInput) cellHarvestMinInput.value = cell.schedule.daysToHarvestMin ?? "";
  if (cellHarvestMaxInput) cellHarvestMaxInput.value = cell.schedule.daysToHarvestMax ?? "";
  if (cellSchedulePreviewEl) {
    const lastFrost = state.meta.lastFrostDate ? new Date(state.meta.lastFrostDate + "T12:00:00") : null;
    if (lastFrost && cell.plantName) {
      const transplant = new Date(lastFrost);
      transplant.setDate(transplant.getDate() + (cell.schedule.transplantOffset ?? 0) * 7);
      const lines = [];
      if (cell.schedule.indoorWeeksBefore !== null) {
        const indoorDate = new Date(lastFrost);
        indoorDate.setDate(indoorDate.getDate() - cell.schedule.indoorWeeksBefore * 7);
        lines.push(`Start indoors: ${indoorDate.toLocaleDateString()}`);
      }
      lines.push(`Transplant: ${transplant.toLocaleDateString()}`);
      if (cell.schedule.daysToHarvestMin !== null) {
        const h = new Date(transplant);
        h.setDate(h.getDate() + cell.schedule.daysToHarvestMin);
        lines.push(`Harvest from: ${h.toLocaleDateString()}`);
      }
      cellSchedulePreviewEl.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
    } else {
      cellSchedulePreviewEl.innerHTML = lastFrost ? "" : "Set last frost date on the Calendar tab to see dates.";
    }
  }

  // Structure tab
  if (cellBedMaterialInput) cellBedMaterialInput.value = cell.bedMaterial;
  if (cellElevationInput) cellElevationInput.value = String(cell.elevation);
  if (cellFenceTypeInput) cellFenceTypeInput.value = cell.fenceType;
  if (cellPergolaTypeInput) cellPergolaTypeInput.value = cell.pergolaType;
  if (cellRowDirectionInput) cellRowDirectionInput.value = cell.rowDirection;
  if (cellRowSpacingInput) cellRowSpacingInput.value = String(cell.rowSpacingIn);

  // Rotation history
  const lastRotation = getLastRotation(cell);
  if (!lastRotation) {
    rotationInsights.textContent = "No archived crop for this cell yet.";
  } else if (hasRotationConflict(cell)) {
    rotationInsights.textContent = `Rotation warning: ${coordinateLabel(cell)} repeats ${cropLabel(cell.cropFamily)} from ${lastRotation.seasonYear}.`;
  } else {
    rotationInsights.textContent = `Last archived: ${cropLabel(lastRotation.cropFamily)} in ${lastRotation.seasonYear}.`;
  }

  rotationHistory.innerHTML = cell.rotationHistory.length
    ? [...cell.rotationHistory]
        .reverse()
        .map(
          (entry) => `
            <article class="history-entry">
              <h3>${entry.seasonYear}</h3>
              <p><strong>${entry.plantName || cropLabel(entry.cropFamily)}</strong></p>
              <p>${cropLabel(entry.cropFamily)}</p>
            </article>
          `
        )
        .join("")
    : '<div class="empty-state">No history recorded for this cell.</div>';
}

// ─────────────────────────────────────────────────────────────────────────────
// SIDEBAR SYNC — reflecting state back into all sidebar/settings controls
//
// After any state change (import, reset, load demo, etc.) syncInputs() mirrors
// state into every input, select, and checkbox on the page.
//
// Without this, controls would show their original HTML "value" attribute
// after programmatic state changes.  Example: loading a saved plan with
// 20 rows could leave the rows input still showing the default "12".
// ─────────────────────────────────────────────────────────────────────────────
function syncInputs() {
  planNameInput.value = state.meta.planName;
  seasonYearInput.value = state.meta.seasonYear;
  planNotesInput.value = state.meta.notes;
  rowsInput.value = String(state.meta.rows);
  colsInput.value = String(state.meta.cols);
  cellSizeInput.value = String(state.meta.cellSize);
  showGridInput.checked = state.meta.showGrid;
  showPlantsInput.checked = state.meta.showPlants;
  showSunInput.checked = state.meta.showSun;
  showRotationInput.checked = state.meta.showRotation;
  if (showIrrigationInput) showIrrigationInput.checked = state.meta.showIrrigation;
  applyTypeInput.checked = state.brush.applyType;
  applySunInput.checked = state.brush.applySun;
  applyCropInput.checked = state.brush.applyCrop;
  brushTypeInput.value = state.brush.type;
  brushSunInput.value = state.brush.sun;
  brushCropFamilyInput.value = state.brush.cropFamily;
  brushPlantNameInput.value = state.brush.plantName;
  if (applyIrrigationInput) applyIrrigationInput.checked = state.brush.applyIrrigation;
  if (brushIrrigationZoneInput) brushIrrigationZoneInput.value = state.brush.irrigationZone;
  if (brushIrrigationMethodInput) brushIrrigationMethodInput.value = state.brush.irrigationMethod;
  if (brushWaterFreqInput) brushWaterFreqInput.value = state.brush.waterFreq;
  if (lastFrostDateInput) lastFrostDateInput.value = state.meta.lastFrostDate;
  if (firstFrostDateInput) firstFrostDateInput.value = state.meta.firstFrostDate;
  themeToggleInput.checked = state.meta.theme === "dark";
  themeStatus.textContent = `Theme is set to ${state.meta.theme} mode.`;
  canvasTitle.textContent = state.meta.planName.trim() || "Untitled plan";
  if (appBarPlanName) appBarPlanName.textContent = state.meta.planName.trim() || "Untitled plan";

  // Sync layer buttons
  [layerTerrainBtn, layerIrrigationBtn, layerSunBtn].forEach((btn) => {
    if (btn) btn.classList.toggle("is-active", btn.id === `layer-${state.meta.canvasLayer}`);
  });

  // Sync stage buttons
  [stageSeedlingBtn, stageMidlifeBtn, stageMatureBtn].forEach((btn) => {
    if (btn) btn.classList.toggle("is-active", btn.id === `stage-${state.meta.growthStage}`);
  });

  if (usdaZoneSelect) usdaZoneSelect.value = String(state.meta.usdaZone);
  if (gridUnitInput) gridUnitInput.value = String(state.meta.gridUnit);
  if (zoneBadgeLabel) zoneBadgeLabel.textContent = state.meta.usdaZone;

  if (applyStructureInput) applyStructureInput.checked = state.brush.applyStructure;
  if (brushBedMaterialInput) brushBedMaterialInput.value = state.brush.bedMaterial;
  if (brushElevationInput) brushElevationInput.value = String(state.brush.elevation);
  if (brushFenceTypeInput) brushFenceTypeInput.value = state.brush.fenceType;
  if (brushPergolaTypeInput) brushPergolaTypeInput.value = state.brush.pergolaType;
  if (brushRowDirectionInput) brushRowDirectionInput.value = state.brush.rowDirection;
  if (brushRowSpacingInput) brushRowSpacingInput.value = String(state.brush.rowSpacingIn);
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN RENDER — call this after any state change
//
// render() is intentionally "dumb" — it just calls every render sub-function.
// You never need to decide "which part of the UI changed"; just call render().
//
// For a small app this is fine.  At larger scale (thousands of cells),
// you'd replace this with a virtual DOM diff to only update what changed.
// ─────────────────────────────────────────────────────────────────────────────
function render() {
  syncInputs();
  buildSummary();
  buildLegend();
  renderGrid();
  renderInspector();
  if (calendarView && !calendarView.hidden) {
    renderCalendarView();
  }
}

// Populates all <select> elements with their option lists.
// Called once at startup BEFORE syncInputs(), because syncInputs() sets
// .value on elements that need to have their options populated first.
function bindStaticOptions() {
  brushTypeInput.innerHTML = optionsMarkup(TERRAIN_TYPES);
  cellTypeInput.innerHTML = optionsMarkup(TERRAIN_TYPES);
  brushSunInput.innerHTML = optionsMarkup(SUN_EXPOSURES);
  cellSunInput.innerHTML = optionsMarkup(SUN_EXPOSURES);
  brushCropFamilyInput.innerHTML = optionsMarkup(CROP_FAMILIES);
  cellCropFamilyInput.innerHTML = optionsMarkup(CROP_FAMILIES);
  if (brushIrrigationMethodInput) brushIrrigationMethodInput.innerHTML = optionsMarkup(IRRIGATION_METHODS);
  if (cellIrrigationMethodInput) cellIrrigationMethodInput.innerHTML = optionsMarkup(IRRIGATION_METHODS);
  if (brushWaterFreqInput) brushWaterFreqInput.innerHTML = optionsMarkup(WATER_FREQUENCIES);
  if (cellWaterFreqInput) cellWaterFreqInput.innerHTML = optionsMarkup(WATER_FREQUENCIES);

  if (usdaZoneSelect) {
    usdaZoneSelect.innerHTML = USDA_ZONES.map((z) => `<option value="${z}">Zone ${z}</option>`).join("");
  }

  // Structure type selects
  if (brushBedMaterialInput) brushBedMaterialInput.innerHTML = optionsMarkup(BED_MATERIALS);
  if (cellBedMaterialInput) cellBedMaterialInput.innerHTML = optionsMarkup(BED_MATERIALS);
  if (brushFenceTypeInput) brushFenceTypeInput.innerHTML = optionsMarkup(FENCE_TYPES);
  if (cellFenceTypeInput) cellFenceTypeInput.innerHTML = optionsMarkup(FENCE_TYPES);
  if (brushPergolaTypeInput) brushPergolaTypeInput.innerHTML = optionsMarkup(PERGOLA_TYPES);
  if (cellPergolaTypeInput) cellPergolaTypeInput.innerHTML = optionsMarkup(PERGOLA_TYPES);
  if (brushRowDirectionInput) brushRowDirectionInput.innerHTML = optionsMarkup(ROW_DIRECTIONS);
  if (cellRowDirectionInput) cellRowDirectionInput.innerHTML = optionsMarkup(ROW_DIRECTIONS);
  const elevMarkup = ELEVATION_LEVELS.map((l) => `<option value="${l.value}">${l.label}</option>`).join("");
  if (brushElevationInput) brushElevationInput.innerHTML = elevMarkup;
  if (cellElevationInput) cellElevationInput.innerHTML = elevMarkup;
}

function setActiveView(viewName) {
  const views = {
    planner: document.querySelector("#planner-view"),
    calendar: calendarView,
    settings: document.querySelector("#settings-view")
  };
  const buttons = {
    planner: navPlannerButton,
    calendar: navCalendarButton,
    settings: document.querySelector("#nav-settings")
  };

  // Use inline style.display so this is immune to any CSS cascade issues.
  // Clearing to "" on the active view lets the .app-view.is-visible CSS rule take over;
  // setting "none" on inactive views overrides every stylesheet rule unconditionally.
  Object.entries(views).forEach(([name, el]) => {
    if (!el) return;
    const isActive = name === viewName;
    el.style.display = isActive ? "" : "none";
    el.hidden = !isActive;
    el.classList.toggle("is-visible", isActive);
  });
  Object.entries(buttons).forEach(([name, btn]) => {
    if (!btn) return;
    btn.classList.toggle("is-active", name === viewName);
  });

  if (viewName === "calendar") {
    renderCalendarView();
  }
}

function applyTheme() {
  document.documentElement.dataset.theme = state.meta.theme;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", state.meta.theme === "dark" ? "#1e3328" : "#3f6751");
  }
}

function wireSettingsPage() {
  navPlannerButton.addEventListener("click", () => setActiveView("planner"));
  navCalendarButton?.addEventListener("click", () => setActiveView("calendar"));
  document.querySelector("#nav-settings").addEventListener("click", () => setActiveView("settings"));

  themeToggleInput.addEventListener("change", () => {
    state.meta.theme = themeToggleInput.checked ? "dark" : "light";
    applyTheme();
    syncInputs();
    saveState("Updated theme");
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// EVENT WIRING — connecting HTML controls to state mutations
//
// Each wire*() function attaches event listeners for a group of related controls.
// The pattern for every listener:
//   1. Read the new value from the input element.
//   2. Write it into `state` (the single source of truth).
//   3. Update the UI (either full render() or a targeted sub-render for speed).
//   4. Call saveState() to persist to localStorage.
//
// "change" fires when a <select> or checkbox commits (user releases the dropdown).
// "input"  fires on every keystroke in a text/number field — good for live preview.
// ─────────────────────────────────────────────────────────────────────────────
function wireMetaInputs() {
  planNameInput.addEventListener("input", () => {
    state.meta.planName = planNameInput.value;
    render();
    saveState();
  });

  seasonYearInput.addEventListener("input", () => {
    state.meta.seasonYear = seasonYearInput.value;
    saveState();
    renderInspector();
    buildSummary();
  });

  planNotesInput.addEventListener("input", () => {
    state.meta.notes = planNotesInput.value;
    saveState();
  });

  cellSizeInput.addEventListener("input", () => {
    state.meta.cellSize = clampInteger(cellSizeInput.value, 34, 90, state.meta.cellSize);
    renderGrid();
    saveState("Updated layout view");
  });

  showGridInput.addEventListener("change", () => {
    state.meta.showGrid = showGridInput.checked;
    renderGrid();
    saveState();
  });

  showPlantsInput.addEventListener("change", () => {
    state.meta.showPlants = showPlantsInput.checked;
    renderGrid();
    saveState();
  });

  showSunInput.addEventListener("change", () => {
    state.meta.showSun = showSunInput.checked;
    renderGrid();
    saveState();
  });

  showRotationInput.addEventListener("change", () => {
    state.meta.showRotation = showRotationInput.checked;
    renderGrid();
    saveState();
  });

  showIrrigationInput?.addEventListener("change", () => {
    state.meta.showIrrigation = showIrrigationInput.checked;
    renderGrid();
    saveState();
  });

  usdaZoneSelect?.addEventListener("change", () => {
    state.meta.usdaZone = Number(usdaZoneSelect.value);
    renderPlantLibrary();
    if (zoneBadgeLabel) zoneBadgeLabel.textContent = state.meta.usdaZone;
    saveState("Updated USDA zone");
  });

  gridUnitInput?.addEventListener("input", () => {
    state.meta.gridUnit = clampInteger(gridUnitInput.value, 3, 60, state.meta.gridUnit);
    gridUnitInput.value = String(state.meta.gridUnit);
    renderGrid();
    saveState("Updated grid unit");
  });
}

function wireBrushInputs() {
  applyTypeInput.addEventListener("change", () => {
    state.brush.applyType = applyTypeInput.checked;
    saveState();
  });

  applySunInput.addEventListener("change", () => {
    state.brush.applySun = applySunInput.checked;
    saveState();
  });

  applyCropInput.addEventListener("change", () => {
    state.brush.applyCrop = applyCropInput.checked;
    saveState();
  });

  brushTypeInput.addEventListener("change", () => {
    state.brush.type = brushTypeInput.value;
    saveState();
  });

  brushSunInput.addEventListener("change", () => {
    state.brush.sun = brushSunInput.value;
    saveState();
  });

  brushCropFamilyInput.addEventListener("change", () => {
    state.brush.cropFamily = brushCropFamilyInput.value;
    saveState();
  });

  brushPlantNameInput.addEventListener("input", () => {
    state.brush.plantName = brushPlantNameInput.value;
    saveState();
  });

  applyIrrigationInput?.addEventListener("change", () => {
    state.brush.applyIrrigation = applyIrrigationInput.checked;
    saveState();
  });
  brushIrrigationZoneInput?.addEventListener("input", () => {
    state.brush.irrigationZone = brushIrrigationZoneInput.value;
    saveState();
  });
  brushIrrigationMethodInput?.addEventListener("change", () => {
    state.brush.irrigationMethod = brushIrrigationMethodInput.value;
    saveState();
  });
  brushWaterFreqInput?.addEventListener("change", () => {
    state.brush.waterFreq = brushWaterFreqInput.value;
    saveState();
  });

  // Structure brush
  applyStructureInput?.addEventListener("change", () => {
    state.brush.applyStructure = applyStructureInput.checked;
    saveState();
  });
  brushBedMaterialInput?.addEventListener("change", () => {
    state.brush.bedMaterial = brushBedMaterialInput.value;
    saveState();
  });
  brushElevationInput?.addEventListener("change", () => {
    state.brush.elevation = clampInteger(brushElevationInput.value, 0, 4, state.brush.elevation);
    saveState();
  });
  brushFenceTypeInput?.addEventListener("change", () => {
    state.brush.fenceType = brushFenceTypeInput.value;
    saveState();
  });
  brushPergolaTypeInput?.addEventListener("change", () => {
    state.brush.pergolaType = brushPergolaTypeInput.value;
    saveState();
  });
  brushRowDirectionInput?.addEventListener("change", () => {
    state.brush.rowDirection = brushRowDirectionInput.value;
    saveState();
  });
  brushRowSpacingInput?.addEventListener("input", () => {
    state.brush.rowSpacingIn = clampInteger(brushRowSpacingInput.value, 3, 60, state.brush.rowSpacingIn);
    saveState();
  });
}

function wireGridActions() {
  document.querySelector("#resize-grid").addEventListener("click", () => {
    resizeGrid(
      clampInteger(rowsInput.value, 1, 40, state.meta.rows),
      clampInteger(colsInput.value, 1, 60, state.meta.cols)
    );
  });

  document.querySelector("#load-demo").addEventListener("click", () => {
    state = buildDemoState();
    render();
    saveState("Loaded demo");
  });

  document.querySelector("#archive-season").addEventListener("click", () => {
    archiveSeason();
  });

  document.querySelector("#reset-plan").addEventListener("click", () => {
    const confirmed = window.confirm("Reset the planner and remove the current local data?");
    if (!confirmed) {
      return;
    }
    state = defaultState();
    render();
    saveState("Reset plan");
  });

  document.querySelector("#export-plan").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const safePlanName = (state.meta.planName || "garden-plan").trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
    anchor.href = url;
    anchor.download = `${safePlanName || "garden-plan"}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    saveStatus.textContent = `Exported ${anchor.download}`;
  });

  printPlanButton.addEventListener("click", () => {
    setActiveView("planner");
    saveStatus.textContent = "Opening print dialog for Letter export.";
    window.print();
  });

  document.querySelector("#export-ics")?.addEventListener("click", () => {
    generateICS();
  });

  importPlanInput.addEventListener("change", async () => {
    const [file] = importPlanInput.files ?? [];
    if (!file) {
      return;
    }

    try {
      const content = await file.text();
      state = normalizeState(JSON.parse(content));
      render();
      saveState("Imported plan");
    } catch {
      saveStatus.textContent = "Import failed. Use a planner JSON export.";
    } finally {
      importPlanInput.value = "";
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// EVENT DELEGATION — one listener for all 600+ grid cell buttons
//
// Instead of attaching a click/pointerdown handler to every cell button, we
// attach ONE listener to their parent (#planner-grid).  Events "bubble up"
// through the DOM tree from child to parent automatically.
//
// event.target.closest("[data-cell-id]") walks up from the actual clicked
// element until it finds an ancestor with that attribute (or returns null).
//
// Why delegation instead of individual listeners?
//   • renderGrid() replaces innerHTML (destroying all child elements and their
//     listeners) on every render.  A listener on the persistent parent survives.
//   • One listener vs 600 is more memory-efficient.
// ─────────────────────────────────────────────────────────────────────────────
function wirePlannerGrid() {
  plannerGrid.addEventListener("pointerdown", (event) => {
    const cellButton = event.target.closest("[data-cell-id]");
    if (!cellButton) {
      return;
    }
    paintActive = true;
    paintCell(cellButton.dataset.cellId);
  });

  plannerGrid.addEventListener("pointerover", (event) => {
    if (!paintActive) {
      return;
    }
    const cellButton = event.target.closest("[data-cell-id]");
    if (!cellButton) {
      return;
    }
    paintCell(cellButton.dataset.cellId);
  });

  plannerGrid.addEventListener("click", (event) => {
    const cellButton = event.target.closest("[data-cell-id]");
    if (!cellButton) {
      return;
    }
    state.selectedCellId = cellButton.dataset.cellId;
    renderInspector();
    renderGrid();
    saveState("Selected cell");
  });

  window.addEventListener("pointerup", () => {
    paintActive = false;
  });
}

function wireInspector() {
  cellTypeInput.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) {
      return;
    }
    cell.type = cellTypeInput.value;
    render();
    saveState();
  });

  cellSunInput.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) {
      return;
    }
    cell.sun = cellSunInput.value;
    render();
    saveState();
  });

  cellCropFamilyInput.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) {
      return;
    }
    cell.cropFamily = cellCropFamilyInput.value;
    render();
    saveState();
  });

  cellPlantNameInput.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) {
      return;
    }
    cell.plantName = cellPlantNameInput.value;
    render();
    saveState();
  });

  cellNotesInput.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) {
      return;
    }
    cell.notes = cellNotesInput.value;
    saveState();
  });

  document.querySelector("#record-cell-rotation").addEventListener("click", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    appendRotationEntry(cell);
    renderInspector();
    renderGrid();
    buildSummary();
    saveState("Recorded crop");
  });

  document.querySelector("#clear-cell-crop").addEventListener("click", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.cropFamily = "";
    cell.plantName = "";
    render();
    saveState("Cleared crop");
  });

  document.querySelector("#clear-cell").addEventListener("click", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    clearCell(cell);
    render();
    saveState("Cleared cell");
  });

  // Water tab
  cellIrrigationZoneInput?.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.irrigationZone = cellIrrigationZoneInput.value.slice(0, 20);
    renderGrid();
    renderInspector();
    saveState();
  });
  cellIrrigationMethodInput?.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.irrigationMethod = cellIrrigationMethodInput.value;
    saveState();
  });
  cellWaterFreqInput?.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.waterFreq = cellWaterFreqInput.value;
    saveState();
  });
  cellWaterNotesInput?.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.waterNotes = cellWaterNotesInput.value;
    saveState();
  });

  // Schedule tab
  cellIndoorStartInput?.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    const v = parseFloat(cellIndoorStartInput.value);
    cell.schedule.indoorWeeksBefore = isNaN(v) ? null : v;
    renderInspector();
    saveState();
  });
  cellTransplantOffsetInput?.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    const v = parseFloat(cellTransplantOffsetInput.value);
    cell.schedule.transplantOffset = isNaN(v) ? 0 : v;
    renderInspector();
    saveState();
  });
  cellHarvestMinInput?.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    const v = parseFloat(cellHarvestMinInput.value);
    cell.schedule.daysToHarvestMin = isNaN(v) ? null : v;
    renderInspector();
    saveState();
  });
  cellHarvestMaxInput?.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    const v = parseFloat(cellHarvestMaxInput.value);
    cell.schedule.daysToHarvestMax = isNaN(v) ? null : v;
    renderInspector();
    saveState();
  });

  // Structure tab
  cellBedMaterialInput?.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.bedMaterial = cellBedMaterialInput.value;
    renderGrid();
    saveState();
  });
  cellElevationInput?.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.elevation = clampInteger(cellElevationInput.value, 0, 4, 0);
    renderGrid();
    saveState();
  });
  cellFenceTypeInput?.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.fenceType = cellFenceTypeInput.value;
    renderGrid();
    saveState();
  });
  cellPergolaTypeInput?.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.pergolaType = cellPergolaTypeInput.value;
    renderGrid();
    saveState();
  });
  cellRowDirectionInput?.addEventListener("change", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.rowDirection = cellRowDirectionInput.value;
    renderGrid();
    saveState();
  });
  cellRowSpacingInput?.addEventListener("input", () => {
    const cell = getCellById(state.selectedCellId);
    if (!cell) return;
    cell.rowSpacingIn = clampInteger(cellRowSpacingInput.value, 3, 60, cell.rowSpacingIn);
    renderGrid();
    saveState();
  });
}

function renderCalendarView() {
  if (!calendarTimelineEl) return;
  const lastFrost = state.meta.lastFrostDate ? new Date(state.meta.lastFrostDate + "T12:00:00") : null;

  if (!lastFrost) {
    if (calendarDescEl) calendarDescEl.textContent = "Set frost dates above to compute plant stages.";
    calendarTimelineEl.innerHTML = '<div class="empty-state">Enter the last frost date above to see the planting timeline.</div>';
    return;
  }

  const planted = state.cells.filter((c) => {
    const hasLabel = c.plantName || c.cropFamily;
    const hasSchedule = c.schedule.indoorWeeksBefore !== null || c.schedule.daysToHarvestMin !== null || c.schedule.transplantOffset !== 0;
    return hasLabel && hasSchedule;
  });

  if (!planted.length) {
    if (calendarDescEl) calendarDescEl.textContent = "No schedule data found. Add schedule info in the cell inspector → Schedule tab.";
    calendarTimelineEl.innerHTML = '<div class="empty-state">Select planted cells and enter indoor start weeks, transplant offset, and harvest days in the Schedule inspector tab.</div>';
    return;
  }

  if (calendarDescEl) calendarDescEl.textContent = `Showing ${planted.length} cell${planted.length !== 1 ? "s" : ""} with schedule data. Last frost: ${lastFrost.toLocaleDateString()}.`;

  const year = lastFrost.getFullYear();
  const yearStart = new Date(year, 0, 1);
  const TOTAL_DAYS = 365;

  function dayPct(date) {
    const d = Math.floor((date - yearStart) / 86400000);
    return Math.max(0, Math.min(100, (d / TOTAL_DAYS) * 100));
  }

  const months = Array.from({ length: 12 }, (_, i) => new Date(year, i, 1));
  const monthRuler = months.map((m, i) =>
    `<span style="left:${(i / 12 * 100).toFixed(1)}%">${m.toLocaleString("default", { month: "short" })}</span>`
  ).join("");

  const rowsHtml = planted.map((cell) => {
    const label = cell.plantName || cropLabel(cell.cropFamily);
    const transplantDate = new Date(lastFrost);
    transplantDate.setDate(transplantDate.getDate() + (cell.schedule.transplantOffset ?? 0) * 7);

    const bars = [];

    if (cell.schedule.indoorWeeksBefore !== null) {
      const indoorStart = new Date(lastFrost);
      indoorStart.setDate(indoorStart.getDate() - cell.schedule.indoorWeeksBefore * 7);
      const left = dayPct(indoorStart);
      const right = dayPct(transplantDate);
      if (right > left) {
        bars.push(`<div class="cal-bar cal-phase-indoor" style="left:${left.toFixed(1)}%;width:${(right - left).toFixed(1)}%" title="Indoor start → Transplant"></div>`);
      }
    }

    const transplantLeft = dayPct(transplantDate);
    const harvestLeft = cell.schedule.daysToHarvestMin !== null
      ? dayPct(new Date(transplantDate.getTime() + cell.schedule.daysToHarvestMin * 86400000))
      : transplantLeft + 1;
    bars.push(`<div class="cal-bar cal-phase-transplant" style="left:${transplantLeft.toFixed(1)}%;width:${Math.max(1, harvestLeft - transplantLeft).toFixed(1)}%" title="Transplant / Direct sow"></div>`);

    if (cell.schedule.daysToHarvestMin !== null) {
      const hStart = new Date(transplantDate.getTime() + cell.schedule.daysToHarvestMin * 86400000);
      const hEnd = cell.schedule.daysToHarvestMax !== null
        ? new Date(transplantDate.getTime() + cell.schedule.daysToHarvestMax * 86400000)
        : new Date(hStart.getTime() + 14 * 86400000);
      const hLeft = dayPct(hStart);
      const hRight = dayPct(hEnd);
      bars.push(`<div class="cal-bar cal-phase-harvest" style="left:${hLeft.toFixed(1)}%;width:${Math.max(2, hRight - hLeft).toFixed(1)}%" title="Harvest window"></div>`);
    }

    return `
      <tr>
        <td class="cal-label">${coordinateLabel(cell)}: ${label}</td>
        <td class="cal-track-cell"><div class="cal-track">${bars.join("")}</div></td>
      </tr>`;
  }).join("");

  calendarTimelineEl.innerHTML = `
    <div class="cal-legend">
      <span class="cal-legend-item"><span class="cal-swatch cal-phase-indoor"></span> Indoor start</span>
      <span class="cal-legend-item"><span class="cal-swatch cal-phase-transplant"></span> Transplant</span>
      <span class="cal-legend-item"><span class="cal-swatch cal-phase-harvest"></span> Harvest window</span>
    </div>
    <div class="cal-scroll">
      <table class="cal-table">
        <thead>
          <tr>
            <th class="cal-label-head">Plant</th>
            <th class="cal-months-head"><div class="cal-month-ruler">${monthRuler}</div></th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>`;
}

function generateICS() {
  const lastFrost = state.meta.lastFrostDate ? new Date(state.meta.lastFrostDate + "T12:00:00") : null;
  if (!lastFrost) {
    alert("Set a last frost date on the Calendar tab first.");
    return;
  }

  function icsDate(d) {
    return d.toISOString().replace(/[-:]/g, "").slice(0, 8);
  }

  function uid() {
    return `gp-${Date.now()}-${Math.random().toString(36).slice(2)}@gardenplanner`;
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GardenPlanner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${(state.meta.planName || "Garden Plan").replace(/[,;\\]/g, " ")}`,
    "X-WR-TIMEZONE:UTC"
  ];

  function addEvent(summary, dtStart, dtEnd, description) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid()}`,
      `DTSTAMP:${icsDate(new Date())}T000000Z`,
      `DTSTART;VALUE=DATE:${icsDate(dtStart)}`,
      `DTEND;VALUE=DATE:${icsDate(dtEnd)}`,
      `SUMMARY:${summary.replace(/[,;\\]/g, " ")}`,
      `DESCRIPTION:${description.replace(/[,;\\\n]/g, " ")}`,
      "END:VEVENT"
    );
  }

  state.cells.forEach((cell) => {
    const label = cell.plantName || (cell.cropFamily ? cropLabel(cell.cropFamily) : null);
    if (!label) return;
    const coord = coordinateLabel(cell);

    const transplantDate = new Date(lastFrost);
    transplantDate.setDate(transplantDate.getDate() + (cell.schedule.transplantOffset ?? 0) * 7);
    const transplantEnd = new Date(transplantDate.getTime() + 86400000);

    if (cell.schedule.indoorWeeksBefore !== null) {
      const start = new Date(lastFrost);
      start.setDate(start.getDate() - cell.schedule.indoorWeeksBefore * 7);
      addEvent(`Start seeds indoors: ${label}`, start, new Date(start.getTime() + 86400000), `${coord}: ${label} - Start seeds indoors. Transplant after last frost.`);
    }

    if (cell.cropFamily || cell.plantName) {
      addEvent(`Transplant / direct sow: ${label}`, transplantDate, transplantEnd, `${coord}: ${label} - Move seedlings outdoors or direct sow.`);
    }

    if (cell.schedule.daysToHarvestMin !== null) {
      const hStart = new Date(transplantDate.getTime() + cell.schedule.daysToHarvestMin * 86400000);
      const hEnd = cell.schedule.daysToHarvestMax !== null
        ? new Date(transplantDate.getTime() + cell.schedule.daysToHarvestMax * 86400000)
        : new Date(hStart.getTime() + 14 * 86400000);
      addEvent(`Harvest window: ${label}`, hStart, hEnd, `${coord}: ${label} - Harvest window based on days to maturity.`);
    }
  });

  lines.push("END:VCALENDAR");

  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${(state.meta.planName || "garden").replace(/[^a-z0-9]/gi, "-")}-calendar.ics`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function renderPlantLibrary() {
  if (!plantLibraryList) return;
  const zone = state.meta.usdaZone;
  const category = libraryCategorySelect?.value ?? "";
  const search = (plantSearchInput?.value ?? "").toLowerCase().trim();
  const filterZone = filterByZoneInput?.checked ?? true;
  if (zoneBadgeLabel) zoneBadgeLabel.textContent = zone;

  const visible = PLANT_LIBRARY.filter((p) => {
    if (category && p.category !== category) return false;
    if (search && !p.name.toLowerCase().includes(search)) return false;
    const inZone = p.zones.includes(zone);
    const marginal = !inZone && (p.zones.includes(zone - 1) || p.zones.includes(zone + 1));
    if (filterZone && !inZone && !marginal) return false;
    return true;
  });

  if (!visible.length) {
    plantLibraryList.innerHTML = '<div class="empty-state" style="grid-column:1/-1">No plants match the current filter.</div>';
    return;
  }

  plantLibraryList.innerHTML = visible.map((p) => {
    const inZone = p.zones.includes(zone);
    const marginal = !inZone && (p.zones.includes(zone - 1) || p.zones.includes(zone + 1));
    const zoneClass = inZone ? "zone-ok" : marginal ? "zone-marginal" : "zone-out";
    const badgeLabel = inZone ? `Z${zone} ✓` : marginal ? "marginal" : `Z${Math.min(...p.zones)}–${Math.max(...p.zones)}`;
    const badgeClass = inZone ? "ok" : marginal ? "marginal" : "out";
    return `<div class="plant-card ${zoneClass}" draggable="true" data-plant-id="${p.id}" title="${p.desc}">
      <div class="plant-card-emoji">${p.emoji}</div>
      <div class="plant-card-name">${p.name}</div>
      <div class="plant-card-meta">${p.spacingIn}" · ${p.sun} sun</div>
      <span class="plant-card-zone-badge ${badgeClass}">${badgeLabel}</span>
    </div>`;
  }).join("");
}

function buildDemoState() {
  const demoState = defaultState();
  demoState.meta.planName = "Backyard Rotation Plan";
  demoState.meta.seasonYear = "Summer 2026";
  demoState.meta.rows = 10;
  demoState.meta.cols = 14;
  demoState.meta.notes = "Southern fence casts afternoon shade along column N. Path cross connects irrigation access.";
  demoState.cells = createCells(10, 14);

  demoState.cells.forEach((cell) => {
    if (cell.col >= 1 && cell.col <= 4 && cell.row >= 1 && cell.row <= 7) {
      cell.type = "bed";
      cell.sun = "full";
    }
    if (cell.col >= 6 && cell.col <= 9 && cell.row >= 1 && cell.row <= 7) {
      cell.type = "bed";
      cell.sun = cell.row >= 5 ? "partial" : "full";
    }
    if (cell.col >= 11 && cell.col <= 12 && cell.row >= 1 && cell.row <= 7) {
      cell.type = "bed";
      cell.sun = "shade";
    }
    if (cell.row === 4 || cell.col === 5 || cell.col === 10) {
      cell.type = "path";
    }
  });

  assignDemoCrop(demoState, 1, 1, 2, 3, "fruiting", "Tomato", "Spring 2025");
  assignDemoCrop(demoState, 1, 6, 2, 3, "legume", "Bush bean", "Spring 2025");
  assignDemoCrop(demoState, 1, 11, 2, 2, "leafy", "Lettuce", "Spring 2025");
  assignDemoCrop(demoState, 5, 1, 2, 3, "root", "Carrot", "Fall 2025");
  assignDemoCrop(demoState, 5, 6, 2, 3, "brassica", "Broccoli", "Fall 2025");
  assignDemoCrop(demoState, 5, 11, 2, 2, "allium", "Scallion", "Fall 2025");

  demoState.selectedCellId = "1-1";
  return demoState;
}

function assignDemoCrop(demoState, startRow, startCol, height, width, cropFamily, plantName, previousSeason) {
  for (let row = startRow; row < startRow + height; row += 1) {
    for (let col = startCol; col < startCol + width; col += 1) {
      const cell = demoState.cells.find((item) => item.row === row && item.col === col);
      if (!cell) {
        continue;
      }
      cell.type = "bed";
      cell.cropFamily = cropFamily;
      cell.plantName = plantName;
      cell.rotationHistory.push({
        seasonYear: previousSeason,
        cropFamily: cropFamily === "fruiting" ? "legume" : cropFamily,
        plantName: cropFamily === "fruiting" ? "Pea" : plantName
      });
    }
  }
}

function setPwaStatus(message, level = "ok") {
  if (!pwaStatus) {
    return;
  }

  pwaStatus.classList.remove("ok", "warn", "bad");
  pwaStatus.classList.add(level);
  pwaStatus.textContent = message;
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    setPwaStatus("This browser does not support offline service workers.", "warn");
    return;
  }

  if (window.location.protocol === "file:") {
    setPwaStatus("PWA mode needs HTTP or HTTPS. Serve this folder locally to enable install/offline.", "warn");
    return;
  }

  try {
    const registration = await navigator.serviceWorker.register("./sw.js", { scope: "./" });

    if (registration.waiting) {
      setPwaStatus("Offline cache updated. Use Refresh cache to reload.", "ok");
    } else {
      setPwaStatus("Offline support enabled.", "ok");
    }

    if (refreshAppButton) {
      refreshAppButton.addEventListener("click", () => {
        if (registration.waiting) {
          registration.waiting.postMessage({ type: "SKIP_WAITING" });
        }
        window.location.reload();
      });
    }

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      window.location.reload();
    });
  } catch {
    setPwaStatus("Offline support failed to initialize.", "bad");
  }
}

function wirePwaInstall() {
  if (!installAppButton) {
    return;
  }

  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (standalone) {
    setPwaStatus("Running as installed app.", "ok");
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installAppButton.hidden = false;
    setPwaStatus("Install is available for this device.", "ok");
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    installAppButton.hidden = true;
    setPwaStatus("App installed successfully.", "ok");
  });

  installAppButton.addEventListener("click", async () => {
    if (!deferredInstallPrompt) {
      setPwaStatus("Install prompt is not available yet.", "warn");
      return;
    }

    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installAppButton.hidden = true;
  });

  window.addEventListener("online", () => setPwaStatus("Online. Data sync and imports available.", "ok"));
  window.addEventListener("offline", () => setPwaStatus("Offline mode active. Cached planner files are available.", "warn"));
}

function wireInspectorTabs() {
  if (!inspectorTabsEl) return;
  inspectorTabsEl.addEventListener("click", (event) => {
    const btn = event.target.closest(".insp-tab");
    if (!btn) return;
    const targetTab = btn.dataset.tab;
    inspectorTabsEl.querySelectorAll(".insp-tab").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === targetTab));
    [tabBase, tabWater, tabSchedule, tabStructure].forEach((panel) => {
      if (!panel) return;
      panel.hidden = panel.id !== `tab-${targetTab}`;
      panel.classList.toggle("is-active", panel.id === `tab-${targetTab}`);
    });
  });
}

function wireLayerSwitcher() {
  [layerTerrainBtn, layerIrrigationBtn, layerSunBtn].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener("click", () => {
      const layer = btn.id.replace("layer-", "");
      state.meta.canvasLayer = layer;
      renderGrid();
      syncInputs();
      saveState("Switched layer");
    });
  });
}

let dragPlantId = null;

function showDragPreview(row, col, plant) {
  clearDragPreview();
  const targetBtn = plannerGrid.querySelector(`[data-cell-id="${row}-${col}"]`);
  if (targetBtn) targetBtn.classList.add("drop-target");
  getSpacingCellIds(row, col, plant).forEach((id) => {
    plannerGrid.querySelector(`[data-cell-id="${id}"]`)?.classList.add("spacing-preview");
  });
}

function clearDragPreview() {
  plannerGrid.querySelectorAll(".drop-target").forEach((el) => el.classList.remove("drop-target"));
  plannerGrid.querySelectorAll(".spacing-preview").forEach((el) => el.classList.remove("spacing-preview"));
}

// ─────────────────────────────────────────────────────────────────────────────
// HTML5 DRAG AND DROP API (plant library → grid)
//
// Browser drag-drop fires a sequence of events:
//   dragstart  — on the dragged element; we save the plant id here.
//   dragover   — fires continuously over the drop target; must call
//                e.preventDefault() to allow the drop (browser default is to deny).
//   dragleave  — fired when the drag leaves the target area.
//   drop       — fired on release over a valid target; we plant here.
//   dragend    — fired on the original source element after the drag finishes.
//
// We store the plant id in the module variable `dragPlantId` because
// e.dataTransfer.getData() is unreliable during dragover on some browsers.
// The spacing preview highlights cells in the plant's spacing circle so the
// user can see what space the plant will need before dropping.
// ─────────────────────────────────────────────────────────────────────────────
function wireLibrary() {
  if (!plantLibraryList) return;

  plantSearchInput?.addEventListener("input", renderPlantLibrary);
  libraryCategorySelect?.addEventListener("change", renderPlantLibrary);
  filterByZoneInput?.addEventListener("change", renderPlantLibrary);

  plantLibraryList.addEventListener("dragstart", (e) => {
    const card = e.target.closest("[data-plant-id]");
    if (!card) return;
    dragPlantId = card.dataset.plantId;
    card.classList.add("dragging");
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", dragPlantId);
  });

  plantLibraryList.addEventListener("dragend", (e) => {
    e.target.closest("[data-plant-id]")?.classList.remove("dragging");
    dragPlantId = null;
    clearDragPreview();
  });

  plannerGrid.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const cellBtn = e.target.closest("[data-cell-id]");
    if (!cellBtn) return;
    const pid = dragPlantId ?? e.dataTransfer.getData("text/plain");
    const plant = getPlantById(pid);
    if (!plant) return;
    const [r, c] = cellBtn.dataset.cellId.split("-").map(Number);
    showDragPreview(r, c, plant);
  });

  plannerGrid.addEventListener("dragleave", (e) => {
    if (!plannerGrid.contains(e.relatedTarget)) clearDragPreview();
  });

  plannerGrid.addEventListener("drop", (e) => {
    e.preventDefault();
    clearDragPreview();
    const cellBtn = e.target.closest("[data-cell-id]");
    if (!cellBtn) return;
    const pid = dragPlantId ?? e.dataTransfer.getData("text/plain");
    const plant = getPlantById(pid);
    if (!plant) return;
    const cell = getCellById(cellBtn.dataset.cellId);
    if (!cell) return;
    applyPlantToCell(cell, plant);
    state.selectedCellId = cell.id;
    render();
    saveState(`Planted ${plant.name}`);
  });
}

function wireStageSelector() {
  [stageSeedlingBtn, stageMidlifeBtn, stageMatureBtn].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener("click", () => {
      state.meta.growthStage = btn.id.replace("stage-", "");
      [stageSeedlingBtn, stageMidlifeBtn, stageMatureBtn].forEach((b) => {
        if (b) b.classList.toggle("is-active", b === btn);
      });
      renderGrid();
      saveState("Growth stage changed");
    });
  });
}

function wireCalendarView() {
  lastFrostDateInput?.addEventListener("change", () => {
    state.meta.lastFrostDate = lastFrostDateInput.value;
    saveState("Updated frost date");
    if (calendarView && !calendarView.hidden) renderCalendarView();
  });
  firstFrostDateInput?.addEventListener("change", () => {
    state.meta.firstFrostDate = firstFrostDateInput.value;
    saveState("Updated frost date");
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// INITIALIZATION — runs once when the page loads
//
// init() is the app's entry point.  Call ORDER matters:
//   1. applyTheme()        — set theme class on <html> before content renders
//                            (prevents a light flash on dark-mode startup)
//   2. bindStaticOptions() — fill all <select> options BEFORE syncInputs()
//                            (you can't select an option that doesn't exist yet)
//   3. wire*()             — attach all event listeners
//   4. render()            — build the full initial UI from the loaded state
//   5. renderPlantLibrary()— separately populates the plant card list
//   6. registerServiceWorker() / wirePwaInstall() — async/install, non-blocking
//
// The final line `init();` is the only imperative call at module scope.
// Everything else is just function definitions.  This is a clean separation:
// "define behavior, then run it once".
// ─────────────────────────────────────────────────────────────────────────────
function init() {
  applyTheme();
  bindStaticOptions();
  wireMetaInputs();
  wireBrushInputs();
  wireGridActions();
  wirePlannerGrid();
  wireInspector();
  wireInspectorTabs();
  wireLayerSwitcher();
  wireCalendarView();
  wireSettingsPage();
  wireLibrary();
  wireStageSelector();
  wirePwaInstall();
  registerServiceWorker();
  setActiveView("planner");
  render();
  renderPlantLibrary();
  saveStatus.textContent = lastSaveLabel;
}

init();