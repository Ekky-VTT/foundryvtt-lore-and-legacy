/**
 * Base commune légère pour toutes les fiches d'Acteurs (PJ, PNJ, Véhicule) de Lore & Legacy.
 * Compatible Foundry VTT v13–v14 (AppV1 namespaced).
 */

export const BaseActorSheet = foundry.appv1?.sheets?.ActorSheet ?? ActorSheet;
export const TextEditorImpl = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;

export class BaseLoreAndLegacyActorSheet extends BaseActorSheet {

  /**
   * Récupère l'ID d'un Item depuis un événement DOM sans dépendre de jQuery $().
   * @param {Event} event
   * @returns {string|null}
   */
  _getItemId(event) {
    return event.currentTarget?.closest?.(".item")?.dataset?.itemId
      || event.currentTarget?.dataset?.itemId
      || null;
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    // Double-clic sur une ligne d'objet (exclut explicitement les onglets .sheet-tabs .item)
    html.find(".item:not(.sheet-tabs .item)").dblclick(ev => {
      if (ev.target.closest?.(".sheet-tabs")) return;
      const itemId = ev.currentTarget.dataset?.itemId;
      if (!itemId) return;
      const item = this.actor.items.get(itemId);
      if (item) item.sheet.render(true);
    });

    html.find(".item-edit").click(ev => {
      ev.preventDefault();
      const itemId = this._getItemId(ev);
      const item = itemId ? this.actor.items.get(itemId) : null;
      if (item) item.sheet.render(true);
    });

    if (!this.isEditable) return;

    html.find(".item-delete").click(this._onItemDelete.bind(this));
    html.find(".item-valeur").change(this._onItemValueChange.bind(this));
    html.find(".sortilege-roll").click(this._onRollSortilege.bind(this));
  }

  async _onItemDelete(event) {
    event.preventDefault();
    const itemId = this._getItemId(event);
    const item = itemId ? this.actor.items.get(itemId) : null;
    if (!item) return;

    if (["trait", "traitSpecial", "capacite", "atout"].includes(item.type)) {
      const confirmed = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Confirmation de suppression" },
        rejectClose: false,
        content: `<div class="lnl-dialog-box"><p style="margin: 0;">Êtes-vous sûr de vouloir supprimer <b>${foundry.utils.escapeHTML(item.name)}</b> ?</p></div>`,
        yes: { icon: "fas fa-trash", label: "Supprimer" },
        no: { icon: "fas fa-times", label: "Annuler", default: true }
      });
      if (confirmed) await item.delete();
    } else {
      await item.delete();
    }
  }

  async _onItemValueChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const itemId = this._getItemId(event);
    const item = itemId ? this.actor.items.get(itemId) : null;
    if (!item) return;

    let val = parseInt(input.value, 10);
    if (Number.isNaN(val)) val = 0;
    val = Math.min(Math.max(val, 0), 15);
    await item.update({ "system.valeur": val });
  }

  async _onRollSortilege(event) {
    event.preventDefault();
    const itemId = this._getItemId(event);
    if (itemId) await this.actor.rollSortilege(itemId);
  }
}
