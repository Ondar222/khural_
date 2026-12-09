"use client";

import React, { Suspense } from "react";
import { usePathname, useRouter } from "next/navigation";
import Header from "@/src/components/Header.jsx";
import Footer from "@/src/components/Footer.jsx";
import Breadcrumbs from "@/src/components/Breadcrumbs.jsx";
import AppErrorBoundary from "@/src/components/AppErrorBoundary.jsx";
import AutomaticPageTranslator from "@/src/components/AutomaticPageTranslator.jsx";
import CookieBanner from "@/src/components/CookieBanner.jsx";

/**
 * Общий каркас сайта: шапка, хлебные крошки, контент, подвал.
 * Админка рендерится без публичной шапки/подвала — как в старой App.jsx.
 */
export default function AppShell({ children }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const mainRef = React.useRef(null);

  // Подавляем шум от внешних скриптов мониторинга (VK и т.п.).
  React.useEffect(() => {
    const isVkNoise = (text) => String(text || "").includes("vk-portal");
    const onError = (event) => {
      if (isVkNoise(event?.message) || isVkNoise(event?.target?.src)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const onRejection = (event) => {
      if (isVkNoise(event?.reason?.message || event?.reason)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onRejection, true);
    return () => {
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onRejection, true);
    };
  }, []);

  // Прокрутка вверх при смене страницы (раньше это делал Router.jsx).
  React.useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);

  // В старом приложении был глобальный перехват <a href="/...">.
  // Повторяем его, чтобы обычные ссылки в контенте не перезагружали страницу.
  React.useEffect(() => {
    const onClick = (event) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const anchor = event.target?.closest?.("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.getAttribute("rel")?.includes("external")) return;
      if (anchor.dataset?.noSpa === "1") return;

      const href = anchor.getAttribute("href") || "";
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;

      let url;
      try {
        url = new URL(href, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (anchor.href === window.location.href) return;

      event.preventDefault();
      router.push(`${url.pathname}${url.search}${url.hash}`);
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  return (
    <div className="layout">
      {!isAdmin ? <Header /> : null}
      <main className="main-content" ref={mainRef}>
        <AutomaticPageTranslator rootRef={mainRef} enabled={!isAdmin} />
        {!isAdmin ? (
          <Suspense fallback={null}>
            <Breadcrumbs />
          </Suspense>
        ) : null}
        <AppErrorBoundary>{children}</AppErrorBoundary>
      </main>
      {!isAdmin ? <Footer /> : null}
      {!isAdmin ? <CookieBanner /> : null}
    </div>
  );
}
