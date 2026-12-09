"use client";

import React from "react";
import "@ant-design/v5-patch-for-react-19";
import { App as AntApp, ConfigProvider, theme } from "antd";
import ruRU from "antd/locale/ru_RU";

import I18nProvider from "@/src/context/I18nContext.jsx";
import AuthProvider from "@/src/context/AuthContext.jsx";
import A11yProvider from "@/src/context/A11yContext.jsx";
import DataProvider from "@/src/context/DataContext.jsx";
import AppShell from "@/src/next/AppShell.jsx";

/**
 * Провайдеры приложения — клиентский слой, который оборачивает все страницы.
 * initialData приходит из серверного layout (SSR) и сразу заполняет контекст.
 */
export default function Providers({ children, initialData = null }) {
  return (
    <I18nProvider>
      <ConfigProvider
        locale={ruRU}
        theme={{
          algorithm: theme.defaultAlgorithm,
          token: {
            colorPrimary: "#003366",
            colorInfo: "#003366",
            colorWarning: "#FFD700",
            colorTextBase: "#111827",
            colorBgBase: "#ffffff",
            borderRadius: 8,
          },
        }}
      >
        <AntApp>
          <AuthProvider>
            <A11yProvider>
              <DataProvider initialData={initialData}>
                <AppShell>{children}</AppShell>
              </DataProvider>
            </A11yProvider>
          </AuthProvider>
        </AntApp>
      </ConfigProvider>
    </I18nProvider>
  );
}
