"use client";

import type { Locale } from "@wco/shared";
import { Button } from "@wco/ui";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/routing";

interface LocaleSwitcherProps {
  readonly currentLocale: Locale;
}

/**
 * Accessible language toggle switching between English (`en`) and Ukrainian (`uk`).
 */
export function LocaleSwitcher({ currentLocale }: LocaleSwitcherProps) {
  const translations = useTranslations("localeSwitcher");
  const pathname = usePathname();
  const router = useRouter();

  const targetLocale: Locale = currentLocale === "en" ? "uk" : "en";
  const buttonLabel =
    targetLocale === "uk"
      ? translations("switchToUk")
      : translations("switchToEn");

  function handleSwitchLocale() {
    router.replace(pathname, { locale: targetLocale });
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="small"
      data-testid="locale-switcher"
      aria-label={`${translations("label")}: ${buttonLabel}`}
      onClick={handleSwitchLocale}
    >
      {buttonLabel}
    </Button>
  );
}
