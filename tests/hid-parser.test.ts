import { describe, expect, test } from "bun:test";
import { buildKeyId, extractUsages, formatRawHex, HidReportParser } from "../src/hid-parser";

describe("hid-parser", () => {
  test("extracts usages and ignores 0x00-0x03 error codes", () => {
    const res = extractUsages([0x02, 0x00, 0x01, 0x1e, 0x04, 0x1e, 0x00, 0x00]);
    expect(res.modifiers).toBe(0x02);
    expect(res.usages).toEqual([0x04, 0x1e]);
  });

  test("builds canonical keyIds for single, chord, and modifier-only inputs", () => {
    expect(buildKeyId(0, [])).toBeNull();
    expect(buildKeyId(0, [0x04])).toBe("u0x04");
    expect(buildKeyId(0x02, [0x1e])).toBe("m0x02+u0x1e");
    expect(buildKeyId(0x05, [0x04, 0x0b])).toBe("m0x05+u0x04+u0x0b");
    expect(buildKeyId(0x01, [])).toBe("m0x01");
  });

  test("emits press and release transitions and ignores duplicate idle reports", () => {
    const parser = new HidReportParser();
    expect(parser.feed([0, 0, 0, 0, 0, 0, 0, 0], 100)).toEqual([]);

    const press = parser.feed([0, 0, 0x1e, 0, 0, 0, 0, 0], 110);
    expect(press).toHaveLength(1);
    expect(press[0]).toMatchObject({
      kind: "press",
      keyId: "u0x1e",
      rawHex: "00 00 1E 00 00 00 00 00",
      timestamp: 110,
    });

    // Duplicate held report produces no new event
    expect(parser.feed([0, 0, 0x1e, 0, 0, 0, 0, 0], 120)).toEqual([]);

    // Direct transition to another key emits release then press
    const direct = parser.feed([0, 0, 0x1f, 0, 0, 0, 0, 0], 130);
    expect(direct.map((e) => [e.kind, e.keyId])).toEqual([
      ["release", "u0x1e"],
      ["press", "u0x1f"],
    ]);

    // Release back to idle
    const release = parser.feed([0, 0, 0, 0, 0, 0, 0, 0], 140);
    expect(release).toHaveLength(1);
    expect(release[0]).toMatchObject({ kind: "release", keyId: "u0x1f" });
  });

  test("formats raw hex cleanly", () => {
    expect(formatRawHex([0, 2, 15, 255])).toBe("00 02 0F FF");
  });
});
