import { describe, expect, it } from "vitest";
import { defaultState, emptyPlan } from "../state/defaultState";
import { migrateState } from "../state/migrate";
import type { AppState, GroupPlan } from "../types";
import { applyProposal } from "./proposals";
import { AGREEMENT_SUGGESTION, applyPlanChanges, parseAiPlan, placeFromName, planGaps, toAiPlan } from "./plan";

const fullPlan: GroupPlan = {
  shelterAgreement: AGREEMENT_SUGGESTION,
  okayHow: "Vi trycker på Jag är okej.",
  networkDown: "Vi lyssnar på radio.",
  contacts: [
    { who: "Anna", contacts: "Erik", when: "kl. 18" },
    { who: "Erik", contacts: "Anna", when: "kl. 18" },
  ],
  meetingPlace: placeFromName("Gården"),
  backupPlace: placeFromName("Föreningslokalen"),
  ifMeetingUnreachable: "Vi går till reservplatsen.",
  responsibilities: [{ person: "Anna", task: "vatten" }],
  papersLocation: "I lådan i hallen",
};

const ids = (plan: GroupPlan, names: string[] = []) => planGaps(plan, names).map((g) => g.id);

describe("planGaps", () => {
  it("hittar alla luckor i en tom plan, viktigast först", () => {
    const gaps = planGaps(emptyPlan);
    expect(gaps.map((g) => g.id)).toEqual(
      expect.arrayContaining(["agreement", "contacts", "meeting", "backup", "network", "responsible", "okay", "papers"]),
    );
    const priorities = gaps.map((g) => g.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => a - b));
    expect(gaps[0].id).toBe("agreement");
  });

  it("ger inga luckor i en komplett plan", () => {
    expect(planGaps(fullPlan, ["Anna", "Erik"])).toEqual([]);
  });

  it("påminner om saknad reservmötesplats och saknat 'vem hör av sig till vem'", () => {
    const plan: GroupPlan = { ...fullPlan, backupPlace: null, contacts: [] };
    const gaps = planGaps(plan);
    const backup = gaps.find((g) => g.id === "backup");
    expect(backup?.source).toBe("Ready Together");
    expect(backup?.mapPlace).toBe("backup");
    expect(gaps.some((g) => g.id === "contacts")).toBe(true);
  });

  it("ser om en gruppmedlem saknas i kontaktschemat och om tid saknas", () => {
    const plan: GroupPlan = { ...fullPlan, contacts: [{ who: "Anna", contacts: "Erik", when: "" }] };
    const gaps = planGaps(plan, ["Anna", "Erik", "morfar"]);
    expect(gaps.map((g) => g.id)).toEqual(expect.arrayContaining(["times", "members-contact"]));
    expect(gaps.find((g) => g.id === "members-contact")?.title).toContain("morfar");
  });

  it("ser om mötesplats och reservmötesplats är samma, och om ansvar är ofullständigt", () => {
    const same = { ...fullPlan, backupPlace: fullPlan.meetingPlace };
    expect(ids(same)).toContain("same-place");
    const incomplete = { ...fullPlan, responsibilities: [{ person: "", task: "vatten" }] };
    expect(ids(incomplete)).toContain("responsible-incomplete");
    const none = { ...fullPlan, responsibilities: [] };
    expect(ids(none)).toContain("responsible");
  });

  it("frågar vad ni gör om mötesplatsen inte går att nå", () => {
    expect(ids({ ...fullPlan, ifMeetingUnreachable: "" })).toContain("unreachable");
  });

  it("märker gruppens överenskommelse som AI-förslag och påstår aldrig att något är säkert", () => {
    const g = planGaps(emptyPlan).find((x) => x.id === "agreement");
    expect(g?.source).toBe("AI-förslag");
    expect(g?.suggestion).toContain("Vid flyglarm går vi var och en till närmaste skydd. Vi letar inte efter varandra.");
    for (const gap of planGaps(emptyPlan)) {
      expect(JSON.stringify(gap)).not.toMatch(/är (garanterat )?säker|blir säker|helt säker/i);
    }
  });

  it("förslagen kan godkännas som planändringar", () => {
    const g = planGaps(emptyPlan).find((x) => x.id === "agreement");
    const r = applyPlanChanges(defaultState, g?.patch);
    expect(r.state.plan.shelterAgreement).toBe(AGREEMENT_SUGGESTION);
    const net = planGaps(emptyPlan).find((x) => x.id === "network");
    expect(applyPlanChanges(defaultState, net?.patch).state.plan.networkDown).not.toBe("");
  });
});

describe("migrering av planen", () => {
  it("ger tom plan åt data från före gruppplanen och behåller den gamla texten", () => {
    const s = migrateState({ version: 2, household: {}, householdPlan: "Vi ses vid Torget", consent: { sensitive: false, asked: false } });
    expect(s.plan).toEqual(emptyPlan);
    expect(s.householdPlan).toBe("Vi ses vid Torget");
    expect(s.okay).toEqual({ me: null, members: {} });
    expect(s.phoneBook).toEqual({});
  });

  it("flyttar upp version 1 med plan, okej-status och telefonbok på plats", () => {
    const s = migrateState({ version: 1, household: { adults: 2 }, householdPlan: "Gammal" });
    expect(s.version).toBe(2);
    expect(s.plan).toEqual(emptyPlan);
    expect(s.householdPlan).toBe("Gammal");
  });

  it("städar en trasig sparad plan", () => {
    const s = migrateState({
      version: 2,
      plan: {
        shelterAgreement: 5,
        okayHow: "Knappen",
        contacts: [{ who: "Anna", contacts: "Erik", when: 3 }, "fel"],
        meetingPlace: { name: "Gården", placeId: "loc-garden", lat: 57.699, lng: 11.9546 },
        backupPlace: { name: "" },
        responsibilities: "nej",
      },
      okay: { me: 7, members: { a: "2026-12-14T10:00:00.000Z", b: 3 } },
      phoneBook: { familj: { name: "Mamma", phone: "012" }, fel: 5 },
    });
    expect(s.plan.shelterAgreement).toBe("");
    expect(s.plan.okayHow).toBe("Knappen");
    expect(s.plan.contacts).toEqual([{ who: "Anna", contacts: "Erik", when: "" }]);
    expect(s.plan.meetingPlace?.placeId).toBe("loc-garden");
    expect(s.plan.backupPlace).toBeNull();
    expect(s.plan.responsibilities).toEqual([]);
    expect(s.okay).toEqual({ me: null, members: { a: "2026-12-14T10:00:00.000Z" } });
    expect(s.phoneBook).toEqual({ familj: { name: "Mamma", phone: "012" } });
  });

  it("behåller en fullständig plan oförändrad", () => {
    const s = migrateState({ ...defaultState, plan: fullPlan });
    expect(s.plan).toEqual(fullPlan);
  });
});

describe("uppdatera_plan: godkänd ändring mergas in", () => {
  const base: AppState = { ...defaultState, plan: { ...emptyPlan, okayHow: "Eget sätt" } };

  it("fyller i fält, kopplar kända platser till kartan och lägger till listor", () => {
    const r = applyPlanChanges(base, {
      skydd_vid_flyglarm: AGREEMENT_SUGGESTION,
      jag_ar_okej: { sa_gor_vi: "Ska skrivas över", om_natet_ar_nere: "Radio" },
      kontaktschema: [{ vem: "Anna", kontaktar: "Erik", nar: "kl. 18" }],
      motesplats: "Gården",
      reservmotesplats: "En park långt bort",
      ansvar: [{ person: "Erik", uppgift: "radio" }],
      viktiga_papper: "I lådan",
      luckor: ["ignoreras"],
    });
    const p = r.state.plan;
    expect(p.shelterAgreement).toBe(AGREEMENT_SUGGESTION);
    expect(p.okayHow).toBe("Ska skrivas över");
    expect(p.networkDown).toBe("Radio");
    expect(p.contacts).toEqual([{ who: "Anna", contacts: "Erik", when: "kl. 18" }]);
    expect(p.meetingPlace).toMatchObject({ name: "Gården", placeId: "loc-garden" });
    expect(typeof p.meetingPlace?.lat).toBe("number");
    expect(p.backupPlace).toEqual({ name: "En park långt bort" });
    expect(p.responsibilities).toEqual([{ person: "Erik", task: "radio" }]);
    expect(p.papersLocation).toBe("I lådan");
    expect(r.applied.length).toBeGreaterThan(5);
  });

  it("lägger inte till samma rad två gånger och ändrar inget om inget är nytt", () => {
    const input = { kontaktschema: [{ vem: "Anna", kontaktar: "Erik", nar: "kl. 18" }], ansvar: [{ person: "Erik", uppgift: "radio" }] };
    const once = applyPlanChanges(base, input).state;
    const twice = applyPlanChanges(once, input);
    expect(twice.state).toBe(once);
    expect(twice.applied).toEqual([]);
  });

  it("keepExisting fyller bara tomma fält", () => {
    const r = applyPlanChanges(base, { jag_ar_okej: { sa_gor_vi: "Claudes sätt", om_natet_ar_nere: "Radio" } }, { keepExisting: true });
    expect(r.state.plan.okayHow).toBe("Eget sätt");
    expect(r.state.plan.networkDown).toBe("Radio");
  });

  it("tar emot ändringarna som JSON-text och struntar i skräp", () => {
    const r = applyPlanChanges(base, '{"motesplats":"Torget"}');
    expect(r.state.plan.meetingPlace).toEqual({ name: "Torget" });
    expect(applyPlanChanges(base, "inte json").state).toBe(base);
    expect(applyPlanChanges(base, [1]).state).toBe(base);
  });

  it("går att godkänna som förslag från chatten (applyProposal)", () => {
    const r = applyProposal(base, { id: "forslag-1", tool: "uppdatera_plan", input: { andringar: { reservmotesplats: "Föreningslokalen" } } });
    expect(r.state.plan.backupPlace).toMatchObject({ name: "Föreningslokalen", placeId: "loc-foreningslokalen" });
    expect(r.lines).toEqual(["Reservmötesplats: Föreningslokalen"]);
  });
});

describe("planen till och från Claude", () => {
  it("toAiPlan använder schemats fältnamn", () => {
    const ai = toAiPlan(fullPlan);
    expect(ai.motesplats).toBe("Gården");
    expect(ai.kontaktschema).toEqual([
      { vem: "Anna", kontaktar: "Erik", nar: "kl. 18" },
      { vem: "Erik", kontaktar: "Anna", nar: "kl. 18" },
    ]);
  });

  const valid = {
    skydd_vid_flyglarm: "",
    jag_ar_okej: { sa_gor_vi: "", om_natet_ar_nere: "" },
    kontaktschema: [{ vem: "A", kontaktar: "B", nar: "18" }],
    motesplats: "Gården",
    reservmotesplats: "",
    om_motesplats_ej_nas: "",
    ansvar: [],
    viktiga_papper: "",
    luckor: ["Reservmötesplats saknas"],
    forslag: ["Välj en"],
  };

  it("godkänner rätt format och avvisar fel format", () => {
    const ok = parseAiPlan(valid);
    expect(ok?.gaps).toEqual(["Reservmötesplats saknas"]);
    expect(ok?.changes).not.toHaveProperty("luckor");
    expect(parseAiPlan({ ...valid, luckor: "nej" })).toBeNull();
    expect(parseAiPlan({ ...valid, kontaktschema: [{ vem: 1 }] })).toBeNull();
    expect(parseAiPlan(null)).toBeNull();
  });
});
