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
    if (item.group === "factions" && item.defaultVisible === false) continue;
    if (groups[item.group] && item.id != null) {
      groups[item.group].push(String(item.id));
    }
  }
  return { groups, hiddenFactions: [] };
}

export function normalizeSectionStructureLayout(value, items) {
  const parsed = extractSectionStructureSetting(value) || value;
  const rawGroups = parsed?.groups;
  if (!rawGroups || typeof rawGroups !== "object") {
    return createDefaultSectionStructureLayout(items);
  }
  const hiddenFactions = Array.isArray(parsed?.hiddenFactions)
    ? [...new Set(parsed.hiddenFactions.map(String))]
    : [];
  const hiddenFactionSet = new Set(hiddenFactions);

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
      const item = itemById.get(itemId);
      if (item?.kind === "faction" && hiddenFactionSet.has(itemId)) continue;
      if (itemById.has(itemId) && !used.has(itemId)) {
        groups[groupId].push(itemId);
        used.add(itemId);
      }
    }
  }

  for (const item of Array.isArray(items) ? items : []) {
    const itemId = String(item.id);
    if (item.kind === "faction") {
      if (hiddenFactionSet.has(itemId) || item.defaultVisible === false) continue;
    }
    if (!used.has(itemId) && groups[item.group]) {
      groups[item.group].push(itemId);
      used.add(itemId);
    }
  }

  return { groups, hiddenFactions };
}

export function updateFactionStructureLayout(
  layout,
  {
    previousId,
    nextId,
    showInStructure,
    defaultVisible,
    previousDefaultVisible = false,
  }
) {
  const source = layout && typeof layout === "object" ? layout : {};
  const sourceGroups = source.groups && typeof source.groups === "object" ? source.groups : {};
  const previousKey = previousId == null ? "" : String(previousId);
  const nextKey = String(nextId);
  const groups = Object.fromEntries(
    Object.entries(sourceGroups).map(([groupId, entries]) => {
      const itemIds = Array.isArray(entries) ? entries.map(String) : [];
      const updatedIds = showInStructure && previousKey && previousKey !== nextKey
        ? itemIds.map((itemId) => (itemId === previousKey ? nextKey : itemId))
        : itemIds;
      return [
        groupId,
        showInStructure
          ? [...new Set(updatedIds)]
          : updatedIds.filter(
              (itemId) => itemId !== previousKey && itemId !== nextKey
            ),
      ];
    })
  );
  groups.factions = Array.isArray(groups.factions) ? groups.factions : [];
  if (
    showInStructure &&
    !Object.values(groups).some((entries) => entries.includes(nextKey))
  ) {
    groups.factions.push(nextKey);
  }

  const hiddenFactions = new Set(
    Array.isArray(source.hiddenFactions) ? source.hiddenFactions.map(String) : []
  );
  if (previousKey && previousKey !== nextKey) {
    if (previousDefaultVisible) hiddenFactions.add(previousKey);
    else hiddenFactions.delete(previousKey);
  }
  if (showInStructure) {
    hiddenFactions.delete(nextKey);
  } else if (defaultVisible) {
    hiddenFactions.add(nextKey);
  } else {
    hiddenFactions.delete(nextKey);
  }

  return { ...source, groups, hiddenFactions: [...hiddenFactions] };
}
