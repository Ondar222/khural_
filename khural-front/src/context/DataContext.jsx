import { env } from "@/src/env.js";
import React from "react";
import { API_BASE_URL, tryApiFetch, SliderApi, AboutApi, EventsApi, CommitteesApi, ConvocationsApi, DocumentsApi } from "../api/client.js";
import { useI18n } from "./I18nContext.jsx";
import {
  readNewsOverrides,
  NEWS_OVERRIDES_EVENT_NAME,
  NEWS_OVERRIDES_STORAGE_KEY,
} from "../utils/newsOverrides.js";
import {
  readEventsOverrides,
  mergeEventsWithOverrides,
  EVENTS_OVERRIDES_EVENT_NAME,
  EVENTS_OVERRIDES_STORAGE_KEY,
} from "../utils/eventsOverrides.js";
import {
  readSliderOverrides,
  SLIDER_OVERRIDES_EVENT_NAME,
  SLIDER_OVERRIDES_STORAGE_KEY,
} from "../utils/sliderOverrides.js";
import {
  readDocumentsOverrides,
  DOCUMENTS_OVERRIDES_EVENT_NAME,
  DOCUMENTS_OVERRIDES_STORAGE_KEY,
} from "../utils/documentsOverrides.js";
import { DEFAULT_COMMISSIONS_LIST } from "../utils/commissionsData.js";
import { mergeCommissionsWithPages } from "../utils/commissionPages.js";
import {
  getCommitteeConvocation,
  getCommitteeConvocationId,
  getConvocationNumber,
} from "../utils/convocationIdentity.js";
import { normalizeFilesUrl } from "../utils/filesUrl.js";
import { getDocumentFileUrl } from "../utils/documentFile.js";
import { normalizeConvocationToCanonical, mapOldSiteConvocationIdToCanonical } from "../utils/convocationLabels.js";
import { buildFactionOptions, buildDistrictOptions } from "../utils/deputyFilterOptions.js";
import { normalizeBool } from "../utils/bool.js";
import {
  DEPUTY_STRUCTURE_ROLES_SETTINGS_KEY,
  parseDeputyStructureRoles,
} from "../utils/deputyStructureRoles.js";

// Минимальный интервал между перезапросами событий при возврате на вкладку (30 сек)
const EVENTS_TAB_REFRESH_MS = 30_000;

const DataContext = React.createContext({
  slides: [],
  news: [],
  events: [],
  deputies: [],
  factions: [],
  districts: [],
  convocations: [],
  commissions: [],
  councils: [],
  government: [],
  authorities: [],
  documents: [],
  committees: [],
  aboutPages: [],
  aboutStructure: [],
  loading: {
    slides: false,
    news: false,
    events: false,
    deputies: true,
    documents: false,
    structure: false,
    government: false,
    authorities: false,
    committees: false,
    about: false,
  },
  errors: {
    slides: null,
    news: null,
    events: null,
    deputies: null,
    documents: null,
    structure: null,
    government: null,
    authorities: null,
    committees: null,
    about: null,
  },
  reload: () => {},
  reloadEvents: () => {},
  ensureDocuments: () => Promise.resolve([]),
  // Setters for Admin (optional to use)
  setSlides: () => {},
  setNews: () => {},
  setEvents: () => {},
  setDeputies: () => {},
  setFactions: () => {},
  setDistricts: () => {},
  setConvocations: () => {},
  setCommissions: () => {},
  setCouncils: () => {},
  setGovernment: () => {},
  setAuthorities: () => {},
  setDocuments: () => {},
  setCommittees: () => {},
  setAboutPages: () => {},
  setAboutStructure: () => {},
});
export function useData() {
  return React.useContext(DataContext);
}

const DEPUTIES_OVERRIDES_KEY = "khural_deputies_overrides_v1";

function pick(...vals) {
  for (const v of vals) {
    if (v === undefined || v === null) continue;
    if (typeof v === "string" && v.trim() === "") continue;
    return v;
  }
  return undefined;
}

function safeParse(json) {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function readDeputiesOverrides() {
  if (typeof window === "undefined") return { created: [], updatedById: {}, deletedIds: [] };
  const raw = window.localStorage?.getItem(DEPUTIES_OVERRIDES_KEY) || "";
  const parsed = safeParse(raw);
  if (!parsed || typeof parsed !== "object") return { created: [], updatedById: {}, deletedIds: [] };
  return {
    created: Array.isArray(parsed.created) ? parsed.created : [],
    updatedById: parsed.updatedById && typeof parsed.updatedById === "object" ? parsed.updatedById : {},
    deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
  };
}

function mergeDeputiesWithOverrides(base, overrides) {
  const created = Array.isArray(overrides?.created) ? overrides.created : [];
  const updatedById = overrides?.updatedById && typeof overrides.updatedById === "object" ? overrides.updatedById : {};
  const deletedIds = new Set(Array.isArray(overrides?.deletedIds) ? overrides.deletedIds.map(String) : []);

  const out = [];
  const seen = new Set();

  for (const it of Array.isArray(base) ? base : []) {
    const id = String(it?.id ?? "");
    if (!id) continue;
    if (deletedIds.has(id)) continue;
    const override = updatedById[id];
    if (override) {
      // Умное слияние: сохраняем важные поля из базового объекта, если они отсутствуют в override
      const merged = { ...it, ...override };
      // Восстанавливаем фото, если оно было в базовом объекте, но отсутствует в override
      if (!override.photo && it.photo) {
        merged.photo = it.photo;
      }
      // Восстанавливаем изображение, если оно было в базовом объекте
      if (!override.image && it.image) {
        merged.image = it.image;
      }
      // Созывы из админки (override.convocationIds): в overrides могут быть "I"/"II"/"III"/"IV" или числа 1–4
      const rawIds = Array.isArray(override.convocationIds) ? override.convocationIds : [];
      if (rawIds.length > 0) {
        const canonical = (cid) => {
          const s = String(cid).trim().toUpperCase();
          if (["I", "II", "III", "IV", "V", "VI", "VII", "VIII"].includes(s)) return s;
          return mapOldSiteConvocationIdToCanonical(cid);
        };
        const resolved = [...new Set(rawIds.map(canonical).filter(Boolean))];
        if (resolved.length > 0) {
          merged.convocation = primaryConvocation(resolved);
          merged.convocationNumber = merged.convocation;
          merged.convocations = resolved;
        }
      }
      out.push(merged);
    } else {
      out.push(it);
    }
    seen.add(id);
  }

  for (const it of created) {
    const id = String(it?.id ?? "");
    if (!id) continue;
    if (deletedIds.has(id)) continue;
    if (seen.has(id)) continue;
    out.push(it);
    seen.add(id);
  }

  return out;
}

function joinApiBase(path) {
  const p = String(path || "");
  if (!p) return "";
  // Keep browser-managed URLs intact
  if (/^(data|blob):/i.test(p)) return p;
  // already absolute: try to convert file URLs to same-origin to avoid CORP/CORS blocks
  if (/^https?:\/\//i.test(p)) {
    try {
      const u = new URL(p);
      const isFileLike =
        u.pathname.startsWith("/files") ||
        u.pathname.startsWith("/uploads") ||
        u.pathname.startsWith("/media");
      if (typeof window !== "undefined" && window.location && isFileLike) {
        // If resource is cross-origin, prefer same-origin path (expects reverse proxy in prod / vite proxy in dev)
        if (u.origin !== window.location.origin) {
          return u.pathname + u.search + u.hash;
        }
      }
    } catch {
      // ignore url parse errors
    }
    return p;
  }
  const base = String(API_BASE_URL || "").replace(/\/+$/, "");
  if (!base) return p;
  if (p.startsWith("/")) return `${base}${p}`;
  return `${base}/${p}`;
}

function firstFileLink(maybeFile) {
  if (!maybeFile) return "";
  // Possible shapes:
  // - { link }
  // - { file: { link } }
  // - { id } or { file: { id } } (backend may expose only id)
  const link =
    maybeFile?.link || maybeFile?.url || maybeFile?.file?.link || maybeFile?.file?.url || "";
  if (link) return joinApiBase(String(link));
  // Проверяем все возможные варианты ID (imageId, photoId, avatarId и т.д.)
  const id =
    maybeFile?.id ||
    maybeFile?.file?.id ||
    maybeFile?.imageId ||
    maybeFile?.image_id ||
    maybeFile?.photoId ||
    maybeFile?.photo_id ||
    maybeFile?.avatarId ||
    maybeFile?.avatar_id;
  if (!id) return "";
  return joinApiBase(`/files/v2/${String(id)}`);
}

function firstImageLink(images) {
  if (!Array.isArray(images) || !images.length) return "";
  return firstFileLink(images[0]);
}

function allImageLinks(images) {
  if (!Array.isArray(images) || !images.length) return [];
  return images.map((img) => firstFileLink(img)).filter((url) => url && url.trim());
}

function sliderImageUrl(image) {
  if (!image) return "";
  if (typeof image === "string") {
    const value = image.trim();
    return value.startsWith("/") || /^(https?:|data:|blob:)/i.test(value)
      ? value
      : joinApiBase(`/files/v2/${value}`);
  }
  return firstFileLink(image);
}

function sliderGalleryLinks(slide) {
  const gallery = Array.isArray(slide?.gallery)
    ? slide.gallery
    : Array.isArray(slide?.images)
      ? slide.images
      : [];
  return [...new Set(gallery.map(sliderImageUrl).filter(Boolean))];
}

function ensureUniqueIds(items) {
  const seen = new Set();
  return (Array.isArray(items) ? items : []).map((item, idx) => {
    const base =
      String(item?.id ?? item?._id ?? "").trim() ||
      `${String(item?.date || "").trim()}-${String(item?.title || "").trim()}-${idx}`;
    let id = base;
    let n = 1;
    while (seen.has(id)) {
      n += 1;
      id = `${base}-${n}`;
    }
    seen.add(id);
    return { ...item, id };
  });
}

const _jsonCache = new Map();
const JSON_CACHE_TTL = 60_000; // 1 minute cache for static JSON files

async function fetchJson(path) {
  const key = String(path || "");
  const now = Date.now();
  const cached = _jsonCache.get(key);
  if (cached && (now - cached.ts) < JSON_CACHE_TTL) {
    return cached.data;
  }
  try {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error("Failed " + path);
    const data = await res.json();
    _jsonCache.set(key, { ts: now, data });
    return data;
  } catch (e) {
    if (env.DEV) {
      console.warn("Data load error", path, e);
    }
    // Return stale cache on error if available
    if (cached?.data) return cached.data;
    return [];
  }
}

function normalizeLocaleKey(v) {
  return String(v || "").trim().toLowerCase();
}

function normalizeNewsDateKey(raw) {
  if (raw === undefined || raw === null) return "";
  if (typeof raw === "number") {
    const d = new Date(raw);
    return isNaN(d.getTime()) ? "" : d.toISOString();
  }
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^\d{10,13}$/.test(s)) {
    const ms = s.length === 10 ? Number(s) * 1000 : Number(s);
    const d = new Date(ms);
    return isNaN(d.getTime()) ? "" : d.toISOString();
  }
  // allow "YYYY-MM-DD" and ISO strings as-is
  return s;
}

function pickNewsKey(n) {
  const key =
    pick(
      n?.newsId,
      n?.news_id,
      n?.parentId,
      n?.parent_id,
      n?.entityId,
      n?.entity_id,
      n?.slug,
      n?.newsSlug,
      n?.news_slug
    ) || "";
  if (String(key).trim()) return `news:${String(key).trim()}`;

  const date = normalizeNewsDateKey(pick(n?.publishedAt, n?.published_at, n?.createdAt, n?.created_at));
  const category =
    pick(n?.category?.name, n?.category, n?.category_name) || "";
  const contentArr = Array.isArray(n?.content) ? n.content : [];
  const ru =
    contentArr.find((c) => normalizeLocaleKey(c?.locale || c?.lang) === "ru") ||
    contentArr[0] ||
    null;
  const title = String(ru?.title || n?.title || "").trim();

  // fallback: stable key by visible fields (works when backend flattens joins and returns per-language/per-file rows)
  return `news:${normalizeLocaleKey(title)}|${normalizeLocaleKey(category)}|${normalizeLocaleKey(date)}`;
}

function mergeApiNewsRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const byKey = new Map();

  for (const n of list) {
    const k = pickNewsKey(n);
    if (!k) continue;
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, n);
      continue;
    }

    // Merge common join-duplication shapes: content + images/gallery + coverImage
    const merged = {
      ...prev,
      ...n,
      content: (() => {
        const a = Array.isArray(prev.content) ? prev.content : [];
        const b = Array.isArray(n.content) ? n.content : [];
        const out = [];
        const seen = new Set();
        for (const c of [...a, ...b]) {
          if (!c || typeof c !== "object") continue;
          const lk = normalizeLocaleKey(c.locale || c.lang || "");
          const ck = lk || Math.random().toString(36).slice(2);
          if (seen.has(ck)) continue;
          seen.add(ck);
          out.push(c);
        }
        return out.length ? out : (a.length ? a : b);
      })(),
      images: (() => {
        const a = Array.isArray(prev.images) ? prev.images : [];
        const b = Array.isArray(n.images) ? n.images : [];
        return [...a, ...b];
      })(),
      gallery: (() => {
        const a = Array.isArray(prev.gallery) ? prev.gallery : [];
        const b = Array.isArray(n.gallery) ? n.gallery : [];
        return [...a, ...b];
      })(),
      coverImage: prev.coverImage || n.coverImage,
    };
    byKey.set(k, merged);
  }

  return Array.from(byKey.values());
}

function normalizeStringList(list) {
  const items = Array.isArray(list) ? list : [];
  const normalized = items
    .map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") return item.name || item.title || item.label || String(item);
      return String(item || "");
    })
    .map((s) => String(s || "").trim())
    .filter((s) => s);
  return Array.from(new Set(normalized));
}

function normalizeDeputyItem(d) {
  const toText = (v) => {
    if (v === undefined || v === null) return "";
    if (typeof v === "string") return v.trim();
    if (typeof v === "object") return String(v?.name || v?.title || v?.label || "").trim();
    return String(v).trim();
  };
  if (!d || typeof d !== "object") return d;
  
  // Проверяем все возможные источники фото
  const photoSources = [];
  if (d.photo) photoSources.push(d.photo);
  if (d.image?.link) photoSources.push(d.image.link);
  if (d.image?.url) photoSources.push(d.image.url);
  if (d.photoUrl) photoSources.push(d.photoUrl);
  if (d.photo_url) photoSources.push(d.photo_url);
  if (d.previewPictureUrl) photoSources.push(d.previewPictureUrl);
  if (d.IE_PREVIEW_PICTURE) photoSources.push(d.IE_PREVIEW_PICTURE);

  // Если прямых URL нет, пробуем собрать URL по идентификатору файла (как в Government.jsx / normalizeApiDeputyForDetail)
  if (!photoSources.length) {
    const mediaId =
      d.imageId ||
      d.image_id ||
      d.photoId ||
      d.photo_id ||
      d.avatarId ||
      d.avatar_id ||
      d.image?.id ||
      d.image?.imageId ||
      d.image?.image_id;
    if (mediaId) {
      photoSources.push(`/files/v2/${String(mediaId).trim()}`);
    }
  }

  // Нормализуем фото, чтобы оно всегда было полным URL
  const photoRaw =
    photoSources.length > 0
      ? photoSources[0]
      : (d.photo || (d.image && d.image.link) || "");
  const photo = normalizePhotoUrl(photoRaw);

  const { _convocationFromApi, ...rest } = d;
  return {
    ...rest,
    id: String(d.id ?? d._id ?? d.personId ?? ""),
    photo: photo, // Гарантируем нормализованное фото
    faction: toText(d.faction),
    district: toText(d.district),
    convocation: toText(d.convocation),
    // Гарантируем наличие contacts объекта
    contacts: d.contacts || {},
    // Гарантируем наличие address
    address: d.address || "",
  };
}

function normalizePersonName(s) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function normalizeCommitteeTitle(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function committeeConvocationKey(committee) {
  const relation = getCommitteeConvocation(committee);
  return getConvocationNumber(relation) || String(getCommitteeConvocationId(committee) ?? "");
}

function mergeCommitteesPreferApi(apiList, staticList) {
  const api = Array.isArray(apiList) ? apiList : [];
  const fallback = Array.isArray(staticList) ? staticList : [];
  const out = api.map((c) => ({ ...c }));
  const byId = new Map();
  const byNameAndConvocation = new Map();
  const apiByName = new Map();

  for (const c of out) {
    const id = String(c?.id ?? "");
    if (id) byId.set(id, c);
    const nameKey = normalizeCommitteeTitle(c?.title || c?.name || c?.label || c?.description);
    const convocationKey = committeeConvocationKey(c);
    if (nameKey) {
      const nameEntries = apiByName.get(nameKey) || [];
      nameEntries.push({ committee: c, convocationKey });
      apiByName.set(nameKey, nameEntries);
    }
    if (nameKey && convocationKey) {
      byNameAndConvocation.set(`${nameKey}|${convocationKey}`, c);
    }
  }

  for (const c of fallback) {
    const id = String(c?.id ?? "");
    const nameKey = normalizeCommitteeTitle(c?.title || c?.name || c?.label || c?.description);
    const convocationKey = committeeConvocationKey(c);
    const target =
      (id && byId.get(id)) ||
      (nameKey && convocationKey
        ? byNameAndConvocation.get(`${nameKey}|${convocationKey}`)
        : null);
    const hiddenByInactiveApi = (apiByName.get(nameKey) || []).some(
      ({ committee, convocationKey: apiConvocationKey }) =>
        normalizeBool(committee?.isActive ?? committee?.is_active, true) === false &&
        (!convocationKey || !apiConvocationKey || convocationKey === apiConvocationKey)
    );
    if (hiddenByInactiveApi) continue;
    if (target) {
      if (!Object.hasOwn(target, "title") && c?.title) target.title = c.title;
      if (!Object.hasOwn(target, "name") && c?.name) target.name = c.name;
      if (!Object.hasOwn(target, "description") && c?.description) target.description = c.description;
      if (!Array.isArray(target.members) && Array.isArray(c?.members)) target.members = c.members;
      if (!Array.isArray(target.staff) && Array.isArray(c?.staff)) target.staff = c.staff;
      if (!Object.hasOwn(target, "convocation") && c?.convocation) target.convocation = c.convocation;
      if (!Object.hasOwn(target, "plans") && Array.isArray(c?.plans)) target.plans = c.plans;
      if (!Object.hasOwn(target, "activities") && Array.isArray(c?.activities)) target.activities = c.activities;
      continue;
    }
    out.push(c);
  }

  return out;
}

// Пустая база намеренно: ссылки остаются относительными (/upload/...), их отдаёт
// тот же nginx, что и сайт (локально — vite-прокси на старый сайт).
const KHURAL_UPLOAD_BASE = "";

/** Вспомогательная функция для кодирования сегмента пути */
function encodePathSegment(segment) {
  const raw = String(segment || "");
  try {
    // Декодируем несколько раз на случай множественного кодирования
    let decoded = raw;
    for (let i = 0; i < 3; i++) {
      try {
        const next = decodeURIComponent(decoded);
        if (next === decoded) break;
        decoded = next;
      } catch {
        break;
      }
    }
    return encodeURIComponent(decoded);
  } catch {
    return encodeURIComponent(raw);
  }
}

/** Кодирует pathname URL, правильно обрабатывая каждый сегмент */
function encodeUrlPathname(pathname) {
  return String(pathname || "")
    .split("/")
    .map((seg) => (seg === "" ? "" : encodePathSegment(seg)))
    .join("/");
}

/** Преобразует путь фото в URL того же домена (относительный /upload/...) */
function normalizePhotoUrl(pic) {
  if (!pic) return "";
  const s = String(pic).trim();
  if (!s || s === "undefined" || s === "null") return "";
  
  // Если уже полный URL, проверяем, не является ли он путем через другой домен для /upload/
  if (/^https?:\/\//i.test(s) || s.startsWith("//")) {
    // Если это URL содержит /upload/iblock/ или /upload/, преобразуем в khural.rtyva.ru и кодируем
    if (s.includes("/upload/iblock/") || s.includes("/upload/")) {
      try {
        const url = new URL(s);
        if (url.pathname.startsWith("/upload/")) {
          const encodedPath = encodeUrlPathname(url.pathname);
          return `${KHURAL_UPLOAD_BASE}${encodedPath}${url.search}${url.hash}`;
        }
      } catch {
        // Если не удалось распарсить, извлекаем путь вручную
        const uploadMatch = s.match(/(\/upload\/iblock\/[^\s"']*)/i) || s.match(/(\/upload\/[^\s"']*)/i);
        if (uploadMatch) {
          const encodedPath = encodeUrlPathname(uploadMatch[1]);
          return `${KHURAL_UPLOAD_BASE}${encodedPath}`;
        }
      }
    }
    // Ссылки на наш/старый домен срезаем в относительный путь — отдаёт тот же nginx
    if (/^https?:\/\/khural\.(?:yurta|rtyva)\.site/i.test(s)) {
      try {
        const url = new URL(s);
        return encodeUrlPathname(url.pathname) + url.search + url.hash;
      } catch {
        return s;
      }
    }
    return s;
  }
  
  // Если путь начинается с /upload/ или upload/, преобразуем в полный URL
  if (s.startsWith("/upload/") || s.startsWith("upload/")) {
    const path = s.startsWith("/") ? s : `/${s}`;
    const encodedPath = encodeUrlPathname(path);
    return `${KHURAL_UPLOAD_BASE}${encodedPath}`;
  }

  // Если путь содержит /upload/iblock/ где-то внутри, извлекаем его
  // Учитываем пробелы в имени файла (например, "019  3х4.jpg")
  const uploadMatch =
        s.match(/(\/upload\/iblock\/[^"']*?\.(?:jpe?g|png|gif|pdf|docx|doc|xlsx|xls|rtf|txt))/i) ||
        s.match(/(\/upload\/[^"']*?\.(?:jpe?g|png|gif|pdf|docx|doc|xlsx|xls|rtf|txt))/i);
  if (uploadMatch) {
    const encodedPath = encodeUrlPathname(uploadMatch[1]);
    return `${KHURAL_UPLOAD_BASE}${encodedPath}`;
  }

  // Для других путей добавляем / если нужно
  return s.startsWith("/") ? s : `/${s}`;
}

/** Извлекает телефон из текста (например, из IE_PREVIEW_TEXT) */
function extractPhoneFromText(text) {
  if (!text) return "";
  // Убираем HTML entities и теги
  const cleanText = text.replace(/&nbsp;/g, " ").replace(/<[^>]*>/g, " ");
  // Ищем паттерны типа "тел. +7(39422) - 21632", "тел. 8-983-590-99-97", "тел: 8-923-263-75-53"
  // Сначала ищем после "тел." или "тел:"
  const telMatch = cleanText.match(/тел[.:]\s*([+\d\s\-(),]+)/i);
  if (telMatch) {
    // Берем первый номер телефона (до запятой или конца строки)
    const phones = telMatch[1].split(",")[0].trim();
    // Очищаем от лишних пробелов и символов
    const phone = phones.replace(/\s+/g, "").replace(/[^\d+\-()]/g, "");
    if (phone.length >= 8) return phone;
  }
  // Если не нашли через "тел.", ищем любой номер телефона
  const phonePattern = /(\+?\d[\d\s\-()]{8,})/g;
  const match = cleanText.match(phonePattern);
  if (match) {
    const phone = match[0].replace(/\s+/g, "").replace(/[^\d+\-()]/g, "");
    if (phone.length >= 8) return phone;
  }
  return "";
}

/** Извлекает email из текста */
function extractEmailFromText(text) {
  if (!text) return "";
  const emailPattern = /[\w.-]+@[\w.-]+\.\w+/gi;
  const match = text.match(emailPattern);
  return match ? match[0] : "";
}

/** Проверяет, что текст reception — биография (не график приёма). В карточках показываем только адрес/время. */
function isReceptionBiography(raw) {
  const text =
    typeof raw === "string"
      ? raw
      : raw && typeof raw === "object" && typeof raw.notes === "string"
        ? raw.notes
        : "";
  const plain = String(text || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  return (
    plain.length > 150 ||
    /родился|родилась|окончил|окончила|работал|работала|награды|награжден|избран|назначен/i.test(plain)
  );
}

/** Для карточек: должность только если короткая, иначе пусто (покажем «Депутат»). Не подставлять биографию/образование. */
function positionForCard(val) {
  const s = typeof val === "string" ? val : (val && (val?.name || val?.title || val?.label) ? String(val.name || val.title || val.label) : "");
  const plain = String(s || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  if (!plain || plain.length > 80) return "";
  if (
    /родился|родилась|окончил|окончила|работал|работала|награды|награжден|избран|назначен|образование/i.test(plain)
  )
    return "";
  return plain;
}

function normalizeConvocationText(raw) {
  const s = String(raw || "").replace(/\u00A0/g, " ").trim();
  if (!s) return "";
  const cleaned = s
    .replace(/\(.*?\)/g, " ")
    .replace(/архив/gi, " ")
    .replace(/созыв(а|ы)?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  const roman = cleaned.match(/\b([IVX]{1,8})\b/i);
  if (roman) return roman[1].toUpperCase();
  const num = cleaned.match(/\b(\d{1,2})\b/);
  if (num) return num[1];
  const ordMap = {
    первый: "I",
    второй: "II",
    третий: "III",
    четвертый: "IV",
    пятый: "V",
    шестой: "VI",
    седьмой: "VII",
    восьмой: "VIII",
    девятый: "IX",
    десятый: "X",
  };
  const ordKey = cleaned.toLowerCase().replace(/ё/g, "е");
  if (ordMap[ordKey]) return ordMap[ordKey];
  return cleaned;
}

/** Извлекает поля из одной записи (deputaty.json или deputaty_vseh_sozyvov.json) */
function parsePersonInfoRow(row) {
  const id = row?.IE_ID ?? row?.IE_XML_ID;
  if (id == null) return null;
  const name = String(row?.IE_NAME ?? "").trim();
  if (!name) return null;
  const pic = String(row?.IE_PREVIEW_PICTURE ?? "").trim();
  const bio = String(row?.IE_DETAIL_TEXT ?? "").trim();
  const preview = String(row?.IE_PREVIEW_TEXT ?? "").trim();
  // Телефон может быть в IP_PROP8 или в IE_PREVIEW_TEXT
  const phoneFromProp = String(row?.IP_PROP8 ?? "").trim();
  const phoneFromText = extractPhoneFromText(preview);
  const phone = phoneFromProp || phoneFromText || "";
  // Email может быть в IP_PROP9 или в IE_PREVIEW_TEXT
  const emailFromProp = String(row?.IP_PROP9 ?? "").trim();
  const emailFromText = extractEmailFromText(preview);
  const email = emailFromProp || emailFromText || "";
  const convPrimary = normalizeConvocationText(row?.IP_PROP15);
  const convGroup = normalizeConvocationText(row?.IC_GROUP0 || row?.IC_GROUP1 || row?.IC_GROUP2);
  const conv = convPrimary || convGroup;
  const pos = String(row?.IP_PROP22 ?? "").trim();
  const pos128 = String(row?.IP_PROP128 ?? "").trim();
  const pos132 = String(row?.IP_PROP132 ?? "").trim();
  const position = pos || pos128 || pos132 || "";
  return {
    ieId: String(id),
    name,
    photo: normalizePhotoUrl(pic),
    bio: bio || "",
    reception: preview || "",
    phone: phone || "",
    email: email || "",
    convocation: conv || "",
    position: position || "",
  };
}

/** Выбирает «главный» созыв для депутата: IV > III > II > I, затем остальные по убыванию. */
function primaryConvocation(convocations) {
  const order = ["IV", "III", "II", "I", "VIII", "VII", "VI", "V"];
  for (const c of order) {
    if (convocations.includes(c)) return c;
  }
  return convocations[0] || "";
}

/** Строит Map(нормализованное имя -> массив созывов ["I","II",...]) из deputy_convocation_mapping.json. */
function buildConvocationByNormalizedName(mapping) {
  const map = new Map();
  if (!mapping || typeof mapping !== "object") return map;
  const order = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
  for (const conv of order) {
    const names = Array.isArray(mapping[conv]) ? mapping[conv] : [];
    for (const name of names) {
      const key = normalizePersonName(name);
      if (!key) continue;
      if (!map.has(key)) map.set(key, []);
      const arr = map.get(key);
      if (!arr.includes(conv)) arr.push(conv);
    }
  }
  for (const arr of map.values()) {
    arr.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  return map;
}

/** Добавляет созывы из канонического списка (deputy_convocation_mapping) по имени.
 * Созыв из API (выбранный в админке) остаётся главным, но сопоставленные созывы не теряются. */
function applyConvocationMapping(deputies, convocationByNormalizedName) {
  return deputies.map((d) => {
    const { _convocationFromApi, ...rest } = d;
    if (!convocationByNormalizedName || !convocationByNormalizedName.size) return rest;
    const key = normalizePersonName(d?.name ?? "");
    const mapped = key ? convocationByNormalizedName.get(key) : null;
    const existing = Array.isArray(d?.convocations)
      ? d.convocations
      : d?.convocation
        ? [d.convocation]
        : [];
    const merged = [...new Set([...existing, ...(mapped || [])].filter(Boolean))];
    if (!merged.length) return rest;
    const primary = d?.convocation || primaryConvocation(merged);
    return {
      ...rest,
      convocation: primary,
      convocationNumber: primary,
      convocations: merged,
    };
  });
}

/** Строит Map(нормализованное имя -> { photo, bio, convocation, convocations, ... }) из массива записей.
 * Для каждого человека собираются все созывы из всех строк (IC_GROUP0, IP_PROP15), как на старом сайте 83/84/223/442. */
function buildPersonInfoMap(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  const byIdRows = new Map();
  for (const row of arr) {
    const v = parsePersonInfoRow(row);
    if (!v) continue;
    if (!byIdRows.has(v.ieId)) byIdRows.set(v.ieId, []);
    byIdRows.get(v.ieId).push(v);
  }
  const byId = new Map();
  for (const [ieId, list] of byIdRows) {
    const base = list[0];
    const allConv = list
      .map((x) => x.convocation)
      .filter(Boolean);
    const canonical = [...new Set(
      allConv
        .map((c) => normalizeConvocationToCanonical(normalizeConvocationText(c)) || c)
        .filter(Boolean)
    )];
    const convocations = canonical.length ? canonical : (base.convocation ? [normalizeConvocationToCanonical(normalizeConvocationText(base.convocation)) || base.convocation] : []);
    const merged = {
      ...base,
      convocation: primaryConvocation(convocations) || base.convocation,
      convocations: convocations.length ? convocations : (base.convocation ? [base.convocation] : []),
    };
    byId.set(ieId, merged);
  }
  const byName = new Map();
  for (const v of byId.values()) {
    const n = normalizePersonName(v.name);
    if (!n) continue;
    if (!byName.has(n)) byName.set(n, v);
  }
  return { byName, byId };
}

/** Объединяет две персон-мапы по имени: base — база, overlay заполняет пустые поля */
function mergePersonInfoMaps(base, overlay) {
  const byName = new Map(base.byName);
  for (const [n, ov] of overlay.byName) {
    const cur = byName.get(n);
    if (!cur) {
      byName.set(n, { ...ov });
      continue;
    }
    const merged = { ...cur };
    if (!merged.photo && ov.photo) merged.photo = ov.photo;
    if (!merged.bio && ov.bio) merged.bio = ov.bio;
    if (!merged.reception && ov.reception) merged.reception = ov.reception;
    if (!merged.phone && ov.phone) merged.phone = ov.phone;
    if (!merged.email && ov.email) merged.email = ov.email;
    if (!merged.convocation && ov.convocation) merged.convocation = ov.convocation;
    if (Array.isArray(ov.convocations) && ov.convocations.length) {
      const combined = [...new Set([...(merged.convocations || []), ...ov.convocations])];
      merged.convocations = combined;
      if (!merged.convocation && ov.convocation) merged.convocation = ov.convocation;
    }
    if (!merged.position && ov.position) merged.position = ov.position;
    byName.set(n, merged);
  }
  const byId = new Map();
  for (const v of byName.values()) {
    byId.set(v.ieId, v);
  }
  return { byName, byId };
}

function enrichDeputyWithPersonInfo(dep, info) {
  if (!info || !dep) return dep;
  const out = { ...dep };
  // Гарантируем наличие contacts объекта
  if (!out.contacts) out.contacts = {};
  
          // Проверяем все возможные источники фото в dep (включая imageId)
          const depPhotoSources = [];
          if (out.photo) depPhotoSources.push(out.photo);
          if (out.image?.link) depPhotoSources.push(out.image.link);
          if (out.image?.url) depPhotoSources.push(out.image.url);
          if (out.photoUrl) depPhotoSources.push(out.photoUrl);
          if (out.photo_url) depPhotoSources.push(out.photo_url);
          if (out.previewPictureUrl) depPhotoSources.push(out.previewPictureUrl);
          if (out.IE_PREVIEW_PICTURE) depPhotoSources.push(out.IE_PREVIEW_PICTURE);

          // Если прямых URL нет, проверяем imageId из API
          if (!depPhotoSources.length) {
            const mediaId =
              out.imageId ||
              out.image_id ||
              out.photoId ||
              out.photo_id ||
              out.avatarId ||
              out.avatar_id ||
              out.image?.id ||
              out.image?.imageId ||
              out.image?.image_id;
            if (mediaId) {
              depPhotoSources.push(`/files/v2/${String(mediaId).trim()}`);
            }
          }
          
          // Проверяем, что фото действительно отсутствует (пустая строка или undefined/null)
          const currentPhoto = depPhotoSources.length > 0 
            ? String(depPhotoSources[0]).trim() 
            : String(out.photo || "").trim();
          const hasPhoto = currentPhoto !== "" && currentPhoto !== "undefined" && currentPhoto !== "null" && !currentPhoto.startsWith("http://localhost");
          
          // Проверяем фото из info
          const infoPhoto = String(info.photo || "").trim();
          const hasInfoPhoto = infoPhoto !== "" && infoPhoto !== "undefined" && infoPhoto !== "null";
          
          // Приоритет: если есть фото в dep (из API), используем его, иначе берем из info (из JSON)
          if (hasPhoto) {
            out.photo = normalizePhotoUrl(currentPhoto); // Нормализуем существующее фото
          } else if (hasInfoPhoto) {
            out.photo = normalizePhotoUrl(infoPhoto); // Нормализуем фото при добавлении из info
          } else {
            // Если фото нет нигде, убеждаемся, что поле пустое
            out.photo = "";
          }
  
  // Биография только из IE_DETAIL_TEXT, не из reception
  if (!out.bio && !out.biography && info.bio) {
    out.bio = info.bio;
    out.biography = info.bio;
  }
  
  // Reception (график приема) из IE_PREVIEW_TEXT, но только если это не биография
  const receptionPlain = String(info.reception || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  const isReceptionBiography = receptionPlain.length > 200 || 
    /родился|родилась|окончил|окончила|работал|работала|награды|награжден|избран|назначен/i.test(receptionPlain);
  if (!out.reception && info.reception && !isReceptionBiography) {
    out.reception = info.reception;
  }
  if (!out.receptionSchedule && info.reception && !isReceptionBiography) {
    out.receptionSchedule = info.reception;
  }
  
  // Извлекаем адрес из reception для карточек (если адрес еще не установлен)
  if (!out.address || String(out.address).trim() === "") {
    if (info.reception && !isReceptionBiography) {
      const addressMatch = receptionPlain.match(/(г\.\s*[^,\n]+(?:,\s*ул\.\s*[^,\n]+(?:,\s*д\.\s*\d+)?)?)/i);
      if (addressMatch) {
        out.address = addressMatch[1].trim();
      }
    }
  }
  
  // Контакты - добавляем только если их еще нет
  if (!out.contacts.phone && info.phone && String(info.phone).trim() !== "") {
    out.contacts = { ...out.contacts, phone: info.phone };
  }
  if (!out.contacts.email && info.email && String(info.email).trim() !== "") {
    out.contacts = { ...out.contacts, email: info.email };
  }
  
  // Созыв: не перезаписываем, если депутат уже пришёл с созывом из API (сохранён в админке)
  if (!dep._convocationFromApi) {
    const hasConvList = Array.isArray(info.convocations) && info.convocations.length > 0;
    const primaryConv = info.convocation && String(info.convocation).trim();
    if (hasConvList || primaryConv) {
      const canonList = hasConvList
        ? info.convocations.map((c) => normalizeConvocationToCanonical(normalizeConvocationText(c)) || c).filter(Boolean)
        : [];
      const list = canonList.length ? canonList : (primaryConv ? [normalizeConvocationToCanonical(normalizeConvocationText(primaryConv)) || primaryConv] : []);
      if (list.length) {
        out.convocations = list;
        const primary = primaryConvocation(list);
        out.convocation = primary;
        out.convocationNumber = primary;
      } else if (primaryConv) {
        const canon = normalizeConvocationToCanonical(normalizeConvocationText(primaryConv)) || primaryConv;
        out.convocation = canon;
        out.convocationNumber = canon;
        out.convocations = [canon];
      }
    }
  }
  if (!out.district && info.position) out.district = info.position;
  if (!out.position && info.position) out.position = info.position;
  
  return out;
}

/** Экспортируемая функция для обогащения депутата из JSON файлов (используется в Government.jsx и в админке) */
export async function enrichDeputyFromPersonInfo(dep) {
  if (!dep) return dep;
  const hasName = dep.name || dep.fullName || dep.full_name;
  if (!hasName && dep.externalId == null && dep.id == null) return dep;
  try {
    const [personInfoVseh, personInfoDeputaty] = await Promise.all([
      fetch("/persons_info/deputaty_vseh_sozyvov.json").then((r) => r.ok ? r.json() : []).catch(() => []),
      fetch("/persons_info/deputaty.json").then((r) => r.ok ? r.json() : []).catch(() => []),
    ]);
    const mapVseh = buildPersonInfoMap(personInfoVseh);
    const mapDep = buildPersonInfoMap(personInfoDeputaty);
    const personInfoMap = mergePersonInfoMaps(mapDep, mapVseh);
    // Поиск по IE_ID (externalId или id), затем по имени — как на странице «Депутаты»
    const byId = personInfoMap.byId || new Map();
    const byName = personInfoMap.byName || new Map();
    const idKey = String(dep.externalId ?? dep.id ?? "").trim();
    let info = idKey ? byId.get(idKey) : null;
    if (!info && hasName) {
      const name = dep.name || dep.fullName || dep.full_name;
      info = byName.get(normalizePersonName(name));
    }
    return enrichDeputyWithPersonInfo(dep, info);
  } catch (e) {
    if (env.DEV) {
      console.warn("Failed to enrich deputy from person info:", e);
    }
    return dep;
  }
}

function addMissingDeputiesFromPersonInfo(list, personInfoMap) {
  const { byName, byId } = personInfoMap;
  const existing = new Set((list || []).map((d) => normalizePersonName(d?.name ?? "")));
  const added = [];
  for (const v of byId.values()) {
    const n = normalizePersonName(v.name);
    if (!n || existing.has(n)) continue;
    existing.add(n);
    
    // Извлекаем адрес из reception, если это не биография
    const receptionPlain = String(v.reception || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
    const isReceptionBiography = receptionPlain.length > 200 || 
      /родился|родилась|окончил|окончила|работал|работала|награды|награжден|избран|назначен/i.test(receptionPlain);
    let address = "";
    if (!isReceptionBiography && receptionPlain) {
      const addressMatch = receptionPlain.match(/(г\.\s*[^,\n]+(?:,\s*ул\.\s*[^,\n]+(?:,\s*д\.\s*\d+)?)?)/i);
      if (addressMatch) {
        address = addressMatch[1].trim();
      }
    }
    
    added.push({
      id: `json-${v.ieId}`,
      name: v.name,
      photo: normalizePhotoUrl(v.photo || ""), // Нормализуем фото
      bio: v.bio || "",
      biography: v.bio || "",
      reception: !isReceptionBiography ? v.reception : "",
      receptionSchedule: !isReceptionBiography ? v.reception : "",
      convocation: v.convocation || "",
      district: v.position || "",
      position: v.position || "Депутат",
      address: address, // Добавляем адрес
      contacts: { phone: v.phone || "", email: v.email || "" },
    });
  }
  return [...(list || []), ...added];
}

function mergeSlidesWithOverrides(baseSlides, overrides) {
  const list = Array.isArray(baseSlides) ? baseSlides : [];
  const created = Array.isArray(overrides?.created) ? overrides.created : [];
  const updatedById =
    overrides?.updatedById && typeof overrides.updatedById === "object" ? overrides.updatedById : {};
  const deleted = new Set((overrides?.deletedIds || []).map((x) => String(x)));
  // NOTE: orderIds handled in code below (avoids babel ambiguity in older configs)
  const order = Array.isArray(overrides?.orderIds) ? overrides.orderIds.map(String) : [];
  const out = [];
  const seen = new Set();

  const pushSlide = (s) => {
    const id = String(s?.id ?? "").trim();
    if (!id) return;
    if (deleted.has(id)) return;
    if (seen.has(id)) return;
    const patchRaw = updatedById[id];
    // IMPORTANT: keep backward compatibility with older stored overrides that accidentally
    // overwrote `image` with empty string (which makes the slide disappear).
    const patch =
      patchRaw && typeof patchRaw === "object"
        ? (() => {
            const p = { ...patchRaw };
            if (
              Object.prototype.hasOwnProperty.call(p, "image") &&
              String(p.image || "").trim() === "" &&
              String(s?.image || "").trim() !== ""
            ) {
              delete p.image;
            }
            return p;
          })()
        : patchRaw;
    const merged = patch ? { ...s, ...(patch || {}), id } : { ...s, id };
    out.push(merged);
    seen.add(id);
  };

  list.forEach(pushSlide);
  created.forEach(pushSlide);

  // Apply explicit order if provided
  if (order.length) {
    const byId = new Map(out.map((s) => [String(s.id), s]));
    const ordered = [];
    const used = new Set();
    for (const id of order) {
      const it = byId.get(String(id));
      if (it) {
        ordered.push(it);
        used.add(String(id));
      }
    }
    for (const it of out) {
      if (!used.has(String(it.id))) ordered.push(it);
    }
    return ordered;
  }

  return out;
}

export default function DataProvider({ children, initialData = null }) {
  const { lang } = useI18n();
  const seeded = initialData || {};
  const hasSeededSlides = Array.isArray(seeded.slides) && seeded.slides.length > 0;
  const hasSeededNews = Array.isArray(seeded.news) && seeded.news.length > 0;
  const [slides, setSlides] = React.useState(() => (Array.isArray(seeded.slides) ? seeded.slides : []));
  const [news, setNews] = React.useState(() => (Array.isArray(seeded.news) ? seeded.news : []));
  const [events, setEvents] = React.useState([]);
  const [deputiesBase, setDeputiesBase] = React.useState([]);
  const [factions, setFactions] = React.useState([]);
  const [districts, setDistricts] = React.useState([]);
  const [convocations, setConvocations] = React.useState([]);
  const [councils, setCouncils] = React.useState([]);
  const [government, setGovernment] = React.useState([]);
  const [authorities, setAuthorities] = React.useState([]);
  const [documents, setDocuments] = React.useState([]);
  const [committees, setCommittees] = React.useState([]);
  const [aboutPages, setAboutPages] = React.useState([]);
  const [aboutStructure, setAboutStructure] = React.useState([]);
  const [loading, setLoading] = React.useState({
    slides: false,
    news: false,
    events: false,
    deputies: true,
    documents: false,
    structure: false,
    government: false,
    authorities: false,
    committees: false,
    about: false,
  });
  const [errors, setErrors] = React.useState({
    slides: null,
    news: null,
    events: null,
    deputies: null,
    documents: null,
    structure: null,
    government: null,
    authorities: null,
    committees: null,
    about: null,
  });
  const [reloadSeq, setReloadSeq] = React.useState(0);
  const [eventsReloadSeq, setEventsReloadSeq] = React.useState(0);
  const eventsRetryScheduledRef = React.useRef(false);
  const eventsLastFetchRef = React.useRef(0);
  // localStorage-оверрайды читаем после гидратации: на сервере их нет,
  // иначе первый клиентский рендер расходится с SSR.
  const [deputiesOverrides, setDeputiesOverrides] = React.useState(() => ({
    created: [],
    updatedById: {},
    deletedIds: [],
  }));
  const [eventsOverrides, setEventsOverrides] = React.useState(() => ({
    created: [],
    updatedById: {},
    deletedIds: [],
  }));
  const [slidesOverrides, setSlidesOverrides] = React.useState(() => ({
    created: [],
    updatedById: {},
    deletedIds: [],
    orderIds: [],
  }));

  const markLoading = React.useCallback((key, value) => {
    setLoading((s) => ({ ...s, [key]: Boolean(value) }));
  }, []);
  const markError = React.useCallback((key, error) => {
    setErrors((s) => ({ ...s, [key]: error || null }));
  }, []);

  const reload = React.useCallback(() => {
    setReloadSeq((x) => x + 1);
  }, []);
  /** Обновить только события календаря (без полной перезагрузки данных). Вызывать при открытии страницы календаря. */
  const reloadEvents = React.useCallback(() => {
    setEventsReloadSeq((x) => x + 1);
  }, []);

  // ── Ленивая загрузка всех документов ─────────────────────────────────────────
  // Раньше полный список документов (~4900 записей, ~49 запросов) грузился при
  // монтировании приложения на каждой странице. Теперь — только по запросу
  // потребителей, которым нужен весь список (DocsPage, SearchModal, Committee):
  // они вызывают ensureDocuments(). Страница /documents использует серверную
  // пагинацию и полный список не грузит.
  const documentsStateRef = React.useRef({ status: "idle", promise: null }); // idle | loading | loaded
  const ensureDocuments = React.useCallback((opts = {}) => {
    const { force = false } = opts;
    const state = documentsStateRef.current;
    if (!force && (state.status === "loaded" || state.status === "loading")) {
      return state.promise || Promise.resolve([]);
    }
    markLoading("documents", true);
    markError("documents", null);
    const promise = (async () => {
      try {
        // Документы из API бэкенда (/api/documents) — единый источник правды.
        const apiDocs = await DocumentsApi.listAllPublished().catch(() => []);
        const docs = (Array.isArray(apiDocs) ? apiDocs : [])
          .filter((d) => d && d.title)
          .map((d) => {
            const categoryName =
              typeof d.category === "string"
                ? d.category
                : d.category?.name || d.category?.title || "";
            const metadata =
              d.metadata && typeof d.metadata === "object" && !Array.isArray(d.metadata)
                ? d.metadata
                : {};
            const fileId = d.pdfFile?.id || d.pdfFileId || metadata.fileId || "";
            // Prefer the file imported into the current backend over legacy URLs.
            const fileUrl = getDocumentFileUrl(d) || (fileId ? `/files/v2/${fileId}` : "");
            return {
              id: d.id,
              title: String(d.title || "").trim(),
              desc: String(d.content || "").trim(),
              date: d.publishedAt || d.createdAt || metadata.date || metadata.year || "",
              number: d.number ? String(d.number) : "",
              category: categoryName,
              categoryId: d.category?.id ?? null,
              type: d.type,
              url: fileUrl ? normalizeFilesUrl(fileUrl) : "",
              fileId,
              committeeId: d.committeeId ?? metadata.committeeId ?? null,
              committeeIds: Array.isArray(d.committeeIds)
                ? d.committeeIds
                : Array.isArray(metadata.committeeIds)
                  ? metadata.committeeIds
                  : undefined,
              committeeName: d.committeeName ?? metadata.committeeName ?? "",
              convocationId: d.convocationId ?? metadata.convocationId ?? null,
              reportCategory: d.reportCategory ?? metadata.reportCategory ?? metadata.category ?? "",
              metadata,
            };
          });

        if (docs.length > 0) {
          setDocuments(docs);
          documentsStateRef.current = { status: "loaded", promise };
          return docs;
        }
        throw new Error("API вернул пустой список документов");
      } catch (e) {
        markError("documents", e);
        // Fallback: локальные выгрузки (могут быть неполными)
        try {
          const [zakonyData, zakony2Data, postamovleniyaData] = await Promise.all([
            fetchJson("/persons_doc/zakony.json").catch(() => []),
            fetchJson("/persons_doc/zakony2.json").catch(() => []),
            fetchJson("/persons_doc/postamovleniya_VH.json").catch(() => []),
          ]);
          const parseZakonyDoc = (row) => {
            if (!row || !row.IE_NAME) return null;
            const fileUrl = String(row.IP_PROP28 || "").trim();
            if (!fileUrl) return null;
            const url = normalizeFilesUrl(fileUrl.startsWith("http") ? fileUrl : `/upload/${fileUrl.replace(/^\/?upload\//i, "")}`);
            if (!url) return null;
            return {
              id: `zakony-${row.IE_ID || row.IE_XML_ID || Math.random()}`,
              title: String(row.IE_NAME || "").trim(),
              desc: "",
              date: String(row.IP_PROP27 || "").trim(),
              number: String(row.IP_PROP26 || "").trim(),
              category: "Законы Республики Тыва",
              type: "law",
              url,
            };
          };
          const parsePostamovleniyaDoc = (row) => {
            if (!row || !row.IE_NAME) return null;
            const fileUrl = String(row.IP_PROP59 || "").trim();
            if (!fileUrl) return null;
            const url = normalizeFilesUrl(fileUrl.startsWith("http") ? fileUrl : `/upload/${fileUrl.replace(/^\/?upload\//i, "")}`);
            if (!url) return null;
            return {
              id: `postamovleniya-${row.IE_ID || row.IE_XML_ID || Math.random()}`,
              title: String(row.IE_NAME || "").trim(),
              desc: "",
              date: String(row.IP_PROP58 || "").trim(),
              number: String(row.IP_PROP57 || "").trim(),
              category: "Постановления ВХ РТ",
              type: "resolution",
              url,
            };
          };
          const docs = [
            ...(Array.isArray(zakonyData) ? zakonyData : []).map(parseZakonyDoc).filter(Boolean),
            ...(Array.isArray(zakony2Data) ? zakony2Data : []).map(parseZakonyDoc).filter(Boolean),
            ...(Array.isArray(postamovleniyaData) ? postamovleniyaData : []).map(parsePostamovleniyaDoc).filter(Boolean),
          ];
          setDocuments(docs);
          documentsStateRef.current = { status: "loaded", promise };
          return docs;
        } catch (fallbackError) {
          setDocuments([]);
          documentsStateRef.current = { status: "idle", promise: null };
          return [];
        }
      } finally {
        markLoading("documents", false);
      }
    })();
    documentsStateRef.current = { status: "loading", promise };
    return promise;
  }, [markLoading, markError]);

  // Данные грузим только после гидратации. Иначе обновление loading-флагов
  // в эффекте провайдера успевает произойти до гидратации дочернего дерева
  // и React сообщает о несовпадении SSR/клиента.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    // После гидратации подхватываем локальные правки админки (localStorage).
    setDeputiesOverrides(readDeputiesOverrides());
    setEventsOverrides(readEventsOverrides());
    setSlidesOverrides(readSliderOverrides());
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!mounted) return;
    // Try API for slider first, fallback to local JSON
    (async () => {
      // Слайдер уже отрисован сервером — не перезапрашиваем при первом рендере.
      if (hasSeededSlides && reloadSeq === 0) return;
      markLoading("slides", true);
      markError("slides", null);
      const apiSlides = await SliderApi.list({ all: false }).catch(() => null);
      if (Array.isArray(apiSlides)) {
        // If API returns empty array, use code defaults (public/data/slides.json) for now.
        if (apiSlides.length === 0) {
          const local = await fetchJson("/data/slides.json").catch(() => []);
          const mappedLocal = (Array.isArray(local) ? local : [])
            .slice(0, 5)
            .map((s, i) => ({
              id: String(s?.id ?? `imp-${i + 1}`),
              title: String(s?.title || ""),
              desc: String(s?.desc ?? s?.description ?? ""),
              titleTy: String(s?.titleTy ?? s?.title_ty ?? ""),
              descTy: String(s?.descTy ?? s?.descriptionTy ?? ""),
              link: String(s?.link || s?.url || s?.href || "/news"),
              image: String(s?.image || ""),
              images: Array.isArray(s?.images) ? s.images.map(String).filter(Boolean) : [],
              isActive: true,
              order: i + 1,
            }));
          setSlides(mappedLocal);
        } else {
          const mapped = apiSlides
            .filter((s) => s) // keep even inactive; we'll filter after overrides
            .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
            .map((s) => {
              // Локализация как у новостей: content[] с locale "ru" / "ty" / "tyv"
              const contentArr = Array.isArray(s.content) ? s.content : [];
              const ru =
                contentArr.find((c) => normalizeLocaleKey(c?.locale || c?.lang) === "ru") ||
                contentArr[0] ||
                null;
              const tyv =
                contentArr.find((c) => normalizeLocaleKey(c?.locale || c?.lang) === "tyv") ||
                contentArr.find((c) => normalizeLocaleKey(c?.locale || c?.lang) === "ty") ||
                null;
              const title = String(ru?.title ?? s.title ?? "").trim();
              const desc = String(
                pick(ru?.description, ru?.desc, ru?.content, s.desc, s.description, s.subtitle) ||
                  ""
              ).trim();
              const titleTy = String(
                tyv?.title ?? s.titleTy ?? s.title_ty ?? ""
              ).trim();
              const descTy = String(
                pick(
                  tyv?.description,
                  tyv?.desc,
                  tyv?.content,
                  s.descTy,
                  s.descriptionTy,
                  s.description_ty
                ) || ""
              ).trim();
              const link = pick(s.buttonLink, s.link, s.url, s.href) || "";
              const image = sliderImageUrl(s.coverImage || s.image || s.imageId || s.image_id);
              const images = sliderGalleryLinks(s);
              return {
                id: String(s.id ?? ""),
                title: title || s.title || "",
                desc: desc || pick(s.desc, s.description, s.subtitle) || "",
                titleTy: titleTy || s.titleTy || "",
                descTy: descTy || pick(s.descTy, s.descriptionTy) || "",
                link: link || "/news",
                image,
                images,
                isActive: s.isActive !== false,
                order: Number(s.order || 0),
              };
            });
          setSlides(mapped);
        }
      } else {
        fetchJson("/data/slides.json")
          .then((arr) => setSlides((Array.isArray(arr) ? arr : []).slice(0, 5)))
          .catch((e) => markError("slides", e));
      }
      markLoading("slides", false);
    })();
    // Новости берём только из API (админки), без локальных мок-данных
    (async () => {
      // Первые новости пришли с сервера (SSR) — обновим их при reload().
      if (hasSeededNews && reloadSeq === 0) return;
      markLoading("news", true);
      markError("news", null);
      // Добавляем timestamp для обхода кэша при перезагрузке
      const cacheBuster = reloadSeq > 0 ? `?t=${Date.now()}` : "";
      const apiNewsRaw = await tryApiFetch(`/news${cacheBuster}`, {
        auth: false,
      });

      const apiNewsArr = Array.isArray(apiNewsRaw)
        ? apiNewsRaw
        : Array.isArray(apiNewsRaw?.items)
          ? apiNewsRaw.items
          : Array.isArray(apiNewsRaw?.data?.items)
            ? apiNewsRaw.data.items
            : null;

      const mappedApi = Array.isArray(apiNewsArr)
        ? mergeApiNewsRows(apiNewsArr).map((n) => {
            // Backend returns localized content array; admin sends { locale }, older backends may use { lang }.
            const ru =
              (Array.isArray(n.content) &&
                n.content.find((c) => normalizeLocaleKey(c?.locale || c?.lang) === "ru")) ||
              (Array.isArray(n.content) ? n.content[0] : null) ||
              null;
            const tyv =
              (Array.isArray(n.content) &&
                n.content.find((c) => normalizeLocaleKey(c?.locale || c?.lang) === "tyv")) ||
              null;

            // Извлекаем данные из локализованного контента (RU и TY)
            const title = String(ru?.title || n.title || "").trim();
            const excerpt = String(
              ru?.shortDescription ||
                ru?.description ||
                n.shortDescription ||
                n.description ||
                ""
            ).trim();
            const contentHtml = String(
              ru?.content ||
              n.contentHtml ||
              n.contentText ||
              ""
            ).trim();
            const titleTy = String(tyv?.title || "").trim();
            const excerptTy = String(tyv?.shortDescription || tyv?.description || "").trim();
            const contentHtmlTy = String(tyv?.content || "").trim();

            // Логируем для отладки, если данные пустые
            if (!title && !excerpt && !contentHtml) {
              console.warn("News item with empty content:", {
                id: n.id,
                hasContentArray: Array.isArray(n.content),
                contentArrayLength: Array.isArray(n.content) ? n.content.length : 0,
                ruContent: ru,
                rawNews: n,
              });
            }

            const img = firstImageLink(n.images || n.gallery) || firstFileLink(n.coverImage);
            // Collect all images: gallery first, then images, then coverImage if not already included
            const allImages = [
              ...allImageLinks(n.gallery || []),
              ...allImageLinks(n.images || []),
            ];
            const coverImg = firstFileLink(n.coverImage);
            if (coverImg && !allImages.includes(coverImg)) {
              allImages.unshift(coverImg); // Put cover image first
            }

            // Обрабатываем дату публикации
            const rawDate = pick(n.publishedAt, n.published_at, n.createdAt, n.created_at);
            let dateStr = normalizeNewsDateKey(rawDate);
            // Если дата не установлена или невалидна, используем дату создания или текущую дату
            if (!dateStr || dateStr === "1970-01-01T00:00:00.000Z") {
              const createdAt = pick(n.createdAt, n.created_at);
              dateStr = normalizeNewsDateKey(createdAt);
              if (!dateStr || dateStr === "1970-01-01T00:00:00.000Z") {
                dateStr = new Date().toISOString();
              }
            }

            const dedupKey = pickNewsKey(n);
            const id = String(
              pick(
                n.id,
                n._id,
                n.newsId,
                n.news_id,
                n.parentId,
                n.parent_id,
                dedupKey
              ) || Math.random().toString(36).slice(2)
            );

            return {
              id,
              title,
              titleTy: titleTy || undefined,
              excerpt,
              excerptTy: excerptTy || undefined,
              contentHtml: contentHtml || "",
              contentHtmlTy: contentHtmlTy || undefined,
              category: pick(n?.category?.name, n.category, n.category_name) || "Новости",
              date: dateStr,
              content: [],
              image: img, // Keep for backward compatibility
              images: allImages, // All images for carousel
            };
          })
        : [];

      const deleted = new Set((readNewsOverrides()?.deletedIds || []).map(String));
      const filtered = mappedApi.filter((n) => !deleted.has(String(n?.id ?? "")));
      setNews(ensureUniqueIds(filtered));
      markLoading("news", false);
    })();
    // Try API for persons first, fallback to local JSON
    (async () => {
      markLoading("deputies", true);
      markError("deputies", null);
      const [personInfoVseh, personInfoDeputaty, convocationMappingRaw] = await Promise.all([
        fetchJson("/persons_info/deputaty_vseh_sozyvov.json").catch(() => []),
        fetchJson("/persons_info/deputaty.json").catch(() => []),
        fetchJson("/data/deputy_convocation_mapping.json").catch(() => ({})),
      ]);
      const mapVseh = buildPersonInfoMap(personInfoVseh);
      const mapDep = buildPersonInfoMap(personInfoDeputaty);
      const personInfoMap = mergePersonInfoMaps(mapDep, mapVseh);
      const convocationByNormalizedName = buildConvocationByNormalizedName(convocationMappingRaw);

      // Список созывов для подстановки названия по convocationId (фильтр по созывам должен находить всех депутатов)
      const convocationsList = await ConvocationsApi.list({ activeOnly: false }).catch(() => []);
      const resolveConvocationFromId = (p, list) => {
        const cid =
          p?.convocationId ??
          p?.convocation_id ??
          p?.convocationComittees?.id ??
          p?.convocation?.id ??
          (Array.isArray(p?.convocationIds) && p.convocationIds[0]) ??
          (Array.isArray(p?.convocation_ids) && p.convocation_ids?.[0]);
        if (cid == null || cid === "") return "";
        const idStr = String(cid);
        const oldMapped = mapOldSiteConvocationIdToCanonical(cid);
        if (oldMapped) return oldMapped;
        const found = (list || []).find(
          (c) => String(c?.id) === idStr || String(c?.number) === idStr
        );
        if (!found) return "";
        const name = found?.name ?? found?.number ?? "";
        return normalizeConvocationText(name) || String(name).trim();
      };

      try {
        const apiPersons = await tryApiFetch("/persons", { auth: false });
        if (Array.isArray(apiPersons) && apiPersons.length) {
        // Merge rich profile fields from local JSON (bio/laws/schedule/etc)
        const localDeps = await fetchJson("/data/deputies.json");
        const localByExternalId = new Map((localDeps || []).map((d) => [String(d.id ?? ""), d]));
        const localByName = new Map();
        (Array.isArray(localDeps) ? localDeps : []).forEach((d) => {
          const key = normalizePersonName(d?.name ?? "");
          if (!key) return;
          if (!localByName.has(key)) localByName.set(key, d);
        });

        const personInfoById = personInfoMap.byId || new Map();
        const personInfoByName = personInfoMap.byName || new Map();
        // Тип структуры и роль депутата храним в настройках сайта (в API Person их нет).
        // Пробуем оба варианта публичного URL, как в SectionStructureApi.
        const structureRolesRaw =
          (await tryApiFetch(`/settings/public/${DEPUTY_STRUCTURE_ROLES_SETTINGS_KEY}`, {
            auth: false,
          }).catch(() => null)) ??
          (await tryApiFetch(`/public/settings/${DEPUTY_STRUCTURE_ROLES_SETTINGS_KEY}`, {
            auth: false,
          }).catch(() => null));
        const structureRolesById = parseDeputyStructureRoles(structureRolesRaw);
        const mapped = apiPersons.map((p) => {
          const externalKey = p?.externalId ? String(p.externalId) : "";
          const apiNameRaw = pick(p.fullName, p.full_name, p.name) || "";
          const local = externalKey ? localByExternalId.get(externalKey) : null;
          const localByNameMatch =
            !local && apiNameRaw ? localByName.get(normalizePersonName(apiNameRaw)) : null;
          const localResolved = local || localByNameMatch || null;
          // Созыв: приоритет у API (сохранённый в админке), затем persons_info, затем локальные данные
          const personInfo = externalKey ? personInfoById.get(externalKey) : null
            || (apiNameRaw ? personInfoByName.get(normalizePersonName(apiNameRaw)) : null);
          const convocationFromPersonInfo = personInfo?.convocation
            ? normalizeConvocationToCanonical(normalizeConvocationText(personInfo.convocation)) || String(personInfo.convocation).trim()
            : "";
          const apiConvocationIds = Array.isArray(p.convocationIds) ? p.convocationIds : (Array.isArray(p.convocation_ids) ? p.convocation_ids : []);
          // API возвращает convocations как массив объектов {id, name} — извлекаем числовые id
          const apiConvObjectIds = Array.isArray(p.convocations)
            ? p.convocations.map((c) => c?.id).filter((id) => id != null)
            : [];
          // Объединяем оба источника: convocationIds (числа) и convocations[].id
          const allApiConvIds = [...new Set([...apiConvocationIds, ...apiConvObjectIds])];
          // Сначала проверенные ID из справочника, затем имя созыва из API — так работают
          // и новые созывы, которых ещё нет в жёстко заданной карте ID.
          const resolvedFromApi = (allApiConvIds.length > 0)
            ? [...new Set(allApiConvIds
                .map((cid) => mapOldSiteConvocationIdToCanonical(cid) || resolveConvocationFromId({ convocationId: cid }, convocationsList))
                .filter(Boolean))]
            : [];
          const convocationFromApi = resolvedFromApi.length > 0 ? primaryConvocation(resolvedFromApi) : "";
          const hasConvocationFromApi = convocationFromApi !== "";

          // IMPORTANT: keep id as STRING to match URLSearchParams id (Government.jsx uses ===)
          const id = String(p.id ?? p.personId ?? Math.random().toString(36).slice(2));

          return {
            ...(localResolved || {}),
            id,
            externalId: externalKey || (localResolved?.id ? String(localResolved.id) : undefined),
            name: apiNameRaw || localResolved?.name || "",
            // PersonDetail expects "position" field for deputy; в карточках не показываем длинный текст/биографию
            position: (() => {
              const apiVal = pick(p.description, p.role) || "";
              const val = apiVal || localResolved?.position || "";
              const str = typeof val === "string" ? val : (val?.name || val?.title || String(val || ""));
              return positionForCard(str) || (str.length <= 80 ? str : "");
            })(),
            // Биография - из API или локальных данных.
            // В API биография хранится в поле description, поэтому используем его
            // как fallback: иначе на страницах фракций не определяется партийная
            // принадлежность депутата (см. getFactionsFromBio).
            bio:
              pick(p.biography, p.bio, p.description) ||
              localResolved?.bio ||
              localResolved?.biography ||
              "",
            biography:
              pick(p.biography, p.bio, p.description) ||
              localResolved?.biography ||
              localResolved?.bio ||
              "",
            district: (() => {
              const apiVal =
                pick(p.electoralDistrict, p.electoral_district) ||
                (Array.isArray(p.districts) && p.districts[0]?.name) ||
                p.city ||
                p.district ||
                "";
              const val = apiVal || localResolved?.district || "";
              const s = typeof val === "string" ? val : (val?.name || val?.title || String(val || ""));
              return String(s || "").trim();
            })(),
            faction: (() => {
              const apiVal =
                pick(p.faction, p.committee) ||
                (Array.isArray(p.factions) && p.factions[0]?.name) ||
                "";
              const val = apiVal || localResolved?.faction || "";
              const s = typeof val === "string" ? val : (val?.name || val?.title || String(val || ""));
              return String(s || "").trim();
            })(),
            // Созыв: сначала из API (админка), иначе из persons_info / локальных данных
            convocation: convocationFromApi || convocationFromPersonInfo || (() => {
              const val = localResolved?.convocation || "";
              const s = typeof val === "string" ? val : String(val || "").trim();
              if (!s) return "";
              return normalizeConvocationToCanonical(normalizeConvocationText(s) || s) || s;
            })(),
            convocationNumber: convocationFromApi || convocationFromPersonInfo || (() => {
              const val = localResolved?.convocationNumber || localResolved?.convocation || "";
              const str = typeof val === "string" ? val : String(val || "").trim();
              if (!str) return "";
              return normalizeConvocationToCanonical(normalizeConvocationText(str) || str) || str;
            })(),
            convocations: hasConvocationFromApi ? resolvedFromApi : (convocationFromPersonInfo ? [convocationFromPersonInfo] : undefined),
            _convocationFromApi: hasConvocationFromApi || undefined,
            reception: (() => {
              const raw =
                localResolved?.reception || pick(p.receptionSchedule, p.reception_schedule) || "";
              return isReceptionBiography(raw) ? "" : raw;
            })(),
            receptionSchedule: (() => {
              const raw =
                pick(p.receptionSchedule, p.reception_schedule) || localResolved?.receptionSchedule || "";
              return isReceptionBiography(raw) ? "" : raw;
            })(),
            address: (() => {
              const val = pick(p.address) || localResolved?.address || "";
              return typeof val === "string" ? val : String(val || "");
            })(),
            // Prefer stored image link, fallback to seeded photoUrl or old JSON photo
            // Важно: нормализуем каждый источник отдельно, чтобы не потерять фото
            photo: (() => {
              const imgLink = firstFileLink(p.image);
              const photoUrl = pick(p.photoUrl, p.photo_url, p.previewPictureUrl, p.IE_PREVIEW_PICTURE);
              const localPhoto = localResolved?.photo;
              const pPhoto = p.photo;

              // Если localResolved не найден, пробуем найти фото по имени через localByNameMatch
              const localByNameMatchForPhoto = !localResolved && apiNameRaw
                ? localByName.get(normalizePersonName(apiNameRaw))
                : null;
              const localPhotoByName = localByNameMatchForPhoto?.photo;

              // Пробуем каждый источник по очереди и нормализуем сразу
              let photo = "";
              if (imgLink && String(imgLink).trim() !== "" && String(imgLink).trim() !== "undefined" && String(imgLink).trim() !== "null") {
                photo = normalizePhotoUrl(imgLink);
              } else if (photoUrl && String(photoUrl).trim() !== "" && String(photoUrl).trim() !== "undefined" && String(photoUrl).trim() !== "null") {
                photo = normalizePhotoUrl(photoUrl);
              } else if (localPhoto && String(localPhoto).trim() !== "" && String(localPhoto).trim() !== "undefined" && String(localPhoto).trim() !== "null") {
                photo = normalizePhotoUrl(localPhoto);
              } else if (localPhotoByName && String(localPhotoByName).trim() !== "" && String(localPhotoByName).trim() !== "undefined" && String(localPhotoByName).trim() !== "null") {
                photo = normalizePhotoUrl(localPhotoByName);
              } else if (pPhoto && String(pPhoto).trim() !== "" && String(pPhoto).trim() !== "undefined" && String(pPhoto).trim() !== "null") {
                photo = normalizePhotoUrl(pPhoto);
              } else {
                // Если прямых URL нет, пробуем собрать URL по идентификатору файла из API
                const mediaId =
                  p.imageId ||
                  p.image_id ||
                  p.photoId ||
                  p.photo_id ||
                  p.avatarId ||
                  p.avatar_id ||
                  p.image?.id ||
                  p.image?.imageId ||
                  p.image?.image_id;
                if (mediaId) {
                  photo = normalizePhotoUrl(`/files/v2/${String(mediaId).trim()}`);
                }
              }

              return photo;
            })(),
            contacts: {
              phone:
                pick(p.phoneNumber, p.phone_number, p.phone) || localResolved?.contacts?.phone || "",
              email: p.email || localResolved?.contacts?.email || "",
            },
            // Законодательная деятельность - из API или локальных данных
            laws: Array.isArray(p.legislativeActivity)
              ? p.legislativeActivity
              : (Array.isArray(localResolved?.laws) ? localResolved.laws : []),
            legislativeActivity: Array.isArray(p.legislativeActivity)
              ? p.legislativeActivity
              : (Array.isArray(localResolved?.legislativeActivity) ? localResolved.legislativeActivity : []),
            // Сведения о доходах - из API или локальных данных
            incomeDocs: Array.isArray(p.incomeDeclarations)
              ? p.incomeDeclarations
              : (Array.isArray(localResolved?.incomeDocs) ? localResolved.incomeDocs : []),
            incomeDeclarations: Array.isArray(p.incomeDeclarations)
              ? p.incomeDeclarations
              : (Array.isArray(localResolved?.incomeDeclarations) ? localResolved.incomeDeclarations : []),
            // График приема - из API или локальных данных
            schedule: Array.isArray(p.receptionSchedule)
              ? p.receptionSchedule
              : (Array.isArray(localResolved?.schedule) ? localResolved.schedule : []),
            committeeIds: Array.isArray(p.committeeIds)
              ? p.committeeIds
              : (Array.isArray(localResolved?.committeeIds) ? localResolved.committeeIds : undefined),
            // Дополнительные поля
            structureType: (() => {
              const stored = structureRolesById[id] || {};
              const val =
                pick(p.structureType, p.structure_type) ||
                localResolved?.structureType ||
                stored.structureType ||
                "";
              return typeof val === "string" ? val : String(val || "");
            })(),
            role: (() => {
              const stored = structureRolesById[id] || {};
              const val = pick(p.role) || localResolved?.role || stored.role || "";
              return typeof val === "string" ? val : (val?.name || val?.title || String(val || ""));
            })(),
            structureSubdivision: (() => {
              const stored = structureRolesById[id] || {};
              const val =
                pick(p.structureSubdivision, p.structure_subdivision, p.subdivision, p.unit) ||
                localResolved?.structureSubdivision ||
                stored.subdivision ||
                "";
              return typeof val === "string" ? val : String(val || "");
            })(),
            // Сохраняем imageId и другие ID для последующей обработки
            imageId: p.imageId || p.image_id || p.image?.id || p.image?.imageId || p.image?.image_id || undefined,
            image_id: p.image_id || p.imageId || undefined,
            photoId: p.photoId || p.photo_id || undefined,
            photo_id: p.photo_id || p.photoId || undefined,
            avatarId: p.avatarId || p.avatar_id || undefined,
            avatar_id: p.avatar_id || p.avatarId || undefined,
            // Сохраняем объект image для доступа к вложенным полям
            image: p.image || undefined,
            // Считаем неактивного депутата завершившим полномочия, если API не сохранил отдельный флаг.
            mandateEnded:
              Boolean(p.mandateEnded ?? p.mandate_ended) ||
              p.isActive === false ||
              p.is_active === false,
            isDeceased: Boolean(p.isDeceased ?? p.is_deceased),
          };
        });
        const enriched = mapped.map((d) => {
          const info = personInfoMap.byName.get(normalizePersonName(d.name));
          const enrichedDep = enrichDeputyWithPersonInfo(d, info);
          // Гарантируем нормализацию фото после обогащения
          // Проверяем все возможные источники фото (включая imageId из API и info из persons_info)
          const photoSources = [];
          if (enrichedDep.photo) photoSources.push(enrichedDep.photo);
          if (enrichedDep.image?.link) photoSources.push(enrichedDep.image.link);
          if (enrichedDep.image?.url) photoSources.push(enrichedDep.image.url);
          if (enrichedDep.photoUrl) photoSources.push(enrichedDep.photoUrl);
          if (enrichedDep.photo_url) photoSources.push(enrichedDep.photo_url);
          if (enrichedDep.previewPictureUrl) photoSources.push(enrichedDep.previewPictureUrl);
          if (enrichedDep.IE_PREVIEW_PICTURE) photoSources.push(enrichedDep.IE_PREVIEW_PICTURE);
          // Добавляем фото из persons_info (info)
          if (info?.photo) photoSources.push(info.photo);

          // Если прямых URL нет, пробуем собрать URL по идентификатору файла (как в normalizeDeputyItem)
          if (!photoSources.length) {
            const mediaId =
              enrichedDep.imageId ||
              enrichedDep.image_id ||
              enrichedDep.photoId ||
              enrichedDep.photo_id ||
              enrichedDep.avatarId ||
              enrichedDep.avatar_id ||
              enrichedDep.image?.id ||
              enrichedDep.image?.imageId ||
              enrichedDep.image?.image_id ||
              d.imageId ||
              d.image_id ||
              d.photoId ||
              d.photo_id;
            if (mediaId) {
              photoSources.push(`/files/v2/${String(mediaId).trim()}`);
            }
          }

          if (photoSources.length > 0) {
            // Берем первое доступное фото и нормализуем
            const photoToUse = photoSources[0];
            if (photoToUse && String(photoToUse).trim() !== "" && String(photoToUse).trim() !== "undefined" && String(photoToUse).trim() !== "null") {
              enrichedDep.photo = normalizePhotoUrl(photoToUse);
            } else {
              enrichedDep.photo = "";
            }
          } else {
            enrichedDep.photo = "";
          }
          // Сохраняем imageId и другие ID для последующей обработки в normalizeDeputyItem
          if (!enrichedDep.imageId && !enrichedDep.image_id) {
            const mediaId =
              d.imageId ||
              d.image_id ||
              d.photoId ||
              d.photo_id ||
              d.avatarId ||
              d.avatar_id ||
              d.image?.id ||
              d.image?.imageId ||
              d.image?.image_id;
            if (mediaId) {
              enrichedDep.imageId = mediaId;
            }
          }
          return enrichedDep;
        });
        const withMissing = addMissingDeputiesFromPersonInfo(enriched, personInfoMap);
          const withConvocation = applyConvocationMapping(withMissing, convocationByNormalizedName);
          const next = withConvocation.map(normalizeDeputyItem);
          setDeputiesBase((prev) => (next.length > 0 ? next : prev));
          markLoading("deputies", false);
        } else {
          // API вернул пустой массив или невалидные данные - используем локальные данные
          const localDeps = await fetchJson("/data/deputies.json").catch(() => []);
          const base = Array.isArray(localDeps) ? localDeps : [];
          // Нормализуем фото и контакты из локальных данных перед обогащением
          const normalizedBase = base.map((d) => ({
            ...d,
            photo: normalizePhotoUrl(d?.photo || ""),
            contacts: d?.contacts || { phone: "", email: "" },
            address: d?.address || "",
          }));
          const enriched = normalizedBase.map((d) => {
            const info = personInfoMap.byName.get(normalizePersonName(d?.name ?? ""));
            return enrichDeputyWithPersonInfo(d, info);
          });
          const withMissing = addMissingDeputiesFromPersonInfo(enriched, personInfoMap);
          const withConvocation = applyConvocationMapping(withMissing, convocationByNormalizedName);
          const next = withConvocation.map(normalizeDeputyItem);
          setDeputiesBase((prev) => (next.length > 0 ? next : prev));
          markLoading("deputies", false);
        }
      } catch (e) {
        // API недоступен - используем локальные данные (логируем только в DEV)
        if (env.DEV) {
          console.warn("Persons API недоступен, используем локальные данные", e);
        }
        const localDeps = await fetchJson("/data/deputies.json").catch(() => []);
        const base = Array.isArray(localDeps) ? localDeps : [];
        // Нормализуем фото и контакты из локальных данных перед обогащением
        const normalizedBase = base.map((d) => ({
          ...d,
          photo: normalizePhotoUrl(d?.photo || ""),
          contacts: d?.contacts || { phone: "", email: "" },
          address: d?.address || "",
        }));
        const enriched = normalizedBase.map((d) => {
          const info = personInfoMap.byName.get(normalizePersonName(d?.name ?? ""));
          return enrichDeputyWithPersonInfo(d, info);
        });
        const withMissing = addMissingDeputiesFromPersonInfo(enriched, personInfoMap);
        const withConvocation = applyConvocationMapping(withMissing, convocationByNormalizedName);
        const next = withConvocation.map(normalizeDeputyItem);
        setDeputiesBase((prev) => (next.length > 0 ? next : prev));
        markLoading("deputies", false);
      }

      // Fetch filters from API if available
      const [apiFactions, apiDistricts, apiConvocations] = await Promise.all([
        tryApiFetch("/persons/factions/all", { auth: false }),
        tryApiFetch("/persons/districts/all", { auth: false }),
        tryApiFetch("/persons/convocations/all", { auth: false }),
      ]);
      if (Array.isArray(apiFactions) && apiFactions.length)
        setFactions(normalizeStringList(apiFactions));
      if (Array.isArray(apiDistricts) && apiDistricts.length)
        setDistricts(normalizeStringList(apiDistricts));
      if (Array.isArray(apiConvocations) && apiConvocations.length)
        setConvocations(normalizeStringList(apiConvocations));

      markLoading("deputies", false);
    })();

    // При reload() из админки обновляем документы, только если они уже были загружены ранее
    // (иначе документы остаются ленивыми и подгрузятся по первому ensureDocuments()).
    if (reloadSeq > 0 && documentsStateRef.current.status === "loaded") {
      ensureDocuments({ force: true });
    }

    // Structure-derived lists
    markLoading("structure", true);
    fetchJson("/data/structure.json")
      .then((s) => {
        // Merge only as fallback: don't let static structure.json override API-provided factions.
        setFactions((prev) => {
          const current = normalizeStringList(Array.isArray(prev) ? prev : []);
          if (current.length > 0) return current;
          return normalizeStringList([...(s?.factions || [])]);
        });
        setDistricts((prev) =>
          normalizeStringList([...(Array.isArray(prev) ? prev : []), ...(s?.districts || [])])
        );
        setConvocations((prev) =>
          normalizeStringList([...(Array.isArray(prev) ? prev : []), ...(s?.convocations || [])])
        );
        // Комиссии берём из commissionsOverrides + DEFAULT_COMMISSIONS_LIST, не из structure
        setCouncils(s.councils || []);
      })
      .catch((e) => markError("structure", e))
      .finally(() => markLoading("structure", false));

    markLoading("government", true);
    fetchJson("/data/government.json")
      .then(setGovernment)
      .catch((e) => markError("government", e))
      .finally(() => markLoading("government", false));

    markLoading("authorities", true);
    fetchJson("/data/authorities.json")
      .then(setAuthorities)
      .catch((e) => markError("authorities", e))
      .finally(() => markLoading("authorities", false));

    // Committees: единый источник данных для всех публичных страниц — API.
    markLoading("committees", true);
    (async () => {
      try {
        const apiCommittees = await CommitteesApi.list({ all: true }).catch(() => null);
        if (Array.isArray(apiCommittees)) {
          if (env.DEV) {
            console.log(
              "[DataContext] Комитеты загружены из API:",
              apiCommittees.length
            );
          }
          setCommittees(apiCommittees);
        } else {
          setCommittees([]);
        }
      } catch (e) {
        if (env.DEV) {
          console.error("[DataContext] Ошибка загрузки комитетов:", e);
        }
        markError("committees", e);
        setCommittees([]);
      } finally {
        markLoading("committees", false);
      }
    })();

    // About pages/structure are API-first (if backend filled), otherwise keep empty and use page fallbacks.
    (async () => {
      markLoading("about", true);
      markError("about", null);
      const [pages, structure] = await Promise.all([
        AboutApi.listPages({ locale: "ru" }).catch(() => null),
        AboutApi.listStructure().catch(() => null),
      ]);
      if (Array.isArray(pages)) setAboutPages(pages);
      if (Array.isArray(structure)) setAboutStructure(structure);
      markLoading("about", false);
    })();
  }, [reloadSeq, mounted]); // eslint-disable-line react-hooks/exhaustive-deps

  // Загрузка событий календаря: API — единый источник для всех устройств; при ошибке — fallback на JSON + overrides
  React.useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    // На первом монтировании не показываем скелетон: SSR уже отрисовал календарь,
    // а установка loading=true до гидрирации даёт hydration mismatch.
    if (reloadSeq > 0 || eventsReloadSeq > 0) markLoading("events", true);
    markError("events", null);
    eventsLastFetchRef.current = Date.now();
    // Без cache-buster: уникальный query обходил HTTP-кэш и выбивал rate-limit (429) на бэкенде.
    const listParams = lang === "ty" ? { lang: "tyv" } : { lang: "ru" };
    (async () => {
      let apiEvents = null;
      for (let attempt = 0; attempt < 2 && !cancelled; attempt++) {
        try {
          apiEvents = await EventsApi.list(listParams);
          break;
        } catch (e) {
          if (env.DEV && attempt === 0) {
            console.warn("Calendar API недоступен, повторная попытка…", e?.message || e);
          }
          if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
        }
      }
      if (cancelled) return;
      const arr = (() => {
        if (apiEvents === null) return null;
        if (Array.isArray(apiEvents)) return apiEvents;
        if (apiEvents?.items && Array.isArray(apiEvents.items)) return apiEvents.items;
        if (apiEvents?.data && Array.isArray(apiEvents.data)) return apiEvents.data;
        if (apiEvents?.events && Array.isArray(apiEvents.events)) return apiEvents.events;
        if (apiEvents?.data?.events && Array.isArray(apiEvents.data.events)) return apiEvents.data.events;
        if (apiEvents && typeof apiEvents === "object" && (apiEvents.id != null || apiEvents.title != null || apiEvents.startDate != null)) {
          return [apiEvents];
        }
        return null;
      })();
      if (arr !== null) {
        const toDateOnly = (val) => {
          if (val === undefined || val === null) return "";
          const s = String(val).trim();
          if (!s) return "";
          if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
          const dt = typeof val === "number" ? new Date(val) : new Date(s);
          return isNaN(dt.getTime()) ? "" : dt.toISOString().slice(0, 10);
        };
        const mapped = arr.map((e) => ({
          id: String(e.id ?? e.externalId ?? Math.random().toString(36).slice(2)),
          date: (() => {
            const d = pick(e.date, e.date_of_event);
            if (d != null && d !== "") return toDateOnly(d);
            const start = pick(e.startDate, e.start_date);
            if (start == null || start === "") return "";
            return toDateOnly(typeof start === "string" ? start : Number(start));
          })(),
          title: String(pick(e.title, e.event_title) || ""),
          titleTy: String(pick(e.titleTy, e.title_ty, e.event_title_ty) || ""),
          time: (() => {
            const t = pick(e.time, e.event_time);
            if (t) return String(t);
            const start = pick(e.startDate, e.start_date);
            if (!start) return "";
            const dt = typeof start === "string" ? new Date(start) : new Date(Number(start));
            if (isNaN(dt.getTime())) return "";
            return dt.toISOString().slice(11, 16);
          })(),
          place: String(pick(e.place, e.event_place, e.location) || ""),
          placeTy: String(pick(e.placeTy, e.place_ty, e.event_place_ty, e.locationTy) || ""),
          desc: String(pick(e.desc, e.description) || ""),
          descTy: String(pick(e.descTy, e.descriptionTy, e.description_ty, e.event_description_ty) || ""),
          isImportant: Boolean(
            pick(e.isImportant, e.is_important, e.important, e.featured, e.pinned, e.is_featured)
          ),
        }));
        setEvents(mergeEventsWithOverrides(mapped, readEventsOverrides()));
        markLoading("events", false);
        eventsRetryScheduledRef.current = false;
        return;
      }
      if (env.DEV) {
        console.warn("Calendar API недоступен, используем локальные данные. Проверьте VITE_API_BASE_URL.");
      }
      const retryApiLater = () => {
        if (cancelled || eventsRetryScheduledRef.current) return;
        eventsRetryScheduledRef.current = true;
        setTimeout(() => {
          setEventsReloadSeq((x) => x + 1);
        }, 2500);
      };
      fetchJson("/data/events.json")
        .then((arr) => {
          if (!cancelled) setEvents(mergeEventsWithOverrides(Array.isArray(arr) ? arr : [], readEventsOverrides()));
          retryApiLater();
        })
        .catch((e) => {
          if (!cancelled) {
            markError("events", e);
            setEvents(mergeEventsWithOverrides([], readEventsOverrides()));
          }
          retryApiLater();
        })
        .finally(() => {
          if (!cancelled) markLoading("events", false);
        });
    })();
    return () => { cancelled = true; };
  }, [reloadSeq, eventsReloadSeq, lang, mounted]); // eslint-disable-line react-hooks/exhaustive-deps

  // При возврате на вкладку — обновить события с бэкенда, но не чаще раза в EVENTS_TAB_REFRESH_MS,
  // иначе частые переключения вкладок создают шквал запросов и упираются в rate-limit (429)
  React.useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - eventsLastFetchRef.current < EVENTS_TAB_REFRESH_MS) return;
      setEventsReloadSeq((x) => x + 1);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  // Keep slider overrides in sync (admin writes them to localStorage and dispatches this event)
  React.useEffect(() => {
    const onLocal = () => setSlidesOverrides(readSliderOverrides());
    const onStorage = (e) => {
      if (e?.key === SLIDER_OVERRIDES_STORAGE_KEY) onLocal();
    };
    window.addEventListener(SLIDER_OVERRIDES_EVENT_NAME, onLocal);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SLIDER_OVERRIDES_EVENT_NAME, onLocal);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Keep events overrides in sync (admin writes them to localStorage and dispatches this event)
  React.useEffect(() => {
    const onLocal = () => setEventsOverrides(readEventsOverrides());
    window.addEventListener(EVENTS_OVERRIDES_EVENT_NAME, onLocal);
    window.addEventListener("storage", (e) => {
      if (e?.key === EVENTS_OVERRIDES_STORAGE_KEY) onLocal();
    });
    return () => {
      window.removeEventListener(EVENTS_OVERRIDES_EVENT_NAME, onLocal);
    };
  }, []);

  // Apply local "news deleted" overrides (admin can delete locally when API is unavailable)
  React.useEffect(() => {
    const apply = () => {
      const deleted = new Set((readNewsOverrides()?.deletedIds || []).map(String));
      if (!deleted.size) return;
      setNews((prev) =>
        (Array.isArray(prev) ? prev : []).filter((n) => !deleted.has(String(n?.id ?? "")))
      );
    };
    const onCustom = () => apply();
    const onStorage = (e) => {
      if (e?.key === NEWS_OVERRIDES_STORAGE_KEY) apply();
    };
    window.addEventListener(NEWS_OVERRIDES_EVENT_NAME, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(NEWS_OVERRIDES_EVENT_NAME, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Apply local "documents deleted" overrides (admin can delete locally when API is unavailable)
  React.useEffect(() => {
    const apply = () => {
      const deleted = new Set((readDocumentsOverrides()?.deletedIds || []).map(String));
      if (!deleted.size) return;
      setDocuments((prev) =>
        (Array.isArray(prev) ? prev : []).filter((d) => !deleted.has(String(d?.id ?? "")))
      );
    };
    const onCustom = () => apply();
    const onStorage = (e) => {
      if (e?.key === DOCUMENTS_OVERRIDES_STORAGE_KEY) apply();
    };
    window.addEventListener(DOCUMENTS_OVERRIDES_EVENT_NAME, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(DOCUMENTS_OVERRIDES_EVENT_NAME, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Keep deputies overrides in sync (admin writes them to localStorage and dispatches this event)
  React.useEffect(() => {
    const onLocal = () => setDeputiesOverrides(readDeputiesOverrides());
    window.addEventListener("khural:deputies-updated", onLocal);
    window.addEventListener("storage", onLocal);
    return () => {
      window.removeEventListener("khural:deputies-updated", onLocal);
      window.removeEventListener("storage", onLocal);
    };
  }, []);

  const commissions = React.useMemo(
    () => mergeCommissionsWithPages(DEFAULT_COMMISSIONS_LIST, aboutPages),
    [aboutPages]
  );

  const deputies = React.useMemo(() => {
    const base = mergeDeputiesWithOverrides(deputiesBase, deputiesOverrides);
    const govList = Array.isArray(government) ? government : [];
    if (govList.length === 0) return base;
    const byId = new Set(base.map((d) => String(d?.id ?? "")));
    const byName = new Set(base.map((d) => normalizePersonName(d?.name ?? "")));
    const fromGov = govList
      .filter(
        (g) =>
          g?.id &&
          g?.name &&
          !byId.has(String(g.id)) &&
          !byName.has(normalizePersonName(g.name))
      )
      .map((g) =>
        normalizeDeputyItem({
          id: g.id,
          name: g.name,
          position: g.role || "",
          photo: g.photo || "",
          contacts: { phone: g.phone || "", email: g.email || "" },
          address: g.address || "",
          district: "",
          faction: "",
          convocation: "",
          reception: g.reception || "",
          biography: g.bio || "",
          bio: g.bio || "",
        })
      );
    return base.length === 0 && fromGov.length === 0 ? base : [...base, ...fromGov];
  }, [deputiesBase, deputiesOverrides, government]);

  // Обогащаем списки фракций и округов из депутатов (поле + биография), как на странице «Депутаты» и в админке
  React.useEffect(() => {
    if (!Array.isArray(deputies) || deputies.length === 0) return;
    setFactions((prev) => buildFactionOptions(prev, deputies));
    setDistricts((prev) => buildDistrictOptions(prev, deputies));
  }, [deputies]);

  const eventsWithOverrides = React.useMemo(() => {
    return mergeEventsWithOverrides(events, eventsOverrides);
  }, [events, eventsOverrides]);

  const slidesWithOverrides = React.useMemo(() => {
    const merged = mergeSlidesWithOverrides(slides, slidesOverrides);
    return (Array.isArray(merged) ? merged : [])
      .filter((s) => s && s.isActive !== false)
      .filter((s) => String(s.title || "").trim() && String(s.image || "").trim())
      .slice(0, 5);
  }, [slides, slidesOverrides]);

  // Используем ref для loading и errors, чтобы они были доступны без ререндера
  const loadingRef = React.useRef(loading);
  const errorsRef = React.useRef(errors);
  loadingRef.current = loading;
  errorsRef.current = errors;
  
  const value = React.useMemo(
    () => ({
      slides: slidesWithOverrides,
      news,
      events: eventsWithOverrides,
      deputies,
      factions,
      districts,
      convocations,
      commissions,
      councils,
      government,
      authorities,
      documents,
      committees,
      aboutPages,
      aboutStructure,
      get loading() { return loadingRef.current; },
      get errors() { return errorsRef.current; },
      reload,
      reloadEvents,
      ensureDocuments,
      // Setters (for Admin)
      setSlides,
      setNews,
      setEvents,
      setDeputies: setDeputiesBase,
      setFactions,
      setDistricts,
      setConvocations,
      setCouncils,
      setGovernment,
      setAuthorities,
      setDocuments,
      setCommittees,
      setAboutPages,
      setAboutStructure,
    }),
    [
      slidesWithOverrides,
      news,
      eventsWithOverrides,
      deputies,
      factions,
      districts,
      convocations,
      commissions,
      councils,
      government,
      authorities,
      documents,
      committees,
      aboutPages,
      aboutStructure,
      // loading и errors намеренно НЕ в зависимостях - они обновляются через ref в value
      // reload НЕ меняется (useCallback с [])
      // Сеттеры НЕ нужны в зависимостях - они стабильны от React.useState
    ] // eslint-disable-line react-hooks/exhaustive-deps
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
