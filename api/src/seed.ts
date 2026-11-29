/**
 * Seeds the built-in plant library into plant_templates on first run.
 * Plants with user_id = null are global/built-in and visible to all users.
 * Run this once at server startup when the table is empty.
 */

import { db } from './db/index.js';
import { plantTemplates, guides } from './db/schema.js';
import { PLANT_TAXONOMY } from './plant-taxonomy.js';

interface PlantSeed {
  slug: string;
  name: string;
  emoji: string;
  category: string;
  cropFamily: string;
  sun: string;
  water: string;
  zones: number[];
  spacingIn: number;
  rowSpacingIn: number;
  spread: { seedling: number; midlife: number; mature: number };
  daysMin: number | null;
  daysMax: number | null;
  indoorWeeks: number | null;
  transplantOffset: number;
  desc: string;
  care?: string;
  isPerennial?: boolean;
  companions?: string[];
  antagonists?: string[];
}

interface GuideSeed {
  slug: string;
  title: string;
  summary: string;
  category: string;
  heroEmoji: string;
  tags: string[];
  relatedPlantSlugs?: string[];
  contentMarkdown: string;
  sourceName: string;
  sourceUrl: string;
  isFeatured?: boolean;
}

const PLANT_LIBRARY: PlantSeed[] = [
  {
    slug: 'tomato', name: 'Tomato', emoji: '🍅', category: 'vegetable', cropFamily: 'fruiting',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8,9,10,11],
    spacingIn: 24, rowSpacingIn: 36, spread: {seedling:4,midlife:12,mature:24},
    daysMin: 70, daysMax: 85, indoorWeeks: 8, transplantOffset: 0,
    desc: 'Warm-season fruiting crop. Stake or cage indeterminate varieties.',
    care: 'Start seeds indoors 6–8 weeks before last frost in sterile seed-starting mix at 70–80°F soil temp. Transplant after soil reaches 60°F and nights stay above 50°F. Bury stem deeply — tomatoes root along buried stem. Space 24 in. apart in rows 36 in. wide. Provide consistent moisture: 1–2 in. per week; uneven watering causes blossom-end rot and cracking. Mulch 3–4 in. with straw to retain moisture and suppress weeds. Fertilize at transplant with starter fertilizer, then switch to low-nitrogen formula once flowering begins — excess nitrogen promotes foliage over fruit. Sucker indeterminate varieties (remove shoots growing in leaf axils) to channel energy into fruit. Common pests: hornworm (hand-pick), aphids (insecticidal soap), whitefly. Common diseases: early blight and Septoria leaf spot — remove infected lower leaves; practice 3-year crop rotation. Harvest when fruit yields to gentle pressure and color is uniform. [Source: UMN Extension – Growing Tomatoes in Minnesota](https://extension.umn.edu/vegetables/growing-tomatoes)',
    companions: ['basil','parsley','carrot'], antagonists: ['fennel'],
  },
  {
    slug: 'cherry-tomato', name: 'Cherry Tomato', emoji: '🍒', category: 'vegetable', cropFamily: 'fruiting',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8,9,10,11],
    spacingIn: 18, rowSpacingIn: 30, spread: {seedling:3,midlife:10,mature:18},
    daysMin: 60, daysMax: 70, indoorWeeks: 8, transplantOffset: 0,
    desc: 'Prolific small-fruited tomato. Ideal in containers.',
    care: 'Start indoors 6–8 weeks before last frost. Transplant when soil is reliably above 60°F. In containers, use a 5-gallon or larger pot with drainage holes and a rich, well-draining mix. Water consistently — container plants dry out faster than in-ground; check daily in summer heat. Fertilize every 2 weeks with a balanced fertilizer once fruiting begins. Stake or cage plants early before they become top-heavy. Pinch terminal growing tip of indeterminate varieties at 5–6 ft to focus energy on ripening existing fruit as season winds down. Harvest daily — cherry tomatoes at peak ripeness have the sweetest flavor and harvesting frequently encourages continued production. Watch for fungal diseases in humid weather; improve air circulation by removing lower leaves. [Source: UMN Extension – Growing Tomatoes in Minnesota](https://extension.umn.edu/vegetables/growing-tomatoes)',
  },
  {
    slug: 'bell-pepper', name: 'Bell Pepper', emoji: '🫑', category: 'vegetable', cropFamily: 'fruiting',
    sun: 'full', water: 'moderate', zones: [5,6,7,8,9,10,11],
    spacingIn: 18, rowSpacingIn: 24, spread: {seedling:3,midlife:10,mature:16},
    daysMin: 70, daysMax: 90, indoorWeeks: 10, transplantOffset: 0,
    desc: 'Sweet peppers need long warm seasons. Start early indoors.',
    care: 'Start seeds 10–12 weeks before last frost at 80–85°F soil temperature — germination is slow and erratic below 70°F. Harden off transplants gradually over 7–10 days before setting out when both soil and nights are consistently above 60°F. Cold soil stunts peppers severely. Space 18 in. apart in well-drained, fertile soil. Incorporate 2–4 in. of compost at planting. Provide 1 in. of water per week; mulch heavily to keep soil evenly moist. Avoid high-nitrogen fertilizers after transplanting — side-dress with 10-10-10 at 4 weeks, then again at first fruit set. Peppers are self-fertile but benefit from gentle agitation of flowers to aid pollination. Watch for aphids and pepper weevil; use row covers early season for insect protection. Green bells can be harvested at full size; red/yellow/orange bells require additional 2–3 weeks on plant. [Source: UMN Extension – Growing Peppers](https://extension.umn.edu/vegetables/growing-peppers)',
  },
  {
    slug: 'hot-pepper', name: 'Hot Pepper', emoji: '🌶️', category: 'vegetable', cropFamily: 'fruiting',
    sun: 'full', water: 'moderate', zones: [5,6,7,8,9,10,11],
    spacingIn: 18, rowSpacingIn: 24, spread: {seedling:3,midlife:9,mature:15},
    daysMin: 70, daysMax: 100, indoorWeeks: 10, transplantOffset: 0,
    desc: 'Jalapeño, habanero, cayenne. Needs full heat season.',
    care: 'Same cultural requirements as bell peppers but hot peppers are often slightly more heat-tolerant. Start 10–12 weeks before last frost at 80–85°F. Many hot varieties (habanero, ghost pepper) require the longest season — prioritize early start dates. Plant in full sun and well-drained soil amended with compost. Water consistently at 1 in. per week; drought stress increases capsaicin content but reduces yield. Fertilize with balanced fertilizer at transplant and side-dress at fruit set. Wear gloves when handling fruit — capsaicin from skin contact can persist and cause eye irritation. Harvest jalapeños green or wait for red color (hotter, sweeter). Habaneros and other super-hots are ripe when fully colored. Use row covers in short-season climates to extend the season. [Source: UMN Extension – Growing Peppers](https://extension.umn.edu/vegetables/growing-peppers)',
  },
  {
    slug: 'eggplant', name: 'Eggplant', emoji: '🍆', category: 'vegetable', cropFamily: 'fruiting',
    sun: 'full', water: 'moderate', zones: [5,6,7,8,9,10,11],
    spacingIn: 18, rowSpacingIn: 30, spread: {seedling:3,midlife:10,mature:18},
    daysMin: 70, daysMax: 85, indoorWeeks: 10, transplantOffset: 0,
    desc: 'Heat-loving. Harvest when skin is glossy and firm.',
    care: 'Start indoors 10–12 weeks before last frost; requires 80–90°F soil for germination. Do not transplant until soil is 65°F+ and nights are above 55°F — cold-stressed eggplant rarely recovers fully. Incorporate generous compost and maintain consistent moisture. Black plastic mulch accelerates soil warming and is especially useful in northern zones. Fertilize at transplant with a high-phosphorus starter; side-dress with balanced fertilizer when first flowers appear. Colorado potato beetle is the primary pest — hand-pick egg masses (yellow-orange clusters on leaf undersides) and larvae. Flea beetles create tiny shot-holes in leaves — use row covers until plants are established. Harvest eggplant when skin is glossy; dull or spongy skin signals over-maturity and bitter flavor. Cut stem with pruners — do not pull fruit. [Source: UMN Extension – Eggplant](https://extension.umn.edu/vegetables/growing-eggplant)',
  },
  {
    slug: 'cucumber', name: 'Cucumber', emoji: '🥒', category: 'vegetable', cropFamily: 'cucurbit',
    sun: 'full', water: 'high', zones: [4,5,6,7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 48, spread: {seedling:6,midlife:18,mature:24},
    daysMin: 50, daysMax: 70, indoorWeeks: 3, transplantOffset: 1,
    desc: 'Train up trellis to save space. Direct sow after last frost.',
    care: 'Direct sow 1/2 in. deep after last frost when soil reaches 60°F, or start indoors 2–3 weeks ahead in peat pots to minimize root disturbance at transplant. Cucumbers are frost-sensitive — even a light frost kills plants. Trellising improves air circulation, reduces disease, and eases harvest. Provide 1–2 in. of water per week; inconsistent moisture causes bitter fruit. Mulch heavily to retain soil moisture. Side-dress with balanced fertilizer when vines begin to run. Key pests: cucumber beetle (bacterial wilt vector — use row covers until flowering, then remove for pollination), squash vine borer, aphids. Harvest frequently: slicing types at 6–8 in., pickling types at 2–4 in. Over-mature cucumbers turn yellow and reduce overall plant yield. Check vines daily at peak production. [Source: UMN Extension – Growing Cucumbers](https://extension.umn.edu/vegetables/growing-cucumbers)',
    companions: ['radish','bean'],
  },
  {
    slug: 'zucchini', name: 'Zucchini', emoji: '🥬', category: 'vegetable', cropFamily: 'cucurbit',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10,11],
    spacingIn: 24, rowSpacingIn: 48, spread: {seedling:6,midlife:24,mature:36},
    daysMin: 50, daysMax: 65, indoorWeeks: 3, transplantOffset: 1,
    desc: 'Very productive. Harvest young for best flavor.',
    care: 'Direct sow 1 in. deep after last frost when soil is 60°F+, or start indoors 2–3 weeks ahead. Allow 24–36 in. between plants — zucchini is large and needs air circulation to prevent powdery mildew. Water at 1–2 in. per week at the root zone; avoid wetting foliage. Apply balanced fertilizer when plants begin to vine. Powdery mildew is the most common problem — choose resistant varieties and provide spacing. Squash vine borer larvae tunnel into stems in mid-summer; inject Bt into stem or use row covers until bloom. Poor fruit set is often due to insufficient pollination — hand-pollinate by transferring pollen from male flowers (straight stem) to female flowers (swollen base) with a brush. Harvest zucchini at 6–8 in. for best texture; larger fruit becomes seedy and fibrous. Check plants every other day at peak season. [Source: UMN Extension – Growing Summer Squash](https://extension.umn.edu/vegetables/growing-summer-squash-and-pumpkins)',
  },
  {
    slug: 'winter-squash', name: 'Winter Squash', emoji: '🎃', category: 'vegetable', cropFamily: 'cucurbit',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10],
    spacingIn: 36, rowSpacingIn: 60, spread: {seedling:6,midlife:24,mature:48},
    daysMin: 80, daysMax: 110, indoorWeeks: 3, transplantOffset: 1,
    desc: 'Butternut, acorn, spaghetti. Vines spread widely.',
    care: 'Direct sow 2–3 seeds per hill after last frost, 1 in. deep, thinning to the strongest plant. Start indoors 2–3 weeks ahead in northern zones. Bush varieties like Acorn require less space than vining Butternut. Space hills 6 ft apart for vining types. Needs deep, well-drained soil high in organic matter. Water 1–2 in. per week; reduce watering as fruit matures to concentrate sugars and prevent rot. Fertilize at planting and again when vines begin to run; avoid high nitrogen after fruit set. Prevent squash vine borer with row covers until flowering; remove for pollination. Harvest when rind is hard enough to resist thumbnail scratch and stem begins to cork and dry. Cure at 80–85°F for 10–14 days before storage to harden skin. Store at 50–55°F for months. [Source: UMN Extension – Growing Winter Squash](https://extension.umn.edu/vegetables/growing-winter-squash)',
  },
  {
    slug: 'watermelon', name: 'Watermelon', emoji: '🍉', category: 'vegetable', cropFamily: 'cucurbit',
    sun: 'full', water: 'high', zones: [4,5,6,7,8,9,10,11],
    spacingIn: 36, rowSpacingIn: 72, spread: {seedling:6,midlife:24,mature:60},
    daysMin: 80, daysMax: 100, indoorWeeks: 3, transplantOffset: 2,
    desc: 'Needs heat and space. Compact varieties for small gardens.',
    care: 'Start indoors 3–4 weeks before transplant date in peat pots. Transplant 2 weeks after last frost when soil reaches 70°F; use black plastic mulch to warm soil in short-season areas. Space 3–4 ft apart in rows 6–8 ft wide. Vines spread 8–10 ft. Provide 1–2 in. of water per week until harvest approaches, then reduce to concentrate sugars and prevent splitting. Side-dress with 10-10-10 at vine runout then switch to low-nitrogen formula. Ripe indicators: the tendril nearest the fruit dries and browns, the ground spot yellows, and the fruit produces a hollow thump when thumped. For northern gardens, choose short-season varieties (70–85 days) like Crimson Sweet or Sugar Baby. Watch for cucumber beetle and aphids. [Source: UMN Extension – Growing Melons](https://extension.umn.edu/vegetables/growing-melons)',
  },
  {
    slug: 'broccoli', name: 'Broccoli', emoji: '🥦', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10],
    spacingIn: 18, rowSpacingIn: 24, spread: {seedling:4,midlife:12,mature:18},
    daysMin: 80, daysMax: 100, indoorWeeks: 6, transplantOffset: -3,
    desc: 'Cool-season. Spring and fall plantings preferred.',
    care: 'Start spring transplants indoors 6–8 weeks before last frost; set out 3 weeks before last frost — broccoli tolerates light frost and grows best in 60–65°F air temperatures. For fall harvest, direct sow or transplant 10–12 weeks before first fall frost. Incorporate 2–4 in. of compost; brassicas are heavy feeders. Side-dress with nitrogen fertilizer (blood meal or ammonium nitrate) 3 weeks after transplanting. Water 1–1.5 in. per week; drought causes premature bolting. Mulch to keep soil cool. Key pests: imported cabbageworm, cabbage looper, aphids, and harlequin bug. Apply Bacillus thuringiensis (Bt) at first sign of caterpillar feeding. Use row covers to exclude adult butterflies. Harvest central head when buds are tight and dark green, before any yellowing. Side shoots continue producing after main head is cut. [Source: UMN Extension – Growing Broccoli](https://extension.umn.edu/vegetables/growing-broccoli-cauliflower-kohlrabi-and-other-cole-crops)',
    companions: ['dill'],
  },
  {
    slug: 'cauliflower', name: 'Cauliflower', emoji: '🌿', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'high', zones: [3,4,5,6,7,8,9],
    spacingIn: 18, rowSpacingIn: 24, spread: {seedling:4,midlife:12,mature:18},
    daysMin: 80, daysMax: 100, indoorWeeks: 6, transplantOffset: -3,
    desc: 'Blanch heads by tying leaves over curds.',
    care: 'Cauliflower is the most temperature-sensitive brassica — temperatures above 75°F or below 45°F cause poor curd development ("buttoning"). Start transplants 6–8 weeks before last frost; set out 2–4 weeks before last frost. Fall crops generally outperform spring in northern zones. Amend soil heavily with compost and maintain consistent moisture — irregular watering causes curd defects. When the curd reaches 2–3 in. diameter, blanch by tying outer leaves over the head with a rubber band to protect from sun and keep it white. Check every 2–3 days — heads can go from perfect to over-mature quickly in warm weather. Harvest when curd is 6–8 in. and compact, before it begins to loosen (ricey texture). Boron deficiency causes hollow stem — amend with borax (1 Tbsp per 100 sq ft) if needed. [Source: UMN Extension – Growing Cole Crops](https://extension.umn.edu/vegetables/growing-broccoli-cauliflower-kohlrabi-and-other-cole-crops)',
  },
  {
    slug: 'cabbage', name: 'Cabbage', emoji: '🥬', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10],
    spacingIn: 12, rowSpacingIn: 24, spread: {seedling:4,midlife:10,mature:14},
    daysMin: 70, daysMax: 120, indoorWeeks: 6, transplantOffset: -3,
    desc: 'Cool-season; tolerates light frost.',
    care: 'Start transplants 6–8 weeks before last frost; direct sow for fall crop 10–14 weeks before first fall frost. Cabbage tolerates frost down to about 20°F. Space 12–18 in. apart (tighter spacing produces smaller heads). Incorporate 3–4 in. of compost; fertilize with nitrogen at transplant and 3 weeks later. Consistent moisture is critical — fluctuations cause heads to split; once heads firm up, reduce watering. Use row covers to exclude cabbage butterfly. Bt (Bacillus thuringiensis) for caterpillar pests. Clubroot (soil-borne fungal disease) is the most serious long-term problem — maintain soil pH above 6.8 and rotate crops on a 4-year minimum cycle. Harvest when heads are firm and dense; cut with sharp knife leaving outer leaves on stump to encourage small secondary heads. [Source: UMN Extension – Growing Cabbage](https://extension.umn.edu/vegetables/growing-cabbage)',
  },
  {
    slug: 'kale', name: 'Kale', emoji: '🌱', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 18, spread: {seedling:3,midlife:8,mature:14},
    daysMin: 50, daysMax: 70, indoorWeeks: 5, transplantOffset: -4,
    desc: 'Extremely cold-hardy. Flavor improves after frost.',
    care: 'Direct sow 4–6 weeks before last spring frost or start transplants 5 weeks ahead. For fall/winter harvest, direct sow 8–10 weeks before first fall frost. Kale survives temperatures into the teens (°F) and sweetens after frost as starches convert to sugars. Amend with 2–3 in. compost; kale is a moderate feeder — side-dress with nitrogen fertilizer 4 weeks after transplant. Water 1–1.5 in. per week; drought causes tough, bitter leaves. Harvest outer leaves progressively, leaving the growing center intact for continued production. Aphids (especially cabbage aphid) and imported cabbageworm are the primary pests — check undersides of leaves. Apply insecticidal soap for aphids; Bt for caterpillars. Practice 3-year crop rotation with other brassicas. Lacinato (Dinosaur), Curly, and Red Russian are excellent home garden varieties for Minnesota. [Source: UMN Extension – Growing Kale](https://extension.umn.edu/vegetables/growing-kale)',
  },
  {
    slug: 'lettuce', name: 'Lettuce', emoji: '🥗', category: 'vegetable', cropFamily: 'leafy',
    sun: 'partial', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10,11],
    spacingIn: 8, rowSpacingIn: 12, spread: {seedling:2,midlife:6,mature:10},
    daysMin: 45, daysMax: 75, indoorWeeks: 4, transplantOffset: -4,
    desc: 'Bolt-prone in heat. Sow successionally every 2 weeks.',
    care: 'Direct sow on soil surface — lettuce seed needs light to germinate; press seed firmly into moist soil but do not cover deeply (1/8 in. maximum). Begin sowing 4–6 weeks before last frost; soil temps of 40–65°F are ideal for germination. Succession sow every 2 weeks for continuous harvest. Provide light shade cloth in summer to delay bolting. Water consistently with 1 in. per week; drought and heat trigger premature bolting and bitter flavor. Soil pH 6.0–7.0. Apply liquid balanced fertilizer every 3 weeks — lettuce is a light feeder. Harvest outer leaves of loose-leaf types beginning at 3–4 in. height, or cut heads when firm. Tip burn (brown leaf edges) is a calcium/moisture issue — maintain even moisture and improve air circulation. Aphids and slugs are common; use diatomaceous earth around plants for slugs. [Source: UMN Extension – Growing Lettuce and Leafy Greens](https://extension.umn.edu/vegetables/growing-lettuce-and-other-leafy-greens)',
  },
  {
    slug: 'spinach', name: 'Spinach', emoji: '🌿', category: 'vegetable', cropFamily: 'leafy',
    sun: 'partial', water: 'moderate', zones: [2,3,4,5,6,7,8,9],
    spacingIn: 6, rowSpacingIn: 12, spread: {seedling:2,midlife:4,mature:8},
    daysMin: 40, daysMax: 55, indoorWeeks: null, transplantOffset: -4,
    desc: 'Best in cool weather. Direct sow early spring or fall.',
    care: 'Direct sow 4–6 weeks before last frost; spinach germinates in soil temps as low as 35°F. Sow 1/2 in. deep, thin to 4–6 in. apart. Spinach bolts rapidly once days exceed 14 hours and temperatures exceed 75°F — plan for a spring or fall crop. In Minnesota, fall plantings (August–September) often outperform spring. Choose slow-bolt varieties for extended harvest. Water consistently at 1 in. per week; prefers evenly moist soil. Side-dress lightly with nitrogen when plants are 3 in. tall for lush, dark leaves. Watch for downy mildew (purple-gray fuzz on leaves) — use resistant varieties and avoid overhead watering in the evening. Spinach leafminer is common; remove affected leaves and destroy to prevent population buildup. Harvest outer leaves when 3–5 in. long, or cut entire plant 1 in. above soil for regrowth. [Source: UMN Extension – Growing Spinach](https://extension.umn.edu/vegetables/growing-spinach)',
  },
  {
    slug: 'swiss-chard', name: 'Swiss Chard', emoji: '🌈', category: 'vegetable', cropFamily: 'leafy',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 18, spread: {seedling:3,midlife:8,mature:14},
    daysMin: 50, daysMax: 60, indoorWeeks: null, transplantOffset: -2,
    desc: 'Colorful stems. Heat and cold tolerant.',
    care: 'Direct sow 1/2 in. deep 2–4 weeks before last frost; chard tolerates light frost. Each "seed" is actually a seed cluster — thin to 12 in. after germination. Can also start transplants indoors 4 weeks ahead. Chard grows well in both spring and fall, tolerating temps from 25–90°F. Amend soil with compost; fertilize with nitrogen side-dressing every 4–6 weeks for continuous leaf production. Water 1–1.5 in. per week; mulch to retain moisture. Harvest outer stalks when 8–12 in. long, leaving at least 4–6 inner leaves intact for regrowth. The plant produces continuously all season. Leaf miners are the main pest — destroy infested leaves and cover with row cover. Cercospora leaf spot (tan spots with red borders) is common in wet summers — improve air circulation and avoid overhead watering. [Source: UMN Extension – Leafy Greens](https://extension.umn.edu/vegetables/growing-lettuce-and-other-leafy-greens)',
  },
  {
    slug: 'arugula', name: 'Arugula', emoji: '🌿', category: 'vegetable', cropFamily: 'leafy',
    sun: 'partial', water: 'moderate', zones: [3,4,5,6,7,8,9,10,11],
    spacingIn: 6, rowSpacingIn: 10, spread: {seedling:2,midlife:4,mature:6},
    daysMin: 30, daysMax: 45, indoorWeeks: null, transplantOffset: -4,
    desc: 'Fast-maturing peppery green. Direct sow.',
    care: 'Direct sow thickly on soil surface — arugula seed needs light to germinate. Begin sowing 4–6 weeks before last frost; soil temps of 40–55°F produce best germination. Thin to 4–6 in. for full leaves, or leave dense for baby-leaf cuts. Succession sow every 2–3 weeks for continuous harvest. Bolts quickly in heat above 75°F — provide afternoon shade in summer or focus on spring/fall crops. Water consistently at 1 in. per week; drought speeds bolting and increases bitterness. Harvest outer leaves at 2–4 in. height; baby leaves can be cut from a dense planting. Flea beetles create small shotgun-hole damage on leaves — use row covers from seeding. Flavor intensifies in fall after cool temperatures; fall crops grown in cold frames extend season into November in Minnesota. [Source: UMN Extension – Leafy Greens](https://extension.umn.edu/vegetables/growing-lettuce-and-other-leafy-greens)',
  },
  {
    slug: 'carrot', name: 'Carrot', emoji: '🥕', category: 'vegetable', cropFamily: 'root',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10],
    spacingIn: 3, rowSpacingIn: 12, spread: {seedling:1,midlife:2,mature:3},
    daysMin: 70, daysMax: 90, indoorWeeks: null, transplantOffset: -3,
    desc: 'Needs deep loose soil. Thin seedlings diligently.',
    care: 'Direct sow 1/4 in. deep, 2–3 weeks before last frost when soil is 45°F+. Seeds are tiny and slow to germinate (14–21 days) — sow a few radish seeds in the row as row markers. Mix seed with sand for more even distribution. Keep soil consistently moist until germination — a dried crust prevents emergence. Thin rigorously to 2–3 in. apart when 2 in. tall — crowded carrots fork and stay small. Needs deep, loose, rock-free soil: raised beds or sandy loam are ideal. Heavy clay causes forking; add coarse sand and compost to improve structure. Avoid fresh manure (causes hairy roots and forking). Fertilize lightly with low-nitrogen fertilizer — too much nitrogen produces large tops and small roots. Water 1 in. per week; consistent moisture prevents cracking. Carrot rust fly and carrot weevil are primary pests — use row covers. Harvest when shoulders are 3/4 in. diameter; sweetness improves after light frost. Can be mulched and left in ground through mild winters. [Source: UMN Extension – Growing Carrots](https://extension.umn.edu/vegetables/growing-carrots)',
    companions: ['tomato','lettuce'],
  },
  {
    slug: 'radish', name: 'Radish', emoji: '🌰', category: 'vegetable', cropFamily: 'root',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10,11],
    spacingIn: 2, rowSpacingIn: 6, spread: {seedling:1,midlife:1,mature:2},
    daysMin: 22, daysMax: 35, indoorWeeks: null, transplantOffset: -4,
    desc: 'Fastest garden crop. Excellent interplanting companion.',
    care: 'Direct sow 1/2 in. deep as soon as soil can be worked in spring — 4–6 weeks before last frost. Germinate in 3–7 days. Thin to 2 in. apart when seedlings appear; crowding produces no roots. Succession sow every 7–10 days for continuous harvest. Spring radishes must be harvested promptly (within days of reaching size) or they become pithy and hot. For fall radishes and large Daikon types, sow in late summer 4–6 weeks before frost — they are more tolerant of heat delay. Provide 1 in. of water per week for crisp roots. Flea beetle damage is common but rarely affects root quality. Radishes planted with carrot seed germinate fast and mark the row, then are pulled before they compete with carrots. Also serves as a trap crop for cucumber beetle. [Source: UMN Extension – Growing Radishes and Turnips](https://extension.umn.edu/vegetables/growing-radishes)',
  },
  {
    slug: 'beet', name: 'Beet', emoji: '🟣', category: 'vegetable', cropFamily: 'root',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10],
    spacingIn: 4, rowSpacingIn: 12, spread: {seedling:1,midlife:3,mature:5},
    daysMin: 55, daysMax: 70, indoorWeeks: null, transplantOffset: -3,
    desc: 'Both roots and greens edible. Thin when 2 in tall.',
    care: 'Direct sow 1/2 in. deep, 2–4 weeks before last frost when soil is 45°F+. Each beet "seed" is a cluster of 2–3 seeds — thin to 4 in. apart after germination to prevent crowding; removed seedlings are edible baby beet greens. Beets grow best in 60–65°F soil; they germinate poorly above 85°F. Amend with compost and balanced fertilizer; avoid excessive nitrogen (promotes tops over roots). Maintain pH 6.0–7.0; add lime if needed since beets are sensitive to acidic soils. Boron deficiency causes internal black spotting — apply borax (1 tsp per gallon of water) as foliar spray if soil test indicates deficiency. Water consistently at 1 in. per week; drought causes woody, bitter roots. Harvest when roots are 1.5–3 in. diameter; larger beets become pithy. Baby beet greens can be harvested anytime. For storage, twist off tops (do not cut — cutting causes bleeding), cure briefly, and store in cool humid conditions. [Source: UMN Extension – Growing Beets](https://extension.umn.edu/vegetables/growing-beets)',
  },
  {
    slug: 'potato', name: 'Potato', emoji: '🥔', category: 'vegetable', cropFamily: 'root',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10],
    spacingIn: 12, rowSpacingIn: 30, spread: {seedling:4,midlife:10,mature:18},
    daysMin: 70, daysMax: 120, indoorWeeks: null, transplantOffset: 0,
    desc: 'Plant seed potatoes 2–4 weeks before last frost. Hill as plants grow.',
    care: 'Plant certified disease-free seed potatoes 2–4 weeks before last frost when soil is 45°F+. Cut seed pieces to 1.5–2 oz each with at least 2 eyes; let cut surfaces dry (cure) 2 days before planting. Plant 4 in. deep, 12 in. apart. As plants grow to 6–8 in., hill soil up around stems to prevent tuber greening (green potatoes contain solanine, a toxin). Hill again when 12 in. tall. Potatoes need 1–2 in. water per week, especially during tuber formation (after flowering). Side-dress with balanced fertilizer when plants are 6 in. tall; excessive nitrogen produces large vines and small tubers. Colorado potato beetle is the primary pest — hand-pick egg masses and larvae; use Bt tenebrionis formulation. Late blight (Phytophthora infestans) is the most serious disease — use certified seed, rotate crops 3+ years, and choose resistant varieties. Harvest after foliage dies back; cure at 50–65°F in a dark place for 2 weeks before long-term storage. [Source: UMN Extension – Growing Potatoes](https://extension.umn.edu/vegetables/growing-potatoes)',
  },
  {
    slug: 'sweet-potato', name: 'Sweet Potato', emoji: '🍠', category: 'vegetable', cropFamily: 'root',
    sun: 'full', water: 'moderate', zones: [7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 36, spread: {seedling:4,midlife:12,mature:24},
    daysMin: 90, daysMax: 120, indoorWeeks: null, transplantOffset: 2,
    desc: 'Tropical crop needing long warm season.',
    care: 'Plant slips (rooted cuttings, not seed potatoes) 2 weeks after last frost when soil is consistently 65°F+. In northern zones, use black plastic mulch to warm soil. Space slips 12–18 in. apart in rows 3–4 ft wide. Sweet potatoes are drought-tolerant once established but need regular water for first 3–4 weeks after planting. Reduce watering as harvest approaches to prevent cracking. Fertilize at planting with a balanced fertilizer; avoid excessive nitrogen after vines begin to run. Do not disturb vines once running — lifting them disrupts adventitious root formation. Harvest before first frost when leaves begin to yellow, or when roots reach 2–3 in. diameter. Cut vines back before digging. Cure at 85–90°F and 80–90% humidity for 4–7 days to convert starches to sugars and harden skin for storage. Store at 55–60°F. [Source: UMN Extension – Sweet Potatoes](https://extension.umn.edu/vegetables/growing-sweet-potatoes)',
  },
  {
    slug: 'onion', name: 'Onion', emoji: '🧅', category: 'vegetable', cropFamily: 'allium',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9],
    spacingIn: 4, rowSpacingIn: 12, spread: {seedling:1,midlife:3,mature:4},
    daysMin: 100, daysMax: 175, indoorWeeks: 10, transplantOffset: -4,
    desc: 'Plant sets or transplants early. Match day-length type to zone.',
    care: 'In Minnesota and northern states, choose long-day or intermediate varieties (require 14–16 hours daylight to bulb). Start seeds indoors 10–12 weeks before transplanting; trim tops to 3 in. to encourage sturdy stems. Transplant or set onion sets 4–6 weeks before last frost; onions tolerate hard frost. Plant 1 in. deep, 4 in. apart. Fertilize every 2–3 weeks with nitrogen fertilizer through mid-summer; stop fertilizing when bulbing begins (tops start to soften and fall over). Onions are shallow-rooted — cultivate carefully and mulch to conserve moisture and suppress weeds. Water 1 in. per week; reduce watering when bulbs begin to mature. Thrips are the primary pest — use insecticidal soap. Onion maggot damages bulbs — use row covers. Pink root and white rot are soilborne diseases requiring 7+ year crop rotation. Harvest when 50% of tops have fallen over; bend remaining tops to encourage uniform maturity. Cure in a warm, dry place with good air circulation for 2–4 weeks. [Source: UMN Extension – Growing Onions](https://extension.umn.edu/vegetables/growing-onions)',
  },
  {
    slug: 'garlic', name: 'Garlic', emoji: '🧄', category: 'vegetable', cropFamily: 'allium',
    sun: 'full', water: 'low', zones: [3,4,5,6,7,8,9],
    spacingIn: 6, rowSpacingIn: 12, spread: {seedling:1,midlife:3,mature:6},
    daysMin: 200, daysMax: 260, indoorWeeks: null, transplantOffset: -28,
    desc: 'Plant cloves in fall. Hardneck for cold zones, softneck for mild.',
    care: 'Plant individual cloves in fall, 4–6 weeks before ground freezes (typically October in Minnesota). Choose certified disease-free seed garlic. Hardneck varieties (Rocambole, Porcelain, Purple Stripe) are recommended for zones 3–6; they produce larger cloves with complex flavor but shorter storage life. Softneck varieties (Artichoke, Silverskin) store longer and are best for zones 7+. Plant 2 in. deep, 6 in. apart, pointed end up. Mulch with 4–6 in. of straw after ground freezes to moderate temperature fluctuations. Remove mulch in spring as shoots emerge. Fertilize with nitrogen in spring when shoots are 6 in. tall; side-dress again in early May. Remove scapes (curled flower stalks) from hardneck varieties in June to redirect energy to bulb development — scapes are edible. Water 1 in. per week through June; stop watering in early July as leaves yellow. Harvest when lower 1/3 of leaves are yellow (typically late July in Minnesota). Cure for 3–6 weeks in a warm, shaded, well-ventilated area. [Source: UMN Extension – Garlic Production](https://extension.umn.edu/vegetables/growing-garlic)',
  },
  {
    slug: 'leek', name: 'Leek', emoji: '🌿', category: 'vegetable', cropFamily: 'allium',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9],
    spacingIn: 6, rowSpacingIn: 12, spread: {seedling:1,midlife:3,mature:6},
    daysMin: 120, daysMax: 150, indoorWeeks: 10, transplantOffset: -4,
    desc: 'Mound soil around stalks to blanch. Very cold hardy.',
    care: 'Start leeks indoors 10–12 weeks before last frost — they are slow to develop. Trim tops to 2–3 in. while growing indoors to encourage sturdy stems. Transplant into 4–6 in. deep furrows, setting transplants 6 in. deep to maximize the length of the edible white shaft. As plants grow, gradually fill in the furrow and mound soil around stems to blanch (whiten) the shank. Alternatively, plant in raised beds and hill soil progressively. Water 1–1.5 in. per week; leeks are moderate feeders — side-dress with nitrogen fertilizer monthly through midsummer. Leeks are frost-tolerant to about 0°F and can be mulched in fall for winter harvest. For late-season harvest, protect with straw mulch after first hard frost. Leek rust (orange pustules on leaves) is common in humid summers — improve air circulation. Onion thrips can distort leaves; use insecticidal soap. Harvest when shaft is 1 in. or more in diameter by cutting at ground level or digging entire plant. [Source: UMN Extension – Growing Onions and Alliums](https://extension.umn.edu/vegetables/growing-onions)',
  },
  {
    slug: 'bush-bean', name: 'Bush Bean', emoji: '🫘', category: 'vegetable', cropFamily: 'legume',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10],
    spacingIn: 6, rowSpacingIn: 18, spread: {seedling:2,midlife:5,mature:8},
    daysMin: 50, daysMax: 60, indoorWeeks: null, transplantOffset: 1,
    desc: 'No staking needed. Direct sow after last frost.',
    care: 'Direct sow 1 in. deep after last frost when soil is at least 60°F — cold, wet soil causes seed rot. Do not soak seeds before planting. Space 4–6 in. apart; thin to 6 in. Succession sow every 2–3 weeks for continuous harvest. Beans fix their own nitrogen via root bacteria — inoculate seed with rhizobium inoculant at planting (especially in new beds) and avoid heavy nitrogen fertilization, which suppresses nodule formation. Apply phosphorus fertilizer at planting and a light side-dressing at bloom. Water 1–1.5 in. per week; avoid overhead watering in the evening (promotes fungal disease). Mexican bean beetle and bean leaf beetle are common pests — hand-pick or use pyrethrin. Bean mosaic virus causes mottled leaves — use disease-resistant varieties and control aphids (virus vectors). Harvest when pods snap cleanly and beans inside are visible but small — overripe pods are fibrous. Check every 2 days at peak. [Source: UMN Extension – Growing Beans](https://extension.umn.edu/vegetables/growing-beans)',
  },
  {
    slug: 'pole-bean', name: 'Pole Bean', emoji: '🫘', category: 'vegetable', cropFamily: 'legume',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10],
    spacingIn: 6, rowSpacingIn: 24, spread: {seedling:2,midlife:6,mature:10},
    daysMin: 60, daysMax: 70, indoorWeeks: null, transplantOffset: 1,
    desc: 'Grows 5–8 ft. Needs trellis. More productive over longer season.',
    care: 'Direct sow 1 in. deep after last frost when soil reaches 60°F. Install trellis, teepee poles, or bean fence before or at planting — do not disturb seedlings to install supports later. Sow 4 seeds per pole or 4–6 in. apart along trellis. Pole beans flower and produce over a longer period than bush beans, making them ideal for small-space, high-yield gardens. Inoculate seed with rhizobium for best nitrogen fixation. Water 1–1.5 in. per week, especially during flowering and pod fill. Side-dress with phosphorus at bloom; avoid high nitrogen. Mexican bean beetle and aphids are common; use row covers in early season, remove before bloom for pollinator access. Harvest pods when beans inside are pea-sized — mature pods become fibrous and slow production. Continuous picking extends yield for the entire season. [Source: UMN Extension – Growing Beans](https://extension.umn.edu/vegetables/growing-beans)',
  },
  {
    slug: 'peas', name: 'Peas', emoji: '🫛', category: 'vegetable', cropFamily: 'legume',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10,11],
    spacingIn: 3, rowSpacingIn: 18, spread: {seedling:1,midlife:4,mature:6},
    daysMin: 60, daysMax: 75, indoorWeeks: null, transplantOffset: -4,
    desc: 'Direct sow in early spring. Climbing types need trellis.',
    care: 'Direct sow 1–1.5 in. deep as soon as soil can be worked in spring — 4–6 weeks before last frost. Peas germinate in soil as cold as 40°F and tolerate hard frost. Do not start indoors — peas resent transplanting. Install trellis netting or pea fence before or at planting for climbing types (most varieties). Inoculate seed with pea/lentil rhizobium inoculant. Side-dress lightly with phosphorus fertilizer; no nitrogen needed if properly inoculated. Water 1 in. per week; consistent moisture during flowering is critical for pod set. Powdery mildew is common in late spring as temperatures rise — choose resistant varieties for late harvests. Pea aphid and pea weevil are common pests; insecticidal soap for aphids. Harvest snap peas when pods are plump and round; shell peas when pods are bright green and filled but before they lighten; snow peas when pods are flat and just showing seed bumps. Peas decline as summer heat arrives — pull plants after harvest and plant a warm-season crop. [Source: UMN Extension – Growing Peas](https://extension.umn.edu/vegetables/growing-peas)',
  },
  {
    slug: 'corn', name: 'Sweet Corn', emoji: '🌽', category: 'vegetable', cropFamily: 'fruiting',
    sun: 'full', water: 'high', zones: [3,4,5,6,7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 30, spread: {seedling:4,midlife:10,mature:16},
    daysMin: 70, daysMax: 90, indoorWeeks: null, transplantOffset: 1,
    desc: 'Plant in blocks of 4+ rows for pollination.',
    care: 'Direct sow 1 in. deep after last frost when soil reaches 60°F. Plant in blocks of at least 4 rows (not long single rows) for adequate wind pollination — poor pollination produces ears with missing kernels. Space 12 in. apart in rows 30 in. wide. Sweet corn is a heavy feeder — incorporate 3–4 in. of compost at planting; side-dress with high-nitrogen fertilizer when plants are 12 in. tall and again at knee height. Water 1–1.5 in. per week; critical during silking and ear fill — drought at silking causes kernel abortion. Corn earworm is the most serious pest; apply mineral oil with Bt to silks when they first appear. European corn borer enters stalks — scout and apply Bt at egg hatch. Raccoon damage is common as ears ripen; use electric fence. Harvest when silk is brown and dry, husk is still green and tight, and kernels exude milky juice when punctured. Super-sweet varieties must be isolated 300+ ft from field corn or they lose sweetness. [Source: UMN Extension – Growing Sweet Corn](https://extension.umn.edu/vegetables/growing-sweet-corn)',
  },
  {
    slug: 'okra', name: 'Okra', emoji: '🌿', category: 'vegetable', cropFamily: 'fruiting',
    sun: 'full', water: 'low', zones: [6,7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 24, spread: {seedling:4,midlife:10,mature:18},
    daysMin: 50, daysMax: 65, indoorWeeks: 4, transplantOffset: 2,
    desc: 'Heat-lover. Harvest pods every 2 days before they toughen.',
    care: 'Start indoors 3–4 weeks before last frost in peat pots (taproot resents disturbance) or direct sow when soil is 65°F+. Soak seeds overnight before planting to speed germination. Transplant or thin to 12–18 in. apart. Okra thrives in full sun and heat; cool temperatures stunt growth. Drought-tolerant once established but yields better with 1 in. water per week during pod production. Fertilize at planting with balanced fertilizer; side-dress with nitrogen when plants reach 12 in. to support vigorous growth. The most critical harvest tip: check plants every 1–2 days and harvest pods at 2–3 in. long. Pods longer than 4 in. become woody and fibrous and slow further production. Wear gloves and long sleeves — stems and leaves have bristly hairs that irritate skin. Aphids congregate on new growth; use insecticidal soap. Stink bugs can damage pods. In cold-zone gardens (6–7), use row covers in early season to gain extra warmth. [Source: University of Georgia Extension – Okra](https://extension.uga.edu/publications/detail.html?number=C944)',
  },
  {
    slug: 'basil', name: 'Basil', emoji: '🌿', category: 'herb', cropFamily: 'leafy',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 16, spread: {seedling:3,midlife:8,mature:12},
    daysMin: 60, daysMax: 80, indoorWeeks: 6, transplantOffset: 1,
    desc: 'Pinch flower buds to prolong leaves. Companion to tomatoes.',
    care: 'Start indoors 6 weeks before last frost at 70–75°F; basil is extremely frost-sensitive. Do not transplant until nights are above 50°F and soil is warm. Cold temperatures below 50°F cause chilling injury — leaves turn black. Plant in well-drained, fertile soil in full sun. Water consistently at 1 in. per week, but allow soil to dry slightly between waterings — waterlogging causes root rot. Pinch out flower buds (bolting) as soon as they appear to keep plants producing leaves; once basil flowers, flavor declines and leaf production stops. Harvest frequently by pinching stems above a pair of leaves — this encourages bushy growth. Avoid stripping leaves from a single stem. Fertilize lightly with balanced fertilizer every 3–4 weeks. Aphids and Japanese beetle can damage leaves; downy mildew (a serious, rapidly spreading disease) causes yellow and brown blotching — choose resistant varieties like Eleonora or Prospera. Companion planting near tomatoes is said to repel aphids and whitefly. [Source: UMN Extension – Growing Basil](https://extension.umn.edu/vegetables/growing-basil)',
    companions: ['tomato'],
  },
  {
    slug: 'parsley', name: 'Parsley', emoji: '🌿', category: 'herb', cropFamily: 'leafy',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8,9],
    spacingIn: 8, rowSpacingIn: 12, spread: {seedling:2,midlife:6,mature:10},
    daysMin: 70, daysMax: 90, indoorWeeks: 10, transplantOffset: -2,
    desc: 'Biennial. Soak seeds overnight to speed germination.',
    care: 'Parsley has notoriously slow, erratic germination (3–4 weeks) due to germination inhibitors in the seed coat. Soak seeds in warm water for 24 hours before sowing to speed germination. Start indoors 10–12 weeks before last frost, or direct sow outdoors 4–6 weeks before last frost. Prefers deep, rich, well-drained soil with consistent moisture. Space 8–10 in. apart; thin seedlings rather than transplanting when direct sowing. Parsley is a biennial — it grows leaves in year one, then flowers and sets seed in year two. In Minnesota, parsley often overwinters with protection (cold frame or heavy mulch). Water 1–1.5 in. per week; drought causes premature bolting. Fertilize monthly with balanced fertilizer for lush foliage. Harvest outer stems from the base; never take more than 1/3 of the plant at once. Black swallowtail butterfly larvae feed on parsley — allow some damage to support pollinators or relocate caterpillars to a sacrificial plant. [Source: UMN Extension – Growing Herbs](https://extension.umn.edu/herbs/growing-herbs-home)',
  },
  {
    slug: 'cilantro', name: 'Cilantro', emoji: '🌿', category: 'herb', cropFamily: 'leafy',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10,11],
    spacingIn: 6, rowSpacingIn: 12, spread: {seedling:2,midlife:4,mature:8},
    daysMin: 45, daysMax: 70, indoorWeeks: null, transplantOffset: -2,
    desc: 'Bolts in heat. Succession sow every 2–3 weeks.',
    care: 'Direct sow 1/4 in. deep 2–4 weeks before last frost or in late summer for fall harvest. Cilantro bolts rapidly in heat above 75°F and long days — it is best as a cool-season crop. Do not start indoors — cilantro has a taproot and resents transplanting. Crush seeds slightly before sowing (each "seed" is actually two seeds joined) to improve germination. Succession sow every 2–3 weeks from early spring through early summer, then again in late summer. Provide afternoon shade in summer to extend harvest window. Harvest outer leaves and stems starting when plant is 6 in. tall. Once bolting begins, the coriander seeds can be harvested when brown and dry — they are a valuable spice in their own right. Water 1 in. per week; do not overwater. Aphids and whitefly are occasional pests. [Source: UMN Extension – Growing Herbs](https://extension.umn.edu/herbs/growing-herbs-home)',
  },
  {
    slug: 'mint', name: 'Mint', emoji: '🌿', category: 'herb', cropFamily: 'perennial',
    sun: 'partial', water: 'moderate', zones: [3,4,5,6,7,8,9,10,11],
    spacingIn: 24, rowSpacingIn: 24, spread: {seedling:4,midlife:14,mature:24},
    daysMin: 90, daysMax: 120, indoorWeeks: 10, transplantOffset: -1,
    desc: 'Invasive spreader. Contain in pots or use root barriers.',
    care: 'Plant in containers or use underground root barriers (6-in. deep plastic edging) to prevent invasive spreading. Start from transplants or divisions — seeds are highly variable. Plant in spring after last frost in moist, fertile soil. Tolerates partial shade (2–4 hours sun) and prefers consistently moist conditions. Divide every 2–3 years to rejuvenate and prevent crowding. Harvest by cutting stems back to 1/3 of plant height, which encourages bushy regrowth. Remove flower buds to maintain leaf production and prevent self-seeding. Mint is cold-hardy to zone 3; in containers, move pots to a protected location or bury in ground over winter. Fertilize lightly with balanced fertilizer in spring after emergence. Mint rust (orange pustules) and verticillium wilt can occur; remove affected plant material. Spider mites can be an issue in dry conditions; insecticidal soap effective. [Source: UMN Extension – Growing Herbs at Home](https://extension.umn.edu/herbs/growing-herbs-home)',
    isPerennial: true,
  },
  {
    slug: 'thyme', name: 'Thyme', emoji: '🌿', category: 'herb', cropFamily: 'perennial',
    sun: 'full', water: 'low', zones: [4,5,6,7,8,9],
    spacingIn: 12, rowSpacingIn: 16, spread: {seedling:3,midlife:8,mature:14},
    daysMin: 90, daysMax: 150, indoorWeeks: 10, transplantOffset: -1,
    desc: 'Drought-tolerant once established. Excellent edging plant.',
    care: 'Start from transplants, cuttings, or divisions — seed germination is slow. Start seeds indoors 10 weeks before last frost at 65–70°F. Thyme demands excellent drainage — waterlogged soil causes root rot and kills plants. Amend with grit or coarse sand in heavy clay soil. Established plants are drought-tolerant; water only when soil is completely dry. Avoid overhead watering. Fertilize sparingly — excessive nitrogen produces lush growth with weak flavor. Prune back by 1/3 after spring bloom to encourage new growth and prevent woody die-back at center. In zones 4–5, protect with light mulch in late fall; remove mulch in spring as growth begins. Harvest by snipping stems (not pulling); never cut into old woody wood. Thyme is long-lived when given good drainage and sun — clumps can be divided every 3–4 years. Few serious pests. [Source: UMN Extension – Growing Thyme](https://extension.umn.edu/herbs/growing-herbs-home)',
    isPerennial: true,
  },
  {
    slug: 'rosemary', name: 'Rosemary', emoji: '🌿', category: 'herb', cropFamily: 'perennial',
    sun: 'full', water: 'low', zones: [7,8,9,10,11],
    spacingIn: 24, rowSpacingIn: 24, spread: {seedling:4,midlife:14,mature:30},
    daysMin: 180, daysMax: 365, indoorWeeks: 12, transplantOffset: 0,
    desc: 'Mediterranean shrub. Grow in container in zones below 7.',
    care: 'In zones below 7, grow in containers and overwinter indoors in bright light (>6 hours direct sun or under grow lights). Use a well-draining potting mix; terracotta pots wick moisture away from roots which rosemary prefers. Water deeply but allow soil to dry between waterings — the #1 cause of rosemary death is overwatering. Fertilize monthly during the growing season with a dilute balanced fertilizer; reduce in fall and winter. Harvest by snipping stem tips; regular harvesting encourages bushy growth. Never cut into old woody brown stems — they do not regenerate. Common indoor pests include spider mites and mealybugs; inspect regularly and treat with insecticidal soap. Repot container plants every 2 years into fresh, well-draining mix. Start from cuttings rather than seed — seeds are slow and unreliable. Outdoors in zones 7+, rosemary can grow into a 3–5 ft shrub requiring only occasional light trimming. [Source: NC State Extension – Rosemary](https://plants.ces.ncsu.edu/plants/rosmarinus-officinalis/)',
    isPerennial: true,
  },
  {
    slug: 'dill', name: 'Dill', emoji: '🌿', category: 'herb', cropFamily: 'leafy',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 18, spread: {seedling:3,midlife:8,mature:14},
    daysMin: 40, daysMax: 60, indoorWeeks: null, transplantOffset: -1,
    desc: 'Direct sow in succession every 2–3 weeks. Do not plant near fennel.',
    care: 'Direct sow 1/4 in. deep after last frost; dill resents transplanting due to its long taproot. Sow in succession every 2–3 weeks for continuous leaf production. Dill grows rapidly and bolts in heat — shade cloth can extend leaf harvest. For dill seed (for pickling), allow plants to flower and seed without cutting. Thin to 10–12 in. apart. Provide 1 in. of water per week; drought accelerates bolting. Minimal fertilizer needed — excessive nitrogen produces lush foliage but reduces aromatic oils. Do not plant near fennel — the two cross-pollinate and produce bland seed and hybrids of neither flavor. Black swallowtail butterfly caterpillars feed on dill — allow some damage to support pollinators. Aphids are occasional; use insecticidal soap. Harvest feathery leaves (dill weed) at any time; harvest seed heads when seeds turn tan. [Source: UMN Extension – Growing Herbs](https://extension.umn.edu/herbs/growing-herbs-home)',
    companions: ['broccoli'], antagonists: ['tomato'],
  },
  {
    slug: 'apple-dwarf', name: 'Apple (Dwarf)', emoji: '🍎', category: 'fruit', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8],
    spacingIn: 96, rowSpacingIn: 120, spread: {seedling:12,midlife:60,mature:96},
    daysMin: 1095, daysMax: 1825, indoorWeeks: null, transplantOffset: -4,
    desc: 'Dwarf stays 8–10 ft. Needs 500–1000 chill hours. Plant 2 varieties for pollination.',
    care: 'Plant bare-root trees in early spring before bud break, or container trees spring through early fall. Dwarf trees need staking for their entire life — install a sturdy 8-ft stake at planting. Dig a hole twice as wide as the root ball; plant so the graft union is 2 in. above soil. Two compatible varieties are required for pollination (or one tree + a crabapple). Dormant-prune annually in late winter (February in Minnesota) to open canopy, remove crossing branches, and maintain a central leader or modified central leader form. Apply dormant oil spray before bud break to control scale, aphids, and mite eggs. Fertilize in spring with a balanced fertilizer around the drip line; avoid high nitrogen after July. Thin fruit to one per 6 in. after June drop for larger, higher-quality apples. Key pests: apple maggot (use sticky red sphere traps), codling moth (use pheromone traps + Bt or spinosad), fire blight (prune out promptly with sterilized tools). Apple scab is the most common fungal disease in the Upper Midwest — choose scab-resistant varieties (Honeycrisp, Zestar!, SweeTango). [Source: UMN Extension – Growing Apples](https://extension.umn.edu/fruit/growing-apples)',
    isPerennial: true,
  },
  {
    slug: 'pear-dwarf', name: 'Pear (Dwarf)', emoji: '🍐', category: 'fruit', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8],
    spacingIn: 96, rowSpacingIn: 120, spread: {seedling:12,midlife:60,mature:96},
    daysMin: 1095, daysMax: 1825, indoorWeeks: null, transplantOffset: -4,
    desc: 'Harvest before fully ripe and ripen indoors.',
    care: 'Plant and stake as with dwarf apples. Two compatible varieties needed for pollination. Pears are more susceptible to fire blight than apples — this is their primary limiting disease. Choose blight-resistant varieties (Summercrisp, Luscious, Patten) developed by UMN. Prune conservatively; excessive cuts create many succulent water sprouts that are highly susceptible to fire blight. Sterilize pruning tools between cuts with 10% bleach or 70% alcohol solution when working around fire blight. Apply dormant oil in late winter before bud break. Fertilize lightly in spring — excessive nitrogen promotes lush, blight-susceptible growth. Harvest European pears before fully ripe: when they separate easily from the branch with an upward twist, refrigerate for 2 weeks, then ripen at room temperature. Asian pears ripen on the tree. Codling moth and pear psylla are key pests; use pheromone traps to monitor and time treatments. [Source: UMN Extension – Growing Pears](https://extension.umn.edu/fruit/growing-pears)',
    isPerennial: true,
  },
  {
    slug: 'peach', name: 'Peach', emoji: '🍑', category: 'fruit', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [5,6,7,8,9],
    spacingIn: 144, rowSpacingIn: 180, spread: {seedling:12,midlife:84,mature:144},
    daysMin: 1095, daysMax: 1460, indoorWeeks: null, transplantOffset: -4,
    desc: '600–1000 chill hours needed. Thin fruit early for larger peaches.',
    care: 'Peaches are challenging in the Upper Midwest due to late spring frost risk damaging blossoms and cold injury to flower buds in harsh winters. Choose the most cold-hardy varieties (Reliance, Contender, Intrepid) and plant on a south-facing, slightly elevated site with good air drainage to reduce frost pocket risk. Plant bare-root trees in early spring. Prune to an open vase shape — no central leader — for maximum sun penetration. Annual spring pruning (after pink bud stage, before full bloom) is essential: remove 30–50% of previous year growth. Apply dormant oil in late winter. Thin fruits to 6 in. apart when at marble size (approximately 4–6 weeks after bloom) for larger, higher-quality peaches. Fertilize in spring with balanced fertilizer; avoid nitrogen after July 1. Peach leaf curl (fungal disease, causes leaves to pucker and redden) must be treated with copper fungicide at dormant/swollen bud stage — after leaf emergence treatment is ineffective. Borers are a serious pest: apply permethrin or beneficial nematodes to the trunk base. [Source: UMN Extension – Growing Peaches](https://extension.umn.edu/fruit/growing-peaches-and-nectarines)',
    isPerennial: true,
  },
  {
    slug: 'fig', name: 'Fig', emoji: '🍋', category: 'fruit', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [7,8,9,10,11],
    spacingIn: 120, rowSpacingIn: 144, spread: {seedling:10,midlife:72,mature:120},
    daysMin: 1095, daysMax: 1825, indoorWeeks: null, transplantOffset: 0,
    desc: 'Cold-sensitive. Brown Turkey and Chicago Hardy most cold-tolerant.',
    care: 'In zones below 7, figs can be grown in large containers (25+ gal) and overwintered in an unheated but frost-free garage or basement (35–50°F). Plant outdoors in zones 7+ against a south-facing wall to capture reflected heat and offer wind protection. Fig trees produce two crops: a breba crop on last year wood in early summer, and the main crop on current year growth in late summer/fall. Prune minimally — remove dead wood and any crossing branches in spring after last frost risk. Excessive pruning reduces the breba crop. Water 1 in. per week; drought causes premature fruit drop. Fertilize in early spring and mid-summer with a balanced fertilizer. Container plants need more frequent watering and monthly fertilization. Fig mosaic virus (causing mottled leaves) is transmitted by eriophyid mites but does not significantly reduce yield. Root-knot nematodes can be a problem in sandy southern soils. Harvest when figs are soft, droop slightly at the neck, and skin may split — unripe figs are inedible and produce a milky, irritating latex. [Source: NC State Extension – Figs](https://plants.ces.ncsu.edu/plants/ficus-carica/)',
    isPerennial: true,
  },
  {
    slug: 'blueberry', name: 'Blueberry', emoji: '🫐', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [4,5,6,7],
    spacingIn: 48, rowSpacingIn: 84, spread: {seedling:8,midlife:28,mature:48},
    daysMin: 730, daysMax: 1095, indoorWeeks: null, transplantOffset: -4,
    desc: 'Needs acid soil pH 4.5–5.5. Plant 2+ varieties for cross-pollination.',
    care: 'Soil pH 4.5–5.5 is the most critical factor — blueberries fail in neutral or alkaline soil. Test pH before planting; amend with elemental sulfur months before planting if adjustment is needed (pH change is slow). Northern Highbush (Bluecrop, Patriot, Northblue) are best for zones 4–5. Plant 2+ varieties for cross-pollination and higher yields. Mulch 4–6 in. deep with wood chips, sawdust, or pine bark (all acidifying); renew annually. Fertilize with ammonium sulfate or Holly-Tone in early spring and again in June — avoid fertilizers containing nitrate nitrogen or chloride. Do not apply fertilizer after July. Irrigation is critical: 1–2 in. per week, especially during fruit development. Prune annually in late winter: on mature bushes, remove the 2–3 oldest (darkest) canes at ground level to stimulate vigorous new canes. Fruit is produced on canes 2–4 years old. Mummy berry disease (Monilinia) is the most serious disease in Minnesota: rake up mummified berries and apply fungicide at bud break. Bird netting is essential as fruit ripens. [Source: UMN Extension – Growing Blueberries](https://extension.umn.edu/fruit/growing-blueberries)',
    isPerennial: true,
  },
  {
    slug: 'raspberry', name: 'Raspberry', emoji: '🍓', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9],
    spacingIn: 18, rowSpacingIn: 60, spread: {seedling:6,midlife:14,mature:24},
    daysMin: 365, daysMax: 730, indoorWeeks: null, transplantOffset: -4,
    desc: 'Everbearing or summer-bearing. Prune canes after fruiting.',
    care: 'Plant bare-root canes in early spring in well-drained, fertile soil with pH 5.8–6.5. Avoid poorly drained areas — Phytophthora root rot thrives in wet soil. Raspberries spread by suckers; install root barriers or mow edges to control spread. Train in a hedgerow 18 in. wide supported by wire trellis. Summer-bearing (floricane): canes are vegetative in year 1 (primocanes), fruit in year 2 (floricanes), then die; cut all floricanes to ground after harvest, leaving new primocanes. Everbearing (fall-bearing, primocane): for simplest management, mow all canes to the ground in late winter; they fruit on new canes the following fall. For two crops, leave canes in place to fruit in early summer on their tips, then remove. Fertilize with 1/2 lb 10-10-10 per 10 ft of row in early spring; avoid overfertilization (encourages cane disease). Irrigate 1–1.5 in. per week during fruiting. Botrytis gray mold is common in wet weather; improve air circulation with pruning. Spur blight and cane blight cause dark lesions — remove infected canes promptly. Raspberry crown borer is serious; look for canes that wilt suddenly. [Source: UMN Extension – Growing Raspberries](https://extension.umn.edu/fruit/growing-raspberries)',
    isPerennial: true,
  },
  {
    slug: 'blackberry', name: 'Blackberry', emoji: '🫐', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8,9],
    spacingIn: 24, rowSpacingIn: 72, spread: {seedling:8,midlife:18,mature:30},
    daysMin: 365, daysMax: 730, indoorWeeks: null, transplantOffset: -4,
    desc: 'Thornless varieties available. Train on trellis.',
    care: 'Plant bare-root canes in spring in well-drained, fertile soil pH 5.8–6.5. Choose thornless varieties (Triple Crown, Chester, Ouachita) for easier management. Blackberries are slightly less cold-hardy than raspberries — in zones 4–5, choose the hardiest varieties and site in a protected location. Train canes on a 2–3 wire trellis system. Blackberries follow the same floricane/primocane cycle as summer raspberries: primocanes grow in year 1, fruit in year 2 as floricanes, then die. After harvest, cut all floricanes to ground. Tip primocanes at 4 ft in midsummer to encourage lateral branching, which increases fruiting surface. Fertilize in early spring with balanced fertilizer; avoid excess nitrogen. Water 1–2 in. per week, especially during fruiting. Double blossom (rosette disease) is a serious problem in the Southeast but less so in Minnesota. Orange rust (systemic fungal disease) has no cure — remove and destroy infected plants. [Source: UMN Extension – Growing Blackberries](https://extension.umn.edu/fruit/growing-raspberries)',
    isPerennial: true,
  },
  {
    slug: 'strawberry', name: 'Strawberry', emoji: '🍓', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'high', zones: [3,4,5,6,7,8,9,10],
    spacingIn: 12, rowSpacingIn: 24, spread: {seedling:4,midlife:8,mature:14},
    daysMin: 180, daysMax: 365, indoorWeeks: null, transplantOffset: -2,
    desc: 'Remove runners to encourage fruiting.',
    care: 'Plant in spring as soon as soil can be worked. Set crowns at soil level — too deep smothers the plant; too shallow dries out the crown. Renovate June-bearing beds each year after harvest: mow foliage to 4 in., thin plants to 6 in. spacing, fertilize with balanced fertilizer, and water. June-bearing varieties produce one large crop in June; everbearing and day-neutral varieties produce throughout the season. In the matted-row system (most common for June-bearing), allow runners to fill a 12–18 in. wide band and mow or remove excess. For everbearing types, remove all runners to direct energy into fruiting. Apply 2–4 in. of straw mulch after first hard freeze (25°F) in late fall; remove in spring as crowns begin to grow. Fertilize again in spring when growth resumes. Water 1–1.5 in. per week, especially during fruit development. Botrytis gray mold (gray fuzzy growth on fruit) is the most serious disease in wet weather — pick infected berries immediately. Strawberry root weevil and slugs are common pests. [Source: UMN Extension – Growing Strawberries](https://extension.umn.edu/fruit/growing-strawberries)',
    isPerennial: true,
  },
  {
    slug: 'grape-vine', name: 'Grape Vine', emoji: '🍇', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'low', zones: [5,6,7,8,9],
    spacingIn: 96, rowSpacingIn: 120, spread: {seedling:10,midlife:48,mature:96},
    daysMin: 1095, daysMax: 2190, indoorWeeks: null, transplantOffset: -2,
    desc: 'Needs sturdy trellis/arbor. Annual pruning essential. Fruit in 3–5 years.',
    care: 'Plant dormant bare-root vines in early spring. Install a sturdy trellis, arbor, or 2-wire training system before or at planting. For Minnesota, choose cold-hardy varieties bred at UMN (Marquette, Frontenac, Itasca, Alpenglow, Somerset Seedless) which are hardy to -30°F. Standard imported vinifera varieties will not survive Upper Midwest winters. In year 1, allow vine to establish without fruiting. Annual dormant pruning (February–March) is the most critical cultural practice: remove 80–90% of previous year growth, retaining 2–4 fruiting arms with 2-bud spurs. Unpruned vines overcrop and decline. Fertilize in spring with balanced fertilizer; avoid high nitrogen after midsummer. Drought-tolerant once established; deep watering every 1–2 weeks in drought. Bunch rots (Botrytis, black rot) are controlled by good air circulation (spacing, leaf removal) and fungicide if needed. Japanese beetle and grape berry moth are the most serious pests; use pheromone traps and spinosad. [Source: UMN Extension – Cold-Hardy Grapes](https://extension.umn.edu/fruit/growing-grapes)',
    isPerennial: true,
  },
  {
    slug: 'elderberry', name: 'Elderberry', emoji: '🌸', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10,11],
    spacingIn: 72, rowSpacingIn: 96, spread: {seedling:12,midlife:40,mature:72},
    daysMin: 730, daysMax: 1095, indoorWeeks: null, transplantOffset: -4,
    desc: 'Highly ornamental. Plant 2 for cross-pollination.',
    care: 'Plant bare-root or container stock in early spring in moist, well-drained soil; tolerates wetter sites than most shrubs. Plant 2 different varieties for cross-pollination (Bob Gordon, Nova, Adams, York). Elderberries are adaptable and fast-growing, reaching 8–12 ft in a few years. Fertilize lightly in spring with balanced fertilizer; avoid high nitrogen, which promotes excessive vegetative growth at the expense of fruit. Prune in late winter: remove 1/3 of oldest (darkest) canes to ground each year to keep the planting productive — older canes decline in fruiting. Cut back remaining canes by 1/3 to encourage branching. Berries ripen in large clusters in late summer; harvest entire cluster when most berries are deep purple-black. Do not eat raw elderberries — they contain cyanogenic glycosides and must be cooked. Elderberries are largely pest and disease free but can be affected by cane borers; prune out wilted shoot tips. Birds are avid consumers — use netting. [Source: UMN Extension – Elderberry](https://extension.umn.edu/fruit/growing-elderberry)',
    isPerennial: true,
  },
  // ── NEW PLANTS ──────────────────────────────────────────────────────────────
  {
    slug: 'kohlrabi', name: 'Kohlrabi', emoji: '🫛', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9],
    spacingIn: 6, rowSpacingIn: 12, spread: {seedling:3,midlife:6,mature:10},
    daysMin: 45, daysMax: 60, indoorWeeks: 4, transplantOffset: -3,
    desc: 'Swollen stem eaten fresh or cooked. Fast cool-season crop.',
    care: 'Direct sow or transplant 3–4 weeks before last frost; kohlrabi is a cool-season brassica that tolerates light frost and grows best at 60–65°F. For fall crop, direct sow 8 weeks before first fall frost. Space 4–6 in. apart; wide spacing produces larger globes but 6 in. is ideal. Soil pH 6.0–7.0; amend with compost. Water consistently at 1–1.5 in. per week — irregular moisture causes toughness and cracking. Side-dress with a nitrogen fertilizer 3 weeks after transplanting. Harvest when globes are 2–3 in. in diameter — larger globes become woody and fibrous. Peel tough outer skin before eating. Cabbage worms and aphids are primary pests; use row covers and Bt. Practice 3-year brassica rotation. [Source: UMN Extension – Growing Cole Crops](https://extension.umn.edu/vegetables/growing-broccoli-cauliflower-kohlrabi-and-other-cole-crops)',
  },
  {
    slug: 'turnip', name: 'Turnip', emoji: '🟣', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9],
    spacingIn: 4, rowSpacingIn: 12, spread: {seedling:2,midlife:4,mature:6},
    daysMin: 40, daysMax: 60, indoorWeeks: null, transplantOffset: -3,
    desc: 'Both roots and greens are edible. Best as fall crop.',
    care: 'Direct sow 1/2 in. deep 4–6 weeks before last frost for spring crop, or 6–8 weeks before first fall frost for a better, sweeter fall crop. Frost improves flavor. Thin to 4 in. apart when seedlings are 2–3 in. tall — thinnings are edible greens. Needs loose, well-drained soil with pH 6.0–7.0; add lime if soil is acidic. Water 1 in. per week for crisp, tender roots. Side-dress with nitrogen fertilizer when plants are 4 in. tall. Harvest spring turnips at 2–3 in. diameter before heat makes them tough; fall turnips can be left in the ground through hard freezes and are sweetest after frost. Flea beetles make shot-holes in leaves but rarely damage roots; use row covers. Cabbage maggot can damage roots — avoid thinly crusted soil and use floating row covers from seeding. [Source: UMN Extension – Growing Radishes and Turnips](https://extension.umn.edu/vegetables/growing-radishes)',
  },
  {
    slug: 'parsnip', name: 'Parsnip', emoji: '🥕', category: 'vegetable', cropFamily: 'root',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9],
    spacingIn: 4, rowSpacingIn: 12, spread: {seedling:1,midlife:3,mature:4},
    daysMin: 100, daysMax: 130, indoorWeeks: null, transplantOffset: -4,
    desc: 'Flavor peaks after frost. Use fresh seed each season.',
    care: 'Direct sow 1/2 in. deep as early as soil can be worked in spring — parsnip seed loses viability rapidly, so always use fresh seed. Germination is very slow (14–28 days) and erratic; keep soil consistently moist during the entire germination period. A dry crust prevents emergence. Sow thickly and thin to 3–4 in. apart when 2 in. tall. Needs deep, loose, rock-free soil for straight roots — raised beds or double-dug sandy loam are ideal. Water 1 in. per week; consistent moisture prevents forking and cracking. Fertilize lightly with a low-nitrogen, high-phosphorus fertilizer. Parsnips are very cold-hardy and their flavor improves dramatically after several hard freezes as starches convert to sugars. Can be mulched and harvested through the winter in Minnesota. Can also be left in ground over winter for first harvest in spring. Carrot rust fly can affect parsnips; use row covers. [Source: UMN Extension – Growing Root Vegetables](https://extension.umn.edu/vegetables/growing-carrots)',
  },
  {
    slug: 'celery', name: 'Celery', emoji: '🌿', category: 'vegetable', cropFamily: 'root',
    sun: 'full', water: 'high', zones: [4,5,6,7,8,9],
    spacingIn: 8, rowSpacingIn: 18, spread: {seedling:2,midlife:6,mature:10},
    daysMin: 100, daysMax: 130, indoorWeeks: 12, transplantOffset: -1,
    desc: 'Demands consistent moisture and long growing season.',
    care: 'Start indoors 12 weeks before last frost. Celery seed germinates very slowly at 60–65°F soil temperature. Press seeds into moist mix but do not cover — they need light to germinate. Harden off gradually before transplanting after last frost when nights are above 50°F. Celery is extremely sensitive to frost — even a brief freeze can trigger premature bolting. Amend soil heavily with compost; celery is a heavy feeder and moisture lover. Fertilize every 2–3 weeks with balanced fertilizer. Requires 1.5–2 in. of water per week — never allow soil to dry out, or stalks become stringy and bitter. To blanch (produce pale, tender stalks), wrap outer stalks with cardboard or newspaper for 2–3 weeks before harvest, or plant in trenches. Harvest outer stalks beginning when 12 in. tall, or cut entire plant at ground level when mature. Celery leaf tier caterpillar and aphids are common pests. Early blight (Septoria leaf spot) is the most serious disease — use disease-resistant varieties and avoid overhead watering. [Source: UMN Extension – Growing Celery](https://extension.umn.edu/vegetables/growing-celery)',
  },
  {
    slug: 'asparagus', name: 'Asparagus', emoji: '🌿', category: 'vegetable', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8],
    spacingIn: 18, rowSpacingIn: 48, spread: {seedling:4,midlife:14,mature:24},
    daysMin: 730, daysMax: 1095, indoorWeeks: null, transplantOffset: -4,
    desc: 'Long-lived perennial; do not harvest first 2 years.',
    care: 'Plant 1-year-old crowns in early spring in a permanent bed; asparagus is a 20–30 year investment. Dig a 12–15 in. trench, incorporate 4–6 in. compost and balanced fertilizer. Set crowns 12–18 in. apart at 4–6 in. depth; cover with 2 in. of soil and gradually fill in as shoots emerge. Do not harvest in year 1; harvest lightly 2–3 weeks in year 2; full harvest (6–8 weeks) from year 3 onward. Cut or snap spears at ground level when 6–8 in. tall. Allow ferns to grow fully after harvest season to feed crowns. Cut ferns in fall after natural die-back. Fertilize in early spring and again in fall. Water 1–2 in. per week in establishment years. Asparagus beetle is the primary pest — hand-pick adults and eggs, use insecticidal soap. Fusarium crown rot causes gradual decline — improve drainage and choose resistant varieties. Jersey Knight, Jersey Giant, and Millennium are excellent all-male varieties for Minnesota. [Source: UMN Extension – Growing Asparagus](https://extension.umn.edu/vegetables/growing-asparagus)',
    isPerennial: true,
  },
  {
    slug: 'rhubarb', name: 'Rhubarb', emoji: '🌱', category: 'vegetable', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7],
    spacingIn: 36, rowSpacingIn: 48, spread: {seedling:8,midlife:24,mature:36},
    daysMin: 365, daysMax: 730, indoorWeeks: null, transplantOffset: -4,
    desc: 'Stalks edible; leaves are toxic. Do not harvest first year.',
    care: 'Plant divisions (crowns with at least one bud) in early spring or fall in a permanent location. Do not harvest in the first year — allow full establishment. In the second year, take only a light 2–3 stalk harvest; full harvest from year 3 onward. Never harvest more than 1/3 of stalks at a time. IMPORTANT: Rhubarb leaves are toxic (high oxalic acid) — do not eat them or add to compost in large quantities. Stalks are safe when cooked. Rhubarb requires at least 500 chill hours (temps below 40°F) to break dormancy — it performs best in zones 3–6. Amend with generous compost at planting; top-dress with compost annually. Fertilize in early spring with balanced fertilizer. Water 1–2 in. per week during the growing season. Remove flower stalks as they appear to redirect energy to stalk production. Divide every 5–10 years when yield declines; divide large crowns with a sharp spade, ensuring each division has at least 2–3 buds. Crown rot is the most serious disease — ensure excellent drainage. [Source: UMN Extension – Growing Rhubarb](https://extension.umn.edu/vegetables/growing-rhubarb)',
    isPerennial: true,
  },
  {
    slug: 'bok-choy', name: 'Bok Choy', emoji: '🥬', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'moderate', zones: [2,3,4,5,6,7,8,9],
    spacingIn: 6, rowSpacingIn: 12, spread: {seedling:3,midlife:6,mature:10},
    daysMin: 45, daysMax: 60, indoorWeeks: 3, transplantOffset: -3,
    desc: 'Quick cool-season Asian green. Direct sow for spring or fall.',
    care: 'Direct sow 1/4 in. deep 4–6 weeks before last frost, or start transplants 3 weeks ahead. For fall crop, sow 6–8 weeks before first fall frost. Baby bok choy varieties mature in 30–40 days; full-size varieties in 50–70 days. Bok choy bolts quickly in heat — cool weather (50–65°F) is ideal. Amend soil with compost; fertilize with nitrogen 2 weeks after germination. Water 1–1.5 in. per week; consistent moisture prevents bolting and bitterness. Harvest baby bok choy when 4–6 in. tall (cut at base); harvest full-size at 12–18 in. You can cut individual outer leaves for extended harvest. Flea beetles and cabbageworm are the main pests — use row covers. Avoid planting in beds recently used for brassicas. Fall-harvested bok choy is often sweeter and less pest-affected. [Source: UMN Extension – Asian Vegetables](https://extension.umn.edu/vegetables/growing-asian-vegetables)',
  },
  {
    slug: 'brussels-sprouts', name: 'Brussels Sprouts', emoji: '🫛', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9],
    spacingIn: 18, rowSpacingIn: 24, spread: {seedling:6,midlife:14,mature:20},
    daysMin: 90, daysMax: 110, indoorWeeks: 6, transplantOffset: -3,
    desc: 'Flavor peaks after frost. Start early for fall harvest.',
    care: 'Brussels sprouts need a long, cool growing season and are best as a fall crop in most regions. Start transplants indoors 6 weeks before the target outdoor planting date, targeting outdoor transplanting 12–14 weeks before first fall frost. Space 18–24 in. apart in rows 24–30 in. wide. Amend soil heavily with compost; Brussels sprouts are the heaviest feeders of the brassicas. Side-dress with nitrogen fertilizer monthly. Water 1.5–2 in. per week; drought stress causes bitterness and poor sprout formation. When sprouts begin forming, remove lower yellowing leaves but leave upper leaves intact. Some gardeners remove the growing tip in late summer to concentrate energy into sprout formation. Flavor improves dramatically after frost. Harvest individual sprouts from the bottom of the stalk upward as they reach 1–1.5 in. diameter. Imported cabbageworm, aphids, and harlequin bug are pests — use Bt, row covers, and insecticidal soap. [Source: UMN Extension – Growing Brussels Sprouts](https://extension.umn.edu/vegetables/growing-cabbage)',
  },
  {
    slug: 'collard-greens', name: 'Collard Greens', emoji: '🌿', category: 'vegetable', cropFamily: 'brassica',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10,11],
    spacingIn: 18, rowSpacingIn: 24, spread: {seedling:4,midlife:12,mature:18},
    daysMin: 60, daysMax: 80, indoorWeeks: 5, transplantOffset: -3,
    desc: 'Extremely cold-hardy Southern green. Improves after frost.',
    care: 'Direct sow or transplant 4–6 weeks before last frost for spring crop; or start transplants for fall planting 8–10 weeks before first frost. Collards are the most heat and cold-tolerant of the brassicas — they can survive temperatures as low as 15°F and outperform kale in summer heat in southern zones. Amend with compost; fertilize with nitrogen every 4 weeks for best leaf growth. Water 1–1.5 in. per week. Harvest outer leaves from the bottom of the plant upward, leaving the growing point intact for continued production. The entire plant can be harvested at once by cutting the stalk above the lowest 3–4 leaves. Flavor is sweetest after frost. Same pests as other brassicas: cabbageworm, aphids, harlequin bug — use Bt and insecticidal soap. [Source: UMN Extension – Kale and Collards](https://extension.umn.edu/vegetables/growing-kale)',
  },
  {
    slug: 'tomatillo', name: 'Tomatillo', emoji: '🫙', category: 'vegetable', cropFamily: 'fruiting',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8,9,10,11],
    spacingIn: 24, rowSpacingIn: 36, spread: {seedling:4,midlife:14,mature:24},
    daysMin: 65, daysMax: 80, indoorWeeks: 8, transplantOffset: 0,
    desc: 'Papery-husked salsa verde ingredient. Plant 2 for pollination.',
    care: 'Start indoors 6–8 weeks before last frost; treat like tomatoes. Transplant after soil reaches 60°F and frost risk has passed. Plant at least 2 plants for cross-pollination — tomatillos are self-incompatible and will not set fruit with only one plant. Space 24 in. apart; stake or cage, as plants become large and sprawling. Tomatillos are vigorous and generally easier to grow than tomatoes. Water 1–1.5 in. per week; avoid over-watering (more drought tolerant than tomatoes). Fertilize at transplant with balanced fertilizer; side-dress at flowering with low-nitrogen formula. Harvest when the papery husk just begins to split and the fruit fills the husk tightly. Husks will be tan or purplish when fully ripe. Remove husk and rinse off sticky residue before use. Colorado potato beetle and aphids can affect tomatillos. [Source: UMN Extension – Growing Tomatoes and Relatives](https://extension.umn.edu/vegetables/growing-tomatoes)',
  },
  {
    slug: 'oregano', name: 'Oregano', emoji: '🌿', category: 'herb', cropFamily: 'perennial',
    sun: 'full', water: 'low', zones: [5,6,7,8,9,10],
    spacingIn: 12, rowSpacingIn: 18, spread: {seedling:3,midlife:10,mature:18},
    daysMin: 90, daysMax: 150, indoorWeeks: 8, transplantOffset: 0,
    desc: 'Drought-tolerant Mediterranean herb. Flavor peaks at bloom.',
    care: 'Start transplants from seed indoors 8 weeks before last frost or buy transplants. Greek oregano has the strongest culinary flavor (Origanum vulgare subsp. hirtum); common oregano (O. vulgare) is milder. Plant in full sun and very well-drained soil. Oregano is more drought-tolerant than most herbs — water when soil is dry and allow soil to dry between waterings. Poor drainage kills oregano. Fertilize sparingly with low-nitrogen fertilizer in spring; high fertility reduces essential oil concentration and flavor. Harvest regularly by cutting stems back by 1/3 to encourage bushy growth. Flavor is most intense just before plants flower in midsummer. Cut plants back hard after first bloom to encourage a second flush of growth. In zones 5–6, mulch in fall with 2–3 in. of straw for winter protection; divide in spring every 3 years. Can be grown in containers in colder zones; bring indoors over winter. Few serious pests. [Source: UMN Extension – Growing Herbs](https://extension.umn.edu/herbs/growing-herbs-home)',
    isPerennial: true,
  },
  {
    slug: 'sage', name: 'Sage', emoji: '🌿', category: 'herb', cropFamily: 'perennial',
    sun: 'full', water: 'low', zones: [5,6,7,8,9],
    spacingIn: 18, rowSpacingIn: 24, spread: {seedling:4,midlife:12,mature:18},
    daysMin: 90, daysMax: 150, indoorWeeks: 8, transplantOffset: 0,
    desc: 'Woody perennial herb with gray-green aromatic leaves.',
    care: 'Start from transplants; seed germination is slow and flavor of seedlings varies widely. Plant in full sun with excellent drainage — sage dies quickly in waterlogged soil. Amend with coarse sand or grit in heavy clay. Established plants are quite drought-tolerant; water only when soil is dry. Fertilize lightly in spring with balanced fertilizer; excess fertility produces lush but bland-flavored leaves. Prune back by 1/3 to 1/2 after flowering to prevent woodiness and encourage fresh growth. In zones 5–6, a light mulch in fall (but not smothering the crown) helps winter survival. Replace plants every 3–5 years as they become woody. Harvest leaves throughout the season; flavor is best before flowering. Sage is rarely troubled by pests, but spider mites can occur in dry, hot weather. Powdery mildew can occur in shaded or crowded situations. [Source: UMN Extension – Growing Herbs](https://extension.umn.edu/herbs/growing-herbs-home)',
    isPerennial: true,
  },
  {
    slug: 'chives', name: 'Chives', emoji: '🌿', category: 'herb', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7,8,9,10],
    spacingIn: 8, rowSpacingIn: 12, spread: {seedling:2,midlife:6,mature:10},
    daysMin: 60, daysMax: 90, indoorWeeks: 8, transplantOffset: -2,
    desc: 'Easy perennial allium. Flowers are also edible.',
    care: 'Start seed indoors 8 weeks before last frost or direct sow after frost risk passes; can also buy transplants. Plant in clumps 8–10 in. apart in well-drained, fertile soil. Chives are easy to grow and very cold-hardy (to zone 3). Water 1 in. per week for lush, tender leaves; drought causes tough, stringy growth. Fertilize in spring with balanced fertilizer; side-dress lightly in midsummer. Harvest by cutting leaves to 1–2 in. above the soil — the plant regrows from the base repeatedly. Edible purple flowers appear in spring; deadhead to prevent self-seeding (chives can spread aggressively if allowed to seed). Divide clumps every 2–3 years in spring to reinvigorate and control spread. Thrips and aphids are occasional pests. Few disease issues. Both common chives (Allium schoenoprasum) and garlic chives (A. tuberosum, flat leaves, white flowers) are excellent. [Source: UMN Extension – Growing Herbs](https://extension.umn.edu/herbs/growing-herbs-home)',
    isPerennial: true,
  },
  {
    slug: 'lavender', name: 'Lavender', emoji: '💜', category: 'herb', cropFamily: 'perennial',
    sun: 'full', water: 'low', zones: [5,6,7,8,9],
    spacingIn: 24, rowSpacingIn: 36, spread: {seedling:4,midlife:14,mature:24},
    daysMin: 180, daysMax: 365, indoorWeeks: 10, transplantOffset: 0,
    desc: 'Fragrant Mediterranean subshrub. Excellent drainage essential.',
    care: 'Start from transplants; seed germination is slow and unreliable. In zones 5–6, choose hardy varieties: Lavandula angustifolia cultivars (Hidcote, Vera, Munstead) are the hardiest. L. x intermedia (Provence, Grosso) are better in zones 6+. Plant in full sun with sharply draining soil — this is the single most important cultural requirement. Amend with gravel or coarse sand; raised beds are ideal. Lavender dies in poorly drained, wet winter soil. Water sparingly once established; drought-tolerant. Do NOT mulch with wood chips (retains moisture); use gravel mulch instead. Fertilize very lightly if at all — fertile soil produces leggy plants with reduced fragrance. Prune back by 1/3 after flowering to maintain shape and prevent woodiness; never cut into old wood. In zone 5, some winter mulch with straw (applied after hard freeze, removed early spring) helps survival. Harvest flower spikes when 1/3 to 1/2 of flowers are open for best fragrance. [Source: UMN Extension – Lavender](https://extension.umn.edu/herbs/growing-lavender)',
    isPerennial: true,
  },
  {
    slug: 'borage', name: 'Borage', emoji: '🌸', category: 'herb', cropFamily: 'leafy',
    sun: 'full', water: 'low', zones: [3,4,5,6,7,8,9,10,11],
    spacingIn: 12, rowSpacingIn: 18, spread: {seedling:4,midlife:10,mature:18},
    daysMin: 50, daysMax: 70, indoorWeeks: null, transplantOffset: 0,
    desc: 'Annual bee magnet with blue edible flowers.',
    care: 'Direct sow 1/4 in. deep after last frost — borage resents transplanting due to its taproot. Thin to 12 in. apart. Grows rapidly in full sun; tolerates poor, dry soil better than most herbs. Water occasionally; do not overwater. Needs no fertilizer in most soils — excessive fertility produces large plants with few flowers. Borage is an excellent pollinator attractor; plant near tomatoes, squash, and strawberries to improve pollination. Edible blue star-shaped flowers are used in salads and as garnish. Young leaves have a mild cucumber flavor and can be used fresh (older leaves become rough). Borage self-seeds prolifically — allow a few plants to seed for next season or deadhead to prevent spread. Few pests or diseases. [Source: UMN Extension – Herbs as Companion Plants](https://extension.umn.edu/herbs/growing-herbs-home)',
  },
  {
    slug: 'chamomile', name: 'Chamomile', emoji: '🌼', category: 'herb', cropFamily: 'leafy',
    sun: 'full', water: 'low', zones: [3,4,5,6,7,8,9,10,11],
    spacingIn: 8, rowSpacingIn: 12, spread: {seedling:2,midlife:5,mature:8},
    daysMin: 50, daysMax: 65, indoorWeeks: null, transplantOffset: -2,
    desc: 'German chamomile is an annual; Roman chamomile a perennial.',
    care: 'German chamomile (Matricaria recutita) is an annual; Roman chamomile (Chamaemelum nobile) is a low-growing perennial. German chamomile is most commonly grown for tea. Direct sow seeds on soil surface (need light to germinate) in early spring 2–4 weeks before last frost. Thin to 8 in. apart. Grows well in average, well-drained soil; tolerates poor fertility. Water 1 in. per week; drought-tolerant once established. Harvest flowers when petals begin to reflex (bend backward) for maximum essential oil content. Harvest frequently — harvesting encourages additional flower production. Dry at low temperature (90–100°F) or air dry in thin layers. German chamomile self-seeds prolifically and naturalizes easily. Roman chamomile forms a low mat; mow after flowering to keep tidy. Both attract beneficial insects. Few pests or diseases. [Source: UMN Extension – Herbs](https://extension.umn.edu/herbs/growing-herbs-home)',
  },
  {
    slug: 'currant', name: 'Currant (Red/Black)', emoji: '🍇', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7],
    spacingIn: 60, rowSpacingIn: 84, spread: {seedling:10,midlife:30,mature:54},
    daysMin: 730, daysMax: 1095, indoorWeeks: null, transplantOffset: -4,
    desc: 'Productive small shrub. Highly cold hardy to zone 3.',
    care: 'Plant bare-root or container stock in early spring in well-drained, fertile soil with pH 6.0–6.8. Currants prefer cool climates and partial shade in hot regions; excellent for the Upper Midwest. Space 5 ft apart. Amend with 3–4 in. compost; apply balanced fertilizer at planting. Mulch 3–4 in. with wood chips to retain moisture and suppress weeds. Water 1–1.5 in. per week. Fertilize in early spring with balanced fertilizer annually. Prune annually in late winter: remove canes older than 3 years (they decline in productivity); maintain 6–8 canes of mixed ages. Fruiting is best on 2–3-year-old wood. Black currants are pruned more heavily — remove all 3-year-old canes. White pine blister rust (Cronartium ribicola) is a serious fungal disease — check local regulations as currants may be restricted in some states where white pines are commercially grown; Minnesota allows most currants. Currant aphid causes leaf curling; use insecticidal soap. Bird netting is essential at ripening. [Source: UMN Extension – Growing Currants](https://extension.umn.edu/fruit/growing-currants-and-gooseberries)',
    isPerennial: true,
  },
  {
    slug: 'gooseberry', name: 'Gooseberry', emoji: '🍈', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7],
    spacingIn: 60, rowSpacingIn: 84, spread: {seedling:10,midlife:30,mature:48},
    daysMin: 730, daysMax: 1095, indoorWeeks: null, transplantOffset: -4,
    desc: 'Thorny shrub with tart berries. Very cold hardy.',
    care: 'Plant in early spring in well-drained soil with pH 6.0–6.8. European gooseberries (Ribes uva-crispa) are more susceptible to powdery mildew; American types (R. hirtellum) are more disease-resistant and recommended for the Midwest. Space 5 ft apart. Cultural requirements are similar to currants. Annual pruning in late winter: remove canes older than 3 years and any very weak shoots; maintain an open, vase-shaped bush with 9–12 canes of mixed ages (1-, 2-, and 3-year-old). American gooseberry mildew is the most common disease — choose resistant varieties (Poorman, Pixwell, Tixia) and ensure good air circulation. Currant aphid and gooseberry fruitworm are common pests. Wear thick gloves when pruning thorny types. Fruit is ripe when slightly soft and translucent. Can be harvested slightly underripe for cooking or fully ripe for fresh eating. [Source: UMN Extension – Growing Gooseberries](https://extension.umn.edu/fruit/growing-currants-and-gooseberries)',
    isPerennial: true,
  },
  {
    slug: 'honeyberry', name: 'Honeyberry (Haskap)', emoji: '🫐', category: 'shrub', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [3,4,5,6,7],
    spacingIn: 60, rowSpacingIn: 84, spread: {seedling:8,midlife:24,mature:48},
    daysMin: 365, daysMax: 730, indoorWeeks: null, transplantOffset: -4,
    desc: 'Earliest-ripening fruit. Hardy to -40°F. Plant 2+ varieties.',
    care: 'Plant 2+ compatible varieties for cross-pollination — honeyberry (Lonicera caerulea) is self-incompatible. Berry Blue and Tundra are a widely planted compatible pair; newer UMN varieties include Indigo Gem and Indigo Treat. Plant in early spring in well-drained, fertile soil with pH 6.0–7.0. Amend with 3–4 in. compost; fertilize at planting and each spring with balanced fertilizer. Water 1–1.5 in. per week. Mulch 3–4 in. deep. Honeyberries bloom very early (April) and flowers can be damaged by late frosts — plant on slightly elevated ground with good air drainage if late frosts are a concern. Fruit ripens in late May/June — the earliest fruit in the northern garden. Prune established shrubs in late winter after year 3: remove oldest, most unproductive canes. Honeyberries are relatively pest and disease free. Birds love the fruit — netting recommended. Flavor is blueberry-like but more complex, sometimes described as a blend of blueberry, raspberry, and black currant. [Source: UMN Extension – Honeyberry](https://extension.umn.edu/fruit/growing-honeyberries)',
    isPerennial: true,
  },
  {
    slug: 'sour-cherry', name: 'Sour Cherry', emoji: '🍒', category: 'fruit', cropFamily: 'perennial',
    sun: 'full', water: 'moderate', zones: [4,5,6,7,8],
    spacingIn: 144, rowSpacingIn: 180, spread: {seedling:12,midlife:72,mature:120},
    daysMin: 1095, daysMax: 1460, indoorWeeks: null, transplantOffset: -4,
    desc: 'More cold-hardy than sweet cherry. Self-fertile.',
    care: 'Plant bare-root trees in early spring. Sour cherries (Montmorency is the standard variety) are self-fertile — only one tree needed. Much more cold-hardy than sweet cherries, surviving to zone 4. Choose a site with full sun, good air drainage (avoid frost pockets), and well-drained soil — sour cherries are intolerant of wet soil. Plant with graft union 2 in. above soil. Prune young trees to an open vase shape — 3–5 scaffold branches, no central leader. Annual dormant pruning (February): remove dead wood and maintain open canopy for air circulation and sun penetration. Apply dormant oil spray before bud break to control scale and mite eggs. Fertilize in early spring with balanced fertilizer; stop after June to avoid late-season growth. Brown rot is the most serious disease — a fungicide program from pink bud stage through harvest may be needed in wet years; remove mummified fruit in fall. Sour cherry fruit fly: use red sticky sphere traps to monitor. Bird pressure is intense — netting required near harvest. [Source: UMN Extension – Growing Cherries](https://extension.umn.edu/fruit/growing-plums-and-cherries)',
    isPerennial: true,
  },
];

// Built-in care schedules for perennial/fruit/shrub entries
const CARE_SCHEDULES: Array<{ slug: string; month: number; careType: string; title: string; instructions: string }> = [
  { slug: 'apple-dwarf', month: 2, careType: 'prune', title: 'Dormant prune', instructions: 'Remove crossing branches, water sprouts, and dead wood. Open canopy for airflow.' },
  { slug: 'apple-dwarf', month: 3, careType: 'spray', title: 'Dormant oil spray', instructions: 'Apply horticultural oil to smother overwintering scale and mite eggs before bud swell.' },
  { slug: 'apple-dwarf', month: 5, careType: 'fertilize', title: 'Spring fertilize', instructions: 'Apply balanced 10-10-10 around drip line after bloom. Avoid high-nitrogen late season.' },
  { slug: 'apple-dwarf', month: 6, careType: 'other', title: 'Thin fruit', instructions: 'Thin to one fruit per 6 inches on spur for larger, higher-quality apples.' },
  { slug: 'pear-dwarf', month: 2, careType: 'prune', title: 'Dormant prune', instructions: 'Pears are prone to fire blight — sterilize cuts. Maintain central leader form.' },
  { slug: 'peach', month: 3, careType: 'prune', title: 'Spring prune', instructions: 'Prune to open vase shape after pink bud stage. Remove 40–50% of previous year growth.' },
  { slug: 'peach', month: 5, careType: 'other', title: 'Thin fruit', instructions: 'Thin peaches to 6 inches apart for larger fruit. Do this at marble size.' },
  { slug: 'blueberry', month: 3, careType: 'fertilize', title: 'Acidifying fertilizer', instructions: 'Apply ammonium sulfate or Holly-Tone around drip line. Target pH 4.5–5.5.' },
  { slug: 'blueberry', month: 2, careType: 'prune', title: 'Renewal prune', instructions: 'Remove oldest canes (dark bark) to ground level. Keep 4–6 healthy canes per bush.' },
  { slug: 'raspberry', month: 2, careType: 'prune', title: 'Prune floricanes', instructions: 'Cut all fruited (floricane) canes to ground. Thin new primocanes to 4–6 per hill.' },
  { slug: 'blackberry', month: 2, careType: 'prune', title: 'Prune floricanes', instructions: 'Remove canes that fruited last year. Tip primocanes at 4 feet to encourage lateral branching.' },
  { slug: 'grape-vine', month: 2, careType: 'prune', title: 'Annual dormant prune', instructions: 'Remove 80–90% of previous year growth. Retain 2–4 fruiting spurs per arm. Critical for yield.' },
  { slug: 'strawberry', month: 8, careType: 'other', title: 'Renovation mow', instructions: 'After fruiting, mow foliage to 4 inches. Thin plants to 6-inch spacing. Apply fertilizer.' },
  { slug: 'strawberry', month: 3, careType: 'mulch', title: 'Remove winter mulch', instructions: 'Rake back straw mulch as crowns begin to green up in spring.' },
  { slug: 'elderberry', month: 3, careType: 'prune', title: 'Rejuvenation prune', instructions: 'Remove 1/3 of oldest canes to ground. Cut back remaining canes by 1/3.' },
  { slug: 'fig', month: 3, careType: 'prune', title: 'Spring prune', instructions: 'Remove dead wood after last frost danger passes. Shape to open bush. Do not over-prune.' },
  { slug: 'rosemary', month: 4, careType: 'prune', title: 'Spring trim', instructions: 'Light trim after bloom to maintain shape. Never cut into old wood — it does not regrow.' },
  { slug: 'mint', month: 4, careType: 'divide', title: 'Divide runners', instructions: 'Dig and divide spreading roots. Cut back to 4 inches above soil to encourage fresh growth.' },
  { slug: 'thyme', month: 4, careType: 'prune', title: 'Spring cutback', instructions: 'Cut back by 1/3 to encourage bushy new growth. Remove dead center wood if present.' },
  // New perennials
  { slug: 'asparagus', month: 3, careType: 'fertilize', title: 'Spring fertilize', instructions: 'Apply balanced fertilizer (10-10-10) along the bed before spears emerge. Repeat in fall after ferns die back.' },
  { slug: 'asparagus', month: 10, careType: 'other', title: 'Cut down ferns', instructions: 'After ferns turn completely yellow and die back naturally, cut to 2 in. above ground. Compost clean material.' },
  { slug: 'rhubarb', month: 4, careType: 'other', title: 'Remove flower stalks', instructions: 'Cut any emerging flower/seed stalks at the base to redirect energy to stalk production.' },
  { slug: 'rhubarb', month: 4, careType: 'fertilize', title: 'Spring fertilize', instructions: 'Apply balanced fertilizer around drip line after growth resumes. Top-dress with 1–2 in. of compost.' },
  { slug: 'currant', month: 2, careType: 'prune', title: 'Renewal prune', instructions: 'Remove canes older than 3 years (darkest bark) at ground level. Maintain 6–8 canes of mixed age 1–3 years.' },
  { slug: 'currant', month: 3, careType: 'fertilize', title: 'Spring fertilize', instructions: 'Apply balanced fertilizer at the drip line as growth resumes. Avoid high nitrogen.' },
  { slug: 'gooseberry', month: 2, careType: 'prune', title: 'Renewal prune', instructions: 'Remove canes older than 3 years; thin remaining canes to maintain open, vase-shaped bush with good air circulation.' },
  { slug: 'honeyberry', month: 3, careType: 'other', title: 'Monitor spring bloom', instructions: 'Honeyberries bloom very early — check for frost damage to open flowers. Cover with frost cloth if hard freeze (below 28°F) is forecast during bloom.' },
  { slug: 'honeyberry', month: 2, careType: 'prune', title: 'Dormant prune (year 3+)', instructions: 'Beginning in year 3, remove oldest unproductive canes in late winter. Maintain open structure.' },
  { slug: 'sour-cherry', month: 2, careType: 'prune', title: 'Dormant prune', instructions: 'Prune to maintain open vase shape. Remove dead wood, crossing branches, and water sprouts. Sterilize tools between cuts.' },
  { slug: 'sour-cherry', month: 3, careType: 'spray', title: 'Dormant oil spray', instructions: 'Apply horticultural oil before bud break to control scale insects and overwintering mite eggs.' },
  { slug: 'lavender', month: 4, careType: 'prune', title: 'Spring prune', instructions: 'After last frost risk, cut back by 1/3 into green wood. Do not cut into old brown woody stems — they will not regenerate.' },
  { slug: 'oregano', month: 4, careType: 'prune', title: 'Spring trim', instructions: 'Cut back to 4–6 in. above ground to encourage bushy new growth. Remove any dead or winter-killed stems.' },
  { slug: 'chives', month: 4, careType: 'divide', title: 'Divide clumps', instructions: 'Divide congested clumps every 2–3 years in early spring. Dig the clump, separate into sections with roots, and replant.' },
];

const GUIDE_LIBRARY: GuideSeed[] = [
  {
    slug: 'seed-starting-indoors',
    title: 'Starting Seeds Indoors',
    summary: 'A practical walkthrough for trays, lights, heat mats, hardening off, and transplant timing.',
    category: 'propagation',
    heroEmoji: '🌱',
    tags: ['seed starting', 'transplants', 'lights', 'timing'],
    contentMarkdown: `## When to start

Count backward from your **last frost date** using the crop's indoor start window. Tomatoes usually want 6-8 weeks. Peppers often want 8-10 weeks. Brassicas can be 4-6 weeks.

## Gear that matters

1. Sterile seed-starting mix, not garden soil.
2. A shallow tray or cell pack with drainage.
3. Strong light for 14-16 hours per day.
4. Bottom heat for warm-season crops if room temperature is cool.
5. A small fan or light airflow to reduce damping off.

## Step by step

1. Pre-moisten the mix until it feels like a wrung-out sponge.
2. Fill cells loosely, then tap them to settle. Do not compact heavily.
3. Sow at the depth recommended for the crop.
4. Mist or bottom-water to avoid displacing seed.
5. Cover with a humidity dome only until germination begins.
6. Move seedlings under bright light immediately after emergence.
7. Water from below whenever possible.
8. Pot up once roots fill the cell and true leaves are established.

## Common failures

- **Leggy seedlings**: light is too weak or too far away.
- **Damping off**: media stayed too wet and airflow was poor.
- **Purple or stalled plants**: root zone too cold.
- **Transplant shock**: plants were not hardened off gradually.

## Hardening off

Plan on 7-10 days. Start with a couple hours of protected shade, then increase time, wind exposure, and sun. Keep the media from drying out during this transition.

## Commercial note

This content structure works well for premium add-ons later: printable checklists, regional calendars, and crop-specific modules.`,
    sourceName: 'University of Minnesota Extension',
    sourceUrl: 'https://extension.umn.edu/planting-and-growing-guides/starting-seeds-indoors',
    isFeatured: true,
  },
  {
    slug: 'tomato-production-guide',
    title: 'Tomato Production Guide',
    summary: 'From transplant to pruning, watering, mulching, and harvest quality.',
    category: 'vegetables',
    heroEmoji: '🍅',
    tags: ['tomato', 'staking', 'pruning', 'disease'],
    relatedPlantSlugs: ['tomato', 'cherry-tomato'],
    contentMarkdown: `## Site and soil

Tomatoes need **full sun**, consistent moisture, and warm soil. In cold climates, the best gains usually come from warmer soil, wind protection, and avoiding transplanting too early.

## Planting

1. Wait until the soil is warm and nights are reliably above 50°F.
2. Remove lower leaves and bury part of the stem deeply.
3. Install cages or stakes at planting time.
4. Mulch once the soil has warmed.

## Pruning and training

- Determinate plants need light shaping only.
- Indeterminate plants can be pruned to one or two leaders.
- Remove lower leaves once fruit begins sizing to reduce splash-borne disease.

## Water and fertility

Aim for even moisture. Big swings cause cracking and blossom-end rot symptoms. Use a starter fertilizer at transplanting, then shift away from heavy nitrogen once plants are flowering.

## Disease pressure

The highest-value practices are spacing, air movement, mulching, and removing infected lower foliage early. Rotate crops and do not compost heavily diseased vines unless your compost system truly finishes hot.

## Harvest workflow

Pick at full color for best flavor, or slightly earlier if weather pressure is high and finish ripening indoors.`,
    sourceName: 'University of Minnesota Extension',
    sourceUrl: 'https://extension.umn.edu/vegetables/growing-tomatoes',
    isFeatured: true,
  },
  {
    slug: 'apple-tree-pruning-basics',
    title: 'Apple Tree Pruning Basics',
    summary: 'A field guide for structure, scaffold selection, water sprouts, and yearly maintenance cuts.',
    category: 'orchard',
    heroEmoji: '🍎',
    tags: ['apple', 'tree care', 'pruning', 'orchard'],
    contentMarkdown: `## Goal

Pruning should improve **light penetration, airflow, fruiting wood renewal, and branch structure**. Good pruning is not about making the tree smaller at random.

## Start with removal cuts

Take out dead, damaged, rubbing, and diseased wood first. Then remove strong upright water sprouts and inward-growing branches.

## Build structure

- Keep a dominant central leader unless the training system says otherwise.
- Choose wide crotch angles for scaffold limbs.
- Space scaffold branches vertically so they do not stack and shade each other.

## Annual routine

1. Prune during dormancy or very early spring.
2. Step back often and keep the canopy balanced.
3. Avoid removing too much in one year from neglected trees.
4. Thin fruit later in spring to reduce biennial bearing pressure.

## What not to do

- Do not shear trees like hedges.
- Do not top the leader unless retraining is intentional.
- Do not leave stubs.

## Field heuristic

If the center is too shaded to dry quickly after rain, disease pressure goes up and fruit quality usually drops.`,
    sourceName: 'University of Minnesota Extension',
    sourceUrl: 'https://extension.umn.edu/fruit/growing-apples',
    isFeatured: true,
  },
  {
    slug: 'compost-that-finishes-well',
    title: 'Compost That Finishes Well',
    summary: 'How to build piles that heat, hold moisture, and mature into useful compost instead of a slow mess.',
    category: 'soil',
    heroEmoji: '♻️',
    tags: ['compost', 'soil', 'organic matter'],
    contentMarkdown: `## Build the pile right once

The pile needs the right balance of **greens, browns, air, and moisture**. Most failures come from missing one of those, not from needing fancy equipment.

## Working recipe

- Browns: dried leaves, shredded cardboard, straw.
- Greens: kitchen scraps, manure from herbivores, fresh plant material.
- Moisture target: damp like a wrung-out sponge.

## Layering approach

1. Start with a coarse base for airflow.
2. Alternate browns and greens.
3. Add water as you build if materials are dry.
4. Finish with a brown cap to reduce odor and flies.

## Turning schedule

Turn when the center cools after a hot phase or when the pile smells sour. If the center never heats, the pile is usually too small, too dry, or too carbon-heavy.

## Avoid adding

- Persistent weed seed heads.
- Diseased plant tissue unless the pile gets reliably hot.
- Meat, oils, and dairy in open backyard systems.

## Finished compost signs

The pile should smell earthy, look dark and crumbly, and no longer resemble the original ingredients.`,
    sourceName: 'University of Minnesota Extension',
    sourceUrl: 'https://extension.umn.edu/yard-and-garden-news/composting-home-gardens',
  },
  {
    slug: 'integrated-pest-management-basics',
    title: 'Integrated Pest Management Basics',
    summary: 'How to scout, identify thresholds, and intervene with the lightest effective control.',
    category: 'pests',
    heroEmoji: '🐞',
    tags: ['ipm', 'pests', 'disease', 'scouting'],
    contentMarkdown: `## Think in layers

Integrated pest management means you do not jump straight to sprays. You start with **correct identification, scouting, thresholds, and prevention**.

## Core loop

1. Inspect plants on a schedule, not only when things look bad.
2. Identify the pest or disease correctly.
3. Decide whether damage is cosmetic, moderate, or yield-threatening.
4. Choose the least disruptive control that still works.
5. Re-check after treatment and log the outcome.

## Prevention beats rescue

- Resistant varieties
- Crop rotation
- Sanitation
- Mulch to reduce soil splash
- Better spacing and airflow
- Watering early in the day

## When controls make sense

Mechanical removal, row covers, pruning out disease, or spot treatments usually outperform blanket reactions in small gardens.

## Record keeping

If you want the app to become commercially strong later, pest and disease history is one of the most defensible value areas. Keep observations, timing, and what actually worked.`,
    sourceName: 'University of Minnesota Extension',
    sourceUrl: 'https://extension.umn.edu/yard-and-garden-insects/integrated-pest-management-home-gardens',
  },
];

/** Maps a seed slug to its taxonomy columns (genus_name/species_name/plant_type). */
function taxonomyInsert(slug: string): { genusName: string; speciesName: string; plantType: string } {
  const t = PLANT_TAXONOMY[slug];
  return t
    ? { genusName: t.genus, speciesName: t.species, plantType: t.plantType }
    : { genusName: '', speciesName: '', plantType: 'annual' };
}

export async function seedPlantLibrary() {
  const existing = await db.select({ id: plantTemplates.id }).from(plantTemplates).limit(1);
  if (existing.length > 0) {
    console.log('Plant library already seeded — skipping.');
    return;
  }

  console.log(`Seeding ${PLANT_LIBRARY.length} plant templates...`);

  for (const p of PLANT_LIBRARY) {
    await db.insert(plantTemplates).values({
      userId: null, // global/built-in
      slug: p.slug,
      name: p.name,
      emoji: p.emoji,
      category: p.category,
      cropFamily: p.cropFamily,
      ...taxonomyInsert(p.slug),
      sun: p.sun,
      water: p.water,
      usdaZonesJson: JSON.stringify(p.zones),
      spacingIn: p.spacingIn,
      rowSpacingIn: p.rowSpacingIn,
      spreadJson: JSON.stringify(p.spread),
      daysToMaturityMin: p.daysMin,
      daysToMaturityMax: p.daysMax,
      indoorWeeksBefore: p.indoorWeeks,
      transplantOffset: p.transplantOffset,
      description: p.desc,
      careNotes: p.care ?? '',
      isPerennial: p.isPerennial ?? false,
      companionPlantsJson: JSON.stringify(p.companions ?? []),
      antagonistPlantsJson: JSON.stringify(p.antagonists ?? []),
    });
  }

  console.log('Plant templates seeded.');
}

export async function seedCareSchedules() {
  // Import here to avoid circular deps
  const { careSchedules } = await import('./db/schema.js');

  // Build slug → id map
  const allTemplates = await db.select({ id: plantTemplates.id, slug: plantTemplates.slug }).from(plantTemplates);
  const slugMap = new Map(allTemplates.map(t => [t.slug, t.id]));

  const existingCount = (await db.select({ id: careSchedules.id }).from(careSchedules).limit(1)).length;
  if (existingCount > 0) return;

  console.log(`Seeding ${CARE_SCHEDULES.length} care schedule entries...`);

  for (const c of CARE_SCHEDULES) {
    const templateId = slugMap.get(c.slug);
    if (!templateId) continue;
    await db.insert(careSchedules).values({
      plantTemplateId: templateId,
      userId: null, // built-in
      month: c.month,
      careType: c.careType,
      title: c.title,
      instructions: c.instructions,
    });
  }

  console.log('Care schedules seeded.');
}

export async function seedGuides() {
  const existing = await db.select({ id: guides.id }).from(guides).limit(1);
  if (existing.length > 0) return;

  console.log(`Seeding ${GUIDE_LIBRARY.length} guides...`);

  for (const guide of GUIDE_LIBRARY) {
    await db.insert(guides).values({
      userId: null,
      slug: guide.slug,
      title: guide.title,
      summary: guide.summary,
      category: guide.category,
      heroEmoji: guide.heroEmoji,
      tagsJson: JSON.stringify(guide.tags),
      relatedPlantSlugsJson: JSON.stringify(guide.relatedPlantSlugs ?? []),
      contentMarkdown: guide.contentMarkdown,
      sourceName: guide.sourceName,
      sourceUrl: guide.sourceUrl,
      isFeatured: guide.isFeatured ?? false,
    });
  }

  console.log('Guides seeded.');
}
