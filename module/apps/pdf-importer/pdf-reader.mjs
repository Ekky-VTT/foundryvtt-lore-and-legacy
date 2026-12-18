import { normalizeText } from "../../helpers/text-utils.mjs";

let _pdfjsPromise = null;

/**
 * Charge dynamiquement PDF.js :
 *  1) Utilise d'abord le PDF.js intégré de Foundry VTT v13–v14 (`/scripts/pdfjs/build/pdf.mjs`) — 100 % local.
 *  2) Repli sur CDN jsDelivr uniquement si la copie locale n'est pas servie.
 * @returns {Promise<any>}
 */
export async function loadPdfJs() {
  if (globalThis.pdfjsLib?.getDocument) return globalThis.pdfjsLib;
  if (_pdfjsPromise) return _pdfjsPromise;

  _pdfjsPromise = (async () => {
    const candidates = [
      {
        lib: "/scripts/pdfjs/build/pdf.mjs",
        worker: "/scripts/pdfjs/build/pdf.worker.mjs"
      },
      {
        lib: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs",
        worker: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.worker.min.mjs"
      }
    ];

    let lastErr = null;
    for (const c of candidates) {
      try {
        const mod = await import(c.lib);
        const lib = mod?.getDocument ? mod : (mod?.default?.getDocument ? mod.default : null);
        if (lib) {
          if (lib.GlobalWorkerOptions) {
            lib.GlobalWorkerOptions.workerSrc = c.worker;
          }
          return lib;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    _pdfjsPromise = null;
    throw new Error(`Impossible de charger PDF.js (${lastErr?.message || "module introuvable"}).`);
  })();

  return _pdfjsPromise;
}

/**
 * Détermine si un style de police PDF est gras ou italique.
 */
function detectFontFlags(fontName, styles) {
  const style = styles?.[fontName] || {};
  const combined = `${fontName || ""} ${style.fontFamily || ""}`.toLowerCase();
  const isBold = /(bold|black|heavy|demi|semibold|\bbd\b|display|heading|title)/.test(combined);
  const isItalic = /(italic|oblique|\bit\b)/.test(combined);
  return { isBold, isItalic, fontFamily: style.fontFamily || "" };
}

/**
 * Assemble une liste de spans triés par X en une ligne propre.
 */
function buildLineText(spans) {
  let out = "";
  let prevEnd = null;
  for (const sp of spans) {
    const raw = sp.str;
    if (!raw) continue;
    if (prevEnd !== null) {
      const gap = sp.x - prevEnd;
      const spaceThresh = Math.max(1.5, (sp.height || 10) * 0.16);
      if (gap > spaceThresh && !out.endsWith(" ") && !raw.startsWith(" ")) {
        out += " ";
      }
    }
    out += raw;
    prevEnd = sp.x + Math.max(0, sp.width || 0);
  }
  return out.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Extrait toutes les pages d'un PDF sous forme de lignes structurées avec coordonnées X/Y, taille et gras.
 * @param {ArrayBuffer} arrayBuffer
 * @param {object} [options]
 * @param {(done: number, total: number) => void} [options.onProgress]
 * @returns {Promise<{numPages: number, bodyFontSize: number, pages: Array<{pageNum: number, width: number, height: number, lines: Array<any>, fullText: string}>}>}
 */
export async function extractPdfPages(arrayBuffer, { onProgress } = {}) {
  const pdfjsLib = await loadPdfJs();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useWorkerFetch: false,
    isEvalSupported: false
  });
  const pdf = await loadingTask.promise;
  const numPages = pdf.numPages;
  const pages = [];
  const allFontSizes = [];

  for (let p = 1; p <= numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();
    const styles = textContent.styles || {};

    const spans = [];
    for (const item of (textContent.items || [])) {
      const str = String(item.str || "");
      if (!str.trim()) continue;
      const tx = item.transform || [1, 0, 0, 1, 0, 0];
      const x = Number(tx[4] || 0);
      const y = Number(tx[5] || 0);
      const height = Math.abs(Number(item.height || tx[3] || tx[0] || 10)) || 10;
      const width = Math.abs(Number(item.width || 0));

      // Ignore filigranes bas de page / numéros de page en pied de page (y < 58 sur page A4/B5)
      if (y < 52) continue;
      if (y < 76 && /^\d{1,3}$/.test(str.trim())) continue;

      const flags = detectFontFlags(item.fontName, styles);
      spans.push({
        str,
        x,
        y,
        width,
        height,
        fontName: item.fontName || "",
        isBold: flags.isBold,
        isItalic: flags.isItalic
      });
    }

    // Regroupement en lignes horizontales (tolérance Y = 3.5 pt)
    spans.sort((a, b) => (b.y - a.y) || (a.x - b.x));
    const lineGroups = [];
    for (const sp of spans) {
      let grp = null;
      for (let i = lineGroups.length - 1; i >= Math.max(0, lineGroups.length - 6); i--) {
        if (Math.abs(lineGroups[i].y - sp.y) <= 3.5) {
          grp = lineGroups[i];
          break;
        }
      }
      if (!grp) {
        grp = { y: sp.y, spans: [] };
        lineGroups.push(grp);
      }
      grp.spans.push(sp);
    }

    lineGroups.sort((a, b) => b.y - a.y);

    const lines = [];
    for (const grp of lineGroups) {
      grp.spans.sort((a, b) => a.x - b.x);
      const text = buildLineText(grp.spans);
      if (!text) continue;
      // Ignore les numéros de page isolés en bas
      if (/^\d{1,3}$/.test(text) && grp.y < 95) continue;

      const maxH = Math.max(...grp.spans.map(s => s.height));
      const weightedChars = grp.spans.reduce((acc, s) => acc + s.str.trim().length, 0);
      const boldChars = grp.spans.reduce((acc, s) => acc + (s.isBold ? s.str.trim().length : 0), 0);
      const isBold = weightedChars > 0 && (boldChars / weightedChars) >= 0.65;
      const firstX = grp.spans[0].x;
      const lastSpan = grp.spans[grp.spans.length - 1];
      const xEnd = lastSpan.x + (lastSpan.width || 0);

      if (text.length >= 25) allFontSizes.push(Math.round(maxH * 10) / 10);

      lines.push({
        pageNum: p,
        y: grp.y,
        x: firstX,
        xEnd,
        fontSize: maxH,
        isBold,
        firstSpanBold: Boolean(grp.spans[0].isBold),
        text,
        norm: normalizeText(text),
        spans: grp.spans
      });
    }

    pages.push({
      pageNum: p,
      width: viewport.width,
      height: viewport.height,
      lines,
      fullText: lines.map(l => l.text).join("\n")
    });

    if (typeof onProgress === "function") onProgress(p, numPages);
  }

  // Taille de police médiane du corps de texte
  allFontSizes.sort((a, b) => a - b);
  const bodyFontSize = allFontSizes.length
    ? allFontSizes[Math.floor(allFontSizes.length / 2)]
    : 10.5;

  return { numPages, bodyFontSize, pages };
}

/**
 * Détecte automatiquement quel livre officiel Lore & Legacy a été chargé.
 * @param {Array<{pageNum: number, fullText: string}>} pages
 * @returns {{bookId: "corebook"|"compagnon"|"echo05"|"unknown", title: string, confidence: string}}
 */
export function detectBookType(pages) {
  const sample = normalizeText(pages.slice(0, 14).map(p => p.fullText).join("\n"));
  const allSample = sample.length > 500
    ? sample
    : normalizeText(pages.slice(0, 30).map(p => p.fullText).join("\n"));

  const hasCompagnon =
    allSample.includes("compagnon du franc-lancier") ||
    (allSample.includes("l'etoffe des heros") && allSample.includes("logidroides")) ||
    (allSample.includes("nouveaux peuples") && allSample.includes("atouts") && allSample.includes("antimagie"));

  if (hasCompagnon) {
    return {
      bookId: "compagnon",
      title: "Compagnon du Franc-Lancier",
      confidence: "high"
    };
  }

  const hasCorebook =
    (allSample.includes("peuples d'empyrea") && allSample.includes("sortileges de magie illusoire")) ||
    (allSample.includes("vi. traits") && allSample.includes("vii. capacites")) ||
    (allSample.includes("x. objets") && allSample.includes("karkans") && allSample.includes("patéra"));

  if (hasCorebook || (allSample.includes("peuples d'empyrea") && allSample.includes("magie materielle"))) {
    return {
      bookId: "corebook",
      title: "Lore & Legacy — Règles & Univers (Livre de Base)",
      confidence: "high"
    };
  }

  const hasEcho05 =
    allSample.includes("echo etherique") &&
    (allSample.includes("kerane") || allSample.includes("langue prehensile") || allSample.includes("keraleo"));

  if (hasEcho05) {
    return {
      bookId: "echo05",
      title: "L'Écho Éthérique n° 5 (Peuple Kérane)",
      confidence: "high"
    };
  }

  // Repli sur tout le texte si la table des matières était illustrée/absente
  const fullNorm = normalizeText(pages.map(p => p.fullText).join("\n"));
  if (fullNorm.includes("logidroides") && fullNorm.includes("antimagie") && fullNorm.includes("atouts de caractere")) {
    return { bookId: "compagnon", title: "Compagnon du Franc-Lancier", confidence: "medium" };
  }
  if (fullNorm.includes("sortileges de magie illusoire") && fullNorm.includes("armures legeres") && fullNorm.includes("baraqu")) {
    return { bookId: "corebook", title: "Lore & Legacy — Règles & Univers (Livre de Base)", confidence: "medium" };
  }
  if (fullNorm.includes("kerane") && fullNorm.includes("langue prehensile")) {
    return { bookId: "echo05", title: "L'Écho Éthérique n° 5 (Peuple Kérane)", confidence: "medium" };
  }

  return { bookId: "unknown", title: "PDF non reconnu comme livre officiel Lore & Legacy", confidence: "none" };
}

/**
 * Joint des lignes de prose française en recollant proprement les mots coupés en fin de ligne.
 * Conserve les tirets composés réels (ex: "Casse-cou", "porte-bonheur") autant que possible.
 * @param {string[]} textLines
 * @returns {string}
 */
export function joinLinesClean(textLines) {
  let out = "";
  for (const raw of textLines) {
    const line = String(raw || "").trim();
    if (!line) continue;
    if (!out) {
      out = line;
      continue;
    }
    // Mot coupé en fin de ligne par un tiret suivi d'une minuscule (ex: "caractéris-" + "tiques")
    if (/[a-zàâäéèêëîïôöùûüçœæ]-$/i.test(out) && /^[a-zàâäéèêëîïôöùûüçœæ]/.test(line)) {
      const keepHyphen = /(?:demi|non|anti|sous|contre|auto|semi|inter|extra|multi|sur|porte|casse|garde|coupe|lancer|main|tete|mort|a-)-$/i.test(out);
      out = keepHyphen ? `${out}${line}` : `${out.slice(0, -1)}${line}`;
    } else {
      out += ` ${line}`;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Formate un ensemble de paragraphes en HTML propre et sûr pour Foundry VTT.
 * @param {string[]} paragraphs
 * @returns {string}
 */
export function paragraphsToHtml(paragraphs) {
  return paragraphs
    .map(p => String(p || "").trim())
    .filter(Boolean)
    .map(p => {
      const safe = foundry.utils.escapeHTML(p);
      // Mise en gras automatique des labels usuels ("Effet :", "Restrictions :", "Exclusivité :", "Note :")
      const styled = safe.replace(
        /^(Effet|Effets|Restrictions?|Exclusivit[eé]|Co[uû]t|Note|Objet|Substance|Acquisition|Mat[eé]riel requis|Degr[eé] de Difficult[eé]|Sortil[eè]ges de d[eé]part)\s*:/i,
        "<strong>$1 :</strong>"
      );
      return `<p>${styled}</p>`;
    })
    .join("");
}

/**
 * Extrait un dictionnaire des descriptions à puces ("• Nom : description... (1M)") d'une plage de lignes.
 * @param {Array<any>} lines
 * @returns {Map<string, {name: string, description: string, mains: string}>}
 */
export function extractBulletDescriptions(lines) {
  const map = new Map();
  let current = null;

  const flush = () => {
    if (!current) return;
    const fullDesc = joinLinesClean(current.bodyLines);
    let mains = "";
    if (/\(2M\)/i.test(fullDesc)) mains = "2M";
    else if (/\(1M\)/i.test(fullDesc)) mains = "1M";
    const key = normalizeText(current.name.replace(/\s*\([^)]*\)\s*$/, ""));
    map.set(key, {
      name: current.name,
      description: fullDesc,
      mains
    });
    // Stocke aussi la clé complète si le nom contenait des parenthèses (ex: "Ceinture d'outils (Réparation)")
    const fullKey = normalizeText(current.name);
    if (fullKey !== key) {
      map.set(fullKey, { name: current.name, description: fullDesc, mains });
    }
    current = null;
  };

  for (const line of lines) {
    const m = line.text.match(/^[•●▪–-]\s*([^:]{2,65}?)\s*:\s*(.*)$/);
    if (m) {
      flush();
      current = {
        name: m[1].trim(),
        bodyLines: m[2] ? [m[2].trim()] : []
      };
    } else if (current) {
      // Stoppe la puce si on entre dans un en-tête de tableau ou un grand titre
      if (line.isBold && line.fontSize >= 12.5) {
        flush();
      } else if (/^(ARMES|ARMURES|BOUCLIERS|ACCESSOIRES|MAT[ÉE]RIEL|POISONS|POTIONS|VIVRES|SUBSTANCES|COMPOSANT|ARTEFACTS|PV\s+DUR)/i.test(line.text)) {
        flush();
      } else {
        current.bodyLines.push(line.text);
      }
    }
  }
  flush();
  return map;
}

/**
 * Découpe les spans d'une ligne d'en-tête en segments de cellules horizontales
 * en respectant les espaces réels (ne coupe pas les petites capitales ni les mots d'un même en-tête).
 * @param {Array<any>} spans
 * @returns {Array<{xMin: number, xMax: number, text: string}>}
 */
function splitHeaderLineIntoSegments(spans) {
  const sorted = [...spans].filter(s => s.str && s.str.trim()).sort((a, b) => a.x - b.x);
  if (!sorted.length) return [];

  const segments = [];
  let curSpans = [sorted[0]];
  let curMin = sorted[0].x;
  let curMax = sorted[0].x + Math.max(0, sorted[0].width || 0);

  for (let i = 1; i < sorted.length; i++) {
    const sp = sorted[i];
    const gap = sp.x - curMax;
    // Les petites capitales ont un écart ~0-1.5pt, les mots dans une même cellule ~2.5-5pt,
    // les bordures entre deux colonnes d'un tableau au moins ~8.5pt.
    const colGapThresh = Math.max(8.5, (sp.height || 9) * 0.85);
    if (gap > colGapThresh) {
      segments.push({ xMin: curMin, xMax: curMax, text: buildLineText(curSpans) });
      curSpans = [sp];
      curMin = sp.x;
      curMax = sp.x + Math.max(0, sp.width || 0);
    } else {
      curSpans.push(sp);
      curMax = Math.max(curMax, sp.x + Math.max(0, sp.width || 0));
    }
  }
  segments.push({ xMin: curMin, xMax: curMax, text: buildLineText(curSpans) });
  return segments;
}

/**
 * Regroupe les spans d'une ou deux lignes d'en-tête de tableau en colonnes avec leurs plages X.
 * Utilise `buildLineText` pour recoller correctement les mots en petites capitales ("C"+"OÛT" -> "COÛT").
 * @param {Array<any>} headerLines
 * @returns {Array<{xStart: number, xEnd: number, label: string, norm: string}>}
 */
export function buildTableColumns(headerLines) {
  if (!headerLines || !headerLines.length) return [];

  const firstSegs = splitHeaderLineIntoSegments(headerLines[0].spans);
  const cols = firstSegs.map(seg => ({
    xMin: seg.xMin,
    xMax: seg.xMax,
    lines: [seg.text]
  }));

  // Fusionne une éventuelle 2e ligne d'en-tête (ex: "PROTECTION" sous "CODE DE", "RAP." sous "MOD.")
  for (let h = 1; h < headerLines.length; h++) {
    const segs = splitHeaderLineIntoSegments(headerLines[h].spans);
    for (const seg of segs) {
      let best = null;
      let bestDist = Infinity;
      for (const col of cols) {
        const overlaps = seg.xMin <= col.xMax + 10 && seg.xMax >= col.xMin - 10;
        const dist = Math.abs(seg.xMin - col.xMin);
        if (overlaps || dist <= 20) {
          if (dist < bestDist) {
            best = col;
            bestDist = dist;
          }
        }
      }
      if (best) {
        best.xMin = Math.min(best.xMin, seg.xMin);
        best.xMax = Math.max(best.xMax, seg.xMax);
        best.lines.push(seg.text);
      } else {
        cols.push({ xMin: seg.xMin, xMax: seg.xMax, lines: [seg.text] });
      }
    }
  }

  cols.sort((a, b) => a.xMin - b.xMin);
  return cols.map(c => {
    const label = c.lines.join(" ").replace(/\s+/g, " ").trim();
    return { xStart: c.xMin, xEnd: c.xMax, label, norm: normalizeText(label) };
  });
}

/**
 * Répartit les spans d'une ligne de données dans les colonnes détectées par `buildTableColumns`.
 * Reconstruit le texte de chaque cellule via `buildLineText` (sans casser les petites capitales ni les nombres).
 * @param {Array<any>} spans
 * @param {Array<{xStart: number, xEnd?: number, label: string, norm: string}>} columns
 * @returns {string[]}
 */
export function mapSpansToColumns(spans, columns) {
  const buckets = columns.map(() => []);
  for (const sp of spans) {
    if (!sp.str || !sp.str.trim()) continue;
    let colIdx = 0;
    for (let i = 0; i < columns.length; i++) {
      // Marge de 8pt à gauche pour tolérer un léger décalage horizontal d'une cellule
      if (sp.x >= columns[i].xStart - 8) {
        colIdx = i;
      }
    }
    buckets[colIdx].push(sp);
  }
  return buckets.map(cellSpans => {
    if (!cellSpans.length) return "";
    cellSpans.sort((a, b) => a.x - b.x);
    return buildLineText(cellSpans);
  });
}
