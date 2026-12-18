import { normalizeText } from "../helpers/text-utils.mjs";
import { getOrCreateTargetPack, hasSystemDeclaredPacks } from "../helpers/packs-utils.mjs";
import { extractPdfPages, detectBookType } from "./pdf-importer/pdf-reader.mjs";
import { parseDetectedBook } from "./pdf-importer/pdf-parsers.mjs";

const BaseApplication = foundry.appv1?.api?.Application ?? Application;

const SAFE_SVG_BY_TYPE = {
  peuple: "icons/svg/mystery-man.svg",
  trait: "icons/svg/aura.svg",
  atout: "icons/svg/aura.svg",
  capacite: "icons/svg/book.svg",
  sortilege: "icons/svg/aura.svg",
  invocation: "icons/svg/aura.svg",
  arme: "icons/svg/sword.svg",
  armure: "icons/svg/shield.svg",
  arcanotech: "icons/svg/upgrade.svg",
  materiel: "icons/svg/item-bag.svg",
  consommable: "icons/svg/chest.svg",
  composant: "icons/svg/upgrade.svg",
  vehicule: "icons/svg/upgrade.svg"
};

/** Cache session-level des vérifications HEAD sur les icônes Foundry (évite tout 404). */
const _iconValidityCache = new Map();

async function checkIconsValid(urls) {
  const unique = [...new Set(urls.filter(Boolean))];
  const toCheck = unique.filter(u => !_iconValidityCache.has(u));
  await Promise.all(toCheck.map(async (rawUrl) => {
    try {
      const normalized = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
      const res = await fetch(normalized, { method: "HEAD" });
      _iconValidityCache.set(rawUrl, Boolean(res?.ok));
    } catch (_e) {
      _iconValidityCache.set(rawUrl, false);
    }
  }));
}

function getSafeIcon(rawUrl, docType) {
  if (rawUrl && _iconValidityCache.get(rawUrl) === true) {
    return rawUrl.replace(/^\/+/, "");
  }
  return SAFE_SVG_BY_TYPE[docType] || "icons/svg/item-bag.svg";
}

/**
 * Importateur PDF officiel côté client (MJ uniquement) pour Lore & Legacy.
 * Lit les PDF légalement détenus par le MJ dans son navigateur via PDF.js (local Foundry)
 * et alimente les Compendiums du Monde (ou du Système) sans redistribuer de contenu protégé.
 */
export class LoreAndLegacyPdfImporter extends BaseApplication {

  constructor(options = {}) {
    super(options);
    this.state = {
      busy: false,
      statusText: "",
      progressPct: 0,
      fileName: "",
      bookDetection: null,
      categories: [], // { id, packKey, label, type, items, selected, preview }
      target: "world", // "world" | "system"
      conflictMode: "missing", // "missing" | "overwrite"
      report: null // { created, updated, skipped, details: [] }
    };
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "lore-and-legacy-pdf-importer",
      title: "Importateur PDF — Lore & Legacy (MJ)",
      template: "systems/lore-and-legacy/templates/apps/pdf-importer.html",
      classes: ["lore-and-legacy", "pdf-importer-window"],
      width: 720,
      height: 660,
      resizable: true,
      scrollY: [".pdfi-scroll"]
    });
  }

  /** @override */
  async getData() {
    const selectedItemsTotal = this.state.categories
      .filter(c => c.selected)
      .reduce((sum, c) => sum + c.items.length, 0);

    const hasSystemPacks = hasSystemDeclaredPacks();
    if (!hasSystemPacks && this.state.target === "system") {
      this.state.target = "world";
    }

    return {
      state: this.state,
      hasBook: Boolean(this.state.bookDetection),
      isRecognized: Boolean(this.state.bookDetection && this.state.bookDetection.bookId !== "unknown"),
      hasSystemPacks,
      selectedItemsTotal,
      canImport: !this.state.busy && selectedItemsTotal > 0,
      isTargetWorld: this.state.target === "world",
      isTargetSystem: this.state.target === "system",
      isModeMissing: this.state.conflictMode === "missing",
      isModeOverwrite: this.state.conflictMode === "overwrite"
    };
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    const root = html[0];
    if (!root) return;

    const fileInput = root.querySelector(".pdfi-file-input");
    const dropZone = root.querySelector(".pdfi-dropzone");

    root.querySelector(".pdfi-browse-btn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      if (!this.state.busy) fileInput?.click();
    });

    fileInput?.addEventListener("change", async (ev) => {
      const file = ev.target.files?.[0];
      if (file) await this._analyzeFile(file);
    });

    if (dropZone) {
      dropZone.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        dropZone.classList.add("is-dragover");
      });
      dropZone.addEventListener("dragleave", () => {
        dropZone.classList.remove("is-dragover");
      });
      dropZone.addEventListener("drop", async (ev) => {
        ev.preventDefault();
        dropZone.classList.remove("is-dragover");
        if (this.state.busy) return;
        const file = ev.dataTransfer?.files?.[0];
        if (!file) return;
        if (!file.name.toLowerCase().endsWith(".pdf")) {
          ui.notifications.warn("Veuillez déposer un fichier au format PDF (.pdf).");
          return;
        }
        await this._analyzeFile(file);
      });
    }

    root.querySelectorAll(".pdfi-cat-check").forEach(cb => {
      cb.addEventListener("change", (ev) => {
        const idx = Number(ev.currentTarget.dataset.index);
        if (this.state.categories[idx]) {
          this.state.categories[idx].selected = Boolean(ev.currentTarget.checked);
          this.render(false);
        }
      });
    });

    root.querySelector(".pdfi-select-all")?.addEventListener("click", () => {
      this.state.categories.forEach(c => { c.selected = true; });
      this.render(false);
    });

    root.querySelector(".pdfi-select-none")?.addEventListener("click", () => {
      this.state.categories.forEach(c => { c.selected = false; });
      this.render(false);
    });

    root.querySelectorAll('input[name="pdfi-target"]').forEach(radio => {
      radio.addEventListener("change", (ev) => {
        if (ev.currentTarget.checked) {
          this.state.target = ev.currentTarget.value;
          this.render(false);
        }
      });
    });

    root.querySelectorAll('input[name="pdfi-conflict"]').forEach(radio => {
      radio.addEventListener("change", (ev) => {
        if (ev.currentTarget.checked) {
          this.state.conflictMode = ev.currentTarget.value;
          this.render(false);
        }
      });
    });

    root.querySelector(".pdfi-import-btn")?.addEventListener("click", async (ev) => {
      ev.preventDefault();
      await this._runImport();
    });

    root.querySelector(".pdfi-reset-btn")?.addEventListener("click", (ev) => {
      ev.preventDefault();
      this.state.fileName = "";
      this.state.bookDetection = null;
      this.state.categories = [];
      this.state.report = null;
      this.state.statusText = "";
      this.state.progressPct = 0;
      this.render(false);
    });
  }

  _updateProgressDOM(pct, text) {
    this.state.progressPct = Math.max(0, Math.min(100, Math.round(pct)));
    this.state.statusText = text;
    const el = this.element?.[0];
    if (!el) return;
    const bar = el.querySelector(".pdfi-progress-fill");
    const lbl = el.querySelector(".pdfi-progress-label");
    if (bar) bar.style.width = `${this.state.progressPct}%`;
    if (lbl) lbl.textContent = text;
  }

  async _analyzeFile(file) {
    if (!game.user.isGM) {
      ui.notifications.warn("L'importateur PDF est réservé au Meneur de Jeu.");
      return;
    }

    this.state.busy = true;
    this.state.fileName = file.name;
    this.state.bookDetection = null;
    this.state.categories = [];
    this.state.report = null;
    this.state.progressPct = 2;
    this.state.statusText = `Lecture de ${file.name}...`;
    this.render(false);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const extracted = await extractPdfPages(arrayBuffer, {
        onProgress: (done, total) => {
          if (done === 1 || done === total || done % 8 === 0) {
            this._updateProgressDOM(Math.round((done / total) * 80), `Extraction du texte : page ${done} / ${total}...`);
          }
        }
      });

      this._updateProgressDOM(88, "Reconnaissance du livre et analyse des sections...");
      const detection = detectBookType(extracted.pages);
      this.state.bookDetection = detection;

      if (detection.bookId === "unknown") {
        ui.notifications.warn("PDF non reconnu : assurez-vous de charger un PDF officiel Lore & Legacy (Règles & Univers, Compagnon ou Écho Éthérique n° 5).");
      } else {
        const parsedCats = parseDetectedBook(detection.bookId, extracted);
        this.state.categories = parsedCats.map(cat => ({
          ...cat,
          selected: true,
          preview: cat.items.slice(0, 7).map(i => i.name).join(", ") + (cat.items.length > 7 ? `… (+${cat.items.length - 7})` : "")
        }));
        const total = parsedCats.reduce((s, c) => s + c.items.length, 0);
        ui.notifications.info(`${detection.title} détecté : ${total} éléments prêts à être importés.`);
      }
      this._updateProgressDOM(100, "Analyse terminée.");
    } catch (err) {
      console.error("Lore & Legacy | Erreur d'analyse PDF :", err);
      ui.notifications.error(`Erreur lors de la lecture du PDF : ${err.message}`);
      this.state.statusText = `Erreur : ${err.message}`;
    } finally {
      this.state.busy = false;
      this.render(false);
    }
  }

  async _runImport() {
    if (!game.user.isGM || this.state.busy) return;
    const selectedCats = this.state.categories.filter(c => c.selected && c.items.length > 0);
    if (!selectedCats.length) return;

    this.state.busy = true;
    this.state.report = null;
    this.state.progressPct = 0;
    this.state.statusText = "Préparation des Compendiums cibles...";
    this.render(false);

    let totalCreated = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    const details = [];

    try {
      for (let cIdx = 0; cIdx < selectedCats.length; cIdx++) {
        const cat = selectedCats[cIdx];
        const pctBase = Math.round((cIdx / selectedCats.length) * 100);
        this._updateProgressDOM(pctBase, `Import : ${cat.label} (${cat.items.length})...`);

        const pack = await getOrCreateTargetPack(cat.packKey, this.state.target);
        if (!pack) {
          details.push({ label: cat.label, created: 0, updated: 0, skipped: cat.items.length, note: "Compendium cible introuvable" });
          totalSkipped += cat.items.length;
          continue;
        }

        const wasLocked = pack.locked;
        if (wasLocked) await pack.configure({ locked: false });

        try {
          const existingDocs = await pack.getDocuments();
          const byNormName = new Map();
          for (const d of existingDocs) {
            byNormName.set(normalizeText(d.name), d);
          }

          // Vérifie en une passe rapide que toutes les icônes (nouvelles + existantes) existent bien sur le serveur Foundry
          await checkIconsValid([
            ...cat.items.map(it => it.img),
            ...existingDocs.map(d => d.img)
          ]);

          const toCreate = [];
          const toUpdate = [];
          let skipped = 0;

          for (const rawItem of cat.items) {
            const cleanData = foundry.utils.deepClone(rawItem);
            const mergeCulturesOnly = Boolean(cleanData._mergeCulturesOnly);
            delete cleanData._mergeCulturesOnly;
            cleanData.img = getSafeIcon(cleanData.img, cleanData.type);

            const nKey = normalizeText(cleanData.name);
            const existing = byNormName.get(nKey);
            const existingImgBroken = existing ? (!existing.img || _iconValidityCache.get(existing.img) !== true) : false;

            if (!existing) {
              toCreate.push(cleanData);
            } else if (mergeCulturesOnly && Array.isArray(cleanData.system?.cultures) && cleanData.system.cultures.length > 0) {
              // Fusion douce des Cultures du Compagnon sur un Peuple existant (sans perdre ses attributs/description)
              const existingCults = Array.isArray(existing.system?.cultures) ? existing.system.cultures : [];
              if (this.state.conflictMode === "overwrite" || existingCults.length <= 1) {
                const upd = {
                  _id: existing.id,
                  "system.cultures": cleanData.system.cultures,
                  "system.traits": cleanData.system.traits
                };
                if (existingImgBroken) upd.img = cleanData.img;
                toUpdate.push(upd);
              } else {
                skipped++;
              }
            } else if (this.state.conflictMode === "overwrite") {
              const upd = {
                _id: existing.id,
                name: cleanData.name,
                system: cleanData.system
              };
              // Répare automatiquement les icônes cassées (404) sans écraser les icônes personnalisées valides du MJ
              if (existingImgBroken) upd.img = cleanData.img;
              toUpdate.push(upd);
            } else if (existingImgBroken) {
              // Même en mode "manquants uniquement", répare silencieusement les icônes 404 cassées
              toUpdate.push({ _id: existing.id, img: cleanData.img });
            } else {
              skipped++;
            }
          }

          const DocCls = cat.type === "Actor" ? Actor : Item;
          if (toCreate.length > 0) {
            await DocCls.createDocuments(toCreate, { pack: pack.collection });
          }
          if (toUpdate.length > 0) {
            await DocCls.updateDocuments(toUpdate, { pack: pack.collection });
          }
          if (toCreate.length > 0 || toUpdate.length > 0) {
            await pack.getIndex({ force: true });
          }

          totalCreated += toCreate.length;
          totalUpdated += toUpdate.length;
          totalSkipped += skipped;
          details.push({
            label: cat.label,
            packTitle: pack.metadata?.label || pack.collection,
            created: toCreate.length,
            updated: toUpdate.length,
            skipped
          });
        } finally {
          if (wasLocked) await pack.configure({ locked: true });
        }
      }

      this._updateProgressDOM(100, "Importation terminée avec succès !");
      this.state.report = { created: totalCreated, updated: totalUpdated, skipped: totalSkipped, details };
      ui.compendium?.render?.({ force: false });
      ui.notifications.info(`Import PDF terminé : ${totalCreated} créé(s), ${totalUpdated} mis à jour, ${totalSkipped} ignoré(s).`);
    } catch (err) {
      console.error("Lore & Legacy | Erreur lors de l'importation PDF :", err);
      ui.notifications.error(`Erreur pendant l'importation : ${err.message}`);
      this.state.statusText = `Erreur : ${err.message}`;
    } finally {
      this.state.busy = false;
      this.render(false);
    }
  }
}
