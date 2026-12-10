/**
 * Configuration centralisée des 12 Enchantements d'Armes non-arcanotech
 * (Règles & Univers p. 142 + Compagnon du Franc-Lancier p. 120).
 */

export const ENCHANTEMENTS_ARMES = {
  energetique: {
    key: "energetique",
    label: "Énergétique",
    rarete: 2,
    icon: "✨",
    source: "Règles & Univers p. 142",
    short: "Réussite Standard+ : Dé de Fortune (+1D8) sur les dégâts.",
    description: "Canalise les énergies du champ éthérique. Sur une Réussite Standard ou supérieure, bénéficie d'un dé de fortune sur le Jet de Dégâts."
  },
  cristallin: {
    key: "cristallin",
    label: "Cristallin",
    rarete: 2,
    icon: "💎",
    source: "Compagnon p. 120",
    short: "Affecte les entités Immatérielles ; DD = Résistance Magique.",
    description: "Alimentée par un cristal d'ambréther : affecte les entités Immatérielles (comme une arme arcanotech) et utilise la Résistance Magique de la cible comme Degré de Difficulté."
  },
  cryonique: {
    key: "cryonique",
    label: "Cryonique",
    rarete: 3,
    icon: "❄️",
    source: "Règles & Univers p. 142",
    short: "Réussite Standard+ : cible Immobilisée.",
    description: "Refroidit drastiquement la température de la cible. Sur une Réussite Standard ou supérieure, la cible est IMMOBILISÉE.",
    targetEffect: { kind: "etat", etatKey: "immobilise", statusId: "stun", label: "Immobilisée" }
  },
  electromagnetique: {
    key: "electromagnetique",
    label: "Électromagnétique",
    rarete: 3,
    icon: "⚡",
    source: "Règles & Univers p. 142",
    short: "Dégâts doublés (×2) contre les cibles Électroniques.",
    description: "Génère des ondes perturbant les appareils électriques. Les ennemis possédant le Trait ÉLECTRONIQUE (dont Logidroïdes) reçoivent le double de dégâts."
  },
  gravitique: {
    key: "gravitique",
    label: "Gravitique",
    rarete: 3,
    icon: "🌀",
    source: "Règles & Univers p. 142",
    short: "Réussite Standard+ : Résistance Physique ÷ 2 (3 tours).",
    description: "Manipule la gravité au point d'impact. Sur une Réussite Standard ou supérieure, la Résistance Physique de la cible est réduite de moitié pendant 3 tours (non cumulatif).",
    targetEffect: { kind: "debuff", debuffKey: "gravitique", label: "Rés. Physique ÷ 2 (3 tours)", rounds: 3, icon: "icons/svg/downgrade.svg" }
  },
  kinetique: {
    key: "kinetique",
    label: "Kinétique",
    rarete: 3,
    icon: "💥",
    source: "Règles & Univers p. 142",
    short: "Réussite Standard+ : cible Renversée.",
    description: "Restitue l'énergie des mouvements sous forme d'onde de choc. Sur une Réussite Standard ou supérieure, la cible est RENVERSÉE.",
    targetEffect: { kind: "etat", etatKey: "renverse", statusId: "prone", label: "Renversée" }
  },
  perforant: {
    key: "perforant",
    label: "Perforant",
    rarete: 3,
    icon: "🗡️",
    source: "Compagnon p. 120",
    short: "Ignore 4 points de Résistance Physique de la cible.",
    description: "L'arme est capable d'ignorer 4 points de la Résistance Physique de la cible lors du Jet d'Attaque."
  },
  adamantin: {
    key: "adamantin",
    label: "Adamantin",
    rarete: 4,
    icon: "🛡️",
    source: "Compagnon p. 120",
    short: "Indestructible : ne peut être endommagée ni détruite.",
    description: "Renforcée de matériaux quasi indestructibles. Ne peut jamais être endommagée ou détruite, sauf par certaines armes arcanotech."
  },
  brulant: {
    key: "brulant",
    label: "Brûlant",
    rarete: 4,
    icon: "🔥",
    source: "Compagnon p. 120",
    short: "Réussite Standard+ : inflige une Brûlure (1D8/tour).",
    description: "Sur une Réussite Standard ou supérieure lors du Jet d'Attaque, l'arme inflige une BRÛLURE (Compagnon p. 53).",
    targetEffect: { kind: "debuff", debuffKey: "brulant", label: "Brûlure (1D8/tour)", rounds: 3, icon: "icons/svg/fire.svg" }
  },
  etherique: {
    key: "etherique",
    label: "Éthérique",
    rarete: 4,
    icon: "🔮",
    source: "Règles & Univers p. 142",
    short: "Réussite Standard+ : Résistance Magique ÷ 2 (3 tours).",
    description: "Perturbe le champ éthérique autour de la cible. Sur une Réussite Standard ou supérieure, la Résistance Magique de la cible est réduite de moitié pendant 3 tours (non cumulatif).",
    targetEffect: { kind: "debuff", debuffKey: "etherique", label: "Rés. Magique ÷ 2 (3 tours)", rounds: 3, icon: "icons/svg/downgrade.svg" }
  },
  phasique: {
    key: "phasique",
    label: "Phasique",
    rarete: 4,
    icon: "⏳",
    source: "Règles & Univers p. 142",
    short: "Réussite Standard+ : cible Paralysée.",
    description: "Fige momentanément la cible dans un autre espace-temps. Sur une Réussite Standard ou supérieure, la cible est PARALYSÉE.",
    targetEffect: { kind: "etat", etatKey: "paralyse", statusId: "paralysis", label: "Paralysée" }
  },
  psionique: {
    key: "psionique",
    label: "Psionique",
    rarete: 4,
    icon: "🧠",
    source: "Règles & Univers p. 142",
    short: "Réussite Standard+ : Résistance Mentale ÷ 2 (3 tours).",
    description: "Perturbe la tension électrique des cerveaux organiques et positroniques. Sur une Réussite Standard ou supérieure, la Résistance Mentale de la cible est réduite de moitié pendant 3 tours (non cumulatif).",
    targetEffect: { kind: "debuff", debuffKey: "psionique", label: "Rés. Mentale ÷ 2 (3 tours)", rounds: 3, icon: "icons/svg/downgrade.svg" }
  }
};

export function getEnchantementArme(key) {
  if (!key) return null;
  return ENCHANTEMENTS_ARMES[key] || null;
}

/**
 * Configuration centralisée des 12 Enchantements d'Armures (passifs et permanents tant qu'équipée)
 * (Règles & Univers p. 146 + Compagnon du Franc-Lancier p. 120).
 */
export const ENCHANTEMENTS_ARMURES = {
  antirad: {
    key: "antirad",
    label: "Antirad",
    rarete: 2,
    icon: "☢️",
    source: "Compagnon p. 120",
    short: "Immunité aux radiations tant qu'équipée.",
    description: "Tant que cette armure est équipée, le personnage n'est pas affecté par les radiations (Compagnon p. 54)."
  },
  cristallin: {
    key: "cristallin",
    label: "Cristallin",
    rarete: 2,
    icon: "💎",
    source: "Compagnon p. 120",
    short: "Points de Magie max +4 tant qu'équipée.",
    description: "Un cristal d'ambréther stocke l'énergie magique : tant que cette armure est équipée, le maximum de Points de Magie du porteur est augmenté de +4."
  },
  energetique: {
    key: "energetique",
    label: "Énergétique",
    rarete: 2,
    icon: "✨",
    source: "Règles & Univers p. 146",
    short: "Permet de continuer à bouger malgré une Immobilisation.",
    description: "La motorisation de l'armure permet à son porteur de continuer à bouger alors même qu'il est sous le coup d'une IMMOBILISATION."
  },
  cryonique: {
    key: "cryonique",
    label: "Cryonique",
    rarete: 3,
    icon: "❄️",
    source: "Règles & Univers p. 146",
    short: "Immunité contre tout Renversement.",
    description: "En cas de choc, cette armure génère une gangue de glace afin de stabiliser son porteur, le protégeant contre tout RENVERSEMENT."
  },
  electromagnetique: {
    key: "electromagnetique",
    label: "Électromagnétique",
    rarete: 3,
    icon: "⚡",
    source: "Règles & Univers p. 146",
    short: "Dégâts à distance reçus réduits de moitié (÷ 2).",
    description: "L'armure génère un champ de force électromagnétique capable de ralentir ou dévier les projectiles, réduisant les dégâts à distance de moitié."
  },
  furtif: {
    key: "furtif",
    label: "Furtif",
    rarete: 3,
    icon: "🕶️",
    source: "Compagnon p. 120",
    short: "Dé de Fortune (▲) automatique en Discrétion.",
    description: "Tant que cette armure est équipée, le personnage bénéficie automatiquement d'un dé de fortune sur ses Jets de Discrétion."
  },
  gravitique: {
    key: "gravitique",
    label: "Gravitique",
    rarete: 3,
    icon: "🌀",
    source: "Règles & Univers p. 146",
    short: "Résistance Physique +3 tant qu'équipée.",
    description: "Cette armure ajuste sa masse afin de répondre au mieux aux différents types d'attaques, augmentant la Résistance Physique du porteur de +3."
  },
  kinetique: {
    key: "kinetique",
    label: "Kinétique",
    rarete: 3,
    icon: "💥",
    source: "Règles & Univers p. 146",
    short: "Dégâts de mêlée reçus réduits de moitié (÷ 2).",
    description: "Le champ de force généré par cette armure ralentit les attaques de mêlée, réduisant leurs dégâts de moitié."
  },
  etherique: {
    key: "etherique",
    label: "Éthérique",
    rarete: 4,
    icon: "🔮",
    source: "Règles & Univers p. 146",
    short: "Résistance Magique +3 tant qu'équipée.",
    description: "Les circuits runiques de l'armure perturbent le champ éthérique, augmentant la Résistance Magique du porteur de +3."
  },
  ignifuge: {
    key: "ignifuge",
    label: "Ignifugé",
    rarete: 4,
    icon: "🔥",
    source: "Compagnon p. 120",
    short: "Immunité au feu et aux Brûlures.",
    description: "Tant que cette armure est équipée, le personnage n'est pas affecté par le feu (Compagnon p. 53)."
  },
  phasique: {
    key: "phasique",
    label: "Phasique",
    rarete: 4,
    icon: "⏳",
    source: "Règles & Univers p. 146",
    short: "Immunité contre tout effet Paralysant.",
    description: "Cette armure change sa fréquence de vibration moléculaire afin de protéger son porteur de tout effet PARALYSANT."
  },
  psionique: {
    key: "psionique",
    label: "Psionique",
    rarete: 4,
    icon: "🧠",
    source: "Règles & Univers p. 146",
    short: "Résistance Mentale +3 tant qu'équipée.",
    description: "Cette armure inclut des systèmes de défense contre les attaques psychiques, augmentant la Résistance Mentale du porteur de +3."
  }
};

export function getEnchantementArmure(key) {
  if (!key) return null;
  return ENCHANTEMENTS_ARMURES[key] || null;
}

/**
 * Vérifie si un Acteur porte une armure équipée possédant l'enchantement donné.
 */
export function hasEquippedArmorEnchantment(actor, enchantKey) {
  if (!actor || !enchantKey) return false;
  return actor.items?.some(i => i.type === "armure" && i.system?.type !== "accessoire" && i.system?.equipe && i.system?.enchantement === enchantKey) || false;
}

/**
 * Vérifie si un Acteur cible est considéré comme Électronique (Trait Électronique, Logidroïde, Nécrodroïde...).
 */
export function isTargetElectronic(actor) {
  if (!actor) return false;
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  if (actor.isLogidroide) return true;
  if (norm(actor.peupleNom).includes("logidroide")) return true;
  if (norm(actor.name).includes("logidroide") || norm(actor.name).includes("necrodroide") || norm(actor.name).includes("automate")) {
    return true;
  }
  return actor.items?.some(i =>
    ["trait", "traitSpecial", "peuple"].includes(i.type) &&
    (norm(i.name).includes("electronique") || norm(i.name).includes("logidroide"))
  ) || false;
}

/**
 * Applique l'effet d'un enchantement d'arme sur un Acteur cible (état ou ActiveEffect non cumulatif de 3 tours).
 */
export async function applyWeaponEnchantmentOnTarget(targetActor, enchantKey) {
  const cfg = getEnchantementArme(enchantKey);
  if (!targetActor || !cfg?.targetEffect) return { applied: false, blockedBy: "" };

  // Protections conférées par une armure enchantée portée par la cible
  if (enchantKey === "kinetique" && hasEquippedArmorEnchantment(targetActor, "cryonique")) {
    return { applied: false, blockedBy: "Armure Cryonique (immunité au Renversement)" };
  }
  if (enchantKey === "phasique" && hasEquippedArmorEnchantment(targetActor, "phasique")) {
    return { applied: false, blockedBy: "Armure Phasique (immunité à la Paralysie)" };
  }
  if (enchantKey === "brulant" && hasEquippedArmorEnchantment(targetActor, "ignifuge")) {
    return { applied: false, blockedBy: "Armure Ignifugée (immunité au Feu)" };
  }

  const eff = cfg.targetEffect;
  if (eff.kind === "etat") {
    if (targetActor.system?.status?.etats && eff.etatKey in targetActor.system.status.etats) {
      await targetActor.update({ [`system.status.etats.${eff.etatKey}`]: true });
    } else if (eff.statusId && !targetActor.statuses?.has(eff.statusId)) {
      await targetActor.toggleStatusEffect(eff.statusId, { active: true });
    }
    return { applied: true, blockedBy: "" };
  }

  if (eff.kind === "debuff") {
    const existing = targetActor.effects?.find(e => e.getFlag("lore-and-legacy", "enchantDebuff") === eff.debuffKey);
    const startRound = game.combat?.round ?? 0;
    const duration = { rounds: eff.rounds || 3, startRound };

    if (existing) {
      await existing.update({ disabled: false, duration });
    } else {
      await targetActor.createEmbeddedDocuments("ActiveEffect", [{
        name: `${cfg.label} (${eff.label})`,
        icon: eff.icon || "icons/svg/downgrade.svg",
        img: eff.icon || "icons/svg/downgrade.svg",
        duration,
        flags: {
          "lore-and-legacy": {
            enchantDebuff: eff.debuffKey
          }
        }
      }]);
    }
    return { applied: true, blockedBy: "" };
  }

  return { applied: false, blockedBy: "" };
}
