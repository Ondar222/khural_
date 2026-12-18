import { env } from "@/src/env.js";
import React from "react";
import { useData } from "../context/DataContext.jsx";
import { AboutApi, ConvocationsApi, CommitteesApi, ApparatusApi, SectionStructureApi, apiFetch } from "../api/client.js";
import { useI18n } from "../context/I18nContext.jsx";
import SideNav from "../components/SideNav.jsx";
import PersonDetail from "../components/PersonDetail.jsx";
import { normalizeFilesUrl } from "../utils/filesUrl.js";
import {
  extractPageHtml,
  extractPageTitle,
  getPreferredLocaleToken,
  hasLocalizedPageHtml,
} from "../utils/pages.js";
import { getApparatusNavLinks } from "../utils/apparatusLinks.js";
import { sectionHref } from "../utils/sectionLinks.js";
import { APPARATUS_SECTIONS } from "../utils/apparatusContent.js";
import { useRouter } from "next/navigation";
import Apparatus from "./Apparatus.jsx";
import { normalizeBool } from "../utils/bool.js";
import DocumentActions from "../components/DocumentActions.jsx";
import PdfPreviewModal from "../components/PdfPreviewModal.jsx";
import StructureSubdivisionPeople from "../components/StructureSubdivisionPeople.jsx";
import { getDeputyStructureMetaRows, mergeDeputyStructureFields, hasDeputyStructureInfo } from "../utils/deputyStructureLabels.js";

// CSS для loader-анимации
const loaderStyles = `
  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
`;
import { EnvironmentOutlined, MailOutlined, PhoneOutlined } from "@ant-design/icons";
import { buildFactionOptions } from "../utils/deputyFilterOptions.js";
import {
  getConvocationNumber,
  mergeConvocationsPreferApi,
} from "../utils/convocationIdentity.js";
import {
  normalizeSectionStructureLayout,
  SECTION_STRUCTURE_UPDATED_EVENT,
} from "../utils/sectionStructureLayout.js";
import { buildSectionStructureItems } from "../utils/sectionStructureItems.js";
import {
  COUNCIL_BASE_TITLE,
  COUNCIL_NAV,
  PRESIDIUM,
  COUNCIL_GROUPS,
  COUNCIL_AGENDAS,
  COUNCIL_RESOLUTION,
  COUNCIL_POLOZHENIE,
} from "../data/councilSovete.js";
import CommitteeReportsSection from "./CommitteeReportsSection.jsx";
import { MailIcon, PhoneIcon, ClipboardIcon } from "../components/icons/LinearIcons.jsx";
import {
  CODE_OF_HONOR_HTML,
  CODE_OF_HONOR_TITLE,
  MOTHERS_COMMANDMENTS_HTML,
  MOTHERS_COMMANDMENTS_TITLE,
} from "./PageBySlug.jsx";

const SECTION_TITLE_TO_SLUG = {
  "Кодекс чести мужчины Тувы": "code-of-honor",
  "Свод заповедей матерей Тувы": "mothers-commandments",

  "Для СМИ": "for-media",
};

/**
 * Редирект со старой страницы «Руководство парламента» на канонический /government.
 * Страницы дублировали друг друга, оставлен один адрес.
 */
function RedirectToGovernment() {
  const router = useRouter();
  React.useEffect(() => {
    router.replace("/government");
  }, [router]);
  return (
    <div className="section container" style={{ padding: "2rem", textAlign: "center" }}>
      <p>Переход к руководству парламента…</p>
    </div>
  );
}

function slugifyTitle(input) {
  return String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9\-а-яё]+/gi, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleToCmsSlug(title) {
  return SECTION_TITLE_TO_SLUG[title] || slugifyTitle(title);
}

function SectionCmsDetail({ title, noGoldUnderline }) {
  const { lang, t } = useI18n();
  const [pageFromAdmin, setPageFromAdmin] = React.useState(null);
  const [loadingPage, setLoadingPage] = React.useState(true);

  const cmsSlug = React.useMemo(() => titleToCmsSlug(title), [title]);
  // Переводим заголовок
  const translatedTitle = React.useMemo(() => t(title), [title, t]);
  // Длинный заголовок Совета — чуть компактнее, без подчёркивания
  const titleClass =
    [
      noGoldUnderline ? "no-gold-underline" : null,
      title === COUNCIL_BASE_TITLE ? "h1-compact" : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  React.useEffect(() => {
    let alive = true;
    (async () => {
      setLoadingPage(true);
      try {
        const locale = getPreferredLocaleToken(lang);
        // Timeout 10 seconds for page fetch
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        try {
          const page = await apiFetch(`/pages/slug/${encodeURIComponent(cmsSlug)}`, {
            method: 'GET',
            auth: false,
            signal: controller.signal
          }).catch(() => null);
          if (alive) setPageFromAdmin(page);
        } finally {
          clearTimeout(timeoutId);
        }
      } catch {
        if (alive) setPageFromAdmin(null);
      } finally {
        if (alive) setLoadingPage(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [cmsSlug, lang]);

  if (pageFromAdmin && !loadingPage) {
    const locale = getPreferredLocaleToken(lang);
    const html = extractPageHtml(pageFromAdmin, locale);
    const pageTitle = extractPageTitle(pageFromAdmin, locale, title);
    const hasTuvanTitle =
      locale === "tyv" && pageTitle !== extractPageTitle(pageFromAdmin, "ru", title);
    const hasTuvanContent = locale === "tyv" && hasLocalizedPageHtml(pageFromAdmin, locale);
    const shouldHideSidebar = title === "Повестки комитетов" || title === "Отчеты комитетов" || title === "Отчеты комитетов 3 созыва" || title === "Отчеты комитетов 4 созыва";
    const backButtonHref = title === "Отчеты комитетов 3 созыва" || title === "Отчеты комитетов 4 созыва"
      ? sectionHref("Отчеты комитетов")
      : "/committee";
    return (
      <section className="section section-page">
        <div className="container">
          <div className="page-grid">
            <div style={shouldHideSidebar ? { gridColumn: '1 / -1' } : undefined}>
              {shouldHideSidebar && (
                <div style={{ marginBottom: 16 }}>
                  <a href={backButtonHref} className="btn" style={{ padding: "8px 16px", fontSize: 14 }}>
                    ← Назад
                  </a>
                </div>
              )}
              <h1
                className={titleClass}
                lang={hasTuvanTitle ? "tyv" : undefined}
                translate={hasTuvanTitle ? "no" : undefined}
                data-no-auto-translate={hasTuvanTitle ? "true" : undefined}
              >
                {pageTitle}
              </h1>
              <div className="card" style={{ padding: 18, marginTop: 20 }}>
                {html ? (
                  <div
                    lang={hasTuvanContent ? "tyv" : undefined}
                    translate={hasTuvanContent ? "no" : undefined}
                    data-no-auto-translate={hasTuvanContent ? "true" : undefined}
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                ) : (
                  <div>—</div>
                )}
              </div>
              <div style={{ marginTop: 20 }}>
                <a href={`/admin/pages`} className="btn" style={{ fontSize: 14 }}>
                  Редактировать в админке →
                </a>
              </div>
            </div>
            {!shouldHideSidebar && <SideNav loadPages={true} autoSection={true} />}
          </div>
        </div>
      </section>
    );
  }

  if (loadingPage) {
    return (
      <section className="section section-page">
        <div className="container">
          <div className="page-grid">
            <div>
              <h1 className={titleClass}>{translatedTitle}</h1>
              <div style={{ padding: 40, textAlign: "center", color: "#6b7280" }}>Загрузка...</div>
            </div>
            <SideNav loadPages={true} autoSection={true} />
          </div>
        </div>
      </section>
    );
  }

  // Fallback to static content for known pages
  const isCodeOfHonor = title === CODE_OF_HONOR_TITLE;
  const isMothersCommandments = title === MOTHERS_COMMANDMENTS_TITLE;
  const staticHtml = isCodeOfHonor
    ? CODE_OF_HONOR_HTML
    : isMothersCommandments
      ? MOTHERS_COMMANDMENTS_HTML
      : null;

  if (staticHtml) {
    return (
      <section className="section section-page">
        <div className="container">
          <div className="page-grid">
            <div>
              <h1 className={titleClass}>{translatedTitle}</h1>
              <div className="card" style={{ padding: 18, marginTop: 20 }}>
                <div dangerouslySetInnerHTML={{ __html: staticHtml }} />
              </div>
            </div>
            <SideNav loadPages={true} autoSection={true} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section section-page">
      <div className="container">
        <div className="page-grid">
          <div style={title === "Повестки комитетов" || title === "Отчеты комитетов" || title === "Отчеты комитетов 3 созыва" || title === "Отчеты комитетов 4 созыва" ? { gridColumn: '1 / -1' } : undefined}>
            {(title === "Повестки комитетов" || title === "Отчеты комитетов" || title === "Отчеты комитетов 3 созыва" || title === "Отчеты комитетов 4 созыва") && (
              <div style={{ marginBottom: 16 }}>
                <a href={title === "Отчеты комитетов 3 созыва" || title === "Отчеты комитетов 4 созыва" ? sectionHref("Отчеты комитетов") : "/committee"} className="btn" style={{ padding: "8px 16px", fontSize: 14 }}>
                  ← Назад
                </a>
              </div>
            )}
            <h1 className={titleClass}>{translatedTitle}</h1>
            <div className="card" style={{ padding: 24, marginTop: 20 }}>
              <p style={{ marginTop: 0, marginBottom: 16 }}>
                Раздел «{translatedTitle}» не найден или временно недоступен.
              </p>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <a href="/section" className="btn btn--primary">
                  Перейти к структуре
                </a>
                <a href="/" className="btn">
                  На главную
                </a>
              </div>
            </div>
          </div>
          {title !== "Повестки комитетов" && <SideNav title="Разделы" loadPages={true} />}
        </div>
      </div>
    </section>
  );
}

function useQuery() {
  const [q, setQ] = React.useState(() => {
    return new URLSearchParams(typeof window !== "undefined" ? window.location.search || "" : "");
  });
  React.useEffect(() => {
    const onNav = () => setQ(new URLSearchParams(typeof window !== "undefined" ? window.location.search || "" : ""));
    window.addEventListener("popstate", onNav);
    window.addEventListener("app:navigate", onNav);
    return () => {
      window.removeEventListener("popstate", onNav);
      window.removeEventListener("app:navigate", onNav);
    };
  }, []);
  return q;
}

function normalizeConvocationToken(raw) {
  const s = String(raw || "").replace(/\u00A0/g, " ").trim();
  if (!s) return "";
  // Strip common words to avoid "VIII созыв созыв"
  const cleaned = s
    .replace(/\(.*?\)/g, " ")
    .replace(/архив/gi, " ")
    .replace(/созыв(а|ы)?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const roman = cleaned.match(/\b([IVX]{1,8})\b/i);
  if (roman) return roman[1].toUpperCase();
  const num = cleaned.match(/\b(\d{1,2})\b/);
  if (num) return num[1];
  return cleaned;
}

function formatConvocationLabel(c) {
  const name = String(c?.name || c?.number || "").trim();
  const token = normalizeConvocationToken(name || c?.id);
  if (!token) return name || "Созыв";
  const low = name.toLowerCase();
  if (low.includes("созыв")) return name;
  return `Созыв ${token}`;
}

function toConvocationIdStrFromCommittee(c) {
  const v = c?.convocationComittees?.id ?? c?.convocation?.id ?? c?.convocationId ?? c?.convocation_id ?? null;
  if (v === null || v === undefined || v === "") return "";
  return String(v);
}

function committeeConvocationMatchKeys(c) {
  const keys = new Set();
  if (!c) return [];
  const idStr = toConvocationIdStrFromCommittee(c);
  if (idStr) keys.add(idStr);
  const relation = c?.convocationComittees ?? c?.convocation;
  const token = normalizeConvocationToken(relation?.name || relation?.number || "");
  if (token) keys.add(token);
  return Array.from(keys);
}

function stripTags(input) {
  return String(input || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

function getChairman(c) {
  if (!c) return "";
  if (typeof c.head === "string" && c.head.trim()) return c.head.trim();
  const members = Array.isArray(c.members) ? c.members : [];
  const chair = members.find((m) => {
    const role = String(m?.role || "").toLowerCase();
    return role.includes("председатель") || role.includes("chairman");
  });
  if (chair?.name) return chair.name;
  return "";
}

// Точно такие же функции, как на странице /convocations — чтобы данные «Отчеты всех Созывов» совпадали с «Созывы»
function convocationMatchKeysForReports(c) {
  const keys = new Set();
  if (!c) return [];
  const id = String(c?.id ?? "").trim();
  if (id) keys.add(id);
  const ordinal = getConvocationNumber(c);
  if (ordinal) keys.add(ordinal);
  const token = normalizeConvocationToken(c?.name || c?.number || c?.id || "");
  if (token) keys.add(token);
  return Array.from(keys);
}

function ReportsAllConvocationsPage() {
  const { committees: committeesFromContext } = useData();
  const [apiConvocations, setApiConvocations] = React.useState(null);
  const [staticConvocations, setStaticConvocations] = React.useState([]);
  const [apiCommittees, setApiCommittees] = React.useState(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const [list, committeesList, staticList] = await Promise.all([
          ConvocationsApi.list({ activeOnly: false }).catch(() => null),
          CommitteesApi.list({ all: true }).catch(() => null),
          fetch("/data/convocations.json").then((response) =>
            response.ok ? response.json() : []
          ),
        ]);
        if (!alive) return;
        setApiConvocations(Array.isArray(list) ? list : []);
        setStaticConvocations(Array.isArray(staticList) ? staticList : []);
        setApiCommittees(Array.isArray(committeesList) ? committeesList : null);
      } catch {
        if (alive) {
          setApiConvocations([]);
          setApiCommittees(null);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  // Use API data when present; static site data fills API gaps.
  const committees = React.useMemo(() => {
    return Array.isArray(apiCommittees) && apiCommittees.length
      ? apiCommittees
      : committeesFromContext;
  }, [apiCommittees, committeesFromContext]);

  const convocationsRaw = React.useMemo(
    () => mergeConvocationsPreferApi(apiConvocations, staticConvocations),
    [apiConvocations, staticConvocations]
  );

  // Созывы, извлечённые из комитетов — как на странице «Созывы»; у них id совпадает с committee.convocation.id
  const convocationsFromCommittees = React.useMemo(() => {
    const out = [];
    const seen = new Set();
    for (const k of Array.isArray(committees) ? committees : []) {
      const c = k?.convocation;
      if (!c || typeof c !== "object") continue;
      const idStr = String(c?.id ?? "").trim();
      if (!idStr || seen.has(idStr)) continue;
      out.push({
        id: c.id,
        name: c.name || c.number || "",
        description: c.description || "",
        isActive: normalizeBool(c.isActive, true),
      });
      seen.add(idStr);
    }
    return out;
  }, [committees]);

  const convocationsMerged = React.useMemo(
    () => mergeConvocationsPreferApi(convocationsRaw, convocationsFromCommittees),
    [convocationsFromCommittees, convocationsRaw]
  );

  const isCommitteeActive = React.useCallback((c) => {
    if (!c) return false;
    return normalizeBool(c?.isActive, true) !== false;
  }, []);

  // Группировка комитетов по ключам созыва — идентично странице «Созывы»
  const committeesByConvocationKey = React.useMemo(() => {
    const map = new Map();
    for (const c of Array.isArray(committees) ? committees : []) {
      if (!isCommitteeActive(c)) continue;
      const keys = committeeConvocationMatchKeys(c);
      if (!keys.length) {
        const list = map.get("__none__") || [];
        list.push(c);
        map.set("__none__", list);
        continue;
      }
      for (const key of keys) {
        const list = map.get(key) || [];
        if (!list.some((x) => String(x?.id ?? "") === String(c?.id ?? ""))) list.push(c);
        map.set(key, list);
      }
    }
    return map;
  }, [committees, isCommitteeActive]);

  const sortedConvocations = React.useMemo(() => {
    const romanOrder = ["VIII", "VII", "VI", "V", "IV", "III", "II", "I"];
    return [...convocationsMerged].sort((a, b) => {
      const aToken = getConvocationNumber(a) || normalizeConvocationToken(a.name || a.number || "");
      const bToken = getConvocationNumber(b) || normalizeConvocationToken(b.name || b.number || "");
      const aRomanIndex = romanOrder.indexOf(aToken);
      const bRomanIndex = romanOrder.indexOf(bToken);
      if (aRomanIndex !== -1 && bRomanIndex !== -1) return aRomanIndex - bRomanIndex;
      if (aRomanIndex !== -1) return -1;
      if (bRomanIndex !== -1) return 1;
      const aNum = parseInt(aToken, 10);
      const bNum = parseInt(bToken, 10);
      if (!isNaN(aNum) && !isNaN(bNum)) return bNum - aNum;
      if (!isNaN(aNum)) return -1;
      if (!isNaN(bNum)) return 1;
      return (a.name || "").localeCompare(b.name || "");
    });
  }, [convocationsMerged]);
  

  return (
    <section className="section section-page">
      <div className="container">
        <div className="page-grid">
          <div>
            <h1>Отчеты всех Созывов</h1>
            {loading ? (
              <div style={{ padding: 40, textAlign: "center", color: "#6b7280" }}>Загрузка...</div>
            ) : sortedConvocations.length > 0 ? (
              <div style={{ marginTop: 20 }}>
                {sortedConvocations.map((c) => {
                  const idStr = String(c?.id ?? "");
                  const title = formatConvocationLabel(c);
                  const keys = convocationMatchKeysForReports(c);
                  const list = keys.flatMap((k) => committeesByConvocationKey.get(k) || []);
                  const uniq = new Map();
                  for (const it of list) {
                    const cid = String(it?.id ?? "");
                    if (!cid) continue;
                    if (!uniq.has(cid)) uniq.set(cid, it);
                  }
                  const committeesList = Array.from(uniq.values());
                  const token = getConvocationNumber(c) || normalizeConvocationToken(c?.name || c?.number || c?.id || "");
                  const reportTitle = `Отчеты о деятельности комитетов ${token} созыва`;
                  const href = sectionHref(reportTitle);

                  return (
                    <div
                      key={idStr || title}
                      className="tile"
                      style={{
                        borderRadius: 18,
                        padding: 16,
                        border: "1px solid rgba(17, 24, 39, 0.10)",
                        background: "#fff",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
                        <div style={{ fontWeight: 800, fontSize: 18 }}>{title}</div>
                        <a className="link" href={href} style={{ whiteSpace: "nowrap" }}>
                          Отчеты →
                        </a>
                      </div>
                      {c?.description ? (
                        <div style={{ marginTop: 8, color: "var(--muted, #6b7280)", lineHeight: 1.45 }}>
                          {stripTags(String(c.description))}
                        </div>
                      ) : null}

                      <div style={{ marginTop: 12, fontWeight: 700 }}>Комитеты созыва</div>
                      {committeesList.length ? (
                        <div style={{ marginTop: 8, display: "grid", gap: 8 }}>
                          {committeesList.map((k) => {
                            const cid = String(k?.id ?? "");
                            const name = String(k?.name || k?.title || "").trim() || "Комитет";
                            const chairman = getChairman(k);
                            const desc = stripTags(k?.description || "");
                            const phone = String(k?.phone || "").trim();
                            const email = String(k?.email || "").trim();
                            const website = String(k?.website || "").trim();
                            const address = String(k?.address || "").trim();
                            return (
                              <a
                                key={cid || name}
                                className="tile link"
                                href={`/committee?id=${encodeURIComponent(cid)}`}
                                style={{ padding: 12, borderRadius: 14, display: "grid", gap: 6 }}
                              >
                                <div style={{ fontWeight: 800 }}>{name}</div>
                                {chairman ? (
                                  <div style={{ opacity: 0.85 }}>
                                    <span style={{ opacity: 0.7 }}>Председатель: </span>
                                    {chairman}
                                  </div>
                                ) : null}
                                {desc ? (
                                  <div style={{ opacity: 0.75 }}>
                                    {desc.length > 220 ? `${desc.slice(0, 220)}…` : desc}
                                  </div>
                                ) : null}
                                {phone || email || website || address ? (
                                  <div style={{ opacity: 0.75, display: "grid", gap: 2 }}>
                                    {phone ? <div>Тел.: {phone}</div> : null}
                                    {email ? <div>Email: {email}</div> : null}
                                    {website ? <div>Сайт: {website}</div> : null}
                                    {address ? <div>Адрес: {address}</div> : null}
                                  </div>
                                ) : null}
                              </a>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ marginTop: 8, color: "var(--muted, #6b7280)" }}>
                          Комитеты для этого созыва пока не указаны.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="card" style={{ padding: 24, marginTop: 20 }}>
                <p style={{ marginTop: 0 }}>Список созывов пока пуст.</p>
              </div>
            )}
          </div>
          <SideNav loadPages={true} autoSection={true} />
        </div>
      </div>
    </section>
  );
}

const ROMAN_TO_NUM = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };

function ConvocationReportsPage({ convocationNumber }) {
  const { committees: committeesFromContext } = useData();
  const [convocation, setConvocation] = React.useState(null);
  const [apiCommittees, setApiCommittees] = React.useState(null);
  const [committees, setCommittees] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [currentView, setCurrentView] = React.useState("committees");
  const [reportsCategory, setReportsCategory] = React.useState("reports");
  const [selectedCommittee, setSelectedCommittee] = React.useState(null);
  const [selectedYear, setSelectedYear] = React.useState(null);
  const [selectedCategory, setSelectedCategory] = React.useState(null);
  const [selectedYearForCategory, setSelectedYearForCategory] = React.useState(null);

  const extractYear = React.useCallback((dateStr) => {
    if (!dateStr) return null;
    const match = String(dateStr).match(/(\d{4})/);
    return match ? match[1] : null;
  }, []);

  // 1) Load convocation only
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const list = await ConvocationsApi.list({ activeOnly: false }).catch(() => []);
        if (!alive) return;

        const token = normalizeConvocationToken(convocationNumber);
        let convocationData = null;

        if (!isNaN(parseInt(convocationNumber, 10))) {
          const byId = await ConvocationsApi.getById(convocationNumber).catch(() => null);
          if (byId) convocationData = byId;
        }

        if (!convocationData && Array.isArray(list)) {
          convocationData = list.find((c) => {
            const cToken = typeof c === "string" ? normalizeConvocationToken(c) : normalizeConvocationToken(c?.name ?? c?.number ?? c?.id ?? "");
            const cId = typeof c === "object" && c !== null ? String(c?.id ?? "") : "";
            return cToken === token || cId === String(convocationNumber) ||
              (c?.name && String(c.name).toLowerCase().includes(String(convocationNumber).toLowerCase())) ||
              (c?.number && String(c.number) === String(convocationNumber));
          });
        }

        if (!convocationData && token) {
          for (const c of Array.isArray(list) ? list : []) {
            const cToken = typeof c === "string" ? normalizeConvocationToken(c) : normalizeConvocationToken(c?.name ?? c?.number ?? c?.id ?? "");
            if (cToken === token) {
              if (typeof c === "object" && c !== null && c.id != null) {
                const full = await ConvocationsApi.getById(c.id).catch(() => null);
                if (full) {
                  convocationData = full;
                  break;
                }
              }
              convocationData = c;
              break;
            }
          }
        }

        if (!convocationData && token && (ROMAN_TO_NUM[token] != null || /^\d+$/.test(token))) {
          convocationData = { id: token, name: `Созыв ${token}`, number: token, documents: [] };
        }

        if (convocationData) {
          if (typeof convocationData === "string") {
            const t = normalizeConvocationToken(convocationData);
            convocationData = { id: t, name: `Созыв ${t}`, number: t, documents: [] };
          }
          const idToTry = convocationData.id;
          if (idToTry && (!Array.isArray(convocationData.documents) || convocationData.documents.length === 0)) {
            const byId = await ConvocationsApi.getById(idToTry).catch(() => null);
            if (byId && Array.isArray(byId.documents) && byId.documents.length > 0) {
              convocationData = byId;
            } else if (token) {
              const numId = ROMAN_TO_NUM[token] ?? (token.match(/^\d+$/) ? parseInt(token, 10) : null);
              if (numId != null) {
                const byNum = await ConvocationsApi.getById(numId).catch(() => null);
                if (byNum && Array.isArray(byNum.documents) && byNum.documents.length > 0) {
                  convocationData = byNum;
                }
              }
            }
          }
          setConvocation(convocationData);
        } else {
          setConvocation(null);
        }
      } catch (error) {
        console.error("Failed to load convocation:", error);
        if (alive) setConvocation(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [convocationNumber]);

  // 2) Load committees list once (same source as "Отчеты всех Созывов")
  React.useEffect(() => {
    let alive = true;
    (async () => {
      const list = await CommitteesApi.list({ all: true }).catch(() => null);
      if (alive) setApiCommittees(Array.isArray(list) ? list : []);
    })();
    return () => { alive = false; };
  }, []);

  // 3) Список комитетов — API first, with the public data as fallback.
  const committeesMerged = React.useMemo(() => {
    return Array.isArray(apiCommittees) && apiCommittees.length
      ? apiCommittees
      : committeesFromContext;
  }, [apiCommittees, committeesFromContext]);

  // 4) Отфильтровать комитеты по созыву (те же ключи, что на странице Созывы)
  React.useEffect(() => {
    if (!convocation) {
      setCommittees([]);
      return;
    }
    const token = normalizeConvocationToken(convocation.number ?? convocation.name ?? convocation.id);
    const documents = Array.isArray(convocation.documents) ? convocation.documents : [];
    const committeeIds = new Set();
    const hasDocumentsWithoutCommittee = documents.some((doc) => !doc.committeeId);
    documents.forEach((doc) => {
      if (doc.committeeId) committeeIds.add(String(doc.committeeId));
    });

    const all = Array.isArray(committeesMerged) ? committeesMerged : [];
    const convIdStr = convocation?.id != null ? String(convocation.id) : "";
    const numIdForToken = token ? (ROMAN_TO_NUM[token] ?? (token.match(/^\d+$/) ? parseInt(token, 10) : null)) : null;
    const convKeys = new Set([
      convocationNumber,
      normalizeConvocationToken(convocationNumber),
      convIdStr,
      numIdForToken != null ? String(numIdForToken) : "",
    ].filter(Boolean));

    const relevant = all.filter((c) => {
      if (!c) return false;
      if (committeeIds.has(String(c.id))) return true;
      const matchKeys = committeeConvocationMatchKeys(c);
      if (matchKeys.some((key) => convKeys.has(key))) return true;
      const committeeConvocation = c?.convocationComittees ?? c?.convocation;
      const committeeConvId = String(committeeConvocation?.id ?? c?.convocationId ?? c?.convocation_id ?? "");
      const committeeConvToken = normalizeConvocationToken(committeeConvocation?.name || committeeConvocation?.number || "");
      if (committeeConvId && convKeys.has(committeeConvId)) return true;
      if (committeeConvToken && convKeys.has(committeeConvToken)) return true;
      return false;
    });

    const seen = new Set();
    const unique = relevant.filter((c) => {
      const id = String(c?.id ?? "");
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });

    if (hasDocumentsWithoutCommittee) {
      unique.push({ id: "general", title: "Общие документы", name: "Общие документы" });
    }
    committeeIds.forEach((cid) => {
      if (!unique.find((c) => String(c.id) === cid)) {
        unique.push({ id: cid, title: `Комитет (ID: ${cid})`, name: `Комитет (ID: ${cid})` });
      }
    });

    setCommittees(unique);
  }, [convocation, committeesMerged, convocationNumber]);

  // Group documents by committee, category, and year
  const documentsByCommittee = React.useMemo(() => {
    if (!convocation || !Array.isArray(convocation.documents)) return {};
    
    const grouped = {};
    convocation.documents.forEach((doc) => {
      const committeeId = doc.committeeId || "general";
      if (!grouped[committeeId]) {
        grouped[committeeId] = { agendas: [], reports: [] };
      }
      const category = doc.category === "agenda" ? "agendas" : "reports";
      if (Array.isArray(grouped[committeeId][category])) {
        grouped[committeeId][category].push(doc);
      }
    });
    
    return grouped;
  }, [convocation]);

  // Get documents for selected committee and category
  const currentDocuments = React.useMemo(() => {
    if (!selectedCommittee) return [];
    const committeeId = String(selectedCommittee.id);
    const category = reportsCategory === "agendas" ? "agendas" : "reports";
    return documentsByCommittee[committeeId]?.[category] || [];
  }, [selectedCommittee, reportsCategory, documentsByCommittee]);

  // Group current documents by year
  const documentsByYear = React.useMemo(() => {
    const grouped = {};
    currentDocuments.forEach((doc) => {
      const year = extractYear(doc.date);
      if (year) {
        if (!grouped[year]) grouped[year] = [];
        grouped[year].push(doc);
      }
    });
    const sortedYears = Object.keys(grouped).sort((a, b) => parseInt(b) - parseInt(a));
    return { grouped, sortedYears };
  }, [currentDocuments, extractYear]);

  // Group all documents by category and year (for "Documents" view)
  const documentsByCategoryAndYear = React.useMemo(() => {
    if (!convocation || !Array.isArray(convocation.documents)) return {};
    
    const grouped = {};
    convocation.documents.forEach((doc) => {
      const category = doc.category === "agenda" ? "agenda" : "report";
      if (!grouped[category]) {
        grouped[category] = {};
      }
      const year = extractYear(doc.date);
      if (year) {
        if (!grouped[category][year]) {
          grouped[category][year] = [];
        }
        grouped[category][year].push(doc);
      }
    });
    
    // Sort years for each category
    const result = {};
    Object.keys(grouped).forEach((category) => {
      const years = Object.keys(grouped[category]).sort((a, b) => parseInt(b) - parseInt(a));
      result[category] = {
        years,
        documents: grouped[category],
      };
    });
    
    return result;
  }, [convocation, extractYear]);

  // Handle URL hash for navigation
  React.useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      
      // Check if we're in documents view
      if (hash === "#documents" || hash.startsWith("#documents-")) {
        setCurrentView("documents");
        setSelectedCommittee(null);
        
        // Parse category and year from hash like #documents-agenda-2023
        const categoryMatch = hash.match(/#documents-(agenda|report)(?:-(\d{4}))?/);
        if (categoryMatch) {
          setSelectedCategory(categoryMatch[1]);
          setSelectedYearForCategory(categoryMatch[2] || null);
        } else {
          setSelectedCategory(null);
          setSelectedYearForCategory(null);
        }
      } else {
        setCurrentView("committees");
        setSelectedCategory(null);
        setSelectedYearForCategory(null);
        
        if (hash.includes("#agendas")) setReportsCategory("agendas");
        else if (hash.includes("#reports")) setReportsCategory("reports");
        
        const yearMatch = hash.match(/-(\d{4})/);
        if (yearMatch) setSelectedYear(yearMatch[1]);
        else setSelectedYear(null);
      }
    };
    handleHashChange();
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  if (loading) {
    return (
      <section className="section section-page">
        <div className="container">
          <div className="page-grid">
            <div>
              <h1>Отчеты о деятельности комитетов {convocationNumber} созыва</h1>
              <div style={{ padding: 40, textAlign: "center", color: "#6b7280" }}>Загрузка...</div>
            </div>
            <SideNav loadPages={true} autoSection={true} />
          </div>
        </div>
      </section>
    );
  }

  if (!convocation) {
    return (
      <section className="section section-page">
        <div className="container">
          <div className="page-grid">
            <div>
              <h1>Отчеты о деятельности комитетов {convocationNumber} созыва</h1>
              <div className="card" style={{ padding: 24, marginTop: 20 }}>
                <p style={{ marginTop: 0 }}>Созыв {convocationNumber} не найден.</p>
              </div>
            </div>
            <SideNav loadPages={true} autoSection={true} />
          </div>
        </div>
      </section>
    );
  }

  // Show documents view if selected
  if (currentView === "documents" && !selectedCommittee) {
    const hasDocuments = convocation && Array.isArray(convocation.documents) && convocation.documents.length > 0;
    const categories = Object.keys(documentsByCategoryAndYear);
    
    return (
      <section className="section section-page">
        <div className="container">
          <div className="page-grid">
            <div>
              <div style={{ marginBottom: 16, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 12 }}>
                <button
                  type="button"
                  className="section-tab-btn section-tab-btn--back"
                  onClick={() => {
                    setCurrentView("committees");
                    setSelectedCategory(null);
                    setSelectedYearForCategory(null);
                    window.location.hash = "";
                  }}
                >
                  ← Комитеты
                </button>
                <h1 style={{ margin: 0, fontSize: 24 }}>Документы {convocationNumber} созыва</h1>
              </div>

              {hasDocuments ? (
                <>
                  {!selectedCategory ? (
                    <div style={{ marginTop: 24 }}>
                      <h2 style={{ marginBottom: 20 }}>Категории документов</h2>
                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        {categories.includes("agenda") && (
                          <button
                            type="button"
                            className={`section-tab-btn ${selectedCategory === "agenda" ? "section-tab-btn--active" : ""}`}
                            onClick={() => {
                              setSelectedCategory("agenda");
                              setSelectedYearForCategory(null);
                              window.location.hash = "#documents-agenda";
                            }}
                          >
                            Повестки ({documentsByCategoryAndYear.agenda?.years?.reduce((sum, y) => sum + (documentsByCategoryAndYear.agenda.documents[y]?.length || 0), 0) || 0})
                          </button>
                        )}
                        {categories.includes("report") && (
                          <button
                            type="button"
                            className={`section-tab-btn ${selectedCategory === "report" ? "section-tab-btn--active" : ""}`}
                            onClick={() => {
                              setSelectedCategory("report");
                              setSelectedYearForCategory(null);
                              window.location.hash = "#documents-report";
                            }}
                          >
                            Отчеты ({documentsByCategoryAndYear.report?.years?.reduce((sum, y) => sum + (documentsByCategoryAndYear.report.documents[y]?.length || 0), 0) || 0})
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ marginTop: 24 }}>
                      <div style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 12 }}>
                        <button
                          type="button"
                          className="section-tab-btn section-tab-btn--back"
                          onClick={() => {
                            setSelectedCategory(null);
                            setSelectedYearForCategory(null);
                            window.location.hash = "#documents";
                          }}
                        >
                          ← Категории
                        </button>
                        <h2 style={{ margin: 0, fontSize: 20 }}>
                          {selectedCategory === "agenda" ? "Повестки" : "Отчеты"}
                        </h2>
                      </div>

                      {!selectedYearForCategory ? (
                        <div>
                          <h3 style={{ marginTop: 20, marginBottom: 16 }}>Годы</h3>
                          <ul style={{ listStyle: "disc", paddingLeft: 24 }}>
                            {documentsByCategoryAndYear[selectedCategory]?.years.map((year) => (
                              <li key={year} style={{ marginBottom: 8 }}>
                                <a
                                  href={`#documents-${selectedCategory}-${year}`}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    setSelectedYearForCategory(year);
                                    window.location.hash = `#documents-${selectedCategory}-${year}`;
                                  }}
                                  style={{ color: "#2563eb", textDecoration: "none", fontSize: 16 }}
                                >
                                  {year} год ({documentsByCategoryAndYear[selectedCategory].documents[year]?.length || 0} документов)
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <div>
                          <div style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 12 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedYearForCategory(null);
                                window.location.hash = `#documents-${selectedCategory}`;
                              }}
                              style={{
                                padding: "6px 12px",
                                borderRadius: 6,
                                border: "1px solid rgba(0, 51, 102, 0.2)",
                                background: "#fff",
                                cursor: "pointer",
                                fontSize: 14,
                              }}
                            >
                              ← Годы
                            </button>
                            <h3 style={{ margin: 0, fontSize: 18 }}>{selectedYearForCategory} год</h3>
                          </div>
                          <div className="law-list" style={{ marginTop: 20 }}>
                            {documentsByCategoryAndYear[selectedCategory]?.documents[selectedYearForCategory]?.map((doc, idx) => {
                              // Формируем URL файла: используем fileLink если есть, иначе формируем из fileId
                              let fileUrl = "";
                              if (doc.fileLink) {
                                fileUrl = normalizeFilesUrl(doc.fileLink);
                              } else if (doc.fileId) {
                                // Используем правильный формат API: /files/v2/{id}
                                fileUrl = normalizeFilesUrl(`/files/v2/${doc.fileId}`);
                              }
                              return (
                                <div key={doc.id || idx} className="law-item" style={{ marginBottom: 16 }}>
                                  <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                                    {fileUrl ? (
                                      <a
                                        href={fileUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{ color: "#2563eb", textDecoration: "none", fontWeight: 600 }}
                                      >
                                        {doc.title || "Документ без названия"}
                                      </a>
                                    ) : (
                                      <span style={{ color: "#6b7280", fontWeight: 600 }}>
                                        {doc.title || "Документ без названия"}
                                      </span>
                                    )}
                                  </div>
                                  {doc.date && (
                                    <div style={{ fontSize: 13, color: "#6b7280", marginTop: 4 }}>
                                      Дата: {doc.date}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="card" style={{ padding: 24, marginTop: 20 }}>
                  <p style={{ marginTop: 0 }}>Документы для {convocationNumber} созыва пока отсутствуют.</p>
                </div>
              )}
            </div>
            <SideNav loadPages={true} autoSection={true} />
          </div>
        </div>
      </section>
    );
  }

  // If no committee selected, show list of committees
  if (!selectedCommittee) {
    const hasDocuments = convocation && Array.isArray(convocation.documents) && convocation.documents.length > 0;
    
    return (
      <section className="section section-page">
        <div className="container">
          <div className="page-grid">
            <div>
              <h1>Отчеты о деятельности комитетов {convocationNumber} созыва</h1>
              
              <div style={{ display: "flex", gap: 12, marginTop: 20, marginBottom: 20 }}>
                <button
                  type="button"
                  className={`section-tab-btn ${currentView === "committees" ? "section-tab-btn--active" : ""}`}
                  onClick={() => {
                    setCurrentView("committees");
                    window.location.hash = "";
                  }}
                >
                  Комитеты
                </button>
                <button
                  type="button"
                  className={`section-tab-btn ${currentView === "documents" ? "section-tab-btn--active" : ""}`}
                  onClick={() => {
                    setCurrentView("documents");
                    setSelectedCategory(null);
                    setSelectedYearForCategory(null);
                    window.location.hash = "#documents";
                  }}
                >
                  Документы
                </button>
              </div>

              {committees.length > 0 ? (
                <ul style={{ listStyle: "disc", paddingLeft: 24, marginTop: 20 }}>
                  {committees.map((committee) => {
                    const committeeId = String(committee.id);
                    const hasDocs = documentsByCommittee[committeeId] && 
                      (documentsByCommittee[committeeId].agendas.length > 0 || 
                       documentsByCommittee[committeeId].reports.length > 0);
                    
                    return (
                      <li key={committee.id} style={{ marginBottom: 8 }}>
                        <a
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            setSelectedCommittee(committee);
                            setSelectedYear(null);
                            setReportsCategory("reports");
                            window.location.hash = "#reports";
                          }}
                          style={{ color: "#2563eb", textDecoration: "none", fontSize: 16 }}
                        >
                          {committee.title || committee.name || "Комитет"}
                          {hasDocs && <span style={{ marginLeft: 8, fontSize: 12, color: "#6b7280" }}>(есть документы)</span>}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ) : hasDocuments ? (
                <div className="card" style={{ padding: 24, marginTop: 20 }}>
                  <p style={{ marginTop: 0 }}>
                    Документы найдены, но не привязаны к комитетам. Пожалуйста, укажите комитеты в документах через админ-панель.
                  </p>
                  <p style={{ marginTop: 12, fontSize: 14, color: "#6b7280" }}>
                    Всего документов: {convocation.documents.length}
                  </p>
                </div>
              ) : (
                <div className="card" style={{ padding: 24, marginTop: 20 }}>
                  <p style={{ marginTop: 0 }}>
                    Список комитетов для {convocationNumber} созыва пока пуст.
                  </p>
                </div>
              )}
            </div>
            <SideNav loadPages={true} autoSection={true} />
          </div>
        </div>
      </section>
    );
  }

  // Show documents for selected committee
  return (
    <section className="section section-page">
      <div className="container">
        <div className="page-grid">
          <div>
            <div style={{ marginBottom: 16, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 12 }}>
              <button
                type="button"
                className="section-tab-btn section-tab-btn--back"
                onClick={() => {
                  setSelectedCommittee(null);
                  setSelectedYear(null);
                  window.location.hash = "";
                }}
              >
                ← Назад к списку комитетов
              </button>
              <h1 style={{ margin: 0, fontSize: 24 }}>
                {selectedCommittee.title || selectedCommittee.name || "Комитет"}
              </h1>
            </div>

            <h2 style={{ marginTop: 24 }}>Повестки и отчеты</h2>
            <div style={{ display: "flex", gap: 12, marginTop: 20, marginBottom: 24 }}>
              <button
                type="button"
                className={`section-tab-btn ${reportsCategory === "agendas" ? "section-tab-btn--active" : ""}`}
                onClick={() => {
                  setReportsCategory("agendas");
                  setSelectedYear(null);
                  window.location.hash = "#agendas";
                }}
              >
                Повестки
              </button>
              <button
                type="button"
                className={`section-tab-btn ${reportsCategory === "reports" ? "section-tab-btn--active" : ""}`}
                onClick={() => {
                  setReportsCategory("reports");
                  setSelectedYear(null);
                  window.location.hash = "#reports";
                }}
              >
                Отчеты
              </button>
            </div>

            {documentsByYear.sortedYears.length > 0 ? (
              <>
                {!selectedYear ? (
                  <ul style={{ listStyle: "disc", paddingLeft: 24, marginTop: 20 }}>
                    {documentsByYear.sortedYears.map((year) => (
                      <li key={year} style={{ marginBottom: 8 }}>
                        <a
                          href={`#${reportsCategory}-${year}`}
                          onClick={(e) => {
                            e.preventDefault();
                            setSelectedYear(year);
                            window.location.hash = `#${reportsCategory}-${year}`;
                          }}
                          style={{ color: "#2563eb", textDecoration: "none", fontSize: 16 }}
                        >
                          {year} год
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div>
                    <div style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 12 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedYear(null);
                          window.location.hash = `#${reportsCategory}`;
                        }}
                        style={{
                          padding: "6px 12px",
                          borderRadius: 6,
                          border: "1px solid rgba(0, 51, 102, 0.2)",
                          background: "#fff",
                          cursor: "pointer",
                          fontSize: 14,
                        }}
                      >
                        ← Назад
                      </button>
                      <h3 style={{ margin: 0 }}>{selectedYear} год</h3>
                    </div>
                    <ul style={{ listStyle: "none", padding: 0, marginTop: 16 }}>
                      {documentsByYear.grouped[selectedYear].map((doc, idx) => (
                        <li key={idx} style={{ marginBottom: 12, padding: 12, background: "#f9fafb", borderRadius: 6 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: "#6b7280", padding: "4px 8px", background: "#fff", borderRadius: 4 }}>
                              DOC
                            </span>
                            <div style={{ flex: 1 }}>
                              <a
                                href={doc.fileLink ? normalizeFilesUrl(doc.fileLink) : (doc.fileId ? normalizeFilesUrl(`/files/v2/${doc.fileId}`) : "#")}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: "#2563eb", textDecoration: "none", fontSize: 15, fontWeight: 500 }}
                              >
                                {doc.title || `${reportsCategory === "agendas" ? "Повестка" : "Отчет"} от ${doc.date || ""} г.`}
                              </a>
                              {doc.size && (
                                <span style={{ marginLeft: 8, fontSize: 13, color: "#6b7280" }}>
                                  ({doc.size})
                                </span>
                              )}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <div className="card" style={{ padding: 24, marginTop: 20 }}>
                <p style={{ marginTop: 0 }}>
                  {reportsCategory === "agendas" ? "Повестки" : "Отчеты"} для этого комитета пока не добавлены.
                </p>
              </div>
            )}
          </div>
          <SideNav loadPages={true} autoSection={true} />
        </div>
      </div>
    </section>
  );
}

const STRUCTURE_TYPE_LABELS = {
  committee: "Комитет",
  parliament_leadership: "Руководство парламента",
  commission: "Комиссия",
  apparatus: "Аппарат",
  municipal_council: "Совет по взаимодействию с представительными органами муниципальных образований",
  youth_khural: "Молодежный Хурал",
  federation_council: "Представительство в Совете Федерации",
};

const ROLE_LABELS_BY_STRUCTURE = {
  committee: {
    chairman: "Председатель комитета",
    vice_chairman: "Заместитель председателя комитета",
    member: "Член комитета",
  },
  parliament_leadership: {
    chairman: "Председатель",
    vice_chairman: "Заместитель председателя",
    member: "Член руководства",
  },
  commission: {
    chairman: "Председатель комиссии",
    vice_chairman: "Заместитель председателя комиссии",
    member: "Член комиссии",
  },
  apparatus: {
    leader: "Руководитель аппарата",
    member: "Сотрудник аппарата",
  },
  municipal_council: {
    chairman: "Председатель совета",
    vice_chairman: "Заместитель председателя совета",
    member: "Член совета",
  },
  youth_khural: {
    chairman: "Председатель Молодежного Хурала",
    vice_chairman: "Заместитель председателя Молодежного Хурала",
    member: "Член Молодежного Хурала",
  },
  federation_council: {
    leader: "Руководитель представительства",
    member: "Член представительства",
  },
};

function roleRank(structureType, role) {
  const r = String(role || "").trim();
  const type = String(structureType || "").trim();
  // Default ordering: leaders first, then deputies, then members.
  const ranks = {
    committee: { chairman: 0, vice_chairman: 1, member: 2 },
    parliament_leadership: { chairman: 0, vice_chairman: 1, member: 2 },
    commission: { chairman: 0, vice_chairman: 1, member: 2 },
    municipal_council: { chairman: 0, vice_chairman: 1, member: 2 },
    youth_khural: { chairman: 0, vice_chairman: 1, member: 2 },
    federation_council: { leader: 0, member: 1 },
    apparatus: { leader: 0, member: 1 },
  };
  const map = ranks[type] || {};
  return map[r] ?? 99;
}

function getDeputyTitle(d, structureType) {
  const fromPosition = typeof d?.position === "string" ? d.position.trim() : "";
  if (fromPosition) return fromPosition;
  const role = String(d?.role || "").trim();
  const byRole = ROLE_LABELS_BY_STRUCTURE?.[structureType]?.[role];
  if (byRole) return byRole;
  const stLabel = STRUCTURE_TYPE_LABELS?.[structureType];
  return stLabel ? stLabel : "Депутат";
}

function DeputyGrid({ deputies, structureType, backHref }) {
  const filtered = React.useMemo(() => {
    const list = Array.isArray(deputies) ? deputies : [];
    const matched = list
      .filter((d) => d && String(d.structureType || "").trim() === String(structureType || "").trim());
    // Один депутат — одна карточка: убираем дубликаты по id
    const byId = new Map();
    for (const d of matched) {
      const id = d?.id != null ? String(d.id) : "";
      if (id && !byId.has(id)) byId.set(id, d);
      else if (!id) byId.set(`noid-${byId.size}`, d);
    }
    return Array.from(byId.values())
      .slice()
      .sort((a, b) => {
        const ra = roleRank(structureType, a?.role);
        const rb = roleRank(structureType, b?.role);
        if (ra !== rb) return ra - rb;
        return String(a?.name || "").localeCompare(String(b?.name || ""), "ru");
      });
  }, [deputies, structureType]);

  if (!filtered.length) {
    return (
      <div className="tile" style={{ padding: 24, marginTop: 16 }}>
        Список пока пуст. Добавьте депутата с типом структуры «{STRUCTURE_TYPE_LABELS?.[structureType] || structureType}
        » в админке.
      </div>
    );
  }

  return (
    <div className="grid cols-3" style={{ marginTop: 16, gap: 16 }}>
      {filtered.map((d) => (
        <div key={d.id} className="gov-card">
          <div className="gov-card__top">
            {normalizeFilesUrl(d.photo || (d.image && d.image.link) || d.previewPictureUrl || d.IE_PREVIEW_PICTURE || "") ? (
              <img
                className="gov-card__avatar"
                src={normalizeFilesUrl(d.photo || (d.image && d.image.link) || d.previewPictureUrl || d.IE_PREVIEW_PICTURE || "")}
                alt=""
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  const img = e.target;
                  const currentSrc = img.src;
                  
                  if (/^https?:\/\/khural\.(?:yurta|rtyva)\.site/i.test(currentSrc) && !img.dataset.proxyTried) {
                    img.dataset.proxyTried = "true";
                    img.src = currentSrc.replace(/^https?:\/\/khural\.(?:yurta|rtyva)\.site/i, "");
                  } else {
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
            <div className="gov-card__name">{d.name}</div>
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
                  <span>{d.contacts.phone}</span>
                </li>
              )}
              {d.contacts?.email && (
                <li>
                  <span><MailIcon size={15} /></span>
                  <span>{d.contacts.email}</span>
                </li>
              )}
            </ul>
          </div>
          <div className="gov-card__actions">
            <a
              className="gov-card__btn"
              href={`/government?type=dep&id=${encodeURIComponent(String(d.id))}${
                backHref ? `&back=${encodeURIComponent(backHref)}` : ""
              }`}
            >
              Подробнее
            </a>
          </div>
        </div>
      ))}
    </div>
  );
}

function ApparatusPersonCard({ p, href }) {
  const initials = React.useMemo(() => {
    const parts = String(p?.name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const a = parts[0]?.[0] || "";
    const b = parts[1]?.[0] || "";
    return (a + b).toUpperCase();
  }, [p?.name]);

  const telHref = React.useMemo(() => {
    const raw = String(p?.phone || "").trim();
    if (!raw) return "";
    const digits = raw.replace(/[^\d+]/g, "");
    return digits ? `tel:${digits}` : "";
  }, [p?.phone]);

  if (!p) return null;

  const cardContent = (
    <>
      <div className="apparatus-person-card__avatarWrap">
        {p.photo ? (
          <img className="apparatus-person-card__avatar" src={p.photo} alt="" loading="lazy" />
        ) : (
          <div className="apparatus-person-card__avatar apparatus-person-card__avatar--placeholder" aria-hidden="true">
            {initials || "—"}
          </div>
        )}
      </div>

      <div className="apparatus-person-card__body">
        <div className="apparatus-person-card__name">{p.name}</div>
        {p.role ? <div className="apparatus-person-card__role">{p.role}</div> : null}

        <div className="apparatus-person-card__meta">
          {p.phone ? (
            telHref ? (
              <a className="apparatus-person-card__metaItem" href={telHref} onClick={(e) => e.stopPropagation()}>
                <PhoneOutlined />
                <span>{p.phone}</span>
              </a>
            ) : (
              <div className="apparatus-person-card__metaItem">
                <PhoneOutlined />
                <span>{p.phone}</span>
              </div>
            )
          ) : null}

          {p.email ? (
            <a className="apparatus-person-card__metaItem" href={`mailto:${String(p.email).trim()}`} onClick={(e) => e.stopPropagation()}>
              <MailOutlined />
              <span>{p.email}</span>
            </a>
          ) : null}

          {p.address ? (
            <div className="apparatus-person-card__metaItem">
              <EnvironmentOutlined />
              <span>{p.address}</span>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );

  const className = href ? "card apparatus-person-card apparatus-person-card--link" : "card apparatus-person-card";
  if (href) {
    return (
      <a className={className} href={href} style={{ textDecoration: "none", color: "inherit" }}>
        {cardContent}
      </a>
    );
  }
  return <div className={className}>{cardContent}</div>;
}

function findDeputyByName(deputies, name) {
  const normalized = String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!normalized) return null;
  const deputiesList = Array.isArray(deputies) ? deputies : [];

  // Точное совпадение
  const exact = deputiesList.find((d) => {
    const dName = String(d.name || "").trim().toLowerCase().replace(/\s+/g, " ");
    return dName === normalized;
  });
  if (exact) return exact;

  // Нечёткое совпадение: по Фамилии + Инициалы
  const parts = normalized.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const surname = parts[0];
    // Имя (полное или инициал)
    const firstname = parts[1];
    // Отчество (если есть)
    const patronymic = parts.slice(2).join(" ");

    // Сначала ищем точное совпадение Фамилия + Имя
    const bySurnameFirstname = deputiesList.find((d) => {
      const dParts = String(d.name || "").trim().toLowerCase().replace(/\s+/g, " ").split(/\s+/);
      if (dParts[0] !== surname) return false;
      // Имя может быть полным или инициалом
      if (dParts[1] === firstname) return true;
      // Или инициал совпадает
      if (dParts[1].length === 1 && dParts[1] === firstname) return true;
      // Или полное имя начинается с инициала
      if (firstname.length === 1 && dParts[1].startsWith(firstname)) return true;
      return false;
    });
    if (bySurnameFirstname) return bySurnameFirstname;

    // Если есть отчество — ищем по Ф + И + О
    if (patronymic) {
      const byAll = deputiesList.find((d) => {
        const dParts = String(d.name || "").trim().toLowerCase().replace(/\s+/g, " ").split(/\s+/);
        if (dParts[0] !== surname) return false;
        if (dParts[1] !== firstname) return false;
        return dParts.slice(2).join(" ") === patronymic;
      });
      if (byAll) return byAll;
    }
  }

  // Fallback: совпадение только по фамилии, если она уникальна среди кандидатов с таким именем
  if (parts.length >= 1) {
    const matches = deputiesList.filter((d) => {
      const dParts = String(d.name || "").trim().toLowerCase().split(/\s+/);
      return dParts[0] === parts[0];
    });
    // Если только один кандидат с такой фамилией — возвращаем его
    if (matches.length === 1) return matches[0];
  }

  return null;
}

// Собираем нормализованный URL фото — те же источники, что на /deputies
function resolveDeputyPhoto(d) {
  if (!d) return "";
  const sources = [
    d.photo,
    d.photoUrl,
    d.photo_url,
    d.IE_PREVIEW_PICTURE,
    d.previewPictureUrl,
    d.image?.link,
    d.image?.url,
  ].filter(Boolean);
  if (sources.length === 0) return "";
  // Первое — normalizeFilesUrl
  return normalizeFilesUrl(sources[0]);
}

function apparatusNameKey(name) {
  return String(name || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

function apparatusTitleKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/аппарата\s+вх\s+рт/gi, " ")
    .replace(/аппарата\s+верховного\s+хурала.*$/gi, " ")
    .replace(/[«»"()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function apparatusTitlesMatch(a, b) {
  const ka = apparatusTitleKey(a);
  const kb = apparatusTitleKey(b);
  if (!ka || !kb) return false;
  return ka === kb || ka.includes(kb) || kb.includes(ka);
}

function ApparatusSectionDetail({ title, backHref, navLinks, deputies }) {
  const staticData = APPARATUS_SECTIONS?.[title];
  const [apparatusStructure, setApparatusStructure] = React.useState({ leadership: [], departments: [] });
  const [apparatusLoaded, setApparatusLoaded] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    ApparatusApi.getStructure()
      .then((res) => {
        if (!alive) return;
        setApparatusStructure({
          leadership: Array.isArray(res?.leadership) ? res.leadership : [],
          departments: Array.isArray(res?.departments) ? res.departments : [],
        });
      })
      .catch(() => { if (alive) setApparatusStructure({ leadership: [], departments: [] }); })
      .finally(() => { if (alive) setApparatusLoaded(true); });
    return () => { alive = false; };
  }, []);

  const apparatusEmployees = React.useMemo(() => {
    const leadership = Array.isArray(apparatusStructure?.leadership) ? apparatusStructure.leadership : [];
    const departments = Array.isArray(apparatusStructure?.departments) ? apparatusStructure.departments : [];
    const depEmployees = departments.flatMap((d) => (Array.isArray(d?.employees) ? d.employees : []));
    return [...leadership, ...depEmployees];
  }, [apparatusStructure]);

  const apparatusPhotoByName = React.useMemo(() => {
    const map = new Map();
    for (const e of apparatusEmployees) {
      const key = apparatusNameKey(e?.fullName);
      const src = normalizeFilesUrl(e?.image?.link || e?.image?.url || e?.photo || "");
      if (key && src && !map.has(key)) map.set(key, src);
    }
    return map;
  }, [apparatusEmployees]);

  const apiMatch = React.useMemo(() => {
    const leadership = Array.isArray(apparatusStructure?.leadership) ? apparatusStructure.leadership : [];
    const departments = Array.isArray(apparatusStructure?.departments) ? apparatusStructure.departments : [];
    const dep = departments.find((d) => apparatusTitlesMatch(d?.name, title));
    if (dep) {
      return {
        title: dep.name,
        description: dep.description || "",
        people: (Array.isArray(dep.employees) ? dep.employees : []).map((e) => ({
          name: e.fullName,
          role: e.position || "",
          phone: e.phone || "",
          email: e.email || "",
          photo: normalizeFilesUrl(e?.image?.link || e?.image?.url || ""),
        })),
      };
    }
    const leaders = leadership.filter((e) => apparatusTitlesMatch(e?.position, title) || apparatusTitlesMatch(e?.fullName, title));
    if (leaders.length) {
      return {
        title,
        description: "",
        people: leaders.map((e) => ({
          name: e.fullName,
          role: e.position || "",
          phone: e.phone || "",
          email: e.email || "",
          photo: normalizeFilesUrl(e?.image?.link || e?.image?.url || ""),
        })),
      };
    }
    return null;
  }, [apparatusStructure, title]);

  // Deputies assigned in admin to structure "Аппарат" should appear on the public page.
  const deputyPeople = React.useMemo(() => {
    const list = Array.isArray(deputies) ? deputies : [];
    const out = [];
    const seen = new Set();
    for (const d of list) {
      if (!d) continue;
      if (String(d.structureType || "").trim() !== "apparatus") continue;
      const role = String(d.role || "").trim();
      const position = String(d.position || "").trim();
      const subdivision = String(d.structureSubdivision || d.subdivision || d.unit || "").trim();
      let matches = false;
      if (subdivision) {
        // Explicit admin assignment to a specific apparatus subgroup/section.
        matches = apparatusTitlesMatch(subdivision, title);
      } else if (role === "leader") {
        matches = apparatusTitlesMatch(title, "Руководитель Аппарата");
      } else if (role === "member") {
        matches = position ? apparatusTitlesMatch(position, title) : false;
      } else {
        matches = position ? apparatusTitlesMatch(position, title) : false;
      }
      if (!matches) continue;
      const name = String(d.name || d.fullName || "").trim();
      const key = apparatusNameKey(name) || String(d.id || "");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({
        name,
        role: getDeputyTitle(d, "apparatus") || position || "Сотрудник",
        phone: d.contacts?.phone || d.phoneNumber || d.phone || "",
        email: d.contacts?.email || d.email || "",
        address: d.address || "",
        photo: resolveDeputyPhoto(d) || "",
        deputyId: d.id,
      });
    }
    // Stable order: leaders first, then by name.
    out.sort((a, b) => {
      const ra = roleRank("apparatus", a?.role === "Руководитель аппарата" ? "leader" : "member");
      const rb = roleRank("apparatus", b?.role === "Руководитель аппарата" ? "leader" : "member");
      if (ra !== rb) return ra - rb;
      return String(a.name || "").localeCompare(String(b.name || ""), "ru");
    });
    return out;
  }, [deputies, title]);

  const data = staticData || apiMatch;
  const basePeople = Array.isArray(data?.people) ? data.people : [];
  const people = React.useMemo(() => {
    // Merge admin-assigned deputies (structureType=apparatus) with static/API people.
    // Deputies take precedence when names match.
    if (!deputyPeople.length) return basePeople;
    const byName = new Map();
    const out = [];
    const push = (p) => {
      if (!p) return;
      const key = apparatusNameKey(p.name);
      if (key && byName.has(key)) {
        const idx = byName.get(key);
        out[idx] = { ...out[idx], ...p };
        return;
      }
      if (key) byName.set(key, out.length);
      out.push(p);
    };
    deputyPeople.forEach(push);
    basePeople.forEach(push);
    return out;
  }, [basePeople, deputyPeople]);

  const mergedPeople = React.useMemo(() => {
    return people.map((p) => {
      const deputy = findDeputyByName(deputies, p.name);
      const apiPhoto = apparatusPhotoByName.get(apparatusNameKey(p.name)) || "";
      const basePhoto = normalizeFilesUrl(p.photo || "") || apiPhoto;
      if (deputy) {
        const photoSrc = resolveDeputyPhoto(deputy) || basePhoto;
        const merged = {
          ...p,
          photo: photoSrc || p.photo,
          contacts: {
            ...p.contacts,
            phone: deputy.contacts?.phone || deputy.phoneNumber || deputy.phone || p.phone || "",
            email: deputy.contacts?.email || deputy.email || p.email || "",
          },
          deputyId: deputy.id || p.deputyId || null,
          foundFromDeputies: true,
        };
        // Поля структуры (тип, роль, подгруппа, статус, созывы) для строк карточки.
        mergeDeputyStructureFields(merged, deputy);
        return merged;
      }
      const fallbackDeputy = p.deputyId
        ? (Array.isArray(deputies) ? deputies.find((d) => String(d?.id || "") === String(p.deputyId)) : null)
        : null;
      const mergedFallback = {
        ...p,
        photo: basePhoto || p.photo,
        deputyId: p.deputyId || null,
        foundFromDeputies: Boolean(p.deputyId || fallbackDeputy),
      };
      if (fallbackDeputy) mergeDeputyStructureFields(mergedFallback, fallbackDeputy);
      return mergedFallback;
    });
  }, [people, deputies, apparatusPhotoByName]);

  if (!data && deputyPeople.length === 0) {
    if (!apparatusLoaded) {
      return (
        <section className="section section-page"><div className="container"><div className="card" style={{ padding: 24 }}>Загрузка...</div></div></section>
      );
    }
    return (
      <section className="section section-page">
        <div className="container">
          <div className="page-grid">
            <div className="page-grid__main">
              {backHref ? <div className="section-page__topbar"><a className="btn btn-back" href={backHref}>← Назад</a></div> : null}
              <h1 className="no-gold-underline section-page__title">{title}</h1>
              <div className="card" style={{ padding: 18, marginTop: 14 }}>Информация о подразделении будет добавлена.</div>
            </div>
            <SideNav title="Разделы" links={navLinks} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section section-page">
      <div className="container">
        <div className="page-grid">
          <div className="page-grid__main">
            {backHref ? (
              <div className="section-page__topbar">
                <a className="btn btn-back" href={backHref}>
                  ← Назад
                </a>
              </div>
            ) : null}
            <h1 className="no-gold-underline section-page__title">{data.title || title}</h1>
            {data.description ? <p style={{ marginTop: 0, maxWidth: 860 }}>{data.description}</p> : null}

            {mergedPeople.length ? (
              <div className="grid cols-3" style={{ marginTop: 16, gap: 16, gridAutoRows: 'minmax(0, auto)' }}>
                {mergedPeople.map((p, i) => {
                  const photoSrc = normalizeFilesUrl(p.photo || "");
                  // Строки структуры (Статус, Созывы, Тип структуры, Роль, Подгруппа)
                  // для карточек, где депутат найден.
                  const deputyByName = findDeputyByName(deputies, p.name);
                  const deputyById = p.deputyId
                    ? (Array.isArray(deputies) ? deputies.find((d) => String(d?.id || "") === String(p.deputyId)) : null)
                    : null;
                  const metaSource = deputyByName || deputyById || p;
                  const metaRows = getDeputyStructureMetaRows(metaSource).filter((row) => {
                    // Для обычных сотрудников аппарата без данных структуры не показываем дефолтный "Действующий".
                    if (!deputyByName && !deputyById && !hasDeputyStructureInfo(metaSource)) return false;
                    return true;
                  });
                  const phone = p.contacts?.phone || p.phone || "";
                  const email = p.contacts?.email || p.email || "";
                  // Всегда делаем ссылку — если депутат найден, на /government, иначе на person detail
                  const linkHref = p.deputyId
                    ? `/government?type=dep&id=${encodeURIComponent(String(p.deputyId))}${backHref ? `&back=${encodeURIComponent(backHref)}` : ""}`
                    : sectionHref(title, { person: i });

                  return (
                    <a
                      key={`${p.name || "p"}-${i}`}
                      href={linkHref}
                      className="gov-card"
                      style={{
                        textDecoration: 'none',
                        color: 'inherit',
                        display: 'flex',
                        flexDirection: 'column',
                        height: '100%',
                        // Имя: max 2 строки
                        // Роль: max 2 строки
                      }}
                    >
                      <div className="gov-card__top">
                        {photoSrc ? (
                          <img
                            className="gov-card__avatar"
                            src={photoSrc}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              const img = e.target;
                              const currentSrc = img.src;
                              if (/^https?:\/\/khural\.(?:yurta|rtyva)\.site/i.test(currentSrc) && !img.dataset.proxyTried) {
                                img.dataset.proxyTried = "true";
                                img.src = currentSrc.replace(/^https?:\/\/khural\.(?:yurta|rtyva)\.site/i, "");
                              } else {
                                img.style.display = "";
                                img.removeAttribute("src");
                                img.classList.remove("gov-card__avatar");
                                img.classList.add("gov-card__avatar-placeholder");
                              }
                            }}
                          />
                        ) : (
                          <div className="gov-card__avatar-placeholder" aria-hidden="true" />
                        )}
                      </div>
                      <div className="gov-card__body">
                        <div
                          className="gov-card__name"
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            lineHeight: '1.3',
                            minHeight: '2.6em',
                          }}
                        >
                          {p.name}
                        </div>
                        <div
                          className="gov-card__role"
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            lineHeight: '1.3',
                            minHeight: '1.56em',
                            fontSize: '13px',
                            opacity: 0.85,
                          }}
                        >
                          {p.role || "Сотрудник"}
                        </div>
                        <ul className="gov-meta" style={{ gap: '4px' }}>
                          {metaRows.map((row) => (
                            <li key={row.label} style={{ fontSize: '13px' }}>
                              <span>{row.label}:</span>
                              <span>{row.value}</span>
                            </li>
                          ))}
                          {phone ? (
                            <li style={{ fontSize: '13px' }}>
                              <span><PhoneIcon size={13} /></span>
                              <span>{phone}</span>
                            </li>
                          ) : null}
                          {email ? (
                            <li style={{ fontSize: '13px' }}>
                              <span><MailIcon size={13} /></span>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email}</span>
                            </li>
                          ) : null}
                        </ul>
                      </div>
                      <div className="gov-card__actions">
                        <span className="gov-card__btn">Подробнее</span>
                      </div>
                    </a>
                  );
                })}
              </div>
            ) : (
              <div className="card" style={{ padding: 18, marginTop: 14 }}>
                Информация о подразделении будет добавлена.
              </div>
            )}
          </div>
          <SideNav title="Разделы" links={navLinks} />
        </div>
      </div>
    </section>
  );
}

function getCommitteeTitle(c) {
  if (!c || typeof c !== "object") return "";
  return String(c.title || c.name || c.label || c.description || "").trim();
}

function normalizeCommitteeTitleKey(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function committeeRichness(c) {
  let score = 0;
  if (String(c?.description ?? "").trim().length > 0) score += 2;
  const convId = c?.convocationComittees?.id ?? c?.convocation?.id ?? c?.convocationId ?? c?.convocation_id ?? c?.convocation;
  if (convId != null && convId !== "") score += 2;
  const members = Array.isArray(c?.members) ? c.members : [];
  score += members.length;
  if (c?.head && String(c.head).trim()) score += 1;
  const hasChairman = members.some((m) => m?.role && String(m.role).toLowerCase().includes("председатель"));
  if (hasChairman) score += 1;
  return score;
}

function deduplicateCommitteesByRichness(list) {
  const arr = Array.isArray(list) ? list : [];
  const byName = new Map();
  for (const c of arr) {
    const key = normalizeCommitteeTitleKey(getCommitteeTitle(c));
    if (!key) continue;
    const existing = byName.get(key);
    if (!existing || committeeRichness(c) > committeeRichness(existing)) {
      byName.set(key, c);
    }
  }
  return Array.from(byName.values());
}

export default function SectionPage({ title: titleProp } = {}) {
  const router = useRouter();
  const q = useQuery();
  const titleParam = titleProp || q.get("title");
  const { committees, commissions, factions: structureFactions, government, deputies, convocations } = useData();
  const { t } = useI18n();
  const focus = q.get("focus");
  const [councilAgendaPreview, setCouncilAgendaPreview] = React.useState(null);
  const [rawStructureLayout, setRawStructureLayout] = React.useState(null);

  React.useEffect(() => {
    if (titleParam) return undefined;
    let active = true;
    const onLayoutUpdate = (event) => {
      if (active) setRawStructureLayout(event?.detail ?? null);
    };
    window.addEventListener(SECTION_STRUCTURE_UPDATED_EVENT, onLayoutUpdate);
    SectionStructureApi.getPublic()
      .then((response) => {
        if (active) setRawStructureLayout(response);
      })
      .catch((error) => {
        if (env.DEV) {
          console.warn("Could not load public section structure layout:", error?.message || error);
        }
      });
    return () => {
      active = false;
      window.removeEventListener(SECTION_STRUCTURE_UPDATED_EVENT, onLayoutUpdate);
    };
  }, [titleParam]);

  // Inject loader styles on mount
  React.useEffect(() => {
    const styleEl = document.createElement('style');
    styleEl.id = 'loader-styles';
    styleEl.textContent = loaderStyles;
    document.head.appendChild(styleEl);
    return () => {
      const el = document.getElementById('loader-styles');
      if (el) el.remove();
    };
  }, []);

  // Хук нельзя вызывать внутри ветки с early return — держим его здесь, чтобы
  // порядок хуков не менялся при переходах между разделами.
  React.useEffect(() => {
    if (!titleParam) return;
    let decoded = titleParam;
    try {
      decoded = decodeURIComponent(titleParam);
    } catch {
      // оставляем как есть
    }
    if (decoded === "Молодежный Хурал") router.replace("/youth-parliament");
  }, [titleParam, router]);

  const navLinks = React.useMemo(() => getApparatusNavLinks(t), [t]);

  const committeesDeduped = React.useMemo(
    () =>
      deduplicateCommitteesByRichness(
        (committees || []).filter(
          (committee) =>
            normalizeBool(committee?.isActive ?? committee?.is_active, true) !== false
        )
      ),
    [committees]
  );
  const structureItems = React.useMemo(
    () =>
      buildSectionStructureItems({
        committees,
        commissions,
        government,
        factions: structureFactions,
      }),
    [committees, commissions, government, structureFactions]
  );
  const structureItemsById = React.useMemo(
    () => new Map(structureItems.map((item) => [String(item.id), item])),
    [structureItems]
  );
  const structureLayout = React.useMemo(
    () => normalizeSectionStructureLayout(rawStructureLayout, structureItems),
    [rawStructureLayout, structureItems]
  );

  // Scroll to a requested block from URL (e.g., /section?focus=committees)
  React.useEffect(() => {
    if (!focus) return;
    const id = `focus-${String(focus)}`;
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focus]);

  const renderStructureItem = (itemId) => {
    const item = structureItemsById.get(itemId);
    if (!item) return null;
    const color = item.kind === "committee" ? "green" : "blue";
    const large = item.kind === "leadership" || item.kind === "apparatus";
    const className = `org__item org__item--${color}${large ? " org__item--xl" : ""}`;
    const content = item.label.split("\n").map((line, index) => (
      <React.Fragment key={`${item.id}-${index}`}>
        {index > 0 ? <br /> : null}
        {line}
      </React.Fragment>
    ));
    return item.href ? (
      <a key={item.id} className={className} href={item.href}>
        {content}
      </a>
    ) : (
      <div key={item.id} className={className}>
        {content}
      </div>
    );
  };

  const renderStructureGroup = (groupId) =>
    (structureLayout.groups[groupId] || []).map(renderStructureItem);

  // Detail stub when title is provided
  if (titleParam) {
    let title = titleParam;
    try {
      title = decodeURIComponent(titleParam);
    } catch {
      // ignore invalid URI encoding
    }

    // «Структура Аппарата» — это view «Аппарат» (/apparatus).
    if (title === "Структура Аппарата" || title === "Аппарата") {
      return <Apparatus />;
    }

    // Apparatus pages: from static seeded content or from /api/apparatus.
    const isLikelyApparatusSection =
      Boolean(APPARATUS_SECTIONS?.[title]) ||
      /аппарат|руководител[ья]\s+аппарата|помощник\s+(председателя|заместителя)|организационн|государственно-правов|управление\s+делами|информационно-аналит|управление\s+финансов|отдел\s+технического|отдел\s+кадров/i.test(
        String(title || "")
      );
    if (isLikelyApparatusSection) {
      const staticData = APPARATUS_SECTIONS?.[title];
      const personIndex = parseInt(q.get("person") ?? "", 10);
      const people = Array.isArray(staticData?.people) ? staticData.people : [];
      const person =
        staticData && Number.isInteger(personIndex) && personIndex >= 0 && personIndex < people.length
          ? people[personIndex]
          : null;
      // Страницы подразделений аппарата ведут «Назад» на /apparatus.
      const sectionBackHref = "/apparatus";
      if (person) {
        const item = {
          name: person.name,
          role: person.role,
          position: person.role,
          phone: person.phone,
          email: person.email,
          address: person.address,
          photo: person.photo,
        };
        // API Person не содержит полей структуры — добиваем их из данных DataContext,
        // чтобы деталь показывала те же строки: Статус, Созывы, Тип структуры, Роль, Подгруппа.
        const matchedDeputy = findDeputyByName(deputies, person.name);
        if (matchedDeputy) {
          mergeDeputyStructureFields(item, matchedDeputy);
        }
        return (
          <section className="section section-page">
            <div className="container">
              <div className="page-grid">
                <div className="page-grid__main">
                  <div className="section-page__topbar">
                    <a className="btn btn-back" href={sectionBackHref}>
                      ← Назад
                    </a>
                  </div>
                  <PersonDetail item={item} type="gov" backHref={sectionBackHref} />
                </div>
                <SideNav title="Разделы" links={navLinks} />
              </div>
            </div>
          </section>
        );
      }
      return (
        <ApparatusSectionDetail
          title={title}
          backHref="/apparatus"
          navLinks={navLinks}
          deputies={deputies}
        />
      );
    }

    const noGoldUnderline =
      title === "Представительство в Совете Федерации" ||
      title === "Депутатские фракции" ||
      title === "Фракции в Верховном Хурале" ||
      title === "Комиссии" ||
      title === COUNCIL_BASE_TITLE ||
      title === "Молодежный Хурал" ||
      title === "Повестки комитетов" ||
      title === "Отчеты комитетов" ||
      title === "Отчеты комитетов 3 созыва" ||
      title === "Отчеты комитетов 4 созыва" ||
      title.startsWith("Подробнее о:");

    // Committees list page
    if (title === "Комитеты") {
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div>
                <h1>Комитеты</h1>
                <p style={{ marginTop: 0 }}>
                  Выберите комитет, чтобы посмотреть состав и информацию.
                </p>
                <div className="grid cols-2" style={{ marginTop: 12 }}>
                  {committeesDeduped.map((c) => {
                    const title = getCommitteeTitle(c);
                    return (
                      <a
                        key={c.id}
                        className="tile link"
                        href={`/committee?id=${encodeURIComponent(c.id)}`}
                      >
                        <span style={{ display: "grid", gap: 6 }}>
                          <span style={{ fontWeight: 900, color: "#0a1f44" }}>{title}</span>
                        <span style={{ color: "#6b7280", fontSize: 13 }}>
                          {(Array.isArray(c.members) ? c.members.length : 0)
                            ? `Состав: ${c.members.length}`
                            : "Состав: —"}
                        </span>
                      </span>
                      <span aria-hidden="true">›</span>
                    </a>
                    );
                  })}
                </div>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    // Special handling for Комиссии page (данные из админки /admin/commissions)
    if (title === "Комиссии") {
      const commissionsList = Array.isArray(commissions) ? commissions : [];

      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div>
                <h1 className={noGoldUnderline ? "no-gold-underline" : undefined}>{title}</h1>

                <p style={{ marginTop: 16, lineHeight: 1.6, color: "#374151", maxWidth: 860 }}>
                  Комиссии Верховного Хурала (парламента) Республики Тыва являются постоянными органами,
                  образуемыми для предварительного рассмотрения и подготовки вопросов, относящихся к
                  ведению Верховного Хурала.
                </p>

                {commissionsList.length > 0 ? (
                  <div style={{ marginTop: 32 }}>
                    <div style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}>
                      {commissionsList.map((item, index) => {
                        const commissionName = typeof item.name === "string" && /<[^>]+>/.test(item.name)
                          ? item.name.replace(/<[^>]*>/g, "").trim() || item.name
                          : item.name;

                        return (
                          <a
                            key={item.id}
                            href={`/commission?id=${item.id}`}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 16,
                              padding: "20px 24px",
                              background: "#fff",
                              border: "1px solid #e5e7eb",
                              borderRadius: 8,
                              textDecoration: "none",
                              color: "inherit",
                              transition: "all 0.2s ease",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 51, 102, 0.1)";
                              e.currentTarget.style.borderColor = "#003366";
                              e.currentTarget.style.transform = "translateX(4px)";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.boxShadow = "none";
                              e.currentTarget.style.borderColor = "#e5e7eb";
                              e.currentTarget.style.transform = "translateX(0)";
                            }}
                          >
                            <div style={{
                              width: 40,
                              height: 40,
                              borderRadius: 8,
                              background: "linear-gradient(135deg, #003366 0%, #0055a5 100%)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                            }}>
                              <span style={{ display: "inline-flex", color: "#fff" }}><ClipboardIcon size={20} /></span>
                            </div>
                            <div style={{
                              flex: 1,
                              minWidth: 0,
                            }}>
                              <div style={{
                                fontSize: 16,
                                fontWeight: 600,
                                color: "#003366",
                                lineHeight: 1.4,
                                wordBreak: "break-word",
                              }}>
                                {commissionName}
                              </div>
                            </div>
                            <div style={{
                              color: "#0066cc",
                              fontSize: 18,
                              fontWeight: 600,
                              flexShrink: 0,
                            }}>
                              →
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="card" style={{ marginTop: 32, padding: 40, textAlign: "center" }}>
                    <div style={{ marginBottom: 16, color: "#9ca3af" }}><ClipboardIcon size={48} /></div>
                    <p style={{ margin: 0, fontSize: 16, color: "#6b7280" }}>
                      Список комиссий пока не заполнен. Добавьте комиссии в админ-панели.
                    </p>
                  </div>
                )}
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Фракции в Верховном Хурале") {
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div>
                <a
                  href={sectionHref("Депутатские фракции")}
                  className="link-back"
                  style={{ display: "block", marginBottom: 12 }}
                >
                  ← Депутатские фракции
                </a>
                <h1 className="no-gold-underline" style={{ marginTop: 0 }}>{title}</h1>
                <div className="content-block" style={{ marginTop: 24, lineHeight: 1.6 }}>
                  <p>
                    Согласно Регламенту Верховного Хурала (парламента) Республики Тыва фракцией является объединение депутатов Верховного Хурала, избранных в составе республиканского списка кандидатов, который был допущен к распределению депутатских мандатов в Верховном Хурале.
                  </p>
                  <p>
                    Во фракции могут входить также депутаты, избранные по одномандатным избирательным округам, написавшим заявление о вхождении во фракцию. Во фракцию обязательно входят все депутаты Верховного Хурала, избранные в составе соответствующего республиканского списка кандидатов.
                  </p>
                  <p>
                    Полное наименование фракции должно соответствовать наименованию политической партии, указанному в уставе политической партии, в составе республиканского списка кандидатов которой были избраны соответствующие депутаты. Фракция вправе иметь установленное положением о фракции краткое наименование, соответствующее ее полному наименованию.
                  </p>
                  <p>
                    Фракция избирает из своего состава руководителя фракции и заместителя (заместителей) руководителя фракции. В соответствии с положением о фракции фракция может образовывать руководящий орган (руководящие органы).
                  </p>
                  <p>
                    Деятельность фракции организуется ею в соответствии с Федеральным законом "О политических партиях", Законом Республики Тыва «О статусе депутатов Верховного Хурала (парламента) Республики Тыва», иными законами, Регламентом Верховного Хурала (парламента) Республики Тыва, Положением о фракции.
                  </p>
                  <p>
                    Фракция принимает Положение о фракции на организационном собрании большинством голосов от общего числа депутатов Верховного Хурала, избранных в Верховный Хурал в составе республиканского списка кандидатов от соответствующей партии и депутатов по одномандатным округам, написавшим заявление о вхождении во фракцию.
                  </p>
                  <p>
                    Решения фракции принимаются, как правило, открытым голосованием. Фракция может принять решение о проведении тайного голосования. Решения фракции принимаются большинством голосов от общего числа депутатов Верховного Хурала, входящих во фракцию, если иной порядок принятия решений не предусмотрен настоящим Регламентом, положением о фракции. Принятое решение фракции обязательно для исполнения членами фракции.
                  </p>
                  <p>
                    Фракции информируют председателя Верховного Хурала, Совет Верховного Хурала, комиссию Верховного Хурала по регламенту и депутатской этике о решениях по вопросам организации своей деятельности.
                  </p>
                  <p>
                    Для обеспечения деятельности фракции, в состав которой входит не менее десяти депутатов Верховного Хурала, создается аппарат фракции, входящий в структуру Аппарата Верховного Хурала.
                  </p>
                  <p>
                    Депутат вправе выйти из состава фракции, подав в Комиссию по регламенту и депутатской этике Верховного Хурала заявление о выходе из состава фракции. Днем выхода депутата из состава фракции считается день регистрации заявления депутата Верховного Хурала о выходе из состава фракции в Комиссию по регламенту и депутатской этике Верховного Хурала. Комиссия по регламенту и депутатской этике уведомляет руководство фракции о выходе депутата из состава фракции.
                  </p>
                  <p>
                    Депутат, избранный в составе списка кандидатов, допущенного к распределению депутатских мандатов в Верховном Хурале, не вправе выйти из фракции, в которой он состоит.
                  </p>
                  <p>
                    В случае выхода депутата Верховного Хурала, избранного в составе республиканского списка кандидатов, из состава фракции в соответствии с законом Республики Тыва об отзыве депутата Верховного Хурала полномочия депутата Верховного Хурала прекращаются. Проект постановления Верховного Хурала о досрочном прекращении полномочий депутата Верховного Хурала вносится на рассмотрение Верховного Хурала Комиссией по регламенту и депутатской этике. Днем прекращения полномочий депутата Верховного Хурала считается день принятия соответствующего решения Верховным Хуралом.
                  </p>
                </div>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Депутатские фракции") {
      // Те же фракции, что в фильтре на странице «Депутаты»: API + структура + из депутатов (поле + биография)
      const mergedFactions = buildFactionOptions(structureFactions, deputies).filter((f) => f && f !== "Все");
      const factionsPageTitle = "Фракции в Верховном Хурале";
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div>
                <h1 className="no-gold-underline">{title}</h1>
                <p style={{ marginTop: 0 }}>
                  Выберите фракцию, чтобы перейти к списку депутатов по этой фракции.
                </p>
                {mergedFactions.length ? (
                  <div className="grid cols-2" style={{ marginTop: 12 }}>
                    {mergedFactions.map((f) => (
                      <a
                        key={String(f)}
                        className="tile link"
                        href={`/deputies?faction=${encodeURIComponent(String(f))}`}
                        style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
                      >
                        <span>{f}</span>
                        <span aria-hidden="true">→</span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="tile" style={{ marginTop: 12 }}>
                    Список фракций пока пуст.
                  </div>
                )}
                <a
                  className="tile link"
                  href={sectionHref(factionsPageTitle)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginTop: 12,
                    width: "100%",
                    boxSizing: "border-box",
                  }}
                >
                  <span>{factionsPageTitle}</span>
                  <span aria-hidden="true">→</span>
                </a>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Представительство в Совете Федерации") {
      // Ищем представителя/сенатора:
      // 1) приоритетно по structureType=federation_council (из админки)
      // 2) fallback по position/role (старый механизм)
      const findSenator = () => {
        const fromStructureType = (deputies || []).find(
          (d) => d && String(d.structureType || "").trim() === "federation_council"
        );
        if (fromStructureType) {
          return {
            ...fromStructureType,
            role:
              getDeputyTitle(fromStructureType, "federation_council") ||
              "Член Совета Федерации от Республики Тыва",
            type: "dep",
          };
        }
        // Сначала проверяем deputies
        const senatorFromDeputies = (deputies || []).find((d) => 
          d && (
            (d.position && typeof d.position === "string" && d.position.toLowerCase().includes("сенатор")) ||
            (d.role && typeof d.role === "string" && d.role.toLowerCase().includes("сенатор")) ||
            (d.position && typeof d.position === "string" && d.position.toLowerCase().includes("совет федерации"))
          )
        );
        
        if (senatorFromDeputies) {
          return {
            ...senatorFromDeputies,
            role: senatorFromDeputies.position || senatorFromDeputies.role || "Член Совета Федерации от Республики Тыва",
            type: "dep"
          };
        }
        
        // Проверяем government
        const senatorFromGov = (government || []).find((g) => 
          g && (
            (g.role && typeof g.role === "string" && g.role.toLowerCase().includes("сенатор")) ||
            (g.role && typeof g.role === "string" && g.role.toLowerCase().includes("совет федерации"))
          )
        );
        
        if (senatorFromGov) {
          return {
            ...senatorFromGov,
            type: "org"
          };
        }
        
        // Если не найден, возвращаем null (будет показана заглушка)
        return null;
      };
      
      const senator = findSenator();
      
      if (senator) {
        return (
          <section className="section section-page">
            <div className="container">
              <div className="page-grid">
                <div className="page-grid__main">
                  <h1 className={noGoldUnderline ? "no-gold-underline" : undefined}>{title}</h1>
                  <PersonDetail 
                    item={senator} 
                    type={senator.type || "dep"}
                    backHref="/deputies"
                  />
                </div>
                <SideNav loadPages={true} autoSection={true} />
              </div>
            </div>
          </section>
        );
      }
      
      // Если сенатор не найден — показываем одного депутата (как на макете): приоритетно Ондар Онер Хулерович, иначе первый из списка
      const FEDERATION_COUNCIL_FALLBACK_NAME = "Ондар Онер Хулерович";
      const deputiesList = Array.isArray(deputies) ? deputies : [];
      const fallbackDeputy = deputiesList.find(
        (d) => d && String(d.name || "").trim() === FEDERATION_COUNCIL_FALLBACK_NAME
      ) || deputiesList[0];

      if (fallbackDeputy) {
        const representative = {
          ...fallbackDeputy,
          role:
            getDeputyTitle(fallbackDeputy, "federation_council") ||
            "Член Совета Федерации от Республики Тыва",
          type: "dep",
        };
        return (
          <section className="section section-page">
            <div className="container">
              <div className="page-grid">
                <div className="page-grid__main">
                  <h1 className={noGoldUnderline ? "no-gold-underline" : undefined}>{title}</h1>
                  <PersonDetail
                    item={representative}
                    type="dep"
                    backHref="/deputies"
                  />
                </div>
                <SideNav loadPages={true} autoSection={true} />
              </div>
            </div>
          </section>
        );
      }

      // Нет ни сенатора, ни депутатов — короткая заглушка
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div>
                <h1 className={noGoldUnderline ? "no-gold-underline" : undefined}>{title}</h1>
                <div className="tile" style={{ padding: 24, marginTop: 20 }}>
                  <p style={{ margin: 0 }}>
                    Добавьте депутата с типом структуры «Представительство в Совете Федерации» в админке или
                    с позицией, содержащей «сенатор» или «Совет Федерации».
                  </p>
                </div>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Молодежный Хурал") {
      // Перенаправление на новую страницу /youth-parliament (эффект выше).
      return null;
    }

    const councilBackHref = sectionHref(COUNCIL_BASE_TITLE);

    if (title === "Постановление") {
      const R = COUNCIL_RESOLUTION;
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div className="page-grid__main">
                <a href={councilBackHref} className="link" style={{ display: "inline-block", marginBottom: 16 }}>
                  ← {COUNCIL_BASE_TITLE}
                </a>
                <h1 className="no-gold-underline">{R.title}</h1>
                <p style={{ fontWeight: 600, marginTop: 8 }}>{R.issuer}</p>
                <p style={{ color: "#374151", marginTop: 4 }}>{R.dateNumber}</p>
                <p style={{ fontWeight: 600, marginTop: 16 }}>{R.subject}</p>
                <p style={{ marginTop: 16 }}>{R.preamble}</p>
                <ol start={1} style={{ marginTop: 16 }}>
                  {R.points.map((text, i) => (
                    <li key={i} style={{ marginBottom: 8 }}>{text}</li>
                  ))}
                </ol>
                <p style={{ marginTop: 24 }}>{R.signatory}</p>
                <p style={{ color: "#374151", marginTop: 4 }}>{R.placeDate}</p>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === COUNCIL_BASE_TITLE) {
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div>
                <h1 className="no-gold-underline h1-compact">{title}</h1>
                <div style={{ marginTop: 32, display: "flex", flexDirection: "column", gap: 12 }}>
                  {COUNCIL_NAV.map((item) => (
                    <a
                      key={item.title}
                      href={sectionHref(item.title)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 16,
                        padding: "20px 24px",
                        background: "#fff",
                        border: "1px solid #e5e7eb",
                        borderRadius: 8,
                        textDecoration: "none",
                        color: "inherit",
                        transition: "all 0.2s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 51, 102, 0.1)";
                        e.currentTarget.style.borderColor = "#003366";
                        e.currentTarget.style.transform = "translateX(4px)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.boxShadow = "none";
                        e.currentTarget.style.borderColor = "#e5e7eb";
                        e.currentTarget.style.transform = "translateX(0)";
                      }}
                    >
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 8,
                          background: "linear-gradient(135deg, #003366 0%, #0055a5 100%)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <span style={{ display: "inline-flex", color: "#fff" }}>
                          <ClipboardIcon size={20} />
                        </span>
                      </div>
                      <div style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, color: "#003366", lineHeight: 1.4, wordBreak: "break-word" }}>
                        {item.label}
                      </div>
                      <div style={{ color: "#0066cc", fontSize: 18, fontWeight: 600, flexShrink: 0 }}>→</div>
                    </a>
                  ))}
                </div>
                <StructureSubdivisionPeople
                  deputies={deputies}
                  structureType="municipal_council"
                  target={COUNCIL_BASE_TITLE}
                  title="Состав Совета"
                />
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Положение о Совете") {
      const P = COUNCIL_POLOZHENIE;
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div className="page-grid__main">
                <a href={councilBackHref} className="link" style={{ display: "inline-block", marginBottom: 16 }}>
                  ← {COUNCIL_BASE_TITLE}
                </a>
                <div className="prose" style={{ marginTop: 0 }}>
                  <p style={{ textAlign: "center", marginBottom: 24, color: "#374151" }}>
                    {P.approvedBy.map((line, i) => (
                      <span key={i} style={{ display: "block" }}>{line}</span>
                    ))}
                  </p>
                  <h1 className="no-gold-underline" style={{ textAlign: "center", fontSize: "1.5rem", marginTop: 8 }}>{P.docTitle}</h1>
                  <p style={{ textAlign: "center", fontWeight: 600, marginTop: 8, marginBottom: 32 }}>
                    {P.docSubtitle}
                  </p>
                  {P.sections.map((sec, idx) => (
                    <React.Fragment key={idx}>
                      <h3 style={{ marginTop: idx > 0 ? 28 : 0, marginBottom: 12 }}>{sec.heading}</h3>
                      {sec.paragraphs.map((text, i) => (
                        <p key={i} style={{ marginBottom: 12 }}>{text}</p>
                      ))}
                    </React.Fragment>
                  ))}
                  <p style={{ marginTop: 32, paddingTop: 16, borderTop: "1px solid #e5e7eb", color: "#6b7280" }}>
                    {P.documentUrl ? (
                      <a href={P.documentUrl} target="_blank" rel="noopener noreferrer" className="link">
                        {P.documentFooter}
                      </a>
                    ) : (
                      P.documentFooter
                    )}
                  </p>
                </div>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Президиум Совета") {
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div className="page-grid__main">
                <a href={councilBackHref} className="link" style={{ display: "inline-block", marginBottom: 16 }}>
                  ← {COUNCIL_BASE_TITLE}
                </a>
                <h1 className="no-gold-underline">Президиум Совета</h1>
                <p style={{ marginTop: 8, color: "#6b7280" }}>
                  Руководители групп Совета Хуралов РТ.
                </p>
                <ul className="section-list" style={{ marginTop: 16, listStyle: "none", paddingLeft: 0 }}>
                  {PRESIDIUM.map((p, i) => (
                    <li key={i} style={{ marginBottom: 20, paddingBottom: 16, borderBottom: "1px solid #e5e7eb" }}>
                      <strong style={{ display: "block", marginBottom: 4 }}>{p.surname} {p.name}</strong>
                      <span style={{ color: "#374151" }}>{p.role}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Структура Совета Хуралов") {
      const approvalLines = [
        "Утверждена",
        "решением Совета Верховного Хурала (парламента)",
        "Республики Тыва с представительными органами",
        "муниципальных образований Республики Тыва",
        "от 20 декабря 2019 г.",
      ];
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div className="page-grid__main">
                <a href={councilBackHref} className="link" style={{ display: "inline-block", marginBottom: 16 }}>
                  ← {COUNCIL_BASE_TITLE}
                </a>
                <div className="council-chart">
                  <div className="council-chart__header">
                    <h1 className="council-chart__page-title no-gold-underline">Структура Совета Хуралов</h1>
                    <div className="council-chart__approval">
                      {approvalLines.map((line, i) => (
                        <span key={i} style={{ display: "block" }}>{line}</span>
                      ))}
                    </div>
                  </div>
                  <h2 className="council-chart__chart-title">СТРУКТУРА СОВЕТА</h2>
                  <div className="council-chart__grid">
                    <div className="council-chart__box council-chart__box--chairman">
                      <span className="council-chart__box-title">ПРЕДСЕДАТЕЛЬ СОВЕТА</span>
                      по взаимодействию Верховного Хурала (парламента) Республики Тыва с представительными органами муниципальных образований Республики Тыва
                    </div>
                    <div className="council-chart__connector--h-wrap" style={{ minHeight: 28 }} />
                    <div className="council-chart__connector-v-three">
                      {[1, 2, 3].map((i) => (
                        <div key={i}><span aria-hidden="true" /></div>
                      ))}
                    </div>
                    <div className="council-chart__row council-chart__row--three">
                      <div className="council-chart__box council-chart__box--deputy">
                        <span className="council-chart__box-title">Заместитель председателя Совета</span>
                        по координации законотворческой деятельности представительных органов муниципальных образований
                      </div>
                      <div className="council-chart__box council-chart__box--presidium">
                        <span className="council-chart__box-title">ПРЕЗИДИУМ СОВЕТА</span>
                        по взаимодействию Верховного Хурала (парламента) Республики Тыва с представительными органами муниципальных образований Республики Тыва
                        <span style={{ display: "block", marginTop: 6, fontWeight: 500 }}>(Председатель, 2 заместителя, руководители групп)</span>
                      </div>
                      <div className="council-chart__box council-chart__box--deputy">
                        <span className="council-chart__box-title">Заместитель председателя Совета</span>
                        по вопросам местного самоуправления и общественной безопасности
                      </div>
                    </div>
                    <div className="council-chart__connector--six" style={{ minHeight: 28 }} />
                    <div className="council-chart__row council-chart__row--six">
                      {COUNCIL_GROUPS.map((g) => (
                        <div key={g.num} className="council-chart__box council-chart__box--leader">
                          Руководитель группы
                        </div>
                      ))}
                    </div>
                    <div className="council-chart__connector-v-six">
                      {COUNCIL_GROUPS.map((g) => (
                        <div key={g.num}><span aria-hidden="true" /></div>
                      ))}
                    </div>
                    <div className="council-chart__row council-chart__row--six">
                      {COUNCIL_GROUPS.map((g) => (
                        <div key={g.num} className="council-chart__box council-chart__box--group">
                          <span className="council-chart__box-title">ГРУППА № {g.num}</span>
                          {g.theme}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Персональный состав ГРУПП") {
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div className="page-grid__main">
                <a href={councilBackHref} className="link" style={{ display: "inline-block", marginBottom: 16 }}>
                  ← {COUNCIL_BASE_TITLE}
                </a>
                <h1 className="no-gold-underline">Персональный состав ГРУПП</h1>
                <p style={{ marginTop: 8, color: "#6b7280" }}>
                  Утверждена решением Совета от 23 декабря 2020 г.
                </p>
                <div style={{ marginTop: 24 }}>
                  {COUNCIL_GROUPS.map((g) => (
                    <div key={g.num} className="card" style={{ marginBottom: 24, padding: 20 }}>
                      <h3 style={{ marginTop: 0 }}>ГРУППА № {g.num}</h3>
                      <p style={{ color: "#6b7280", marginBottom: 12 }}>{g.theme}</p>
                      <p><strong>Руководитель:</strong> {g.leader}</p>
                      {g.deputyLeader ? <p><strong>Заместитель:</strong> {g.deputyLeader}</p> : null}
                      <p><strong>Члены группы:</strong> {Array.isArray(g.members) ? g.members.join("; ") : g.members}</p>
                      <StructureSubdivisionPeople
                        deputies={deputies}
                        structureType="municipal_council"
                        target={`ГРУППА № ${g.num}`}
                        title="Депутаты в группе"
                      />
                    </div>
                  ))}
                </div>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
        </section>
      );
    }

    if (title === "Повестки заседаний Совета") {
      return (
        <section className="section section-page">
          <div className="container">
            <div className="page-grid">
              <div className="page-grid__main">
                <a href={councilBackHref} className="link" style={{ display: "inline-block", marginBottom: 16 }}>
                  ← {COUNCIL_BASE_TITLE}
                </a>
                <h1 className="no-gold-underline">Повестки заседаний Совета</h1>
                <div className="council-agendas" aria-label="Документы заседаний Совета">
                  {COUNCIL_AGENDAS.map((item) => (
                    <article className="council-agenda-card" key={item.url || item.label}>
                      <div className="council-agenda-card__filetype" aria-hidden="true">DOCX</div>
                      <div className="council-agenda-card__content">
                        <h2 className="council-agenda-card__title">{item.label}</h2>
                        <div className="council-agenda-card__meta">
                          <span>Документ Word</span>
                          {item.size ? <span>{item.size}</span> : null}
                        </div>
                        <div className="council-agenda-card__actions">
                          <DocumentActions
                            url={item.url}
                            title={item.label}
                            openLabel="Предпросмотр"
                            onPreview={() => setCouncilAgendaPreview({ url: item.url, title: item.label })}
                          />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
              <SideNav loadPages={true} autoSection={true} />
            </div>
          </div>
          <PdfPreviewModal
            open={Boolean(councilAgendaPreview)}
            onClose={() => setCouncilAgendaPreview(null)}
            url={councilAgendaPreview?.url}
            title={councilAgendaPreview?.title}
          />
        </section>
      );
    }

    if (title === "Структура Аппарата" || title === "Аппарат") {
      return <Apparatus />;
    }

    if (title === "Руководство парламента" || title === "Руководство Верховного Хурала (парламента) Республики Тыва") {
      // Канонический URL — /government (объединение с дублирующейся страницей)
      return <RedirectToGovernment />;
    }

    // Раздел «Отчеты комитетов» (лендинг + страницы 3 и 4 созывов)
    if (
      title === "Отчеты комитетов" ||
      title === "Отчеты комитетов 3 созыва" ||
      title === "Отчеты комитетов 4 созыва"
    ) {
      return <CommitteeReportsSection title={title} query={q} />;
    }

    // Special handling for "Отчеты всех Созывов" page
    if (title === "Отчеты всех Созывов") {
      // return <ReportsAllConvocationsPage />; // Скрыто временно
      return null; // Return null to hide the page
    }

    // Special handling for "Отчеты о деятельности комитетов X созыва" pages
    const reportsMatch = title.match(/^Отчеты о деятельности комитетов\s+([IVX]+|\d+)\s+созыва$/i);
    if (reportsMatch) {
      const convNumber = normalizeConvocationToken(reportsMatch[1]);
      if (convNumber) {
        return <ConvocationReportsPage convocationNumber={convNumber} />;
      }
    }

    return <SectionCmsDetail title={title} noGoldUnderline={noGoldUnderline} />;
  }

  // Structure diagram view (as on the picture)
  return (
    <section className="section section-page">
      <div className="container">
        <div className="page-grid">
          <div className="page-grid__main" id="focus-overview">
            <h1 className="no-gold-underline h1-compact">
              Структура Верховного Хурала (парламента) Республики Тыва
            </h1>
            <div className="org org--khural">
              <div className="org__row org__row--center">
                {renderStructureGroup("leadership")}
              </div>
              <div className="org__row org__row--factions" id="focus-factions">
                {renderStructureGroup("factions")}
              </div>
              <div className="org__row org__row--cols4">
                <div className="org__col" id="focus-committees">
                  {renderStructureGroup("committees")}
                </div>
                <div className="org__col">
                  {renderStructureGroup("relatedCommittees")}
                </div>
                <div className="org__col org__col--span2" id="focus-commissions">
                  {renderStructureGroup("commissions")}
                </div>
              </div>
              <div id="focus-councils" style={{ height: 1 }} />
              <div className="org__row org__row--center">
                {renderStructureGroup("apparatus")}
              </div>
            </div>
          </div>
          <SideNav loadPages={true} autoSection={true} />
        </div>
      </div>
    </section>
  );
}
