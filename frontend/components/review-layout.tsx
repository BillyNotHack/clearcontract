"use client";

import { useState, useCallback, useRef, type KeyboardEvent } from "react";
import type { AnalysisResult, RedlineDecision } from "@/lib/types/analysis";
import type { ParsedDocument } from "@/lib/types/document";
import type { AttestationInfo } from "@/lib/types/attestation";
import { DocumentViewer } from "./document-viewer";
import { RiskReportTab } from "./risk-report-tab";
import { RedlinesTab } from "./redlines-tab";
import { SummaryTab } from "./summary-tab";
import { AttestationIndicator } from "./attestation-indicator";
import { DownloadMenu } from "./download-menu";

type TabId = "risk" | "redlines" | "summary";
const TABS: { id: TabId; label: string }[] = [
  { id: "risk", label: "Risk Report" },
  { id: "redlines", label: "Redlines" },
  { id: "summary", label: "Summary" },
];

interface ReviewLayoutProps {
  document: ParsedDocument;
  result: AnalysisResult;
  attestation: AttestationInfo;
  onRetryAttestation: () => void;
  decisions: Record<string, RedlineDecision>;
  onAccept: (clauseId: string) => void;
  onReject: (clauseId: string) => void;
  onModify: (clauseId: string, text: string) => void;
  onReset: (clauseId: string) => void;
  onAcceptAll: (clauseIds: string[]) => void;
  onRejectAll: (clauseIds: string[]) => void;
  onClauseSelect?: (clauseId: string) => void;
  onBack: () => void;
}

export function ReviewLayout(props: ReviewLayoutProps) {
  const {
    document,
    result,
    attestation,
    onRetryAttestation,
    decisions,
    onAccept,
    onReject,
    onModify,
    onReset,
    onAcceptAll,
    onRejectAll,
    onClauseSelect,
    onBack,
  } = props;
  const [activeTab, setActiveTab] = useState<TabId>("risk");
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    risk: null,
    redlines: null,
    summary: null,
  });

  const handleTabKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>, tabId: TabId) => {
      const tabIds = TABS.map((t) => t.id);
      const currentIndex = tabIds.indexOf(tabId);
      let nextIndex = -1;

      if (e.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % tabIds.length;
      } else if (e.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + tabIds.length) % tabIds.length;
      }

      if (nextIndex >= 0) {
        e.preventDefault();
        const nextTab = tabIds[nextIndex];
        setActiveTab(nextTab);
        tabRefs.current[nextTab]?.focus();
      }
    },
    []
  );

  return (
    <div className="flex h-screen flex-col">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="text-sm text-gray-500 hover:text-gray-700"
            aria-label="Go back"
          >
            &larr; Back
          </button>
          <h1 className="text-sm font-medium text-gray-900">{document.fileName}</h1>
        </div>
        <div className="flex items-center gap-3">
          <DownloadMenu
            result={result}
            decisions={decisions}
            documentName={document.fileName}
            originalText={document.text}
          />
          <AttestationIndicator attestation={attestation} onRetry={onRetryAttestation} />
        </div>
      </header>

      {/* Split pane */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left pane: Document */}
        <div className="w-1/2 border-r border-gray-200 overflow-y-auto">
          <DocumentViewer text={document.text} fileName={document.fileName} />
        </div>

        {/* Right pane: Analysis tabs */}
        <div className="flex w-1/2 flex-col">
          {/* Tab bar */}
          <div
            className="border-b border-gray-200 bg-gray-50 px-4"
            role="tablist"
            aria-label="Analysis views"
          >
            <div className="flex gap-1">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  role="tab"
                  id={`tab-${tab.id}`}
                  aria-selected={activeTab === tab.id}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={activeTab === tab.id ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, tab.id)}
                  className={`px-4 py-2.5 text-sm font-medium transition-colors ${
                    activeTab === tab.id
                      ? "border-b-2 border-blue-600 text-blue-600"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab panels */}
          <div className="flex-1 overflow-y-auto p-4">
            <div
              role="tabpanel"
              id="panel-risk"
              aria-labelledby="tab-risk"
              hidden={activeTab !== "risk"}
            >
              {activeTab === "risk" && (
                <RiskReportTab result={result} onClauseSelect={onClauseSelect} />
              )}
            </div>
            <div
              role="tabpanel"
              id="panel-redlines"
              aria-labelledby="tab-redlines"
              hidden={activeTab !== "redlines"}
            >
              {activeTab === "redlines" && (
                <RedlinesTab
                  clauses={result.clauses}
                  decisions={decisions}
                  onAccept={onAccept}
                  onReject={onReject}
                  onModify={onModify}
                  onReset={onReset}
                  onAcceptAll={onAcceptAll}
                  onRejectAll={onRejectAll}
                />
              )}
            </div>
            <div
              role="tabpanel"
              id="panel-summary"
              aria-labelledby="tab-summary"
              hidden={activeTab !== "summary"}
            >
              {activeTab === "summary" && <SummaryTab result={result} />}
            </div>
          </div>
        </div>
      </div>

      {/* Footer: Attorney disclaimer (FR36) */}
      <footer className="border-t border-gray-200 bg-gray-50 px-4 py-2 text-center text-xs text-gray-500">
        ClearContract surfaces risks. The attorney makes every decision.
      </footer>
    </div>
  );
}
