"use client";

import RequireAdmin from "@/src/components/RequireAdmin.jsx";
import RouteParams from "@/src/next/RouteParams.jsx";
import Page from "@/src/views/admin/AdminConvocationsDocumentEditPage.jsx";

export default function RoutePage() {
  return (
    <RequireAdmin>
      <RouteParams>
        <Page />
      </RouteParams>
    </RequireAdmin>
  );
}
