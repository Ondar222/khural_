"use client";

import React from "react";
import { useParams } from "next/navigation";

/**
 * Мост между params Next.js и старым кодом, который читает window.__routeParams.
 * Параметры выставляются синхронно в рендере (до рендера дочерней страницы),
 * а после клиентской навигации рассылаем app:navigate — на него подписаны
 * старые обработчики смены маршрута.
 */
export default function RouteParams({ children }) {
  const params = useParams() || {};
  const key = JSON.stringify(params);

  if (typeof window !== "undefined") {
    window.__routeParams = params;
  }

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    window.__routeParams = params;
    window.dispatchEvent(new Event("app:navigate"));
    // params — новый объект на каждый рендер; зависим от стабильного key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return children;
}
