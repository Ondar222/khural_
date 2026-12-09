"use client";

import React from "react";
import PageBySlug from "@/src/views/PageBySlug.jsx";

/**
 * CMS-страница, отрендеренная сервером: initialPage приходит из RSC-запроса,
 * поэтому HTML уже содержит текст страницы (SEO), а клиент его гидрирует.
 */
export default function CmsRoute({ slug, initialPage = null }) {
  return <PageBySlug initialSlug={slug} initialPage={initialPage} />;
}
