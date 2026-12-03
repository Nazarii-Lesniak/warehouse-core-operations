import createMiddleware from "next-intl/middleware";
import { type NextRequest, NextResponse } from "next/server";
import { DEFAULT_LOCALE, routing, SUPPORTED_LOCALES } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

const LOCALE_SEGMENT_PATTERN = /^[a-z]{2}(?:-[a-z]{2})?$/i;

/**
 * Applies next-intl locale routing while bypassing /api and PWA static endpoints
 * and redirecting unsupported locale prefixes cleanly to the default locale.
 */
export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const segments = pathname.split("/").filter(Boolean);
  const firstSegment = segments[0];

  if (
    firstSegment &&
    !SUPPORTED_LOCALES.includes(
      firstSegment as (typeof SUPPORTED_LOCALES)[number],
    ) &&
    LOCALE_SEGMENT_PATTERN.test(firstSegment)
  ) {
    const remainingSegments = segments.slice(1).join("/");
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = remainingSegments
      ? `/${DEFAULT_LOCALE}/${remainingSegments}`
      : `/${DEFAULT_LOCALE}`;
    return NextResponse.redirect(redirectUrl);
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: [
    "/((?!api(?:/|$)|_next(?:/|$)|manifest\\.webmanifest$|sw\\.js$|.*\\..*).*)",
  ],
};
