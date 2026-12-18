import { normalizeText } from "../../helpers/text-utils.mjs";
import {
  joinLinesClean,
  paragraphsToHtml,
  extractBulletDescriptions,
  buildTableColumns,
  mapSpansToColumns
} from "./pdf-reader.mjs";

// =========================================================================
// ICÔNES FOUNDRY NATIVES PAR CATÉGORIE (aucune ressource protégée)
// =========================================================================
const DEFAULT_ICONS = {
  peuple: "icons/environment/people/group.webp",
  trait: "icons/magic/symbols/runes-star-blue.webp",
  traitLang: "icons/sundries/scrolls/scroll-bound-tan-red.webp",
  capacite: "icons/skills/trades/academics-book-study-runes.webp",
  atout: "icons/sundries/gaming/chess-queen-gold.webp",
  armeMelee: "icons/weapons/swords/sword-guard-worn.webp",
  armeDistance: "icons/weapons/bows/shortbow-leather.webp",
  armeFeu: "icons/weapons/guns/rifle-bolt-action.webp",
  armeJet: "icons/weapons/thrown/boomerang.webp",
  armureLegere: "icons/equipment/chest/breastplate-layered-leather-brown.webp",
  armureLourde: "icons/equipment/chest/breastplate-metal-scaled-grey.webp",
  bouclier: "icons/equipment/shield/heater-steel-gold.webp",
  accessoire: "icons/equipment/feet/boots-leather-brown.webp",
  arcanotechArme: "icons/weapons/swords/sword-guard-worn.webp",
  arcanotechArtefact: "icons/commodities/tech/cog-brass.webp",
  materiel: "icons/containers/bags/pack-leather-brown.webp",
  composant: "icons/commodities/tech/metal-claws.webp",
  potion: "icons/consumables/potions/bottle-round-corked-red.webp",
  poison: "icons/consumables/potions/vial-cork-green.webp",
  vivres: "icons/consumables/food/bowl-stew-brown.webp",
  substance: "icons/consumables/potions/vial-cork-purple.webp",
  sortilege: "icons/magic/symbols/runes-carved-stone-purple.webp",
  invocation: "icons/magic/nature/elemental-spirit-blue.webp",
  vehicule: "icons/svg/upgrade.svg"
};

/** Traits indissociables (ne doivent jamais être marqués soignables automatiquement). */
const NON_SOIGNABLE_TRAIT_KEYS = [
  "casse-cou", "casse cou", "cerebral", "narcissique", "brutal", "finesse",
  "bourrin", "jouet du destin", "sciatique", "artificiel", "electronique",
  "inalterable", "handicap", "implant bionique", "logiciel experimental",
  "senior", "ecole de la vie", "precoce", "autodidacte", "ambidextre", "incarne"
];

// =========================================================================
// UTILITAIRES INTERNES DE PARSING
// =========================================================================

function toInt(str, fallback = 0) {
  const m = String(str || "").replace(/\s+/g, "").match(/-?\d+/);
  return m ? parseInt(m[0], 10) : fallback;
}

function toFloat(str, fallback = 0) {
  const m = String(str || "").replace(",", ".").match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : fallback;
}

const PRESERVE_UPPER_TOKENS = new Set([
  "PM", "PV", "DD", "RDC", "PNJ", "PJ", "MJ", "CD", "PC", "ENC", "DUR", "RAP",
  "VIG", "CAR", "DIS", "MAI", "PRE", "ROB", "FOR", "1M", "2M",
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"
]);

const SMALL_FR_WORDS = new Set([
  "de", "du", "des", "la", "le", "les", "d", "l", "à", "a", "au", "aux",
  "en", "et", "ou", "sur", "un", "une", "par", "pour", "dans", "avec", "sans", "vers"
]);

/**
 * Corrige les artefacts de petites capitales PDF (ex: "RéSISTANCE", "MAîTRE", "DURABILITé", "sorcEllEriE×2minutes")
 * et optionnellement adoucit les expressions TOUT EN MAJUSCULES dans les champs Durée / Difficulté.
 */
function cleanSmallCapsText(str, { normalizeAllCaps = false } = {}) {
  let raw = String(str || "").replace(/\s+/g, " ").trim();
  if (!raw) return "";

  // Convertit d'éventuelles petites capitales Unicode (U+1D00..U+1D7F, ex: ᴇ, ʀ, ᴛ) en lettres latines standards
  const SMALL_CAP_MAP = {
    "ᴀ": "a", "ʙ": "b", "ᴄ": "c", "ᴅ": "d", "ᴇ": "e", "ꜰ": "f", "ɢ": "g", "ʜ": "h",
    "ɪ": "i", "ᴊ": "j", "ᴋ": "k", "ʟ": "l", "ᴍ": "m", "ɴ": "n", "ᴏ": "o", "ᴘ": "p",
    "ʀ": "r", "ꜱ": "s", "ᴛ": "t", "ᴜ": "u", "ᴠ": "v", "ᴡ": "w", "ʏ": "y", "ᴢ": "z"
  };
  raw = raw.replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ]/g, ch => SMALL_CAP_MAP[ch] || ch);

  let isFirstWord = true;
  let afterPlusOrParen = false;

  let cleaned = raw.replace(/[A-Za-zÀ-ÖØ-öø-ÿŒœÆæ0-9]+|[^\sA-Za-zÀ-ÖØ-öø-ÿŒœÆæ0-9]+/g, (tok) => {
    // Ponctuation / opérateurs
    if (!/[A-Za-zÀ-ÖØ-öø-ÿŒœÆæ]/.test(tok)) {
      if (/[(.!?:;+\/]/.test(tok)) afterPlusOrParen = true;
      return tok;
    }

    // Codes de dés (ex: 1D8, 2D6) ou sigles reconnus (PM, PV, DD, RDC...)
    if (/^\d+[dD]\d+$/.test(tok)) {
      isFirstWord = false;
      afterPlusOrParen = false;
      return tok.toUpperCase();
    }
    const up = tok.toUpperCase();
    if (tok === up && PRESERVE_UPPER_TOKENS.has(up)) {
      isFirstWord = false;
      afterPlusOrParen = false;
      return tok;
    }

    const low = tok.toLowerCase();
    const hasLower = /[a-zà-öø-ÿœæ]/.test(tok);
    const hasUpperAfter0 = tok.length > 1 && /[A-ZÀ-ÖØ-ÞŒÆ]/.test(tok.slice(1));
    const isAllUpper = !hasLower && /[A-ZÀ-ÖØ-ÞŒÆ]{2,}/.test(tok);

    let out = tok;
    if (hasLower && hasUpperAfter0) {
      // Casse mixte cassée par petites capitales PDF (ex: "RéSISTANCE", "MAîTRE", "sorcEllEriE", "hEURES")
      const keepLeadingCap = isFirstWord || afterPlusOrParen || (/[A-ZÀ-ÖØ-ÞŒÆ]/.test(tok[0]) && !SMALL_FR_WORDS.has(low));
      out = keepLeadingCap ? (low[0].toUpperCase() + low.slice(1)) : low;
    } else if (normalizeAllCaps && isAllUpper) {
      // Expressions en petites capitales / tout majuscules dans Durée / Difficulté
      const keepCap = isFirstWord || afterPlusOrParen;
      out = (keepCap && !SMALL_FR_WORDS.has(low)) ? (low[0].toUpperCase() + low.slice(1)) : low;
    }

    isFirstWord = false;
    afterPlusOrParen = false;
    return out;
  });

  // Corrige les espaces collés autour des opérateurs et unités dans les champs Durée / Difficulté ("sorcEllEriE×2minutes" -> "Sorcellerie × 2 minutes")
  if (normalizeAllCaps) {
    cleaned = cleaned
      .replace(/([A-Za-zÀ-ÖØ-öø-ÿŒœÆæ0-9)])\s*([×÷+])\s*([A-Za-zÀ-ÖØ-öø-ÿŒœÆæ0-9(])/g, "$1 $2 $3")
      .replace(/(\d)(secondes?|minutes?|heures?|jours?|semaines?|mois|tours?|m[eè]tres?)\b/gi, "$1 $2")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Assure une majuscule sur la toute première lettre si le texte commence par une lettre
  return cleaned.replace(/^([a-zà-öø-ÿœæ])/, m => m.toUpperCase());
}

function titleCaseClean(str) {
  const s = cleanSmallCapsText(str, { normalizeAllCaps: false });
  if (!s) return "";
  // Si tout en majuscules, on met en casse titre propre
  if (s === s.toUpperCase() && /[A-ZÀÂÄÉÈÊËÎÏÔÖÙÛÜÇÆŒ]{3,}/.test(s)) {
    const smallWords = new Set(["de", "du", "des", "la", "le", "les", "d'", "l'", "à", "au", "aux", "en", "et", "ou", "sur", "un", "une"]);
    return s.toLowerCase().split(" ").map((w, idx) => {
      if (idx > 0 && smallWords.has(w)) return w;
      return w.replace(/^([a-zàâäéèêëîïôöùûüçæœ])/, m => m.toUpperCase());
    }).join(" ");
  }
  return s;
}

/**
 * Trouve l'index de page (0-based dans `pages`) d'un chapitre en ignorant la Table des Matières.
 */
function findChapterPage(pages, matcher, { minPageIndex = 6, maxPageIndex = pages.length - 1, minFontSize = 0 } = {}) {
  for (let i = Math.max(0, minPageIndex); i <= Math.min(pages.length - 1, maxPageIndex); i++) {
    for (const line of pages[i].lines) {
      if (minFontSize > 0 && line.fontSize < minFontSize) continue;
      if (matcher(line)) return i;
    }
  }
  return -1;
}

/**
 * Aplatit les lignes d'une plage de pages `[startIdx, endIdxExclusive)`.
 */
function sliceLines(pages, startIdx, endIdxExclusive) {
  if (startIdx < 0) return [];
  const end = Math.min(pages.length, endIdxExclusive > startIdx ? endIdxExclusive : pages.length);
  const out = [];
  for (let i = startIdx; i < end; i++) {
    for (const l of pages[i].lines) out.push(l);
  }
  return out;
}

/**
 * Détecte si une ligne correspond à un en-tête de tableau d'équipement (et combien de lignes d'en-tête elle couvre).
 */
function detectTableHeader(lines, idx, predicate) {
  const l1 = lines[idx];
  if (!l1) return null;
  if (predicate(l1.norm, l1)) {
    // Vérifie si la ligne suivante complète un en-tête sur 2 lignes (ex: "CODE DE" + "PROTECTION", "MOD." + "RAP.")
    const l2 = lines[idx + 1];
    const headerLines = [l1];
    if (l2 && Math.abs(l1.y - l2.y) <= 16 && !/^\d/.test(l2.text) && l2.spans.length <= l1.spans.length && !/^[•●▪]/.test(l2.text)) {
      const n2 = l2.norm;
      if (/(protection|rap\.?|inst\.?|recette|degats|arcanotech|partic|portee|mun|moy|max)/.test(n2)) {
        headerLines.push(l2);
      }
    }
    const cols = buildTableColumns(headerLines);
    if (cols.length >= 3) {
      return { cols, nextIdx: idx + headerLines.length };
    }
  }
  return null;
}

/**
 * Lit les lignes d'un tableau à partir de `startIdx` jusqu'à une rupture (titre, puce, paragraphe long ou fin).
 * Gère les cellules sur plusieurs lignes (continuation si la colonne 0 n'a pas de nouvelle valeur chiffrée sur les autres colonnes).
 */
function readTableRows(lines, startIdx, cols, stopPredicate = null) {
  const rows = [];
  let i = startIdx;
  let lastPageNum = lines[startIdx]?.pageNum ?? null;

  while (i < lines.length) {
    const line = lines[i];
    if (stopPredicate && stopPredicate(line)) break;
    if (/^[•●▪]\s+/.test(line.text)) break;
    if (line.fontSize >= 12.5 && line.spans.length <= 4 && !/\d/.test(line.text)) break;
    // Rupture si paragraphe de prose sur toute la largeur sans colonnes alignées
    if (line.spans.length === 1 && line.text.length > 65) break;

    const cells = mapSpansToColumns(line.spans, cols);
    const nonEmptyCount = cells.filter(Boolean).length;
    if (nonEmptyCount === 0) { i++; continue; }

    // Détecte une ligne de continuation d'une cellule multi-ligne (ex: 2e ligne du nom ou de l'effet)
    const numericColsFilled = cells.slice(1).filter(c => /\d|infini|--|—|voir/i.test(c)).length;

    // Ne colle jamais un titre / paragraphe de la page suivante sur la dernière ligne du tableau précédent
    if (lastPageNum !== null && line.pageNum !== lastPageNum && numericColsFilled === 0) {
      break;
    }

    if (rows.length > 0 && numericColsFilled === 0 && nonEmptyCount <= 2) {
      const prev = rows[rows.length - 1];
      for (let c = 0; c < cells.length; c++) {
        if (cells[c]) {
          prev[c] = prev[c] ? `${prev[c]} ${cells[c]}` : cells[c];
        }
      }
    } else if (cells[0] || numericColsFilled >= 2) {
      // Ignore les lignes parasites qui répètent l'en-tête
      const joinedNorm = normalizeText(cells.join(" "));
      if (/^(armes|armures|boucliers|accessoires|materiel|poisons|potions|composant|artefacts)\s+(enc|dur|mys|effet)/.test(joinedNorm)) {
        i++;
        continue;
      }
      rows.push(cells);
      lastPageNum = line.pageNum;
    } else {
      break;
    }
    i++;
  }

  return { rows, nextIdx: i };
}

function findColIdx(cols, regex) {
  return cols.findIndex(c => regex.test(c.norm));
}

function lookupBullet(bulletsMap, itemName) {
  const n = normalizeText(itemName);
  if (bulletsMap.has(n)) return bulletsMap.get(n);
  const base = normalizeText(itemName.replace(/\s*\([^)]*\)\s*$/, ""));
  if (bulletsMap.has(base)) return bulletsMap.get(base);
  for (const [k, v] of bulletsMap.entries()) {
    if (n.startsWith(k) || k.startsWith(base)) return v;
  }
  return null;
}

// =========================================================================
// PARSEURS GÉNÉRIQUES DE SECTIONS (TRAITS, ATOUTS, CAPACITÉS, SORTILÈGES)
// =========================================================================

/**
 * Parse une liste de Traits (Livre de Base chap. VI ou Compagnon Nouveaux Traits).
 * Repère chaque entrée via son titre suivi immédiatement d'une ligne `Coût : X`.
 */
function parseTraitsLines(lines, bodyFontSize) {
  const traits = [];
  const entries = [];
  let current = null;

  const isSectionBanner = (line) =>
    /^(vi\.\s*traits|nouveaux\s+traits|traits\s+linguistiques|regles\s+avancees)/i.test(line.norm);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isSectionBanner(line)) continue;

    // Détection fiable d'un titre de Trait :
    // ligne courte non terminée par un point, dont une des 2 lignes suivantes commence par "Coût :" ou "Restrictions :" ou "Acquisition :"
    const next1 = lines[i + 1]?.norm || "";
    const next2 = lines[i + 2]?.norm || "";
    const followedByTraitMeta =
      /^cout\s*:/.test(next1) ||
      (/^restrictions?\s*:/.test(next1) && /^cout\s*:/.test(next2)) ||
      /^acquisition\s*:/.test(next1);

    const looksLikeTitle =
      line.text.length >= 3 &&
      line.text.length <= 55 &&
      !/[.!?]$/.test(line.text) &&
      !/^(effet|cout|restrictions?|exclusivite|objet|substance|note|exemple)\s*:/i.test(line.norm) &&
      (line.fontSize >= bodyFontSize * 1.08 || line.isBold);

    if (looksLikeTitle && followedByTraitMeta) {
      if (current) entries.push(current);
      current = { name: titleCaseClean(line.text), bodyLines: [] };
      continue;
    }

    if (current) {
      current.bodyLines.push(line);
    }
  }
  if (current) entries.push(current);

  for (const entry of entries) {
    // Reconstitue les paragraphes (nouveau paragraphe sur labels Coût/Effet/Restrictions/Exclusivité ou indentation)
    const paragraphs = [];
    let buf = [];
    let cout = 0;

    for (const l of entry.bodyLines) {
      const mCout = l.norm.match(/^cout\s*:\s*(\d+)/);
      if (mCout) {
        cout = parseInt(mCout[1], 10);
        // Si la ligne contient aussi un commentaire (ex: "Coût : Ce Trait est automatiquement attribué..."), on le garde
        if (l.text.length > 16) {
          if (buf.length) { paragraphs.push(joinLinesClean(buf)); buf = []; }
          paragraphs.push(l.text);
        }
        continue;
      }
      if (/^cout\s*:/.test(l.norm)) {
        const anyNum = l.text.match(/\b(\d+)\b/);
        if (anyNum) cout = parseInt(anyNum[1], 10);
        if (buf.length) { paragraphs.push(joinLinesClean(buf)); buf = []; }
        paragraphs.push(l.text);
        continue;
      }

      const startsNewPara =
        /^(effet|restrictions?|exclusivite|objet|substance|acquisition|note)\s*:/i.test(l.norm) ||
        l.firstSpanBold && /^(effet|restrictions?|exclusivite|objet|substance|acquisition|note)/i.test(l.norm);

      if (startsNewPara && buf.length) {
        paragraphs.push(joinLinesClean(buf));
        buf = [];
      }
      buf.push(l.text);
    }
    if (buf.length) paragraphs.push(joinLinesClean(buf));

    const plainAll = normalizeText(paragraphs.join(" "));
    const nName = normalizeText(entry.name);
    const explicitlyUncurable = plainAll.includes("ne peut pas etre « gueri »") || plainAll.includes("ne peut pas etre gueri");
    const hasAdversity = plainAll.includes("adversite") || plainAll.includes("malus") || plainAll.includes("reduite de moitie");
    const isNonSoignableByRule = NON_SOIGNABLE_TRAIT_KEYS.some(k => nName.includes(k));
    const soignable = Boolean(hasAdversity && !explicitlyUncurable && !isNonSoignableByRule);

    traits.push({
      name: entry.name,
      type: "trait",
      img: DEFAULT_ICONS.trait,
      system: {
        cout,
        soignable,
        soigne: false,
        description: paragraphsToHtml(paragraphs)
      }
    });
  }

  return traits;
}

/**
 * Parse les Capacités du Livre de Base (chap. VII) regroupées par Attribut lié.
 */
function parseCapacitesLines(lines, bodyFontSize) {
  const capacites = [];
  let currentAttr = "caractere";
  let current = null;

  const attrHeadingMap = [
    { re: /capacites\s+liees\s+au\s+caractere/, key: "caractere" },
    { re: /capacites\s+liees\s+au\s+discernement/, key: "discernement" },
    { re: /capacites\s+liees\s+a\s+la\s+maitrise/, key: "maitrise" },
    { re: /capacites\s+liees\s+a\s+la\s+prestance/, key: "prestance" },
    { re: /capacites\s+liees\s+a\s+la\s+robustesse/, key: "robustesse" },
    { re: /capacites\s+liees\s+a\s+la\s+vigueur/, key: "vigueur" },
    { re: /^cas\s+particulier/, key: "caractere" }
  ];

  const flush = () => {
    if (!current) return;
    // On ignore l'ancienne capacité Ambidextrie (remplacée par le Trait Ambidextre du Compagnon)
    if (normalizeText(current.name).includes("ambidextrie")) {
      current = null;
      return;
    }
    const paragraphs = [];
    let buf = [];
    for (const l of current.bodyLines) {
      if (/^(materiel requis|degre de difficulte|sortileges de depart|equipement de depart|difficulte)\s*:/i.test(l.norm) && buf.length) {
        paragraphs.push(joinLinesClean(buf));
        buf = [];
      }
      buf.push(l.text);
    }
    if (buf.length) paragraphs.push(joinLinesClean(buf));

    capacites.push({
      name: current.name,
      type: "capacite",
      img: DEFAULT_ICONS.capacite,
      system: {
        valeur: 0,
        attributLie: current.attributLie,
        passif: current.passif,
        fortune: false,
        adversite: false,
        description: paragraphsToHtml(paragraphs)
      }
    });
    current = null;
  };

  for (const line of lines) {
    const matchedAttr = attrHeadingMap.find(h => h.re.test(line.norm));
    if (matchedAttr) {
      flush();
      currentAttr = matchedAttr.key;
      continue;
    }

    // Titre de capacité : "Nom (A)" ou "Nom (P)" ou "Nom (Peuple) (A)"
    const mCap = line.text.match(/^(.{2,45}?)\s*\(([AP])\)\s*$/);
    if (mCap && (line.fontSize >= bodyFontSize * 1.05 || line.isBold)) {
      flush();
      let cleanName = titleCaseClean(mCap[1].trim());
      // Nettoie les mentions "(Préciser)" ou "(Dakti)" "(Orc)" "(Désincarné)" "(Ælfyn)" pour matcher les noms attendus par le système
      cleanName = cleanName
        .replace(/\s*\((?:pr[eé]ciser|dakti|orc|d[eé]sincarn[eé]|[æa]elfyn|agamide)\)\s*$/i, "")
        .trim();
      current = {
        name: cleanName,
        attributLie: currentAttr,
        passif: mCap[2].toUpperCase() === "P",
        bodyLines: []
      };
      continue;
    }

    if (current) {
      // Stoppe si on tombe sur un encadré de tableau "Difficulté de la Capacité ..."
      if (/^difficulte\s+de\s+la\s+capacite/i.test(line.norm)) continue;
      current.bodyLines.push(line);
    }
  }
  flush();
  return capacites;
}

/**
 * Parse les Atouts du Compagnon groupés par Attribut.
 */
function parseAtoutsLines(lines, bodyFontSize) {
  const atouts = [];
  let currentAttr = "caractere";
  let current = null;

  const attrMap = [
    { re: /^atouts\s+de\s+caractere/, key: "caractere" },
    { re: /^atouts\s+de\s+discernement/, key: "discernement" },
    { re: /^atouts\s+de\s+maitrise/, key: "maitrise" },
    { re: /^atouts\s+de\s+prestance/, key: "prestance" },
    { re: /^atouts\s+de\s+robustesse/, key: "robustesse" },
    { re: /^atouts\s+de\s+vigueur/, key: "vigueur" },
    { re: /^atouts\s+de\s+fortune/, key: "fortune" }
  ];

  const flush = () => {
    if (!current) return;
    const desc = joinLinesClean(current.bodyLines.map(l => l.text));
    atouts.push({
      name: current.name,
      type: "atout",
      img: DEFAULT_ICONS.atout,
      system: {
        cout: current.cout,
        attribut: current.attribut,
        description: paragraphsToHtml([desc])
      }
    });
    current = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^proposer\s+de\s+nouveaux\s+atouts/i.test(line.norm)) {
      flush();
      break;
    }
    const matchedAttr = attrMap.find(a => a.re.test(line.norm));
    if (matchedAttr) {
      flush();
      currentAttr = matchedAttr.key;
      continue;
    }

    const next1 = lines[i + 1]?.norm || "";
    if (/^cout\s+d'apprentissage\s*:/.test(next1) && line.text.length <= 50 && (line.isBold || line.fontSize >= bodyFontSize * 1.04)) {
      flush();
      const mCost = next1.match(/(\d+)/);
      current = {
        name: titleCaseClean(line.text),
        attribut: currentAttr,
        cout: mCost ? parseInt(mCost[1], 10) : 5,
        bodyLines: []
      };
      i++; // saute la ligne "Coût d'apprentissage : X Astres"
      continue;
    }

    if (current) {
      current.bodyLines.push(line);
    }
  }
  flush();
  return atouts;
}

/**
 * Parse les Sortilèges (Livre de Base ou Compagnon) en les ventilant par école (packKey).
 */
function parseSortilegesLines(lines, bodyFontSize) {
  const byPack = {
    "magie-Illusoire": [],
    "magie-Materielle": [],
    "magie-Rituelle": [],
    "antimagie": [],
    "magie-divinatoire": []
  };

  let currentSchool = null; // { packKey, typeMagie }
  let current = null;

  const schoolHeaders = [
    { re: /^(?:sortileges\s+de\s+)?magie\s+illusoire$/, packKey: "magie-Illusoire", typeMagie: "illusoire" },
    { re: /^(?:sortileges\s+de\s+)?magie\s+materielle$/, packKey: "magie-Materielle", typeMagie: "materielle" },
    { re: /^(?:sortileges\s+de\s+)?magie\s+rituelle$/, packKey: "magie-Rituelle", typeMagie: "rituelle" },
    { re: /^(?:sortileges\s+d')?antimagie$/, packKey: "antimagie", typeMagie: "antimagie" },
    { re: /^(?:sortileges\s+de\s+)?magie\s+divinatoire$/, packKey: "magie-divinatoire", typeMagie: "divinatoire" }
  ];

  const flush = () => {
    if (!current || !current.school) { current = null; return; }
    const paragraphs = [];
    let buf = [];
    for (const l of current.descLines) {
      if (/^[•●▪]\s+/.test(l.text)) {
        if (buf.length) { paragraphs.push(cleanSmallCapsText(joinLinesClean(buf), { normalizeAllCaps: false })); buf = []; }
        buf.push(l.text);
      } else {
        buf.push(l.text);
      }
    }
    if (buf.length) paragraphs.push(cleanSmallCapsText(joinLinesClean(buf), { normalizeAllCaps: false }));

    const descPlain = normalizeText(paragraphs.join(" "));
    // Détecte automatiquement les sorts d'attaque infligeant des dégâts (ex: "1D8 + 4 points de dégâts", "inflige 2D8")
    const mDmg = descPlain.match(/(?:inflige|subit|degats(?:\s+de)?|perd)[^.]{0,40}?(\d+\s*d\s*\d+)(?:\s*\+\s*(\d+))?/i);
    const sortAttaque = Boolean(mDmg);
    const degatsBase = mDmg ? mDmg[1].replace(/\s+/g, "").toLowerCase() : "1d8";
    const degatsBonus = (mDmg && mDmg[2]) ? parseInt(mDmg[2], 10) : 0;

    let cible = "unique";
    const cibleNorm = normalizeText(current.cibleRaw);
    if (cibleNorm.includes("personnel") || cibleNorm.includes("lanceur") || cibleNorm.includes("lui-meme")) cible = "personnelle";
    else if (cibleNorm.includes("zone") || cibleNorm.includes("rayon") || cibleNorm.includes("multiple") || cibleNorm.includes("tous")) cible = "zone";

    const isRituel = current.school.typeMagie === "rituelle";
    const participants = Math.max(1, current.participants || 1);
    const coutParPart = current.coutParParticipant || (isRituel && current.coutTotal ? Math.ceil(current.coutTotal / participants) : current.coutPM);
    const coutTotal = current.coutTotal || (isRituel ? coutParPart * participants : current.coutPM);

    const cleanDuree = cleanSmallCapsText(current.duree, { normalizeAllCaps: true }) || "Instantané";
    const cleanDifficulte = cleanSmallCapsText(current.difficulte, { normalizeAllCaps: true })
      || (current.school.typeMagie === "antimagie" ? "Variable (tableau)" : "10");

    byPack[current.school.packKey].push({
      name: current.name,
      type: "sortilege",
      img: DEFAULT_ICONS.sortilege,
      system: {
        typeMagie: current.school.typeMagie,
        coutPM: isRituel ? coutTotal : current.coutPM,
        cible,
        duree: cleanDuree,
        difficulte: cleanDifficulte,
        participantsRecommandes: participants,
        coutParParticipant: isRituel ? coutParPart : 0,
        coutTotal: isRituel ? coutTotal : 0,
        sortAttaque,
        degatsBase,
        degatsBonus,
        description: paragraphsToHtml(paragraphs)
      }
    });
    current = null;
  };

  const isSpellMetaLabel = (n) =>
    /^cout(?:\s+en\s+pm)?(?:\s+total|\s+par\s+participant)?\s*:/.test(n) ||
    /^(?:nombre\s+recommande\s+de\s+)?participants?(?:\s+recommandes?)?\s*:/.test(n) ||
    /^(?:cible|portee)\s*:/.test(n) ||
    /^(?:degre\s+de\s+)?difficulte\s*:/.test(n) ||
    /^duree\s*:/.test(n);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Détection d'un changement d'école
    const matchedSchool = schoolHeaders.find(s => s.re.test(line.norm));
    if (matchedSchool && (line.fontSize >= bodyFontSize * 1.15 || line.isBold)) {
      flush();
      currentSchool = matchedSchool;
      continue;
    }

    if (!currentSchool) continue;

    // Détection d'un nouveau sortilège : titre suivi d'une ligne "Coût en PM :" / "Nombre recommandé de participants :" / "Participants :"
    const next1 = lines[i + 1]?.norm || "";
    const next2 = lines[i + 2]?.norm || "";
    const hasSpellMetaNext =
      /^cout(?:\s+en\s+pm)?(?:\s+total|\s+par\s+participant)?\s*:/.test(next1) ||
      (/^(?:nombre\s+recommande\s+de\s+)?participants?(?:\s+recommandes?)?\s*:/.test(next1) && /^cout/.test(next2));

    const looksLikeTitle =
      line.text.length >= 2 &&
      line.text.length <= 55 &&
      !/[.!?]$/.test(line.text) &&
      !/^(cout|cible|degre|difficulte|duree|portee|participants?|effet)/i.test(line.norm) &&
      (line.isBold || line.fontSize >= bodyFontSize * 1.05);

    if (looksLikeTitle && hasSpellMetaNext) {
      flush();
      current = {
        name: titleCaseClean(line.text),
        school: currentSchool,
        coutPM: 0,
        coutTotal: 0,
        coutParParticipant: 0,
        participants: 1,
        cibleRaw: "",
        difficulte: "",
        duree: "",
        inMeta: true,
        lastMetaField: "",
        lastMetaY: line.y,
        lastMetaPage: line.pageNum,
        descLines: []
      };
      continue;
    }

    if (!current) continue;

    // Parse les métadonnées en tête du sortilège (y compris les valeurs longues sur plusieurs lignes)
    if (current.inMeta) {
      if (/^cout(?:\s+en\s+pm)?\s+total\s*:/.test(line.norm)) {
        current.coutTotal = toInt(line.text, 0);
        current.lastMetaField = "";
        current.lastMetaY = line.y;
        current.lastMetaPage = line.pageNum;
        continue;
      }
      if (/^cout(?:\s+en\s+pm)?\s+par\s+participant\s*:/.test(line.norm)) {
        current.coutParParticipant = toInt(line.text, 0);
        current.lastMetaField = "";
        current.lastMetaY = line.y;
        current.lastMetaPage = line.pageNum;
        continue;
      }
      if (/^cout(?:\s+en\s+pm)?\s*:/.test(line.norm)) {
        current.coutPM = toInt(line.text, 0);
        // Cas rituel compact : "Coût : 30 PM (5 participants, 6 PM chacun)"
        const mPart = line.norm.match(/(\d+)\s*participants?/);
        if (mPart) current.participants = parseInt(mPart[1], 10);
        const mEach = line.norm.match(/(\d+)\s*pm\s*(?:par|chacun)/);
        if (mEach) current.coutParParticipant = parseInt(mEach[1], 10);
        current.lastMetaField = "";
        current.lastMetaY = line.y;
        current.lastMetaPage = line.pageNum;
        continue;
      }
      if (/^(?:nombre\s+recommande\s+de\s+)?participants?(?:\s+recommandes?)?\s*:/.test(line.norm)) {
        current.participants = Math.max(1, toInt(line.text, 1));
        current.lastMetaField = "";
        current.lastMetaY = line.y;
        current.lastMetaPage = line.pageNum;
        continue;
      }
      if (/^(?:cible|portee)\s*:/.test(line.norm)) {
        current.cibleRaw = line.text.replace(/^[^:]+:\s*/, "").trim();
        current.lastMetaField = "cibleRaw";
        current.lastMetaY = line.y;
        current.lastMetaPage = line.pageNum;
        continue;
      }
      if (/^(?:degre\s+de\s+)?difficulte\s*:/.test(line.norm)) {
        current.difficulte = line.text.replace(/^[^:]+:\s*/, "").trim();
        current.lastMetaField = "difficulte";
        current.lastMetaY = line.y;
        current.lastMetaPage = line.pageNum;
        continue;
      }
      if (/^duree\s*:/.test(line.norm)) {
        current.duree = line.text.replace(/^[^:]+:\s*/, "").trim();
        current.lastMetaField = "duree";
        current.lastMetaY = line.y;
        current.lastMetaPage = line.pageNum;
        continue;
      }

      // Détecte une ligne de suite d'un champ texte long (ex: Degré de Difficulté sur 2 lignes dans Saut Temporel, ou Durée longue)
      if (current.lastMetaField) {
        const prevVal = current[current.lastMetaField] || "";
        // Cas 1 : un autre label de métadonnée suit dans les 1 à 3 prochaines lignes (ex: "Durée :" après une Difficulté sur 2 lignes)
        let hasAnotherMetaAhead = false;
        for (let k = i + 1; k < Math.min(lines.length, i + 4); k++) {
          const kn = lines[k].norm;
          if (schoolHeaders.some(s => s.re.test(kn))) break;
          if (isSpellMetaLabel(kn)) {
            hasAnotherMetaAhead = true;
            break;
          }
        }
        // Cas 2 : dernier champ méta (souvent Durée) qui déborde sur la ligne suivante
        const openParens = (prevVal.match(/\(/g) || []).length;
        const closeParens = (prevVal.match(/\)/g) || []).length;
        const danglingEnd = /(?:[,;:+\-/÷×(]|(?:\b(?:de|du|des|la|le|les|au|aux|en|ou|et|à|par|pour|selon|voir|jusqu'à|avec|sans|mais|d'|l')))$/i.test(prevVal);
        const startsLikeContinuation = /^[a-zàâäéèêëîïôöùûüçœæ0-9(+÷×\-)]/.test(line.text);
        const closeVertically = (line.pageNum === current.lastMetaPage && (current.lastMetaY - line.y) <= 22);

        if (hasAnotherMetaAhead || ((openParens > closeParens || danglingEnd || startsLikeContinuation) && closeVertically)) {
          current[current.lastMetaField] = joinLinesClean([prevVal, line.text]);
          current.lastMetaY = line.y;
          current.lastMetaPage = line.pageNum;
          continue;
        }
      }

      current.inMeta = false;
    }

    current.descLines.push(line);
  }
  flush();
  return byPack;
}

// =========================================================================
// PARSEURS D'ÉQUIPEMENT (ARMES, ARMURES, ARCANOTECH, MATÉRIEL, CONSOMMABLES, COMPOSANTS)
// =========================================================================

function parseArmesLines(lines) {
  const armes = [];
  const bullets = extractBulletDescriptions(lines);
  let currentType = "melee";
  let currentMunition = "aucune";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^armes\s+de\s+melee/i.test(line.norm)) { currentType = "melee"; currentMunition = "aucune"; }
    else if (/^armes\s+de\s+jet/i.test(line.norm)) { currentType = "jet"; currentMunition = "aucune"; }
    else if (/^armes\s+de\s+trait/i.test(line.norm)) { currentType = "distance"; currentMunition = "fleches"; }
    else if (/^armes\s+a\s+feu/i.test(line.norm)) { currentType = "distance"; currentMunition = "balles"; }

    const hdr = detectTableHeader(lines, i, (n) =>
      /(armes|dagues|epees|haches|lances|contondantes)/.test(n) &&
      n.includes("enc") &&
      (n.includes("degats") || n.includes("cd")) &&
      n.includes("cout")
    );
    if (!hdr) continue;

    const { cols, nextIdx } = hdr;
    const tableTitle = cols[0]?.norm || "";
    let tableType = currentType;
    let tableMun = currentMunition;
    if (/jet/.test(tableTitle)) { tableType = "jet"; tableMun = "aucune"; }
    else if (/trait/.test(tableTitle)) { tableType = "distance"; tableMun = "fleches"; }
    else if (/feu/.test(tableTitle)) { tableType = "distance"; tableMun = "balles"; }
    else if (/(contondantes|dagues|epees|haches|lances|melee)/.test(tableTitle)) { tableType = "melee"; tableMun = "aucune"; }

    const idxEnc = findColIdx(cols, /enc/);
    const idxDmg = findColIdx(cols, /degats|\bcd\b/);
    const idxPortee = findColIdx(cols, /portee/);
    const idxPMoy = findColIdx(cols, /p\.?\s*moy/);
    const idxPMax = findColIdx(cols, /p\.?\s*max/);
    const idxMun = findColIdx(cols, /mun|charg/);
    const idxDur = findColIdx(cols, /dur/);
    const idxCout = findColIdx(cols, /cout|prix/);

    const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
    i = endIdx - 1;

    for (const row of rows) {
      const name = row[0]?.trim();
      if (!name || name.length < 2) continue;
      const b = lookupBullet(bullets, name);
      const nName = normalizeText(name);

      // Détermination munitions & rafale
      let typeMunition = tableMun;
      if (tableType === "distance") {
        if (nName.includes("arbalete")) typeMunition = "carreaux";
        else if (nName.includes("sarbacane")) typeMunition = "flechettes";
        else if (nName.includes("arc")) typeMunition = "fleches";
        else if (nName.includes("grenade") || nName.includes("lance-grenade")) typeMunition = "grenades";
      }

      const rawMun = idxMun >= 0 ? row[idxMun] : "";
      const slashMunMatch = String(rawMun).match(/\/\s*(\d+)/);
      const munitionsMax = slashMunMatch ? parseInt(slashMunMatch[1], 10) : (rawMun ? toInt(rawMun, 0) : 0);
      const descText = b?.description || "";
      const rafale = /rafale/i.test(descText) || /rafale/i.test(rawMun) || /\(\d+\)\s*\//.test(String(rawMun));
      const mains = b?.mains || (/(marteau de guerre|hallebarde|espadon|lance|fusil|arc |arbalete lourde|hache de bataille|baton)/i.test(nName) ? "2M" : "1M");

      const degatsRaw = (idxDmg >= 0 ? row[idxDmg] : "1D8") || "1D8";
      const degats = degatsRaw.replace(/\s+/g, " ").replace(/D/g, "d").trim();

      let portee = tableType === "melee" ? "Mêlée" : "20 / 40";
      if (idxPortee >= 0 && row[idxPortee]) {
        portee = row[idxPortee];
      } else if (idxPMoy >= 0 || idxPMax >= 0) {
        const pMoy = idxPMoy >= 0 ? (row[idxPMoy] || "").trim() : "";
        const pMax = idxPMax >= 0 ? (row[idxPMax] || "").trim() : "";
        if (pMoy && pMax) portee = `${pMoy} / ${pMax}`;
        else if (pMoy || pMax) portee = pMoy || pMax;
      }

      const img = tableType === "jet"
        ? DEFAULT_ICONS.armeJet
        : (tableType === "distance" ? (typeMunition === "balles" ? DEFAULT_ICONS.armeFeu : DEFAULT_ICONS.armeDistance) : DEFAULT_ICONS.armeMelee);

      armes.push({
        name,
        type: "arme",
        img,
        system: {
          typeArme: tableType,
          degats,
          mains,
          portee,
          typeMunition: munitionsMax > 0 ? typeMunition : "aucune",
          munitionsMax,
          munitionsActuelles: munitionsMax,
          rafale,
          encombrement: idxEnc >= 0 ? toInt(row[idxEnc], 1) : 1,
          durabilite: idxDur >= 0 ? toInt(row[idxDur], 10) : 10,
          prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
          quantite: 1,
          equipe: false,
          endommage: false,
          enchantement: "",
          description: descText ? paragraphsToHtml([descText]) : ""
        }
      });
    }
  }
  return armes;
}

function parseArmuresLines(lines) {
  const armures = [];
  const bullets = extractBulletDescriptions(lines);

  for (let i = 0; i < lines.length; i++) {
    const hdr = detectTableHeader(lines, i, (n) =>
      /(armures|boucliers|accessoires)/.test(n) &&
      n.includes("enc") &&
      n.includes("cout")
    );
    if (!hdr) continue;

    const { cols, nextIdx } = hdr;
    const head0 = cols[0]?.norm || "";
    let armType = "legere";
    if (head0.includes("lourde")) armType = "lourde";
    else if (head0.includes("bouclier")) armType = "bouclier";
    else if (head0.includes("accessoire")) armType = "accessoire";

    const idxEnc = findColIdx(cols, /enc/);
    const idxProt = findColIdx(cols, /protection|code de|res/);
    const idxRap = findColIdx(cols, /rap|mod/);
    const idxDur = findColIdx(cols, /dur/);
    const idxEffet = findColIdx(cols, /effet/);
    const idxCout = findColIdx(cols, /cout|prix/);

    const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
    i = endIdx - 1;

    const imgMap = {
      legere: DEFAULT_ICONS.armureLegere,
      lourde: DEFAULT_ICONS.armureLourde,
      bouclier: DEFAULT_ICONS.bouclier,
      accessoire: DEFAULT_ICONS.accessoire
    };

    for (const row of rows) {
      const name = row[0]?.trim();
      if (!name || name.length < 2) continue;
      const b = lookupBullet(bullets, name);
      const protRaw = idxProt >= 0 ? row[idxProt] : "";
      const rapRaw = idxRap >= 0 ? row[idxRap] : "";
      const effet = idxEffet >= 0 ? (row[idxEffet] || "").replace(/^[-—]+$/, "").trim() : "";

      armures.push({
        name,
        type: "armure",
        img: imgMap[armType] || DEFAULT_ICONS.armureLegere,
        system: {
          type: armType,
          bonusResPhys: toInt(protRaw, 0),
          modRapidite: /--|—|^-$/.test(rapRaw.trim()) ? 0 : toInt(rapRaw, 0),
          effet,
          encombrement: idxEnc >= 0 ? toInt(row[idxEnc], 1) : 1,
          durabilite: idxDur >= 0 ? toInt(row[idxDur], 10) : 10,
          prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
          quantite: 1,
          equipe: false,
          endommage: false,
          enchantement: "",
          description: b?.description ? paragraphsToHtml([b.description]) : ""
        }
      });
    }
  }
  return armures;
}

function parseArcanotechLines(lines) {
  const items = [];
  const bullets = extractBulletDescriptions(lines);

  for (let i = 0; i < lines.length; i++) {
    const hdr = detectTableHeader(lines, i, (n) =>
      (n.includes("mys") || n.includes("mystere")) &&
      n.includes("enc") &&
      n.includes("cout")
    );
    if (!hdr) continue;

    const { cols, nextIdx } = hdr;
    const head0 = cols[0]?.norm || "";
    let sousType = "artefact";
    if (head0.includes("melee")) sousType = "armeMelee";
    else if (head0.includes("tir") || head0.includes("distance")) sousType = "armeTir";
    else if (head0.includes("jet")) sousType = "armeJet";

    const idxMys = findColIdx(cols, /mys/);
    const idxEnc = findColIdx(cols, /enc/);
    const idxDmg = findColIdx(cols, /degats|\bcd\b/);
    const idxPortee = findColIdx(cols, /portee/);
    const idxPMoy = findColIdx(cols, /p\.?\s*moy/);
    const idxPMax = findColIdx(cols, /p\.?\s*max/);
    const idxDur = findColIdx(cols, /dur/);
    const idxEffet = findColIdx(cols, /effet/);
    const idxCout = findColIdx(cols, /cout|prix/);

    const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
    i = endIdx - 1;

    for (const row of rows) {
      const name = row[0]?.trim();
      if (!name || name.length < 2) continue;
      const b = lookupBullet(bullets, name);
      const isWeapon = sousType !== "artefact";
      let portee = sousType === "armeTir" ? "30 / 60" : "";
      if (idxPortee >= 0 && row[idxPortee]) {
        portee = row[idxPortee];
      } else if (idxPMoy >= 0 || idxPMax >= 0) {
        const pMoy = idxPMoy >= 0 ? (row[idxPMoy] || "").trim() : "";
        const pMax = idxPMax >= 0 ? (row[idxPMax] || "").trim() : "";
        if (pMoy && pMax) portee = `${pMoy} / ${pMax}`;
        else if (pMoy || pMax) portee = pMoy || pMax;
      }

      items.push({
        name,
        type: "arcanotech",
        img: isWeapon ? DEFAULT_ICONS.arcanotechArme : DEFAULT_ICONS.arcanotechArtefact,
        system: {
          sousType,
          mystere: idxMys >= 0 ? toInt(row[idxMys], 10) : 10,
          identifie: false,
          degats: isWeapon && idxDmg >= 0 ? (row[idxDmg] || "1d8").replace(/D/g, "d") : "1d8",
          mains: b?.mains || "1M",
          portee,
          effet: idxEffet >= 0 ? (row[idxEffet] || "").replace(/^[-—]+$/, "").trim() : "",
          encombrement: idxEnc >= 0 ? toInt(row[idxEnc], 1) : 1,
          durabilite: idxDur >= 0 ? toInt(row[idxDur], 12) : 12,
          prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
          quantite: 1,
          equipe: false,
          endommage: false,
          fortune: false,
          adversite: false,
          description: b?.description ? paragraphsToHtml([b.description]) : ""
        }
      });
    }
  }
  return items;
}

function parseMaterielAndConsommablesLines(lines) {
  const materiel = [];
  const consommables = [];
  const bullets = extractBulletDescriptions(lines);

  for (let i = 0; i < lines.length; i++) {
    // 1. MATÉRIEL
    const hdrMat = detectTableHeader(lines, i, (n) =>
      n.startsWith("materiel") && n.includes("enc") && n.includes("usage") && n.includes("cout")
    );
    if (hdrMat) {
      const { cols, nextIdx } = hdrMat;
      const idxEnc = findColIdx(cols, /enc/);
      const idxDur = findColIdx(cols, /dur/);
      const idxUsage = findColIdx(cols, /usage/);
      const idxCout = findColIdx(cols, /cout|prix/);
      const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
      i = endIdx - 1;

      for (const row of rows) {
        const name = row[0]?.trim();
        if (!name || name.length < 2) continue;
        const b = lookupBullet(bullets, name);
        const usageRaw = idxUsage >= 0 ? (row[idxUsage] || "") : "3";
        const illimite = /infini|illimit/i.test(usageRaw);
        materiel.push({
          name,
          type: "materiel",
          img: DEFAULT_ICONS.materiel,
          system: {
            encombrement: idxEnc >= 0 ? toInt(row[idxEnc], 1) : 1,
            durabilite: idxDur >= 0 ? toInt(row[idxDur], 8) : 8,
            usagesMax: illimite ? 0 : toInt(usageRaw, 3),
            illimite,
            prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
            quantite: 1,
            equipe: false,
            endommage: false,
            description: b?.description ? paragraphsToHtml([b.description]) : ""
          }
        });
      }
      continue;
    }

    // 2. POISONS
    const hdrPoison = detectTableHeader(lines, i, (n) =>
      n.startsWith("poisons") && n.includes("nocivite") && n.includes("cout")
    );
    if (hdrPoison) {
      const { cols, nextIdx } = hdrPoison;
      const idxDur = findColIdx(cols, /^dur\.?$/);
      const idxNoc = findColIdx(cols, /nocivite/);
      const idxDuree = findColIdx(cols, /duree/);
      const idxUsage = findColIdx(cols, /usage/);
      const idxCout = findColIdx(cols, /^cout$/);
      const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
      i = endIdx - 1;

      for (const row of rows) {
        const name = row[0]?.trim();
        if (!name || name.length < 2) continue;
        const b = lookupBullet(bullets, name);
        const dureeTxt = idxDuree >= 0 ? row[idxDuree] : "";
        consommables.push({
          name,
          type: "consommable",
          img: DEFAULT_ICONS.poison,
          system: {
            typeConsommable: "poison",
            nocivite: idxNoc >= 0 ? toInt(row[idxNoc], 12) : 12,
            pouvoirAddictogene: 0,
            effet: dureeTxt ? `Durée : ${dureeTxt}` : "",
            charges: idxUsage >= 0 ? toInt(row[idxUsage], 1) : 1,
            encombrement: 0,
            durabilite: idxDur >= 0 ? toInt(row[idxDur], 6) : 6,
            prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
            qualite: "ordinaire",
            conservation: 30,
            illimite: false,
            quantite: 1,
            description: b?.description ? paragraphsToHtml([b.description]) : ""
          }
        });
      }
      continue;
    }

    // 3. POTIONS
    const hdrPotion = detectTableHeader(lines, i, (n) =>
      n.startsWith("potions") && n.includes("effet") && n.includes("cout")
    );
    if (hdrPotion) {
      const { cols, nextIdx } = hdrPotion;
      const idxDur = findColIdx(cols, /dur/);
      const idxEffet = findColIdx(cols, /effet/);
      const idxUsage = findColIdx(cols, /usage/);
      const idxCout = findColIdx(cols, /^cout$/);
      const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
      i = endIdx - 1;

      for (const row of rows) {
        const name = row[0]?.trim();
        if (!name || name.length < 2) continue;
        const b = lookupBullet(bullets, name);
        consommables.push({
          name,
          type: "consommable",
          img: DEFAULT_ICONS.potion,
          system: {
            typeConsommable: "potion",
            nocivite: 0,
            pouvoirAddictogene: 0,
            effet: idxEffet >= 0 ? (row[idxEffet] || "") : "",
            charges: idxUsage >= 0 ? toInt(row[idxUsage], 1) : 1,
            encombrement: 0,
            durabilite: idxDur >= 0 ? toInt(row[idxDur], 6) : 6,
            prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
            qualite: "ordinaire",
            conservation: 30,
            illimite: false,
            quantite: 1,
            description: b?.description ? paragraphsToHtml([b.description]) : ""
          }
        });
      }
      continue;
    }

    // 4. SUBSTANCES ADDICTIVES
    const hdrSub = detectTableHeader(lines, i, (n) =>
      n.includes("substance") && (n.includes("addict") || n.includes("effet")) && n.includes("cout")
    );
    if (hdrSub) {
      const { cols, nextIdx } = hdrSub;
      const idxAddict = findColIdx(cols, /addict|pouv/);
      const idxEffet = findColIdx(cols, /effet/);
      const idxUsage = findColIdx(cols, /usage/);
      const idxCout = findColIdx(cols, /cout|prix/);
      const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
      i = endIdx - 1;

      for (const row of rows) {
        const name = row[0]?.trim();
        if (!name || name.length < 2) continue;
        const b = lookupBullet(bullets, name);
        consommables.push({
          name,
          type: "consommable",
          img: DEFAULT_ICONS.substance,
          system: {
            typeConsommable: "substance",
            nocivite: 0,
            pouvoirAddictogene: idxAddict >= 0 ? toInt(row[idxAddict], 10) : 10,
            effet: idxEffet >= 0 ? (row[idxEffet] || "") : "",
            charges: idxUsage >= 0 ? toInt(row[idxUsage], 1) : 1,
            encombrement: 0,
            durabilite: 6,
            prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
            qualite: "ordinaire",
            conservation: 30,
            illimite: false,
            quantite: 1,
            description: b?.description ? paragraphsToHtml([b.description]) : ""
          }
        });
      }
      continue;
    }

    // 5. VIVRES
    const hdrVivres = detectTableHeader(lines, i, (n) =>
      n.startsWith("vivres") && n.includes("cout")
    );
    if (hdrVivres) {
      const { cols, nextIdx } = hdrVivres;
      const idxEnc = findColIdx(cols, /enc/);
      const idxQual = findColIdx(cols, /qual/);
      const idxCons = findColIdx(cols, /conserv|peremp|jours/);
      const idxUsage = findColIdx(cols, /usage|portion/);
      const idxCout = findColIdx(cols, /cout|prix/);
      const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
      i = endIdx - 1;

      for (const row of rows) {
        const name = row[0]?.trim();
        if (!name || name.length < 2) continue;
        const b = lookupBullet(bullets, name);
        const qualRaw = idxQual >= 0 ? normalizeText(row[idxQual]) : normalizeText(name);
        const qualite = qualRaw.includes("raffin") ? "raffine" : "ordinaire";
        consommables.push({
          name,
          type: "consommable",
          img: DEFAULT_ICONS.vivres,
          system: {
            typeConsommable: "vivres",
            qualite,
            conservation: idxCons >= 0 ? toInt(row[idxCons], 5) : 5,
            charges: idxUsage >= 0 ? toInt(row[idxUsage], 1) : 1,
            encombrement: idxEnc >= 0 ? toInt(row[idxEnc], 1) : 1,
            durabilite: 6,
            prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
            effet: qualite === "raffine" ? "Bivouac : 1D8 + 4 PV & PM" : "Bivouac : 1D8 + 2 PV & PM",
            nocivite: 0,
            pouvoirAddictogene: 0,
            illimite: false,
            quantite: 1,
            description: b?.description ? paragraphsToHtml([b.description]) : ""
          }
        });
      }
    }
  }

  return { materiel, consommables };
}

function parseComposantsLines(lines) {
  const composants = [];
  const bullets = extractBulletDescriptions(lines);

  for (let i = 0; i < lines.length; i++) {
    const hdr = detectTableHeader(lines, i, (n) =>
      n.startsWith("composant") && n.includes("effet") && n.includes("cout")
    );
    if (!hdr) continue;

    const { cols, nextIdx } = hdr;
    const idxEffet = findColIdx(cols, /effet/);
    const idxDD = findColIdx(cols, /dd|inst/);
    const idxDur = findColIdx(cols, /dur/);
    const idxCout = findColIdx(cols, /cout|prix/);

    const { rows, nextIdx: endIdx } = readTableRows(lines, nextIdx, cols);
    i = endIdx - 1;

    for (const row of rows) {
      const name = row[0]?.trim();
      if (!name || name.length < 2) continue;
      const b = lookupBullet(bullets, name);
      composants.push({
        name,
        type: "composant",
        img: DEFAULT_ICONS.composant,
        system: {
          effet: idxEffet >= 0 ? (row[idxEffet] || "") : "",
          ddInstallation: idxDD >= 0 ? toInt(row[idxDD], 12) : 12,
          durabilite: idxDur >= 0 ? toInt(row[idxDur], 12) : 12,
          prix: idxCout >= 0 ? toInt(row[idxCout], 0) : 0,
          encombrement: 0,
          quantite: 1,
          equipe: false,
          endommage: false,
          description: b?.description ? paragraphsToHtml([b.description]) : ""
        }
      });
    }
  }
  return composants;
}

/**
 * Parse les Véhicules & Karkans (blocs titre + description + tableau `PV | DUR. | BAGAGE | RAPIDITÉ | MANIABILITÉ | POIDS | COÛT` + ligne `ARMES & COMPOSANTS`).
 */
function parseVehiculesLines(lines, bodyFontSize) {
  const vehicules = [];

  for (let i = 0; i < lines.length; i++) {
    const hdr = detectTableHeader(lines, i, (n) =>
      n.includes("pv") && n.includes("dur") && n.includes("bagage") && n.includes("rapidite")
    );
    if (!hdr) continue;

    const { cols, nextIdx } = hdr;
    const idxPV = findColIdx(cols, /^pv$/);
    const idxDur = findColIdx(cols, /dur/);
    const idxBag = findColIdx(cols, /bagage/);
    const idxRap = findColIdx(cols, /rapidite/);
    const idxMan = findColIdx(cols, /maniab/);
    const idxPoids = findColIdx(cols, /poids/);
    const idxCout = findColIdx(cols, /cout|valeur|prix/);

    // Remonte pour trouver le titre et la description juste au-dessus du tableau
    let titleIdx = i - 1;
    const descBuf = [];
    let vehName = "";
    while (titleIdx >= 0 && (i - titleIdx) <= 22) {
      const prev = lines[titleIdx];
      if (/^(armes|pv\s+dur|nouveaux\s+vehicules|vehicules|exemples\s+de\s+karkans)/i.test(prev.norm)) break;
      if ((prev.isBold || prev.fontSize >= bodyFontSize * 1.12) && prev.text.length <= 55 && !/[.!?]$/.test(prev.text)) {
        vehName = titleCaseClean(prev.text);
        break;
      }
      descBuf.unshift(prev.text);
      titleIdx--;
    }

    const { rows, nextIdx: afterTable } = readTableRows(lines, nextIdx, cols, (l) => /^armes/i.test(l.norm));
    i = afterTable - 1;
    if (!vehName || !rows.length) continue;

    const valRow = rows[0];
    let emplacementsComposants = 0;
    const armesVehicule = [];

    // Inspecte les 1 à 4 lignes suivant le tableau pour "ARMES & COMPOSANTS" ou "ARMES"
    for (let k = afterTable; k < Math.min(lines.length, afterTable + 5); k++) {
      const post = lines[k];
      if (/^armes/i.test(post.norm)) {
        const rest = post.text.replace(/^armes(?:\s*&\s*composants)?\s*:?\s*/i, "").trim();
        const extra = (lines[k + 1] && !lines[k + 1].isBold && lines[k + 1].x > post.x + 40) ? ` ${lines[k + 1].text}` : "";
        const combined = `${rest}${extra}`.trim();
        const mComp = normalizeText(combined).match(/(\d+)\s*emplacements?\s*(?:pour\s+|de\s+)?composants?/);
        if (mComp) emplacementsComposants = parseInt(mComp[1], 10);

        // Extraction éventuelle d'armes (ex: "Canon léger (1D8 + 4)")
        for (const wm of combined.matchAll(/([A-ZÀ-Ÿ][^.;:(]{2,40}?)\s*\(\s*(\d+\s*[dD]\s*\d+(?:\s*[+-]\s*\d+)?)\s*\)/g)) {
          armesVehicule.push({
            nom: wm[1].trim(),
            degats: wm[2].replace(/\s+/g, "").toLowerCase()
          });
        }
        break;
      }
      if (post.isBold && post.fontSize >= bodyFontSize * 1.1) break;
    }

    const pvVal = idxPV >= 0 ? toInt(valRow[idxPV], 20) : 20;
    vehicules.push({
      name: vehName,
      type: "vehicule",
      img: DEFAULT_ICONS.vehicule,
      system: {
        description: descBuf.length ? paragraphsToHtml([joinLinesClean(descBuf)]) : "",
        pv: { value: pvVal, max: pvVal },
        durabilite: idxDur >= 0 ? toInt(valRow[idxDur], 12) : 12,
        bagage: idxBag >= 0 ? toInt(valRow[idxBag], 4) : 4,
        rapidite: idxRap >= 0 ? toInt(valRow[idxRap], 10) : 10,
        maniabilite: idxMan >= 0 ? toInt(valRow[idxMan], 10) : 10,
        poids: idxPoids >= 0 ? toFloat(valRow[idxPoids], 0) : 0,
        valeur: idxCout >= 0 ? toInt(valRow[idxCout], 0) : 0,
        emplacementsComposants,
        armesVehicule
      }
    });
  }
  return vehicules;
}

// =========================================================================
// PARSEURS PEUPLES & CULTURES (COREBOOK, COMPAGNON, ÉCHO 5)
// =========================================================================

function parseAttributesFromBlock(lines) {
  const res = {
    bonusCaractere: 0, bonusDiscernement: 0, bonusMaitrise: 0,
    bonusPrestance: 0, bonusRobustesse: 0, bonusVigueur: 0, bonusFortune: 0
  };
  const joined = normalizeText(lines.map(l => l.text).join(" "));
  const fields = [
    ["bonusCaractere", /caractere\s*[:=]?\s*(\d+)/],
    ["bonusDiscernement", /discernement\s*[:=]?\s*(\d+)/],
    ["bonusMaitrise", /maitrise\s*[:=]?\s*(\d+)/],
    ["bonusPrestance", /prestance\s*[:=]?\s*(\d+)/],
    ["bonusRobustesse", /robustesse\s*[:=]?\s*(\d+)/],
    ["bonusVigueur", /vigueur\s*[:=]?\s*(\d+)/],
    ["bonusFortune", /fortune\s*[:=]?\s*(\d+)/]
  ];
  for (const [key, re] of fields) {
    const m = joined.match(re);
    if (m) res[key] = parseInt(m[1], 10);
  }
  return res;
}

function extractTraitNamesFromLine(raw) {
  return String(raw || "")
    .replace(/^[^:]+:\s*/, "")
    .split(/[,;]+/)
    .map(s => s.replace(/\.$/, "").trim())
    .filter(s => s && !/^aucun(e)?$/i.test(s));
}

function parseCorebookPeuples(lines, bodyFontSize) {
  const targets = [
    { name: "Ælfyns", re: /^(?:æ|ae)lfyns?$/ },
    { name: "Agamides", re: /^agamides?$/ },
    { name: "Dakti", re: /^daktis?$/ },
    { name: "Désincarnés", re: /^desincarnes?$/ },
    { name: "Humains", re: /^humains?$/ },
    { name: "Orcs", re: /^orcs?$/ }
  ];

  const blocks = [];
  let cur = null;
  for (const l of lines) {
    const matched = targets.find(t => t.re.test(l.norm) && (l.fontSize >= bodyFontSize * 1.2 || l.isBold));
    if (matched) {
      if (cur) blocks.push(cur);
      cur = { name: matched.name, lines: [] };
      continue;
    }
    if (cur) cur.lines.push(l);
  }
  if (cur) blocks.push(cur);

  return blocks.map(b => {
    const attrs = parseAttributesFromBlock(b.lines);
    let traitsRaciaux = [];
    const descParas = [];
    let buf = [];
    for (const l of b.lines) {
      if (/^traits?\s+raciaux?\s*:/.test(l.norm)) {
        traitsRaciaux = extractTraitNamesFromLine(l.text);
        continue;
      }
      if (/^(nations|croyances|exemples\s+de\s+noms)/i.test(l.norm)) break;
      if (/^(caractere|discernement|maitrise|prestance|robustesse|vigueur|fortune)\s*[:\d]/i.test(l.norm)) continue;
      buf.push(l.text);
    }
    if (buf.length) descParas.push(joinLinesClean(buf));

    return {
      name: b.name,
      type: "peuple",
      img: DEFAULT_ICONS.peuple,
      system: {
        description: paragraphsToHtml(descParas.slice(0, 2)),
        traits: traitsRaciaux,
        cultures: traitsRaciaux.length ? [{
          id: foundry.utils.randomID(),
          nom: "Origine",
          parDefaut: true,
          description: "",
          traitsCulturels: traitsRaciaux,
          traitsLinguistiques: []
        }] : [],
        cleOptionnelle: "",
        estLogidroide: false,
        ...attrs
      }
    };
  });
}

function parseCompagnonPeuplesAndCultures(lines, bodyFontSize) {
  const peupleCultureGroups = [
    { name: "Ælfyns", optKey: "", re: /^cultures\s+(?:æ|ae)lfynes/ },
    { name: "Agamides", optKey: "", re: /^cultures\s+agamides/ },
    { name: "Dakti", optKey: "", re: /^cultures\s+dakti/ },
    { name: "Kéranes", optKey: "keranes", re: /^cultures\s+keranes/ },
    { name: "Humains", optKey: "", re: /^cultures\s+humaines/ },
    { name: "Orcs", optKey: "", re: /^cultures\s+orques/ },
    { name: "Astarites", optKey: "astarites", re: /^astarites$/ },
    { name: "Ekkaïms", optKey: "ekkaims", re: /^ekkaims?$/ },
    { name: "Logidroïdes", optKey: "logidroides", isLogi: true, re: /^logidroides?$/ }
  ];

  const byPeuple = new Map();
  const linguisticTraitsSet = new Set();
  let curPeuple = null;
  let curCulture = null;

  const ensurePeuple = (cfg) => {
    if (!byPeuple.has(cfg.name)) {
      byPeuple.set(cfg.name, {
        name: cfg.name,
        optKey: cfg.optKey || "",
        isLogi: Boolean(cfg.isLogi),
        lines: [],
        cultures: []
      });
    }
    return byPeuple.get(cfg.name);
  };

  const flushCulture = () => {
    if (!curPeuple || !curCulture) { curCulture = null; return; }
    if (curCulture.traitsCulturels.length || curCulture.traitsLinguistiques.length) {
      curCulture.description = joinLinesClean(curCulture.descLines);
      delete curCulture.descLines;
      curPeuple.cultures.push(curCulture);
    }
    curCulture = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];

    // Arrêt sur les sections de règles qui ne sont pas des cultures
    if (/^(croyances|exemples\s+de\s+noms|personnage\s+pregenere|jouer\s+un\s+logidroide|creer\s+un\s+logidroide)/i.test(l.norm)) {
      flushCulture();
      continue;
    }

    const matchedGroup = peupleCultureGroups.find(g => g.re.test(l.norm) && (l.isBold || l.fontSize >= bodyFontSize * 1.15));
    if (matchedGroup) {
      flushCulture();
      curPeuple = ensurePeuple(matchedGroup);
      continue;
    }

    if (!curPeuple) continue;
    curPeuple.lines.push(l);

    if (/^[•●▪]?\s*traits?\s+culturels?\s*:/.test(l.norm)) {
      if (curCulture) {
        curCulture.traitsCulturels = extractTraitNamesFromLine(l.text.replace(/^[•●▪]\s*/, ""));
      }
      continue;
    }
    if (/^[•●▪]?\s*traits?\s+linguistiques?\s*:/.test(l.norm)) {
      if (curCulture) {
        const langs = extractTraitNamesFromLine(l.text.replace(/^[•●▪]\s*/, ""));
        curCulture.traitsLinguistiques = langs;
        langs.forEach(lg => linguisticTraitsSet.add(lg));
      }
      continue;
    }

    // Détection d'un titre de culture (court, sans ponctuation finale, suivi à quelques lignes par "Traits culturels :")
    if (l.text.length >= 3 && l.text.length <= 45 && !/[.!?:]$/.test(l.text) && !/^[•●▪]/.test(l.text) && !/^cultures\s+/i.test(l.norm)) {
      let hasTraitsAhead = false;
      for (let k = i + 1; k < Math.min(lines.length, i + 12); k++) {
        if (/^[•●▪]?\s*traits?\s+culturels?\s*:/.test(lines[k].norm)) { hasTraitsAhead = true; break; }
        if (peupleCultureGroups.some(g => g.re.test(lines[k].norm))) break;
      }
      if (hasTraitsAhead) {
        flushCulture();
        const isDef = /\(d[eé]faut\)/i.test(l.text);
        const nom = l.text.replace(/\s*\(d[eé]faut\)\s*/i, "").trim();
        curCulture = {
          id: foundry.utils.randomID(),
          nom,
          parDefaut: isDef,
          descLines: [],
          traitsCulturels: [],
          traitsLinguistiques: []
        };
        continue;
      }
    }

    if (curCulture) {
      curCulture.descLines.push(l.text);
    }
  }
  flushCulture();

  const peuples = [];
  for (const entry of byPeuple.values()) {
    const attrs = parseAttributesFromBlock(entry.lines);
    const defCult = entry.cultures.find(c => c.parDefaut) || entry.cultures[0];
    const defaultTraitsFlat = defCult
      ? [...(defCult.traitsCulturels || []), ...(defCult.traitsLinguistiques || [])]
      : (entry.isLogi ? ["Artificiel", "Électronique"] : []);

    const isUpdateOnly = ["Ælfyns", "Agamides", "Dakti", "Humains", "Orcs"].includes(entry.name);

    peuples.push({
      name: entry.name,
      type: "peuple",
      img: DEFAULT_ICONS.peuple,
      _mergeCulturesOnly: isUpdateOnly,
      system: {
        description: "",
        traits: defaultTraitsFlat,
        cultures: entry.cultures,
        cleOptionnelle: entry.optKey,
        estLogidroide: entry.isLogi,
        ...(isUpdateOnly ? {} : attrs)
      }
    });
  }

  // Génère les Traits linguistiques découverts dans le PDF
  const linguisticTraits = Array.from(linguisticTraitsSet)
    .sort((a, b) => a.localeCompare(b, "fr"))
    .map(lang => ({
      name: `${lang} (Trait linguistique)`,
      type: "trait",
      img: DEFAULT_ICONS.traitLang,
      system: {
        cout: 1,
        soignable: false,
        soigne: false,
        description: `<p><strong>Trait linguistique :</strong> Le personnage parle, lit et comprend la langue <b>${foundry.utils.escapeHTML(lang)}</b>.</p>`
      }
    }));

  return { peuples, linguisticTraits };
}

// =========================================================================
// POINTS D'ENTRÉE PAR LIVRE
// =========================================================================

/**
 * Parse l'ensemble des catégories exploitables du Livre de Base (Règles & Univers).
 */
export function parseCorebookPdf(extracted) {
  const { pages, bodyFontSize } = extracted;
  const minIdx = Math.min(8, Math.floor(pages.length * 0.05));

  const idxPeuples = findChapterPage(pages, l => /^iii\.\s*peuples/.test(l.norm) || /^peuples\s+d'empyrea$/.test(l.norm), { minPageIndex: minIdx });
  const idxRegles = findChapterPage(pages, l => /^iv\.\s*regles/.test(l.norm), { minPageIndex: Math.max(minIdx, idxPeuples + 1) });
  const idxTraits = findChapterPage(pages, l => /^vi\.\s*traits/.test(l.norm), { minPageIndex: minIdx });
  const idxCapas = findChapterPage(pages, l => /^vii\.\s*capacites/.test(l.norm), { minPageIndex: Math.max(minIdx, idxTraits + 1) });
  const idxMagie = findChapterPage(pages, l => /^viii\.\s*magie/.test(l.norm), { minPageIndex: Math.max(minIdx, idxCapas + 1) });
  const idxSpirit = findChapterPage(pages, l => /^spiritisme$/.test(l.norm) && (l.fontSize >= bodyFontSize * 1.2 || l.isBold), { minPageIndex: Math.max(minIdx, idxMagie + 1) });
  const idxCombat = findChapterPage(pages, l => /^ix\.\s*combat/.test(l.norm), { minPageIndex: Math.max(minIdx, idxMagie + 1) });
  const idxObjets = findChapterPage(pages, l => /^x\.\s*objets/.test(l.norm) || /^armes$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.3, { minPageIndex: Math.max(minIdx, idxCombat + 1) });
  const idxArmures = findChapterPage(pages, l => /^armures$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.15, { minPageIndex: Math.max(minIdx, idxObjets) });
  const idxArcano = findChapterPage(pages, l => /^arcanotech$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.15, { minPageIndex: Math.max(minIdx, idxArmures) });
  const idxConso = findChapterPage(pages, l => /^consommables$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.15, { minPageIndex: Math.max(minIdx, idxArcano) });
  const idxVehicules = findChapterPage(pages, l => /^xi\.\s*montures/.test(l.norm), { minPageIndex: Math.max(minIdx, idxConso + 1) });
  const idxPerils = findChapterPage(pages, l => /^xii\.\s*perils/.test(l.norm), { minPageIndex: Math.max(minIdx, idxVehicules + 1) });

  const categories = [];
  const pushCat = (id, packKey, label, type, items) => {
    if (items && items.length > 0) {
      categories.push({ id, packKey, label, type, items });
    }
  };

  if (idxPeuples >= 0) {
    const peuples = parseCorebookPeuples(sliceLines(pages, idxPeuples, idxRegles > idxPeuples ? idxRegles : idxPeuples + 15), bodyFontSize);
    pushCat("peuples", "peuples", "Peuples de base", "Item", peuples);
  }
  if (idxTraits >= 0) {
    const traits = parseTraitsLines(sliceLines(pages, idxTraits, idxCapas > idxTraits ? idxCapas : idxTraits + 16), bodyFontSize);
    pushCat("traits", "traits", "Traits (Livre de base)", "Item", traits);
  }
  if (idxCapas >= 0) {
    const capacites = parseCapacitesLines(sliceLines(pages, idxCapas, idxMagie > idxCapas ? idxMagie : idxCapas + 20), bodyFontSize);
    pushCat("capacites", "capacites", "Capacités", "Item", capacites);
  }
  if (idxMagie >= 0) {
    const spellsEnd = idxSpirit > idxMagie ? idxSpirit : (idxCombat > idxMagie ? idxCombat : idxMagie + 32);
    const byPack = parseSortilegesLines(sliceLines(pages, idxMagie, spellsEnd), bodyFontSize);
    pushCat("magie-Illusoire", "magie-Illusoire", "Sortilèges — Magie Illusoire", "Item", byPack["magie-Illusoire"]);
    pushCat("magie-Materielle", "magie-Materielle", "Sortilèges — Magie Matérielle", "Item", byPack["magie-Materielle"]);
    pushCat("magie-Rituelle", "magie-Rituelle", "Sortilèges — Magie Rituelle", "Item", byPack["magie-Rituelle"]);
  }
  if (idxObjets >= 0) {
    const armesEnd = idxArmures > idxObjets ? idxArmures : idxObjets + 10;
    pushCat("armes", "armes", "Armes", "Item", parseArmesLines(sliceLines(pages, idxObjets, armesEnd)));
  }
  if (idxArmures >= 0) {
    const armuresEnd = idxArcano > idxArmures ? idxArcano : idxArmures + 5;
    pushCat("armures", "armures", "Armures, Boucliers & Accessoires", "Item", parseArmuresLines(sliceLines(pages, idxArmures, armuresEnd)));
  }
  if (idxArcano >= 0) {
    const arcEnd = idxConso > idxArcano ? idxConso : idxArcano + 12;
    pushCat("arcanotech", "arcanotech", "Objets & Reliques Arcanotech", "Item", parseArcanotechLines(sliceLines(pages, idxArcano, arcEnd)));
  }
  if (idxConso >= 0) {
    const consoEnd = idxVehicules > idxConso ? idxVehicules : idxConso + 10;
    const { materiel, consommables } = parseMaterielAndConsommablesLines(sliceLines(pages, idxConso, consoEnd));
    pushCat("materiel", "materiel", "Matériel d'aventure", "Item", materiel);
    pushCat("consommables", "consommables", "Consommables (Poisons, Potions, Vivres)", "Item", consommables);
  }
  if (idxVehicules >= 0) {
    const vehEnd = idxPerils > idxVehicules ? idxPerils : idxVehicules + 15;
    pushCat("vehicules", "vehicules", "Véhicules & Karkans", "Actor", parseVehiculesLines(sliceLines(pages, idxVehicules, vehEnd), bodyFontSize));
  }

  console.info("Lore & Legacy | PDF Corebook [parser v1.0.0-r3] chapitres (index 0-based) :", {
    idxPeuples, idxTraits, idxCapas, idxMagie, idxObjets, idxArmures, idxArcano, idxConso, idxVehicules,
    categories: categories.map(c => `${c.id}:${c.items.length}`)
  });
  return categories;
}

/**
 * Parse l'ensemble des catégories exploitables du Compagnon du Franc-Lancier.
 */
export function parseCompagnonPdf(extracted) {
  const { pages, bodyFontSize } = extracted;
  const minIdx = Math.min(8, Math.floor(pages.length * 0.05));

  const idxCultures = findChapterPage(pages, l => /^cultures$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.3, { minPageIndex: minIdx });
  const idxReglesAv = findChapterPage(pages, l => /^regles\s+avancees$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.2, { minPageIndex: Math.max(minIdx, idxCultures + 1) });
  const idxAtouts = findChapterPage(pages, l => /^atouts$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.3, { minPageIndex: Math.max(minIdx, idxReglesAv) });
  const idxTraits = findChapterPage(pages, l => /^nouveaux\s+traits$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.2, { minPageIndex: Math.max(minIdx, idxAtouts + 1) });
  const idxSorts = findChapterPage(pages, l => /^nouveaux\s+sortileges$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.2, { minPageIndex: Math.max(minIdx, idxTraits + 1) });
  const idxEquip = findChapterPage(pages, l => /^equipement$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.3, { minPageIndex: Math.max(minIdx, idxSorts + 1) });
  const idxArmures = findChapterPage(pages, l => /^nouvelles\s+armures$/.test(l.norm), { minPageIndex: Math.max(minIdx, idxEquip) });
  const idxArcano = findChapterPage(pages, l => /^nouvelles\s+reliques\s+arcanotech$/.test(l.norm), { minPageIndex: Math.max(minIdx, idxArmures) });
  const idxComp = findChapterPage(pages, l => /^composants$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.15, { minPageIndex: Math.max(minIdx, idxArcano) });
  const idxVehicules = findChapterPage(pages, l => /^vehicules\s*&\s*karkans$/.test(l.norm) && l.fontSize >= bodyFontSize * 1.2, { minPageIndex: Math.max(minIdx, idxComp) });

  const categories = [];
  const pushCat = (id, packKey, label, type, items) => {
    if (items && items.length > 0) {
      categories.push({ id, packKey, label, type, items });
    }
  };

  if (idxCultures >= 0) {
    const cultEnd = idxReglesAv > idxCultures ? idxReglesAv : idxCultures + 28;
    const { peuples, linguisticTraits } = parseCompagnonPeuplesAndCultures(sliceLines(pages, idxCultures, cultEnd), bodyFontSize);
    pushCat("peuples", "peuples", "Nouveaux Peuples & Cultures", "Item", peuples);
    pushCat("traits-lang", "traits", "Traits linguistiques", "Item", linguisticTraits);
  }
  if (idxAtouts >= 0) {
    const atoutsEnd = idxTraits > idxAtouts ? idxTraits : idxAtouts + 14;
    pushCat("atouts", "atouts", "Atouts", "Item", parseAtoutsLines(sliceLines(pages, idxAtouts, atoutsEnd), bodyFontSize));
  }
  if (idxTraits >= 0) {
    const traitsEnd = idxSorts > idxTraits ? idxSorts : idxTraits + 22;
    const traits = parseTraitsLines(sliceLines(pages, idxTraits, traitsEnd), bodyFontSize);
    // Récupère aussi Ambidextre & Incarné dans Règles Avancées si présent
    if (idxReglesAv >= 0 && idxAtouts > idxReglesAv) {
      const advTraits = parseTraitsLines(sliceLines(pages, idxReglesAv, Math.min(idxAtouts, idxReglesAv + 5)), bodyFontSize);
      for (const t of advTraits) {
        if (!traits.some(x => normalizeText(x.name) === normalizeText(t.name))) traits.push(t);
      }
    }
    pushCat("traits", "traits", "Nouveaux Traits (Compagnon)", "Item", traits);
  }
  if (idxSorts >= 0) {
    const sortsEnd = idxEquip > idxSorts ? idxEquip : idxSorts + 22;
    const byPack = parseSortilegesLines(sliceLines(pages, idxSorts, sortsEnd), bodyFontSize);
    pushCat("antimagie", "antimagie", "Sortilèges — Antimagie", "Item", byPack["antimagie"]);
    pushCat("magie-divinatoire", "magie-divinatoire", "Sortilèges — Magie Divinatoire", "Item", byPack["magie-divinatoire"]);
    pushCat("magie-Illusoire", "magie-Illusoire", "Nouveaux Sortilèges — Magie Illusoire", "Item", byPack["magie-Illusoire"]);
    pushCat("magie-Materielle", "magie-Materielle", "Nouveaux Sortilèges — Magie Matérielle", "Item", byPack["magie-Materielle"]);
    pushCat("magie-Rituelle", "magie-Rituelle", "Nouveaux Sortilèges — Magie Rituelle", "Item", byPack["magie-Rituelle"]);
  }
  if (idxEquip >= 0) {
    const armesEnd = idxArmures > idxEquip ? idxArmures : idxEquip + 6;
    pushCat("armes", "armes", "Nouvelles Armes", "Item", parseArmesLines(sliceLines(pages, idxEquip, armesEnd)));
  }
  if (idxArmures >= 0) {
    const armuresEnd = idxArcano > idxArmures ? idxArcano : idxArmures + 8;
    pushCat("armures", "armures", "Nouvelles Armures & Accessoires", "Item", parseArmuresLines(sliceLines(pages, idxArmures, armuresEnd)));
  }
  if (idxArcano >= 0) {
    const arcEnd = idxComp > idxArcano ? idxComp : idxArcano + 10;
    pushCat("arcanotech", "arcanotech", "Nouvelles Reliques Arcanotech", "Item", parseArcanotechLines(sliceLines(pages, idxArcano, arcEnd)));
  }
  if (idxComp >= 0) {
    const compEnd = idxVehicules > idxComp ? idxVehicules : idxComp + 5;
    pushCat("composants", "composants", "Composants (Logidroïdes & Véhicules)", "Item", parseComposantsLines(sliceLines(pages, idxComp, compEnd)));
  }
  if (idxVehicules >= 0) {
    pushCat("vehicules", "vehicules", "Nouveaux Véhicules & Karkans", "Actor", parseVehiculesLines(sliceLines(pages, idxVehicules, pages.length), bodyFontSize));
  }

  console.info("Lore & Legacy | PDF Compagnon [parser v1.0.0-r3] chapitres (index 0-based) :", {
    idxCultures, idxReglesAv, idxAtouts, idxTraits, idxSorts, idxEquip, idxArmures, idxArcano, idxComp, idxVehicules,
    categories: categories.map(c => `${c.id}:${c.items.length}`)
  });
  return categories;
}

/**
 * Parse L'Écho Éthérique n° 5 (Peuple Kérane et Traits associés).
 */
export function parseEcho05Pdf(extracted) {
  const { pages, bodyFontSize } = extracted;
  const allLines = sliceLines(pages, 0, pages.length);
  const idxKer = findChapterPage(pages, l => /keranes?/.test(l.norm) && (l.isBold || l.fontSize >= bodyFontSize * 1.2), { minPageIndex: 1 });
  const kerLines = idxKer >= 0 ? sliceLines(pages, idxKer, Math.min(pages.length, idxKer + 6)) : allLines;

  const attrs = parseAttributesFromBlock(kerLines);
  const traits = parseTraitsLines(kerLines, bodyFontSize);

  const categories = [];
  if (attrs.bonusVigueur || attrs.bonusMaitrise || attrs.bonusCaractere) {
    categories.push({
      id: "peuples",
      packKey: "peuples",
      label: "Peuple Kérane (Écho Éthérique n° 5)",
      type: "Item",
      items: [{
        name: "Kéranes",
        type: "peuple",
        img: DEFAULT_ICONS.peuple,
        system: {
          description: "<p>Peuple amphibien originaire d'Empyréa (Écho Éthérique n° 5).</p>",
          traits: ["Aphasie", "Langue préhensile", "Kéraléo (Trait linguistique)"],
          cultures: [{
            id: foundry.utils.randomID(),
            nom: "To'mosh'ir",
            parDefaut: true,
            description: "",
            traitsCulturels: ["Aphasie", "Langue préhensile"],
            traitsLinguistiques: ["Énélys", "Kéraléo"]
          }],
          cleOptionnelle: "keranes",
          estLogidroide: false,
          ...attrs
        }
      }]
    });
  }
  if (traits.length) {
    categories.push({
      id: "traits",
      packKey: "traits",
      label: "Traits Kéranes",
      type: "Item",
      items: traits
    });
  }
  return categories;
}

/**
 * Dispatch principal selon le livre détecté.
 */
export function parseDetectedBook(bookId, extracted) {
  if (bookId === "corebook") return parseCorebookPdf(extracted);
  if (bookId === "compagnon") return parseCompagnonPdf(extracted);
  if (bookId === "echo05") return parseEcho05Pdf(extracted);
  return [];
}
