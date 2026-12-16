/**
 * Память уже переведённых на тувинский текст.
 *
 * Автоматический переводчик страницы (AutomaticPageTranslator) переводит все
 * русскоязычные текстовые узлы через Google Translate (ru → tyv). Проблема в том,
 * что тувинский язык тоже использует кириллицу, поэтому уже переведённые строки
 * («Медээлер», «Документилер», «Депутаттар» и т. д.) попадают в переводчик повторно
 * и портятся: «Медээлер» → «Медалер», «Документилер» → «Документатор» и т. п.
 *
 * Здесь мы запоминаем готовые переводы и распознаём характерные для тувинского
 * буквы ң, ө и ү. Это защищает также локализованный контент из API, который
 * не обязательно проходил через переводчик и его память.
 */

const knownTuvanTexts = new Set();

/** Приводит строку к виду, удобному для сравнения (пробелы, кавычки, знаки). */
export function normalizeTranslationKey(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[\s«»"'„“”(){}<>.,;:!?—–-]+/, "")
    .replace(/[\s«»"'„“”(){}<>.,;:!?—–-]+$/, "")
    .trim();
}

/** Запоминает строку (или массив строк) как уже переведённую на тувинский. */
export function rememberTuvanText(value) {
  if (value == null) return;
  if (Array.isArray(value)) {
    value.forEach(rememberTuvanText);
    return;
  }
  if (typeof value !== "string") return;
  const key = normalizeTranslationKey(value);
  if (key.length < 3) return;
  if (!/[А-Яа-яЁё]/.test(key)) return;
  knownTuvanTexts.add(key);
}

// Характерные для тувинского буквы (включая ӊ/Ӧ, которых нет в обычной
// кириллице) и частые окончания: Медээлер, Документилер, Депутаттар и т. п.
// Уже переведённый текст не должен прогоняться через переводчик повторно —
// иначе он искажается в «другой тюркский».
const TUVAN_LETTERS = /[ңөүӊӦ]/iu;
const TUVAN_ENDINGS = /[\p{L}-]{4,}(?:лар|лер|тар)(?=$|[\s\p{P}])/iu;

/** True для сохранённого перевода или текста с признаками тувинского языка. */
export function isKnownTuvanText(value) {
  const key = normalizeTranslationKey(value);
  if (!key) return false;
  return knownTuvanTexts.has(key) || TUVAN_LETTERS.test(key) || TUVAN_ENDINGS.test(key);
}
