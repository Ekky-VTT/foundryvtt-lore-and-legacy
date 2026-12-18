import { BaseLoreAndLegacyActorSheet } from "./base-actor-sheet.mjs";
import { ATTRIBUT_LABELS } from "../helpers/text-utils.mjs";
import { getDialogRoot } from "../helpers/prompts.mjs";

/**
 * Fiche compacte pour les PNJ & Monstres (autonome, sans héritage de la fiche PJ).
 */
export class LoreAndLegacyPNJSheet extends BaseLoreAndLegacyActorSheet {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor", "pnj"],
      template: "systems/lore-and-legacy/templates/actor/actor-pnj-sheet.html",
      width: 700,
      height: 700,
      dragDrop: [{ dragSelector: ".item", dropSelector: ".window-content" }],
      tabs: []
    });
  }

  /** @override */
  async getData() {
    const context = await super.getData();
    context.system = this.actor.system;
    context.isGM = game.user.isGM;
    context.pnjSprint = Number(this.actor.system.secondaires?.rapidite?.value || 0) * 2;

    const traitsSpeciaux = [];
    const capacites = [];
    const sortileges = [];
    const attributs = this.actor.system.attributs || {};

    for (const item of this.actor.items) {
      const itemData = item.toObject(false);

      if (item.type === "traitSpecial" || item.type === "trait") {
        traitsSpeciaux.push(itemData);
      } else if (item.type === "capacite") {
        const attrLie = itemData.system.attributLie;
        const attrParent = attrLie ? attributs[attrLie] : null;
        const effects = this.actor.getCapaciteEffects?.(item.name, { isPassive: !!itemData.system.passif }) || {};

        itemData.displayFortune = Boolean(itemData.system.fortune || attrParent?.finalFortune || effects.fortune);
        itemData.lockFortune = Boolean(attrParent?.finalFortune || effects.fortune);
        itemData.displayAdversite = Boolean(itemData.system.adversite || attrParent?.finalAdversite || effects.adversite);
        itemData.lockAdversite = Boolean(attrParent?.finalAdversite || effects.adversite);
        capacites.push(itemData);
      } else if (item.type === "sortilege") {
        sortileges.push(itemData);
      }
    }

    context.traitsSpeciaux = traitsSpeciaux.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    context.capacites = capacites.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    context.sortileges = sortileges.sort((a, b) => a.name.localeCompare(b.name, "fr"));

    return context;
  }

  /** @override */
  async _onDropItem(event, data) {
    if (!this.actor.isOwner) return false;
    const item = await Item.implementation.fromDropData(data);
    if (!item) return false;

    const allowedPNJTypes = new Set(["traitSpecial", "trait", "capacite", "sortilege", "pouvoir"]);
    if (!allowedPNJTypes.has(item.type)) {
      ui.notifications.warn(`Une fiche PNJ n'accepte que les Traits, Traits Spéciaux, Capacités, Sortilèges et Pouvoirs.`);
      return false;
    }

    const dropZone = event.target?.closest?.("[data-drop-type]");
    if (dropZone) {
      const allowedType = dropZone.dataset.dropType;
      const isTraitAutorise = (allowedType === "traitSpecial" && item.type === "trait");
      if (item.type !== allowedType && !isTraitAutorise) {
        const zoneLabels = {
          traitSpecial: "Trait Spécial ou Trait classique",
          capacite: "Capacité",
          sortilege: "Sortilège"
        };
        ui.notifications.warn(`Cette zone accepte uniquement : ${zoneLabels[allowedType] || allowedType}.`);
        return false;
      }
    }

    const itemData = item.toObject();
    if (this.actor.uuid === item.parent?.uuid) {
      return this._onSortItem(event, itemData);
    }
    return this._onDropItemCreate(itemData);
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    html.find(".attribut-roll").click(this._onRollAttribut.bind(this));
    html.find(".capacite-roll").click(this._onRollCapacite.bind(this));
    html.find(".inline-checkbox").change(async ev => {
      ev.preventDefault();
      const itemId = this._getItemId(ev);
      const field = ev.currentTarget.dataset.field;
      const item = itemId ? this.actor.items.get(itemId) : null;
      if (item && field) await item.update({ [`system.${field}`]: ev.currentTarget.checked });
    });

    html.find(".pnj-arme-add").click(this._onPNJArmeAdd.bind(this));
    html.find(".pnj-arme-delete").click(this._onPNJArmeDelete.bind(this));
    html.find(".pnj-arme-roll").click(this._onPNJArmeRoll.bind(this));
    html.find(".pnj-arme-field").change(this._onPNJArmeChange.bind(this));

    html.find(".pnj-pouvoir-add").click(this._onPNJPouvoirAdd.bind(this));
    html.find(".pnj-pouvoir-delete").click(this._onPNJPouvoirDelete.bind(this));
    html.find(".pnj-pouvoir-field").change(this._onPNJPouvoirChange.bind(this));
  }

  /**
   * Dialogue unifié de modificateurs de jet PNJ (Fortune, Adversité, Malus optionnel).
   */
  _promptPNJRollModifiers({ title, dieLabel, iconClass, showMalus = false, onRoll }) {
    const malusBlock = showMalus ? `
      <hr style="margin: 6px 0; border: 0; border-top: 1px solid var(--lnl-gold);" />
      <label style="display: flex; justify-content: space-between; align-items: center;">
        <span>Malus (Attaque multiple) :</span>
        <input type="number" name="malus" value="0" min="0" style="width: 52px; text-align: center;" />
      </label>
    ` : "";

    foundry.applications.api.DialogV2.wait({
      window: { title },
      position: { width: 380 },
      rejectClose: false,
      content: `
        <div class="lnl-dialog-box">
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; color: var(--lnl-success);">
              <input type="checkbox" name="fortune" /> Dé de Fortune (+1${dieLabel})
            </label>
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; color: var(--lnl-danger);">
              <input type="checkbox" name="adversite" /> Dé d'Adversité (-1${dieLabel})
            </label>
            ${malusBlock}
          </div>
        </div>
      `,
      buttons: [
        {
          action: "roll",
          icon: `fas ${iconClass}`,
          label: "Lancer le jet",
          default: true,
          callback: async (_event, button, dialog) => {
            const root = getDialogRoot(dialog, button);
            await onRoll({
              fortune: Boolean(root?.querySelector('[name="fortune"]')?.checked),
              adversite: Boolean(root?.querySelector('[name="adversite"]')?.checked),
              malus: showMalus ? (Number(root?.querySelector('[name="malus"]')?.value) || 0) : 0
            });
          }
        },
        {
          action: "cancel",
          icon: "fas fa-times",
          label: "Annuler"
        }
      ]
    });
  }

  async _onRollCapacite(event) {
    event.preventDefault();
    const itemId = this._getItemId(event);
    const capacite = itemId ? this.actor.items.get(itemId) : null;
    if (!capacite) return;

    this._promptPNJRollModifiers({
      title: `Jet de capacité : ${capacite.name}`,
      dieLabel: "D10",
      iconClass: "fa-dice-d10",
      showMalus: true,
      onRoll: (opts) => this.actor.rollCapacite(itemId, opts)
    });
  }

  async _onRollAttribut(event) {
    event.preventDefault();
    const attrKey = event.currentTarget.dataset.attr;
    const nomAffiche = ATTRIBUT_LABELS[attrKey] || attrKey;

    this._promptPNJRollModifiers({
      title: `Jet d'attribut : ${nomAffiche}`,
      dieLabel: "D6",
      iconClass: "fa-dice-d6",
      onRoll: (opts) => this.actor.rollAttribut(attrKey, opts)
    });
  }

  async _onPNJArmeRoll(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const arme = this.actor.system.armesPNJ?.[index];
    if (!arme || !arme.nom) return;

    this._promptPNJRollModifiers({
      title: `Jet de dégâts : ${arme.nom}`,
      dieLabel: "D8",
      iconClass: "fa-dice-d8",
      onRoll: (opts) => this.actor.rollPNJArme(index, opts)
    });
  }

  async _onPNJArmeAdd(event) {
    event.preventDefault();
    const armes = (this.actor.system.armesPNJ || []).map(a => ({ nom: a.nom, cd: Number(a.cd || 0) }));
    armes.push({ nom: "Nouvelle arme", cd: 0 });
    await this.actor.update({ "system.armesPNJ": armes });
  }

  async _onPNJArmeDelete(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const armes = (this.actor.system.armesPNJ || []).map(a => ({ nom: a.nom, cd: Number(a.cd || 0) }));
    if (!Number.isInteger(index) || index < 0 || index >= armes.length) return;
    armes.splice(index, 1);
    await this.actor.update({ "system.armesPNJ": armes });
  }

  async _onPNJArmeChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const index = Number(input.dataset.index);
    const field = input.dataset.field;
    const armes = (this.actor.system.armesPNJ || []).map(a => ({ nom: a.nom, cd: Number(a.cd || 0) }));
    if (!Number.isInteger(index) || !armes[index]) return;

    if (field === "nom") armes[index].nom = input.value;
    if (field === "cd") armes[index].cd = Number(input.value) || 0;
    await this.actor.update({ "system.armesPNJ": armes });
  }

  async _onPNJPouvoirAdd(event) {
    event.preventDefault();
    const pouvoirs = (this.actor.system.pouvoirsPNJ || []).map(p => ({ nom: p.nom }));
    pouvoirs.push({ nom: "" });
    await this.actor.update({ "system.pouvoirsPNJ": pouvoirs });
  }

  async _onPNJPouvoirDelete(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const pouvoirs = (this.actor.system.pouvoirsPNJ || []).map(p => ({ nom: p.nom }));
    if (!Number.isInteger(index) || index < 0 || index >= pouvoirs.length) return;
    pouvoirs.splice(index, 1);
    await this.actor.update({ "system.pouvoirsPNJ": pouvoirs });
  }

  async _onPNJPouvoirChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const index = Number(input.dataset.index);
    const pouvoirs = (this.actor.system.pouvoirsPNJ || []).map(p => ({ nom: p.nom }));
    if (!Number.isInteger(index) || !pouvoirs[index]) return;
    pouvoirs[index].nom = input.value;
    await this.actor.update({ "system.pouvoirsPNJ": pouvoirs });
  }
}
