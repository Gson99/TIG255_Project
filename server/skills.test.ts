import { describe, expect, it } from "vitest";
import { chooseSkill, loadBasePrompt, loadSkillText, SKILL_NAMES } from "./skills";

describe("chooseSkill", () => {
  it.each([
    ["Kan vi göra en övning med strömavbrott?", "krisovning"],
    ["Var ligger närmaste skyddsrum?", "skydd-och-platser"],
    ["Hur långt är det till närmaste skydd från Annas jobb?", "skydd-och-platser"],
    ["Vilket skyddsrum tillhör vi?", "skydd-och-platser"],
    ["Hur långt är det fågelvägen från våra vanliga platser?", "skydd-och-platser"],
    ["Hur mycket vatten behöver vi? Vad saknas hos oss?", "hemberedskapsanalys"],
    ["Vi behöver en reservmötesplats i planen", "gruppplan"],
    ["Vem kan första hjälpen bland grannarna?", "vem-kan-vad"],
    ["Jag har en planritning över lägenheten", "bostadsanalys"],
    ["Ställ frågor så vi kan skapa vår profil", "intervju-profil"],
  ])("%s -> %s", (fraga, förväntad) => {
    expect(chooseSkill(fraga)).toBe(förväntad);
  });

  it("returnerar null när inget matchar", () => {
    expect(chooseSkill("Hej, hur mår du?")).toBeNull();
    expect(chooseSkill("")).toBeNull();
  });
});

describe("skillfiler", () => {
  it("finns för alla sju och saknar frontmatter i texten", () => {
    expect(SKILL_NAMES).toHaveLength(7);
    for (const name of SKILL_NAMES) {
      const text = loadSkillText(name);
      expect(text.startsWith(`# Skill: ${name}`)).toBe(true);
      expect(text).toContain("## Syfte");
      expect(text).toContain("## Utdata");
    }
  });

  it("bas-systemprompten laddas", () => {
    expect(loadBasePrompt().startsWith("Du är AI-guiden i Nära")).toBe(true);
  });
});
