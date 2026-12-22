import { describe, expect, it } from "vitest";
import { parseCast } from "./asciicast";

const HEAD = '{"version":2,"width":80,"height":24,"timestamp":1}';
const cast = (...lines: string[]) => [HEAD, ...lines].join("\n") + "\n";

describe("parseCast", () => {
  it("reads the size, output and resize events, and skips input", () => {
    expect(parseCast(cast('[0.5,"o","hi"]', '[1,"i","x"]', '[2,"r","100x30"]'))).toEqual({
      cols: 80, rows: 24, duration: 2, events: [{ t: 0.5, type: "o", data: "hi" }, { t: 2, type: "r", data: "100x30" }],
    });
  });

  it("shortens idle gaps to 3 s", () => {
    const c = parseCast(cast('[10,"o","a"]', '[11,"o","b"]', '[600,"o","c"]'));
    expect(c.events.map((e) => e.t)).toEqual([3, 4, 7]);
    expect(c.duration).toBe(7);
  });

  it("ignores a truncated last line", () => {
    expect(parseCast(`${HEAD}\n[1,"o","a"]\n[2,"o","b`).events).toHaveLength(1);
  });

  it("accepts a header with no events", () => {
    expect(parseCast(HEAD)).toMatchObject({ duration: 0, events: [] });
  });

  it.each([
    ["", "empty"],
    ["not json", "line 1"],
    ['{"version":1,"width":80,"height":24}', "line 1"],
    ['{"version":2,"width":100000,"height":24}', "line 1"],
    [cast("oops", '[1,"o","a"]'), "line 2"],
    [cast('{"t":1}'), "line 2"],
  ])("refuses %j", (text, message) => {
    expect(() => parseCast(text)).toThrow(message);
  });
});
