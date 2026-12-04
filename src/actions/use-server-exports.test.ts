import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Next.js refuses to build a "use server" file that exports anything but async functions (types are fine, they are erased).
 * tsc, eslint and the unit tests all miss it, so a stray `export const` only shows up as a failed deploy. This catches it first.
 */
function useServerFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...useServerFiles(p));
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)) {
      const head = readFileSync(p, "utf8").slice(0, 400);
      if (/^\s*(\/\/.*\n|\/\*[\s\S]*?\*\/\s*)*["']use server["']/.test(head)) out.push(p);
    }
  }
  return out;
}

describe('"use server" files', () => {
  const files = useServerFiles(join(process.cwd(), "src"));

  it("finds the action files", () => expect(files.length).toBeGreaterThan(5));

  for (const file of files) {
    it(`${file.replace(process.cwd() + "/", "")} exports only async functions (and types)`, () => {
      const bad = readFileSync(file, "utf8")
        .split("\n")
        .filter((l) => /^export\s+(const|let|var|class|enum|default|function\*?\s)/.test(l) || /^export\s+\{/.test(l));
      expect(bad).toEqual([]);
    });
  }
});
