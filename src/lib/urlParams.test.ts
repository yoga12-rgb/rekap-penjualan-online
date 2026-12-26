import { describe, expect, it } from "vitest";
import {
  copyPersistentUrlParams,
  hrefWithCurrentOrPersistentParams,
  setScopedFilterParams,
} from "./urlParams";

describe("urlParams", () => {
  it("copyPersistentUrlParams only preserves global UI params (theme, sidebar)", () => {
    const src = new URLSearchParams(
      "theme=dark&sidebar=collapsed&tx_from=2026-12-20&dash_from=2026-12-01&st_tab=report",
    );
    const dst = new URLSearchParams();

    copyPersistentUrlParams(src, dst);

    expect(dst.toString()).toBe("theme=dark&sidebar=collapsed");
  });

  it("copyPersistentUrlParams drops invalid theme and non-collapsed sidebar", () => {
    const src = new URLSearchParams("theme=purple&sidebar=expanded&tx_outlet=abc");
    const dst = new URLSearchParams();

    copyPersistentUrlParams(src, dst);

    expect(dst.toString()).toBe("");
  });

  it("setScopedFilterParams cleans legacy scoped duplicates instead of adding them", () => {
    const target = new URLSearchParams(
      "from=2026-12-20&to=2026-12-20&tx_from=2026-12-19&tx_merchant=m1",
    );

    setScopedFilterParams("transactions", target, {
      from: "2026-12-20",
      to: "2026-12-20",
      merchant: "m1",
    });

    expect(target.get("from")).toBe("2026-12-20");
    expect(target.get("to")).toBe("2026-12-20");
    expect(target.has("tx_from")).toBe(false);
    expect(target.has("tx_merchant")).toBe(false);
  });

  it("hrefWithCurrentOrPersistentParams emits canonical target href without leaking page filters", () => {
    const src = new URLSearchParams(
      "from=2026-12-20&to=2026-12-20&merchant=m1&theme=dark",
    );

    expect(
      hrefWithCurrentOrPersistentParams("/reports/matrix", "/transactions", src),
    ).toBe("/reports/matrix?theme=dark");

    const plainSrc = new URLSearchParams("from=2026-12-20&merchant=m1");
    expect(
      hrefWithCurrentOrPersistentParams("/reports/matrix", "/transactions", plainSrc),
    ).toBe("/reports/matrix");
  });
});
