/**
 * Markdown rendering for assistant replies.
 *
 * The model answers in markdown — the system prompt asks it to present flight
 * options as a compact table — and the panel used to print that source text
 * verbatim, pipes and asterisks included. GFM is required, not optional: tables
 * are the whole point.
 *
 * Raw HTML is not enabled. react-markdown escapes it by default and there is no
 * rehype-raw here, so a model that emits a <script> tag renders it as text.
 */

import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "object" && "props" in node) {
    return textOf((node.props as { children?: ReactNode }).children);
  }
  return "";
}

/**
 * A cell of miles or dollars is still a number even when a model typed it, so
 * it gets tabular figures and right alignment. Deliberately conservative: a
 * cell like "AA 489 › AA 3083" keeps its natural left alignment.
 */
function numericCell(children: ReactNode): boolean {
  const text = textOf(children).trim();
  if (!text || !/\d/.test(text)) return false;
  return /^[\d\s,.+\-–—$€£%kKmM¢/:()]+$/.test(text);
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Wide option tables scroll inside their own frame rather than
          // pushing the chat column sideways.
          table: ({ children: cells }) => (
            <div className="md-table-scroll">
              <table>{cells}</table>
            </div>
          ),
          th: ({ children: cell, style }) => (
            <th
              style={style}
              className={numericCell(cell) ? "is-numeric" : undefined}
            >
              {cell}
            </th>
          ),
          td: ({ children: cell, style }) => (
            <td
              style={style}
              className={numericCell(cell) ? "is-numeric" : undefined}
            >
              {cell}
            </td>
          ),
          a: ({ children: label, href }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {label}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
