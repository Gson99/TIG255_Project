import fs from "node:fs";
import path from "node:path";
import { AI_DIR } from "./config";

export const SKILL_NAMES = [
  "intervju-profil",
  "hemberedskapsanalys",
  "gruppplan",
  "krisovning",
  "skydd-och-platser",
  "vem-kan-vad",
  "bostadsanalys",
] as const;

export type SkillName = (typeof SKILL_NAMES)[number];

export function isSkillName(value: unknown): value is SkillName {
  return typeof value === "string" && (SKILL_NAMES as readonly string[]).includes(value);
}

/** Nyckelord per skill. Ord matchas som ordbörjan (efter gemener), fraser som delsträng. */
const NYCKELORD: Record<SkillName, string[]> = {
  "intervju-profil": ["intervju", "profil", "kom igång", "komma igång", "ställ frågor"],
  hemberedskapsanalys: ["brist", "analys", "checklista", "hur mycket", "räkna", "saknas", "saknar", "behöver vi", "kontanter", "liter"],
  gruppplan: ["gruppplan", "planen", "mötesplats", "reservmötesplats", "okej", "överenskommelse", "vem hör av sig", "kontaktschema"],
  krisovning: ["övning", "öva", "krisövning", "scenario", "träna", "öva på"],
  "skydd-och-platser": ["skyddsrum", "närmaste skydd", "karta", "kartan", "flyglarm", "skydd", "närmast", "fågelvägen", "avstånd", "vanliga platser", "tillhör"],
  "vem-kan-vad": ["vem kan", "vem har", "kunskap", "inventering", "granne", "grannar", "frivillig"],
  bostadsanalys: ["bostad", "planritning", "våningsplan", "lägenhet", "källare", "fönster", "bild", "foto"],
};

/** Enkel nyckelordsmatchning. Returnerar null om inget matchar. Vid lika poäng vinner första i SKILL_NAMES. */
export function chooseSkill(fraga: string): SkillName | null {
  const lower = fraga.toLowerCase();
  const ord = lower.match(/[\p{L}\p{N}]+/gu) ?? [];
  let best: SkillName | null = null;
  let bestScore = 0;
  for (const skill of SKILL_NAMES) {
    let score = 0;
    for (const kw of NYCKELORD[skill]) {
      const träff = kw.includes(" ") ? lower.includes(kw) : ord.some((o) => o.startsWith(kw));
      if (träff) score += 1;
    }
    if (score > bestScore) {
      best = skill;
      bestScore = score;
    }
  }
  return best;
}

function stripFrontmatter(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
}

export function loadSkillText(name: SkillName, dir: string = AI_DIR): string {
  const file = path.join(dir, "skills", name, "SKILL.md");
  return stripFrontmatter(fs.readFileSync(file, "utf8"));
}

export function loadBasePrompt(dir: string = AI_DIR): string {
  return fs.readFileSync(path.join(dir, "systemprompt.md"), "utf8").replace(/\r\n/g, "\n").trim();
}

