"use client";

import { AdminShell } from "@/components/AdminShell";
import { AbuseGuard } from "../_sections/AbuseGuard";
import "@/components/adminSafety.css";

export default function AbusePage() {
  return (
    <AdminShell title="Abuse and bans" subtitle="Accounts that look farmed, suspensions that end on their own, and blocked email domains.">
      <AbuseGuard />
    </AdminShell>
  );
}
