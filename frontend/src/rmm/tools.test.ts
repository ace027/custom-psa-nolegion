import { describe, expect, it } from "vitest";
import { relayTarget } from "./relay";
import { childPath, parentPath, parseReg, regEditText, regText, type RegData } from "./tools";

describe("registry values", () => {
  it.each([
    [{ type: "REG_SZ", data: "C:\\Temp" }, "C:\\Temp"],
    [{ type: "REG_MULTI_SZ", data: ["a", "b"] }, "a | b"],
    [{ type: "REG_DWORD", data: 80 }, "80 (0x50)"],
    [{ type: "REG_QWORD", data: "18446744073709551615" }, "18446744073709551615 (0xffffffffffffffff)"],
    [{ type: "REG_BINARY", data: "00ff10" }, "00 ff 10"],
    [{ type: "OTHER", data: { code: 8, hex: "0a" } }, "0a"],
  ] as [RegData, string][])("shows %j", (v, text) => expect(regText(v)).toBe(text));

  it.each([
    { type: "REG_SZ", data: "one\r\ntwo" },
    { type: "REG_EXPAND_SZ", data: "%TEMP%\n" },
    { type: "REG_MULTI_SZ", data: ["a", " b"] },
    { type: "REG_MULTI_SZ", data: [] },
    { type: "REG_DWORD", data: 4294967295 },
    { type: "REG_QWORD", data: "9007199254740993" },
    { type: "REG_BINARY", data: "00ff" },
    { type: "REG_BINARY", data: "" },
  ] as Exclude<RegData, { type: "OTHER" }>[])("writes %j back unchanged", (v) => {
    const crlf = typeof v.data === "string" && v.data.includes("\r\n");
    expect(parseReg(v.type, regEditText(v)!, crlf)).toEqual({ value: v });
  });

  it("does not edit what a text box would change", () => {
    for (const v of [{ type: "OTHER", data: { code: 8, hex: "" } }, { type: "REG_SZ", data: "a\rb" }, { type: "REG_SZ", data: "a\r\nb\nc" }, { type: "REG_MULTI_SZ", data: ["a\nb"] }] as RegData[])
      expect(regEditText(v)).toBeNull();
  });

  it("reads hexadecimal numbers and refuses what does not fit", () => {
    expect(parseReg("REG_DWORD", " 0xFF ")).toEqual({ value: { type: "REG_DWORD", data: 255 } });
    for (const [type, text] of [["REG_DWORD", "4294967296"], ["REG_DWORD", "-1"], ["REG_DWORD", ""], ["REG_QWORD", "18446744073709551616"], ["REG_BINARY", "0f1"], ["REG_BINARY", "zz"]] as const)
      expect(parseReg(type, text)).toHaveProperty("error");
  });

  it("moves between keys", () => {
    expect([childPath("", "HKLM"), childPath("HKLM", "SOFTWARE")]).toEqual(["HKLM", "HKLM\\SOFTWARE"]);
    expect([parentPath("HKLM\\SOFTWARE\\X"), parentPath("HKLM")]).toEqual(["HKLM\\SOFTWARE", ""]);
  });
});

describe("relayTarget", () => {
  it("sends the ticket only to the RMM", () => {
    expect(relayTarget("wss://rmm.example", "/ws?ticket=t")).toBe("wss://rmm.example/ws?ticket=t");
    for (const url of ["//evil.example/ws", "wss://evil.example/ws", "/\\evil.example", "ws"]) expect(relayTarget("wss://rmm.example", url)).toBeNull();
    expect(relayTarget("nonsense", "/ws")).toBeNull();
  });
});
