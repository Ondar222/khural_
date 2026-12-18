// Helpers that place a deputy on a public structure page using the subgroup
// selected in /admin/deputies/edit. The subgroup is stored as a plain title in
// `deputies-structure-roles` and exposed on deputies as `structureSubdivision`.

export function normalizeStructureTitle(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function structureTitlesMatch(a, b) {
  const left = normalizeStructureTitle(a);
  const right = normalizeStructureTitle(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

export function getSubdivision(deputy) {
  return String(
    deputy?.structureSubdivision || deputy?.subdivision || deputy?.unit || ""
  ).trim();
}

export function deputiesForSubdivision(deputies, structureType, target, options = {}) {
  const list = Array.isArray(deputies) ? deputies : [];
  const type = String(structureType || "").trim();
  const role = options.role ? String(options.role).trim() : "";
  return list.filter((d) => {
    if (!d) return false;
    if (type && String(d.structureType || "").trim() !== type) return false;
    if (role && String(d.role || "").trim() !== role) return false;
    const subdivision = getSubdivision(d);
    if (!subdivision) return false;
    return structureTitlesMatch(subdivision, target);
  });
}
