import React from "react";

import { UserStatus } from "@/src/api";
import { Badge } from "@/src/components/ui";
import { useTheme } from "@/src/theme";

export const STATUS_FILTERS: { key: UserStatus; label: string }[] = [
  { key: "pending", label: "Da convalidare" },
  { key: "approved", label: "Approvate" },
  { key: "rejected", label: "Rifiutate" },
];

export default function ProposalStatus({ status }: { status: UserStatus }) {
  const { colors } = useTheme();
  const map: Record<UserStatus, [string, string, string]> = {
    pending: [colors.warning, colors.onWarning, "DA CONVALIDARE"],
    approved: [colors.success, colors.onSuccess, "APPROVATA"],
    rejected: [colors.brandPrimary, colors.onBrandPrimary, "RIFIUTATA"],
  };
  const [bg, fg, l] = map[status] ?? map.pending;
  return <Badge label={l} color={bg} textColor={fg} />;
}
