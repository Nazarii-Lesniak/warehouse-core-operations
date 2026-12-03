import { localeSchema, type Locale } from "@wco/shared";
import { createNavigation } from "next-intl/navigation";
import { defineRouting } from "next-intl/routing";

export const SUPPORTED_LOCALES = localeSchema.options;
export const DEFAULT_LOCALE: Locale = "en";

export const routing = defineRouting({
  locales: SUPPORTED_LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
});

export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
