# Claude API – verifierade anteckningar för Nära (TypeScript)

Källa: claude-api-skillen i Claude Code (läst 2026-12-14). Gissa inte metodnamn utöver det som står här.

## Paket och klient
- `npm install @anthropic-ai/sdk` (endast i backend, aldrig i webbläsaren).
- `import Anthropic from "@anthropic-ai/sdk"; const client = new Anthropic();` läser `ANTHROPIC_API_KEY` (eller `ant auth login`-profil).
- ESM: `__dirname` finns inte. Använd `path.dirname(fileURLToPath(import.meta.url))`.

## Modell och tänkande
- Modell: `claude-opus-5-5` (lägg i config/env, t.ex. `CLAUDE_MODEL`).
- Utelämna `thinking` (adaptivt tänkande körs alltid). `{type:"disabled"}` och `budget_tokens` ger 400.
- `output_config: { effort: "low" | "medium" | ... }`. Standard på Opus 5.5 är `medium` – sätt uttryckligen.
- Ingen prefill (sista meddelandet får inte vara assistant) – ger 400.
- Inga `temperature`/`top_p`/`top_k` – ger 400.
- `max_tokens`: ~16000 utan streaming, ~64000 med streaming.

## Refusal-fallback (server-side)
- Kräver beta-endpointen: `client.beta.messages.create(...)` / `client.beta.messages.stream(...)` med
  `betas: ["server-side-fallback-2026-07-01"]` och `fallbacks: "default"`.
- Använd då beta-typer: `Anthropic.Beta.BetaMessageParam`, `Anthropic.Beta.BetaMessage`, `Anthropic.Beta.BetaTool` osv.
- Svaret kan innehålla block med `type === "fallback"` (`block.from.model`, `block.to.model`). Skicka tillbaka hela `content` i historiken.
- `stop_reason === "refusal"` på slutsvaret = hela kedjan vägrade. `stop_details` (category, explanation) finns bara då.

## stop_reason – kontrollera alltid först
`end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn`, `refusal`.
Kör aldrig verktyg om stop_reason är `refusal` eller `max_tokens`.

## Verktyg
- `tool_choice` får bara vara `auto` (standard) eller `none`. `any`/`tool` ger 400 på Opus 5.5. Styr med instruktioner.
- `strict: true` på verktygsdefinitionen (bredvid name/description/input_schema). Schemat måste ha `additionalProperties: false` och `required` med alla fält.
- Manuell loop:
  1. anropa, 2. om stop_reason är `tool_use`: lägg `{role:"assistant", content: response.content}` i messages,
  3. kör alla `tool_use`-block, 4. skicka ALLA `tool_result` i ETT user-meddelande:
     `{type:"tool_result", tool_use_id: block.id, content: "<sträng>", is_error?: true}`,
  5. upprepa tills `end_turn`. Hantera `pause_turn` genom att lägga till assistant-content och skicka igen.
- Parsa verktygsinput som objekt (`block.input`), aldrig strängmatchning.

## Streaming
```ts
const stream = client.beta.messages.stream({ ...params });
stream.on("text", (delta) => { /* skicka till webbläsaren, t.ex. via SSE */ });
const message = await stream.finalMessage(); // kolla message.stop_reason
```
Använd `finalMessage()`, linda inte `.on()` i `new Promise()`.

## Strukturerad utdata (profil, quests, plan)
```ts
output_config: {
  effort: "medium",
  format: { type: "json_schema", schema: { type: "object", properties: {...}, required: [...], additionalProperties: false } }
}
```
Svaret kommer som JSON i ett text-block. Validera efter `JSON.parse`. (Med zod: `zodOutputFormat(schema)` från
`@anthropic-ai/sdk/helpers/zod` och `client.messages.parse(...)` → `response.parsed_output`.)
Strukturerad utdata går inte att kombinera med `citations` på dokument.

## Prompt caching
```ts
system: [
  { type: "text", text: BAS_SYSTEMPROMPT + KUNSKAPSBAS, cache_control: { type: "ephemeral" } },
  { type: "text", text: skilltext + profil }   // det som varierar EFTER brytpunkten
]
```
Allt före brytpunkten måste vara byte-identiskt mellan anrop (inga datum, osorterad JSON etc.). Verktygslistan ska ha fast ordning.
Kontrollera `usage.cache_read_input_tokens`.

## Bilder (bostadsanalys)
```ts
{ type: "image", source: { type: "base64", media_type: "image/png", data: base64 } }
```
Lägg bildblocken före textblocket i user-content.

## Felhantering
Typade fel, mest specifik först: `Anthropic.BadRequestError`, `Anthropic.AuthenticationError`,
`Anthropic.RateLimitError`, `Anthropic.APIError` (har `.status`). Ingen strängmatchning. SDK:n gör själv 2 omförsök.
