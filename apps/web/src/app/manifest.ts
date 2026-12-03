import type { MetadataRoute } from "next";

/**
 * Web App Manifest enforcing standalone display and light surface colors.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Warehouse Core Operations",
    short_name: "WCO",
    description:
      "Multi-tenant warehouse inventory, receiving, fulfillment, and floor execution.",
    start_url: "/en",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f766e",
    orientation: "portrait",
  };
}
