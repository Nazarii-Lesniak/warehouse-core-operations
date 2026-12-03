"use client";

import { API_ERROR_CODES, type ApiErrorCode } from "@wco/shared";
import { Badge } from "@wco/ui";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type HealthState =
  | { readonly status: "checking" }
  | { readonly status: "connected" }
  | { readonly status: "error"; readonly errorCode: ApiErrorCode };

interface HealthApiResponse {
  readonly status?: string;
  readonly database?: string;
  readonly code?: string;
}

const KNOWN_ERROR_CODES = new Set<string>(Object.values(API_ERROR_CODES));

function resolveApiErrorCode(code: string | undefined): ApiErrorCode {
  if (code && KNOWN_ERROR_CODES.has(code)) {
    return code as ApiErrorCode;
  }
  return API_ERROR_CODES.INTERNAL_ERROR;
}

/**
 * Queries the relative /api/v1/health endpoint via the first-party Next.js rewrite
 * and renders a localized connection status badge.
 */
export function ApiHealthStatus() {
  const homeTranslations = useTranslations("home");
  const errorTranslations = useTranslations("errors");
  const [healthState, setHealthState] = useState<HealthState>({
    status: "checking",
  });

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const response = await fetch("/api/v1/health", {
          cache: "no-store",
          signal: controller.signal,
        });

        const payload = (await response.json()) as HealthApiResponse;

        if (controller.signal.aborted) {
          return;
        }

        if (
          response.ok &&
          payload.status === "ok" &&
          payload.database === "ok"
        ) {
          setHealthState({ status: "connected" });
          return;
        }

        setHealthState({
          status: "error",
          errorCode: resolveApiErrorCode(payload.code),
        });
      } catch {
        if (!controller.signal.aborted) {
          setHealthState({
            status: "error",
            errorCode: API_ERROR_CODES.INTERNAL_ERROR,
          });
        }
      }
    }

    void checkHealth();

    return () => {
      controller.abort();
    };
  }, []);

  const badgeVariant =
    healthState.status === "connected"
      ? "success"
      : healthState.status === "error"
        ? "danger"
        : "secondary";

  const badgeText =
    healthState.status === "connected"
      ? homeTranslations("statusConnected")
      : healthState.status === "error"
        ? homeTranslations("statusError")
        : homeTranslations("statusChecking");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant={badgeVariant}
          data-testid="api-health-badge"
          aria-live="polite"
        >
          {badgeText}
        </Badge>
        <code className="rounded bg-surface-subtle px-2 py-0.5 font-mono text-xs text-text-secondary">
          GET /api/v1/health
        </code>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div className="rounded-md border border-border-default bg-surface-muted p-3">
          <dt className="text-xs font-medium text-text-muted">
            {homeTranslations("healthEndpointLabel")}
          </dt>
          <dd className="mt-1 font-mono text-xs text-text-primary break-all">
            /api/v1/health
          </dd>
        </div>

        <div className="rounded-md border border-border-default bg-surface-muted p-3">
          <dt className="text-xs font-medium text-text-muted">
            {homeTranslations("databaseLabel")}
          </dt>
          <dd className="mt-1 text-xs font-medium text-text-primary">
            {healthState.status === "connected"
              ? homeTranslations("databaseOk")
              : healthState.status === "error"
                ? errorTranslations(healthState.errorCode)
                : homeTranslations("statusChecking")}
          </dd>
        </div>
      </dl>
    </div>
  );
}
