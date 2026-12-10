import { normalizePeupleText } from "../config/peuples-config.mjs";
import {
  ENCHANTEMENTS_ARMES,
  ENCHANTEMENTS_ARMURES,
  getEnchantementArme,
  getEnchantementArmure
} from "../config/enchantements-config.mjs";

const stripHtml = (html) => String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

const SHOP_TABS = [
  { key: "armes", packId: "lore-and-legacy.armes", label: "Armes", kind: "item" },
  { key: "armures", packId: "lore-and-legacy.armures", label: "Armures & Acc.", kind: "item" },
  { key: "materiel", packId: "lore-and-legacy.materiel", label: "Matériel", kind: "item" },
  { key: "consommables", packId: "lore-and-legacy.consommables", label: "Consommables", kind: "item" },
  { key: "composants", packId: "lore-and-legacy.composants", label: "Composants", kind: "item" },
  { key: "vehicules", packId: "lore-and-legacy.vehicules", label: "Véhicules", kind: "actor" },
  { key: "arcanotech", packId: "lore-and-legacy.arcanotech", label: "Arcanotech", kind: "item", gmOptional: true },
  { key: "vendre", packId: null, label: "Vendre", kind: "sell" }
];

/**
 * Boutique autonome "Le Relais des Francs-Lanciers" pour Lore & Legacy.
 * Compatible Foundry VTT v12–v14.
 */
export class LoreAndLegacyShop extends Application {

  constructor(options = {}) {
    super(options);
    this._loaded = false;
    this._busy = false;
    this._catalog = {
      armes: [],
      armures: [],
      materiel: [],
      consommables: [],
      composants: [],
      vehicules: [],
      arcanotech: []
    };

    const initialActor = options.actor || this._findDefaultActor();
    this.state = {
      actorId: initialActor?.id || "",
      category: "armes",
      search: "",
      affordableOnly: false,
      enchantChoice: "",
      cart: []
    };
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "lore-and-legacy-shop",
      title: "Le Relais des Francs-Lanciers — Lore & Legacy",
      template: "systems/lore-and-legacy/templates/apps/shop.html",
      classes: ["lore-and-legacy", "shop-window"],
      width: 960,
      height: 700,
      resizable: true,
      scrollY: [".shop-catalog-scroll", ".shop-cart-scroll"]
    });
  }

  _findDefaultActor() {
    if (game.user.character && game.user.character.type === "personnage") {
      return game.user.character;
    }
    const owned = game.actors?.filter(a => a.type === "personnage" && a.isOwner) || [];
    return owned[0] || null;
  }

  _getSelectedActor() {
    if (this.state.actorId) {
      const a = game.actors?.get(this.state.actorId);
      if (a && a.type === "personnage" && (game.user.isGM || a.isOwner)) return a;
    }
    const fallback = this._findDefaultActor();
    if (fallback) this.state.actorId = fallback.id;
    return fallback;
  }

  _getPriceMultiplier() {
    let pct = 0;
    try {
      pct = Number(game.settings.get("lore-and-legacy", "boutiqueModificateurPrix") || 0);
    } catch (_e) {
      pct = 0;
    }
    return Math.max(0.1, 1 + (pct / 100));
  }

  _getPriceModifierPct() {
    try {
      return Number(game.settings.get("lore-and-legacy", "boutiqueModificateurPrix") || 0);
    } catch (_e) {
      return 0;
    }
  }

  _isArcanotechAllowed() {
    try {
      return Boolean(game.settings.get("lore-and-legacy", "boutiqueAutoriserArcanotech"));
    } catch (_e) {
      return false;
    }
  }

  _isShopOpenToPlayers() {
    try {
      return Boolean(game.settings.get("lore-and-legacy", "ouvrirBoutiqueJoueurs"));
    } catch (_e) {
      return false;
    }
  }

  _computeFinalPrice(basePrix, enchantKey = "", category = "") {
    let mult = this._getPriceMultiplier();
    if (enchantKey) {
      const cfg = category === "armures" ? getEnchantementArmure(enchantKey) : getEnchantementArme(enchantKey);
      if (cfg?.rarete) mult *= Number(cfg.rarete);
    }
    return Math.max(1, Math.ceil(Number(basePrix || 0) * mult));
  }

  async _loadCatalog() {
    if (this._loaded) return;

    const naturalExclusions = ["mains nues", "poings d'acier", "morsure", "langue prehensile"];

    for (const tab of SHOP_TABS) {
      if (!tab.packId) continue;
      const pack = game.packs.get(tab.packId);
      if (!pack) continue;

      const docs = await pack.getDocuments();
      if (tab.kind === "actor") {
        // Compendium Véhicules (Actor)
        this._catalog.vehicules = docs
          .map(doc => {
            const obj = doc.toObject();
            const prix = Number(obj.system?.valeur || 0);
            const metaParts = [
              `PV ${obj.system?.pv?.max || 0}`,
              `DUR ${obj.system?.durabilite || 0}`,
              `RAP ${obj.system?.rapidite || 0}`,
              `BAG ${obj.system?.bagage || 0}`
            ];
            if (obj.system?.emplacementsComposants > 0) {
              metaParts.push(`${obj.system.emplacementsComposants} comp.`);
            }
            return {
              id: doc.id,
              uuid: doc.uuid,
              category: "vehicules",
              kind: "actor",
              name: obj.name,
              norm: normalizePeupleText(obj.name),
              type: "vehicule",
              img: obj.img || "icons/svg/upgrade.svg",
              basePrix: prix,
              encombrement: 0,
              meta: metaParts.join(" • "),
              description: stripHtml(obj.system?.description),
              doc
            };
          })
          .filter(v => v.basePrix > 0)
          .sort((a, b) => a.basePrix - b.basePrix || a.name.localeCompare(b.name, "fr"));
      } else {
        // Compendiums d'Items
        this._catalog[tab.key] = docs
          .map(doc => {
            const obj = doc.toObject();
            const n = normalizePeupleText(obj.name);
            const prix = Number(obj.system?.prix || 0);
            let meta = "";
            if (obj.type === "arme") {
              meta = `${obj.system?.degats || "1d8"} • ${obj.system?.mains || "1M"}`;
              if (obj.system?.typeArme && obj.system.typeArme !== "melee") {
                meta += ` • Portée ${obj.system.portee || "—"}`;
              }
            } else if (obj.type === "armure") {
              const parts = [];
              if (obj.system?.bonusResPhys) parts.push(`Rés. Phys. +${obj.system.bonusResPhys}`);
              if (obj.system?.modRapidite) parts.push(`Rap. ${obj.system.modRapidite > 0 ? "+" : ""}${obj.system.modRapidite}`);
              if (obj.system?.effet) parts.push(obj.system.effet);
              meta = parts.join(" • ");
            } else if (obj.type === "composant") {
              meta = obj.system?.effet || `DD ${obj.system?.ddInstallation ?? 12} • DUR ${obj.system?.durabilite ?? 10}`;
            } else if (obj.type === "consommable") {
              meta = [obj.system?.effet, obj.system?.charges ? `${obj.system.charges} charge(s)` : ""].filter(Boolean).join(" • ");
            } else if (obj.type === "materiel") {
              meta = obj.system?.illimite ? "Illimité" : `${obj.system?.usagesMax || 1} usage(s)`;
            } else if (obj.type === "arcanotech") {
              meta = obj.system?.effet || obj.system?.degats || "Relique arcanotech";
            }

            return {
              id: doc.id,
              uuid: doc.uuid,
              category: tab.key,
              kind: "item",
              name: obj.name,
              norm: n,
              type: obj.type,
              armureType: obj.type === "armure" ? (obj.system?.type || "legere") : "",
              canEnchant: obj.type === "arme" || (obj.type === "armure" && obj.system?.type !== "accessoire"),
              img: obj.img || "icons/svg/item-bag.svg",
              basePrix: prix,
              encombrement: Number(obj.system?.encombrement || 0),
              meta: meta || stripHtml(obj.system?.description).slice(0, 80),
              description: stripHtml(obj.system?.description),
              doc
            };
          })
          .filter(it => it.basePrix > 0 && !naturalExclusions.some(ex => it.norm.includes(ex)))
          .sort((a, b) => a.name.localeCompare(b.name, "fr"));
      }
    }

    this._loaded = true;
  }

  /** @override */
  async getData() {
    await this._loadCatalog();

    const isGM = Boolean(game.user.isGM);
    const arcanotechAllowed = this._isArcanotechAllowed();
    const shopOpenToPlayers = this._isShopOpenToPlayers();
    const priceModPct = this._getPriceModifierPct();

    if (this.state.category === "arcanotech" && !arcanotechAllowed && !isGM) {
      this.state.category = "armes";
    }

    const selectableActors = (game.actors?.filter(a => a.type === "personnage" && (isGM || a.isOwner)) || [])
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    const actor = this._getSelectedActor();

    const actorTaels = Number(actor?.system?.taels || 0);
    const actorBagageVal = Number(actor?.system?.secondaires?.bagage?.value || 0);
    const actorBagageMax = Number(actor?.system?.secondaires?.bagage?.max || 9);

    // Recalcul du panier au tarif actuel
    let cartTotal = 0;
    let cartEnc = 0;
    const cartDisplay = this.state.cart.map((ci, idx) => {
      const unitPrice = this._computeFinalPrice(ci.basePrix, ci.enchantKey, ci.category);
      const lineTotal = unitPrice * ci.qty;
      cartTotal += lineTotal;
      cartEnc += Number(ci.encombrement || 0) * ci.qty;
      return {
        ...ci,
        index: idx,
        unitPrice,
        lineTotal
      };
    });

    const taelsAfter = actorTaels - cartTotal;
    const bagageAfter = actorBagageVal + cartEnc;
    const bagageSurcharge = bagageAfter > actorBagageMax;

    // Onglets visibles
    const tabs = SHOP_TABS
      .filter(t => !t.gmOptional || arcanotechAllowed || isGM)
      .map(t => ({
        ...t,
        active: t.key === this.state.category,
        gmOnlyBadge: Boolean(t.gmOptional && !arcanotechAllowed && isGM)
      }));

    // Options d'enchantement pour Armes / Armures
    const canEnchantCategory = this.state.category === "armes" || this.state.category === "armures";
    const enchantOptions = this.state.category === "armes"
      ? Object.values(ENCHANTEMENTS_ARMES)
      : (this.state.category === "armures" ? Object.values(ENCHANTEMENTS_ARMURES) : []);

    const activeEnchantKey = canEnchantCategory ? this.state.enchantChoice : "";
    const activeEnchantCfg = this.state.category === "armes"
      ? getEnchantementArme(activeEnchantKey)
      : (this.state.category === "armures" ? getEnchantementArmure(activeEnchantKey) : null);

    // Liste du catalogue (ou inventaire revendable si onglet "vendre")
    const query = normalizePeupleText(this.state.search);
    let catalogItems = [];
    let sellableItems = [];

    if (this.state.category === "vendre") {
      const naturalExclusions = ["mains nues", "poings d'acier", "morsure", "langue prehensile"];
      const sellableTypes = ["arme", "armure", "materiel", "consommable", "composant", "arcanotech"];
      sellableItems = (actor?.items || [])
        .filter(i => sellableTypes.includes(i.type))
        .map(i => {
          const n = normalizePeupleText(i.name);
          let basePrix = Number(i.system?.prix || 0);
          const enchKey = (i.type === "armure" && i.system?.type === "accessoire") ? "" : (i.system?.enchantement || "");
          const enchCfg = i.type === "arme" ? getEnchantementArme(enchKey) : (i.type === "armure" ? getEnchantementArmure(enchKey) : null);
          if (enchCfg?.rarete) basePrix *= Number(enchCfg.rarete);
          const sellPrice = Math.max(1, Math.floor(basePrix / 2));
          return {
            id: i.id,
            name: i.name,
            norm: n,
            img: i.img || "icons/svg/item-bag.svg",
            type: i.type,
            encombrement: Number(i.system?.encombrement || 0),
            equipe: Boolean(i.system?.equipe),
            enchantLabel: enchCfg ? `${enchCfg.icon} ${enchCfg.label}` : "",
            basePrix,
            sellPrice
          };
        })
        .filter(i => i.basePrix > 0 && !naturalExclusions.some(ex => i.norm.includes(ex)))
        .filter(i => !query || i.norm.includes(query))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    } else {
      catalogItems = (this._catalog[this.state.category] || [])
        .filter(it => !query || it.norm.includes(query) || normalizePeupleText(it.meta).includes(query))
        .map(it => {
          const appliedEnchantKey = it.canEnchant ? activeEnchantKey : "";
          const appliedEnchantCfg = it.canEnchant ? activeEnchantCfg : null;
          const prix = this._computeFinalPrice(it.basePrix, appliedEnchantKey, this.state.category);
          return {
            ...it,
            appliedEnchantCfg,
            prix,
            canBuy: Boolean(actor) && prix <= taelsAfter
          };
        })
        .filter(it => !this.state.affordableOnly || it.prix <= taelsAfter);
    }

    return {
      isGM,
      shopOpenToPlayers,
      arcanotechAllowed,
      priceModPct,
      priceModLabel: priceModPct === 0 ? "Standard (0 %)" : `${priceModPct > 0 ? "+" : ""}${priceModPct} %`,
      selectableActors: selectableActors.map(a => ({
        id: a.id,
        name: a.name,
        taels: Number(a.system?.taels || 0),
        selected: a.id === actor?.id
      })),
      actor,
      actorTaels,
      actorBagageVal,
      actorBagageMax,
      tabs,
      state: this.state,
      isSellTab: this.state.category === "vendre",
      canEnchantCategory,
      enchantOptions,
      activeEnchantCfg,
      catalogItems,
      sellableItems,
      cart: cartDisplay,
      cartTotal,
      cartEnc,
      taelsAfter,
      bagageAfter,
      bagageSurcharge,
      canCheckout: Boolean(actor) && cartDisplay.length > 0 && taelsAfter >= 0 && !this._busy
    };
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    // Choix de l'acteur acheteur
    html.find(".shop-actor-select").change(ev => {
      this.state.actorId = ev.currentTarget.value;
      this.state.cart = [];
      this.render(false);
    });

    // Contrôles rapides MJ en en-tête
    html.find(".shop-gm-toggle-open").change(async ev => {
      if (!game.user.isGM) return;
      await game.settings.set("lore-and-legacy", "ouvrirBoutiqueJoueurs", Boolean(ev.currentTarget.checked));
      this.render(false);
    });

    html.find(".shop-gm-toggle-arcano").change(async ev => {
      if (!game.user.isGM) return;
      await game.settings.set("lore-and-legacy", "boutiqueAutoriserArcanotech", Boolean(ev.currentTarget.checked));
      this.render(false);
    });

    html.find(".shop-gm-price-mod").change(async ev => {
      if (!game.user.isGM) return;
      const val = Number(ev.currentTarget.value || 0);
      await game.settings.set("lore-and-legacy", "boutiqueModificateurPrix", val);
      this.render(false);
    });

    // Onglets de rayons
    html.find(".shop-tab-btn").click(ev => {
      const cat = ev.currentTarget.dataset.category;
      if (cat && cat !== this.state.category) {
        this.state.category = cat;
        this.state.enchantChoice = "";
        this.render(false);
      }
    });

    // Recherche en direct sans perte de focus
    html.find(".shop-search-input").on("input", ev => {
      this.state.search = ev.currentTarget.value;
      const q = normalizePeupleText(this.state.search);
      html.find(".shop-item-row").each((_, el) => {
        const hay = normalizePeupleText(el.dataset.search || "");
        el.style.display = (!q || hay.includes(q)) ? "" : "none";
      });
    });

    html.find(".shop-affordable-check").change(ev => {
      this.state.affordableOnly = Boolean(ev.currentTarget.checked);
      this.render(false);
    });

    html.find(".shop-enchant-select").change(ev => {
      this.state.enchantChoice = ev.currentTarget.value || "";
      this.render(false);
    });

    // Ajout au panier
    html.find(".shop-add-cart").click(ev => {
      const uuid = ev.currentTarget.dataset.uuid;
      const cat = this.state.category;
      const item = (this._catalog[cat] || []).find(i => i.uuid === uuid);
      if (!item) return;

      const actor = this._getSelectedActor();
      if (!actor) return ui.notifications.warn("Sélectionnez un personnage acheteur.");

      const enchantKey = ((cat === "armes" || cat === "armures") && item.canEnchant) ? this.state.enchantChoice : "";
      const enchCfg = cat === "armes" ? getEnchantementArme(enchantKey) : (cat === "armures" ? getEnchantementArmure(enchantKey) : null);
      const unitPrice = this._computeFinalPrice(item.basePrix, enchantKey, cat);

      const cartCost = this.state.cart.reduce((s, c) => s + this._computeFinalPrice(c.basePrix, c.enchantKey, c.category) * c.qty, 0);
      const remaining = Number(actor.system?.taels || 0) - cartCost;
      if (unitPrice > remaining) {
        return ui.notifications.warn("Taels insuffisants pour cet achat.");
      }

      const cartKey = `${uuid}::${enchantKey}`;
      const existing = this.state.cart.find(c => c.cartKey === cartKey);
      if (existing) {
        existing.qty += 1;
      } else {
        this.state.cart.push({
          cartKey,
          uuid: item.uuid,
          category: cat,
          kind: item.kind,
          type: item.type,
          name: enchCfg ? `${item.name} (${enchCfg.label})` : item.name,
          baseName: item.name,
          enchantKey,
          enchantLabel: enchCfg ? `${enchCfg.icon} ${enchCfg.label}` : "",
          basePrix: item.basePrix,
          encombrement: item.encombrement,
          img: item.img,
          qty: 1,
          doc: item.doc
        });
      }
      this.render(false);
    });

    // Actions panier
    html.find(".shop-cart-inc").click(ev => {
      const idx = Number(ev.currentTarget.dataset.index);
      const entry = this.state.cart[idx];
      const actor = this._getSelectedActor();
      if (!entry || !actor) return;
      const unitPrice = this._computeFinalPrice(entry.basePrix, entry.enchantKey, entry.category);
      const cartCost = this.state.cart.reduce((s, c) => s + this._computeFinalPrice(c.basePrix, c.enchantKey, c.category) * c.qty, 0);
      if (unitPrice > Number(actor.system?.taels || 0) - cartCost) {
        return ui.notifications.warn("Taels insuffisants.");
      }
      entry.qty += 1;
      this.render(false);
    });

    html.find(".shop-cart-dec").click(ev => {
      const idx = Number(ev.currentTarget.dataset.index);
      const entry = this.state.cart[idx];
      if (!entry) return;
      if (entry.qty <= 1) this.state.cart.splice(idx, 1);
      else entry.qty -= 1;
      this.render(false);
    });

    html.find(".shop-cart-remove").click(ev => {
      const idx = Number(ev.currentTarget.dataset.index);
      if (Number.isInteger(idx)) {
        this.state.cart.splice(idx, 1);
        this.render(false);
      }
    });

    html.find(".shop-cart-clear").click(() => {
      this.state.cart = [];
      this.render(false);
    });

    html.find(".shop-checkout-btn").click(async ev => {
      ev.preventDefault();
      await this._checkout();
    });

    // Revente d'un objet de l'inventaire (50 %)
    html.find(".shop-sell-btn").click(async ev => {
      ev.preventDefault();
      const itemId = ev.currentTarget.dataset.itemId;
      const sellPrice = Number(ev.currentTarget.dataset.sellPrice || 0);
      await this._sellItem(itemId, sellPrice);
    });
  }

  async _checkout() {
    if (this._busy) return;
    const actor = this._getSelectedActor();
    if (!actor || !this.state.cart.length) return;

    const totalCost = this.state.cart.reduce((s, c) => s + this._computeFinalPrice(c.basePrix, c.enchantKey, c.category) * c.qty, 0);
    const currentTaels = Number(actor.system?.taels || 0);
    if (totalCost > currentTaels) {
      return ui.notifications.warn(`Taels insuffisants (${totalCost} requis, ${currentTaels} disponibles).`);
    }

    this._busy = true;
    try {
      const itemsToCreate = [];
      const vehiclesToCreate = [];
      const receiptLines = [];

      for (const entry of this.state.cart) {
        if (!entry.doc) continue;
        const unitPrice = this._computeFinalPrice(entry.basePrix, entry.enchantKey, entry.category);
        receiptLines.push(`<li><b>${foundry.utils.escapeHTML(entry.name)}</b> ×${entry.qty} — ${unitPrice * entry.qty} taels</li>`);

        if (entry.kind === "actor") {
          for (let q = 0; q < entry.qty; q++) {
            const vObj = entry.doc.toObject();
            delete vObj._id;
            vObj.name = `${entry.baseName} (${actor.name})`;
            vObj.ownership = { [game.user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER };
            vehiclesToCreate.push(vObj);
          }
        } else if (entry.type === "consommable" || entry.type === "materiel") {
          const obj = entry.doc.toObject();
          delete obj._id;
          if (entry.type === "consommable") {
            const baseCharges = Number(obj.system?.charges || 1);
            foundry.utils.setProperty(obj, "system.charges", baseCharges * entry.qty);
          } else if (!obj.system?.illimite) {
            const baseUsages = Number(obj.system?.usagesMax || 1);
            foundry.utils.setProperty(obj, "system.usagesMax", baseUsages * entry.qty);
          }
          itemsToCreate.push(obj);
        } else {
          for (let q = 0; q < entry.qty; q++) {
            const obj = entry.doc.toObject();
            delete obj._id;
            foundry.utils.setProperty(obj, "system.equipe", entry.type === "composant" && Boolean(actor.isLogidroide));
            if (entry.enchantKey) {
              foundry.utils.setProperty(obj, "system.enchantement", entry.enchantKey);
            }
            itemsToCreate.push(obj);
          }
        }
      }

      await actor.update({ "system.taels": currentTaels - totalCost });

      if (itemsToCreate.length) {
        await actor.createEmbeddedDocuments("Item", itemsToCreate);
      }
      if (vehiclesToCreate.length) {
        await Actor.createDocuments(vehiclesToCreate);
      }

      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: `
          <div style="border: 1px solid #c19a5b; border-radius: 4px; padding: 8px; background: #faf6ee;">
            <div style="font-weight: bold; color: #0e3a47; border-bottom: 1px solid #c19a5b; padding-bottom: 3px; margin-bottom: 5px;">
              <i class="fas fa-store"></i> Achat — Le Relais des Francs-Lanciers
            </div>
            <ul style="margin: 0 0 6px 16px; padding: 0; font-size: 12px;">${receiptLines.join("")}</ul>
            <div style="font-size: 12px; color: #0e3a47;">
              <b>Total débité :</b> ${totalCost} taels &nbsp;|&nbsp; <b>Solde restant :</b> ${currentTaels - totalCost} taels
            </div>
          </div>
        `
      });

      this.state.cart = [];
      ui.notifications.info(`Achat validé pour ${actor.name} (-${totalCost} taels).`);
      this.render(false);
    } catch (err) {
      console.error("Lore & Legacy | Erreur achat Boutique :", err);
      ui.notifications.error(`Erreur lors de l'achat : ${err.message}`);
    } finally {
      this._busy = false;
    }
  }

  async _sellItem(itemId, sellPrice) {
    const actor = this._getSelectedActor();
    if (!actor) return;
    const item = actor.items.get(itemId);
    if (!item) return;

    const confirmed = await Dialog.confirm({
      title: "Confirmer la revente",
      content: `<p>Vendre <b>${foundry.utils.escapeHTML(item.name)}</b> pour <b>${sellPrice} taels</b> (50 % de sa valeur) ?</p>`
    });
    if (!confirmed) return;

    const newTaels = Number(actor.system?.taels || 0) + sellPrice;
    await item.delete();
    await actor.update({ "system.taels": newTaels });

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `
        <div style="border: 1px solid #c19a5b; border-radius: 4px; padding: 7px 9px; background: #faf6ee; font-size: 12px;">
          <b style="color: #0e3a47;"><i class="fas fa-coins"></i> Revente — Le Relais des Francs-Lanciers :</b>
          <b>${foundry.utils.escapeHTML(item.name)}</b> vendu pour <b>+${sellPrice} taels</b> (solde : ${newTaels} taels).
        </div>
      `
    });

    ui.notifications.info(`${item.name} vendu pour +${sellPrice} taels.`);
    this.render(false);
  }
}
