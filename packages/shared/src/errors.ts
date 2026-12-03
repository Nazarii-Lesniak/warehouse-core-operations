/**
 * Machine-readable API error codes returned by the backend and localized on the frontend.
 */
export const API_ERROR_CODES = {
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
  CONSOLIDATION_CUSTOMER_MISMATCH: "CONSOLIDATION_CUSTOMER_MISMATCH",
  INVALID_WS_TICKET: "INVALID_WS_TICKET",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

/** Union of all canonical API error codes. */
export type ApiErrorCode =
  (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];
