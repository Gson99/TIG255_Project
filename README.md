# Nära – Community Preparedness Prototype

University design project (TIG255). A mobile-first web app that shows how
households and neighbours in Sweden can prepare for crises together.
**All places and people in the app are fictional demo data.**

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
```

Requires Node 20+. The map loads tiles from OpenStreetMap, so it needs internet.

Start on a specific tab with a URL hash: `#karta`, `#beredskap`, `#gemenskap`, `#guide`, `#utskrift`.
State is saved in LocalStorage (`nara-state-v1`). Use "Återställ demodata" at the bottom of Min beredskap to reset.

## Ollama (phase 4, optional)

The app works fully without AI: the Guide then runs as a clearly labelled simulated guide, and the AI buttons are hidden.

To enable AI, run Ollama locally. The app calls it directly from the browser, so Ollama must allow the dev server origin.
Recent Ollama versions allow `http://localhost:*` by default. If the guide says "ingen AI är ansluten", start Ollama like this:

```bash
# PowerShell
$env:OLLAMA_ORIGINS="http://localhost:5173"; ollama serve
# bash
OLLAMA_ORIGINS=http://localhost:5173 ollama serve
```

Model: `OLLAMA_MODEL` in `src/config.ts` (default `llama3.2:3b`). If that model is not installed, the app uses the first
installed model and shows its name in the Guide header. A small model is recommended for the live demo:

```bash
ollama pull llama3.2:3b
```

## Structure

- `src/config.ts` – map position, target numbers, Ollama settings
- `src/data/` – static JSON content (places, quests, community, MCF knowledge)
- `src/logic/` – pure functions that derive markers, targets and progress
- `src/state/` – app state and LocalStorage persistence
- `src/components/`, `src/pages/` – UI
- `docs/mcf-underlag.txt` – the team's MCF notes (source for MCF content)
- `DESIGN_LOG.md` – design decisions, limitations and test results
