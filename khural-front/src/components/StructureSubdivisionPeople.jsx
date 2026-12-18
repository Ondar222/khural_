import React from "react";
import { deputiesForSubdivision } from "../utils/deputyStructurePlacement.js";
import { getDeputyStructureMetaRows } from "../utils/deputyStructureLabels.js";
import { normalizeFilesUrl } from "../utils/filesUrl.js";
import { MailIcon, PhoneIcon } from "./icons/LinearIcons.jsx";

const ROLE_LABELS = {
  chairman: "Председатель",
  vice_chairman: "Заместитель председателя",
  member: "Член",
  leader: "Руководитель",
};

/**
 * Deputies attached in admin to a concrete subgroup of a structure.
 * Kept as a small shared block so every public structure page can show them.
 */
export default function StructureSubdivisionPeople({
  deputies,
  structureType,
  target,
  title = "Состав",
}) {
  const people = React.useMemo(
    () => deputiesForSubdivision(deputies, structureType, target),
    [deputies, structureType, target]
  );

  if (!people.length) return null;

  return (
    <div style={{ marginTop: 28 }}>
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <div className="grid cols-3" style={{ gap: 16 }}>
        {people.map((d, idx) => {
          const photo = normalizeFilesUrl(d.photo || "");
          const phone = d.contacts?.phone || d.phone || "";
          const email = d.contacts?.email || d.email || "";
          const role =
            ROLE_LABELS[String(d.role || "").trim()] ||
            d.position ||
            "Депутат";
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
  );
}
