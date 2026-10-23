import type { Diagnostic, TokenSpan } from "./contracts";
import { SourceIndex } from "./source-index";

export interface HighlightSegment {
  kind: TokenSpan["kind"] | "plain";
  text: string;
  start: number;
  end: number;
}

export interface ByteRailMark {
  line: number;
  offset: number;
  label: string;
  severity: Diagnostic["severity"] | null;
  diagnostics: readonly Diagnostic[];
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function segmentSource(
  source: string,
  tokens: readonly TokenSpan[],
): HighlightSegment[] {
  const bytes = encoder.encode(source);
  const ordered = [...tokens].sort(
    (left, right) => left.range.start - right.range.start,
  );
  const segments: HighlightSegment[] = [];
  let cursor = 0;

  for (const token of ordered) {
    const start = Math.max(cursor, Math.min(token.range.start, bytes.length));
    const end = Math.max(start, Math.min(token.range.end, bytes.length));
    if (start > cursor) {
      segments.push(segment(bytes, "plain", cursor, start));
      cursor = start;
    }
    if (end > start) {
      segments.push(segment(bytes, token.kind, start, end));
      cursor = end;
    }
  }
  if (cursor < bytes.length) {
    segments.push(segment(bytes, "plain", cursor, bytes.length));
  }
  return segments;
}

export function tokenLexemes(
  source: string,
  tokens: readonly TokenSpan[],
  index = new SourceIndex(source),
): string[] {
  return tokens.map((token) => {
    const start = index.utf16Offset(token.range.start);
    const end = Math.max(start, index.utf16Offset(token.range.end));
    return source.slice(start, end);
  });
}

export function buildByteRail(
  source: string,
  diagnostics: readonly Diagnostic[],
  index = new SourceIndex(source),
): ByteRailMark[] {
  const marks = index.lines.map((position, line) => ({
    line: line + 1,
    offset: position.byte,
    label: position.byte.toString(16).toUpperCase().padStart(8, "0"),
    severity: null as Diagnostic["severity"] | null,
    diagnostics: [] as Diagnostic[],
  }));
  for (const diagnostic of diagnostics) {
    const offset = diagnostic.range.start;
    if (offset < 0 || offset > index.byteLength) continue;
    const mark = marks[index.lineAtByte(offset)]!;
    mark.diagnostics.push(diagnostic);
    if (mark.severity !== "error") mark.severity = diagnostic.severity;
  }
  return marks;
}

function segment(
  bytes: Uint8Array,
  kind: HighlightSegment["kind"],
  start: number,
  end: number,
): HighlightSegment {
  return {
    kind,
    text: decoder.decode(bytes.slice(start, end)),
    start,
    end,
  };
}
