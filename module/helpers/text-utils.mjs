/**
 * Utilitaires texte et constantes partagées pour Lore & Legacy.
 * Source unique de vérité utilisée par la config, les documents, les fiches et les applications.
 */

export const SYSTEM_ID = "lore-and-legacy";

/**
 * Normalise une chaîne pour les comparaisons insensibles à la casse, aux accents et aux apostrophes typographiques.
 * @param {string} value
 * @returns {string}
 */
export function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "'")
    .replace(/[–—]/g, "-")
    .trim();
}

/**
 * Retire les balises HTML et normalise les espaces pour les aperçus texte et tooltips.
 * @param {string} html
 * @returns {string}
 */
export function stripHtml(html) {
  return String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/** Armes naturelles / raciales exclues de la boutique et de la revente. */
export const NATURAL_WEAPON_NAMES = [
  "mains nues",
  "poings d'acier",
  "morsure",
  "langue prehensile"
];

/** Vérifie si un nom d'arme correspond à une arme naturelle / raciale. */
export function isNaturalWeaponName(name) {
  const n = normalizeText(name);
  return NATURAL_WEAPON_NAMES.some(ex => n.includes(ex));
}

/** Libellés français des 7 Attributs. */
export const ATTRIBUT_LABELS = {
  caractere: "Caractère",
  discernement: "Discernement",
  maitrise: "Maîtrise",
  prestance: "Prestance",
  robustesse: "Robustesse",
  vigueur: "Vigueur",
  fortune: "Fortune"
};

/** Libellés des 6 Attributs hors Fortune (Handicap, Amplificateur d'Attribut...). */
export const NON_FORTUNE_ATTRIBUT_LABELS = {
  caractere: "Caractère",
  discernement: "Discernement",
  maitrise: "Maîtrise",
  prestance: "Prestance",
  robustesse: "Robustesse",
  vigueur: "Vigueur"
};

/** Libellés des 6 écoles de magie. */
export const TYPE_MAGIE_LABELS = {
  illusoire: "Magie Illusoire",
  materielle: "Magie Matérielle",
  rituelle: "Magie Rituelle",
  "magie-personnelle": "Magie Personnelle",
  antimagie: "Antimagie",
  divinatoire: "Magie Divinatoire"
};

/** Vérifie si un Item est une arme (classique ou Arcanotech offensif). */
export function isWeaponItem(item) {
  if (!item) return false;
  if (item.type === "arme") return true;
  return item.type === "arcanotech" && ["armeMelee", "armeTir", "armeJet"].includes(item.system?.sousType);
}

/** Ordre chronologique d'équipement d'une arme (0 par défaut pour les armes héritées). */
export function getWeaponEquipOrder(weapon) {
  const ord = weapon?.flags?.[SYSTEM_ID]?.equipOrder;
  return (typeof ord === "number" && Number.isFinite(ord)) ? ord : 0;
}

/** Trie un tableau d'armes équipées par ordre d'équipement puis alphabétique. */
export function sortEquippedWeapons(weapons) {
  return [...weapons].sort((a, b) => (getWeaponEquipOrder(a) - getWeaponEquipOrder(b)) || a.name.localeCompare(b.name));
}

/** Normalise un UUID de Trait (ajoute le préfixe Compendium si nécessaire). */
export function normalizeTraitUuid(uuid) {
  if (typeof uuid !== "string" || !uuid) return null;
  if (uuid.startsWith("Compendium.")) return uuid;
  if (uuid.startsWith("Item.")) return `Compendium.${SYSTEM_ID}.traits.${uuid}`;
  return null;
}
