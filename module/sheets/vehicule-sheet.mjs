import { BaseLoreAndLegacyActorSheet, BaseActorSheet, TextEditorImpl } from "./base-actor-sheet.mjs";
import { normalizeText } from "../helpers/text-utils.mjs";

const ALLOWED_VEHICULE_ITEM_TYPES = new Set([
  "arme", "armure", "arcanotech", "consommable", "materiel", "composant"
]);

/**
 * Fiche pour les Véhicules & Karkans (autonome, sans héritage de la fiche PJ).
 */
export class LoreAndLegacyVehiculeSheet extends BaseLoreAndLegacyActorSheet {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor", "vehicule"],
      template: "systems/lore-and-legacy/templates/actor/actor-vehicule-sheet.html",
      width: 620,
      height: 760,
      dragDrop: [{ dragSelector: ".item", dropSelector: ".window-content" }],
      tabs: []
    });
  }

  /** @override */
  async getData() {
    const context = await super.getData();
    context.system = this.actor.system;
    context.isGM = game.user.isGM;

    const descriptionBrute = this.actor.system.description || "";
    context.enrichedDescription = await TextEditorImpl.enrichHTML(descriptionBrute);

    const baseEmplacements = Number(this.actor.system.emplacementsComposants || 0);
    const equipements = [];
    const composants = [];
    let chargeActuelle = 0;
    let bonusEmplacements = 0;
    let bonusBagageComp = 0;

    for (const item of this.actor.items) {
      const itemData = item.toObject(false);
      if (item.type === "composant") {
        composants.push(itemData);
        if (item.system?.equipe) {
          const n = normalizeText(item.name);
          if (n.includes("extension mecanique")) bonusEmplacements += 3;
          if (n.includes("compartiment de stockage")) bonusBagageComp += 3;
        }
      } else {
        equipements.push(itemData);
        const encombrement = Number(item.system.encombrement || 0);
        const quantite = Number(item.system.quantite || 1);
        chargeActuelle += encombrement * quantite;
      }
    }

    const emplacementsMax = baseEmplacements + bonusEmplacements;
    const bagageMaxEffectif = Number(this.actor.system.bagage || 0) + bonusBagageComp;

    context.equipements = equipements.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    context.composants = composants.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    context.afficherComposants = baseEmplacements > 0 || composants.length > 0;
    context.emplacementsComposantsMax = emplacementsMax;
    context.composantsSurcharge = composants.length > emplacementsMax;
    context.chargeActuelle = chargeActuelle;
    context.bagageMaxEffectif = bagageMaxEffectif;
    context.surcharge = chargeActuelle > bagageMaxEffectif;

    return context;
  }

  /** @override */
  async _onDropItemCreate(itemData) {
    const itemsToCreate = Array.isArray(itemData)
      ? foundry.utils.deepClone(itemData)
      : [foundry.utils.deepClone(itemData)];

    const baseEmplacements = Number(this.actor.system.emplacementsComposants || 0);
    const existingComps = this.actor.items.filter(i => i.type === "composant");
    const bonusEmplacements = existingComps.filter(
      i => i.system?.equipe && normalizeText(i.name).includes("extension mecanique")
    ).length * 3;
    let maxSlots = baseEmplacements + bonusEmplacements;
    let currentCount = existingComps.length;

    const filtered = [];
    for (const data of itemsToCreate) {
      if (!ALLOWED_VEHICULE_ITEM_TYPES.has(data.type)) {
        ui.notifications.warn(`Impossible d'ajouter « ${data.name} » (${data.type}) : la soute d'un véhicule accepte uniquement de l'équipement ou des Composants.`);
        continue;
      }
      if (data.type === "composant") {
        if (baseEmplacements <= 0) {
          ui.notifications.warn(`"${this.actor.name}" ne possède pas d'emplacement pour Composants.`);
          continue;
        }
        const n = normalizeText(data.name);
        if (currentCount >= maxSlots) {
          ui.notifications.warn(`Tous les emplacements de Composants de "${this.actor.name}" sont occupés (${currentCount}/${maxSlots}).`);
          continue;
        }
        foundry.utils.setProperty(data, "system.equipe", true);
        currentCount++;
        if (n.includes("extension mecanique")) maxSlots += 3;
      }
      filtered.push(data);
    }

    if (!filtered.length) return;
    return BaseActorSheet.prototype._onDropItemCreate.call(this, filtered);
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    html.find(".inline-checkbox").change(async ev => {
      ev.preventDefault();
      const itemId = this._getItemId(ev);
      const field = ev.currentTarget.dataset.field;
      const item = itemId ? this.actor.items.get(itemId) : null;
      if (item && field) await item.update({ [`system.${field}`]: ev.currentTarget.checked });
    });

    html.find(".vehicule-arme-add").click(this._onVehiculeArmeAdd.bind(this));
    html.find(".vehicule-arme-delete").click(this._onVehiculeArmeDelete.bind(this));
    html.find(".vehicule-arme-field").change(this._onVehiculeArmeChange.bind(this));
    html.find(".vehicule-arme-roll").click(this._onVehiculeArmeRoll.bind(this));
  }

  async _onVehiculeArmeAdd(event) {
    event.preventDefault();
    const armes = (this.actor.system.armesVehicule || []).map(a => ({ nom: a.nom, degats: a.degats }));
    armes.push({ nom: "Nouveau canon", degats: "1d8" });
    await this.actor.update({ "system.armesVehicule": armes });
  }

  async _onVehiculeArmeDelete(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const armes = (this.actor.system.armesVehicule || []).map(a => ({ nom: a.nom, degats: a.degats }));
    if (!Number.isInteger(index) || index < 0 || index >= armes.length) return;
    armes.splice(index, 1);
    await this.actor.update({ "system.armesVehicule": armes });
  }

  async _onVehiculeArmeChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const index = Number(input.dataset.index);
    const field = input.dataset.field;
    const armes = (this.actor.system.armesVehicule || []).map(a => ({ nom: a.nom, degats: a.degats }));
    if (!Number.isInteger(index) || !armes[index]) return;

    if (field === "nom") armes[index].nom = input.value;
    if (field === "degats") armes[index].degats = input.value;
    await this.actor.update({ "system.armesVehicule": armes });
  }

  async _onVehiculeArmeRoll(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const arme = this.actor.system.armesVehicule?.[index];
    if (!arme || !arme.nom) return;

    const formula = String(arme.degats || "1d8").trim() || "1d8";
    try {
      const roll = await new Roll(formula, this.actor.getRollData()).evaluate();
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        flavor: `Tir du véhicule : <b>${foundry.utils.escapeHTML(arme.nom)}</b>`
      });
    } catch (_err) {
      ui.notifications.error(`Formule de dégâts invalide pour "${arme.nom}" : ${formula}`);
    }
  }
}
