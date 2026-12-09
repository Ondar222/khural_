"use client";

import RequireAdmin from "@/src/components/RequireAdmin.jsx";
import Page from "@/src/views/admin/AdminDocumentsPage.jsx";

export default function RoutePage() {
  return (
    <RequireAdmin>
      <Page />
    </RequireAdmin>
  );
}
