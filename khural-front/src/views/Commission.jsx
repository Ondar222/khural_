import React from "react";
import SideNav from "../components/SideNav.jsx";
import { useData } from "../context/DataContext.jsx";
import { LEGACY_COMMISSION_COMPONENTS } from "../utils/legacyCommissionComponents.js";
import { deputiesForSubdivision } from "../utils/deputyStructurePlacement.js";
import { normalizeFilesUrl } from "../utils/filesUrl.js";
import { getDeputyStructureMetaRows } from "../utils/deputyStructureLabels.js";
import { MailIcon, PhoneIcon } from "../components/icons/LinearIcons.jsx";

const COMMISSION_ROLE_LABELS = {
  chairman: "Председатель комиссии",
  vice_chairman: "Заместитель председателя комиссии",
  member: "Член комиссии",
};

// Маппинг id -> компонент (для комиссий без контента из админки)

/** Шаблон страницы комиссии из данных админки (постановление + HTML-контент). */
function CommissionContentFromData({ commission }) {
  const {
    parentBody,
    documentType,
    resolutionDate,
    resolutionNumber,
    resolutionSubject,
    bodyHtml,
  } = commission || {};

  const hasResolution =
    documentType || resolutionDate || resolutionNumber || resolutionSubject;
  const hasBody = bodyHtml && String(bodyHtml).trim().length > 0;

  return (
    <div>
      {parentBody && (
        <h4 style={{ textAlign: "center" }}>{parentBody}</h4>
      )}
      {hasResolution && (
        <>
          {documentType && (
            <h5>
              {documentType}
              {(resolutionDate || resolutionNumber) && (
                <>
                  <br />
                  {[resolutionDate, resolutionNumber].filter(Boolean).join(" ")}
                </>
              )}
            </h5>
          )}
          {resolutionSubject && (
            <h4 dangerouslySetInnerHTML={{ __html: resolutionSubject }} />
          )}
        </>
      )}
      {hasBody && (
        <div
          className="commission-body"
          dangerouslySetInnerHTML={{ __html: bodyHtml }}
        />
      )}
      {!hasResolution && !hasBody && (
        <p>Содержимое страницы можно добавить в админ-панели (раздел «Комисии» → Редактировать).</p>
      )}
    </div>
  );
}

export default function Commission() {
  const { commissions, deputies } = useData();
  const [id, setId] = React.useState(null);

  React.useEffect(() => {
    const sp = new URLSearchParams(typeof window !== "undefined" ? window.location.search || "" : "");
    setId(sp.get("id") || null);
  }, []);

  React.useEffect(() => {
    const onNav = () => {
      const sp = new URLSearchParams(typeof window !== "undefined" ? window.location.search || "" : "");
      setId(sp.get("id") || null);
    };
    window.addEventListener("popstate", onNav);
    window.addEventListener("app:navigate", onNav);
    return () => {
      window.removeEventListener("popstate", onNav);
      window.removeEventListener("app:navigate", onNav);
    };
  }, []);

  const commissionFromData = React.useMemo(
    () =>
      id && Array.isArray(commissions)
        ? commissions.find((c) => String(c?.id) === id)
        : null,
    [id, commissions]
  );

  const assignedDeputies = React.useMemo(() => {
    const title = String(commissionFromData?.name || commissionFromData?.title || "");
    if (!title) return [];
    return deputiesForSubdivision(deputies, "commission", title);
  }, [commissionFromData, deputies]);

  const LegacyComponent = id ? LEGACY_COMMISSION_COMPONENTS[id] : null;
  const useDataContent =
    commissionFromData &&
    (commissionFromData.bodyHtml ||
      commissionFromData.resolutionSubject ||
      commissionFromData.documentType ||
      commissionFromData.parentBody ||
      commissionFromData.resolutionDate ||
      commissionFromData.resolutionNumber);

  if (!id) {
    return (
      <section className="section">
        <div className="container">
          <div className="page-grid">
            <div>
              <h1>Комиссия</h1>
              <p>Укажите комиссию в адресе: /commission?id=...</p>
            </div>
            <SideNav />
          </div>
        </div>
      </section>
    );
  }

  if (!commissionFromData && !LegacyComponent) {
    return (
      <section className="section">
        <div className="container">
          <div className="page-grid">
            <div>
              <h1>Комиссия</h1>
              <p>Комиссия не найдена.</p>
            </div>
            <SideNav />
          </div>
        </div>
      </section>
    );
  }

  const rawTitle = commissionFromData?.name || id;
  const title = typeof rawTitle === "string" && /<[^>]+>/.test(rawTitle)
    ? rawTitle.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() || rawTitle
    : rawTitle;

  return (
    <section className="section">
      <div className="container">
        <div className="page-grid">
          <div>
            <h3>{title}</h3>
            {useDataContent ? (
              <CommissionContentFromData commission={commissionFromData} />
            ) : LegacyComponent ? (
              <LegacyComponent />
            ) : (
              <p>Здесь будет содержимое страницы «{title}». Добавьте его в админ-панели.</p>
            )}
            {assignedDeputies.length > 0 ? (
              <div style={{ marginTop: 28 }}>
                <h3 style={{ marginTop: 0 }}>Состав комиссии</h3>
                <div className="grid cols-3" style={{ gap: 16 }}>
                  {assignedDeputies.map((d, idx) => {
                    const photo = normalizeFilesUrl(d.photo || "");
                    const phone = d.contacts?.phone || d.phone || "";
                    const email = d.contacts?.email || d.email || "";
                    const role =
                      COMMISSION_ROLE_LABELS[String(d.role || "").trim()] ||
                      d.position ||
                      "Член комиссии";
                    return (
                      <div key={d.id || idx} className="gov-card">
                        <div className="gov-card__top">
                          {photo ? (
                            <img className="gov-card__avatar" src={photo} alt="" loading="lazy" />
                          ) : (
                            <div className="gov-card__avatar" aria-hidden="true" />
                          )}
                        </div>
                        <div className="gov-card__name">{d.name || d.fullName}</div>
                        <div className="gov-card__role">{role}</div>
                        <ul className="person-card__meta">
                          {getDeputyStructureMetaRows(d).map((row) => (
                            <li key={row.label}>
                              <span>{row.label}:</span>
                              <span>{row.value}</span>
                            </li>
                          ))}
                          {phone && <li><PhoneIcon size={15} /> {phone}</li>}
                          {email && <li><MailIcon size={15} /> {email}</li>}
                        </ul>
                        {d.id && (
                          <a
                            className="btn btn--primary btn--compact"
                            href={`/government?type=dep&id=${encodeURIComponent(d.id)}`}
                          >
                            Подробнее
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
          <SideNav />
        </div>
      </div>
    </section>
  );
}
