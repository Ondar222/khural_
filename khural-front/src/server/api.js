import { normalizeSlugAlias } from "../utils/slugAliases.js";

/**
 * Серверный слой данных для SSR.
 *
 * Клиентское приложение по-прежнему умеет загружать всё само, но для первых
 * экранов (новости, слайдер, CMS-страницы) данные забираются на сервере и
 * попадают в HTML — это важно для SEO и быстрого первого рендера.
 */

const FALLBACK_ORIGIN = (process.env.API_PROXY_TARGET || "https://khural.yurta.site").replace(/\/+$/, "");

function apiBase() {
  const raw = String(process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "").trim();
  if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, "");
  return `${FALLBACK_ORIGIN}/api`;
}

export async function apiGet(path, { revalidate = 60, timeoutMs = 15000, noStore = false } = {}) {
  const url = `${apiBase()}/${String(path || "").replace(/^\/+/, "")}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      ...(noStore ? { cache: "no-store" } : { next: { revalidate } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function unwrapArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.items)) return payload.data.items;
  return [];
}

function pick(...values) {
  for (const value of values) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    return value;
  }
  return undefined;
}

function fileLink(maybeFile) {
  if (!maybeFile) return "";
  if (typeof maybeFile === "string") return maybeFile;
  return (
    maybeFile.link ||
    maybeFile.url ||
    maybeFile.file?.link ||
    maybeFile.file?.url ||
    ""
  );
}

function imagesOf(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => (typeof item === "string" ? item : fileLink(item)))
    .filter(Boolean);
}

function localeKey(value) {
  const raw = String(value || "").toLowerCase();
  if (raw === "ty" || raw === "tyv") return "tyv";
  return raw || "ru";
}

function localized(content, wanted) {
  if (!Array.isArray(content)) return null;
  return (
    content.find((item) => localeKey(item?.locale || item?.lang) === wanted) ||
    (wanted === "ru" ? content[0] : null) ||
    null
  );
}

function mapNewsRow(item) {
  if (!item || typeof item !== "object") return null;
  const ru = localized(item.content, "ru") || {};
  const tyv = localized(item.content, "tyv") || {};
  const title = String(pick(ru.title, item.title, "") || "").trim();
  const excerpt = String(
    pick(ru.shortDescription, ru.description, item.shortDescription, item.description, "") || "",
  ).trim();
  const contentHtml = String(pick(ru.content, item.contentHtml, item.contentText, "") || "").trim();

  const cover = fileLink(item.coverImage);
  const gallery = [...imagesOf(item.gallery), ...imagesOf(item.images)];
  if (cover && !gallery.includes(cover)) gallery.unshift(cover);

  const id = String(
    pick(item.id, item._id, item.newsId, item.news_id, item.parentId, item.parent_id, "") || "",
  );

  return {
    id,
    title,
    titleTy: String(tyv.title || "").trim() || undefined,
    excerpt,
    excerptTy: String(pick(tyv.shortDescription, tyv.description, "") || "").trim() || undefined,
    contentHtml,
    contentHtmlTy: String(tyv.content || "").trim() || undefined,
    category: String(pick(item?.category?.name, item.category, item.category_name, "Новости") || "Новости"),
    date: String(pick(item.publishedAt, item.published_at, item.createdAt, item.created_at, "") || ""),
    content: [],
    image: gallery[0] || "",
    images: gallery,
  };
}

export function mapNewsPayload(payload) {
  return unwrapArray(payload)
    .map(mapNewsRow)
    .filter((item) => item && (item.title || item.excerpt || item.contentHtml));
}

function mapSlideRow(item, index) {
  if (!item || typeof item !== "object") return null;
  const ru = localized(item.content, "ru") || {};
  const tyv = localized(item.content, "tyv") || {};
  const title = String(pick(ru.title, item.title, "") || "").trim();
  const desc = String(
    pick(ru.shortDescription, ru.description, ru.desc, item.desc, item.description, item.subtitle, "") || "",
  ).trim();

  const cover = fileLink(item.coverImage || item.image || item.imageId || item.image_id);
  const gallery = [...imagesOf(item.gallery), ...imagesOf(item.images)];
  if (cover && !gallery.includes(cover)) gallery.unshift(cover);

  return {
    id: String(pick(item.id, index) || index),
    title,
    desc,
    titleTy: String(pick(tyv.title, item.titleTy, item.title_ty, "") || "").trim(),
    descTy: String(
      pick(tyv.shortDescription, tyv.description, item.descTy, item.descriptionTy, "") || "",
    ).trim(),
    link: String(pick(item.buttonLink, item.link, item.url, item.href, "/news") || "/news"),
    image: cover || gallery[0] || "",
    images: gallery,
    isActive: item.isActive !== false,
    order: Number(item.order || index),
  };
}

export function mapSlidesPayload(payload) {
  return unwrapArray(payload)
    .map(mapSlideRow)
    .filter((slide) => slide && slide.isActive && slide.title && slide.image)
    .sort((a, b) => a.order - b.order)
    .slice(0, 5);
}

/** Данные для первого рендера: шапка главной, новости, слайдер. */
let initialCache = { at: 0, data: null };
const INITIAL_TTL = 60_000;

export async function fetchInitialData() {
  // API новостей отдаёт весь архив (~8–11 МБ), поэтому кэшируем результат
  // в памяти процесса: иначе каждый запрос страницы скачивает его заново.
  if (initialCache.data && Date.now() - initialCache.at < INITIAL_TTL) {
    return initialCache.data;
  }

  const [newsPayload, slidesPayload] = await Promise.all([
    apiGet("/news", { noStore: true }),
    apiGet("/slider", { revalidate: 60 }),
  ]);

  const data = {
    news: mapNewsPayload(newsPayload).slice(0, 12),
    slides: mapSlidesPayload(slidesPayload),
  };
  initialCache = { at: Date.now(), data };
  return data;
}

/**
 * CMS-страница по slug. Slug может содержать слеши ("info/finansy"),
 * поэтому кодируем его как один сегмент — так же делает старый API-клиент.
 */
export async function getPageBySlug(slug, { locale = "ru", revalidate = 60 } = {}) {
  const rawSlug = String(slug || "").replace(/^\/+|\/+$/g, "");
  if (!rawSlug) return null;
  const normalized = normalizeSlugAlias(rawSlug);
  const qs = locale ? `?locale=${encodeURIComponent(locale)}` : "";
  const page = await apiGet(`/pages/slug/${encodeURIComponent(normalized)}${qs}`, { revalidate });
  return page || null;
}

/** Заголовок CMS-страницы для <title>. */
export function pageTitle(page) {
  if (!page) return "";
  const ru = localized(page.content, "ru");
  return String(page.title || ru?.title || "").trim();
}

/** Тело CMS-страницы для описания. */
export function pageDescription(page) {
  if (!page) return "";
  const ru = localized(page.content, "ru") || {};
  const text = String(ru.description || ru.shortDescription || "").trim();
  if (text) return text.slice(0, 300);
  const html = String(ru.content || page.contentHtml || "");
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** Metadata для Next.js из CMS-страницы. */
export function cmsMetadata(page) {
  const title = pageTitle(page) || undefined;
  const description = pageDescription(page) || undefined;
  return {
    title,
    description,
    openGraph: {
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
    },
  };
}

