/**
 * Botanical taxonomy for the built-in plant library.
 *
 * Maps each seed `slug` → its scientific binomial (Genus species) and the
 * botanical plant type used by the garden planner. This is the single source
 * of truth for the "species library" — the `plant_templates` table carries the
 * columns (genus_name, species_name, plant_type) but the curated values live
 * here so they can be backfilled onto existing databases and reused by tests.
 *
 * Conventions:
 *  - Binomials use the currently accepted names (e.g. Salvia rosmarinus, not
 *    the older Rosmarinus officinalis) at time of authoring.
 *  - plantType follows the plant_templates enum:
 *      annual | perennial | shrub | tree | vine | groundcover
 *    Woody perennials are split into shrub/tree/vine/groundcover; herbaceous
 *    perennials (asparagus, mint, rosemary, …) use `perennial`.
 */

export type TaxonomyPlantType =
  | 'annual'
  | 'perennial'
  | 'shrub'
  | 'tree'
  | 'vine'
  | 'groundcover';

export interface PlantTaxon {
  genus: string;
  species: string;
  plantType: TaxonomyPlantType;
}

export const PLANT_TAXONOMY: Record<string, PlantTaxon> = {
  // ── Fruiting vegetables (Solanaceae / Cucurbitaceae / Poaceae) ──────────────
  'tomato':        { genus: 'Solanum',        species: 'lycopersicum',  plantType: 'annual' },
  'cherry-tomato': { genus: 'Solanum',        species: 'lycopersicum',  plantType: 'annual' },
  'bell-pepper':   { genus: 'Capsicum',       species: 'annuum',        plantType: 'annual' },
  'hot-pepper':    { genus: 'Capsicum',       species: 'annuum',        plantType: 'annual' },
  'eggplant':      { genus: 'Solanum',        species: 'melongena',     plantType: 'annual' },
  'tomatillo':     { genus: 'Physalis',       species: 'philadelphica', plantType: 'annual' },
  'corn':          { genus: 'Zea',            species: 'mays',          plantType: 'annual' },
  'okra':          { genus: 'Abelmoschus',    species: 'esculentus',    plantType: 'annual' },
  'cucumber':      { genus: 'Cucumis',        species: 'sativus',       plantType: 'vine' },
  'zucchini':      { genus: 'Cucurbita',      species: 'pepo',          plantType: 'vine' },
  'winter-squash': { genus: 'Cucurbita',      species: 'moschata',      plantType: 'vine' },
  'watermelon':    { genus: 'Citrullus',      species: 'lanatus',       plantType: 'vine' },

  // ── Brassicas (Brassicaceae) ───────────────────────────────────────────────
  'broccoli':         { genus: 'Brassica', species: 'oleracea',     plantType: 'annual' },
  'cauliflower':      { genus: 'Brassica', species: 'oleracea',     plantType: 'annual' },
  'cabbage':          { genus: 'Brassica', species: 'oleracea',     plantType: 'annual' },
  'kale':             { genus: 'Brassica', species: 'oleracea',     plantType: 'annual' },
  'kohlrabi':         { genus: 'Brassica', species: 'oleracea',     plantType: 'annual' },
  'brussels-sprouts': { genus: 'Brassica', species: 'oleracea',     plantType: 'annual' },
  'collard-greens':   { genus: 'Brassica', species: 'oleracea',     plantType: 'annual' },
  'bok-choy':         { genus: 'Brassica', species: 'rapa',         plantType: 'annual' },
  'turnip':           { genus: 'Brassica', species: 'rapa',         plantType: 'annual' },

  // ── Leafy greens (Asteraceae / Amaranthaceae / Brassicaceae) ────────────────
  'lettuce':     { genus: 'Lactuca',    species: 'sativa',     plantType: 'annual' },
  'spinach':     { genus: 'Spinacia',   species: 'oleracea',   plantType: 'annual' },
  'swiss-chard': { genus: 'Beta',       species: 'vulgaris',   plantType: 'annual' },
  'arugula':     { genus: 'Eruca',      species: 'vesicaria',  plantType: 'annual' },
  'basil':       { genus: 'Ocimum',     species: 'basilicum',  plantType: 'annual' },
  'parsley':     { genus: 'Petroselinum',species: 'crispum',   plantType: 'annual' },
  'cilantro':    { genus: 'Coriandrum', species: 'sativum',    plantType: 'annual' },
  'dill':        { genus: 'Anethum',    species: 'graveolens', plantType: 'annual' },
  'borage':      { genus: 'Borago',     species: 'officinalis',plantType: 'annual' },
  'chamomile':   { genus: 'Matricaria', species: 'chamomilla', plantType: 'annual' },

  // ── Root crops (Apiaceae / Brassicaceae / Amaranthaceae / Solanaceae) ───────
  'carrot':      { genus: 'Daucus',     species: 'carota',    plantType: 'annual' },
  'radish':      { genus: 'Raphanus',   species: 'sativus',   plantType: 'annual' },
  'beet':        { genus: 'Beta',       species: 'vulgaris',  plantType: 'annual' },
  'potato':      { genus: 'Solanum',    species: 'tuberosum', plantType: 'annual' },
  'parsnip':     { genus: 'Pastinaca',  species: 'sativa',    plantType: 'annual' },
  'celery':      { genus: 'Apium',      species: 'graveolens',plantType: 'annual' },
  'sweet-potato':{ genus: 'Ipomoea',    species: 'batatas',    plantType: 'vine' },

  // ── Alliums (Amaryllidaceae) ───────────────────────────────────────────────
  'onion':  { genus: 'Allium', species: 'cepa',         plantType: 'annual' },
  'garlic': { genus: 'Allium', species: 'sativum',       plantType: 'annual' },
  'leek':   { genus: 'Allium', species: 'ampeloprasum', plantType: 'annual' },
  'chives': { genus: 'Allium', species: 'schoenoprasum',plantType: 'perennial' },

  // ── Legumes (Fabaceae) ─────────────────────────────────────────────────────
  'bush-bean': { genus: 'Phaseolus', species: 'vulgaris', plantType: 'annual' },
  'pole-bean': { genus: 'Phaseolus', species: 'vulgaris', plantType: 'annual' },
  'peas':      { genus: 'Pisum',     species: 'sativum',  plantType: 'annual' },

  // ── Perennial vegetables (herbaceous) ──────────────────────────────────────
  'asparagus': { genus: 'Asparagus', species: 'officinalis', plantType: 'perennial' },
  'rhubarb':   { genus: 'Rheum',     species: 'rhabarbarum', plantType: 'perennial' },

  // ── Culinary herbs (perennial) ──────────────────────────────────────────────
  'mint':      { genus: 'Mentha',    species: 'spicata',     plantType: 'perennial' },
  'thyme':     { genus: 'Thymus',    species: 'vulgaris',    plantType: 'perennial' },
  'rosemary':  { genus: 'Salvia',    species: 'rosmarinus',  plantType: 'perennial' },
  'oregano':   { genus: 'Origanum',  species: 'vulgare',     plantType: 'perennial' },
  'sage':      { genus: 'Salvia',    species: 'officinalis', plantType: 'perennial' },
  'lavender':  { genus: 'Lavandula', species: 'angustifolia',plantType: 'perennial' },

  // ── Fruit trees (woody perennials) ─────────────────────────────────────────
  'apple-dwarf':  { genus: 'Malus',  species: 'domestica', plantType: 'tree' },
  'pear-dwarf':   { genus: 'Pyrus',   species: 'communis',  plantType: 'tree' },
  'peach':        { genus: 'Prunus',  species: 'persica',   plantType: 'tree' },
  'fig':          { genus: 'Ficus',   species: 'carica',    plantType: 'tree' },
  'sour-cherry':  { genus: 'Prunus',  species: 'cerasus',   plantType: 'tree' },

  // ── Berry shrubs / brambles (woody perennials) ─────────────────────────────
  'blueberry':    { genus: 'Vaccinium', species: 'corymbosum', plantType: 'shrub' },
  'raspberry':    { genus: 'Rubus',     species: 'idaeus',     plantType: 'shrub' },
  'blackberry':   { genus: 'Rubus',     species: 'fruticosus', plantType: 'shrub' },
  'elderberry':   { genus: 'Sambucus',  species: 'nigra',      plantType: 'shrub' },
  'currant':      { genus: 'Ribes',     species: 'rubrum',     plantType: 'shrub' },
  'gooseberry':   { genus: 'Ribes',     species: 'uva-crispa', plantType: 'shrub' },
  'honeyberry':   { genus: 'Lonicera',  species: 'caerulea',   plantType: 'shrub' },
  'strawberry':   { genus: 'Fragaria',  species: 'ananassa',   plantType: 'groundcover' },
  'grape-vine':   { genus: 'Vitis',     species: 'vinifera',   plantType: 'vine' },
};

/** Returns the binomial "Genus species" (italicised in the UI), or '' if unknown. */
export function binomialFor(slug: string): string {
  const t = PLANT_TAXONOMY[slug];
  return t ? `${t.genus} ${t.species}` : '';
}
