import { LoreAndLegacyActor } from "./documents/actor.mjs";
import { LoreAndLegacyActorSheet, LoreAndLegacyPNJSheet, LoreAndLegacyVehiculeSheet } from "./sheets/actor-sheet.mjs";
import { LoreAndLegacyItemSheet } from "./sheets/item-sheet.mjs"; // fiche des Traits
import { PersonnageData, PNJData, VehiculeData } from "./data/actor-data.mjs";
import { AtoutData, CapaciteData, SortilegeData, TraitData, TraitSpecialData, PouvoirData, PeupleData } from "./data/item-data.mjs"; 
import { ArmeData, ArmureData, ConsommableData, ArcanotechData, MaterielData, ComposantData, InvocationData } from "./data/item-data.mjs";
import { PEUPLES_OPTIONNELS, detectPeupleOptionnelKey, isPeupleOptionnelUnlocked, isLogidroideCreationComposant } from "./config/peuples-config.mjs";
import { LoreAndLegacyCharacterCreator } from "./apps/character-creator.mjs";
import { LoreAndLegacyShop } from "./apps/shop.mjs";
import { LoreAndLegacyPdfImporter } from "./apps/pdf-importer.mjs";
import { getEnchantementArme, applyWeaponEnchantmentOnTarget, hasEquippedArmorEnchantment } from "./config/enchantements-config.mjs";
import { deductPMWithHealthFallback } from "./helpers/dice-utils.mjs";
import { getAllPacksForKey, isPackCollectionForKey } from "./helpers/packs-utils.mjs";

Hooks.once("init", async function() {
  console.log("Lore & Legacy | Initialisation du système Lore & Legacy");

  // Déclaration des Data Models
  CONFIG.Actor.dataModels.personnage = PersonnageData;
  CONFIG.Actor.dataModels.pnj = PNJData;
  CONFIG.Actor.dataModels.vehicule = VehiculeData;
  CONFIG.Item.dataModels.atout = AtoutData;
  CONFIG.Item.dataModels.capacite = CapaciteData;
  CONFIG.Item.dataModels.sortilege = SortilegeData;
  CONFIG.Item.dataModels.trait = TraitData; 
  CONFIG.Item.dataModels.traitSpecial = TraitSpecialData;
  CONFIG.Item.dataModels.pouvoir = PouvoirData;
  CONFIG.Item.dataModels.peuple = PeupleData;
  CONFIG.Item.dataModels.arme = ArmeData;
  CONFIG.Item.dataModels.armure = ArmureData;
  CONFIG.Item.dataModels.consommable = ConsommableData;
  CONFIG.Item.dataModels.arcanotech = ArcanotechData;
  CONFIG.Item.dataModels.materiel = MaterielData;
  CONFIG.Item.dataModels.composant = ComposantData;
  CONFIG.Item.dataModels.invocation = InvocationData;

    // Déclaration des Classes de Documents
  CONFIG.Actor.documentClass = LoreAndLegacyActor;

  // 1. Désinscrire la fiche par défaut de Foundry (compatible v12–v14)
  const ActorsCollection = foundry.documents?.collections?.Actors ?? Actors;
  const ItemsCollection = foundry.documents?.collections?.Items ?? Items;
  const BaseActorSheet = foundry.appv1?.sheets?.ActorSheet ?? ActorSheet;
  const BaseItemSheet = foundry.appv1?.sheets?.ItemSheet ?? ItemSheet;

  ActorsCollection.unregisterSheet("core", BaseActorSheet);

  // 2. Enregistrer la fiche PJ EXCLUSIVEMENT pour le type "personnage"
  ActorsCollection.registerSheet("lore-and-legacy", LoreAndLegacyActorSheet, {
    types: ["personnage"],
    makeDefault: true,
    label: "Fiche Personnage (PJ)"
  });

  // 3. Enregistrer la fiche PNJ EXCLUSIVEMENT pour le type "pnj"
  ActorsCollection.registerSheet("lore-and-legacy", LoreAndLegacyPNJSheet, {
    types: ["pnj"],
    makeDefault: true,
    label: "Fiche Monstre / PNJ"
  });

  // 4. Enregistrer la fiche Véhicule EXCLUSIVEMENT pour le type "vehicule"
  ActorsCollection.registerSheet("lore-and-legacy", LoreAndLegacyVehiculeSheet, { 
    types: ["vehicule"], 
    makeDefault: true,
    label: "Fiche Véhicule"
  });

  // Enregistrer la fiche personnalisée pour tous les types d'Items
  ItemsCollection.unregisterSheet("core", BaseItemSheet);
  ItemsCollection.registerSheet("lore-and-legacy", LoreAndLegacyItemSheet, {
    makeDefault: true,
    label: "Fiche Lore & Legacy"
  });

  // 5. CRÉATION DE L'OPTION DANS LE MENU FOUNDRY POUR L'INITIATIVE ALÉATOIRE (+1D6)
  game.settings.register("lore-and-legacy", "initiativeD6", {
    name: "Règle Optionnelle : Initiative Aléatoire (+1D6)",
    hint: "Si cette case est cochée, un D6 sera lancé et ajouté à la Rapidité lors des jets d'initiative dans le Combat Tracker.",
    scope: "world",      // Option globale pour la partie, réservée au MJ
    config: true,        // Rend l'option visible dans l'interface de Configuration
    type: Boolean,       // Format "Case à cocher"
    default: false,      // Désactivé par défaut
    onChange: value => { 
      // Si le MJ modifie l'option en pleine partie, la formule s'adapte en direct
      CONFIG.Combat.initiative.formula = value ? "@secondaires.rapidite.initiative + 1d6" : "@secondaires.rapidite.initiative";
    }
  });

  // 5.1. LECTURE DE L'OPTION POUR LE COMBAT TRACKER
  const utiliseD6 = game.settings.get("lore-and-legacy", "initiativeD6");

  CONFIG.Combat.initiative = {
    // La formule s'adapte automatiquement selon l'état de l'option au démarrage
    formula: utiliseD6 ? "@secondaires.rapidite.initiative + 1d6" : "@secondaires.rapidite.initiative",
    decimals: 1
  };

  // 5.2. OPTIONS MJ : ACTIVATION DES 4 NOUVEAUX PEUPLES (CACHÉS PAR DÉFAUT)
  const refreshPeuplesCompendium = () => {
    for (const pack of getAllPacksForKey("peuples")) {
      if (pack?.apps?.length) {
        pack.apps.forEach(app => app.render?.({ force: false }));
      }
    }
  };

  for (const cfg of Object.values(PEUPLES_OPTIONNELS)) {
    game.settings.register("lore-and-legacy", cfg.settingKey, {
      name: cfg.settingName,
      hint: cfg.settingHint,
      scope: "world",
      config: true,
      type: Boolean,
      default: false,
      onChange: refreshPeuplesCompendium
    });
  }

  // 5.3. OPTION MJ : VISIBILITÉ DU GÉNÉRATEUR DE FRANC-LANCIER POUR LES JOUEURS
  game.settings.register("lore-and-legacy", "autoriserGenerateurJoueurs", {
    name: "Afficher le Générateur de Franc-Lancier aux joueurs",
    hint: "Rend le bouton « Créer un Franc-Lancier » visible dans l'en-tête de l'onglet Acteurs pour les joueurs (toujours visible pour le MJ).",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      ui.actors?.render?.({ force: false });
    }
  });

  // 5.4. OPTIONS MJ : LE RELAIS DES FRANCS-LANCIERS & SUIVI D'INSTANCES (sans ui.windows)
  let activeCreatorApp = null;
  let activeShopApp = null;
  let activePdfImporterApp = null;

  const refreshShopUI = () => {
    ui.compendium?.render?.({ force: false });
    ui.controls?.render?.({ reset: true });
    if (activeShopApp?.rendered) activeShopApp.render(false);
  };

  game.settings.register("lore-and-legacy", "ouvrirBoutiqueJoueurs", {
    name: "Ouvrir Le Relais des Francs-Lanciers aux joueurs",
    hint: "Rend les boutons d'accès au Relais des Francs-Lanciers visibles pour les joueurs dans la barre d'outils de gauche et dans l'en-tête des Compendiums (toujours visible pour le MJ).",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: refreshShopUI
  });

  game.settings.register("lore-and-legacy", "boutiqueAutoriserArcanotech", {
    name: "Relais des Francs-Lanciers : afficher le rayon Arcanotech",
    hint: "Autorise l'affichage du rayon Arcanotech dans Le Relais des Francs-Lanciers pour les joueurs.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: refreshShopUI
  });

  game.settings.register("lore-and-legacy", "boutiqueModificateurPrix", {
    name: "Relais des Francs-Lanciers : modificateur de prix (%)",
    hint: "Ajustement global en pourcentage appliqué aux prix du Relais des Francs-Lanciers (ex : -10 pour -10 %, 20 pour +20 %).",
    scope: "world",
    config: true,
    type: Number,
    default: 0,
    onChange: refreshShopUI
  });

  // Exposition d'une API simple (pratique aussi pour les macros)
  game.loreAndLegacy = {
    openCharacterCreator: () => {
      if (activeCreatorApp?.rendered) {
        activeCreatorApp.bringToTop();
        return activeCreatorApp;
      }
      activeCreatorApp = new LoreAndLegacyCharacterCreator();
      activeCreatorApp.render(true);
      return activeCreatorApp;
    },
    openShop: (actor = null) => {
      const isGM = Boolean(game.user?.isGM);
      let openForPlayers = false;
      try {
        openForPlayers = Boolean(game.settings.get("lore-and-legacy", "ouvrirBoutiqueJoueurs"));
      } catch (_e) {
        openForPlayers = false;
      }
      if (!isGM && !openForPlayers) {
        ui.notifications.warn("Le Relais des Francs-Lanciers est actuellement fermé par le MJ.");
        return null;
      }
      if (activeShopApp?.rendered) {
        if (actor?.id) activeShopApp.state.actorId = actor.id;
        activeShopApp.render(true);
        activeShopApp.bringToTop();
        return activeShopApp;
      }
      activeShopApp = new LoreAndLegacyShop({ actor });
      activeShopApp.render(true);
      return activeShopApp;
    },
    openPdfImporter: () => {
      if (!game.user?.isGM) {
        ui.notifications.warn("L'importateur PDF est réservé au Meneur de Jeu.");
        return null;
      }
      if (activePdfImporterApp?.rendered) {
        activePdfImporterApp.bringToTop();
        return activePdfImporterApp;
      }
      activePdfImporterApp = new LoreAndLegacyPdfImporter();
      activePdfImporterApp.render(true);
      return activePdfImporterApp;
    }
  };

});

/**
 * Déduit un coût en PM sur un acteur (délègue à deductPMWithHealthFallback).
 */
async function applyRitualPMDeduction(actor, costPM) {
  return deductPMWithHealthFallback(actor, costPM);
}

Hooks.once("ready", () => {
  if (!game.socket) return;

  game.socket.on("system.lore-and-legacy", async (payload) => {
    if (!payload || !payload.type) return;

    // 1. Déduction des PM des autres participants exécutée une seule fois par le MJ actif
    if (payload.type === "ritualSpendPM") {
      const activeGM = game.users.activeGM || game.users.find(u => u.isGM && u.active);
      if (game.user.isGM && activeGM?.id === game.user.id) {
        for (const entry of (payload.participants || [])) {
          const targetActor = game.actors.get(entry.actorId);
          if (!targetActor || Number(entry.costPM) <= 0) continue;
          await applyRitualPMDeduction(targetActor, Number(entry.costPM));
        }
      }

      // Notification visuelle en direct pour chaque joueur propriétaire d'un participant
      if (game.user.id !== payload.casterUserId) {
        for (const entry of (payload.participants || [])) {
          const targetActor = game.actors.get(entry.actorId);
          if (targetActor?.isOwner && !game.user.isGM) {
            ui.notifications.info(
              `✨ Rituel "${payload.spellName}" lancé par ${payload.casterName} : ${entry.costPM} PM prélevés sur ${targetActor.name}.`
            );
          }
        }
      }
    }

    // 2. Notification simple lorsque le MJ a déjà débité les fiches directement
    if (payload.type === "ritualNotify" && game.user.id !== payload.casterUserId) {
      for (const entry of (payload.participants || [])) {
        const targetActor = game.actors.get(entry.actorId);
        if (targetActor?.isOwner && !game.user.isGM) {
          ui.notifications.info(
            `✨ Rituel "${payload.spellName}" lancé par ${payload.casterName} : ${entry.costPM} PM prélevés sur ${targetActor.name}.`
          );
        }
      }
    }
  });
});

Hooks.on("updateActor", async (actor, changed, options, userId) => {
  if (game.user.id !== userId) return;
  if (actor.type !== "personnage" && actor.type !== "pnj") return;

  const expanded = foundry.utils.expandObject(changed);
  const pvChanged = expanded.system?.secondaires?.pv?.value !== undefined;
  const rdcChanged = expanded.system?.secondaires?.rdc?.value !== undefined;

  if (pvChanged || rdcChanged) {
    const currentPV = Number(actor.system.secondaires?.pv?.value ?? 0);
    const currentRDC = Number(actor.system.secondaires?.rdc?.value ?? 0);
    const rdcMax = Number(actor.system.secondaires?.rdc?.max ?? 0);
    const rdcDamaged = currentRDC > 0 && rdcMax > 0 && currentRDC < rdcMax;

    const incVal = (currentPV <= 0 && currentRDC > 0 && (currentPV < 0 || rdcDamaged));
    const hcVal = (currentPV === 0 && currentRDC > 0 && !incVal);
    const ecVal = (currentPV <= 0 && currentRDC <= 0);

    const etats = actor.system.status?.etats || {};
    const updates = {};

    if (etats.horsCombat !== hcVal) updates["system.status.etats.horsCombat"] = hcVal;
    if (etats.inconscient !== incVal) updates["system.status.etats.inconscient"] = incVal;
    if (etats.etatCritique !== ecVal) updates["system.status.etats.etatCritique"] = ecVal;

    // Check if the user manually overrode these statuses in this exact update
    if (expanded.system?.status?.etats?.horsCombat !== undefined) delete updates["system.status.etats.horsCombat"];
    if (expanded.system?.status?.etats?.inconscient !== undefined) delete updates["system.status.etats.inconscient"];
    if (expanded.system?.status?.etats?.etatCritique !== undefined) delete updates["system.status.etats.etatCritique"];

    if (Object.keys(updates).length > 0) {
      await actor.update(updates);
    }
  }

  if (expanded.system?.status?.poisons !== undefined) {
    const isPoisoned = Object.values(actor.system.status.poisons).some(v => v === true);
    if (actor.statuses.has("poison") !== isPoisoned) {
      await actor.toggleStatusEffect("poison", { active: isPoisoned });
    }
  }

  if (expanded.system?.status?.maladies !== undefined) {
    const isDiseased = Object.values(actor.system.status.maladies).some(v => v === true);
    if (actor.statuses.has("disease") !== isDiseased) {
      await actor.toggleStatusEffect("disease", { active: isDiseased });
    }
  }
});

Hooks.on("createActiveEffect", async (effect, options, userId) => {
  if (game.user.id !== userId) return;
  if (!effect.parent || !(effect.parent instanceof Actor)) return;
  
  const actor = effect.parent;
  if (actor.type !== "personnage" && actor.type !== "pnj") return;

  const updates = {};
  const hasStatus = (id) => Boolean(effect.statuses?.has(id));
  const poisons = actor.system.status?.poisons || {};

  // Ne pas persister en base un état automatiquement induit par un poison actif (évite l'état « collant » après guérison)
  if (hasStatus("stun") && !poisons.encrouteur) updates["system.status.etats.immobilise"] = true;
  if (hasStatus("paralysis") && !poisons.pointmort) updates["system.status.etats.paralyse"] = true;
  if (hasStatus("prone")) updates["system.status.etats.renverse"] = true;
  if (hasStatus("dead")) updates["system.status.etats.etatCritique"] = true;

  if (Object.keys(updates).length > 0) {
    await actor.update(updates);
  }
});

Hooks.on("deleteActiveEffect", async (effect, options, userId) => {
  if (game.user.id !== userId) return;
  if (!effect.parent || !(effect.parent instanceof Actor)) return;
  
  const actor = effect.parent;
  if (actor.type !== "personnage" && actor.type !== "pnj") return;

  const updates = {};
  const hasStatus = (id) => Boolean(effect.statuses?.has(id));

  if (hasStatus("stun")) updates["system.status.etats.immobilise"] = false;
  if (hasStatus("paralysis")) updates["system.status.etats.paralyse"] = false;
  if (hasStatus("prone")) updates["system.status.etats.renverse"] = false;
  if (hasStatus("dead")) updates["system.status.etats.etatCritique"] = false;
  if (hasStatus("unconscious")) {
    updates["system.status.etats.inconscient"] = false;
    updates["system.status.etats.horsCombat"] = false;
  }

  if (Object.keys(updates).length > 0) {
    await actor.update(updates);
  }
});

Hooks.on("preCreateToken", (tokenDocument, tokenData, options, userId) => {
  // On ne le fait que si le token n'est pas lié (PNJ/Monstre classique) et si c'est nous qui le créons
  if (tokenDocument.actorLink === false && userId === game.userId) {
    const actor = tokenDocument.actor;
    if (actor && actor.type === "pnj") {
      // On prépare les valeurs actuelles pour qu'elles soient égales au Max
      const deltaUpdate = {
        system: {
          secondaires: {
            pv: { value: actor.system.secondaires.pv.max || 0 },
            pm: { value: actor.system.secondaires.pm.max || 0 },
            rdc: { value: actor.system.secondaires.rdc.max || 0 }
          }
        }
      };
      tokenDocument.updateSource({ delta: deltaUpdate });
    }
  }
});

// --- INTÉGRATION AVEC LE MODULE DICE SO NICE! ---
Hooks.once("diceSoNiceReady", (dice3d) => {
  // Création du thème visuel pour le Dé de Fortune (Vert)
  dice3d.addColorset({
    name: "fortune",
    description: "Dé de Fortune",
    category: "Lore & Legacy",
    foreground: "#ffffff",
    background: "#2a7b36",
    outline: "#2a7b36",
    edge: "#2a7b36"
  });

  // Création du thème visuel pour le Dé d'Adversité (Rouge)
  dice3d.addColorset({
    name: "adversite",
    description: "Dé d'Adversité",
    category: "Lore & Legacy",
    foreground: "#ffffff",
    background: "#b32424",
    outline: "#b32424",
    edge: "#b32424"
  });
});

Hooks.on("renderChatMessageHTML", (message, html) => {
  
  // 1. Dégâts d'Arme (Ciblé)
  const dmgBtns = html.querySelectorAll(".lnl-damage-roll");
  dmgBtns.forEach(btn => {
    btn.addEventListener("click", async event => {
      event.preventDefault();
      const button = event.currentTarget;
      const actor = await fromUuid(button.dataset.actorUuid);
      if (!actor?.isOwner) return;

      await actor.rollArmeDegats(
        button.dataset.itemId,
        decodeURIComponent(button.dataset.targetName),
        button.dataset.degree,
        Number(button.dataset.multiplier),
        button.dataset.targetUuid
      );
      button.disabled = true; // Empêche le double-clic
    });
  });

  // 2. Dégâts d'Arme (Manuel sans cible)
  const manualDmgBtns = html.querySelectorAll(".lnl-manual-damage-roll");
  manualDmgBtns.forEach(btn => {
    btn.addEventListener("click", async event => {
      event.preventDefault();
      const button = event.currentTarget;
      const actor = await fromUuid(button.dataset.actorUuid);
      if (!actor?.isOwner) return;

      await actor.promptManualDamage(button.dataset.itemId);
    });
  });

  // 3. Dégâts de Sortilège (Ciblé)
  const sortDmgBtns = html.querySelectorAll(".lnl-sort-damage-roll");
  sortDmgBtns.forEach(btn => {
    btn.addEventListener("click", async event => {
      event.preventDefault();
      const button = event.currentTarget;
      const actor = await fromUuid(button.dataset.actorUuid);
      if (!actor?.isOwner) return;

      await actor.rollSortilegeDegats(
        button.dataset.itemId,
        decodeURIComponent(button.dataset.targetName),
        button.dataset.degree,
        Number(button.dataset.multiplier),
        button.dataset.targetUuid
      );
      button.disabled = true;
    });
  });

  // 4. Dégâts de Sortilège (Manuel sans cible)
  const manualSortBtns = html.querySelectorAll(".lnl-manual-sort-damage-roll");
  manualSortBtns.forEach(btn => {
    btn.addEventListener("click", async event => {
      event.preventDefault();
      const button = event.currentTarget;
      const actor = await fromUuid(button.dataset.actorUuid);
      if (!actor?.isOwner) return;

      await actor.promptManualSortilegeDamage(button.dataset.itemId);
    });
  });

  // 5. Application des dégâts (Réservé au MJ)
  const applyDamageBtns = html.querySelectorAll(".lnl-apply-damage");
  applyDamageBtns.forEach(btn => {
    if (!game.user.isGM) {
      btn.style.display = "none";
      return;
    }

    btn.addEventListener("click", async event => {
      event.preventDefault();
      const button = event.currentTarget;
      const doc = await fromUuid(button.dataset.targetUuid);
      const targetActor = doc instanceof Actor ? doc : doc?.actor;
      if (!targetActor) return;

      const damage = Number(button.dataset.damage) || 0;
      const currentPV = Number(targetActor.system.secondaires?.pv?.value) || 0;
      const currentRDC = Number(targetActor.system.secondaires?.rdc?.value) || 0;
      
      let newPV = currentPV;
      let newRDC = currentRDC;
      let isCritical = false;

      if (damage <= currentPV) {
        newPV -= damage;
      } else {
        const remainder = damage - currentPV;
        newPV = 0;
        if (remainder <= currentRDC) {
          newRDC -= remainder;
        } else {
          newRDC = 0;
          isCritical = true;
        }
      }

      await targetActor.update({ 
        "system.secondaires.pv.value": newPV,
        "system.secondaires.rdc.value": newRDC
      });
      
      const safeName = foundry.utils.escapeHTML(targetActor.name);
      let publicMessage = `<div class="lnl-chat-card">⚔️ <b>${safeName}</b> encaisse <b>${damage}</b> dégâts !`;
      if (isCritical) {
        publicMessage += `<div class="lnl-chat-result" style="background: var(--lnl-danger); color: #fff; text-transform: uppercase;">🚨 ÉTAT CRITIQUE (Aux portes de la mort) 🚨</div>`;
      }
      publicMessage += `</div>`;

      // Message public
      ChatMessage.create({
        content: publicMessage,
        speaker: ChatMessage.getSpeaker({ user: game.user })
      });
      
      // Chuchotement au MJ pour le suivi exact
      ChatMessage.create({
        content: `<span style="color:#555;"><i>Suivi MJ : ${safeName} a désormais ${newPV} PV et ${newRDC} RDC.</i></span>`,
        whisper: ChatMessage.getWhisperRecipients("GM")
      });
      
      button.disabled = true;
    });
  });

  // 6. Contribution manuelle de PM à un Rituel (fallback si aucun MJ n'était connecté)
  const ritualPayBtns = html.querySelectorAll(".lnl-ritual-pay-pm");
  ritualPayBtns.forEach(btn => {
    btn.addEventListener("click", async event => {
      event.preventDefault();
      const button = event.currentTarget;
      const actor = button.dataset.actorUuid
        ? await fromUuid(button.dataset.actorUuid)
        : game.actors.get(button.dataset.actorId);
      if (!actor?.isOwner) {
        ui.notifications.warn("Seul le propriétaire de ce personnage ou le MJ peut débiter ses PM.");
        return;
      }
      const costPM = Number(button.dataset.costPm) || 0;
      const res = await applyRitualPMDeduction(actor, costPM);
      ui.notifications.info(`✨ ${actor.name} a contribué ${res.summary} au rituel.`);
      button.disabled = true;
      button.innerHTML = `<i class="fas fa-check"></i> ${res.summary} débités`;
    });
  });

  // 7. Application d'un effet d'Enchantement d'arme sur une cible (Bouton MJ)
  const applyEnchantBtns = html.querySelectorAll(".lnl-apply-enchant-effect");
  applyEnchantBtns.forEach(btn => {
    if (!game.user.isGM) {
      btn.style.display = "none";
      return;
    }

    btn.addEventListener("click", async event => {
      event.preventDefault();
      const button = event.currentTarget;
      const doc = await fromUuid(button.dataset.targetUuid);
      const targetActor = doc instanceof Actor ? doc : doc?.actor;
      const enchantKey = button.dataset.enchant;
      const cfg = getEnchantementArme(enchantKey);
      if (!targetActor || !cfg) return;

      const effRes = await applyWeaponEnchantmentOnTarget(targetActor, enchantKey);
      if (effRes.blockedBy) {
        ui.notifications.info(`🛡️ ${targetActor.name} est protégé par ${effRes.blockedBy} !`);
        button.disabled = true;
        button.innerHTML = `<i class="fas fa-shield-alt"></i> Bloqué (${effRes.blockedBy})`;
      } else if (effRes.applied) {
        ui.notifications.info(`${cfg.icon} ${cfg.label} appliqué à ${targetActor.name} (${cfg.targetEffect?.label}).`);
        button.disabled = true;
        button.innerHTML = `<i class="fas fa-check"></i> ${cfg.label} appliqué`;
      }
    });
  });

});

Hooks.on("preUpdateToken", (tokenDocument, updateData, options, userId) => {
  // On ne vérifie que pour l'utilisateur qui fait l'action
  if (userId !== game.userId) return;

  // On vérifie si c'est un déplacement (modification de X ou Y)
  if (updateData.x !== undefined || updateData.y !== undefined) {
    
    // Règle : Le MJ peut contourner le blocage
    if (game.user.isGM) return true;

    const actor = tokenDocument.actor;
    if (!actor || !actor.system?.status?.etats) return true;

    const etats = actor.system.status.etats;
    const antiImmobilisation = hasEquippedArmorEnchantment(actor, "energetique");
    const isBlocked = (etats.immobilise && !antiImmobilisation) || etats.paralyse || etats.renverse || etats.horsCombat || etats.inconscient || etats.etatCritique;

    if (isBlocked) {
      ui.notifications.warn(`Déplacement impossible : ${actor.name} est sous l'effet d'un état bloquant (Immobilisé, Paralysé, Renversé, Inconscient, etc.) !`);
      return false; // Annule la mise à jour
    }
  }
  return true;
});

// --- MASQUAGE DES PEUPLES OPTIONNELS DANS LE COMPENDIUM (v12–v14) ---
function filterPeuplesCompendiumDOM(app, htmlOrElement) {
  const collection = app?.collection || app?.metadata || app?.options?.collection;
  const packId = typeof collection === "string"
    ? collection
    : (collection?.collection || collection?.id || "");
  if (!isPackCollectionForKey(packId, "peuples")) return;

  const root = htmlOrElement instanceof HTMLElement ? htmlOrElement : htmlOrElement?.[0];
  if (!root) return;

  const items = root.querySelectorAll("li.directory-item, li.entry");
  items.forEach((li) => {
    const labelEl = li.querySelector(".entry-name, .document-name, a");
    const nameText = labelEl?.textContent || "";
    const optKey = detectPeupleOptionnelKey(nameText);
    if (!optKey) return;

    const unlocked = isPeupleOptionnelUnlocked(optKey);
    if (!unlocked) {
      if (!game.user.isGM) {
        li.style.display = "none";
      } else if (labelEl && !labelEl.querySelector(".lnl-peuple-hidden-tag")) {
        const badge = document.createElement("span");
        badge.className = "lnl-peuple-hidden-tag";
        badge.textContent = " (masqué)";
        badge.style.cssText = "font-size: 10px; color: #b36224; font-style: italic; font-weight: normal;";
        labelEl.appendChild(badge);
      }
    }
  });
}

Hooks.on("renderCompendium", filterPeuplesCompendiumDOM);
Hooks.on("renderCompendiumApplication", filterPeuplesCompendiumDOM);

// --- BALISE "Base" DANS LE COMPENDIUM COMPOSANTS (CRÉATION LOGIDROÏDE, COMPAGNON P. 30) ---
function decorateComposantsCompendiumDOM(app, htmlOrElement) {
  const collection = app?.collection || app?.metadata || app?.options?.collection;
  const packId = typeof collection === "string"
    ? collection
    : (collection?.collection || collection?.id || "");
  if (!isPackCollectionForKey(packId, "composants")) return;

  const root = htmlOrElement instanceof HTMLElement ? htmlOrElement : htmlOrElement?.[0];
  if (!root) return;

  const items = root.querySelectorAll("li.directory-item, li.entry");
  items.forEach((li) => {
    const labelEl = li.querySelector(".entry-name, .document-name, a");
    if (!labelEl || labelEl.querySelector(".lnl-composant-base-tag")) return;

    const nameText = labelEl.textContent || "";
    if (!isLogidroideCreationComposant(nameText)) return;

    const badge = document.createElement("span");
    badge.className = "lnl-composant-base-tag";
    badge.textContent = "Base";
    badge.title = "Disponible à la création d'un Logidroïde (Compagnon p. 30)";
    badge.style.cssText = [
      "display: inline-block",
      "margin-left: 6px",
      "padding: 1px 5px",
      "font-size: 10px",
      "line-height: 1.2",
      "font-weight: bold",
      "color: #ffffff",
      "background: #1f6b4a",
      "border: 1px solid #144d34",
      "border-radius: 3px",
      "vertical-align: middle"
    ].join("; ");
    labelEl.appendChild(badge);
  });
}

Hooks.on("renderCompendium", decorateComposantsCompendiumDOM);
Hooks.on("renderCompendiumApplication", decorateComposantsCompendiumDOM);

// --- BOUTON "CRÉER UN FRANC-LANCIER" DANS L'EN-TÊTE DE L'ONGLET ACTEURS (v12–v14) ---
Hooks.on("renderActorDirectory", (app, htmlOrElement) => {
  const root = htmlOrElement instanceof HTMLElement ? htmlOrElement : htmlOrElement?.[0];
  if (!root) return;

  // Supprime un éventuel bouton précédent avant ré-évaluation
  root.querySelectorAll(".lnl-open-creator-btn").forEach(el => el.remove());

  const isGM = Boolean(game.user?.isGM);
  let allowedForPlayers = false;
  try {
    allowedForPlayers = Boolean(game.settings.get("lore-and-legacy", "autoriserGenerateurJoueurs"));
  } catch (_e) {
    allowedForPlayers = false;
  }

  if (!isGM && (!allowedForPlayers || !Actor.canUserCreate(game.user))) return;

  const header = root.querySelector(".directory-header");
  if (!header) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "lnl-open-creator-btn";
  btn.innerHTML = `<i class="fas fa-user-plus"></i> Créer un Franc-Lancier`;
  btn.title = isGM
    ? "Ouvrir le Générateur de Personnage (visibilité joueurs réglable dans les options du système)"
    : "Ouvrir l'Assistant de Création de Franc-Lancier";
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    game.loreAndLegacy?.openCharacterCreator();
  });

  const actionsBar = header.querySelector(".header-actions");
  if (actionsBar && actionsBar.parentElement) {
    actionsBar.insertAdjacentElement("afterend", btn);
  } else {
    header.appendChild(btn);
  }
});

// --- BOUTON "LE RELAIS DES FRANCS-LANCIERS" DANS L'EN-TÊTE DU MENU COMPENDIUM (DROITE, v12–v14) ---
Hooks.on("renderCompendiumDirectory", (app, htmlOrElement) => {
  const root = htmlOrElement instanceof HTMLElement ? htmlOrElement : htmlOrElement?.[0];
  if (!root) return;

  root.querySelectorAll(".lnl-open-shop-btn, .lnl-open-pdf-importer-btn").forEach(el => el.remove());

  const isGM = Boolean(game.user?.isGM);
  let openForPlayers = false;
  try {
    openForPlayers = Boolean(game.settings.get("lore-and-legacy", "ouvrirBoutiqueJoueurs"));
  } catch (_e) {
    openForPlayers = false;
  }

  const header = root.querySelector(".directory-header");
  if (!header) return;

  const actionsBar = header.querySelector(".header-actions");
  const insertAfterTarget = (el) => {
    if (actionsBar && actionsBar.parentElement) {
      actionsBar.insertAdjacentElement("afterend", el);
    } else {
      header.appendChild(el);
    }
  };

  if (isGM) {
    const pdfBtn = document.createElement("button");
    pdfBtn.type = "button";
    pdfBtn.className = "lnl-open-pdf-importer-btn";
    pdfBtn.innerHTML = `<i class="fas fa-file-pdf"></i> Importer depuis PDF (MJ)`;
    pdfBtn.title = "Importer Peuples, Traits, Atouts, Capacités, Sortilèges, Équipement et Véhicules depuis vos PDF officiels";
    pdfBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      game.loreAndLegacy?.openPdfImporter();
    });
    insertAfterTarget(pdfBtn);
  }

  if (!isGM && !openForPlayers) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "lnl-open-shop-btn";
  btn.innerHTML = `<i class="fas fa-store"></i> Le Relais des Francs-Lanciers`;
  btn.title = isGM
    ? "Ouvrir Le Relais des Francs-Lanciers (ouverture joueurs réglable directement dans le relais ou les options du système)"
    : "Ouvrir Le Relais des Francs-Lanciers";
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    game.loreAndLegacy?.openShop();
  });

  insertAfterTarget(btn);
});

// --- BOUTON "LE RELAIS DES FRANCS-LANCIERS" DANS LE MENU DE GAUCHE (CONTRÔLES DE SCÈNE, v13–v14) ---
let _lastShopSceneBtnTrigger = 0;
function triggerShopFromSceneControls() {
  const now = Date.now();
  if (now - _lastShopSceneBtnTrigger < 250) return;
  _lastShopSceneBtnTrigger = now;
  game.loreAndLegacy?.openShop();
}

Hooks.on("getSceneControlButtons", (controls) => {
  const isGM = Boolean(game.user?.isGM);
  let openForPlayers = false;
  try {
    openForPlayers = Boolean(game.settings.get("lore-and-legacy", "ouvrirBoutiqueJoueurs"));
  } catch (_e) {
    openForPlayers = false;
  }
  if (!isGM && !openForPlayers) return;

  const toolName = "loreAndLegacyShop";
  const tokenControl = Array.isArray(controls)
    ? controls.find(c => c.name === "token" || c.name === "tokens")
    : (controls?.tokens || controls?.token);

  if (!tokenControl?.tools) return;

  if (Array.isArray(tokenControl.tools)) {
    if (!tokenControl.tools.some(t => t.name === toolName)) {
      tokenControl.tools.push({
        name: toolName,
        title: "Le Relais des Francs-Lanciers",
        icon: "fa-solid fa-store",
        button: true,
        visible: true,
        onChange: () => triggerShopFromSceneControls()
      });
    }
  } else {
    tokenControl.tools[toolName] = {
      name: toolName,
      title: "Le Relais des Francs-Lanciers",
      icon: "fa-solid fa-store",
      order: Object.keys(tokenControl.tools).length,
      button: true,
      visible: true,
      onChange: () => triggerShopFromSceneControls()
    };
  }
});

// Garantit que le bouton du Relais reste cliquable en v13/v14 même si aucune Scène n'est active sur le canvas
Hooks.on("renderSceneControls", (_app, htmlOrElement) => {
  const root = htmlOrElement instanceof HTMLElement ? htmlOrElement : htmlOrElement?.[0];
  if (!root) return;
  const shopBtn = root.querySelector('[data-tool="loreAndLegacyShop"]');
  if (!shopBtn || shopBtn.dataset.lnlShopBound === "1") return;
  shopBtn.dataset.lnlShopBound = "1";
  shopBtn.removeAttribute("disabled");
  shopBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    triggerShopFromSceneControls();
  });
});
