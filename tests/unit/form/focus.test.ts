import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []));

// An effect runs after the page was drawn. Focus moved there comes a moment
// late and takes it back from someone already pressing Tab, so it moves in a
// layout effect, or in the handler of what the person did.
// The answer to a dialog is the one exception: the dialog has the focus then.
const AFTER_A_DIALOG = "src/hooks/useFocusAfterDialog.ts";

it("no effect that runs after drawing moves focus, except after a dialog", () => {
  const late: string[] = [];
  for (const file of [...files("src/components"), ...files("src/hooks"), ...files("src/app")]) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && /(^|\.)useEffect$/.test(node.expression.getText()) && /\bfocus\(/.test(node.arguments[0].getText())) {
        late.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  expect(late.map((place) => place.split(":")[0])).toEqual([AFTER_A_DIALOG]);
});
