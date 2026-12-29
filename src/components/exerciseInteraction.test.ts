// Clicks in the exercise components (the SSR tests in exerciseReminderUi.test.ts only see the first render).
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState, ExerciseState } from "../types";
import { mount } from "./hooks.testkit";

const env = vi.hoisted(() => ({ state: undefined as any, mode: "server", runAiExercise: vi.fn(), getScenario: vi.fn() }));

vi.mock("react", async (original) => {
  const { hooks } = await import("./hooks.testkit");
  return { ...(await original<typeof import("react")>()), ...hooks };
});
vi.mock("../state/AppStateContext", () => ({
  useApp: () => ({
    state: env.state,
    update: (fn: (s: unknown) => unknown) => void (env.state = fn(env.state)),
    toggleQuest: () => {},
  }),
}));
vi.mock("../state/AiContext", () => ({ useAi: () => ({ mode: env.mode, adapter: { mode: env.mode } }) }));
vi.mock("../logic/exerciseRunner", () => ({ runAiExercise: env.runAiExercise, getScenario: env.getScenario }));
vi.mock("./ui/scrollBelowTabs", () => ({ scrollBelowTabs: () => {} }));
vi.mock("./InventoryField", () => ({ default: () => null }));

const { default: ExerciseSection } = await import("./ExerciseSection");
const { default: HouseSection } = await import("./HouseSection");
const { default: ExerciseReminderCard } = await import("./ExerciseReminderCard");
const { default: MiniExercise } = await import("./MiniExercise");
const { default: PlanExercise } = await import("./PlanExercise");

const NOW = new Date(2026, 11, 29, 12, 0);
const blobs: Blob[] = [];
let listeners: Map<string, () => void>;
let link: { href: string; download: string; click: ReturnType<typeof vi.fn> };

function setState(exercise: Partial<ExerciseState> = {}, patch: Partial<AppState> = {}) {
  env.state = { ...defaultState, inventory: { water: 9, food: 3 }, ...patch, exercise: { ...defaultState.exercise, ...exercise } };
}
const exercise = (): ExerciseState => env.state.exercise;
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  env.mode = "server";
  env.runAiExercise.mockReset();
  env.getScenario.mockReset();
  blobs.length = 0;
  link = { href: "", download: "", click: vi.fn() };
  listeners = new Map();
  const events = {
    addEventListener: (type: string, fn: () => void) => void listeners.set(type, fn),
    removeEventListener: (type: string) => void listeners.delete(type),
  };
  vi.stubGlobal("document", { createElement: () => link, visibilityState: "visible", ...events });
  vi.stubGlobal("window", { setTimeout, setInterval, clearInterval, ...events });
  vi.spyOn(URL, "createObjectURL").mockImplementation((b) => (blobs.push(b as Blob), "blob:test"));
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  setState();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ExerciseSection: en AI-analys räknas som övning", () => {
  const scenario = { id: "x", title: "Elavbrott", text: "Strömmen går.", questions: ["Vad gör ni?"], sources: [], origin: "rules" };
  const analysis = { goodPlanned: [], risks: [], missingResources: [], communicationProblems: [], improvements: [], newQuests: [] };
  const old: Partial<ExerciseState> = { lastDone: "2026-01-01", snoozedUntil: "2027-01-03", planned: { activity: "middag", at: "2026-12-28T18:00" } };

  async function answered() {
    env.getScenario.mockResolvedValue({ scenario });
    setState(old);
    const ui = mount(ExerciseSection);
    ui.fire(ui.all((n) => n.type === "button" && "aria-pressed" in n.props)[0], "onClick", {});
    await flush();
    ui.render();
    ui.fire(ui.one((n) => n.type === "textarea", "svarsfältet"), "onChange", { target: { value: "Vi tänder en ficklampa." } });
    return ui;
  }

  it("lyckad analys sätter lastDone, rensar snooze och passerad plan", async () => {
    env.runAiExercise.mockResolvedValue({ analysis, sources: [] });
    const ui = await answered();
    expect(exercise()).toMatchObject(old);
    ui.click("Analysera vårt svar");
    await flush();
    expect(exercise()).toEqual({ lastDone: "2026-12-29", snoozedUntil: null, everyMonths: 3, planned: null });
  });

  it("datumet tas när svaret kommer, även om det är efter midnatt", async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59));
    env.runAiExercise.mockImplementation(() => new Promise((r) => setTimeout(() => r({ analysis, sources: [] }), 5000)));
    const ui = await answered();
    ui.click("Analysera vårt svar");
    await vi.advanceTimersByTimeAsync(6000);
    expect(exercise().lastDone).toBe("2027-01-01");
  });

  it("fel från AI:n räknas inte", async () => {
    env.runAiExercise.mockResolvedValue({ analysis: null, sources: [], error: "AI:n kunde inte nås." });
    const ui = await answered();
    ui.click("Analysera vårt svar");
    await flush();
    expect(exercise()).toMatchObject(old);
  });

  it("att bara välja scenario och skriva räknas inte, och tomt svar går inte att skicka", async () => {
    const ui = await answered();
    ui.fire(ui.one((n) => n.type === "textarea", "svarsfältet"), "onChange", { target: { value: "   " } });
    expect(ui.button("Analysera vårt svar").props.disabled).toBe(true);
    expect(env.runAiExercise).not.toHaveBeenCalled();
    expect(exercise()).toMatchObject(old);
  });
});

describe("ExerciseReminderCard", () => {
  const card = () => {
    const onStart = vi.fn();
    const onLeave = vi.fn();
    return { onStart, onLeave, ui: mount(ExerciseReminderCard, { onStart, onLeave }) };
  };
  it("snooze: kvittens med fokus, sparat en vecka fram", () => {
    const { ui } = card();
    ui.click("Påminn om en vecka");
    expect(exercise().snoozedUntil).toBe("2027-01-05");
    const p = ui.one((n) => n.type === "p", "kvittensen");
    expect(ui.textOf(p)).toBe("Okej. Lampan påminner igen om en vecka.");
    expect(p.dom?.focused).toBe(1);
  });

  it("inget intervallval i kortet, men en väg till inställningen", () => {
    const onChangeInterval = vi.fn();
    const ui = mount(ExerciseReminderCard, { onStart: () => {}, onLeave: () => {}, onChangeInterval });
    expect(ui.all((n) => n.type === "select")).toHaveLength(0);
    ui.click("Ändra hur ofta");
    expect(onChangeInterval).toHaveBeenCalledOnce();
    expect(exercise()).toEqual(defaultState.exercise);
  });

  it("starta anropar onStart utan att ändra något", () => {
    const { ui, onStart } = card();
    ui.click("Gör en kort övning");
    expect(onStart).toHaveBeenCalledOnce();
    expect(exercise()).toEqual(defaultState.exercise);
  });

  it("passerad plan, Ja: räknas som övning", () => {
    setState({ planned: { activity: "middag", at: "2026-12-28T18:00" } });
    const { ui, onLeave } = card();
    ui.click("Ja");
    expect(exercise()).toMatchObject({ lastDone: "2026-12-28", planned: null });
    expect(onLeave).toHaveBeenCalledOnce();
    expect(ui.text()).toBe("Du övade igår.");
  });

  it("passerad plan, Inte än: planen tas bort och påminnelsen väntar en vecka", () => {
    setState({ lastDone: "2026-12-01", planned: { activity: "middag", at: "2026-12-28T18:00" } });
    const { ui, onLeave } = card();
    ui.click("Inte än");
    expect(exercise()).toEqual({ ...defaultState.exercise, lastDone: "2026-12-01", snoozedUntil: "2027-01-05" });
    expect(onLeave).toHaveBeenCalledOnce();
  });
});

describe("ExerciseSection: klar utan AI", () => {
  const scenario = { id: "x", title: "Elavbrott", text: "Strömmen går.", questions: ["Vad gör ni?"], sources: [], origin: "rules" };
  const write = (ui: ReturnType<typeof mount>, value: string) =>
    ui.fire(ui.one((n) => n.type === "textarea", "svarsfältet"), "onChange", { target: { value } });

  async function choose(ui: ReturnType<typeof mount>) {
    ui.fire(ui.all((n) => n.type === "button" && "aria-pressed" in n.props)[0], "onClick", {});
    await flush();
    ui.render();
  }

  beforeEach(() => void env.getScenario.mockResolvedValue({ scenario }));

  it("kräver ett svar, räknas, bekräftas och går inte att trycka två gånger", async () => {
    env.mode = "off";
    const ui = mount(ExerciseSection);
    await choose(ui);
    expect(ui.button("Jag är klar med övningen").props.disabled).toBe(true);
    write(ui, "Jag hämtar ficklampan.");
    ui.click("Jag är klar med övningen");
    expect(exercise().lastDone).toBe("2026-12-29");
    expect(ui.text()).toContain("Övningen är noterad.");
    expect(ui.has("Jag är klar med övningen")).toBe(false);
    expect(ui.one((n) => n.type === "p" && n.props.role === "status", "bekräftelsen").dom!.focused).toBe(1);
  });

  it("ett AI-svar efter att delen har försvunnit räknas inte", async () => {
    let answer: (value: unknown) => void = () => {};
    env.runAiExercise.mockImplementation(() => new Promise((r) => (answer = r)));
    let shown = true;
    const ui = mount(() => (shown ? createElement(ExerciseSection) : null));
    await choose(ui);
    write(ui, "Vi hämtar ficklampan.");
    ui.click("Analysera vårt svar");
    shown = false;
    ui.render();
    answer({ analysis: {}, sources: [] });
    await flush();
    expect(exercise()).toEqual(defaultState.exercise);
  });
});

describe("tillbaka i appen", () => {
  it("ritar om så att påminnelsen stämmer, utan att avbryta övningen, och städar lyssnarna", () => {
    setState({ lastDone: "2026-09-30" });
    let shown = true;
    const ui = mount(() => (shown ? createElement(HouseSection) : null));
    expect(ui.has("Gör en kort övning")).toBe(false);
    vi.setSystemTime(new Date(2026, 11, 30, 7, 0));
    listeners.get("visibilitychange")!();
    ui.render();
    ui.click("Gör en kort övning");
    ui.click("Det gick bra");
    listeners.get("focus")!();
    ui.render();
    expect(ui.text()).toContain("Steg 2 av 3");
    shown = false;
    ui.render();
    expect(listeners.size).toBe(0);
  });
});

describe("MiniExercise", () => {
  const start = () => {
    const onDone = vi.fn();
    const onClose = vi.fn();
    return { onDone, onClose, ui: mount(MiniExercise, { onDone, onClose }) };
  };

  it("onDone anropas en gång, först efter tredje svaret", () => {
    const { ui, onDone } = start();
    ui.click("Det gick bra");
    ui.click("Behöver fixas");
    expect(onDone).not.toHaveBeenCalled();
    ui.click("Det gick bra");
    expect(onDone).toHaveBeenCalledOnce();
    expect(ui.text()).toContain("Övningen är klar");
    expect(ui.text()).toContain("Det här kan fixas");
    expect(ui.text()).toContain("Planera en övning");
  });

  it("avbryt räknas inte", () => {
    const { ui, onDone, onClose } = start();
    ui.click("Det gick bra");
    ui.click("Avbryt övningen");
    expect(onClose).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("uppmätt tid visas i resultatet, även om klockan inte stoppats", () => {
    const { ui } = start();
    ui.click("Ta tid (frivilligt)");
    vi.advanceTimersByTime(12_000);
    for (let i = 0; i < 3; i++) ui.click("Det gick bra");
    expect(ui.text()).toContain("Tiden för första steget: 12 sekunder.");
    expect(vi.getTimerCount()).toBe(0);
    expect(exercise()).toEqual(defaultState.exercise);
  });

  it("utan tidtagning visas ingen tid", () => {
    const { ui } = start();
    for (let i = 0; i < 3; i++) ui.click("Det gick bra");
    expect(ui.text()).not.toContain("Tiden för");
  });

  it("fokus på rubriken vid start och vid resultat", () => {
    const { ui } = start();
    const focused = () => ui.one((n) => n.type === "h3" && "tabIndex" in n.props && ui.textOf(n) !== "Planera en övning", "rubriken").dom!.focused;
    expect(focused()).toBe(1);
    for (let i = 0; i < 3; i++) ui.click("Det gick bra");
    expect(focused()).toBe(2);
    expect(ui.text()).not.toContain("Det här kan fixas");
  });

  it("tidtagningen räknar och stannar, och försvinner efter första steget", () => {
    const { ui } = start();
    ui.click("Ta tid (frivilligt)");
    vi.advanceTimersByTime(1000);
    ui.render();
    expect(ui.text()).toContain("1 sekund");
    vi.advanceTimersByTime(1500);
    ui.click("Stoppa tidtagningen");
    expect(ui.text()).toContain("Det tog 2 sekunder.");
    ui.click("Det gick bra");
    expect(ui.has("Ta tid (frivilligt)")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("HouseSection: övningen i huset", () => {
  it("räknas först när alla steg är klara, och fokus går tillbaka till huvudknappen", () => {
    const ui = mount(HouseSection);
    ui.click("Gör en kort övning");
    ui.click("Det gick bra");
    ui.click("Det gick bra");
    expect(exercise().lastDone).toBeNull();
    ui.click("Behöver fixas");
    expect(exercise().lastDone).toBe("2026-12-29");
    ui.click("Stäng övningen");
    expect(ui.button("Släck strömmen").dom?.focused).toBe(1);
    expect(ui.text()).toContain("Du övade idag.");
  });

  it("avbruten övning lämnar påminnelsen kvar", () => {
    const ui = mount(HouseSection);
    ui.click("Gör en kort övning");
    ui.click("Avbryt övningen");
    expect(exercise()).toEqual(defaultState.exercise);
    expect(ui.has("Gör en kort övning")).toBe(true);
  });

  it("ingen påminnelse under den släckta veckan", () => {
    const ui = mount(HouseSection);
    ui.click("Släck strömmen");
    expect(ui.has("Gör en kort övning")).toBe(false);
    expect(ui.has("Påminn om en vecka")).toBe(false);
  });
});

describe("PlanExercise", () => {
  const set = (ui: ReturnType<typeof mount>, type: string, value: string) =>
    ui.fire(ui.one((n) => n.type === "input" && n.props.type === type, type), "onChange", { target: { value } });
  const submit = (ui: ReturnType<typeof mount>) => ui.fire(ui.one((n) => n.type === "form", "formuläret"), "onSubmit", { preventDefault() {} });
  const alert = (ui: ReturnType<typeof mount>) => ui.textOf(ui.one((n) => n.props.role === "alert", "felet"));
  const refused = () => {
    expect(link.click).not.toHaveBeenCalled();
    expect(exercise().planned).toBeNull();
  };

  it.each([
    ["date", "", "Välj både datum och tid."],
    ["time", "", "Välj både datum och tid."],
    ["date", "2026-12-28", "Den tiden har redan passerat. Välj en senare."],
  ])("%s = '%s' ger fel och ingen fil", (type, value, message) => {
    const ui = mount(PlanExercise);
    set(ui, type, value);
    submit(ui);
    expect(alert(ui)).toBe(message);
    refused();
  });

  it("exakt nu räknas som passerat, en minut senare går bra", () => {
    const ui = mount(PlanExercise);
    set(ui, "date", "2026-12-29");
    set(ui, "time", "12:00");
    submit(ui);
    refused();
    set(ui, "time", "12:01");
    submit(ui);
    expect(exercise().planned).toEqual({ activity: "middag", at: "2026-12-29T12:01" });
    expect(link.download).toBe("ovning-2026-12-29.ics");
  });

  // The field has a max, but browsers still let a year of up to six digits be typed.
  it.each(["20277-01-08", "275760-01-08"])("år med för många siffror (%s) avvisas", (date) => {
    const ui = mount(PlanExercise);
    set(ui, "date", date);
    submit(ui);
    refused();
  });

  it("filen innehåller inget ur appens data, och adressen släpps efter en minut", async () => {
    const secret = "HEMLIG-7f3a";
    setState({}, {
      profile: {
        ...defaultState.profile,
        members: [{ id: secret, name: `${secret} Andersson`, specialNeeds: secret, places: [{ kind: "hem", description: `${secret}gatan 4`, lat: 57.712345, lng: 11.945678 }] }],
        resources: secret,
        medicineNote: secret,
        existingPlans: secret,
      },
      householdPlan: secret,
      phoneBook: { x: { name: secret, phone: "070-1234567" } },
      plan: { ...defaultState.plan, meetingPlace: { name: secret } as never, papersLocation: secret },
      inventory: { water: 4711, food: 3 },
    });
    const ui = mount(PlanExercise);
    submit(ui);
    const ics = await blobs[0].text();
    expect(blobs[0].type).toBe("text/calendar;charset=utf-8");
    expect(ics).toContain("BEGIN:VEVENT");
    for (const s of [secret, "Andersson", "070-1234567", "57.71", "11.94", "4711"]) expect(ics).not.toContain(s);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(59_000);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });

  it("planera, ladda ner igen (samma UID) och ta bort, med fokus på rubriken", async () => {
    const ui = mount(PlanExercise);
    ui.fire(ui.one((n) => n.type === "select" && n.props.value === "middag", "övningen"), "onChange", { target: { value: "ficklampa" } });
    submit(ui);
    const heading = () => ui.one((n) => n.type === "h3", "rubriken").dom!.focused;
    expect(heading()).toBe(1);
    ui.click("Ladda ner igen");
    const uids = await Promise.all(blobs.map(async (b) => (await b.text()).match(/UID:.*/)![0]));
    expect(uids).toEqual(["UID:ovning-ficklampa-20270108T180000@nara", "UID:ovning-ficklampa-20270108T180000@nara"]);
    ui.click("Ta bort planen");
    expect(exercise().planned).toBeNull();
    expect(heading()).toBe(2);
  });
});
