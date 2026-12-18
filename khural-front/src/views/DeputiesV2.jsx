import React from "react";
import { useData } from "../context/DataContext.jsx";
import { useI18n } from "../context/I18nContext.jsx";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, Pagination } from "antd";
import SideNav from "../components/SideNav.jsx";
import DataState from "../components/DataState.jsx";
import ScrollToTop from "../components/ScrollToTop.jsx";
import { PersonsApi, CommitteesApi, ConvocationsApi } from "../api/client.js";
import { normalizeFilesUrl } from "../utils/filesUrl.js";
import {
  getFactionsFromBio,
  getDistrictsFromBio,
  normalizeFactionKey,
  canonicalizeFactionDisplay,
  districtNamesMatch,
  buildFactionOptions,
  buildDistrictOptions,
} from "../utils/deputyFilterOptions.js";
import { formatConvocationLabelWithYears, normalizeConvocationToCanonical, mapOldSiteConvocationIdToCanonical } from "../utils/convocationLabels.js";
import { getDeputyStructureMetaRows } from "../utils/deputyStructureLabels.js";
import { MailIcon, PhoneIcon } from "../components/icons/LinearIcons.jsx";

function deputyMatchesFaction(deputy, factionName) {
  if (!factionName || factionName === "Все") return true;
  const key = normalizeFactionKey(factionName);
  const dFaction = String(deputy?.faction || "").trim();
  if (dFaction) {
    const dKey = normalizeFactionKey(dFaction);
    if (dKey === key) return true;
    if (key.length >= 3 && (dKey.includes(key) || key.includes(dKey))) return true;
  }
  const bio = deputy?.biography || deputy?.bio || deputy?.description || "";
  const fromBio = getFactionsFromBio(bio);
  if (fromBio.some((f) => normalizeFactionKey(f) === key)) return true;
  return fromBio.some((f) => {
    const fKey = normalizeFactionKey(f);
    return key.length >= 3 && (fKey.includes(key) || key.includes(fKey));
  });
}

function deputyMatchesDistrict(deputy, districtName) {
  if (!districtName || districtName === "Все") return true;
  const dDistrict = String(deputy?.district || deputy?.electoralDistrict || "").trim();
  const bio = deputy?.biography || deputy?.bio || deputy?.description || "";
  const fromBio = getDistrictsFromBio(bio);
  return (
    (dDistrict && districtNamesMatch(dDistrict, districtName)) ||
    fromBio.some((district) => districtNamesMatch(district, districtName))
  );
}

function normalizeDeputySearchText(value) {
  return String(value ?? "")
    .toLocaleLowerCase("ru-RU")
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim();
}

function deputyMatchesSearch(deputy, query) {
  if (!query) return true;
  const name = [
    deputy?.name,
    deputy?.fullName,
    deputy?.full_name,
    deputy?.surname,
    deputy?.firstName,
    deputy?.first_name,
    deputy?.middleName,
    deputy?.middle_name,
  ]
    .filter(Boolean)
    .join(" ");
  return normalizeDeputySearchText(name).includes(query);
}

const CONVOCATION_ORDER = ["IV", "III", "II", "I", "Все"];
const STORAGE_KEY = "khural_deputies_overrides_v1";
const STATUS_OPTIONS = [
  { value: "active", label: "Действующие" },
  { value: "ended", label: "Прекратившие полномочия" },
  { value: "all", label: "Все" },
];

const DIGIT_TO_ROMAN = {
  1: "I",
  2: "II",
  3: "III",
  4: "IV",
  5: "V",
  6: "VI",
  7: "VII",
  8: "VIII",
  9: "IX",
  10: "X",
};

function normalizeConvocationToken(raw) {
  const s = String(raw || "").replace(/\u00A0/g, " ").trim();
  if (!s) return "";
  if (s.toLowerCase() === "все") return "Все";
  // Strip common words to avoid "VIII созыв созыв"
  const cleaned = s
    .replace(/\(.*?\)/g, " ")
    .replace(/архив/gi, " ")
    .replace(/созыв(а|ы)?/gi, " ")
    .replace(/\s*г\.?о?д\.?$/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const roman = cleaned.match(/\b([IVX]{1,8})\b/i);
  if (roman) return normalizeConvocationToCanonical(roman[1].toUpperCase());
  const numMatch = cleaned.match(/\b(\d{1,4})\b/);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (n >= 2010 && n <= 2030) return normalizeConvocationToCanonical(String(n));
    if (n >= 1 && n <= 10) return normalizeConvocationToCanonical(DIGIT_TO_ROMAN[n] || numMatch[1]);
    if (n === 11) return "II";
    return normalizeConvocationToCanonical(numMatch[1]);
  }
  return normalizeConvocationToCanonical(cleaned) || cleaned;
}

function formatConvocationLabel(token) {
  return formatConvocationLabelWithYears(token);
}

function getFiltersFromRoute(route) {
  const query = route?.split("?")[1]?.split("#")[0] || "";
  const params = new URLSearchParams(query);
  const requestedStatus = String(params.get("status") || "all").toLowerCase();
  return {
    convocation: normalizeConvocationToken(params.get("convocation") || "Все"),
    status: STATUS_OPTIONS.some((option) => option.value === requestedStatus) ? requestedStatus : "active",
    committeeId: params.get("committee") || "Все",
    faction: params.get("faction") || "Все",
    district: params.get("district") || "Все",
    searchQuery: params.get("q") || "",
  };
}

function safeParse(json) {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function readOverrides() {
  if (typeof window === "undefined") return { created: [], updatedById: {}, deletedIds: [] };
  const raw = window.localStorage?.getItem(STORAGE_KEY) || "";
  const parsed = safeParse(raw);
  if (!parsed || typeof parsed !== "object") return { created: [], updatedById: {}, deletedIds: [] };
  return {
    created: Array.isArray(parsed.created) ? parsed.created : [],
    updatedById: parsed.updatedById && typeof parsed.updatedById === "object" ? parsed.updatedById : {},
    deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
  };
}

function mergeDeputies(base, overrides) {
  const list = Array.isArray(base) ? base : [];
  const created = Array.isArray(overrides?.created) ? overrides.created : [];
  const updatedById = overrides?.updatedById && typeof overrides.updatedById === "object" ? overrides.updatedById : {};
  const deleted = new Set((overrides?.deletedIds || []).map((x) => String(x)));

  const out = [];
  const seen = new Set();

  for (const d of list) {
    const id = String(d?.id ?? "");
    if (!id) continue;
    if (deleted.has(id)) continue;
    const patch = updatedById[id];
    const merged = patch ? { ...d, ...patch } : d;
    // Ensure status fields are preserved as booleans
    merged.mandateEnded = Boolean(merged.mandateEnded ?? merged.mandate_ended);
    merged.isDeceased = Boolean(merged.isDeceased ?? merged.is_deceased);
    out.push(merged);
    seen.add(id);
  }

  for (const d of created) {
    const id = String(d?.id ?? "");
    if (!id) continue;
    if (deleted.has(id)) continue;
    if (seen.has(id)) continue;
    // Ensure status fields are preserved as booleans
    d.mandateEnded = Boolean(d.mandateEnded ?? d.mandate_ended);
    d.isDeceased = Boolean(d.isDeceased ?? d.is_deceased);
    out.push(d);
    seen.add(id);
  }

  return out;
}

function toDisplay(v) {
  if (v === undefined || v === null) return "";
  const stripTags = (s) => String(s || "").replace(/<[^>]*>/g, "").trim();
  if (typeof v === "string") return stripTags(v);
  if (typeof v === "number") return String(v);
  if (typeof v === "object") {
    // receptionSchedule may be stored as object with notes
    if (typeof v?.notes === "string") return stripTags(v.notes);
    return stripTags(v.name || v.title || v.label || v.fullName || String(v));
  }
  return stripTags(String(v));
}

function normalizeApiDeputy(p) {
  const toText = (v) => {
    if (v === undefined || v === null) return "";
    if (typeof v === "string") return v.trim();
    if (typeof v === "object") return String(v?.name || v?.title || v?.label || "").trim();
    return String(v).trim();
  };
  const toLink = (v) => {
    if (!v) return "";
    if (typeof v === "string") return v.trim();
    if (Array.isArray(v)) {
      for (const item of v) {
        const got = toLink(item);
        if (got) return got;
      }
      return "";
    }
    if (typeof v === "object") {
      const direct =
        v.link ||
        v.url ||
        v.src ||
        v.path ||
        v.file?.link ||
        v.file?.url ||
        v.image?.link ||
        v.image?.url ||
        v.previewPictureUrl ||
        v.IE_PREVIEW_PICTURE ||
        "";
      if (direct) return String(direct).trim();
      const id = v.id || v.file?.id || v.imageId || v.image_id || v.photoId || v.photo_id || v.avatarId || v.avatar_id;
      if (id) return `/files/v2/${String(id).trim()}`;
    }
    return "";
  };
  if (!p || typeof p !== "object") return null;
  const id = String(p.id ?? p._id ?? p.personId ?? "");
  if (!id) return null;
  const name = toText(p.fullName || p.full_name || p.name);
  const district = toText(
    p.electoralDistrict ||
      p.electoral_district ||
      (Array.isArray(p.districts) && p.districts[0]?.name) ||
      p.district
  );
  const faction = toText(p.faction || (Array.isArray(p.factions) && p.factions[0]?.name));
  const convocations = (() => {
    const arr = Array.isArray(p.convocations) ? p.convocations : [];
    const names = arr
      .map((c) => (c && typeof c === "object" ? c.name : c))
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    const single = toText(p.convocationNumber || p.convocation || p.convocation_number);
    const merged = [...new Set([...names, ...(single ? [single] : [])])];
    return merged;
  })();
  const convocation = convocations[0] || toText(p.convocationNumber || p.convocation || p.convocation_number);
  const biography = p.biography || p.bio || p.description || "";
  const contacts = {
    phone: toText(p.phoneNumber || p.phone_number || p.phone || p.contacts?.phone),
    email: toText(p.email || p.contacts?.email),
  };
  const photo = normalizeFilesUrl(
    toLink(p?.image) ||
      toLink(p?.photo) ||
      toLink(p?.avatar) ||
      toLink(p?.media) ||
      toLink(p?.files) ||
      toLink(p?.attachments) ||
      toText(p?.photoUrl || p?.photo_url || p?.previewPictureUrl || p?.IE_PREVIEW_PICTURE) ||
      ""
  );
  // В карточках не показываем длинный текст/биографию в должности — только короткая должность или пусто («Депутат»)
  const positionRaw = toText(p.position || p.role);
  const position =
    positionRaw.length <= 80 &&
    !/родился|родилась|окончил|окончила|работал|работала|награды|награжден|избран|назначен|образование/i.test(
      positionRaw
    )
      ? positionRaw
      : "";

  return {
    ...p,
    id,
    name: name || p.name || "",
    fullName: name,
    district,
    electoralDistrict: district,
    faction,
    convocation,
    convocationNumber: convocation,
    convocations,
    mandateEnded:
      Boolean(p.mandateEnded ?? p.mandate_ended) ||
      p.isActive === false ||
      p.is_active === false,
    isDeceased: Boolean(p.isDeceased ?? p.is_deceased),
    contacts,
    photo,
    position,
    biography,
    bio: p.bio || biography,
    description: p.description || biography,
  };
}

function normalizeDedupName(s) {
  return String(s ?? "")
    .replace(/[^\p{L}\p{M}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Собирает все созывы депутата из любых источников (persons_info, статика, API) в канонические токены. */
function collectConvocationTokens(...sources) {
  const out = [];
  for (const source of sources) {
    if (source == null) continue;
    const values = Array.isArray(source) ? source : [source];
    for (const item of values) {
      if (item == null) continue;
      const raw =
        typeof item === "object"
          ? item.name ?? item.number ?? item.title ?? item.label ?? item.id
          : item;
      const token = normalizeConvocationToken(raw);
      if (token && token !== "Все" && !out.includes(token)) out.push(token);
    }
  }
  return out;
}

function mergeByIdPreferApi(baseDeputies, apiDeputies) {
  const base = Array.isArray(baseDeputies) ? baseDeputies : [];
  const api = Array.isArray(apiDeputies) ? apiDeputies : [];
  const apiById = new Map(api.map((d) => [String(d.id), d]));
  const out = [];
  const seen = new Set();
  // Дедупликация по ФИО: админ мог создать дубль существующего депутата
  // (другой id в API, то же имя) — показываем одну карточку.
  const seenByName = new Map();
  const hasValue = (v) => {
    if (v === undefined || v === null) return false;
    const s = String(v).trim();
    return s !== "" && s !== "undefined" && s !== "null";
  };

  for (const d of base) {
    const id = String(d?.id ?? "");
    if (!id) continue;
    const nameKey = normalizeDedupName(d?.name ?? "");
    if (nameKey && seenByName.has(nameKey)) continue; // дубль внутри base
    const apiD = apiById.get(id);
    const merged = apiD ? { ...d, ...apiD } : d;
    if (apiD && !hasValue(apiD.photo) && hasValue(d.photo)) {
      merged.photo = d.photo;
    }
    // Объединяем созывы из persons_info/статики и API: если депутат привязан к созыву
    // в любом из источников, он должен отображаться в этом созыве.
    const convocations = collectConvocationTokens(
      d?.convocations,
      d?.convocation,
      d?.convocationNumber,
      apiD?.convocations,
      apiD?.convocation
    );
    if (convocations.length) {
      merged.convocations = convocations;
      merged.convocation = hasValue(d?.convocation) ? d.convocation : convocations[0];
      merged.convocationNumber = merged.convocation;
    }
    // Не затирать контакты из DataContext/person info, если API не вернул телефон/почту
    if (apiD && d?.contacts) {
      merged.contacts = merged.contacts && typeof merged.contacts === "object" ? { ...merged.contacts } : {};
      if (!hasValue(merged.contacts.phone) && hasValue(d.contacts?.phone)) {
        merged.contacts.phone = d.contacts.phone;
      }
      if (!hasValue(merged.contacts.email) && hasValue(d.contacts?.email)) {
        merged.contacts.email = d.contacts.email;
      }
    }
    // Ensure status fields are preserved as booleans (prefer API values)
    merged.mandateEnded = Boolean(merged.mandateEnded ?? merged.mandate_ended);
    merged.isDeceased = Boolean(merged.isDeceased ?? merged.is_deceased);
    out.push(merged);
    seen.add(id);
    if (nameKey) seenByName.set(nameKey, merged);
  }
  for (const d of api) {
    const id = String(d?.id ?? "");
    if (!id) continue;
    if (seen.has(id)) continue;
    // Дубль по ФИО (создан из админки) — мержим в уже существующую карточку,
    // а не добавляем вторую.
    const nameKey = normalizeDedupName(d?.name ?? d?.fullName ?? "");
    if (nameKey && seenByName.has(nameKey)) {
      const existing = seenByName.get(nameKey);
      Object.assign(existing, { ...d, id: existing.id, name: existing.name || d?.name });
      continue;
    }
    // Ensure status fields are preserved as booleans
    d.mandateEnded = Boolean(d.mandateEnded ?? d.mandate_ended);
    d.isDeceased = Boolean(d.isDeceased ?? d.is_deceased);
    out.push(d);
    seen.add(id);
    if (nameKey) seenByName.set(nameKey, d);
  }
  return out;
}

export default function DeputiesV2() {
  const {
    deputies: baseDeputies,
    committees,
    factions: structureFactions,
    districts: structureDistricts,
    convocations: structureConvocations,
    loading,
    errors,
    reload,
  } = useData();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname() || "/deputies";
  const searchParams = useSearchParams();
  const queryString = searchParams ? searchParams.toString() : "";
  const route = React.useMemo(
    () => (queryString ? `${pathname}?${queryString}` : pathname),
    [pathname, queryString],
  );

  // Динамический заголовок на основе URL
  const pageTitle = React.useMemo(() => {
    const pathname = route?.split("?")[0] || "";
    const queryString = route?.split("?")[1] || "";
    const params = new URLSearchParams(queryString);
    const convocation = params.get("convocation");
    const status = params.get("status");

    if (pathname === '/deputies/ended') return "Депутаты завершившие полномочия";
    
    if (pathname === '/deputies') {
      if (status === 'ended') return "Депутаты завершившие полномочия";
      if (status === 'active') return "Действующие депутаты";
      // Если явно выбраны "Все" созывы
      if (convocation === 'Все') return "Депутаты всех созывов";
      // Если выбран конкретный созыв (не Все и не пустой)
      if (convocation && convocation !== 'Все') {
        const convocationDecoded = decodeURIComponent(convocation);
        if (convocationDecoded === 'IV') return "Депутаты IV созыва";
        if (convocationDecoded === 'III') return "Депутаты III созыва";
        if (convocationDecoded === 'II') return "Депутаты II созыва";
        if (convocationDecoded === 'I') return "Депутаты I созыва";
      }
      // По умолчанию (без параметров) — просто "Депутаты"
    }
    
    return t("deputies");
  }, [route, t]);

  const [overrides, setOverrides] = React.useState(() => readOverrides());
  const [apiDeputies, setApiDeputies] = React.useState([]);
  const [apiBusy, setApiBusy] = React.useState(false);
  const initialFilters = getFiltersFromRoute(route);
  
  // Filter options from API
  const [apiFactions, setApiFactions] = React.useState([]);
  const [apiDistricts, setApiDistricts] = React.useState([]);
  const [apiConvocations, setApiConvocations] = React.useState([]);
  const [apiCommittees, setApiCommittees] = React.useState([]);
  const [filtersLoading, setFiltersLoading] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const DEPUTIES_PAGE_SIZE = 12;

  // Load filters from API
  React.useEffect(() => {
    let alive = true;
    const loadFilters = async () => {
      setFiltersLoading(true);
      try {
        const [factionsRes, districtsRes, convocationsRes, committeesRes] = await Promise.all([
          PersonsApi.listFactionsAll().catch(() => []),
          PersonsApi.listDistrictsAll().catch(() => []),
          PersonsApi.listConvocationsAll().catch(() => []),
          CommitteesApi.list({ all: true }).catch(() => []),
        ]);

        if (!alive) return;

        // Normalize factions
        const factions = Array.isArray(factionsRes) ? factionsRes : [];
        const normalizedFactions = factions
          .map((f) => {
            if (typeof f === "string") return f;
            if (f && typeof f === "object") return f.name || f.title || f.label || String(f);
            return String(f || "");
          })
          .filter((f) => f && f.trim() !== "");
        setApiFactions(normalizedFactions);

        // Normalize districts
        const districts = Array.isArray(districtsRes) ? districtsRes : [];
        const normalizedDistricts = districts
          .map((d) => {
            if (typeof d === "string") return d;
            if (d && typeof d === "object") return d.name || d.title || d.label || String(d);
            return String(d || "");
          })
          .filter((d) => d && d.trim() !== "");
        setApiDistricts(normalizedDistricts);

        // Normalize convocations
        const convocations = Array.isArray(convocationsRes) ? convocationsRes : [];
        const normalizedConvocations = convocations
          .map((c) => {
            if (typeof c === "string") return normalizeConvocationToken(c);
            if (c && typeof c === "object") {
              const fromId = mapOldSiteConvocationIdToCanonical(c.id);
              if (fromId) return fromId;
              const name = c.number || c.name || c.title || c.label || String(c);
              return normalizeConvocationToken(name);
            }
            return normalizeConvocationToken(String(c || ""));
          })
          .filter((c) => c && c !== "Все");
        setApiConvocations(normalizedConvocations);

        // Normalize committees
        const committees = Array.isArray(committeesRes) ? committeesRes : [];
        setApiCommittees(committees);
      } catch (error) {
        console.error("Failed to load filters from API:", error);
      } finally {
        if (alive) setFiltersLoading(false);
      }
    };

    loadFilters();
    return () => {
      alive = false;
    };
  }, []);

  React.useEffect(() => {
    let alive = true;
    const loadApi = async () => {
      setApiBusy(true);
      try {
        const [res, convocationsList] = await Promise.all([
          PersonsApi.list().catch(() => null),
          ConvocationsApi.list({ activeOnly: false }).catch(() => []),
        ]);
        const arr = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
        const list = Array.isArray(convocationsList) ? convocationsList : [];
        const resolveOneConvocationId = (cid) => {
          if (cid == null || cid === "") return "";
          const idStr = String(cid);
          const oldMapped = mapOldSiteConvocationIdToCanonical(cid);
          if (oldMapped) return oldMapped;
          const found = list.find((c) => String(c?.id) === idStr || String(c?.number) === idStr);
          if (!found) return "";
          const name = found?.name ?? found?.number ?? "";
          return normalizeConvocationToken(name) || String(name).trim();
        };
        const resolveConvocation = (p) => {
          const cid = p?.convocationId ?? p?.convocation_id ?? p?.convocation?.id ?? (Array.isArray(p?.convocationIds) && p.convocationIds?.[0]) ?? (Array.isArray(p?.convocation_ids) && p.convocation_ids?.[0]);
          return resolveOneConvocationId(cid);
        };
        const mapped = arr
          .map((p) => {
            const normalized = normalizeApiDeputy(p);
            const rawIds = Array.isArray(p?.convocationIds) ? p.convocationIds : Array.isArray(p?.convocation_ids) ? p.convocation_ids : [];
            const singleCid = p?.convocationId ?? p?.convocation_id ?? p?.convocation?.id ?? rawIds[0];
            const resolvedTokens = rawIds.length
              ? [...new Set(rawIds.map(resolveOneConvocationId).filter(Boolean))]
              : singleCid != null && singleCid !== ""
                ? [resolveOneConvocationId(singleCid)].filter(Boolean)
                : [];
            if (resolvedTokens.length > 0) {
              if (!normalized.convocation) normalized.convocation = resolvedTokens[0];
              normalized.convocationNumber = normalized.convocation;
              if (!Array.isArray(normalized.convocations) || normalized.convocations.length === 0) {
                normalized.convocations = resolvedTokens;
              }
            }
            return normalized;
          })
          .filter(Boolean);
        if (alive) setApiDeputies(mapped);
      } finally {
        if (alive) setApiBusy(false);
      }
    };

    const onCustom = () => {
      setOverrides(readOverrides());
      loadApi();
      // Also trigger a DataContext reload for cases when API is available publicly
      reload();
    };
    const onStorage = (e) => {
      if (e?.key === STORAGE_KEY) {
        setOverrides(readOverrides());
        loadApi();
        reload();
      }
    };
    window.addEventListener("khural:deputies-updated", onCustom);
    window.addEventListener("storage", onStorage);
    loadApi();
    return () => {
      alive = false;
      window.removeEventListener("khural:deputies-updated", onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const deputies = React.useMemo(() => {
    // The standalone API request may return only a partial list; DataContext
    // supplements it with the complete deputies dataset before marking it ready.
    const apiList = loading?.deputies ? [] : apiDeputies;
    const withApi = mergeByIdPreferApi(baseDeputies, apiList);
    return mergeDeputies(withApi, overrides);
  }, [baseDeputies, apiDeputies, overrides, loading?.deputies]);

  const getDeputyConvocations = React.useCallback((d) => {
    const list = Array.isArray(d?.convocations) ? d.convocations : [];
    const stringItems = list
      .map((x) => (typeof x === "string" ? x : x?.name || x?.title || x?.label || ""))
      .map((x) => normalizeConvocationToken(x))
      .filter(Boolean);
    const fallback = normalizeConvocationToken(d?.convocation || d?.convocationNumber || d?.convocation_number || "");
    const out = [...new Set([...stringItems, ...(fallback ? [fallback] : [])])].filter(Boolean);
    return out;
  }, []);

  const isEndedDeputy = React.useCallback(
    (d) =>
      Boolean(d?.mandateEnded || d?.mandate_ended || d?.isDeceased || d?.is_deceased) ||
      d?.isActive === false ||
      d?.is_active === false,
    []
  );

  // Filters per structure
  // Default: show all deputies (all convocations, all statuses).
  const [convocation, setConvocation] = React.useState(initialFilters.convocation);
  const [committeeId, setCommitteeId] = React.useState(initialFilters.committeeId);
  const [faction, setFaction] = React.useState(initialFilters.faction);
  const [district, setDistrict] = React.useState(initialFilters.district);
  const [searchQuery, setSearchQuery] = React.useState(initialFilters.searchQuery);
  // Direct visits to /deputies show all deputies; explicit status filters narrow the list.
  const [status, setStatus] = React.useState(initialFilters.status);

  // Reset page when filters change
  React.useEffect(() => {
    setPage(1);
  }, [convocation, status, committeeId, faction, district, searchQuery]);

  const districts = React.useMemo(() => {
    const toStr = (item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object") return String(item.name || item.title || item.label || item).trim();
      return String(item || "").trim();
    };
    const existing = [
      ...(Array.isArray(apiDistricts) ? apiDistricts : []).map(toStr).filter(Boolean),
      ...(Array.isArray(structureDistricts) ? structureDistricts : []).map(toStr).filter(Boolean),
    ];
    const allDistricts = buildDistrictOptions(existing, deputies);
    const numberedDistricts = new Set();
    const otherDistricts = [];
    allDistricts.forEach((value) => {
      const match = String(value).match(
        /№\s*(\d+)\b|(?:избирательный\s+)?округ\s*#?\s*№?\s*(\d+)\b|^\s*(\d+)\s*(?:-й|ый)?\s*округ/i
      );
      const number = match?.slice(1).find(Boolean);
      if (number) numberedDistricts.add(Number(number));
      else otherDistricts.push(value);
    });
    for (let number = 1; number <= 16; number += 1) numberedDistricts.add(number);
    const merged = [
      ...[...numberedDistricts].sort((a, b) => a - b).map((number) => `Округ №${number}`),
      ...otherDistricts,
    ];
    return ["Все", ...merged];
  }, [apiDistricts, structureDistricts, deputies]);

  // Use the admin convocation list when available, but never expose V–VIII on the deputies page.
  const convocations = React.useMemo(() => {
    const sources = [
      ...(Array.isArray(apiConvocations) ? apiConvocations : []),
      ...(Array.isArray(structureConvocations) ? structureConvocations : []),
    ];
    const available = new Set(
      sources.map(normalizeConvocationToken).filter((token) => CONVOCATION_ORDER.includes(token) && token !== "Все")
    );
    const hasSource = sources.length > 0;
    return [
      "Все",
      ...CONVOCATION_ORDER.filter(
        (token) => token !== "Все" && (!hasSource || available.has(token))
      ),
    ];
  }, [apiConvocations, structureConvocations]);

  // Некорректное или удаленное из списка значение из URL возвращаем к «Все». Известные созывы (I–IV) сохраняем даже когда
  // по ним нет депутатов — иначе ссылки бокового меню молча сбрасывались бы на «Все созывы».
  React.useEffect(() => {
    if (convocation !== "Все" && !CONVOCATION_ORDER.includes(convocation)) {
      setConvocation("Все");
    }
  }, [convocation]);

  const factions = React.useMemo(() => {
    const toStr = (item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object") return String(item.name || item.title || item.label || item).trim();
      return String(item || "").trim();
    };
    const existing = [
      ...(Array.isArray(apiFactions) ? apiFactions : []).map(toStr).filter(Boolean),
      ...(Array.isArray(structureFactions) ? structureFactions : []).map(toStr).filter(Boolean),
    ];
    const merged = buildFactionOptions(existing, deputies);
    return ["Все", ...merged];
  }, [apiFactions, structureFactions, deputies]);

  const committeeOptions = React.useMemo(() => {
    const apiItems = Array.isArray(apiCommittees) && apiCommittees.length > 0 ? apiCommittees : [];
    const structureItems = Array.isArray(committees) ? committees : [];
    const items = apiItems.length > 0 ? apiItems : structureItems;
    return ["Все", ...items.map((c) => (c != null && c.id != null ? String(c.id) : "")).filter(Boolean)];
  }, [apiCommittees, committees]);

  const committeeMatcher = React.useMemo(() => {
    if (committeeId === "Все" || !committeeId) return null;
    const apiItems = Array.isArray(apiCommittees) && apiCommittees.length > 0 ? apiCommittees : [];
    const structureItems = Array.isArray(committees) ? committees : [];
    const allCommittees = apiItems.length > 0 ? apiCommittees : structureItems;
    const idNorm = String(committeeId).trim();
    const c = allCommittees.find((x) => x != null && String(x.id) === idNorm);
    if (!c) return null;
    const ids = new Set();
    const names = new Set();
    (c.members || []).forEach((m) => {
      if (!m) return;
      const mid = m.id ?? m.personId ?? m.deputyId ?? m.person_id;
      if (mid != null && mid !== "") ids.add(String(mid));
      const mn = [m.name, m.fullName, m.full_name].filter(Boolean);
      mn.forEach((n) => {
        const s = String(n).trim();
        if (s) names.add(s);
      });
    });
    return { ids, names };
  }, [committeeId, apiCommittees, committees]);

  const filtered = React.useMemo(() => {
    const base = Array.isArray(deputies) ? deputies : [];
    const query = normalizeDeputySearchText(searchQuery);
    return base.filter((d) => {
      const ended = isEndedDeputy(d);
      if (status === "active" && ended) return false;
      if (status === "ended" && !ended) return false;

      if (!deputyMatchesSearch(d, query)) return false;
      if (faction !== "Все" && !deputyMatchesFaction(d, faction)) return false;
      if (district !== "Все" && !deputyMatchesDistrict(d, district)) return false;
      if (committeeMatcher) {
        const did = d?.id != null ? String(d.id) : "";
        if (did && committeeMatcher.ids.has(did)) return true;
        const dName = String(d?.name ?? "").trim();
        const dFull = String(d?.fullName ?? d?.name ?? "").trim();
        if (dName && committeeMatcher.names.has(dName)) return true;
        if (dFull && committeeMatcher.names.has(dFull)) return true;
        if (dName !== dFull && dFull && committeeMatcher.names.has(dName)) return true;
        return false;
      }
      return true;
    });
  }, [deputies, status, searchQuery, faction, district, committeeMatcher, isEndedDeputy]);

  const filteredByConvocation = React.useMemo(() => {
    const base = Array.isArray(filtered) ? filtered : [];
    const list = convocation === "Все" ? base : base.filter((d) => getDeputyConvocations(d).includes(convocation));

    // Stable, nice ordering: by convocation (VIII..I), then by name.
    const order = CONVOCATION_ORDER.filter((x) => x !== "Все");
    const rankOf = (c) => {
      const idx = order.indexOf(String(c || ""));
      return idx === -1 ? 999 : idx;
    };
    const getBestConv = (d) => {
      const ds = getDeputyConvocations(d);
      if (!ds || ds.length === 0) return "";
      // pick best (highest in order)
      let best = ds[0];
      for (const c of ds) {
        if (rankOf(c) < rankOf(best)) best = c;
      }
      return best;
    };

    return [...list].sort((a, b) => {
      // Сначала действующие, затем заранее завершившие полномочия.
      const ea = isEndedDeputy(a) ? 1 : 0;
      const eb = isEndedDeputy(b) ? 1 : 0;
      if (ea !== eb) return ea - eb;
      // When showing all convocations, group implicitly by order (but without headers)
      if (convocation === "Все") {
        const ra = rankOf(getBestConv(a));
        const rb = rankOf(getBestConv(b));
        if (ra !== rb) return ra - rb;
        // Put "Без созыва" to the bottom
        if (ra === 999) return 1;
      }
      const na = String(a?.name || a?.fullName || "").toLowerCase();
      const nb = String(b?.name || b?.fullName || "").toLowerCase();
      return na.localeCompare(nb, "ru");
    });
  }, [filtered, convocation, getDeputyConvocations, isEndedDeputy]);

  // Действующие депутаты пагинируются, завершившие полномочия показываются отдельным блоком ниже —
  // чтобы группа «заранее завершившие полномочия» была видна на любом фильтре и любой странице.
  const activePool = React.useMemo(
    () => filteredByConvocation.filter((d) => !isEndedDeputy(d)),
    [filteredByConvocation, isEndedDeputy]
  );
  const endedPool = React.useMemo(
    () => filteredByConvocation.filter((d) => isEndedDeputy(d)),
    [filteredByConvocation, isEndedDeputy]
  );
  const paginatedSource = status === "ended" ? endedPool : activePool;
  const totalPages = Math.ceil(paginatedSource.length / DEPUTIES_PAGE_SIZE);
  const paginatedDeputies = React.useMemo(
    () => paginatedSource.slice((page - 1) * DEPUTIES_PAGE_SIZE, page * DEPUTIES_PAGE_SIZE),
    [paginatedSource, page]
  );

  // Auto scroll to top when page changes
  React.useEffect(() => {
    if (page > 1) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [page]);

  // URL списка депутатов с текущими фильтрами — для ссылки «Назад» со страницы депутата
  const deputiesListUrlWithFilters = React.useMemo(() => {
    const sp = new URLSearchParams();
    if (convocation && convocation !== "Все") sp.set("convocation", convocation);
    if (status && status !== "active") sp.set("status", status);
    if (committeeId && committeeId !== "Все") sp.set("committee", committeeId);
    if (faction && faction !== "Все") sp.set("faction", faction);
    if (district && district !== "Все") sp.set("district", district);
    if (searchQuery.trim()) sp.set("q", searchQuery);
    const q = sp.toString();
    return `/deputies${q ? `?${q}` : ""}`;
  }, [convocation, status, committeeId, faction, district, searchQuery]);

  React.useEffect(() => {
    const filters = getFiltersFromRoute(route);
    setConvocation(filters.convocation);
    setStatus(filters.status);
    setCommitteeId(filters.committeeId);
    setFaction(filters.faction);
    setDistrict(filters.district);
    setSearchQuery(filters.searchQuery);
  }, [route]);

  const updateFilter = (key, value) => {
    const setters = {
      convocation: setConvocation,
      status: setStatus,
      committeeId: setCommitteeId,
      faction: setFaction,
      district: setDistrict,
      searchQuery: setSearchQuery,
    };
    setters[key](value);
    const values = { convocation, status, committeeId, faction, district, [key]: value };
    const sp = new URLSearchParams();
    if (values.convocation && values.convocation !== "Все") sp.set("convocation", values.convocation);
    if (values.status && values.status !== "active") sp.set("status", values.status);
    if (values.committeeId && values.committeeId !== "Все") sp.set("committee", values.committeeId);
    if (values.faction && values.faction !== "Все") sp.set("faction", values.faction);
    if (values.district && values.district !== "Все") sp.set("district", values.district);
    if (values.searchQuery.trim()) sp.set("q", values.searchQuery);
    const q = sp.toString();
    const path = `/deputies${q ? `?${q}` : ""}`;
    router.replace(path);
  };

  // Действующие — текущая страница пагинации; завершившие полномочия — всегда полный список.
  const activeDeputies = status === "ended" ? [] : paginatedDeputies;
  const endedDeputies =
    status === "active" ? [] : status === "ended" ? paginatedDeputies : endedPool;
  const hasVisibleDeputies = activeDeputies.length > 0 || endedDeputies.length > 0;

  const renderDeputyCard = (d) => {
    const photoRaw =
      typeof d.photo === "string"
        ? d.photo
        : d.photo?.link || d.photo?.url || (d.image && (d.image.link || d.image.url)) || d.previewPictureUrl || d.IE_PREVIEW_PICTURE || "";
    const photo = normalizeFilesUrl(photoRaw);
    return (
      <div key={d.id} className="gov-card">
        <div className="gov-card__top">
          {photo ? (
            <img
              className="gov-card__avatar"
              src={photo}
              alt=""
              loading="lazy"
              decoding="async"
              onError={(e) => {
                // Если фото не загрузилось, заменяем на placeholder
                const img = e.target;
                const currentSrc = img.src || photo;

                // Если это URL с khural.rtyva.ru и мы еще не пробовали прокси
                if (/^https?:\/\/khural\.(?:yurta|rtyva)\.site/i.test(currentSrc) && !img.dataset.proxyTried) {
                  img.dataset.proxyTried = "true";
                  const proxyUrl = currentSrc.replace(/^https?:\/\/khural\.(?:yurta|rtyva)\.site/i, "");
                  img.src = proxyUrl;
                } else {
                  // Если прокси не помог, заменяем на placeholder
                  img.style.display = "";
                  img.removeAttribute("src");
                  img.classList.remove("gov-card__avatar");
                  img.classList.add("gov-card__avatar-placeholder");
                }
              }}
            />
          ) : (
            <div className="gov-card__avatar" aria-hidden="true" />
          )}
        </div>
        <div className="gov-card__body">
          <div className="gov-card__name">{toDisplay(d.name)}</div>
          <div className="gov-card__role">Депутат</div>
          <ul className="gov-meta">
            {getDeputyStructureMetaRows(d).map((row) => (
              <li key={row.label}>
                <span>{row.label}:</span>
                <span>{row.value}</span>
              </li>
            ))}
            {d.contacts?.phone && (
              <li>
                <span><PhoneIcon size={15} /></span>
                <span>{toDisplay(d.contacts.phone)}</span>
              </li>
            )}
            {d.contacts?.email && (
              <li>
                <span><MailIcon size={15} /></span>
                <span>{toDisplay(d.contacts.email)}</span>
              </li>
            )}
          </ul>
        </div>
        <div className="gov-card__actions">
          <a
            className="gov-card__btn"
            href={`/government?type=dep&id=${encodeURIComponent(d.id)}&back=${encodeURIComponent(deputiesListUrlWithFilters)}`}
          >
            Подробнее
          </a>
        </div>
      </div>
    );
  };

  return (
    <section className="section deputies-page">
      <div className="container">
        <div className="page-grid">
          <div className="page-grid__main">
            <h1>{pageTitle}</h1>
            <div style={{ marginTop: -6, marginBottom: 14, color: "var(--muted, #6b7280)" }}>
              {status === "ended"
                ? "Раздел: Депутаты завершившие полномочия"
                : status === "active"
                  ? "Раздел: Действующие депутаты"
                  : "Раздел: Все депутаты"}
            </div>
            <DataState
              loading={Boolean(loading?.deputies) && (!deputies || deputies.length === 0)}
              error={errors?.deputies}
              onRetry={reload}
              empty={!loading?.deputies && (!deputies || deputies.length === 0)}
              emptyDescription="Список депутатов пуст"
            >
              <div className="filters filters--deputies">
                <Select
                  value={convocation}
                  onChange={(value) => updateFilter("convocation", value)}
                  popupMatchSelectWidth={false}
                  placement="bottomLeft"
                  options={(Array.isArray(convocations) ? convocations : []).map((c) => ({
                    value: c,
                    label: formatConvocationLabel(c),
                  }))}
                />
                <Select
                  value={status}
                  onChange={(value) => updateFilter("status", value)}
                  popupMatchSelectWidth={false}
                  placement="bottomLeft"
                  options={STATUS_OPTIONS.map((x) => ({
                    value: x.value,
                    label: `Статус: ${x.label}`,
                  }))}
                />
                <Select
                  value={committeeId}
                  onChange={(value) => updateFilter("committeeId", value)}
                  popupMatchSelectWidth={false}
                  placement="bottomLeft"
                  loading={filtersLoading}
                  options={committeeOptions.map((id) => {
                    if (id === "Все") {
                      return { value: "Все", label: "По комитетам: Все" };
                    }
                    // Use API committees if available, otherwise fallback to structure committees
                    const apiItems = Array.isArray(apiCommittees) && apiCommittees.length > 0 ? apiCommittees : [];
                    const structureItems = Array.isArray(committees) ? committees : [];
                    const allCommittees = apiItems.length > 0 ? apiItems : structureItems;
                    const committee = allCommittees.find((c) => c != null && String(c.id) === String(id));
                    return {
                      value: id,
                      label: `По комитетам: ` + (committee?.title || committee?.name || id),
                    };
                  })}
                />
                <Select
                  value={faction}
                  onChange={(value) => updateFilter("faction", value)}
                  popupMatchSelectWidth={false}
                  placement="bottomLeft"
                  options={factions.map((x) => ({
                    value: x,
                    label: x === "Все" ? "По фракциям: Все" : `По фракциям: ${x}`,
                  }))}
                  placeholder="Фракция"
                />
                <Select
                  value={district}
                  onChange={(value) => updateFilter("district", value)}
                  popupMatchSelectWidth={false}
                  placement="bottomLeft"
                  options={districts.map((x) => ({
                    value: x,
                    label: x === "Все" ? "По округам: Все" : `По округам: ${x}`,
                  }))}
                  placeholder="Округ"
                />
                <input
                  type="search"
                  className="deputies-search"
                  value={searchQuery}
                  onChange={(event) => updateFilter("searchQuery", event.target.value)}
                  placeholder="Поиск по ФИО депутата"
                  aria-label="Поиск по ФИО депутата"
                />
              </div>

              <DataState
                loading={apiBusy && !hasVisibleDeputies}
                error={null}
                empty={!hasVisibleDeputies}
                emptyDescription="По выбранным фильтрам ничего не найдено"
              >
                {activeDeputies.length > 0 && (
                  <div className="grid cols-3">
                    {activeDeputies.map(renderDeputyCard)}
                  </div>
                )}
                {endedDeputies.length > 0 && (
                  <>
                    <h3 className="deputies-group-title">{t("Депутаты завершившие полномочия")}</h3>
                    <div className="grid cols-3">
                      {endedDeputies.map(renderDeputyCard)}
                    </div>
                  </>
                )}
                {totalPages > 1 && (
                  <div style={{ display: "flex", justifyContent: "center", marginTop: 32 }}>
                    <Pagination
                      current={page}
                      onChange={setPage}
                      total={paginatedSource.length}
                      pageSize={DEPUTIES_PAGE_SIZE}
                      showSizeChanger={false}
                      showTotal={(total) => `Всего: ${total}`}
                    />
                  </div>
                )}
              </DataState>
            </DataState>
          </div>
          <SideNav loadPages={true} autoSection={true} />
        </div>
      </div>
      <ScrollToTop />
    </section>
  );
}
