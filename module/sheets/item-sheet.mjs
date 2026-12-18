import {
  ENCHANTEMENTS_ARMES,
  getEnchantementArme,
  ENCHANTEMENTS_ARMURES,
  getEnchantementArmure
} from "../config/enchantements-config.mjs";
import { normalizeText, TYPE_MAGIE_LABELS, normalizeTraitUuid } from "../helpers/text-utils.mjs";
import { resolveSystemPack } from "../helpers/packs-utils.mjs";

const BaseItemSheet = foundry.appv1?.sheets?.ItemSheet ?? ItemSheet;
const TextEditorImpl = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;

/**
 * Classe gérant les fiches d'Objets (Items) de Lore & Legacy.
 * @extends {BaseItemSheet}
 */
export class LoreAndLegacyItemSheet extends BaseItemSheet {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "item"],
      width: 620,
      height: 480,
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "description" }], 
      dragDrop: [{ dragSelector: ".item", dropSelector: "form" }]
    });
  }

  /**
   * Assigne dynamiquement le bon fichier HTML selon le type d'objet (trait, capacite...)
   * @override
   */
  get template() {
    const knownTypes = new Set([
      "arcanotech", "arme", "armure", "atout", "capacite", "composant",
      "consommable", "invocation", "materiel", "peuple", "pouvoir",
      "sortilege", "trait", "traitSpecial"
    ]);
    const type = knownTypes.has(this.item.type) ? this.item.type : "trait";
    return `systems/lore-and-legacy/templates/item/item-${type}-sheet.html`;
  }

 /** @override */
  async getData(options) {
    const context = await super.getData(options);
    const item = context.item;
    
    // On extrait les données propres pour le HTML sans casser l'objet vivant
    const source = item.toObject();
    context.system = source.system;
    
    // On transmet nativement la permission d'édition au HTML
    context.editable = this.isEditable;

    if (item.type === "arme") {
      context.enchantementsArmes = Object.values(ENCHANTEMENTS_ARMES);
      context.selectedEnchantement = getEnchantementArme(item.system.enchantement);
    }

    if (item.type === "armure") {
      context.enchantementsArmures = Object.values(ENCHANTEMENTS_ARMURES);
      context.selectedEnchantementArmure = item.system.type === "accessoire"
        ? null
        : getEnchantementArmure(item.system.enchantement);
    }

    if (item.type === "sortilege") {
      context.typeMagieLabel = TYPE_MAGIE_LABELS[item.system.typeMagie] || "Sortilège";
    }
      
    // Si c'est un Peuple, on prépare la liste visuelle des Cultures et de leurs Traits
    if (item.type === "peuple") {
      const traitsPack = await resolveSystemPack("traits");
      const traitsIndex = traitsPack ? await traitsPack.getIndex() : [];

      const resolveTraitEntry = async (entry) => {
        if (!entry) return null;
        if (entry.startsWith("Compendium.") || entry.startsWith("Item.")) {
          const uuid = normalizeTraitUuid(entry);
          try {
            const traitItem = uuid ? await fromUuid(uuid) : null;
            if (traitItem) return { uuid: entry, name: traitItem.name, img: traitItem.img };
          } catch (_e) {
            // Fallback par nom ci-dessous
          }
        }
        const target = normalizeText(entry);
        const idxEntry = traitsIndex.find(e => normalizeText(e.name) === target)
          || traitsIndex.find(e => normalizeText(e.name) === `${target} (trait linguistique)`)
          || traitsIndex.find(e => normalizeText(e.name).startsWith(`${target} (`));
        if (idxEntry) {
          return { uuid: entry, name: idxEntry.name, img: idxEntry.img || "icons/svg/aura.svg" };
        }
        return { uuid: entry, name: entry, img: "icons/svg/aura.svg" };
      };

      context.culturesList = [];
      const rawCultures = Array.isArray(source.system?.cultures) ? source.system.cultures : [];
      for (let cult of rawCultures) {
        const resolvedCulturels = [];
        for (let entry of (cult.traitsCulturels || [])) {
          const r = await resolveTraitEntry(entry);
          if (r) resolvedCulturels.push(r);
        }
        const resolvedLinguistiques = [];
        for (let entry of (cult.traitsLinguistiques || [])) {
          const r = await resolveTraitEntry(entry);
          if (r) resolvedLinguistiques.push(r);
        }
        context.culturesList.push({
          id: cult.id || "",
          nom: cult.nom || "",
          parDefaut: Boolean(cult.parDefaut),
          description: cult.description || "",
          traitsCulturels: [...(cult.traitsCulturels || [])],
          traitsLinguistiques: [...(cult.traitsLinguistiques || [])],
          resolvedCulturels,
          resolvedLinguistiques
        });
      }
    }

    // Préparation sécurisée de la description
    const descriptionBrute = item.system.description || "";
    context.enrichedDescription = await TextEditorImpl.enrichHTML(descriptionBrute);
    
    return context;
  }
  
  // AJOUTE PAR LE DRAG AND DROP
  activateListeners(html) {
    super.activateListeners(html);

    // Visibilité conditionnelle des champs de Sortilège (doit s'exécuter même en lecture seule / compendium)
    if (this.item.type === "sortilege") {
      const updateSortilegeFields = typeMagie => {
        html.find(".sortilege-cout-pm").toggle(typeMagie !== "rituelle");
        html.find(".sortilege-materiel").toggleClass("is-visible", ["materielle", "rituelle", "magie-personnelle", "antimagie", "divinatoire"].includes(typeMagie));
        html.find(".sortilege-rituel").toggleClass("is-visible", typeMagie === "rituelle");

        const cibleSelect = html.find('select[name="system.cible"]');
        const difficulteInput = html.find('input[name="system.difficulte"]');

        if (typeMagie === "magie-personnelle") {
          cibleSelect.val("personnelle").css("pointer-events", "none").css("opacity", "0.6");
          difficulteInput.val("8").css("pointer-events", "none").css("opacity", "0.6");
        } else {
          cibleSelect.css("pointer-events", "auto").css("opacity", "1");
          difficulteInput.css("pointer-events", "auto").css("opacity", "1");
        }
      };

      const typeSelect = html.find('select[name="system.typeMagie"]');
      updateSortilegeFields(typeSelect.val() || this.item.system?.typeMagie);

      if (this.isEditable) {
        typeSelect.change(event => {
          const newType = event.currentTarget.value;
          if (newType === "magie-personnelle") {
            this.item.update({
              "system.typeMagie": "magie-personnelle",
              "system.cible": "personnelle",
              "system.difficulte": "8"
            });
          } else {
            updateSortilegeFields(newType);
          }
        });
      }
    }

    if (!this.isEditable) return;

    if (this.item.type === "armure") {
      html.find('select[name="system.type"]').change(async event => {
        if (event.currentTarget.value === "accessoire" && this.item.system.enchantement) {
          await this.item.update({ "system.type": "accessoire", "system.enchantement": "" });
        }
      });
    }

    // GESTION DES CULTURES SUR UNE FICHE PEUPLE
    if (this.item.type === "peuple") {
      const cloneCultures = () => (this.item.toObject().system?.cultures || []).map(c => ({
        id: c.id || foundry.utils.randomID(),
        nom: c.nom || "",
        parDefaut: Boolean(c.parDefaut),
        description: c.description || "",
        traitsCulturels: [...(c.traitsCulturels || [])],
        traitsLinguistiques: [...(c.traitsLinguistiques || [])]
      }));

      const saveCultures = async (cultures) => {
        const defCult = cultures.find(c => c.parDefaut) || cultures[0];
        const defaultTraitsFlat = defCult
          ? [...(defCult.traitsCulturels || []), ...(defCult.traitsLinguistiques || [])]
          : [];
        await this.item.update({
          "system.cultures": cultures,
          "system.traits": defaultTraitsFlat
        });
      };

      html.find('.peuple-culture-add').click(async ev => {
        ev.preventDefault();
        const cultures = cloneCultures();
        cultures.push({
          id: foundry.utils.randomID(),
          nom: "Nouvelle culture",
          parDefaut: cultures.length === 0,
          description: "",
          traitsCulturels: [],
          traitsLinguistiques: []
        });
        await saveCultures(cultures);
      });

      html.find('.peuple-culture-delete').click(async ev => {
        ev.preventDefault();
        const idx = Number(ev.currentTarget.dataset.index);
        const cultures = cloneCultures();
        if (!Number.isInteger(idx) || idx < 0 || idx >= cultures.length) return;
        cultures.splice(idx, 1);
        if (cultures.length > 0 && !cultures.some(c => c.parDefaut)) {
          cultures[0].parDefaut = true;
        }
        await saveCultures(cultures);
      });

      const autoResizeCultureDescs = () => {
        html.find('textarea.peuple-culture-desc').each((_, el) => {
          el.style.height = "auto";
          if (el.scrollHeight > 0) {
            el.style.height = `${Math.max(58, el.scrollHeight + 4)}px`;
          }
        });
      };

      autoResizeCultureDescs();
      html.find('.sheet-tabs .item[data-tab="cultures"]').click(() => {
        requestAnimationFrame(autoResizeCultureDescs);
      });
      html.find('textarea.peuple-culture-desc').on("input", (ev) => {
        const el = ev.currentTarget;
        el.style.height = "auto";
        el.style.height = `${Math.max(58, el.scrollHeight + 4)}px`;
      });

      html.find('.peuple-culture-field').change(async ev => {
        ev.preventDefault();
        const idx = Number(ev.currentTarget.dataset.index);
        const field = ev.currentTarget.dataset.field;
        const cultures = cloneCultures();
        if (!cultures[idx]) return;
        cultures[idx][field] = ev.currentTarget.value;
        await saveCultures(cultures);
      });

      html.find('.culture-trait-delete').click(async ev => {
        ev.preventDefault();
        const cIdx = Number(ev.currentTarget.dataset.cultureIndex);
        const bucket = ev.currentTarget.dataset.traitBucket;
        const tIdx = Number(ev.currentTarget.dataset.traitIndex);
        const cultures = cloneCultures();
        if (!cultures[cIdx] || !Array.isArray(cultures[cIdx][bucket])) return;
        cultures[cIdx][bucket].splice(tIdx, 1);
        await saveCultures(cultures);
      });
    }
  }

  /**
   * Intercepte le glisser-déposer d'un Item sur la fiche
   * @override
   */
  async _onDrop(event) {
    event.preventDefault();
    if (!this.isEditable) return;

    // On récupère les données lâchées par la souris
    const data = TextEditorImpl.getDragEventData(event);
    if (data.type !== "Item") return;

    // On retrouve l'objet complet
    const droppedItem = await Item.fromDropData(data);
    if (!droppedItem) return;

    // Si on lâche un Trait sur un Peuple
    if (this.item.type === "peuple" && droppedItem.type === "trait") {
      // Vérifie si le dépôt vise une zone de Culture précise (traitsCulturels ou traitsLinguistiques)
      const cultureDropZone = event.target?.closest?.(".culture-traits-drop");
      if (cultureDropZone) {
        const cIdx = Number(cultureDropZone.dataset.cultureIndex);
        const bucket = cultureDropZone.dataset.traitBucket;
        const cultures = (this.item.toObject().system?.cultures || []).map(c => ({
          id: c.id || foundry.utils.randomID(),
          nom: c.nom || "",
          parDefaut: Boolean(c.parDefaut),
          description: c.description || "",
          traitsCulturels: [...(c.traitsCulturels || [])],
          traitsLinguistiques: [...(c.traitsLinguistiques || [])]
        }));
        if (cultures[cIdx] && Array.isArray(cultures[cIdx][bucket])) {
          const normDropped = normalizeTraitUuid(droppedItem.uuid) || droppedItem.uuid;
          const alreadyHas = cultures[cIdx][bucket].some(e => (normalizeTraitUuid(e) || e) === normDropped || e === droppedItem.name);
          if (!alreadyHas) {
            cultures[cIdx][bucket].push(droppedItem.uuid);
            const defCult = cultures.find(c => c.parDefaut) || cultures[0];
            const defaultTraitsFlat = defCult
              ? [...(defCult.traitsCulturels || []), ...(defCult.traitsLinguistiques || [])]
              : [];
            await this.item.update({
              "system.cultures": cultures,
              "system.traits": defaultTraitsFlat
            });
          } else {
            ui.notifications.warn("Ce Trait est déjà assigné à cette Culture.");
          }
          return;
        }
      }

      ui.notifications.info("Ouvrez l'onglet Cultures et glissez-déposez ce Trait directement dans la zone « Traits culturels » ou « Traits linguistiques » d'une Culture.");
    }
  }
}
