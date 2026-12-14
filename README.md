# Nära V5 – studentprototyp för hemberedskap

Nära är en kartcentrerad gruppapp för hemberedskap. Användaren väljer själv sin grupp (familj, närstående, grannar). Gruppen planerar tillsammans före en kris: vem gör vad, var man söker skydd, hur man säger "jag är okej" och var man träffas. Appen är ett universitetsprojekt (kursen TIG255, AI och design). Den är en **studentprototyp** och inte en officiell myndighetstjänst.

- **Demodata är fiktiv**: personer, hushåll och platser i demoläget är påhittade.
- **Undantaget är skyddsrummen i kartläget "Riktiga skyddsrum (MCF)"**. Dem hämtas från Myndigheten för civilt försvars (MCF) öppna data. Om MCF:s tjänst inte svarar visas tydligt markerad exempeldata i stället.

Fokus är FÖRE kris. Krisläget från tidigare versioner finns kvar.

## Vad appen innehåller

| Sida | Vad man gör där |
|---|---|
| Min beredskap | Intervju som bygger en profil, hemberedskapsanalys mot MCF:s checklistor, uppdrag (quests), gruppplan, bostadsanalys med valfria bilder, proaktiva tips. |
| Karta | Demoläge med fiktiva platser, och kartlagret "Riktiga skyddsrum (MCF)" med närmaste skyddsrum för gruppens platser. |
| Gemenskap | Vem kan vad i gruppen och bland grannar, samt hjälp i närområdet: frivilligt delande av resurser och kompetens, med hänvisning till MCF:s grannsamarbete. Grannarna är demodata. |
| Guide | Chatt med AI. Lägesväljaren visar vilket AI-läge som används. |
| Utskrift | Gruppens plan på papper, med telefonnummer. |

Gruppplanen (skydd, "jag är okej", kontakter, mötesplatser) finns i Min beredskap och på utskriftssidan. Delningen av "jag är okej" är simulerad i demoläget.

## Krav

- Node.js 20.12 eller nyare (servern använder `process.loadEnvFile`). Projektet är testat med Node 26.15.0.
- Internet för kartbakgrunden (OpenStreetMap) och för skyddsrumsdata från MCF.
- Ingen Python behövs. Projektet är TypeScript/React och har ingen `requirements.txt`. Installation sker med npm.

## Kom igång

```bash
npm install
```

| Kommando | Vad det gör |
|---|---|
| `npm run dev` | Startar bara frontend (Vite) på http://localhost:5173. AI-läget är då Simulerad AI om inte Ollama är igång. |
| `npm run server` | Startar backenden (Express) på http://127.0.0.1:8787. Port och adress styrs med `PORT` och `HOST` i miljön. |
| `npm run dev:all` | Startar frontend och backend tillsammans (`vite` + `server:watch`). |
| `npm run build` | Typkontroll av `src` och `server`, sedan produktionsbygge till `dist/`. |
| `npm run typecheck` | Bara typkontroll (`src` och `server`). |
| `npm test` | Kör alla tester en gång (vitest). Samma sak som `npx vitest run`. |

Starta med `npm run dev` för att prova appen utan någon nyckel. Vill du använda riktig Claude eller skyddsrumsdata via backenden startar du `npm run dev:all`.

### Exempel: första körningen

```bash
npm install
npm run dev:all
```

Öppna sedan http://localhost:5173 i webbläsaren och gå till fliken Guide.

## Riktig Claude (valfritt)

Backenden i `server/` anropar Claude via Anthropics Messages API. API-nyckeln läses bara på servern och når aldrig webbläsaren.

Så här anger du nyckeln:

1. Kopiera `.env.example` till `.env` i projektroten.
2. Fyll i `ANTHROPIC_API_KEY=...`.
3. Starta om backenden (`npm run server` eller `npm run dev:all`). `.env` läses bara när servern startar.

Du kan också sätta `ANTHROPIC_API_KEY` direkt i miljön. `.env` är gitignorerad och ska inte committas.

Inställningar (i `.env` eller miljön):

| Variabel | Standard | Betydelse |
|---|---|---|
| `ANTHROPIC_API_KEY` | (tom) | API-nyckel för Claude. Läses av servern. |
| `ANTHROPIC_AUTH_TOKEN` | (tom) | Alternativ till `ANTHROPIC_API_KEY`. Servern räknar den också som nyckel. |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Modell-id. Kan bytas utan kodändring. |
| `PORT` | `8787` | Port för backenden. |
| `HOST` | `127.0.0.1` | Adress som backenden binder till. Standarden gör att bara den egna datorn når servern. |

> **Viktigt – `PORT` och `HOST` för Vite-proxyn:** `vite.config.ts` läser `PORT` och `HOST` från miljön, inte från `.env`. Om du ändrar porten eller adressen, sätt variablerna i terminalen (eller i miljön) så att både backend och proxy får samma värden. Värden bara i `.env` påverkar backenden men inte proxyn.

> **Viktigt – `ant auth login` räcker inte:** servern kontrollerar bara `ANTHROPIC_API_KEY` och `ANTHROPIC_AUTH_TOKEN`. Om du bara är inloggad med `ant auth login` visar `/api/status` `claude: false`, och `/api/chat` och `/api/structured` svarar med `no_key`. Appen använder då Simulerad AI. Sätt en nyckel i `.env` för att använda Claude.

> **Obs:** Inga riktiga anrop mot Claude-API:t har gjorts under utvecklingen. Alla tester av backenden använder en mockad klient. Första körningen mot det riktiga API:t kan därför visa fel som inte syns i testerna. Det gäller också bildanalysen (bostad) och modell-fallbacken (server-side fallback, beta).

## De fyra AI-lägena

Lägesväljaren finns i fliken Guide. Det aktiva läget visas som en badge i rubriken.

| Läge | Vad det är | Krav |
|---|---|---|
| **Simulerad AI** | Förskrivna svar och regler. Standardläget. Alltid tillgängligt, så att appen går att demonstrera utan nyckel. | Inget |
| **Ollama** | Lokal språkmodell via Ollama. Behållen från tidigare version (V4). | Ollama igång, se nedan |
| **Claude (via server)** | Riktig Claude via backenden. Nytt i V5. | `ANTHROPIC_API_KEY` i backenden |
| **Claude i artifact (otestat)** | Använder `window.claude.complete` när appen körs som artifact. Visas bara om `window.claude` finns vid körning. | Ej testat, se nedan |

Så fungerar valet:
- Ditt val sparas i LocalStorage under nyckeln `nara-ai-mode`.
- Om det valda läget inte är tillgängligt används Simulerad AI.
- Om ett AI-anrop misslyckas visar appen Simulerad AI med en notis om att det inte gick att nå AI:n. Ett vägrat svar från Claude visas i stället som ett eget meddelande, utan påhittat svar.
- Alla AI-lägen går mot samma gränssnitt (`src/logic/ai/types.ts`), så språkmodellen kan bytas utan att UI:t ändras.

Artifact-läget är **otestat**. Det fanns ingen artifact-miljö under utvecklingen, så läget har aldrig körts.

## Ollama (lokal LLM, valfritt)

Appen fungerar helt utan AI. Vill du använda Ollama:

```bash
# PowerShell
$env:OLLAMA_ORIGINS="http://localhost:5173"; ollama serve
# bash
OLLAMA_ORIGINS=http://localhost:5173 ollama serve
```

Webbläsaren anropar Ollama direkt, så Ollama måste tillåta dev-serverns adress. Nyare Ollama-versioner tillåter `http://localhost:*` som standard. Om guiden säger "ingen AI är ansluten" startar du Ollama med kommandona ovan.

Modell: `OLLAMA_MODEL` i `src/config.ts` (standard `llama3.2:3b`). Om modellen inte finns installerad används första installerade modellen, och dess namn visas i guidens rubrik.

```bash
ollama pull llama3.2:3b
```

Mål- och planförslag via Ollama visas bara när läget Ollama är valt.

## Vad som är simulerat

Simulerat betyder att svaret kommer från regler och förskrivna texter, inte från en språkmodell.

- **Simulerad AI** är standardläget i Guiden.
- **Jag är okej-delning** i gruppen är en simulerad funktion i demoläget. Ingenting skickas till någon.
- **Intervju, analys, krisövning, vem-kan-vad och tips** fungerar med regler när inget AI-läge är valt eller när AI:n inte svarar.
- **Bostadsanalys**: utan Claude-läge görs vägledningen med regler utifrån formuläret (våningsplan, fönster, källare, bostadstyp). Bilderna tolkas inte, och appen visar en notis om det.
- **Skyddsrum**: om MCF inte svarar visas exempeldata, tydligt markerat i appen.
- **Demoläget** (kartlagret "Demoläge") visar fiktiva platser runt "Kvarteret Linden". Det är inte en verklig plats.

## Integritet

- All data sparas i webbläsarens LocalStorage (nyckel `nara-state-v1`). Inget sparas på en server.
- Känsliga uppgifter (hälsa, särskilda behov, medicin) sparas eller skickas till AI:n först efter samtycke. Utan samtycke tas de bort vid migrering av sparad data.
- Koordinater skickas aldrig till AI:n. AI:n får bara avstånd. Mötesplatser skickas som namn utan koordinater.
- Bilder i bostadsanalysen sparas inte. De finns bara i minnet medan sidan är öppen. De skickas till Claude bara i Claude-läget och först efter samtycke, och samtycket nollställs när bilderna ändras.
- I hjälp i närområdet visas inga exakta adresser. Ett resursnamn som ser ut som adress eller telefonnummer spärras av en enkel kontroll (en grov heuristik, den fångar inte allt).
- På sidan Min beredskap finns knappen **"Återställ demodata"** (återställer demodatan) och knappen **"Radera all data"** (tar bort all sparad data i webbläsaren).
- Ändringar som AI:n föreslår (profil, plan, uppgifter) genomförs först när användaren godkänner dem.

## Struktur

```
src/                 React-appen (Vite, TypeScript, Tailwind, react-leaflet)
  config.ts          Kartans startpunkt, måltal, Ollama- och skyddsrumsinställningar
  components/        UI-komponenter
  pages/             Sidor (Min beredskap, Karta, Gemenskap, Guide, Utskrift)
  logic/             Ren logik: mål, framsteg, analys, skyddsrum, bostad, gemenskap, AI-anrop
  logic/ai/          AI-lägen: simulerad, Ollama, Claude via server, artifact
  state/             App-state och LocalStorage-migrering
  data/              Statiskt innehåll (JSON)
server/              Backend (Express, TypeScript, körs med tsx)
  index.ts           HTTP-endpoints
  config.ts          Miljövariabler (modell, port, adress)
  claude.ts          Anrop till Claude, verktygsloop, strukturerad utdata, bilder
  schemas.ts         JSON-scheman för strukturerad utdata (en per uppgift)
  rag/               Kunskapsbasens bitar och sökning (BM25)
  shelters.ts        MCF-skyddsrum med 24 timmars cache
  tools.ts           Verktyg som Claude kan anropa
ai/                  Systemprompt och skills för Claude
  systemprompt.md    Basprompten som skickas med varje anrop
  skills/<namn>/SKILL.md   Sju skills: intervju-profil, hemberedskapsanalys,
                           gruppplan, krisovning, skydd-och-platser,
                           vem-kan-vad, bostadsanalys
kunskapsbas/         Underlag från MCF och Ready Together (bara delen "Från källan" indexeras)
docs/                Specifikation (V5-specifikation.md), API-anteckningar och MCF-underlag
DESIGN_LOG.md        Designbeslut, begränsningar och testresultat från tidigare versioner
AI-LOGG.md           Logg över vad som gjordes i V5, av vem och varför
```

## Backend-endpoints

Backenden lyssnar på `http://127.0.0.1:8787` (standard).

| Metod | Sökväg | Beskrivning |
|---|---|---|
| GET | `/api/status` | Om Claude är konfigurerat (`claude`), vilken modell (`model`) och varför inte (`reason`). |
| GET | `/api/shelters?bbox=väst,syd,öst,norr` | Skyddsrum från MCF för ett område. Svarar med `source: "mcf"` eller `"exempel"`. Cache i 24 timmar. |
| POST | `/api/chat` | Chatt med Claude. Svaret strömmas som SSE med händelserna `text`, `reset`, `done` och `error`. `reset` skickas vid modell-fallback och innehåller den text som fortfarande gäller; klienten nollställer då det som redan visats. Om webbläsaren kopplar ifrån avbryts anropet mot Claude. |
| POST | `/api/structured` | Strukturerad utdata som valideras mot JSON-schema. `task` är en av `profil`, `analys`, `plan`, `ovning-scenario`, `ovning`, `vem-kan-vad`, `bostad`. Bilder (fältet `bilder`, högst 3) tas bara emot för `bostad`. |

Fallbacken använder den serverbaserade fallback-funktionen i SDK:ns beta (`FALLBACK_BETA` i `server/config.ts`). Att den fungerar mot det riktiga API:t är ännu inte verifierat.

Exempel på en statusförfrågan:

```bash
curl http://127.0.0.1:8787/api/status
# {"claude":false,"model":"claude-opus-5-5","reason":"ANTHROPIC_API_KEY saknas på servern"}
```

## URL-hashar

Börja på en viss flik med en URL-hash:

| Hash | Sida |
|---|---|
| `#karta` | Karta |
| `#beredskap` | Min beredskap |
| `#gemenskap` | Gemenskap |
| `#guide` | Guide (AI) |
| `#utskrift` | Utskriftssida |

## Tester

```bash
npm test
```

Testerna körs med vitest och ligger bredvid koden (`*.test.ts`) i både `src/` och `server/`. De täcker bland annat profil, plan, analys, krisövning, vem-kan-vad, skyddsrum, AI-lägen (inkl. SSE-tolkning), migrering av sparad data, kunskapsbasens sökning, systemprompt, verktyg och skills i backenden, bostadsanalysens bildregler och vägledning, samt hjälp i närområdet. Backendens tester använder en mockad Claude-klient. Ingen riktig API-nyckel eller riktigt Claude-anrop krävs.

Kör också typkontrollen och bygget:

```bash
npm run typecheck
npm run build
```

## Dokumentation

- `AI-LOGG.md`: vad som gjordes i V5, vilka beslut gruppen bör bekräfta och vem (agent eller gruppen) som gjorde vad.
- `DESIGN_LOG.md`: designbeslut, begränsningar och testresultat.
- `docs/V5-specifikation.md`: kursens specifikation för V5.
- `docs/claude-api-anteckningar.md`: verifierade anteckningar om Claude API:t för projektet.
