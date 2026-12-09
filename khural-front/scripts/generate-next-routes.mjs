#!/usr/bin/env node
/**
 * Генерирует app/** /page.jsx для всех маршрутов старого SPA.
 * Скрипт идемпотентный: перезаписывает только сгенерированные страницы.
 * CMS-маршруты (PageBySlug) созданы отдельно и здесь не затрагиваются.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appDir = join(root, "app");

const page = (src, { named = "", guard = "", params = false, props = "", extraImports = "" } = {}) => {
  // src/pages был переименован в src/views (папка pages зарезервирована Next.js).
  const viewSrc = String(src).replace(/^pages\//, "views/");
  const imp = named
    ? `import { ${named} as Page } from "@/src/${viewSrc}";`
    : `import Page from "@/src/${viewSrc}";`;
  const imports = [
    ...(guard ? [`import ${guard} from "@/src/components/${guard}.jsx";`] : []),
    ...(params ? [`import RouteParams from "@/src/next/RouteParams.jsx";`] : []),
    ...(props ? [`import { useParams } from "next/navigation";`] : []),
    extraImports,
    imp,
  ]
    .filter(Boolean)
    .join("\n");

  let inner;
  if (props) {
    inner = `<Page ${props} />`;
  } else if (params) {
    inner = `<RouteParams>\n        <Page />\n      </RouteParams>`;
  } else {
    inner = `<Page />`;
  }

  const body = guard
    ? `<${guard}>\n      ${inner}\n    </${guard}>`
    : inner;

  const paramsHook = props
    ? `  const params = useParams() || {};\n`
    : "";

  return `"use client";\n\n${imports}\n\nexport default function RoutePage() {\n${paramsHook}  return (\n    ${body}\n  );\n}\n`;
};

function write(routePath, content) {
  const dir = join(appDir, routePath, routePath ? "" : "");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "page.jsx"), content);
}

// ---------- Публичные статические страницы ----------
const staticRoutes = [
  ["", "pages/Home.jsx"],
  ["region", "pages/Region.jsx"],
  ["about", "pages/About.jsx"],
  ["news", "pages/NewsArchive.jsx"],
  ["photo", "pages/PhotoAlbums.jsx", { named: "PhotoAlbumsPage" }],
  ["calendar", "pages/Calendar.jsx"],
  ["documents", "pages/Documents.jsx"],
  ["broadcast", "pages/Broadcast.jsx"],
  ["docs/laws", "pages/docs/DocsPage.jsx"],
  ["docs/resolutions", "pages/docs/DocsPage.jsx"],
  ["docs/initiatives", "pages/docs/DocsPage.jsx"],
  ["docs/civic", "pages/docs/DocsPage.jsx"],
  ["docs/constitution", "pages/docs/DocsPage.jsx"],
  ["docs/bills", "pages/docs/DocsPage.jsx"],
  ["activity/plan", "pages/activity/ActivitySection.jsx"],
  ["activity/national-projects", "pages/activity/ActivitySection.jsx"],
  ["activity/reports", "pages/activity/ActivitySection.jsx"],
  ["activity/sessions", "pages/activity/ActivitySection.jsx"],
  ["activity/statistics", "pages/activity/ActivitySection.jsx"],
  ["activity/schet_palata", "pages/activity/ActivitySection.jsx"],
  ["committee", "pages/Committee.jsx"],
  ["commission", "pages/Commission.jsx"],
  ["apparatus", "pages/Apparatus.jsx"],
  ["section", "pages/Section.jsx"],
  ["deputies", "pages/DeputiesV2.jsx"],
  ["deputies/ended", "pages/DeputiesEnded.jsx"],
  ["debug/persons", "pages/DebugPersons.jsx"],
  ["pages", "pages/PagesIndex.jsx"],
  ["appeals", "pages/Appeals.jsx"],
  ["appeals/online", "pages/AppealsOnline.jsx"],
  ["appeals/letter", "pages/AppealsLetter.jsx"],
  ["appeals/review", "pages/AppealsReview.jsx"],
  ["appeals/complaints", "pages/AppealsComplaints.jsx"],
  ["appeals/overview", "pages/AppealsOverview.jsx"],
  ["appeals/public-interests", "pages/AppealsPublicInterests.jsx"],
  ["appeals/legal", "pages/AppealsLegal.jsx"],
  ["appeals/schedule", "pages/AppealsSchedule.jsx"],
  ["appeals/status", "pages/NotFound.jsx"],
  ["appeals/minyust", "pages/AppealsMinyust.jsx"],
  ["government", "pages/Government.jsx"],
  ["authorities", "pages/Authorities.jsx"],
  ["wifi", "pages/Wifi.jsx"],
  ["map", "pages/Map.jsx"],
  ["feedback", "pages/TopbarStubs.jsx", { named: "Feedback" }],
  ["press", "pages/TopbarStubs.jsx", { named: "Press" }],
  ["activity", "pages/Activity.jsx"],
  ["docs", "pages/TopbarStubs.jsx", { named: "Docs" }],
  ["contacts", "pages/Contacts.jsx"],
  ["login", "pages/Login.jsx"],
  ["register", "pages/Register.jsx"],
  ["youth-parliament", "pages/YouthParliament.jsx"],
  ["youth-parliament/regulation", "pages/youth-parliament/Regulation.jsx"],
  ["youth-parliament/composition", "pages/youth-parliament/Composition.jsx"],
  ["youth-parliament/reports", "pages/youth-parliament/Reports.jsx"],
  ["youth-parliament/reports/2015", "pages/youth-parliament/reports/2015.jsx"],
  ["youth-parliament/reports/2016", "pages/youth-parliament/reports/2016.jsx"],
  ["youth-parliament/reports/2017", "pages/youth-parliament/reports/2017.jsx"],
  ["youth-parliament/reports/2018", "pages/youth-parliament/reports/2018.jsx"],
  ["youth-parliament/reports/2020", "pages/youth-parliament/reports/2020.jsx"],
  ["youth-parliament/contacts", "pages/youth-parliament/Contacts.jsx"],
  ["youth-parliament/agendas", "pages/youth-parliament/Agendas.jsx"],
  ["youth-parliament/duza-project", "pages/youth-parliament/DuzaProject.jsx"],
  ["youth-parliament/rules", "pages/youth-parliament/Rules.jsx"],
  ["pd-policy", "pages/PdPolicy.jsx"],
  ["license", "pages/License.jsx"],
  ["sitemap", "pages/Sitemap.jsx"],
  ["info/zakon-karta", "pages/LegislativeMap.jsx"],
  ["news/week", "pages/NewsWeekHighlights.jsx"],
  ["info/speaker-powers", "pages/info/SpeakerPowers.jsx"],
  ["info/polnomochiya-spikera", "pages/info/SpeakerPowers.jsx"],
  ["info/polnomochiya-speaker", "pages/info/SpeakerPowers.jsx"],
  ["info/child-rights", "pages/info/ChildRights.jsx"],
  ["info/upoln-po-reb", "pages/info/ChildRights.jsx"],
  ["info/symbols", "pages/info/Symbols.jsx"],
  ["info/gosudarstvennye-simvoly", "pages/info/Symbols.jsx"],
];

for (const [path, src, opts] of staticRoutes) {
  write(path, page(src, opts));
}

// ---------- Cabinet (требует авторизации) ----------
for (const [path, src] of [
  ["cabinet", "pages/cabinet/CabinetHome.jsx"],
  ["cabinet/appeals", "pages/cabinet/CabinetAppeals.jsx"],
  ["cabinet/account", "pages/cabinet/CabinetAccount.jsx"],
]) {
  write(path, page(src, { guard: "RequireAuth" }));
}

// ---------- Динамические клиентские страницы ----------
const dynamicRoutes = [
  ["photo/[slug]", "pages/PhotoAlbums.jsx", { named: "PhotoAlbumDetailPage", params: true }],
  ["documents/[id]", "pages/DocumentDetail.jsx", { params: true }],
  ["committee/staff/[id]", "pages/CommitteeStaffDetail.jsx", { params: true }],
  ["news/slider/[id]", "pages/NewsSliderDetail.jsx", { params: true }],
  ["deputies/history/[convocationToken]", "pages/DeputiesHistoryRedirect.jsx", { params: true }],
  ["section/[...slug]", "pages/SectionBySlug.jsx"],
  ["info/finansy/byudzhet/[slug]", "pages/BudgetDynamicPage.jsx", { props: "initialSlug={decodeURIComponent(params.slug || \"\")}" }],
  ["info/iokrug/[slug]", "pages/DistrictDetailPage.jsx", { props: "initialSlug={decodeURIComponent(params.slug || \"\")}" }],
];

for (const [path, src, opts] of dynamicRoutes) {
  write(path, page(src, opts));
}

// ---------- Админка (требует прав администратора) ----------
const adminStatic = [
  ["admin", "pages/admin/AdminDashboardPage.jsx"],
  ["admin/profile", "pages/admin/AdminProfilePage.jsx"],
  ["admin/news", "pages/admin/AdminNewsPage.jsx"],
  ["admin/news/create", "pages/admin/AdminNewsCreatePage.jsx"],
  ["admin/deputies", "pages/admin/AdminDeputiesPage.jsx"],
  ["admin/deputies/create", "pages/admin/AdminDeputiesCreatePage.jsx"],
  ["admin/pages", "pages/admin/AdminPagesV2Routes.jsx"],
  ["admin/pages/create", "pages/admin/AdminPagesV2Routes.jsx"],
  ["admin/documents", "pages/admin/AdminDocumentsPage.jsx"],
  ["admin/documents/create", "pages/admin/AdminDocumentsCreatePage.jsx"],
  ["admin/convocations", "pages/admin/AdminConvocationsPage.jsx"],
  ["admin/convocations/create", "pages/admin/AdminConvocationsCreatePage.jsx"],
  ["admin/convocations/documents", "pages/admin/AdminConvocationsDocumentsPage.jsx"],
  ["admin/committees", "pages/admin/AdminCommitteesPage.jsx"],
  ["admin/structure", "pages/admin/AdminStructurePage.jsx"],
  ["admin/committees/create", "pages/admin/AdminCommitteesCreatePage.jsx"],
  ["admin/committee-reports", "pages/admin/AdminCommitteeReportsPage.jsx"],
  ["admin/commissions", "pages/admin/AdminCommissionsPage.jsx"],
  ["admin/commissions/create", "pages/admin/AdminCommissionsCreatePage.jsx"],
  ["admin/portals", "pages/admin/AdminPortalsPage.jsx"],
  ["admin/events", "pages/admin/AdminEventsPage.jsx"],
  ["admin/events/create", "pages/admin/AdminEventsCreatePage.jsx"],
  ["admin/slider", "pages/admin/AdminSliderPage.jsx"],
  ["admin/slider/create", "pages/admin/AdminSliderCreatePage.jsx"],
  ["admin/settings", "pages/admin/AdminSettingsPage.jsx"],
  ["admin/topbar", "pages/admin/AdminTopbarPage.jsx"],
  ["admin/menu", "pages/admin/AdminMenuPage.jsx"],
  ["admin/header", "pages/admin/AdminHeaderPage.jsx"],
  ["admin/footer", "pages/admin/AdminFooterPage.jsx"],
  ["admin/photos", "pages/admin/AdminAlbumsPage.jsx"],
  ["admin/env", "pages/admin/AdminEnvDocsPage.jsx"],
  ["admin/broadcast", "pages/admin/AdminBroadcastPage.jsx"],
];

for (const [path, src] of adminStatic) {
  write(path, page(src, { guard: "RequireAdmin" }));
}

// Обращения временно скрыты — редирект в панель, как раньше.
write(
  "admin/appeals",
  `"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import RequireAdmin from "@/src/components/RequireAdmin.jsx";

export default function RoutePage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/admin");
  }, [router]);
  return <RequireAdmin><div /></RequireAdmin>;
}
`,
);

const adminDynamic = [
  ["admin/news/edit/[id]", "pages/admin/AdminNewsEditPage.jsx"],
  ["admin/deputies/edit/[id]", "pages/admin/AdminDeputiesEditPage.jsx"],
  ["admin/pages/edit/[id]", "pages/admin/AdminPagesV2Routes.jsx"],
  ["admin/documents/[id]", "pages/admin/AdminDocumentsEditPage.jsx"],
  ["admin/convocations/edit/[id]", "pages/admin/AdminConvocationsEditPage.jsx"],
  ["admin/convocations/documents/[convocationId]/create", "pages/admin/AdminConvocationsDocumentEditPage.jsx"],
  ["admin/convocations/documents/[convocationId]/edit/[documentId]", "pages/admin/AdminConvocationsDocumentEditPage.jsx"],
  ["admin/committees/edit/[id]", "pages/admin/AdminCommitteesEditPage.jsx"],
  ["admin/commissions/edit/[id]", "pages/admin/AdminCommissionsEditPage.jsx"],
  ["admin/events/edit/[id]", "pages/admin/AdminEventsEditPage.jsx"],
  ["admin/slider/edit/[id]", "pages/admin/AdminSliderEditPage.jsx"],
];

for (const [path, src] of adminDynamic) {
  write(
    path,
    page(src, { guard: "RequireAdmin", params: true }),
  );
}

console.log("Next.js route pages generated.");
