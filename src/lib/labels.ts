import { DEFAULT_LABEL_COLOR, PROJECT_COLORS } from "./constants";

const MAX_LABEL_LENGTH = 40;

/** Вырезает управляющие символы (код < 0x20 и 0x7F) без regex-escape. */
function stripControlChars(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x20 && code !== 0x7f) out += ch;
  }
  return out;
}

/**
 * Нормализация имени метки (SPEC 7.1.6): trim, lower-case, пробелы -> "-".
 * Возвращает null, если после нормализации имя пустое.
 */
export function normalizeLabelName(raw: string): string | null {
  const withoutHash = raw.trim().replace(/^#+/, "");
  const normalized = stripControlChars(withoutHash)
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_LABEL_LENGTH);

  return normalized.length > 0 ? normalized : null;
}

/** Уникальные нормализованные метки из списка (входной порядок сохраняется). */
export function normalizeLabelList(raw: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const normalized = normalizeLabelName(item);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

/** Кириллица → латиница (транслит ключа): русские/украинские буквы дают A–Z. */
const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh",
  щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  є: "ye", і: "i", ї: "yi", ґ: "g",
};

function transliterate(raw: string): string {
  let out = "";
  for (const ch of raw) out += CYRILLIC_TO_LATIN[ch.toLowerCase()] ?? ch;
  return out;
}

/** Нормализация ключа проекта: uppercase, только буквы и цифры, 2..8 символов. Кириллица транслитерируется. */
export function normalizeProjectKey(raw: string): string {
  return stripControlChars(transliterate(raw.trim()))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function isValidProjectKey(key: string): boolean {
  return /^[A-Z][A-Z0-9]{1,7}$/.test(key);
}

/** Стабильный цвет метки по имени — чтобы новые метки не были все серыми. */
export function colorForLabel(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % PROJECT_COLORS.length;
  return PROJECT_COLORS[index] ?? DEFAULT_LABEL_COLOR;
}

export function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}