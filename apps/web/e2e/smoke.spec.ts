import { expect, test } from "@playwright/test";

test.describe("Web foundation smoke suite", () => {
  test("renders English shell with connected /api/v1/health badge and switches to Ukrainian", async ({
    page,
  }) => {
    await page.goto("/en");

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Warehouse Core Operations",
    );

    const healthResponse = await page.request.get("/api/v1/health");
    expect(healthResponse.status()).toBe(200);
    await expect(healthResponse.json()).resolves.toEqual({
      status: "ok",
      database: "ok",
    });

    const healthBadge = page.getByTestId("api-health-badge");
    await expect(healthBadge).toContainText(/API connected/i);

    const englishLayout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(englishLayout.scrollWidth).toBeLessThanOrEqual(
      englishLayout.innerWidth,
    );

    await page.getByTestId("locale-switcher").click();

    await expect(page).toHaveURL(/\/uk\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "uk");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Операційне ядро складу",
    );
    await expect(page.getByTestId("api-health-badge")).toContainText(
      /API підключено/i,
    );

    const ukrainianLayout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(ukrainianLayout.scrollWidth).toBeLessThanOrEqual(
      ukrainianLayout.innerWidth,
    );
  });

  test("redirects unsupported locale /de cleanly to /en with 200 status", async ({
    page,
  }) => {
    const response = await page.goto("/de");
    expect(response?.status()).toBe(200);

    await expect(page).toHaveURL(/\/en\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Warehouse Core Operations",
    );
  });

  test("serves standalone light-theme PWA manifest and Serwist service worker", async ({
    page,
  }) => {
    const manifestResponse = await page.request.get("/manifest.webmanifest");
    expect(manifestResponse.status()).toBe(200);

    const manifest = (await manifestResponse.json()) as {
      display?: string;
      background_color?: string;
      theme_color?: string;
      name?: string;
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.background_color).toBe("#ffffff");

    const serviceWorkerResponse = await page.request.get("/sw.js");
    expect(serviceWorkerResponse.status()).toBe(200);
  });

  test("enforces light theme only and zero horizontal scroll overflow", async ({
    page,
  }) => {
    await page.goto("/en");

    const appearance = await page.evaluate(() => {
      const rootClasses = Array.from(document.documentElement.classList);
      const bodyBackground = getComputedStyle(document.body).backgroundColor;
      return {
        hasDarkClass: rootClasses.includes("dark"),
        bodyBackground,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    });

    expect(appearance.hasDarkClass).toBe(false);
    expect(["rgb(255, 255, 255)", "rgb(248, 250, 252)"]).toContain(
      appearance.bodyBackground,
    );
    expect(appearance.scrollWidth).toBeLessThanOrEqual(appearance.innerWidth);
  });
});
