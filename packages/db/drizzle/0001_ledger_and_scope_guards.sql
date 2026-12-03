ALTER TABLE "locations" DROP CONSTRAINT "locations_maximum_weight_grams_check";--> statement-breakpoint
ALTER TABLE "locations" DROP CONSTRAINT "locations_maximum_volume_cubic_millimeters_check";--> statement-breakpoint
ALTER TABLE "items" DROP CONSTRAINT "items_width_millimeters_check";--> statement-breakpoint
ALTER TABLE "items" DROP CONSTRAINT "items_height_millimeters_check";--> statement-breakpoint
ALTER TABLE "items" DROP CONSTRAINT "items_length_millimeters_check";--> statement-breakpoint
ALTER TABLE "items" DROP CONSTRAINT "items_weight_grams_check";--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_actor_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_organization_id_id_uniq" UNIQUE("organization_id","id");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_organization_id_id_uniq" UNIQUE("organization_id","id");--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_organization_warehouse_id_uniq" UNIQUE("organization_id","warehouse_id","id");--> statement-breakpoint
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_organization_id_id_uniq" UNIQUE("organization_id","id");--> statement-breakpoint
ALTER TABLE "zones" ADD CONSTRAINT "zones_organization_warehouse_id_uniq" UNIQUE("organization_id","warehouse_id","id");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_organization_id_id_uniq" UNIQUE("organization_id","id");--> statement-breakpoint
ALTER TABLE "member_roles" ADD CONSTRAINT "member_roles_org_member_fk" FOREIGN KEY ("organization_id","member_id") REFERENCES "public"."members"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_roles" ADD CONSTRAINT "member_roles_org_role_fk" FOREIGN KEY ("organization_id","role_id") REFERENCES "public"."roles"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_warehouses" ADD CONSTRAINT "member_warehouses_org_member_fk" FOREIGN KEY ("organization_id","member_id") REFERENCES "public"."members"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_warehouses" ADD CONSTRAINT "member_warehouses_org_warehouse_fk" FOREIGN KEY ("organization_id","warehouse_id") REFERENCES "public"."warehouses"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_org_warehouse_fk" FOREIGN KEY ("organization_id","warehouse_id") REFERENCES "public"."warehouses"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_scope_zone_fk" FOREIGN KEY ("organization_id","warehouse_id","zone_id") REFERENCES "public"."zones"("organization_id","warehouse_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_settings" ADD CONSTRAINT "warehouse_settings_org_warehouse_fk" FOREIGN KEY ("organization_id","warehouse_id") REFERENCES "public"."warehouses"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zones" ADD CONSTRAINT "zones_org_warehouse_fk" FOREIGN KEY ("organization_id","warehouse_id") REFERENCES "public"."warehouses"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_barcodes" ADD CONSTRAINT "item_barcodes_org_item_fk" FOREIGN KEY ("organization_id","item_id") REFERENCES "public"."items"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_org_item_fk" FOREIGN KEY ("organization_id","item_id") REFERENCES "public"."items"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_scope_location_fk" FOREIGN KEY ("organization_id","warehouse_id","location_id") REFERENCES "public"."locations"("organization_id","warehouse_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_org_item_fk" FOREIGN KEY ("organization_id","item_id") REFERENCES "public"."items"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_scope_from_location_fk" FOREIGN KEY ("organization_id","warehouse_id","from_location_id") REFERENCES "public"."locations"("organization_id","warehouse_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_scope_to_location_fk" FOREIGN KEY ("organization_id","warehouse_id","to_location_id") REFERENCES "public"."locations"("organization_id","warehouse_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_maximum_weight_grams_check" CHECK ("locations"."maximum_weight_grams" IS NULL OR ("locations"."maximum_weight_grams" <> 'NaN'::numeric AND "locations"."maximum_weight_grams" >= 0.01));--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_maximum_volume_cubic_millimeters_check" CHECK ("locations"."maximum_volume_cubic_millimeters" IS NULL OR ("locations"."maximum_volume_cubic_millimeters" <> 'NaN'::numeric AND "locations"."maximum_volume_cubic_millimeters" >= 0.01));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_active_fields_check" CHECK ("items"."status" <> 'active' OR ("items"."width_millimeters" IS NOT NULL AND "items"."height_millimeters" IS NOT NULL AND "items"."length_millimeters" IS NOT NULL AND "items"."weight_grams" IS NOT NULL AND "items"."photo_url" IS NOT NULL AND "items"."photo_url" ~ '\S'));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_width_millimeters_check" CHECK ("items"."width_millimeters" IS NULL OR ("items"."width_millimeters" <> 'NaN'::numeric AND "items"."width_millimeters" >= 0.01));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_height_millimeters_check" CHECK ("items"."height_millimeters" IS NULL OR ("items"."height_millimeters" <> 'NaN'::numeric AND "items"."height_millimeters" >= 0.01));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_length_millimeters_check" CHECK ("items"."length_millimeters" IS NULL OR ("items"."length_millimeters" <> 'NaN'::numeric AND "items"."length_millimeters" >= 0.01));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_weight_grams_check" CHECK ("items"."weight_grams" IS NULL OR ("items"."weight_grams" <> 'NaN'::numeric AND "items"."weight_grams" >= 0.01));--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."prevent_stock_movement_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'stock_movements is append-only and cannot be updated or deleted'
    USING ERRCODE = '42501';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "stock_movements_append_only_trigger"
BEFORE UPDATE OR DELETE ON "public"."stock_movements"
FOR EACH ROW
EXECUTE FUNCTION "public"."prevent_stock_movement_mutation"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."enforce_active_item_has_barcode"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."status" = 'active' AND NOT EXISTS (
    SELECT 1
    FROM "public"."item_barcodes"
    WHERE "organization_id" = NEW."organization_id"
      AND "item_id" = NEW."id"
      AND "barcode" ~ '\S'
  ) THEN
    RAISE EXCEPTION 'Active items require at least one non-empty barcode'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "items_active_barcode_trigger"
BEFORE INSERT OR UPDATE OF "status", "organization_id" ON "public"."items"
FOR EACH ROW
EXECUTE FUNCTION "public"."enforce_active_item_has_barcode"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."prevent_removing_last_barcode_of_active_item"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW."item_id" = OLD."item_id"
     AND NEW."organization_id" = OLD."organization_id"
     AND NEW."barcode" ~ '\S' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "public"."items"
    WHERE "id" = OLD."item_id"
      AND "status" = 'active'
    FOR UPDATE
  ) AND NOT EXISTS (
    SELECT 1
    FROM "public"."item_barcodes"
    WHERE "organization_id" = OLD."organization_id"
      AND "item_id" = OLD."item_id"
      AND "id" <> OLD."id"
      AND "barcode" ~ '\S'
  ) THEN
    RAISE EXCEPTION 'Cannot remove the last barcode from an active item'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "item_barcodes_active_item_guard_trigger"
BEFORE UPDATE OR DELETE ON "public"."item_barcodes"
FOR EACH ROW
EXECUTE FUNCTION "public"."prevent_removing_last_barcode_of_active_item"();
