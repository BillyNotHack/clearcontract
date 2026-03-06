export type AttestationStatus = "connecting" | "verified" | "failed" | "disconnected";

export interface AttestationInfo {
  status: AttestationStatus;
  /** TEE type (e.g., "Intel TDX") */
  teeType: string | null;
  /** TCB status (e.g., "UpToDate") */
  tcbStatus: string | null;
  /** Model hash first 8 chars */
  modelHashPrefix: string | null;
  /** ISO 8601 timestamp of verification */
  verifiedAt: string | null;
  /** Policy name */
  policyName: string | null;
  /** Error message if failed */
  error: string | null;
}

export const INITIAL_ATTESTATION: AttestationInfo = {
  status: "connecting",
  teeType: null,
  tcbStatus: null,
  modelHashPrefix: null,
  verifiedAt: null,
  policyName: null,
  error: null,
};
