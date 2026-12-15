import { describe, expect, it } from "vitest";
import { isoDateIn } from "./format";

describe("isoDateIn", () => {
  it("gives the business date, not the UTC date, late in the evening", () => {
    const at = new Date("2026-12-15T02:00:00Z"); // 8 pm on the 14th in Chicago
    expect(isoDateIn("America/Chicago", at)).toBe("2026-12-14");
    expect(isoDateIn("UTC", at)).toBe("2026-12-15");
  });
});
