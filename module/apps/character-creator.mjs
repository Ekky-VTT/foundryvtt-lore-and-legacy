import {
  normalizePeupleText,
  detectPeupleOptionnelKey,
  isPeupleOptionnelUnlocked,
  LOGIDROIDE_ARMATURES,
  LOGIDROIDE_FONCTIONS,
  isLogidroideCreationComposant
} from "../config/peuples-config.mjs";

import {
  ATTRIBUT_DEFS,
  CREATION_BUDGETS,
  getTraitCreationCost,
  checkTraitAllowedForCreation,
  checkCapaciteAllowedForCreation,
  extractTraitConfigType,
  extractTraitBonusCapacitePoints,
  STARTING_GEAR_BY_CAPACITE,
  CREATION_SPELL_PACKS,
  SHOP_PACKS,
  FALLBACK_STARTING_ITEMS
} from "../config/creation-config.mjs";
import { stripHtml, isNaturalWeaponName } from "../helpers/text-utils.mjs";
import { resolveSystemPack } from "../helpers/packs-utils.mjs";
import {
  promptHandicapAttribut,
  promptBogueCapacites,
  promptTraitPrecision,
  TRAIT_PRECISION_CONFIGS
} from "../helpers/prompts.mjs";

const BaseApplication = foundry.appv1?.api?.Application ?? Application;

/**
 * Assistant / Générateur de Personnage Lore & Legacy (Règles & Univers + Compagnon du Franc-Lancier).
 * Compatible Foundry VTT v12–v14.
 */
export class LoreAndLegacyCharacterCreator extends BaseApplication {

  constructor(options = {}) {
    super(options);
    this._loaded = false;
    this._creating = false;
    this._catalog = {
      peuples: [],
      traits: [],
      capacites: [],
      composantsBase: [],
      shop: { armes: [], armures: [], materiel: [], consommables: [] },
      spells: [],
      invocations: []
    };

    this.state = {
      step: 1,
      name: "Nouveau Franc-Lancier",
      img: "icons/svg/mystery-man.svg",
      concept: "",
      peupleId: "",
      cultureIndex: 0,
      attributInvested: {
        caractere: 0,
        discernement: 0,
        maitrise: 0,
        prestance: 0,
        robustesse: 0,
        vigueur: 0
      },
      logiArmature: "",
      logiFonction: "",
      selectedTraits: [],
      traitTab: "standards",
      traitFilter: "",
      capaciteScores: {},
      passionLabel: "",
      capaFilter: "",
      selectedComposants: [],
      startingGearChoices: {},
      shopCategory: "armes",
      shopFilter: "",
      shopAffordableOnly: false,
      cart: [],
      selectedSpells: [],
      spellSchoolFilter: "all",
      selectedInvocations: []
    };
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "lore-and-legacy-character-creator",
      title: "Création de Franc-Lancier — Lore & Legacy",
      template: "systems/lore-and-legacy/templates/apps/character-creator.html",
      classes: ["lore-and-legacy", "character-creator-window"],
      width: 980,
      height: 740,
      resizable: true,
      scrollY: [".cc-main-scroll", ".cc-sidebar-scroll", ".cc-list-scroll"]
    });
  }

  /**
   * Charge tous les compendiums nécessaires (une seule fois par ouverture).
   */
  async _loadCompendiums() {
    if (this._loaded) return;

    // 1. Peuples
    const peuplesPack = await resolveSystemPack("peuples");
    if (peuplesPack) {
      const docs = await peuplesPack.getDocuments();
      this._catalog.peuples = docs
        .map(doc => {
          const obj = doc.toObject();
          const optKey = detectPeupleOptionnelKey(obj.name, obj.system?.cleOptionnelle);
          const unlocked = isPeupleOptionnelUnlocked(optKey);
          const isLogidroide = Boolean(obj.system?.estLogidroide || normalizePeupleText(obj.name).includes("logidroide"));
          return {
            id: doc.id,
            uuid: doc.uuid,
            name: obj.name,
            norm: normalizePeupleText(obj.name),
            img: obj.img || "icons/svg/item-bag.svg",
            description: stripHtml(obj.system?.description),
            optKey,
            unlocked,
            isLogidroide,
            cultures: Array.isArray(obj.system?.cultures) ? obj.system.cultures : [],
            traits: Array.isArray(obj.system?.traits) ? obj.system.traits : [],
            system: obj.system,
            doc
          };
        })
        .filter(p => game.user.isGM || p.unlocked)
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    }

    // 2. Traits
    const traitsPack = await resolveSystemPack("traits");
    if (traitsPack) {
      const docs = await traitsPack.getDocuments();
      this._catalog.traits = docs
        .map(doc => {
          const obj = doc.toObject();
          const n = normalizePeupleText(obj.name);
          const isLinguistic = n.includes("trait linguistique");
          return {
            id: doc.id,
            uuid: doc.uuid,
            name: obj.name,
            norm: n,
            img: obj.img || "icons/svg/aura.svg",
            cout: Number(obj.system?.cout || 0),
            soignable: Boolean(obj.system?.soignable),
            description: stripHtml(obj.system?.description),
            isLinguistic,
            configType: extractTraitConfigType(obj.name),
            bonusCapaPoints: extractTraitBonusCapacitePoints(obj),
            doc
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    }

    // 3. Capacités
    const capaPack = await resolveSystemPack("capacites");
    if (capaPack) {
      const docs = await capaPack.getDocuments();
      this._catalog.capacites = docs
        .map(doc => {
          const obj = doc.toObject();
          const n = normalizePeupleText(obj.name);
          return {
            id: doc.id,
            uuid: doc.uuid,
            name: obj.name,
            norm: n,
            img: obj.img || "icons/svg/aura.svg",
            attributLie: obj.system?.attributLie || "",
            passif: Boolean(obj.system?.passif),
            isPassion: n === "passion" || n.startsWith("passion ") || n.startsWith("passion("),
            description: stripHtml(obj.system?.description),
            doc
          };
        })
        // La Capacité Ambidextrie est remplacée par le Trait Ambidextre (Compagnon p. 41)
        .filter(c => !c.norm.includes("ambidextrie"))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));

      // Pré-attribution automatique de 1 point obligatoire en Passion (laisse 9 pts libres en classique / 3 pts en Logidroïde)
      const passionCap = this._catalog.capacites.find(c => c.isPassion);
      if (passionCap && !(Number(this.state.capaciteScores[passionCap.id] || 0) >= 1)) {
        this.state.capaciteScores[passionCap.id] = 1;
      }
    }

    // 4. Composants de base (14 composants création Logidroïde, Compagnon p. 30)
    const compPack = await resolveSystemPack("composants");
    if (compPack) {
      const docs = await compPack.getDocuments();
      this._catalog.composantsBase = docs
        .filter(doc => isLogidroideCreationComposant(doc.name))
        .map(doc => {
          const obj = doc.toObject();
          return {
            id: doc.id,
            uuid: doc.uuid,
            name: obj.name,
            norm: normalizePeupleText(obj.name),
            img: obj.img || "icons/svg/upgrade.svg",
            effet: obj.system?.effet || "",
            dd: obj.system?.ddInstallation ?? 12,
            dur: obj.system?.durabilite ?? 10,
            prix: Number(obj.system?.prix || 0),
            description: stripHtml(obj.system?.description),
            doc
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    }

    // 5. Boutique (4 compendiums d'équipement)
    for (const sp of SHOP_PACKS) {
      const pack = await resolveSystemPack(sp.id);
      if (!pack) continue;
      const docs = await pack.getDocuments();
      this._catalog.shop[sp.key] = docs
        .map(doc => {
          const obj = doc.toObject();
          const n = normalizePeupleText(obj.name);
          const prix = Number(obj.system?.prix || 0);
          let meta = "";
          if (obj.type === "arme") {
            meta = `${obj.system?.degats || "1d8"} • ${obj.system?.mains || "1M"}`;
          } else if (obj.type === "armure") {
            const parts = [];
            if (obj.system?.bonusResPhys) parts.push(`Rés. Phys. +${obj.system.bonusResPhys}`);
            if (obj.system?.modRapidite) parts.push(`Rap. ${obj.system.modRapidite > 0 ? "+" : ""}${obj.system.modRapidite}`);
            if (obj.system?.effet) parts.push(obj.system.effet);
            meta = parts.join(" • ");
          } else if (obj.type === "consommable") {
            meta = obj.system?.charges ? `${obj.system.charges} charge(s)` : "";
          } else if (obj.type === "materiel") {
            meta = obj.system?.illimite ? "Illimité" : `${obj.system?.usagesMax || 1} usage(s)`;
          }
          return {
            id: doc.id,
            uuid: doc.uuid,
            packId: sp.id,
            category: sp.key,
            name: obj.name,
            norm: n,
            type: obj.type,
            img: obj.img || "icons/svg/item-bag.svg",
            prix,
            encombrement: Number(obj.system?.encombrement || 0),
            meta: meta || stripHtml(obj.system?.description).slice(0, 75),
            description: stripHtml(obj.system?.description),
            doc
          };
        })
        .filter(it => it.prix > 0 && !isNaturalWeaponName(it.name))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    }

    // 6. Sortilèges (4 écoles ouvertes à la création)
    const allSpells = [];
    for (const sp of CREATION_SPELL_PACKS) {
      const pack = await resolveSystemPack(sp.id);
      if (!pack) continue;
      const docs = await pack.getDocuments();
      for (const doc of docs) {
        const obj = doc.toObject();
        allSpells.push({
          id: doc.id,
          uuid: doc.uuid,
          name: obj.name,
          norm: normalizePeupleText(obj.name),
          img: obj.img || "icons/svg/aura.svg",
          schoolKey: sp.key,
          schoolLabel: sp.label,
          coutPM: Number(obj.system?.coutPM || 0),
          duree: obj.system?.duree || "",
          difficulte: obj.system?.difficulte || "",
          description: stripHtml(obj.system?.description),
          doc
        });
      }
    }
    this._catalog.spells = allSpells.sort((a, b) => a.coutPM - b.coutPM || a.name.localeCompare(b.name, "fr"));

    // 7. Invocations (Spiritisme)
    const spiritPack = await resolveSystemPack("spiritisme");
    if (spiritPack) {
      const docs = await spiritPack.getDocuments();
      this._catalog.invocations = docs
        .map(doc => {
          const obj = doc.toObject();
          const n = normalizePeupleText(obj.name);
          const isMajeur = n.includes("majeur") || n.includes("superieur") || n.includes("grand");
          return {
            id: doc.id,
            uuid: doc.uuid,
            name: obj.name,
            norm: n,
            img: obj.img || "icons/svg/aura.svg",
            coutPM: Number(obj.system?.coutPM || 0),
            duree: obj.system?.duree || "",
            isMajeur,
            description: stripHtml(obj.system?.description),
            doc
          };
        })
        .sort((a, b) => Number(a.isMajeur) - Number(b.isMajeur) || a.name.localeCompare(b.name, "fr"));
    }

    // Présélection du premier Peuple si aucun sélectionné
    if (!this.state.peupleId && this._catalog.peuples.length > 0) {
      this._selectPeuple(this._catalog.peuples[0].id);
    }

    this._loaded = true;
  }

  _getSelectedPeuple() {
    return this._catalog.peuples.find(p => p.id === this.state.peupleId) || null;
  }

  _getSelectedCulture(peuple = this._getSelectedPeuple()) {
    if (!peuple || !peuple.cultures.length) return null;
    return peuple.cultures[this.state.cultureIndex] || peuple.cultures.find(c => c.parDefaut) || peuple.cultures[0];
  }

  _resolveCatalogTrait(ref) {
    if (!ref) return null;
    const raw = String(ref).trim();
    const byUuid = this._catalog.traits.find(t => t.uuid === raw || raw.endsWith(`.${t.id}`));
    if (byUuid) return byUuid;
    const norm = normalizePeupleText(raw);
    return this._catalog.traits.find(t => t.norm === norm)
      || this._catalog.traits.find(t => t.norm === `${norm} (trait linguistique)`)
      || this._catalog.traits.find(t => t.norm.startsWith(`${norm} (`))
      || null;
  }

  _getOriginTraits(peuple = this._getSelectedPeuple(), culture = this._getSelectedCulture(peuple)) {
    const cultural = [];
    const linguistic = [];
    const seen = new Set();

    const addRef = (ref, targetArr, flagType) => {
      const found = this._resolveCatalogTrait(ref);
      const name = found ? found.name : String(ref || "").trim();
      if (!name) return;
      const n = normalizePeupleText(name);
      if (seen.has(n)) return;
      seen.add(n);
      targetArr.push({
        id: found?.id || `ref_${n}`,
        uuid: found?.uuid || ref,
        name,
        norm: n,
        img: found?.img || "icons/svg/aura.svg",
        description: found?.description || "",
        bonusCapaPoints: found?.bonusCapaPoints || 0,
        flagType,
        doc: found?.doc || null
      });
    };

    if (culture) {
      for (const ref of (culture.traitsCulturels || [])) addRef(ref, cultural, "isRacialTrait");
      for (const ref of (culture.traitsLinguistiques || [])) addRef(ref, linguistic, "isLinguisticTrait");
    } else if (peuple) {
      for (const ref of (peuple.traits || [])) addRef(ref, cultural, "isRacialTrait");
    }

    return { cultural, linguistic, all: [...cultural, ...linguistic] };
  }

  _selectPeuple(peupleId) {
    const prev = this._getSelectedPeuple();
    this.state.peupleId = peupleId;
    const next = this._getSelectedPeuple();

    // Sélection de la culture par défaut
    if (next && next.cultures.length) {
      const defIdx = next.cultures.findIndex(c => c.parDefaut);
      this.state.cultureIndex = defIdx >= 0 ? defIdx : 0;
    } else {
      this.state.cultureIndex = 0;
    }

    // Nettoyage des choix incompatibles en cas de changement de Peuple
    if (prev && next && prev.id !== next.id) {
      for (const k of Object.keys(this.state.attributInvested)) {
        this.state.attributInvested[k] = 0;
      }
      if (!next.isLogidroide) {
        this.state.logiArmature = "";
        this.state.logiFonction = "";
        this.state.selectedComposants = [];
      }
      // Filtre les Traits sélectionnés devenus invalides et recalcule les coûts dépendant du Peuple (ex: Ambidextre)
      const origin = this._getOriginTraits(next);
      const nextBudget = next.isLogidroide ? CREATION_BUDGETS.logidroide : CREATION_BUDGETS.classique;
      const validTraits = [];
      let spentAfterSwitch = 0;
      for (const tr of this.state.selectedTraits) {
        if (origin.all.some(o => o.norm === tr.norm)) continue;
        const check = checkTraitAllowedForCreation(tr.name, next.norm, next.isLogidroide, [...origin.all, ...validTraits]);
        if (!check.allowed) continue;
        const effCost = getTraitCreationCost(tr, next.norm);
        if (spentAfterSwitch + effCost > nextBudget.traitPoints) continue;
        spentAfterSwitch += effCost;
        validTraits.push({ ...tr, cout: effCost });
      }
      this.state.selectedTraits = validTraits;

      // Filtre les Capacités devenues interdites
      for (const [capaId, score] of Object.entries(this.state.capaciteScores)) {
        if (!score) continue;
        const cap = this._catalog.capacites.find(c => c.id === capaId);
        if (!cap) continue;
        const check = checkCapaciteAllowedForCreation(cap.name, next.norm, next.isLogidroide);
        if (!check.allowed) delete this.state.capaciteScores[capaId];
      }
    }
  }

  /**
   * Calcule l'intégralité des budgets, attributs, caractéristiques secondaires et contrôles de règles.
   */
  _computeSummary() {
    const peuple = this._getSelectedPeuple();
    const culture = this._getSelectedCulture(peuple);
    const isLogi = Boolean(peuple?.isLogidroide);
    const originTraits = this._getOriginTraits(peuple, culture);
    const allTraits = [...originTraits.all, ...this.state.selectedTraits];

    // Budgets de base (avec prise en charge d'École de la Vie et Précoce — Compagnon)
    const baseBudget = isLogi ? CREATION_BUDGETS.logidroide : CREATION_BUDGETS.classique;
    const hasEcoleDeLaVie = !isLogi && allTraits.some(t => t.norm.includes("ecole de la vie"));
    const hasPrecoce = !isLogi && allTraits.some(t => t.norm.includes("precoce"));
    const budget = { ...baseBudget };
    if (hasEcoleDeLaVie) {
      budget.attributPoints = 8;
      budget.traitPoints = 8;
      budget.capacitePoints = 6;
    } else if (hasPrecoce) {
      budget.attributPoints = 10;
      budget.traitPoints = 6;
      budget.capacitePoints = 8;
    }

    // 1. Attributs
    const armCfg = isLogi ? LOGIDROIDE_ARMATURES[this.state.logiArmature] : null;
    const attributs = {};
    let attrSpent = 0;

    for (const def of ATTRIBUT_DEFS) {
      let base = 0;
      if (isLogi) {
        base = armCfg ? Number(armCfg.attributs[def.key] || 0) : 0;
      } else if (peuple) {
        base = Number(peuple.system?.[def.bonusKey] || 0);
      }
      const invested = (!isLogi && !def.isFortune) ? Number(this.state.attributInvested[def.key] || 0) : 0;
      attrSpent += invested;

      // Bonus/Malus de Traits directs sur Attributs (Handicap, Sens du devoir, Sombre secret)
      let traitMod = 0;
      for (const tr of allTraits) {
        if (def.isFortune && (tr.norm.includes("handicap") || tr.norm.includes("sens du devoir") || tr.norm.includes("sombre secret"))) {
          traitMod += 1;
        }
        if (!def.isFortune && tr.norm.includes("handicap") && tr.configData?.handicapAttr === def.key) {
          traitMod -= 2;
        }
      }

      const total = Math.max(0, base + invested + traitMod);
      attributs[def.key] = {
        ...def,
        base,
        invested,
        traitMod,
        total,
        canInc: !isLogi && !def.isFortune && (base + invested) < budget.attributMax,
        canDec: !isLogi && !def.isFortune && invested > 0
      };
    }
    const attrRemaining = budget.attributPoints - attrSpent;
    for (const def of ATTRIBUT_DEFS) {
      if (attrRemaining <= 0) attributs[def.key].canInc = false;
    }

    // 2. Traits
    const traitSpent = this.state.selectedTraits.reduce((s, t) => s + getTraitCreationCost(t, peuple?.norm || ""), 0);
    const traitRemaining = budget.traitPoints - traitSpent;
    const traitMinMet = traitSpent >= budget.traitMinSpend;
    const bonusTaelsFromTraits = isLogi
      ? 0
      : Math.min(budget.maxBonusTaels, Math.max(0, traitRemaining) * budget.taelPerUnusedTraitPoint);

    const traitBonusCapaPoints = allTraits.reduce((s, t) => s + Number(t.bonusCapaPoints || 0), 0);

    // 3. Capacités (Fonction Logidroïde + Investies)
    const fnCfg = isLogi ? LOGIDROIDE_FONCTIONS[this.state.logiFonction] : null;
    const fnCapacites = fnCfg ? fnCfg.capacites.map(c => ({ ...c, norm: normalizePeupleText(c.name) })) : [];
    const fnCapaNorms = new Set(fnCapacites.map(c => c.norm));

    const capaBudget = budget.capacitePoints + traitBonusCapaPoints;
    let capaSpent = 0;
    let hasPassion = false;
    let sorcellerieScore = 0;
    let spiritismeScore = 0;
    let emergentCapaCount = 0;
    const activeCapaScoresByNorm = {};

    for (const fc of fnCapacites) {
      activeCapaScoresByNorm[fc.norm] = fc.valeur;
    }

    for (const [capaId, val] of Object.entries(this.state.capaciteScores)) {
      const score = Number(val || 0);
      if (score <= 0) continue;
      const cap = this._catalog.capacites.find(c => c.id === capaId);
      if (!cap) continue;
      if (isLogi && fnCapaNorms.has(cap.norm)) continue;
      capaSpent += score;
      emergentCapaCount++;
      activeCapaScoresByNorm[cap.norm] = score;
      if (cap.isPassion) hasPassion = true;
      if (cap.norm.includes("sorcellerie")) sorcellerieScore = score;
      if (cap.norm.includes("spiritisme")) spiritismeScore = score;
    }

    const capaRemaining = capaBudget - capaSpent;

    // 4. Composants (Logidroïde) & Mémoire
    let memoireBonus = 0;
    let compResPhys = 0;
    let compResMag = 0;
    let compResMent = 0;
    let compRapidite = 0;
    let compBagage = 0;
    const selectedCompObjs = this.state.selectedComposants
      .map((id, idx) => {
        const comp = this._catalog.composantsBase.find(c => c.id === id);
        return comp ? { ...comp, slotIndex: idx } : null;
      })
      .filter(Boolean);

    for (const c of selectedCompObjs) {
      if (c.norm.includes("barrette memoire")) memoireBonus += 3;
      if (c.norm.includes("blindage")) compResPhys += 2;
      if (c.norm.includes("revetement antimagie")) compResMag += 2;
      if (c.norm.includes("systeme analytique")) compResMent += 2;
      if (c.norm.includes("moteur")) compRapidite += 2;
      if (c.norm.includes("compartiment de stockage")) compBagage += 3;
    }

    const memoireUsed = isLogi ? emergentCapaCount : 0;
    const memoireMax = isLogi ? Math.min(18, 9 + memoireBonus) : 9;

    // 5. Dotations de départ & Boutique
    const hasArmureFamiliale = !isLogi && allTraits.some(t => t.norm.includes("armure familiale"));
    const startingGrants = [];
    if (!isLogi) {
      if (hasArmureFamiliale) {
        const famChoices = ["Armure de cuir clouté", "Combinaison renforcée"];
        startingGrants.push({
          id: "armure_familiale",
          capaciteKey: "",
          label: "Armure Familiale (Trait)",
          pack: "lore-and-legacy.armures",
          choices: famChoices,
          selected: this.state.startingGearChoices["armure_familiale"] || famChoices[0],
          hasMultipleChoices: true
        });
      }
      for (const g of STARTING_GEAR_BY_CAPACITE) {
        if (hasArmureFamiliale && (g.id === "armure_legere" || g.id === "armure_lourde")) continue;
        if (Number(activeCapaScoresByNorm[g.capaciteKey] || 0) > 0) {
          const currentChoice = this.state.startingGearChoices[g.id] || g.choices[0];
          startingGrants.push({
            ...g,
            selected: currentChoice,
            hasMultipleChoices: g.choices.length > 1
          });
        }
      }
    }

    const hasArmorGrantOrTrait = !isLogi && (
      Number(activeCapaScoresByNorm["armure legere"] || 0) > 0 ||
      Number(activeCapaScoresByNorm["armure lourde"] || 0) > 0 ||
      hasArmureFamiliale
    );

    const hasHeritage = !isLogi && allTraits.some(t => t.norm.includes("heritage"));
    const startingAstres = allTraits.some(t => t.norm.includes("pupille de la guilde")) ? 5 : 0;
    const startingTaels = (hasHeritage ? 500 : budget.baseTaels) + bonusTaelsFromTraits;
    const cartCost = this.state.cart.reduce((s, it) => s + (Number(it.prix || 0) * Number(it.qty || 1)), 0);
    const taelsRemaining = startingTaels - cartCost;

    // Estimation du Bagage
    let bagageUsed = isLogi ? 0 : 2; // Rations (1) + Sac de voyage (1)
    if (!isLogi && !hasArmorGrantOrTrait) bagageUsed += 1; // Vêtements de voyage
    if (allTraits.some(t => t.norm === "prepare" || t.norm.startsWith("prepare ") || t.norm === "preparee")) {
      bagageUsed += 1;
    }
    for (const g of startingGrants) {
      const refObj = this._findStartingGearItem(g.pack, g.selected);
      bagageUsed += Number(refObj?.system?.encombrement ?? 1);
    }
    for (const it of this.state.cart) {
      const isStackedSingle = it.type === "consommable" || (it.type === "materiel" && !it.doc?.system?.illimite);
      bagageUsed += Number(it.encombrement || 0) * (isStackedSingle ? 1 : Number(it.qty || 1));
    }
    let bagageMax = 9 + compBagage;
    if (allTraits.some(t => t.norm.includes("bete de somme"))) bagageMax += 3;
    if (allTraits.some(t => t.norm.includes("sciatique"))) bagageMax = 5;
    bagageMax = Math.min(18, bagageMax);

    // 6. Magie & Spiritisme (+ Parchemin Empoché : 2 sorts ≤ 3 PM chacun)
    const hasParchemin = allTraits.some(t => t.norm.includes("parchemin empoche"));
    const hasMagicStep = sorcellerieScore > 0 || spiritismeScore > 0 || hasParchemin;
    const disc = attributs.discernement.total;
    const car = attributs.caractere.total;
    const spellMaxCount = (sorcellerieScore > 0 ? disc : 0) + (hasParchemin ? 2 : 0);
    const spellMaxSinglePM = sorcellerieScore > 0 ? Math.max(disc * 2, hasParchemin ? 3 : 0) : (hasParchemin ? 3 : 0);
    const spellMaxTotalPM = (sorcellerieScore > 0 ? 12 : 0) + (hasParchemin ? 6 : 0);
    const spellSelectedCount = this.state.selectedSpells.length;
    const spellSelectedPM = this.state.selectedSpells.reduce((s, sp) => s + Number(sp.coutPM || 0), 0);

    const invocMaxCount = spiritismeScore > 0 ? Math.ceil(car / 2) : 0;
    const invocSelectedCount = this.state.selectedInvocations.length;

    // 7. Caractéristiques secondaires estimées (aperçu en direct — aligné sur actor.mjs)
    const rob = attributs.robustesse.total;
    const vig = attributs.vigueur.total;
    const mai = attributs.maitrise.total;
    const pre = attributs.prestance.total;
    const fort = attributs.fortune.total;

    const endur = Number(activeCapaScoresByNorm["endurance"] || 0);
    const conc = Number(activeCapaScoresByNorm["concentration"] || 0);
    const myst = Number(activeCapaScoresByNorm["mysticisme"] || 0);
    const esq = Number(activeCapaScoresByNorm["esquive"] || 0);
    const espCrit = Number(activeCapaScoresByNorm["esprit critique"] || 0);

    let bonusPVTraits = 0;
    let bonusPMTraits = 0;
    let bonusSBTraits = 0;
    let divSBTraits = false;
    let bonusResPhysTraits = 0;
    let modResPhysTraits = 0;
    let bonusResMagTraits = 0;
    let bonusResMentTraits = 0;
    let multResMentTraits = 1;
    let divResPhysTraits = false;
    let divResMagTraits = false;
    let divResMentTraits = false;
    let bonusRapiditeTraits = 0;
    let multRDC = 1;

    for (const tr of allTraits) {
      const n = tr.norm;
      if (n.includes("artificiel")) { bonusResPhysTraits += 6; bonusSBTraits += 4; }
      if (n.includes("biomecanique")) { bonusResPhysTraits += 2; bonusPVTraits += 2; }
      if (n.includes("blinde")) bonusResPhysTraits += 3;
      if (n.includes("cuir solide")) bonusResPhysTraits += 2;
      if (n.includes("hardi")) bonusPVTraits += 2;
      if (n.includes("increvable")) multRDC = 2;
      if (n.includes("opiniatre")) bonusResMentTraits += 2;
      if (n.includes("code de conduite")) bonusResMentTraits += 2;
      if (n.includes("source de magie")) bonusPMTraits += 4;
      if (n.includes("tatouages protecteurs")) bonusResMagTraits += 2;
      if (n.includes("veloce")) bonusRapiditeTraits += 2;
      if (n.includes("zazou")) bonusResMentTraits += 4;
      if (n.includes("casse-cou") || n.includes("casse cou")) {
        modResPhysTraits -= 3;
        bonusResMagTraits -= 3;
        bonusResMentTraits -= 3;
      }
      if (n.includes("cerebral")) {
        modResPhysTraits -= 3;
        bonusResMagTraits -= 3;
        bonusResMentTraits -= 3;
      }
      if (n.includes("hyperactif")) { bonusRapiditeTraits += 2; bonusResMentTraits -= 2; }
      if (n.includes("implant bionique") && n.includes("jambe")) bonusRapiditeTraits += 1;
      if (n.includes("implant bionique") && n.includes("tete")) bonusPMTraits -= 4;
      if (n.includes("implant bionique") && n.includes("torse")) bonusPVTraits -= 4;
      if (/(?:^|\s)incarne(?:\s|$)/.test(n)) bonusResMentTraits += 5;
      if (n.includes("insensible")) multResMentTraits *= 2;
      if (n.includes("logiciel experimental")) divResMentTraits = true;
      if (n.includes("narcissique")) { divResPhysTraits = true; divResMagTraits = true; divResMentTraits = true; }
      if (n.includes("sale caractere")) divResMentTraits = true;
      if (/(?:^|\s)senior(?:\s|$)/.test(n)) divSBTraits = true;
      if (n.includes("trouble de l'attention")) { bonusRapiditeTraits += 2; divResMentTraits = true; }
    }

    const pvMax = Math.max(1, (rob + vig) * 2 + endur + bonusPVTraits);
    const pmMax = Math.max(0, (car + disc) + conc + (myst * 2) + bonusPMTraits);
    const rdcMax = Math.max(1, (fort + vig) * multRDC);
    let sb = Math.max(0, (rob * 2) + endur + bonusSBTraits);
    if (divSBTraits) sb = Math.ceil(sb / 2);

    let resPhys = Math.max(0, (rob * 3) + bonusResPhysTraits + modResPhysTraits + esq + compResPhys + (!isLogi && !hasArmorGrantOrTrait ? 1 : 0));
    let resMag = Math.max(0, (disc + mai) * 2 + conc + esq + bonusResMagTraits + compResMag);
    let resMent = Math.max(0, ((car + pre) * 2 + espCrit + bonusResMentTraits + compResMent) * multResMentTraits);
    if (divResPhysTraits) resPhys = Math.ceil(resPhys / 2);
    if (divResMagTraits) resMag = Math.ceil(resMag / 2);
    if (divResMentTraits) resMent = Math.ceil(resMent / 2);

    const rapidite = Math.max(1, mai + vig + bonusRapiditeTraits + compRapidite);

    return {
      peuple,
      culture,
      isLogidroide: isLogi,
      budget,
      originTraits,
      allTraits,
      attributs,
      attrSpent,
      attrRemaining,
      traitSpent,
      traitRemaining,
      traitMinMet,
      bonusTaelsFromTraits,
      traitBonusCapaPoints,
      armCfg,
      fnCfg,
      fnCapacites,
      fnCapaNorms,
      capaBudget,
      capaSpent,
      capaRemaining,
      hasPassion,
      sorcellerieScore,
      spiritismeScore,
      selectedCompObjs,
      memoireUsed,
      memoireMax,
      memoireSaturee: memoireUsed > memoireMax,
      startingGrants,
      hasArmorGrantOrTrait,
      startingTaels,
      startingAstres,
      hasParchemin,
      cartCost,
      taelsRemaining,
      bagageUsed,
      bagageMax,
      bagageSurcharge: bagageUsed > bagageMax,
      hasMagicStep,
      spellMaxCount,
      spellMaxSinglePM,
      spellMaxTotalPM,
      spellSelectedCount,
      spellSelectedPM,
      invocMaxCount,
      invocSelectedCount,
      secondaires: { pvMax, pmMax, rdcMax, sb, resPhys, resMag, resMent, rapidite }
    };
  }

  _findStartingGearItem(packId, itemName) {
    const norm = normalizePeupleText(itemName);
    const catKey = SHOP_PACKS.find(p => p.id === packId)?.key;
    if (catKey && this._catalog.shop[catKey]) {
      const found = this._catalog.shop[catKey].find(i => i.norm === norm || i.norm.includes(norm));
      if (found?.doc) return found.doc.toObject();
    }
    if (FALLBACK_STARTING_ITEMS[norm]) {
      return foundry.utils.deepClone(FALLBACK_STARTING_ITEMS[norm]);
    }
    return null;
  }

  /**
   * Retourne les alertes de validation pour l'étape courante (ou l'ensemble).
   */
  _getStepIssues(step, summary) {
    const issues = [];
    if (step === 1) {
      if (!this.state.name.trim()) issues.push("Indiquez un nom de personnage.");
      if (!summary.peuple) issues.push("Sélectionnez un Peuple.");
    } else if (step === 2) {
      if (summary.isLogidroide) {
        if (!this.state.logiArmature) issues.push("Choisissez une Armature.");
        if (!this.state.logiFonction) issues.push("Choisissez une Fonction.");
      } else {
        if (summary.attrRemaining < 0) issues.push(`Budget d'Attributs dépassé de ${Math.abs(summary.attrRemaining)} point(s).`);
        else if (summary.attrRemaining > 0) issues.push(`Il vous reste ${summary.attrRemaining} point(s) d'Attribut à répartir.`);
      }
    } else if (step === 3) {
      if (summary.traitRemaining < 0) issues.push("Budget de points de Traits dépassé.");
      if (!summary.traitMinMet) issues.push(`Dépensez au minimum ${summary.budget.traitMinSpend} points en Traits (actuellement ${summary.traitSpent}).`);
    } else if (step === 4) {
      if (summary.capaRemaining < 0) issues.push("Budget de points de Capacités dépassé.");
      if (summary.capaRemaining > 0) issues.push(`Il vous reste ${summary.capaRemaining} point(s) de Capacité à dépenser.`);
      if (!summary.hasPassion) issues.push("Investissez au moins 1 point dans la Capacité Passion.");
      if (summary.isLogidroide && summary.memoireSaturee) issues.push("Votre Mémoire de départ est saturée.");
    } else if (step === 5) {
      if (summary.isLogidroide && summary.selectedCompObjs.length !== 2) {
        issues.push(`Choisissez exactement 2 Composants de base (${summary.selectedCompObjs.length}/2).`);
      }
      if (summary.taelsRemaining < 0) issues.push("Le panier dépasse vos taels de départ.");
    } else if (step === 6 && summary.hasMagicStep) {
      if (summary.spellSelectedCount > summary.spellMaxCount) issues.push(`Trop de sortilèges sélectionnés (max ${summary.spellMaxCount}).`);
      if (summary.spellSelectedPM > summary.spellMaxTotalPM) issues.push(`Coût total des sortilèges supérieur à ${summary.spellMaxTotalPM} PM.`);
      if (summary.invocSelectedCount > summary.invocMaxCount) issues.push(`Trop d'invocations sélectionnées (max ${summary.invocMaxCount}).`);
    }
    return issues;
  }

  /** @override */
  async getData() {
    await this._loadCompendiums();
    const summary = this._computeSummary();

    // Si on était sur l'étape 6 mais qu'elle n'est plus applicable, glisse à 7
    if (this.state.step === 6 && !summary.hasMagicStep) {
      this.state.step = 7;
    }

    const steps = [
      { num: 1, label: "Peuple & Culture" },
      { num: 2, label: summary.isLogidroide ? "Armature & Fonction" : "Attributs" },
      { num: 3, label: "Traits" },
      { num: 4, label: summary.isLogidroide ? "Capacités émergentes" : "Capacités" },
      { num: 5, label: summary.isLogidroide ? "Composants & Achats" : "Équipement" },
      { num: 6, label: "Magie & Esprits", disabled: !summary.hasMagicStep },
      { num: 7, label: "Validation" }
    ].map(s => ({
      ...s,
      active: s.num === this.state.step,
      done: s.num < this.state.step && !s.disabled
    }));

    // Préparation des Cultures enrichies pour l'Étape 1
    const peupleCultures = (summary.peuple?.cultures || []).map((c, idx) => {
      const cultTraits = (c.traitsCulturels || []).map(r => this._resolveCatalogTrait(r)?.name || r);
      const langTraits = (c.traitsLinguistiques || []).map(r => this._resolveCatalogTrait(r)?.name || r);
      return {
        index: idx,
        nom: c.nom || "Origine",
        parDefaut: Boolean(c.parDefaut),
        description: c.description || "",
        selected: idx === this.state.cultureIndex,
        traitsCulturelsText: cultTraits.join(", ") || "Aucun",
        traitsLinguistiquesText: langTraits.join(", ") || "Aucune"
      };
    });

    // Préparation Armatures & Fonctions (Étape 2 Logidroïde)
    const armaturesList = Object.values(LOGIDROIDE_ARMATURES).map(a => ({
      ...a,
      selected: this.state.logiArmature === a.key,
      statsText: `CAR ${a.attributs.caractere} • DIS ${a.attributs.discernement} • MAÎ ${a.attributs.maitrise} • PRE ${a.attributs.prestance} • ROB ${a.attributs.robustesse} • VIG ${a.attributs.vigueur} • FOR ${a.attributs.fortune}`
    }));

    const fonctionsList = Object.values(LOGIDROIDE_FONCTIONS).map(f => ({
      ...f,
      selected: this.state.logiFonction === f.key,
      capasText: f.capacites.map(c => `${c.name} ${c.valeur}`).join(", ")
    }));

    // Préparation Traits (filtrage texte côté DOM dans activateListeners pour ne pas perdre la liste au re-render)
    const originNorms = new Set(summary.originTraits.all.map(t => t.norm));
    const selectedTraitIds = new Set(this.state.selectedTraits.map(t => t.id));
    const availableTraits = this._catalog.traits
      .filter(t => (this.state.traitTab === "linguistiques" ? t.isLinguistic : !t.isLinguistic))
      .map(t => {
        const isOrigin = originNorms.has(t.norm);
        const isSelected = selectedTraitIds.has(t.id);
        const effCost = getTraitCreationCost(t, summary.peuple?.norm || "");
        let allowed = true;
        let reason = "";
        if (isOrigin) {
          allowed = false;
          reason = "Déjà octroyé par votre Peuple / Culture";
        } else if (!isSelected) {
          const check = checkTraitAllowedForCreation(t.name, summary.peuple?.norm || "", summary.isLogidroide, summary.allTraits);
          allowed = check.allowed;
          reason = check.reason;
          if (allowed && effCost > summary.traitRemaining) {
            allowed = false;
            reason = `Coût (${effCost}) supérieur aux points restants (${summary.traitRemaining})`;
          }
        }
        return { ...t, cout: effCost, isOrigin, isSelected, allowed, reason };
      });

    // Préparation Capacités (Étape 4 — filtrage texte côté DOM)
    const attrLabels = Object.fromEntries(ATTRIBUT_DEFS.map(a => [a.key, a.short]));
    const capacitesList = this._catalog.capacites
      .map(c => {
        const isLockedFn = summary.isLogidroide && summary.fnCapaNorms.has(c.norm);
        const fnDef = isLockedFn ? summary.fnCapacites.find(fc => fc.norm === c.norm) : null;
        const score = isLockedFn ? fnDef.valeur : Number(this.state.capaciteScores[c.id] || 0);
        const check = isLockedFn
          ? { allowed: false, reason: "Définie par la Fonction du Logidroïde" }
          : checkCapaciteAllowedForCreation(c.name, summary.peuple?.norm || "", summary.isLogidroide);

        const minScore = c.isPassion ? 1 : 0;
        const canInc = !isLockedFn && check.allowed && score < summary.budget.capaciteMax && summary.capaRemaining > 0;
        const canDec = !isLockedFn && score > minScore;

        return {
          ...c,
          attrShort: attrLabels[c.attributLie] || "—",
          isLockedFn,
          score,
          allowed: check.allowed || isLockedFn,
          reason: check.reason,
          canInc,
          canDec
        };
      });

    // Préparation Composants de base (Étape 5 Logidroïde)
    const compCounts = {};
    for (const id of this.state.selectedComposants) {
      compCounts[id] = (compCounts[id] || 0) + 1;
    }
    const composantsBaseList = this._catalog.composantsBase.map(c => ({
      ...c,
      count: compCounts[c.id] || 0,
      canAdd: this.state.selectedComposants.length < 2
    }));

    // Préparation Boutique (Étape 5 — filtrage texte côté DOM)
    const shopItems = (this._catalog.shop[this.state.shopCategory] || [])
      .filter(it => !this.state.shopAffordableOnly || it.prix <= summary.taelsRemaining)
      .map(it => ({
        ...it,
        canBuy: it.prix <= summary.taelsRemaining
      }));

    // Préparation Sortilèges & Invocations (Étape 6)
    const selectedSpellUuids = new Set(this.state.selectedSpells.map(s => s.uuid));
    const spellsList = this._catalog.spells
      .filter(sp => this.state.spellSchoolFilter === "all" || sp.schoolKey === this.state.spellSchoolFilter)
      .map(sp => {
        const isSelected = selectedSpellUuids.has(sp.uuid);
        let allowed = true;
        let reason = "";
        if (!isSelected) {
          if (sp.coutPM > summary.spellMaxSinglePM) {
            allowed = false;
            reason = `Coût (${sp.coutPM} PM) supérieur à Discernement × 2 (${summary.spellMaxSinglePM} PM)`;
          } else if (summary.spellSelectedCount >= summary.spellMaxCount) {
            allowed = false;
            reason = `Nombre maximal de sortilèges atteint (${summary.spellMaxCount})`;
          } else if (summary.spellSelectedPM + sp.coutPM > summary.spellMaxTotalPM) {
            allowed = false;
            reason = `Dépasserait le plafond total de ${summary.spellMaxTotalPM} PM`;
          }
        }
        return { ...sp, isSelected, allowed, reason };
      });

    const selectedInvocUuids = new Set(this.state.selectedInvocations.map(i => i.uuid));
    const invocationsList = this._catalog.invocations.map(inv => {
      const isSelected = selectedInvocUuids.has(inv.uuid);
      let allowed = true;
      let reason = "";
      if (!isSelected) {
        if (inv.isMajeur) {
          allowed = false;
          reason = "Seuls les esprits naturels mineurs sont accessibles à la création";
        } else if (summary.invocSelectedCount >= summary.invocMaxCount) {
          allowed = false;
          reason = `Nombre maximal d'invocations atteint (${summary.invocMaxCount})`;
        }
      }
      return { ...inv, isSelected, allowed, reason };
    });

    // Capacités retenues pour le récapitulatif (Étape 7)
    const recapCapacites = [];
    for (const fc of summary.fnCapacites) {
      recapCapacites.push({ name: fc.name, score: fc.valeur, tag: "Fonction" });
    }
    for (const [capaId, val] of Object.entries(this.state.capaciteScores)) {
      const score = Number(val || 0);
      if (score <= 0) continue;
      const cap = this._catalog.capacites.find(c => c.id === capaId);
      if (!cap) continue;
      if (summary.isLogidroide && summary.fnCapaNorms.has(cap.norm)) continue;
      const displayName = (cap.isPassion && this.state.passionLabel.trim())
        ? `Passion (${this.state.passionLabel.trim()})`
        : cap.name;
      recapCapacites.push({ name: displayName, score, tag: summary.isLogidroide ? "Émergente" : "" });
    }
    recapCapacites.sort((a, b) => a.name.localeCompare(b.name, "fr"));

    // Validation globale
    const currentStepIssues = this._getStepIssues(this.state.step, summary);
    const allCreationIssues = [
      ...this._getStepIssues(1, summary),
      ...this._getStepIssues(2, summary),
      ...this._getStepIssues(3, summary),
      ...this._getStepIssues(4, summary),
      ...this._getStepIssues(5, summary),
      ...(summary.hasMagicStep ? this._getStepIssues(6, summary) : [])
    ];

    return {
      state: this.state,
      summary,
      steps,
      isGM: game.user.isGM,
      peuples: this._catalog.peuples.map(p => ({ ...p, selected: p.id === this.state.peupleId })),
      peupleCultures,
      hasMultipleCultures: peupleCultures.length > 1,
      attributsList: ATTRIBUT_DEFS.map(d => summary.attributs[d.key]),
      armaturesList,
      fonctionsList,
      availableTraits,
      capacitesList,
      composantsBaseList,
      shopCategories: SHOP_PACKS.map(sp => ({ ...sp, active: sp.key === this.state.shopCategory })),
      shopItems,
      spellSchools: [
        { key: "all", label: "Toutes", active: this.state.spellSchoolFilter === "all" },
        ...CREATION_SPELL_PACKS.map(sp => ({ key: sp.key, label: sp.label, active: this.state.spellSchoolFilter === sp.key }))
      ],
      spellsList,
      invocationsList,
      recapCapacites,
      currentStepIssues,
      allCreationIssues,
      canFinalize: allCreationIssues.length === 0 && !this._creating,
      stepIs1: this.state.step === 1,
      stepIs2: this.state.step === 2,
      stepIs3: this.state.step === 3,
      stepIs4: this.state.step === 4,
      stepIs5: this.state.step === 5,
      stepIs6: this.state.step === 6,
      stepIs7: this.state.step === 7
    };
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    // Navigation par barre d'étapes & boutons Précédent / Suivant
    html.find(".cc-step-pill:not(.is-disabled)").click(ev => {
      const target = Number(ev.currentTarget.dataset.step);
      if (target >= 1 && target <= 7) {
        this.state.step = target;
        this.render(false);
      }
    });

    html.find(".cc-btn-prev").click(() => {
      const summary = this._computeSummary();
      let prev = this.state.step - 1;
      if (prev === 6 && !summary.hasMagicStep) prev = 5;
      this.state.step = Math.max(1, prev);
      this.render(false);
    });

    html.find(".cc-btn-next").click(() => {
      const summary = this._computeSummary();
      const issues = this._getStepIssues(this.state.step, summary);
      if (issues.length > 0 && !game.user.isGM) {
        ui.notifications.warn(issues[0]);
        return;
      }
      let next = this.state.step + 1;
      if (next === 6 && !summary.hasMagicStep) next = 7;
      this.state.step = Math.min(7, next);
      this.render(false);
    });

    // Étape 1 : Identité, Portrait, Peuple, Culture
    html.find(".cc-input-name").on("input", ev => {
      this.state.name = ev.currentTarget.value;
      html.find(".cc-sidebar-name").text(this.state.name || "Nouveau Franc-Lancier");
    });

    html.find(".cc-input-concept").on("input", ev => {
      this.state.concept = ev.currentTarget.value;
    });

    html.find(".cc-pick-img").click(ev => {
      ev.preventDefault();
      const FilePickerClass = foundry.applications?.apps?.FilePicker?.implementation || FilePicker;
      const fp = new FilePickerClass({
        type: "image",
        current: this.state.img,
        callback: (path) => {
          this.state.img = path;
          this.render(false);
        }
      });
      fp.render(true);
    });

    html.find(".cc-peuple-card").click(ev => {
      const id = ev.currentTarget.dataset.peupleId;
      if (id && id !== this.state.peupleId) {
        this._selectPeuple(id);
        this.render(false);
      }
    });

    html.find(".cc-culture-card").click(ev => {
      const idx = Number(ev.currentTarget.dataset.cultureIndex);
      if (Number.isInteger(idx) && idx !== this.state.cultureIndex) {
        this.state.cultureIndex = idx;
        const origin = this._getOriginTraits();
        const originNorms = new Set(origin.all.map(t => t.norm));
        this.state.selectedTraits = this.state.selectedTraits.filter(t => !originNorms.has(t.norm));
        this.render(false);
      }
    });

    // Étape 2 : Attributs (Classique) & Armature / Fonction (Logidroïde)
    html.find(".cc-attr-inc").click(ev => {
      const key = ev.currentTarget.dataset.attr;
      const summary = this._computeSummary();
      if (summary.attributs[key]?.canInc) {
        this.state.attributInvested[key] = Number(this.state.attributInvested[key] || 0) + 1;
        this.render(false);
      }
    });

    html.find(".cc-attr-dec").click(ev => {
      const key = ev.currentTarget.dataset.attr;
      const summary = this._computeSummary();
      if (summary.attributs[key]?.canDec) {
        this.state.attributInvested[key] = Math.max(0, Number(this.state.attributInvested[key] || 0) - 1);
        this.render(false);
      }
    });

    html.find(".cc-armature-card").click(ev => {
      this.state.logiArmature = ev.currentTarget.dataset.armature || "";
      this.render(false);
    });

    html.find(".cc-fonction-card").click(ev => {
      const fnKey = ev.currentTarget.dataset.fonction || "";
      this.state.logiFonction = fnKey;
      // Retire toute capacité investie qui ferait désormais partie de la Fonction
      const fnCfg = LOGIDROIDE_FONCTIONS[fnKey];
      if (fnCfg) {
        const fnNorms = new Set(fnCfg.capacites.map(c => normalizePeupleText(c.name)));
        for (const capId of Object.keys(this.state.capaciteScores)) {
          const cap = this._catalog.capacites.find(c => c.id === capId);
          if (cap && fnNorms.has(cap.norm)) delete this.state.capaciteScores[capId];
        }
      }
      this.render(false);
    });

    // Étape 3 : Traits
    html.find(".cc-trait-tab").click(ev => {
      this.state.traitTab = ev.currentTarget.dataset.tab;
      this.render(false);
    });

    const applyTraitSearch = () => {
      const q = normalizePeupleText(this.state.traitFilter);
      html.find(".cc-trait-item").each((_, el) => {
        const hay = normalizePeupleText(el.dataset.search || "");
        el.style.display = (!q || hay.includes(q)) ? "" : "none";
      });
    };
    applyTraitSearch();
    html.find(".cc-trait-search").on("input", ev => {
      this.state.traitFilter = ev.currentTarget.value;
      applyTraitSearch();
    });

    html.find(".cc-trait-add").click(async ev => {
      const traitId = ev.currentTarget.dataset.traitId;
      const tr = this._catalog.traits.find(t => t.id === traitId);
      if (!tr) return;

      const summary = this._computeSummary();
      const effCost = getTraitCreationCost(tr, summary.peuple?.norm || "");
      const check = checkTraitAllowedForCreation(tr.name, summary.peuple?.norm || "", summary.isLogidroide, summary.allTraits);
      if (!check.allowed) return ui.notifications.warn(check.reason);
      if (effCost > summary.traitRemaining) {
        return ui.notifications.warn(`Points de Traits insuffisants (${effCost} requis, ${summary.traitRemaining} restant(s)).`);
      }

      let customName = tr.name;
      let configData = {};

      if (tr.configType === "handicap") {
        const choice = await promptHandicapAttribut();
        if (!choice) return;
        customName = `Handicap (${choice.label})`;
        configData = { handicapAttr: choice.key };
      } else if (tr.configType === "bogue") {
        const choice = await promptBogueCapacites();
        if (!choice) return;
        customName = `Bogué (${choice.fortune} ▲ / ${choice.adversite} ▼)`;
        configData = { bogueFortune: choice.fortune, bogueAdversite: choice.adversite };
      } else if (TRAIT_PRECISION_CONFIGS[tr.configType]) {
        const val = await promptTraitPrecision(TRAIT_PRECISION_CONFIGS[tr.configType]);
        if (val === null) return;
        if (val) customName = `${tr.name.replace(/\s*\([^)]*\)\s*$/, "")} (${val})`;
      }

      this.state.selectedTraits.push({
        id: tr.id,
        uuid: tr.uuid,
        name: tr.name,
        customName,
        norm: tr.norm,
        img: tr.img,
        cout: effCost,
        bonusCapaPoints: tr.bonusCapaPoints,
        configType: tr.configType,
        configData,
        doc: tr.doc
      });
      this.render(false);
    });

    html.find(".cc-trait-remove").click(ev => {
      const idx = Number(ev.currentTarget.dataset.index);
      if (Number.isInteger(idx) && idx >= 0 && idx < this.state.selectedTraits.length) {
        this.state.selectedTraits.splice(idx, 1);
        // Revérifie les Traits dépendants (ex: Électronique nécessitant 2 Implants bioniques)
        const peuple = this._getSelectedPeuple();
        const origin = this._getOriginTraits(peuple);
        const revalidated = [];
        for (const tr of this.state.selectedTraits) {
          const check = checkTraitAllowedForCreation(tr.name, peuple?.norm || "", Boolean(peuple?.isLogidroide), [...origin.all, ...revalidated]);
          if (check.allowed) revalidated.push(tr);
        }
        this.state.selectedTraits = revalidated;
        this.render(false);
      }
    });

    // Étape 4 : Capacités
    const applyCapaSearch = () => {
      const q = normalizePeupleText(this.state.capaFilter);
      html.find(".cc-capa-row").each((_, el) => {
        const hay = normalizePeupleText(el.dataset.search || "");
        el.style.display = (!q || hay.includes(q)) ? "" : "none";
      });
    };
    applyCapaSearch();
    html.find(".cc-capa-search").on("input", ev => {
      this.state.capaFilter = ev.currentTarget.value;
      applyCapaSearch();
    });

    html.find(".cc-passion-input").on("input", ev => {
      this.state.passionLabel = ev.currentTarget.value;
    });

    html.find(".cc-capa-inc").click(ev => {
      const id = ev.currentTarget.dataset.capaId;
      const summary = this._computeSummary();
      const cur = Number(this.state.capaciteScores[id] || 0);
      if (cur < summary.budget.capaciteMax && summary.capaRemaining > 0) {
        this.state.capaciteScores[id] = cur + 1;
        this.render(false);
      }
    });

    html.find(".cc-capa-dec").click(ev => {
      const id = ev.currentTarget.dataset.capaId;
      const cap = this._catalog.capacites.find(c => c.id === id);
      const minScore = cap?.isPassion ? 1 : 0;
      const cur = Number(this.state.capaciteScores[id] || 0);
      if (cur > minScore) {
        if (cur === 1) delete this.state.capaciteScores[id];
        else this.state.capaciteScores[id] = cur - 1;
        this.render(false);
      }
    });

    // Étape 5 : Composants (Logidroïde), Dotations & Boutique
    html.find(".cc-comp-add").click(ev => {
      const id = ev.currentTarget.dataset.compId;
      if (this.state.selectedComposants.length < 2) {
        this.state.selectedComposants.push(id);
        this.render(false);
      }
    });

    html.find(".cc-comp-remove").click(ev => {
      const idx = Number(ev.currentTarget.dataset.slotIndex);
      if (Number.isInteger(idx) && idx >= 0 && idx < this.state.selectedComposants.length) {
        this.state.selectedComposants.splice(idx, 1);
        this.render(false);
      }
    });

    html.find(".cc-grant-select").change(ev => {
      const grantId = ev.currentTarget.dataset.grantId;
      this.state.startingGearChoices[grantId] = ev.currentTarget.value;
      this.render(false);
    });

    html.find(".cc-shop-tab").click(ev => {
      this.state.shopCategory = ev.currentTarget.dataset.category;
      this.render(false);
    });

    const applyShopSearch = () => {
      const q = normalizePeupleText(this.state.shopFilter);
      html.find(".cc-shop-row").each((_, el) => {
        const hay = normalizePeupleText(el.dataset.search || "");
        el.style.display = (!q || hay.includes(q)) ? "" : "none";
      });
    };
    applyShopSearch();
    html.find(".cc-shop-search").on("input", ev => {
      this.state.shopFilter = ev.currentTarget.value;
      applyShopSearch();
    });

    html.find(".cc-shop-affordable").change(ev => {
      this.state.shopAffordableOnly = Boolean(ev.currentTarget.checked);
      this.render(false);
    });

    html.find(".cc-shop-buy").click(ev => {
      const uuid = ev.currentTarget.dataset.uuid;
      const cat = this.state.shopCategory;
      const item = (this._catalog.shop[cat] || []).find(i => i.uuid === uuid);
      if (!item) return;

      const summary = this._computeSummary();
      if (item.prix > summary.taelsRemaining) {
        return ui.notifications.warn("Taels insuffisants pour acheter cet objet.");
      }

      const existing = this.state.cart.find(c => c.uuid === uuid);
      if (existing) {
        existing.qty += 1;
      } else {
        this.state.cart.push({
          uuid: item.uuid,
          packId: item.packId,
          id: item.id,
          name: item.name,
          type: item.type,
          prix: item.prix,
          encombrement: item.encombrement,
          img: item.img,
          qty: 1,
          doc: item.doc
        });
      }
      this.render(false);
    });

    html.find(".cc-cart-inc").click(ev => {
      const idx = Number(ev.currentTarget.dataset.index);
      const entry = this.state.cart[idx];
      if (!entry) return;
      const summary = this._computeSummary();
      if (entry.prix > summary.taelsRemaining) {
        return ui.notifications.warn("Taels insuffisants.");
      }
      entry.qty += 1;
      this.render(false);
    });

    html.find(".cc-cart-dec").click(ev => {
      const idx = Number(ev.currentTarget.dataset.index);
      const entry = this.state.cart[idx];
      if (!entry) return;
      if (entry.qty <= 1) this.state.cart.splice(idx, 1);
      else entry.qty -= 1;
      this.render(false);
    });

    html.find(".cc-cart-remove").click(ev => {
      const idx = Number(ev.currentTarget.dataset.index);
      if (Number.isInteger(idx)) {
        this.state.cart.splice(idx, 1);
        this.render(false);
      }
    });

    // Étape 6 : Sortilèges & Invocations
    html.find(".cc-spell-school").click(ev => {
      this.state.spellSchoolFilter = ev.currentTarget.dataset.school;
      this.render(false);
    });

    html.find(".cc-spell-toggle").click(ev => {
      const uuid = ev.currentTarget.dataset.uuid;
      const existingIdx = this.state.selectedSpells.findIndex(s => s.uuid === uuid);
      if (existingIdx >= 0) {
        this.state.selectedSpells.splice(existingIdx, 1);
        this.render(false);
        return;
      }
      const sp = this._catalog.spells.find(s => s.uuid === uuid);
      if (!sp) return;
      const summary = this._computeSummary();
      if (sp.coutPM > summary.spellMaxSinglePM) {
        return ui.notifications.warn(`Coût trop élevé (max ${summary.spellMaxSinglePM} PM).`);
      }
      if (summary.spellSelectedCount >= summary.spellMaxCount) {
        return ui.notifications.warn(`Maximum de ${summary.spellMaxCount} sortilège(s) atteint.`);
      }
      if (summary.spellSelectedPM + sp.coutPM > summary.spellMaxTotalPM) {
        return ui.notifications.warn(`Plafond de ${summary.spellMaxTotalPM} PM dépassé.`);
      }
      this.state.selectedSpells.push(sp);
      this.render(false);
    });

    html.find(".cc-invoc-toggle").click(ev => {
      const uuid = ev.currentTarget.dataset.uuid;
      const existingIdx = this.state.selectedInvocations.findIndex(i => i.uuid === uuid);
      if (existingIdx >= 0) {
        this.state.selectedInvocations.splice(existingIdx, 1);
        this.render(false);
        return;
      }
      const inv = this._catalog.invocations.find(i => i.uuid === uuid);
      if (!inv) return;
      const summary = this._computeSummary();
      if (inv.isMajeur) return ui.notifications.warn("Seuls les esprits mineurs sont accessibles à la création.");
      if (summary.invocSelectedCount >= summary.invocMaxCount) {
        return ui.notifications.warn(`Maximum de ${summary.invocMaxCount} invocation(s) atteint.`);
      }
      this.state.selectedInvocations.push(inv);
      this.render(false);
    });

    // Étape 7 : Création finale
    html.find(".cc-btn-finalize").click(async ev => {
      ev.preventDefault();
      await this._finalizeCreation();
    });
  }

  /**
   * Crée l'Acteur personnage et tous ses Items en une seule opération propre.
   */
  async _finalizeCreation() {
    if (this._creating) return;
    const summary = this._computeSummary();
    const issues = [
      ...this._getStepIssues(1, summary),
      ...this._getStepIssues(2, summary),
      ...this._getStepIssues(3, summary),
      ...this._getStepIssues(4, summary),
      ...this._getStepIssues(5, summary),
      ...(summary.hasMagicStep ? this._getStepIssues(6, summary) : [])
    ];

    if (issues.length > 0) {
      if (!game.user.isGM) {
        ui.notifications.warn(`Création incomplète : ${issues[0]}`);
        return;
      }
      const confirmed = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Création incomplète (Mode MJ)" },
        rejectClose: false,
        content: `<div class="lnl-dialog-box"><p style="margin: 0 0 6px;">Certains points ne sont pas encore complétés :</p><ul style="margin: 0 0 8px 18px;">${issues.map(i => `<li>${foundry.utils.escapeHTML(i)}</li>`).join("")}</ul><p style="margin: 0;">Créer le personnage quand même ?</p></div>`,
        yes: { icon: "fas fa-check", label: "Créer quand même" },
        no: { icon: "fas fa-times", label: "Revenir", default: true }
      });
      if (!confirmed) return;
    }

    this._creating = true;
    try {
      const isLogi = summary.isLogidroide;
      const cultureName = (summary.culture?.nom && summary.culture.nom !== "Origine") ? summary.culture.nom : "";

      // Pré-cochage des unités de Mémoire Logidroïde pour chaque Capacité émergente
      const memoireArr = Array.from({ length: 18 }, (_, i) => isLogi && i < summary.memoireUsed);

      const actorData = {
        name: this.state.name.trim() || "Nouveau Franc-Lancier",
        type: "personnage",
        img: this.state.img || "icons/svg/mystery-man.svg",
        system: {
          taels: Math.max(0, summary.taelsRemaining),
          astres: Number(summary.startingAstres || 0),
          culture: cultureName,
          logidroide: {
            armature: isLogi ? this.state.logiArmature : "",
            fonction: isLogi ? this.state.logiFonction : "",
            memoire: memoireArr
          },
          attributs: {
            caractere: { value: isLogi ? 0 : Number(this.state.attributInvested.caractere || 0) },
            discernement: { value: isLogi ? 0 : Number(this.state.attributInvested.discernement || 0) },
            maitrise: { value: isLogi ? 0 : Number(this.state.attributInvested.maitrise || 0) },
            prestance: { value: isLogi ? 0 : Number(this.state.attributInvested.prestance || 0) },
            robustesse: { value: isLogi ? 0 : Number(this.state.attributInvested.robustesse || 0) },
            vigueur: { value: isLogi ? 0 : Number(this.state.attributInvested.vigueur || 0) },
            fortune: { value: 0, max: 0 }
          },
          biographie: {
            concept: this.state.concept.trim(),
            notes: ""
          }
        }
      };

      const actor = await Actor.create(actorData);
      if (!actor) {
        this._creating = false;
        return ui.notifications.error("Impossible de créer le personnage (vérifiez vos permissions Foundry).");
      }

      const itemsToCreate = [];
      const cloneClean = (doc) => {
        const obj = doc.toObject();
        delete obj._id;
        return obj;
      };

      // 1. Peuple
      if (summary.peuple?.doc) {
        itemsToCreate.push(cloneClean(summary.peuple.doc));
      }

      // 2. Traits d'origine (culturels & linguistiques)
      for (const ot of summary.originTraits.all) {
        let tObj = ot.doc ? cloneClean(ot.doc) : {
          name: ot.name,
          type: "trait",
          img: ot.img || "icons/svg/aura.svg",
          system: { description: ot.description || "", cout: 0, soignable: false, soigne: false }
        };
        foundry.utils.setProperty(tObj, `flags.lore-and-legacy.${ot.flagType}`, true);
        itemsToCreate.push(tObj);
      }

      // 3. Traits achetés
      for (const tr of this.state.selectedTraits) {
        const tObj = tr.doc ? cloneClean(tr.doc) : {
          name: tr.customName,
          type: "trait",
          img: tr.img || "icons/svg/aura.svg",
          system: { cout: tr.cout || 0 }
        };
        tObj.name = tr.customName || tr.name;
        foundry.utils.setProperty(tObj, "system.cout", getTraitCreationCost(tr, summary.peuple?.norm || ""));
        if (tr.configData?.handicapAttr) {
          foundry.utils.setProperty(tObj, "flags.lore-and-legacy.handicapAttribut", tr.configData.handicapAttr);
        }
        if (tr.configData?.bogueFortune && tr.configData?.bogueAdversite) {
          foundry.utils.setProperty(tObj, "flags.lore-and-legacy.bogueFortune", tr.configData.bogueFortune);
          foundry.utils.setProperty(tObj, "flags.lore-and-legacy.bogueAdversite", tr.configData.bogueAdversite);
        }
        itemsToCreate.push(tObj);
      }

      // 4. Capacités de Fonction (Logidroïde)
      for (const fc of summary.fnCapacites) {
        const catCap = this._catalog.capacites.find(c => c.norm === fc.norm);
        const cObj = catCap?.doc ? cloneClean(catCap.doc) : {
          name: fc.name,
          type: "capacite",
          img: "icons/svg/aura.svg",
          system: { description: "", fortune: false, adversite: false }
        };
        foundry.utils.setProperty(cObj, "system.valeur", fc.valeur);
        foundry.utils.setProperty(cObj, "system.attributLie", fc.attributLie);
        foundry.utils.setProperty(cObj, "system.passif", fc.passif);
        foundry.utils.setProperty(cObj, "flags.lore-and-legacy.isLogidroideFunctionCapa", true);
        itemsToCreate.push(cObj);
      }

      // 5. Capacités investies
      for (const [capaId, val] of Object.entries(this.state.capaciteScores)) {
        const score = Number(val || 0);
        if (score <= 0) continue;
        const cap = this._catalog.capacites.find(c => c.id === capaId);
        if (!cap) continue;
        if (isLogi && summary.fnCapaNorms.has(cap.norm)) continue;

        const cObj = cloneClean(cap.doc);
        if (cap.isPassion && this.state.passionLabel.trim()) {
          cObj.name = `Passion (${this.state.passionLabel.trim()})`;
        }
        foundry.utils.setProperty(cObj, "system.valeur", score);
        itemsToCreate.push(cObj);
      }

      // 6. Armes naturelles automatiques (équipées seulement si aucune arme de dotation n'est fournie)
      const allTraitNorms = summary.allTraits.map(t => t.norm);
      const hasWeaponGrant = !isLogi && summary.startingGrants.some(g => g.pack === "lore-and-legacy.armes");
      const hasPoingsAcier = allTraitNorms.some(n => n.includes("poings d'acier"));
      if (hasPoingsAcier) {
        itemsToCreate.push({
          name: "Poings d'acier",
          type: "arme",
          img: "icons/skills/melee/unarmed-punch-fist.webp",
          system: { degats: "1d8 + @attributs.vigueur.total", typeArme: "melee", mains: "1M", equipe: !hasWeaponGrant, encombrement: 0 }
        });
      } else {
        itemsToCreate.push({
          name: "Mains nues",
          type: "arme",
          img: "icons/skills/melee/unarmed-punch-fist.webp",
          system: { degats: "(1d8 + @attributs.vigueur.total) / 2", typeArme: "melee", mains: "1M", equipe: !hasWeaponGrant, encombrement: 0 }
        });
      }

      if (summary.peuple && (summary.peuple.norm.includes("orc") || summary.peuple.norm.includes("orque"))) {
        itemsToCreate.push({
          name: "Morsure (Orc)",
          type: "arme",
          img: "icons/creatures/abilities/mouth-teeth-human.webp",
          flags: { "lore-and-legacy": { isRacialWeapon: true } },
          system: { degats: "1d8 + @attributs.vigueur.total - 1", typeArme: "melee", mains: "1M", equipe: false, encombrement: 0 }
        });
      }

      if (allTraitNorms.some(n => n.includes("langue prehensile"))) {
        itemsToCreate.push({
          name: "Langue préhensile",
          type: "arme",
          img: "icons/svg/combat.svg",
          flags: { "lore-and-legacy": { isRacialWeapon: true } },
          system: { degats: "1d8", typeArme: "melee", mains: "1M", equipe: false, encombrement: 0 }
        });
      }

      // 7. Composants (Logidroïde)
      for (const comp of summary.selectedCompObjs) {
        const cObj = cloneClean(comp.doc);
        foundry.utils.setProperty(cObj, "system.equipe", true);
        itemsToCreate.push(cObj);
      }

      // 8. Dotations gratuites (Peuples classiques — respecte l'exclusivité 1 arme / 1 armure principale / 1 bouclier)
      if (!isLogi) {
        const rationsObj = this._findStartingGearItem("lore-and-legacy.consommables", "Rations");
        if (rationsObj) {
          delete rationsObj._id;
          foundry.utils.setProperty(rationsObj, "system.charges", 5);
          itemsToCreate.push(rationsObj);
        }
        const sacObj = this._findStartingGearItem("lore-and-legacy.materiel", "Sac de voyage");
        if (sacObj) {
          delete sacObj._id;
          itemsToCreate.push(sacObj);
        }
        if (!summary.hasArmorGrantOrTrait) {
          const vetObj = this._findStartingGearItem("lore-and-legacy.armures", "Vêtements de voyage");
          if (vetObj) {
            delete vetObj._id;
            foundry.utils.setProperty(vetObj, "system.equipe", true);
            itemsToCreate.push(vetObj);
          }
        }
        let equippedWeaponCount = 0;
        let hasEquippedMainArmor = false;
        let hasEquippedShield = false;
        for (const g of summary.startingGrants) {
          const gObj = this._findStartingGearItem(g.pack, g.selected);
          if (gObj) {
            delete gObj._id;
            let shouldEquip = false;
            if (gObj.type === "arme") {
              if (equippedWeaponCount === 0) {
                shouldEquip = true;
                equippedWeaponCount++;
              }
            } else if (gObj.type === "armure") {
              const cat = gObj.system?.type;
              if (cat === "bouclier" && !hasEquippedShield) {
                shouldEquip = true;
                hasEquippedShield = true;
              } else if (["legere", "lourde"].includes(cat) && !hasEquippedMainArmor) {
                shouldEquip = true;
                hasEquippedMainArmor = true;
              } else if (cat === "accessoire") {
                shouldEquip = true;
              }
            }
            foundry.utils.setProperty(gObj, "system.equipe", shouldEquip);
            itemsToCreate.push(gObj);
          }
        }
      }

      // 9. Achats de la mini-boutique
      for (const entry of this.state.cart) {
        if (!entry.doc) continue;
        if (entry.type === "consommable" || entry.type === "materiel") {
          const obj = cloneClean(entry.doc);
          if (entry.type === "consommable") {
            const baseCharges = Number(obj.system?.charges || 1);
            foundry.utils.setProperty(obj, "system.charges", baseCharges * entry.qty);
          } else if (!obj.system?.illimite) {
            const baseUsages = Number(obj.system?.usagesMax || 1);
            foundry.utils.setProperty(obj, "system.usagesMax", baseUsages * entry.qty);
          } else {
            const baseQty = Number(obj.system?.quantite || 1);
            foundry.utils.setProperty(obj, "system.quantite", baseQty * entry.qty);
          }
          itemsToCreate.push(obj);
        } else {
          for (let q = 0; q < entry.qty; q++) {
            const obj = cloneClean(entry.doc);
            foundry.utils.setProperty(obj, "system.equipe", false);
            itemsToCreate.push(obj);
          }
        }
      }

      // 10. Sortilèges & Invocations (uniquement si le personnage a bien Sorcellerie / Spiritisme > 0)
      if (summary.spellMaxCount > 0) {
        for (const sp of this.state.selectedSpells) {
          if (sp.doc) itemsToCreate.push(cloneClean(sp.doc));
        }
      }
      if (summary.invocMaxCount > 0) {
        for (const inv of this.state.selectedInvocations) {
          if (inv.doc) itemsToCreate.push(cloneClean(inv.doc));
        }
      }

      if (itemsToCreate.length > 0) {
        await actor.createEmbeddedDocuments("Item", itemsToCreate);
      }

      // Initialisation des jauges actuelles à leur maximum dérivé (PV, PM, RDC, Fortune)
      await actor.update({
        "system.secondaires.pv.value": actor.system.secondaires?.pv?.max || 1,
        "system.secondaires.pm.value": actor.system.secondaires?.pm?.max || 0,
        "system.secondaires.rdc.value": actor.system.secondaires?.rdc?.max || 1,
        "system.attributs.fortune.value": actor.system.attributs?.fortune?.total || 0
      });

      ui.notifications.info(`Le Franc-Lancier "${actor.name}" a été créé avec succès !`);
      await this.close();
      actor.sheet.render(true);
    } catch (err) {
      console.error("Lore & Legacy | Erreur lors de la création du personnage :", err);
      ui.notifications.error(`Erreur lors de la création : ${err.message}`);
    } finally {
      this._creating = false;
    }
  }
}
