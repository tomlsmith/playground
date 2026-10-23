import { describe, expect, it } from "vitest";
import { SourceIndex } from "../src/source-index";

describe("source position index", () => {
  it("reports editor lines for lone CR without changing raw byte offsets", () => {
    const index = new SourceIndex("a=1\rb=2");
    expect(index.editorCursor(4)).toEqual({ byte: 4, line: 2, column: 1 });
    expect(index.editorOffset(4)).toBe(4);
    expect(index.editorCursor(7)).toEqual({ byte: 7, line: 2, column: 4 });
  });

  it("keeps raw UTF-8 positions while projecting CRLF onto CodeMirror's LF document", () => {
    const lines = ["😀é", "名字"];
    const source = `${lines.join("\r\n")}\r\n`;
    const index = new SourceIndex(source);
    let byte = 0;
    let editor = 0;
    for (const [lineIndex, line] of lines.entries()) {
      let column = 1;
      for (const character of line) {
        expect(index.editorOffset(byte)).toBe(editor);
        expect(index.editorCursor(editor)).toEqual({ byte, line: lineIndex + 1, column });
        byte += new TextEncoder().encode(character).length;
        editor += character.length;
        column += 1;
      }
      expect(index.editorOffset(byte)).toBe(editor);
      expect(index.editorOffset(byte + 1)).toBe(editor);
      byte += 2;
      editor += 1;
    }
    expect(index.editorOffset(byte)).toBe(editor);
    expect(index.editorCursor(editor)).toEqual({ byte, line: 3, column: 1 });
    expect(index.utf16Offset(byte)).toBe(source.length);
  });

  it("maps UTF-8, UTF-16 and scalar columns across checkpoints and newlines", () => {
    const source = `${"a😀é值".repeat(70)}\n${"😀é".repeat(70)}\n`;
    const index = new SourceIndex(source);
    let utf16 = 0;
    let byte = 0;
    let line = 1;
    let column = 1;
    for (const character of source) {
      expect(index.utf16Offset(byte)).toBe(utf16);
      expect(index.byteOffset(utf16)).toBe(byte);
      expect(index.cursor(utf16)).toEqual({ byte, line, column });
      utf16 += character.length;
      byte += new TextEncoder().encode(character).length;
      if (character === "\n") { line += 1; column = 1; } else column += 1;
    }
    expect(index.cursor(source.length)).toEqual({ byte, line, column });
    expect(index.utf16Offset(byte + 20)).toBe(source.length);
    expect(index.utf16Offset(-1)).toBe(0);
    expect(index.utf16Offset(2)).toBe(1);
  });
});
