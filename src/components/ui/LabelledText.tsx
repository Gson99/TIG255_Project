import type { ReactNode } from "react";
import { parseLabels, type LabelName } from "../../logic/ai/labels";
import AiTag from "./AiTag";
import SourceTag from "./SourceTag";

const OTHER_STYLES: Record<"Ready Together" | "Din grupp", string> = {
  "Ready Together": "bg-amber-50 text-amber-900 border-amber-200",
  "Din grupp": "bg-sand-100 text-ink border-sand-300",
};

function LabelTag({ label }: { label: LabelName }) {
  if (label === "MCF") return <SourceTag source="mcf" />;
  if (label === "AI-förslag") return <AiTag label="AI-förslag" />;
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${OTHER_STYLES[label]}`}>{label}</span>
  );
}

/** **fet** text and source labels inside one line. */
function Inline({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  text.split(/(\*\*[^*]+\*\*)/g).forEach((chunk, i) => {
    const bold = /^\*\*[^*]+\*\*$/.test(chunk);
    const inner = bold ? chunk.slice(2, -2) : chunk;
    const segs = parseLabels(inner).map((seg, j) =>
      seg.type === "text" ? <span key={`${i}-${j}`}>{seg.text}</span> : <LabelTag key={`${i}-${j}`} label={seg.label} />,
    );
    parts.push(bold ? <strong key={i}>{segs}</strong> : segs);
  });
  return <>{parts}</>;
}

type Block = { kind: "p" | "h"; lines: string[] } | { kind: "ul" | "ol"; items: string[] };

/** Splits the AI's markdown into paragraphs, headings and lists. Anything else stays plain text. */
export function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(line);
    const last = blocks[blocks.length - 1];
    if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const item = (bullet ?? numbered)![1];
      if (last && last.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
    } else if (heading) {
      blocks.push({ kind: "h", lines: [heading[1]] });
    } else if (!line.trim()) {
      // Paragraph break. Not after a list item, so "1. a", "", "2. b" stays one numbered list.
      if (last && !("items" in last)) blocks.push({ kind: "p", lines: [] });
    } else if (last && last.kind === "p" && last.lines.length > 0) {
      last.lines.push(line);
    } else {
      blocks.push({ kind: "p", lines: [line] });
    }
  }
  return blocks.filter((b) => ("items" in b ? b.items.length > 0 : b.lines.length > 0));
}

/**
 * Shows answer text from the AI: **fet** text, lists and headings are rendered (no raw markdown), and
 * [MCF], [Ready Together], [Din grupp] and [AI-förslag] become small tags.
 */
export default function LabelledText({ text }: { text: string }) {
  return (
    <div className="space-y-2">
      {toBlocks(text).map((b, i) => {
        if ("items" in b) {
          const List = b.kind;
          return (
            <List key={i} className={`space-y-1 pl-5 ${b.kind === "ul" ? "list-disc" : "list-decimal"}`}>
              {b.items.map((item, j) => (
                <li key={j}>
                  <Inline text={item} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={i} className={b.kind === "h" ? "font-semibold" : "whitespace-pre-wrap"}>
            <Inline text={b.lines.join("\n")} />
          </p>
        );
      })}
    </div>
  );
}
