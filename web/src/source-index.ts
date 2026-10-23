interface Position {
  byte: number;
  utf16: number;
  scalar: number;
}

/** A single source scan plus at most 127 scalar steps for each position query. */
export class SourceIndex {
  readonly source: string;
  readonly lines: readonly Position[];
  readonly byteLength: number;
  private readonly checkpoints: readonly Position[];
  private readonly editorLines: readonly Position[];
  private readonly crlfRawOffsets: readonly number[];
  private readonly crlfEditorOffsets: readonly number[];

  constructor(source: string) {
    this.source = source;
    const origin = { byte: 0, utf16: 0, scalar: 0 };
    const lines = [origin];
    const editorLines = [origin];
    const checkpoints = [origin];
    const crlfRawOffsets: number[] = [];
    const crlfEditorOffsets: number[] = [];
    let byte = 0;
    let utf16 = 0;
    let scalar = 0;
    let previousWasCr = false;
    for (const character of source) {
      byte += utf8Width(character.codePointAt(0)!);
      utf16 += character.length;
      scalar += 1;
      if (scalar % 128 === 0) checkpoints.push({ byte, utf16, scalar });
      if (character === "\n") lines.push({ byte, utf16, scalar });
      if (character === "\n" && previousWasCr) {
        crlfRawOffsets.push(utf16 - 1);
        crlfEditorOffsets.push(utf16 - crlfRawOffsets.length);
      }
      if (character === "\r" || character === "\n") {
        const start = { byte, utf16, scalar };
        if (character === "\n" && previousWasCr) editorLines[editorLines.length - 1] = start;
        else editorLines.push(start);
      }
      previousWasCr = character === "\r";
    }
    this.lines = lines;
    this.checkpoints = checkpoints;
    this.editorLines = editorLines;
    this.byteLength = byte;
    this.crlfRawOffsets = crlfRawOffsets;
    this.crlfEditorOffsets = crlfEditorOffsets;
  }

  utf16Offset(byte: number): number {
    return this.position(byte, "byte").utf16;
  }

  byteOffset(utf16: number): number {
    return this.position(utf16, "utf16").byte;
  }

  /** CodeMirror represents each CRLF as one LF; engine ranges retain both bytes. */
  editorOffset(byte: number): number {
    const raw = this.utf16Offset(byte);
    return raw - upperBound(this.crlfRawOffsets, raw);
  }

  editorCursor(utf16: number): { byte: number; line: number; column: number } {
    const bounded = Math.max(0, Math.min(utf16, this.source.length - this.crlfRawOffsets.length));
    const raw = bounded + upperBound(this.crlfEditorOffsets, bounded);
    const position = this.position(raw, "utf16");
    const lineIndex = floorIndex(this.editorLines, position.utf16, "utf16");
    return {
      byte: position.byte,
      line: lineIndex + 1,
      column: position.scalar - this.editorLines[lineIndex]!.scalar + 1,
    };
  }

  lineAtByte(byte: number): number {
    return floorIndex(this.lines, Math.max(0, byte), "byte");
  }

  cursor(utf16: number): { byte: number; line: number; column: number } {
    const position = this.position(utf16, "utf16");
    const lineIndex = floorIndex(this.lines, position.utf16, "utf16");
    return {
      byte: position.byte,
      line: lineIndex + 1,
      column: position.scalar - this.lines[lineIndex]!.scalar + 1,
    };
  }

  private position(offset: number, unit: "byte" | "utf16"): Position {
    const bounded = Math.max(0, Math.min(offset, unit === "byte" ? this.byteLength : this.source.length));
    let { byte, utf16, scalar } = this.checkpoints[floorIndex(this.checkpoints, bounded, unit)]!;
    while ((unit === "byte" ? byte : utf16) < bounded && utf16 < this.source.length) {
      const codePoint = this.source.codePointAt(utf16)!;
      const nextByte = byte + utf8Width(codePoint);
      const nextUtf16 = utf16 + (codePoint > 0xffff ? 2 : 1);
      if ((unit === "byte" ? nextByte : nextUtf16) > bounded) break;
      byte = nextByte;
      utf16 = nextUtf16;
      scalar += 1;
    }
    return { byte, utf16, scalar };
  }
}

function floorIndex(positions: readonly Position[], offset: number, unit: "byte" | "utf16"): number {
  let low = 0;
  let high = positions.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (positions[mid]![unit] <= offset) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}

function utf8Width(codePoint: number): number {
  return codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
}

function upperBound(offsets: readonly number[], value: number): number {
  let low = 0;
  let high = offsets.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (offsets[middle]! <= value) low = middle + 1;
    else high = middle;
  }
  return low;
}
