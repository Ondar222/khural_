"use client";

import RequireAuth from "@/src/components/RequireAuth.jsx";
import Page from "@/src/views/cabinet/CabinetHome.jsx";

export default function RoutePage() {
  return (
    <RequireAuth>
      <Page />
    </RequireAuth>
  );
}
