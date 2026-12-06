import type { ParsedHidEvent } from "./types";

const MAX_KEY_SLOT = 8;

function hex2(n: number): string {
  return (n & 0xff).toString(16).padStart(2, "0");
}

export function formatRawHex(bytes: number[]): string {
  return bytes.map((b) => hex2(b).toUpperCase()).join(" ");
}

export function extractUsages(bytes: number[]): { modifiers: number; usages: number[] } {
  if (bytes.length === 0) {
    return { modifiers: 0, usages: [] };
  }
  const modifiers = (bytes[0] ?? 0) & 0xff;
  const usages: number[] = [];
  const limit = Math.min(bytes.length, MAX_KEY_SLOT);
  for (let i = 2; i < limit; i++) {
    const code = (bytes[i] ?? 0) & 0xff;
    // 0x00 = no event, 0x01 = ErrorRollOver, 0x02 = POSTFail, 0x03 = ErrorUndefined
    if (code >= 0x04 && !usages.includes(code)) {
      usages.push(code);
    }
  }
  usages.sort((a, b) => a - b);
  return { modifiers, usages };
}

export function buildKeyId(modifiers: number, usages: number[]): string | null {
  if (modifiers === 0 && usages.length === 0) {
    return null;
  }
  const parts: string[] = [];
  if (modifiers !== 0) {
    parts.push(`m0x${hex2(modifiers)}`);
  }
  for (const u of usages) {
    parts.push(`u0x${hex2(u)}`);
  }
  return parts.join("+");
}

export class HidReportParser {
  private activeKeyId: string | null = null;
  private activeModifiers = 0;
  private activeUsages: number[] = [];

  reset(): void {
    this.activeKeyId = null;
    this.activeModifiers = 0;
    this.activeUsages = [];
  }

  getActiveKeyId(): string | null {
    return this.activeKeyId;
  }

  feed(bytes: number[], timestamp = Date.now(), rawHex?: string): ParsedHidEvent[] {
    const hex = rawHex ?? formatRawHex(bytes);
    const { modifiers, usages } = extractUsages(bytes);
    const nextKeyId = buildKeyId(modifiers, usages);
    const events: ParsedHidEvent[] = [];

    if (nextKeyId === this.activeKeyId) {
      return events;
    }

    if (this.activeKeyId !== null) {
      events.push({
        kind: "release",
        keyId: this.activeKeyId,
        modifiers: this.activeModifiers,
        usages: [...this.activeUsages],
        rawHex: hex,
        timestamp,
      });
    }

    if (nextKeyId !== null) {
      events.push({
        kind: "press",
        keyId: nextKeyId,
        modifiers,
        usages,
        rawHex: hex,
        timestamp,
      });
    }

    this.activeKeyId = nextKeyId;
    this.activeModifiers = modifiers;
    this.activeUsages = usages;
    return events;
  }
}
