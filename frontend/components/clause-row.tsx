import type { AnalyzedClause } from "@/lib/types/analysis";
import { RiskBadge } from "./risk-badge";

interface ClauseRowProps {
  clause: AnalyzedClause;
  onSelect?: (clauseId: string) => void;
}

export function ClauseRow({ clause, onSelect }: ClauseRowProps) {
  return (
    <tr
      className="cursor-pointer border-b border-gray-100 hover:bg-gray-50 focus:bg-blue-50 focus:outline-none"
      tabIndex={0}
      onClick={() => onSelect?.(clause.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect?.(clause.id);
        }
      }}
    >
      <td className="px-4 py-3 text-sm text-gray-500">{clause.section}</td>
      <td className="px-4 py-3 text-sm font-medium text-gray-900">{clause.name}</td>
      <td className="px-4 py-3">
        <RiskBadge level={clause.riskLevel} />
      </td>
      <td className="px-4 py-3 text-sm text-gray-600 max-w-md truncate">{clause.explanation}</td>
      <td className="px-4 py-3 text-sm text-blue-600 hover:text-blue-800">View</td>
    </tr>
  );
}
