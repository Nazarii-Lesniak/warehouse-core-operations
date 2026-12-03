import { localeSchema, type Locale } from "@wco/shared";
import { notFound } from "next/navigation";

/**
 * Validates a route locale parameter against the shared locale schema or triggers a 404 response.
 */
export function parseLocaleOrNotFound(rawLocale: string): Locale {
  const parsed = localeSchema.safeParse(rawLocale);
  if (!parsed.success) {
    notFound();
  }
  return parsed.data;
}
