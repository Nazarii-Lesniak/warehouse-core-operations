import { localeSchema } from "@wco/shared";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const parsed = localeSchema.safeParse(requested);
  const locale = parsed.success ? parsed.data : DEFAULT_LOCALE;

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
