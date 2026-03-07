"use client";

import { useState, useMemo } from "react";
import type { AnalysisResult, RiskLevel } from "@/lib/types/analysis";
import { computeRiskCounts } from "@/lib/types/analysis";
import { RiskBadge } from "./risk-badge";
import { ClauseRow } from "./clause-row";

type SortField = "risk" | "section" | "name";
type SortDirection = "asc" | "desc";

const RISK_ORDER: Record<RiskLevel, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const RISK_BANNER_COLORS: Record<RiskLevel, string> = {
  CRITICAL: "bg-red-600",
  HIGH: "bg-orange-500",
  MEDIUM: "bg-yellow-500",
  LOW: "bg-green-500",
};

interface RiskReportTabProps {
  result: AnalysisResult;
  onClauseSelect?: (clauseId: string) => void;
}

export function RiskReportTab({ result, onClauseSelect }: RiskReportTabProps) {
  const [filters, setFilters] = useState<Record<RiskLevel, boolean>>({
    CRITICAL: true,
    HIGH: true,
    MEDIUM: true,
    LOW: true,
  });
  const [sortField, setSortField] = useState<SortField>("risk");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc"); // asc = CRITICAL first for risk

  const counts = useMemo(() => computeRiskCounts(result.clauses), [result.clauses]);

  const filteredAndSorted = useMemo(() => {
    const filtered = result.clauses.filter((c) => filters[c.riskLevel]);

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "risk") {
        cmp = RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel];
      } else if (sortField === "section") {
        cmp = a.section.localeCompare(b.section);
      } else if (sortField === "name") {
        cmp = a.name.localeCompare(b.name);
      }
      return sortDirection === "desc" ? -cmp : cmp;
    });
  }, [result.clauses, filters, sortField, sortDirection]);

  const toggleFilter = (level: RiskLevel) => {
    setFilters((prev) => ({ ...prev, [level]: !prev[level] }));
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  return (
    <div className="space-y-4">
      {/* Overall risk banner */}
      <div className={`rounded-lg p-4 text-white ${RISK_BANNER_COLORS[result.overallRisk]}`}>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-lg font-bold">Overall Risk: {result.overallRisk}</p>
            <p className="text-sm opacity-90">
              {counts.critical} Critical · {counts.high} High · {counts.medium} Medium ·{" "}
              {counts.low} Low
            </p>
          </div>
          <p className="text-2xl font-bold">{counts.total} clauses</p>
        </div>
      </div>

      {/* Filter checkboxes */}
      <div className="flex items-center gap-4">
        <span className="text-sm font-medium text-gray-700">Filter:</span>
        {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as RiskLevel[]).map((level) => (
          <label key={level} className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={filters[level]}
              onChange={() => toggleFilter(level)}
              className="rounded border-gray-300"
            />
            <RiskBadge level={level} />
          </label>
        ))}
      </div>

      {/* Clause table */}
      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th
                scope="col"
                className="cursor-pointer px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 hover:text-gray-700"
                onClick={() => handleSort("section")}
                aria-sort={
                  sortField === "section"
                    ? sortDirection === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
              >
                Section
              </th>
              <th
                scope="col"
                className="cursor-pointer px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 hover:text-gray-700"
                onClick={() => handleSort("name")}
                aria-sort={
                  sortField === "name"
                    ? sortDirection === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
              >
                Clause
              </th>
              <th
                scope="col"
                className="cursor-pointer px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 hover:text-gray-700"
                onClick={() => handleSort("risk")}
                aria-sort={
                  sortField === "risk"
                    ? sortDirection === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
              >
                Risk Level
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
              >
                Issue Summary
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
              >
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 bg-white">
            {filteredAndSorted.map((clause) => (
              <ClauseRow key={clause.id} clause={clause} onSelect={onClauseSelect} />
            ))}
            {filteredAndSorted.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-500">
                  No clauses match the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
