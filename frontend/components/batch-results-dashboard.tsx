"use client";

import { useState, useMemo } from "react";
import type { BatchItem } from "@/lib/types/batch";
import { RiskBadge } from "./risk-badge";
import { computeRiskCounts } from "@/lib/types/analysis";

type SortField = "name" | "risk";
type SortDirection = "asc" | "desc";

const RISK_ORDER: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

interface BatchResultsDashboardProps {
  items: BatchItem[];
  onView: (id: string) => void;
  onDownload: (id: string) => void;
}

export function BatchResultsDashboard({
  items,
  onView,
  onDownload,
}: BatchResultsDashboardProps) {
  const [sortField, setSortField] = useState<SortField>("risk");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  const completedItems = useMemo(
    () => items.filter((i) => i.status === "complete"),
    [items],
  );

  const sorted = useMemo(() => {
    return [...completedItems].sort((a, b) => {
      let cmp = 0;
      if (sortField === "risk") {
        const riskA = a.analysis?.overallRisk ?? "LOW";
        const riskB = b.analysis?.overallRisk ?? "LOW";
        cmp = (RISK_ORDER[riskA] ?? 3) - (RISK_ORDER[riskB] ?? 3);
      } else {
        cmp = a.file.name.localeCompare(b.file.name);
      }
      return sortDirection === "desc" ? -cmp : cmp;
    });
  }, [completedItems, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  if (completedItems.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 p-8 text-center text-sm text-gray-500">
        No completed analyses yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            <th
              scope="col"
              className="cursor-pointer px-4 py-3 text-left text-xs font-medium uppercase text-gray-500 hover:text-gray-700"
              onClick={() => handleSort("name")}
              aria-sort={
                sortField === "name"
                  ? sortDirection === "asc"
                    ? "ascending"
                    : "descending"
                  : "none"
              }
            >
              Document
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500"
            >
              Type
            </th>
            <th
              scope="col"
              className="cursor-pointer px-4 py-3 text-left text-xs font-medium uppercase text-gray-500 hover:text-gray-700"
              onClick={() => handleSort("risk")}
              aria-sort={
                sortField === "risk"
                  ? sortDirection === "asc"
                    ? "ascending"
                    : "descending"
                  : "none"
              }
            >
              Risk
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-center text-xs font-medium uppercase text-red-600"
            >
              Crit
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-center text-xs font-medium uppercase text-orange-600"
            >
              High
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-center text-xs font-medium uppercase text-yellow-600"
            >
              Med
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-center text-xs font-medium uppercase text-green-600"
            >
              Low
            </th>
            <th
              scope="col"
              className="px-4 py-3 text-right text-xs font-medium uppercase text-gray-500"
            >
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200 bg-white">
          {sorted.map((item) => {
            const counts = item.analysis
              ? computeRiskCounts(item.analysis.clauses)
              : item.riskCounts;
            return (
              <tr key={item.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-medium text-gray-900">
                  {item.file.name}
                </td>
                <td className="px-4 py-3 text-sm text-gray-500">
                  {item.analysis?.documentType?.replace(/_/g, " ") ?? "\u2014"}
                </td>
                <td className="px-4 py-3">
                  {item.analysis?.overallRisk && (
                    <RiskBadge level={item.analysis.overallRisk} />
                  )}
                </td>
                <td className="px-4 py-3 text-center text-sm text-red-600">
                  {counts?.critical ?? 0}
                </td>
                <td className="px-4 py-3 text-center text-sm text-orange-600">
                  {counts?.high ?? 0}
                </td>
                <td className="px-4 py-3 text-center text-sm text-yellow-600">
                  {counts?.medium ?? 0}
                </td>
                <td className="px-4 py-3 text-center text-sm text-green-600">
                  {counts?.low ?? 0}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => onView(item.id)}
                    className="mr-2 text-sm text-blue-600 hover:text-blue-800"
                  >
                    View
                  </button>
                  <button
                    onClick={() => onDownload(item.id)}
                    className="text-sm text-gray-600 hover:text-gray-800"
                  >
                    Download
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
