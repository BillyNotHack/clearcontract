import type { RiskLevel } from "@/lib/types/analysis";

const RISK_COLORS: Record<RiskLevel, { bg: string; text: string; border: string }> = {
  CRITICAL: { bg: "bg-red-100", text: "text-red-800", border: "border-red-200" },
  HIGH: { bg: "bg-orange-100", text: "text-orange-800", border: "border-orange-200" },
  MEDIUM: { bg: "bg-yellow-100", text: "text-yellow-800", border: "border-yellow-200" },
  LOW: { bg: "bg-green-100", text: "text-green-800", border: "border-green-200" },
};

export function RiskBadge({ level }: { level: RiskLevel }) {
  const colors = RISK_COLORS[level];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${colors.bg} ${colors.text} ${colors.border}`}
    >
      {level}
    </span>
  );
}
