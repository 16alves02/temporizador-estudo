import { describe, expect, it } from "vitest";
import { LOCALES, resolveLang } from "./i18n";

describe("resolveLang", () => {
  it("por omissão é português", () => {
    expect(resolveLang("", null)).toBe("pt");
    expect(resolveLang("?outra=coisa", undefined)).toBe("pt");
  });

  it("?lang=en e ?lang=pt mandam", () => {
    expect(resolveLang("?lang=en", null)).toBe("en");
    expect(resolveLang("?lang=pt", "en")).toBe("pt");
    expect(resolveLang("?lang=en-GB", null)).toBe("en");
    expect(resolveLang("?lang=pt-PT", null)).toBe("pt");
  });

  it("usa a preferência guardada sem query", () => {
    expect(resolveLang("", "en")).toBe("en");
    expect(resolveLang("", "pt")).toBe("pt");
  });

  it("valores inválidos caem para português", () => {
    expect(resolveLang("?lang=fr", "de")).toBe("pt");
    expect(resolveLang("?lang=", "")).toBe("pt");
  });

  it("locales são pt-PT e en-GB", () => {
    expect(LOCALES).toEqual({ pt: "pt-PT", en: "en-GB" });
  });
});
