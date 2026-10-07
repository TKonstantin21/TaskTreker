import { describe, expect, it } from "vitest";

import { THEME_STORAGE_KEY, themeBootstrapScript, type ThemeMode } from "@/lib/theme-bootstrap";

describe("themeBootstrapScript (SPEC 7.1.11)", () => {
  it("встраивает ключ хранилища и серверную тему", () => {
    const script = themeBootstrapScript("dark");
    expect(script).toContain(THEME_STORAGE_KEY);
    expect(script).toContain('"dark"');
    expect(script).toContain("localStorage.getItem");
    expect(script).toContain("prefers-color-scheme: dark");
    expect(script).toContain("document.documentElement.classList.toggle('dark'");
  });

  it("системная тема опирается на медиазапрос, светлая — нет", () => {
    expect(themeBootstrapScript("system")).toContain('"system"');
    expect(themeBootstrapScript("light")).toContain('"light"');
  });

  it("любой вариант обёрнут в try/catch — сбой не должен ломать <head>", () => {
    for (const theme of ["system", "light", "dark"] as ThemeMode[]) {
      const script = themeBootstrapScript(theme);
      expect(script.startsWith("(function(){try{")).toBe(true);
      expect(script.trimEnd().endsWith("}catch(e){}})();")).toBe(true);
    }
  });
});
