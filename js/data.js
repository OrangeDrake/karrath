'use strict';
// ---------------------------------------------------------------------------
// Herní data: frakce, budovy, jednotky, zbraně
// Vzdálenosti jsou v dílcích mapy, časy v sekundách.
// ---------------------------------------------------------------------------
const FACTIONS = {
  aldarin: {
    id: 'aldarin', name: 'Rod Aldarin', short: 'Aldarin', motto: 'Čest vidí nejdál.',
    color: '#3f8cff', dark: '#12305f', light: '#a9cdff',
    desc: 'Starobylý šlechtický rod. Vítězí přesností, zvukovými zbraněmi a energetickými štíty.',
    bonus: 'Všechny jednotky dohlédnou o 1 dílec dál a získávají zkušenosti o 50 % rychleji.',
    units: ['sniper', 'shieldcar', 'sonic', 'falcon'], superw: 'airstrike',
    mod: { sight: 1, xp: 1.5 },
  },
  vorgath: {
    id: 'vorgath', name: 'Rod Vorgath', short: 'Vorgath', motto: 'Co nehoří, to drtíme.',
    color: '#e8392e', dark: '#5a120d', light: '#ffb0a0',
    desc: 'Průmyslová tyranie kovu a ohně. Pomalé, ale zdrcující stroje a žádné slitování.',
    bonus: 'Vozidla mají o 17 % odolnější pancíř, budovy o 20 % více zdraví.',
    units: ['berserk', 'flametank', 'crusher', 'devastator'], superw: 'nuke',
    mod: { vehHp: 1.17, bldHp: 1.2 },
  },
  sylith: {
    id: 'sylith', name: 'Syndikát Sylith', short: 'Sylith', motto: 'Tvoje armáda už je naše.',
    color: '#35c46a', dark: '#0d4a25', light: '#a8f5c4',
    desc: 'Obchodní kartel sabotérů. Maskování, nervové plyny a stroje, které vysávají cizí stroje.',
    bonus: 'Vozidla se sama pomalu opravují a koření se prodává o 5 % dráž.',
    units: ['saboteur', 'leech', 'phantom', 'deviator'], superw: 'chaos',
    mod: { regen: 0.005, spice: 1.05 },
  },
  zahir: {
    id: 'zahir', name: 'Kmeny Zahir', short: 'Zahir', motto: 'Poušť nás zná jménem.',
    color: '#f2a51e', dark: '#5e3a05', light: '#ffe0a0',
    desc: 'Svobodní lidé hlubokého písku. Přepadají ze zálohy, volají bouře a jezdí na červech.',
    bonus: 'Červi si jejich jednotek nevšímají a na písku se pohybují o 10 % rychleji.',
    units: ['fedaji', 'skiff', 'scorpion', 'drummer'], superw: 'wormwrath',
    mod: { wormSafe: true, sandSpeed: 1.1 },
  },
};
const FACTION_IDS = Object.keys(FACTIONS);
const PLAYER_COLORS = { aldarin: '#3f8cff', vorgath: '#e8392e', sylith: '#35c46a', zahir: '#f2a51e' };
// Náhradní barvy, když si dva hráči vyberou stejnou frakci
const ALT_COLORS = ['#b06bff', '#38d3d3', '#ff7ac2', '#e6e2d6'];

// Účinnost typu poškození proti typu pancíře
const VS = {
  bullet: { inf: 1.0, light: 0.65, heavy: 0.32, bld: 0.25, air: 0.7, worm: 0.5 },
  shell:  { inf: 0.45, light: 1.0, heavy: 1.0, bld: 0.75, air: 0, worm: 1 },
  siege:  { inf: 1.1, light: 0.9, heavy: 0.8, bld: 1.35, air: 0, worm: 0.8 },
  rocket: { inf: 0.4, light: 1.0, heavy: 1.1, bld: 0.95, air: 1.35, worm: 1 },
  fire:   { inf: 1.7, light: 1.0, heavy: 0.6, bld: 1.2, air: 0, worm: 0.6 },
  sonic:  { inf: 1.2, light: 1.0, heavy: 0.95, bld: 0.9, air: 0, worm: 1.5 },
  plasma: { inf: 0.8, light: 1.1, heavy: 1.25, bld: 1.1, air: 0, worm: 1.2 },
  snipe:  { inf: 2.6, light: 0.45, heavy: 0.22, bld: 0.08, air: 0.4, worm: 0.3 },
  drain:  { inf: 0.6, light: 1.1, heavy: 1.1, bld: 0.4, air: 0, worm: 1 },
  gas:    { inf: 0.3, light: 0.3, heavy: 0.3, bld: 0.1, air: 0, worm: 0 },
  crush:  { inf: 3.0, light: 1.2, heavy: 1.0, bld: 1.0, air: 0, worm: 1 },
  true:   { inf: 1, light: 1, heavy: 1, bld: 1, air: 1, worm: 1 },
};

// kind: bullet = okamžitý zásah, shell = střela, rocket = samonaváděcí, siege = balistická,
//       beam/sonic/flame/drain/gas/plasma = speciální vzhled a chování
const WEAPONS = {
  rifle:    { dmg: 7, type: 'bullet', kind: 'bullet', rate: 0.55, range: 3.8, ground: 1, air: 1, snd: 'rifle' },
  mg:       { dmg: 8, type: 'bullet', kind: 'bullet', rate: 0.28, range: 4.2, ground: 1, air: 1, snd: 'mg' },
  law:      { dmg: 19, type: 'rocket', kind: 'rocket', rate: 2.1, range: 5.4, speed: 8, ground: 1, air: 1, snd: 'rocket' },
  quadr:    { dmg: 17, type: 'rocket', kind: 'rocket', rate: 1.9, burst: 2, range: 5, speed: 9, ground: 1, air: 1, snd: 'rocket' },
  cannon:   { dmg: 36, type: 'shell', kind: 'shell', rate: 1.8, range: 5, speed: 14, ground: 1, snd: 'cannon' },
  howitzer: { dmg: 52, type: 'siege', kind: 'siege', rate: 2.8, range: 6, speed: 9, splash: 1.1, ground: 1, minRange: 1.2, snd: 'howitzer' },
  mlrs:     { dmg: 30, type: 'rocket', kind: 'rocket', rate: 4.2, burst: 3, range: 8.6, speed: 8, splash: 0.7, minRange: 2.4, ground: 1, air: 1, snd: 'rocket' },
  ornir:    { dmg: 22, type: 'rocket', kind: 'rocket', rate: 2.6, burst: 3, range: 3.6, speed: 10, ground: 1, air: 0, snd: 'rocket' },
  turretg:  { dmg: 34, type: 'shell', kind: 'shell', rate: 1.25, range: 6, speed: 15, ground: 1, snd: 'cannon' },
  turretr:  { dmg: 30, type: 'rocket', kind: 'rocket', rate: 2.3, burst: 2, range: 8, speed: 10, ground: 1, air: 1, snd: 'rocket' },
  sniper:   { dmg: 42, type: 'snipe', kind: 'snipe', rate: 2.4, range: 7.6, ground: 1, air: 0, snd: 'snipe' },
  pulse:    { dmg: 11, type: 'bullet', kind: 'pulse', rate: 0.6, range: 4, ground: 1, air: 1, snd: 'pulse' },
  sonicw:   { dmg: 62, type: 'sonic', kind: 'sonic', rate: 2.7, range: 7, ground: 1, snd: 'sonic' },
  falcong:  { dmg: 13, type: 'bullet', kind: 'bullet', rate: 0.22, range: 4.4, ground: 1, air: 1, snd: 'mg' },
  shotgun:  { dmg: 24, type: 'bullet', kind: 'shotgun', rate: 1.0, range: 3.0, ground: 1, snd: 'shotgun' },
  flame:    { dmg: 9.5, type: 'fire', kind: 'flame', rate: 0.14, range: 3, ground: 1, snd: 'flame' },
  roller:   { dmg: 26, type: 'crush', kind: 'melee', rate: 0.4, range: 1.05, ground: 1, snd: 'grind' },
  plasma:   { dmg: 64, type: 'plasma', kind: 'plasma', rate: 2.2, burst: 2, range: 5.4, speed: 8, splash: 0.9, ground: 1, snd: 'plasma' },
  silenced: { dmg: 12, type: 'snipe', kind: 'bullet', rate: 0.9, range: 3.2, ground: 1, snd: 'silenced' },
  drainw:   { dmg: 9.5, type: 'drain', kind: 'drain', rate: 0.2, range: 3.4, ground: 1, snd: 'drain' },
  phantomg: { dmg: 58, type: 'shell', kind: 'shell', rate: 2.6, range: 5, speed: 16, ground: 1, snd: 'cannon' },
  gasr:     { dmg: 14, type: 'gas', kind: 'gas', rate: 5.2, range: 7, speed: 6.5, minRange: 1.5, ground: 1, snd: 'rocket' },
  maula:    { dmg: 17, type: 'snipe', kind: 'bullet', rate: 1.1, range: 4.6, ground: 1, air: 1, snd: 'rifle' },
  skiffg:   { dmg: 9, type: 'bullet', kind: 'bullet', rate: 0.26, range: 4.4, ground: 1, air: 1, snd: 'mg' },
  scorp:    { dmg: 44, type: 'plasma', kind: 'plasma', rate: 2.0, range: 5.2, speed: 11, ground: 1, snd: 'plasma' },
};

// kategorie výrobních front
const CATS = [
  { id: 'bld', name: 'Stavby' }, { id: 'def', name: 'Obrana' },
  { id: 'inf', name: 'Pěchota' }, { id: 'veh', name: 'Vozidla' }, { id: 'air', name: 'Letectvo' },
];

const BUILDINGS = {
  yard:     { name: 'Stavební dvůr', w: 3, h: 3, hp: 1700, cost: 0, time: 0, power: 25, sight: 7, hz: 1.2,
              desc: 'Srdce základny. Bez něj nelze stavět další budovy.' },
  wind:     { name: 'Větrná past', cat: 'bld', w: 2, h: 2, hp: 520, cost: 250, time: 6, power: 100, sight: 4, hz: 1.7, req: ['yard'],
              desc: 'Lapá vítr a mění ho v energii a vodu. Dodává 100 energie.' },
  refinery: { name: 'Rafinerie', cat: 'bld', w: 3, h: 2, hp: 1000, cost: 1200, time: 17, power: -40, sight: 5, hz: 1.3, req: ['wind'], exit: 1, store: 2000,
              desc: 'Zpracovává koření na kredity. V ceně je jeden kombajn. Pojme 2000 kreditů.' },
  silo:     { name: 'Silo', cat: 'bld', w: 1, h: 1, hp: 320, cost: 120, time: 4, power: -5, sight: 3, hz: 1, req: ['refinery'], store: 1500,
              desc: 'Zvýší kapacitu skladů o 1500 kreditů.' },
  barracks: { name: 'Kasárna', cat: 'bld', w: 2, h: 2, hp: 700, cost: 350, time: 9, power: -20, sight: 5, hz: 0.9, req: ['wind'], exit: 1, makes: 'inf',
              desc: 'Výcvik pěchoty. Každá další kasárna výcvik zrychlí.' },
  lightfac: { name: 'Lehká továrna', cat: 'bld', w: 2, h: 2, hp: 800, cost: 450, time: 11, power: -30, sight: 5, hz: 1, req: ['refinery'], exit: 1, makes: 'veh',
              desc: 'Vyrábí rychlá lehká vozidla.' },
  radar:    { name: 'Radarová věž', cat: 'bld', w: 2, h: 2, hp: 700, cost: 600, time: 12, power: -40, sight: 11, hz: 1.7, req: ['refinery', 'barracks'],
              desc: 'Zapne minimapu, odhalí široké okolí a prozradí blízké maskované nepřátele.' },
  heavyfac: { name: 'Těžká továrna', cat: 'bld', w: 3, h: 2, hp: 1200, cost: 900, time: 17, power: -50, sight: 5, hz: 1.2, req: ['lightfac'], exit: 1, makes: 'veh',
              desc: 'Vyrábí tanky, kombajny a těžké stroje.' },
  hitech:   { name: 'Hangár', cat: 'bld', w: 3, h: 2, hp: 850, cost: 800, time: 15, power: -50, sight: 5, hz: 1.1, req: ['heavyfac', 'radar'], makes: 'air',
              desc: 'Vyrábí letouny: transportéry kombajnů a bitevní ornitoptéry.' },
  repair:   { name: 'Opravna', cat: 'bld', w: 2, h: 2, hp: 700, cost: 500, time: 10, power: -25, sight: 4, hz: 0.3, req: ['heavyfac'], walk: 1,
              desc: 'Opravuje vozidla, která na ni nebo k ní zajedou. Pošlete je pravým tlačítkem.' },
  research: { name: 'Výzkum', cat: 'bld', w: 2, h: 2, hp: 750, cost: 1000, time: 18, power: -50, sight: 5, hz: 1.4, req: ['heavyfac', 'radar'],
              desc: 'Odemkne nejsilnější jednotky vaší frakce.' },
  palace:   { name: 'Palác', cat: 'bld', w: 3, h: 3, hp: 1900, cost: 2200, time: 30, power: -90, sight: 7, hz: 2.0, req: ['research'],
              desc: 'Sídlo vládce. Po nabití uvolní superzbraň vaší frakce.' },
  gturret:  { name: 'Dělová věž', cat: 'def', w: 1, h: 1, hp: 620, cost: 300, time: 7, power: -15, sight: 7, hz: 0.7, req: ['barracks'], weapon: 'turretg', turn: 3.2,
              desc: 'Dělo proti pozemním cílům.' },
  rturret:  { name: 'Raketová věž', cat: 'def', w: 1, h: 1, hp: 560, cost: 550, time: 10, power: -30, sight: 9, hz: 0.9, req: ['radar'], weapon: 'turretr', turn: 3.2,
              desc: 'Daleký dostřel proti zemi i vzduchu. Bez energie nestřílí.' },
};
for (const k in BUILDINGS) { BUILDINGS[k].id = k; BUILDINGS[k].isB = true; BUILDINGS[k].hp = Math.round(BUILDINGS[k].hp * 1.5); }

// arm: třída pancíře; men: počet figurek; trn: rychlost otáčení; r: poloměr
const UNITS = {
  // --- společné ---
  inf:      { name: 'Pěší četa', cat: 'inf', from: 'barracks', cost: 60, time: 3.5, hp: 125, speed: 1.15, arm: 'inf', weapon: 'rifle', sight: 5, r: 0.24, men: 3, ab: 'digin',
              desc: 'Levná a univerzální. Umí se zakopat.' },
  rocket:   { name: 'Raketometčíci', cat: 'inf', from: 'barracks', cost: 110, time: 5, hp: 105, speed: 1.0, arm: 'inf', weapon: 'law', sight: 5.5, r: 0.24, men: 2, ab: 'guided',
              desc: 'Pěchota proti tankům a letadlům.' },
  engineer: { name: 'Inženýr', cat: 'inf', from: 'barracks', cost: 400, time: 9, hp: 70, speed: 1.15, arm: 'inf', sight: 4, r: 0.2, men: 1, req: ['radar'], ab: 'fieldfix', capture: 1,
              desc: 'Obsadí nepřátelskou budovu (pravé tlačítko na budovu). Umí polní opravy.' },
  trike:    { name: 'Tříkolka', cat: 'veh', from: 'lightfac', cost: 160, time: 5, hp: 160, speed: 3.3, arm: 'light', weapon: 'mg', sight: 7, r: 0.3, trn: 6, ab: 'nitro',
              desc: 'Nejrychlejší průzkumník. Drtí pěchotu palbou.' },
  quad:     { name: 'Čtyřkolka', cat: 'veh', from: 'lightfac', cost: 240, time: 7, hp: 250, speed: 2.5, arm: 'light', weapon: 'quadr', sight: 6, r: 0.33, trn: 4.5, ab: 'mine',
              desc: 'Lehké raketové vozidlo, které umí klást miny.' },
  tank:     { name: 'Bojový tank', cat: 'veh', from: 'heavyfac', cost: 400, time: 9.5, hp: 430, speed: 1.75, arm: 'heavy', weapon: 'cannon', sight: 6, r: 0.38, trn: 2.8, turret: 1, crush: 1, ab: 'smoke',
              desc: 'Páteř armády. Přejíždí pěchotu a kryje se kouřem.' },
  siege:    { name: 'Obléhací tank', cat: 'veh', from: 'heavyfac', cost: 620, time: 14, hp: 440, speed: 1.3, arm: 'heavy', weapon: 'howitzer', sight: 6.5, r: 0.42, trn: 2, turret: 1, crush: 1, req: ['radar'], ab: 'siegemode',
              desc: 'Dělostřelectvo proti budovám a davům. V obléhacím režimu dostřelí mnohem dál.' },
  launcher: { name: 'Raketomet', cat: 'veh', from: 'heavyfac', cost: 590, time: 12, hp: 190, speed: 1.8, arm: 'light', weapon: 'mlrs', sight: 6.5, r: 0.38, trn: 3, turret: 1, req: ['radar'], ab: 'barrage',
              desc: 'Křehký, ale s obřím dostřelem. Zasáhne i letouny.' },
  harv:     { name: 'Kombajn', cat: 'veh', from: 'heavyfac', cost: 700, time: 13, hp: 800, speed: 1.55, arm: 'heavy', sight: 4, r: 0.46, trn: 2.2, crush: 1, harvest: 1, req: ['refinery'], ab: 'overdrive',
              desc: 'Sbírá koření a vozí ho do rafinerie. Základ ekonomiky.' },
  mcv:      { name: 'Mobilní dvůr', cat: 'veh', from: 'heavyfac', cost: 2000, time: 26, hp: 850, speed: 1.05, arm: 'heavy', sight: 5, r: 0.48, trn: 1.8, crush: 1, req: ['radar'], ab: 'deploy',
              desc: 'Na skalním podloží se rozloží v nový Stavební dvůr.' },
  carry:    { name: 'Transportér', cat: 'air', from: 'hitech', cost: 500, time: 11, hp: 260, speed: 4.6, arm: 'air', sight: 4, r: 0.5, trn: 3, air: 1, noSel: 0, carry: 1,
              desc: 'Sám přepravuje kombajny mezi kořením a rafinerií a zachraňuje je před červy.' },
  orni:     { name: 'Ornitoptéra', cat: 'air', from: 'hitech', cost: 600, time: 13, hp: 240, speed: 4.4, arm: 'air', weapon: 'ornir', sight: 7, r: 0.4, trn: 3.6, air: 1, ab: 'bombrun',
              desc: 'Rychlý bitevník s mávajícími křídly. Zranitelný raketami.' },
  // --- Aldarin ---
  sniper:   { name: 'Orlí střelec', cat: 'inf', from: 'barracks', cost: 230, time: 8, hp: 90, speed: 1.1, arm: 'inf', weapon: 'sniper', sight: 8.5, r: 0.2, men: 1, req: ['radar'], fac: 'aldarin', ab: 'headshot',
              desc: 'Zabíjí pěchotu na obří vzdálenost. Přesným výstřelem vyřadí i vozidlo.' },
  shieldcar:{ name: 'Štítonoš', cat: 'veh', from: 'lightfac', cost: 420, time: 10, hp: 320, speed: 2.1, arm: 'light', weapon: 'pulse', sight: 6, r: 0.36, trn: 3.5, turret: 1, req: ['radar'], fac: 'aldarin', ab: 'aegis',
              desc: 'Pasivně kryje spojence v okolí štítem, který pohltí 35 % poškození.' },
  sonic:    { name: 'Sonický tank', cat: 'veh', from: 'heavyfac', cost: 800, time: 16, hp: 420, speed: 1.5, arm: 'heavy', weapon: 'sonicw', sight: 7, r: 0.42, trn: 2.2, turret: 1, crush: 1, req: ['research'], fac: 'aldarin', ab: 'resonance',
              desc: 'Zvuková vlna prorazí všechny nepřátele v řadě.' },
  falcon:   { name: 'Sokol', cat: 'air', from: 'hitech', cost: 800, time: 16, hp: 270, speed: 5.2, arm: 'air', weapon: 'falcong', sight: 8, r: 0.42, trn: 4.5, air: 1, req: ['research'], fac: 'aldarin', ab: 'emp',
              desc: 'Stíhačka proti vzduchu i zemi. Shodí EMP pumu, která ochromí stroje.' },
  // --- Vorgath ---
  berserk:  { name: 'Rudá garda', cat: 'inf', from: 'barracks', cost: 150, time: 5.5, hp: 270, speed: 1.2, arm: 'inf', weapon: 'shotgun', sight: 5, r: 0.26, men: 3, req: ['radar'], fac: 'vorgath', ab: 'stim',
              desc: 'Obrněná úderná pěchota. Stimulanty z ní udělají bouři na krátkou vzdálenost.' },
  flametank:{ name: 'Ohnivák', cat: 'veh', from: 'lightfac', cost: 420, time: 10, hp: 360, speed: 2.0, arm: 'light', weapon: 'flame', sight: 5.5, r: 0.36, trn: 3.4, turret: 1, req: ['radar'], fac: 'vorgath', ab: 'firewall',
              desc: 'Plamenomet, který zapaluje zem. Po zničení exploduje.' },
  crusher:  { name: 'Drtič', cat: 'veh', from: 'heavyfac', cost: 660, time: 14, hp: 800, speed: 1.9, arm: 'heavy', weapon: 'roller', sight: 5, r: 0.46, trn: 2.6, crush: 1, req: ['radar'], fac: 'vorgath', ab: 'ram',
              desc: 'Obrněný válec s hroty. Beraní úder odmrští a omráčí vše v cestě.' },
  devastator:{ name: 'Devastátor', cat: 'veh', from: 'heavyfac', cost: 1100, time: 21, hp: 1000, speed: 0.95, arm: 'heavy', weapon: 'plasma', sight: 6, r: 0.5, trn: 1.5, turret: 1, crush: 1, req: ['research'], fac: 'vorgath', ab: 'meltdown',
              desc: 'Nejtěžší stroj na planetě se dvěma plazmovými děly. Jeho reaktor lze odpálit.' },
  // --- Sylith ---
  saboteur: { name: 'Sabotér', cat: 'inf', from: 'barracks', cost: 350, time: 9, hp: 80, speed: 1.5, arm: 'inf', weapon: 'silenced', sight: 6, r: 0.2, men: 1, req: ['radar'], fac: 'sylith', cloak: 1, ab: 'c4',
              desc: 'Trvale maskovaný, dokud nestřílí. Umístí nálož, která zničí budovu.' },
  leech:    { name: 'Pijavice', cat: 'veh', from: 'lightfac', cost: 430, time: 10, hp: 300, speed: 2.4, arm: 'light', weapon: 'drainw', sight: 6, r: 0.36, trn: 4, hover: 1, req: ['radar'], fac: 'sylith', ab: 'parasite',
              desc: 'Vznášedlo, které vysává pancíř nepřátel a opravuje jím sebe.' },
  phantom:  { name: 'Fantom', cat: 'veh', from: 'heavyfac', cost: 750, time: 15, hp: 340, speed: 2.1, arm: 'heavy', weapon: 'phantomg', sight: 6.5, r: 0.38, trn: 3, turret: 1, crush: 1, req: ['radar'], fac: 'sylith', cloak: 1, ab: 'blink',
              desc: 'Neviditelný tank. První rána z maskování má dvojnásobnou sílu. Umí fázový skok.' },
  deviator: { name: 'Deviátor', cat: 'veh', from: 'heavyfac', cost: 850, time: 17, hp: 280, speed: 1.7, arm: 'heavy', weapon: 'gasr', sight: 7.5, r: 0.4, trn: 2.6, turret: 1, req: ['research'], fac: 'sylith', ab: 'nervecloud',
              desc: 'Raketa s nervovým plynem dočasně obrátí nepřátelská vozidla na vaši stranu.' },
  // --- Zahir ---
  fedaji:   { name: 'Bojovník dun', cat: 'inf', from: 'barracks', cost: 200, time: 6, hp: 130, speed: 1.35, arm: 'inf', weapon: 'maula', sight: 7, r: 0.24, men: 2, req: ['radar'], fac: 'zahir', sandCloak: 1, ab: 'ambush',
              desc: 'Když na písku stojí, splyne s dunami. Přepadení ztrojnásobí jeho rány.' },
  skiff:    { name: 'Písečný kluzák', cat: 'veh', from: 'lightfac', cost: 330, time: 8, hp: 220, speed: 3.0, arm: 'light', weapon: 'skiffg', sight: 7, r: 0.34, trn: 5, hover: 1, req: ['radar'], fac: 'zahir', ab: 'sandstorm',
              desc: 'Plachtí po písku a střílí za jízdy. Dokáže přivolat písečnou bouři.' },
  scorpion: { name: 'Škorpion', cat: 'veh', from: 'heavyfac', cost: 720, time: 15, hp: 430, speed: 1.7, arm: 'heavy', weapon: 'scorp', sight: 6, r: 0.42, trn: 2.8, turret: 1, crush: 1, req: ['radar'], fac: 'zahir', ab: 'burrow',
              desc: 'Kráčející stroj s plazmovým žihadlem. Zahrabe se do písku a čeká na kořist.' },
  drummer:  { name: 'Bubeník', cat: 'veh', from: 'heavyfac', cost: 900, time: 18, hp: 380, speed: 1.6, arm: 'heavy', sight: 7, r: 0.42, trn: 2.6, req: ['research'], fac: 'zahir', ab: 'thumper',
              desc: 'Údery bubnu léčí okolní spojence a zrychlují jejich palbu. Umí přivolat červa.' },
  // --- neutrální ---
  worm:     { name: 'Písečný červ', hp: 1500, speed: 2.1, arm: 'worm', sight: 5, r: 0.7, trn: 2.4, worm: 1, desc: 'Pán hlubokého písku. Přitahují ho otřesy vozidel.' },
};
for (const k in UNITS) { UNITS[k].id = k; UNITS[k].isU = true; }

const SUPERS = {
  airstrike: { name: 'Orlí nálet', time: 210, desc: 'Letka bitevníků zasype cíl střelami a pumami.' },
  nuke:      { name: 'Hněv atomu', time: 270, desc: 'Jaderná střela srovná cílovou oblast se zemí.' },
  chaos:     { name: 'Mlha zrady', time: 230, desc: 'Oblak nervového plynu obrátí všechna vozidla v oblasti na vaši stranu.' },
  wormwrath: { name: 'Hněv pouště', time: 220, desc: 'Obří bouře a tři červi se přeženou cílovou oblastí.' },
};

// think = prodleva mezi rozhodnutími, adapt = jak silně reaguje na složení nepřítele,
// prongs = nejvíc směrů útoku najednou, scout = prodleva mezi průzkumníky
const DIFFS = {
  easy:   { name: 'Lehký', income: 0.8, think: 2.4, first: 330, waveMul: 0.6, ab: 0.25, maxHarv: 2, adapt: 0.4, prongs: 1, scout: 90 },
  normal: { name: 'Střední', income: 1.0, think: 1.5, first: 240, waveMul: 1, ab: 0.6, maxHarv: 4, adapt: 0.9, prongs: 2, scout: 45 },
  hard:   { name: 'Těžký', income: 1.25, think: 0.9, first: 180, waveMul: 1.35, ab: 0.9, maxHarv: 5, adapt: 1.2, prongs: 2, scout: 28 },
  brutal: { name: 'Brutální', income: 1.7, think: 0.6, first: 130, waveMul: 1.8, ab: 1, maxHarv: 6, adapt: 1.4, prongs: 3, scout: 18 },
};

const T_SAND = 0, T_ROCK = 1, T_MOUNT = 2, T_DUNE = 3;
const HARV_CAP = 600;
// Aktivita divokých červů: násobek čekání mezi lovy, dosah vnímání, rychlost
const WORM_ACT = {
  off: { name: 'Vypnutí (žádní)', wait: 1, range: 1, speed: 1 },
  calm: { name: 'Klidní', wait: 2, range: 0.75, speed: 0.9 },
  normal: { name: 'Běžní', wait: 1, range: 1, speed: 1 },
  high: { name: 'Neklidní', wait: 0.5, range: 1.35, speed: 1.1 },
  fury: { name: 'Zuřiví', wait: 0.2, range: 1.8, speed: 1.2 },
};
// Výpad červa: délka, okamžik sklapnutí čelistí a místa, kde se zase zaryje (musí odpovídat blender/worm.py)
const WORM_EAT = 2.8, WORM_SNAP = 0.8, WORM_LAND = [[1.981, 1.355], [-1.981, 1.355]];
