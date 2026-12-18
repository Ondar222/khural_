// Общие подписи для полей депутата, которые задаются в /admin/deputies/edit
// и должны одинаково отображаться в админке и на публичных страницах.
import { formatConvocationLabelWithYears } from "./convocationLabels.js";

export const DEPUTY_STRUCTURE_TYPE_LABELS = {
  committee: "Комитет",
  parliament_leadership: "Руководство парламента",
  commission: "Комиссия",
  apparatus: "Аппарат",
  municipal_council:
    "Совет по взаимодействию с представительными органами муниципальных образований",
  youth_khural: "Молодежный Хурал",
  federation_council: "Представительство в Совете Федерации",
};

export const DEPUTY_ROLE_LABELS_BY_STRUCTURE = {
  committee: {
    member: "Член комитета",
    chairman: "Председатель комитета",
    vice_chairman: "Заместитель председателя комитета",
  },
  parliament_leadership: {
    member: "Член руководства",
    chairman: "Председатель",
    vice_chairman: "Заместитель председателя",
  },
  commission: {
    member: "Член комиссии",
    chairman: "Председатель комиссии",
    vice_chairman: "Заместитель председателя комиссии",
  },
  apparatus: {
    member: "Член аппарата",
    leader: "Руководитель аппарата",
  },
  municipal_council: {
    member: "Член совета",
    chairman: "Председатель совета",
    vice_chairman: "Заместитель председателя совета",
  },
  youth_khural: {
    member: "Член Молодежного Хурала",
    chairman: "Председатель Молодежного Хурала",
    vice_chairman: "Заместитель председателя Молодежного Хурала",
  },
  federation_council: {
    member: "Член представительства",
    leader: "Руководитель представительства",
  },
};

export function getDeputyStructureTypeLabel(value) {
  const key = String(value || "").trim();
  if (!key) return "";
  return DEPUTY_STRUCTURE_TYPE_LABELS[key] || key;
}

export function getDeputyRoleLabel(structureType, role) {
  const raw = String(role || "").trim();
  if (!raw) return "";
  const byStructure = DEPUTY_ROLE_LABELS_BY_STRUCTURE[String(structureType || "").trim()];
  const label = byStructure?.[raw] || byStructure?.[raw.toLowerCase()];
  return label || raw;
}

export function getDeputySubdivision(deputy) {
  return String(
    deputy?.structureSubdivision || deputy?.structure_subdivision || deputy?.subdivision || deputy?.unit || ""
  ).trim();
}

/**
 * Есть ли у объекта депутата какие-либо поля структуры
 * (тип структуры, роль, подгруппа, созывы, статус полномочий).
 */
export function hasDeputyStructureInfo(deputy) {
  if (!deputy) return false;
  return Boolean(
    deputy.structureType ||
    deputy.role ||
    deputy.structureSubdivision ||
    Array.isArray(deputy.convocations) ||
    deputy.convocations != null ||
    deputy.convocationNumber != null ||
    deputy.convocation != null ||
    deputy.mandateEnded != null ||
    deputy.mandate_ended != null ||
    deputy.isActive != null ||
    deputy.is_active != null
  );
}

export function isDeputyMandateEnded(deputy) {
  if (!deputy) return false;
  return Boolean(
    deputy.mandateEnded ??
      deputy.mandate_ended ??
      (deputy.isActive === false || deputy.is_active === false)
  );
}

function getConvocationLabels(deputy) {
  const raw = Array.isArray(deputy?.convocations) && deputy.convocations.length
    ? deputy.convocations
    : deputy?.convocationNumber || deputy?.convocation
      ? [deputy.convocationNumber || deputy.convocation]
      : [];
  return raw
    .map((c) => String(typeof c === "string" ? c : c?.name || c?.title || c || "").trim())
    .filter(Boolean)
    .map((c) => formatConvocationLabelWithYears(c));
}

/**
 * Строки для карточки депутата: статус, созывы, тип структуры, роль, подгруппа.
 * Возвращает только заполненные значения, чтобы не показывать пустые метки.
 */
export function getDeputyStructureMetaRows(deputy) {
  if (!deputy) return [];
  const structureType = String(deputy.structureType || "").trim();
  const typeLabel = getDeputyStructureTypeLabel(structureType);
  const roleLabel = getDeputyRoleLabel(structureType, deputy.role);
  const subdivision = getDeputySubdivision(deputy);
  const convocations = getConvocationLabels(deputy);
  const ended = isDeputyMandateEnded(deputy);

  const rows = [];
  rows.push({
    label: "Статус",
    value: ended ? "Полномочия прекращены" : "Действующий",
  });
  if (convocations.length) {
    rows.push({ label: "Созывы", value: convocations.join(", ") });
  }
  if (typeLabel) {
    rows.push({ label: "Тип структуры", value: typeLabel });
  }
  if (ended) {
    rows.push({
      label: "Созыв завершен (прекратил полномочия)",
      value: "Да",
    });
  }
  if (roleLabel) {
    rows.push({ label: "Роль", value: roleLabel });
  }
  if (subdivision) {
    rows.push({
      label: structureType === "apparatus" ? "Подгруппа (подразделение аппарата)" : "Подгруппа",
      value: subdivision,
    });
  }
  return rows;
}

/**
 * API Person не содержит полей структуры (structureType/role/structureSubdivision),
 * поэтому при открытии детали депутата добиваем их из данных DataContext.
 * target — объект, который уже имеет свои поля; local — полный депутат.
 */
export function mergeDeputyStructureFields(target, local) {
  if (!target || !local) return target;
  const has = (v) => String(v ?? "").trim() !== "";
  if (!has(target.structureType) && has(local.structureType)) {
    target.structureType = local.structureType;
  }
  if (!has(target.role) && has(local.role)) {
    target.role = local.role;
  }
  const subdivision = getDeputySubdivision(local);
  if (!has(target.structureSubdivision) && subdivision) {
    target.structureSubdivision = subdivision;
  }
  if (
    target.mandateEnded == null &&
    target.mandate_ended == null &&
    target.isActive == null
  ) {
    target.mandateEnded = isDeputyMandateEnded(local);
  }
  if (!Array.isArray(target.convocations) && Array.isArray(local.convocations)) {
    target.convocations = local.convocations;
  }
  return target;
}
