import React from "react";
import SideNav from "../components/SideNav.jsx";
import { useData } from "../context/DataContext.jsx";
import { useI18n } from "../context/I18nContext.jsx";
import { getStructureCommittees, buildSectionStructureItems } from "../utils/sectionStructureItems.js";
import { ABOUT_SECTION_LINKS, STRUCTURE_SECTION_LINKS } from "../data/sectionMenus.js";
import { sectionHref } from "../utils/sectionLinks.js";
import { useHashRoute } from "../Router.jsx";
import { SectionStructureApi } from "../api/client.js";
import { normalizeSectionStructureLayout, SECTION_STRUCTURE_UPDATED_EVENT } from "../utils/sectionStructureLayout.js";

function getCommitteeTitle(c) {
  if (!c || typeof c !== "object") return "";
  return String(c.title || c.name || c.label || c.description || "").trim();
}

export default function About() {
  const { committees, commissions, government, factions: structureFactions } = useData();
  // NOTE: government is used to link Chairman in the structure diagram.
  const { t } = useI18n();
  const { route } = useHashRoute();
  const [activeTab, setActiveTab] = React.useState("general"); // general | structure
  const [rawStructureLayout, setRawStructureLayout] = React.useState(null);

  React.useEffect(() => {
    let active = true;
    const onLayoutUpdate = (event) => {
      if (active) setRawStructureLayout(event?.detail ?? null);
    };
    window.addEventListener(SECTION_STRUCTURE_UPDATED_EVENT, onLayoutUpdate);
    SectionStructureApi.getPublic()
      .then((response) => {
        if (active) setRawStructureLayout(response);
      })
      .catch(() => {});
    return () => {
      active = false;
      window.removeEventListener(SECTION_STRUCTURE_UPDATED_EVENT, onLayoutUpdate);
    };
  }, []);

  const structureItems = React.useMemo(
    () => buildSectionStructureItems({ committees, commissions, government, factions: structureFactions }),
    [committees, commissions, government, structureFactions]
  );
  const structureLayout = React.useMemo(
    () => normalizeSectionStructureLayout(rawStructureLayout, structureItems),
    [rawStructureLayout, structureItems]
  );
  const structureItemsById = React.useMemo(
    () => new Map(structureItems.map((item) => [String(item.id), item])),
    [structureItems]
  );
  const renderStructureGroup = (groupKey) => {
    const ids = structureLayout?.groups?.[groupKey] || [];
    const defaultVisible = structureLayout?.defaults?.[groupKey] || [];
    const visibleIds = ids.length ? ids : defaultVisible;
    return visibleIds
      .map((id) => structureItemsById.get(String(id)))
      .filter(Boolean)
      .map((item) => {
        if (item.id === "committee-section") {
          return (
            <a key={item.id} className="org__item org__item--blue" href={item.href || sectionHref("Комитеты")}>
              {t(item.label)}
            </a>
          );
        }
        if (item.kind === "committee") {
          return (
            <a key={item.id} className="org__item org__item--green" href={item.href}>
              {t(item.label)}
            </a>
          );
        }
        if (item.kind === "faction") {
          const name = String(item.label || "").replace(/^Фракция\s*/i, "").trim();
          return (
            <a key={item.id} className="org__item org__item--blue" href={item.href}>
              Фракция<br />{name}
            </a>
          );
        }
        if (item.id === "apparatus") {
          return (
            <a key={item.id} className="org__item org__item--xl org__item--blue" href={item.href || "/apparatus"}>
              {t(item.label)}
            </a>
          );
        }
        if (item.id === "chairperson") {
          return (
            <a key={item.id} className="org__item org__item--blue org__item--xl" href={item.href || "#"}>
              {t(item.label)}
            </a>
          );
        }
        return (
          <a key={item.id} className="org__item org__item--blue" href={item.href || "#"}>
            {t(item.label)}
          </a>
        );
      });
  };

  const aboutQuery = new URLSearchParams((route || "").split("?")[1] || "");
  const isStructureTab = aboutQuery.get("tab") === "structure";
  const structureFocus = aboutQuery.get("focus");
  const sideNavLinks = isStructureTab ? STRUCTURE_SECTION_LINKS : ABOUT_SECTION_LINKS;
  const sideNavTitle = isStructureTab
    ? structureFocus === "committees"
      ? t("Комитеты")
      : structureFocus === "commissions"
        ? t("Комиссии")
        : t("Структура")
    : t("О Верховном Хурале");
  const isMountedRef = React.useRef(false);

  const scrollToBlock = React.useCallback((id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // If user arrives with /about?tab=structure — scroll smoothly after mount
  React.useEffect(() => {
    const sp = new URLSearchParams(typeof window !== "undefined" ? window.location.search || "" : "");
    const tab = sp.get("tab");
    const focus = sp.get("focus");
    if (tab === "structure") {
      // Delay scroll to ensure DOM is ready
      setTimeout(() => {
        requestAnimationFrame(() =>
          scrollToBlock(focus ? `focus-${String(focus)}` : "about-structure")
        );
      }, 100);
    }
  }, [scrollToBlock]);

  // Highlight active tab while scrolling - only after initial mount
  React.useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      // Skip observer on first mount to avoid flickering
      return;
    }

    const ids = ["about-general", "about-structure"];
    const elements = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!elements.length) return;

    let ticking = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          const visible = entries
            .filter((e) => e.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          const top = visible[0]?.target?.id;
          if (top === "about-structure") setActiveTab("structure");
          else if (top === "about-general") setActiveTab("general");
          ticking = false;
        });
      },
      {
        root: null,
        rootMargin: "-90px 0px -60% 0px",
        threshold: 0.01,
      }
    );
    elements.forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      ticking = false;
    };
  }, []);

  // NOTE: About structure diagram below is intentionally kept identical to `/section`
  // (so we do not render the "Structure (from API)" tree here).

  return (
    <section className="section">
      <div className="container">
        <div className="page-grid">
          <div>
            <h3>{t("О Верховном Хурале (парламенте) Республики Тыва")}</h3>

            <div className="tabs" style={{ marginTop: 8 }}>
              <a
                className={`pill ${activeTab === "general" ? "pill--solid" : ""}`}
                href="#"
                role="button"
                aria-current={activeTab === "general" ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  setActiveTab("general");
                  scrollToBlock("about-general");
                }}
              >
                {t("О Верховном Хурале")}
              </a>
              <a
                className={`pill ${activeTab === "structure" ? "pill--solid" : ""}`}
                href="#"
                role="button"
                aria-current={activeTab === "structure" ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  setActiveTab("structure");
                  scrollToBlock("about-structure");
                }}
              >
                {t("Структура органов управления")}
              </a>
            </div>

            <div id="about-general" className="person-block">
              <h3>{t("О Верховном Хурале")}</h3>
              <p>
                8 сентября 2019 года состоялись очередные выборы в высший законодательный
                (представительный) орган государственной власти Республики Тыва.
              </p>
              <p>
                Было избрано 32 депутата: 16 депутатов избраны по партийным спискам, остальные 16 —
                по одномандатным округам. В Верховном Хурале представлены два избирательных
                объединения: «Единая Россия» (30 мандатов), «ЛДПР» (2 мандата). Из 32 депутатов
                только 9 работают на постоянной основе.
              </p>
              <p>
                Депутатский корпус представлен опытными политиками, законодателями, многие из
                которых избирались неоднократно, профессиональными юристами, деятелями культуры,
                искусства, спортсменами, учителями, врачами, предпринимателями.
              </p>

              <p>
                Законодотворческая деятельность Верховного Хурала (парламента) Республики Тыва
                осуществляется в тесном и плодотворном взаимодействии со всеми субъектами
                законодательной инициативы и, прежде всего, с Правительством Республики Тыва.
              </p>
              <p>
                Кроме основной деятельности по совершенствованию законодательства, депутаты активно
                участвуют практически во всех социально значимых мероприятиях, благотворительных
                акциях, марафонах. Работу с избирателями, выезды в избирательные участки, рабочие
                командировки депутаты всегда стараются совместить с оказанием практической помощи:
                медицинской, консультативной.
              </p>
              <p>
                Властная вертикаль, согласно Конституции 1921 года, была построена следующим
                образом: каждый сумон (село) подчинялся Управлению кожууна, кожуун подчинялся
                Центральному Совету, Центральный Совет был ответственен перед Всеобщим
                Танну-Тувинским съездом. Решения сумонов и хошунов могли быть отменены Центральным
                Советом, если они противоречили Конституции. Таким образом, Конституция Танну-Тува
                Улус 1921 года обладала высшей юридической силой.
              </p>

              <div
                className="tile"
                style={{
                  padding: 0,
                  overflow: "hidden",
                  margin: "20px 0",
                  borderRadius: 16,
                }}
              >
                <img
                  src="/img/slider1.jpg"
                  alt=""
                  style={{ width: "100%", display: "block" }}
                  loading="lazy"
                />
              </div>

              <p>
                8 сентября 2019 года состоялись очередные выборы в высший законодательный
                (представительный) орган государственной власти Республики Тыва.
              </p>
              <p>
                Было избрано 32 депутата: 16 депутатов избраны по партийным спискам, остальные 16 –
                по одномандатным округам. В Верховном Хурале представлены два избирательных
                объединения: «Единой России» (30 мандатов), «ЛДПР» (2 мандата). Из 32 депутатов
                только 9 работают на постоянной основе
              </p>
              <p>
                Депутатский корпус представлен опытными политиками, законодателями, многие из
                которых избирались неоднократно, профессиональными юристами, деятелями культуры,
                искусства, спортсменами, учителями, врачами, предпринимателями.
              </p>
              {/* <div
                className="tile"
                style={{
                  padding: 0,
                  height: 418,
                  display: "grid",
                  placeItems: "center",
                  background: "#f2f4f7",
                  borderRadius: 16,
                  marginTop: 20,
                }}
              >
                <div
                  style={{
                    width: 120,
                    height: 120,
                    borderRadius: "50%",
                    background: "#e5e7eb",
                    display: "grid",
                    placeItems: "center",
                    color: "#6b7280",
                    fontSize: 40,
                    boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
                  }}
                >
                  ▶
                </div>
              </div> */}
            </div>

            <div id="about-structure" className="person-block about-structure" style={{ marginTop: 22 }}>
              <div id="focus-overview" style={{ height: 1 }} />
              <h3 className="about-structure__title">{t("Структура органов управления")}</h3>
              <p style={{ marginTop: 0 }}>{t("Ниже — схема структуры. Нажмите на фракции/комитеты, чтобы перейти к соответствующим разделам.")}</p>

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

              {/* NOTE: ниже ничего не рендерим — схема должна совпадать с /section */}
            </div>
          </div>
          <SideNav
            className="sidenav--about"
            title={sideNavTitle}
            links={sideNavLinks.map((link) => ({ label: t(link.label), href: link.href }))}
            loadPages={true}
            autoSection={true}
          />
        </div>
      </div>
    </section>
  );
}
