import {
  LOGIDROIDE_ARMATURES,
  getDefaultCultureNameForPeuple
} from "../config/peuples-config.mjs";
import {
  getEnchantementArme,
  isTargetElectronic,
  applyWeaponEnchantmentOnTarget,
  hasEquippedArmorEnchantment
} from "../config/enchantements-config.mjs";

/**
 * Classe personnalisée pour les Acteurs de Lore & Legacy
 * @extends {Actor}
 */
export class LoreAndLegacyActor extends Actor {

  /**
   * Normalise une chaîne pour les comparaisons (minuscules, sans accents, apostrophes unifiées).
   * @param {string} str
   * @returns {string}
   */
  static normalizeText(str) {
    return String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’']/g, "'")
      .trim();
  }

  /**
   * Retourne les effets d'équipement et de Traits (Fortune, Adversité, bonus fixe) applicables à une Capacité.
   * @param {string} nomCapa
   * @param {Object} [options]
   * @param {boolean} [options.isPassive=false]
   * @param {boolean|null} [options.forceCombat=null]
   * @param {boolean} [options.isAttackRoll=false]
   */
  getCapaciteEffects(nomCapa, { isPassive = false, forceCombat = null, isAttackRoll = false } = {}) {
    const norm = LoreAndLegacyActor.normalizeText(nomCapa);
    const equipFortuneSources = [];
    const traitFortuneSources = [];
    const atoutFortuneSources = [];
    const equipAdversiteSources = [];
    const traitAdversiteSources = [];
    let bonusTotal = 0;
    const equipBonusSources = [];
    const traitBonusSources = [];

    const matchKey = (key) => norm === key || norm.includes(key);
    const pushUnique = (arr, val) => { if (val && !arr.includes(val)) arr.push(val); };

    // 1. Effets d'équipement
    for (const [k, sources] of Object.entries(this.flags?.equipFortuneCapacites || {})) {
      if (matchKey(k)) sources.forEach(s => pushUnique(equipFortuneSources, s));
    }
    for (const [k, sources] of Object.entries(this.flags?.equipAdversiteCapacites || {})) {
      if (matchKey(k)) sources.forEach(s => pushUnique(equipAdversiteSources, s));
    }
    for (const [k, data] of Object.entries(this.flags?.equipBonusCapacites || {})) {
      if (matchKey(k)) {
        bonusTotal += Number(data.total || 0);
        (data.sources || []).forEach(s => pushUnique(equipBonusSources, s));
      }
    }

    if (this.flags?.equipBerserker && !isPassive) {
      const isCombat = forceCombat !== null
        ? forceCombat
        : (norm.includes("combat") || norm.includes("charge"));
      const src = this.flags.equipBerserkerSource || "Implant berserker";
      if (isCombat) pushUnique(equipFortuneSources, src);
      else pushUnique(equipAdversiteSources, src);
    }

    // 2. Effets de Traits
    for (const [k, sources] of Object.entries(this.flags?.traitFortuneCapacites || {})) {
      if (matchKey(k)) sources.forEach(s => pushUnique(traitFortuneSources, s));
    }
    for (const [k, sources] of Object.entries(this.flags?.traitAdversiteCapacites || {})) {
      if (matchKey(k)) sources.forEach(s => pushUnique(traitAdversiteSources, s));
    }
    for (const [k, data] of Object.entries(this.flags?.traitBonusCapacites || {})) {
      if (matchKey(k)) {
        bonusTotal += Number(data.total || 0);
        (data.sources || []).forEach(s => pushUnique(traitBonusSources, s));
      }
    }

    const isAttackSkill = isAttackRoll || norm.includes("combat rapproche") || norm.includes("combat a distance");
    if (isAttackSkill && this.flags?.traitBrutal) {
      pushUnique(traitFortuneSources, "Brutal");
    }
    if (isAttackSkill && this.flags?.traitFinesseMalus) {
      pushUnique(traitAdversiteSources, "Finesse");
    }
    if (!isPassive && this.flags?.energieDesespoirActive) {
      pushUnique(traitFortuneSources, "Énergie du Désespoir");
    }

    // 3. Effets d'Atouts
    for (const [k, sources] of Object.entries(this.flags?.atoutFortuneCapacites || {})) {
      if (matchKey(k)) sources.forEach(s => pushUnique(atoutFortuneSources, s));
    }

    const fortuneSources = [...traitFortuneSources, ...atoutFortuneSources, ...equipFortuneSources];
    const adversiteSources = [...traitAdversiteSources, ...equipAdversiteSources];
    const bonusSources = [...traitBonusSources, ...equipBonusSources];

    return {
      fortune: fortuneSources.length > 0,
      adversite: adversiteSources.length > 0,
      fortuneSources,
      adversiteSources,
      equipFortuneSources,
      traitFortuneSources,
      atoutFortuneSources,
      equipAdversiteSources,
      traitAdversiteSources,
      bonus: bonusTotal,
      bonusSources,
      equipBonusSources,
      traitBonusSources
    };
  }

  /** Alias rétrocompatible */
  getEquipCapaciteEffects(nomCapa, options = {}) {
    return this.getCapaciteEffects(nomCapa, options);
  }

  /** @override */
  prepareData() {
    super.prepareData();
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData();
    const systemData = this.system;
    if (this.type === "personnage" || this.type === "pnj") {
      this._preparePersonnageData(systemData);
    }
  }

  /** @override */
  async _preUpdate(changed, options, user) {
    await super._preUpdate(changed, options, user);
    if (this.type !== "personnage" && this.type !== "pnj") return;
  }

  /** @override */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    if (game.user.id !== userId) return;

    if (this.type === "personnage" || this.type === "pnj") {
      this._syncStatusEffects();
    }
  }

  async _syncStatusEffects() {
    const etats = this.system.status?.etats || {};
    
    // Mapping statut -> ID Foundry v11+
    const statusMap = {
      "immobilise": "stun",
      "paralyse": "paralysis",
      "renverse": "prone",
      "etatCritique": "dead"
    };

    for (const [etatKey, effectId] of Object.entries(statusMap)) {
      const isActive = etats[etatKey] === true;
      const hasEffect = this.statuses.has(effectId);
      if (isActive && !hasEffect) {
        await this.toggleStatusEffect(effectId, { active: true });
      } else if (!isActive && hasEffect) {
        await this.toggleStatusEffect(effectId, { active: false });
      }
    }

    // Traitement spécial pour Inconscient / Hors de Combat (qui partagent "unconscious")
    const shouldBeUnconscious = etats.horsCombat === true || etats.inconscient === true;
    const hasUnconscious = this.statuses.has("unconscious");
    
    if (shouldBeUnconscious && !hasUnconscious) {
      await this.toggleStatusEffect("unconscious", { active: true });
    } else if (!shouldBeUnconscious && hasUnconscious) {
      await this.toggleStatusEffect("unconscious", { active: false });
    }
  }

 /** @private */
  _preparePersonnageData(systemData) {
    const attr = systemData.attributs;
    const sec = systemData.secondaires;
    const eq = systemData.equipementActif;

    // --- 0.5. GESTION DU PEUPLE, DES COMPOSANTS, DES TRAITS D'ATTRIBUT ET DES ATTRIBUTS ---
    const normalizeText = LoreAndLegacyActor.normalizeText;
    let bonusPeuple = { caractere: 0, discernement: 0, maitrise: 0, prestance: 0, robustesse: 0, vigueur: 0, fortune: 0 };
    let bonusEquipAttr = { caractere: 0, discernement: 0, maitrise: 0, prestance: 0, robustesse: 0, vigueur: 0, fortune: 0 };
    let bonusTraitAttr = { caractere: 0, discernement: 0, maitrise: 0, prestance: 0, robustesse: 0, vigueur: 0, fortune: 0 };
    this.peupleNom = "Aucun";
    this.cultureNom = "";
    this.isLogidroide = false;
    let peupleItem = null;

    const attrKeys = ["caractere", "discernement", "maitrise", "prestance", "robustesse", "vigueur", "fortune"];

    for (let item of this.items) {
      if (item.type === "peuple") {
        peupleItem = item;
        this.peupleNom = item.name;
        this.isLogidroide = Boolean(item.system?.estLogidroide || normalizeText(item.name).includes("logidroide"));
        bonusPeuple.caractere = item.system.bonusCaractere || 0;
        bonusPeuple.discernement = item.system.bonusDiscernement || 0;
        bonusPeuple.maitrise = item.system.bonusMaitrise || 0;
        bonusPeuple.prestance = item.system.bonusPrestance || 0;
        bonusPeuple.robustesse = item.system.bonusRobustesse || 0;
        bonusPeuple.vigueur = item.system.bonusVigueur || 0;
        bonusPeuple.fortune = item.system.bonusFortune || 0;
      } else if (item.type === "trait") {
        // Traits modifiant directement un Attribut (Compagnon du Franc-Lancier)
        const tNorm = normalizeText(item.name);
        if (tNorm.includes("sens du devoir") || tNorm.includes("sombre secret") || /(?:^|\s)incarne(?:\s|$)/.test(tNorm)) {
          bonusTraitAttr.fortune += 1;
        }
        if (tNorm.includes("handicap")) {
          bonusTraitAttr.fortune += 1;
          if (!item.system?.soigne) {
            const nonFortuneAttrs = ["caractere", "discernement", "maitrise", "prestance", "robustesse", "vigueur"];
            const parenMatch = tNorm.match(/\(([^)]+)\)/);
            const fromName = parenMatch ? nonFortuneAttrs.find(k => parenMatch[1].includes(k)) : null;
            const fromFlag = item.flags?.["lore-and-legacy"]?.handicapAttribut;
            const targetAttr = fromName || (nonFortuneAttrs.includes(fromFlag) ? fromFlag : null);
            if (targetAttr) {
              bonusTraitAttr[targetAttr] -= 2;
            }
          }
        }
      } else if (item.type === "composant" && item.system?.equipe) {
        // Composants modifiant les Attributs (ex: Amplificateur d'Attribut, Générateur de sérendipité)
        const nameNorm = normalizeText(item.name);
        const effNorm = normalizeText(item.system.effet);
        const sourceText = effNorm || nameNorm;
        let matchedFortune = false;

        for (const key of attrKeys) {
          const reAfter = new RegExp(`(?:^|[\\s,;(/])${key}\\s*[:=]?\\s*\\+\\s*(\\d+)`);
          const reBefore = new RegExp(`\\+\\s*(\\d+)\\s*(?:en\\s+|a\\s+|au\\s+|aux\\s+)?${key}(?:$|[\\s,;)/.])`);
          const m = sourceText.match(reAfter) || sourceText.match(reBefore);
          if (m) {
            bonusEquipAttr[key] += Number(m[1]);
            if (key === "fortune") matchedFortune = true;
          }
        }

        if (!matchedFortune && nameNorm.includes("generateur de serendipite")) {
          const mVal = sourceText.match(/\+\s*(\d+)/) || nameNorm.match(/\+\s*(\d+)/);
          if (mVal) bonusEquipAttr.fortune += Number(mVal[1]);
        }
      }
    }

    // Résolution de la Culture affichée (rétrocompatible avec les personnages existants)
    if (peupleItem) {
      const explicitCulture = String(systemData.culture || "").trim();
      if (explicitCulture) {
        this.cultureNom = explicitCulture;
      } else {
        const cultures = Array.isArray(peupleItem.system?.cultures) ? peupleItem.system.cultures : [];
        const defCulture = cultures.find(c => c.parDefaut) || (cultures.length === 1 ? cultures[0] : null);
        this.cultureNom = defCulture?.nom || getDefaultCultureNameForPeuple(peupleItem.name) || "";
      }
    }

    // Logidroïdes : les Attributs de base proviennent de l'Armature choisie (Compagnon p. 27-28)
    if (this.isLogidroide) {
      const armatureKey = systemData.logidroide?.armature || "";
      const armatureCfg = LOGIDROIDE_ARMATURES[armatureKey];
      if (armatureCfg?.attributs) {
        for (const k of attrKeys) {
          bonusPeuple[k] = Number(armatureCfg.attributs[k] || 0);
        }
      }
    }

    attr.caractere.total = Math.max(0, Number(attr.caractere.value || 0) + Number(bonusPeuple.caractere) + Number(bonusEquipAttr.caractere) + Number(bonusTraitAttr.caractere));
    attr.discernement.total = Math.max(0, Number(attr.discernement.value || 0) + Number(bonusPeuple.discernement) + Number(bonusEquipAttr.discernement) + Number(bonusTraitAttr.discernement));
    attr.maitrise.total = Math.max(0, Number(attr.maitrise.value || 0) + Number(bonusPeuple.maitrise) + Number(bonusEquipAttr.maitrise) + Number(bonusTraitAttr.maitrise));
    attr.prestance.total = Math.max(0, Number(attr.prestance.value || 0) + Number(bonusPeuple.prestance) + Number(bonusEquipAttr.prestance) + Number(bonusTraitAttr.prestance));
    attr.robustesse.total = Math.max(0, Number(attr.robustesse.value || 0) + Number(bonusPeuple.robustesse) + Number(bonusEquipAttr.robustesse) + Number(bonusTraitAttr.robustesse));
    attr.vigueur.total = Math.max(0, Number(attr.vigueur.value || 0) + Number(bonusPeuple.vigueur) + Number(bonusEquipAttr.vigueur) + Number(bonusTraitAttr.vigueur));
    attr.fortune.total = Math.max(0, Number(attr.fortune.max || 0) + Number(bonusPeuple.fortune) + Number(bonusEquipAttr.fortune) + Number(bonusTraitAttr.fortune));

    const caractere = attr.caractere.total || 0;
    const discernement = attr.discernement.total || 0;
    const maitrise = attr.maitrise.total || 0;
    const prestance = attr.prestance.total || 0;
    const robustesse = attr.robustesse.total || 0;
    const vigueur = attr.vigueur.total || 0;
    const fortune = attr.fortune.total || 0;

    // --- 1. SCAN DE TOUTES LES CAPACITÉS PASSIVES ---
    let bonusEndurance = 0;
    let bonusConcentration = 0;
    let bonusMysticisme = 0;
    let bonusOptimisation = 0;
    let bonusEspritCritique = 0;
    let bonusEsquive = 0;
    let bonusArmureLegere = 0;
    let bonusArmureLourde = 0;
    let bonusBouclier = 0;
    let bonusMusculation = 0;

    for (let item of this.items) {
      if (item.type === "capacite") {
        const val = item.system.valeur || 0;
        const nom = item.name.toLowerCase();
        
        if (nom.includes("endurance")) bonusEndurance += val;
        if (nom.includes("concentration")) bonusConcentration += val;
        if (nom.includes("mysticisme")) bonusMysticisme += val;
        if (nom.includes("optimisation")) bonusOptimisation += val;
        if (nom.includes("esprit critique")) bonusEspritCritique += val;
        if (nom.includes("esquive")) bonusEsquive += val;
        if (nom.includes("armure légère") || nom.includes("armure legere")) bonusArmureLegere += val;
        if (nom.includes("armure lourde")) bonusArmureLourde += val;
        if (nom.includes("bouclier")) bonusBouclier += val;
        if (nom.includes("musculation")) bonusMusculation += val;
      }
    }

    // --- 1.5 SCAN DES TRAITS ---
    this.flags = { ...(this.flags ?? {}), "lore-and-legacy": { ...(this.flags?.["lore-and-legacy"] ?? {}) } };
    // Réinitialisation propre des drapeaux dérivés (Traits & Équipements)
    this.flags.fortuneAcrobatie = false;
    this.flags.fortuneEscalade = false;
    this.flags.fortuneSorcellerie = false;
    this.flags.fortuneSpiritisme = false;
    this.flags.fortuneMedecine = false;
    this.flags.fortuneArcanotech = false;
    this.flags.fortuneMecanique = false;
    this.flags.adversiteArcanotech = false;
    this.flags.adversiteMecanique = false;
    this.flags.adversiteSociale = false;
    this.flags.mainLourde = false;
    this.flags.poingsAcier = false;
    this.flags.tireurElite = false;
    this.flags.traitFortuneCapacites = {};
    this.flags.traitAdversiteCapacites = {};
    this.flags.traitBonusCapacites = {};
    this.flags.traitBrutal = false;
    this.flags.traitBrutalMalus = false;
    this.flags.traitFinesse = false;
    this.flags.traitFinesseMalus = false;
    this.flags.boucher = false;
    this.flags.convergenceCosmique = false;
    this.flags.jouetDuDestin = false;
    this.flags.inalterable = false;
    this.flags.mainDominante = false;
    this.flags.mauvaiseVueActive = false;
    this.flags.hasEnergieDesespoir = false;
    this.flags.energieDesespoirActive = false;
    this.flags.equipFortuneCapacites = {};
    this.flags.equipAdversiteCapacites = {};
    this.flags.equipBonusCapacites = {};
    this.flags.equipCancelLongRange = false;
    this.flags.equipCancelLongRangeSource = "";
    this.flags.equipBerserker = false;
    this.flags.equipBerserkerSource = "";
    this.flags.atoutFortuneCapacites = {};
    this.flags.perfectionnements = {};
    this.flags.atoutArtisteMartial = false;
    this.flags.atoutDemolisseur = false;
    this.flags.atoutLutteur = false;
    this.flags.atoutSouplesse = false;
    this.flags.atoutChanceux = false;
    this.flags.atoutOpportuniste = false;
    this.flags.atoutBarguigneur = false;
    this.flags.atoutYeuxRevolver = false;
    this.flags.atoutBaroudeur = false;
    this.flags.atoutForceColossale = false;

    const addAtoutFortune = (capaKey, atoutName) => {
      const k = normalizeText(capaKey);
      if (!this.flags.atoutFortuneCapacites[k]) this.flags.atoutFortuneCapacites[k] = [];
      if (!this.flags.atoutFortuneCapacites[k].includes(atoutName)) {
        this.flags.atoutFortuneCapacites[k].push(atoutName);
      }
    };

    const addTraitFortune = (capaKey, traitName) => {
      const k = normalizeText(capaKey);
      if (!this.flags.traitFortuneCapacites[k]) this.flags.traitFortuneCapacites[k] = [];
      if (!this.flags.traitFortuneCapacites[k].includes(traitName)) {
        this.flags.traitFortuneCapacites[k].push(traitName);
      }
    };
    const addTraitAdversite = (capaKey, traitName) => {
      const k = normalizeText(capaKey);
      if (!this.flags.traitAdversiteCapacites[k]) this.flags.traitAdversiteCapacites[k] = [];
      if (!this.flags.traitAdversiteCapacites[k].includes(traitName)) {
        this.flags.traitAdversiteCapacites[k].push(traitName);
      }
    };
    const addTraitBonus = (capaKey, amount, traitName) => {
      const k = normalizeText(capaKey);
      const val = Number(amount || 0);
      if (!val) return;
      if (!this.flags.traitBonusCapacites[k]) {
        this.flags.traitBonusCapacites[k] = { total: 0, sources: [] };
      }
      this.flags.traitBonusCapacites[k].total += val;
      this.flags.traitBonusCapacites[k].sources.push(`${traitName} (${val > 0 ? "+" : ""}${val})`);
    };

    const SOCIAL_CAPACITE_KEYS = [
      "charme", "intimidation", "provocation", "marchandage",
      "presence apaisante", "rhetorique", "representation"
    ];

    let baseSaut = Math.floor((maitrise + vigueur) / 3);
    
    let baseBagage = 9;
    let bonusBagageTraits = 0;
    let bonusBagageUsedTraits = 0;
    let bonusResPhysTraits = 0; // Affecte aussi la masse corporelle (Biomécanique, Blindé, Cuir solide, Artificiel)
    let modResPhysTraits = 0;   // Modificateurs sans impact sur le poids (Casse-cou, Cérébral)
    let bonusResMagTraits = 0;
    let bonusResMentTraits = 0;
    let multResMentTraits = 1;
    let divResPhysTraits = false;
    let divResMagTraits = false;
    let divResMentTraits = false;
    let bonusSBTraits = 0;
    let divSBTraits = false;
    let bonusPVTraits = 0;
    let bonusPMTraits = 0;
    let bonusRapiditeTraits = 0;
    let modSprintTraits = 0;
    let bonusPoidsTraits = 0;
    let multRDC = 1;

    // Pré-détection d'états transversaux (Incarné annule Candide, Lunettes annulées Mauvaise Vue, armes équipées pour Traits de Rapidité)
    const hasIncarne = this.items.some(i => i.type === "trait" && /(?:^|\s)incarne(?:\s|$)/.test(normalizeText(i.name)));
    const hasLunettes = this.items.some(i => i.system?.equipe && normalizeText(i.name).includes("lunette"));
    const hasEquippedMelee = this.items.some(i => i.type === "arme" && i.system?.equipe && i.system.typeArme === "melee");
    const hasEquippedDistance = this.items.some(i => i.type === "arme" && i.system?.equipe && i.system.typeArme === "distance");
    const hasEquippedJet = this.items.some(i => i.type === "arme" && i.system?.equipe && i.system.typeArme === "jet");
    const hasEquippedArcanoWeapon = this.items.some(i => i.type === "arcanotech" && i.system?.equipe && ["armeMelee", "armeTir", "armeJet"].includes(i.system.sousType));

    let appliedFrappeRapide = false;
    let appliedGachetteRapide = false;
    let appliedLancerRapide = false;
    let appliedTechniqueRapide = false;

    for (let key in attr) {
      attr[key].traitFortune = false;
      attr[key].traitAdversite = false;
    }
    
    for (let item of this.items) {
      if (item.type === "trait") {
        const nom = item.name.toLowerCase();
        const norm = normalizeText(item.name);
        const estSoigne = Boolean(item.system.soigne);

        // --- TRAITS LIVRE DE BASE ---
        if (nom.includes("baraqué")) attr.vigueur.traitFortune = true;
        if (nom.includes("irréductible")) attr.caractere.traitFortune = true;
        if (nom.includes("petit génie")) attr.discernement.traitFortune = true;
        if (nom.includes("solide comme un roc")) attr.robustesse.traitFortune = true;
        if (nom.includes("vif comme l'éclair")) attr.maitrise.traitFortune = true;
        if (nom.includes("lunaire") && !norm.includes("mage lunaire") && !estSoigne) attr.discernement.traitFortune = true;

        if (nom.includes("candide") && !estSoigne && !hasIncarne) attr.caractere.traitAdversite = true;
        if (nom.includes("frêle") && !estSoigne) attr.robustesse.traitAdversite = true;
        if (nom.includes("ingénu") && !estSoigne) attr.discernement.traitAdversite = true;
        if (nom.includes("maladroit") && !estSoigne) attr.maitrise.traitAdversite = true;
        if (nom.includes("moche") && !estSoigne) attr.prestance.traitAdversite = true;
        if (nom.includes("rat de bibliothèque") && !estSoigne) attr.vigueur.traitAdversite = true;
        if (nom.includes("lunaire") && !norm.includes("mage lunaire") && !estSoigne) attr.prestance.traitAdversite = true;

        if (nom.includes("athlétique")) {
          baseSaut *= 2;
          this.flags.fortuneAcrobatie = true;
          this.flags.fortuneEscalade = true;
          addTraitFortune("acrobatie", item.name);
          addTraitFortune("escalade", item.name);
        }
        if (nom.includes("animiste")) {
          this.flags.fortuneSorcellerie = true;
          this.flags.fortuneSpiritisme = true;
          addTraitFortune("sorcellerie", item.name);
          addTraitFortune("spiritisme", item.name);
        }
        if (nom.includes("guérisseur")) {
          this.flags.fortuneMedecine = true;
          addTraitFortune("medecine", item.name);
        }
        if (nom.includes("technophile")) {
          this.flags.fortuneArcanotech = true;
          this.flags.fortuneMecanique = true;
          addTraitFortune("arcanotech", item.name);
          addTraitFortune("mecanique", item.name);
        }
        if (nom.includes("techno-sceptique") && !estSoigne) {
          this.flags.adversiteArcanotech = true;
          this.flags.adversiteMecanique = true;
          addTraitAdversite("arcanotech", item.name);
          addTraitAdversite("mecanique", item.name);
        }
        if (nom.includes("biomécanique")) {
          bonusResPhysTraits += 2;
          bonusPVTraits += 2;
        }
        if (nom.includes("bête de somme")) bonusBagageTraits += 3;
        if (nom.includes("blindé")) bonusResPhysTraits += 3; 
        if (nom.includes("cuir solide")) bonusResPhysTraits += 2;
        if (nom.includes("enveloppé")) bonusPoidsTraits += 20;
        if (nom.includes("hardi")) bonusPVTraits += 2;
        if (nom.includes("increvable")) multRDC = 2;
        if (nom.includes("opiniâtre")) bonusResMentTraits += 2;
        if (nom.includes("source de magie")) bonusPMTraits += 4;
        if (nom.includes("tatouages protecteurs")) bonusResMagTraits += 2;
        if (nom.includes("véloce")) bonusRapiditeTraits += 2;
        if (nom.includes("zazou")) {
          bonusResMentTraits += 4;
          if (!estSoigne) {
            this.flags.adversiteSociale = true;
            SOCIAL_CAPACITE_KEYS.forEach(k => addTraitAdversite(k, item.name));
          }
        }

        if (nom.includes("main lourde")) this.flags.mainLourde = true;
        if (nom.includes("poings d'acier")) this.flags.poingsAcier = true;
        if (nom.includes("tireur d'élite")) this.flags.tireurElite = true;

        // --- NOUVEAUX TRAITS DU COMPAGNON DU FRANC-LANCIER ---
        if (norm.includes("ambidextre")) {
          this.flags.ambidextre = true;
        }
        if (norm.includes("arcanotechnicien") && !estSoigne) {
          attr.prestance.traitAdversite = true;
        }
        if (norm.includes("artificiel")) {
          bonusResPhysTraits += 6;
          bonusSBTraits += 4;
        }
        if (norm.includes("bogue")) {
          let bogueFort = item.flags?.["lore-and-legacy"]?.bogueFortune || "";
          let bogueAdv = item.flags?.["lore-and-legacy"]?.bogueAdversite || "";
          if (!bogueFort || !bogueAdv) {
            const mBogue = String(item.name || "").match(/\(([^▲/]+?)▲\s*\/\s*([^▼)]+?)▼\)/);
            if (mBogue) {
              if (!bogueFort) bogueFort = mBogue[1].trim();
              if (!bogueAdv) bogueAdv = mBogue[2].trim();
            }
          }
          if (bogueFort) addTraitFortune(bogueFort, item.name);
          if (bogueAdv && !estSoigne) addTraitAdversite(bogueAdv, item.name);
        }
        if (norm.includes("boucher")) {
          this.flags.boucher = true;
        }
        if (norm.includes("bricoleur")) {
          addTraitFortune("fabrication", item.name);
        }
        if (norm.includes("brutal")) {
          this.flags.traitBrutal = true;
          if (!estSoigne) this.flags.traitBrutalMalus = true;
        }
        if (norm.includes("casse-cou") || norm.includes("casse cou")) {
          attr.vigueur.traitFortune = true;
          if (!estSoigne) {
            modResPhysTraits -= 3;
            bonusResMagTraits -= 3;
            bonusResMentTraits -= 3;
          }
        }
        if (norm.includes("cerebral")) {
          attr.discernement.traitFortune = true;
          if (!estSoigne) {
            modResPhysTraits -= 3;
            bonusResMagTraits -= 3;
            bonusResMentTraits -= 3;
          }
        }
        if (norm.includes("code de conduite")) {
          bonusResMentTraits += 2;
        }
        if (norm.includes("convergence cosmique")) {
          this.flags.convergenceCosmique = true;
        }
        if (norm.includes("energie du desespoir")) {
          this.flags.hasEnergieDesespoir = true;
        }
        if (norm.includes("face de voyou")) {
          addTraitFortune("intimidation", item.name);
          if (!estSoigne) addTraitAdversite("charme", item.name);
        }
        if (norm.includes("finesse")) {
          this.flags.traitFinesse = true;
          if (!estSoigne) this.flags.traitFinesseMalus = true;
        }
        if (norm.includes("frappe rapide") && hasEquippedMelee && !appliedFrappeRapide) {
          bonusRapiditeTraits += 2;
          appliedFrappeRapide = true;
        }
        if (norm.includes("gachette rapide") && hasEquippedDistance && !appliedGachetteRapide) {
          bonusRapiditeTraits += 2;
          appliedGachetteRapide = true;
        }
        if (norm.includes("lancer rapide") && hasEquippedJet && !appliedLancerRapide) {
          bonusRapiditeTraits += 2;
          appliedLancerRapide = true;
        }
        if (norm.includes("technique rapide") && hasEquippedArcanoWeapon && !appliedTechniqueRapide) {
          bonusRapiditeTraits += 2;
          appliedTechniqueRapide = true;
        }
        if (norm.includes("hyperactif")) {
          bonusRapiditeTraits += 2;
          if (!estSoigne) bonusResMentTraits -= 2;
        }
        if (norm.includes("implant bionique") && norm.includes("jambe")) {
          bonusRapiditeTraits += 1;
          if (!estSoigne) modSprintTraits -= 2;
        }
        if (norm.includes("implant bionique") && norm.includes("tete")) {
          attr.discernement.traitFortune = true;
          if (!estSoigne) bonusPMTraits -= 4;
        }
        if (norm.includes("implant bionique") && norm.includes("torse")) {
          if (!estSoigne) bonusPVTraits -= 4;
        }
        if (norm.includes("inalterable")) {
          this.flags.inalterable = true;
        }
        if (/(?:^|\s)incarne(?:\s|$)/.test(norm)) {
          bonusResMentTraits += 5;
        }
        if (norm.includes("insensible")) {
          multResMentTraits *= 2;
          if (!estSoigne) {
            this.flags.adversiteSociale = true;
            SOCIAL_CAPACITE_KEYS.forEach(k => addTraitAdversite(k, item.name));
          }
        }
        if (norm.includes("jouet du destin")) {
          this.flags.jouetDuDestin = true;
        }
        if (norm.includes("litteral")) {
          addTraitBonus("observation", 2, item.name);
        }
        if (norm.includes("logiciel experimental") && !estSoigne) {
          divResMentTraits = true;
        }
        if (norm.includes("main dominante")) {
          this.flags.mainDominante = true;
        }
        if (norm.includes("mauvaise vue") && !estSoigne && !hasLunettes) {
          this.flags.mauvaiseVueActive = true;
          addTraitAdversite("observation", item.name);
        }
        if (norm.includes("narcissique")) {
          attr.prestance.traitFortune = true;
          if (!estSoigne) {
            divResPhysTraits = true;
            divResMagTraits = true;
            divResMentTraits = true;
          }
        }
        if (norm.includes("parcimonieux")) {
          addTraitFortune("marchandage", item.name);
        }
        if (norm === "prepare" || norm.startsWith("prepare ") || norm === "preparee") {
          bonusBagageUsedTraits += 1;
        }
        if (norm.includes("sale caractere")) {
          addTraitFortune("combat rapproche", item.name);
          if (!estSoigne) divResMentTraits = true;
        }
        if (norm.includes("sciatique")) {
          baseBagage = 5;
        }
        if (/(?:^|\s)senior(?:\s|$)/.test(norm) && !estSoigne) {
          divSBTraits = true;
        }
        if (norm.includes("sens de l'orientation")) {
          addTraitFortune("voyage", item.name);
        }
        if (norm.includes("sens du spectacle")) {
          addTraitFortune("representation", item.name);
        }
        if (norm.includes("timidite maladive")) {
          addTraitFortune("discretion", item.name);
        }
        if (norm.includes("trouble de l'attention")) {
          bonusRapiditeTraits += 2;
          if (!estSoigne) divResMentTraits = true;
        }
      }
    }
    
    const etats = systemData.status?.etats || {};
    const poisons = systemData.status?.poisons || {};
    const maladies = systemData.status?.maladies || {};
    
    // Etats imposés par le Poison
    if (poisons.cirage) etats.inconscient = true;
    if (poisons.encrouteur) etats.immobilise = true;
    if (poisons.pointmort) etats.paralyse = true;

    const isImmobilise = etats.immobilise === true;

    for (let key in attr) {
      attr[key].finalFortune = attr[key].fortune || attr[key].traitFortune;
      
      // Variables Tampon pour l'Adversité
      attr[key].forceAdversite = false;
      attr[key].forceAdversiteSources = [];

      if (attr[key].traitAdversite) {
        attr[key].forceAdversite = true;
        attr[key].forceAdversiteSources.push("Trait");
      }

      if (isImmobilise) {
        attr[key].forceAdversite = true;
        attr[key].forceAdversiteSources.push("Immobilisé");
      }

      // --- APPLICATION ADVERSITÉ MALADIES ET POISONS ---
      if (key === "robustesse") {
        if (poisons.barbouille) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Empoisonné (Barbouille)"); }
        if (maladies.drouille) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Malade (Drouille)"); }
      }
      if (key === "discernement") {
        if (poisons.betassou) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Empoisonné (Bétassou)"); }
        if (maladies.arguche) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Malade (Arguche)"); }
        if (maladies.pochetee) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Malade (Pochetée)"); }
      }
      if (key === "vigueur") {
        if (poisons.flandbras) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Empoisonné (Fland’bras)"); }
        if (maladies.gringale) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Malade (Gringale)"); }
      }
      if (key === "caractere" && poisons.jobardeur) {
        attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Empoisonné (Jobardeur)");
      }
      if (key === "prestance" && poisons.mochard) {
        attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Empoisonné (Mochard)");
      }
      if (key === "maitrise") {
        if (poisons.tremblante) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Empoisonné (Tremblante)"); }
        if (maladies.drelingue) { attr[key].forceAdversite = true; attr[key].forceAdversiteSources.push("Malade (Drelingue)"); }
      }

      attr[key].forceAdversiteSourceLabel = attr[key].forceAdversiteSources.join(", ");
      attr[key].finalAdversite = attr[key].adversite || attr[key].forceAdversite;
    }
    
    // --- 1.8 SCAN DES EFFETS MÉCANIQUES DES ÉQUIPEMENTS ÉQUIPÉS ---
    const addEquipFortune = (capaKey, itemName) => {
      const k = normalizeText(capaKey);
      if (!this.flags.equipFortuneCapacites[k]) this.flags.equipFortuneCapacites[k] = [];
      if (!this.flags.equipFortuneCapacites[k].includes(itemName)) {
        this.flags.equipFortuneCapacites[k].push(itemName);
      }
    };
    const addEquipAdversite = (capaKey, itemName) => {
      const k = normalizeText(capaKey);
      if (!this.flags.equipAdversiteCapacites[k]) this.flags.equipAdversiteCapacites[k] = [];
      if (!this.flags.equipAdversiteCapacites[k].includes(itemName)) {
        this.flags.equipAdversiteCapacites[k].push(itemName);
      }
    };
    const addEquipBonus = (capaKey, amount, itemName) => {
      const k = normalizeText(capaKey);
      const val = Number(amount || 0);
      if (!val) return;
      if (!this.flags.equipBonusCapacites[k]) {
        this.flags.equipBonusCapacites[k] = { total: 0, sources: [] };
      }
      this.flags.equipBonusCapacites[k].total += val;
      this.flags.equipBonusCapacites[k].sources.push(`${itemName} (${val > 0 ? "+" : ""}${val})`);
    };

    const KNOWN_CAPACITES = [
      { key: "survie", aliases: ["survie en milieu sauvage", "survie"] },
      { key: "presence apaisante", aliases: ["presence apaisante"] },
      { key: "combat rapproche", aliases: ["combat rapproche"] },
      { key: "combat a distance", aliases: ["combat a distance"] },
      { key: "acrobatie", aliases: ["acrobatie"] },
      { key: "arcanotech", aliases: ["arcanotech"] },
      { key: "charge", aliases: ["charge"] },
      { key: "charme", aliases: ["charme"] },
      { key: "deguisement", aliases: ["deguisement"] },
      { key: "discretion", aliases: ["discretion"] },
      { key: "effort", aliases: ["effort"] },
      { key: "equitation", aliases: ["equitation"] },
      { key: "escalade", aliases: ["escalade"] },
      { key: "fabrication", aliases: ["fabrication"] },
      { key: "glamour", aliases: ["glamour"] },
      { key: "immunite", aliases: ["immunite"] },
      { key: "intimidation", aliases: ["intimidation"] },
      { key: "investigation", aliases: ["investigation"] },
      { key: "marchandage", aliases: ["marchandage"] },
      { key: "mecanique", aliases: ["mecanique"] },
      { key: "medecine", aliases: ["medecine"] },
      { key: "natation", aliases: ["natation"] },
      { key: "observation", aliases: ["observation"] },
      { key: "pilotage", aliases: ["pilotage"] },
      { key: "provocation", aliases: ["provocation"] },
      { key: "reparation", aliases: ["reparation"] },
      { key: "representation", aliases: ["representation"] },
      { key: "rhetorique", aliases: ["rhetorique"] },
      { key: "sorcellerie", aliases: ["sorcellerie"] },
      { key: "spiritisme", aliases: ["spiritisme"] },
      { key: "voyage", aliases: ["voyage"] }
    ];

    const parseGenericEffet = (item, { skipStats = new Set(), skipCapas = new Set(), allowResPhys = false } = {}) => {
      const rawEff = String(item.system?.effet || "");
      if (!rawEff.trim()) return { matchedResMag: false, matchedResMent: false, matchedBagage: false };

      let matchedResMag = false;
      let matchedResMent = false;
      let matchedBagage = false;
      let matchedMemoire = false;

      // Découpage par clauses pour éviter les correspondances gloutonnes entre deux effets différents
      const clausesRaw = rawEff.split(/[,;\n/|]+/);
      for (const clauseRaw of clausesRaw) {
        const clause = normalizeText(clauseRaw);
        if (!clause) continue;

        // Résistance Physique (pour Arcanotech & Composants ; les armures utilisent bonusResPhys)
        if (allowResPhys && !skipStats.has("resPhys")) {
          const mPhys = clause.match(/(?:res\.?\s*phys(?:ique)?|resistance\s+physique)\s*[:=]?\s*\+\s*(\d+)/)
            || clause.match(/\+\s*(\d+)\s*(?:en\s+|a\s+la\s+)?(?:res\.?\s*phys(?:ique)?|resistance\s+physique)/);
          if (mPhys) bonusResPhysAutres += Number(mPhys[1]);
        }

        // Résistance Magique
        if (!skipStats.has("resMag")) {
          const mMag = clause.match(/(?:res\.?\s*mag(?:ique)?|resistance\s+magique|magique|mag\.)\s*[:=]?\s*\+\s*(\d+)/)
            || clause.match(/\+\s*(\d+)\s*(?:en\s+|a\s+la\s+)?(?:res\.?\s*mag(?:ique)?|resistance\s+magique|magique|mag\.)/);
          if (mMag) {
            bonusResMagEquip += Number(mMag[1]);
            matchedResMag = true;
          }
        }

        // Résistance Mentale
        if (!skipStats.has("resMent")) {
          const mMent = clause.match(/(?:res\.?\s*ment(?:ale?)?|resistance\s+mentale?|mentale?|ment\.)\s*[:=]?\s*\+\s*(\d+)/)
            || clause.match(/\+\s*(\d+)\s*(?:en\s+|a\s+la\s+)?(?:res\.?\s*ment(?:ale?)?|resistance\s+mentale?|mentale?|ment\.)/);
          if (mMent) {
            bonusResMentEquip += Number(mMent[1]);
            matchedResMent = true;
          }
        }

        // Points de Magie max (ex: Enchantement Cristallin : "PM +4" / "PM max +4")
        if (!skipStats.has("pm")) {
          const mPM = clause.match(/(?:pm(?:\s+max)?|points?\s+de\s+magie(?:\s+max)?)\s*[:=]?\s*\+\s*(\d+)/)
            || clause.match(/\+\s*(\d+)\s*(?:pm(?:\s+max)?|points?\s+de\s+magie)/);
          if (mPM) bonusPMEquip += Number(mPM[1]);
        }

        // Rapidité (pour Arcanotech & Composants ; les armures utilisent modRapidite)
        if (!skipStats.has("rapidite")) {
          const mRap = clause.match(/rapidite\s*[:=]?\s*([+-]\s*\d+)/)
            || clause.match(/([+-]\s*\d+)\s*(?:en\s+|de\s+)?rapidite/);
          if (mRap) bonusRapiditeEquip += Number(mRap[1].replace(/\s+/g, ""));
        }

        // Bagage max (ex: Sac d'aventurier, Compartiment de stockage)
        if (!skipStats.has("bagage")) {
          const mBag = clause.match(/bagage(?:\s+max)?\s*[:=]?\s*\+\s*(\d+)/)
            || clause.match(/\+\s*(\d+)\s*(?:en\s+|de\s+)?bagage/);
          if (mBag) {
            bonusBagageEquip += Number(mBag[1]);
            matchedBagage = true;
          }
        }

        // Distance de saut (ex: Propulseur)
        if (!skipStats.has("saut")) {
          const mSaut = clause.match(/saut[^0-9+-]*\+\s*(\d+)\s*m/)
            || clause.match(/\+\s*(\d+)\s*m[^,;]*saut/)
            || clause.match(/saut[^0-9]*augmentee?\s+de\s+(\d+)\s*m/);
          if (mSaut) bonusSautEquip += Number(mSaut[1]);
        }

        // Mémoire Logidroïde (ex: Barrette mémoire : "MÉMOIRE + 3")
        if (!skipStats.has("memoire")) {
          const mMem = clause.match(/memoire\s*[:=]?\s*\+\s*(\d+)/)
            || clause.match(/\+\s*(\d+)\s*(?:unites?\s+de\s+)?memoire/);
          if (mMem) {
            bonusMemoireEquip += Number(mMem[1]);
            matchedMemoire = true;
          }
        }

        // Capacités : Fortune (▲), Adversité (▼), ou bonus fixe (+X)
        const hasUpArrow = clauseRaw.includes("▲");
        const hasDownArrow = clauseRaw.includes("▼");
        for (const cap of KNOWN_CAPACITES) {
          if (skipCapas.has(cap.key)) continue;
          const matchedAlias = cap.aliases.find(alias => clause.includes(alias));
          if (!matchedAlias) continue;

          if (hasUpArrow || clause.includes("fortune")) {
            addEquipFortune(cap.key, item.name);
          }
          if (hasDownArrow || clause.includes("adversite")) {
            addEquipAdversite(cap.key, item.name);
          }

          const escapedAlias = matchedAlias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const mCapBonus = clause.match(new RegExp(`${escapedAlias}\\s*[:=]?\\s*\\+\\s*(\\d+)`))
            || clause.match(new RegExp(`\\+\\s*(\\d+)\\s*(?:en\\s+|a\\s+|aux\\s+)?${escapedAlias}`));
          if (mCapBonus) {
            addEquipBonus(cap.key, Number(mCapBonus[1]), item.name);
          }
        }
      }

      return { matchedResMag, matchedResMent, matchedBagage, matchedMemoire };
    };

    let bonusResPhysAutres = 0;
    let baseLegere = 0;
    let baseLourde = 0;
    let baseBouclier = 0;

    let bonusResMagEquip = 0;
    let bonusResMentEquip = 0;
    let bonusPMEquip = 0;
    let bonusBagageEquip = 0;
    let bonusRapiditeEquip = 0;
    let bonusSautEquip = 0;
    let bonusMemoireEquip = 0;
    let modRapiditeArmures = 0;

    let hasArmureLegere = false;
    let isArmureLegereEndommage = false;
    let hasArmureLourde = false;
    let isArmureLourdeEndommage = false;
    let hasBouclier = false;
    let isBouclierEndommage = false;

    for (let item of this.items) {
      if (!item.system?.equipe) continue;
      const nameNorm = normalizeText(item.name);

      // --- A. ARMURES, BOUCLIERS & ACCESSOIRES ---
      if (item.type === "armure") {
        let currentBonusPhys = Number(item.system.bonusResPhys || 0);
        modRapiditeArmures += Number(item.system.modRapidite || 0);

        if (item.system.type === "legere") {
          hasArmureLegere = true;
          baseLegere += currentBonusPhys;
          if (item.system.endommage) isArmureLegereEndommage = true;
        } else if (item.system.type === "lourde") {
          hasArmureLourde = true;
          baseLourde += currentBonusPhys;
          if (item.system.endommage) isArmureLourdeEndommage = true;
        } else if (item.system.type === "bouclier") {
          hasBouclier = true;
          baseBouclier += currentBonusPhys;
          if (item.system.endommage) isBouclierEndommage = true;
        } else {
          if (item.system.endommage) {
            currentBonusPhys = Math.ceil(currentBonusPhys / 2);
          }
          bonusResPhysAutres += currentBonusPhys;
        }

        const skipCapas = new Set();
        const skipStats = new Set(["rapidite"]); // Déjà géré par system.modRapidite

        // Enchantement d'armure structuré (Armures & Boucliers uniquement, hors Accessoires)
        const armEnch = item.system?.type === "accessoire" ? "" : (item.system?.enchantement || "");
        if (armEnch === "gravitique") {
          bonusResPhysAutres += 3;
          skipStats.add("resPhys");
        } else if (armEnch === "etherique") {
          bonusResMagEquip += 3;
          skipStats.add("resMag");
        } else if (armEnch === "psionique") {
          bonusResMentEquip += 3;
          skipStats.add("resMent");
        } else if (armEnch === "cristallin") {
          bonusPMEquip += 4;
          skipStats.add("pm");
        } else if (armEnch === "furtif") {
          addEquipFortune("discretion", `${item.name} (Furtif)`);
          skipCapas.add("discretion");
        } else if (armEnch === "cryonique") {
          this.flags.armureAntiRenversement = true;
        } else if (armEnch === "phasique") {
          this.flags.armureAntiParalysie = true;
        } else if (armEnch === "energetique") {
          this.flags.armureAntiImmobilisation = true;
        } else if (armEnch === "electromagnetique") {
          this.flags.armureHalfRangedDamage = true;
        } else if (armEnch === "kinetique") {
          this.flags.armureHalfMeleeDamage = true;
        } else if (armEnch === "antirad") {
          this.flags.armureAntirad = true;
        } else if (armEnch === "ignifuge") {
          this.flags.armureIgnifuge = true;
        }

        if (nameNorm.includes("manteau de plumes")) {
          addEquipFortune("charme", item.name); skipCapas.add("charme");
          addEquipFortune("glamour", item.name); skipCapas.add("glamour");
          addEquipFortune("representation", item.name); skipCapas.add("representation");
          addEquipAdversite("discretion", item.name); skipCapas.add("discretion");
        } else if (nameNorm.includes("peau de charon")) {
          addEquipFortune("natation", item.name); skipCapas.add("natation");
        } else if (nameNorm.includes("armure ekkaime")) {
          addEquipFortune("intimidation", item.name); skipCapas.add("intimidation");
          addEquipAdversite("charme", item.name); skipCapas.add("charme");
          addEquipAdversite("presence apaisante", item.name); skipCapas.add("presence apaisante");
        } else if (nameNorm.includes("bandana")) {
          addEquipBonus("intimidation", 1, item.name); skipCapas.add("intimidation");
          addEquipBonus("survie", 1, item.name); skipCapas.add("survie");
        } else if (nameNorm.includes("beret")) {
          addEquipBonus("intimidation", 1, item.name); skipCapas.add("intimidation");
        } else if (nameNorm === "chapeau" || nameNorm.startsWith("chapeau ")) {
          addEquipBonus("charme", 1, item.name); skipCapas.add("charme");
        }

        // Analyse textuelle de system.effet (enchantements Éthérique, Psionique, Cristallin, Furtif, etc.)
        const parsed = parseGenericEffet(item, { skipStats, skipCapas, allowResPhys: false });

        // Fallbacks nommés si system.effet n'est pas renseigné
        if (nameNorm.includes("beret") && !parsed.matchedResMent) {
          bonusResMentEquip += 1;
        }
        if (nameNorm.includes("sac d'aventurier") && !parsed.matchedBagage) {
          bonusBagageEquip += 3;
        }
      }

      // --- B. ARMES ---
      else if (item.type === "arme") {
        if (/(?:^|\s)sai(?:\s|$)/.test(nameNorm)) {
          bonusResPhysAutres += 2;
        }
        if (nameNorm.includes("fusil de precision")) {
          addEquipFortune("observation", item.name);
        }
      }

      // --- C. ARCANOTECH (ARMES & ARTEFACTS) ---
      else if (item.type === "arcanotech") {
        let handledByName = false;

        if (nameNorm.includes("champ de force personnel")) {
          bonusResPhysAutres += 4;
          handledByName = true;
        } else if (nameNorm.includes("pulsar")) {
          bonusResMagEquip += 4;
          handledByName = true;
        } else if (nameNorm.includes("barriere psionique")) {
          bonusResMentEquip += 4;
          handledByName = true;
        } else if (nameNorm.includes("mora temporis")) {
          bonusRapiditeEquip += 4;
          handledByName = true;
        } else if (nameNorm.includes("injecteur d'urgence")) {
          multRDC *= 2;
          handledByName = true;
        } else if (nameNorm.includes("serres adamantines")) {
          addEquipFortune("escalade", item.name);
          handledByName = true;
        } else if (nameNorm.includes("automedoc")) {
          addEquipFortune("medecine", item.name);
          handledByName = true;
        } else if (nameNorm.includes("biomoniteur")) {
          addEquipFortune("survie", item.name);
          handledByName = true;
        } else if (nameNorm.includes("bottes anti-grav") || nameNorm.includes("bottes antigrav")) {
          addEquipFortune("acrobatie", item.name);
          handledByName = true;
        } else if (nameNorm.includes("catalyseur etherique")) {
          addEquipFortune("sorcellerie", item.name);
          handledByName = true;
        } else if (nameNorm.includes("catalyseur psychokinetique")) {
          addEquipFortune("spiritisme", item.name);
          handledByName = true;
        } else if (nameNorm.includes("decrypteur facial")) {
          addEquipFortune("charme", item.name);
          handledByName = true;
        } else if (nameNorm.includes("exosquelette d'assistance")) {
          addEquipFortune("effort", item.name);
          handledByName = true;
        } else if (nameNorm.includes("generateur de frequence subliminale")) {
          addEquipFortune("presence apaisante", item.name);
          handledByName = true;
        } else if (nameNorm.includes("holoenveloppe")) {
          addEquipFortune("deguisement", item.name);
          handledByName = true;
        } else if (nameNorm.includes("implant berserker")) {
          this.flags.equipBerserker = true;
          this.flags.equipBerserkerSource = item.name;
          handledByName = true;
        } else if (nameNorm.includes("lecteur analytique")) {
          addEquipFortune("investigation", item.name);
          handledByName = true;
        } else if (nameNorm.includes("masque bestial")) {
          addEquipFortune("intimidation", item.name);
          handledByName = true;
        } else if (nameNorm.includes("nanoforge")) {
          addEquipFortune("fabrication", item.name);
          handledByName = true;
        } else if (/(?:^|\s)navi(?:\s|$)/.test(nameNorm)) {
          addEquipFortune("voyage", item.name);
          handledByName = true;
        } else if (nameNorm === "reference" || nameNorm.startsWith("reference ")) {
          addEquipFortune("marchandage", item.name);
          handledByName = true;
        } else if (nameNorm.includes("scanneur")) {
          addEquipFortune("observation", item.name);
          handledByName = true;
        } else if (/(?:^|\s)scope(?:\s|$)/.test(nameNorm)) {
          this.flags.equipCancelLongRange = true;
          this.flags.equipCancelLongRangeSource = item.name;
          handledByName = true;
        } else if (nameNorm.includes("tournevis laser")) {
          addEquipFortune("reparation", item.name);
          handledByName = true;
        } else if (nameNorm.includes("turbopropulseur")) {
          addEquipFortune("charge", item.name);
          handledByName = true;
        } else if (nameNorm.includes("visiocculteur")) {
          addEquipFortune("discretion", item.name);
          handledByName = true;
        }

        // Pour les artefacts personnalisés/maison, on analyse system.effet
        if (!handledByName) {
          parseGenericEffet(item, { allowResPhys: true });
        }
      }

      // --- D. COMPOSANTS (LOGIDROÏDES & IMPLANTS BIONIQUES) ---
      else if (item.type === "composant") {
        const parsedComp = parseGenericEffet(item, { allowResPhys: true });
        if (!parsedComp.matchedMemoire && nameNorm.includes("barrette memoire")) {
          if (nameNorm.includes("expert") || nameNorm.includes("superieur")) bonusMemoireEquip += 9;
          else if (nameNorm.includes("avance")) bonusMemoireEquip += 6;
          else bonusMemoireEquip += 3;
        }
      }
    }

    // Calcul des données dérivées de Mémoire Logidroïde (base 9 cases blanches + jusqu'à 9 cases grises via Barrette mémoire)
    if (systemData.logidroide) {
      const rawMem = Array.isArray(systemData.logidroide.memoire) ? systemData.logidroide.memoire : [];
      const memArr = Array.from({ length: 18 }, (_, i) => Boolean(rawMem[i]));
      const memUsed = memArr.filter(Boolean).length;
      const memMax = Math.min(18, 9 + bonusMemoireEquip);
      systemData.logidroide.memoireUsed = memUsed;
      systemData.logidroide.memoireMax = memMax;
      systemData.logidroide.memoireBonus = bonusMemoireEquip;
      systemData.logidroide.memoireSaturee = memUsed > memMax;
    }

    // --- 1.7 SCAN DES ATOUTS ---
    let bonusPVAtouts = 0;
    let bonusPMAtouts = 0;
    let bonusResPhysAtouts = 0;
    let bonusResMagAtouts = 0;
    let bonusResMentAtouts = 0;
    let bonusBagageAtouts = 0;

    for (let item of this.items) {
      if (item.type !== "atout") continue;
      const norm = normalizeText(item.name);

      // Bonus permanents sur caractéristiques secondaires
      if (norm.includes("esprit sain")) bonusPMAtouts += 5;
      if (norm.includes("incorruptible")) bonusResMentAtouts += 4;
      if (norm.includes("renforcement astral")) bonusResMagAtouts += 4;
      if (norm.includes("poches supplementaires")) bonusBagageAtouts += 3;
      if (norm.includes("corps sain")) bonusPVAtouts += 3;
      if (norm.includes("costaud")) bonusResPhysAtouts += 4;

      // Fortune permanente sur une Capacité
      if (norm.includes("escamoteur")) addAtoutFortune("dexterite", item.name);
      if (norm.includes("mordu des moteurs")) addAtoutFortune("mecanique", item.name);
      if (norm.includes("pacificateur")) addAtoutFortune("presence apaisante", item.name);
      if (norm.includes("cavalier emerite")) addAtoutFortune("monte", item.name);
      if (norm.includes("talent")) addAtoutFortune("passion", item.name);
      if (norm.includes("retameur")) addAtoutFortune("reparation", item.name);

      // Expertise : Capacité choisie (flag ou nom entre parenthèses)
      if (norm.includes("expertise")) {
        let expCapa = item.flags?.["lore-and-legacy"]?.expertiseCapacite || "";
        if (!expCapa) {
          const mExp = String(item.name || "").match(/\(([^)]+)\)/);
          if (mExp) expCapa = mExp[1].trim();
        }
        if (expCapa) addAtoutFortune(expCapa, item.name);
      }

      // Perfectionnement (<Attribut>) -> D8 au lieu de D6
      if (norm.includes("perfectionnement")) {
        const nonFortuneAttrs = ["caractere", "discernement", "maitrise", "prestance", "robustesse", "vigueur"];
        const matchedAttr = nonFortuneAttrs.find(k => norm.includes(k)) || item.system?.attribut;
        if (matchedAttr && nonFortuneAttrs.includes(matchedAttr)) {
          this.flags.perfectionnements[matchedAttr] = true;
        }
      }

      // Effets de combat, bagage et jets spéciaux
      if (norm.includes("artiste martial")) this.flags.atoutArtisteMartial = true;
      if (norm.includes("demolisseur")) this.flags.atoutDemolisseur = true;
      if (norm.includes("lutteur")) this.flags.atoutLutteur = true;
      if (norm.includes("souplesse")) this.flags.atoutSouplesse = true;
      if (norm.includes("chanceux")) this.flags.atoutChanceux = true;
      if (norm.includes("opportuniste")) this.flags.atoutOpportuniste = true;
      if (norm.includes("barguigneur")) this.flags.atoutBarguigneur = true;
      if (norm.includes("yeux revolver")) this.flags.atoutYeuxRevolver = true;
      if (norm.includes("baroudeur")) this.flags.atoutBaroudeur = true;
      if (norm.includes("force colossale")) this.flags.atoutForceColossale = true;
    }

    sec.distanceSaut = baseSaut + bonusSautEquip;

    // --- 2. CALCUL DES CARACTÉRISTIQUES SECONDAIRES ---
    // On n'écrase automatiquement ces valeurs que s'il s'agit d'un Personnage Joueur !
    if (this.type === "personnage") {
      sec.pv.max = Math.max(1, (robustesse + vigueur) * 2 + bonusEndurance + bonusPVTraits + bonusPVAtouts);
      sec.pm.max = Math.max(0, (caractere + discernement) + bonusConcentration + (bonusMysticisme * 2) + bonusPMTraits + bonusPMEquip + bonusPMAtouts);
      sec.sb.value = Math.max(0, (robustesse * 2) + bonusEndurance + bonusSBTraits);
      if (divSBTraits) sec.sb.value = Math.ceil(sec.sb.value / 2);

      sec.resMag.value = Math.max(0, (discernement + maitrise) * 2 + bonusConcentration + bonusResMagTraits + bonusEsquive + bonusResMagEquip + bonusResMagAtouts);
      sec.resMent.value = Math.max(0, ((caractere + prestance) * 2 + bonusEspritCritique + bonusResMentTraits + bonusResMentEquip + bonusResMentAtouts) * multResMentTraits);

      // On calcule la masse corporelle uniquement sur la Robustesse pure et les mutations physiques (Traits)
      let resPhysNaturelle = (robustesse * 3) + (typeof bonusResPhysTraits !== 'undefined' ? bonusResPhysTraits : 0);
      // Le poids est défini AVANT d'ajouter l'agilité (Esquive) et l'équipement
      sec.poids.value = Math.max(0, (resPhysNaturelle * 10) + bonusPoidsTraits);

      let resPhysBase = resPhysNaturelle + modResPhysTraits + bonusEsquive + bonusResPhysAutres + bonusResPhysAtouts;
      
      let totalLegere = hasArmureLegere ? baseLegere + bonusArmureLegere : 0;
      if (isArmureLegereEndommage) totalLegere = Math.ceil(totalLegere / 2);
      
      let totalLourde = hasArmureLourde ? baseLourde + bonusArmureLourde : 0;
      if (isArmureLourdeEndommage) totalLourde = Math.ceil(totalLourde / 2);
      
      let totalBouclier = hasBouclier ? baseBouclier + bonusBouclier : 0;
      if (isBouclierEndommage) totalBouclier = Math.ceil(totalBouclier / 2);

      resPhysBase += totalLegere + totalLourde + totalBouclier;

      sec.resPhys.value = Math.max(0, resPhysBase);

      // --- APPLICATION DE LA DÉFENSE TOTALE ---
      if (this.flags["lore-and-legacy"]?.defenseTotale) {
        sec.resPhys.value *= 2;
      }

      // --- EFFETS SUR RÉSISTANCES (TRAITS & MALADIES) ---
      if (divResPhysTraits) sec.resPhys.value = Math.ceil(sec.resPhys.value / 2);
      if (divResMagTraits) sec.resMag.value = Math.ceil(sec.resMag.value / 2);
      if (divResMentTraits) sec.resMent.value = Math.ceil(sec.resMent.value / 2);

      if (maladies.detosse) {
        sec.resMag.value = Math.ceil(sec.resMag.value / 2);
      }
      if (maladies.rouscaille) {
        sec.resPhys.value = Math.ceil(sec.resPhys.value / 2);
      }

      // --- MALUS TEMPORAIRES D'ENCHANTEMENTS D'ARMES (Gravitique, Éthérique, Psionique : ÷ 2, non cumulatif) ---
      const activeEnchantDebuffs = new Set(
        (this.effects || [])
          .filter(e => !e.disabled)
          .map(e => e.getFlag("lore-and-legacy", "enchantDebuff"))
          .filter(Boolean)
      );
      if (activeEnchantDebuffs.has("gravitique")) sec.resPhys.value = Math.ceil(sec.resPhys.value / 2);
      if (activeEnchantDebuffs.has("etherique")) sec.resMag.value = Math.ceil(sec.resMag.value / 2);
      if (activeEnchantDebuffs.has("psionique")) sec.resMent.value = Math.ceil(sec.resMent.value / 2);

      // --- CALCUL DU BAGAGE ---
      sec.bagage = sec.bagage || {};
      sec.bagage.max = Math.min(18, baseBagage + bonusOptimisation + bonusBagageTraits + bonusBagageEquip + bonusBagageAtouts);
      
      sec.bagage.value = this.items.reduce((total, item) => {
        if (item.system && item.system.encombrement !== undefined) {
          let encombrement = Number(item.system.encombrement) || 0;
          // Atout Souplesse : toute armure équipée voit son Encombrement réduit de 1
          if (
            this.flags.atoutSouplesse &&
            item.type === "armure" &&
            item.system.equipe &&
            ["legere", "lourde"].includes(item.system.type)
          ) {
            encombrement = Math.max(0, encombrement - 1);
          }
          const quantite = item.system.quantite !== undefined ? Number(item.system.quantite) : 1;
          return total + (encombrement * quantite);
        }
        return total;
      }, 0) + bonusBagageUsedTraits;

      sec.bagage.surcharge = sec.bagage.value > sec.bagage.max;

      // Reste des statistiques
      sec.rdc.max = Math.max(0, (fortune + vigueur) * multRDC);
      sec.rapidite.value = Math.max(0, maitrise + vigueur + bonusRapiditeTraits + modRapiditeArmures + bonusRapiditeEquip);
      sec.sprint.value = Math.max(0, (sec.rapidite.value * 2) + modSprintTraits);

      // Application de la surcharge de bagage sur la rapidité
      if (sec.bagage.surcharge) {
        sec.rapidite.value = Math.max(1, Math.floor(sec.rapidite.value / 2));
        sec.sprint.value = Math.max(0, (sec.rapidite.value * 2) + modSprintTraits);
      }
    }

    // Énergie du Désespoir : active tant que PV < Seuil de Blessure
    this.flags.energieDesespoirActive = Boolean(
      this.flags.hasEnergieDesespoir &&
      Number(sec.sb?.value || 0) > 0 &&
      Number(sec.pv?.value ?? 0) < Number(sec.sb.value)
    );

    // --- VARIABLE D'INITIATIVE POUR LE COMBAT TRACKER ---
    // En dehors de la condition, car le Combat Tracker a aussi besoin de lire l'initiative d'un PNJ !
    const tieBreaker = this.type === "personnage" ? 0.1 : 0;
    // On sécurise avec Number() pour garantir que la valeur saisie manuellement par le MJ soit bien un chiffre
    sec.rapidite.initiative = Number(sec.rapidite.value || 0) + tieBreaker;

    // --- 3. STOCKAGE DES BONUS DE MUSCULATION ---
    sec.bonusDegatsCaC = bonusMusculation;
    sec.bonusChargeEffort = Math.ceil(bonusMusculation / 2);

    // --- 4. CALCUL DES LIMITES D'ATOUTS PAR ATTRIBUT (PROPRIÉTÉS DÉRIVÉES INVISIBLES) ---
    if (this.type === "personnage") {
      const hasEspritVif = this.items.some(i => i.type === "trait" && i.name.toLowerCase().includes("esprit vif"));
      const paliersSeuils = hasEspritVif ? [4, 8, 12] : [5, 9, 13];

      const attrConfigs = [
        { key: "caractere", label: "Caractère", short: "CAR" },
        { key: "discernement", label: "Discernement", short: "DIS" },
        { key: "maitrise", label: "Maîtrise", short: "MAÎ" },
        { key: "prestance", label: "Prestance", short: "PRE" },
        { key: "robustesse", label: "Robustesse", short: "ROB" },
        { key: "vigueur", label: "Vigueur", short: "VIG" },
        { key: "fortune", label: "Fortune", short: "FOR" }
      ];

      const parAttribut = {};
      for (const cfg of attrConfigs) {
        parAttribut[cfg.key] = {
          key: cfg.key,
          label: cfg.label,
          short: cfg.short,
          score: Number(attr[cfg.key]?.total || 0),
          paliers: 0,
          max: 0,
          actuels: 0,
          libres: 0
        };
      }

      for (const item of this.items) {
        if (item.type === "capacite") {
          const val = Number(item.system.valeur || 0);
          let attrKey = item.system.attributLie;
          // Les Atouts de Fortune dépendent des paliers de la Capacité Passion (Compagnon p. 66)
          if ((!attrKey || attrKey === "aucun") && item.name.toLowerCase().includes("passion")) {
            attrKey = "fortune";
          }
          if (parAttribut[attrKey]) {
            let count = 0;
            for (const seuil of paliersSeuils) {
              if (val >= seuil) count++;
            }
            parAttribut[attrKey].paliers += count;
          }
        } else if (item.type === "atout") {
          const attrKey = item.system.attribut || "caractere";
          if (parAttribut[attrKey]) {
            parAttribut[attrKey].actuels += 1;
          }
        }
      }

      let totalMax = 0;
      let totalActuels = 0;
      let totalLibres = 0;
      const detailsLibres = [];
      const tooltipLines = [
        `Emplacements d'Atouts libres / max (paliers ${paliersSeuils.join(", ")}) :`
      ];

      for (const cfg of attrConfigs) {
        const entry = parAttribut[cfg.key];
        entry.max = Math.min(entry.paliers, Math.max(0, entry.score));
        entry.libres = Math.max(0, entry.max - entry.actuels);

        // Propriétés dérivées invisibles sur chaque attribut du personnage
        if (attr[cfg.key]) {
          attr[cfg.key].atoutsPaliers = entry.paliers;
          attr[cfg.key].atoutsMax = entry.max;
          attr[cfg.key].atoutsActuels = entry.actuels;
          attr[cfg.key].atoutsLibres = entry.libres;
        }

        totalMax += entry.max;
        totalActuels += entry.actuels;
        totalLibres += entry.libres;

        if (entry.libres > 0) {
          detailsLibres.push({ short: cfg.short, label: cfg.label, libres: entry.libres, max: entry.max });
        }
        tooltipLines.push(`• ${cfg.label} : ${entry.libres} libre(s) / ${entry.max} max (${entry.paliers} palier(s), score ${entry.score})`);
      }

      systemData.atoutsSlots = {
        paliers: paliersSeuils,
        max: totalMax,
        actuels: totalActuels,
        libres: totalLibres,
        parAttribut,
        detailsLibres,
        tooltip: tooltipLines.join("\n")
      };
    }
  }

/**
   * Effectue un jet de Capacité (ou d'Attribut en repli)
   * @param {string} itemId - L'ID de l'objet Capacité cliqué
   * @param {Object} options - Options du jet (fortune, adversite, malus)
   */
  async rollCapacite(itemId, options = {}) {
    const capacite = this.items.get(itemId);
    if (!capacite || capacite.type !== "capacite") return;

    const nomCapa = capacite.name.toLowerCase();

    // --- REDIRECTION DES ATTAQUES VERS LES ARMES ÉQUIPÉES ---
    if (nomCapa.includes("combat rapproché") || nomCapa.includes("combat à distance")) {
      const isDistance = nomCapa.includes("combat à distance");
      const isMelee = nomCapa.includes("combat rapproché");

      const armesEquipees = this.items.filter(i => {
        if (!i.system.equipe) return false;
        if (isDistance && ((i.type === "arme" && (i.system.typeArme === "distance" || i.system.typeArme === "jet")) || (i.type === "arcanotech" && (i.system.sousType === "armeTir" || i.system.sousType === "armeJet")))) return true;
        if (isMelee && ((i.type === "arme" && (i.system.typeArme === "melee" || i.system.typeArme === "jet")) || (i.type === "arcanotech" && (i.system.sousType === "armeMelee" || i.system.sousType === "armeJet")))) return true;
        return false;
      });

      if (armesEquipees.length > 0) {
        return this.rollArme(armesEquipees[0].id, { isDistance: isDistance });
      }
    }

    return this._continueRollCapacite(capacite, nomCapa, options);
  }

  async _continueRollCapacite(capacite, nomCapa, options) {
    const capaciteValue = capacite.system.valeur;
    const attributLieKey = capacite.system.attributLie; 
    
    const attributParent = attributLieKey ? this.system.attributs[attributLieKey] : null;
    const attributValue = attributParent ? attributParent.total : 0;
    const attributNom = attributLieKey ? attributLieKey.charAt(0).toUpperCase() + attributLieKey.slice(1) : "Aucun";

    // --- HÉRITAGE DYNAMIQUE FORTUNE / ADVERSITÉ ---
    // On fusionne les valeurs de la fiche avec celles cochées dans le popup (options)
    let isFortune = capacite.system.fortune || (attributParent && attributParent.finalFortune) || options.fortune;
    let isAdversite = capacite.system.adversite || (attributParent && attributParent.finalAdversite) || options.adversite;

    // VÉRIFICATION DES BONUS DE TRAITS SUR LES CAPACITÉS
    if (nomCapa.includes("acrobatie") && this.flags?.fortuneAcrobatie) isFortune = true;
    if (nomCapa.includes("escalade") && this.flags?.fortuneEscalade) isFortune = true;
    if (nomCapa.includes("sorcellerie") && this.flags?.fortuneSorcellerie) isFortune = true;
    if (nomCapa.includes("spiritisme") && this.flags?.fortuneSpiritisme) isFortune = true;
    if (nomCapa.includes("médecine") && this.flags?.fortuneMedecine) isFortune = true;
    if (nomCapa.includes("arcanotech") && this.flags?.fortuneArcanotech) isFortune = true;
    if (nomCapa.includes("mécanique") && this.flags?.fortuneMecanique) isFortune = true;
    
    // VÉRIFICATION DES MALUS DE TRAITS SUR LES CAPACITÉS
    if (nomCapa.includes("arcanotech") && this.flags?.adversiteArcanotech) isAdversite = true;
    if (nomCapa.includes("mécanique") && this.flags?.adversiteMecanique) isAdversite = true;

    // Cas spécifique du Zazou
    const socialCapacites = ["charme", "intimidation", "provocation", "marchandage", "présence apaisante", "rhétorique", "représentation"];
    if (this.flags?.adversiteSociale && socialCapacites.some(c => nomCapa.includes(c))) {
      isAdversite = true;
    }

    // --- VÉRIFICATION DES EFFETS DE TRAITS & D'ÉQUIPEMENT SUR LA CAPACITÉ ---
    const equipEffects = this.getCapaciteEffects(capacite.name, { isPassive: !!capacite.system.passif });
    if (equipEffects.fortune) isFortune = true;
    if (equipEffects.adversite) isAdversite = true;

    const jouetDuDestinTriggered = Boolean(isFortune && this.flags?.jouetDuDestin);
    if (jouetDuDestinTriggered) isAdversite = true;
    
    // --- LECTURE DE LA CIBLE ---
    const targets = Array.from(game.user.targets);
    let cibleHTML = "";
    
    if (targets.length > 0) {
      const targetActor = targets[0].actor;
      const targetSec = targetActor.system.secondaires;
      const isPJ = targetActor.type === "personnage";
      const displayResPhys = isPJ ? targetSec.resPhys.value : "???";
      const displayResMag = isPJ ? targetSec.resMag.value : "???";
      
      if (nomCapa.includes("combat rapproché") || nomCapa.includes("combat à distance") || nomCapa.includes("charge")) {
        const resDisplay = (nomCapa.includes("charge") && this.flags?.atoutDemolisseur && isPJ)
          ? `${Math.ceil(Number(targetSec.resPhys.value || 0) / 2)} <small>(Démolisseur : ÷2)</small>`
          : displayResPhys;
        cibleHTML = `<div style="margin-top: 6px; padding: 4px; background: rgba(0,0,0,0.05); border: 1px solid #c19a5b; border-radius: 3px; font-size: 12px; color: #0e3a47;">
          🎯 <b>${targetActor.name}</b> (RÉS. PHYSIQUE : <b>${resDisplay}</b>)
        </div>`;
      } else if (nomCapa.includes("arcanotech")) {
        cibleHTML = `<div style="margin-top: 6px; padding: 4px; background: rgba(0,0,0,0.05); border: 1px solid #c19a5b; border-radius: 3px; font-size: 12px; color: #0e3a47;">
          🎯 <b>${targetActor.name}</b> (RÉS. MAGIQUE : <b>${displayResMag}</b>)
        </div>`;
      } else if ((nomCapa.includes("charme") || nomCapa.includes("intimidation")) && this.flags?.atoutYeuxRevolver) {
        const rawMent = Number(targetSec.resMent?.value || 0);
        const displayResMent = isPJ ? `${Math.ceil(rawMent / 2)} <small>(Yeux Révolver : ÷2)</small>` : "??? (÷2)";
        cibleHTML = `<div style="margin-top: 6px; padding: 4px; background: rgba(0,0,0,0.05); border: 1px solid #c19a5b; border-radius: 3px; font-size: 12px; color: #0e3a47;">
          🎯 <b>${targetActor.name}</b> (RÉS. MENTALE : <b>${displayResMent}</b>)
        </div>`;
      }
    }

    let formula = "";
    let flavorText = "";
    let typeDeDe = "d6";

    if (capaciteValue > 0) {
      typeDeDe = "d10";
      formula = `1d10 + ${capaciteValue}`;
      flavorText = `Jet de Capacité : <b>${capacite.name}</b>`;
    } else {
      const hasPerf = Boolean(attributLieKey && this.flags?.perfectionnements?.[attributLieKey]);
      typeDeDe = hasPerf ? "d8" : "d6";
      formula = `1${typeDeDe} + ${attributValue}`;
      flavorText = `Jet de repli (sans <b>${capacite.name}</b>) : Attribut <b>${attributNom}</b>${hasPerf ? ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[Perfectionnement : D8]</span>` : ""}`;
    }

    // Rappels d'Atouts contextuels (Baroudeur, Force Colossale, Barguigneur, Yeux Révolver)
    if (this.flags?.atoutBaroudeur && (nomCapa.includes("survie") || nomCapa.includes("voyage"))) {
      flavorText += ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[🧭 Baroudeur : DD -2]</span>`;
    }
    if (this.flags?.atoutForceColossale && (nomCapa.includes("effort") || nomCapa.includes("escalade"))) {
      flavorText += ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[💪 Force Colossale : DD -2]</span>`;
    }
    if (this.flags?.atoutBarguigneur && nomCapa.includes("marchandage")) {
      flavorText += ` <span style="color:#2a7b36; font-size:11px; font-weight:bold;">[💰 Barguigneur : Degré de Réussite +1 rang]</span>`;
    }
    if (this.flags?.atoutYeuxRevolver && targets.length === 0 && (nomCapa.includes("charme") || nomCapa.includes("intimidation"))) {
      flavorText += ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[👁️ Yeux Révolver : Rés. Mentale cible ÷ 2]</span>`;
    }

    // --- APPLICATION DU BONUS DE MUSCULATION (Charge / Effort) ---
    const bonusChargeEffort = Number(this.system.secondaires?.bonusChargeEffort || 0);
    if ((nomCapa.includes("charge") || nomCapa.includes("effort")) && bonusChargeEffort > 0) {
      formula += ` + ${bonusChargeEffort}`;
      flavorText += ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[+ Musculation (+${bonusChargeEffort})]</span>`;
    }

    // --- APPLICATION DES BONUS FIXES D'ÉQUIPEMENT (ex: Bandana, Béret, Chapeau) ---
    if (equipEffects.bonus !== 0) {
      const sign = equipEffects.bonus > 0 ? "+" : "-";
      formula += ` ${sign} ${Math.abs(equipEffects.bonus)}`;
      flavorText += ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[${equipEffects.bonusSources.join(", ")}]</span>`;
    }

    if (isFortune) {
      formula += ` + 1${typeDeDe}[fortune]`;
      const fortSrc = equipEffects.fortuneSources.length ? ` (${equipEffects.fortuneSources.join(", ")})` : "";
      flavorText += ` <span style="color:#2a7b36; font-weight:bold;">[+ Fort.${fortSrc}]</span>`;
    }

    if (isAdversite) {
      formula += ` - 1${typeDeDe}[adversite]`;
      const allAdvSrc = [...equipEffects.adversiteSources];
      if (jouetDuDestinTriggered && !allAdvSrc.includes("Jouet du Destin")) allAdvSrc.push("Jouet du Destin");
      const advSrc = allAdvSrc.length ? ` (${allAdvSrc.join(", ")})` : "";
      flavorText += ` <span style="color:#b32424; font-weight:bold;">[- Adv.${advSrc}]</span>`;
    }

    // --- APPLICATION DU MALUS D'ATTAQUE MULTIPLE ---
    const malus = options.malus || 0;
    if (malus > 0) {
      formula += ` - ${malus}`;
      flavorText += ` <span style="color:#b32424; font-weight:bold;">[-${malus} Attaque Multiple]</span>`;
    }

    // Ajout du bloc de cible à la fin du message
    flavorText += cibleHTML;

    let roll = new Roll(formula);

    for (let term of roll.terms) {
      if (term.flavor === "fortune") {
        if (!term.options) term.options = {};
        term.options.colorset = "fortune";
      } else if (term.flavor === "adversite") {
        if (!term.options) term.options = {};
        term.options.colorset = "adversite";
      }
    }

    await roll.evaluate();

    if (nomCapa.includes("charge") && targets.length > 0) {
      const targetToken = targets[0];
      const targetActor = targetToken.actor;
      let resistance = Number(targetActor?.system?.secondaires?.resPhys?.value || 0);
      if (this.flags?.atoutDemolisseur) {
        resistance = Math.ceil(resistance / 2);
      }
      const result = this._getDegreeOfSuccess(roll, resistance, typeDeDe);
      
      let extraText = `<div style="margin-top: 6px; padding: 4px; background: rgba(0,0,0,0.05); border: 1px solid #c19a5b; border-radius: 3px; font-size: 12px; color: #0e3a47;">
        <p><b>${targetActor.name}</b>${this.flags?.atoutDemolisseur ? ` <small style="color:#0e3a47;">[Démolisseur : Rés. Phys. ${resistance}]</small>` : ""} → <span style="color:${result.success ? "#2b7a4b" : "#b32424"}; font-weight:bold;">${result.degreeLabel}</span></p>`;

      if (result.success) {
        if (["standard", "major", "spectacular"].includes(result.degree)) {
          extraText += `<p style="color: #b32424; font-weight: bold; font-size: 11px;">💥 Cible RENVERSÉE !</p>`;
          // Toggle status 'prone' onto target if they don't have it already
          if (!targetActor.statuses.has("prone")) {
             await targetActor.toggleStatusEffect("prone", { active: true });
          }
        } else if (result.degree === "partial") {
          extraText += `<p style="color: #555; font-style: italic; font-size: 11px;">Dégâts uniquement, la cible n'est pas renversée.</p>`;
        }
      } else {
         extraText += `<p style="color: #555; font-style: italic; font-size: 11px;">La charge échoue.</p>`;
      }
      extraText += `</div>`;
      flavorText += extraText;
    }

    roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor: flavorText
    });
  }

  async rollAttribut(attrKey, options = {}) {
    if (!this.system.attributs[attrKey]) return;

    const attribut = this.system.attributs[attrKey];
    const attrScore = attribut.total || 0;
    
    const nomsFormates = { caractere: "Caractère", discernement: "Discernement", maitrise: "Maîtrise", prestance: "Prestance", robustesse: "Robustesse", vigueur: "Vigueur", fortune: "Fortune" };
    const nomAffiche = nomsFormates[attrKey] || attrKey;

    const hasPerf = Boolean(this.flags?.perfectionnements?.[attrKey]);
    const die = hasPerf ? "d8" : "d6";

    let formula = `1${die} + ${attrScore}`;
    let flavorText = options.sortilegeName ? `Jet de Sortilège : <b>${options.sortilegeName}</b> (repli : Discernement)` : `Jet d'Attribut : <b>${nomAffiche}</b>`;
    if (hasPerf) {
      flavorText += ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[Perfectionnement : D8]</span>`;
    }

    const energieFortune = options.fortune === undefined && Boolean(this.flags?.energieDesespoirActive);
    const isFortune = options.fortune !== undefined ? options.fortune : (attribut.finalFortune || energieFortune);
    const berserkerAdversite = options.adversite === undefined && Boolean(this.flags?.equipBerserker);
    const jouetDuDestinTriggered = Boolean(isFortune && this.flags?.jouetDuDestin);
    const isAdversite = options.adversite !== undefined ? options.adversite : (attribut.finalAdversite || berserkerAdversite || jouetDuDestinTriggered);

    if (isFortune) {
      formula += ` + 1${die}[fortune]`;
      const fortSrc = energieFortune ? ` (Énergie du Désespoir)` : "";
      flavorText += ` <span style="color:#2a7b36; font-weight:bold;">[+ Fortune${fortSrc}]</span>`;
    }

    if (isAdversite) {
      formula = `1${die} + max(0, ${attrScore} - 1${die}[adversite])${isFortune ? ` + 1${die}[fortune]` : ""}`;
      const advSources = [];
      if (berserkerAdversite) advSources.push(this.flags.equipBerserkerSource || "Implant berserker");
      if (jouetDuDestinTriggered) advSources.push("Jouet du Destin");
      const advSrc = advSources.length ? ` (${advSources.join(", ")})` : "";
      flavorText += ` <span style="color:#b32424; font-weight:bold;">[- Adversité${advSrc}]</span>`;
    }
    
    let roll = new Roll(formula);

    for (let term of roll.terms) {
      if (term.flavor === "fortune") {
        if (!term.options) term.options = {};
        term.options.colorset = "fortune";
      } else if (term.flavor === "adversite") {
        if (!term.options) term.options = {};
        term.options.colorset = "adversite";
      }
    }

    await roll.evaluate();
    roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: this }), flavor: flavorText });
  }

  async rollArme(itemId, options = {}) {
    const arme = this.items.get(itemId);
    if (!arme || !arme.system.equipe) return;

    let isRafale = false;
    let isLonguePortee = false;
    let measuredDist = 0;
    let hasMeasuredDist = false;
    const isDistance = options.isDistance !== undefined ? options.isDistance : (arme.type === "arme" ? (arme.system.typeArme === "distance" || arme.system.typeArme === "jet") : (arme.system.sousType === "armeTir" || arme.system.sousType === "armeJet"));

    // --- 1. GESTION DE LA PORTÉE ET DES MUNITIONS ---
    if (isDistance) {
      const vig = Number(this.system.attributs.vigueur.total || 0);
      const porteeStr = arme.system.portee || "0/0";
      const parts = porteeStr.split('/');
      
      // Traducteur : convertit "Vig x2" ou "20m" en un chiffre exploitable
      const parsePortee = (str) => {
        if (!str) return 0;
        let s = str.toLowerCase().replace(/m/g, '').trim();
        if (s.includes('vig')) {
          let mult = s.match(/x\s*(\d+)/);
          return mult ? vig * parseInt(mult[1]) : vig;
        }
        return parseInt(s) || 0;
      };

      const porteeMoyenne = parsePortee(parts[0]);
      let porteeMax = parsePortee(parts[1] || parts[0]);
      if (this.flags?.mauvaiseVueActive && porteeMax > 0) {
        porteeMax = Math.floor(porteeMax / 2);
      }

      // Vérification des tokens sur la carte
      const activeToken = this.getActiveTokens()[0];
      const targets = [...(game.user.targets || [])];
      const canAutoCalc = activeToken && targets.length > 0;

     if (canAutoCalc) {
        let maxDist = 0;
        for (let t of targets) {
           let dist = 0;
           
           // Nouvelle méthode (Foundry V12+)
           if (canvas.grid.measurePath) {
             dist = canvas.grid.measurePath([activeToken.center, t.center]).distance;
           } 
           // Ancienne méthode (Foundry V11 et inférieur)
           else if (canvas.grid.measureDistances) {
             const ray = new Ray(activeToken.center, t.center);
             dist = canvas.grid.measureDistances([{ ray }], { gridSpaces: true })[0];
           }
           
           if (dist > maxDist) maxDist = dist;
        }
        measuredDist = maxDist;
        hasMeasuredDist = true;
        
        // Bloque le tir si la cible est trop loin (et que la portée max est renseignée)
        if (maxDist > porteeMax && porteeMax > 0) {
           ui.notifications.error(`Cible hors de portée (${Math.round(maxDist)}m > ${porteeMax}m) !`);
           return;
        } else if (maxDist > porteeMoyenne && porteeMoyenne > 0) {
           isLonguePortee = true;
        }
      }

      const tirData = await this._gererTirDistance(arme, canAutoCalc);
      if (!tirData.continue) return; 
      
      isRafale = tirData.isRafale;
      // Si pas de calcul auto, on prend la valeur de la case à cocher
      if (!canAutoCalc && tirData.isLonguePortee) {
         isLonguePortee = true;
      }
    }

    // Scope : annule l'Adversité due à la longue portée
    let scopeCancelledLongRange = false;
    if (isLonguePortee && this.flags?.equipCancelLongRange) {
      isLonguePortee = false;
      scopeCancelledLongRange = true;
    }

    // Fusil de précision : Adversité si la cible est à moins de 50m
    const isFusilPrecision = LoreAndLegacyActor.normalizeText(arme.name).includes("fusil de precision");
    const isCourteDistanceSniper = isDistance && isFusilPrecision && hasMeasuredDist && measuredDist > 0 && measuredDist < 50;

    // --- 2. PRÉPARATION DES STATISTIQUES ---
    const isArcanotech = arme.type === "arcanotech";
    const enchantKey = !isArcanotech ? (arme.system.enchantement || "") : "";
    const enchantCfg = getEnchantementArme(enchantKey);
    // Si c'est une arme de jet utilisée au contact, skillName sera 'combat rapproché', sinon 'combat à distance'
    const skillName = isArcanotech ? "arcanotech" : (isDistance ? "combat à distance" : "combat rapproché");
    const competence = this.items.find(item => item.type === "capacite" && item.name.toLowerCase().includes(skillName));
    
    const attributKey = competence?.system.attributLie || (isArcanotech ? "discernement" : "maitrise");
    const attribut = this.system.attributs[attributKey] || this.system.attributs.maitrise;
    const score = competence ? Number(competence.system.valeur || 0) : 0;
    const usesAttribute = !competence || score <= 0;
    const baseScore = usesAttribute ? Number(attribut.total || 0) : score;
    const die = usesAttribute ? (this.flags?.perfectionnements?.[attributKey] ? "d8" : "d6") : "d10";
    
    let isFortune = competence ? competence.system.fortune || attribut.finalFortune : attribut.finalFortune;
    let isAdversite = competence ? competence.system.adversite || attribut.finalAdversite : attribut.finalAdversite;

    if (isArcanotech && this.flags?.fortuneArcanotech) isFortune = true;
    if (isArcanotech && this.flags?.adversiteArcanotech) isAdversite = true;

    // Effets de Traits et d'équipement sur le jet d'attaque (Brutal, Finesse, Sale Caractère, Implant berserker, Énergie du Désespoir...)
    const equipEffects = this.getCapaciteEffects(skillName, { forceCombat: true, isAttackRoll: true });
    if (equipEffects.fortune) isFortune = true;
    if (equipEffects.adversite) isAdversite = true;

    const getWeaponEquipOrder = (w) => {
      const ord = w.flags?.["lore-and-legacy"]?.equipOrder;
      return (typeof ord === "number" && Number.isFinite(ord)) ? ord : 0;
    };
    const equippedWeapons = this.items
      .filter(i => i.system?.equipe && (i.type === "arme" || (i.type === "arcanotech" && ["armeMelee", "armeTir", "armeJet"].includes(i.system.sousType))))
      .sort((a, b) => (getWeaponEquipOrder(a) - getWeaponEquipOrder(b)) || a.name.localeCompare(b.name));

    let bonusMainDominante = 0;
    if (this.flags?.mainDominante && arme.system.mains !== "2M") {
      const armeNorm = LoreAndLegacyActor.normalizeText(arme.name);
      const isNatural = armeNorm.includes("mains nues") || armeNorm.includes("poings d'acier") || armeNorm.includes("morsure");
      if (!isNatural && equippedWeapons.length > 0 && equippedWeapons[0].id === arme.id) {
        bonusMainDominante = 2;
      }
    }

    // --- GESTION DU TRAIT AMBIDEXTRE (Compagnon p. 41 : 2e attaque gratuite UNIQUEMENT avec la seconde main, hors armes 2M) ---
    const hasAmbidextre = Boolean(this.flags?.ambidextre);
    const isTwoHanded = arme.system.mains === "2M";
    const equipped1M = equippedWeapons.filter(w => w.system.mains !== "2M");
    const isOffhandSlot = equippedWeapons.length >= 2 && equippedWeapons[0].id !== arme.id;
    let ambidextreFlavor = "";

    if (game.combat?.started) {
      const turnKey = `${game.combat.id}:${game.combat.round}:${game.combat.turn}`;
      const turnState = this.getFlag("lore-and-legacy", "ambidextreTurn") || null;

      if (!turnState || turnState.key !== turnKey) {
        // 1re attaque du tour
        if (this.isOwner) {
          try {
            await this.setFlag("lore-and-legacy", "ambidextreTurn", {
              key: turnKey,
              firstWeaponId: arme.id,
              firstWeaponName: arme.name,
              firstWas2M: isTwoHanded,
              offhandUsed: false
            });
          } catch (_e) { /* silencieux */ }
        }
        if (hasAmbidextre && !isTwoHanded && equipped1M.length >= 2) {
          ambidextreFlavor = `<br><span style="color:#0e3a47; font-weight:bold; font-size:11px;">[⚔️ Ambidextre : 2e attaque gratuite disponible avec votre seconde main]</span>`;
        }
      } else if (hasAmbidextre) {
        // Attaque supplémentaire dans le même tour
        if (isTwoHanded || turnState.firstWas2M) {
          ui.notifications.warn("Ambidextre : les armes à deux mains (2M) ne permettent pas d'effectuer une seconde attaque gratuite (Compagnon p. 41).");
          ambidextreFlavor = `<br><span style="color:#b36224; font-weight:bold; font-size:11px;">[⚠️ Arme à 2 mains : pas de 2e attaque gratuite (Ambidextre)]</span>`;
        } else if (turnState.offhandUsed) {
          ui.notifications.info("Ambidextre : votre seconde attaque gratuite de ce tour a déjà été utilisée.");
          ambidextreFlavor = `<br><span style="color:#555; font-style:italic; font-size:11px;">[Ambidextre : 2e attaque gratuite déjà consommée ce tour-ci]</span>`;
        } else if (arme.id === turnState.firstWeaponId) {
          ui.notifications.warn("Ambidextre : vous avez déjà attaqué avec cette arme ce tour-ci. La 2e attaque gratuite doit être portée avec votre seconde main !");
          ambidextreFlavor = `<br><span style="color:#b36224; font-weight:bold; font-size:11px;">[⚠️ Même arme : la 2e attaque gratuite d'Ambidextre doit utiliser la seconde main]</span>`;
        } else {
          if (this.isOwner) {
            try {
              await this.setFlag("lore-and-legacy", "ambidextreTurn", { ...turnState, offhandUsed: true });
            } catch (_e) { /* silencieux */ }
          }
          ambidextreFlavor = `<br><span style="color:#2a7b36; font-weight:bold; font-size:12px;">[⚔️ Ambidextre : 2e attaque gratuite (Seconde main) !]</span>`;
        }
      }
    } else if (isOffhandSlot) {
      // Hors combat structuré Foundry : indication claire basée sur l'emplacement Arme Secondaire
      if (hasAmbidextre && !isTwoHanded) {
        ambidextreFlavor = `<br><span style="color:#2a7b36; font-weight:bold; font-size:12px;">[⚔️ Ambidextre : 2e attaque gratuite (Seconde main)]</span>`;
      } else if (hasAmbidextre && isTwoHanded) {
        ambidextreFlavor = `<br><span style="color:#b36224; font-weight:bold; font-size:11px;">[⚠️ Arme à 2 mains : non affectée par le Trait Ambidextre]</span>`;
      } else {
        ambidextreFlavor = `<br><span style="color:#555; font-style:italic; font-size:11px;">[Main secondaire — sans Trait Ambidextre : pas d'attaque gratuite]</span>`;
      }
    }

    const effectiveScore = baseScore + Number(equipEffects.bonus || 0) + bonusMainDominante;
    const jouetDuDestinTriggered = Boolean(isFortune && this.flags?.jouetDuDestin);

    // --- 3. LANCEMENT DES DÉS ---
    const nbTirs = isRafale ? 2 : 1;

    for (let tir = 1; tir <= nbTirs; tir++) {
      let extraFlavor = "";
      
      // On cumule l'Adversité du personnage avec l'Adversité de la longue portée, courte portée sniper ou Jouet du Destin
      let currentAdversite = isAdversite || isLonguePortee || isCourteDistanceSniper || jouetDuDestinTriggered;

      if (scopeCancelledLongRange && tir === 1) {
        extraFlavor += `<br><span style="color:#2a7b36; font-weight:bold; font-size:12px;">[🔭 ${this.flags.equipCancelLongRangeSource || "Scope"} : Adversité longue portée annulée]</span>`;
      }

      if (isLonguePortee && tir === 1) {
        extraFlavor += `<br><span style="color:#b32424; font-weight:bold; font-size:12px;">[🎯 LONGUE PORTÉE : Adversité]</span>`;
      }

      if (isCourteDistanceSniper && tir === 1) {
        extraFlavor += `<br><span style="color:#b32424; font-weight:bold; font-size:12px;">[🎯 CIBLE &lt; 50m (${Math.round(measuredDist)}m) : Adversité]</span>`;
      }

      if (ambidextreFlavor && tir === 1) {
        extraFlavor += ambidextreFlavor;
      }

      if (bonusMainDominante > 0 && tir === 1) {
        extraFlavor += `<br><span style="color:#0e3a47; font-weight:bold; font-size:11px;">[Main Dominante (+${bonusMainDominante})]</span>`;
      }
      if (equipEffects.bonus !== 0 && tir === 1) {
        extraFlavor += `<br><span style="color:#0e3a47; font-weight:bold; font-size:11px;">[${equipEffects.bonusSources.join(", ")}]</span>`;
      }
      if (equipEffects.fortuneSources.length > 0 && tir === 1) {
        extraFlavor += `<br><span style="color:#2a7b36; font-weight:bold; font-size:11px;">[+ Fort. (${equipEffects.fortuneSources.join(", ")})]</span>`;
      }
      const advDisplaySources = [...equipEffects.adversiteSources];
      if (jouetDuDestinTriggered && !advDisplaySources.includes("Jouet du Destin")) advDisplaySources.push("Jouet du Destin");
      if (advDisplaySources.length > 0 && tir === 1) {
        extraFlavor += `<br><span style="color:#b32424; font-weight:bold; font-size:11px;">[- Adv. (${advDisplaySources.join(", ")})]</span>`;
      }

      if (isRafale) {
        if (tir === 1) {
          extraFlavor += `<br><span style="color:#0e3a47; font-weight:bold; font-size:12px;">[🔥 TIR EN RAFALE : 1er Tir]</span>`;
        } else if (tir === 2) {
          currentAdversite = true; // Recul de l'arme
          extraFlavor = `<br><span style="color:#b32424; font-weight:bold; font-size:12px;">[🔥 TIR EN RAFALE : 2e Tir (Recul)]</span>`;
        }
      }

      let formula = `1${die} + ${effectiveScore}`;
      if (isFortune) formula += ` + 1${die}[fortune]`;
      if (currentAdversite) {
        formula = `1${die} + max(0, ${effectiveScore} - 1${die}[adversite])${isFortune ? ` + 1${die}[fortune]` : ""}`;
      }

      const roll = new Roll(formula);
      for (const term of roll.terms) {
        if (term.flavor === "fortune") {
          term.options ??= {};
          term.options.colorset = "fortune";
        } else if (term.flavor === "adversite") {
          term.options ??= {};
          term.options.colorset = "adversite";
        }
      }

      await roll.evaluate();

      const targets = [...(game.user.targets || [])];
      const isCristallin = enchantKey === "cristallin";
      const isPerforant = enchantKey === "perforant";
      const resistanceKey = (isArcanotech || isCristallin) ? "resMag" : "resPhys";
      const armeNormLutteur = LoreAndLegacyActor.normalizeText(arme.name);
      const isMainsNuesLutteur = armeNormLutteur.includes("mains nues") || armeNormLutteur.includes("poings d'acier");
      const targetResultParts = [];

      if (enchantCfg && tir === 1) {
        extraFlavor += `<br><span style="color:#4a2c66; font-weight:bold; font-size:11px;">[${enchantCfg.icon} Enchantement ${enchantCfg.label} : ${enchantCfg.short}]</span>`;
      }

      for (const token of targets) {
        const targetActor = token.actor;
        let resistance = Number(targetActor?.system?.secondaires?.[resistanceKey]?.value || 0);

        // Sur les PNJ (stats manuelles), applique un éventuel malus actif Gravitique / Éthérique (÷ 2)
        if (targetActor?.type === "pnj") {
          const debuffMatch = resistanceKey === "resPhys" ? "gravitique" : "etherique";
          const hasDebuff = targetActor.effects?.some(e => !e.disabled && e.getFlag("lore-and-legacy", "enchantDebuff") === debuffMatch);
          if (hasDebuff) resistance = Math.ceil(resistance / 2);
        }

        // Enchantement Perforant : ignore 4 points de Résistance Physique
        if (isPerforant && resistanceKey === "resPhys") {
          resistance = Math.max(0, resistance - 4);
        }

        const result = this._getDegreeOfSuccess(roll, resistance, die);
        const targetLabel = targetActor?.name || token.name;
        const isStandardPlus = ["standard", "major", "spectacular"].includes(result.degree);

        const damageButton = result.damageMultiplier > 0
          ? `<button type="button" class="lnl-damage-roll" data-actor-uuid="${this.uuid}" data-item-id="${arme.id}" data-target-name="${encodeURIComponent(targetLabel)}" data-target-uuid="${token.document.uuid}" data-degree="${result.degree}" data-multiplier="${result.damageMultiplier}"><i class="fas fa-dice-d8"></i> Lancer les dégâts</button>`
          : "";

        let extraEffectsHtml = "";
        if (this.flags?.atoutLutteur && isMainsNuesLutteur && isStandardPlus) {
          if (hasEquippedArmorEnchantment(targetActor, "cryonique")) {
            extraEffectsHtml += `<br><span style="color:#0e3a47; font-weight:bold; font-size:11px;">❄️ Armure Cryonique : immunité au Renversement (Lutteur annulé) !</span>`;
          } else {
            extraEffectsHtml += `<br><span style="color:#b32424; font-weight:bold; font-size:11px;">🤼 Lutteur : Cible RENVERSÉE !</span>`;
            if (targetActor?.isOwner && !targetActor.statuses.has("prone")) {
              await targetActor.toggleStatusEffect("prone", { active: true });
            }
          }
        }

        // Déclenchement des effets d'Enchantement sur Réussite Standard ou supérieure
        if (enchantCfg && isStandardPlus) {
          if (enchantCfg.targetEffect) {
            if (targetActor?.isOwner) {
              const effRes = await applyWeaponEnchantmentOnTarget(targetActor, enchantKey);
              if (effRes.blockedBy) {
                extraEffectsHtml += `<br><span style="color:#0e3a47; font-weight:bold; font-size:11px;">🛡️ ${effRes.blockedBy} — effet ${enchantCfg.label} annulé !</span>`;
              } else if (effRes.applied) {
                extraEffectsHtml += `<br><span style="color:#4a2c66; font-weight:bold; font-size:11px;">${enchantCfg.icon} ${enchantCfg.label} : ${enchantCfg.targetEffect.label} (appliqué)</span>`;
              }
            } else if (targetActor) {
              extraEffectsHtml += `<br><span style="color:#4a2c66; font-weight:bold; font-size:11px;">${enchantCfg.icon} ${enchantCfg.label} : ${enchantCfg.targetEffect.label}</span><button type="button" class="lnl-apply-enchant-effect" data-target-uuid="${token.document.uuid}" data-enchant="${enchantKey}" style="margin-top:3px; background:#4a2c66; color:#fff; border:none; padding:3px 6px; border-radius:3px; font-size:11px;">${enchantCfg.icon} Appliquer ${enchantCfg.label}</button>`;
            }
          } else if (enchantKey === "energetique") {
            extraEffectsHtml += `<br><span style="color:#2a7b36; font-weight:bold; font-size:11px;">✨ Énergétique : Dé de Fortune sur le Jet de Dégâts !</span>`;
          }
        }

        if (enchantKey === "electromagnetique" && result.damageMultiplier > 0 && isTargetElectronic(targetActor)) {
          extraEffectsHtml += `<br><span style="color:#b36224; font-weight:bold; font-size:11px;">⚡ Électromagnétique : Cible Électronique (Dégâts ×2) !</span>`;
        }

        targetResultParts.push(`<p><b>${targetLabel}</b> → <span style="color:${result.success ? "#2b7a4b" : "#b32424"}; font-weight:bold;">${result.degreeLabel}</span>${extraEffectsHtml}${damageButton}</p>`);
      }
      const targetResults = targetResultParts.join("");

      const targetFlavor = targetResults || `
        <p style="text-align: center; margin-bottom: 5px; color: #555; font-style: italic;">Aucune cible sélectionnée.</p>
        <button type="button" class="lnl-manual-damage-roll" data-actor-uuid="${this.uuid}" data-item-id="${arme.id}">
          <i class="fas fa-bullseye"></i> Lancer les dégâts (Manuel)
        </button>
      `;
      
      const skillLabel = competence ? competence.name : `Attribut : ${attributKey === "discernement" ? "Discernement" : "Maîtrise"} (sans ${skillName})`;
      const weaponLabel = isArcanotech
        ? `${arme.name} (Arcanotech)`
        : (enchantCfg ? `${arme.name} (${enchantCfg.label})` : arme.name);

      roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        flavor: `Jet d'attaque : <b>${weaponLabel}</b><br>${skillLabel}${extraFlavor}<br>${targetFlavor}`
      });
    }
  }

  async promptManualDamage(itemId) {
    const arme = this.items.get(itemId);
    if (!arme) return;

    const dialogContent = `
      <div style="text-align: center; margin-bottom: 10px;">
        <p>L'attaque avec <b>${arme.name}</b> a touché !</p>
        <p style="font-size: 12px; color: #555;">Choisissez le degré de réussite obtenu :</p>
      </div>
    `;

    new Dialog({
      title: "⚔️ Jet de dégâts manuel",
      content: dialogContent,
      buttons: {
        partial: { label: "Partielle (x0.5)", callback: () => this.rollArmeDegats(itemId, "Cible Inconnue", "Réussite partielle", 0.5) },
        standard: { label: "Standard (x1)", callback: () => this.rollArmeDegats(itemId, "Cible Inconnue", "Réussite standard", 1) },
        major: { label: "Majeure (x1.5)", callback: () => this.rollArmeDegats(itemId, "Cible Inconnue", "Réussite majeure", 1.5) },
        spectacular: { label: "Spectaculaire (x2)", callback: () => this.rollArmeDegats(itemId, "Cible Inconnue", "Réussite spectaculaire", 2) }
      },
      default: "standard"
    }, { width: 500 }).render(true);
  }

  _getDegreeOfSuccess(roll, difficulty, die) {
    const total = Number(roll.total || 0);
    const halfDifficulty = Math.ceil(difficulty / 2);
    const majorDifficulty = Math.ceil(difficulty * 1.5);
    
    const fortuneOnOne = Boolean(this.flags?.convergenceCosmique || this.flags?.atoutChanceux);
    const adversityOnOne = Boolean(this.flags?.convergenceCosmique);
    const fortuneMax = roll.dice.some(term => term.flavor === "fortune" && (Number(term.total) === term.faces || (fortuneOnOne && Number(term.total) === 1)));
    const adversityMax = roll.dice.some(term => term.flavor === "adversite" && (Number(term.total) === term.faces || (adversityOnOne && Number(term.total) === 1)));

    let degree;
    if (total < halfDifficulty) degree = "failure";
    else if (total < difficulty) degree = "partial";
    else if (total >= majorDifficulty) degree = "major";
    else degree = "standard";

    let isCoupDuSort = false;
    if (fortuneMax && adversityMax) {
      isCoupDuSort = true;
    } else {
      if (["standard", "major"].includes(degree) && fortuneMax) degree = "spectacular";
      else if (["failure", "partial"].includes(degree) && adversityMax) degree = "disastrous";
    }

    const labels = {
      failure: "Échec", partial: "Réussite partielle (effet / 2)", standard: "Réussite standard",
      major: "Réussite majeure (effet x 1,5)", spectacular: "Réussite spectaculaire (effet x 2)", disastrous: "!! ÉCHEC DÉSASTREUX !!"
    };

    let finalLabel = labels[degree];
    if (isCoupDuSort) {
       finalLabel += ` <br><span style="color:#d97711; font-weight:bold; font-size:14px; text-transform:uppercase;">⚡ Coup du Sort ⚡</span>`;
    }
    if (degree === "spectacular" && this.flags?.atoutOpportuniste) {
      finalLabel += ` <br><span style="color:#2a7b36; font-weight:bold; font-size:12px;">✨ Opportuniste : Dés de Fortune régénérés !</span>`;
      if (this.type === "personnage") {
        const maxFort = Number(this.system.attributs?.fortune?.total || 0);
        const curFort = Number(this.system.attributs?.fortune?.value || 0);
        if (maxFort > curFort) {
          this.update({ "system.attributs.fortune.value": maxFort });
        }
      }
    }

    const multipliers = { failure: 0, partial: 0.5, standard: 1, major: 1.5, spectacular: 2, disastrous: 0 };
    return { degree, degreeLabel: finalLabel, damageMultiplier: multipliers[degree], success: !["failure", "disastrous"].includes(degree) };
  }

async rollArmeDegats(itemId, targetName, degree, multiplier, targetUuid = null) {
    const arme = this.items.get(itemId);
    if (!arme) return;

    const enchantKey = arme.type === "arme" ? (arme.system.enchantement || "") : "";
    const enchantCfg = getEnchantementArme(enchantKey);

    let formula = arme.system.degats || "1d8";
    const dieMatch = formula.toLowerCase().match(/d\d+/);
    const die = dieMatch ? `1${dieMatch[0]}` : "1d8";

    const weaponDisplayName = arme.type === "arcanotech"
      ? `${arme.name} (Arcanotech)`
      : (enchantCfg ? `${arme.name} (${enchantCfg.label})` : arme.name);

    let flavorText = `Dégâts : <b>${weaponDisplayName}</b> contre <b>${targetName}</b><br><span style="font-size:12px; font-style: italic; color: #555;">Degré : ${degree} (multiplicateur x${multiplier})</span>`;

    // --- DÉTECTION DU TYPE D'ARME (Déplacée en haut pour servir à tout le monde) ---
    const isMelee = (arme.type === "arme" && arme.system.typeArme === "melee") || 
                    (arme.type === "arcanotech" && arme.system.sousType === "armeMelee");

    // --- APPLICATION DE LA MUSCULATION ---
    const bonusMusculation = Number(this.system.secondaires?.bonusDegatsCaC || 0);
    if (isMelee && bonusMusculation > 0) {
      formula = `(${formula}) + ${bonusMusculation}`;
      flavorText += `<br><span style="color:#0e3a47; font-size:11px; font-weight:bold;">[+ Musculation (+${bonusMusculation})]</span>`;
    }

    // --- APPLICATION DE L'ATOUT ARTISTE MARTIAL (+2 dégâts en Combat Rapproché avant Degré de Réussite) ---
    if (isMelee && this.flags?.atoutArtisteMartial) {
      formula = `(${formula}) + 2`;
      flavorText += `<br><span style="color:#0e3a47; font-size:11px; font-weight:bold;">[+ Artiste Martial (+2)]</span>`;
    }

    // --- GESTION DE L'ARME ENDOMMAGÉE (Adamantin protège contre l'endommagement) ---
    if (arme.system.endommage && enchantKey !== "adamantin") {
      formula = `(${formula}) - ${die}[adversite]`;
      flavorText += `<br><span style="color:#b32424; font-size:11px; font-weight:bold;">[- Adversité (Arme endommagée)]</span>`;
    }

    // --- ENCHANTEMENT ÉNERGÉTIQUE (Réussite Standard+ : Dé de Fortune sur les dégâts) ---
    if (enchantKey === "energetique" && Number(multiplier) >= 1) {
      formula = `(${formula}) + ${die}[fortune]`;
      flavorText += `<br><span style="color:#2a7b36; font-size:11px; font-weight:bold;">[✨ Énergétique (+${die} Fortune)]</span>`;
    }

    // --- CORRECTION DU BUG ARCANOTECH ---
    if (arme.type === "arcanotech") {
      const isFortune = arme.system.fortune;
      const isAdversite = arme.system.adversite;

      if (isFortune) {
        formula = `(${formula}) + ${die}[fortune]`;
        flavorText += `<br><span style="color:#2a7b36; font-size:11px; font-weight:bold;">[+ Fortune Arcanique]</span>`;
      }
      
      if (isAdversite) {
        formula = `(${formula}) - ${die}[adversite]`;
        flavorText += `<br><span style="color:#b32424; font-size:11px; font-weight:bold;">[- Adversité (Mal identifié)]</span>`;
      }
    }

    // --- TRAITS SUR LES JETS DE DÉGÂTS (Finesse, Brutal, Boucher) ---
    if (this.flags?.traitFinesse) {
      formula = `(${formula}) + ${die}[fortune]`;
      flavorText += `<br><span style="color:#2a7b36; font-size:11px; font-weight:bold;">[+ Fortune (Finesse)]</span>`;
    }
    if (this.flags?.traitBrutalMalus) {
      formula = `(${formula}) - ${die}[adversite]`;
      flavorText += `<br><span style="color:#b32424; font-size:11px; font-weight:bold;">[- Adversité (Brutal)]</span>`;
    }
    if (this.flags?.boucher) {
      flavorText += `<br><span style="color:#b32424; font-size:11px; font-weight:bold;">[🔪 Boucher : Seuil de Blessure cible / 2]</span>`;
    }

    const roll = await new Roll(formula, this.getRollData()).evaluate();
    
    for (const term of roll.dice) {
      if (term.flavor === "fortune") term.options.colorset = "fortune";
      else if (term.flavor === "adversite") term.options.colorset = "adversite";
    }

    let baseDamage = roll.total;

    // --- APPLICATION DU TRAIT MAIN LOURDE ---
    if (this.flags?.mainLourde) {
      const isUnarmed = arme.name.toLowerCase().includes("mains nues") || 
                        arme.name.toLowerCase().includes("poings d'acier") || 
                        arme.name.toLowerCase().includes("morsure");
      
      // S'applique aux armes de mêlée, mais PAS aux attaques naturelles
      // La variable isMelee est lue directement depuis le haut de la méthode
      if (isMelee && !isUnarmed) {
        baseDamage = Math.ceil(baseDamage * 1.5);
        flavorText += `<br><span style="color:#b32424; font-size:11px; font-weight:bold;">[+ Main Lourde (Dégâts x1,5)]</span>`;
      }
    }

    // Résolution de la cible (pour enchantements d'arme et d'armure cible)
    let targetActor = null;
    if (targetUuid) {
      const doc = await fromUuid(targetUuid);
      targetActor = doc instanceof Actor ? doc : doc?.actor;
    }

    // --- ENCHANTEMENT ÉLECTROMAGNÉTIQUE (Dégâts doublés contre les cibles Électroniques) ---
    if (enchantKey === "electromagnetique") {
      if (targetActor && isTargetElectronic(targetActor)) {
        baseDamage *= 2;
        flavorText += `<br><span style="color:#b36224; font-size:11px; font-weight:bold;">[⚡ Électromagnétique : Dégâts ×2 vs cible Électronique]</span>`;
      } else if (!targetUuid) {
        flavorText += `<br><span style="color:#7c5c26; font-size:11px; font-style:italic;">[⚡ Électromagnétique : doubler les dégâts si la cible possède le Trait Électronique]</span>`;
      }
    }

    // Calcul final avec le multiplicateur de degré de réussite
    let adjustedTotal = Math.max(0, Math.ceil(baseDamage * Number(multiplier)));

    // --- PROTECTIONS D'ARMURE ENCHANTÉE SUR LA CIBLE (Kinétique ÷2 mêlée, Électromagnétique ÷2 distance) ---
    if (targetActor && isMelee && hasEquippedArmorEnchantment(targetActor, "kinetique")) {
      adjustedTotal = Math.ceil(adjustedTotal / 2);
      flavorText += `<br><span style="color:#0e3a47; font-size:11px; font-weight:bold;">[💥 Armure Kinétique (${targetName}) : Dégâts de mêlée ÷ 2]</span>`;
    } else if (targetActor && !isMelee && hasEquippedArmorEnchantment(targetActor, "electromagnetique")) {
      adjustedTotal = Math.ceil(adjustedTotal / 2);
      flavorText += `<br><span style="color:#0e3a47; font-size:11px; font-weight:bold;">[⚡ Armure Électromagnétique (${targetName}) : Dégâts à distance ÷ 2]</span>`;
    }
    const rollHtml = await roll.render();

    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      rolls: [roll],
      flavor: flavorText,
      content: `
        ${rollHtml}
        <div style="margin-top: 8px; padding-top: 5px; border-top: 2px dashed #b32424; text-align: center; background: rgba(179,36,36,0.1); border-radius: 3px; padding-bottom: 5px;">
          <span style="font-size:12px; font-weight:bold; color:#0e3a47; text-transform: uppercase;">Dégâts Finaux Appliqués</span><br>
          <span style="font-size:28px; font-weight:bold; color:#b32424; text-shadow: 1px 1px 2px rgba(0,0,0,0.2);">${adjustedTotal}</span>
          ${targetUuid ? `<button type="button" class="lnl-apply-damage" data-target-uuid="${targetUuid}" data-damage="${adjustedTotal}" style="margin-top: 8px; background: #b32424; color: white; border: none; padding: 5px; border-radius: 3px;"><i class="fas fa-heart-broken"></i> Appliquer aux PV</button>` : ""}
        </div>
      `
    });
  }

  async rollPNJArme(index, options = {}) {
    if (this.type !== "pnj") return;

    const arme = this.system.armesPNJ?.[index];
    if (!arme || !arme.nom) return;

    const cd = Number(arme.cd || 0);
    const isFortune = options.fortune === true;
    const isAdversite = options.adversite === true;
    let formula = `1d8 + ${cd}`;
    let flavorText = `Dégâts : <b>${arme.nom}</b> (1D8 + ${cd})`;

    if (isFortune) {
      formula += " + 1d8[fortune]";
      flavorText += ' <span style="color:#2a7b36; font-weight:bold;">[+ Fortune]</span>';
    }

    if (isAdversite) {
      formula = `1d8 + max(0, ${cd} - 1d8[adversite])${isFortune ? " + 1d8[fortune]" : ""}`;
      flavorText += ' <span style="color:#b32424; font-weight:bold;">[- Adversité]</span>';
    }

    const roll = new Roll(formula);
    for (const term of roll.terms) {
      if (term.flavor === "fortune") term.options.colorset = "fortune";
      else if (term.flavor === "adversite") term.options.colorset = "adversite";
    }

    await roll.evaluate();
    roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: this }), flavor: flavorText });
  }

  async rollCarline(difficulte, options = {}) {
    const attributKey = "robustesse";
    const attribut = this.system.attributs[attributKey] || { total: 0, finalFortune: false, finalAdversite: false };
    
    const competence = this.items.find(item => item.type === "capacite" && item.name.toLowerCase().includes("immunité"));
    const score = competence ? Number(competence.system.valeur || 0) : 0;
    const usesAttribute = !competence || score <= 0;
    const baseScore = usesAttribute ? Number(attribut.total || 0) : score;
    const die = usesAttribute ? (this.flags?.perfectionnements?.robustesse ? "d8" : "d6") : "d10";

    let isFortune = (competence ? competence.system.fortune || attribut.finalFortune : attribut.finalFortune) || options.fortune || Boolean(this.flags?.energieDesespoirActive);
    let isAdversite = (competence ? competence.system.adversite || attribut.finalAdversite : attribut.finalAdversite) || options.adversite;
    if (isFortune && this.flags?.jouetDuDestin) isAdversite = true;

    let formula = `1${die} + ${baseScore}`;
    if (isFortune) formula += ` + 1${die}[fortune]`;
    if (isAdversite) formula = `1${die} + max(0, ${baseScore} - 1${die}[adversite])${isFortune ? ` + 1${die}[fortune]` : ""}`;

    const roll = await new Roll(formula, this.getRollData()).evaluate();
    for (const term of roll.terms || roll.dice) {
      if (term.flavor === "fortune") term.options.colorset = "fortune";
      else if (term.flavor === "adversite") term.options.colorset = "adversite";
    }

    const result = this._getDegreeOfSuccess(roll, difficulte, die);
    let damagesHtml = "";
    let baseDmgFormula = "1d8";
    let degatsTotal = 0;
    
    const dmgRoll = await new Roll(baseDmgFormula).evaluate();
    const dmgBrut = dmgRoll.total;
    
    let effectColor = "#2b7a4b";
    
    if (result.degree === "spectacular" || result.degree === "major" || result.degree === "standard") {
        damagesHtml = "Résistance réussie ! Aucun dégât.";
    } else if (result.degree === "partial") {
        let div1 = Math.ceil(dmgBrut / 2);
        degatsTotal = Math.ceil(div1 / 2);
        damagesHtml = `Résistance Partielle ! Dégâts : <b>${degatsTotal}</b>`;
        effectColor = "#b36224";
    } else if (result.degree === "failure") {
        degatsTotal = Math.ceil(dmgBrut / 2);
        damagesHtml = `Échec de la Résistance ! Dégâts : <b>${degatsTotal}</b>`;
        effectColor = "#b32424";
    } else if (result.degree === "disastrous") {
        degatsTotal = dmgBrut;
        damagesHtml = `Échec Désastreux ! Dégâts Max : <b>${degatsTotal}</b>`;
        effectColor = "#800000";
    }

    if (degatsTotal > 0) {
        damagesHtml += `<button type="button" class="lnl-apply-damage" data-target-uuid="${this.uuid}" data-damage="${degatsTotal}" style="margin-top: 8px; background: rgba(0,0,0,0.3); color: white; border: 1px solid rgba(255,255,255,0.5); padding: 5px; border-radius: 3px; cursor: pointer; width: 100%; transition: 0.2s;"><i class="fas fa-heart-broken"></i> Appliquer aux PV</button>`;
    }

    let diceHtml = await roll.render();
    
    const htmlContent = `
      <div class="lore-and-legacy chat-card">
        <header class="card-header flexrow">
          <h3 style="color:black; font-size:13px; font-weight:normal; margin:0; text-transform:uppercase;">Résistance au Poison (Carline)</h3>
        </header>
        <div class="card-content" style="margin-bottom: 5px;">
          <p style="margin:2px 0;"><b>${competence ? "Capacité" : "Attribut"} :</b> ${competence ? "Immunité" : "Robustesse"} contre DD <b>${difficulte}</b></p>
        </div>
        ${diceHtml}
        <div class="card-result" style="background: ${effectColor}; color: white; padding: 5px; text-align: center; border-radius: 3px; margin-top: 5px;">
          ${damagesHtml}
        </div>
      </div>
    `;

    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: htmlContent,
      rolls: [roll, dmgRoll]
    });
  }

  async rollSortilege(itemId) {
    const sortilege = this.items.get(itemId);
    if (!sortilege || sortilege.type !== "sortilege") return;

    if (this.flags?.inalterable) {
      ui.notifications.warn(`${this.name} possède le Trait Inaltérable et ne peut pas lancer de sortilèges.`);
      return;
    }

    // --- 1. GESTION DES POINTS DE MAGIE EXTERNALISÉE ---
    const pmData = sortilege.system.typeMagie === "rituelle"
      ? await this._gererDepensePMRituel(sortilege)
      : await this._gererDepensePM(sortilege);
    if (!pmData.continue) return; 

    // 2. Recherche de la capacité Sorcellerie
    const competence = this.items.find(item => item.type === "capacite" && item.name.toLowerCase().includes("sorcellerie"));
    const attribut = this.system.attributs.discernement || { total: 0, finalFortune: false, finalAdversite: false };
    const score = competence ? Number(competence.system.valeur || 0) : 0;
    const usesAttribute = !competence || score <= 0;
    const baseScore = usesAttribute ? Number(attribut.total || 0) : score;
    const die = usesAttribute ? (this.flags?.perfectionnements?.discernement ? "d8" : "d6") : "d10";

    let isFortune = competence ? competence.system.fortune || attribut.finalFortune : attribut.finalFortune;
    let isAdversite = competence ? competence.system.adversite || attribut.finalAdversite : attribut.finalAdversite;

    if (this.flags?.fortuneSorcellerie) isFortune = true;

    // Effets de Traits & d'équipement sur la Sorcellerie (ex: Catalyseur éthérique, Implant berserker, Énergie du Désespoir)
    const equipEffects = this.getCapaciteEffects("sorcellerie", { forceCombat: sortilege.system.sortAttaque === true });
    if (equipEffects.fortune) isFortune = true;
    if (equipEffects.adversite) isAdversite = true;
    const jouetDuDestinTriggered = Boolean(isFortune && this.flags?.jouetDuDestin);
    if (jouetDuDestinTriggered) isAdversite = true;
    const effectiveScore = baseScore + Number(equipEffects.bonus || 0);

    let formula = `1${die} + ${effectiveScore}`;
    if (isFortune) formula += ` + 1${die}[fortune]`;
    if (isAdversite) formula = `1${die} + max(0, ${effectiveScore} - 1${die}[adversite])${isFortune ? ` + 1${die}[fortune]` : ""}`;

    const roll = new Roll(formula);
    for (const term of roll.dice) {
      if (term.flavor === "fortune") term.options.colorset = "fortune";
      else if (term.flavor === "adversite") term.options.colorset = "adversite";
    }

    await roll.evaluate();

    // 3. Détermination de la Difficulté et Cibles
    const isMagiePersonnelle = sortilege.system.typeMagie === "magie-personnelle";
    const isAttack = sortilege.system.sortAttaque === true;
    const nomSort = sortilege.name.toLowerCase();
    const targets = [...(game.user.targets || [])];
    let targetResults = "";

    if (isMagiePersonnelle) {
      const difficulteValue = Number(sortilege.system.difficulte || 8);
      const result = this._getDegreeOfSuccess(roll, difficulteValue, die);
      
      targetResults = `<p><b>Cible : Lui-même</b> → <span style="color:${result.success ? "#2b7a4b" : "#b32424"}; font-weight:bold;">${result.degreeLabel}</span></p>`;

      if (result.success && result.damageMultiplier > 0) {
        if (nomSort.includes("lien éthérique") || nomSort.includes("lien etherique")) {
          const degatsBase = sortilege.system.degatsBase || "1d8";
          const degatsBonus = Number(sortilege.system.degatsBonus) || 0;
          const sign = degatsBonus > 0 ? "+" : "";
          const formulaHeal = `${degatsBase}${degatsBonus ? sign + degatsBonus : ""}`;
          
          const rollHeal = await new Roll(formulaHeal, this.getRollData()).evaluate();
          const finalHeal = Math.max(0, Math.ceil(rollHeal.total * result.damageMultiplier));
          
          const currentPM = this.system.secondaires?.pm?.value || 0;
          const maxPM = this.system.secondaires?.pm?.max || 0;
          const newPM = Math.min(maxPM, currentPM + finalHeal);
          await this.update({ "system.secondaires.pm.value": newPM });
          
          const rollHtml = await rollHeal.render();
          targetResults += `
            <div style="margin-top: 5px; font-size: 13px; border-top: 1px dotted #ccc; padding-top: 5px;">
              <b>Effet (Lien éthérique) :</b>
              ${rollHtml}
              <div style="margin-top: 4px; text-align: center; font-weight: bold; color: #2b7a4b; font-size: 14px;">
                + ${finalHeal} PM restaurés !
              </div>
            </div>`;
        }
      }
    } else if (targets.length > 0) {
      targetResults = targets.map(token => {
        const targetActor = token.actor;
        const targetLabel = targetActor?.name || token.name;
        
        let difficulteValue = 0;
        let difficulteNom = "";

        const diffNorm = LoreAndLegacyActor.normalizeText(sortilege.system.difficulte || "");
        if (nomSort.includes("brise-os")) {
          difficulteNom = "Résistance physique (x2)";
          difficulteValue = Number(targetActor?.system?.secondaires?.resPhys?.value || 0) * 2;
        } else if (
          diffNorm.includes("resistance physique") ||
          nomSort.includes("éclaboussure") || nomSort.includes("eclaboussure") ||
          nomSort.includes("grêlons") || nomSort.includes("grelons") ||
          nomSort.includes("projectile brûlant") || nomSort.includes("projectile brulant")
        ) {
          difficulteNom = "Résistance physique";
          difficulteValue = Number(targetActor?.system?.secondaires?.resPhys?.value || 0);
        } else if (diffNorm.includes("resistance mentale")) {
          difficulteNom = "Résistance mentale";
          difficulteValue = Number(targetActor?.system?.secondaires?.resMent?.value || 0);
        } else if (diffNorm.includes("resistance magique")) {
          difficulteNom = "Résistance magique";
          difficulteValue = Number(targetActor?.system?.secondaires?.resMag?.value || 0);
        } else {
          const isIllusoire = sortilege.system.typeMagie === "illusoire";
          const resKey = isIllusoire ? "resMent" : "resMag";
          difficulteNom = isIllusoire ? "Résistance mentale" : "Résistance magique";
          difficulteValue = Number(targetActor?.system?.secondaires?.[resKey]?.value || 0);
        }

        const result = this._getDegreeOfSuccess(roll, difficulteValue, die);
        let damageButton = "";
        if (isAttack && result.damageMultiplier > 0) {
          damageButton = `<button type="button" class="lnl-sort-damage-roll" data-actor-uuid="${this.uuid}" data-item-id="${sortilege.id}" data-target-name="${encodeURIComponent(targetLabel)}" data-target-uuid="${token.document.uuid}" data-degree="${result.degree}" data-multiplier="${result.damageMultiplier}"><i class="fas fa-wand-magic-sparkles"></i> Lancer les dégâts magiques</button>`;
        }

        return `<p><b>${targetLabel}</b> → <span style="color:${result.success ? "#2b7a4b" : "#b32424"}; font-weight:bold;">${result.degreeLabel}</span>${damageButton}</p>`;
      }).join("");
    } else {
      const diffNormNoTarget = LoreAndLegacyActor.normalizeText(sortilege.system.difficulte || "");
      const isAntimagieTable = sortilege.system.typeMagie === "antimagie" && (
        diffNormNoTarget.includes("tableau") ||
        nomSort.includes("absorption") ||
        nomSort.includes("dissipation") ||
        nomSort.includes("redirection")
      );
      if (isAttack) {
        targetResults = `
          <p style="text-align: center; margin-bottom: 5px; color: #555; font-style: italic;">Aucune cible sélectionnée.</p>
          <button type="button" class="lnl-manual-sort-damage-roll" data-actor-uuid="${this.uuid}" data-item-id="${sortilege.id}">
            <i class="fas fa-bullseye"></i> Lancer les dégâts (Manuel)
          </button>
        `;
      } else if (isAntimagieTable) {
        targetResults = `
          <div style="margin-top: 5px; padding: 5px; background: rgba(14,58,71,0.08); border: 1px solid #c19a5b; border-radius: 3px; font-size: 11px;">
            <b>DD Antimagie (selon le Degré du sort à contrer) :</b><br>
            Partielle : <b>8</b> | Standard : <b>10</b> | Majeure : <b>14</b> | Spectaculaire : <b>18</b>
          </div>`;
      } else if (sortilege.system.difficulte) {
        targetResults = `<p style="font-size: 12px;"><b>Difficulté :</b> ${sortilege.system.difficulte}</p>`;
      } else {
        targetResults = `<p>Aucune cible sélectionnée : résultat du jet de Sorcellerie uniquement.</p>`;
      }
    }

    const typeMagieLabels = {
      illusoire: "Magie Illusoire",
      materielle: "Magie Matérielle",
      rituelle: "Magie Rituelle",
      "magie-personnelle": "Magie Personnelle",
      antimagie: "Antimagie",
      divinatoire: "Magie Divinatoire"
    };
    const typeMagieAffiche = typeMagieLabels[sortilege.system.typeMagie] || sortilege.system.typeMagie;

    const skillLabel = competence ? `Capacité : <b>Sorcellerie</b>` : `Attribut : <b>Discernement</b> (sans Sorcellerie)`;
    let equipFlavor = "";
    if (equipEffects.bonus !== 0) equipFlavor += ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[${equipEffects.bonusSources.join(", ")}]</span>`;
    if (equipEffects.fortuneSources.length) equipFlavor += ` <span style="color:#2a7b36; font-size:11px; font-weight:bold;">[+ Fort. (${equipEffects.fortuneSources.join(", ")})]</span>`;
    const sortAdvSources = [...equipEffects.adversiteSources];
    if (jouetDuDestinTriggered && !sortAdvSources.includes("Jouet du Destin")) sortAdvSources.push("Jouet du Destin");
    if (sortAdvSources.length) equipFlavor += ` <span style="color:#b32424; font-size:11px; font-weight:bold;">[- Adv. (${sortAdvSources.join(", ")})]</span>`;

    roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor: `Sortilège : <b>${sortilege.name}</b> (${typeMagieAffiche})<br>${skillLabel} | Coût : ${pmData.coutAffiche}${equipFlavor}${pmData.ritualSummaryHtml || ""}<br>${targetResults}`
    });
  }

  async rollSortilegeDegats(itemId, targetName, degree, multiplier, targetUuid = null) {
    const sortilege = this.items.get(itemId);
    if (!sortilege) return;

    let formula = sortilege.system.degatsBase || "1d8";
    if (sortilege.system.degatsBonus) {
      const sign = sortilege.system.degatsBonus > 0 ? "+" : "";
      formula += `${sign}${sortilege.system.degatsBonus}`;
    }
    const roll = await new Roll(formula, this.getRollData()).evaluate();
    const adjustedTotal = Math.max(0, Math.ceil(roll.total * Number(multiplier)));
    const rollHtml = await roll.render();

    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      rolls: [roll],
      flavor: `Dégâts magiques : <b>${sortilege.name}</b> contre <b>${targetName}</b><br><span style="font-size:12px; font-style: italic; color: #555;">Degré : ${degree} (multiplicateur x${multiplier})</span>`,
      content: `
        ${rollHtml}
        <div style="margin-top: 8px; padding-top: 5px; border-top: 2px dashed #4a2c66; text-align: center; background: rgba(74,44,102,0.1); border-radius: 3px; padding-bottom: 5px;">
          <span style="font-size:12px; font-weight:bold; color:#0e3a47; text-transform: uppercase;">Dégâts Magiques Finaux</span><br>
          <span style="font-size:28px; font-weight:bold; color:#4a2c66; text-shadow: 1px 1px 2px rgba(0,0,0,0.2);">${adjustedTotal}</span>
          ${targetUuid ? `<button type="button" class="lnl-apply-damage" data-target-uuid="${targetUuid}" data-damage="${adjustedTotal}" style="margin-top: 8px; background: #4a2c66; color: white; border: none; padding: 5px; border-radius: 3px;"><i class="fas fa-heart-broken"></i> Appliquer aux PV</button>` : ""}
        </div>
      `
    });
  }

  async rollInvocation(itemId) {
    const invocation = this.items.get(itemId);
    if (!invocation || invocation.type !== "invocation") return;

    if (this.flags?.inalterable) {
      ui.notifications.warn(`${this.name} possède le Trait Inaltérable et ne peut pas invoquer d'esprits.`);
      return;
    }

    // --- 1. GESTION DES POINTS DE MAGIE ---
    // (On réutilise la même méthode intelligente que pour les sorts)
    const pmData = await this._gererDepensePM(invocation);
    if (!pmData.continue) return; 

    // --- 2. RECHERCHE DE LA CAPACITÉ SPIRITISME ---
    const competence = this.items.find(item => item.type === "capacite" && item.name.toLowerCase().includes("spiritisme"));
    const attributKey = competence?.system.attributLie || "discernement"; // Repli par défaut sur Discernement
    const attribut = this.system.attributs[attributKey] || { total: 0, finalFortune: false, finalAdversite: false };
    
    const score = competence ? Number(competence.system.valeur || 0) : 0;
    const usesAttribute = !competence || score <= 0;
    const baseScore = usesAttribute ? Number(attribut.total || 0) : score;
    const die = usesAttribute ? (this.flags?.perfectionnements?.[attributKey] ? "d8" : "d6") : "d10";

    let isFortune = competence ? competence.system.fortune || attribut.finalFortune : attribut.finalFortune;
    let isAdversite = competence ? competence.system.adversite || attribut.finalAdversite : attribut.finalAdversite;

    // Application du Trait Animiste (qui donne un drapeau fortuneSpiritisme)
    if (this.flags?.fortuneSpiritisme) isFortune = true;

    // Effets de Traits & d'équipement sur le Spiritisme (ex: Catalyseur psychokinétique, Implant berserker, Énergie du Désespoir)
    const equipEffects = this.getCapaciteEffects("spiritisme", { forceCombat: false });
    if (equipEffects.fortune) isFortune = true;
    if (equipEffects.adversite) isAdversite = true;
    const jouetDuDestinTriggered = Boolean(isFortune && this.flags?.jouetDuDestin);
    if (jouetDuDestinTriggered) isAdversite = true;
    const effectiveScore = baseScore + Number(equipEffects.bonus || 0);

    // --- 3. LANCEMENT DES DÉS ---
    let formula = `1${die} + ${effectiveScore}`;
    if (isFortune) formula += ` + 1${die}[fortune]`;
    if (isAdversite) formula = `1${die} + max(0, ${effectiveScore} - 1${die}[adversite])${isFortune ? ` + 1${die}[fortune]` : ""}`;

    const roll = await new Roll(formula, this.getRollData()).evaluate();
    for (const term of roll.dice) {
      if (term.flavor === "fortune") term.options.colorset = "fortune";
      else if (term.flavor === "adversite") term.options.colorset = "adversite";
    }

    // --- 4. CALCUL DU DEGRÉ DE RÉUSSITE ---
    const difficulte = Number(invocation.system.difficulte || 10);
    const result = this._getDegreeOfSuccess(roll, difficulte, die);

    // --- 5. ADAPTATION DE LA DURÉE ---
    const baseDuree = invocation.system.duree || "1 action";
    let finalDuree = "";
    let successColor = "#0e3a47";

    if (result.degree === "failure" || result.degree === "disastrous") {
      finalDuree = "Échec de l'invocation.";
      successColor = "#b32424";
    } else {
      successColor = "#2b7a4b";
      if (result.degree === "partial") {
        finalDuree = `<b>${baseDuree}</b> (Divisée par 2)`;
      } else if (result.degree === "standard") {
        finalDuree = `<b>${baseDuree}</b> (Normale)`;
      } else if (result.degree === "major") {
        finalDuree = `<b>${baseDuree}</b> (Multipliée par 1,5)`;
      } else if (result.degree === "spectacular") {
        finalDuree = `<b>${baseDuree}</b> (Multipliée par 2)`;
      }
    }

    // --- 6. AFFICHAGE DANS LE CHAT ---
    const skillLabel = competence ? `Capacité : <b>Spiritisme</b>` : `Attribut : <b>${attributKey.charAt(0).toUpperCase() + attributKey.slice(1)}</b> (sans Spiritisme)`;
    let equipFlavor = "";
    if (equipEffects.bonus !== 0) equipFlavor += ` <span style="color:#0e3a47; font-size:11px; font-weight:bold;">[${equipEffects.bonusSources.join(", ")}]</span>`;
    if (equipEffects.fortuneSources.length) equipFlavor += ` <span style="color:#2a7b36; font-size:11px; font-weight:bold;">[+ Fort. (${equipEffects.fortuneSources.join(", ")})]</span>`;
    const invocAdvSources = [...equipEffects.adversiteSources];
    if (jouetDuDestinTriggered && !invocAdvSources.includes("Jouet du Destin")) invocAdvSources.push("Jouet du Destin");
    if (invocAdvSources.length) equipFlavor += ` <span style="color:#b32424; font-size:11px; font-weight:bold;">[- Adv. (${invocAdvSources.join(", ")})]</span>`;
    const rollHtml = await roll.render();
    
    ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flavor: `Invocation : <b>${invocation.name}</b><br>${skillLabel} | Coût : ${pmData.coutAffiche}${equipFlavor}`,
      content: `
        ${rollHtml}
        <div style="margin-top: 8px; padding: 5px; border-top: 2px dashed ${successColor}; text-align: center; background: ${successColor}1A; border-radius: 3px;">
          <span style="font-size:14px; font-weight:bold; color:${successColor};">${result.degreeLabel}</span><br>
          <span style="font-size:12px; font-weight:bold; color:#0e3a47;">Durée résultante : <br>${finalDuree}</span>
        </div>
      `
    });
  }
  
  async promptManualSortilegeDamage(itemId) {
    const sortilege = this.items.get(itemId);
    if (!sortilege) return;

    const dialogContent = `<div style="text-align: center; margin-bottom: 10px;"><p>Le sortilège <b>${sortilege.name}</b> a touché !</p><p style="font-size: 12px; color: #555;">Choisissez le degré de réussite obtenu :</p></div>`;

    new Dialog({
      title: "✨ Dégâts magiques manuels",
      content: dialogContent,
      buttons: {
        partial: { label: "Partielle (x0.5)", callback: () => this.rollSortilegeDegats(itemId, "Cible Inconnue", "Réussite partielle", 0.5) },
        standard: { label: "Standard (x1)", callback: () => this.rollSortilegeDegats(itemId, "Cible Inconnue", "Réussite standard", 1) },
        major: { label: "Majeure (x1.5)", callback: () => this.rollSortilegeDegats(itemId, "Cible Inconnue", "Réussite majeure", 1.5) },
        spectacular: { label: "Spectaculaire (x2)", callback: () => this.rollSortilegeDegats(itemId, "Cible Inconnue", "Réussite spectaculaire", 2) }
      },
      default: "standard"
    }, { width: 500 }).render(true);
  }

/*
* =========================================================================
* MÉTHODE POUR LES CONSOMMABLES (FIOLES, POTIONS, RATIONS, ETC.)
* =========================================================================
*/  
async rollConsommable(itemId) {
    const item = this.items.get(itemId);
    if (!item || item.type !== "consommable") return;

    const effetStr = String(item.system.effet || "").toUpperCase();
    const isPV = effetStr.includes("PV");
    const isPM = effetStr.includes("PM");

    let rollTotal = 0;

    // Extraction intelligente de la formule (ex: "+ (1d8+2) PV" -> "1d8+2")
    const formulaMatch = effetStr.match(/[\d\s\+\-dD\(\)\*\/]+/);
    
    if (formulaMatch) {
      // On conserve les parenthèses, et on nettoie uniquement le signe "+" isolé au début
      const rawFormula = formulaMatch[0].replace(/^\s*\+\s*/, "").trim();
      
      if (rawFormula) {
        const roll = await new Roll(rawFormula, this.getRollData()).evaluate();
        rollTotal = roll.total;
        
        const targetLabel = isPV ? "Points de Vie" : (isPM ? "Points de Magie" : "Effet");
        const color = isPV ? "#b32424" : (isPM ? "#4a2c66" : "#0e3a47");

        const rollHtml = await roll.render();
        ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ actor: this }),
          flavor: `🧪 <b>${this.name}</b> utilise <b>${item.name}</b>`,
          content: `
            ${rollHtml}
            <div style="margin-top: 8px; padding-top: 5px; border-top: 2px dashed ${color}; text-align: center; background: ${color}1A; border-radius: 3px; padding-bottom: 5px;">
              <span style="font-size:12px; font-weight:bold; color:#0e3a47; text-transform: uppercase;">${targetLabel} Restaurés</span><br>
              <span style="font-size:28px; font-weight:bold; color:${color}; text-shadow: 1px 1px 2px rgba(0,0,0,0.2);">${rollTotal}</span>
            </div>
          `
        });
      }
    } else {
      // S'il n'y a pas de formule chiffrée, on affiche juste un message narratif
      ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        content: `🧪 <b>${this.name}</b> utilise <b>${item.name}</b> !`
      });
    }

    // --- APPLICATION AUTOMATIQUE DES SOINS ---
    if (isPV && rollTotal > 0) {
      const pv = this.system.secondaires.pv;
      await this.update({ "system.secondaires.pv.value": Math.min(pv.max, pv.value + rollTotal) });
    }
    if (isPM && rollTotal > 0) {
      const pm = this.system.secondaires.pm;
      await this.update({ "system.secondaires.pm.value": Math.min(pm.max, pm.value + rollTotal) });
    }

    // --- GESTION DE LA SUPPRESSION ---
    if (item.system.illimite) return;

    const charges = Number(item.system.charges) || 1;
    const quantite = Number(item.system.quantite) || 1;

    // Si la fiole contient plusieurs utilisations (rations, élixirs multiples)
    if (charges > 1) {
      await item.update({ "system.charges": charges - 1 });
    } 
    // Au cas où tu empilerais plusieurs fioles sur la même ligne plus tard
    else if (quantite > 1) {
      await item.update({ "system.quantite": quantite - 1 });
    } 
    // Sinon, on détruit l'objet (bouteille vide)
    else {
      await item.delete();
    }

    // Si l'objet est une ration / des vivres
    if (item.system.typeConsommable === "vivres") {
      const isRaffine = item.system.qualite === "raffine";
      const formule = isRaffine ? "1d8+4" : "1d8+2";
      
      const repasRoll = await new Roll(formule).evaluate({async: true});
      const soin = repasRoll.total;
      
      // Soin des PV et PM sans dépasser le maximum
      const sec = this.system.secondaires;
      const nouveauxPV = Math.min(sec.pv.value + soin, sec.pv.max);
      const nouveauxPM = Math.min(sec.pm.value + soin, sec.pm.max);
      
      await this.update({
        "system.secondaires.pv.value": nouveauxPV,
        "system.secondaires.pm.value": nouveauxPM
      });

      // Affichage stylisé dans le Chat
      const rollHtml = await repasRoll.render();
      ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        flavor: `🏕️ <b>${this.name}</b> consomme <b>${item.name}</b> lors d'un Bivouac`,
        content: `
          ${rollHtml}
          <div style="margin-top: 8px; padding-top: 5px; border-top: 2px dashed #2b7a4b; text-align: center; background: rgba(43,122,75,0.1); border-radius: 3px; padding-bottom: 5px;">
            <span style="font-size:12px; font-weight:bold; color:#0e3a47;">RESTAURATION (PV & PM)</span><br>
            <span style="font-size:28px; font-weight:bold; color:#2b7a4b;">${soin}</span>
          </div>
        `
      });

      // Déduction de la charge de vivres
      const charges = Number(item.system.charges) || 1;
      if (charges > 1) {
        await item.update({ "system.charges": charges - 1 });
      } else {
        await item.delete();
      }
      return; // Fin de l'exécution pour les vivres
    }
  }

  // =========================================================================
  // MÉTHODES PRIVÉES (Aident à alléger le code principal)
  // =========================================================================

  /**
   * @private
   * Vérifie les munitions et la portée (automatique ou manuelle via boîte de dialogue)
   */
  async _gererTirDistance(arme, autoCalcActive) {
    const hasAmmo = arme.system.munitionsMax > 0;
    const currentAmmo = arme.system.munitionsActuelles || 0;

    if (hasAmmo && currentAmmo <= 0) {
      ui.notifications.warn(`Le chargeur de ${arme.name} est vide !`);
      return { continue: false };
    }

    const canRafale = arme.system.rafale;
    // On ouvre la boîte de dialogue si la rafale est possible OU si le calcul automatique est impossible
    const needsDialog = canRafale || !autoCalcActive;

    let isRafale = false;
    let isLonguePortee = false;

    if (needsDialog) {
      const choice = await new Promise(resolve => {
        let ammoHtml = hasAmmo ? `<p><i>Munitions actuelles : <b>${currentAmmo} / ${arme.system.munitionsMax}</b></i></p>` : "";
        
        let porteeHtml = "";
        if (!autoCalcActive) {
          // Si pas de tokens sur la grille, on demande au joueur d'évaluer la distance
          porteeHtml = `
            <div style="margin: 10px 0; padding: 10px; background: rgba(0,0,0,0.05); border-radius: 3px; border: 1px solid #c19a5b;">
              <label style="display: flex; align-items: center; justify-content: center; gap: 5px; font-weight: bold; cursor: pointer; color: #b32424;">
                <input type="checkbox" id="longue-portee-check"/>
                Cible à longue portée (Adversité)
              </label>
            </div>
          `;
        } else {
          porteeHtml = `<p style="font-size: 11px; color: #555; margin-top: 5px;"><i>Distance calculée sur la carte.</i></p>`;
        }

        let buttons = {};
        if (canRafale && hasAmmo) {
           buttons.normal = { icon: '<i class="fas fa-crosshairs"></i>', label: "Tir Normal (-1)", callback: (html) => resolve({ mode: "normal", html }) };
           buttons.rafale = { icon: '<i class="fas fa-meteor"></i>', label: "Rafale (-4)", callback: (html) => resolve({ mode: "rafale", html }) };
        } else if (hasAmmo) {
           buttons.normal = { icon: '<i class="fas fa-crosshairs"></i>', label: "Tirer (-1)", callback: (html) => resolve({ mode: "normal", html }) };
        } else {
           buttons.normal = { icon: '<i class="fas fa-crosshairs"></i>', label: "Tirer", callback: (html) => resolve({ mode: "normal", html }) };
        }

        new Dialog({
          title: `Tir avec ${arme.name}`,
          content: `<div style="text-align: center; margin-bottom: 10px;">${ammoHtml}${porteeHtml}</div>`,
          buttons: buttons,
          default: "normal",
          close: () => resolve(null)
        }, { width: 350 }).render(true);
      });

      if (!choice) return { continue: false };
      isRafale = choice.mode === "rafale";
      isLonguePortee = choice.html.find('#longue-portee-check').is(':checked');
    }

    // Déduction des munitions
    if (hasAmmo) {
      const ammoCost = isRafale ? 4 : 1;
      if (currentAmmo < ammoCost) {
        ui.notifications.warn(`Pas assez de munitions pour ce tir !`);
        return { continue: false };
      }
      await arme.update({ "system.munitionsActuelles": currentAmmo - ammoCost });
    }

    return { continue: true, isRafale, isLonguePortee };
  }

  /**
   * @private
   * Fenêtre interactive pour lancer un sortilège de Magie Rituelle :
   * choix des participants, recalcul dynamique du coût par participant,
   * débit des PM (direct ou via socket MJ) et notification des autres joueurs.
   */
  async _gererDepensePMRituel(sortilege) {
    const participantsRecommandes = Math.max(1, Number(sortilege.system.participantsRecommandes || 1));
    const coutParPartBase = Number(sortilege.system.coutParParticipant || 0);
    const coutTotal = Number(
      sortilege.system.coutTotal ||
      (coutParPartBase > 0 ? coutParPartBase * participantsRecommandes : 0) ||
      sortilege.system.coutPM ||
      1
    );
    const coutParPartAffiche = coutParPartBase > 0 ? coutParPartBase : Math.ceil(coutTotal / participantsRecommandes);

    // Liste des personnages candidats (ceux présents sur la scène active + PJ joueurs en premier)
    const sceneActorIds = new Set(
      (canvas?.tokens?.placeables || [])
        .map(t => t.actor?.id)
        .filter(Boolean)
    );

    const otherActors = (game.actors?.contents || [])
      .filter(a => a.type === "personnage" && a.id !== this.id)
      .sort((a, b) => {
        const aScene = sceneActorIds.has(a.id) ? 0 : 1;
        const bScene = sceneActorIds.has(b.id) ? 0 : 1;
        if (aScene !== bScene) return aScene - bScene;
        const aPlayer = a.hasPlayerOwner ? 0 : 1;
        const bPlayer = b.hasPlayerOwner ? 0 : 1;
        if (aPlayer !== bPlayer) return aPlayer - bPlayer;
        return a.name.localeCompare(b.name, "fr");
      });

    const candidates = [this, ...otherActors];

    const rowsHtml = candidates.map((actor, idx) => {
      const isMaster = idx === 0;
      const pmVal = Number(actor.system.secondaires?.pm?.value || 0);
      const pmMax = Number(actor.system.secondaires?.pm?.max || 0);
      const initialCost = isMaster ? coutTotal : 0;
      const onSceneTag = (!isMaster && sceneActorIds.has(actor.id))
        ? `<span style="font-size:10px; color:#2b7a4b; margin-left:4px;" title="Présent sur la scène active">●</span>`
        : "";
      const masterTag = isMaster
        ? ` <span style="font-size:10px; background:#0e3a47; color:#e2c98d; padding:1px 5px; border-radius:3px; font-weight:bold;">MAÎTRE</span>`
        : "";

      return `
        <div class="lnl-ritual-row" data-actor-id="${actor.id}" data-pm-current="${pmVal}" style="display:flex; align-items:center; gap:8px; padding:5px 6px; border-bottom:1px dotted #ccc;">
          <input type="checkbox" class="lnl-ritual-check" ${isMaster ? "checked disabled" : ""} style="margin:0; accent-color:#0e3a47;" />
          <img src="${actor.img}" style="width:24px; height:24px; border-radius:3px; object-fit:cover; flex:0 0 auto;" />
          <div style="flex:1; min-width:0;">
            <div style="font-weight:bold; color:#0e3a47; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${foundry.utils.escapeHTML(actor.name)}${masterTag}${onSceneTag}
            </div>
            <div style="font-size:11px; color:#555;">
              PM : <b>${pmVal} / ${pmMax}</b>
              <span class="lnl-ritual-deficit" style="color:#b32424; font-weight:bold; margin-left:5px;"></span>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:4px; flex:0 0 auto;">
            <input type="number" class="lnl-ritual-cost" value="${initialCost}" min="0" max="${coutTotal}" ${isMaster ? "" : "disabled"} style="width:52px; text-align:center; font-weight:bold; border:1px solid #c19a5b; border-radius:3px; height:24px;" />
            <span style="font-size:11px; font-weight:bold; color:#4a2c66;">PM</span>
          </div>
        </div>
      `;
    }).join("");

    const dialogContent = `
      <form class="lnl-ritual-form">
        <div style="background:rgba(14,58,71,0.08); border:1px solid #c19a5b; border-radius:4px; padding:8px; margin-bottom:10px; font-size:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <span><b>Coût total :</b> <span style="color:#4a2c66; font-weight:bold;">${coutTotal} PM</span></span>
            <span><b>Recommandé :</b> ${participantsRecommandes} pers. (${coutParPartAffiche} PM/pers.)</span>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding-top:4px; border-top:1px dotted #c19a5b;">
            <span id="lnl-ritual-count-status" style="font-weight:bold;"></span>
            <span id="lnl-ritual-sum-status" style="font-weight:bold;"></span>
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
          <span style="font-size:12px; font-weight:bold; color:#0e3a47;">Sélectionnez les participants au rituel :</span>
          <button type="button" id="lnl-ritual-rebalance" style="width:auto; padding:2px 8px; font-size:11px; height:24px; line-height:1;">
            <i class="fas fa-balance-scale"></i> Répartir équitablement
          </button>
        </div>

        <div style="max-height:240px; overflow-y:auto; border:1px solid #c19a5b; border-radius:4px; background:#fff; margin-bottom:8px;">
          ${rowsHtml}
        </div>
        <p style="font-size:11px; color:#555; margin:0 0 6px;">
          <i>Si des participants manquent, le coût en PM est automatiquement réparti entre les participants sélectionnés. Vous pouvez aussi ajuster chaque part manuellement.</i>
        </p>
      </form>
    `;

    const selection = await new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      const dlg = new Dialog({
        title: `✨ Rituel : ${sortilege.name}`,
        content: dialogContent,
        buttons: {
          cast: {
            icon: '<i class="fas fa-wand-magic-sparkles"></i>',
            label: "Lancer le Rituel",
            callback: (html) => {
              const selected = [];
              html.find(".lnl-ritual-row").each((_, el) => {
                const row = $(el);
                const checked = row.find(".lnl-ritual-check").is(":checked");
                if (!checked) return;
                const actorId = row.data("actor-id");
                const costPM = Math.max(0, parseInt(row.find(".lnl-ritual-cost").val(), 10) || 0);
                selected.push({ actorId, costPM, isMaster: actorId === this.id });
              });
              const totalAlloc = selected.reduce((sum, s) => sum + s.costPM, 0);
              if (totalAlloc !== coutTotal) {
                ui.notifications.warn(`La somme des PM alloués (${totalAlloc}) doit être égale au coût total du rituel (${coutTotal} PM).`);
                finish(null);
                return;
              }
              finish(selected);
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler",
            callback: () => finish(null)
          }
        },
        default: "cast",
        render: (html) => {
          const updateSummary = () => {
            let count = 0;
            let totalAlloc = 0;
            html.find(".lnl-ritual-row").each((_, el) => {
              const row = $(el);
              const checked = row.find(".lnl-ritual-check").is(":checked");
              const pmCurrent = Number(row.data("pm-current") || 0);
              const costInput = row.find(".lnl-ritual-cost");
              const deficitSpan = row.find(".lnl-ritual-deficit");

              if (checked) {
                count++;
                const val = Math.max(0, parseInt(costInput.val(), 10) || 0);
                totalAlloc += val;
                if (val > pmCurrent) {
                  deficitSpan.text(`⚠️ -${val - pmCurrent} PV/RDC`);
                } else {
                  deficitSpan.text("");
                }
              } else {
                deficitSpan.text("");
              }
            });

            const countEl = html.find("#lnl-ritual-count-status");
            if (count < participantsRecommandes) {
              countEl.html(`<span style="color:#b36224;">⚠️ ${count} / ${participantsRecommandes} participants (coût majoré)</span>`);
            } else {
              countEl.html(`<span style="color:#2b7a4b;">✅ ${count} / ${participantsRecommandes} participants</span>`);
            }

            const sumEl = html.find("#lnl-ritual-sum-status");
            const castBtn = html.closest(".dialog").find('button[data-button="cast"]');
            if (totalAlloc === coutTotal) {
              sumEl.html(`<span style="color:#2b7a4b;">✅ ${totalAlloc} / ${coutTotal} PM</span>`);
              castBtn.prop("disabled", false).css("opacity", "1");
            } else {
              sumEl.html(`<span style="color:#b32424;">❌ ${totalAlloc} / ${coutTotal} PM</span>`);
              castBtn.prop("disabled", true).css("opacity", "0.5");
            }
          };

          const rebalanceEvenly = () => {
            const checkedRows = [];
            html.find(".lnl-ritual-row").each((_, el) => {
              const row = $(el);
              const checked = row.find(".lnl-ritual-check").is(":checked");
              const costInput = row.find(".lnl-ritual-cost");
              if (checked) {
                costInput.prop("disabled", false);
                checkedRows.push(costInput);
              } else {
                costInput.val(0).prop("disabled", true);
              }
            });

            const n = Math.max(1, checkedRows.length);
            const base = Math.floor(coutTotal / n);
            const rem = coutTotal % n;
            checkedRows.forEach((input, idx) => {
              input.val(base + (idx < rem ? 1 : 0));
            });

            updateSummary();
          };

          html.find(".lnl-ritual-check").change(rebalanceEvenly);
          html.find(".lnl-ritual-cost").on("input change", updateSummary);
          html.find("#lnl-ritual-rebalance").click(rebalanceEvenly);

          updateSummary();
        },
        close: () => finish(null)
      }, { width: 520 });

      dlg.render(true);
    });

    if (!selection || selection.length === 0) {
      return { continue: false, coutAffiche: "", ritualSummaryHtml: "" };
    }

    const masterEntry = selection.find(s => s.isMaster) || { actorId: this.id, costPM: coutTotal, isMaster: true };
    const otherEntries = selection.filter(s => !s.isMaster && s.costPM > 0);

    // Vérification préventive si un autre participant n'a pas assez de PM
    const deficientOthers = otherEntries
      .map(entry => {
        const actor = game.actors.get(entry.actorId);
        const curPM = Number(actor?.system.secondaires?.pm?.value || 0);
        return { actor, costPM: entry.costPM, curPM, deficit: entry.costPM - curPM };
      })
      .filter(d => d.actor && d.deficit > 0);

    if (deficientOthers.length > 0) {
      const warnList = deficientOthers
        .map(d => `<li><b>${foundry.utils.escapeHTML(d.actor.name)}</b> : ${d.costPM} PM demandés, seulement ${d.curPM} PM disponibles (déficit de <b>${d.deficit} PV/RDC</b>)</li>`)
        .join("");
      const confirmDeficit = await new Promise((resolve) => {
        new Dialog({
          title: "⚠️ Épuisement Magique d'un Participant",
          content: `
            <p>Un ou plusieurs participants n'ont pas assez de PM et puiseront dans leurs PV/RDC :</p>
            <ul style="margin:6px 0 10px 18px; color:#b32424;">${warnList}</ul>
            <p>Confirmez-vous le lancement du rituel ?</p>
          `,
          buttons: {
            yes: { icon: '<i class="fas fa-check"></i>', label: "Confirmer", callback: () => resolve(true) },
            no: { icon: '<i class="fas fa-times"></i>', label: "Annuler", callback: () => resolve(false) }
          },
          default: "no",
          close: () => resolve(false)
        }, { width: 460 }).render(true);
      });
      if (!confirmDeficit) return { continue: false, coutAffiche: "", ritualSummaryHtml: "" };
    }

    // 1. Débit du Maître du Rituel (avec boîte de dialogue Épuisement Magique si besoin)
    const masterPmRes = await this._gererDepensePM(sortilege, masterEntry.costPM);
    if (!masterPmRes.continue) return { continue: false, coutAffiche: "", ritualSummaryHtml: "" };

    // 2. Débit et notification des autres participants
    const activeGM = game.users.activeGM || game.users.find(u => u.isGM && u.active);
    const directUpdated = [];
    const socketToSpend = [];
    const manualFallback = [];

    const summaryLines = [
      `<li><b>${foundry.utils.escapeHTML(this.name)}</b> <i>(Maître)</i> : ${masterPmRes.coutAffiche}</li>`
    ];

    for (const entry of otherEntries) {
      const targetActor = game.actors.get(entry.actorId);
      if (!targetActor) continue;

      if (targetActor.isOwner) {
        // Débit direct (MJ ou joueur propriétaire de l'acteur)
        const curPM = Number(targetActor.system.secondaires?.pm?.value || 0);
        const curPV = Number(targetActor.system.secondaires?.pv?.value || 0);
        const curRDC = Number(targetActor.system.secondaires?.rdc?.value || 0);
        let detailText = `<b>${entry.costPM} PM</b>`;

        if (entry.costPM <= curPM) {
          await targetActor.update({ "system.secondaires.pm.value": curPM - entry.costPM });
        } else {
          const deficit = entry.costPM - curPM;
          let newPV = curPV;
          let newRDC = curRDC;
          if (deficit <= curPV) {
            newPV = curPV - deficit;
            detailText = `<b>${curPM} PM</b> + <span style="color:#b32424;"><b>${deficit} PV</b></span>`;
          } else {
            const defRDC = deficit - curPV;
            newPV = 0;
            newRDC = Math.max(0, curRDC - defRDC);
            detailText = `<b>${curPM} PM</b> + <span style="color:#b32424;"><b>${curPV} PV</b></span> + <span style="color:#800000;"><b>${defRDC} RDC</b></span>`;
          }
          await targetActor.update({
            "system.secondaires.pm.value": 0,
            "system.secondaires.pv.value": newPV,
            "system.secondaires.rdc.value": newRDC
          });
        }

        directUpdated.push({ actorId: targetActor.id, actorName: targetActor.name, costPM: entry.costPM });
        summaryLines.push(`<li><b>${foundry.utils.escapeHTML(targetActor.name)}</b> : ${detailText}</li>`);
      } else if (activeGM && game.socket) {
        // Relais au MJ actif via socket
        socketToSpend.push({ actorId: targetActor.id, actorName: targetActor.name, costPM: entry.costPM });
        summaryLines.push(`<li><b>${foundry.utils.escapeHTML(targetActor.name)}</b> : <b>${entry.costPM} PM</b></li>`);
      } else {
        // Aucun MJ connecté : bouton de débit dans le chat pour le joueur propriétaire
        manualFallback.push({ actorId: targetActor.id, actorName: targetActor.name, costPM: entry.costPM });
        summaryLines.push(
          `<li><b>${foundry.utils.escapeHTML(targetActor.name)}</b> : <b>${entry.costPM} PM</b>
            <button type="button" class="lnl-ritual-pay-pm" data-actor-id="${targetActor.id}" data-cost-pm="${entry.costPM}" style="width:auto; display:inline-block; padding:1px 6px; font-size:11px; margin-left:4px;">
              Débiter ${entry.costPM} PM
            </button>
          </li>`
        );
      }

      // Chuchotement de notification aux joueurs propriétaires du participant
      const ownerIds = game.users
        .filter(u => !u.isGM && u.id !== game.user.id && targetActor.testUserPermission(u, "OWNER"))
        .map(u => u.id);
      if (ownerIds.length > 0) {
        ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ actor: this }),
          whisper: ownerIds,
          content: `✨ <b>Rituel « ${foundry.utils.escapeHTML(sortilege.name)} »</b> lancé par <b>${foundry.utils.escapeHTML(this.name)}</b> : <b>${entry.costPM} PM</b> ont été mobilisés sur <b>${foundry.utils.escapeHTML(targetActor.name)}</b>.`
        });
      }
    }

    if (socketToSpend.length > 0 && game.socket) {
      game.socket.emit("system.lore-and-legacy", {
        type: "ritualSpendPM",
        casterName: this.name,
        casterUserId: game.user.id,
        spellName: sortilege.name,
        participants: socketToSpend
      });
    }

    if (directUpdated.length > 0 && game.socket) {
      game.socket.emit("system.lore-and-legacy", {
        type: "ritualNotify",
        casterName: this.name,
        casterUserId: game.user.id,
        spellName: sortilege.name,
        participants: directUpdated
      });
    }

    const ritualSummaryHtml = `
      <div style="margin-top:6px; padding:5px 7px; background:rgba(74,44,102,0.08); border:1px solid #c19a5b; border-radius:3px; font-size:11px;">
        <div style="font-weight:bold; color:#4a2c66; margin-bottom:3px;">🕯️ Participants au Rituel (${selection.length} / ${participantsRecommandes} rec.) :</div>
        <ul style="margin:0; padding-left:16px;">${summaryLines.join("")}</ul>
      </div>`;

    return {
      continue: true,
      coutAffiche: `<b>${coutTotal} PM</b> (${selection.length} participant${selection.length > 1 ? "s" : ""})`,
      ritualSummaryHtml
    };
  }

  /**
   * @private
   * Vérifie et gère la perte de PV/RDC si le sortilège excède les PM
   */
  async _gererDepensePM(sortilege, coutOverride = null) {
    const coutPM = coutOverride !== null
      ? Math.max(0, Number(coutOverride))
      : (sortilege.system.typeMagie === "rituelle"
          ? Number(sortilege.system.coutTotal || sortilege.system.coutPM || 1)
          : Number(sortilege.system.coutPM || 1));

    const currentPM = Number(this.system.secondaires?.pm?.value || 0);
    const currentPV = Number(this.system.secondaires?.pv?.value || 0);
    const currentRDC = Number(this.system.secondaires?.rdc?.value || 0);

    let coutAffiche = `<b>${coutPM} PM</b>`;

    if (coutPM <= currentPM) {
      await this.update({ "system.secondaires.pm.value": currentPM - coutPM });
      return { continue: true, coutAffiche };
    }

    const deficit = coutPM - currentPM;
    const proceed = await new Promise((resolve) => {
      new Dialog({
        title: "⚠️ Épuisement Magique",
        content: `
          <div style="text-align: center; margin-bottom: 10px;">
            <h3 style="color: #b32424; margin-bottom: 5px;">Dépassement de PM !</h3>
            <p>Ce sortilège requiert <b>${coutPM} PM</b>, mais il ne reste que <b>${currentPM}</b>.</p>
            <p>Le déficit de <b>${deficit} points</b> sera prélevé sur votre force vitale !</p>
            <p style="margin-top: 10px;"><i>Êtes-vous sûr de sacrifier votre santé ?</i></p>
          </div>
        `,
        buttons: {
          yes: { icon: '<i class="fas fa-skull"></i>', label: "Sacrifier ma santé", callback: () => resolve(true) },
          no: { icon: '<i class="fas fa-times"></i>', label: "Annuler le sort", callback: () => resolve(false) }
        },
        default: "no"
      }, { width: 450 }).render(true);
    });

    if (!proceed) return { continue: false, coutAffiche: "" };

    let newPV = currentPV;
    let newRDC = currentRDC;
    let avertissementSante = "";

    if (deficit <= currentPV) {
      newPV -= deficit;
      coutAffiche = `<b>${currentPM} PM</b> et <span style="color:#b32424; font-weight:bold;">${deficit} PV sacrifiés</span>`;
      if (newPV === 0) avertissementSante = "<br><span style='color:#b32424;'>Le personnage tombe <b>HORS DE COMBAT</b> !</span>";
    } else {
      const deficitRDC = deficit - currentPV;
      newPV = 0;
      newRDC = Math.max(0, currentRDC - deficitRDC);
      coutAffiche = `<b>${currentPM} PM</b>, <span style="color:#b32424; font-weight:bold;">${currentPV} PV</span> et <span style="color:#800000; font-weight:bold;">${deficitRDC} RDC sacrifiés</span>`;
      if (newRDC > 0) avertissementSante = "<br><span style='color:#b32424;'>Le personnage tombe <b>INCONSCIENT</b> !</span>";
      else avertissementSante = "<br><span style='color:#800000; font-weight:bold; text-transform:uppercase;'>État Critique : Aux portes de la mort !</span>";
    }

    await this.update({ "system.secondaires.pm.value": 0, "system.secondaires.pv.value": newPV, "system.secondaires.rdc.value": newRDC });
    return { continue: true, coutAffiche: coutAffiche + avertissementSante };
  }
}