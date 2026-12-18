import { normalizeText, NON_FORTUNE_ATTRIBUT_LABELS } from "./text-utils.mjs";
import { resolveSystemPack } from "./packs-utils.mjs";
import { LOGIDROIDE_FORBIDDEN_CAPACITES } from "../config/peuples-config.mjs";

const FALLBACK_CAPACITES = [
  "Acrobatie", "Arcanotech", "Armure Légère", "Armure Lourde", "Artisanat", "Athlétisme",
  "Bouclier", "Charge", "Charme", "Combat à Distance", "Combat Rapproché", "Commandement",
  "Concentration", "Connaissances", "Déplacement Silencieux", "Discrétion", "Effort",
  "Endurance", "Équitation", "Escalade", "Esprit Critique", "Esquive", "Fabrication",
  "Glamour", "Immunité", "Intimidation", "Marchandage", "Mécanique", "Médecine",
  "Morsure", "Musculation", "Mysticisme", "Natation", "Observation", "Optimisation",
  "Passion", "Pilotage", "Pilotage de Karkan", "Présence Apaisante", "Provocation",
  "Représentation", "Rhétorique", "Sorcellerie", "Spiritisme", "Survie", "Voyage"
];

/**
 * Retourne la racine DOM d'un DialogV2 dans ses callbacks (`callback` ou `render`).
 * @param {any} dialog
 * @param {HTMLElement|null} [button]
 * @returns {HTMLElement|null}
 */
export function getDialogRoot(dialog, button = null) {
  if (dialog instanceof HTMLElement) return dialog;
  return dialog?.element ?? button?.form ?? null;
}

/**
 * Charge la liste des Capacités disponibles depuis le compendium (avec repli statique).
 * @param {object} [options]
 * @param {boolean} [options.excludeLogidroideForbidden=false]
 * @returns {Promise<string[]>}
 */
async function loadCapaciteNames({ excludeLogidroideForbidden = false } = {}) {
  let names = [];
  const pack = await resolveSystemPack("capacites");
  if (pack) {
    try {
      const idx = await pack.getIndex();
      names = idx.map(e => e.name).filter(Boolean);
    } catch (_e) {
      names = [];
    }
  }
  if (!names.length) names = [...FALLBACK_CAPACITES];

  return names
    .filter(name => {
      const n = normalizeText(name);
      if (n.includes("ambidextrie")) return false;
      if (excludeLogidroideForbidden && LOGIDROIDE_FORBIDDEN_CAPACITES.some(k => n === k || n.includes(k))) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.localeCompare(b, "fr"));
}

/**
 * Popup : Choix de l'Attribut pour un Amplificateur d'Attribut (Logidroïde).
 * @param {string} [itemName="Amplificateur d'Attribut"]
 * @param {number|null} [bonusVal=null]
 * @returns {Promise<{key: string, label: string}|null>}
 */
export async function promptAmplificateurAttribut(itemName = "Amplificateur d'Attribut", bonusVal = null) {
  const n = normalizeText(itemName);
  const bonus = Number.isFinite(bonusVal) && bonusVal > 0
    ? bonusVal
    : (n.includes("expert") ? 3 : n.includes("avance") ? 2 : 1);

  const optionsHtml = Object.entries(NON_FORTUNE_ATTRIBUT_LABELS)
    .map(([key, label]) => `<option value="${key}">${label}</option>`)
    .join("");

  return foundry.applications.api.DialogV2.wait({
    window: { title: `Composant : ${itemName || "Amplificateur d'Attribut"}` },
    position: { width: 420 },
    rejectClose: false,
    content: `
      <div class="lnl-dialog-box">
        <p style="margin: 0 0 8px 0;">
          Choisissez l'<b>Attribut</b> (hors Fortune) augmenté de <b>+${bonus}</b> par <b>${foundry.utils.escapeHTML(itemName || "Amplificateur d'Attribut")}</b> :
        </p>
        <label for="amplificateur-attribut" style="display: block; margin-bottom: 4px;">Attribut amplifié (+${bonus}) :</label>
        <select id="amplificateur-attribut" name="attribut" style="width: 100%; height: 28px;">${optionsHtml}</select>
      </div>
    `,
    buttons: [
      {
        action: "ok",
        label: "Valider",
        icon: "fas fa-check",
        default: true,
        callback: (_event, button, dialog) => {
          const root = getDialogRoot(dialog, button);
          const key = root?.querySelector("#amplificateur-attribut")?.value || "";
          const label = NON_FORTUNE_ATTRIBUT_LABELS[key];
          return label ? { key, label } : null;
        }
      },
      {
        action: "cancel",
        label: "Annuler",
        icon: "fas fa-times",
        callback: () => null
      }
    ]
  });
}

/**
 * Popup : Choix de l'Attribut affecté par le Trait Handicap (-2 Attribut, +1 Fortune).
 * @returns {Promise<{key: string, label: string}|null>}
 */
export async function promptHandicapAttribut() {
  const optionsHtml = Object.entries(NON_FORTUNE_ATTRIBUT_LABELS)
    .map(([key, label]) => `<option value="${key}">${label}</option>`)
    .join("");

  return foundry.applications.api.DialogV2.wait({
    window: { title: "Trait : Handicap" },
    position: { width: 420 },
    rejectClose: false,
    content: `
      <div class="lnl-dialog-box">
        <p style="margin: 0 0 8px 0;">
          Choisissez l'<b>Attribut</b> (hors Fortune) affecté par le malus de <b>-2</b> (Fortune +1 appliqué automatiquement) :
        </p>
        <label for="handicap-attribut" style="display: block; margin-bottom: 4px;">Attribut pénalisé (-2) :</label>
        <select id="handicap-attribut" name="attribut" style="width: 100%; height: 28px;">${optionsHtml}</select>
      </div>
    `,
    buttons: [
      {
        action: "ok",
        label: "Valider",
        icon: "fas fa-check",
        default: true,
        callback: (_event, button, dialog) => {
          const root = getDialogRoot(dialog, button);
          const key = root?.querySelector("#handicap-attribut")?.value || "";
          const label = NON_FORTUNE_ATTRIBUT_LABELS[key];
          return label ? { key, label } : null;
        }
      },
      {
        action: "cancel",
        label: "Annuler",
        icon: "fas fa-times",
        callback: () => null
      }
    ]
  });
}

/**
 * Popup : Choix des 2 Capacités pour le Trait Bogué (Logidroïde : 1 Fortune, 1 Adversité).
 * Charge dynamiquement le compendium en excluant les Capacités interdites aux Logidroïdes.
 * @returns {Promise<{fortune: string, adversite: string}|null>}
 */
export async function promptBogueCapacites() {
  const caps = await loadCapaciteNames({ excludeLogidroideForbidden: true });
  const buildOptions = (selectedIdx) => caps
    .map((c, idx) => `<option value="${foundry.utils.escapeHTML(c)}" ${idx === selectedIdx ? "selected" : ""}>${foundry.utils.escapeHTML(c)}</option>`)
    .join("");

  return foundry.applications.api.DialogV2.wait({
    window: { title: "Trait : Bogué" },
    position: { width: 440 },
    rejectClose: false,
    content: `
      <div class="lnl-dialog-box">
        <p style="margin: 0 0 8px 0;">
          Choisissez deux <b>Capacités différentes</b> : l'une bénéficie d'un dé de <b>Fortune</b>, l'autre subit un dé d'<b>Adversité</b>.
        </p>
        <div style="margin-bottom: 8px;">
          <label for="bogue-fortune" style="display: block; margin-bottom: 3px; color: var(--lnl-success);">Capacité (+ Fortune) :</label>
          <select id="bogue-fortune" name="fortune" style="width: 100%; height: 28px;">${buildOptions(0)}</select>
        </div>
        <div>
          <label for="bogue-adversite" style="display: block; margin-bottom: 3px; color: var(--lnl-danger);">Capacité (- Adversité) :</label>
          <select id="bogue-adversite" name="adversite" style="width: 100%; height: 28px;">${buildOptions(caps.length > 1 ? 1 : 0)}</select>
        </div>
      </div>
    `,
    buttons: [
      {
        action: "ok",
        label: "Valider",
        icon: "fas fa-check",
        default: true,
        callback: (_event, button, dialog) => {
          const root = getDialogRoot(dialog, button);
          const fortune = root?.querySelector("#bogue-fortune")?.value || "";
          const adversite = root?.querySelector("#bogue-adversite")?.value || "";
          if (!fortune || !adversite || fortune === adversite) {
            ui.notifications.warn("Veuillez choisir deux Capacités différentes pour le Trait Bogué.");
            return null;
          }
          return { fortune, adversite };
        }
      },
      {
        action: "cancel",
        label: "Annuler",
        icon: "fas fa-times",
        callback: () => null
      }
    ]
  });
}

/**
 * Popup générique : Précision libre (Addiction, Obsession, Phobie, Adoption Interespèces).
 * @param {object} cfg
 * @param {string} cfg.title
 * @param {string} cfg.prompt
 * @param {string} cfg.label
 * @param {string} [cfg.placeholder]
 * @param {string[]} [cfg.datalist]
 * @returns {Promise<string|null>}
 */
export async function promptTraitPrecision({ title, prompt, label, placeholder = "", datalist = [] }) {
  const listId = "lnl-trait-precision-list";
  const datalistHtml = datalist.length
    ? `<datalist id="${listId}">${datalist.map(v => `<option value="${foundry.utils.escapeHTML(v)}"></option>`).join("")}</datalist>`
    : "";

  return foundry.applications.api.DialogV2.wait({
    window: { title },
    position: { width: 420 },
    rejectClose: false,
    content: `
      <div class="lnl-dialog-box">
        ${prompt ? `<p style="margin: 0 0 8px 0;">${prompt}</p>` : ""}
        <label for="trait-precision-input" style="display: block; margin-bottom: 4px;">${foundry.utils.escapeHTML(label)}</label>
        <input id="trait-precision-input" name="precision" type="text" placeholder="${foundry.utils.escapeHTML(placeholder)}" ${datalist.length ? `list="${listId}"` : ""} style="width: 100%; height: 28px; padding: 2px 6px;" autofocus />
        ${datalistHtml}
      </div>
    `,
    buttons: [
      {
        action: "ok",
        label: "Valider",
        icon: "fas fa-check",
        default: true,
        callback: (_event, button, dialog) => {
          const root = getDialogRoot(dialog, button);
          return String(root?.querySelector("#trait-precision-input")?.value || "").trim();
        }
      },
      {
        action: "cancel",
        label: "Annuler",
        icon: "fas fa-times",
        callback: () => null
      }
    ]
  });
}

/** Configs prêtes à l'emploi pour les 4 Traits à précision libre. */
export const TRAIT_PRECISION_CONFIGS = {
  addiction: {
    title: "Trait : Addiction",
    prompt: "Indiquez la <b>substance</b> ou le <b>comportement</b> lié à cette Addiction :",
    label: "Substance / Objet :",
    placeholder: "Ex : Carline, Alcool, Jeu..."
  },
  obsession: {
    title: "Trait : Obsession",
    prompt: "Indiquez l'<b>objet</b> de cette Obsession :",
    label: "Objet de l'obsession :",
    placeholder: "Ex : Reliques arcanotech, Vengeance..."
  },
  phobie: {
    title: "Trait : Phobie",
    prompt: "Indiquez l'<b>objet</b> de cette Phobie :",
    label: "Objet de la phobie :",
    placeholder: "Ex : Araignées, Feu, Hauteur, Eau..."
  },
  adoption: {
    title: "Trait : Adoption Interespèces",
    prompt: "Indiquez le <b>Peuple d'adoption</b> du personnage :",
    label: "Peuple d'adoption :",
    placeholder: "Ex : Ælfyns, Agamides, Dakti...",
    datalist: ["Humains", "Ælfyns", "Agamides", "Dakti", "Orcs", "Désincarnés", "Kéranes", "Ekkaïms", "Astarites"]
  }
};

/**
 * Popup : Choix de la Capacité pour l'Atout Expertise (+ Fortune).
 * @param {boolean} [isLogidroide=false]
 * @returns {Promise<string|null>}
 */
export async function promptExpertiseCapacite(isLogidroide = false) {
  const caps = await loadCapaciteNames({ excludeLogidroideForbidden: isLogidroide });
  const optionsHtml = caps
    .map(c => `<option value="${foundry.utils.escapeHTML(c)}">${foundry.utils.escapeHTML(c)}</option>`)
    .join("");

  return foundry.applications.api.DialogV2.wait({
    window: { title: "Atout : Expertise" },
    position: { width: 420 },
    rejectClose: false,
    content: `
      <div class="lnl-dialog-box">
        <p style="margin: 0 0 8px 0;">
          Choisissez la <b>Capacité</b> qui bénéficiera d'un dé de <b>Fortune</b> permanent :
        </p>
        <label for="expertise-capacite" style="display: block; margin-bottom: 4px;">Capacité (+ Fortune) :</label>
        <select id="expertise-capacite" name="capacite" style="width: 100%; height: 28px;">${optionsHtml}</select>
      </div>
    `,
    buttons: [
      {
        action: "ok",
        label: "Valider",
        icon: "fas fa-check",
        default: true,
        callback: (_event, button, dialog) => {
          const root = getDialogRoot(dialog, button);
          return root?.querySelector("#expertise-capacite")?.value || null;
        }
      },
      {
        action: "cancel",
        label: "Annuler",
        icon: "fas fa-times",
        callback: () => null
      }
    ]
  });
}

/**
 * Popup : Choix du Trait soignable surmonté par l'Atout Volition.
 * Retourne `{ traitItem: null }` s'il n'existe aucun Trait soignable actif, `{ traitItem }` après validation, ou `null` si annulé.
 * @param {Item[]} traitsList
 * @returns {Promise<{traitItem: Item|null}|null>}
 */
export async function promptVolitionTrait(traitsList) {
  if (!traitsList.length) return { traitItem: null };
  const optionsHtml = traitsList
    .map(t => `<option value="${t.id}">${foundry.utils.escapeHTML(t.name)}</option>`)
    .join("");

  return foundry.applications.api.DialogV2.wait({
    window: { title: "Atout : Volition" },
    position: { width: 440 },
    rejectClose: false,
    content: `
      <div class="lnl-dialog-box">
        <p style="margin: 0 0 8px 0;">
          Choisissez le <b>Trait</b> négatif/soignable dont les effets néfastes seront annulés (marqué comme <b>Soigné</b>) :
        </p>
        <label for="volition-trait" style="display: block; margin-bottom: 4px;">Trait surmonté :</label>
        <select id="volition-trait" name="traitId" style="width: 100%; height: 28px;">${optionsHtml}</select>
      </div>
    `,
    buttons: [
      {
        action: "ok",
        label: "Valider",
        icon: "fas fa-check",
        default: true,
        callback: (_event, button, dialog) => {
          const root = getDialogRoot(dialog, button);
          const id = root?.querySelector("#volition-trait")?.value || "";
          const traitItem = traitsList.find(t => t.id === id) || null;
          return { traitItem };
        }
      },
      {
        action: "cancel",
        label: "Annuler",
        icon: "fas fa-times",
        callback: () => null
      }
    ]
  });
}
