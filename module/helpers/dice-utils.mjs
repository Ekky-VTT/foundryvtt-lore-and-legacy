/**
 * Moteur de jets et gestion unifiée des Points de Magie (PM -> PV -> RDC).
 */

/**
 * Construit une formule standard Lore & Legacy (1dX + score, avec Fortune et/ou Adversité).
 * L'Adversité est toujours plafonnée au score statique : max(0, score - 1dX[adversite]).
 *
 * @param {string} die - Ex: "d6", "d8", "d10"
 * @param {number} score - Score statique total (borné >= 0)
 * @param {object} [options]
 * @param {boolean} [options.fortune=false]
 * @param {boolean} [options.adversite=false]
 * @returns {string}
 */
export function buildLoreRollFormula(die, score, { fortune = false, adversite = false } = {}) {
  const safeScore = Math.max(0, Number(score) || 0);
  if (adversite) {
    return `1${die} + max(0, ${safeScore} - 1${die}[adversite])${fortune ? ` + 1${die}[fortune]` : ""}`;
  }
  return `1${die} + ${safeScore}${fortune ? ` + 1${die}[fortune]` : ""}`;
}

/**
 * Applique les jeux de couleurs Dice So Nice ("fortune" / "adversite") sur tous les dés d'un Roll,
 * y compris ceux imbriqués dans max(0, ...).
 * @param {Roll} roll
 * @returns {Roll}
 */
export function tagRollColorsets(roll) {
  if (!roll?.dice) return roll;
  for (const dieTerm of roll.dice) {
    if (dieTerm.flavor === "fortune") {
      dieTerm.options ??= {};
      dieTerm.options.colorset = "fortune";
    } else if (dieTerm.flavor === "adversite") {
      dieTerm.options ??= {};
      dieTerm.options.colorset = "adversite";
    }
  }
  return roll;
}

/**
 * Déduit un coût en PM sur un acteur, avec report automatique sur PV puis RDC en cas de déficit.
 * Source unique de vérité utilisée pour les sorts classiques, les rituels directs et le relay socket MJ.
 *
 * @param {Actor} actor
 * @param {number} costPM
 * @returns {Promise<{pmSpent: number, pvSpent: number, rdcSpent: number, newPM: number, newPV: number, newRDC: number, summary: string, summaryHtml: string, healthWarningHtml: string}>}
 */
export async function deductPMWithHealthFallback(actor, costPM) {
  const cost = Math.max(0, Number(costPM) || 0);
  const currentPM = Number(actor.system?.secondaires?.pm?.value || 0);
  const currentPV = Number(actor.system?.secondaires?.pv?.value || 0);
  const currentRDC = Number(actor.system?.secondaires?.rdc?.value || 0);

  if (cost <= currentPM) {
    const newPM = currentPM - cost;
    await actor.update({ "system.secondaires.pm.value": newPM });
    return {
      pmSpent: cost,
      pvSpent: 0,
      rdcSpent: 0,
      newPM,
      newPV: currentPV,
      newRDC: currentRDC,
      summary: `${cost} PM`,
      summaryHtml: `<b>${cost} PM</b>`,
      healthWarningHtml: ""
    };
  }

  const deficit = cost - currentPM;
  let newPV = currentPV;
  let newRDC = currentRDC;
  let pvSpent = 0;
  let rdcSpent = 0;
  let summary = "";
  let summaryHtml = "";
  let healthWarningHtml = "";

  if (deficit <= currentPV) {
    pvSpent = deficit;
    newPV = currentPV - deficit;
    summary = `${currentPM} PM + ${pvSpent} PV`;
    summaryHtml = `<b>${currentPM} PM</b> et <span style="color:#b32424; font-weight:bold;">${pvSpent} PV sacrifiés</span>`;
    if (newPV === 0) {
      healthWarningHtml = "<br><span style='color:#b32424;'>Le personnage tombe <b>HORS DE COMBAT</b> !</span>";
    }
  } else {
    const deficitRDC = deficit - currentPV;
    pvSpent = currentPV;
    rdcSpent = Math.min(currentRDC, deficitRDC);
    newPV = 0;
    newRDC = Math.max(0, currentRDC - deficitRDC);
    summary = `${currentPM} PM + ${pvSpent} PV + ${rdcSpent} RDC`;
    summaryHtml = `<b>${currentPM} PM</b>, <span style="color:#b32424; font-weight:bold;">${pvSpent} PV</span> et <span style="color:#800000; font-weight:bold;">${rdcSpent} RDC sacrifiés</span>`;
    if (newRDC > 0) {
      healthWarningHtml = "<br><span style='color:#b32424;'>Le personnage tombe <b>INCONSCIENT</b> !</span>";
    } else {
      healthWarningHtml = "<br><span style='color:#800000; font-weight:bold; text-transform:uppercase;'>État Critique : Aux portes de la mort !</span>";
    }
  }

  await actor.update({
    "system.secondaires.pm.value": 0,
    "system.secondaires.pv.value": newPV,
    "system.secondaires.rdc.value": newRDC
  });

  return {
    pmSpent: currentPM,
    pvSpent,
    rdcSpent,
    newPM: 0,
    newPV,
    newRDC,
    summary,
    summaryHtml,
    healthWarningHtml
  };
}
