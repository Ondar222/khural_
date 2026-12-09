import React from "react";
import { usePathname } from "next/navigation";
import { resolveSectionTitle } from "../utils/sectionLinks.js";
import SectionPage from "./Section.jsx";
import PageBySlug from "./PageBySlug.jsx";

/**
 * Маршрут /section/:slug.
 *
 * Преобразует понятный адрес (/section/struktura-apparata) обратно в заголовок
 * раздела и открывает обычную страницу раздела. Если slug не известен,
 * отдаём страницу CMS на совместимость со старыми ссылками вида /section/<slug>.
 */
export default function SectionBySlug() {
  const pathname = usePathname() || "";
  const rawSlug = pathname.startsWith("/section/") ? pathname.slice("/section/".length) : "";
  const title = resolveSectionTitle(rawSlug);

  if (!title) return <PageBySlug />;
  return <SectionPage title={title} />;
}
