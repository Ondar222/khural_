/** Общий список пунктов меню раздела «Новости» для шапки (dropdown) и бокового меню (NewsArchive).
 * Чтобы выпадающее меню и пункты в сайдбаре совпадали.
 */

/** Дополнительные ссылки раздела «Новости» (страницы и трансляции) — в конце меню */
export const NEWS_EXTRA_LINKS = [
  { labelRu: "Новости Председателя", href: "/news?category=новости председателя" },
  { labelRu: "Для СМИ", href: "/for-media" },
  { labelKey: "Трансляции", href: "/broadcast" },
];

/** Основные ссылки раздела новостей для шапки и бокового меню. */
export const NEWS_SECTION_LINKS = [
  { label: "Главные события", labelKey: "mainEventsOfWeek", href: "/news/week" },
  { label: "Актуальные новости", labelKey: "hotNews", href: "/news?section=actual" },
  { label: "Все новости", labelKey: "allNews", href: "/news?section=all" },
  { label: "Фотографии", labelKey: "media", href: "/photo" },
];

/**
 * Извлекает список категорий новостей из массива новостей (как в Header).
 * @param {Array} news
 * @returns {string[]}
 */
export function getNewsCategoriesFromNews(news) {
  const cats = Array.from(
    new Set(
      (news || []).map((n) => {
        const c = n?.category;
        if (typeof c === "string") return c;
        if (!c) return "";
        return c.name || c.title || String(c);
      })
    )
  ).filter((c) => typeof c === "string" && c.trim() !== "");
  return cats;
}

/**
 * Категории — это фильтры, не ссылки бокового меню.
 */
export const NEWS_MENU_FIRST = ["Актуальные новости", "Все новости", "Медиа"];
