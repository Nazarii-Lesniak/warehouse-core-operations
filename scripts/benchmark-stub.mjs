/**
 * Benchmark harness stub for Warehouse Core Operations (WCO).
 *
 * Foundation stub invoked by the scheduled and manual CI `benchmark` job.
 * Will be expanded in Story 1 / Story 5 to generate and benchmark 10,000,000 ledger rows.
 */

import console from "node:console";
import process from "node:process";
import { URL } from "node:url";

const DEFAULT_TARGET_ROWS = 10_000_000;
const DEFAULT_BATCH_SIZE = 10_000;

function parsePositiveInteger(rawValue, fallbackValue) {
  if (!rawValue) {
    return fallbackValue;
  }
  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallbackValue;
  }
  return parsed;
}

function summarizeDatabaseTarget(databaseUrl) {
  if (!databaseUrl || databaseUrl.trim().length === 0) {
    return "not configured (dry-run stub mode)";
  }
  try {
    const parsedUrl = new URL(databaseUrl);
    const databaseName = parsedUrl.pathname.replace(/^\//, "") || "default";
    return `${parsedUrl.hostname}:${parsedUrl.port || "5432"}/${databaseName}`;
  } catch {
    return "configured (custom connection string)";
  }
}

function main() {
  const targetRows = parsePositiveInteger(
    process.env.BENCHMARK_TARGET_ROWS,
    DEFAULT_TARGET_ROWS,
  );
  const batchSize = parsePositiveInteger(
    process.env.BENCHMARK_BATCH_SIZE,
    DEFAULT_BATCH_SIZE,
  );
  const databaseSummary = summarizeDatabaseTarget(process.env.DATABASE_URL);

  console.log("WCO Benchmark Harness (Foundation Stub)");
  console.log(`- Status: ready (stub; full 10M-row benchmark lands in Story 1/5)`);
  console.log(`- Target rows: ${targetRows.toLocaleString("en-US")}`);
  console.log(`- Batch size: ${batchSize.toLocaleString("en-US")}`);
  console.log(`- Database target: ${databaseSummary}`);
  console.log("OK: benchmark stub completed");
}

main();
