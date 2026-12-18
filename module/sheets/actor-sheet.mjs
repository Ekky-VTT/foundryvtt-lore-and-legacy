/**
 * Point d'entrée (barrel) des fiches d'Acteurs Lore & Legacy.
 * Conserve la rétrocompatibilité des imports existants tout en scindant
 * chaque type de fiche dans son propre module dédié.
 */
export { BaseLoreAndLegacyActorSheet } from "./base-actor-sheet.mjs";
export { LoreAndLegacyActorSheet } from "./personnage-sheet.mjs";
export { LoreAndLegacyPNJSheet } from "./pnj-sheet.mjs";
export { LoreAndLegacyVehiculeSheet } from "./vehicule-sheet.mjs";
