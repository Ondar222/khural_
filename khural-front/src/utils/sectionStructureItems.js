import { DEFAULT_STRUCTURE_COMMITTEES } from "./committeesOverrides.js";
import { normalizeBool } from "./bool.js";
import { sectionHref } from "./sectionLinks.js";

const FACTIONS = [
  ["faction:edinaya-rossiya", "Единая Россия"],
  ["faction:kprf", "КПРФ"],
  ["faction:ldpr", "ЛДПР"],
  ["faction:novye-lyudi", "Новые люди"],
];

function factionName(value) {
  if (typeof value === "string") return value.trim();
  return String(value?.name ?? value?.title ?? value?.label ?? "").trim();
}

function normalizedFactionName(value) {
  return factionName(value).replace(/\s+/g, " ").toLowerCase();
}

export function getFactionStructureItemId(name) {
  const normalizedName = normalizedFactionName(name);
  if (!normalizedName) return "";
  const knownFaction = FACTIONS.find(
    ([, knownName]) => normalizedFactionName(knownName) === normalizedName
  );
  return knownFaction?.[0] || `faction:custom:${encodeURIComponent(normalizedName)}`;
}

export function isDefaultFactionStructureItem(id) {
  return FACTIONS.some(([knownId]) => knownId === String(id));
}

const RELATED_COMMITTEES = [
  {
    id: "related-committee:mezhregionalnye-svyazi",
    label: "Комитет Верховного Хурала (парламента) Республики Тыва по межрегиональным связям",
    href: "/commission?id=mezhregionalnye-svyazi",
  },
  {
    id: "related-committee:smi-obshestvo",
    label:
      "Комитет Верховного Хурала (парламента) Республики Тыва по взаимодействию со средствами массовой информации и общественными организациями",
    href: "/commission?id=smi-obshestvo",
  },
];

function committeeTitle(committee) {
  return String(
    committee?.title || committee?.name || committee?.label || committee?.description || ""
  ).trim();
}

function legacyCommitteeIds(committee) {
  const id = String(committee?.id ?? "");
  const unprefixedId = id.replace(/^local-static-/, "");
  return [...new Set([id, unprefixedId, `local-static-${unprefixedId}`])]
    .filter(Boolean)
    .map((legacyId) => `committee:${legacyId}`);
}

function normalizeTitle(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function committeeRichness(committee) {
  let score = String(committee?.description ?? "").trim() ? 2 : 0;
  const convocationId =
    committee?.convocationComittees?.id ??
    committee?.convocation?.id ??
    committee?.convocationId ??
    committee?.convocation_id ??
    committee?.convocation;
  if (convocationId != null && convocationId !== "") score += 2;
  if (Array.isArray(committee?.members)) score += committee.members.length;
  return score;
}

function deduplicateCommittees(items) {
  const byTitle = new Map();
  for (const item of items) {
    const key = normalizeTitle(committeeTitle(item));
    if (!key) continue;
    const current = byTitle.get(key);
    if (!current || committeeRichness(item) > committeeRichness(current)) {
      byTitle.set(key, item);
    }
  }
  return [...byTitle.values()];
}

export function getStructureCommittees(committees) {
  const all = Array.isArray(committees) ? committees : [];
  const active = all.filter(
    (committee) =>
      normalizeBool(committee?.isActive ?? committee?.is_active, true) !== false
  );
  const byId = new Map(all.map((committee) => [String(committee?.id ?? ""), committee]));
  const inactiveTitles = new Set(
    all
      .filter(
        (committee) =>
          normalizeBool(committee?.isActive ?? committee?.is_active, true) === false
      )
      .map((committee) => normalizeTitle(committeeTitle(committee)))
      .filter(Boolean)
  );
  const selected = [];
  const seenIds = new Set();

  for (const fallback of DEFAULT_STRUCTURE_COMMITTEES) {
    const id = String(fallback.id);
    const existing = byId.get(id);
    if (
      (existing &&
        normalizeBool(existing?.isActive ?? existing?.is_active, true) === false) ||
      (!existing && inactiveTitles.has(normalizeTitle(committeeTitle(fallback))))
    ) {
      continue;
    }
    const committee = existing || fallback;
    if (id && !seenIds.has(id)) {
      selected.push(committee);
      seenIds.add(id);
    }
  }
  for (const committee of active) {
    const id = String(committee?.id ?? "");
    if (id && !seenIds.has(id)) {
      selected.push(committee);
      seenIds.add(id);
    }
  }
  return deduplicateCommittees(selected);
}

export function buildSectionStructureItems({
  committees = [],
  commissions = [],
  government = [],
  factions = [],
} = {}) {
  const chairperson = (Array.isArray(government) ? government : []).find(
    (person) =>
      typeof person?.role === "string" &&
      person.role.toLowerCase().includes("председатель")
  );
  const factionsById = new Map(FACTIONS);
  for (const faction of Array.isArray(factions) ? factions : []) {
    const name = factionName(faction);
    const id = getFactionStructureItemId(name);
    if (id && !factionsById.has(id)) factionsById.set(id, name);
  }
  const factionItems = [...factionsById].map(([id, name]) => ({
    id,
    label: `Фракция\n${name}`,
    href: `/deputies?faction=${encodeURIComponent(name)}`,
    group: "factions",
    kind: "faction",
    defaultVisible: isDefaultFactionStructureItem(id),
  }));
  const items = [
    {
      id: "chairperson",
      label: "Председатель Верховного Хурала (парламента) Республики Тыва",
      href: chairperson?.id
        ? `/government?type=gov&id=${encodeURIComponent(chairperson.id)}`
        : "",
      group: "leadership",
      kind: "leadership",
    },
    ...factionItems,
    {
      id: "committee-section",
      label: "Комитеты Верховного Хурала (парламента) Республики Тыва",
      href: sectionHref("Комитеты"),
      group: "committees",
      kind: "committee-heading",
    },
    ...getStructureCommittees(committees).map((committee) => ({
      id: `committee:${encodeURIComponent(normalizeTitle(committeeTitle(committee)))}`,
      legacyIds: legacyCommitteeIds(committee),
      label: committeeTitle(committee),
      href: `/committee?id=${encodeURIComponent(committee.id)}`,
      group: "committees",
      kind: "committee",
    })),
    ...RELATED_COMMITTEES.map((committee) => ({
      ...committee,
      group: "relatedCommittees",
      kind: "related-committee",
    })),
    ...(Array.isArray(commissions) ? commissions : []).map((commission) => ({
      id: `commission:${String(commission?.id ?? "")}`,
      label: String(commission?.name || "Комиссия").replace(/<[^>]*>/g, "").trim(),
      href: `/commission?id=${encodeURIComponent(String(commission?.id ?? ""))}`,
      group: "commissions",
      kind: "commission",
    })),
    {
      id: "apparatus",
      label: "Аппарат Верховного Хурала (парламента) Республики Тыва",
      href: "/apparatus",
      group: "apparatus",
      kind: "apparatus",
    },
  ];

  return items.filter((item) => item.id && item.label);
}
