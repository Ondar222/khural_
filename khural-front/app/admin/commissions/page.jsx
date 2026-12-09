"use client";

import RequireAdmin from "@/src/components/RequireAdmin.jsx";
import Page from "@/src/views/admin/AdminCommissionsPage.jsx";

export default function RoutePage() {
  return (
    <RequireAdmin>
      <Page />
    </RequireAdmin>
  );
}
