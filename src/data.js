/* =====================================================================
   Three Pours — data.js
   Seed data. Fictional, except one demo partner: Double Shot, a real
   Lahore chain, shown by name only (no logo; a neutral "DS" monogram).
   Timestamps are relative to page load so “updated 6 min ago” reads true.
   // BACKEND: GET /cafes, GET /bands, GET /plans, GET /me replace this file.
   ===================================================================== */
(function () {
  "use strict";
  const LCC = (window.LCC = window.LCC || {});

  const now = Date.now();
  const MIN = 60 * 1000;
  const DAY = 24 * 60 * MIN;
  const minsAgo = (m) => now - m * MIN;
  const daysAgo = (d, m = 0) => now - d * DAY - m * MIN;
  const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

  /* Pricing rules, shared by the plan builder ------- */
  const rules = {
    roundTo: 50,               // round monthly price to nearest Rs 50
    maxCupsPerCafe: 30,
    maxCupsTotal: 30,          // the most cups a member can have in one month, across all cafés
    minCupsTotal: 6,
    dailyLimitPerCafe: 2,      // cups a member can redeem at one café per day
    explorerCapPerCafe: 2,     // retired with the Plans pass: cup packs have no per-café limit (kept for old readers)
    reservedPayoutShare: 0,    // share of unused reserved cups paid to cafés. PENDING business decision; not shown in the UI
    passRotateSeconds: 30,
    giftExpiryDays: 60,
    giftMaxCups: 3,
    giftMessageMax: 140,
    // Pickup orders (order ahead, collect at the counter)
    orderFeeShare: 0.05,       // LCC keeps 5% of what a member pays online; the café gets the rest
    // A member can cancel while the order is still "placed" (no time limit). An order left at
    // "ready" past closing is closed as collected: the café made it, so the cup is used.
    orderAsapMinutes: 10,      // "ASAP, about 10 min"
    orderSlotMinutes: 15,      // pickup slots today, every 15 minutes
    // Counter (café side)
    undoMinutes: 2,            // the cashier who served a cup can undo it for this long (nobody else can)
    counterResetSeconds: 5,    // the Done screen goes back to the keypad after this
  };

  /* Plans config: the launch model in one place -----------------------
     LCC Pass: a monthly membership. The member pays the café the member
     price (list price less the discount) for one coffee a day, any drink,
     at any partner café; LCC pays the café nothing for it. A second coffee
     the same day is full price.
     Cup packs: prepaid cups for a band, valid for packDays, never renewed.
     Band limits (menu price before tax) are read by BANDS below.
     // BACKEND: an admin-editable settings row (plan_config); the app reads
     // it at start, the counter applies it to each pass sale.            */
  const PLAN_CONFIG = {
    // Two tiers of the Pass (member.plan.tier "pass" | "plus"; missing = "pass").
    // Prices are per month, tax included. Plus: the second coffee is for the
    // same visit (same branch, within secondCupMinutes of the first), so it can
    // be for a friend. No member-facing savings figures anywhere.
    pass: { id: "pass", tier: "pass", name: "Three Pours Pass", price: 400, discount: 0.20, dailyLimit: 1, taxIncluded: true },
    plus: { id: "plus", tier: "plus", name: "Three Pours Pass Plus", price: 650, discount: 0.20, dailyLimit: 2, taxIncluded: true,
      secondCupMinutes: 30 },
    packDays: 45,         // a pack's cups last this many days from purchase
    packDailyLimit: 1,    // pack cups a member can use in a day, at any café (no per-café limit)
    packAutoRenew: false, // packs are bought again by hand
    bandLimits: { classic: 750, signature: 1000, reserve: 1500 },
    // Café rate steps: the share of a cup's price LCC pays a café for pack
    // cups, by member cups at that café this calendar month (pass sales and
    // pack cups both count). The rate in force applies to the month's cups.
    rateSteps: [
      { from: 0,   rate: 0.70 },
      { from: 200, rate: 0.65 },
      { from: 500, rate: 0.60 },
    ],
  };

  /* Bands and plans: the one source of truth for pricing ----------------
     Every drink falls in a band by its menu price before tax. A plan covers
     drinks up to its band; above that the member pays the difference at
     the café ("Cup + Rs X", X = price minus the plan's band ceiling).
     The café is paid the rate of the drink's band, capped at the plan's
     band: a Rs 910 drink on a Classic plan pays the café Rs 490.
     Drinks above Rs 1,500 are in no band; any plan pays its top rate.
     myCafesPrice: what a My cafés cup costs the member in that band.
     docs/pricing.md has the margins.                                     */
  const BANDS = [
    // From the 17 Nov 2026 menu research (13 Lahore cafés): each band's cup is valued
    // halfway between its average and top price (Classic 694, Signature 922, Reserve 1,270).
    // A My cafés cup cost the member about 80%. Cafés are paid by
    // PLAN_CONFIG.rateSteps, not by band.
    // line, examples: the member app's "What your cup covers" sheet (typical drinks, from the menus above)
    { id: "classic",   label: "Classic",   maxPrice: PLAN_CONFIG.bandLimits.classic,   myCafesPrice: 550,
      line: "The everyday cup.", examples: ["Espresso", "Americano", "Cortado", "Flat white", "Latte", "Cappuccino", "Chai", "Iced teas"] },
    { id: "signature", label: "Signature", maxPrice: PLAN_CONFIG.bandLimits.signature, myCafesPrice: 720,
      line: "Flavoured and a little indulgent.", examples: ["Spanish latte", "Caramel and hazelnut lattes", "Mocha", "Matcha", "Frappes", "Hot chocolate"] },
    { id: "reserve",   label: "Reserve",   maxPrice: PLAN_CONFIG.bandLimits.reserve,   myCafesPrice: 1010,
      line: "Slow brews and showpieces.", examples: ["V60 pour-over", "Single origins", "Flavoured matcha", "Pastry frappes and chocolate chip", "Ube drinks"] },
  ];
  // The band a price falls in, or null above the top band
  const bandOf = (price) => BANDS.find((b) => price <= b.maxPrice) || null;
  const band = (id) => BANDS.find((b) => b.id === id);

  /* Cup packs ("At selected cafés"): one pool of cups for a band, valid
     PLAN_CONFIG.packDays days, no auto-renew. The Trial is once per person.
     Internally a pack is plan.type "explorer" with tierId = the pack id: one
     pool, all of it usable at one café, PLAN_CONFIG.packDailyLimit a day.
     The old Starter / Regular / Enthusiast / Executive / Reserve tiers are
     retired; seeded holders were moved to the pack with the same cups and
     price (Starter = Classic 8, Regular = Classic 16, Executive = Signature 16). */
  const PLANS = [
    { id: "trial",       name: "Trial",        cups: 2,  maxBand: "classic",   price: 1150,  oncePerPerson: true, line: "Two cups to try the club. Once per person." },
    { id: "classic4",    name: "Classic 4",    cups: 4,  maxBand: "classic",   price: 2300,  line: "A coffee a week, or so." },
    { id: "classic8",    name: "Classic 8",    cups: 8,  maxBand: "classic",   price: 4450,  line: "Two good coffees a week." },
    { id: "classic16",   name: "Classic 16",   cups: 16, maxBand: "classic",   price: 8650,  line: "Most weekdays, sorted." },
    { id: "signature8",  name: "Signature 8",  cups: 8,  maxBand: "signature", price: 5900,  line: "Spanish lattes, mochas and matcha." },
    { id: "signature16", name: "Signature 16", cups: 16, maxBand: "signature", price: 11500, line: "The signature drinks, most weekdays." },
  ];

  const tiers = PLANS; // internal name: tiers (member.plan.tierId = a pack id)

  /* Map areas (SVG coordinates in a 1000 x 800 viewBox) ----------------- */
  const areas = [
    { id: "gulberg",    name: "Gulberg",    x: 520, y: 360 },
    { id: "liberty",    name: "Liberty",    x: 430, y: 420 },
    { id: "fortress",   name: "Fortress",   x: 660, y: 300 },
    { id: "dha",        name: "DHA",        x: 760, y: 560 },
    { id: "model-town", name: "Model Town", x: 520, y: 600 },
    { id: "johar-town", name: "Johar Town", x: 280, y: 640 },
    { id: "cantt",      name: "Cantt",      x: 720, y: 410 },
  ];

  /* Partners: brands and branches -----------------------------------------
     Every partner is a brand with one or more branches. A single-branch
     café (Drip) is simply a brand with one branch; Double Shot has
     seven. Nothing below is special to Double Shot.

       Brand   id, name, monogram, menu (drinks only: hot / iced prices),
               plans (its
               own plans; empty for cafés on Explorer and My cafés only),
               rules (cups per member a day at a branch, member cups a day
               per branch), ownerPin, payout account
       Branch  id, brandId, name, area, map pin (x, y), hours, busy level,
               staff [{ id, name, role: staff | manager, pin (managers) }],
               setupCode (pairs a counter device), pausedUntil (state.js)

     A brand's cups belong to the brand, not a branch: a member's Double
     Shot cups work at any Double Shot branch. Each redemption records the
     branch that served it, for payouts only.
     Roles: owner (ownerPin; every branch of the brand), manager (their
     PIN; one branch), staff (the counter; no PIN, they tap their name).
     // BACKEND: brands, branches, staff, brand_plans and brand_menu tables;
     //   PINs and setup codes stored hashed                                */
  const brands = [
    {
      id: "doubleshot",
      name: "Two Rivers Coffee", // sample name (Sample names pass); the id stays
      monogram: "TR",
      ownerPin: "0000",
      // Executive access to the dashboard (6 digits): the brand owner sees every branch;
      // each branch also has its own (branch.executivePin) that sees that branch only
      executive: { name: "Brand owner", pin: "000000" },
      rules: { perMemberPerDay: 2, branchCupsPerDay: 150 },
      account: { label: "Two Rivers Coffee head office account", last4: "7302" },
      line: "Seven branches across Lahore. One membership for all of them.",
      menuNote: "Sample café and prices. Demo only.",
      // Retired plans: no one holds them (their members moved to cup packs in
      // the Payout pass). Kept only because a non-empty list still marks Double
      // Shot as a chain (cafe.chainId: brand page, branch picker).
      plans: [
        { id: "ds8",  cups: 8,  maxBand: "classic", price: 5600 },
        { id: "ds15", cups: 15, maxBand: "classic", price: 9750 },
        { id: "ds22", cups: 22, maxBand: "classic", price: 13500 },
      ],
      // Drinks only. hot / iced: the counter price in Rs, or null if not served that way.
      // Where the menu didn't say hot or iced, espresso-bar and seasonal drinks are hot
      // and frappes, smoothies, spritzes, iced teas and ube drinks are iced.
      menu: [
        { id: "ds-espresso",      section: "Espresso", name: "Espresso",             hot: 540,  iced: null },
        { id: "ds-americano",     section: "Espresso", name: "Americano",            hot: 585,  iced: 585 },
        { id: "ds-orange-amer",   section: "Espresso", name: "Orange Americano",     hot: 650,  iced: 695 },
        { id: "ds-cortado",       section: "Espresso", name: "Cortado",              hot: 615,  iced: 615 },
        { id: "ds-flat-white",    section: "Espresso", name: "Flat White",           hot: 680,  iced: 680 },
        { id: "ds-latte",         section: "Espresso", name: "Latte",                hot: 710,  iced: 710 },
        { id: "ds-cappuccino",    section: "Espresso", name: "Cappuccino",           hot: 720,  iced: null },
        { id: "ds-whipped",       section: "Espresso", name: "Whipped Latte",        hot: 720,  iced: 720 },
        { id: "ds-v60",           section: "Espresso", name: "V60",                  hot: 1095, iced: 1095 },

        { id: "ds-spanish",       section: "Lattes", name: "Spanish Latte",          hot: 785,  iced: 785 },
        { id: "ds-vanilla",       section: "Lattes", name: "Vanilla Latte",          hot: 785,  iced: 785 },
        { id: "ds-caramel",       section: "Lattes", name: "Caramel Latte",          hot: 785,  iced: 785 },
        { id: "ds-hazelnut",      section: "Lattes", name: "Hazelnut Latte",         hot: 785,  iced: 785 },
        { id: "ds-toffee-nut",    section: "Lattes", name: "Toffee Nut Latte",       hot: 785,  iced: 785 },
        { id: "ds-honey",         section: "Lattes", name: "Honey Latte",            hot: 785,  iced: 785 },
        { id: "ds-mocha-101",     section: "Lattes", name: "Mocha",                  hot: 795,  iced: 795 },
        { id: "ds-cinnamon",      section: "Lattes", name: "Cinnamon Spice Latte", hot: 765, iced: null },
        { id: "ds-dark-latte",    section: "Lattes", name: "Dark Latte",             hot: 870,  iced: 870 },
        { id: "ds-salted-caramel", section: "Lattes", name: "Salted Caramel Latte",  hot: 910,  iced: 910 },
        { id: "ds-pistachio",     section: "Lattes", name: "Pistachio Latte",        hot: null, iced: 995 },
        { id: "ds-pumpkin",       section: "Lattes", name: "Pumpkin Spice Latte",    hot: 1040, iced: null },
        { id: "ds-peppermint",    section: "Lattes", name: "Peppermint Mocha",       hot: 980,  iced: null },
        { id: "ds-coconut-latte", section: "Lattes", name: "Coconut Latte",          hot: 1650, iced: 1650 },
        { id: "ds-coconut-amer",  section: "Lattes", name: "Coconut Americano",      hot: null, iced: 900 },

        { id: "ds-matcha",        section: "Matcha", name: "Matcha",                 hot: 840,  iced: 840 },
        { id: "ds-elderflower-m", section: "Matcha", name: "Elderflower Iced Matcha", hot: null, iced: 840 },
        { id: "ds-vanilla-m",     section: "Matcha", name: "Vanilla Matcha",         hot: null, iced: 1040 },
        { id: "ds-strawberry-m",  section: "Matcha", name: "Strawberry Matcha",      hot: null, iced: 1040 },
        { id: "ds-coconut-m",     section: "Matcha", name: "Coconut Matcha",         hot: null, iced: 1040 },
        { id: "ds-mango-m",       section: "Matcha", name: "Mango Matcha",           hot: null, iced: 1040 },
        { id: "ds-banana-m",      section: "Matcha", name: "Toasted Banana Matcha",  hot: null, iced: 1040 },
        { id: "ds-earl-m",        section: "Matcha", name: "Citrus Earl Matcha",     hot: null, iced: 1040 },
        { id: "ds-matcha-frapp",  section: "Matcha", name: "Matcha Frappe",          hot: null, iced: 1040 },

        { id: "ds-caramel-f",     section: "Frappes", name: "Caramel Frappe",        hot: null, iced: 880 },
        { id: "ds-vanilla-f",     section: "Frappes", name: "Vanilla Frappe",        hot: null, iced: 880 },
        { id: "ds-hazelnut-f",    section: "Frappes", name: "Hazelnut Frappe",       hot: null, iced: 880 },
        { id: "ds-mocha-f",       section: "Frappes", name: "Mocha Frappe",          hot: null, iced: 880 },
        { id: "ds-toffee-f",      section: "Frappes", name: "Toffee Nut Frappe",     hot: null, iced: 880 },
        { id: "ds-hazel-rush",    section: "Frappes", name: "Hazelnut Crunch Frappe", hot: null, iced: 1210 },
        { id: "ds-frosted-toffee", section: "Frappes", name: "Toffee Cream Frappe",  hot: null, iced: 1220 },
        { id: "ds-java-chip",     section: "Frappes", name: "Chocolate Chip Frappe", hot: null, iced: 1250 },
        { id: "ds-kunafa",        section: "Frappes", name: "Pistachio Pastry Frappe", hot: null, iced: 1290 },

        { id: "ds-choc-classic",  section: "Dark chocolate", name: "Classic Chocolate", hot: 980, iced: 980 },
        { id: "ds-choc-orange",   section: "Dark chocolate", name: "Orange Chocolate",  hot: 980, iced: 980 },
        { id: "ds-choc-mint",     section: "Dark chocolate", name: "Mint Chocolate",    hot: 980, iced: 980 },
        { id: "ds-choc-bounty",   section: "Dark chocolate", name: "Coconut Chocolate", hot: 980, iced: 980 },
        { id: "ds-choc-cortado",  section: "Dark chocolate", name: "Dark Chocolate Cortado", hot: 910, iced: null },

        { id: "ds-ube-latte",     section: "Ube", name: "Ube Latte",                 hot: null, iced: 955 },
        { id: "ds-ube-cloud",     section: "Ube", name: "Ube Cream",                 hot: null, iced: 1130 },
        { id: "ds-ube-smoothie",  section: "Ube", name: "Ube Smoothie",              hot: null, iced: 1180 },

        { id: "ds-chai",          section: "Zero shot and more", name: "Chai Latte",            hot: 650, iced: null },
        { id: "ds-peach-tea",     section: "Zero shot and more", name: "Peach Iced Tea",        hot: null, iced: 670 },
        { id: "ds-pom-tea",       section: "Zero shot and more", name: "Pomegranate Iced Tea",  hot: null, iced: 670 },
        { id: "ds-elder-tea",     section: "Zero shot and more", name: "Elderflower Iced Tea",  hot: null, iced: 670 },
        { id: "ds-berry-spritz",  section: "Zero shot and more", name: "Berry Spritz",          hot: null, iced: 670 },
        { id: "ds-honey-spritz",  section: "Zero shot and more", name: "Honey Lemon Spritz",    hot: null, iced: 700 },
        { id: "ds-coco-spritz",   section: "Zero shot and more", name: "Coconut Lemon Spritz",  hot: null, iced: 700 },
        { id: "ds-pb-smoothie",   section: "Zero shot and more", name: "Peanut Butter Date Smoothie", hot: null, iced: 840 },
        { id: "ds-berry-smoothie", section: "Zero shot and more", name: "Berry Smoothie",       hot: null, iced: 840 },
        { id: "ds-mango-smoothie", section: "Zero shot and more", name: "Mango Smoothie",       hot: null, iced: 840 },
        { id: "ds-protein",       section: "Zero shot and more", name: "Espresso Protein Shake", hot: null, iced: 980, inPlan: false },
      ],
    },
    /* DEMO DATA (pitch branch demo/extraction): Extraction Coffee as a
       five-branch brand, the same structure as Double Shot. In-store list
       prices (Nov 2026; hot and iced priced separately); bands from
       PLAN_CONFIG.bandLimits; member prices from the Pass discount
       (select.memberPrice), never stored here. Hours other than Gulberg's
       and every busy pattern follow the seed pattern.                    */
    {
      id: "extraction",
      name: "Extraction Coffee",
      monogram: "EX",
      ownerPin: "9999",
      executive: { name: "Brand owner", pin: "999999" },
      rules: { perMemberPerDay: 2, branchCupsPerDay: 40 },
      account: { label: "Extraction Coffee head office account", last4: "5310" },
      line: "Specialty coffee and a roastery. Five branches across Lahore.",
      menuNote: "Prices from Extraction Coffee’s public menu, Nov 2026. Demo only.",
      plans: [],
      chain: true,    // a chain in the member app (brand page, branch picker) without selling its own plans
      featured: true, // pitch branch: first in the Cafés list, the Counter menu and the dashboard sign-in
      /* Member offer: each café sets its own (Community-first pass). The
         counter and the member app read it from here (select.memberOffer),
         never a fixed 20%. percent; appliesTo "all" or a list of drink ids;
         hours "all day" or { from: "16:00", to: "19:00" }. A brand without
         one gets PLAN_CONFIG.pass.discount, all drinks, all day.
         // BACKEND: a member_offers row per brand, editable by the owner and admin */
      memberOffer: { percent: 20, appliesTo: "all", hours: "all day" },
      // gatherings: set below, once the dates are worked out (DEMO DATA)
      menu: [
        { id: "ex-espresso",       section: "Espresso",   name: "Espresso",              hot: 380,  iced: null },
        { id: "ex-espresso-honey", section: "Espresso",   name: "Espresso with Honey",   hot: 480,  iced: null },
        { id: "ex-americano",      section: "Espresso",   name: "Americano",             hot: 480,  iced: 500 },
        { id: "ex-americano-honey", section: "Espresso",  name: "Americano with Honey",  hot: 580,  iced: null },
        { id: "ex-piccolo",        section: "Espresso",   name: "Piccolo",               hot: 450,  iced: null },
        { id: "ex-cortado",        section: "Espresso",   name: "Cortado",               hot: 480,  iced: null },
        { id: "ex-affogato",       section: "Espresso",   name: "Affogato",              hot: 570,  iced: null },
        { id: "ex-vietnamese",     section: "Espresso",   name: "Vietnamese Espresso",   hot: 600,  iced: null },
        { id: "ex-capp",           section: "Espresso",   name: "Cappuccino",            hot: 650,  iced: null },
        { id: "ex-flat",           section: "Espresso",   name: "Flat White",            hot: 650,  iced: null },
        { id: "ex-latte",          section: "Espresso",   name: "Latte",                 hot: 650,  iced: 690 },
        { id: "ex-honey",          section: "Lattes",     name: "Honey Latte",           hot: 700,  iced: null },
        { id: "ex-caramel",        section: "Lattes",     name: "Caramel Latte",         hot: 700,  iced: null },
        { id: "ex-rose",           section: "Lattes",     name: "Rose Latte",            hot: 750,  iced: 850 },
        { id: "ex-vanilla",        section: "Lattes",     name: "Vanilla Latte",         hot: 800,  iced: null },
        { id: "ex-lotus",          section: "Lattes",     name: "Lotus Latte",           hot: 1080, iced: 1200 },
        { id: "ex-mocha",          section: "Lattes",     name: "Dark Chocolate Mocha",  hot: 1150, iced: null },
        { id: "ex-white-mocha",    section: "Lattes",     name: "White Chocolate Mocha", hot: 1200, iced: null },
        { id: "ex-spanish",        section: "Signatures", name: "Spanish Latte",         hot: 700,  iced: 750, signature: true },
        { id: "ex-hazelnut",       section: "Signatures", name: "Hazelnut Latte",        hot: 850,  iced: null, signature: true },
        { id: "ex-coldbrew",       section: "Signatures", name: "Cold Brew",             hot: null, iced: 950, signature: true },
        { id: "ex-caramel-f",      section: "Frappuccinos", name: "Caramel Frappuccino", hot: null, iced: 950 },
        { id: "ex-oreo-f",         section: "Frappuccinos", name: "Oreo Frappuccino",    hot: null, iced: 980 },
        { id: "ex-lotus-f",        section: "Frappuccinos", name: "Lotus Frappuccino",   hot: null, iced: 1250 },
        { id: "ex-matcha-amer",    section: "Matcha",     name: "Matcha Americano",      hot: 600,  iced: null },
        { id: "ex-matcha",         section: "Matcha",     name: "Matcha Latte",          hot: 700,  iced: null },
        { id: "ex-matcha-coconut", section: "Matcha",     name: "Matcha Coconut Latte",  hot: 850,  iced: null },
      ],
    },
  ];
  const DS = brands.find((b) => b.id === "doubleshot");
  const EX = brands.find((b) => b.id === "extraction");
  // Each menu item's band by its higher price, hot or iced (as select.itemBand reads it) (PLAN_CONFIG.bandLimits; null above Rs 1,500)
  EX.menu.forEach((d) => { d.band = bandOf(Math.max(d.hot || 0, d.iced || 0))?.id || null; });

  /* DEMO DATA: Extraction's gatherings (Community-first pass). Ticketed
     workshops, cuppings and Circles in the branches' quiet hours. Every
     ticket includes one coffee, which Three Pours pays the café for at the
     latte's menu price (coffeeValue) when the member checks in at the
     counter (an event-cup ledger entry). seatsTaken is how many ticket
     entries the seed writes; seats left are counted from the ledger.
     "Latte art basics" is always today at 5 pm, so the counter's Today's
     gathering view has something to check in; the rest fall on the next
     Tuesday, Wednesday and Thursday. "Pour-over evening" happened earlier
     this month (its check-ins seed the dashboard's figures).
     // BACKEND: gatherings and tickets tables; admin edits these rows   */
  const nextDow = (dow, h, m = 0) => { const d = new Date(now); d.setHours(0, 0, 0, 0); do d.setDate(d.getDate() + 1); while (d.getDay() !== dow); d.setHours(h, m, 0, 0); return d.getTime(); };
  const atToday = (h, m = 0) => { const d = new Date(now); d.setHours(h, m, 0, 0); return d.getTime(); };
  const monthFirst = (() => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(1); return d.getTime(); })();
  // Earlier this month (5 days ago at 5 pm; on the first days of a month, the 1st)
  const pastEventAt = Math.max(startOfDay(now - 5 * DAY), monthFirst) + 17 * 60 * MIN < now - 3 * 60 * MIN
    ? Math.max(startOfDay(now - 5 * DAY), monthFirst) + 17 * 60 * MIN : startOfDay(now - 5 * DAY) + 17 * 60 * MIN;
  const EX_LATTE = EX.menu.find((d) => d.id === "ex-latte").hot;
  EX.gatherings = [
    { id: "ex-latte-art", brandId: EX.id, type: "workshop", title: "Latte art basics", cafeId: "ex-gulberg", at: atToday(17), durationMin: 90,
      host: { name: "Owais", bio: "Head barista at Extraction Gulberg. Pours a decent tulip on a busy Saturday." },
      seats: 16, seatsTaken: 11, price: 2500, coffeeValue: EX_LATTE,
      line: "Steam milk, pour a heart, then a tulip. Small group, one jug each, and your coffee of choice after.", photo: null, demo: true },
    { id: "ex-cupping", brandId: EX.id, type: "cupping", title: "Cupping: what our roastery is drinking", cafeId: "ex-gulberg", at: nextDow(2, 17), durationMin: 75,
      host: { name: "Extraction roastery team", bio: "The people who roast Extraction’s beans, with this month’s lots on the table." },
      seats: 20, seatsTaken: 12, price: 1800, coffeeValue: EX_LATTE,
      line: "Five coffees side by side, slurped from spoons. No experience needed; you’ll learn to taste what’s in the cup.", photo: null, demo: true },
    { id: "ex-sketch", brandId: EX.id, type: "workshop", title: "Sketch & sip", cafeId: "ex-dha6", at: nextDow(3, 16, 30), durationMin: 120,
      host: { name: "Hania", bio: "Illustrator who draws Lahore’s cafés in ink and watercolour." },
      seats: 24, seatsTaken: 9, price: 2000, coffeeValue: EX_LATTE,
      line: "Draw the room you’re sitting in. Paper, pens and a small paint set provided; bring nothing but yourself.", photo: null, demo: true },
    { id: "ex-book-circle", brandId: EX.id, type: "circle", title: "Book Circle", cafeId: "ex-legends", at: nextDow(4, 18), durationMin: 90,
      host: { name: "Mahnoor", bio: "Runs a reading group that meets in a different café each month." },
      seats: 30, seatsTaken: 14, price: 1500, coffeeValue: EX_LATTE,
      line: "This month: short stories. Read one or read none; the conversation is the point.", photo: null, demo: true },
    { id: "ex-pourover", brandId: EX.id, type: "workshop", title: "Pour-over evening", cafeId: "ex-gulberg", at: pastEventAt, durationMin: 90,
      host: { name: "Owais", bio: "Head barista at Extraction Gulberg." },
      seats: 20, seatsTaken: 18, price: 1800, coffeeValue: EX_LATTE,
      line: "Three brewers, one coffee, and a long argument about which was best.", photo: null, demo: true },
    // Explore pass: the Reading and Runs categories (DEMO DATA, upcoming only)
    { id: "ex-quiet-reading", brandId: EX.id, type: "reading", title: "Quiet reading hour", cafeId: "ex-gulberg", at: nextDow(1, 8), durationMin: 60,
      host: { name: "Mahnoor", bio: "Runs a reading group that meets in a different café each month." },
      seats: 18, seatsTaken: 7, price: 1200, coffeeValue: EX_LATTE,
      line: "Bring the book you keep meaning to finish. An hour of reading, phones away, then coffee and a short chat.", photo: null, demo: true },
    { id: "ex-saturday-run", brandId: EX.id, type: "run", title: "Saturday morning run", cafeId: "ex-dha6", at: nextDow(6, 7), durationMin: 75,
      host: { name: "Usman", bio: "Runs most mornings in DHA and knows every quiet loop." },
      seats: 25, seatsTaken: 10, price: 1000, coffeeValue: EX_LATTE,
      line: "An easy 5 km loop at chatting pace, starting and finishing at the café. Coffee after, on the terrace.", photo: null, demo: true },
  ];
  // Branches read the brand menu as their drinks (one cup each; any top-up is separate)
  const brandDrinks = (b) => b.menu.map((d) => ({ id: d.id, name: d.name, price: d.hot ?? d.iced, credits: 1 }));
  // Double Shot staff per branch: the counter team (cashier PINs: branch number, then 101 / 202),
  // then the manager (PIN: branch number, then 678)
  const DS_STAFF = [
    ["Usman", "Iqra", "Hira"], ["Faraz", "Sadia", "Amna"], ["Danish", "Bushra", "Rida"], ["Saad", "Komal", "Mahnoor"],
    ["Taimur", "Aleena", "Iqbal"], ["Hamid", "Zoya", "Sara"], ["Ali", "Mehak", "Noor"],
  ];
  const DS_CODES = ["TR-GUL", "TR-CAN", "TR-MOD", "TR-PH6", "TR-PH4", "TR-PH2", "TR-PH5"];
  // Setup codes before the Sample names pass still set a counter up (state.branchBySetupCode)
  const OLD_SETUP_CODES = { DSGUL: "ds-gulberg", DSCAN: "ds-cantt", DSMOD: "ds-modeltown", DSPH6: "ds-dha6", DSLJC: "ds-lalakjan", DSPIN: "ds-pine", DSDOL: "ds-dolmen",
    DR01: "drip", BL01: "blank", TC01: "thirdculture", BW01: "brewtique", HS01: "housespecialty", KT01: "kite", AC01: "artisan", NF01: "nofilter", RG01: "retrograde", ZY01: "zyah", LN01: "luna" };
  let dsBranchNo = 0;

  /* Cafés ----------------------------------------------------------------
     busyByHour: typical busyness 0–1 for each hour from 8:00 to 23:00.
     latte: the drink whose price is the café's latte price (My cafés
     pricing and "Rs X a cup at the counter").
     avgDailyCups: a typical day’s cups; the seed generates the month around it.
     credits: how many cups from the plan a drink uses.               */
  // A branch: its own pin, row, hours and busy level; the brand's menu and cups.
  const branch = (id, branchName, pinName, area, x, y, status, statusMins, hours, distanceKm, avgDailyCups, busyByHour) => {
    const n = ++dsBranchNo;
    const [a, b, manager] = DS_STAFF[n - 1];
    return {
      id, brandId: DS.id, name: DS.name, branch: branchName, short: pinName.replace(/^TR · /, ""), label: `${DS.name} · ${branchName.replace(" · ", " ")}`, pinName,
      area, price: DS.menu.find((d) => d.id === "ds-latte").hot,
      tags: ["Late night", "Work-friendly"], status, statusUpdatedAt: minsAgo(statusMins), hours,
      blurb: DS.line, distanceKm, x, y, drinks: brandDrinks(DS), busyByHour, avgDailyCups,
      setupCode: DS_CODES[n - 1],
      executivePin: String(n).repeat(6), // Gulberg 111111 … Dolmen 777777
      staff: [
        { id: `st_${id}_1`, name: a, role: "staff", pin: `${n}101` },
        { id: `st_${id}_2`, name: b, role: "staff", pin: `${n}202` },
        { id: `st_${id}_m`, name: manager, role: "manager", pin: `${n}678` },
      ],
    };
  };
  const LATE = { open: "8:00", close: "2:00", label: "8 am – 2 am" };
  const EVENING = [0.15, 0.3, 0.4, 0.45, 0.4, 0.4, 0.45, 0.4, 0.45, 0.55, 0.7, 0.85, 0.9, 0.8, 0.65, 0.45];
  /* Real partner cafés (prototype demo data) -----------------------------
     The list price of a cup at each café is its latte price. Menus: the
     five standard drinks (no flat white where the café lists none) and
     three signatures, from public menus. Bands follow the price.        */
  const REAL = [
    // id, name, area, map x, y, [espresso, cappuccino, latte, flat white, spanish latte], signatures [name, price, "hot" | "iced" | both],
    // pattern: tags, status, minutes since update, hours, km from the member, cups a day, busyByHour
    ["drip", "Kiln & Bean", "gulberg", 545, 345, [499, 699, 699, 780, 849], [["Banana Cinnamon Latte", 850], ["Tiramisu Latte", 850], ["Spanish Mocha", 999]],
      ["Pastries", "Work-friendly"], "moderate", 6, { open: "8:00", close: "23:00", label: "8 am – 11 pm" }, 0.8, 9, [0.2, 0.45, 0.6, 0.5, 0.4, 0.45, 0.5, 0.4, 0.45, 0.6, 0.8, 0.85, 0.7, 0.55, 0.4, 0.2]],
    ["artisan", "Noon Café", "gulberg", 575, 395, [490, 690, 690, 690, 750], [["Sticky Toffee Latte", 800], ["Saffron Latte", 1090], ["Pistachio Latte", 1190]],
      ["Pastries", "Breakfast", "Outdoor"], "quiet", 22, { open: "7:00", close: "20:00", label: "7 am – 8 pm" }, 1.1, 6, [0.6, 0.75, 0.6, 0.45, 0.5, 0.55, 0.4, 0.3, 0.3, 0.35, 0.3, 0.2, 0.1, 0, 0, 0]],
    ["retrograde", "Brass & Bloom", "gulberg", 560, 320, [600, 700, 750, 700, 825], [["Matcha", 850], ["Mocha Latte", 950], ["Iced Pistachio Latte", 950, "iced"]],
      ["Work-friendly", "Late night"], "quiet", 15, { open: "10:00", close: "1:00", label: "10 am – 1 am" }, 0.9, 5, [0.05, 0.1, 0.2, 0.3, 0.35, 0.4, 0.45, 0.45, 0.5, 0.55, 0.65, 0.75, 0.8, 0.85, 0.75, 0.6]],
    ["zyah", "Juniper House", "gulberg", 605, 360, [580, 820, 820, null, 880], [["Orange Americano", 860], ["Iced Coconut Latte", 950, "iced"], ["Malted Chocolate", 980]],
      ["Pastries", "Outdoor"], "packed", 5, { open: "8:00", close: "23:00", label: "8 am – 11 pm" }, 1.4, 6, [0.25, 0.5, 0.65, 0.6, 0.5, 0.55, 0.6, 0.5, 0.5, 0.6, 0.7, 0.7, 0.55, 0.4, 0.25, 0.1]],
    ["kite", "Slow Pour", "liberty", 440, 405, [550, 720, 740, 700, 980], [["Vanilla Cloud Latte", 950], ["Creme Brulee Latte", 980], ["Rocky Road Latte", 1190]],
      ["Late night", "Work-friendly"], "packed", 4, { open: "9:00", close: "24:00", label: "9 am – midnight" }, 1.6, 7, [0.15, 0.3, 0.45, 0.5, 0.55, 0.5, 0.55, 0.6, 0.7, 0.8, 0.9, 0.95, 0.85, 0.7, 0.5, 0.3]],
    ["thirdculture", "Ember Coffee Co.", "cantt", 700, 395, [480, 570, 630, 630, 750], [["Hot Tiramisu Latte", 880, "hot"], ["Honey Latte", 690], ["Ceremonial Matcha", 760]],
      ["Pastries", "Outdoor"], "packed", 3, { open: "7:30", close: "22:00", label: "7:30 am – 10 pm" }, 4.0, 7, [0.5, 0.7, 0.75, 0.55, 0.45, 0.5, 0.55, 0.5, 0.6, 0.75, 0.9, 0.85, 0.65, 0.5, 0.3, 0.15]],
    ["brewtique", "Third Floor", "cantt", 765, 405, [550, 720, 720, 720, 750], [["Popcorn Latte", 1050], ["Peanut Praline Latte", 1150], ["Creme Brulee Latte", 1250]],
      ["Work-friendly", "Late night"], "quiet", 18, { open: "10:00", close: "1:00", label: "10 am – 1 am" }, 4.6, 4, [0.05, 0.1, 0.2, 0.3, 0.35, 0.4, 0.45, 0.45, 0.5, 0.55, 0.65, 0.75, 0.8, 0.85, 0.75, 0.6]],
    ["housespecialty", "Quiet Hours", "cantt", 730, 455, [400, 545, 595, 595, 645], [["Creme Brulee Latte", 655], ["Belgian Chocolate Latte", 845], ["Pistachio Latte", 1145]],
      ["Work-friendly", "Pastries", "Outdoor"], "moderate", 9, { open: "8:00", close: "21:00", label: "8 am – 9 pm" }, 4.3, 4, [0.3, 0.5, 0.55, 0.45, 0.35, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.45, 0.3, 0.15, 0.05, 0]],
    ["blank", "Maple Roastery", "dha", 790, 660, [490, 690, 690, 690, 690], [["Hot Tiramisu Latte", 790, "hot"], ["Hazelnut Wafer Latte", 950], ["Pistachio Latte", 1200]],
      ["Work-friendly"], "quiet", 12, { open: "9:00", close: "22:00", label: "9 am – 10 pm" }, 9.4, 5, [0.1, 0.25, 0.4, 0.45, 0.35, 0.3, 0.35, 0.4, 0.45, 0.5, 0.6, 0.65, 0.55, 0.4, 0.25, 0.1]],
    ["luna", "Willow Lane", "dha", 820, 640, [520, 680, 680, 650, 730], [["Lavender Latte", 790], ["Smores Latte", 900], ["Hazelnut Cream Latte", 975]],
      ["Pastries", "Late night"], "moderate", 8, { open: "9:00", close: "24:00", label: "9 am – midnight" }, 9.8, 5, [0.1, 0.25, 0.35, 0.4, 0.4, 0.4, 0.45, 0.5, 0.55, 0.65, 0.75, 0.8, 0.7, 0.55, 0.4, 0.25]],
    ["nofilter", "Grind & Grain", "dha", 735, 600, [510, 680, 680, null, 720], [["Tiramisu Latte", 730], ["Taro Latte", 850], ["Pistachio Latte", 900]],
      ["Pastries"], "moderate", 14, { open: "8:00", close: "23:00", label: "8 am – 11 pm" }, 7.2, 5, [0.25, 0.5, 0.65, 0.6, 0.5, 0.55, 0.6, 0.5, 0.5, 0.6, 0.7, 0.7, 0.55, 0.4, 0.25, 0.1]],
  ];
  const AREA_LINE = { gulberg: "Gulberg", liberty: "Liberty", cantt: "Cantt", dha: "DHA" };
  const real = ([id, name, area, x, y, [espresso, capp, latte, flat, spanish], sigs, tags, status, mins, hours, distanceKm, avgDailyCups, busyByHour]) => {
    const p = id === "housespecialty" ? "hs" : id === "nofilter" ? "nf" : id === "thirdculture" ? "tc" : id.slice(0, 2);
    const both = (n) => ({ hot: n, iced: n });
    const menu = [
      { id: `${p}-espresso`, section: "Coffee", name: "Espresso", hot: espresso, iced: null },
      { id: `${p}-capp`,     section: "Coffee", name: "Cappuccino", hot: capp, iced: null },
      { id: `${p}-latte`,    section: "Coffee", name: "Latte", ...both(latte) },
      ...(flat ? [{ id: `${p}-flat`, section: "Coffee", name: "Flat white", hot: flat, iced: null }] : []),
      { id: `${p}-spanish`,  section: "Coffee", name: "Spanish latte", ...both(spanish) },
      ...sigs.map(([n, price, temp], i) => ({ id: `${p}-sig${i + 1}`, section: "Signatures", name: n, hot: temp === "iced" ? null : price, iced: temp === "hot" ? null : price })),
    ];
    return { id, name, area, latte: `${p}-latte`, tags, status, statusUpdatedAt: minsAgo(mins), hours,
      blurb: `Specialty coffee in ${AREA_LINE[area]}. Prototype listing.`, distanceKm, x, y, menu, busyByHour, avgDailyCups };
  };
  /* Listed but not yet priced: on the café list and map with "Menu coming
     soon". Not partners at the counter or in the ledger demos.         */
  const comingSoon = [
    { id: "slab", name: "Stone Mill", area: "dha", x: 765, y: 690, distanceKm: 9.9, blurb: "Specialty coffee in DHA Phase 6. Prototype listing.", areaLine: "DHA Phase 6", comingSoon: true },
    { id: "sixthree", name: "Half Moon Roasters", area: "dha", x: 845, y: 705, distanceKm: 12.1, blurb: "Specialty coffee in DHA Phase 8. Prototype listing.", areaLine: "DHA Phase 8", comingSoon: true },
  ];
  /* DEMO DATA: Extraction Coffee branches. Gulberg keeps the old single
     café's staff, setup code EX-01 and manager PIN 9678. Branch executive
     PINs are 9 then the branch number five times; the owner's is 999999. */
  const EX_BRANCHES = [
    // id, branch name, pin name, area, map x, y, address, hours, busy, mins since update, km, staff (two, then the manager), manager PIN, setup code
    ["ex-gulberg", "Gulberg · Gurmani Road", "EX · Gulberg", "gulberg", 505, 385, "23-P Mushtaq Ahmed Gurmani Rd, Gulberg", { open: "7:00", close: "1:00", label: "7 am – 1 am" }, "moderate", 11, 1.3, ["Owais", "Zoya", "Imran"], "9678", "EX-01"],
    ["ex-dha3", "DHA · Phase 3", "EX · Phase 3", "dha", 745, 545, "C-47 Sector Z, DHA Phase 3", { open: "9:00", close: "24:00", label: "9 am – midnight" }, "quiet", 14, 7.0, ["Rayyan", "Mariam", "Shehroz"], "9778", "EX-02"],
    ["ex-dha6", "DHA · Phase 6", "EX · Phase 6", "dha", 835, 675, "Main Boulevard, DHA Phase 6", { open: "9:00", close: "24:00", label: "9 am – midnight" }, "moderate", 7, 10.1, ["Arslan", "Hania", "Wahab"], "9878", "EX-03"],
    ["ex-cantt", "Cantt · Shami Road", "EX · Cantt", "cantt", 705, 425, "Shell, Shami Rd, Cantt", { open: "9:00", close: "24:00", label: "9 am – midnight" }, "quiet", 19, 4.1, ["Moeez", "Alishba", "Nauman"], "9978", "EX-04"],
    ["ex-legends", "Legends Arena", "EX · Legends Arena", "dha", 690, 610, "Legends Arena, Lahore", { open: "9:00", close: "24:00", label: "9 am – midnight" }, "moderate", 9, 6.4, ["Hamza", "Iman", "Sufyan"], "9478", "EX-05"],
  ];
  const EX_BUSY = [0.3, 0.45, 0.55, 0.5, 0.45, 0.45, 0.5, 0.55, 0.6, 0.7, 0.8, 0.85, 0.75, 0.6, 0.45, 0.3];
  const exBranch = ([id, branchName, pinName, area, x, y, address, hours, status, mins, distanceKm, [a, b, manager], managerPin, setupCode], i) => ({
    id, brandId: EX.id, name: EX.name, branch: branchName, short: pinName.replace(/^EX · /, ""), label: `${EX.name} · ${branchName.replace(" · ", " ")}`, pinName,
    area, address, price: EX.menu.find((d) => d.id === "ex-latte").hot, latte: "ex-latte",
    tags: ["Specialty", "Roastery", ...(id === "ex-gulberg" ? ["Late night", "Work-friendly"] : ["Work-friendly"])],
    status, statusUpdatedAt: minsAgo(mins), hours, blurb: EX.line, distanceKm, x, y, drinks: brandDrinks(EX), busyByHour: EX_BUSY,
    avgDailyCups: id === "ex-gulberg" ? 6 : 3, setupCode, demo: true,
    executivePin: `9${String(i + 1).repeat(5)}`, // Gulberg 911111, Phase 3 922222, Phase 6 933333, Cantt 944444, Legends Arena 955555
    staff: [
      { id: `st_${id}_1`, name: a, role: "staff", pin: `9${i + 1}01` },
      { id: `st_${id}_2`, name: b, role: "staff", pin: `9${i + 1}02` },
      { id: `st_${id}_m`, name: manager, role: "manager", pin: managerPin },
    ],
  });
  const cafes = [
    branch("ds-gulberg",  "Gulberg",                  "TR · Gulberg",  "gulberg",    480, 315, "moderate", 4,  LATE, 1.1, 16, EVENING),
    branch("ds-cantt",    "Cantt",                    "TR · Cantt",    "cantt",      740, 430, "quiet",    9,  LATE, 4.2, 9,  EVENING),
    branch("ds-modeltown", "Model Town",              "TR · Model Town", "model-town", 560, 575, "moderate", 7, LATE, 5.4, 10, EVENING),
    branch("ds-dha6",     "DHA · Phase 6",            "TR · Phase 6",  "dha",        810, 690, "packed",   3,  LATE, 9.6, 13, EVENING),
    branch("ds-lalakjan", "DHA · Phase 4",            "TR · Phase 4", "dha",       720, 505, "moderate", 12, LATE, 7.3, 11, EVENING),
    branch("ds-pine",     "DHA · Phase 2",            "TR · Phase 2", "dha",        630, 670, "quiet",    16, LATE, 8.8, 8,  EVENING),
    branch("ds-dolmen",   "DHA · Phase 5",            "TR · Phase 5",   "dha",        800, 640, "moderate", 6,  { open: "10:00", close: "23:00", label: "10 am – 11 pm" }, 9.9, 12, [0, 0, 0.35, 0.45, 0.5, 0.55, 0.6, 0.6, 0.65, 0.75, 0.85, 0.85, 0.7, 0.5, 0.3, 0.1]),
    // DEMO DATA: Extraction Coffee's four branches (pitch branch)
    ...EX_BRANCHES.map(exBranch),
    // Real Lahore cafés as prototype demo data (menu prices from their public menus, Nov 2026).
    // Hours, busy patterns and tags follow the seed pattern; they are not the cafés' own.
    ...REAL.map(real),
  ];

  /* Single-branch cafés: each one is a brand with one branch (the café
     itself, same id). The brand owns the menu and the
     rules; the branch keeps its pin, hours, busy level and staff. Cups
     and payouts follow the bands above, as at Double Shot. Drip
     (Gulberg) is the main demo café.                                   */
  const SINGLE = {
    //                monogram, owner PIN, setup code, staff (two at the counter, then the manager), manager PIN, member cups a day
    drip:           ["KB", "1111", "KB-01", ["Bilal", "Hira", "Saad"], "2468", 40],
    blank:          ["MR", "2222", "MR-01", ["Sameer", "Laiba", "Junaid"], "2678", 30],
    thirdculture:   ["EC", "3333", "EC-01", ["Waqas", "Hafsa", "Nabeel"], "3678", 35],
    brewtique:      ["TF", "4444", "TF-01", ["Arham", "Mishal", "Rehan"], "4678", 25],
    housespecialty: ["QH", "5555", "QH-01", ["Ammar", "Eman", "Shahid"], "5678", 25],
    kite:           ["SP", "6666", "SP-01", ["Zain", "Anaya", "Fahad"], "6678", 35],
    artisan:        ["NC", "7777", "NC-01", ["Huzaifa", "Maham", "Adeel"], "7678", 30],
    nofilter:       ["GG", "8888", "GG-01", ["Talha", "Ayesha", "Kashif"], "8678", 30],
    retrograde:     ["BB", "1212", "BB-01", ["Hamid", "Sadia", "Moiz"], "1278", 25],
    zyah:           ["JH", "1313", "JH-01", ["Faizan", "Rameen", "Usama"], "1378", 25],
    luna:           ["WL", "1414", "WL-01", ["Danyal", "Areesha", "Bilawal"], "1478", 30],
  };
  cafes.filter((c) => c.menu).forEach((c) => {
    c.price = c.menu.find((d) => d.id === c.latte).hot; // the latte price
    const [monogram, ownerPin, setupCode, [a, b, manager], managerPin, perDay] = SINGLE[c.id];
    const brand = {
      id: c.id, name: c.name, monogram, ownerPin, executive: { name: "Brand owner", pin: ownerPin.repeat(2).slice(0, 6) }, line: c.blurb,
      menuNote: "Sample café and prices. Demo only.",
      plans: [],
      rules: { perMemberPerDay: rules.dailyLimitPerCafe, branchCupsPerDay: perDay },
      account: { label: "bank account", last4: c.id === "drip" ? "4821" : String(1000 + ((c.x * 7 + c.y) % 9000)) },
      menu: c.menu,
    };
    brands.push(brand);
    Object.assign(c, {
      brandId: brand.id, drinks: brandDrinks(brand), setupCode,
      executivePin: brand.executive.pin, // one branch: the same PIN is the owner's
      staff: [
        { id: `st_${c.id}_1`, name: a, role: "staff", pin: `${ownerPin[0]}101` },
        { id: `st_${c.id}_2`, name: b, role: "staff", pin: `${ownerPin[0]}202` },
        { id: `st_${c.id}_m`, name: manager, role: "manager", pin: managerPin },
      ],
    });
    delete c.menu;
  });
  /* LCC menu details for every partner ------------------------------------
     size: what a cup is at the counter. inPlan: false when the café keeps a
     drink out of LCC plans (members pay for it as usual; the counter shows
     it greyed, "Not in plan"). Every other drink can be had with a cup;
     above the plan's band it's "Cup + Rs X".
     mods are free and change nothing in the ledger beyond being recorded.
     extras are paid at the till at the counter price; they never touch
     cups or payouts.                                                      */
  const MODS = [
    { id: "sugar", label: "Sugar", options: ["None", "Less", "Regular", "Extra"], default: "Regular" },
    { id: "milk",  label: "Milk",  options: ["Regular", "Oat", "Almond"], default: "Regular" },
    { id: "ice",   label: "Ice",   options: ["No ice", "Less", "Regular", "Extra"], default: "Regular", icedOnly: true },
  ];
  //              extra shot, larger size (Rs, at the counter)
  const EXTRAS = { doubleshot: [200, 180], drip: [150, 120], blank: [200, 150], thirdculture: [180, 150], brewtique: [150, 100],
                   housespecialty: [150, 120], kite: [250, 200], artisan: [150, 100], nofilter: [180, 150],
                   extraction: [180, 150], retrograde: [200, 150], zyah: [200, 180], luna: [180, 150] };
  const sizeOf = (d) => (/flight/i.test(d.name) ? "3 × 4 oz" : /cortado|gibraltar|macchiato|flat white/i.test(d.name) ? "8 oz" : d.hot == null ? "16 oz" : "12 oz");
  brands.forEach((b) => {
    b.menu.forEach((d) => {
      d.size = d.size || sizeOf(d);
      d.inPlan = d.inPlan !== false;
    });
    b.mods = MODS.map((m) => ({ ...m, options: [...m.options] }));
    const [shot, larger] = EXTRAS[b.id] || [200, 150];
    b.extras = [
      { id: "extra-shot", label: "Extra shot", price: shot },
      { id: "larger",     label: "Larger size", price: larger },
    ];
  });

  // A brand that sells its own plans (Double Shot) shows in the member app as a chain: a brand page,
  // a branch picker, brand cups. Single cafés are on Explorer and My cafés.
  const isChain = (c) => { const b = brands.find((x) => x.id === c.brandId); return !!b.chain || b.plans.length > 0; };

  /* Members --------------------------------------------------------------
     Plan types:
       pass      the LCC Pass: no cups; pass-sale entries at the member price
       explorer  a cup pack (tierId = pack id): one pool, at most 2 a cycle
                 per café, 45 days, no auto-renew
       (My cafés and the Double Shot plans are retired: every seeded
       member who held one is on a cup pack now; the code still reads
       those types if a synced device sends one)
     Nobody stores a cups-left number: balances come from the ledger below.

     Mumtaz is the demo member (LCC Pass); Alina (below) is on a Classic 8
     pack. The others exist so the café view (Drip)
     can show a realistic month and every rule:
       Bilal  — Classic 16 pack, cups at several cafés this month
       Sana   — Classic 8 pack (was My cafés), 4 left
       Omar   — Explorer Starter, first visit to Drip today
       Zara   — Classic 8 pack (was My cafés), had today's pack cup
       Hamza  — Explorer Starter, no cups left                          */
  const cycleStart = startOfDay(now) - 9 * DAY; // seeded members’ month started 9 days ago
  const cycleOf = (id) => `c_${id}_seed`;

  const mumtaz = {
    id: "m_ayesha",            // internal id kept from an earlier name
    firstName: "Mumtaz",
    lastName: "Begum",
    initials: "MB",
    pronoun: "her",
    phone: "+92 300 1234567",
    area: "gulberg",
    plan: { type: "pass" },   // LCC Pass: 20% off one coffee a day (6 pass sales this month, one today)
    cycle: cycleOf("m_ayesha"),
    cycleStartedAt: daysAgo(18),
    renewsAt: daysAgo(-12),
    payment: { method: "JazzCash", last4: "4567" },
    // A member can hold more than one plan (member.extraPlans, each with its
    // own cycle); Mumtaz holds one.
    // BACKEND: subscriptions (member_id, plan, cycle, renews_at), many per member
    // BACKEND: member numbers come from a database sequence, issued once at sign-up.
    // Unique across the whole club: said at the counter as "No. 42".
    memberNo: 42,
    // visits and cafesTried are filled in from the ledger below
  };

  const demo = (id, firstName, lastName, pronoun, plan, staticCode, visits, memberNo, phone) => ({
    id, firstName, lastName, initials: `${firstName[0]}${lastName[0]}`, pronoun, plan, staticCode, visits, memberNo, phone,
    cycle: cycleOf(id), cycleStartedAt: cycleStart, renewsAt: cycleStart + 30 * DAY, memberSince: daysAgo(40 + (memberNo % 60)),
  });
  const demoMembers = [
    demo("m_bilal", "Bilal", "Ahmed",   "him", { type: "explorer", tierId: "classic16" },  "615028", { drip: 6, kite: 2, artisan: 2, blank: 2, thirdculture: 1 }, 117, "+92 321 4410117"),
    demo("m_sana",  "Sana",  "Tariq",   "her", { type: "explorer", tierId: "classic8" }, "207341", { drip: 5, blank: 2 }, 203, "+92 333 8120203"),
    demo("m_omar",  "Omar",  "Farooq",  "him", { type: "explorer", tierId: "classic8" },  "558190", { drip: 1, artisan: 2, kite: 2, brewtique: 1 }, 356, "+92 300 5520356"),
    demo("m_zara",  "Zara",  "Hussain", "her", { type: "explorer", tierId: "classic8" }, "482913", { drip: 4, thirdculture: 2 }, 418, "+92 345 2210418"),
    demo("m_hamza", "Hamza", "Iqbal",   "him", { type: "explorer", tierId: "classic8" },  "730215", { drip: 2, artisan: 2, kite: 2, nofilter: 2 }, 129, "+92 301 7730129"),
    // Double Shot demo members (counter codes), on cup packs now: Rabia Classic 8,
    // 5 left; Kamran Signature 16, had today's pack cup; Nida Classic 8, none left.
    demo("m_rabia",  "Rabia",  "Anwar",  "her", { type: "explorer", tierId: "classic8" },  "341862", {}, 233, "+92 322 4100233"),
    demo("m_kamran", "Kamran", "Butt",   "him", { type: "explorer", tierId: "signature16" }, "905417", {}, 311, "+92 300 8410311"),
    demo("m_nida",   "Nida",   "Rehman", "her", { type: "explorer", tierId: "classic8" },  "274639", {}, 447, "+92 333 4470447"),
    // A paused plan (the member paused it in the app): the counter says "Plan paused"
    demo("m_iqra",   "Iqra",   "Javed",  "her", { type: "explorer", tierId: "classic16", paused: true }, null, {}, 64, "+92 321 6400064"),
  ];

  // Small seeded PRNG. Seeded by date, so every open window builds the same month.
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const startOfToday = startOfDay(now);
  const today = new Date(startOfToday);
  const rand = mulberry32(today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate());
  const pick = (list) => list[Math.floor(rand() * list.length)];

  /* Background regulars: they fill each café’s month. No codes, so they
     can’t be redeemed in the demo; they appear in the café view’s lists
     and totals. A mix of plans gives every café some reserved cups.   */
  const REGULAR_NAMES = ["Fatima", "Usman", "Hira", "Ali", "Mahnoor", "Saad", "Iqra", "Danish", "Noor", "Ahmed", "Rida", "Faraz", "Amna", "Hassan", "Areeba", "Hamid", "Maryam", "Taimur", "Sara", "Bilquis"];
  const SURNAMES = ["Malik", "Butt", "Chaudhry", "Sheikh", "Qureshi", "Mirza", "Rana", "Javed", "Siddiqui", "Khan", "Awan", "Bajwa", "Gill", "Cheema", "Hashmi", "Raza", "Zaidi", "Nadeem", "Aslam", "Saleem"];
  const REGULAR_COUNT = 80;
  // Popularity weights for My cafés reservations
  const POPULAR = ["drip", "drip", "kite", "kite", "thirdculture", "thirdculture", "artisan", "artisan", "blank", "nofilter", "housespecialty", "brewtique"];
  const regulars = Array.from({ length: REGULAR_COUNT }, (_, i) => {
    const firstName = REGULAR_NAMES[i % REGULAR_NAMES.length];
    const id = `m_r${i}_${firstName.toLowerCase()}`;
    let plan;
    if (rand() < 0.55) {
      const u = rand();
      plan = { type: "explorer", tierId: u < 0.3 ? "classic8" : u < 0.8 ? "classic16" : "signature16" };
    } else {
      const allocation = {};
      const n = 1 + Math.floor(rand() * 3);
      while (Object.keys(allocation).length < n) allocation[pick(POPULAR)] = 2 + Math.floor(rand() * 5);
      let total = Object.values(allocation).reduce((a, b) => a + b, 0);
      const first = Object.keys(allocation)[0];
      if (total < rules.minCupsTotal) allocation[first] += rules.minCupsTotal - total;
      total = Object.values(allocation).reduce((a, b) => a + b, 0);
      // Old My cafés allocations become the nearest cup pack (same draws, so the month stays the same)
      plan = { type: "explorer", tierId: total <= 8 ? "classic8" : "classic16" };
    }
    return {
      id, firstName, lastName: SURNAMES[(i * 3 + 1) % SURNAMES.length], pronoun: "them", plan, background: true, visits: {},
      cycle: cycleOf(id), cycleStartedAt: cycleStart, renewsAt: cycleStart + 30 * DAY,
    };
  });

  const members = [mumtaz, ...demoMembers, ...regulars];

  /* Ledger ----------------------------------------------------------------
     Append-only. Every change to a member’s cups is one entry:
       { id, type: purchase|redeem|gift|expire|reward|hold|release,
         memberId, cafeId|null, cups (signed: purchase, reward and
         release +, everything else −), at, cycle }
     hold / release: a pickup order holds a cup when placed and gives it
     back if cancelled or rejected (state.js).
     Redeem entries also carry drinkId, credits and firstVisit, so the
     café’s redemption list is read straight from the ledger.
     // BACKEND: this becomes a Supabase table (ledger), insert-only.   */
  const ledger = [];
  let seq = 0;
  const tierCups = (id) => tiers.find((t) => t.id === id).cups;
  function purchase(m) {
    const at = m.cycleStartedAt;
    if (m.plan.type === "explorer") ledger.push({ id: `s${seq++}`, type: "purchase", memberId: m.id, cafeId: null, cups: tierCups(m.plan.tierId), packId: m.plan.tierId, at, cycle: m.cycle });
    else if (m.plan.type === "pass") ledger.push({ id: `s${seq++}`, type: "purchase", memberId: m.id, cafeId: null, cups: 0, pass: true, tier: "pass", price: PLAN_CONFIG.pass.price, at, cycle: m.cycle });
  }
  members.forEach(purchase);

  const cafeById = Object.fromEntries(cafes.map((c) => [c.id, c]));
  /* Who served it and how the member was found, for seeded redemptions:
     derived from the entry id, so the generated month stays the same.
     Mostly the counter team; numbers said out loud lead, then scans.   */
  const idHash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const METHODS = ["number", "number", "number", "number", "number", "scan", "scan", "scan", "code"];
  const served = (cafeId, id) => {
    const h = idHash(id);
    const staff = cafeById[cafeId].staff;
    return { branchId: cafeId, staffId: staff[h % 5 === 0 ? 2 : h % 2].id, method: METHODS[(h >>> 3) % METHODS.length] };
  };
  const drinkCredits = (cafeId, drinkId) => cafeById[cafeId].drinks.find((d) => d.id === drinkId).credits;
  function redeem(m, cafeId, drinkId, at, firstVisit = false, cycle = m.cycle) {
    const credits = drinkCredits(cafeId, drinkId);
    const id = `s${seq++}`;
    ledger.push({ id, type: "redeem", memberId: m.id, cafeId, cups: -credits, credits, drinkId, firstVisit, at, cycle, ...served(cafeId, id) });
  }
  /** A cup at a brand branch: one cup, the drink as served (hot or iced), its
      counter price and any top-up the member paid at the till. */
  const dsItem = (drinkId) => DS.menu.find((d) => d.id === drinkId);
  function brandRedeem(m, cafeId, drinkId, temp, at, firstVisit = false, cycle = m.cycle) {
    const d = dsItem(drinkId);
    const t = temp === "iced" ? (d.iced != null ? "iced" : "hot") : (d.hot != null ? "hot" : "iced");
    const price = d[t];
    const id = `s${seq++}`;
    const cover = band(tiers.find((x) => x.id === m.plan?.tierId)?.maxBand || "classic");
    ledger.push({ id, type: "redeem", memberId: m.id, cafeId, brandId: DS.id, cups: -1, credits: 1, drinkId, temp: t, price,
      topUp: Math.max(0, price - cover.maxPrice), band: cover.id, firstVisit, at, cycle, ...served(cafeId, id) });
  }
  /* The month so far, spread over every day (Dashboards fixes): the same
     number of cups as ten full days, so totals stay as they were, at a
     steadier pace with no jump when this cycle began 9 days ago. Days
     before that are an earlier pack (cycle "_prev"); they count for the
     café's month (rate step, payout) but not for anyone's balance.     */
  const SPAN = Math.max(10, today.getDate());
  const PACE = 10 / SPAN;

  /* Mumtaz’s earlier months --------------------------------------------
     She joined three months before this cycle on a Classic 16 pack a
     month (cups at Drip, Artisan Coffee Roasters and Kite), used 12 of 16
     each month, then moved to the LCC Pass when this cycle began. The Club tab
     (status, passport, badges) reads all of it from the ledger.        */
  const clockAgo = (d, h, m = 0) => startOfToday - d * DAY + (h * 60 + m) * MIN;
  const monthsBefore = (ts, n) => { const d = new Date(ts); d.setMonth(d.getMonth() - n); return d.getTime(); };
  (function mumtazHistory() {
    const plan = { drip: 6, artisan: 4, kite: 3 };
    // [day in cycle, café, drink, hour, minute]; two Artisan cups a month before 9 am
    const MONTH = [
      [1, "drip", "dr-latte", 10, 30], [3, "artisan", "ar-capp", 8, 10], [5, "drip", "dr-capp", 13, 15],
      [7, "kite", "ki-flat", 18, 20], [9, "drip", "dr-latte", 16, 40], [11, "artisan", "ar-latte", 8, 35],
      [13, "drip", "dr-capp", 11, 5], [15, "artisan", "ar-capp", 12, 30], [18, "kite", "ki-espresso", 19, 0],
      [21, "drip", "dr-latte", 15, 20], [24, "artisan", "ar-spanish", 14, 45], [27, "drip", "dr-capp", 10, 50],
    ];
    for (let k = 3; k >= 1; k--) {
      const start = startOfDay(monthsBefore(mumtaz.cycleStartedAt, k));
      const end = k === 1 ? mumtaz.cycleStartedAt : startOfDay(monthsBefore(mumtaz.cycleStartedAt, k - 1));
      const cycle = `c_m_ayesha_past${k}`;
      // Formerly My cafés (Drip 6, Artisan 4, Kite 3): one Classic 16 pack a month. seq advances
      // as before (one id per café), so later seeded ids stay the same.
      ledger.push({ id: `s${seq}`, type: "purchase", memberId: mumtaz.id, cafeId: null, cups: 16, packId: "classic16", at: start + 9 * 60 * MIN, cycle });
      seq += Object.keys(plan).length;
      MONTH.forEach(([day, cafeId, drinkId, h, m]) => {
        ledger.push({ id: `s${seq++}`, type: "redeem", memberId: mumtaz.id, cafeId, cups: -1, credits: drinkCredits(cafeId, drinkId), drinkId, firstVisit: k === 3 && day <= 7, at: start + day * DAY + (h * 60 + m) * MIN, cycle });
      });
      // The pack ended with four cups unused
      ledger.push({ id: `s${seq++}`, type: "expire", memberId: mumtaz.id, cafeId: null, cups: -4, at: end, cycle });
    }
    mumtaz.memberSince = startOfDay(monthsBefore(mumtaz.cycleStartedAt, 3));
  })();

  /* Hand-written history: earlier this cycle, before today ----------- */
  const before = (k, n) => startOfToday - Math.round(((n - k) / (n + 1)) * 8 * DAY) - 3 * 60 * MIN; // spread over the last 8 days
  const byId = Object.fromEntries(members.map((m) => [m.id, m]));
  const HISTORY = {
    m_bilal:  [["drip", "dr-capp"], ["kite", "ki-flat"], ["kite", "ki-espresso"], ["artisan", "ar-capp"], ["artisan", "ar-spanish"], ["blank", "bl-latte"], ["blank", "bl-espresso"], ["thirdculture", "tc-latte"]],
    m_sana:   [["drip", "dr-latte"], ["drip", "dr-capp"], ["blank", "bl-latte"]],
    m_omar:   [["artisan", "ar-capp"], ["artisan", "ar-latte"], ["kite", "ki-flat"], ["kite", "ki-espresso"], ["brewtique", "br-spanish"]],
    m_zara:   [["thirdculture", "tc-latte"], ["thirdculture", "tc-capp"], ["drip", "dr-latte"]],
    m_hamza:  [["drip", "dr-latte"], ["drip", "dr-capp"], ["artisan", "ar-capp"], ["artisan", "ar-latte"], ["kite", "ki-flat"], ["kite", "ki-espresso"], ["nofilter", "nf-latte"], ["nofilter", "nf-espresso"]],
  };
  Object.entries(HISTORY).forEach(([id, rows]) => rows.forEach(([cafeId, drinkId, at], k) => redeem(byId[id], cafeId, drinkId, at || before(k, rows.length))));

  /* Double Shot, this cycle. Mumtaz: one Explorer cup (Phase 6, her usual
     Iced Spanish Latte), so she has one more there this month. Rabia: 3 of 8. Kamran: 6 of 22, two of them
     at Gulberg today (the daily limit). Nida: all 8 used.                 */
  // Earlier today at h:m, or `backoff` minutes ago if that hasn't happened yet (never before midnight)
  const todayAt = (h, m, backoff) => Math.max(startOfToday + MIN, Math.min(clockAgo(0, h, m), now - backoff * MIN));
  const DS_HISTORY = {
    m_rabia:  [["ds-cantt", "ds-latte", "iced"], ["ds-cantt", "ds-americano", "hot"], ["ds-gulberg", "ds-matcha", "iced"]],
    m_kamran: [["ds-dha6", "ds-v60", "hot"], ["ds-lalakjan", "ds-cortado", "hot"], ["ds-dolmen", "ds-java-chip", "iced"], ["ds-gulberg", "ds-flat-white", "hot"], ["ds-gulberg", "ds-americano", "iced", todayAt(9, 5, 70)], ["ds-gulberg", "ds-spanish", "iced", todayAt(9, 50, 25)]],
    m_nida:   [["ds-modeltown", "ds-latte", "hot"], ["ds-modeltown", "ds-caramel", "iced"], ["ds-pine", "ds-chai", "hot"], ["ds-pine", "ds-latte", "iced"], ["ds-gulberg", "ds-mocha-101", "iced"], ["ds-gulberg", "ds-spanish", "iced"], ["ds-dha6", "ds-matcha", "iced"], ["ds-dha6", "ds-kunafa", "iced"]],
  };
  Object.entries(DS_HISTORY).forEach(([id, rows]) => {
    const seen = new Set();
    rows.forEach(([cafeId, drinkId, temp, at], k) => {
      brandRedeem(byId[id], cafeId, drinkId, temp, at || before(k, rows.length), !seen.has(cafeId));
      seen.add(cafeId);
    });
  });
  seq += 1; // Mumtaz's Double Shot row is a pass sale now (below); later seeded ids stay as they were
  seq += 3; // Mumtaz's three earlier Double Shot rows moved to Explorer; later seeded ids stay as they were

  /* Mumtaz’s LCC Pass, this month: six member coffees, one a day at
     most, one of them this morning. Each is a pass-sale entry: no cups,
     the list price and the member price she paid the café (no LCC payout).
     All cafés she already knew, plus Double Shot Phase 6 (her usual, an
     Iced Spanish Latte).                                               */
  const menuOf = (cafeId) => brands.find((b) => b.id === cafeById[cafeId].brandId).menu;
  function passSale(m, id, cafeId, drinkId, temp, at, cupNo = 1) {
    const d = menuOf(cafeId).find((x) => x.id === drinkId);
    const t = temp === "iced" ? (d.iced != null ? "iced" : "hot") : (d.hot != null ? "hot" : "iced");
    const listPrice = d[t];
    const memberPrice = Math.round(listPrice * (1 - PLAN_CONFIG.pass.discount));
    const c = cafeById[cafeId];
    ledger.push({ id, type: "pass-sale", memberId: m.id, cafeId, brandId: c.brandId, cups: 0, drinkId, temp: t, listPrice, memberPrice,
      discount: PLAN_CONFIG.pass.discount, tier: m.plan.tier === "plus" ? "plus" : "pass", cupNo, at, cycle: m.cycle, ...served(cafeId, id) });
  }
  [["s_mx_1", "kite", "ki-espresso", "hot", clockAgo(15, 18, 40)], ["s_mx_3", "drip", "dr-latte", "hot", clockAgo(14, 8, 20)],
    ["s_mx_2", "artisan", "ar-latte", "hot", clockAgo(13, 12, 15)], ["s_mx_5", "ds-dha6", "ds-spanish", "iced", clockAgo(10, 17, 40)],
    ["s_mx_4", "artisan", "ar-capp", "hot", clockAgo(6, 11, 10)], ["s_mx_6", "drip", "dr-capp", "hot", todayAt(8, 40, 90)]]
    .forEach(([id, cafeId, drinkId, temp, at]) => passSale(mumtaz, id, cafeId, drinkId, temp, at));

  /* Alina: the second demo member, on a Classic 8 cup pack (bought 12
     days ago, good for 45 days, no auto-renew): 3 used, 5 left. Switch to
     her from the presenter's Demo menu; counter code 390514.          */
  const alina = {
    id: "m_alina", firstName: "Alina", lastName: "Mirza", initials: "AM", pronoun: "her",
    phone: "+92 333 4880088", area: "dha", memberNo: 88, staticCode: "390514",
    plan: { type: "explorer", tierId: "classic8" },
    cycle: cycleOf("m_alina"), cycleStartedAt: daysAgo(12), renewsAt: daysAgo(12 - PLAN_CONFIG.packDays),
    payment: { method: "Easypaisa", last4: "0088" }, memberSince: daysAgo(12), visits: {},
  };
  members.push(alina);
  ledger.push({ id: "s_al_0", type: "purchase", memberId: alina.id, cafeId: null, cups: 8, packId: "classic8", at: alina.cycleStartedAt, cycle: alina.cycle });
  [["s_al_1", "drip", "dr-latte", clockAgo(9, 9, 15), true], ["s_al_2", "blank", "bl-latte", clockAgo(5, 16, 30), true], ["s_al_3", "thirdculture", "tc-latte", clockAgo(2, 11, 45), true]]
    .forEach(([id, cafeId, drinkId, at, firstVisit]) => {
      ledger.push({ id, type: "redeem", memberId: alina.id, cafeId, cups: -1, credits: 1, drinkId, firstVisit, at, cycle: alina.cycle, ...served(cafeId, id) });
      alina.visits[cafeId] = (alina.visits[cafeId] || 0) + 1;
    });

  /* Today’s hand-written rows at Drip (the café view’s demo café).
     Mumtaz: 1 of 2 at Drip this month. Zara: daily limit.       */
  const handToday = {
    drip: [
      { memberId: "m_zara",   drinkId: "dr-latte" },
      { memberId: "m_zara",   drinkId: "dr-capp" },
      { memberId: "m_omar",   drinkId: "dr-capp", firstVisit: true },
      { memberId: "m_bilal",  drinkId: "dr-latte" },
      { memberId: "m_sana",   drinkId: "dr-latte" },
    ],
  };

  /** n timestamps across a day’s open hours, weighted by busyByHour.
      Today: only the hours that have passed (counts stay fixed, so the
      demo looks the same at any hour; early on they bunch up).        */
  function dayTimes(cafe, dayStart, n, isToday) {
    const at = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return dayStart + (h * 60 + (m || 0)) * MIN; };
    let start = at(cafe.hours.open);
    let close = at(cafe.hours.close);
    if (close <= start) close += DAY;
    let end = isToday ? Math.min(now - 2 * MIN, close) : close;
    if (isToday && end - start < 60 * MIN) { start = Math.max(dayStart, now - 3 * 60 * MIN); end = now - 2 * MIN; }
    if (end <= start) start = end - 30 * MIN;
    const slots = [];
    let total = 0;
    for (let t = start; t < end; ) {
      const next = new Date(t); next.setMinutes(60, 0, 0);
      const stop = Math.min(end, next.getTime());
      const w = Math.max(0.08, cafe.busyByHour[new Date(t).getHours() - 8] ?? 0.1) * (stop - t);
      slots.push({ t, stop, w }); total += w; t = stop;
    }
    return Array.from({ length: n }, () => {
      let u = rand() * total;
      const slot = slots.find((s) => (u -= s.w) <= 0) || slots[slots.length - 1];
      return Math.round(slot.t + rand() * (slot.stop - slot.t));
    }).sort((a, b) => a - b);
  }

  /* Regulars’ month so far, generated under the real rules: balance,
     2 a day per café, cup packs one a day at any café.                                                         */
  (function generateMonth() {
    const left = {};      // memberId -> pool left (explorer) or { cafeId: left } (mycafes)
    const leftPrev = {};  // the same for the earlier pack (days before this cycle)
    const usedHere = {};  // memberId -> { cafeId: cups this cycle }
    regulars.forEach((m) => {
      left[m.id] = m.plan.type === "explorer" ? tierCups(m.plan.tierId) : { ...m.plan.allocation };
      leftPrev[m.id] = m.plan.type === "explorer" ? tierCups(m.plan.tierId) : { ...m.plan.allocation };
      usedHere[m.id] = {};
    });
    let L = left;
    const canUse = (m, cafeId, credits, today) => {
      if ((today[m.id]?.[cafeId] || 0) + credits > rules.dailyLimitPerCafe) return false;
      if (m.plan.type === "mycafes") return (L[m.id][cafeId] || 0) >= credits;
      // Cup packs: no per-café limit, one pack cup a day at any café
      const todayAll = Object.values(today[m.id] || {}).reduce((n, x) => n + x, 0);
      return L[m.id] >= credits && todayAll + credits <= PLAN_CONFIG.packDailyLimit;
    };
    const use = (m, cafeId, credits, today) => {
      if (m.plan.type === "mycafes") L[m.id][cafeId] -= credits; else L[m.id] -= credits;
      usedHere[m.id][cafeId] = (usedHere[m.id][cafeId] || 0) + credits;
      today[m.id] = today[m.id] || {};
      today[m.id][cafeId] = (today[m.id][cafeId] || 0) + credits;
    };
    for (let d = SPAN - 1; d >= 0; d--) {
      const dayStart = startOfToday - d * DAY;
      const isToday = d === 0;
      const prev = d > 9; // before this cycle began: an earlier pack
      L = prev ? leftPrev : left;
      const todayUse = {};
      cafes.filter((c) => !isChain(c)).forEach((cafe) => {
        const hand = isToday ? (handToday[cafe.id] || []) : [];
        const handCups = hand.reduce((n, s) => n + drinkCredits(cafe.id, s.drinkId), 0);
        // A normal day wobbles around the café’s average
        let target = Math.max(0, Math.round(cafe.avgDailyCups * PACE * (0.75 + rand() * 0.5)) - handCups);
        if (isToday) target = Math.max(0, Math.round(cafe.avgDailyCups * PACE) - handCups); // fixed, so today looks the same all day
        const oneCup = cafe.drinks.filter((x) => x.credits === 1);
        const twoCup = cafe.drinks.filter((x) => x.credits > 1);
        const rows = hand.map((s) => ({ m: byId[s.memberId], drinkId: s.drinkId, firstVisit: !!s.firstVisit }));
        let cups = 0, guard = 0;
        while (cups < target && guard++ < 400) {
          const m = pick(regulars);
          const drink = twoCup.length && rand() < 0.08 ? pick(twoCup) : pick(oneCup);
          if (!canUse(m, cafe.id, drink.credits, todayUse)) continue;
          use(m, cafe.id, drink.credits, todayUse);
          const first = !(m.visits[cafe.id] > 0) && rand() < 0.35;
          m.visits[cafe.id] = (m.visits[cafe.id] || 0) + 1;
          rows.push({ m, drinkId: drink.id, firstVisit: first });
          cups += drink.credits;
        }
        for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
        const times = dayTimes(cafe, dayStart, rows.length, isToday);
        rows.forEach((r, i) => redeem(r.m, cafe.id, r.drinkId, times[i], r.firstVisit, prev ? `${r.m.cycle}_prev` : r.m.cycle));
      });
    }
  })();

  /* Double Shot regulars: 90 members on Double Shot plans, generated under
     the real rules (cups from the brand pool, 2 a day per branch), around
     each branch's average day. Drinks weighted towards what sells.      */
  const DS_POPULAR = [
    ["ds-spanish", 10], ["ds-latte", 8], ["ds-americano", 6], ["ds-flat-white", 5], ["ds-cappuccino", 5], ["ds-caramel", 5],
    ["ds-mocha-101", 4], ["ds-matcha", 4], ["ds-caramel-f", 4], ["ds-cortado", 3], ["ds-vanilla", 3], ["ds-hazelnut", 3], ["ds-chai", 3],
    ["ds-honey", 2], ["ds-toffee-nut", 2], ["ds-dark-latte", 2], ["ds-salted-caramel", 2], ["ds-pistachio", 2], ["ds-java-chip", 2],
    ["ds-v60", 2], ["ds-choc-classic", 2], ["ds-peach-tea", 2], ["ds-espresso", 2], ["ds-kunafa", 1], ["ds-ube-latte", 1], ["ds-frosted-toffee", 1], ["ds-coconut-latte", 1],
  ];
  const DS_WEIGHT = DS_POPULAR.reduce((n, [, w]) => n + w, 0);
  const pickDrink = () => { let u = rand() * DS_WEIGHT; return (DS_POPULAR.find(([, w]) => (u -= w) <= 0) || DS_POPULAR[0])[0]; };
  const dsRegulars = Array.from({ length: 90 }, (_, i) => {
    const firstName = REGULAR_NAMES[(i * 7 + 3) % REGULAR_NAMES.length];
    const id = `m_d${i}_${firstName.toLowerCase()}`;
    const u = rand();
    // Formerly Double Shot plans: now cup packs (Signature for the bigger ones, Double Shot drinks run Signature)
    const plan = { type: "explorer", tierId: u < 0.3 ? "classic8" : u < 0.8 ? "classic16" : "signature16" };
    const m = { id, firstName, lastName: SURNAMES[(i * 7 + 5) % SURNAMES.length], pronoun: "them", plan, background: true, visits: {}, dsRegular: true,
      cycle: cycleOf(id), cycleStartedAt: cycleStart, renewsAt: cycleStart + 30 * DAY };
    members.push(m); byId[id] = m; purchase(m);
    return m;
  });
  (function generateBrandMonth() {
    const branches = cafes.filter((c) => c.brandId === DS.id);
    const leftNow = Object.fromEntries(dsRegulars.map((m) => [m.id, tierCups(m.plan.tierId)]));
    const leftPrev = Object.fromEntries(dsRegulars.map((m) => [m.id, tierCups(m.plan.tierId)]));
    for (let d = SPAN - 1; d >= 0; d--) {
      const dayStart = startOfToday - d * DAY;
      const isToday = d === 0;
      const prev = d > 9; // before this cycle began: an earlier pack
      const left = prev ? leftPrev : leftNow;
      const todayUse = {};
      branches.forEach((cafe) => {
        const target = isToday ? Math.round(cafe.avgDailyCups * PACE) : Math.round(cafe.avgDailyCups * PACE * (0.75 + rand() * 0.5));
        const rows = [];
        let guard = 0;
        while (rows.length < target && guard++ < 600) {
          const m = pick(dsRegulars);
          const k = m.id; // cup packs: one cup a day, at any branch
          if (left[m.id] < 1 || (todayUse[k] || 0) >= PLAN_CONFIG.packDailyLimit) continue;
          left[m.id] -= 1; todayUse[k] = (todayUse[k] || 0) + 1;
          const drinkId = pickDrink();
          const item = dsItem(drinkId);
          const temp = item.hot != null && item.iced != null ? (rand() < 0.55 ? "iced" : "hot") : item.hot != null ? "hot" : "iced";
          const first = !(m.visits[cafe.id] > 0);
          m.visits[cafe.id] = (m.visits[cafe.id] || 0) + 1;
          rows.push({ m, drinkId, temp, first });
        }
        const times = dayTimes(cafe, dayStart, rows.length, isToday);
        rows.forEach((r, i) => brandRedeem(r.m, cafe.id, r.drinkId, r.temp, times[i], r.first, prev ? `${r.m.cycle}_prev` : r.m.cycle));
      });
    }
  })();

  /* Earlier visits: most background members have been before (35 to 80
     days ago, in an earlier cycle), so "new faces" and "returning
     members" on the owner dashboard read like a real month. A separate
     PRNG, so the month above stays the same.                          */
  (function priorVisits() {
    const rp = mulberry32(today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate() + 99);
    const dsBranches = cafes.filter((c) => c.brandId === DS.id);
    const clubCafes = cafes.filter((c) => !isChain(c));
    [...regulars, ...dsRegulars].forEach((m, i) => {
      if (rp() > 0.72) return;
      const visits = 1 + Math.floor(rp() * 3);
      for (let k = 0; k < visits; k++) {
        const at = startOfToday - (35 + Math.floor(rp() * 45)) * DAY + (10 + Math.floor(rp() * 11)) * 60 * MIN;
        const id = `sp_${i}_${k}`;
        if (m.dsRegular) {
          const c = dsBranches[Math.floor(rp() * dsBranches.length)];
          const d = DS_POPULAR[Math.floor(rp() * DS_POPULAR.length)][0];
          const item = dsItem(d);
          const t = item.iced != null && rp() < 0.55 ? "iced" : item.hot != null ? "hot" : "iced";
          ledger.push({ id, type: "redeem", memberId: m.id, cafeId: c.id, brandId: DS.id, cups: -1, credits: 1, drinkId: d, temp: t, price: item[t],
            topUp: Math.max(0, item[t] - band("classic").maxPrice), firstVisit: false, at, cycle: `${m.cycle}_prev`, ...served(c.id, id) });
        } else {
          const own = clubCafes.map((c) => c.id);
          const c = cafeById[own[Math.floor(rp() * own.length)]];
          ledger.push({ id, type: "redeem", memberId: m.id, cafeId: c.id, cups: -1, credits: 1, drinkId: c.drinks[Math.floor(rp() * c.drinks.length)].id, firstVisit: false, at, cycle: `${m.cycle}_prev`, ...served(c.id, id) });
        }
      }
    });
  })();

  /* Pickup orders paid online, already collected this month: a few a day
     per café, from background regulars. Cup orders are in the ledger as
     ordinary redemptions; only paid orders need their own record.
     // BACKEND: rows in an orders table (status collected).            */
  const orders = [];
  (function generatePaidOrders() {
    const rnd = mulberry32(today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate() + 77);
    const monthStart = new Date(startOfToday); monthStart.setDate(1);
    const METHODS = ["JazzCash", "Easypaisa", "Card", "JazzCash"];
    let n = 0;
    cafes.forEach((cafe) => {
      const pool = cafe.brandId === DS.id ? dsRegulars : regulars;
      for (let d = SPAN - 1; d >= 0; d--) {
        const dayStart = startOfToday - d * DAY;
        if (dayStart < monthStart.getTime()) continue;
        const count = Math.round(cafe.avgDailyCups * PACE * (0.15 + rnd() * 0.3));
        const times = dayTimes(cafe, dayStart, count, d === 0).filter((t) => t < now - 15 * MIN);
        times.forEach((at) => {
          const m = pool[Math.floor(rnd() * pool.length)];
          let drinkId, temp = null, price;
          if (isChain(cafe)) {
            const menu = menuOf(cafe.id);
            const item = cafe.brandId === DS.id ? dsItem(DS_POPULAR[Math.floor(rnd() * DS_POPULAR.length)][0]) : menu[Math.floor(rnd() * menu.length)];
            temp = item.hot != null && item.iced != null ? (rnd() < 0.55 ? "iced" : "hot") : item.hot != null ? "hot" : "iced";
            drinkId = item.id; price = item[temp];
          } else {
            const dr = cafe.drinks[Math.floor(rnd() * cafe.drinks.length)];
            drinkId = dr.id; price = dr.price;
          }
          const placed = at - Math.round((8 + rnd() * 10) * MIN);
          orders.push({
            id: `so${n++}`, memberId: m.id, memberName: m.firstName, cafeId: cafe.id, brandId: cafe.brandId || null,
            drinkId, temp, price, credits: 0, topUp: 0, pay: "paid", amount: price,
            payment: { method: METHODS[Math.floor(rnd() * METHODS.length)], last4: String(1000 + Math.floor(rnd() * 9000)) },
            asap: rnd() < 0.7, pickupAt: at, status: "collected", placedAt: placed, updatedAt: at,
            times: { placed, preparing: placed + 2 * MIN, ready: at - 2 * MIN, collected: at },
          });
        });
      }
    });
  })();

  /* A Circle: Mumtaz and four friends --------------------------------
     Their week of coffee (activity), earlier visits (for passport stamps
     and badges), three past rounds in three weeks running (the streak)
     and one round called for later today. Faraz hides which branch.
     Entries have fixed ids so acknowledgements can point at them.      */
  const circleMember = (id, firstName, lastName, plan, memberNo, months) => {
    const m = { id, firstName, lastName, initials: `${firstName[0]}${lastName[0]}`, pronoun: "them", plan, background: true, visits: {},
      memberNo, memberSince: daysAgo(30 * months), cycle: cycleOf(id), cycleStartedAt: cycleStart, renewsAt: cycleStart + 30 * DAY };
    members.push(m); byId[id] = m; purchase(m);
    return m;
  };
  const hira    = circleMember("m_c_hira",    "Hira",    "Khalid", { type: "explorer", tierId: "classic16" }, 58, 7);
  const usman   = circleMember("m_c_usman",   "Usman",   "Aslam",  { type: "explorer", tierId: "classic16" }, 144, 6);
  const mahnoor = circleMember("m_c_mahnoor", "Mahnoor", "Sheikh", { type: "explorer", tierId: "classic16" }, 238, 5);
  const faraz   = circleMember("m_c_faraz",   "Faraz",   "Malik",  { type: "explorer", tierId: "classic8" }, 312, 4);
  faraz.privacy = { share: true, hideBranch: true };
  mumtaz.privacy = { share: true, hideBranch: false };
  const circleCup = (key, m, cafeId, drinkId, at, temp = "hot", prev = false) => {
    const cyc = prev ? `${m.cycle}_prev` : m.cycle;
    const first = !(m.visits[cafeId] > 0);
    m.visits[cafeId] = (m.visits[cafeId] || 0) + 1;
    if (isChain(cafeById[cafeId])) {
      const d = dsItem(drinkId);
      const t = temp === "iced" ? (d.iced != null ? "iced" : "hot") : (d.hot != null ? "hot" : "iced");
      ledger.push({ id: `sc_${key}`, type: "redeem", memberId: m.id, cafeId, brandId: DS.id, cups: -1, credits: 1, drinkId, temp: t, price: d[t],
        topUp: Math.max(0, d[t] - band("classic").maxPrice), firstVisit: first, at, cycle: cyc });
    } else {
      const credits = drinkCredits(cafeId, drinkId);
      ledger.push({ id: `sc_${key}`, type: "redeem", memberId: m.id, cafeId, cups: -credits, credits, drinkId, firstVisit: first, at, cycle: cyc });
    }
  };
  // Earlier months (lifetime: stamps and badges)
  [["drip", "dr-latte"], ["kite", null], ["artisan", null], ["thirdculture", "tc-latte"]].forEach(([c, d], i) =>
    circleCup(`mah_old${i}`, mahnoor, c, d || cafeById[c].drinks[0].id, daysAgo(40 + i * 6, 600), "hot", true));
  [["drip", "dr-capp"], ["artisan", null], ["nofilter", null], ["blank", "bl-latte"], ["housespecialty", null]].forEach(([c, d], i) =>
    circleCup(`usm_old${i}`, usman, c, d || cafeById[c].drinks[0].id, daysAgo(35 + i * 5, 500), "hot", true));
  ["ds-gulberg", "ds-dha6", "ds-pine"].forEach((c, i) => circleCup(`hir_old${i}`, hira, c, "ds-spanish", daysAgo(30 + i * 4, 700), "iced", true));
  ["ds-cantt", "ds-dolmen"].forEach((c, i) => circleCup(`far_old${i}`, faraz, c, "ds-americano", daysAgo(33 + i * 3, 800), "hot", true));
  // Past rounds, a week apart: 21, 14 and 7 days ago (the streak)
  circleCup("r3_usm", usman, "drip", "dr-latte", clockAgo(21, 18, 10), "hot", true);
  circleCup("r3_mah", mahnoor, "drip", "dr-capp", clockAgo(21, 18, 20), "hot", true);
  circleCup("r2_hir", hira, "ds-gulberg", "ds-matcha", clockAgo(14, 17, 10), "iced", true);
  circleCup("r2_far", faraz, "ds-gulberg", "ds-latte", clockAgo(14, 17, 25), "hot", true);
  circleCup("r1_usm", usman, "thirdculture", "tc-capp", clockAgo(7, 17, 5));
  circleCup("r1_mah", mahnoor, "thirdculture", "tc-latte", clockAgo(7, 17, 15));
  // This week
  circleCup("hir_1", hira, "ds-pine", "ds-flat-white", daysAgo(5, 200));
  circleCup("hir_2", hira, "ds-gulberg", "ds-spanish", daysAgo(2, 300), "iced");
  circleCup("hir_3", hira, "ds-dha6", "ds-matcha", minsAgo(120), "iced");
  circleCup("usm_1", usman, "nofilter", cafeById.nofilter.drinks[0].id, daysAgo(6, 100));
  circleCup("usm_2", usman, "artisan", cafeById.artisan.drinks[0].id, daysAgo(3, 240));
  circleCup("usm_3", usman, "brewtique", "br-spanish", daysAgo(1, 90));
  circleCup("mah_1", mahnoor, "kite", cafeById.kite.drinks[0].id, daysAgo(3, 420));
  circleCup("mah_2", mahnoor, "blank", "bl-latte", minsAgo(250)); // fifth café: a new stamp and the Explorer badge
  circleCup("far_1", faraz, "ds-cantt", "ds-cortado", daysAgo(4, 330));
  circleCup("far_2", faraz, "ds-dolmen", "ds-caramel-f", daysAgo(1, 200), "iced");

  const circleSince = daysAgo(60);
  const nextRoundAt = (() => {
    const five = startOfToday + 17 * 60 * MIN;
    const soon = Math.ceil((now + 2 * 60 * MIN) / (60 * MIN)) * 60 * MIN;
    return Math.max(five, soon);
  })();
  const circles = [{
    id: "circle-gulberg", name: "The Gulberg Circle", hostId: mumtaz.id, createdAt: circleSince, updatedAt: 0,
    members: {
      [mumtaz.id]: { joinedAt: circleSince },
      [hira.id]: { joinedAt: circleSince + 2 * 60 * MIN },
      [usman.id]: { joinedAt: circleSince + DAY },
      [mahnoor.id]: { joinedAt: circleSince + 3 * DAY },
      [faraz.id]: { joinedAt: daysAgo(25) },
    },
  }];
  const answer = (going, at) => ({ going, at });
  const rounds = [
    { id: "round-drip", circleId: "circle-gulberg", callerId: usman.id, cafeId: "drip", at: clockAgo(21, 18, 0), createdAt: clockAgo(21, 11, 0), updatedAt: 0, groupId: null,
      answers: { [usman.id]: answer(true, clockAgo(21, 11, 0)), [mahnoor.id]: answer(true, clockAgo(21, 12, 0)), [hira.id]: answer(false, clockAgo(21, 13, 0)) } },
    { id: "round-ds-gulberg", circleId: "circle-gulberg", callerId: hira.id, cafeId: "ds-gulberg", at: clockAgo(14, 17, 0), createdAt: clockAgo(14, 10, 0), updatedAt: 0, groupId: null,
      answers: { [hira.id]: answer(true, clockAgo(14, 10, 0)), [faraz.id]: answer(true, clockAgo(14, 12, 30)), [mumtaz.id]: answer(false, clockAgo(14, 13, 0)) } },
    { id: "round-thirdculture", circleId: "circle-gulberg", callerId: mahnoor.id, cafeId: "thirdculture", at: clockAgo(7, 17, 0), createdAt: clockAgo(7, 9, 0), updatedAt: 0, groupId: null,
      answers: { [mahnoor.id]: answer(true, clockAgo(7, 9, 0)), [usman.id]: answer(true, clockAgo(7, 9, 40)), [faraz.id]: answer(false, clockAgo(7, 11, 0)) } },
    { id: "round-today", circleId: "circle-gulberg", callerId: hira.id, cafeId: "ds-dha6", at: nextRoundAt, createdAt: minsAgo(55), updatedAt: 0, groupId: null,
      answers: { [hira.id]: answer(true, minsAgo(55)), [faraz.id]: answer(true, minsAgo(40)), [usman.id]: answer(false, minsAgo(25)) } },
  ];
  // One quiet acknowledgement per member per entry: key -> memberId -> at
  const acks = {
    "e:sc_hir_3": { [usman.id]: minsAgo(100), [mahnoor.id]: minsAgo(80) },
    "s:m_c_mahnoor:blank": { [hira.id]: minsAgo(200) },
    "b:m_c_mahnoor:explorer": { [faraz.id]: minsAgo(190), [hira.id]: minsAgo(185) },
    "e:sc_usm_3": { [faraz.id]: daysAgo(1, 30) },
  };

  /* LCC Pass regulars (Café pass 2): 60 background members on the Pass,
     with pass sales this calendar month, one a day at most. Drip is
     topped up to about 143 member cups this month (under the 200 step) and
     Double Shot Gulberg to about 236 (past it); every other branch gets a
     few. About half had a pass coffee 35 to 70 days ago at their home café,
     so "New customers this month" reads true. A separate PRNG keeps the
     rest of the seed as it was.                                        */
  (function passRegulars() {
    const prng = mulberry32(today.getFullYear() * 1000 + today.getMonth() * 31 + 7);
    const monthStart = (() => { const d = new Date(startOfToday); d.setDate(1); return d.getTime(); })();
    const passMembers = Array.from({ length: 60 }, (_, i) => {
      const firstName = REGULAR_NAMES[(i * 7 + 3) % REGULAR_NAMES.length];
      const id = `m_ps${i}_${firstName.toLowerCase()}`;
      const home = cafes[Math.floor(prng() * cafes.length)].id;
      const m = { id, firstName, lastName: SURNAMES[(i * 5 + 2) % SURNAMES.length], pronoun: "them", plan: { type: "pass" }, background: true, visits: {}, home,
        cycle: cycleOf(id), cycleStartedAt: monthStart, renewsAt: monthStart + 30 * DAY };
      members.push(m);
      ledger.push({ id: `sp_${i}_buy`, type: "purchase", memberId: id, cafeId: null, cups: 0, pass: true, price: PLAN_CONFIG.pass.price, at: monthStart + 9 * 60 * MIN, cycle: m.cycle });
      if (prng() < 0.5) {
        const d = menuOf(home)[0];
        const at = startOfToday - (35 + Math.floor(prng() * 35)) * DAY + 13 * 60 * MIN;
        const lp = d.hot ?? d.iced;
        ledger.push({ id: `sp_${i}_prev`, type: "pass-sale", memberId: id, cafeId: home, brandId: cafeById[home].brandId, cups: 0, drinkId: d.id, temp: d.hot != null ? "hot" : "iced",
          listPrice: lp, memberPrice: Math.round(lp * (1 - PLAN_CONFIG.pass.discount)), discount: PLAN_CONFIG.pass.discount, at, cycle: `${m.cycle}_prev`, ...served(home, `sp_${i}_prev`) });
      }
      return m;
    });
    // Danish: a named Pass member for the counter demo (code 552310, LCC 150),
    // three pass coffees this month, none today, so "available" can be shown
    const danish = { id: "m_danish", firstName: "Danish", lastName: "Hashmi", initials: "DH", pronoun: "him", phone: "+92 321 5550150", area: "gulberg",
      memberNo: 150, staticCode: "552310", plan: { type: "pass" }, visits: {}, cycle: cycleOf("m_danish"), cycleStartedAt: daysAgo(11), renewsAt: daysAgo(11 - 30), memberSince: daysAgo(11) };
    members.push(danish);
    ledger.push({ id: "sp_dh_buy", type: "purchase", memberId: danish.id, cafeId: null, cups: 0, pass: true, price: PLAN_CONFIG.pass.price, at: danish.cycleStartedAt, cycle: danish.cycle });
    [["sp_dh_1", "drip", "dr-latte", "hot", clockAgo(9, 9, 10)], ["sp_dh_2", "ds-gulberg", "ds-spanish", "iced", clockAgo(5, 17, 30)], ["sp_dh_3", "drip", "dr-capp", "hot", clockAgo(2, 8, 50)]]
      .forEach(([id, cafeId, drinkId, temp, at]) => { passSale(danish, id, cafeId, drinkId, temp, at); danish.visits[cafeId] = (danish.visits[cafeId] || 0) + 1; });
    /* One named member for each state the counter can show (Static pass):
       Ayaan, LCC Pass Plus, had his first coffee at Drip 5 minutes
       ago, so 1 is left today (same visit only); Hassan used his Pass this
       morning at Double Shot Gulberg; Sara's Pass ended 5 days ago; Taimur
       is suspended. Danish (above) has today's coffee available. Phones end
       0160, 0162, 0171, 0168 (asked when the number is typed). */
    const passDemo = (id, firstName, lastName, pronoun, memberNo, phone, tier, started, extra = {}) => {
      const m = { id, firstName, lastName, initials: `${firstName[0]}${lastName[0]}`, pronoun, phone, area: "gulberg", memberNo,
        plan: { type: "pass", ...(tier === "plus" ? { tier: "plus" } : {}) }, visits: {}, cycle: cycleOf(id), cycleStartedAt: daysAgo(started),
        renewsAt: daysAgo(started - 30), memberSince: daysAgo(started + 20), ...extra };
      members.push(m);
      const T = PLAN_CONFIG[tier];
      ledger.push({ id: `${id}_buy`, type: "purchase", memberId: id, cafeId: null, cups: 0, pass: true, tier, price: T.price, at: m.cycleStartedAt, cycle: m.cycle });
      return m;
    };
    const ayaan = passDemo("m_ayaan", "Ayaan", "Qureshi", "him", 160, "+92 300 4410160", "plus", 9);
    const hassan = passDemo("m_hassan", "Hassan", "Raza", "him", 162, "+92 333 2280162", "pass", 14);
    passDemo("m_sara", "Sara", "Malik", "her", 171, "+92 321 7730171", "pass", 35);
    passDemo("m_taimur", "Taimur", "Bajwa", "him", 168, "+92 345 6610168", "pass", 6, { suspended: true, suspendedAt: daysAgo(1) });
    [[ayaan, "sp_ay_1", "ds-gulberg", "ds-spanish", "iced", clockAgo(4, 17, 10), 1], [ayaan, "sp_ay_2", "ds-gulberg", "ds-americano", "hot", clockAgo(4, 17, 12), 2],
      [ayaan, "sp_ay_3", "drip", "dr-latte", "hot", minsAgo(5), 1],
      [hassan, "sp_hr_1", "drip", "dr-capp", "hot", clockAgo(3, 9, 0), 1], [hassan, "sp_hr_2", "ds-gulberg", "ds-spanish", "iced", todayAt(9, 15, 45), 1]]
      .forEach(([m, id, cafeId, drinkId, temp, at, cupNo]) => { passSale(m, id, cafeId, drinkId, temp, at, cupNo); m.visits[cafeId] = (m.visits[cafeId] || 0) + 1; });
    const busy = new Set(); // "memberId|day": one pass coffee a day
    [mumtaz].forEach((m) => ledger.filter((e) => e.memberId === m.id && e.type === "pass-sale").forEach((e) => busy.add(`${m.id}|${startOfDay(e.at)}`)));
    const days = [];
    for (let t = startOfDay(monthStart); t <= startOfToday; t += DAY) days.push(startOfDay(t + 2 * 60 * MIN));
    const thisMonth = (cafeId) => ledger.filter((e) => e.cafeId === cafeId && e.at >= monthStart && (e.type === "redeem" || e.type === "pass-sale") && !e.undone).reduce((k, e) => k + (e.credits || 1), 0);
    let n = 0;
    function addSales(cafeId, count) {
      const menu = menuOf(cafeId);
      for (let k = 0; k < count; k++) {
        const day = days[Math.floor(prng() * days.length)];
        let at = day + Math.round((9 + prng() * 11) * 60) * MIN;
        if (at > now - 5 * MIN) at = Math.max(day + 8 * 60 * MIN, now - (6 + Math.floor(prng() * 120)) * MIN);
        if (at > now - 5 * MIN) continue;
        const start = Math.floor(prng() * passMembers.length);
        const m = [...Array(passMembers.length).keys()].map((j) => passMembers[(start + j) % passMembers.length]).find((x) => !busy.has(`${x.id}|${startOfDay(at)}`));
        if (!m) continue;
        busy.add(`${m.id}|${startOfDay(at)}`);
        const d = menu[Math.floor(prng() * menu.length)];
        const temp = d.hot != null && (d.iced == null || prng() < 0.6) ? "hot" : "iced";
        const id = `sp_s${n++}`;
        const listPrice = d[temp];
        ledger.push({ id, type: "pass-sale", memberId: m.id, cafeId, brandId: cafeById[cafeId].brandId, cups: 0, drinkId: d.id, temp, listPrice,
          memberPrice: Math.round(listPrice * (1 - PLAN_CONFIG.pass.discount)), discount: PLAN_CONFIG.pass.discount, at, cycle: m.cycle, ...served(cafeId, id) });
      }
    }
    // DEMO DATA: Extraction Coffee's month, Pass cups only (78 across the branches, most at Gulberg)
    const TARGETS = { drip: 143, "ds-gulberg": 236, "ex-gulberg": 40, "ex-dha3": 12, "ex-dha6": 10, "ex-cantt": 8, "ex-legends": 8 };
    cafes.forEach((c, i) => addSales(c.id, TARGETS[c.id] ? Math.max(0, TARGETS[c.id] - thisMonth(c.id)) : 6 + (i % 5) * 3));
  })();

  /* Earlier history at each café (Payout pass): most background members
     who came to a café this month had been there before (one coffee 3 to
     48 days before the month began, in an earlier cycle), so "New
     customers this month" is about a fifth of the members who came, as in
     a real month. Demo and Circle members are left exactly as they are.
     A separate PRNG keeps the rest of the seed unchanged.               */
  (function earlierHistory() {
    const rh = mulberry32(today.getFullYear() * 100 + today.getMonth() + 4242);
    const monthStart = (() => { const d = new Date(startOfToday); d.setDate(1); return d.getTime(); })();
    const byMember = {};
    members.forEach((m) => { byMember[m.id] = m; });
    const coffee = (e) => (e.type === "redeem" || e.type === "pass-sale") && !e.undone;
    let n = 0;
    cafes.forEach((c) => {
      const before = new Set(ledger.filter((e) => coffee(e) && e.cafeId === c.id && e.at < monthStart).map((e) => e.memberId));
      const came = [...new Set(ledger.filter((e) => coffee(e) && e.cafeId === c.id && e.at >= monthStart).map((e) => e.memberId))];
      came.forEach((id) => {
        const m = byMember[id];
        if (!m?.background || id.startsWith("m_c_") || before.has(id) || rh() > (c.demo ? 0.66 : 0.84)) return; // Extraction (demo): about a third are new customers
        const menu = menuOf(c.id);
        const d = menu[Math.floor(rh() * menu.length)];
        const temp = d.hot != null ? "hot" : "iced";
        const price = d[temp];
        const at = monthStart - (3 + Math.floor(rh() * 45)) * DAY + (10 + Math.floor(rh() * 10)) * 60 * MIN;
        const eid = `sh_${n++}`;
        const common = { id: eid, memberId: id, cafeId: c.id, brandId: c.brandId, drinkId: d.id, temp, at, cycle: `${m.cycle}_prev`, firstVisit: true, ...served(c.id, eid) };
        if (m.plan.type === "pass") ledger.push({ ...common, type: "pass-sale", cups: 0, listPrice: price, memberPrice: Math.round(price * (1 - PLAN_CONFIG.pass.discount)), discount: PLAN_CONFIG.pass.discount });
        else ledger.push({ ...common, type: "redeem", cups: -1, credits: 1, price, topUp: Math.max(0, price - band("classic").maxPrice), band: "classic" });
      });
    });
  })();

  /* DEMO DATA: tickets for Extraction's gatherings (Community-first pass).
     Background members hold the seeded seats (a ticket ledger entry each,
     cups 0). The past Pour-over evening has every ticket checked in (an
     event-cup entry, paid to the café at coffeeValue); 11 of its guests had
     never had a coffee at Extraction, and a few of those (up to 4, Pass
     members) have been back for a member coffee since. A separate PRNG keeps the rest of the seed unchanged. */
  (function gatheringTickets() {
    const rg = mulberry32(today.getFullYear() * 10 + today.getMonth() + 77);
    const exIds = new Set(cafes.filter((c) => c.brandId === EX.id).map((c) => c.id));
    const coffee = (e) => (e.type === "redeem" || e.type === "pass-sale") && !e.undone;
    const exVisitors = new Set(ledger.filter((e) => coffee(e) && exIds.has(e.cafeId)).map((e) => e.memberId));
    const pool = members.filter((m) => m.background && m.plan && !m.id.startsWith("m_c_"));
    const fresh = pool.filter((m) => !exVisitors.has(m.id));
    const known = pool.filter((m) => exVisitors.has(m.id));
    const used = new Set();
    const take = (list, n) => {
      const out = [];
      for (let guard = 0; out.length < n && guard < 5000; guard++) {
        const m = list[Math.floor(rg() * list.length)];
        if (m && !used.has(m.id)) { used.add(m.id); out.push(m); }
      }
      return out;
    };
    let t = 0;
    const ticket = (g, m, at) => {
      const id = `tk_seed_${t++}`;
      ledger.push({ id, type: "ticket", memberId: m.id, cafeId: g.cafeId, branchId: g.cafeId, brandId: g.brandId, gatheringId: g.id, cups: 0,
        price: g.price, payment: { method: ["JazzCash", "Easypaisa", "Card"][t % 3], last4: String(1000 + Math.floor(rg() * 8999)) }, at, cycle: m.cycle });
      return id;
    };
    EX.gatherings.forEach((g) => {
      used.clear();
      const past = g.at < now;
      // The past evening: 11 new faces, the rest regulars. Upcoming ones: a mix.
      let backs = 0;
      const guests = past ? [...take(fresh, 11), ...take(known, g.seatsTaken - 11)] : [...take(fresh, Math.ceil(g.seatsTaken / 2)), ...take(known, Math.floor(g.seatsTaken / 2))];
      guests.forEach((m, i) => {
        const bookedAt = Math.min(now - 30 * MIN, g.at - (2 + Math.floor(rg() * 9)) * DAY + i * 37 * MIN);
        const tid = ticket(g, m, bookedAt);
        if (!past) return;
        const at = g.at - 10 * MIN + i * 2 * MIN;
        ledger.push({ id: `ec_${tid}`, type: "event-cup", memberId: m.id, cafeId: g.cafeId, branchId: g.cafeId, brandId: g.brandId, gatheringId: g.id, ticketId: tid,
          cups: 0, value: g.coffeeValue, staffId: cafeById[g.cafeId].staff[i % 2].id, at, cycle: m.cycle });
        // Four of the new faces came back for a member coffee since (Pass members, one a day)
        if (i < 11 && m.plan.type === "pass" && backs < 4) {
          const back = Math.min(now - 60 * MIN, g.at + (1 + (i % 3)) * DAY + 3 * 60 * MIN);
          const day = startOfDay(back);
          if (ledger.some((e) => e.memberId === m.id && e.type === "pass-sale" && startOfDay(e.at) === day)) return;
          const d = EX.menu.find((x) => x.id === "ex-latte");
          const eid = `sp_ev_${i}`;
          backs += 1;
          ledger.push({ id: eid, type: "pass-sale", memberId: m.id, cafeId: g.cafeId, brandId: g.brandId, cups: 0, drinkId: d.id, temp: "hot", listPrice: d.hot,
            memberPrice: Math.round(d.hot * (1 - EX.memberOffer.percent / 100)), discount: EX.memberOffer.percent / 100, at: back, cycle: m.cycle, ...served(g.cafeId, eid) });
        }
      });
    });
  })();

  ledger.sort((a, b) => a.at - b.at);

  // Mumtaz’s lifetime visits per café (café-detail loyalty), straight from her ledger
  mumtaz.visits = {};
  ledger.filter((e) => e.memberId === mumtaz.id && (e.type === "redeem" || e.type === "pass-sale")).forEach((e) => { mumtaz.visits[e.cafeId] = (mumtaz.visits[e.cafeId] || 0) + 1; });
  mumtaz.cafesTried = Object.keys(mumtaz.visits);

  /* The club ---------------------------------------------------------------
     Status, passport and badges are earned by use and computed from the
     ledger in state.js (select.club). Only the rules live here.         */
  const saturdayFrom = (ts, dir) => { const d = new Date(startOfDay(ts)); while (d.getDay() !== 6) d.setDate(d.getDate() + dir); return d.getTime(); };
  const club = {
    foundingLimit: 500,         // the first 500 member numbers are Founding Members
    membersIssued: 486,         // the next new member gets No. 0487. BACKEND: a sequence
    // Complimentary cup when the passport reaches these counts ("all" = every partner café)
    passportRewards: [5, "all"],
    levels: [
      { id: "member",      name: "Member",      plural: "Members",      cups: 0,   cafes: 0,  line: "Everyone starts here." },
      { id: "local",       name: "Local",       plural: "Locals",       cups: 30,  cafes: 0,  line: "30 cups with the club." },
      { id: "connoisseur", name: "Connoisseur", plural: "Connoisseurs", cups: 100, cafes: 10, line: null }, // 10 cafés, or every partner café while there are fewer (line is written in select.club)
    ],
    // metric: cups | founding | cafes | morning (cups before 9 am) | area:<id>; goal "all" = every partner café
    badges: [
      { id: "first-cup",  name: "First cup",       how: "Have your first cup with the club.",   metric: "cups",         goal: 1 },
      { id: "founding",   name: "Founding Member", how: "One of the first 500 members.",        metric: "founding",     goal: 1 },
      { id: "explorer",   name: "Explorer",        how: "Have a cup at 5 different cafés.",     metric: "cafes",        goal: 5 },
      { id: "all-lahore", name: "All of Lahore",   how: "Have a cup at every partner café.",    metric: "cafes",        goal: "all" },
      { id: "morning",    name: "Morning person",  how: "10 cups before 9 am.",                 metric: "morning",      goal: 10 },
      { id: "gulberg",    name: "Gulberg local",   how: "10 cups at cafés in Gulberg.",         metric: "area:gulberg", goal: 10 },
      { id: "dha",        name: "DHA local",       how: "10 cups at cafés in DHA.",             metric: "area:dha",     goal: 10 },
      { id: "familiar",   name: "Familiar face",   how: "50 cups with the club.",               metric: "cups",         goal: 50 },
      { id: "first-light", name: "First light",    how: "30 cups before 9 am.",                 metric: "morning",      goal: 30 },
    ],
    // Funded by each café, not by plans. for: local (Local and up) | connoisseur | founding
    perks: [
      { id: "drip-shot",      cafeId: "drip",     for: "local",       text: "An extra shot in any drink, on the house" },
      { id: "drip-pastry",    cafeId: "drip",     for: "connoisseur", text: "A complimentary pastry with your coffee, once a week" },
      { id: "artisan-shot",   cafeId: "artisan",  for: "local",       text: "An extra shot in any drink, on the house" },
      { id: "thirdculture-size", cafeId: "thirdculture", for: "local",  text: "A larger size at the regular price before 10 am" },
      { id: "kite-pastry",    cafeId: "kite",     for: "connoisseur", text: "A complimentary pastry with your coffee, once a week" },
      { id: "blank-anniversary", cafeId: "blank", for: "founding",    text: "A complimentary drink on your club anniversary" },
    ],
    // BACKEND: gatherings and RSVPs become tables (gatherings, rsvps); seats are enforced server-side
    gatherings: [
      {
        id: "gather-blank-cupping",
        kind: "Club morning",
        title: "Tasting morning at Maple Roastery",
        cafeId: "blank",
        at: saturdayFrom(now + 14 * DAY, 1) + 9 * 60 * MIN,
        seats: 30,
        taken: 19,                // RSVPs before this session
        priorityDays: 7,          // Founding Members and Connoisseurs book first; everyone else from a week before
        line: "A morning tasting for members, side by side. Tea and something baked after.",
      },
      {
        id: "gather-kite-brew",
        kind: "Club evening",
        title: "Brew bar at Slow Pour",
        cafeId: "kite",
        at: saturdayFrom(now - 14 * DAY, -1) + 18 * 60 * MIN,
        seats: 24,
        came: 22,
        line: "Three brew methods, one coffee, and a long argument about which was best.",
      },
      {
        // By invitation only: 1,500 Beans (see beans.rewards). Not listed under Gatherings.
        id: "gather-members-evening",
        kind: "Members’ evening",
        title: "An evening at Noon Café",
        cafeId: "artisan",
        at: saturdayFrom(now + 21 * DAY, 1) + 19 * 60 * MIN,
        seats: 20,
        taken: 7,
        priorityDays: 0,
        inviteOnly: true,
        line: "A late tasting for members, a small plate menu, and the room to ourselves.",
      },
    ],
  };

  /* Beans: points for using the club. All the rules in one place;
     state.js derives every balance from the ledger and orders.        */
  const beans = {
    launchedAt: new Date(new Date(startOfToday).setDate(1)).getTime(), // Beans count from the 1st of this month
    perDrink: 10,          // each drink redeemed at the counter, or collected as a pickup order
    referral: 100,         // each, for the member and their friend, after the friend's first plan or paid order
    hostPerFriend: 5,      // group orders: extra for the host, per friend who joins the table
    roundAttend: 5,        // Circles: extra for everyone who comes to a round (said yes, and had a drink there)
    groupJoinMinutes: 10,  // friends add their drink within this window
    rewards: [
      { id: "drink",   beans: 500, short: "a complimentary drink", title: "A complimentary drink",        line: "Any Classic drink, added to your cups.", cups: 1 },
      { id: "guest",   beans: 900, short: "drinks for two",        title: "Drinks for you and a guest",   line: "Two complimentary drinks, added to your cups.", cups: 2 },
      { id: "evening", beans: 1500, short: "a members’ evening",    title: "A members’ evening",           line: "An invitation to the next members’ evening, with a seat kept for you.", gatheringId: "gather-members-evening" },
    ],
  };

  /* Referrals: one friend of Mumtaz's has bought a plan (Rewarded), one
     has joined but not yet bought anything (Joined).                  */
  dsRegulars[11].invitedBy = mumtaz.id;
  members.push({
    id: "m_saad_r", firstName: "Saad", lastName: "R.", pronoun: "them", plan: null, background: true, visits: {},
    invitedBy: mumtaz.id, memberNo: 471, memberSince: daysAgo(2, 140), cycle: cycleOf("m_saad_r"), cycleStartedAt: daysAgo(2, 140), renewsAt: daysAgo(2, 140) + 30 * DAY,
  });

  /* Accounts pass: a free account (signed up, chose "Not now"). No plan,
     no membership number, nothing in the ledger. Demo menu: "Sana: free
     account". Sign in again with 0300 5550188 to land here.            */
  members.push({
    id: "m_sana_free", firstName: "Sana", lastName: "Malik", pronoun: "her", plan: null, free: true, visits: {}, cafesTried: [],
    phone: "+92 300 5550188", memberSince: daysAgo(12, 140), cycle: cycleOf("m_sana_free"), cycleStartedAt: daysAgo(12, 140), renewsAt: daysAgo(12, 140) + 30 * DAY,
  });

  /* Payout history per branch ---------------------------------------------
     The last three months, newest first, paid on the 5th of the next
     month. Brands with several branches are paid to one account; the
     statement splits by branch. Staff, rules and setup codes live on the
     brand and branch objects above.
     // BACKEND: payouts table (branch_id, month, cups, amount, paid_at)  */
  const monthStart = (n) => { const d = new Date(startOfToday); d.setDate(1); d.setMonth(d.getMonth() - n); return d.getTime(); };
  // Rs a cup paid in earlier months: 70% (the first rate step) of each branch's average capped price
  const DS_AVG_PAYOUT = [497, 492, 494, 501, 495, 490, 503];
  const CLUB_AVG_PAYOUT = 455;
  const KILN_CUPS = [248, 231, 204];
  const partner = {};
  cafes.forEach((c) => {
    const i = cafes.filter((x) => x.brandId === c.brandId).indexOf(c);
    partner[c.id] = {
      payoutDay: 5,
      payouts: [1, 2, 3].map((k) => {
        const cups = c.id === "drip" ? KILN_CUPS[k - 1] : Math.round(c.avgDailyCups * 30 * (1.02 - k * 0.11));
        const perCup = c.brandId === DS.id ? DS_AVG_PAYOUT[i] : CLUB_AVG_PAYOUT;
        return { month: monthStart(k), cups, amount: cups * perCup, paidAt: monthStart(k - 1) + 4 * DAY };
      }),
    };
  });

  // What a member cup can cover; each café ticks its own
  const drinkCategories = [
    { id: "espresso", name: "Espresso and americano" },
    { id: "milk",     name: "Milk drinks: latte, flat white, cortado" },
    { id: "filter",   name: "Filter and pour-over" },
    { id: "tea",      name: "Chai and tea" },
    { id: "cold",     name: "Cold drinks" },
  ];

  /* Every member has a club-wide number (unique; said "No. 42"), initials
     for the avatar, and a phone (the counter can match its last 4 digits).
     Background members get numbers no one else holds, in a fixed order. */
  (function numberEveryone() {
    const taken = new Set(members.filter((m) => m.memberNo).map((m) => m.memberNo));
    const rnd = mulberry32(4242);
    const free = Array.from({ length: club.membersIssued }, (_, i) => i + 1).filter((n) => !taken.has(n));
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
    const PREFIX = ["300", "301", "321", "322", "331", "333", "345", "302"];
    members.forEach((m, i) => {
      if (!m.memberNo && !m.free) m.memberNo = free.shift(); // free accounts get a number only with the Pass
      if (!m.initials) m.initials = `${m.firstName[0]}${(m.lastName || "")[0] || ""}`.toUpperCase();
      if (!m.phone) m.phone = `+92 ${PREFIX[i % PREFIX.length]} ${String(1000000 + Math.floor(rnd() * 8999999)).slice(0, 7)}`;
      if (!m.memberSince) m.memberSince = daysAgo(20 + Math.floor(rnd() * 200));
    });
  })();

  /* Photos (Explore pass): a local image path per café id, null until real
     photos exist (Explore then shows a Stone block of the same size).
     Gatherings carry their own photo field above. No remote images. */
  const PHOTOS = {};
  cafes.forEach((c) => { c.photo = PHOTOS[c.id] || null; });
  comingSoon.forEach((c) => { c.photo = PHOTOS[c.id] || null; });

  /* Sample names pass: every café but Extraction Coffee has an invented
     name, monogram, branch names, setup codes and menu note everywhere (the
     ids stay: drip is Kiln & Bean, doubleshot is Two Rivers Coffee…), so no
     screen names a real café. Prices stay as seeded ("Sample cafés and
     prices"). The earlier setup codes still work (OLD_SETUP_CODES).     */
  LCC.data = {
    OLD_SETUP_CODES,
    seededAt: now,
    rules,
    BANDS,
    PLAN_CONFIG,
    PLANS,
    tiers,
    areas,
    brands,
    cafes,
    comingSoon,
    members,
    memberId: mumtaz.id,
    demoPackMemberId: "m_alina", // the second demo member (Classic 8), from the Demo menu
    partnerCafeId: "ds-gulberg", // the café shown in the partner view: Double Shot Gulberg
    ledger,
    orders,
    club,
    beans,
    circles,
    rounds,
    acks,
    // Circles: at most this many members; activity shows this many days
    circleRules: { maxMembers: 12, activityDays: 7 },
    partner,
    drinkCategories,
    // Builder default for the “My cafés” plan
    builderDraft: { drip: 4, kite: 2, artisan: 2 },
  };
})();
