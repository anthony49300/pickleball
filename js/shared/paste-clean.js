"use strict";

// =============================================================================
// LISTES DE JOUEURS COLLÉES (WhatsApp...)
// =============================================================================
// La liste des joueurs arrive souvent d'un groupe WhatsApp : numéros
// (« 1. », « 2) »), puces (« - », « • »), émojis (« 👍 », « ✅ »), question de
// l'organisateur (« Qui vient samedi ? ») ou messages copiés avec leur en-tête
// (« [12/07/2026 18:30] Léa: moi »). Au collage dans un champ marqué
// data-clean-paste (liste des joueurs, Rotation et Tournoi), la liste est
// nettoyée : on garde les noms (pour un message copié, le nom de l'auteur).
//
// Seul le collage est concerné, jamais la frappe. Un collage déjà propre
// n'est pas touché ; sinon, le résultat s'affiche dans le champ avec un
// message « Annuler » qui remet le texte collé tel quel.
//
// cleanPastedNames est pure (sans DOM) : testée dans tests/security.test.js.

// En-tête d'un message WhatsApp copié : « [12/07/2026 18:30] Nom: » (iPhone)
// ou « 12/07/2026 18:30 - Nom: » (Android), heure en 24 h ou AM/PM.
const WHATSAPP_MESSAGE_RE = /^\[?\s*\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?,?\s+\d{1,2}[:h.]\d{2}(?::\d{2})?(?:\s*[AaPp]\.?[Mm]\.?)?\s*\]?\s*(?:[-–]\s*)?([^:\n]{1,60}?)\s*:(?:\s|$)/u;
// Émojis, teintes de peau, liants (ZWJ), sélecteurs de variante et espaces.
const LEADING_EMOJIS_RE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200D|\uFE0F|\u20E3|\s)+/u;
const TRAILING_EMOJIS_RE = /(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200D|\uFE0F|\u20E3|\s)+$/u;
const KEYCAP_NUMBER_RE = /^\d{1,2}\uFE0F?\u20E3\s*/u;
const LIST_NUMBER_RE = /^\(?\d{1,3}\s*[.)\]:/–-]\s*/u;
const BULLET_RE = /^[-–—•·*▪◦●○►▶➤→✓✔☑+>]+\s*/u;

/** Retire numéros, puces et émojis autour d'un nom. */
function cleanNameSegment(segment) {
  let s = segment.trim();
  for (let pass = 0; pass < 4; pass++) {
    const before = s;
    s = s.replace(LEADING_EMOJIS_RE, "").replace(KEYCAP_NUMBER_RE, "").replace(LIST_NUMBER_RE, "").replace(BULLET_RE, "").trim();
    if (s === before) break;
  }
  return s.replace(TRAILING_EMOJIS_RE, "").trim();
}

/** Une ligne qui n'est pas un nom : question, titre (« Liste : »), sans lettre (« +1 »). */
function isNotAName(s) {
  return !s || /[?？:]$/u.test(s) || !/\p{L}/u.test(s);
}

/**
 * @param {string} text - texte collé
 * @returns {{names: string[], changed: boolean}} noms retenus, et si le
 *   nettoyage a changé quelque chose par rapport à un simple découpage
 */
function cleanPastedNames(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const names = [];
  for (const line of lines) {
    const message = line.trim().match(WHATSAPP_MESSAGE_RE);
    if (message) {
      const author = cleanNameSegment(message[1]);
      if (!isNotAName(author)) names.push(author);
      continue;
    }
    for (const segment of line.split(",")) {
      const name = cleanNameSegment(segment);
      if (!isNotAName(name)) names.push(name);
    }
  }
  const plain = lines.flatMap(line => line.split(",")).map(s => s.trim()).filter(Boolean);
  const changed = plain.length !== names.length || plain.some((s, i) => s !== names[i]);
  return { names, changed };
}

/** Insère `text` à la place de la sélection de `field`, puis signale la saisie. */
function insertIntoField(field, text, separator) {
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? field.value.length;
  let before = field.value.slice(0, start);
  let after = field.value.slice(end);
  if (before.trim() && !before.trimEnd().endsWith(separator.trim() || "\n")) before = before.trimEnd() + separator;
  if (after.trim() && !after.trimStart().startsWith(separator.trim() || "\n")) after = separator + after.trimStart();
  field.value = before + text + after;
  const caret = (before + text).length;
  field.setSelectionRange?.(caret, caret);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

if (typeof document !== "undefined") {
  document.addEventListener("paste", (e) => {
    const field = e.target.closest?.("[data-clean-paste]");
    const text = e.clipboardData?.getData("text/plain");
    if (!field || !text) return;
    const multiline = /\r?\n/.test(text.trim());
    const { names, changed } = cleanPastedNames(text);
    const isTextarea = field.tagName === "TEXTAREA";
    // Collage déjà propre : comportement normal (sauf plusieurs lignes dans
    // un champ d'une ligne, où le navigateur collerait tout bout à bout).
    if (!changed && (isTextarea || !multiline)) return;
    if (!names.length && !changed) return;

    e.preventDefault();
    const separator = isTextarea ? "\n" : ", ";
    const previous = field.value;
    const selection = [field.selectionStart, field.selectionEnd];
    insertIntoField(field, names.join(separator), separator);
    if (!changed) return;

    const n = names.length;
    offerUndo(`Liste nettoyée : ${n} nom${n > 1 ? "s" : ""} gardé${n > 1 ? "s" : ""} (numéros, puces, émojis, questions retirés)`, () => {
      field.value = previous;
      field.setSelectionRange?.(selection[0], selection[1]);
      const raw = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean).join(separator);
      insertIntoField(field, raw, separator);
    });
  });
}
