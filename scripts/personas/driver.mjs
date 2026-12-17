// Webbläsarverktyg för persona-agenter: håller en egen webbläsarsession per persona (egen localStorage)
// och tar emot kommandon över HTTP från b.mjs.
// Starta:  npm run personas:driver   (port 7777, kräver att appen är igång)
// Styr:    node scripts/personas/b.mjs <session> <kommando> [argument]
// Kommandon: elements, click <nr>, fill <nr> <text>, press [tangent], select <nr> <text>,
//            scroll [up], top, text [max], screenshot, wait <s>, reload
import http from "node:http";
import { APP_URL as APP, OUT_DIR, launchBrowser, MOBILE } from "./browser.mjs";

const SHOTS = OUT_DIR;
const browser = await launchBrowser();
const sessions = new Map();

async function getSession(id) {
  if (!sessions.has(id)) {
    const ctx = await browser.newContext(MOBILE);
    const page = await ctx.newPage();
    const s = { page, n: 0, dialogs: [] };
    page.on("dialog", (d) => { s.dialogs.push(d.message()); d.accept(); });
    await page.goto(APP);
    await page.waitForTimeout(1500);
    sessions.set(id, s);
  }
  return sessions.get(id);
}

// Numrerar synliga interaktiva element så att agenten kan peka på dem med nummer.
async function elements(page) {
  return page.evaluate(() => {
    document.querySelectorAll("[data-agent-id]").forEach((e) => e.removeAttribute("data-agent-id"));
    const sel = "button, a[href], input, select, textarea, summary, [role=tab], [role=radio], [role=switch], label:has(input.sr-only)";
    const out = [];
    let i = 0;
    for (const e of document.querySelectorAll(sel)) {
      if (e.matches("input.sr-only")) continue; // nås via sin label
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(e).visibility === "hidden") continue;
      e.setAttribute("data-agent-id", String(++i));
      const inner = e.querySelector("input");
      const kind = e.tagName === "LABEL" ? `val${inner?.checked ? " [vald]" : ""}` : e.getAttribute("role") || e.tagName.toLowerCase() + (e.type && e.tagName === "INPUT" ? `:${e.type}` : "");
      let name = (e.getAttribute("aria-label") || e.innerText || e.placeholder || e.value || "").trim().replace(/\s+/g, " ").slice(0, 70);
      if (e.tagName === "INPUT" || e.tagName === "TEXTAREA") {
        const lab = e.labels?.[0]?.innerText?.trim().replace(/\s+/g, " ").slice(0, 50);
        name = `${lab ? lab + " " : ""}${e.placeholder ? `(${e.placeholder}) ` : ""}= "${e.value.slice(0, 40)}"${e.type === "checkbox" || e.type === "radio" ? (e.checked ? " [ikryssad]" : " [ej ikryssad]") : ""}`;
      }
      if (e.tagName === "SELECT") name = `${e.labels?.[0]?.innerText?.trim() ?? ""} = "${e.selectedOptions[0]?.text}" (val: ${[...e.options].map((o) => o.text).join(" / ")})`;
      const off = r.bottom < 0 || r.top > innerHeight ? " (utanför skärmen)" : "";
      out.push(`[${i}] ${kind}: ${name}${e.disabled ? " (inaktiv)" : ""}${off}`);
    }
    return out.join("\n");
  });
}

async function run(id, cmd, args) {
  const s = await getSession(id);
  const { page } = s;
  const el = (n) => page.locator(`[data-agent-id="${n}"]`);
  const settle = () => page.waitForTimeout(700);
  switch (cmd) {
    case "elements": return await elements(page);
    case "text": {
      const t = await page.locator("main").innerText();
      return t.replace(/\n{3,}/g, "\n\n").slice(0, Number(args[0]) || 4000);
    }
    case "screenshot": {
      const f = `${SHOTS}${id}-${String(++s.n).padStart(2, "0")}.png`;
      await page.screenshot({ path: f });
      return `Sparad: ${f}`;
    }
    case "click": await el(args[0]).click({ timeout: 5000 }); await settle(); break;
    case "fill": await el(args[0]).fill(args.slice(1).join(" "), { timeout: 5000 }); await settle(); break;
    case "press": await page.keyboard.press(args[0] || "Enter"); await settle(); break;
    case "select": await el(args[0]).selectOption({ label: args.slice(1).join(" ") }, { timeout: 5000 }); await settle(); break;
    case "scroll": await page.locator("main").evaluate((m, d) => m.scrollBy(0, d), (args[0] === "up" ? -1 : 1) * 600); await settle(); break;
    case "top": await page.locator("main").evaluate((m) => m.scrollTo(0, 0)); break;
    case "wait": await page.waitForTimeout(Math.min(Number(args[0]) || 5, 60) * 1000); break;
    case "reload": await page.reload(); await page.waitForTimeout(1500); break;
    default: throw new Error(`Okänt kommando: ${cmd}`);
  }
  const d = s.dialogs.splice(0);
  return `ok${d.length ? `\nDialog visades och godkändes: "${d.join('", "')}"` : ""}`;
}

http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  try {
    const { session, cmd, args } = JSON.parse(body);
    res.end(String(await run(session, cmd, args ?? [])));
  } catch (e) {
    res.statusCode = 400;
    res.end(`FEL: ${e.message.split("\n")[0]}\nTips: kör "elements" igen, numren ändras när sidan ändras.`);
  }
}).listen(7777, "127.0.0.1", () => console.log("driver redo på 7777"));
