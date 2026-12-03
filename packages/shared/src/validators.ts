import { z } from "zod";

/** Minimum allowed positive physical measurement in millimeters or grams. */
export const MINIMUM_ITEM_MEASUREMENT = 0.01;

const positiveMeasurementSchema = z
  .number()
  .finite()
  .min(MINIMUM_ITEM_MEASUREMENT);

/** Schema validating an item's physical dimensions (mm) and weight (g). */
export const itemDimensionsSchema = z.object({
  widthMillimeters: positiveMeasurementSchema,
  heightMillimeters: positiveMeasurementSchema,
  lengthMillimeters: positiveMeasurementSchema,
  weightGrams: positiveMeasurementSchema,
});

/** Validated physical dimensions and weight for an item. */
export type ItemDimensions = z.infer<typeof itemDimensionsSchema>;

/** Schema validating strictly positive integer stock/task quantities. */
export const positiveQuantitySchema = z.number().finite().int().positive();

/** Schema validating supported UI locales. */
export const localeSchema = z.enum(["en", "uk"]);

/** Supported UI locale code. */
export type Locale = z.infer<typeof localeSchema>;

/** Operational fields required for an item to transition from Draft to Active. */
export type ItemOperationalField =
  | "barcode"
  | "widthMillimeters"
  | "heightMillimeters"
  | "lengthMillimeters"
  | "weightGrams"
  | "photo";

/** Automatic readiness status derived from an item's operational fields. */
export type ItemReadinessStatus = "draft" | "active";

/** Input shape accepted when evaluating an item's Draft vs Active readiness. */
export interface ItemOperationalFieldsInput {
  readonly widthMillimeters?: number | null;
  readonly heightMillimeters?: number | null;
  readonly lengthMillimeters?: number | null;
  readonly weightGrams?: number | null;
  readonly hasBarcode?: boolean;
  readonly barcodes?: ReadonlyArray<string> | null;
  readonly hasPhoto?: boolean;
  readonly photoUrl?: string | null;
  readonly photoUrls?: ReadonlyArray<string> | null;
}

/** Result of evaluating an item's operational readiness. */
export interface ItemStatusEvaluation {
  readonly status: ItemReadinessStatus;
  readonly missingFields: ItemOperationalField[];
}

const MEASUREMENT_FIELD_NAMES = [
  "widthMillimeters",
  "heightMillimeters",
  "lengthMillimeters",
  "weightGrams",
] as const;

function hasNonEmptyString(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function hasValidMeasurement(value: number | null | undefined): boolean {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= MINIMUM_ITEM_MEASUREMENT
  );
}

/**
 * Evaluates whether an item has every operational field required to be Active
 * (at least one barcode, dimensions >= 0.01 mm, weight >= 0.01 g, and at least one photo).
 */
export function itemStatusFromFields(
  fields: ItemOperationalFieldsInput,
): ItemStatusEvaluation {
  const missingFields: ItemOperationalField[] = [];

  const barcodePresent =
    fields.hasBarcode === true ||
    (Array.isArray(fields.barcodes) &&
      fields.barcodes.some((barcode) => hasNonEmptyString(barcode)));

  if (!barcodePresent) {
    missingFields.push("barcode");
  }

  for (const fieldName of MEASUREMENT_FIELD_NAMES) {
    if (!hasValidMeasurement(fields[fieldName])) {
      missingFields.push(fieldName);
    }
  }

  const photoPresent =
    fields.hasPhoto === true ||
    hasNonEmptyString(fields.photoUrl) ||
    (Array.isArray(fields.photoUrls) &&
      fields.photoUrls.some((url) => hasNonEmptyString(url)));

  if (!photoPresent) {
    missingFields.push("photo");
  }

  return {
    status: missingFields.length === 0 ? "active" : "draft",
    missingFields,
  };
}
