import { describe, expect, it } from "vitest";
import { errorLine, errorMessage } from "../src/editor/mermaid";

// Mermaid 13 throws a MermaidError: the long message repeats the source, `shortMessage` and `line` say what matters.
const v13 = Object.assign(
  new Error("Error at line 2, column 8: Expected a node id, got the end of the text.\n2 |  A --> \n  |        ^\nExpected: a node id"),
  { name: "MermaidError", code: "SYNTAX", shortMessage: "Expected a node id, got the end of the text.", line: 2, column: 8 },
);

// Mermaid 12's parse errors carried everything in the message.
const v12 = new Error("Parse error on line 5:\n...A --> \n-----^\nExpecting 'NODE_STRING', got 'EOF'");

describe("Mermaid errors", () => {
  it("reads the short message and the line of a Mermaid 13 error", () => {
    expect(errorMessage(v13)).toBe("Expected a node id, got the end of the text.");
    expect(errorLine(v13)).toBe(2);
  });

  it("finds the line in the message when the error has no line of its own", () => {
    expect(errorLine(new Error("Error at line 7, column 1: Unknown diagram"))).toBe(7);
  });

  it("still reads a Mermaid 12 message", () => {
    expect(errorMessage(v12)).toBe("Parse error on line 5");
    expect(errorLine(v12)).toBe(5);
    expect(errorMessage(new Error("Parse error on line 3:\nx\nExpecting 'A', got 'MINUS'"))).toBe("Parse error on line 3 ('MINUS')");
  });

  it("has no line when Mermaid gives none", () => {
    expect(errorLine(new Error("No diagram type detected"))).toBeUndefined();
    expect(errorLine("oops")).toBeUndefined();
    expect(errorMessage(null)).toBe("");
  });
});
