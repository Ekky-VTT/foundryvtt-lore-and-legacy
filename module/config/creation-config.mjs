import {
  normalizePeupleText,
  LOGIDROIDE_FORBIDDEN_TRAITS,
  LOGIDROIDE_FORBIDDEN_CAPACITES
} from "./peuples-config.mjs";

export const ATTRIBUT_DEFS = [
  { key: "caractere", bonusKey: "bonusCaractere", label: "Caractère", short: "CAR", hint: "Rés. Mentale, PM" },
  { key: "discernement", bonusKey: "bonusDiscernement", label: "Discernement", short: "DIS", hint: "PM, Rés. Magique" },
  { key: "maitrise", bonusKey: "bonusMaitrise", label: "Maîtrise", short: "MAÎ", hint: "Rés. Magique, Rapidité" },
  { key: "prestance", bonusKey: "bonusPrestance", label: "Prestance", short: "PRE", hint: "Rés. Mentale" },
  { key: "robustesse", bonusKey: "bonusRobustesse", label: "Robustesse", short: "ROB", hint: "PV, Rés. Phys., SB" },
  { key: "vigueur", bonusKey: "bonusVigueur", label: "Vigueur", short: "VIG", hint: "PV, RDC, Rapidité" },
  { key: "fortune", bonusKey: "bonusFortune", label: "Fortune", short: "FOR", hint: "RDC, Dés de Fortune", isFortune: true }
];

export const CREATION_BUDGETS = {
  classique: {
    attributPoints: 6,
    attributMax: 4,
    traitPoints: 8,
    traitMinSpend: 4,
    capacitePoints: 10,
    capaciteMax: 3,
    baseTaels: 100,
    taelPerUnusedTraitPoint: 100,
    maxBonusTaels: 200,
    composantsCount: 0
  },
  logidroide: {
    attributPoints: 0,
    attributMax: 10,
    traitPoints: 6,
    traitMinSpend: 0,
    capacitePoints: 4,
    capaciteMax: 3,
    baseTaels: 300,
    taelPerUnusedTraitPoint: 0,
    maxBonusTaels: 0,
    composantsCount: 2
  }
};

export const EXCLUSIVE_TRAIT_PAIRS = [
  ["ancien", "precoce"],
  ["ecole de la vie", "precoce"],
  ["precoce", "senior"],
  ["brutal", "finesse"],
  ["enfant sauvage", "gamin des rues"],
  ["expert de la sieste", "gros dormeur"],
  ["identite secrete", "sombre secret"],
  ["mage lunaire", "mage solaire"],
  ["pharmacoresistance", "pharmacosensibilite"]
];

export const CAPACITE_PEUPLE_CREATION_RULES = [
  {
    match: "arcanotech",
    only: ["desincarne", "astarite"],
    reason: "Réservée aux Désincarnés et aux Astarites à la création (Compagnon p. 13 & p. 29)"
  },
  {
    match: "glamour",
    only: ["aelfyn", "ælfyn"],
    reason: "Réservée aux Ælfyns à la création"
  },
  {
    match: "pilotage de karkan",
    only: ["dakti"],
    reason: "Réservée aux Dakti à la création"
  },
  {
    match: "morsure",
    only: ["orc", "orque", "ekkaim"],
    reason: "Réservée aux Orcs et aux Ekkaïms à la création (Compagnon p. 13)"
  }
];

export const TRAIT_PEUPLE_CREATION_RULES = [
  { test: (n) => n.includes("blinde"), only: ["desincarne", "logidroide"], reason: "Réservé aux Désincarnés et Logidroïdes" },
  { test: (n) => n.includes("artificiel"), only: ["logidroide"], reason: "Réservé aux Logidroïdes (attribué d'office)" },
  { test: (n) => n.includes("bogue"), only: ["logidroide"], reason: "Réservé aux Logidroïdes" },
  { test: (n) => n.includes("logiciel experimental"), only: ["logidroide"], reason: "Réservé aux Logidroïdes" },
  { test: (n) => n.includes("mode sans echec"), only: ["logidroide"], reason: "Réservé aux Logidroïdes" },
  { test: (n) => n.includes("sauvegarde automatique"), only: ["logidroide"], reason: "Réservé aux Logidroïdes" },
  { test: (n) => /(?:^|\s)incarne(?:\s|$)/.test(n), only: ["desincarne"], reason: "Acquis uniquement après l'Incarnation d'un Désincarné" },
  { test: (n) => n.includes("langue prehensile"), only: ["kerane"], reason: "Réservé aux Kéranes" },
  { test: (n) => n.includes("keraleo"), only: ["kerane", "desincarne"], reason: "Réservé aux Kéranes et Désincarnés" },
  { test: (n) => n.includes("uyastar"), only: ["astarite", "desincarne"], reason: "Réservé aux Astarites et Désincarnés à la création" },
  { test: (n) => n.includes("implant bionique"), forbidden: ["desincarne", "logidroide"], reason: "Interdit aux Désincarnés et Logidroïdes" },
  { test: (n) => n.includes("precoce"), forbidden: ["desincarne", "logidroide"], reason: "Interdit aux Désincarnés et Logidroïdes" },
  { test: (n) => /(?:^|\s)senior(?:\s|$)/.test(n), forbidden: ["desincarne", "logidroide"], reason: "Interdit aux Désincarnés et Logidroïdes" },
  { test: (n) => n.includes("ecole de la vie"), forbidden: ["logidroide"], reason: "Interdit aux Logidroïdes" },
  { test: (n) => n.includes("ambidextre"), forbidden: ["logidroide"], creationOnly: true, reason: "Ne peut pas être acquis par un Logidroïde à la création (Compagnon p. 29 & 41)" }
];

/**
 * Retourne le coût effectif d'un Trait à la création en fonction du Peuple choisi.
 * (Compagnon p. 41 : Ambidextre coûte 3 pts pour les Agamides, 6 pts pour les autres peuples.)
 */
export function getTraitCreationCost(traitObj, peupleNorm = "") {
  const n = traitObj?.norm || normalizePeupleText(traitObj?.name || "");
  if (n.includes("ambidextre")) {
    return (peupleNorm && peupleNorm.includes("agamide")) ? 3 : 6;
  }
  return Number(traitObj?.cout ?? traitObj?.system?.cout ?? 0);
}

/**
 * Vérifie si un Trait peut être sélectionné à la création pour le Peuple et les Traits déjà choisis.
 */
export function checkTraitAllowedForCreation(traitName, peupleNorm, isLogidroide, allSelectedTraits = []) {
  const n = normalizePeupleText(traitName);
  const matchKey = (k) => Boolean(peupleNorm && peupleNorm.includes(k));

  if (isLogidroide) {
    if (LOGIDROIDE_FORBIDDEN_TRAITS.some(k => n === k || n.includes(k))) {
      return { allowed: false, reason: "Interdit aux Logidroïdes (Compagnon p. 29)" };
    }
  }

  if (n.includes("electronique") && !isLogidroide) {
    const nbImplants = allSelectedTraits.filter(t => t.norm.includes("implant bionique")).length;
    if (nbImplants < 2) {
      return { allowed: false, reason: "Réservé aux Logidroïdes ou à partir de 2 Implants bioniques" };
    }
  }

  for (const rule of TRAIT_PEUPLE_CREATION_RULES) {
    if (!rule.test(n)) continue;
    if (rule.only && !rule.only.some(matchKey)) {
      return { allowed: false, reason: rule.reason };
    }
    if (rule.forbidden && rule.forbidden.some(matchKey)) {
      return { allowed: false, reason: rule.reason };
    }
  }

  for (const [a, b] of EXCLUSIVE_TRAIT_PAIRS) {
    const isA = n === a || n.includes(a);
    const isB = n === b || n.includes(b);
    if (isA) {
      const conflict = allSelectedTraits.find(t => t.norm === b || t.norm.includes(b));
      if (conflict) return { allowed: false, reason: `Incompatible avec "${conflict.name}"` };
    } else if (isB) {
      const conflict = allSelectedTraits.find(t => t.norm === a || t.norm.includes(a));
      if (conflict) return { allowed: false, reason: `Incompatible avec "${conflict.name}"` };
    }
  }

  return { allowed: true, reason: "" };
}

/**
 * Vérifie si une Capacité peut être choisie à la création.
 */
export function checkCapaciteAllowedForCreation(capaName, peupleNorm, isLogidroide) {
  const n = normalizePeupleText(capaName);
  const matchKey = (k) => Boolean(peupleNorm && peupleNorm.includes(k));

  if (n === "ambidextrie" || n.includes("ambidextrie")) {
    return { allowed: false, reason: "Remplacée par le Trait Ambidextre (Compagnon p. 41)" };
  }

  if (isLogidroide) {
    if (LOGIDROIDE_FORBIDDEN_CAPACITES.some(k => n === k || n.includes(k))) {
      return { allowed: false, reason: "Capacité interdite aux Logidroïdes (Compagnon p. 29)" };
    }
  }

  for (const rule of CAPACITE_PEUPLE_CREATION_RULES) {
    if (n === rule.match || n.includes(rule.match)) {
      if (!rule.only.some(matchKey)) {
        return { allowed: false, reason: rule.reason };
      }
    }
  }

  return { allowed: true, reason: "" };
}

/**
 * Détermine si un Trait nécessite une saisie complémentaire (Handicap, Bogué, Phobie...).
 */
export function extractTraitConfigType(traitName) {
  const n = normalizePeupleText(traitName);
  if (n.includes("handicap") && !/(caractere|discernement|maitrise|prestance|robustesse|vigueur)/.test(n)) {
    return "handicap";
  }
  if (n.includes("bogue")) return "bogue";
  if (n === "addiction" || n === "addiction (substance)") return "addiction";
  if (n === "obsession" || n === "obsession (objet)") return "obsession";
  if (n === "phobie" || n === "phobie (objet)") return "phobie";
  if (n === "adoption interespeces") return "adoption";
  return "";
}

/**
 * Extrait le nombre de Points de Capacité supplémentaires accordés par un Trait à la création.
 * Analyse le texte HTML de la description (et s'appuie sur une table de secours vérifiée).
 */
const WORD_TO_NUM = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4 };
const KNOWN_TRAIT_CAPA_BONUS = {
  "candide": 2,
  "frele": 2,
  "ingenu": 2,
  "maladroit": 2,
  "moche": 2,
  "rat de bibliotheque": 2,
  "handicap": 2,
  "identite secrete": 4,
  "logiciel experimental": 4,
  "lourd passif": 2,
  "senior": 4,
  "autodidacte": -2
};

export function extractTraitBonusCapacitePoints(traitDoc) {
  const nameNorm = normalizePeupleText(traitDoc?.name || "");

  // École de la Vie et Précoce remplacent les budgets globaux (gérés directement dans _computeSummary)
  if (nameNorm.includes("ecole de la vie") || nameNorm.includes("precoce")) return 0;

  // Table officielle vérifiée (Livre de base + Compagnon)
  for (const [key, val] of Object.entries(KNOWN_TRAIT_CAPA_BONUS)) {
    if (nameNorm === key || nameNorm.startsWith(`${key} (`) || nameNorm.startsWith(`${key} `)) {
      return val;
    }
  }

  // Fallback pour Traits personnalisés / maison décrits dans leur fiche
  const rawHtml = String(traitDoc?.system?.description || "");
  const plain = normalizePeupleText(rawHtml.replace(/<[^>]*>/g, " ").replace(/\s+/g, " "));

  const negMatch = plain.match(/(\d+|un|une|deux|trois|quatre)\s*points?\s*en\s+moins[^.]{0,50}?capacite/);
  if (negMatch) {
    const val = Number(negMatch[1]) || WORD_TO_NUM[negMatch[1]] || 0;
    if (val > 0 && val <= 6) return -val;
  }

  const patterns = [
    /\+\s*(\d+)\s*points?\s*(?:de\s+creation\s+)?(?:supplementaires?\s+)?(?:de\s+|en\s+|pour\s+acquerir\s+(?:davantage\s+de\s+)?)capacite/,
    /(?:gagne|octroie|beneficie\s+de|recoit|confere)[^.]{0,60}?(\d+|un|une|deux|trois|quatre)\s*points?\s*supplementaires?[^.]{0,50}?capacite/
  ];

  for (const re of patterns) {
    const m = plain.match(re);
    if (m) {
      const token = m[1];
      const val = Number(token) || WORD_TO_NUM[token] || 0;
      if (val > 0 && val <= 6) return val;
    }
  }

  return 0;
}

/**
 * Équipement de départ octroyé par les Capacités (Règles & Univers p. 54, 80, 87).
 */
export const STARTING_GEAR_BY_CAPACITE = [
  {
    id: "combat_rapproche",
    capaciteKey: "combat rapproche",
    label: "Arme de mêlée (Combat Rapproché)",
    pack: "lore-and-legacy.armes",
    choices: ["Bâton", "Ceste", "Épée courte", "Hachette"]
  },
  {
    id: "combat_distance",
    capaciteKey: "combat a distance",
    label: "Arme à distance (Combat à Distance)",
    pack: "lore-and-legacy.armes",
    choices: ["Arc court", "Boomerang", "Pistolet", "Sarbacane"]
  },
  {
    id: "armure_legere",
    capaciteKey: "armure legere",
    label: "Armure légère (Armure Légère)",
    pack: "lore-and-legacy.armures",
    choices: ["Armure de cuir"]
  },
  {
    id: "armure_lourde",
    capaciteKey: "armure lourde",
    label: "Armure lourde (Armure Lourde)",
    pack: "lore-and-legacy.armures",
    choices: ["Combinaison de combat"]
  },
  {
    id: "bouclier",
    capaciteKey: "bouclier",
    label: "Bouclier (Bouclier)",
    pack: "lore-and-legacy.armures",
    choices: ["Targe"]
  }
];

/**
 * Écoles de magie accessibles à la création (Règles p. 79 + Compagnon p. 89).
 */
export const CREATION_SPELL_PACKS = [
  { id: "lore-and-legacy.magie-Illusoire", key: "illusoire", label: "Magie Illusoire" },
  { id: "lore-and-legacy.magie-Materielle", key: "materielle", label: "Magie Matérielle" },
  { id: "lore-and-legacy.antimagie", key: "antimagie", label: "Antimagie" },
  { id: "lore-and-legacy.magie-divinatoire", key: "divinatoire", label: "Magie Divinatoire" }
];

export const SHOP_PACKS = [
  { id: "lore-and-legacy.armes", key: "armes", label: "Armes" },
  { id: "lore-and-legacy.armures", key: "armures", label: "Armures & Accessoires" },
  { id: "lore-and-legacy.materiel", key: "materiel", label: "Matériel" },
  { id: "lore-and-legacy.consommables", key: "consommables", label: "Consommables" }
];

/**
 * Objets de secours si un objet de dotation de départ n'est pas trouvé dans les compendiums.
 */
export const FALLBACK_STARTING_ITEMS = {
  "rations": {
    name: "Rations",
    type: "consommable",
    img: "icons/svg/item-bag.svg",
    system: { typeConsommable: "vivres", qualite: "ordinaire", charges: 5, encombrement: 1, prix: 10, description: "<p>5 unités de rations de voyage.</p>" }
  },
  "sac de voyage": {
    name: "Sac de voyage",
    type: "materiel",
    img: "icons/svg/chest.svg",
    system: { usagesMax: 1, illimite: true, encombrement: 1, prix: 10, description: "<p>Sac de voyage standard de Franc-Lancier.</p>" }
  },
  "vetements de voyage": {
    name: "Vêtements de voyage",
    type: "armure",
    img: "icons/svg/shield.svg",
    system: { type: "accessoire", bonusResPhys: 1, modRapidite: 0, encombrement: 1, prix: 15, equipe: true, description: "<p>Tenue robuste adaptée aux voyages (Rés. Phys. +1).</p>" }
  },
  "armure de cuir": {
    name: "Armure de cuir",
    type: "armure",
    img: "icons/svg/shield.svg",
    system: { type: "legere", bonusResPhys: 2, modRapidite: 0, encombrement: 2, prix: 40, equipe: true, description: "<p>Armure légère en cuir renforcé.</p>" }
  },
  "combinaison de combat": {
    name: "Combinaison de combat",
    type: "armure",
    img: "icons/svg/shield.svg",
    system: { type: "lourde", bonusResPhys: 4, modRapidite: -1, encombrement: 3, prix: 90, equipe: true, description: "<p>Armure lourde standard.</p>" }
  },
  "targe": {
    name: "Targe",
    type: "armure",
    img: "icons/svg/shield.svg",
    system: { type: "bouclier", bonusResPhys: 2, modRapidite: 0, encombrement: 1, prix: 25, equipe: true, description: "<p>Petit bouclier maniable.</p>" }
  },
  "baton": {
    name: "Bâton",
    type: "arme",
    img: "icons/svg/sword.svg",
    system: { typeArme: "melee", degats: "1d8", mains: "2M", encombrement: 1, prix: 5, equipe: true }
  },
  "ceste": {
    name: "Ceste",
    type: "arme",
    img: "icons/svg/combat.svg",
    system: { typeArme: "melee", degats: "1d8", mains: "1M", encombrement: 1, prix: 10, equipe: true }
  },
  "epee courte": {
    name: "Épée courte",
    type: "arme",
    img: "icons/svg/sword.svg",
    system: { typeArme: "melee", degats: "1d8+1", mains: "1M", encombrement: 1, prix: 20, equipe: true }
  },
  "hachette": {
    name: "Hachette",
    type: "arme",
    img: "icons/svg/sword.svg",
    system: { typeArme: "melee", degats: "1d8+1", mains: "1M", encombrement: 1, prix: 15, equipe: true }
  },
  "arc court": {
    name: "Arc court",
    type: "arme",
    img: "icons/svg/sword.svg",
    system: { typeArme: "distance", degats: "1d8", mains: "2M", portee: "20 / 40", typeMunition: "fleches", encombrement: 2, prix: 25, equipe: true }
  },
  "boomerang": {
    name: "Boomerang",
    type: "arme",
    img: "icons/svg/sword.svg",
    system: { typeArme: "jet", degats: "1d8", mains: "1M", portee: "10 / 20", encombrement: 1, prix: 10, equipe: true }
  },
  "pistolet": {
    name: "Pistolet",
    type: "arme",
    img: "icons/svg/sword.svg",
    system: { typeArme: "distance", degats: "1d8+2", mains: "1M", portee: "15 / 30", typeMunition: "balles", munitionsMax: 6, munitionsActuelles: 6, encombrement: 1, prix: 45, equipe: true }
  },
  "sarbacane": {
    name: "Sarbacane",
    type: "arme",
    img: "icons/svg/sword.svg",
    system: { typeArme: "distance", degats: "1d4", mains: "1M", portee: "10 / 20", typeMunition: "flechettes", encombrement: 1, prix: 10, equipe: true }
  }
};
