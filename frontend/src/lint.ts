import { applyFixes, type Configuration } from "markdownlint";
import { lint } from "markdownlint/promise";

export interface Problem {
  /** One-based. */
  line: number;
  /** One-based, or 0 when the rule reports the whole line. */
  column: number;
  length: number;
  rule: string;
  description: string;
  detail: string;
}

// Line length is the one default rule that is noise in a prose editor, and a front matter "title:" next
// to a "# heading" is normal (the site generator shows one, the preview shows the other); everything
// else stays on. Tables are "compact" (| a | b |): left on "any", a fix could squeeze one to |a|b|.
const CONFIG: Configuration = { default: true, MD013: false, MD025: { front_matter_title: "" }, MD060: { style: "compact" } };

// What Fix leaves for the writer: MD014 rewrites the inside of code blocks and MD053 deletes link
// definitions. For the same reason it does not touch hard tabs in code (a Makefile needs them).
const FIX_CONFIG: Configuration = { ...CONFIG, MD010: { code_blocks: false }, MD014: false, MD053: false };

// One fix can uncover another, so Fix runs again until the text settles.
const MAX_FIX_PASSES = 5;

export async function lintMarkdown(text: string): Promise<Problem[]> {
  const result = await lint({ strings: { doc: text }, config: CONFIG });
  const errors = result["doc"] ?? [];
  return errors
    .map((e) => ({
      line: e.lineNumber,
      column: e.errorRange?.[0] ?? 0,
      length: e.errorRange?.[1] ?? 0,
      rule: e.ruleNames.join("/"),
      description: e.ruleDescription,
      detail: e.errorDetail ?? "",
    }))
    .sort((a, b) => a.line - b.line || a.column - b.column);
}

/** The text with every safe automatic fix applied; unchanged when there is nothing to fix. */
export async function fixMarkdown(text: string): Promise<string> {
  let fixed = text;
  for (let pass = 0; pass < MAX_FIX_PASSES; pass++) {
    const result = await lint({ strings: { doc: fixed }, config: FIX_CONFIG });
    const next = applyFixes(fixed, result["doc"] ?? []);
    if (next === fixed) break;
    fixed = next;
  }
  return fixed;
}

/**
 * Where the cursor at `pos` in `before` belongs in `after`. Fixes mostly move whitespace around, so it
 * goes after the same number of visible characters, then as far into the following space as it was.
 */
export function mapCursor(before: string, after: string, pos: number): number {
  const head = before.slice(0, pos);
  let visible = head.replace(/\s/g, "").length;
  let at = 0;
  while (visible > 0 && at < after.length) {
    if (!/\s/.test(after.charAt(at))) visible--;
    at++;
  }
  for (let i = head.trimEnd().length; i < head.length && after.charAt(at) === head.charAt(i); i++) at++;
  return at;
}
