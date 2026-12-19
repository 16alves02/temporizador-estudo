/**
 * Idioma da interface: português (pt-PT, por omissão) ou inglês (en-GB).
 *
 * Ordem de resolução: `?lang=en|pt` no URL, depois a preferência guardada
 * em localStorage, depois português. A preferência de idioma é uma
 * chave nova: configuração, estatísticas e som ficam como estavam.
 */

export type Lang = "pt" | "en";

export const LANG_STORAGE_KEY = "temporizador-estudo:lang:v1";

export const LOCALES: Record<Lang, string> = {
  pt: "pt-PT",
  en: "en-GB",
};

function normalizeLang(value: string | null | undefined): Lang | null {
  if (!value) return null;
  const lower = value.trim().toLowerCase();
  if (lower === "en" || lower.startsWith("en-") || lower.startsWith("en_")) {
    return "en";
  }
  if (lower === "pt" || lower.startsWith("pt-") || lower.startsWith("pt_")) {
    return "pt";
  }
  return null;
}

/** Resolve o idioma a partir da query string e do valor guardado. */
export function resolveLang(
  search: string,
  stored: string | null | undefined,
): Lang {
  const fromUrl = normalizeLang(new URLSearchParams(search).get("lang"));
  if (fromUrl) return fromUrl;
  return normalizeLang(stored) ?? "pt";
}

/** Lê o idioma inicial do browser (URL + localStorage), sem rebentar. */
export function initialLang(): Lang {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(LANG_STORAGE_KEY);
  } catch {
    stored = null;
  }
  return resolveLang(window.location.search, stored);
}

/** Guarda a preferência e reflete-a no URL (`?lang=...`) sem recarregar. */
export function persistLang(lang: Lang): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Sem persistência disponível: o idioma vale para esta sessão.
  }
}

export function syncLangUrl(lang: Lang): void {
  const url = new URL(window.location.href);
  url.searchParams.set("lang", lang);
  window.history.replaceState(null, "", url);
}

/** Aplica idioma ao documento: `lang`, título e metadados sociais. */
export function applyDocumentLang(
  lang: Lang,
  title: string,
  description: string,
): void {
  document.documentElement.lang = LOCALES[lang];
  document.title = title;
  const setMeta = (selector: string, content: string) => {
    document.querySelector(selector)?.setAttribute("content", content);
  };
  setMeta('meta[name="description"]', description);
  setMeta('meta[property="og:title"]', title);
  setMeta('meta[property="og:description"]', description);
  setMeta('meta[property="og:locale"]', lang === "en" ? "en_GB" : "pt_PT");
  setMeta('meta[name="twitter:title"]', title);
  setMeta('meta[name="twitter:description"]', description);
}
