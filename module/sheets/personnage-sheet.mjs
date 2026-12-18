import {
  PEUPLES_OPTIONNELS,
  detectPeupleOptionnelKey,
  isPeupleOptionnelUnlocked,
  LOGIDROIDE_ARMATURES,
  LOGIDROIDE_FONCTIONS,
  LOGIDROIDE_FORBIDDEN_TRAITS,
  LOGIDROIDE_FORBIDDEN_CAPACITES
} from "../config/peuples-config.mjs";
import {
  EXCLUSIVE_TRAIT_PAIRS,
  TRAIT_PEUPLE_CREATION_RULES
} from "../config/creation-config.mjs";
import { getEnchantementArme, getEnchantementArmure } from "../config/enchantements-config.mjs";
import {
  SYSTEM_ID,
  normalizeText,
  stripHtml,
  ATTRIBUT_LABELS,
  isWeaponItem,
  getWeaponEquipOrder,
  sortEquippedWeapons,
  normalizeTraitUuid
} from "../helpers/text-utils.mjs";
import { resolveSystemPack } from "../helpers/packs-utils.mjs";
import {
  getDialogRoot,
  promptAmplificateurAttribut,
  promptHandicapAttribut,
  promptBogueCapacites,
  promptTraitPrecision,
  TRAIT_PRECISION_CONFIGS,
  promptExpertiseCapacite,
  promptVolitionTrait
} from "../helpers/prompts.mjs";
import { BaseLoreAndLegacyActorSheet } from "./base-actor-sheet.mjs";

const REPEATABLE_TRAIT_KEYS = [
  "implant bionique",
  "addiction",
  "obsession",
  "phobie",
  "handicap",
  "bogue"
];

export class LoreAndLegacyActorSheet extends BaseLoreAndLegacyActorSheet {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor"],
      template: "systems/lore-and-legacy/templates/actor/actor-personnage-sheet.html",
      width: 760,
      height: 860,
      dragDrop: [{ dragSelector: ".item", dropSelector: ".window-content" }],
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "actions" }]
    });
  }

  /**
   * Intercepte le glisser-déposer des Objets (Items) sur la fiche PJ.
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
  async getData() {
    const context = await super.getData();
    context.system = this.actor.system;
    context.defenseTotaleActive = this.actor.getFlag(SYSTEM_ID, "defenseTotale") ?? false;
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
    const armes = [];
    const armures = [];
    const consommables = [];
    const materiels = [];
    const divers = [];
    const logidroideComposants = [];
    const sortileges = [];
    const invocations = [];
    const attributs = this.actor.system.attributs;

    for (const item of this.actor.items) {
      const itemData = item.toObject(false);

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
      } else if (item.type === "invocation") {
        invocations.push(itemData);
      } else if (item.type === "trait") {
        itemData.plainDescription = stripHtml(item.system.description);
        traits.push(itemData);
      } else if (item.type === "atout") {
        const attrLabel = ATTRIBUT_LABELS[item.system.attribut] || item.system.attribut || "";
        const plainDesc = stripHtml(item.system.description);
        itemData.tooltip = [attrLabel ? `[${attrLabel}]` : "", plainDesc].filter(Boolean).join(" ");
        atouts.push(itemData);
      } else if (item.type === "arme") {
        itemData.typeArmeLabel = item.system.typeArme === "distance" ? "Distance" : item.system.typeArme === "jet" ? "Jet" : "Mêlée";
        itemData.porteeAffichee = (item.system.typeArme === "distance" || item.system.typeArme === "jet")
          ? (item.system.portee || "0")
          : "Mêlée";

        const ench = getEnchantementArme(item.system.enchantement);
        if (ench) {
          itemData.enchantementLabel = ench.label;
          itemData.enchantementIcon = ench.icon;
          itemData.enchantementTitle = `${ench.label} (Rareté ${ench.rarete}) : ${ench.short}`;
          itemData.isAdamantin = ench.key === "adamantin";
        }
        armes.push(itemData);
      } else if (item.type === "arcanotech") {
        if (["armeMelee", "armeTir", "armeJet"].includes(item.system.sousType)) {
          itemData.name = `${itemData.name} (Arcanotech)`;
          itemData.typeArmeLabel = item.system.sousType === "armeTir" ? "Distance" : item.system.sousType === "armeJet" ? "Jet" : "Mêlée";
          itemData.porteeAffichee = (item.system.sousType === "armeTir" || item.system.sousType === "armeJet")
            ? (item.system.portee || "0")
            : "Mêlée";
          armes.push(itemData);
        } else {
          itemData.effetTooltip = stripHtml(item.system.effet || item.system.description);
          divers.push(itemData);
        }
      } else if (item.type === "armure") {
        const categories = { legere: "Armures", lourde: "Armures", bouclier: "Bouclier", accessoire: "Accessoire" };
        itemData.categorieArmure = categories[item.system.type] || categories.legere;

        const enchArm = item.system.type === "accessoire" ? null : getEnchantementArmure(item.system.enchantement);
        if (enchArm) {
          itemData.enchantementLabel = enchArm.label;
          itemData.enchantementIcon = enchArm.icon;
          itemData.enchantementTitle = `${enchArm.label} (Rareté ${enchArm.rarete}) : ${enchArm.short}`;
        }
        armures.push(itemData);
      } else if (item.type === "consommable") {
        consommables.push(itemData);
      } else if (item.type === "materiel") {
        materiels.push(itemData);
      } else if (item.type === "composant") {
        itemData.effetTooltip = stripHtml(item.system.effet || item.system.description);
        if (this.actor.isLogidroide) logidroideComposants.push(itemData);
        else divers.push(itemData);
      } else if (item.type === "sortilege") {
        sortileges.push(itemData);
      }
    }

    context.capacites = capacities.sort((a, b) => a.name.localeCompare(b.name));
    context.traits = traits.sort((a, b) => a.name.localeCompare(b.name));
    context.atouts = atouts.sort((a, b) => a.name.localeCompare(b.name));

    const categoryOrder = ["Armures", "Bouclier", "Accessoire"];
    context.armures = armures.sort((a, b) =>
      categoryOrder.indexOf(a.categorieArmure) - categoryOrder.indexOf(b.categorieArmure) || a.name.localeCompare(b.name)
    );
    context.armures.forEach((arm, index, liste) => {
      arm.afficherCategorie = index === 0 || arm.categorieArmure !== liste[index - 1].categorieArmure;
    });

    // Tri des armes : équipées par ordre d'équipement, puis rangées par ordre alphabétique
    armes.sort((a, b) => {
      if (a.system.equipe !== b.system.equipe) return b.system.equipe ? 1 : -1;
      if (a.system.equipe && b.system.equipe) {
        const diff = getWeaponEquipOrder(a) - getWeaponEquipOrder(b);
        if (diff !== 0) return diff;
      }
      return a.name.localeCompare(b.name);
    });

    const hasAmbidextre = this.actor.items.some(i =>
      i.type === "trait" && normalizeText(i.name).includes("ambidextre")
    );

    let eqCount = 0;
    armes.forEach((arme, index, liste) => {
      if (arme.system.equipe) {
        eqCount++;
        arme.categorieArme = eqCount === 1 ? "Arme Principale" : "Arme Secondaire";
        arme.canSwapHands = eqCount === 2;
        arme.ambidextreFreeOffhand = Boolean(hasAmbidextre && eqCount >= 2 && arme.system.mains !== "2M");
      } else {
        arme.categorieArme = "Armes rangées (Non équipées)";
        arme.canSwapHands = false;
        arme.ambidextreFreeOffhand = false;
      }
      arme.afficherCategorie = index === 0 || arme.categorieArme !== liste[index - 1].categorieArme;
    });

    context.armes = armes;
    context.consommables = consommables.sort((a, b) => a.name.localeCompare(b.name));
    context.materiels = materiels.sort((a, b) => a.name.localeCompare(b.name));
    context.divers = divers.sort((a, b) => a.name.localeCompare(b.name));
    context.logidroideComposants = logidroideComposants.sort((a, b) => a.name.localeCompare(b.name));
    context.sortileges = sortileges.sort((a, b) => a.name.localeCompare(b.name));
    context.invocations = invocations.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Intercepte la création finale des objets déposés sur une fiche PJ.
   * @override
   */
  async _onDropItemCreate(itemData) {
    let itemsToCreate = Array.isArray(itemData)
      ? foundry.utils.deepClone(itemData)
      : [foundry.utils.deepClone(itemData)];
    const extraItems = [];
    const volitionTraitsToHeal = [];
    const isLogidroide = Boolean(this.actor.isLogidroide);

    // 1. Blocage des Traits Spéciaux (réservés aux PNJ)
    if (itemsToCreate.some(data => data.type === "traitSpecial")) {
      ui.notifications.warn("Les Traits Spéciaux sont réservés aux PNJ.");
      itemsToCreate = itemsToCreate.filter(data => data.type !== "traitSpecial");
      if (!itemsToCreate.length) return;
    }

    // 2. Blocage de l'ancienne Capacité Ambidextrie + Capacités interdites aux Logidroïdes
    const allowedCapas = [];
    for (const data of itemsToCreate) {
      if (data.type === "capacite") {
        const cNorm = normalizeText(data.name);
        if (cNorm.includes("ambidextrie")) {
          ui.notifications.warn("La Capacité « Ambidextrie » a été remplacée par le Trait « Ambidextre » (Compagnon du Franc-Lancier p. 41).");
          continue;
        }
        if (isLogidroide && LOGIDROIDE_FORBIDDEN_CAPACITES.some(k => cNorm === k || cNorm.includes(k))) {
          ui.notifications.warn(`Impossible d'ajouter "${data.name}" : cette Capacité est interdite aux Logidroïdes (Compagnon p. 29).`);
          continue;
        }
      }
      allowedCapas.push(data);
    }
    itemsToCreate = allowedCapas;
    if (!itemsToCreate.length) return;

    // 3. Règles d'acquisition des Atouts (doublons + restrictions Logidroïde + emplacements)
    const normalizeAtoutKey = (name) => {
      const n = normalizeText(name);
      if (n.startsWith("expertise")) return "expertise";
      if (n.startsWith("volition")) return "volition";
      return n;
    };
    const existingAtoutNames = new Set(
      this.actor.items.filter(i => i.type === "atout").map(i => normalizeAtoutKey(i.name))
    );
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
        if (key.includes("bon nageur") && isLogidroide) {
          ui.notifications.warn(`Impossible d'ajouter "${data.name}" : cet Atout ne peut pas être appris par un Logidroïde.`);
          continue;
        }
        if (atoutsSlots) {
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

    // 4. Règles des Traits (doublons non répétables, restrictions de Peuple, paires exclusives)
    const existingTraits = this.actor.items
      .filter(i => i.type === "trait")
      .map(i => ({ name: i.name, norm: normalizeText(i.name) }));

    const peupleItem = this.actor.items.find(i => i.type === "peuple");
    const peupleDisplay = peupleItem?.name || "Aucun";
    const peupleNorm = normalizeText(peupleItem?.name || "");
    const hasPeuple = Boolean(peupleNorm && peupleNorm !== "aucun");
    const matchPeupleKey = (key) => (key === "logidroide" && isLogidroide) || (hasPeuple && peupleNorm.includes(key));

    const filteredTraits = [];
    for (const data of itemsToCreate) {
      if (data.type === "trait") {
        const newNorm = normalizeText(data.name);
        let blockedReason = null;

        // Doublon exact (hors Traits répétables comme Implant bionique, Phobie, etc.)
        const isRepeatable = REPEATABLE_TRAIT_KEYS.some(r => newNorm.includes(r));
        if (!isRepeatable && existingTraits.some(t => t.norm === newNorm)) {
          blockedReason = "ce Trait est déjà présent sur cette fiche";
        }

        // Cas spécial : Électronique (Logidroïdes OU >= 2 Implants bioniques)
        if (!blockedReason && newNorm.includes("electronique")) {
          const nbImplants = existingTraits.filter(t => t.norm.includes("implant bionique")).length;
          if (!isLogidroide && nbImplants < 2) {
            blockedReason = `ce Trait est réservé aux Logidroïdes ou aux personnages possédant au moins 2 Implants bioniques (actuellement : ${nbImplants})`;
          }
        }

        // Liste complète des 29 Traits interdits aux Logidroïdes (Compagnon p. 29)
        if (!blockedReason && isLogidroide) {
          if (LOGIDROIDE_FORBIDDEN_TRAITS.some(k => newNorm === k || newNorm.includes(k))) {
            blockedReason = `ce Trait est interdit aux Logidroïdes (peuple actuel : ${peupleDisplay})`;
          }
        }

        // Restrictions de Peuple partagées (hors règles strictement limitées à la création)
        if (!blockedReason) {
          for (const rule of TRAIT_PEUPLE_CREATION_RULES) {
            if (rule.creationOnly || !rule.test(newNorm)) continue;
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

        // Paires mutuellement exclusives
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

    // 5. Configuration interactive (Handicap, Bogué, Précisions, Expertise, Volition, Amplificateur d'Attribut)
    const configuredItems = [];
    for (const data of itemsToCreate) {
      if (data.type === "trait") {
        const tNorm = normalizeText(data.name);

        if (
          tNorm.includes("handicap") &&
          !/(caractere|discernement|maitrise|prestance|robustesse|vigueur)/.test(tNorm) &&
          !data.flags?.[SYSTEM_ID]?.handicapAttribut
        ) {
          const choice = await promptHandicapAttribut();
          if (!choice) continue;
          data.name = `Handicap (${choice.label})`;
          data.flags = foundry.utils.mergeObject(data.flags || {}, {
            [SYSTEM_ID]: { handicapAttribut: choice.key }
          });
        } else if (
          tNorm.includes("bogue") &&
          !data.flags?.[SYSTEM_ID]?.bogueFortune &&
          !/▲.*▼/.test(data.name || "")
        ) {
          const choice = await promptBogueCapacites();
          if (!choice) continue;
          data.name = `Bogué (${choice.fortune} ▲ / ${choice.adversite} ▼)`;
          data.flags = foundry.utils.mergeObject(data.flags || {}, {
            [SYSTEM_ID]: {
              bogueFortune: choice.fortune,
              bogueAdversite: choice.adversite
            }
          });
        } else if (tNorm === "addiction" || tNorm === "addiction (substance)") {
          const precision = await promptTraitPrecision(TRAIT_PRECISION_CONFIGS.addiction);
          if (precision === null) continue;
          if (precision) data.name = `Addiction (${precision})`;
        } else if (tNorm === "obsession" || tNorm === "obsession (objet)") {
          const precision = await promptTraitPrecision(TRAIT_PRECISION_CONFIGS.obsession);
          if (precision === null) continue;
          if (precision) data.name = `Obsession (${precision})`;
        } else if (tNorm === "phobie" || tNorm === "phobie (objet)") {
          const precision = await promptTraitPrecision(TRAIT_PRECISION_CONFIGS.phobie);
          if (precision === null) continue;
          if (precision) data.name = `Phobie (${precision})`;
        } else if (tNorm === "adoption interespeces") {
          const precision = await promptTraitPrecision(TRAIT_PRECISION_CONFIGS.adoption);
          if (precision === null) continue;
          if (precision) data.name = `Adoption Interespèces (${precision})`;
        }
      } else if (data.type === "atout") {
        const aNorm = normalizeText(data.name);

        if (aNorm === "expertise" && !data.flags?.[SYSTEM_ID]?.expertiseCapacite) {
          const chosenCapa = await promptExpertiseCapacite(isLogidroide);
          if (!chosenCapa) continue;
          data.name = `Expertise (${chosenCapa})`;
          data.flags = foundry.utils.mergeObject(data.flags || {}, {
            [SYSTEM_ID]: { expertiseCapacite: chosenCapa }
          });
        } else if (aNorm === "volition") {
          const soignableTraits = this.actor.items.filter(
            i => i.type === "trait" && i.system?.soignable && !i.system?.soigne
          );
          const volitionResult = await promptVolitionTrait(soignableTraits);
          if (volitionResult === null) continue;
          if (volitionResult.traitItem) {
            data.name = `Volition (${volitionResult.traitItem.name})`;
            volitionTraitsToHeal.push(volitionResult.traitItem);
          }
        }
      } else if (data.type === "composant") {
        if (isLogidroide) {
          foundry.utils.setProperty(data, "system.equipe", true);
        }
        const cNorm = normalizeText(data.name);
        const effNorm = normalizeText(data.system?.effet || "");
        if (
          cNorm.includes("amplificateur d'attribut") &&
          !/\b(caractere|discernement|maitrise|prestance|robustesse|vigueur)\b/.test(effNorm)
        ) {
          const mBonus = String(data.system?.effet || "").match(/\+\s*(\d+)/);
          const bonusVal = mBonus ? Number(mBonus[1]) : (cNorm.includes("expert") ? 3 : cNorm.includes("avance") ? 2 : 1);
          const chosenAttr = await promptAmplificateurAttribut(data.name, bonusVal);
          if (!chosenAttr) continue;
          data.name = `${data.name} — ${chosenAttr.label}`;
          foundry.utils.setProperty(data, "system.effet", `${chosenAttr.label.toUpperCase()} + ${bonusVal}`);
        }
      }
      configuredItems.push(data);
    }
    itemsToCreate = configuredItems;
    if (!itemsToCreate.length) return;

    // 6. Armes automatiques liées aux Traits (Poings d'acier, Langue préhensile)
    for (const data of itemsToCreate) {
      delete data._id;

      if (data.type === "trait" && normalizeText(data.name).includes("poings d'acier")) {
        const mainsNues = this.actor.items.find(i => i.type === "arme" && normalizeText(i.name).includes("mains nues"));
        if (mainsNues) await this.actor.deleteEmbeddedDocuments("Item", [mainsNues.id]);

        extraItems.push({
          name: "Poings d'acier",
          type: "arme",
          img: "icons/skills/melee/unarmed-punch-fist.webp",
          system: { degats: "1d8 + @attributs.vigueur.total", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
        });
      }

      if (data.type === "trait" && normalizeText(data.name).includes("langue prehensile")) {
        const hasLangueArme = this.actor.items.some(i => i.type === "arme" && normalizeText(i.name).includes("langue prehensile"))
          || extraItems.some(i => i.type === "arme" && normalizeText(i.name).includes("langue prehensile"));
        if (!hasLangueArme) {
          extraItems.push({
            name: "Langue préhensile",
            type: "arme",
            img: "icons/svg/combat.svg",
            flags: { [SYSTEM_ID]: { isRacialWeapon: true } },
            system: { degats: "1d8", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
          });
        }
      }
    }

    // 7. Gestion complète du dépôt d'un Peuple & choix de Culture
    const peupleItemData = itemsToCreate.find(i => i.type === "peuple");
    if (peupleItemData) {
      const optKey = detectPeupleOptionnelKey(peupleItemData.name, peupleItemData.system?.cleOptionnelle);
      if (optKey && !game.user.isGM && !isPeupleOptionnelUnlocked(optKey)) {
        const optLabel = PEUPLES_OPTIONNELS[optKey]?.label || peupleItemData.name;
        ui.notifications.warn(`Le peuple "${optLabel}" n'est pas activé par le MJ dans les options du système.`);
        itemsToCreate = itemsToCreate.filter(i => i !== peupleItemData);
        if (!itemsToCreate.length && !extraItems.length) return;
      } else {
        const existingPeuples = this.actor.items.filter(i => i.type === "peuple");
        let abortPeuple = false;

        if (existingPeuples.length > 0) {
          if (!game.user.isGM) {
            ui.notifications.warn("Le Peuple et la Culture ne peuvent plus être modifiés après la création. Contactez votre MJ.");
            abortPeuple = true;
          } else {
            const currentName = existingPeuples[0].name;
            const currentCult = this.actor.cultureNom ? ` (${this.actor.cultureNom})` : "";
            const confirmed = await foundry.applications.api.DialogV2.confirm({
              window: { title: "Remplacer le Peuple ?" },
              rejectClose: false,
              content: `<div class="lnl-dialog-box"><p style="margin: 0 0 6px;">Ce personnage appartient déjà au peuple <b>${foundry.utils.escapeHTML(currentName + currentCult)}</b>.</p>
                <p style="margin: 0;">Voulez-vous le remplacer par <b>${foundry.utils.escapeHTML(peupleItemData.name)}</b> ? Les Traits raciaux/linguistiques précédents seront remplacés.</p></div>`,
              yes: { icon: "fas fa-check", label: "Remplacer" },
              no: { icon: "fas fa-times", label: "Annuler", default: true }
            });
            if (!confirmed) abortPeuple = true;
          }
        }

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
          const isNewLogidroide = Boolean(
            peupleItemData.system?.estLogidroide || normalizeText(peupleItemData.name).includes("logidroide")
          );
          const existingRacialAndLangTraits = this.actor.items.filter(i =>
            i.getFlag(SYSTEM_ID, "isRacialTrait") || i.getFlag(SYSTEM_ID, "isLinguisticTrait")
          );
          const existingRacialWeapons = this.actor.items.filter(i =>
            i.type === "arme" && (
              i.getFlag(SYSTEM_ID, "isRacialWeapon") ||
              normalizeText(i.name).includes("morsure (orc)") ||
              normalizeText(i.name).includes("langue prehensile")
            )
          );
          const existingLogiCapas = !isNewLogidroide
            ? this.actor.items.filter(i => i.type === "capacite" && i.getFlag(SYSTEM_ID, "isLogidroideFunctionCapa"))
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

          const actorUpdate = { "system.culture": chosenCulture?.nom || "" };
          if (!isNewLogidroide) {
            actorUpdate["system.logidroide.armature"] = "";
            actorUpdate["system.logidroide.fonction"] = "";
          }
          await this.actor.update(actorUpdate);

          const addedTraitNamesNorm = new Set();
          const pushTraitFromRef = async (ref, flagKey) => {
            const traitDoc = await this._resolveTraitDoc(ref);
            if (!traitDoc) return;
            const normName = normalizeText(traitDoc.name);
            if (addedTraitNamesNorm.has(normName)) return;
            addedTraitNamesNorm.add(normName);

            const traitData = traitDoc.toObject();
            delete traitData._id;
            foundry.utils.setProperty(traitData, `flags.${SYSTEM_ID}.${flagKey}`, true);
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
            for (const ref of (peupleItemData.system?.traits || [])) {
              await pushTraitFromRef(ref, "isRacialTrait");
            }
          }

          // Mains nues par défaut
          const hasMainsNues = this.actor.items.some(i => normalizeText(i.name).includes("mains nues"));
          const hasPoingsAcier = this.actor.items.some(i => normalizeText(i.name).includes("poings d'acier"))
            || itemsToCreate.some(i => i.type === "trait" && normalizeText(i.name).includes("poings d'acier"));

          if (!hasMainsNues && !hasPoingsAcier) {
            extraItems.push({
              name: "Mains nues",
              type: "arme",
              img: "icons/skills/melee/unarmed-punch-fist.webp",
              system: { degats: "(1d8 + @attributs.vigueur.total) / 2", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
            });
          }

          // Morsure des Orcs
          const newPeupleNorm = normalizeText(peupleItemData.name);
          if (newPeupleNorm.includes("orc") || newPeupleNorm.includes("orque")) {
            const hasMorsure = this.actor.items.some(i => normalizeText(i.name).includes("morsure"));
            if (!hasMorsure) {
              extraItems.push({
                name: "Morsure (Orc)",
                type: "arme",
                img: "icons/creatures/abilities/mouth-teeth-human.webp",
                flags: { [SYSTEM_ID]: { isRacialWeapon: true } },
                system: { degats: "1d8 + @attributs.vigueur.total - 1", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
              });
            }
          }

          // Langue préhensile des Kéranes (si octroyée par la Culture)
          const hasLangueTrait = itemsToCreate.some(i => i.type === "trait" && normalizeText(i.name).includes("langue prehensile"));
          if (hasLangueTrait) {
            const hasLangueArme = extraItems.some(i => i.type === "arme" && normalizeText(i.name).includes("langue prehensile"));
            if (!hasLangueArme) {
              extraItems.push({
                name: "Langue préhensile",
                type: "arme",
                img: "icons/svg/combat.svg",
                flags: { [SYSTEM_ID]: { isRacialWeapon: true } },
                system: { degats: "1d8", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
              });
            }
          }
        }
      }
    }

    itemsToCreate = itemsToCreate.concat(extraItems);
    const created = await super._onDropItemCreate(itemsToCreate);

    // Appliquer Volition sur les Traits choisis uniquement après création réussie de l'Atout
    if (created && volitionTraitsToHeal.length > 0) {
      for (const traitItem of volitionTraitsToHeal) {
        await traitItem.update({ "system.soigne": true });
        ui.notifications.info(`Volition : les effets négatifs de "${traitItem.name}" ont été annulés.`);
      }
    }

    return created;
  }

  /**
   * Résout une référence de Trait (UUID ou nom) depuis le Compendium lore-and-legacy.traits ou le Monde.
   * @param {string} ref
   * @returns {Promise<Item|null>}
   */
  async _resolveTraitDoc(ref) {
    if (typeof ref !== "string" || !ref.trim()) return null;
    const raw = ref.trim();

    const normalizedUuid = normalizeTraitUuid(raw);
    if (normalizedUuid) {
      try {
        const doc = await fromUuid(normalizedUuid);
        if (doc) return doc;
      } catch (_e) {
        // Fallback par nom ci-dessous
      }
    }

    const targetNorm = normalizeText(raw);
    const pack = await resolveSystemPack("traits");
    if (pack) {
      const index = await pack.getIndex();
      let entry = index.find(e => normalizeText(e.name) === targetNorm);
      if (!entry) entry = index.find(e => normalizeText(e.name) === `${targetNorm} (trait linguistique)`);
      if (!entry) entry = index.find(e => normalizeText(e.name).startsWith(`${targetNorm} (`));
      if (entry) return pack.getDocument(entry._id);
    }

    const worldItem = game.items?.find(i => i.type === "trait" && (
      normalizeText(i.name) === targetNorm ||
      normalizeText(i.name) === `${targetNorm} (trait linguistique)`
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
      return doc ? doc.name : String(ref || "").trim();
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
        ? ` <span style="font-size: 11px; color: var(--lnl-gold-dark); font-weight: normal;">(par défaut)</span>`
        : "";
      const descHtml = ec.culture.description
        ? `<div style="font-size: 11px; color: var(--lnl-text-muted); margin-top: 2px;">${foundry.utils.escapeHTML(ec.culture.description)}</div>`
        : "";
      return `
        <label style="display: block; border: 1px solid var(--lnl-gold); border-radius: 4px; padding: 8px 10px; margin-bottom: 8px; background: var(--lnl-surface-alt); cursor: pointer;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <input type="radio" name="lnl-culture-choice" value="${ec.index}" ${checked} style="margin: 0;" />
            <strong style="font-size: 14px; color: var(--lnl-primary);">${foundry.utils.escapeHTML(ec.culture.nom)}${defTag}</strong>
          </div>
          ${descHtml}
          <div style="font-size: 12px; margin-top: 4px; color: var(--lnl-text);">
            <b>Traits :</b> ${foundry.utils.escapeHTML(ec.cultText)}<br/>
            <b>Langues :</b> ${foundry.utils.escapeHTML(ec.langText)}
          </div>
        </label>
      `;
    }).join("");

    return foundry.applications.api.DialogV2.wait({
      window: { title: `Choix de la Culture — ${peupleItemData.name}` },
      position: { width: 460 },
      rejectClose: false,
      content: `
        <div class="lnl-dialog-box">
          <p style="margin: 0 0 8px; font-size: 12px;">
            Choisissez la Culture d'origine pour votre personnage <b>${foundry.utils.escapeHTML(peupleItemData.name)}</b>.
            Les Traits culturels et linguistiques correspondants seront automatiquement ajoutés à la fiche.
          </p>
          ${cardsHtml}
        </div>
      `,
      buttons: [
        {
          action: "confirm",
          icon: "fas fa-check",
          label: "Valider la Culture",
          default: true,
          callback: (_event, button, dialog) => {
            const root = getDialogRoot(dialog, button);
            const checked = root?.querySelector('input[name="lnl-culture-choice"]:checked');
            const idx = Number(checked?.value ?? defaultIdx);
            return cultures[idx] || cultures[defaultIdx] || null;
          }
        },
        {
          action: "cancel",
          icon: "fas fa-times",
          label: "Annuler",
          callback: () => null
        }
      ]
    });
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    html.find(".capacite-roll").click(this._onRollCapacite.bind(this));
    html.find(".arme-attack-roll").click(this._onRollArme.bind(this));
    html.find(".item-use").click(this._onItemUse.bind(this));
    html.find(".inline-checkbox").change(this._onToggleCheckbox.bind(this));
    html.find(".weapon-swap-hands").click(this._onSwapWeaponHands.bind(this));
    html.find(".defense-toggle").change(this._onToggleDefenseTotale.bind(this));
    html.find(".attribut-roll").click(this._onRollAttribut.bind(this));
    html.find(".invocation-roll").click(this._onRollInvocation.bind(this));
    html.find(".roll-carline").click(this._onRollCarline.bind(this));
    html.find(".logidroide-armature-check").change(this._onSelectLogidroideArmature.bind(this));
    html.find(".logidroide-fonction-check").change(this._onSelectLogidroideFonction.bind(this));
    html.find(".logidroide-memoire-check").change(this._onToggleLogidroideMemoire.bind(this));
    html.find(".item-reload").click(this._onItemReload.bind(this));
    html.find(".item-usage-input").change(this._onItemUsageChange.bind(this));
    html.find(".item-consume").click(this._onItemConsume.bind(this));
    html.find(".action-bivouac").click(this._onActionBivouac.bind(this));
  }

  async _onItemReload(ev) {
    ev.preventDefault();
    const itemId = this._getItemId(ev);
    const item = itemId ? this.actor.items.get(itemId) : null;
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
  }

  async _onItemUsageChange(ev) {
    ev.preventDefault();
    const itemId = this._getItemId(ev);
    const item = itemId ? this.actor.items.get(itemId) : null;
    if (!item) return;

    const newValue = Number(ev.currentTarget.value) || 0;
    if (item.type === "consommable") {
      if (newValue <= 0) await item.delete();
      else await item.update({ "system.charges": newValue });
    } else if (item.type === "materiel") {
      if (newValue <= 0) await item.delete();
      else await item.update({ "system.usagesMax": newValue });
    }
  }

  async _onItemConsume(ev) {
    ev.preventDefault();
    const itemId = this._getItemId(ev);
    if (itemId) await this.actor.rollConsommable(itemId);
  }

  _onActionBivouac(ev) {
    ev.preventDefault();
    const actor = this.actor;
    const clickedItemId = this._getItemId(ev);
    const vivres = actor.items.filter(i => i.type === "consommable" && i.system.typeConsommable === "vivres");

    let optionsHtml = `<option value="rien">Rien / Jeûne (Aucun soin)</option>`;
    for (const v of vivres) {
      const qualiteTxt = v.system.qualite === "raffine" ? "Raffiné (1d8+4)" : "Ordinaire (1d8+2)";
      const charges = Number(v.system.charges ?? 1);
      const isSelected = (v.id === clickedItemId) ? "selected" : "";
      optionsHtml += `<option value="${v.id}" ${isSelected}>${foundry.utils.escapeHTML(v.name)} - ${qualiteTxt} [${charges} portion(s)]</option>`;
    }

    const dialogContent = `
      <div class="lnl-dialog-box">
        <div style="margin-bottom: 10px;">
          <label for="repas-choice" style="display: block; margin-bottom: 4px;">Repas consommé :</label>
          <select id="repas-choice" name="repasId" style="width: 100%; height: 28px;">
            ${optionsHtml}
          </select>
        </div>
        <div style="margin-bottom: 10px;">
          <label for="lieu-choice" style="display: block; margin-bottom: 4px;">Sécurité du lieu :</label>
          <select id="lieu-choice" name="lieu" style="width: 100%; height: 28px;">
            <option value="tranquille">Tranquille (Difficulté 6)</option>
            <option value="dangereux">Dangereux (Difficulté 12)</option>
          </select>
        </div>
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
          <input type="checkbox" id="passion-check" name="passion" checked />
          <span>Pratiquer sa Passion ?</span>
        </label>
      </div>
    `;

    foundry.applications.api.DialogV2.wait({
      window: { title: `Bivouac de ${actor.name}` },
      position: { width: 420 },
      rejectClose: false,
      content: dialogContent,
      buttons: [
        {
          action: "repos",
          icon: "fas fa-campground",
          label: "Se reposer",
          default: true,
          callback: async (_event, button, dialog) => {
            const root = getDialogRoot(dialog, button);
            const repasId = root?.querySelector("#repas-choice")?.value || "rien";
            const lieu = root?.querySelector("#lieu-choice")?.value || "tranquille";
            const passion = Boolean(root?.querySelector("#passion-check")?.checked);

            let chatContent = `<div class="lnl-chat-card"><div class="lnl-chat-header"><i class="fas fa-campground"></i> Bivouac de ${foundry.utils.escapeHTML(actor.name)}</div>`;

            const hasSieste = Boolean(actor._derived?.traitSieste);
            const hasGrosDormeur = Boolean(actor._derived?.traitGrosDormeur);
            const metaBonusPV = actor._derived?.traitMetabolisme ? 2 : 0;

            if (repasId !== "rien") {
              const repasItem = actor.items.get(repasId);
              if (repasItem) {
                const isRaffine = repasItem.system.qualite === "raffine";
                const formule = isRaffine ? "1d8+4" : "1d8+2";
                const repasRoll = await new Roll(formule).evaluate();
                const mult = hasSieste ? 2 : 1;
                const soinPV = (repasRoll.total * mult) + metaBonusPV;
                const soinPM = repasRoll.total * mult;

                const notes = [];
                if (hasSieste) notes.push("Expert de la Sieste ×2");
                if (metaBonusPV > 0) notes.push("Métabolisme +2 PV");
                const noteTxt = notes.length ? ` <i>(${notes.join(", ")})</i>` : "";
                const gainTxt = soinPV === soinPM
                  ? `<b>${soinPV}</b> PV et PM`
                  : `<b>${soinPV}</b> PV et <b>${soinPM}</b> PM`;

                chatContent += `<p>🍽️ <b>Repas :</b> ${foundry.utils.escapeHTML(repasItem.name)} (${isRaffine ? "Raffiné" : "Ordinaire"})<br>Gain de ${gainTxt}.${noteTxt}</p>`;

                const sec = actor.system.secondaires;
                await actor.update({
                  "system.secondaires.pv.value": Math.min(sec.pv.value + soinPV, sec.pv.max),
                  "system.secondaires.pm.value": Math.min(sec.pm.value + soinPM, sec.pm.max)
                });

                await repasRoll.toMessage({
                  speaker: ChatMessage.getSpeaker({ actor }),
                  flavor: `Soin du Bivouac (${foundry.utils.escapeHTML(repasItem.name)})`
                });

                if (!repasItem.system.illimite) {
                  const charges = Number(repasItem.system.charges ?? 1);
                  const quantite = Number(repasItem.system.quantite ?? 1);
                  if (charges > 1) await repasItem.update({ "system.charges": charges - 1 });
                  else if (quantite > 1) await repasItem.update({ "system.quantite": quantite - 1 });
                  else await repasItem.delete();
                }
              }
            } else if (hasGrosDormeur) {
              const sleepRoll = await new Roll("1d8").evaluate();
              const soinPV = sleepRoll.total + metaBonusPV;
              const sec = actor.system.secondaires;
              await actor.update({
                "system.secondaires.pv.value": Math.min(sec.pv.value + soinPV, sec.pv.max)
              });
              const metaNote = metaBonusPV > 0 ? " + Métabolisme +2 PV" : "";
              chatContent += `<p>😴 <b>Gros Dormeur (Jeûne) :</b> Gain de <b>${soinPV}</b> PV <i>(1D8${metaNote})</i>.</p>`;
              await sleepRoll.toMessage({
                speaker: ChatMessage.getSpeaker({ actor }),
                flavor: "Soin du Bivouac (Gros Dormeur)"
              });
            } else {
              chatContent += `<p>🍽️ <b>Repas :</b> Aucun (Jeûne).</p>`;
            }

            if (passion) {
              const diff = lieu === "tranquille" ? 6 : 12;
              const passionItem = actor.items.find(i => i.type === "capacite" && normalizeText(i.name).includes("passion"));
              const scorePassion = passionItem ? passionItem.system.valeur : 0;

              const passionRoll = await new Roll(`1d10 + ${scorePassion}`).evaluate();
              const reussite = passionRoll.total >= diff;

              chatContent += `<p>🎨 <b>Passion :</b> Lieu ${lieu} (Difficulté ${diff})<br>`;
              if (reussite) {
                chatContent += `<span style="color: #2b7a4b; font-weight: bold;">Réussite !</span> Restauration totale de la Fortune.</p>`;
                await actor.update({ "system.attributs.fortune.value": actor.system.attributs.fortune.total || 0 });
              } else {
                chatContent += `<span style="color: #b32424; font-weight: bold;">Échec.</span> L'esprit tourmenté, aucune Fortune n'est récupérée.</p>`;
              }

              await passionRoll.toMessage({
                speaker: ChatMessage.getSpeaker({ actor }),
                flavor: `Jet de Passion (Lieu ${lieu})`
              });
            }

            chatContent += `</div>`;
            ChatMessage.create({
              speaker: ChatMessage.getSpeaker({ actor }),
              content: chatContent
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

  async _onRollCarline(event) {
    event.preventDefault();
    await foundry.applications.api.DialogV2.wait({
      window: { title: "Jet de Résistance au Poison (Carline)" },
      position: { width: 380 },
      rejectClose: false,
      content: `
        <div class="lnl-dialog-box">
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <b>Difficulté :</b>
              <input type="number" name="difficulte" value="12" min="1" style="width: 55px; text-align: center;">
            </label>
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
              <input type="checkbox" name="fortune"/> Dé de Fortune (+1D6)
            </label>
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
              <input type="checkbox" name="adversite"/> Dé d'Adversité (-1D6)
            </label>
          </div>
        </div>
      `,
      buttons: [
        {
          action: "roll",
          icon: "fas fa-biohazard",
          label: "Lancer",
          default: true,
          callback: async (_ev, button, dialog) => {
            const root = getDialogRoot(dialog, button);
            const diff = Number(root?.querySelector('[name="difficulte"]')?.value) || 12;
            const fortune = Boolean(root?.querySelector('[name="fortune"]')?.checked);
            const adversite = Boolean(root?.querySelector('[name="adversite"]')?.checked);
            await this.actor.rollCarline(diff, { fortune, adversite });
          }
        },
        { action: "cancel", icon: "fas fa-times", label: "Annuler" }
      ]
    });
  }

  async _onRollInvocation(event) {
    event.preventDefault();
    const itemId = this._getItemId(event);
    if (itemId) await this.actor.rollInvocation(itemId);
  }

  async _onRollCapacite(event) {
    event.preventDefault();
    const itemId = this._getItemId(event);
    if (itemId) await this.actor.rollCapacite(itemId);
  }

  async _onRollArme(event) {
    event.preventDefault();
    const itemId = this._getItemId(event);
    if (itemId) await this.actor.rollArme(itemId);
  }

  async _onRollAttribut(event) {
    event.preventDefault();
    const attrKey = event.currentTarget.dataset.attr;
    if (attrKey) await this.actor.rollAttribut(attrKey);
  }

  async _onToggleDefenseTotale(event) {
    event.preventDefault();
    const checked = !!event.currentTarget.checked;
    await this.actor.update({ [`flags.${SYSTEM_ID}.defenseTotale`]: checked });
  }

  async _onToggleCheckbox(event) {
    event.preventDefault();
    const target = event.currentTarget;
    const itemId = this._getItemId(event);
    const field = target.dataset.field;
    const item = itemId ? this.actor.items.get(itemId) : null;
    if (!item || !field) return;

    const newValue = target.checked;
    const itemIsWeapon = isWeaponItem(item);

    if (field === "equipe" && newValue === true) {
      const peuple = normalizeText(this.actor.peupleNom);
      const isAgamide = peuple.includes("agamide");
      const hasAmbidextre = this.actor.items.some(i =>
        i.type === "trait" && normalizeText(i.name).includes("ambidextre")
      );
      const isShield = item.type === "armure" && item.system.type === "bouclier";
      const updates = [];

      // 1. Armures & Boucliers
      if (item.type === "armure") {
        const itemCat = item.system.type;
        const isMainArmor = ["legere", "lourde"].includes(itemCat);

        if (itemCat !== "accessoire") {
          for (const otherItem of this.actor.items) {
            if (otherItem.id === item.id) continue;
            if (otherItem.type === "armure" && otherItem.system.equipe) {
              const otherCat = otherItem.system.type;
              if ((isMainArmor && ["legere", "lourde"].includes(otherCat)) || (!isMainArmor && otherCat === itemCat)) {
                updates.push({ _id: otherItem.id, "system.equipe": false });
              }
            }
          }
        }

        if (isShield && !isAgamide) {
          const equippedWeapons = sortEquippedWeapons(
            this.actor.items.filter(i => isWeaponItem(i) && i.system.equipe)
          );
          const remaining = [];
          for (const w of equippedWeapons) {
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

      // 2. Armes
      if (itemIsWeapon) {
        const is2M = item.system.mains === "2M";
        const equippedWeapons = sortEquippedWeapons(
          this.actor.items.filter(i => i.id !== item.id && isWeaponItem(i) && i.system.equipe)
        );

        if (is2M && !isAgamide) {
          const equippedShield = this.actor.items.find(i => i.type === "armure" && i.system.type === "bouclier" && i.system.equipe);
          if (equippedShield) {
            updates.push({ _id: equippedShield.id, "system.equipe": false });
            ui.notifications.warn("L'arme à 2 mains a déséquipé votre bouclier.");
          }
        }

        const maxWeapons = (hasAmbidextre || isAgamide) ? 2 : 1;

        if (maxWeapons === 1) {
          if (equippedWeapons.length > 0) {
            for (const w of equippedWeapons) updates.push({ _id: w.id, "system.equipe": false });
            ui.notifications.warn("Le Trait Ambidextre est requis pour équiper une seconde arme. L'arme précédente a été déséquipée.");
          }
        } else {
          while (equippedWeapons.length >= 2) {
            updates.push({ _id: equippedWeapons[0].id, "system.equipe": false });
            equippedWeapons.shift();
          }

          if (!isAgamide) {
            if (is2M) {
              if (equippedWeapons.length > 0) {
                for (const w of equippedWeapons) updates.push({ _id: w.id, "system.equipe": false });
                ui.notifications.warn("Une arme à 2 mains nécessite vos deux mains. Vos autres armes ont été déséquipées.");
              }
            } else {
              let dropped2M = false;
              for (const w of equippedWeapons) {
                if (w.system.mains === "2M") {
                  updates.push({ _id: w.id, "system.equipe": false });
                  dropped2M = true;
                }
              }
              if (dropped2M) {
                ui.notifications.warn("Votre arme à 2 mains a été déséquipée pour libérer une main.");
              }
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

    if (field === "equipe" && itemIsWeapon) {
      await item.update({
        "system.equipe": newValue,
        [`flags.${SYSTEM_ID}.equipOrder`]: newValue ? Date.now() : null
      });
    } else {
      await item.update({ [`system.${field}`]: newValue });
    }
  }

  async _onSwapWeaponHands(event) {
    event.preventDefault();
    const equippedWeapons = sortEquippedWeapons(
      this.actor.items.filter(i => isWeaponItem(i) && i.system.equipe)
    );
    if (equippedWeapons.length < 2) return;
    const now = Date.now();
    await this.actor.updateEmbeddedDocuments("Item", [
      { _id: equippedWeapons[1].id, [`flags.${SYSTEM_ID}.equipOrder`]: now },
      { _id: equippedWeapons[0].id, [`flags.${SYSTEM_ID}.equipOrder`]: now + 10 }
    ]);
  }

  async _onItemUse(event) {
    event.preventDefault();
    const itemId = this._getItemId(event);
    const item = itemId ? this.actor.items.get(itemId) : null;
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

    const oldFnCapas = this.actor.items.filter(
      i => i.type === "capacite" && i.getFlag(SYSTEM_ID, "isLogidroideFunctionCapa")
    );
    if (oldFnCapas.length > 0) {
      await this.actor.deleteEmbeddedDocuments("Item", oldFnCapas.map(i => i.id));
    }

    await this.actor.update({ "system.logidroide.fonction": newValue });

    const fnCfg = LOGIDROIDE_FONCTIONS[newValue];
    if (!fnCfg) return;

    const pack = await resolveSystemPack("capacites");
    const packIndex = pack ? await pack.getIndex() : [];
    const toCreate = [];

    for (const capDef of fnCfg.capacites) {
      const targetNorm = normalizeText(capDef.name);
      const existing = this.actor.items.find(
        i => i.type === "capacite" && normalizeText(i.name) === targetNorm
      );

      if (existing) {
        const nextVal = Math.max(Number(existing.system.valeur || 0), capDef.valeur);
        await existing.update({ "system.valeur": nextVal });
        continue;
      }

      let itemData = null;
      const entry = packIndex.find(e => normalizeText(e.name) === targetNorm);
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

      foundry.utils.setProperty(itemData, `flags.${SYSTEM_ID}.isLogidroideFunctionCapa`, true);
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
