import { describe, expect, it } from "vitest";
import {
  itemDimensionsSchema,
  itemStatusFromFields,
  localeSchema,
  positiveQuantitySchema,
} from "../index";

describe("domain validators", () => {
  describe("itemDimensionsSchema", () => {
    it("accepts minimum boundary values of 0.01", () => {
      const result = itemDimensionsSchema.safeParse({
        widthMillimeters: 0.01,
        heightMillimeters: 0.01,
        lengthMillimeters: 0.01,
        weightGrams: 0.01,
      });

      expect(result.success).toBe(true);
    });

    it.each([0.009, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
      "rejects invalid measurement %s on every dimension and weight field",
      (invalidValue) => {
        const validBase = {
          widthMillimeters: 10,
          heightMillimeters: 10,
          lengthMillimeters: 10,
          weightGrams: 10,
        };

        for (const fieldName of [
          "widthMillimeters",
          "heightMillimeters",
          "lengthMillimeters",
          "weightGrams",
        ] as const) {
          const result = itemDimensionsSchema.safeParse({
            ...validBase,
            [fieldName]: invalidValue,
          });
          expect(result.success).toBe(false);
        }
      },
    );
  });

  describe("positiveQuantitySchema", () => {
    it("accepts positive integers", () => {
      expect(positiveQuantitySchema.safeParse(1).success).toBe(true);
      expect(positiveQuantitySchema.safeParse(15).success).toBe(true);
    });

    it.each([0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
      "rejects invalid quantity %s",
      (invalidQuantity) => {
        expect(positiveQuantitySchema.safeParse(invalidQuantity).success).toBe(
          false,
        );
      },
    );
  });

  describe("localeSchema", () => {
    it("accepts en and uk and rejects unsupported locales", () => {
      expect(localeSchema.safeParse("en").success).toBe(true);
      expect(localeSchema.safeParse("uk").success).toBe(true);
      expect(localeSchema.safeParse("fr").success).toBe(false);
      expect(localeSchema.safeParse("").success).toBe(false);
    });
  });

  describe("itemStatusFromFields", () => {
    it("returns draft with missing photo when photo is missing", () => {
      const result = itemStatusFromFields({
        barcodes: ["4820001000011"],
        widthMillimeters: 95,
        heightMillimeters: 25,
        lengthMillimeters: 140,
        weightGrams: 78,
        photoUrl: null,
      });

      expect(result).toEqual({
        status: "draft",
        missingFields: ["photo"],
      });
    });

    it("returns active with empty missingFields when all operational fields are present", () => {
      const result = itemStatusFromFields({
        barcodes: ["4820001000011"],
        widthMillimeters: 95,
        heightMillimeters: 25,
        lengthMillimeters: 140,
        weightGrams: 78,
        photoUrl: "https://res.cloudinary.com/demo/image/upload/v1/item.jpg",
      });

      expect(result).toEqual({
        status: "active",
        missingFields: [],
      });
    });

    it("supports boolean operational flags and reports all missing or below-minimum fields", () => {
      expect(
        itemStatusFromFields({
          hasBarcode: true,
          widthMillimeters: 0.01,
          heightMillimeters: 0.01,
          lengthMillimeters: 0.01,
          weightGrams: 0.01,
          hasPhoto: true,
        }),
      ).toEqual({
        status: "active",
        missingFields: [],
      });

      expect(
        itemStatusFromFields({
          barcodes: [],
          widthMillimeters: 0.009,
          heightMillimeters: null,
          lengthMillimeters: undefined,
          weightGrams: 0,
          photoUrl: "   ",
        }),
      ).toEqual({
        status: "draft",
        missingFields: [
          "barcode",
          "widthMillimeters",
          "heightMillimeters",
          "lengthMillimeters",
          "weightGrams",
          "photo",
        ],
      });
    });
  });
});
