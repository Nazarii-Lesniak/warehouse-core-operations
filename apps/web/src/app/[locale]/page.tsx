import { Badge, Card, CardContent, CardHeader, CardTitle } from "@wco/ui";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ApiHealthStatus } from "@/components/api-health-status";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { parseLocaleOrNotFound } from "@/i18n/resolve-locale";

interface HomePageProps {
  readonly params: Promise<{ locale: string }>;
}

/**
 * Bilingual Day-0 landing shell displaying live API health via the first-party
 * /api rewrite and responsive light-theme primitives.
 */
export default async function HomePage({ params }: HomePageProps) {
  const { locale: rawLocale } = await params;
  const locale = parseLocaleOrNotFound(rawLocale);
  setRequestLocale(locale);
  const translations = await getTranslations({ locale, namespace: "home" });

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 border-b border-border-default pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <Badge variant="default">{translations("eyebrow")}</Badge>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            {translations("title")}
          </h1>
          <p className="max-w-2xl text-sm text-text-secondary sm:text-base">
            {translations("subtitle")}
          </p>
        </div>

        <div className="shrink-0">
          <LocaleSwitcher currentLocale={locale} />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{translations("statusCardTitle")}</CardTitle>
            <p className="text-sm text-text-secondary">
              {translations("statusCardSummary")}
            </p>
          </CardHeader>
          <CardContent>
            <ApiHealthStatus />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{translations("modesCardTitle")}</CardTitle>
            <p className="text-sm text-text-secondary">
              {translations("modesCardSummary")}
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border border-border-default bg-surface-muted p-3">
              <h2 className="text-sm font-semibold text-text-primary">
                {translations("deskModeTitle")}
              </h2>
              <p className="mt-1 text-xs text-text-secondary">
                {translations("deskModeDetail")}
              </p>
            </div>

            <div className="rounded-md border border-border-default bg-surface-muted p-3">
              <h2 className="text-sm font-semibold text-text-primary">
                {translations("floorModeTitle")}
              </h2>
              <p className="mt-1 text-xs text-text-secondary">
                {translations("floorModeDetail")}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
