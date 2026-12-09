import React from "react";
import { AntdRegistry } from "@ant-design/nextjs-registry";

import "@/src/styles/index.css";
import "./globals.css";
import Providers from "./providers.jsx";
import { fetchInitialData } from "@/src/server/api.js";

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://khural.yurta.site"),
  title: {
    default: "Верховный Хурал РТ",
    template: "%s — Верховный Хурал РТ",
  },
  description: "Официальный сайт Верховного Хурала (парламента) Республики Тыва",
  applicationName: "Верховный Хурал РТ",
  icons: {
    icon: "https://upload.wikimedia.org/wikipedia/commons/c/c3/Coat_of_arms_of_Tuva.svg",
  },
  openGraph: {
    type: "website",
    locale: "ru_RU",
    siteName: "Верховный Хурал РТ",
    title: "Верховный Хурал РТ",
    description: "Официальный сайт Верховного Хурала (парламента) Республики Тыва",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#003366",
  colorScheme: "light",
};

// Данные обновляются в CMS — держим ISR-кэш коротким.
export const revalidate = 60;

const SPECIAL_VERSION_SCRIPT = `(function(){
  var params = new URLSearchParams(window.location.search);
  var hashHasFlag = (window.location.hash || '').indexOf('special_version=Y') !== -1;
  if (params.get('special_version') !== 'Y' && !hashHasFlag) return;
  var jq = document.createElement('script');
  jq.src = 'https://lidrekon.ru/slep/js/jquery.js';
  jq.onload = function(){
    var up = document.createElement('script');
    up.src = 'https://lidrekon.ru/slep/js/uhpv-full.min.js';
    document.head.appendChild(up);
  };
  document.head.appendChild(jq);
})();`;

export default async function RootLayout({ children }) {
  const initialData = await fetchInitialData().catch(() => null);

  return (
    <html lang="ru" data-scroll-behavior="smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://fonts.googleapis.com" />
        <link rel="dns-prefetch" href="https://fonts.gstatic.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&family=Merriweather:wght@700;900&display=swap"
          rel="stylesheet"
        />
        <meta name="api-base" content={process.env.NEXT_PUBLIC_API_BASE_URL || ""} />
        <script dangerouslySetInnerHTML={{ __html: SPECIAL_VERSION_SCRIPT }} />
      </head>
      <body>
        <AntdRegistry>
          <Providers initialData={initialData}>{children}</Providers>
        </AntdRegistry>
      </body>
    </html>
  );
}
