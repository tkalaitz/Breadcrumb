/**
 * Google Docs' internal revision log, as returned by
 * GET /document/d/{id}/revisions/load?id={id}&start={a}&end={b}
 * Undocumented: see docs/spikes/google-docs-history.md. Everything here is parsed defensively.
 */

export interface DocsCommand {
  ty: string;
  [key: string]: unknown;
}

/** [command, timestampMs, userId, revision, sessionId, ...] */
export type ChangelogEntry = [DocsCommand, number, string, number, ...unknown[]];

export class DocsFormatError extends Error {
  override name = "DocsFormatError";
}

/** Parses a revisions/load response body (which starts with Google's `)]}'` guard). */
export function parseRevisionsResponse(body: string): { changelog: ChangelogEntry[] } {
  let json: unknown;
  try {
    json = JSON.parse(body.replace(/^\)\]\}'\s*/, ""));
  } catch {
    throw new DocsFormatError("Google Docs sent data that Breadcrumb did not expect. Try again in a moment.");
  }
  const changelog = (json as { changelog?: unknown }).changelog;
  if (!Array.isArray(changelog)) throw new DocsFormatError("Google Docs changed how it stores the edit history, so Breadcrumb cannot read it. Check for a Breadcrumb update. (No changelog.)");
  for (const entry of changelog) {
    if (!isEntry(entry)) throw new DocsFormatError("Google Docs changed how it stores the edit history, so Breadcrumb cannot read it. Check for a Breadcrumb update. (Unexpected entry.)");
  }
  return { changelog: changelog as ChangelogEntry[] };
}

function isEntry(e: unknown): e is ChangelogEntry {
  return (
    Array.isArray(e) &&
    typeof e[0] === "object" &&
    e[0] !== null &&
    typeof (e[0] as DocsCommand).ty === "string" &&
    typeof e[1] === "number" &&
    typeof e[3] === "number"
  );
}

/** The tab that holds everything written before a Doc had tabs (and the only tab of a Doc without tabs). */
export const MAIN_TAB = "t.0";

/**
 * Docs' internal text uses control characters for structure. Each maps to exactly one visible character,
 * so positions don't shift: soft line break (0x0b) and table start/end/row (0x10–0x12) become "\n",
 * a table cell (0x1c) becomes "\t", and anything else becomes a space.
 */
export function displayText(raw: string): string {
  return raw.replace(/[\u0000-\u0008\u000b-\u001f]/g, (ch) => {
    const code = ch.charCodeAt(0);
    if (code === 0x0b || (code >= 0x10 && code <= 0x12)) return "\n";
    return code === 0x1c ? "\t" : " ";
  });
}
