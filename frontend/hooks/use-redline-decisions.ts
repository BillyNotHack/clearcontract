"use client";

import { useState, useCallback } from "react";
import type { RedlineDecision, RedlineDecisionType } from "@/lib/types/analysis";

interface UseRedlineDecisionsReturn {
  decisions: Record<string, RedlineDecision>;
  setDecision: (clauseId: string, decision: RedlineDecisionType, modifiedText?: string) => void;
  acceptAll: (clauseIds: string[]) => void;
  rejectAll: (clauseIds: string[]) => void;
  resetDecision: (clauseId: string) => void;
  getDecision: (clauseId: string) => RedlineDecision | undefined;
}

export function useRedlineDecisions(): UseRedlineDecisionsReturn {
  const [decisions, setDecisions] = useState<Record<string, RedlineDecision>>({});

  const setDecision = useCallback(
    (clauseId: string, decision: RedlineDecisionType, modifiedText?: string) => {
      setDecisions((prev) => ({
        ...prev,
        [clauseId]: { clauseId, decision, modifiedText },
      }));
    },
    []
  );

  const acceptAll = useCallback((clauseIds: string[]) => {
    setDecisions((prev) => {
      const next = { ...prev };
      for (const id of clauseIds) {
        next[id] = { clauseId: id, decision: "accept" };
      }
      return next;
    });
  }, []);

  const rejectAll = useCallback((clauseIds: string[]) => {
    setDecisions((prev) => {
      const next = { ...prev };
      for (const id of clauseIds) {
        next[id] = { clauseId: id, decision: "reject" };
      }
      return next;
    });
  }, []);

  const resetDecision = useCallback((clauseId: string) => {
    setDecisions((prev) => {
      const next = { ...prev };
      delete next[clauseId];
      return next;
    });
  }, []);

  const getDecision = useCallback(
    (clauseId: string) => decisions[clauseId],
    [decisions]
  );

  return { decisions, setDecision, acceptAll, rejectAll, resetDecision, getDecision };
}
