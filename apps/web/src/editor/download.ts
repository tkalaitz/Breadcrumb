import type { Editor } from "@tiptap/core";
import { project } from "../capture/projection";

function slug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "draft";
}

function save(filename: string, type: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function downloadText(editor: Editor, title: string): void {
  save(`${slug(title)}.txt`, "text/plain;charset=utf-8", `${project(editor.state.doc).text}\n`);
}

/** A self-contained HTML copy that opens in any browser and imports into Word or Google Docs. */
export function downloadHtml(editor: Editor, title: string): void {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
  body { max-width: 42rem; margin: 3rem auto; padding: 0 1rem; font: 1.1rem/1.7 Georgia, serif; color: #1c1b19; }
  h1, h2, h3 { font-family: system-ui, sans-serif; line-height: 1.25; }
  blockquote { margin-left: 0; padding-left: 1rem; border-left: 3px solid #ccc; color: #555; }
  table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #ccc; padding: .4rem .6rem; vertical-align: top; }
  mark { background: #fdf0b8; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
${editor.getHTML()}
</body>
</html>
`;
  save(`${slug(title)}.html`, "text/html;charset=utf-8", html);
}
