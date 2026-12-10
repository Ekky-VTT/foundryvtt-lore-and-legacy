/**
 * Configuration centralisée pour les Cultures, les 4 nouveaux Peuples
 * (Kéranes, Ekkaïms, Astarites, Logidroïdes) et les règles Logidroïdes.
 */

export function normalizePeupleText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "'")
    .trim();
}

export const PEUPLES_OPTIONNELS = {
  keranes: {
    key: "keranes",
    settingKey: "activerPeupleKeranes",
    label: "Kéranes",
    settingName: "Activer le peuple : Kéranes",
    settingHint: "Rend le peuple Kérane visible et sélectionnable par les joueurs à la création de personnage (Écho Éthérique n° 5 / Compagnon)."
  },
  ekkaims: {
    key: "ekkaims",
    settingKey: "activerPeupleEkkaims",
    label: "Ekkaïms",
    settingName: "Activer le peuple : Ekkaïms",
    settingHint: "Rend le peuple Ekkaïm visible et sélectionnable par les joueurs à la création de personnage (Compagnon du Franc-Lancier)."
  },
  astarites: {
    key: "astarites",
    settingKey: "activerPeupleAstarites",
    label: "Astarites",
    settingName: "Activer le peuple : Astarites",
    settingHint: "Rend le peuple Astarite visible et sélectionnable par les joueurs à la création de personnage (Compagnon du Franc-Lancier)."
  },
  logidroides: {
    key: "logidroides",
    settingKey: "activerPeupleLogidroides",
    label: "Logidroïdes",
    settingName: "Activer le peuple : Logidroïdes",
    settingHint: "Rend le peuple Logidroïde (et son onglet Armature) visible et sélectionnable par les joueurs à la création de personnage (Compagnon du Franc-Lancier)."
  }
};

export function detectPeupleOptionnelKey(name, explicitKey = "") {
  if (explicitKey && PEUPLES_OPTIONNELS[explicitKey]) return explicitKey;
  const n = normalizePeupleText(name);
  if (n.includes("kerane")) return "keranes";
  if (n.includes("ekkaim")) return "ekkaims";
  if (n.includes("astarite")) return "astarites";
  if (n.includes("logidroide")) return "logidroides";
  return "";
}

export function isPeupleOptionnelUnlocked(peupleKey) {
  if (!peupleKey || !PEUPLES_OPTIONNELS[peupleKey]) return true;
  try {
    return Boolean(game.settings.get("lore-and-legacy", PEUPLES_OPTIONNELS[peupleKey].settingKey));
  } catch (_e) {
    return false;
  }
}

export function getDefaultCultureNameForPeuple(peupleName) {
  const n = normalizePeupleText(peupleName);
  if (n.includes("aelfyn") || n.includes("ælfyn")) return "République d’Adulys";
  if (n.includes("agamide")) return "Chairâ-Sâm";
  if (n.includes("dakti")) return "Grands Lacs";
  if (n.includes("humain")) return "Fédération d’Ardan";
  if (n.includes("orc") || n.includes("orque")) return "Tribus nomades";
  if (n.includes("kerane")) return "To’mosh’ir";
  if (n.includes("ekkaim")) return "Légionnaire";
  if (n.includes("astarite")) return "Gardien";
  return "";
}

/**
 * Armatures disponibles pour les Logidroïdes (Compagnon p. 27–28)
 */
export const LOGIDROIDE_ARMATURES = {
  androide: {
    key: "androide",
    label: "Androïde",
    subtitle: "Ressemble à un humain",
    attributs: {
      caractere: 3,
      discernement: 2,
      maitrise: 3,
      prestance: 3,
      robustesse: 2,
      vigueur: 2,
      fortune: 1
    }
  },
  mecanoide: {
    key: "mecanoide",
    label: "Mécanoïde",
    subtitle: "Robot de chantier",
    attributs: {
      caractere: 2,
      discernement: 2,
      maitrise: 3,
      prestance: 2,
      robustesse: 3,
      vigueur: 3,
      fortune: 1
    }
  },
  zooide: {
    key: "zooide",
    label: "Zooïde",
    subtitle: "Robot à forme animale",
    attributs: {
      caractere: 2,
      discernement: 3,
      maitrise: 3,
      prestance: 2,
      robustesse: 2,
      vigueur: 3,
      fortune: 1
    }
  }
};

/**
 * Fonctions disponibles pour les Logidroïdes (Compagnon p. 28)
 */
export const LOGIDROIDE_FONCTIONS = {
  colonisation: {
    key: "colonisation",
    label: "Colonisation",
    capacites: [
      { name: "Combat à Distance", valeur: 2, attributLie: "maitrise", passif: false },
      { name: "Effort", valeur: 3, attributLie: "vigueur", passif: false },
      { name: "Fabrication", valeur: 3, attributLie: "maitrise", passif: false },
      { name: "Optimisation", valeur: 2, attributLie: "prestance", passif: true }
    ]
  },
  combat: {
    key: "combat",
    label: "Combat",
    capacites: [
      { name: "Combat à Distance", valeur: 3, attributLie: "maitrise", passif: false },
      { name: "Combat Rapproché", valeur: 3, attributLie: "maitrise", passif: false },
      { name: "Endurance", valeur: 2, attributLie: "robustesse", passif: true },
      { name: "Intimidation", valeur: 2, attributLie: "caractere", passif: false }
    ]
  },
  entretien: {
    key: "entretien",
    label: "Entretien",
    capacites: [
      { name: "Médecine", valeur: 3, attributLie: "discernement", passif: false },
      { name: "Présence Apaisante", valeur: 2, attributLie: "prestance", passif: false },
      { name: "Réparation", valeur: 3, attributLie: "discernement", passif: false },
      { name: "Survie en Milieu Sauvage", valeur: 2, attributLie: "robustesse", passif: false }
    ]
  },
  labeur: {
    key: "labeur",
    label: "Labeur",
    capacites: [
      { name: "Charge", valeur: 2, attributLie: "vigueur", passif: false },
      { name: "Dextérité", valeur: 2, attributLie: "maitrise", passif: false },
      { name: "Effort", valeur: 3, attributLie: "vigueur", passif: false },
      { name: "Endurance", valeur: 3, attributLie: "robustesse", passif: true }
    ]
  },
  reconnaissance: {
    key: "reconnaissance",
    label: "Reconnaissance",
    capacites: [
      { name: "Combat à Distance", valeur: 2, attributLie: "maitrise", passif: false },
      { name: "Discrétion", valeur: 2, attributLie: "prestance", passif: false },
      { name: "Escalade", valeur: 3, attributLie: "vigueur", passif: false },
      { name: "Voyage", valeur: 3, attributLie: "robustesse", passif: false }
    ]
  },
  securite: {
    key: "securite",
    label: "Sécurité",
    capacites: [
      { name: "Bouclier", valeur: 3, attributLie: "vigueur", passif: true },
      { name: "Combat à Distance", valeur: 2, attributLie: "maitrise", passif: false },
      { name: "Combat Rapproché", valeur: 2, attributLie: "maitrise", passif: false },
      { name: "Observation", valeur: 3, attributLie: "discernement", passif: false }
    ]
  }
};

/**
 * Traits interdits aux Logidroïdes (Compagnon p. 29 + newPeuple.md)
 */
export const LOGIDROIDE_FORBIDDEN_TRAITS = [
  // Livre Règles & Univers (13)
  "addiction",
  "armure familiale",
  "athletique",
  "biomecanique",
  "heliophile",
  "heritage",
  "mepris de caste",
  "metabolisme",
  "noctambule",
  "palais fin",
  "parchemin empoche",
  "pas de velours",
  "traceur",
  // Compagnon du Franc-Lancier (16, inclut tous les types d'Implant bionique)
  "apneiste",
  "ecole de la vie",
  "enfant sauvage",
  "estomac en beton",
  "expert de la sieste",
  "face de voyou",
  "gamin des rues",
  "gros dormeur",
  "identite secrete",
  "implant bionique",
  "pharmacoresistance",
  "pharmacosensibilite",
  "precoce",
  "porteur sain",
  "pupille de la guilde",
  "sciatique"
];

/**
 * Capacités interdites aux Logidroïdes (Compagnon p. 29)
 */
export const LOGIDROIDE_FORBIDDEN_CAPACITES = [
  "armure legere",
  "armure lourde",
  "deguisement",
  "glamour",
  "immunite",
  "monte",
  "morsure",
  "musculation",
  "natation",
  "pilotage de karkan"
];

/**
 * 14 Composants accessibles dès la création d'un Logidroïde (Compagnon p. 30)
 */
export const LOGIDROIDE_CREATION_COMPOSANTS = [
  "adaptateur arcanotech",
  "appendice offensif (unique)",
  "appendice prehensile (unique)",
  "appendice utilitaire (unique)",
  "barrette memoire (basique)",
  "blindage (leger)",
  "circuit arcanique (basique)",
  "compartiment de stockage",
  "microforge",
  "moteur (basique)",
  "propulseur (basique)",
  "revetement antimagie (basique)",
  "systeme analytique (basique)",
  "tourelle"
];

export function isLogidroideCreationComposant(name) {
  const n = normalizePeupleText(name);
  if (!n) return false;
  return LOGIDROIDE_CREATION_COMPOSANTS.includes(n);
}
