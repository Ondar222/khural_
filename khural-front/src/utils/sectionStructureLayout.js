export const SECTION_STRUCTURE_SETTINGS_KEY = "section-layout";
export const SECTION_STRUCTURE_UPDATED_EVENT = "khural:section-structure-updated";

export const SECTION_STRUCTURE_GROUPS = [
  { id: "leadership", label: "Руководство", description: "Председатель Верховного Хурала" },
  { id: "factions", label: "Фракции", description: "Парламентские фракции" },
  { id: "committees", label: "Комитеты", description: "Основной список комитетов" },
  { id: "relatedCommittees", label: "Связанные комитеты", description: "Комитеты с отдельными страницами" },
  { id: "commissions", label: "Комиссии", description: "Постоянные комиссии" },
  { id: "apparatus", label: "Аппарат", description: "Аппарат Верховного Хурала" },
];

function parseJson(value) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function extractSectionStructureSetting(data) {
  const value = parseJson(data);
  if (Array.isArray(value)) {
    const entry = value.find((item) => item?.key === SECTION_STRUCTURE_SETTINGS_KEY);
    return parseJson(entry?.value);
  }
  if (!value || typeof value !== "object") return null;
  if (Object.hasOwn(value, SECTION_STRUCTURE_SETTINGS_KEY)) {
    return parseJson(value[SECTION_STRUCTURE_SETTINGS_KEY]);
  }
  if (value.key === SECTION_STRUCTURE_SETTINGS_KEY || value.key == null) {
    return parseJson(value.value ?? value.layout);
  }
  return parseJson(value.layout);
}

export function createDefaultSectionStructureLayout(items) {
  const groups = Object.fromEntries(
    SECTION_STRUCTURE_GROUPS.map(({ id }) => [id, []])
  );
  for (const item of Array.isArray(items) ? items : []) {
    if (groups[item.group] && item.id != null) {
      groups[item.group].push(String(item.id));
    }
  }
  return { groups };
}

export function normalizeSectionStructureLayout(value, items) {
  const parsed = extractSectionStructureSetting(value) || value;
  const rawGroups = parsed?.groups;
  if (!rawGroups || typeof rawGroups !== "object") {
    return createDefaultSectionStructureLayout(items);
  }

  const itemById = new Map(
    (Array.isArray(items) ? items : []).map((item) => [String(item.id), item])
  );
  const itemIdByAlias = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    for (const alias of Array.isArray(item.legacyIds) ? item.legacyIds : []) {
      itemIdByAlias.set(String(alias), String(item.id));
    }
  }
  const used = new Set();
  const groups = Object.fromEntries(
    SECTION_STRUCTURE_GROUPS.map(({ id }) => [id, []])
  );

  for (const { id: groupId } of SECTION_STRUCTURE_GROUPS) {
    const entries = Array.isArray(rawGroups[groupId]) ? rawGroups[groupId] : [];
    for (const entry of entries) {
      const requestedId = String(entry);
      const itemId = itemById.has(requestedId)
        ? requestedId
        : itemIdByAlias.get(requestedId);
      if (!itemId) continue;
      if (itemById.has(itemId) && !used.has(itemId)) {
        groups[groupId].push(itemId);
        used.add(itemId);
      }
    }
  }

  for (const item of Array.isArray(items) ? items : []) {
    const itemId = String(item.id);
    if (!used.has(itemId) && groups[item.group]) {
      groups[item.group].push(itemId);
      used.add(itemId);
    }
  }

  return { groups };
}
