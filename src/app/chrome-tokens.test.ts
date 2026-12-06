import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/** Glass must stay on shared floating chrome, not spread onto product data or forms. */
describe("D48 glass boundary", () => {
  it("permits glass classes only in shared chrome and never with muted/tint text", () => {
    const root = join(process.cwd(), "src"), violations: string[] = [];
    const allowed = /^components\/(?:ui\/(?:TopBar|BackLink|IconButton|PageShell|FormFooter|BottomSheet)\.tsx|(?:nav|shell)\/)/;
    let uses = 0;
    for (const path of readdirSync(root, { recursive: true, encoding: "utf8" }).filter(p => p.endsWith(".tsx") && !p.endsWith(".test.tsx"))) {
      const filename = join(root, path), name = relative(root, filename);
      const source = ts.createSourceFile(filename, readFileSync(filename, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visit = (node: ts.Node) => {
        if (ts.isJsxAttribute(node) && node.name.getText(source) === "className" && node.initializer) {
          const strings: string[] = [];
          const literals = (n: ts.Node) => { if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) strings.push(n.text); else ts.forEachChild(n, literals); };
          literals(node.initializer);
          const classes = strings.join(" ").split(/\s+/);
          if (classes.includes("glass")) {
            uses++;
            if (!allowed.test(name)) violations.push(`${name}: glass on a non-chrome component`);
            if (classes.includes("text-muted") || classes.includes("text-tint")) violations.push(`${name}: low-contrast text on glass`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect(uses).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });
});
