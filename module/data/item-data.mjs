const { HTMLField, NumberField, StringField, ArrayField, BooleanField } = foundry.data.fields;

/**
 * Modèle de données pour les Capacités
 */
export class CapaciteData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      valeur: new NumberField({ initial: 0, min: 0, max: 15, integer: true }),
      attributLie: new StringField({ initial: "caractere" }),
      fortune: new BooleanField({ initial: false }),
      adversite: new BooleanField({ initial: false }),
      passif: new BooleanField({ initial: false }),
      description: new HTMLField({ initial: "" })
    };
  }
}

/**
 * Modèle de données pour les Sortilèges
 */
export class SortilegeData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      typeMagie: new StringField({ initial: "illusoire" }),
      coutPM: new NumberField({ initial: 0, min: 0, integer: true }),
      cible: new StringField({ initial: "unique" }),
      duree: new StringField({ initial: "" }),
      description: new HTMLField({ initial: "" }),
      difficulte: new StringField({ initial: "" }),
      participantsRecommandes: new NumberField({ initial: 1, min: 1, integer: true }),
      coutParParticipant: new NumberField({ initial: 0, min: 0, integer: true }),
      coutTotal: new NumberField({ initial: 0, min: 0, integer: true }),
      // --- NOUVEAUX CHAMPS POUR LES DÉGÂTS ---
      sortAttaque: new BooleanField({ initial: false }), // La case à cocher
      degatsBase: new StringField({ initial: "1d8" }),  // Le dé de dégâts
      degatsBonus: new NumberField({ initial: 0, integer: true }) // Le bonus fixe
    };
  }
}

/**
 * Modèle de données pour les Invocations
 */
export class InvocationData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      coutPM: new NumberField({ initial: 0, min: 0, integer: true }),
      duree: new StringField({ initial: "CARACTERE" }),
      description: new HTMLField({ initial: "" }),
      difficulte: new StringField({ initial: "" })
    };
  }
}


/**
 * Modèle de données pour les Atouts
 */
export class AtoutData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      cout: new NumberField({ initial: 5, min: 0, integer: true }), // Coût en Astres
      attribut: new StringField({ initial: "caractere" }), // Attribut associé (caractere, discernement, maitrise, prestance, robustesse, vigueur, fortune)
      description: new HTMLField({ initial: "" }) // Effet de l'Atout
    };
  }
}

/**
 * Modèle de données pour les Traits
 */
export class TraitData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      description: new HTMLField({ initial: "" }),
      cout: new NumberField({ initial: 0, integer: true }), // Coût en Points de Création
      soigne: new BooleanField({ initial: false }), // NOUVEAU : Coche pour annuler les effets négatifs
      soignable: new BooleanField({ initial: false }) // NOUVEAU : Définit si le trait PEUT être soigné
    };
  }
}

/**
 * Modèle de données pour les Traits Spéciaux
 */
export class TraitSpecialData extends foundry.abstract.TypeDataModel {
  static defineSchema() {

    return {
      description: new HTMLField({ initial: "" })
    };
  }
}

/**
 * Modèle de données pour les Pouvoirs
 */
export class PouvoirData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const { HTMLField } = foundry.data.fields;
    return {
      description: new HTMLField({ initial: "" })
    };
  }
}


/**
 * Modèle de données pour les Peuples / Espèces
 */
export class PeupleData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const { HTMLField, NumberField, StringField, ArrayField, BooleanField, SchemaField } = foundry.data.fields;

    return {
      description: new HTMLField({ initial: "" }),

      // Rétrocompatibilité : liste plate d'UUIDs de Traits (si aucune culture n'est définie)
      traits: new ArrayField(new StringField()),

      // Notes textuelles optionnelles
      traitsRaciaux: new StringField({ initial: "" }),

      // Cultures liées à ce Peuple (Compagnon du Franc-Lancier)
      cultures: new ArrayField(new SchemaField({
        id: new StringField({ initial: "" }),
        nom: new StringField({ initial: "" }),
        parDefaut: new BooleanField({ initial: false }),
        description: new StringField({ initial: "" }),
        traitsCulturels: new ArrayField(new StringField()),
        traitsLinguistiques: new ArrayField(new StringField())
      })),

      // Clé de visibilité MJ pour les peuples optionnels ("keranes", "ekkaims", "astarites", "logidroides" ou "")
      cleOptionnelle: new StringField({ initial: "" }),

      // Active l'onglet Armature et les règles mécaniques spécifiques aux Logidroïdes
      estLogidroide: new BooleanField({ initial: false }),

      // Les bonus de base
      bonusCaractere: new NumberField({ initial: 0, min: 0, integer: true }),
      bonusDiscernement: new NumberField({ initial: 0, min: 0, integer: true }),
      bonusMaitrise: new NumberField({ initial: 0, min: 0, integer: true }),
      bonusPrestance: new NumberField({ initial: 0, min: 0, integer: true }),
      bonusRobustesse: new NumberField({ initial: 0, min: 0, integer: true }),
      bonusVigueur: new NumberField({ initial: 0, min: 0, integer: true }),
      bonusFortune: new NumberField({ initial: 0, min: 0, integer: true })
    };
  }
}

/**
 * 1. CLASSE MÈRE : L'Équipement de base
 * Tous les objets physiques hériteront de ces champs.
 */
export class EquipementBaseData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      description: new HTMLField({ initial: "" }),
      encombrement: new NumberField({ initial: 0, min: 0, integer: true }), // Le "Bagage"
      quantite: new NumberField({ initial: 1, min: 0, integer: true }), // Nombre d'objets identiques
      prix: new NumberField({ initial: 0, min: 0, integer: true }), // En Taels
      durabilite: new NumberField({ initial: 10, min: 0, integer: true }), // Durabilité de l'objet
      equipe: new BooleanField({ initial: false }), // Case à cocher "Équipé"
      endommage: new BooleanField({ initial: false }) // Objet endommagé ou détérioré
    };
  }
}

/**
 * 2. L'ARME (Hérite de EquipementBaseData)
 */
export class ArmeData extends EquipementBaseData {
  static defineSchema() {
    // On récupère les champs de la classe mère (encombrement, quantite, etc.)
    const baseSchema = super.defineSchema();

    // Et on y ajoute les spécificités des armes de Lore & Legacy
    return {
      ...baseSchema,
      typeArme: new StringField({ initial: "melee" }), // 'melee' ou 'distance'
      degats: new StringField({ initial: "1D8" }), // Le champ qui combine les deux précédents, ex: "1D8+2"
      mains: new StringField({ initial: "1M" }), // 1M (une main) ou 2M (deux mains)
      // NOUVEAUX CHAMPS POUR LES ARMES À DISTANCE
      typeMunition: new StringField({ initial: "aucune" }),
      munitionsMax: new NumberField({ initial: 0, min: 0, integer: true }),
      munitionsActuelles: new NumberField({ initial: 0, min: 0, integer: true }),
      rafale: new BooleanField({ initial: false }),
      // Remplacement des deux champs numériques par un seul champ texte
      portee: new foundry.data.fields.StringField({ initial: "20 / 40" }),
      // Enchantement d'arme (non-arcanotech : Règles p. 142 & Compagnon p. 120)
      enchantement: new StringField({ initial: "" })
    };
  }
}

/**
 * 3. L'ARMURE (Hérite de EquipementBaseData)
 */
export class ArmureData extends EquipementBaseData {
  static defineSchema() {
    const baseSchema = super.defineSchema();
    return {
      ...baseSchema,
      bonusResPhys: new NumberField({ initial: 0, integer: true }),
      type: new StringField({ initial: "legere" }), // 'legere', 'lourde', 'bouclier' ou 'accessoire'
      effet: new foundry.data.fields.StringField({ initial: "" }),
      modRapidite: new foundry.data.fields.NumberField({ initial: 0, integer: true }),
      // Enchantement d'armure (Règles p. 146 & Compagnon p. 120)
      enchantement: new StringField({ initial: "" })
    };
  }
}

/**
 * 4. LE CONSOMMABLE (Hérite de EquipementBaseData)
 */
export class ConsommableData extends EquipementBaseData {
  static defineSchema() {
    const baseSchema = super.defineSchema();
    return {
      ...baseSchema,
      typeConsommable: new StringField({ initial: "potion" }),
      nocivite: new NumberField({ initial: 0, min: 0, integer: true }),
      pouvoirAddictogene: new NumberField({ initial: 0, min: 0, integer: true }),
      effet: new StringField({ initial: "" }), // Ex: "+ (1D8+2) PV"
      charges: new NumberField({ initial: 1, min: 0, integer: true }), // Nombre d'utilisations (ex: rations, potions)
      qualite: new StringField({ initial: "ordinaire" }), // "ordinaire" ou "raffine"
      conservation: new NumberField({ initial: 5, min: 0, integer: true }), // Durée en jours avant péremption
      illimite: new BooleanField({ initial: false }) // NOUVEAU : Illimité
    };
  }
}

/**
 * 5. L'ARCANOTECH (Hérite de EquipementBaseData)
 */
export class ArcanotechData extends EquipementBaseData {
  static defineSchema() {
    const baseSchema = super.defineSchema();
    return {
      ...baseSchema,
      mystere: new NumberField({ initial: 10, min: 0, integer: true }),
      identifie: new BooleanField({ initial: false }), // Doit être identifié avant usage
      sousType: new StringField({ initial: "armeMelee" }), // 'armeMelee', 'armeTir', 'armeJet', ou 'artefact'
      degats: new StringField({ initial: "1D8" }), // Le champ qui combine les deux précédents, ex: "1D8+2"
      mains: new StringField({ initial: "1M" }),
      portee: new foundry.data.fields.StringField({ initial: "20 / 40" }),
      // Si c'est un artefact, on stocke la durabilité
      durabilite: new NumberField({ initial: 10, min: 0, integer: true }),
      // POUR LES JETS DE DÉGÂTS ---
      fortune: new BooleanField({ initial: false }),
      adversite: new BooleanField({ initial: false }),
      effet: new StringField({ initial: "" })
    };
  }
}

/**
 * 6. LE MATÉRIEL (Hérite de EquipementBaseData)
 * Ex: Ceinture d'outils, Kit de cambriole...
 */
export class MaterielData extends EquipementBaseData {
  static defineSchema() {
    const baseSchema = super.defineSchema();
    return {
      ...baseSchema,
      usagesMax: new NumberField({ initial: 3, min: 0, integer: true }),
      illimite: new BooleanField({ initial: false }) // NOUVEAU : Illimité
    };
  }
}

/**
 * 7. LE COMPOSANT (Hérite de EquipementBaseData)
 * Utilisé pour les Logidroïdes, Véhicules ou Implants.
 */
export class ComposantData extends EquipementBaseData {
  static defineSchema() {
    const baseSchema = super.defineSchema();
    return {
      ...baseSchema,
      ddInstallation: new NumberField({ initial: 12, min: 0, integer: true }),
      durabilite: new NumberField({ initial: 10, min: 0, integer: true }),
      effet: new StringField({ initial: "" }) // Pour noter textuellement le bonus, ex: "RAPIDITÉ + 2"
    };
  }
}
