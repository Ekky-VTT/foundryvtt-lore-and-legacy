import { SYSTEM_ID, normalizeText } from "./text-utils.mjs";

/**
 * Définition centralisée de tous les Compendiums Lore & Legacy.
 * Permet de résoudre indifféremment :
 *  1) Un Compendium de Monde importé depuis les PDF du MJ (survit aux mises à jour du système)
 *  2) Un Compendium d'un module local privé du MJ (ex: lore-and-legacy-perso.*)
 *  3) Le Compendium intégré du système (lore-and-legacy.*) — 100 % rétrocompatible.
 */
export const SYSTEM_PACK_DEFS = {
  peuples:             { key: "peuples",             worldName: "lnl-peuples",             label: "Peuples d'Empyréa",              type: "Item" },
  traits:              { key: "traits",              worldName: "lnl-traits",              label: "Traits et Handicaps",            type: "Item" },
  "traits-speciaux":   { key: "traits-speciaux",     worldName: "lnl-traits-speciaux",     label: "Traits spéciaux",                type: "Item" },
  atouts:              { key: "atouts",              worldName: "lnl-atouts",              label: "Atouts",                         type: "Item" },
  capacites:           { key: "capacites",           worldName: "lnl-capacites",           label: "Capacités des personnages",      type: "Item" },
  armes:               { key: "armes",               worldName: "lnl-armes",               label: "Armes",                          type: "Item" },
  armures:             { key: "armures",             worldName: "lnl-armures",             label: "Armures",                        type: "Item" },
  "magie-Illusoire":   { key: "magie-Illusoire",     worldName: "lnl-magie-illusoire",     label: "Sortilèges de magie illusoire",  type: "Item" },
  "magie-Materielle":  { key: "magie-Materielle",    worldName: "lnl-magie-materielle",    label: "Sortilèges de magie matérielle", type: "Item" },
  "magie-Rituelle":    { key: "magie-Rituelle",      worldName: "lnl-magie-rituelle",      label: "Sortilèges de magie rituelle",   type: "Item" },
  "magie-personnelle": { key: "magie-personnelle",   worldName: "lnl-magie-personnelle",   label: "Sortilèges de magie personnelle", type: "Item" },
  antimagie:           { key: "antimagie",           worldName: "lnl-antimagie",           label: "Sortilèges d'Antimagie",         type: "Item" },
  "magie-divinatoire": { key: "magie-divinatoire",   worldName: "lnl-magie-divinatoire",   label: "Sortilèges de magie divinatoire", type: "Item" },
  spiritisme:          { key: "spiritisme",          worldName: "lnl-spiritisme",          label: "Invocations",                    type: "Item" },
  arcanotech:          { key: "arcanotech",          worldName: "lnl-arcanotech",          label: "Objets arcanotech",              type: "Item" },
  materiel:            { key: "materiel",            worldName: "lnl-materiel",            label: "Matériel",                       type: "Item" },
  composants:          { key: "composants",          worldName: "lnl-composants",          label: "Composants",                     type: "Item" },
  consommables:        { key: "consommables",        worldName: "lnl-consommables",        label: "Consommables",                   type: "Item" },
  vehicules:           { key: "vehicules",           worldName: "lnl-vehicules",           label: "Véhicules & Karkans",            type: "Actor" }
};

/**
 * Extrait la clé logique d'un identifiant de pack ("lore-and-legacy.traits" ou "traits" -> "traits").
 * @param {string} packKeyOrId
 * @returns {string}
 */
export function resolvePackKey(packKeyOrId) {
  const raw = String(packKeyOrId || "").trim();
  if (!raw) return "";
  if (SYSTEM_PACK_DEFS[raw]) return raw;
  const stripped = raw.replace(/^lore-and-legacy\./, "").replace(/^world\.lnl-/, "");
  if (SYSTEM_PACK_DEFS[stripped]) return stripped;
  const normStripped = normalizeText(stripped);
  for (const def of Object.values(SYSTEM_PACK_DEFS)) {
    if (normalizeText(def.key) === normStripped || normalizeText(def.worldName) === normStripped) {
      return def.key;
    }
  }
  return stripped;
}

/**
 * Retourne le Compendium actif pour une catégorie donnée :
 *  1) Compendium de Monde (`world.lnl-...`) s'il existe et n'est pas vide
 *  2) Compendium système (`lore-and-legacy.<key>`) s'il existe et n'est pas vide
 *  3) Compendium d'un module perso compatible (`*.<key>` ou `*.lnl-<key>`) s'il existe et n'est pas vide
 *  4) Repli sur le Compendium système (même vide) ou de Monde existant.
 *
 * @param {string} packKeyOrId
 * @returns {CompendiumCollection|null}
 */
export function getSystemPack(packKeyOrId) {
  if (!game.packs) return null;
  const key = resolvePackKey(packKeyOrId);
  const def = SYSTEM_PACK_DEFS[key];

  const worldPack = def ? game.packs.get(`world.${def.worldName}`) : null;
  const systemPack = game.packs.get(`${SYSTEM_ID}.${key}`);

  const hasEntries = (p) => Boolean(p && (p.index?.size > 0));

  if (hasEntries(worldPack)) return worldPack;
  if (hasEntries(systemPack)) return systemPack;

  // Recherche d'un éventuel module compendium personnel (ex: mon-module.traits ou mon-module.lnl-traits)
  if (def) {
    const keyLower = def.key.toLowerCase();
    const worldLower = def.worldName.toLowerCase();
    for (const p of game.packs) {
      if (p.metadata?.packageType !== "module") continue;
      if (p.metadata?.type !== def.type) continue;
      const pName = String(p.metadata?.name || "").toLowerCase();
      if ((pName === keyLower || pName === worldLower) && hasEntries(p)) {
        return p;
      }
    }
  }

  return worldPack || systemPack || game.packs.get(packKeyOrId) || null;
}

/**
 * Version asynchrone fiable de `getSystemPack` :
 * charge l'index des Compendiums candidats si Foundry ne l'a pas encore mis en cache (`index.size === 0`),
 * ce qui garantit de toujours trouver un Compendium de Monde (import PDF), Système ou Module perso rempli.
 *
 * @param {string} packKeyOrId
 * @returns {Promise<CompendiumCollection|null>}
 */
export async function resolveSystemPack(packKeyOrId) {
  if (!game.packs) return null;
  const key = resolvePackKey(packKeyOrId);
  const def = SYSTEM_PACK_DEFS[key];

  const candidates = [];
  const push = (p) => {
    if (p && !candidates.includes(p)) candidates.push(p);
  };

  if (def) push(game.packs.get(`world.${def.worldName}`));
  push(game.packs.get(`${SYSTEM_ID}.${key}`));
  if (def) {
    const keyLower = def.key.toLowerCase();
    const worldLower = def.worldName.toLowerCase();
    for (const p of game.packs) {
      if (p.metadata?.packageType !== "module") continue;
      if (p.metadata?.type !== def.type) continue;
      const pName = String(p.metadata?.name || "").toLowerCase();
      if (pName === keyLower || pName === worldLower) push(p);
    }
  }
  push(game.packs.get(packKeyOrId));

  for (const pack of candidates) {
    if (pack.index?.size > 0) return pack;
    try {
      const idx = await pack.getIndex();
      if (idx?.size > 0) return pack;
    } catch (_e) {
      // ignore pack inaccessible
    }
  }

  return candidates[0] || null;
}

/**
 * Indique si le système déclare des Compendiums système (`lore-and-legacy.*`) dans `system.json`.
 * @returns {boolean}
 */
export function hasSystemDeclaredPacks() {
  if (!game.packs) return false;
  for (const p of game.packs) {
    if (p.metadata?.packageName === SYSTEM_ID) return true;
  }
  return false;
}

/**
 * Retourne TOUS les Compendiums disponibles (Monde + Module perso + Système) pour une clé logique,
 * utile pour fusionner des résultats ou vérifier la présence d'un pack.
 * @param {string} packKeyOrId
 * @returns {CompendiumCollection[]}
 */
export function getAllPacksForKey(packKeyOrId) {
  if (!game.packs) return [];
  const key = resolvePackKey(packKeyOrId);
  const def = SYSTEM_PACK_DEFS[key];
  const results = [];
  const seen = new Set();
  const push = (p) => {
    if (p && !seen.has(p.collection)) {
      seen.add(p.collection);
      results.push(p);
    }
  };

  if (def) push(game.packs.get(`world.${def.worldName}`));
  push(game.packs.get(`${SYSTEM_ID}.${key}`));
  if (def) {
    const keyLower = def.key.toLowerCase();
    const worldLower = def.worldName.toLowerCase();
    for (const p of game.packs) {
      if (p.metadata?.packageType !== "module" || p.metadata?.type !== def.type) continue;
      const pName = String(p.metadata?.name || "").toLowerCase();
      if (pName === keyLower || pName === worldLower) push(p);
    }
  }
  return results;
}

/**
 * Vérifie si un Compendium (collection id) correspond à une clé logique donnée (ex: "peuples", "composants").
 * Permet aux hooks visuels (`renderCompendium`) de fonctionner sur les Compendiums de Monde ET du Système.
 * @param {string} collectionId
 * @param {string} targetKey
 * @returns {boolean}
 */
export function isPackCollectionForKey(collectionId, targetKey) {
  const def = SYSTEM_PACK_DEFS[targetKey];
  if (!def || !collectionId) return false;
  const col = String(collectionId).toLowerCase();
  return col === `${SYSTEM_ID}.${def.key}`.toLowerCase()
    || col === `world.${def.worldName}`.toLowerCase()
    || col.endsWith(`.${def.key.toLowerCase()}`)
    || col.endsWith(`.${def.worldName.toLowerCase()}`);
}

/**
 * Retourne (ou crée si nécessaire) le Compendium cible pour l'import PDF.
 * @param {string} packKey
 * @param {"world"|"system"} [target="world"]
 * @returns {Promise<CompendiumCollection|null>}
 */
export async function getOrCreateTargetPack(packKey, target = "world") {
  const key = resolvePackKey(packKey);
  const def = SYSTEM_PACK_DEFS[key];
  if (!def) return null;

  if (target === "system") {
    return game.packs?.get(`${SYSTEM_ID}.${def.key}`) || null;
  }

  const worldColId = `world.${def.worldName}`;
  let pack = game.packs?.get(worldColId) || null;
  if (pack) return pack;

  const CompendiumCls = foundry.documents?.collections?.CompendiumCollection ?? CompendiumCollection;
  pack = await CompendiumCls.createCompendium({
    name: def.worldName,
    label: `${def.label} (L&L)`,
    type: def.type,
    system: SYSTEM_ID
  });

  // Regroupe les compendiums importés dans un dossier dédié si supporté
  try {
    const folderName = "Lore & Legacy (Import PDF)";
    let folder = game.folders?.find(f => f.type === "Compendium" && f.name === folderName);
    if (!folder) {
      folder = await Folder.create({
        name: folderName,
        type: "Compendium",
        color: "#0e3a47"
      });
    }
    if (folder && typeof pack?.setFolder === "function") {
      await pack.setFolder(folder);
    }
  } catch (_e) {
    // Le rangement en dossier est purement cosmétique
  }

  return pack;
}
