import { env } from "@/src/env.js";
// Simple API client with auth token support and JSON helpers
import { getConvocationNumber } from "../utils/convocationIdentity.js";

const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

function getConvocationOrdinal(value) {
  const roman = getConvocationNumber(value);
  if (roman) return roman;
  const candidates =
    value && typeof value === "object" ? [value.number, value.name, value.title, value.id] : [value];
  for (const candidate of candidates) {
    const match = String(candidate ?? "").trim().match(/^(?:созыв\s*)?(\d+)(?:\s*созыв)?$/i);
    const number = match ? Number(match[1]) : 0;
    if (number >= 1 && number <= ROMAN_NUMERALS.length) return ROMAN_NUMERALS[number - 1];
  }
  return "";
}

async function resolvePersonConvocationIds(person) {
  const input =
    person?.convocationIds !== undefined ? person.convocationIds : person?.convocation_ids;
  if (input === undefined) return person;
  if (!Array.isArray(input)) {
    throw new Error("Список созывов депутата должен быть массивом ID");
  }
  if (input.length === 0) {
    return { ...person, convocationIds: [], convocation_ids: [] };
  }

  const convocations = await ConvocationsApi.list({ activeOnly: false });
  const ids = input.map((value) => {
    const valueId = value && typeof value === "object" ? value.id : value;
    const exactMatch = convocations.find(
      (convocation) => String(convocation?.id ?? "") === String(valueId ?? "")
    );
    if (exactMatch?.id != null) return exactMatch.id;

    const ordinal = getConvocationOrdinal(value);
    const ordinalMatch = ordinal
      ? convocations.find((convocation) => getConvocationOrdinal(convocation) === ordinal)
      : null;
    if (ordinalMatch?.id != null) return ordinalMatch.id;
    throw new Error(`Созыв «${String(valueId ?? value)}» не найден в справочнике API`);
  });
  const uniqueIds = [...new Set(ids)];
  return { ...person, convocationIds: uniqueIds, convocation_ids: uniqueIds };
}

function normalizeBaseUrl(value) {
  if (!value) return "";
  const str = String(value).trim();
  // Strip wrapping quotes/backticks and trailing semicolons that sometimes get into env vars
  const cleaned = str.replace(/^[`'"]+/, "").replace(/[`'";]+$/, "").trim();
  // Нерезолвнутый плейсхолдер из index.html (%VITE_API_BASE_URL%) — считаем пустым,
  // иначе все запросы уходят на битый URL и «API пропадает».
  if (!cleaned || cleaned.includes("%VITE_") || cleaned === "undefined" || cleaned === "null") {
    return "";
  }
  return cleaned;
}

function resolveApiBaseUrl() {
  // Priority: window override → <meta name="api-base"> → Vite env → same-origin /api
  if (typeof window !== "undefined" && window.__API_BASE_URL__) {
    const normalized = normalizeBaseUrl(window.__API_BASE_URL__);
    if (normalized) return normalized;
  }

  if (typeof document !== "undefined") {
    const meta = document.querySelector('meta[name="api-base"]');
    const normalized = normalizeBaseUrl(meta?.content);
    if (normalized) return normalized;
  }

  const fromEnv = normalizeBaseUrl(env.VITE_API_BASE_URL);
  if (fromEnv) return fromEnv;

  // Same-origin /api: Vite proxy (dev) или nginx (prod). Не зависеть от пустого env.
  return "/api";
}

export const API_BASE_URL = resolveApiBaseUrl();
let translationBatchCooldownUntil = 0;
const translationBatchRequests = new Map();

/**
 * Persistent-кэш переводов Google (localStorage): при переходах между страницами
 * приложение перезагружается, и без кэша одни и те же тексты запрашивались бы заново,
 * что приводило к лавине запросов и блокировке IP (429 от Google).
 */
const GOOGLE_TRANSLATE_CACHE_KEY = "gtranslate_cache_v1";
const GOOGLE_TRANSLATE_CACHE_LIMIT = 4000;

function PublicApi_loadGoogleCache() {
  const cache = new Map();
  try {
    const raw = globalThis.localStorage?.getItem(GOOGLE_TRANSLATE_CACHE_KEY);
    if (raw) {
      const entries = JSON.parse(raw);
      if (Array.isArray(entries)) {
        for (const [key, value] of entries) cache.set(key, value);
      }
    }
  } catch {
    // localStorage недоступен/повреждён — работаем с пустым кэшем.
  }
  return cache;
}

let googleCacheSaveTimer = null;
function PublicApi_saveGoogleCache(cache) {
  // Уберегаемся от частых записей: сохраняем пачкой с задержкой.
  if (googleCacheSaveTimer) return;
  googleCacheSaveTimer = setTimeout(() => {
    googleCacheSaveTimer = null;
    try {
      let entries = Array.from(cache.entries());
      if (entries.length > GOOGLE_TRANSLATE_CACHE_LIMIT) {
        entries = entries.slice(entries.length - GOOGLE_TRANSLATE_CACHE_LIMIT);
      }
      globalThis.localStorage?.setItem(GOOGLE_TRANSLATE_CACHE_KEY, JSON.stringify(entries));
    } catch {
      // localStorage переполнен/недоступен — кэш остаётся только в памяти.
    }
  }, 2000);
}

/** Пересчитать базу на случай поздней подстановки window.__API_BASE_URL__ */
export function getApiBaseUrl() {
  return resolveApiBaseUrl() || API_BASE_URL || "/api";
}

// Календарь (события) использует тот же API, что и весь сайт — один бэкенд на всех устройствах и в админке
// Логируем базовый URL для отладки (только в DEV)
if (typeof window !== "undefined" && env.DEV) {
  console.log("API_BASE_URL (календарь, админка, весь сайт):", API_BASE_URL);
}

// Константы для хранения токенов в sessionStorage
const ACCESS_TOKEN_STORAGE_KEY = "access_token";
const REFRESH_TOKEN_STORAGE_KEY = "refresh_token";
const LEGACY_ACCESS_TOKEN_KEYS = ["token", "auth_token", "jwt"];

function unwrapApiPayload(payload) {
  // Many endpoints return plain JSON; some return { data, meta }.
  // Normalize by returning `data` when present.
  if (
    payload &&
    typeof payload === "object" &&
    Object.prototype.hasOwnProperty.call(payload, "data")
  ) {
    return payload.data;
  }
  return payload;
}

function normalizePageList(payload) {
  let value = payload;
  for (let depth = 0; depth < 4; depth += 1) {
    if (Array.isArray(value)) return value;
    if (!value || typeof value !== "object") return null;
    const list = value.items ?? value.results ?? value.pages ?? value.data;
    if (list === undefined) return null;
    value = list;
  }
  return Array.isArray(value) ? value : null;
}

function serializePageContent(content) {
  if (typeof content === "string") return content;
  if (content == null) return "";
  return JSON.stringify(content);
}

export function getAuthToken() {
  try {
    const direct = sessionStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
    if (direct) return direct;
    for (const k of LEGACY_ACCESS_TOKEN_KEYS) {
      const v = sessionStorage.getItem(k);
      if (v) return v;
    }
    return "";
  } catch {
    return "";
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
      // keep legacy key in sync for backward compatibility
      for (const k of LEGACY_ACCESS_TOKEN_KEYS) sessionStorage.setItem(k, token);
    } else {
      sessionStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
      for (const k of LEGACY_ACCESS_TOKEN_KEYS) sessionStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

export function getRefreshToken() {
  try {
    return sessionStorage.getItem(REFRESH_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setRefreshToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

let refreshInFlight = null;

export async function refreshAccessToken() {
  const refresh = getRefreshToken();
  if (!refresh) return null;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const url = getApiBaseUrl().replace(/\/+$/, "") + "/" + "auth/refresh";
    const headers = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    const access = getAuthToken();
    if (access) headers.Authorization = `Bearer ${access}`;
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ refresh }),
    });
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    const data = isJson ? await res.json().catch(() => null) : null;
    if (!res.ok) {
      const err = new Error(
        (data && (data.message || data.error)) || `Request failed: ${res.status}`
      );
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return unwrapApiPayload(data);
  })();

  try {
    const creds = await refreshInFlight;
    const access = creds?.access_token || creds?.accessToken || creds?.token || "";
    const nextRefresh = creds?.refresh_token || creds?.refreshToken || "";
    if (access) setAuthToken(access);
    if (nextRefresh) setRefreshToken(nextRefresh);
    return creds;
  } finally {
    refreshInFlight = null;
  }
}

export async function apiFetch(
  path,
  {
    method = "GET",
    body,
    headers,
    auth = true,
    retry = true,
    baseUrl: baseUrlOverride,
    timeout: timeoutMs,
    quiet = false,
    cacheMode = "default",
  } = {}
) {
  const baseUrl = normalizeBaseUrl(baseUrlOverride) || getApiBaseUrl();
  if (!baseUrl) {
    throw new Error("API base URL не настроен. Установите переменную окружения VITE_API_BASE_URL на Vercel.");
  }

  // Проверяем fallback только для основного API (не для calendar)
  if (!baseUrlOverride && typeof window !== "undefined" && baseUrl === window.location.origin) {
    const hostname = window.location.hostname;
    if (env.DEV && hostname !== "localhost" && hostname !== "127.0.0.1" && !hostname.includes("localhost")) {
      console.warn("⚠️ API base URL использует текущий домен как fallback.");
      console.warn("Если API находится на другом домене, установите переменную окружения VITE_API_BASE_URL на Vercel.");
    }
  }

  const url = baseUrl.replace(/\/+$/, "") + "/" + String(path).replace(/^\/+/, "");
  
  const finalHeaders = {
    Accept: "application/json",
    ...(body && !(typeof FormData !== "undefined" && body instanceof FormData)
      ? { "Content-Type": "application/json" }
      : {}),
    ...(headers || {}),
  };
  if (auth) {
    const token = getAuthToken();
    if (token) finalHeaders.Authorization = `Bearer ${token}`;
  }
  
  let res;
  let requestBody;
  if (body) {
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      requestBody = body;
    } else {
      try {
        requestBody = JSON.stringify(body);
      } catch (e) {
        const err = new Error(
          `Ошибка формирования запроса: данные содержат несериализуемые объекты (например, объект редактора). ` +
            `Проверьте поля формы. Технически: ${e?.message || String(e)}`
        );
        err.serializationError = true;
        throw err;
      }
    }
  }

  const controller = timeoutMs > 0 ? new AbortController() : null;
  const timeoutId = controller && timeoutMs > 0
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  const fetchOptions = {
    method,
    headers: finalHeaders,
    body: body ? requestBody : undefined,
    cache: cacheMode,
    ...(controller ? { signal: controller.signal } : {}),
  };

  try {
    res = await fetch(url, fetchOptions);
  } catch (networkError) {
    if (timeoutId != null) clearTimeout(timeoutId);
    const err = new Error(
      networkError?.name === "AbortError"
        ? `Превышено время ожидания ответа (${timeoutMs / 1000} с). Попробуйте снова.`
        : `Не удалось подключиться к API: ${networkError.message}. Проверьте, что VITE_API_BASE_URL настроен правильно.`
    );
    err.status = 0;
    err.networkError = true;
    throw err;
  } finally {
    if (timeoutId != null) clearTimeout(timeoutId);
  }
  
  if (res.status === 204) {
    return unwrapApiPayload(null);
  }
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const data = isJson ? await res.json().catch(() => null) : null;
  
  if (!res.ok) {
    // 429 Too Many Requests — коротко подождать и повторить (иначе «API пропадает» под нагрузкой)
    if (res.status === 429 && retry) {
      const retryAfterRaw = res.headers.get("retry-after");
      const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
      const delayMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(retryAfterSec * 1000, 5000)
        : 800;
      await new Promise((r) => setTimeout(r, delayMs));
      return apiFetch(path, {
        method,
        body,
        headers,
        auth,
        retry: false,
        baseUrl: baseUrlOverride,
        timeout: timeoutMs,
        cacheMode,
      });
    }

    if (res.status === 401 && auth && retry) {
      const refreshed = await refreshAccessToken().catch(() => null);
      const nextAccess =
        refreshed?.access_token || refreshed?.accessToken || refreshed?.token || "";
      if (nextAccess) {
        return apiFetch(path, {
          method,
          body,
          headers,
          auth,
          retry: false,
          baseUrl: baseUrlOverride,
          timeout: timeoutMs,
          quiet,
          cacheMode,
        });
      }
      // refresh failed => clear tokens and trigger logout
      setAuthToken("");
      setRefreshToken("");
      // Dispatch event to notify AuthContext about token expiration
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("auth:token-expired"));
      }
    }
    
    // Улучшенные сообщения об ошибках
    let errorMessage = `Request failed: ${res.status}`;
    if (res.status === 405) {
      errorMessage = `Метод не разрешен (405). Возможно, неправильный endpoint или метод запроса. API URL: ${url}`;
    } else if (res.status === 404) {
      errorMessage = `Endpoint не найден (404). Проверьте правильность URL API.`;
    } else if (res.status === 409) {
      if (Array.isArray(data?.message)) {
        errorMessage = data.message.join(", ");
      } else if (typeof data?.message === "string") {
        errorMessage = data.message;
      } else {
        errorMessage = "Пользователь с такими данными уже существует (409).";
      }
    } else if (res.status === 401) {
      errorMessage = data?.message || data?.error || "Токен авторизации истек. Пожалуйста, войдите заново.";
    } else if (res.status === 400) {
      // Детальная обработка ошибок валидации (только в DEV)
      if (env.DEV && !quiet) {
        console.error(`[API] 400 Bad Request для ${method} ${url}`);
        console.error(`[API] Request body:`, body ? JSON.stringify(body, null, 2) : "нет тела");
        console.error(`[API] Response data:`, data);
      }
      
      if (Array.isArray(data?.message)) {
        // Сообщение - массив ошибок (например: ["Неверный email или пароль"])
        errorMessage = data.message.join(", ");
      } else if (data?.message) {
        errorMessage = `Ошибка валидации: ${data.message}`;
      } else if (data?.error) {
        errorMessage = `Ошибка валидации: ${data.error}`;
      } else if (Array.isArray(data?.errors)) {
        const errorsList = data.errors.map(e => e.message || e).join(", ");
        errorMessage = `Ошибки валидации: ${errorsList}`;
      } else if (typeof data === "string") {
        errorMessage = `Ошибка валидации: ${data}`;
      } else {
        errorMessage = `Ошибка валидации (400). Проверьте формат отправляемых данных.`;
      }
    } else if (data && (data.message || data.error)) {
      errorMessage = data.message || data.error;
    }
    
    const err = new Error(errorMessage);
    err.status = res.status;
    err.data = data;
    err.url = url;
    throw err;
  }
  return unwrapApiPayload(data);
}

export async function apiFetchText(path, { method = "GET", headers, auth = true } = {}) {
  const base = getApiBaseUrl();
  if (!base) {
    throw new Error("VITE_API_BASE_URL is not configured");
  }
  const url = base.replace(/\/+$/, "") + "/" + String(path).replace(/^\/+/, "");
  const finalHeaders = {
    Accept: "text/plain,text/markdown,*/*",
    ...(headers || {}),
  };
  if (auth) {
    const token = getAuthToken();
    if (token) finalHeaders.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { method, headers: finalHeaders });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    const err = new Error(text || `Request failed: ${res.status}`);
    err.status = res.status;
    err.data = text;
    throw err;
  }
  return text;
}

export async function tryApiFetch(path, options) {
  try {
    return await apiFetch(path, options);
  } catch {
    // Тихо игнорируем ошибки - эта функция для оптимистичных запросов
    return null;
  }
}

export const UsersApi = {
  async find({ id, email, phone, many = true } = {}) {
    const params = new URLSearchParams();
    if (id != null && id !== "") params.set("id", String(id));
    if (email) params.set("email", String(email));
    if (phone) params.set("phone", String(phone));
    params.set("many", String(many));
    const qs = params.toString();
    return apiFetch(`/user/find${qs ? `?${qs}` : ""}`, { method: "GET", auth: true });
  },
  async create(payload) {
    return apiFetch("/user", { method: "POST", body: payload, auth: true });
  },
  // Смена роли пользователя (только для admin/deputy). role: "admin" | "news_editor" | ...
  async updateRole(id, role) {
    return apiFetch(`/user/${encodeURIComponent(id)}/role`, {
      method: "PATCH",
      body: { role },
      auth: true,
    });
  },
  async me() {
    return AuthApi.me();
  },
};

export const AuthApi = {
  async register(user) {
    // Some deployments expose only POST /user; others have /auth/register.
    // Prefer /user to avoid 404 spam, fallback to /auth/register.
    try {
      return await apiFetch("/user", {
        method: "POST",
        body: user,
        auth: false,
      });
    } catch (e) {
      // Only fallback when the endpoint truly doesn't exist / method not allowed.
      // For real business/validation errors (409 conflict, 400 validation, etc) we MUST surface the original error.
      if (e?.status !== 404 && e?.status !== 405) throw e;
      return apiFetch("/auth/register", {
        method: "POST",
        body: user,
        auth: false,
      });
    }
  },
  async loginWithPassword({ email, password }) {
    // Бэкенд: /auth/login ожидает { phone } (только для логина по телефону),
    // а /auth/login/password ожидает { email, password } — это основной путь.
    return apiFetch("/auth/login/password", {
      method: "POST",
      body: { email, password },
      auth: false,
    });
  },
  async refresh(refresh) {
    return apiFetch("/auth/refresh", {
      method: "POST",
      body: { refresh },
      auth: true,
    });
  },
  async me() {
    // Normalize "current user" endpoint across backends
    // 1) Newer backends: GET /user/me
    // 2) Older spec in docs: GET /auth/profile
    // 3) Legacy: GET /user
    try {
      return await apiFetch("/user/me", { method: "GET", auth: true });
    } catch {
      try {
        return await apiFetch("/auth/profile", { method: "GET", auth: true });
      } catch {
        return apiFetch("/user", { method: "GET", auth: true });
      }
    }
  },
  async updateProfile(data) {
    // Update current user profile
    // Try PATCH /user/me first, then fallback to PATCH /user
    try {
      return await apiFetch("/user/me", { method: "PATCH", body: data, auth: true });
    } catch {
      try {
        return await apiFetch("/user", { method: "PATCH", body: data, auth: true });
      } catch {
        return apiFetch("/auth/profile", { method: "PATCH", body: data, auth: true });
      }
    }
  },
};

export const PublicApi = {
  async listPersons() {
    return apiFetch("/persons", { method: "GET", auth: false });
  },
  async listNews() {
    return apiFetch("/news", { method: "GET", auth: false });
  },
  /** Перевод не должен блокировать интерфейс надолго; при проблемах используем fallback. */
  TRANSLATION_TIMEOUT_MS: 20000,

  /** Кэш ответов Google Translate (память + localStorage), чтобы не повторять запросы. */
  _googleTranslateCache: PublicApi_loadGoogleCache(),
  /** Когда gtx-эндпоинт заблокировал запросы (429 / «Sorry») — не долбить его это время. */
  _googleBlockedUntil: 0,
  /** Когда dict-эндпоинт (clients5) заблокировал запросы — не долбить его это время. */
  _gdictBlockedUntil: 0,
  /** Same-origin proxy /gtranslate доступен на текущем хосте (на проде его может не быть). */
  _googleProxyAvailable: true,
  /** Same-origin proxy /gdict доступен на текущем хосте. */
  _gdictProxyAvailable: true,
  /** Очередь запросов к Google: последовательно, с паузой между запросами. */
  _googleQueueTail: Promise.resolve(),
  _googleLastAt: 0,
  GOOGLE_MIN_INTERVAL_MS: 350,

  /** Последовательная очередь с минимальным интервалом — защита от 429. */
  _googleEnqueue(task) {
    const run = PublicApi._googleQueueTail.then(async () => {
      const wait = PublicApi.GOOGLE_MIN_INTERVAL_MS - (Date.now() - PublicApi._googleLastAt);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      PublicApi._googleLastAt = Date.now();
      return task();
    });
    // Не ломаем очередь ошибками отдельного запроса.
    PublicApi._googleQueueTail = run.catch(() => {});
    return run;
  },

  /**
   * Кандидаты URL для одного query: same-origin proxy → прямой запрос →
   * публичные CORS-релеи (последняя страховка для прода, где прокси хостом
   * не настроен; сами тексты всё равно уходят в Google).
   */
  _googleCandidates(proxyPrefix, proxyAvailable, googleHost, query) {
    const list = [];
    if (proxyAvailable) list.push(`${proxyPrefix}/${query}`);
    list.push(`https://${googleHost}/${query}`);
    if (!proxyAvailable) {
      const enc = encodeURIComponent(`https://${googleHost}/${query}`);
      list.push(`https://api.allorigins.win/raw?url=${enc}`);
    }
    return list;
  },

  /** Один HTTP-запрос к Google Translate. Возвращает { blocked, data }. */
  async _googleRequest(url) {
    try {
      const res = await fetch(url, { method: "GET", headers: { Accept: "application/json" } });
      if (res.status === 429 || res.status === 403) return { blocked: true, data: null };
      if (!res.ok) return { blocked: false, data: null };
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[0])) return { blocked: false, data };
      return { blocked: false, data: null };
    } catch {
      // CORS / сеть / HTML вместо JSON (например SPA-фолбэк вместо proxy) — пробуем другой адрес.
      return { blocked: false, data: null };
    }
  },

  /** Запрос с candidates (proxy → прямой → релеи). Возвращает распарсенный JSON или null. */
  async _googleFetch(query) {
    const candidates = PublicApi._googleCandidates(
      "/gtranslate",
      PublicApi._googleProxyAvailable,
      "translate.googleapis.com",
      query,
    );
    for (const url of candidates) {
      const { blocked, data } = await PublicApi._googleRequest(url);
      if (blocked) {
        PublicApi._googleBlockedUntil = Date.now() + 60_000;
        return { blocked: true, data: null };
      }
      if (data != null) return { blocked: false, data };
      if (url.startsWith("/gtranslate")) PublicApi._googleProxyAvailable = false;
    }
    return { blocked: false, data: null };
  },

  /**
   * Один HTTP-запрос к dict-эндпоинту Google (clients5.google.com, «переводчик
   * в адресной строке Chrome»). Он НЕ подлежит блокировке основного gtx-эндпоинта
   * и отвечает плоским массивом строк по числу q-параметров.
   * Возвращает { blocked, translations } — translations: string[] | null.
   */
  async _gdictFetch(query) {
    const candidates = PublicApi._googleCandidates(
      "/gdict",
      PublicApi._gdictProxyAvailable,
      "clients5.google.com",
      query,
    );
    for (const url of candidates) {
      try {
        const res = await fetch(url, { method: "GET", headers: { Accept: "application/json" } });
        if (res.status === 429 || res.status === 403) {
          PublicApi._gdictBlockedUntil = Date.now() + 60_000;
          return { blocked: true, translations: null };
        }
        if (!res.ok) continue;
        const data = await res.json();
        // Ответ: ["перевод1","перевод2",...]
        if (Array.isArray(data) && data.length && data.every((x) => typeof x === "string")) {
          return { blocked: false, translations: data };
        }
      } catch {
        // CORS / HTML вместо JSON — пробуем следующий адрес.
      }
      if (url.startsWith("/gdict")) PublicApi._gdictProxyAvailable = false;
    }
    return { blocked: false, translations: null };
  },

  /**
   * Пакетный перевод через Google: несколько текстов одним запросом
   * (повторяющийся параметр q). Сначала dict-эндпоинт (clients5) — он не
   * блокируется; при его недоступности — классический gtx-эндпоинт.
   * Возвращает массив переводов (null там, где перевод недоступен).
   */
  async translateWithGoogleBatch(texts, from, to) {
    const results = new Array(texts.length).fill(null);
    const todo = [];
    texts.forEach((text, index) => {
      const normalized = String(text ?? "").trim();
      // Фрагменты без кириллицы (цифры, пунктуация, HTML-сущности) не переводим:
      // они не переводятся и только создают лишние запросы → блокировка IP Google.
      if (!/[А-Яа-яЁё]/.test(normalized)) return;
      const cacheKey = `${from}->${to}::${normalized}`;
      if (PublicApi._googleTranslateCache.has(cacheKey)) {
        results[index] = PublicApi._googleTranslateCache.get(cacheKey);
        return;
      }
      todo.push({ index, normalized });
    });
    if (todo.length === 0) return results;
    const allBlocked = () =>
      Date.now() < PublicApi._googleBlockedUntil && Date.now() < PublicApi._gdictBlockedUntil;
    if (allBlocked()) return results;

    // Группируем в чанки: и по количеству, и по длине URL (лимит ~2000 символов).
    const chunks = [];
    let chunk = [];
    let chunkLen = 0;
    for (const item of todo) {
      const len = encodeURIComponent(item.normalized).length + 5;
      if (chunk.length > 0 && (chunk.length >= 10 || chunkLen + len > 1500)) {
        chunks.push(chunk);
        chunk = [];
        chunkLen = 0;
      }
      chunk.push(item);
      chunkLen += len;
    }
    if (chunk.length) chunks.push(chunk);

    for (const group of chunks) {
      if (allBlocked()) break;
      const q = group
        .map((item) => `q=${encodeURIComponent(item.normalized)}`)
        .join("&");

      // 1) dict-эндпоинт: ["перевод1","перевод2",...] строго по числу q.
      let remaining = group;
      if (Date.now() >= PublicApi._gdictBlockedUntil) {
        const dictQuery = `translate_a/t?client=dict-chrome-ex&sl=${from}&tl=${to}&${q}`;
        const { blocked, translations } = await PublicApi._googleEnqueue(() =>
          PublicApi._gdictFetch(dictQuery)
        );
        if (!blocked && Array.isArray(translations) && translations.length === group.length) {
          group.forEach((item, i) => {
            const translated = String(translations[i] ?? "").trim();
            if (!translated) return;
            results[item.index] = translated;
            PublicApi._googleTranslateCache.set(`${from}->${to}::${item.normalized}`, translated);
          });
          continue;
        }
        remaining = group;
      }

      // 2) Классический gtx-эндпоинт для оставшихся.
      if (Date.now() < PublicApi._googleBlockedUntil) continue;
      const query = `translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&${remaining
        .map((item) => `q=${encodeURIComponent(item.normalized)}`)
        .join("&")}`;
      const { blocked, data } = await PublicApi._googleEnqueue(() => PublicApi._googleFetch(query));
      if (blocked || !data) continue;

      // data[0] — по одному сегменту на каждый q: [["перевод","оригинал",...], ...]
      const segments = data[0];
      remaining.forEach((item, i) => {
        const segment = segments[i];
        if (!Array.isArray(segment) || typeof segment[0] !== "string") return;
        // Google эхом возвращает оригинал в segment[1] — сверяем, чтобы не
        // подставить не тот текст при нестандартном разбиении ответа.
        const echoed = typeof segment[1] === "string" ? segment[1].trim() : null;
        if (echoed != null && echoed !== item.normalized) return;
        const translated = segment[0];
        results[item.index] = translated;
        PublicApi._googleTranslateCache.set(`${from}->${to}::${item.normalized}`, translated);
      });
    }

    PublicApi_saveGoogleCache(PublicApi._googleTranslateCache);
    return results;
  },

  /**
   * Перевод через Google Translate (fallback, если бэкенд не переводит)
   */
  async translateWithGoogle(text, from, to) {
    const [translated] = await PublicApi.translateWithGoogleBatch([text], from, to);
    return translated;
  },

  async translate(text, from, to) {
    // Эндпоинты перевода требуют авторизацию (AuthGuard на бэкенде), поэтому запросы идут с токеном.
    const opts = {
      method: "POST",
      body: { text, from, to },
      auth: true,
      timeout: PublicApi.TRANSLATION_TIMEOUT_MS,
      quiet: true,
    }
    try {
      const result = await apiFetch("/translation/translate", opts);
      // Проверяем, вернулся ли реальный перевод (не тот же ли самый текст)
      if (result && result.translated && result.translated !== text) {
        return { original: text, translated: result.translated, from, to };
      }
    } catch {
      // Continue through the configured fallback.
    }

    // Используем batch endpoint как следующий шаг (single endpoint мог вернуть исходный текст).
    try {
      const batchResult = await apiFetch("/translation/translate-batch", {
        method: "POST",
        body: { texts: [text], from, to },
        auth: true,
        timeout: PublicApi.TRANSLATION_TIMEOUT_MS,
        quiet: true,
      });
      const translated = Array.isArray(batchResult?.translated) ? batchResult.translated[0] : null;
      if (translated && translated !== text) {
        return { original: text, translated, from, to };
      }
    } catch {
      // Continue through the configured fallback.
    }

    // Fallback на Google Translate
    const googleTranslated = await PublicApi.translateWithGoogle(text, from, to);
    if (googleTranslated && googleTranslated !== text) {
      return { original: text, translated: googleTranslated, from, to };
    }

    // Если ничего не помогло - возвращаем оригинал
    return { original: text, translated: text, from, to };
  },

  /**
   * Перевод массива текстов одним запросом (меньше запросов → меньше 429).
   * Если сервер недоступен или ограничивает запросы, дополняет результат fallback-переводом.
   */
  async translateBatch(texts, from, to) {
    if (!Array.isArray(texts) || texts.length === 0) {
      return { translated: [], rateLimited: false };
    }

    const fallbackTranslations = async (initial = texts) => {
      const translated = [...initial];
      // Индексы, которые бэкенд не перевёл (пусто или вернул оригинал).
      const missingIndexes = [];
      texts.forEach((text, index) => {
        if (!translated[index] || translated[index] === text) missingIndexes.push(index);
      });
      if (missingIndexes.length === 0) return translated;
      // Пакетный запрос к Google: несколько текстов одним HTTP-запросом.
      const fallbacks = await PublicApi.translateWithGoogleBatch(
        missingIndexes.map((index) => texts[index]),
        from,
        to
      );
      missingIndexes.forEach((index, i) => {
        if (fallbacks[i]) translated[index] = fallbacks[i];
      });
      return translated;
    };

    if (Date.now() < translationBatchCooldownUntil) {
      return {
        translated: await fallbackTranslations(),
        rateLimited: true,
      };
    }

    const requestKey = `${from}->${to}::${JSON.stringify(texts)}`;
    if (translationBatchRequests.has(requestKey)) {
      return translationBatchRequests.get(requestKey);
    }

    const request = (async () => {
      try {
        const result = await apiFetch("/translation/translate-batch", {
          method: "POST",
          body: { texts, from, to },
          auth: true,
          timeout: PublicApi.TRANSLATION_TIMEOUT_MS,
          quiet: true,
        });
        const translated = Array.isArray(result?.translated) ? result.translated : texts;
        if (translated.length !== texts.length) {
          translationBatchCooldownUntil = Date.now() + 15_000;
          return {
            translated: await fallbackTranslations(),
            rateLimited: true,
          };
        }
        const withFallbacks = await fallbackTranslations(translated);
        return { translated: withFallbacks, rateLimited: false };
      } catch (error) {
        translationBatchCooldownUntil = Date.now() + (error?.status === 429 ? 60_000 : 15_000);
        return {
          translated: await fallbackTranslations(),
          rateLimited: true,
        };
      }
    })();

    translationBatchRequests.set(requestKey, request);
    try {
      return await request;
    } finally {
      translationBatchRequests.delete(requestKey);
    }
  },
};

export const SliderApi = {
  async list({ all = false } = {}) {
    return apiFetch(all ? "/slider/all" : "/slider", { method: "GET", auth: false });
  },
  async getById(id) {
    return apiFetch(`/slider/${id}`, { method: "GET", auth: false });
  },
  async create(body) {
    return apiFetch("/slider", { method: "POST", body, auth: true });
  },
  async patch(id, body) {
    return apiFetch(`/slider/${id}`, { method: "PATCH", body, auth: true });
  },
  async remove(id) {
    return apiFetch(`/slider/${id}`, { method: "DELETE", auth: true });
  },
  async uploadImage(id, file) {
    const fd = new FormData();
    fd.append("image", file);
    return apiFetchMultipart(`/slider/${id}/image`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async uploadGallery(id, files) {
    const fd = new FormData();
    const arr = Array.isArray(files) ? files : files ? [files] : [];
    arr.forEach((file) => {
      if (file) fd.append("gallery", file);
    });
    return apiFetchMultipart(`/slider/${id}/gallery`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async reorder(ids) {
    return apiFetch("/slider/reorder", { method: "POST", body: { ids }, auth: true });
  },
};

export const SearchApi = {
  async search({ query, contentType, page, limit } = {}) {
    const qs = new URLSearchParams();
    if (query) qs.set("query", query);
    if (contentType) qs.set("contentType", contentType);
    if (page) qs.set("page", String(page));
    if (limit) qs.set("limit", String(limit));
    return apiFetch(`/search?${qs.toString()}`, { method: "GET", auth: false });
  },
};

export const AppealsApi = {
  async create({ subject, message, attachmentIds } = {}) {
    return apiFetch("/appeals", {
      method: "POST",
      body: { subject, message, attachmentIds: attachmentIds || undefined },
      auth: true,
    });
  },
  async listStatuses() {
    return apiFetch("/appeals/statuses/all", { method: "GET", auth: false });
  },
  async listMine({ page = 1, limit = 50 } = {}) {
    const qs = new URLSearchParams();
    qs.set("page", String(page));
    qs.set("limit", String(limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/appeals${suffix}`, { method: "GET", auth: true });
  },
  async listAll({ page = 1, limit = 100 } = {}) {
    const qs = new URLSearchParams();
    qs.set("page", String(page));
    qs.set("limit", String(limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    try {
      return await apiFetch(`/appeals/admin${suffix}`, { method: "GET", auth: true });
    } catch {
      try {
        return await apiFetch(`/appeals${suffix}`, { method: "GET", auth: true });
      } catch {
        return [];
      }
    }
  },
  async getById(id) {
    const sid = encodeURIComponent(String(id));
    return apiFetch(`/appeals/${sid}`, { method: "GET", auth: true });
  },
  async getHistory(id) {
    const sid = encodeURIComponent(String(id));
    return apiFetch(`/appeals/${sid}/history`, { method: "GET", auth: true });
  },
  async updateStatus(id, status, response) {
    // Backend expects PATCH /appeals/:id with { statusId } (number) and optionally { response } (string)
    let statusId = null;
    if (typeof status === "number") {
      statusId = status;
    } else if (status && typeof status === "object") {
      if (typeof status?.id === "number") statusId = status.id;
      else if (typeof status?.value === "number") statusId = status.value;
    } else if (typeof status === "string") {
      const want = status.trim().toLowerCase();
      const list = await this.listStatuses().catch(() => []);
      const arr = Array.isArray(list) ? list : Array.isArray(list?.items) ? list.items : [];
      const found = (arr || []).find((s) => {
        const name = String(s?.name || "").trim().toLowerCase();
        const code = String(s?.code || "").trim().toLowerCase();
        return name === want || code === want;
      });
      if (typeof found?.id === "number") statusId = found.id;
    }
    if (!statusId) {
      throw new Error("Не удалось определить ID статуса обращения");
    }
    const body = { statusId };
    if (response && typeof response === "string" && response.trim()) {
      body.response = response.trim();
    }
    return apiFetch(`/appeals/${id}`, { method: "PATCH", body, auth: true });
  },
  async uploadFiles(id, files) {
    const sid = encodeURIComponent(String(id));
    const formData = new FormData();
    const fileArray = Array.isArray(files) ? files : files ? [files] : [];
    fileArray.forEach((file) => {
      if (file && (file instanceof File || file.originFileObj)) {
        formData.append("files", file.originFileObj || file);
      }
    });
    
    // Для FormData используем прямой fetch, так как apiFetch пытается сериализовать в JSON
    const url = getApiBaseUrl().replace(/\/+$/, "") + "/" + `appeals/${sid}/files`.replace(/^\/+/, "");
    const token = getAuthToken();
    const headers = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    // Не устанавливаем Content-Type - браузер сам установит с boundary для FormData
    
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: formData,
    });
    
    if (!res.ok) {
      const errorData = await res.json().catch(() => null);
      const error = new Error(errorData?.message || `Request failed: ${res.status}`);
      error.status = res.status;
      throw error;
    }
    
    return await res.json().catch(() => ({}));
  },
  async remove(id) {
    const sid = encodeURIComponent(String(id));
    // Some deployments expose admin-only delete under /appeals/admin/:id
    // even though Swagger might document /appeals/:id. Try admin path first.
    try {
      return await apiFetch(`/appeals/admin/${sid}`, { method: "DELETE", auth: true });
    } catch (e) {
      if (e?.status !== 404 && e?.status !== 405) throw e;
      return apiFetch(`/appeals/${sid}`, { method: "DELETE", auth: true });
    }
  },
};

export const AboutApi = {
  async getAdminPage(id) {
    return apiFetch(`/pages/${encodeURIComponent(id)}`, {
      method: "GET",
      auth: true,
      cacheMode: "no-store",
    });
  },
  async listAdminPages() {
    const response = await apiFetch("/pages", { method: "GET", auth: true });
    const pages = normalizePageList(response);
    if (!pages) {
      throw new Error("API вернул список CMS-страниц в неизвестном формате");
    }
    return pages;
  },
  async listPages({ locale, publishedOnly = true } = {}) {
    // Backend /pages does NOT support locale filter in query.
    // We fetch list and then filter client-side by localized content locale.
    try {
      const qs = new URLSearchParams();
      if (publishedOnly) qs.set("publishedOnly", "true");
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      const res = await apiFetch(`/pages${suffix}`, { method: "GET", auth: false });
      const arr = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
      if (!locale) return arr;
      const want = String(locale).toLowerCase();
      return arr.filter((p) => {
        const c = p?.content;
        if (Array.isArray(c)) return c.some((x) => String(x?.locale || "").toLowerCase() === want);
        // legacy single-content page: treat as RU by default
        return want === "ru";
      });
    } catch {
      // Fallback на старый endpoint
      const qs = new URLSearchParams();
      if (locale) qs.set("locale", locale);
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return apiFetch(`/about/pages${suffix}`, { method: "GET", auth: false });
    }
  },
  async listPagesTree({ publishedOnly = true } = {}) {
    // Public tree: GET /pages?tree=true&publishedOnly=true|false
    const qs = new URLSearchParams();
    qs.set("tree", "true");
    if (publishedOnly) qs.set("publishedOnly", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    try {
      return await apiFetch(`/pages${suffix}`, { method: "GET", auth: false });
    } catch (e) {
      // 403 Forbidden и 404 Not Found - нормальная ситуация, если бэкенд не поддерживает этот endpoint
      if (e?.status === 403 || e?.status === 404) {
        return [];
      }
      // Fallback на старый endpoint при других ошибках
      try {
        const qsLegacy = new URLSearchParams();
        if (publishedOnly) qsLegacy.set("publishedOnly", "true");
        const suffixLegacy = qsLegacy.toString() ? `?${qsLegacy.toString()}` : "";
        return await apiFetch(`/about/pages${suffixLegacy}`, { method: "GET", auth: false });
      } catch {
        return [];
      }
    }
  },
  async getPageBySlug(slug, { locale } = {}) {
    try {
      const params = new URLSearchParams();
      if (locale) params.set("locale", locale);
      const suffix = params.toString() ? `?${params.toString()}` : "";
      return await apiFetch(`/pages/slug/${encodeURIComponent(slug)}${suffix}`, {
        method: "GET",
        auth: false,
      });
    } catch (e) {
      // При 404 не делать второй запрос — страницы с таким slug нет
      if (e?.status === 404) return null;
      // Fallback на старый endpoint при других ошибках
      try {
        const qs = new URLSearchParams();
        if (locale) qs.set("locale", locale);
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return await apiFetch(`/about/pages/${encodeURIComponent(slug)}${suffix}`, {
          method: "GET",
          auth: false,
        });
      } catch {
        return null;
      }
    }
  },
  async getPublishedPageBySlug(slug) {
    return apiFetch(`/pages/slug/${encodeURIComponent(slug)}`, {
      method: "GET",
      auth: false,
    });
  },
  async createPage(dto = {}) {
    // Swagger DTO: CreatePageDto { slug, title, content?: PageContentDto[], parentId?, order?, isPublished?, publishedAt? }
    const slug = String(dto?.slug || "").trim().replace(/^\/+|\/+$/g, "");
    const title = String(dto?.title || "").trim();
    const locale = String(dto?.locale || "ru").toLowerCase();
    const rawContent = dto?.content;

    const content = Array.isArray(rawContent)
      ? rawContent.map((c) => ({
          locale: String(c?.locale || locale || "ru").toLowerCase(),
          title: String(c?.title || title || "").trim(),
          description: c?.description ?? undefined,
          content: serializePageContent(c?.content),
          blocks: Array.isArray(c?.blocks) ? c.blocks : undefined,
        }))
      : typeof rawContent === "string"
        ? [
            {
              locale,
              title,
              content: rawContent,
            },
          ]
        : rawContent && typeof rawContent === "object"
          ? [{ locale, title, content: rawContent }]
        : undefined;

    const body = {
      slug,
      title,
      ...(content ? { content } : {}),
      ...(dto?.parentId !== undefined ? { parentId: dto.parentId } : {}),
      ...(dto?.order !== undefined ? { order: dto.order } : {}),
      ...(dto?.status !== undefined ? { status: dto.status } : {}),
      ...(dto?.isPublished !== undefined ? { isPublished: dto.isPublished } : {}),
      ...(dto?.publishedAt !== undefined ? { publishedAt: dto.publishedAt } : {}),
    };

    return apiFetch("/pages", { method: "POST", body, auth: true });
  },
  async updatePage(id, dto = {}) {
    const slug = dto?.slug !== undefined ? String(dto?.slug || "").trim().replace(/^\/+|\/+$/g, "") : undefined;
    const title = dto?.title !== undefined ? String(dto?.title || "").trim() : undefined;
    const locale = String(dto?.locale || "ru").toLowerCase();
    const rawContent = dto?.content;

    const content = Array.isArray(rawContent)
      ? rawContent.map((c) => ({
          locale: String(c?.locale || locale || "ru").toLowerCase(),
          title: String(c?.title || title || "").trim(),
          description: c?.description ?? undefined,
          content: serializePageContent(c?.content),
          blocks: Array.isArray(c?.blocks) ? c.blocks : undefined,
        }))
      : typeof rawContent === "string"
        ? [
            {
              locale,
              title: String(title || "").trim(),
              content: rawContent,
            },
          ]
        : rawContent && typeof rawContent === "object"
          ? [{ locale, title: String(title || "").trim(), content: rawContent }]
        : undefined;

    const body = {
      ...(slug !== undefined ? { slug } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(content ? { content } : {}),
      ...(dto?.parentId !== undefined ? { parentId: dto.parentId } : {}),
      ...(dto?.order !== undefined ? { order: dto.order } : {}),
      ...(dto?.status !== undefined ? { status: dto.status } : {}),
      ...(dto?.isPublished !== undefined ? { isPublished: dto.isPublished } : {}),
      ...(dto?.publishedAt !== undefined ? { publishedAt: dto.publishedAt } : {}),
      ...(dto?.menuTitle !== undefined ? { menuTitle: dto.menuTitle } : {}),
      ...(dto?.submenuTitle !== undefined ? { submenuTitle: dto.submenuTitle } : {}),
    };

    return apiFetch(`/pages/${encodeURIComponent(id)}`, { method: "PATCH", body, auth: true });
  },
  /**
   * Сохраняет контент одной локали через отдельный endpoint.
   * Нужен как страховка: на старых версиях бэкенда PATCH /pages/:id
   * перезаписывает только что сохранённые переводы старыми значениями
   * (TypeORM cascade по localizedContent), поэтому переданный перевод
   * не сохранялся. Этот endpoint меняет только запись нужной локали.
   */
  async updatePageContentLocale(id, locale, dto = {}) {
    const loc = String(locale || "ru").toLowerCase();
    const body = {
      ...(dto?.title !== undefined ? { title: String(dto.title || "").trim() || "—" } : {}),
      ...(dto?.description !== undefined ? { description: dto.description ?? null } : {}),
      ...(dto?.content !== undefined ? { content: serializePageContent(dto.content) } : {}),
    };
    return apiFetch(
      `/pages/${encodeURIComponent(id)}/content/${encodeURIComponent(loc)}`,
      { method: "PATCH", body, auth: true }
    );
  },
  async savePageContent(id, content) {
    return apiFetch(`/pages/${encodeURIComponent(id)}/content`, {
      method: "POST",
      body: content,
      auth: true,
    });
  },
  async deletePageContent(id, contentId) {
    return apiFetch(
      `/pages/${encodeURIComponent(id)}/content/${encodeURIComponent(contentId)}`,
      { method: "DELETE", auth: true }
    );
  },
  /**
   * Добавляет блоки контента вместе с файлами (изображения, документы, видео).
   * Swagger: POST /pages/{id}/content/{contentId}/blocks/batch (multipart).
   * Порядок files должен совпадать с порядком блоков, которым нужен файл.
   */
  async addBlocksWithFiles(pageId, contentId, blocks, files) {
    const formData = new FormData();
    formData.append("blocks", JSON.stringify(Array.isArray(blocks) ? blocks : []));
    const list = Array.isArray(files) ? files : files ? [files] : [];
    list.forEach((file) => {
      if (file) formData.append("files", file);
    });
    return apiFetchMultipart(
      `/pages/${encodeURIComponent(pageId)}/content/${encodeURIComponent(contentId)}/blocks/batch`,
      { method: "POST", formData, auth: true }
    );
  },
  async deletePageBlock(pageId, contentId, blockId) {
    return apiFetch(
      `/pages/${encodeURIComponent(pageId)}/content/${encodeURIComponent(contentId)}/blocks/${encodeURIComponent(blockId)}`,
      { method: "DELETE", auth: true }
    );
  },
  async deletePage(id) {
    // Согласно Swagger, endpoint - /pages/{id}
    return apiFetch(`/pages/${encodeURIComponent(id)}`, {
      method: "DELETE",
      auth: true,
    });
  },
  async listStructure() {
    return apiFetch("/about/structure", { method: "GET", auth: false });
  },
};

export const SitesApi = {
  async list() {
    const res = await apiFetch("/sites", { method: "GET", auth: false });
    return Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
  },
};

export const CommentsApi = {
  async list({ entityType, entityId, onlyApproved = true, includeReplies = true } = {}) {
    const qs = new URLSearchParams();
    qs.set("entityType", entityType);
    qs.set("entityId", String(entityId));
    qs.set("onlyApproved", onlyApproved ? "true" : "false");
    qs.set("includeReplies", includeReplies ? "true" : "false");
    return apiFetch(`/comments?${qs.toString()}`, { method: "GET", auth: false });
  },
  async create({ content, entityType, entityId, parentCommentId } = {}) {
    return apiFetch("/comments", {
      method: "POST",
      body: { content, entityType, entityId, parentCommentId: parentCommentId || undefined },
      auth: true,
    });
  },
};

// Accessibility endpoints
export const AccessibilityApi = {
  async getSettings(sessionId) {
    // GET /accessibility/settings?sessionId=... - Получить настройки доступности
    const qs = new URLSearchParams();
    if (sessionId) qs.set("sessionId", sessionId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/accessibility/settings${suffix}`, { method: "GET", auth: true });
  },
  async saveSettings(data) {
    // POST /accessibility/settings - Сохранить настройки доступности
    return apiFetch("/accessibility/settings", {
      method: "POST",
      body: data,
      auth: true,
    });
  },
};

// Helpers for multipart uploads
export async function apiFetchMultipart(
  path,
  { method = "POST", formData, headers, auth = true } = {}
) {
  if (!(formData instanceof FormData)) {
    throw new Error("formData must be FormData");
  }
  const url = getApiBaseUrl().replace(/\/+$/, "") + "/" + String(path).replace(/^\/+/, "");
  const finalHeaders = { ...(headers || {}) };
  if (auth) {
    const token = getAuthToken();
    if (token) finalHeaders.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, {
    method,
    headers: finalHeaders,
    body: formData,
  });
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const err = new Error(
      (data && (data.message || data.error)) || `Request failed: ${res.status}`
    );
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return unwrapApiPayload(data);
}

// Persons-related endpoints (admin + public)
export const PersonsApi = {
  // Public
  async list(params) {
    const qs = params ? "?" + new URLSearchParams(params).toString() : "";
    return apiFetch(`/persons${qs}`, { method: "GET", auth: false });
  },
  async getById(id) {
    return apiFetch(`/persons/${id}`, { method: "GET", auth: false });
  },
  async listCategoriesAll() {
    return apiFetch("/persons/categories/all", { method: "GET", auth: false });
  },
  async listFactionsAll() {
    return apiFetch("/persons/factions/all", { method: "GET", auth: false });
  },
  async listDistrictsAll() {
    return apiFetch("/persons/districts/all", { method: "GET", auth: false });
  },
  async listConvocationsAll() {
    try {
      const result = await apiFetch("/persons/convocations/all", {
        method: "GET",
        auth: false,
      });
      return result;
    } catch (e) {
      if (env.DEV) {
        console.error("PersonsApi.listConvocationsAll: error:", e);
      }
      throw e;
    }
  },
  async getDeclarations(id) {
    return apiFetch(`/persons/${id}/declarations`, {
      method: "GET",
      auth: false,
    });
  },

  // Admin (requires auth)
  async create(person) {
    const body = await resolvePersonConvocationIds(person);
    return apiFetch("/persons", { method: "POST", body, auth: true });
  },
  async patch(id, partial) {
    const body = await resolvePersonConvocationIds(partial);
    return apiFetch(`/persons/${id}`, {
      method: "PATCH",
      body,
      auth: true,
    });
  },
  async put(id, full) {
    const body = await resolvePersonConvocationIds(full);
    return apiFetch(`/persons/${id}`, {
      method: "PUT",
      body,
      auth: true,
    });
  },
  async remove(id) {
    return apiFetch(`/persons/${id}`, { method: "DELETE", auth: true });
  },
  async uploadMedia(id, file) {
    const fd = new FormData();
    // backend expects field name "image"
    fd.append("image", file);
    return apiFetchMultipart(`/persons/${id}/media`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async addDeclaration(id, file, extra = {}) {
    const fd = new FormData();
    if (file) fd.append("file", file);
    Object.entries(extra || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null) fd.append(k, String(v));
    });
    return apiFetchMultipart(`/persons/${id}/declarations`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async deleteDeclaration(id, declarationId) {
    return apiFetch(`/persons/${id}/declarations/${declarationId}`, {
      method: "DELETE",
      auth: true,
    });
  },

  // Categories
  async createCategory(body) {
    return apiFetch("/persons/categories", {
      method: "POST",
      body,
      auth: true,
    });
  },

  // Factions
  async createFaction(body) {
    return apiFetch("/persons/factions", { method: "POST", body, auth: true });
  },
  async updateFaction(id, body) {
    return apiFetch(`/persons/factions/${id}`, {
      method: "PUT",
      body,
      auth: true,
    });
  },
  async deleteFaction(id) {
    return apiFetch(`/persons/factions/${id}`, {
      method: "DELETE",
      auth: true,
    });
  },

  // Districts
  async createDistrict(body) {
    return apiFetch("/persons/districts", { method: "POST", body, auth: true });
  },
  async updateDistrict(id, body) {
    return apiFetch(`/persons/districts/${id}`, {
      method: "PUT",
      body,
      auth: true,
    });
  },
  async deleteDistrict(id) {
    return apiFetch(`/persons/districts/${id}`, {
      method: "DELETE",
      auth: true,
    });
  },

  // Convocations
  async createConvocation(body) {
    return apiFetch("/persons/convocations", {
      method: "POST",
      body,
      auth: true,
    });
  },
  async updateConvocation(id, body) {
    return apiFetch(`/persons/convocations/${id}`, {
      method: "PUT",
      body,
      auth: true,
    });
  },
  async deleteConvocation(id) {
    return apiFetch(`/persons/convocations/${id}`, {
      method: "DELETE",
      auth: true,
    });
  },
};

// News-related endpoints
export const NewsApi = {
  async list() {
    return apiFetch("/news", { method: "GET", auth: false });
  },
  async getById(id) {
    return apiFetch(`/news/${id}`, { method: "GET", auth: false });
  },
  async create(body) {
    return apiFetch("/news", { method: "POST", body, auth: true });
  },
  async createMultipart(formData) {
    return apiFetchMultipart("/news", {
      method: "POST",
      formData,
      auth: true,
    });
  },
  async patch(id, body) {
    return apiFetch(`/news/${id}`, { method: "PATCH", body, auth: true });
  },
  async updateMultipart(id, formData) {
    return apiFetchMultipart(`/news/${id}`, {
      method: "PATCH",
      formData,
      auth: true,
    });
  },
  async remove(id) {
    return apiFetch(`/news/${id}`, { method: "DELETE", auth: true });
  },
  async uploadMedia(id, files) {
    const fd = new FormData();
    const arr = Array.isArray(files) ? files : files ? [files] : [];
    arr.forEach((f) => fd.append("images", f));
    return apiFetchMultipart(`/news/${id}/media`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async getAllCategories() {
    return apiFetch("/news/categories/all", { method: "GET", auth: false });
  },
  async createCategory(body) {
    return apiFetch("/news/categories", { method: "POST", body, auth: true });
  },
  async uploadCover(id, file) {
    const fd = new FormData();
    fd.append("cover", file);
    return apiFetchMultipart(`/news/${id}/cover`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async uploadGallery(id, files) {
    const fd = new FormData();
    const arr = Array.isArray(files) ? files : files ? [files] : [];
    arr.forEach((f) => fd.append("gallery", f));
    return apiFetchMultipart(`/news/${id}/gallery`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async deleteCover(id) {
    return apiFetch(`/news/${id}/cover`, { method: "DELETE", auth: true });
  },
  async deleteGalleryImage(id, fileId) {
    return apiFetch(`/news/${id}/gallery/${fileId}`, { method: "DELETE", auth: true });
  },
};

// Documents-related endpoints
// Single-flight lock: параллельные вызовы listAllPublished (StrictMode, повторные монтирования)
// переиспользуют один прогон, чтобы не выбить rate-limit бэкенда (429).
let documentsAllInFlight = null;

export const DocumentsApi = {
  async list(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/documents${suffix}`, { method: "GET", auth: false });
  },
  /**
   * Все опубликованные документы: API отдаёт максимум 100 на страницу, поэтому собираем все страницы.
   * Single-flight: параллельные вызовы (StrictMode, повторные монтирования) переиспользуют один прогон,
   * иначе 52 страницы x2 запроса выбивают rate-limit бэкенда (429).
   */
  listAllPublished(options = {}) {
    if (documentsAllInFlight) return documentsAllInFlight;
    documentsAllInFlight = DocumentsApi._listAllPublishedInner(options)
      .finally(() => {
        documentsAllInFlight = null;
      });
    return documentsAllInFlight;
  },
  async _listAllPublishedInner({ pageSize = 100, concurrency = 3, delayMs = 300 } = {}) {
    // Страница с повтором при rate-limit (429): бэкенд ограничивает частоту запросов.
    const fetchPage = async (p, attempt = 0) => {
      try {
        return await apiFetch(`/documents?limit=${pageSize}&page=${p}`, {
          method: "GET",
          auth: false,
        });
      } catch (e) {
        if (e?.status === 429 && attempt < 5) {
          const waitMs = Number(e?.data?.retryAfter) * 1000 || 1500 * 2 ** attempt;
          await new Promise((r) => setTimeout(r, waitMs));
          return fetchPage(p, attempt + 1);
        }
        return null;
      }
    };

    const first = await fetchPage(1);
    if (!first || !first?.items?.length) {
      // Если API недоступен — возвращаем пустой массив, fallback сработает в DataContext
      return [];
    }
    const byId = new Map();
    (first?.items || []).forEach((d) => byId.set(d.id, d));
    const totalPages = Number(first?.totalPages) || 1;
    if (totalPages <= 1) return [...byId.values()];

    const pages = [];
    for (let p = 2; p <= totalPages; p += 1) pages.push(p);

    for (let i = 0; i < pages.length; i += concurrency) {
      const chunk = pages.slice(i, i + concurrency);
      const results = await Promise.all(chunk.map((p) => fetchPage(p)));
      results.forEach((res) => {
        (res?.items || []).forEach((d) => byId.set(d.id, d));
      });
      // Задержка между чанками, чтобы не превысить rate-limit бэкенда
      if (i + concurrency < pages.length) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
    return [...byId.values()];
  },
  async listAll() {
    return apiFetch("/documents/all", { method: "GET", auth: true });
  },
  /**
   * Одна страница опубликованных документов с серверной фильтрацией.
   * params: { page, limit, categoryId, query, year, type }
   * Возвращает { items, total, page, limit, totalPages }.
   * При rate-limit (429) повторяет запрос с экспоненциальной задержкой.
   */
  async listPublished(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await apiFetch(`/documents${suffix}`, { method: "GET", auth: false });
      } catch (e) {
        if (e?.status === 429 && attempt < 5) {
          const waitMs = Number(e?.data?.retryAfter) * 1000 || 1000 * 2 ** attempt;
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        throw e;
      }
    }
  },
  /**
   * Список разделов (категорий) документов с количеством документов в каждом.
   * Публичного эндпоинта категорий нет, поэтому определяем существующие категории
   * лёгкими запросами (?limit=1&categoryId=N) — ответы минимальные, имена категорий
   * и total приходят в ответе. Параметры фильтрации (query, year) пробрасываются,
   * чтобы счётчики соответствовали текущим фильтрам.
   */
  async listSections({ query, year, maxCategoryId = 24, concurrency = 4 } = {}) {
    const probe = async (categoryId) => {
      try {
        const res = await DocumentsApi.listPublished({ categoryId, limit: 1, query, year });
        const first = res?.items?.[0];
        const total = Number(res?.total) || 0;
        if (!first?.category) return null;
        const name =
          typeof first.category === "string"
            ? first.category
            : first.category?.name || first.category?.title || "";
        if (!name || total <= 0) return null;
        return { id: first.category?.id ?? categoryId, name, total };
      } catch {
        return null;
      }
    };

    const ids = [];
    for (let id = 1; id <= maxCategoryId; id += 1) ids.push(id);
    const sections = [];
    for (let i = 0; i < ids.length; i += concurrency) {
      const chunk = ids.slice(i, i + concurrency);
      const results = await Promise.all(chunk.map((id) => probe(id)));
      results.forEach((s) => {
        if (s) sections.push(s);
      });
    }
    sections.sort((a, b) => String(a.name).localeCompare(String(b.name), "ru"));
    return sections;
  },
  async getById(id) {
    return apiFetch(`/documents/${id}`, { method: "GET", auth: false });
  },
  async create(body) {
    return apiFetch("/documents", { method: "POST", body, auth: true });
  },
  async patch(id, body) {
    return apiFetch(`/documents/${id}`, { method: "PATCH", body, auth: true });
  },
  async remove(id) {
    return apiFetch(`/documents/${id}`, { method: "DELETE", auth: true });
  },
  async uploadFile(id, file) {
    const fd = new FormData();
    fd.append("pdf", file);
    return apiFetchMultipart(`/documents/${id}/pdf`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async uploadFileTy(id, file) {
    const fd = new FormData();
    fd.append("pdf", file);
    return apiFetchMultipart(`/documents/${id}/pdf-ty`, {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
};

// Translation endpoints
export const TranslationApi = {
  async translateDocument(file, from, to) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("from", from);
    fd.append("to", to);
    return apiFetchMultipart("/translation/documents", {
      method: "POST",
      formData: fd,
      auth: true,
    });
  },
  async translateDocumentByFileId(fileId, from, to, documentId) {
    return apiFetch("/translation/documents/by-file-id", {
      method: "POST",
      body: { fileId, from, to, documentId },
      auth: true,
    });
  },
  async getTranslationStatus(jobId) {
    return apiFetch(`/translation/documents/${jobId}/status`, {
      method: "GET",
      auth: true,
    });
  },
};

// Calendar (events) — один API с основным бэкендом (API_BASE_URL): календарь на сайте и админка событий ходят в один и тот же URL
const calendarFetch = (path, opts) =>
  apiFetch(path, { ...opts, baseUrl: getApiBaseUrl() });

export const EventsApi = {
  // Не добавляем Cache-Control/Pragma: при cross-origin запросе сервер должен разрешить их в
  // Access-Control-Allow-Headers, иначе preflight падает с CORS. Простой GET без кастомных заголовков проходит.
  async list(params = {}) {
    const qs = new URLSearchParams(params);
    const queryString = qs.toString() ? `?${qs.toString()}` : "";
    return calendarFetch(`/calendar${queryString}`, { method: "GET", auth: false });
  },
  async getByMonth(year, month) {
    return calendarFetch(`/calendar/month/${year}/${month}`, { method: "GET", auth: false });
  },
  async getByYear(year) {
    return calendarFetch(`/calendar/year/${year}`, { method: "GET", auth: false });
  },
  async getById(id) {
    return calendarFetch(`/calendar/${id}`, { method: "GET", auth: false });
  },
  async create(body) {
    return calendarFetch("/calendar", { method: "POST", body, auth: true });
  },
  async patch(id, body) {
    return calendarFetch(`/calendar/${id}`, { method: "PATCH", body, auth: true });
  },
  async remove(id) {
    return calendarFetch(`/calendar/${id}`, { method: "DELETE", auth: true });
  },
};

// Calendar event types endpoints — тот же API календаря
export const EventTypesApi = {
  async listAll() {
    return calendarFetch("/calendar/types/all", { method: "GET", auth: false });
  },
  async create(body) {
    return calendarFetch("/calendar/types", { method: "POST", body, auth: true });
  },
  async patch(id, body) {
    return calendarFetch(`/calendar/types/${id}`, { method: "PATCH", body, auth: true });
  },
  async remove(id) {
    return calendarFetch(`/calendar/types/${id}`, { method: "DELETE", auth: true });
  },
};

// Settings endpoints
export const SettingsApi = {
  async getAll() {
    // GET /settings - Получить все настройки (только для администраторов)
    return apiFetch("/settings", { method: "GET", auth: true });
  },
  async update(data) {
    // PATCH /settings - Обновить настройки (только для администраторов)
    return apiFetch("/settings", { method: "PATCH", body: data, auth: true });
  },
  async getByKey(key) {
    // GET /settings/{key} - Получить настройку по ключу (только для администраторов)
    return apiFetch(`/settings/${key}`, { method: "GET", auth: true });
  },
  async setAppealsRecipientEmail(email) {
    // PATCH /settings/appeals-recipient-email - Установить email для получения уведомлений о новых обращениях
    return apiFetch("/settings/appeals-recipient-email", {
      method: "PATCH",
      body: { email },
      auth: true,
    });
  },
  /**
   * Чтение email уведомлений о обращениях.
   * Основной путь: GET /settings/appeals-recipient-email (новый эндпоинт бэкенда).
   * Fallback: публичный GET /settings/public/appeals_recipient_email —
   * в БД настройка хранится под ключом appeals_recipient_email (с подчёркиванием).
   */
  async getAppealsRecipientEmail() {
    // Сначала публичный эндпоинт — он работает без авторизации и без ожидания
    // деплоя нового GET /settings/appeals-recipient-email.
    const pub = await apiFetch(
      "/settings/public/appeals_recipient_email",
      { method: "GET", auth: false }
    ).catch(() => null);
    const pubValue = typeof pub === "string" ? pub : pub?.value;
    if (pubValue) return { email: String(pubValue) };

    // Fallback: админский эндпоинт (появится после деплоя бэкенда)
    try {
      const data = await apiFetch("/settings/appeals-recipient-email", {
        method: "GET",
        auth: true,
      });
      const value = typeof data === "string" ? data : data?.value ?? data?.email;
      return value ? { email: String(value) } : null;
    } catch (error) {
      if (error?.status === 404) return null;
      throw error;
    }
  },
  /**
   * Запись email уведомлений о обращениях с fallback.
   * В общем PATCH /settings ключ настройки — appeals_recipient_email (с подчёркиванием),
   * дефисный ключ запишет значение не туда.
   */
  async saveAppealsRecipientEmail(email) {
    try {
      return await this.setAppealsRecipientEmail(email);
    } catch (error) {
      if (error?.status !== 404) throw error;
      return apiFetch("/settings", {
        method: "PATCH",
        body: { appeals_recipient_email: email },
        auth: true,
      });
    }
  },
  /** Список ссылок на архив трансляций (публичный запрос, без auth). При 401/404 возвращает null. */
  async getBroadcastLinksPublic() {
    // Используем прямой fetch без apiFetch, чтобы избежать логов 401 в консоли браузера
    // Этот endpoint может требовать auth на некоторых бэкендах, поэтому тихо игнорируем ошибки
    try {
      const url = getApiBaseUrl().replace(/\/+$/, "") + "/settings/broadcast_links";
      const res = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      const raw = await res.json().catch(() => null);
      if (raw == null) return null;
      if (Array.isArray(raw)) return raw.every((x) => typeof x === "string") ? raw : null;
      if (typeof raw === "string") {
        try {
          const arr = JSON.parse(raw);
          return Array.isArray(arr) && arr.every((x) => typeof x === "string") ? arr : null;
        } catch {
          return null;
        }
      }
      if (raw?.value != null) {
        const v = raw.value;
        if (Array.isArray(v) && v.every((x) => typeof x === "string")) return v;
        if (typeof v === "string") {
          try {
            const arr = JSON.parse(v);
            return Array.isArray(arr) && arr.every((x) => typeof x === "string") ? arr : null;
          } catch {
            return null;
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  },
};

export const SectionStructureApi = {
  async getPublic() {
    const options = {
      method: "GET",
      auth: false,
      quiet: true,
      cacheMode: "no-store",
    };
    try {
      return await apiFetch("/public/settings/section-layout", options);
    } catch (error) {
      if (error?.status !== 404) throw error;
      return apiFetch("/settings/public/section-layout", options);
    }
  },
};

// Broadcasts (трансляции) endpoints
export const BroadcastsApi = {
  /** GET /broadcasts — список трансляций (backend синхронизирует их с VK). Без auth. */
  async listPublic() {
    try {
      const data = await apiFetch("/broadcasts", { method: "GET", auth: false });
      if (Array.isArray(data)) return data;
      if (Array.isArray(data?.items)) return data.items;
      if (Array.isArray(data?.data)) return data.data;
      return null;
    } catch (e) {
      if (env.DEV) {
        console.warn("BroadcastsApi.listPublic:", e?.message || e);
      }
      return null;
    }
  },
  /** GET /broadcasts — список с auth (админка): те же записи, что видит сайт. */
  async list() {
    const data = await apiFetch("/broadcasts", { method: "GET", auth: true });
    if (Array.isArray(data)) return data;
    if (data?.items && Array.isArray(data.items)) return data.items;
    if (data?.data && Array.isArray(data.data)) return data.data;
    return [];
  },
  /** GET /broadcasts/{id} */
  async getById(id) {
    return apiFetch(`/broadcasts/${id}`, { method: "GET", auth: false });
  },
  /** POST /broadcasts — добавить трансляцию по ссылке ВК / YouTube (только админы) */
  async create(body) {
    return apiFetch("/broadcasts", { method: "POST", body, auth: true });
  },
  /** PATCH /broadcasts/{id} — обновить трансляцию (только админы) */
  async patch(id, body) {
    return apiFetch(`/broadcasts/${id}`, { method: "PATCH", body, auth: true });
  },
  /** DELETE /broadcasts/{id} — удалить трансляцию (только админы) */
  async remove(id) {
    return apiFetch(`/broadcasts/${id}`, { method: "DELETE", auth: true });
  },
  /** POST /broadcasts/sync — принудительная синхронизация с VK (только для админов) */
  async sync() {
    return apiFetch("/broadcasts/sync", { method: "POST", auth: true });
  },
};

// Convocations (Созывы) endpoints
// API находится по пути /persons/convocations согласно Swagger
export const ConvocationsApi = {
  async listForAdmin() {
    const result = await apiFetch("/persons/convocations", {
      method: "GET",
      auth: false,
    });
    if (Array.isArray(result)) return result;
    const rows = result?.convocations ?? result?.data ?? result?.items ?? result?.results;
    if (!Array.isArray(rows)) {
      throw new Error("API вернул список созывов в неизвестном формате");
    }
    return rows;
  },
  async list({ activeOnly = false } = {}) {
    let all;
    try {
      all = await PersonsApi.listConvocationsAll();
    } catch (primaryError) {
      if (env.DEV) {
        console.warn("ConvocationsApi.list: /all failed, trying /persons/convocations:", primaryError);
      }
      const qs = new URLSearchParams();
      if (activeOnly) qs.set("activeOnly", "true");
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      all = await apiFetch(`/persons/convocations${suffix}`, { method: "GET", auth: false });
    }

    if (!Array.isArray(all)) {
      if (all && typeof all === "object") {
        all = all.convocations ?? all.data ?? all.items ?? all.results;
      }
      if (!Array.isArray(all)) {
        throw new Error("API вернул список созывов в неизвестном формате");
      }
    }

    return activeOnly
      ? all.filter((c) => {
          const value = c?.isActive;
          return !(value === false || value === 0 || value === "0" || String(value).toLowerCase() === "false");
        })
      : all;
  },
  async getById(id) {
    if (id == null || id === "") return null;
    const idStr = String(id);
    try {
      const res = await apiFetch(`/persons/convocations/${encodeURIComponent(idStr)}`, { method: "GET", auth: false });
      if (res && typeof res === "object") return res;
    } catch (e) {
      if (env.DEV && e?.status !== 404) {
        console.warn("ConvocationsApi.getById: fetch by id failed, falling back to list:", e);
      }
    }
    const all = await this.list({ activeOnly: false });
    return Array.isArray(all) ? all.find(c => String(c?.id ?? "") === idStr) : null;
  },
  async create(body) {
    return apiFetch("/persons/convocations", { method: "POST", body, auth: true });
  },
  async patch(id, body) {
    // API использует PUT, а не PATCH согласно Swagger
    return apiFetch(`/persons/convocations/${id}`, { method: "PUT", body, auth: true });
  },
  async remove(id) {
    return apiFetch(`/persons/convocations/${id}`, { method: "DELETE", auth: true });
  },
};

// Committees (Комитеты) endpoints
export const CommitteesApi = {
  async list({ all = false, convocationId } = {}) {
    const qs = new URLSearchParams();
    if (all) qs.set("all", "true");
    if (convocationId) qs.set("convocationId", String(convocationId));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const result = await apiFetch(`/committees${suffix}`, { method: "GET", auth: false });
    // Если результат обернут в объект, извлекаем массив
    if (result && typeof result === "object" && !Array.isArray(result)) {
      if (Array.isArray(result.data)) {
        return result.data;
      }
      if (Array.isArray(result.items)) {
        return result.items;
      }
      if (Array.isArray(result.committees)) {
        return result.committees;
      }
      if (Array.isArray(result.results)) {
        return result.results;
      }
    }
    if (!Array.isArray(result)) {
      throw new Error("API вернул список комитетов в неизвестном формате");
    }
    return result;
  },
  async getById(id, { convocationId } = {}) {
    const qs = new URLSearchParams();
    if (convocationId != null && convocationId !== "") {
      qs.set("convocationId", String(convocationId));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch(`/committees/${id}${suffix}`, { method: "GET", auth: false });
  },
  async create(body) {
    return apiFetch("/committees", { method: "POST", body, auth: true });
  },
  async patch(id, body) {
    return apiFetch(`/committees/${id}`, { method: "PATCH", body, auth: true });
  },
  async remove(id) {
    return apiFetch(`/committees/${id}`, { method: "DELETE", auth: true });
  },
  async addMembers(id, memberNames) {
    if (!Array.isArray(memberNames) || memberNames.some((name) => typeof name !== "string")) {
      throw new Error("Список участников должен содержать строки согласно API");
    }
    return apiFetch(`/committees/${id}/members`, {
      method: "POST",
      body: memberNames,
      auth: true,
    });
  },
  async removeMember(id, memberId) {
    return apiFetch(`/committees/${id}/members/${memberId}`, {
      method: "DELETE",
      auth: true,
    });
  },
  async getReportYears(id, convocationId) {
    const qs = new URLSearchParams({ convocationId: String(convocationId) });
    return apiFetch(`/committees/${id}/reports/years?${qs}`, {
      method: "GET",
      auth: false,
    });
  },
  async getReport(id, convocationId, year) {
    const qs = new URLSearchParams({
      convocationId: String(convocationId),
      year: String(year),
    });
    return apiFetch(`/committees/${id}/reports?${qs}`, {
      method: "GET",
      auth: false,
    });
  },
  async uploadReport(id, { file, convocationId, year, name }) {
    const body = new FormData();
    body.append("files", file);
    body.append("convocationId", String(convocationId));
    body.append("year", String(year));
    if (name) body.append("name", name);
    return apiFetch(`/committees/${id}/reports/files`, {
      method: "POST",
      body,
      auth: true,
    });
  },
  async getAgendaYears(id, convocationId) {
    const qs = new URLSearchParams({ convocationId: String(convocationId) });
    return apiFetch(`/committees/${id}/agendas/years?${qs}`, {
      method: "GET",
      auth: false,
    });
  },
  async getAgenda(id, convocationId, year) {
    const qs = new URLSearchParams({
      convocationId: String(convocationId),
      year: String(year),
    });
    return apiFetch(`/committees/${id}/agendas?${qs}`, {
      method: "GET",
      auth: false,
    });
  },
  async uploadAgenda(id, { file, convocationId, year, name }) {
    const body = new FormData();
    body.append("files", file);
    body.append("convocationId", String(convocationId));
    body.append("year", String(year));
    if (name) body.append("name", name);
    return apiFetch(`/committees/${id}/agendas/files`, {
      method: "POST",
      body,
      auth: true,
    });
  },
  async reorder(ids) {
    return apiFetch("/committees/reorder", {
      method: "POST",
      body: { ids },
      auth: true,
    });
  },
};

// --- Управление меню сайта (шапка/подвал) ---
export const MenuApi = {
  async list({ area, tree = true, lang, includeHidden = false } = {}) {
    const params = new URLSearchParams();
    if (area) params.set("area", area);
    if (tree) params.set("tree", "true");
    if (lang) params.set("lang", lang);
    if (includeHidden) params.set("includeHidden", "true");
    const qs = params.toString();
    return apiFetch(`/menu${qs ? `?${qs}` : ""}`, { method: "GET", auth: includeHidden });
  },
  async get(id) {
    return apiFetch(`/menu/${id}`, { method: "GET", auth: false });
  },
  async create(payload) {
    return apiFetch("/menu", { method: "POST", body: payload, auth: true });
  },
  async update(id, payload) {
    return apiFetch(`/menu/${id}`, { method: "PATCH", body: payload, auth: true });
  },
  async remove(id) {
    return apiFetch(`/menu/${id}`, { method: "DELETE", auth: true });
  },
  async reorder(items) {
    return apiFetch("/menu/reorder", { method: "POST", body: { items }, auth: true });
  },
  async listGroups(area) {
    const qs = area ? `?area=${encodeURIComponent(area)}` : "";
    return apiFetch(`/menu/groups${qs}`, { method: "GET", auth: false });
  },
  async createGroup(payload) {
    return apiFetch("/menu/groups", { method: "POST", body: payload, auth: true });
  },
  async updateGroup(id, payload) {
    return apiFetch(`/menu/groups/${id}`, { method: "PATCH", body: payload, auth: true });
  },
  async removeGroup(id) {
    return apiFetch(`/menu/groups/${id}`, { method: "DELETE", auth: true });
  },
};

// --- Настройки шапки и подвала ---
export const SiteApi = {
  async getAll() {
    return apiFetch("/site", { method: "GET", auth: false });
  },
  async getHeader() {
    return apiFetch("/site/header", { method: "GET", auth: false });
  },
  async getFooter() {
    return apiFetch("/site/footer", { method: "GET", auth: false });
  },
  async updateHeader(payload) {
    return apiFetch("/site/header", { method: "PATCH", body: payload, auth: true });
  },
  async updateFooter(payload) {
    return apiFetch("/site/footer", { method: "PATCH", body: payload, auth: true });
  },
};

// --- Загрузка файлов ---
export const UploadApi = {
  async upload(file) {
    const body = new FormData();
    body.append("file", file);
    return apiFetchMultipart("/files/upload", { method: "POST", formData: body, auth: true });
  },
  async uploadMany(files) {
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    return apiFetchMultipart("/files/upload-many", { method: "POST", formData: body, auth: true });
  },
};

// --- Аппарат ---
export const ApparatusApi = {
  async getStructure() {
    return apiFetch("/apparatus", { method: "GET", auth: false });
  },
  async listDepartments({ all = false } = {}) {
    const qs = all ? "?all=true" : "";
    return apiFetch(`/apparatus/departments${qs}`, { method: "GET", auth: all });
  },
  async getDepartment(id) {
    return apiFetch(`/apparatus/departments/${id}`, { method: "GET", auth: false });
  },
  async createDepartment(payload) {
    return apiFetch("/apparatus/departments", { method: "POST", body: payload, auth: true });
  },
  async updateDepartment(id, payload) {
    return apiFetch(`/apparatus/departments/${id}`, { method: "PATCH", body: payload, auth: true });
  },
  async removeDepartment(id) {
    return apiFetch(`/apparatus/departments/${id}`, { method: "DELETE", auth: true });
  },
  async reorderDepartments(ids) {
    return apiFetch("/apparatus/departments/reorder", { method: "POST", body: { ids }, auth: true });
  },
  async listEmployees({ departmentId, role, all = false } = {}) {
    const params = new URLSearchParams();
    if (departmentId) params.set("departmentId", String(departmentId));
    if (role) params.set("role", role);
    if (all) params.set("all", "true");
    const qs = params.toString();
    return apiFetch(`/apparatus/employees${qs ? `?${qs}` : ""}`, { method: "GET", auth: all });
  },
  async getEmployee(id) {
    return apiFetch(`/apparatus/employees/${id}`, { method: "GET", auth: false });
  },
  async createEmployee(payload) {
    return apiFetch("/apparatus/employees", { method: "POST", body: payload, auth: true });
  },
  async updateEmployee(id, payload) {
    return apiFetch(`/apparatus/employees/${id}`, { method: "PATCH", body: payload, auth: true });
  },
  async removeEmployee(id) {
    return apiFetch(`/apparatus/employees/${id}`, { method: "DELETE", auth: true });
  },
  async reorderEmployees(ids) {
    return apiFetch("/apparatus/employees/reorder", { method: "POST", body: { ids }, auth: true });
  },
  async uploadEmployeeImage(id, file) {
    const body = new FormData();
    body.append("image", file);
    return apiFetchMultipart(`/apparatus/employees/${id}/media`, { method: "POST", formData: body, auth: true });
  },
};

// --- Фотоальбомы ---
export const PhotoAlbumApi = {
  async list({ publishedOnly = true, withPhotos = false, lang } = {}) {
    const params = new URLSearchParams();
    params.set("publishedOnly", publishedOnly ? "true" : "false");
    if (withPhotos) params.set("withPhotos", "true");
    if (lang) params.set("lang", lang);
    return apiFetch(`/photo-albums?${params}`, { method: "GET", auth: !publishedOnly });
  },
  async years() {
    return apiFetch("/photo-albums/years", { method: "GET", auth: false });
  },
  async get(id) {
    return apiFetch(`/photo-albums/${id}`, { method: "GET", auth: false });
  },
  async getBySlug(slug, lang) {
    const qs = lang ? `?lang=${encodeURIComponent(lang)}` : "";
    return apiFetch(`/photo-albums/slug/${encodeURIComponent(slug)}${qs}`, {
      method: "GET",
      auth: false,
    });
  },
  async create(payload) {
    return apiFetch("/photo-albums", { method: "POST", body: payload, auth: true });
  },
  async update(id, payload) {
    return apiFetch(`/photo-albums/${id}`, { method: "PATCH", body: payload, auth: true });
  },
  async remove(id) {
    return apiFetch(`/photo-albums/${id}`, { method: "DELETE", auth: true });
  },
  async uploadPhotos(id, files, captions = []) {
    const body = new FormData();
    files.forEach((file) => body.append("photos", file));
    body.append("captions", JSON.stringify(captions));
    return apiFetchMultipart(`/photo-albums/${id}/photos`, { method: "POST", formData: body, auth: true });
  },
  async updatePhoto(albumId, photoId, payload) {
    return apiFetch(`/photo-albums/${albumId}/photos/${photoId}`, {
      method: "PATCH",
      body: payload,
      auth: true,
    });
  },
  async removePhoto(albumId, photoId) {
    return apiFetch(`/photo-albums/${albumId}/photos/${photoId}`, { method: "DELETE", auth: true });
  },
  async setCover(albumId, fileId) {
    return apiFetch(`/photo-albums/${albumId}/cover`, {
      method: "POST",
      body: { fileId },
      auth: true,
    });
  },
};
