import { describe, expect, it } from "vitest";
import { safeHref } from "../src/core/card";

describe("the card's link", () => {
  it("takes http, https, mailto and relative links", () => {
    expect(safeHref("https://tracing.example/trace/ab12")).toBe("https://tracing.example/trace/ab12");
    expect(safeHref(" HTTP://x.example/a ")).toBe("HTTP://x.example/a");
    expect(safeHref("mailto:ops@example.com")).toBe("mailto:ops@example.com");
    expect(safeHref("/runs/42")).toBe("/runs/42");
    expect(safeHref("runs/42?at=08:00")).toBe("runs/42?at=08:00");
  });
  it("refuses other schemes, and nothing", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref(" JavaScript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,<b>x</b>")).toBeNull();
    expect(safeHref("vbscript:x")).toBeNull();
    // the browser drops tabs and line breaks in a link, and controls before it
    expect(safeHref("java\tscript:alert(1)")).toBeNull();
    expect(safeHref("java\nscript:alert(1)")).toBeNull();
    expect(safeHref("\u0001javascript:alert(1)")).toBeNull();
    expect(safeHref("")).toBeNull();
    expect(safeHref(null)).toBeNull();
  });
});
