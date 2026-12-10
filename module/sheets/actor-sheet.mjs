import {
  normalizePeupleText,
  PEUPLES_OPTIONNELS,
  detectPeupleOptionnelKey,
  isPeupleOptionnelUnlocked,
  LOGIDROIDE_ARMATURES,
  LOGIDROIDE_FONCTIONS,
  LOGIDROIDE_FORBIDDEN_TRAITS,
  LOGIDROIDE_FORBIDDEN_CAPACITES
} from "../config/peuples-config.mjs";
import { getEnchantementArme, getEnchantementArmure } from "../config/enchantements-config.mjs";

export class LoreAndLegacyActorSheet extends ActorSheet {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor"],
      template: "systems/lore-and-legacy/templates/actor/actor-personnage-sheet.html",
      width: 760,
      height: 1024,
      // LA CORRECTION EST ICI : ".window-content" englobe toute la fenêtre
      dragDrop: [{ dragSelector: ".item", dropSelector: ".window-content" }],
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "actions" }]
    });
  }

  /**
   * Intercepte SPÉCIFIQUEMENT le glisser-déposer des Objets (Items)
   * @override
   */
  async _onDropItem(event, data) {
    if (!this.actor.isOwner) return false;

    const item = await Item.implementation.fromDropData(data);
    if (!item) return false;

    const dropZone = event.target.closest?.("[data-drop-type]");
    if (dropZone) {
      const allowedType = dropZone.dataset.dropType;
      const isTraitAutorise = (allowedType === "traitSpecial" && item.type === "trait");
      if (item.type !== allowedType && !isTraitAutorise) {
        ui.notifications.warn(`Cette zone accepte uniquement : ${allowedType === "traitSpecial" ? "Trait Spécial ou Trait classique" : "Capacité"}.`);
        return false;
      }
    }

    const itemData = item.toObject();
    // LE NOUVEAU LOG QUI DIT TOUT :
    console.log(`Lore & Legacy | Objet déposé -> Nom : "${itemData.name}" | TYPE : [${itemData.type}]`);

    if (this.actor.uuid === item.parent?.uuid) {
      return this._onSortItem(event, itemData);
    }

    return this._onDropItemCreate(itemData);
  }

  /** @override */
  async getData() {
    const context = await super.getData();
    // On pointe vers les données vivantes (et non context.data.system)
    context.system = this.actor.system;
    context.defenseTotaleActive = this.actor.getFlag("lore-and-legacy", "defenseTotale") ?? false;
    context.isGM = game.user.isGM;
    context.isLogidroide = Boolean(this.actor.isLogidroide);
    context.lockLogidroideArmature = !game.user.isGM;
    context.lockLogidroideFonction = !game.user.isGM;

    if (context.isLogidroide) {
      const logi = this.actor.system.logidroide || {};
      const currentArmature = logi.armature || "";
      const currentFonction = logi.fonction || "";
      const memArr = Array.isArray(logi.memoire) ? logi.memoire : [];
      const memMax = Number(logi.memoireMax || 9);

      context.logidroideArmatures = Object.values(LOGIDROIDE_ARMATURES).map(arm => {
        const a = arm.attributs;
        return {
          key: arm.key,
          label: arm.label,
          subtitle: arm.subtitle,
          checked: currentArmature === arm.key,
          statsSummary: `CAR ${a.caractere} • DIS ${a.discernement} • MAÎ ${a.maitrise} • PRE ${a.prestance} • ROB ${a.robustesse} • VIG ${a.vigueur} • FOR ${a.fortune}`
        };
      });

      context.logidroideFonctions = Object.values(LOGIDROIDE_FONCTIONS).map(fn => ({
        key: fn.key,
        label: fn.label,
        checked: currentFonction === fn.key,
        capacitesSummary: fn.capacites.map(c => `${c.name} ${c.valeur}`).join(", ")
      }));

      context.logidroideMemoireRow1 = Array.from({ length: 9 }, (_, i) => ({
        index: i,
        label: i + 1,
        checked: Boolean(memArr[i]),
        unlocked: true
      }));

      context.logidroideMemoireRow2 = Array.from({ length: 9 }, (_, i) => {
        const idx = i + 9;
        return {
          index: idx,
          label: idx + 1,
          checked: Boolean(memArr[idx]),
          unlocked: idx < memMax
        };
      });
    } else {
      context.logidroideArmatures = [];
      context.logidroideFonctions = [];
      context.logidroideMemoireRow1 = [];
      context.logidroideMemoireRow2 = [];
    }

    this._prepareItems(context);
    return context;
  }

  _prepareItems(context) {
    const capacities = [];
    const traits = [];
    const atouts = [];
    const traitsSpeciaux = [];
    const armes = [];
    const armures = [];
    const consommables = [];
    const materiels = [];
    const divers = [];
    const logidroideComposants = [];
    const sortileges = [];
    const invocations = [];
    const attributs = this.actor.system.attributs;

    const stripHtml = (html) => String(html || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    const attrLabels = {
      caractere: "Caractère",
      discernement: "Discernement",
      maitrise: "Maîtrise",
      prestance: "Prestance",
      robustesse: "Robustesse",
      vigueur: "Vigueur",
      fortune: "Fortune"
    };

    for (let item of this.actor.items) {
      let itemData = item.toObject(false);

      if (item.type === "capacite") {
        const attrLie = item.system.attributLie;
        const parentFortune = (attrLie && attributs[attrLie]) ? (attributs[attrLie].fortune || attributs[attrLie].traitFortune) : false;
        const parentAdversite = (attrLie && attributs[attrLie]) ? (attributs[attrLie].adversite || attributs[attrLie].traitAdversite) : false;

        const capaEffects = typeof this.actor.getCapaciteEffects === "function"
          ? this.actor.getCapaciteEffects(item.name, { isPassive: !!item.system.passif })
          : {
              fortune: false, adversite: false,
              fortuneSources: [], adversiteSources: [],
              equipFortuneSources: [], traitFortuneSources: [],
              equipAdversiteSources: [], traitAdversiteSources: [],
              bonus: 0, bonusSources: [], equipBonusSources: [], traitBonusSources: []
            };

        itemData.displayFortune = item.system.fortune || parentFortune || capaEffects.fortune;
        itemData.displayAdversite = item.system.adversite || parentAdversite || capaEffects.adversite;
        itemData.lockFortune = parentFortune || capaEffects.fortune;
        itemData.lockAdversite = parentAdversite || capaEffects.adversite;

        const fortuneHints = [];
        if (parentFortune) fortuneHints.push("Attribut lié");
        if (capaEffects.traitFortuneSources?.length) fortuneHints.push(`Trait : ${capaEffects.traitFortuneSources.join(", ")}`);
        if (capaEffects.atoutFortuneSources?.length) fortuneHints.push(`Atout : ${capaEffects.atoutFortuneSources.join(", ")}`);
        if (capaEffects.equipFortuneSources?.length) fortuneHints.push(`Équipement : ${capaEffects.equipFortuneSources.join(", ")}`);
        itemData.fortuneTitle = fortuneHints.length
          ? `Dé de Fortune (+1D10) — ${fortuneHints.join(" | ")}`
          : "Dé de Fortune (+1D10)";

        const adversiteHints = [];
        if (parentAdversite) adversiteHints.push("Attribut lié");
        if (capaEffects.traitAdversiteSources?.length) adversiteHints.push(`Trait : ${capaEffects.traitAdversiteSources.join(", ")}`);
        if (capaEffects.equipAdversiteSources?.length) adversiteHints.push(`Équipement : ${capaEffects.equipAdversiteSources.join(", ")}`);
        itemData.adversiteTitle = adversiteHints.length
          ? `Dé d'Adversité (-1D10) — ${adversiteHints.join(" | ")}`
          : "Dé d'Adversité (-1D10)";

        itemData.equipBonusTotal = capaEffects.bonus || 0;
        itemData.equipBonusLabel = capaEffects.bonus > 0 ? `+${capaEffects.bonus}` : `${capaEffects.bonus}`;
        const bonusHints = [];
        if (capaEffects.traitBonusSources?.length) bonusHints.push(`Trait : ${capaEffects.traitBonusSources.join(", ")}`);
        if (capaEffects.equipBonusSources?.length) bonusHints.push(`Équipement : ${capaEffects.equipBonusSources.join(", ")}`);
        itemData.equipBonusTitle = bonusHints.length ? bonusHints.join(" | ") : "";

        capacities.push(itemData);
      }

      if (item.type === "invocation") {
        invocations.push(itemData);
      }
      
      // --- LES TRAITS ---
      if (item.type === "trait") {
        itemData.plainDescription = stripHtml(item.system.description);
        if (this.actor.type === "pnj") {
          // Si c'est un PNJ, on l'envoie dans le tableau des Traits Spéciaux pour l'affichage visuel
          traitsSpeciaux.push(itemData); 
        } else {
          // Si c'est un PJ, comportement classique
          traits.push(itemData);
        }
      }
      if (item.type === "traitSpecial") traitsSpeciaux.push(itemData);

      // --- LES ATOUTS ---
      if (item.type === "atout") {
        const attrLabel = attrLabels[item.system.attribut] || item.system.attribut || "";
        const plainDesc = stripHtml(item.system.description);
        itemData.tooltip = [attrLabel ? `[${attrLabel}]` : "", plainDesc].filter(Boolean).join(" ");
        atouts.push(itemData);
      }

      // --- LES ARMES CLASSIQUES ---
      if (item.type === "arme") {
        itemData.typeArmeLabel = item.system.typeArme === "distance" ? "Distance" : item.system.typeArme === "jet" ? "Jet" : "Mêlée";
        
        // Calcul du libellé de portée pour le tableau
        if (item.system.typeArme === "distance" || item.system.typeArme === "jet") {
          itemData.porteeAffichee = item.system.portee || "0";
        } else {
          itemData.porteeAffichee = "Mêlée";
        }

        const ench = getEnchantementArme(item.system.enchantement);
        if (ench) {
          itemData.enchantementLabel = ench.label;
          itemData.enchantementIcon = ench.icon;
          itemData.enchantementTitle = `${ench.label} (Rareté ${ench.rarete}) : ${ench.short}`;
          itemData.isAdamantin = ench.key === "adamantin";
        }

        armes.push(itemData);
      }

      // --- L'ARCANOTECH ---
      if (item.type === "arcanotech") {
        if (["armeMelee", "armeTir", "armeJet"].includes(item.system.sousType)) {
          itemData.name = itemData.name + " (Arcanotech)";
          itemData.typeArmeLabel = item.system.sousType === "armeTir" ? "Distance" : item.system.sousType === "armeJet" ? "Jet" : "Mêlée";
          itemData.porteeAffichee = (item.system.sousType === "armeTir" || item.system.sousType === "armeJet")
            ? (item.system.portee || "0")
            : "Mêlée";
          armes.push(itemData);
        } else {
          itemData.effetTooltip = stripHtml(item.system.effet || item.system.description);
          divers.push(itemData);
        }
      }

      // --- LES ARMURES ---
      if (item.type === "armure") {
        const categories = { legere: "Armures", lourde: "Armures", bouclier: "Bouclier", accessoire: "Accessoire" };
        itemData.categorieArmure = categories[item.system.type] || categories.legere;

        const enchArm = item.system.type === "accessoire" ? null : getEnchantementArmure(item.system.enchantement);
        if (enchArm) {
          itemData.enchantementLabel = enchArm.label;
          itemData.enchantementIcon = enchArm.icon;
          itemData.enchantementTitle = `${enchArm.label} (Rareté ${enchArm.rarete}) : ${enchArm.short}`;
        }

        armures.push(itemData);
      }

      // --- CONSOMMABLES & MATÉRIELS ---
      if (item.type === "consommable") {
        itemData.usagesActuels = item.getFlag("lore-and-legacy", "usagesActuels") ?? item.system.charges ?? 1;
        itemData.usagesMax = item.system.charges || 1;
        if (itemData.usagesActuels > 0) consommables.push(itemData);
      }

      if (item.type === "materiel") {
        itemData.usagesActuels = item.getFlag("lore-and-legacy", "usagesActuels") ?? item.system.usagesMax ?? 1;
        itemData.usagesMax = item.system.usagesMax || 1;
        if (itemData.usagesActuels > 0) materiels.push(itemData);
      }

      if (item.type === "composant") {
        itemData.effetTooltip = stripHtml(item.system.effet || item.system.description);
        if (this.actor.isLogidroide) {
          logidroideComposants.push(itemData);
        } else {
          divers.push(itemData);
        }
      }

      if (item.type === "sortilege") {
        sortileges.push(itemData);
      }
    }
    
    // Tris et assignations au contexte
    context.capacites = capacities.sort((a, b) => a.name.localeCompare(b.name));
    context.traits = traits.sort((a, b) => a.name.localeCompare(b.name));
    context.atouts = atouts.sort((a, b) => a.name.localeCompare(b.name));
    context.traitsSpeciaux = traitsSpeciaux.sort((a, b) => a.name.localeCompare(b.name));
    
    context.armures = armures.sort((a, b) => {
      const categoryOrder = ["Armures", "Bouclier", "Accessoire"];
      return categoryOrder.indexOf(a.categorieArmure) - categoryOrder.indexOf(b.categorieArmure) || a.name.localeCompare(b.name);
    });
    
    context.armures.forEach((arm, index, liste) => {
      arm.afficherCategorie = index === 0 || arm.categorieArmure !== liste[index - 1].categorieArmure;
    });

    // --- TRI ET CATÉGORISATION DES ARMES (ordre d'équipement pour les armes équipées, puis alphabétique) ---
    const getEquipOrder = (w) => {
      const ord = w.flags?.["lore-and-legacy"]?.equipOrder;
      return (typeof ord === "number" && Number.isFinite(ord)) ? ord : 0;
    };
    armes.sort((a, b) => {
      if (a.system.equipe !== b.system.equipe) return b.system.equipe ? 1 : -1;
      if (a.system.equipe && b.system.equipe) {
        const diff = getEquipOrder(a) - getEquipOrder(b);
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name);
    });

    const hasAmbidextre = this.actor.items.some(i =>
      i.type === "trait" && normalizePeupleText(i.name).includes("ambidextre")
    );

    let eqCount = 0;
    armes.forEach((arme, index, liste) => {
      if (arme.system.equipe) {
        eqCount++;
        arme.categorieArme = eqCount === 1 ? "Arme Principale" : "Arme Secondaire";
        arme.canSwapHands = eqCount === 2;
        arme.ambidextreFreeOffhand = Boolean(hasAmbidextre && eqCount >= 2 && arme.system.mains !== "2M");
        arme.ambidextreTwoHandedNote = Boolean(hasAmbidextre && eqCount >= 2 && arme.system.mains === "2M");
      } else {
        arme.categorieArme = "Armes rangées (Non équipées)";
        arme.canSwapHands = false;
        arme.ambidextreFreeOffhand = false;
        arme.ambidextreTwoHandedNote = false;
      }
      // Indique au HTML s'il faut afficher la bannière de catégorie
      arme.afficherCategorie = index === 0 || arme.categorieArme !== liste[index - 1].categorieArme;
    });
    
    context.armes = armes;
    // ----------------------------------------------------------------------
    
    context.consommables = consommables.sort((a, b) => a.name.localeCompare(b.name));
    context.materiels = materiels.sort((a, b) => a.name.localeCompare(b.name));
    context.divers = divers.sort((a, b) => a.name.localeCompare(b.name));
    context.logidroideComposants = logidroideComposants.sort((a, b) => a.name.localeCompare(b.name));
    context.sortileges = sortileges.sort((a, b) => a.name.localeCompare(b.name));
    context.invocations = invocations.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Intercepte uniquement la CRÉATION finale des objets déposés.
   * Le "Drop" en lui-même est géré par Foundry en amont.
   * @override
   */

  async _onDropItemCreate(itemData) {
    let itemsToCreate = Array.isArray(itemData) ? foundry.utils.deepClone(itemData) : [foundry.utils.deepClone(itemData)];
    let extraItems = []; // Stockera les armes naturelles et traits générés à la volée

    if (itemsToCreate.some(data => data.type === "traitSpecial") && this.actor.type !== "pnj") {
      ui.notifications.warn("Les Traits Spéciaux sont réservés aux PNJ.");
      itemsToCreate = itemsToCreate.filter(data => data.type !== "traitSpecial");
      if (!itemsToCreate.length) return;
    }

    // Blocage de l'ancienne Capacité "Ambidextrie" (remplacée par le Trait "Ambidextre" — Compagnon p. 41)
    if (this.actor.type === "personnage") {
      const withoutLegacyAmbi = [];
      for (const data of itemsToCreate) {
        if (data.type === "capacite" && normalizePeupleText(data.name).includes("ambidextrie")) {
          ui.notifications.warn("La Capacité « Ambidextrie » a été remplacée par le Trait « Ambidextre » (Compagnon du Franc-Lancier p. 41).");
          continue;
        }
        withoutLegacyAmbi.push(data);
      }
      itemsToCreate = withoutLegacyAmbi;
      if (!itemsToCreate.length) return;
    }

    // Vérification des Capacités interdites aux Logidroïdes (Compagnon p. 29)
    if (this.actor.type === "personnage" && this.actor.isLogidroide) {
      const allowedCapas = [];
      for (const data of itemsToCreate) {
        if (data.type === "capacite") {
          const cNorm = normalizePeupleText(data.name);
          const forbidden = LOGIDROIDE_FORBIDDEN_CAPACITES.some(k => cNorm === k || cNorm.includes(k));
          if (forbidden) {
            ui.notifications.warn(`Impossible d'ajouter "${data.name}" : cette Capacité est interdite aux Logidroïdes (Compagnon p. 29).`);
            continue;
          }
        }
        allowedCapas.push(data);
      }
      itemsToCreate = allowedCapas;
      if (!itemsToCreate.length) return;
    }

    // Vérification des règles d'acquisition des Atouts (doublons + restrictions de peuple + paliers et plafond par attribut)
    const normalizeAtoutKey = (name) => {
      const n = String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
      if (n.startsWith("expertise")) return "expertise";
      if (n.startsWith("volition")) return "volition";
      return n;
    };
    const existingAtoutNames = new Set(
      this.actor.items
        .filter(i => i.type === "atout")
        .map(i => normalizeAtoutKey(i.name))
    );
    const currentPeupleNorm = String(this.actor.items.find(i => i.type === "peuple")?.name || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
    const pendingAtoutsPerAttr = {};
    const atoutsSlots = this.actor.system.atoutsSlots;
    const filteredAtouts = [];

    for (const data of itemsToCreate) {
      if (data.type === "atout") {
        const key = normalizeAtoutKey(data.name);
        if (existingAtoutNames.has(key)) {
          ui.notifications.warn(`L'Atout "${data.name}" est déjà présent sur cette fiche.`);
          continue;
        }

        if (this.actor.type === "personnage" && key.includes("bon nageur") && currentPeupleNorm.includes("logidroide")) {
          ui.notifications.warn(`Impossible d'ajouter "${data.name}" : cet Atout ne peut pas être appris par un Logidroïde.`);
          continue;
        }

        if (this.actor.type === "personnage" && atoutsSlots) {
          const attrKey = data.system?.attribut || "caractere";
          const slotInfo = atoutsSlots.parAttribut?.[attrKey];
          if (slotInfo) {
            const pending = pendingAtoutsPerAttr[attrKey] || 0;
            const totalAfter = slotInfo.actuels + pending;
            if (totalAfter >= slotInfo.max) {
              const paliersTxt = (atoutsSlots.paliers || [5, 9, 13]).join(", ");
              if (slotInfo.paliers === 0) {
                ui.notifications.warn(
                  `Impossible d'ajouter "${data.name}" : aucune Capacité liée à ${slotInfo.label} n'a atteint de palier (${paliersTxt}).`
                );
              } else if (slotInfo.score < slotInfo.paliers && totalAfter >= slotInfo.score) {
                ui.notifications.warn(
                  `Impossible d'ajouter "${data.name}" : limite d'Atouts en ${slotInfo.label} atteinte (${totalAfter}/${slotInfo.max}, plafonnée par votre score de ${slotInfo.label} = ${slotInfo.score}).`
                );
              } else {
                ui.notifications.warn(
                  `Impossible d'ajouter "${data.name}" : tous les emplacements d'Atout débloqués en ${slotInfo.label} sont déjà utilisés (${totalAfter}/${slotInfo.max}).`
                );
              }
              continue;
            }
            pendingAtoutsPerAttr[attrKey] = pending + 1;
          }
        }

        existingAtoutNames.add(key);
      }
      filteredAtouts.push(data);
    }
    itemsToCreate = filteredAtouts;
    if (!itemsToCreate.length) return;

    // Vérification des Traits mutuellement exclusifs (Compagnon du Franc-Lancier p. 69 & 82)
    const normalizeTrait = (s) => String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’']/g, "'")
      .trim();

    const EXCLUSIVE_TRAIT_PAIRS = [
      ["ancien", "precoce"],
      ["ecole de la vie", "precoce"],
      ["precoce", "senior"],
      ["brutal", "finesse"],
      ["enfant sauvage", "gamin des rues"],
      ["expert de la sieste", "gros dormeur"],
      ["identite secrete", "sombre secret"],
      ["mage lunaire", "mage solaire"],
      ["pharmacoresistance", "pharmacosensibilite"]
    ];

    const existingTraits = this.actor.items
      .filter(i => i.type === "trait")
      .map(i => ({ name: i.name, norm: normalizeTrait(i.name) }));

    // Vérification des restrictions de Peuple sur les Traits (Compagnon du Franc-Lancier)
    const peupleItem = this.actor.items.find(i => i.type === "peuple");
    const peupleDisplay = peupleItem?.name || "Aucun";
    const peupleNorm = normalizeTrait(peupleItem?.name || "");
    const hasPeuple = Boolean(peupleNorm && peupleNorm !== "aucun");

    const matchPeupleKey = (key) => hasPeuple && peupleNorm.includes(key);

    const TRAIT_PEUPLE_RULES = [
      // Réservés à certains peuples
      {
        test: (n) => n.includes("blinde"),
        only: ["desincarne", "logidroide"],
        reason: "ce Trait est réservé aux Désincarnés et aux Logidroïdes"
      },
      {
        test: (n) => n.includes("artificiel"),
        only: ["logidroide"],
        reason: "ce Trait est réservé aux Logidroïdes (attribué automatiquement à la création)"
      },
      {
        test: (n) => n.includes("bogue"),
        only: ["logidroide"],
        reason: "ce Trait est réservé aux Logidroïdes"
      },
      {
        test: (n) => n.includes("logiciel experimental"),
        only: ["logidroide"],
        reason: "ce Trait est réservé aux Logidroïdes"
      },
      {
        test: (n) => n.includes("mode sans echec"),
        only: ["logidroide"],
        reason: "ce Trait est réservé aux Logidroïdes"
      },
      {
        test: (n) => n.includes("sauvegarde automatique"),
        only: ["logidroide"],
        reason: "ce Trait est réservé aux Logidroïdes"
      },
      {
        test: (n) => /(?:^|\s)incarne(?:\s|$)/.test(n),
        only: ["desincarne"],
        reason: "ce Trait est réservé aux Désincarnés (acquis après leur Incarnation)"
      },
      {
        test: (n) => n.includes("langue prehensile"),
        only: ["kerane"],
        reason: "ce Trait est réservé aux Kéranes"
      },
      {
        test: (n) => n.includes("keraleo"),
        only: ["kerane", "desincarne"],
        reason: "ce Trait linguistique est réservé aux Kéranes et aux Désincarnés"
      },
      {
        test: (n) => n.includes("uyastar"),
        only: ["astarite", "desincarne"],
        reason: "ce Trait linguistique est réservé aux Astarites et aux Désincarnés à la création"
      },
      // Interdits à certains peuples
      {
        test: (n) => n.includes("implant bionique"),
        forbidden: ["desincarne", "logidroide"],
        reason: "ce Trait ne peut pas être acquis par un Désincarné ou un Logidroïde"
      },
      {
        test: (n) => n.includes("precoce"),
        forbidden: ["desincarne", "logidroide"],
        reason: "ce Trait ne peut pas être acquis par un Désincarné ou un Logidroïde"
      },
      {
        test: (n) => /(?:^|\s)senior(?:\s|$)/.test(n),
        forbidden: ["desincarne", "logidroide"],
        reason: "ce Trait ne peut pas être acquis par un Désincarné ou un Logidroïde"
      },
      {
        test: (n) => n.includes("ecole de la vie"),
        forbidden: ["logidroide"],
        reason: "ce Trait ne peut pas être acquis par un Logidroïde"
      }
    ];

    const filteredTraits = [];
    for (const data of itemsToCreate) {
      if (data.type === "trait") {
        const newNorm = normalizeTrait(data.name);

        // 1. Contrôle des restrictions de Peuple (uniquement pour les PJ)
        if (this.actor.type === "personnage") {
          let blockedReason = null;

          // Cas spécial : Électronique (Logidroïdes OU >= 2 Implants bioniques)
          if (newNorm.includes("electronique")) {
            const nbImplants = existingTraits.filter(t => t.norm.includes("implant bionique")).length;
            if (!matchPeupleKey("logidroide") && nbImplants < 2) {
              blockedReason = `ce Trait est réservé aux Logidroïdes ou aux personnages possédant au moins 2 Implants bioniques (actuellement : ${nbImplants})`;
            }
          }

          // Liste complète des 29 Traits interdits aux Logidroïdes (Compagnon p. 29)
          if (!blockedReason && matchPeupleKey("logidroide")) {
            const isForbiddenLogi = LOGIDROIDE_FORBIDDEN_TRAITS.some(k => newNorm === k || newNorm.includes(k));
            if (isForbiddenLogi) {
              blockedReason = `ce Trait est interdit aux Logidroïdes (peuple actuel : ${peupleDisplay})`;
            }
          }

          if (!blockedReason) {
            for (const rule of TRAIT_PEUPLE_RULES) {
              if (!rule.test(newNorm)) continue;
              if (rule.only && !rule.only.some(matchPeupleKey)) {
                const suffix = hasPeuple ? `peuple actuel : ${peupleDisplay}` : "aucun Peuple défini sur la fiche";
                blockedReason = `${rule.reason} (${suffix})`;
                break;
              }
              if (rule.forbidden && rule.forbidden.some(matchPeupleKey)) {
                blockedReason = `${rule.reason} (peuple actuel : ${peupleDisplay})`;
                break;
              }
            }
          }

          if (blockedReason) {
            ui.notifications.warn(`Impossible d'ajouter "${data.name}" : ${blockedReason}.`);
            continue;
          }
        }

        // 2. Contrôle des paires mutuellement exclusives
        let conflictName = null;

        for (const [a, b] of EXCLUSIVE_TRAIT_PAIRS) {
          const isA = newNorm === a || newNorm.includes(a);
          const isB = newNorm === b || newNorm.includes(b);
          if (isA) {
            const match = existingTraits.find(t => t.norm === b || t.norm.includes(b));
            if (match) { conflictName = match.name; break; }
          } else if (isB) {
            const match = existingTraits.find(t => t.norm === a || t.norm.includes(a));
            if (match) { conflictName = match.name; break; }
          }
        }

        if (conflictName) {
          ui.notifications.warn(`Impossible d'ajouter "${data.name}" : ce Trait est incompatible avec "${conflictName}".`);
          continue;
        }
        existingTraits.push({ name: data.name, norm: newNorm });
      }
      filteredTraits.push(data);
    }
    itemsToCreate = filteredTraits;
    if (!itemsToCreate.length) return;

    // Configuration interactive par popup des Traits nécessitant un choix (Handicap, Bogué, Phobie, etc.)
    const configuredItems = [];
    for (const data of itemsToCreate) {
      if (data.type === "trait" && this.actor.type === "personnage") {
        const tNorm = normalizeTrait(data.name);

        if (
          tNorm.includes("handicap") &&
          !/(caractere|discernement|maitrise|prestance|robustesse|vigueur)/.test(tNorm) &&
          !data.flags?.["lore-and-legacy"]?.handicapAttribut
        ) {
          const choice = await this._promptHandicapAttribut();
          if (!choice) continue;
          data.name = `Handicap (${choice.label})`;
          data.flags = foundry.utils.mergeObject(data.flags || {}, {
            "lore-and-legacy": { handicapAttribut: choice.key }
          });
        } else if (
          tNorm.includes("bogue") &&
          !data.flags?.["lore-and-legacy"]?.bogueFortune &&
          !/▲.*▼/.test(data.name || "")
        ) {
          const choice = await this._promptBogueCapacites();
          if (!choice) continue;
          data.name = `Bogué (${choice.fortune} ▲ / ${choice.adversite} ▼)`;
          data.flags = foundry.utils.mergeObject(data.flags || {}, {
            "lore-and-legacy": {
              bogueFortune: choice.fortune,
              bogueAdversite: choice.adversite
            }
          });
        } else if (tNorm === "addiction" || tNorm === "addiction (substance)") {
          const precision = await this._promptTraitPrecision({
            title: "Trait : Addiction",
            label: "Substance concernée :",
            placeholder: "Ex : Carline, alcool, épice..."
          });
          if (precision === null) continue;
          if (precision) data.name = `Addiction (${precision})`;
        } else if (tNorm === "obsession" || tNorm === "obsession (objet)") {
          const precision = await this._promptTraitPrecision({
            title: "Trait : Obsession",
            label: "Objet de l'obsession :",
            placeholder: "Ex : Reliques arcanotech, richesse..."
          });
          if (precision === null) continue;
          if (precision) data.name = `Obsession (${precision})`;
        } else if (tNorm === "phobie" || tNorm === "phobie (objet)") {
          const precision = await this._promptTraitPrecision({
            title: "Trait : Phobie",
            label: "Objet de la phobie :",
            placeholder: "Ex : Ixodards, machines, Altération..."
          });
          if (precision === null) continue;
          if (precision) data.name = `Phobie (${precision})`;
        } else if (tNorm === "adoption interespeces") {
          const precision = await this._promptTraitPrecision({
            title: "Trait : Adoption Interespèces",
            label: "Peuple d'adoption :",
            placeholder: "Ex : Ælfyns, Agamides, Dakti...",
            suggestions: ["Ælfyns", "Agamides", "Astarites", "Dakti", "Désincarnés", "Ekkaïms", "Humains", "Kéranes", "Orcs"]
          });
          if (precision === null) continue;
          if (precision) data.name = `Adoption Interespèces (${precision})`;
        }
      } else if (data.type === "atout" && this.actor.type === "personnage") {
        const aNorm = normalizeTrait(data.name);

        if (
          aNorm === "expertise" &&
          !data.flags?.["lore-and-legacy"]?.expertiseCapacite
        ) {
          const chosenCapa = await this._promptExpertiseCapacite();
          if (!chosenCapa) continue;
          data.name = `Expertise (${chosenCapa})`;
          data.flags = foundry.utils.mergeObject(data.flags || {}, {
            "lore-and-legacy": { expertiseCapacite: chosenCapa }
          });
        } else if (aNorm === "volition") {
          const volitionResult = await this._promptVolitionTrait();
          if (volitionResult === null) continue;
          if (volitionResult.traitItem) {
            data.name = `Volition (${volitionResult.traitItem.name})`;
            await volitionResult.traitItem.update({ "system.soigne": true });
            ui.notifications.info(`Volition : les effets négatifs de "${volitionResult.traitItem.name}" ont été annulés.`);
          }
        }
      } else if (data.type === "composant" && this.actor.type === "personnage") {
        // Sur un Logidroïde, un Composant installé est activé par défaut
        if (this.actor.isLogidroide) {
          foundry.utils.setProperty(data, "system.equipe", true);
        }
        // Amplificateur d'Attribut : choix de l'Attribut ciblé (hors Fortune)
        const cNorm = normalizeTrait(data.name);
        const effNorm = normalizeTrait(data.system?.effet || "");
        if (
          cNorm.includes("amplificateur d'attribut") &&
          !/\b(caractere|discernement|maitrise|prestance|robustesse|vigueur)\b/.test(effNorm)
        ) {
          const chosenAttr = await this._promptAmplificateurAttribut(data.name);
          if (!chosenAttr) continue;
          const mBonus = String(data.system?.effet || "").match(/\+\s*(\d+)/);
          const bonusVal = mBonus ? Number(mBonus[1]) : (cNorm.includes("expert") ? 3 : cNorm.includes("avance") ? 2 : 1);
          data.name = `${data.name} — ${chosenAttr.label}`;
          foundry.utils.setProperty(data, "system.effet", `${chosenAttr.label.toUpperCase()} + ${bonusVal}`);
        }
      }
      configuredItems.push(data);
    }
    itemsToCreate = configuredItems;
    if (!itemsToCreate.length) return;

    for (const data of itemsToCreate) {
      delete data._id;

      // Plus de création de flag "usagesActuels" pour les consommables et matériels

      // 1. AUTOMATISATION : Trait "Poings d'acier"
      if (data.type === "trait" && data.name.toLowerCase().includes("poings d'acier")) {
        const mainsNues = this.actor.items.find(i => i.name.toLowerCase().includes("mains nues"));
        if (mainsNues) await this.actor.deleteEmbeddedDocuments("Item", [mainsNues.id]);
        
        extraItems.push({
          name: "Poings d'acier",
          type: "arme",
          img: "icons/skills/melee/unarmed-punch-fist.webp",
          system: { degats: "1d8 + @attributs.vigueur.total", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
        });
      }

      // 2. AUTOMATISATION : Trait "Langue préhensile" (Kéranes)
      if (data.type === "trait" && normalizePeupleText(data.name).includes("langue prehensile")) {
        const hasLangueArme = this.actor.items.some(i => i.type === "arme" && normalizePeupleText(i.name).includes("langue prehensile"))
          || extraItems.some(i => i.type === "arme" && normalizePeupleText(i.name).includes("langue prehensile"));
        if (!hasLangueArme) {
          extraItems.push({
            name: "Langue préhensile",
            type: "arme",
            img: "icons/svg/combat.svg",
            flags: { "lore-and-legacy": { isRacialWeapon: true } },
            system: { degats: "1d8", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
          });
        }
      }
    }

    const peupleItemData = itemsToCreate.find(i => i.type === "peuple");
    
    if (peupleItemData) {
      // 1. Vérification du verrouillage des Peuples optionnels (Kéranes, Ekkaïms, Astarites, Logidroïdes)
      const optKey = detectPeupleOptionnelKey(peupleItemData.name, peupleItemData.system?.cleOptionnelle);
      if (optKey && !game.user.isGM && !isPeupleOptionnelUnlocked(optKey)) {
        const optLabel = PEUPLES_OPTIONNELS[optKey]?.label || peupleItemData.name;
        ui.notifications.warn(`Le peuple "${optLabel}" n'est pas activé par le MJ dans les options du système.`);
        itemsToCreate = itemsToCreate.filter(i => i !== peupleItemData);
        if (!itemsToCreate.length && !extraItems.length) return;
      } else {
        // 2. Verrouillage du Peuple & Culture après création (seul le MJ peut modifier)
        const existingPeuples = this.actor.items.filter(i => i.type === "peuple");
        let abortPeuple = false;

        if (existingPeuples.length > 0 && this.actor.type === "personnage") {
          if (!game.user.isGM) {
            ui.notifications.warn("Le Peuple et la Culture ne peuvent plus être modifiés après la création. Contactez votre MJ.");
            abortPeuple = true;
          } else {
            const currentName = existingPeuples[0].name;
            const currentCult = this.actor.cultureNom ? ` (${this.actor.cultureNom})` : "";
            const confirmed = await Dialog.confirm({
              title: "Remplacer le Peuple ?",
              content: `<p>Ce personnage appartient déjà au peuple <b>${foundry.utils.escapeHTML(currentName + currentCult)}</b>.</p>
                <p>Voulez-vous le remplacer par <b>${foundry.utils.escapeHTML(peupleItemData.name)}</b> ? Les Traits raciaux/linguistiques précédents seront remplacés.</p>`
            });
            if (!confirmed) abortPeuple = true;
          }
        }

        // 3. Choix de la Culture si le Peuple en propose plusieurs
        let chosenCulture = null;
        if (!abortPeuple) {
          const cultures = Array.isArray(peupleItemData.system?.cultures) ? peupleItemData.system.cultures : [];
          if (cultures.length > 1) {
            chosenCulture = await this._promptPeupleCulture(peupleItemData);
            if (!chosenCulture) abortPeuple = true;
          } else if (cultures.length === 1) {
            chosenCulture = cultures[0];
          }
        }

        if (abortPeuple) {
          itemsToCreate = itemsToCreate.filter(i => i !== peupleItemData);
          if (!itemsToCreate.length && !extraItems.length) return;
        } else {
          // 4. Nettoyage de l'ancien Peuple, ses Traits raciaux/linguistiques, armes raciales et capacités de fonction Logidroïde
          const isNewLogidroide = Boolean(
            peupleItemData.system?.estLogidroide || normalizePeupleText(peupleItemData.name).includes("logidroide")
          );
          const existingRacialAndLangTraits = this.actor.items.filter(i =>
            i.getFlag("lore-and-legacy", "isRacialTrait") ||
            i.getFlag("lore-and-legacy", "isLinguisticTrait")
          );
          const existingRacialWeapons = this.actor.items.filter(i =>
            i.type === "arme" && (
              i.getFlag("lore-and-legacy", "isRacialWeapon") ||
              normalizePeupleText(i.name).includes("morsure (orc)") ||
              normalizePeupleText(i.name).includes("langue prehensile")
            )
          );
          const existingLogiCapas = !isNewLogidroide
            ? this.actor.items.filter(i => i.type === "capacite" && i.getFlag("lore-and-legacy", "isLogidroideFunctionCapa"))
            : [];

          const idsToDelete = Array.from(new Set([
            ...existingPeuples.map(i => i.id),
            ...existingRacialAndLangTraits.map(i => i.id),
            ...existingRacialWeapons.map(i => i.id),
            ...existingLogiCapas.map(i => i.id)
          ]));

          if (idsToDelete.length > 0) {
            await this.actor.deleteEmbeddedDocuments("Item", idsToDelete);
            ui.notifications.info("L'ancien Peuple, sa Culture et ses Traits d'origine ont été remplacés.");
          }

          // Mise à jour de la Culture sur l'Acteur (et remise à zéro Logidroïde si changement vers non-Logidroïde)
          const actorUpdate = { "system.culture": chosenCulture?.nom || "" };
          if (!isNewLogidroide && this.actor.type === "personnage") {
            actorUpdate["system.logidroide.armature"] = "";
            actorUpdate["system.logidroide.fonction"] = "";
          }
          await this.actor.update(actorUpdate);

          // 5. IMPORT DES TRAITS CULTURELS ET LINGUISTIQUES (ou fallback sur system.traits)
          const addedTraitNamesNorm = new Set();
          const pushTraitFromRef = async (ref, flagKey) => {
            const traitDoc = await this._resolveTraitDoc(ref);
            if (!traitDoc) return;
            const normName = normalizePeupleText(traitDoc.name);
            if (addedTraitNamesNorm.has(normName)) return;
            addedTraitNamesNorm.add(normName);

            const traitData = traitDoc.toObject();
            delete traitData._id;
            foundry.utils.setProperty(traitData, `flags.lore-and-legacy.${flagKey}`, true);
            itemsToCreate.push(traitData);
          };

          if (chosenCulture) {
            for (const ref of (chosenCulture.traitsCulturels || [])) {
              await pushTraitFromRef(ref, "isRacialTrait");
            }
            for (const ref of (chosenCulture.traitsLinguistiques || [])) {
              await pushTraitFromRef(ref, "isLinguisticTrait");
            }
          } else {
            const traitsUuids = peupleItemData.system?.traits || [];
            for (const ref of traitsUuids) {
              await pushTraitFromRef(ref, "isRacialTrait");
            }
          }

          // 6. AUTOMATISATION : L'arme "Mains nues" par défaut
          const hasMainsNues = this.actor.items.some(i => i.name.toLowerCase().includes("mains nues"));
          const hasPoingsAcier = this.actor.items.some(i => i.name.toLowerCase().includes("poings d'acier"))
            || itemsToCreate.some(i => i.type === "trait" && i.name.toLowerCase().includes("poings d'acier"));

          if (!hasMainsNues && !hasPoingsAcier) {
            extraItems.push({
              name: "Mains nues",
              type: "arme",
              img: "icons/skills/melee/unarmed-punch-fist.webp",
              system: { degats: "(1d8 + @attributs.vigueur.total) / 2", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
            });
          }

          // 7. AUTOMATISATION : La "Morsure" des Orcs
          if (peupleItemData.name.toLowerCase().includes("orc") || peupleItemData.name.toLowerCase().includes("orque")) {
            const hasMorsure = this.actor.items.some(i => i.name.toLowerCase().includes("morsure"));
            if (!hasMorsure) {
              extraItems.push({
                name: "Morsure (Orc)",
                type: "arme",
                img: "icons/creatures/abilities/mouth-teeth-human.webp",
                flags: { "lore-and-legacy": { isRacialWeapon: true } },
                system: { degats: "1d8 + @attributs.vigueur.total - 1", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
              });
            }
          }

          // 8. AUTOMATISATION : La "Langue préhensile" des Kéranes (si le Trait est octroyé par la Culture)
          const hasLangueTrait = itemsToCreate.some(i => i.type === "trait" && normalizePeupleText(i.name).includes("langue prehensile"));
          if (hasLangueTrait) {
            const hasLangueArme = extraItems.some(i => i.type === "arme" && normalizePeupleText(i.name).includes("langue prehensile"));
            if (!hasLangueArme) {
              extraItems.push({
                name: "Langue préhensile",
                type: "arme",
                img: "icons/svg/combat.svg",
                flags: { "lore-and-legacy": { isRacialWeapon: true } },
                system: { degats: "1d8", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
              });
            }
          }
        }
      }
    }

    // On fusionne tous les éléments générés
    itemsToCreate = itemsToCreate.concat(extraItems);

    return super._onDropItemCreate(itemsToCreate);
  }

  _normalizeTraitUuid(uuid) {
    if (typeof uuid !== "string" || !uuid) return null;
    if (uuid.startsWith("Compendium.")) return uuid;
    if (uuid.startsWith("Item.")) return `Compendium.lore-and-legacy.traits.${uuid}`;
    return null;
  }

  /**
   * Résout une référence de Trait (UUID ou nom) depuis le Compendium lore-and-legacy.traits ou le Monde.
   * @param {string} ref
   * @returns {Promise<Item|null>}
   */
  async _resolveTraitDoc(ref) {
    if (typeof ref !== "string" || !ref.trim()) return null;
    const raw = ref.trim();

    const normalizedUuid = this._normalizeTraitUuid(raw);
    if (normalizedUuid) {
      try {
        const doc = await fromUuid(normalizedUuid);
        if (doc) return doc;
      } catch (_e) {
        // Fallback par nom ci-dessous
      }
    }

    const targetNorm = normalizePeupleText(raw);
    const pack = game.packs?.get("lore-and-legacy.traits");
    if (pack) {
      const index = await pack.getIndex();
      let entry = index.find(e => normalizePeupleText(e.name) === targetNorm);
      if (!entry) {
        entry = index.find(e => normalizePeupleText(e.name) === `${targetNorm} (trait linguistique)`);
      }
      if (!entry) {
        entry = index.find(e => normalizePeupleText(e.name).startsWith(`${targetNorm} (`));
      }
      if (entry) return pack.getDocument(entry._id);
    }

    const worldItem = game.items?.find(i => i.type === "trait" && (
      normalizePeupleText(i.name) === targetNorm ||
      normalizePeupleText(i.name) === `${targetNorm} (trait linguistique)`
    ));
    return worldItem || null;
  }

  /**
   * Popup de sélection de la Culture lors du dépôt d'un Peuple proposant plusieurs Cultures.
   * @param {Object} peupleItemData
   * @returns {Promise<Object|null>}
   */
  async _promptPeupleCulture(peupleItemData) {
    const cultures = Array.isArray(peupleItemData.system?.cultures) ? peupleItemData.system.cultures : [];
    if (!cultures.length) return null;

    const resolveLabel = async (ref) => {
      const doc = await this._resolveTraitDoc(ref);
      if (doc) return doc.name;
      return String(ref || "").trim();
    };

    const enrichedCultures = [];
    for (let i = 0; i < cultures.length; i++) {
      const c = cultures[i];
      const cultLabels = [];
      for (const r of (c.traitsCulturels || [])) {
        const lbl = await resolveLabel(r);
        if (lbl) cultLabels.push(lbl);
      }
      const langLabels = [];
      for (const r of (c.traitsLinguistiques || [])) {
        const lbl = await resolveLabel(r);
        if (lbl) langLabels.push(lbl);
      }
      enrichedCultures.push({
        index: i,
        culture: c,
        cultText: cultLabels.length ? cultLabels.join(", ") : "Aucun",
        langText: langLabels.length ? langLabels.join(", ") : "Aucune"
      });
    }

    const defaultIdx = Math.max(0, enrichedCultures.findIndex(ec => ec.culture.parDefaut));

    const cardsHtml = enrichedCultures.map(ec => {
      const checked = ec.index === defaultIdx ? "checked" : "";
      const defTag = ec.culture.parDefaut
        ? ` <span style="font-size: 11px; color: #7c5c26; font-weight: normal;">(par défaut)</span>`
        : "";
      const descHtml = ec.culture.description
        ? `<div style="font-size: 11px; color: #444; margin-top: 2px;">${foundry.utils.escapeHTML(ec.culture.description)}</div>`
        : "";
      return `
        <label style="display: block; border: 1px solid #c19a5b; border-radius: 4px; padding: 8px 10px; margin-bottom: 8px; background: #faf6ee; cursor: pointer;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <input type="radio" name="lnl-culture-choice" value="${ec.index}" ${checked} style="margin: 0;" />
            <strong style="font-size: 14px; color: #0e3a47;">${foundry.utils.escapeHTML(ec.culture.nom)}${defTag}</strong>
          </div>
          ${descHtml}
          <div style="font-size: 12px; margin-top: 4px; color: #1a252c;">
            <b>Traits :</b> ${foundry.utils.escapeHTML(ec.cultText)}<br/>
            <b>Langues :</b> ${foundry.utils.escapeHTML(ec.langText)}
          </div>
        </label>
      `;
    }).join("");

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      new Dialog({
        title: `Choix de la Culture — ${peupleItemData.name}`,
        content: `
          <form class="dialog-form">
            <p style="margin: 0 0 8px; font-size: 12px; color: #333;">
              Choisissez la Culture d'origine pour votre personnage <b>${foundry.utils.escapeHTML(peupleItemData.name)}</b>.
              Les Traits culturels et linguistiques correspondants seront automatiquement ajoutés à la fiche.
            </p>
            ${cardsHtml}
          </form>
        `,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-check"></i>',
            label: "Valider la Culture",
            callback: (html) => {
              const idx = Number(html.find('input[name="lnl-culture-choice"]:checked').val());
              finish(cultures[idx] || cultures[defaultIdx] || null);
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler",
            callback: () => finish(null)
          }
        },
        default: "confirm",
        close: () => finish(null)
      }, { width: 460 }).render(true);
    });
  }

  /**
   * Popup de sélection d'Attribut pour le Composant Amplificateur d'Attribut (hors Fortune).
   * @param {string} itemName
   * @returns {Promise<{key: string, label: string}|null>}
   */
  _promptAmplificateurAttribut(itemName) {
    const options = [
      { key: "caractere", label: "Caractère" },
      { key: "discernement", label: "Discernement" },
      { key: "maitrise", label: "Maîtrise" },
      { key: "prestance", label: "Prestance" },
      { key: "robustesse", label: "Robustesse" },
      { key: "vigueur", label: "Vigueur" }
    ];
    const optionsHtml = options.map(o => `<option value="${o.key}">${o.label}</option>`).join("");

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      new Dialog({
        title: `Composant : ${itemName}`,
        content: `
          <form class="dialog-form">
            <p style="margin: 0 0 8px; font-size: 12px; color: #444;">
              Choisissez l'Attribut augmenté par ce composant (seule la Fortune ne peut être améliorée de cette manière).
            </p>
            <div class="form-group" style="margin-bottom: 10px;">
              <label style="font-weight: bold;">Attribut amélioré :</label>
              <select id="lnl-ampli-attr" style="width: 100%; height: 30px; margin-top: 4px;">
                ${optionsHtml}
              </select>
            </div>
          </form>
        `,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-check"></i>',
            label: "Valider",
            callback: (html) => {
              const key = html.find("#lnl-ampli-attr").val();
              finish(options.find(o => o.key === key) || null);
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler",
            callback: () => finish(null)
          }
        },
        default: "confirm",
        close: () => finish(null)
      }).render(true);
    });
  }

  /**
   * Popup de sélection de l'Attribut pénalisé pour le Trait Handicap (-2 à un Attribut sauf Fortune, +1 Fortune).
   * @returns {Promise<{key: string, label: string}|null>}
   */
  _promptHandicapAttribut() {
    const options = [
      { key: "caractere", label: "Caractère" },
      { key: "discernement", label: "Discernement" },
      { key: "maitrise", label: "Maîtrise" },
      { key: "prestance", label: "Prestance" },
      { key: "robustesse", label: "Robustesse" },
      { key: "vigueur", label: "Vigueur" }
    ];
    const optionsHtml = options.map(o => `<option value="${o.key}">${o.label}</option>`).join("");

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      new Dialog({
        title: "Trait : Handicap",
        content: `
          <form class="dialog-form">
            <p style="margin: 0 0 8px; font-size: 12px; color: #444;">
              Choisissez l'Attribut qui subira le malus de <b>-2</b> (hors Fortune). Le bonus de <b>+1 Fortune</b> sera appliqué automatiquement.
            </p>
            <div class="form-group" style="margin-bottom: 10px;">
              <label style="font-weight: bold;">Attribut affecté :</label>
              <select id="lnl-handicap-attr" style="width: 100%; height: 30px; margin-top: 4px;">
                ${optionsHtml}
              </select>
            </div>
          </form>
        `,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-check"></i>',
            label: "Valider",
            callback: (html) => {
              const key = html.find("#lnl-handicap-attr").val();
              const found = options.find(o => o.key === key);
              finish(found || null);
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler",
            callback: () => finish(null)
          }
        },
        default: "confirm",
        close: () => finish(null)
      }).render(true);
    });
  }

  /**
   * Popup de sélection des deux Capacités pour le Trait Bogué (1 Fortune ▲, 1 Adversité ▼).
   * @returns {Promise<{fortune: string, adversite: string}|null>}
   */
  _promptBogueCapacites() {
    const defaultCapacites = [
      "Acrobatie", "Alchimie", "Arcanotech", "Archéologie", "Charge", "Charme",
      "Combat à Distance", "Combat Rapproché", "Déguisement", "Dextérité", "Discrétion",
      "Domestication", "Effort", "Escalade", "Fabrication", "Immunité", "Intimidation",
      "Investigation", "Marchandage", "Mécanique", "Médecine", "Monte", "Natation",
      "Observation", "Pilotage", "Présence Apaisante", "Provocation", "Réparation",
      "Représentation", "Rhétorique", "Sorcellerie", "Spiritisme", "Survie en Milieu Sauvage",
      "Voyage"
    ];

    const actorCapacites = this.actor.items
      .filter(i => i.type === "capacite" && !i.system?.passif)
      .map(i => i.name);

    const allNames = Array.from(new Set([...actorCapacites, ...defaultCapacites]))
      .sort((a, b) => a.localeCompare(b, "fr"));

    const buildOptions = (selectedIndex = 0) => allNames
      .map((name, idx) => `<option value="${foundry.utils.escapeHTML(name)}" ${idx === selectedIndex ? "selected" : ""}>${foundry.utils.escapeHTML(name)}</option>`)
      .join("");

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      new Dialog({
        title: "Trait : Bogué",
        content: `
          <form class="dialog-form">
            <p style="margin: 0 0 8px; font-size: 12px; color: #444;">
              Choisissez la Capacité bénéficiant d'un dé de <b>Fortune (▲)</b> et celle souffrant d'un dé d'<b>Adversité (▼)</b>.
            </p>
            <div class="form-group" style="margin-bottom: 8px;">
              <label style="font-weight: bold; color: #2a7b36;">Capacité avec Fortune (▲) :</label>
              <select id="lnl-bogue-fortune" style="width: 100%; height: 28px; margin-top: 3px;">
                ${buildOptions(0)}
              </select>
            </div>
            <div class="form-group" style="margin-bottom: 10px;">
              <label style="font-weight: bold; color: #b32424;">Capacité avec Adversité (▼) :</label>
              <select id="lnl-bogue-adversite" style="width: 100%; height: 28px; margin-top: 3px;">
                ${buildOptions(allNames.length > 1 ? 1 : 0)}
              </select>
            </div>
          </form>
        `,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-check"></i>',
            label: "Valider",
            callback: (html) => {
              const fortune = String(html.find("#lnl-bogue-fortune").val() || "").trim();
              const adversite = String(html.find("#lnl-bogue-adversite").val() || "").trim();
              if (!fortune || !adversite || fortune === adversite) {
                ui.notifications.warn("Veuillez choisir deux Capacités différentes pour le Trait Bogué.");
                finish(null);
                return;
              }
              finish({ fortune, adversite });
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler",
            callback: () => finish(null)
          }
        },
        default: "confirm",
        close: () => finish(null)
      }).render(true);
    });
  }

  /**
   * Popup générique pour préciser le détail d'un Trait (Addiction, Obsession, Phobie, Adoption Interespèces).
   * @returns {Promise<string|null>} chaîne précisée (ou "" si laissée vide), ou null si annulé
   */
  _promptTraitPrecision({ title, label, placeholder = "", suggestions = [] }) {
    const datalistId = suggestions.length ? `lnl-trait-suggestions-${Date.now()}` : "";
    const datalistHtml = suggestions.length
      ? `<datalist id="${datalistId}">${suggestions.map(s => `<option value="${foundry.utils.escapeHTML(s)}"></option>`).join("")}</datalist>`
      : "";

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      new Dialog({
        title,
        content: `
          <form class="dialog-form">
            <div class="form-group" style="margin-bottom: 10px;">
              <label style="font-weight: bold;">${label}</label>
              <input type="text" id="lnl-trait-precision" placeholder="${foundry.utils.escapeHTML(placeholder)}" ${datalistId ? `list="${datalistId}"` : ""} style="width: 100%; height: 28px; margin-top: 4px;" autofocus />
              ${datalistHtml}
            </div>
          </form>
        `,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-check"></i>',
            label: "Valider",
            callback: (html) => {
              const val = String(html.find("#lnl-trait-precision").val() || "").trim();
              finish(val);
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler",
            callback: () => finish(null)
          }
        },
        default: "confirm",
        close: () => finish(null)
      }).render(true);
    });
  }

  /**
   * Popup de sélection de la Capacité pour l'Atout Expertise (Fortune permanente sur 1 Capacité au choix).
   * @returns {Promise<string|null>}
   */
  _promptExpertiseCapacite() {
    const defaultCapacites = [
      "Acrobatie", "Alchimie", "Arcanotech", "Archéologie", "Charge", "Charme",
      "Combat à Distance", "Combat Rapproché", "Déguisement", "Dextérité", "Discrétion",
      "Domestication", "Effort", "Escalade", "Fabrication", "Glamour", "Immunité",
      "Intimidation", "Investigation", "Marchandage", "Mécanique", "Médecine", "Monte",
      "Natation", "Observation", "Passion", "Pilotage", "Présence Apaisante", "Provocation",
      "Réparation", "Représentation", "Rhétorique", "Sorcellerie", "Spiritisme",
      "Survie en Milieu Sauvage", "Voyage"
    ];

    const actorCapacites = this.actor.items
      .filter(i => i.type === "capacite" && !i.system?.passif)
      .map(i => i.name);

    const allNames = Array.from(new Set([...actorCapacites, ...defaultCapacites]))
      .sort((a, b) => a.localeCompare(b, "fr"));

    const optionsHtml = allNames
      .map(name => `<option value="${foundry.utils.escapeHTML(name)}">${foundry.utils.escapeHTML(name)}</option>`)
      .join("");

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      new Dialog({
        title: "Atout : Expertise",
        content: `
          <form class="dialog-form">
            <p style="margin: 0 0 8px; font-size: 12px; color: #444;">
              Choisissez la Capacité qui bénéficiera de manière permanente d'un dé de <b>Fortune (▲)</b> (choix définitif).
            </p>
            <div class="form-group" style="margin-bottom: 10px;">
              <label style="font-weight: bold;">Capacité choisie :</label>
              <select id="lnl-expertise-capa" style="width: 100%; height: 30px; margin-top: 4px;">
                ${optionsHtml}
              </select>
            </div>
          </form>
        `,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-check"></i>',
            label: "Valider",
            callback: (html) => {
              const chosen = String(html.find("#lnl-expertise-capa").val() || "").trim();
              finish(chosen || null);
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler",
            callback: () => finish(null)
          }
        },
        default: "confirm",
        close: () => finish(null)
      }).render(true);
    });
  }

  /**
   * Popup de sélection du Trait soignable dont les effets négatifs sont annulés par l'Atout Volition.
   * @returns {Promise<{traitItem: Item|null}|null>}
   */
  _promptVolitionTrait() {
    const soignableTraits = this.actor.items.filter(
      i => i.type === "trait" && i.system?.soignable && !i.system?.soigne
    );

    if (soignableTraits.length === 0) {
      return Promise.resolve({ traitItem: null });
    }

    const optionsHtml = soignableTraits
      .map(t => `<option value="${t.id}">${foundry.utils.escapeHTML(t.name)}</option>`)
      .join("");

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      new Dialog({
        title: "Atout : Volition",
        content: `
          <form class="dialog-form">
            <p style="margin: 0 0 8px; font-size: 12px; color: #444;">
              Choisissez le Trait soignable dont vous souhaitez annuler définitivement les effets négatifs :
            </p>
            <div class="form-group" style="margin-bottom: 10px;">
              <label style="font-weight: bold;">Trait à soigner :</label>
              <select id="lnl-volition-trait" style="width: 100%; height: 30px; margin-top: 4px;">
                ${optionsHtml}
              </select>
            </div>
          </form>
        `,
        buttons: {
          confirm: {
            icon: '<i class="fas fa-check"></i>',
            label: "Valider",
            callback: (html) => {
              const id = String(html.find("#lnl-volition-trait").val() || "");
              const traitItem = this.actor.items.get(id) || null;
              finish({ traitItem });
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler",
            callback: () => finish(null)
          }
        },
        default: "confirm",
        close: () => finish(null)
      }).render(true);
    });
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    html.find('.capacite-roll').click(this._onRollCapacite.bind(this));
    html.find('.sortilege-roll').click(this._onRollSortilege.bind(this));
    html.find('.arme-attack-roll').click(this._onRollArme.bind(this));
    html.find('.item-delete').click(this._onItemDelete.bind(this));
    html.find('.item-use').click(this._onItemUse.bind(this));
    html.find('.inline-checkbox').change(this._onToggleCheckbox.bind(this));
    html.find('.weapon-swap-hands').click(this._onSwapWeaponHands.bind(this));
    html.find('.item-valeur').change(this._onItemValueChange.bind(this));
    html.find('.defense-toggle').change(this._onToggleDefenseTotale.bind(this));
    html.find('.attribut-roll').click(this._onRollAttribut.bind(this));
    html.find('.invocation-roll').click(this._onRollInvocation.bind(this));
    html.find('.roll-carline').click(this._onRollCarline.bind(this));
    html.find('.logidroide-armature-check').change(this._onSelectLogidroideArmature.bind(this));
    html.find('.logidroide-fonction-check').change(this._onSelectLogidroideFonction.bind(this));
    html.find('.logidroide-memoire-check').change(this._onToggleLogidroideMemoire.bind(this));
    
    html.find('.item-reload').click(async ev => {
      ev.preventDefault();
      const itemId = $(ev.currentTarget).closest('.item').data('item-id');
      const item = this.actor.items.get(itemId);
      if (!item) return;

      const typeMunition = item.system.typeMunition;
      if (!typeMunition || typeMunition === "aucune") return;

      const maxAmmo = item.system.munitionsMax || 0;
      const currentAmmo = item.system.munitionsActuelles || 0;
      const missingAmmo = maxAmmo - currentAmmo;

      if (missingAmmo <= 0) {
        ui.notifications.info("L'arme est déjà chargée au maximum.");
        return;
      }

      const stock = this.actor.system.munitions?.[typeMunition] || 0;
      if (stock <= 0) {
        ui.notifications.warn(`Vous n'avez plus de ${typeMunition} en réserve !`);
        return;
      }

      const toReload = Math.min(missingAmmo, stock);
      const newStock = stock - toReload;
      const newAmmo = currentAmmo + toReload;

      await this.actor.update({ [`system.munitions.${typeMunition}`]: newStock });
      await item.update({ "system.munitionsActuelles": newAmmo });

      ui.notifications.info(`Rechargement de ${toReload} ${typeMunition} dans ${item.name}. (Reste ${newStock} en réserve)`);
    });
    
    // NOUVEAU : Clic ou modification directe de la quantité de consommable/matériel
    html.find('.item-usage-input').change(async ev => {
      ev.preventDefault();
      const itemId = $(ev.currentTarget).closest('.item').data('item-id');
      const item = this.actor.items.get(itemId);
      if (!item) return;

      const newValue = Number(ev.currentTarget.value) || 0;
      if (item.type === "consommable") {
        if (newValue <= 0) await item.delete();
        else await item.update({ "system.charges": newValue });
      } else if (item.type === "materiel") {
        if (newValue <= 0) await item.delete();
        else await item.update({ "system.usagesMax": newValue });
      }
    });
    
    // Clic sur l'icône de consommation
    html.find('.item-consume').click(ev => {
      ev.preventDefault();
      const li = $(ev.currentTarget).parents(".item");
      const itemId = li.data("item-id"); // Assure-toi que ton <li> ou <tr> d'inventaire possède bien data-item-id="{{item._id}}"
      this.actor.rollConsommable(itemId);
    });

    // Ouverture de la fiche de l'objet via un double-clic
    html.find('.item').dblclick(ev => {
      ev.preventDefault();
      // On récupère l'ID de la ligne cliquée
      const itemId = $(ev.currentTarget).closest('.item').data('item-id');
      const item = this.actor.items.get(itemId);
      
      // On demande à Foundry d'afficher la fenêtre d'édition de CET objet précis
      if (item) item.sheet.render(true);
    });

    // Clic sur l'icône Crayon pour éditer un objet
    html.find('.item-edit').click(ev => {
      ev.preventDefault();
      const itemId = $(ev.currentTarget).closest('.item').data('item-id');
      const item = this.actor.items.get(itemId);
      if (item) item.sheet.render(true);
    });

    // --- GESTION DU BOUTON BIVOUAC ---
    html.find('.action-bivouac').click(ev => {
      ev.preventDefault();
      
      const actor = this.actor;
      
      // NOUVEAU : On détecte si le clic provient d'une ligne d'inventaire spécifique
      const clickedItemId = $(ev.currentTarget).closest('.item').data('item-id');
      
      // 1. SCAN DE L'INVENTAIRE : Récupération dynamique des vivres
      const vivres = actor.items.filter(i => i.type === "consommable" && i.system.typeConsommable === "vivres");
      
      // 2. CRÉATION DES OPTIONS DU MENU DÉROULANT
      let optionsHtml = `<option value="rien">Rien / Jeûne (Aucun soin)</option>`;
      vivres.forEach(v => {
        const qualiteTxt = v.system.qualite === "raffine" ? "Raffiné (1d8+4)" : "Ordinaire (1d8+2)";
        const usagesMax = v.system.charges || 1;
        const usagesActuels = v.getFlag("lore-and-legacy", "usagesActuels") ?? usagesMax;
        const isSelected = (v.id === clickedItemId) ? "selected" : "";
        
        optionsHtml += `<option value="${v.id}" ${isSelected}>${v.name} - ${qualiteTxt} [${usagesActuels} portion(s)]</option>`;
      });

      // Contenu HTML de la boîte de dialogue 
      const dialogContent = `
      <form autocomplete="off">
        <div class="form-group" style="margin-bottom: 10px;">
          <label style="font-weight: bold; color:black;">Repas consommé :</label>
          <select id="repas-choice" style="width: 100%;">
            ${optionsHtml}
          </select>
        </div>
        <div class="form-group" style="margin-bottom: 10px;">
          <label style="font-weight: bold; color:black;">Sécurité du lieu :</label>
          <select id="lieu-choice" style="width: 100%;">
            <option value="tranquille">Tranquille (Difficulté 6)</option>
            <option value="dangereux">Dangereux (Difficulté 12)</option>
          </select>
        </div>
        <div class="form-group" style="display: flex; align-items: center; gap: 10px;">
          <label style="font-weight: bold; color:black;">Pratiquer sa Passion ?</label>
          <input type="checkbox" id="passion-check" checked />
        </div>
      </form>
    `;

      new Dialog({
        title: `Bivouac de ${actor.name}`,
        content: dialogContent,
        buttons: {
          repos: {
            icon: '<i class="fas fa-campground"></i>',
            label: "Se reposer",
            callback: async (html) => {
              const repasId = html.find('#repas-choice').val();
              const lieu = html.find('#lieu-choice').val();
              const passion = html.find('#passion-check').is(':checked');

              let chatContent = `<h3 style="border-bottom: 2px solid #c19a5b; padding-bottom: 5px; margin-bottom: 10px;">🏕️ Bivouac de ${actor.name}</h3>`;

              // --- 1. GESTION DU REPAS (Liaison avec l'inventaire) ---
              if (repasId !== "rien") {
                const repasItem = actor.items.get(repasId);
                
                if (repasItem) {
                  const isRaffine = repasItem.system.qualite === "raffine";
                  const formule = isRaffine ? "1d8+4" : "1d8+2";
                  
                  const repasRoll = await new Roll(formule).evaluate({async: true});
                  const soin = repasRoll.total;
                  
                  chatContent += `<p>🍽️ <b>Repas :</b> ${repasItem.name} (${isRaffine ? "Raffiné" : "Ordinaire"})<br>Gain de <b>${soin}</b> PV et PM.</p>`;
                  
                  // Mise à jour de la fiche sans dépasser le Maximum
                  const sec = actor.system.secondaires;
                  const nouveauxPV = Math.min(sec.pv.value + soin, sec.pv.max);
                  const nouveauxPM = Math.min(sec.pm.value + soin, sec.pm.max);
                  
                  await actor.update({
                    "system.secondaires.pv.value": nouveauxPV,
                    "system.secondaires.pm.value": nouveauxPM
                  });
                  
                  // Affiche le jet de soin dans le Chat
                  await repasRoll.toMessage({ 
                    speaker: ChatMessage.getSpeaker({ actor: actor }), 
                    flavor: `Soin du Bivouac (${repasItem.name})` 
                  });

                  // CORRECTION : DÉDUCTION DE L'INVENTAIRE (Sur le flag actuel)
                  const usagesMax = repasItem.system.charges || 1;
                  const usagesActuels = repasItem.getFlag("lore-and-legacy", "usagesActuels") ?? usagesMax;
                  
                  if (usagesActuels > 1) {
                    await repasItem.setFlag("lore-and-legacy", "usagesActuels", usagesActuels - 1);
                  } else {
                    await repasItem.delete();
                  }
                }
              } else {
                chatContent += `<p>🍽️ <b>Repas :</b> Aucun (Jeûne).</p>`;
              }

              // --- 2. GESTION DE LA PASSION (Jet de Fortune) ---
              if (passion) {
                const diff = lieu === "tranquille" ? 6 : 12;
                
                const passionItem = actor.items.find(i => i.type === "capacite" && i.name.toLowerCase().includes("passion"));
                const scorePassion = passionItem ? passionItem.system.valeur : 0;
                
                const passionRoll = await new Roll(`1d10 + ${scorePassion}`).evaluate({async: true});
                const reussite = passionRoll.total >= diff;
                
                chatContent += `<p>🎨 <b>Passion :</b> Lieu ${lieu} (Difficulté ${diff})<br>`;
                
                if (reussite) {
                  chatContent += `<span style="color: #2b7a4b; font-weight: bold;">Réussite !</span> Restauration totale de la Fortune.</p>`;
                  const fortuneMax = actor.system.attributs.fortune.total || 0;
                  await actor.update({ "system.attributs.fortune.value": fortuneMax });
                } else {
                  chatContent += `<span style="color: #b32424; font-weight: bold;">Échec.</span> L'esprit tourmenté, aucune Fortune n'est récupérée.</p>`;
                }
                
                await passionRoll.toMessage({ 
                  speaker: ChatMessage.getSpeaker({ actor: actor }), 
                  flavor: `Jet de Passion (Lieu ${lieu})` 
                });
              }

              // --- 3. RÉCAPITULATIF GLOBAL ---
              ChatMessage.create({
                speaker: ChatMessage.getSpeaker({ actor: actor }),
                content: chatContent
              });
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler"
          }
        },
        default: "repos"
      }).render(true);
    });
  }

  async _onRollCarline(event) {
    event.preventDefault();
    new Dialog({
      title: "Jet de Résistance au Poison (Carline)",
      content: `
        <form autocomplete="off">
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <b>Difficulté :</b>
              <input type="number" name="difficulte" value="12" min="1" style="width: 50px; text-align: center;">
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="fortune"/> Dé de Fortune (+1D6)
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="adversite"/> Dé d'Adversité (-1D6)
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          icon: '<i class="fas fa-biohazard"></i>',
          label: "Lancer",
          callback: async html => {
            const diff = Number(html.find('[name="difficulte"]').val()) || 12;
            const fortune = html.find('[name="fortune"]').prop('checked');
            const adversite = html.find('[name="adversite"]').prop('checked');
            await this.actor.rollCarline(diff, { fortune, adversite });
          }
        },
        cancel: { icon: '<i class="fas fa-times"></i>', label: "Annuler" }
      },
      default: "roll"
    }).render(true);
  }

  async _onRollInvocation(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    
    // Appel à la machinerie de l'Actor
    await this.actor.rollInvocation(itemId);
  }

  async _onRollCapacite(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    await this.actor.rollCapacite(itemId);
  }

  async _onRollSortilege(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    
    // On appelle directement la nouvelle machinerie magique de actor.mjs !
    await this.actor.rollSortilege(itemId);
  }
  
  /**
   * Gestionnaire pour le lancer d'une Arme
   */
  async _onRollArme(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    await this.actor.rollArme(itemId);
  }

  /**
   * Gestionnaire pour le lancer d'un Attribut pur
   */
  async _onRollAttribut(event) {
    event.preventDefault();
    const attrKey = event.currentTarget.dataset.attr;
    await this.actor.rollAttribut(attrKey);
  }

  /**
   * Ouvre la boîte de dialogue de choix de capacité
   */
  async _onOpenCapaciteDialog(event) {
    event.preventDefault();

    let optionsHtml = LISTE_CAPACITES.map((c, index) => {
      const attrLabel = c.attr ? ` (${c.attr.toUpperCase()})` : " (AUCUN)";
      return `<option value="${index}">${c.name}${attrLabel}</option>`;
    }).join("");

    const dialogContent = `
      <form class="dialog-form">
        <div class="form-group" style="margin-bottom: 12px;">
          <label style="font-weight: bold;">Choisir une Capacité :</label>
          <select id="capacite-select" style="width: 100%; height: 30px; margin-top: 5px;">
            ${optionsHtml}
          </select>
        </div>
      </form>
    `;

    new Dialog({
      title: "Ajouter une Capacité à la fiche",
      content: dialogContent,
      buttons: {
        add: {
          icon: '<i class="fas fa-check"></i>',
          label: "Ajouter",
          callback: async (html) => {
            const selectedIndex = html.find('#capacite-select').val();
            const selectedCapa = LISTE_CAPACITES[selectedIndex];

            const existing = this.actor.items.find(i => i.type === "capacite" && i.name === selectedCapa.name);
            if (existing) {
              ui.notifications.warn(`La capacité ${selectedCapa.name} est déjà présente sur la fiche.`);
              return;
            }

            await Item.create({
              name: selectedCapa.name,
              type: "capacite",
              system: {
                valeur: 1,
                attributLie: selectedCapa.attr,
                passif: selectedCapa.passif || false
              }
            }, { parent: this.actor });
          }
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Annuler"
        }
      },
      default: "add"
    }).render(true);
  }

  /**
   * Sauvegarde directement le score de la capacité dans l'Item
   */
  async _onItemValueChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const itemId = $(input).closest('.item').data('item-id');
    const item = this.actor.items.get(itemId);
    if (item) {
      let val = parseInt(input.value, 10);
      if (isNaN(val)) val = 0;
      val = Math.min(Math.max(val, 0), 15); // Borne la valeur entre 0 et 15
      await item.update({ "system.valeur": val });
    }
  }

  async _onToggleDefenseTotale(event) {
    event.preventDefault();
    const checked = !!event.currentTarget.checked;
    await this.actor.update({ "flags.lore-and-legacy.defenseTotale": checked });
    await this.render();
  }

  async _onPNJArmeAdd(event) {
    event.preventDefault();
    const armes = (this.actor.system.armesPNJ || []).map(arme => ({
      nom: arme.nom,
      cd: Number(arme.cd || 0)
    }));
    armes.push({ nom: "Nouvelle arme", cd: 0 });
    await this.actor.update({ "system.armesPNJ": armes });
  }

  async _onPNJArmeDelete(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const armes = (this.actor.system.armesPNJ || []).map(arme => ({
      nom: arme.nom,
      cd: Number(arme.cd || 0)
    }));
    if (!Number.isInteger(index) || index < 0 || index >= armes.length) return;
    armes.splice(index, 1);
    await this.actor.update({ "system.armesPNJ": armes });
  }

  async _onPNJArmeChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const index = Number(input.dataset.index);
    const field = input.dataset.field;
    const armes = (this.actor.system.armesPNJ || []).map(arme => ({
      nom: arme.nom,
      cd: Number(arme.cd || 0)
    }));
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

  async _onToggleCheckbox(event) {
    event.preventDefault();
    const target = event.currentTarget;
    const itemId = $(target).closest('.item').data('item-id');
    const field = target.dataset.field; // "equipe", "soigne", "fortune", etc.
    const item = this.actor.items.get(itemId);
    if (!item) return;

    const newValue = target.checked;

    // --- GESTION DE L'EXCLUSIVITÉ (Armes, Armures, Boucliers) ---
    if (field === "equipe" && newValue === true) {
      
      // On détecte la physiologie et les talents du personnage (Compagnon p. 41 : Trait Ambidextre uniquement)
      const peuple = this.actor.peupleNom ? this.actor.peupleNom.toLowerCase() : "";
      const isAgamide = peuple.includes("agamide");
      const hasAmbidextre = this.actor.items.some(i =>
        i.type === "trait" && normalizePeupleText(i.name).includes("ambidextre")
      );
      
      const isWeapon = item.type === "arme" || (item.type === "arcanotech" && ["armeMelee", "armeTir", "armeJet"].includes(item.system.sousType));
      const isShield = item.type === "armure" && item.system.type === "bouclier";

      const updates = [];

      // 1. RÈGLES DES ARMURES ET BOUCLIERS
      if (item.type === "armure") {
        const itemCat = item.system.type; 
        const isMainArmor = ["legere", "lourde"].includes(itemCat);

        // NOUVEAU : On applique la règle d'exclusivité uniquement si ce n'est PAS un accessoire
        if (itemCat !== "accessoire") {
          for (let otherItem of this.actor.items) {
            if (otherItem.id === item.id) continue;
            if (otherItem.type === "armure" && otherItem.system.equipe) {
              const otherCat = otherItem.system.type;
              if ((isMainArmor && ["legere", "lourde"].includes(otherCat)) || (!isMainArmor && otherCat === itemCat)) {
                updates.push({ _id: otherItem.id, "system.equipe": false });
              }
            }
          }
        }
        
        // Si on équipe un bouclier et qu'on n'est pas Agamide, on lâche l'arme à 2 Mains ou la 2e arme !
        if (isShield && !isAgamide) {
          const getOrd = (w) => {
            const ord = w.flags?.["lore-and-legacy"]?.equipOrder;
            return (typeof ord === "number" && Number.isFinite(ord)) ? ord : 0;
          };
          const equippedWeapons = this.actor.items
            .filter(i => (i.type === "arme" || (i.type === "arcanotech" && ["armeMelee", "armeTir", "armeJet"].includes(i.system.sousType))) && i.system.equipe)
            .sort((a, b) => (getOrd(a) - getOrd(b)) || a.name.localeCompare(b.name));
          const remaining = [];
          for (let w of equippedWeapons) {
            if (w.system.mains === "2M") {
              updates.push({ _id: w.id, "system.equipe": false });
              ui.notifications.warn("Le bouclier a déséquipé votre arme à 2 mains.");
            } else {
              remaining.push(w);
            }
          }
          if (remaining.length >= 2) {
            for (const extra of remaining.slice(1)) {
              updates.push({ _id: extra.id, "system.equipe": false });
            }
            ui.notifications.warn("Le bouclier occupe votre seconde main : votre arme secondaire a été déséquipée.");
          }
        }
      }

      // 2. RÈGLES DES ARMES
      if (isWeapon) {
        // (Par sécurité, si un Arcanotech n'a pas le champ 'mains', on considère que c'est 1M)
        const is2M = item.system.mains === "2M"; 
        
        const getOrd = (w) => {
          const ord = w.flags?.["lore-and-legacy"]?.equipOrder;
          return (typeof ord === "number" && Number.isFinite(ord)) ? ord : 0;
        };
        const equippedWeapons = this.actor.items
          .filter(i =>
            i.id !== item.id &&
            (i.type === "arme" || (i.type === "arcanotech" && ["armeMelee", "armeTir", "armeJet"].includes(i.system.sousType))) &&
            i.system.equipe
          )
          .sort((a, b) => (getOrd(a) - getOrd(b)) || a.name.localeCompare(b.name));

        // Si on équipe une arme 2M et qu'on n'est pas Agamide, on lâche le bouclier !
        if (is2M && !isAgamide) {
          const equippedShield = this.actor.items.find(i => i.type === "armure" && i.system.type === "bouclier" && i.system.equipe);
          if (equippedShield) {
            updates.push({ _id: equippedShield.id, "system.equipe": false });
            ui.notifications.warn("L'arme à 2 mains a déséquipé votre bouclier.");
          }
        }

        const maxWeapons = (hasAmbidextre || isAgamide) ? 2 : 1;

        if (maxWeapons === 1) {
          // Standard : On déséquipe toutes les autres armes
          if (equippedWeapons.length > 0) {
            for (let w of equippedWeapons) {
              updates.push({ _id: w.id, "system.equipe": false });
            }
            ui.notifications.warn("Le Trait Ambidextre est requis pour équiper une seconde arme. L'arme précédente a été déséquipée.");
          }
        } else if (maxWeapons === 2) {
          // Si on a déjà 2 armes en main, on déséquipe la plus ancienne pour faire de la place
          if (equippedWeapons.length >= 2) {
            updates.push({ _id: equippedWeapons[0].id, "system.equipe": false });
            equippedWeapons.shift(); 
          }

          if (!isAgamide) { 
            // Ambidextre (peuple à 2 bras) : Toutes les armes DOIVENT être à 1 Main, et pas de bouclier avec 2 armes
            if (is2M) {
              // Si on équipe une 2M, on lâche TOUT le reste
              if (equippedWeapons.length > 0) {
                for (let w of equippedWeapons) {
                  updates.push({ _id: w.id, "system.equipe": false });
                }
                ui.notifications.warn("Une arme à 2 mains nécessite vos deux mains. Vos autres armes ont été déséquipées.");
              }
            } else {
              // Si on équipe une 1M, on s'assure qu'on ne tient pas de 2M dans l'autre main
              let dropped2M = false;
              for (let w of equippedWeapons) {
                if (w.system.mains === "2M") {
                  updates.push({ _id: w.id, "system.equipe": false });
                  dropped2M = true;
                }
              }
              if (dropped2M) {
                ui.notifications.warn("Votre arme à 2 mains a été déséquipée pour libérer une main.");
              }
              // Si après cela on tient 2 armes 1M, on lâche un éventuel bouclier
              const stillEquipped1M = equippedWeapons.filter(w => w.system.mains !== "2M");
              if (stillEquipped1M.length >= 1) {
                const equippedShield = this.actor.items.find(i => i.type === "armure" && i.system.type === "bouclier" && i.system.equipe);
                if (equippedShield) {
                  updates.push({ _id: equippedShield.id, "system.equipe": false });
                  ui.notifications.warn("Équiper une seconde arme a déséquipé votre bouclier.");
                }
              }
            }
          }
        }
      }

      if (updates.length > 0) {
        await this.actor.updateEmbeddedDocuments("Item", updates);
      }
    }

    // Mise à jour de l'objet cliqué (mémorise l'ordre d'équipement des armes pour Main Principale / Main Secondaire)
    const isWeaponItem = item.type === "arme" || (item.type === "arcanotech" && ["armeMelee", "armeTir", "armeJet"].includes(item.system.sousType));
    if (field === "equipe" && isWeaponItem) {
      await item.update({
        "system.equipe": newValue,
        "flags.lore-and-legacy.equipOrder": newValue ? Date.now() : null
      });
    } else {
      await item.update({ [`system.${field}`]: newValue });
    }
  }

  async _onSwapWeaponHands(event) {
    event.preventDefault();
    const getOrd = (w) => {
      const ord = w.flags?.["lore-and-legacy"]?.equipOrder;
      return (typeof ord === "number" && Number.isFinite(ord)) ? ord : 0;
    };
    const equippedWeapons = this.actor.items
      .filter(i => (i.type === "arme" || (i.type === "arcanotech" && ["armeMelee", "armeTir", "armeJet"].includes(i.system.sousType))) && i.system.equipe)
      .sort((a, b) => (getOrd(a) - getOrd(b)) || a.name.localeCompare(b.name));

    if (equippedWeapons.length < 2) return;
    const now = Date.now();
    await this.actor.updateEmbeddedDocuments("Item", [
      { _id: equippedWeapons[1].id, "flags.lore-and-legacy.equipOrder": now },
      { _id: equippedWeapons[0].id, "flags.lore-and-legacy.equipOrder": now + 10 }
    ]);
  }

  async _onItemDelete(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    const item = this.actor.items.get(itemId);
    if (item) {
      if (item.type === "trait" || item.type === "capacite" || item.type === "atout") {
        Dialog.confirm({
          title: "Confirmation de suppression",
          content: `<p>Êtes-vous sûr de vouloir supprimer <b>${item.name}</b> ?</p>`,
          yes: () => item.delete(),
          no: () => {},
          defaultYes: false
        });
      } else {
        await item.delete();
      }
    }
  }

  async _onItemUse(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    const item = this.actor.items.get(itemId);
    if (!item) return;

    if (item.system.illimite) {
      ui.notifications.info(`${item.name} est illimité et ne se consomme pas.`);
      return;
    }

    if (item.type === "consommable") {
      const usages = item.system.charges || 0;
      if (usages <= 1) await item.delete();
      else await item.update({ "system.charges": usages - 1 });
    } else if (item.type === "materiel") {
      const usages = item.system.usagesMax || 0;
      if (usages <= 1) await item.delete();
      else await item.update({ "system.usagesMax": usages - 1 });
    }
  }

  /**
   * Sélection de l'Armature d'un Logidroïde (réservé au MJ).
   */
  async _onSelectLogidroideArmature(event) {
    event.preventDefault();
    const input = event.currentTarget;
    if (!game.user.isGM) {
      ui.notifications.warn("Seul le MJ peut modifier l'Armature d'un Logidroïde.");
      this.render(false);
      return;
    }

    const armatureKey = input.dataset.armature || "";
    const newValue = input.checked ? armatureKey : "";
    await this.actor.update({ "system.logidroide.armature": newValue });

    if (newValue && LOGIDROIDE_ARMATURES[newValue]) {
      ui.notifications.info(`Armature "${LOGIDROIDE_ARMATURES[newValue].label}" appliquée : Attributs de base mis à jour.`);
    }
  }

  /**
   * Sélection de la Fonction d'un Logidroïde (réservé au MJ) + injection automatique des 4 Capacités.
   */
  async _onSelectLogidroideFonction(event) {
    event.preventDefault();
    const input = event.currentTarget;
    if (!game.user.isGM) {
      ui.notifications.warn("Seul le MJ peut modifier la Fonction d'un Logidroïde.");
      this.render(false);
      return;
    }

    const fnKey = input.dataset.fonction || "";
    const newValue = input.checked ? fnKey : "";

    // 1. Suppression des anciennes Capacités générées par une précédente Fonction
    const oldFnCapas = this.actor.items.filter(
      i => i.type === "capacite" && i.getFlag("lore-and-legacy", "isLogidroideFunctionCapa")
    );
    if (oldFnCapas.length > 0) {
      await this.actor.deleteEmbeddedDocuments("Item", oldFnCapas.map(i => i.id));
    }

    // 2. Mise à jour du champ fonction
    await this.actor.update({ "system.logidroide.fonction": newValue });

    // 3. Création des 4 Capacités officielles de la Fonction sélectionnée
    const fnCfg = LOGIDROIDE_FONCTIONS[newValue];
    if (!fnCfg) return;

    const pack = game.packs?.get("lore-and-legacy.capacites");
    const packIndex = pack ? await pack.getIndex() : [];
    const toCreate = [];

    for (const capDef of fnCfg.capacites) {
      const targetNorm = normalizePeupleText(capDef.name);
      const existing = this.actor.items.find(
        i => i.type === "capacite" && normalizePeupleText(i.name) === targetNorm
      );

      if (existing) {
        const nextVal = Math.max(Number(existing.system.valeur || 0), capDef.valeur);
        await existing.update({ "system.valeur": nextVal });
        continue;
      }

      let itemData = null;
      const entry = packIndex.find(e => normalizePeupleText(e.name) === targetNorm);
      if (entry && pack) {
        const doc = await pack.getDocument(entry._id);
        if (doc) {
          itemData = doc.toObject();
          delete itemData._id;
          foundry.utils.setProperty(itemData, "system.valeur", capDef.valeur);
          foundry.utils.setProperty(itemData, "system.attributLie", capDef.attributLie);
          foundry.utils.setProperty(itemData, "system.passif", capDef.passif);
        }
      }

      if (!itemData) {
        itemData = {
          name: capDef.name,
          type: "capacite",
          img: "icons/svg/aura.svg",
          system: {
            valeur: capDef.valeur,
            attributLie: capDef.attributLie,
            passif: capDef.passif,
            fortune: false,
            adversite: false,
            description: ""
          }
        };
      }

      foundry.utils.setProperty(itemData, "flags.lore-and-legacy.isLogidroideFunctionCapa", true);
      toCreate.push(itemData);
    }

    if (toCreate.length > 0) {
      await this.actor.createEmbeddedDocuments("Item", toCreate);
    }

    ui.notifications.info(`Fonction "${fnCfg.label}" activée : 4 Capacités de départ configurées.`);
  }

  /**
   * Coche / décoche une case de Mémoire Logidroïde (indices 0 à 17).
   */
  async _onToggleLogidroideMemoire(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const index = Number(input.dataset.index);
    if (!Number.isInteger(index) || index < 0 || index >= 18) return;

    const current = Array.isArray(this.actor.system.logidroide?.memoire)
      ? this.actor.system.logidroide.memoire
      : [];
    const next = Array.from({ length: 18 }, (_, i) => Boolean(current[i]));
    next[index] = Boolean(input.checked);
    await this.actor.update({ "system.logidroide.memoire": next });
  }
}

/**
 * Fiche simplifiée et manuelle pour les PNJ / Monstres
 */
export class LoreAndLegacyPNJSheet extends LoreAndLegacyActorSheet {
  
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor", "pnj"],
      template: "systems/lore-and-legacy/templates/actor/actor-pnj-sheet.html",
      width: 700,
      height: 700,
      tabs: [] // Aucun onglet !
    });
  }

  async getData() {
    const context = await super.getData();
    context.system = this.actor.system;
    context.pnjSprint = Number(this.actor.system.secondaires.rapidite.value || 0) * 2;
    return context;
  }
  
  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    html.find('.pnj-arme-add').click(this._onPNJArmeAdd.bind(this));
    html.find('.pnj-arme-delete').click(this._onPNJArmeDelete.bind(this));
    html.find('.pnj-arme-roll').click(this._onPNJArmeRoll.bind(this));
    html.find('.pnj-arme-field').change(this._onPNJArmeChange.bind(this));
    // Gestion des Pouvoirs & Sortilèges du PNJ
    html.find('.pnj-pouvoir-add').click(this._onPNJPouvoirAdd.bind(this));
    html.find('.pnj-pouvoir-delete').click(this._onPNJPouvoirDelete.bind(this));
    html.find('.pnj-pouvoir-field').change(this._onPNJPouvoirChange.bind(this));
  }

async _onRollCapacite(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    const capacite = this.actor.items.get(itemId);
    if (!capacite) return;

    new Dialog({
      title: `Jet de capacité : ${capacite.name}`,
      content: `
        <form autocomplete="off">
          <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="fortune"/> Dé de Fortune (+1D10)
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="adversite"/> Dé d'Adversité (-1D10)
            </label>
            <hr style="margin: 2px 0; border: 0; border-top: 1px solid #c19a5b;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
              <b>Malus (Attaque multiple) :</b>
              <input type="number" name="malus" value="0" min="0" style="width: 45px; text-align: center; border: 1px solid #ccc;"/>
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          icon: '<i class="fas fa-dice-d10"></i>',
          label: "Lancer le jet",
          callback: async html => {
            await this.actor.rollCapacite(itemId, {
              fortune: html.find('[name="fortune"]').prop('checked'),
              adversite: html.find('[name="adversite"]').prop('checked'),
              malus: Number(html.find('[name="malus"]').val()) || 0
            });
          }
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Annuler"
        }
      },
      default: "roll"
    }).render(true);
  }

  async _onRollAttribut(event) {
    event.preventDefault();
    const attrKey = event.currentTarget.dataset.attr;
    const nomsFormates = {
      caractere: "Caractère", discernement: "Discernement", maitrise: "Maîtrise",
      prestance: "Prestance", robustesse: "Robustesse", vigueur: "Vigueur", fortune: "Fortune"
    };
    const nomAffiche = nomsFormates[attrKey] || attrKey;

    new Dialog({
      title: `Jet d'attribut : ${nomAffiche}`,
      content: `
        <form>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="fortune"/>
              Dé de Fortune (+1D6)
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="adversite"/>
              Dé d'Adversité (-1D6)
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          icon: '<i class="fas fa-dice-d6"></i>',
          label: "Lancer le jet",
          callback: async html => {
            await this.actor.rollAttribut(attrKey, {
              fortune: html.find('[name="fortune"]').prop('checked'),
              adversite: html.find('[name="adversite"]').prop('checked')
            });
          }
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Annuler"
        }
      },
      default: "roll"
    }).render(true);
  }

  async _onPNJArmeRoll(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const arme = this.actor.system.armesPNJ?.[index];
    if (!arme || !arme.nom) return;

    new Dialog({
      title: `Jet de dégâts : ${arme.nom}`,
      content: `
        <form>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="fortune"/>
              Dé de Fortune (+1D8)
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="adversite"/>
              Dé d'Adversité (-1D8)
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          icon: '<i class="fas fa-dice-d8"></i>',
          label: "Lancer le jet",
          callback: async html => {
            await this.actor.rollPNJArme(index, {
              fortune: html.find('[name="fortune"]').prop('checked'),
              adversite: html.find('[name="adversite"]').prop('checked')
            });
          }
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Annuler"
        }
      },
      default: "roll"
    }).render(true);
  }
}

/**
 * Fiche pour les Véhicules
 */
export class LoreAndLegacyVehiculeSheet extends LoreAndLegacyActorSheet {
  
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor", "vehicule"],
      template: "systems/lore-and-legacy/templates/actor/actor-vehicule-sheet.html",
      width: 600,
      height: 750,
      tabs: [] // Fiche simple sans onglets
    });
  }

  async getData() {
    const context = await super.getData();
    context.system = this.actor.system;
    context.isGM = game.user.isGM;

    // NOUVEAU : Préparation du texte enrichi pour l'affichage ---
    const descriptionBrute = this.actor.system.description || "";
    context.enrichedDescription = await TextEditor.enrichHTML(descriptionBrute, { async: true });
    
    const baseEmplacements = Number(this.actor.system.emplacementsComposants || 0);
    const equipements = [];
    const composants = [];
    let chargeActuelle = 0;
    let bonusEmplacements = 0;
    let bonusBagageComp = 0;
    
    for (let item of this.actor.items) {
      let itemData = item.toObject(false);
      if (item.type === "composant") {
        composants.push(itemData);
        if (item.system?.equipe) {
          const n = normalizePeupleText(item.name);
          if (n.includes("extension mecanique")) bonusEmplacements += 3;
          if (n.includes("compartiment de stockage")) bonusBagageComp += 3;
        }
      } else {
        equipements.push(itemData);
        const encombrement = Number(item.system.encombrement || 0);
        const quantite = Number(item.system.quantite || 1);
        chargeActuelle += (encombrement * quantite);
      }
    }

    const emplacementsMax = baseEmplacements + bonusEmplacements;
    const bagageMaxEffectif = Number(this.actor.system.bagage || 0) + bonusBagageComp;

    context.equipements = equipements.sort((a, b) => a.name.localeCompare(b.name));
    context.composants = composants.sort((a, b) => a.name.localeCompare(b.name));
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
    let itemsToCreate = Array.isArray(itemData) ? foundry.utils.deepClone(itemData) : [foundry.utils.deepClone(itemData)];
    const baseEmplacements = Number(this.actor.system.emplacementsComposants || 0);
    const existingComps = this.actor.items.filter(i => i.type === "composant");
    const bonusEmplacements = existingComps.filter(i => i.system?.equipe && normalizePeupleText(i.name).includes("extension mecanique")).length * 3;
    let maxSlots = baseEmplacements + bonusEmplacements;
    let currentCount = existingComps.length;

    const filtered = [];
    for (const data of itemsToCreate) {
      if (data.type === "composant") {
        if (baseEmplacements <= 0) {
          ui.notifications.warn(`"${this.actor.name}" ne possède pas d'emplacement pour Composants.`);
          continue;
        }
        const n = normalizePeupleText(data.name);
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
    return ActorSheet.prototype._onDropItemCreate.call(this, filtered);
  }

  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    // Écouteurs pour le tableau d'armes manuel
    html.find('.vehicule-arme-add').click(this._onVehiculeArmeAdd.bind(this));
    html.find('.vehicule-arme-delete').click(this._onVehiculeArmeDelete.bind(this));
    html.find('.vehicule-arme-field').change(this._onVehiculeArmeChange.bind(this));
    html.find('.vehicule-arme-roll').click(this._onVehiculeArmeRoll.bind(this));
  }

  // --- MÉTHODES DU TABLEAU D'ARMES MANUEL ---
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

    // Le jet intègre le nom du véhicule et tire les dégâts bruts de l'arme
    const formula = arme.degats || "1d8";
    const roll = await new Roll(formula, this.actor.getRollData()).evaluate();
    roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: `Tir du véhicule : <b>${arme.nom}</b>`
    });
  }
}