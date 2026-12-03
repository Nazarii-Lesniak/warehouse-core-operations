import { localeSchema } from "@wco/shared";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import type { ReactNode } from "react";
import { parseLocaleOrNotFound } from "@/i18n/resolve-locale";
import { SUPPORTED_LOCALES } from "@/i18n/routing";
import "../globals.css";

interface LocaleLayoutProps {
  readonly children: ReactNode;
  readonly params: Promise<{ locale: string }>;
}

export function generateStaticParams() {
  return SUPPORTED_LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const parsed = localeSchema.safeParse(rawLocale);
  const locale = parsed.success ? parsed.data : "en";
  const translations = await getTranslations({
    locale,
    namespace: "metadata",
  });

  return {
    title: translations("title"),
    description: translations("summary"),
  };
}

/**
 * Root locale-scoped layout enforcing light theme and providing i18n messages.
 */
export default async function LocaleLayout({
  children,
  params,
}: LocaleLayoutProps) {
  const { locale: rawLocale } = await params;
  const locale = parseLocaleOrNotFound(rawLocale);
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body className="min-h-screen bg-surface-muted text-text-primary antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
