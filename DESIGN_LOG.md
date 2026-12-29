# Nära – Design log

## Phase 1: Skeleton (2026-12-10)

### Decisions
- **No router.** The four tabs are switched with React state in `App.tsx`. It is the simplest
  solution, and the app has no need for deep links. The print view (phase 2) will be a fifth "screen" in the same state.
- **Phone-width column.** The app is mobile-first. On a wide screen it is shown as a centered
  column (max 448 px) so the demo looks the same on a laptop projector as on a phone.
- **Custom map markers.** Markers are Leaflet `divIcon`s with lucide SVGs, which avoids Leaflet's default
  marker images breaking under Vite. Shelters use a calm slate blue, not alarm colours.
- **Markers are derived, not stored.** `getMapFeatures()` in `src/logic/mapFeatures.ts` builds all markers
  from `places.json`. In phase 2 it will take `AppState` as input (see spec section 4).
- **Fictional neighbourhood placed on a real map.** "Kvarteret Linden" is drawn over central Gothenburg
  so the map looks realistic. All shelters, addresses and daytime places are invented, and the map shows
  the label "Demodata – alla platser är fiktiva".
- **Only layers with data have chips.** Phase 1 shows the chips Skyddsrum and Mina platser. The other
  layers are added in the phase that gives them data.
- **Home location in places.json.** The spec does not say where the home position lives. It is
  static demo data, so it lives in `places.json` together with the other places, not in user state.

### AI coding assistant suggestions
- Accepted: building the project by hand instead of with the interactive `create-vite` (same result, fewer steps).
- Accepted: raising Vite's chunk size warning limit. `react-dom/server` (used to render marker SVGs)
  makes the bundle a bit over 500 kB. This does not matter for a local prototype.

### Known limitations
- `docs/mcf-underlag.txt` is not in the project yet. It is needed in phase 2 (quest source URLs) and
  phase 4 (`mcf-knowledge.json`).
- Map tiles need an internet connection.
- The polygon tint is a fixed light green for now. The area indicator comes in phase 3.

### Testing
- `npm run build` (typecheck + build) passes.
- Checked in headless Edge: the map renders with 6 shelters (3 inside the visible area at start),
  the home marker, the neighbourhood polygon, filter chips, the demo label and the bottom navigation.

## Phase 2: Household, targets, quests and dynamic map (2026-12-10)

### Decisions
- **MCF notes collected by the coding assistant.** The team gave one start URL. The assistant read it, followed
  the related links at the bottom of the page, and found the shelter and fire safety pages via "Råd till privatpersoner".
  It then wrote `docs/mcf-underlag.txt` with "Från källan" / "För vårt projekt" sections and exact URLs.
  The vatten and mat pages could only be read through a summary and are marked [SAMMANFATTAD]. **The team should check
  the notes against mcf.se.** Their numbers (3–5 liter, en vecka) match the spec.
- **Real MCF URLs.** The spec's example URL (`/hemberedskap---preppa-for-en-vecka/...` without `/sv/rad-till-privatpersoner/`)
  is not the current path. All quests use the full URLs found on mcf.se. No URLs were invented.
- **Hemberedskap and quests merged** to avoid double registration: the inventory field ("Hur mycket har ni?")
  is shown both in the target card and in the connected quest card. It is the same value in state, so it only has to be entered once.
- **Three-layer target model.** Layer 1 (base value calculated in code from `config.ts`) and layer 3 (the user edits
  the value, source tag "Eget värde", "Återställ till grundvärdet") are built. Layer 2 (AI) comes in phase 4.
  We do not let the AI calculate targets on its own: small local models make arithmetic errors, answers vary between runs,
  and the demo must work without Ollama.
- **The fixed plan line is not stored.** "Vid flyglarm går var och en genast till närmaste skydd. Vi letar inte efter varandra."
  is always rendered above the user's text and in the print view, so it cannot be deleted by mistake (or by the AI in phase 4).
  The line is kept because it matches MCF's advice: at an air raid alert you go to the nearest shelter *immediately*, and you
  do not belong to a particular shelter. Searching for family members would delay this.
  Note: the second sentence is the team's wording. MCF's exact phrasing should be checked (probably in the brochure *Om krisen eller kriget kommer*).
- **Shelter highlight only after the quest.** The nearest shelters to home and to the daytime place are highlighted
  on the map only when "Hitta närmaste skyddsrum" is marked Klar. The quest card already shows them as a list, so the map is not the only source.
- **Medicine target only when relevant.** The medicine target (and its partial progress) only exists if
  "Receptbelagd medicin" is ticked. Otherwise the husapotek quest counts as 0 or 1.
- **Hints by household.** Quests can show extra hints for pets, private well and children (e.g. "Husdjur får inte följa med in
  i skyddsrum" from MCF's shelter page). This is data in `quests.json`, not code.
- **Default demo state:** 1 adult, 0 children, lägenhet, nothing done. This way the audience sees the water target change from 21 to 63 liters in demo step 2.
- **Start tab via URL hash** (`#karta`, `#beredskap`, `#gemenskap`, `#guide`, `#utskrift`). Useful for demos and screenshots. It is not a router.
- **Home marker drawn as one SVG** (ring + disc + house). A version with nested HTML elements rendered as a blank white circle in Leaflet.

### AI coding assistant suggestions
- Accepted: reading the MCF subpages automatically instead of asking the team to copy them by hand.
- Rejected (by the environment): downloading an extra test runner (`tsx`). The logic was tested by bundling a small
  script with the already installed `rolldown` and running it with Node.

### Known limitations
- `docs/mcf-underlag.txt` must be checked by the team, especially the two [SAMMANFATTAD] pages.
- "Samla viktiga papper" has no dedicated MCF page. Its source is the shelter page (id documents in the checklist)
  plus the payments page (cash kept with the passport). This support is weak.
- The pet page on mcf.se (Beredskap för dina husdjur) is linked but was not read.
- Progress shows how much of the checklist is done. It does not measure safety.

### Testing
- `npm run build` (typecheck + build) passes.
- Logic test (pure functions, Node):
  - Default water target is 21 l.
  - With 2 adults and 1 child, water is 63 l (range 63–137) and cash is 2 000 kr. Medicine is 30 days when ticked, and hidden otherwise.
  - 40 l of water gives 63 % in the Vatten category. Pressing Klar gives 100 %.
  - With Jobbet chosen, the nearest shelters are Lindgatan 8 (174 m from home) and Kontorshuset Norra (111 m from Jobbet).
    They are highlighted only after the shelter quest is completed.
  - Toggling a quest three times leaves no duplicates.
- Headless Edge screenshots: Min beredskap, the print view and the map (home marker with ring) render correctly.
- Not yet tested by clicking in a real browser: the Klar animation, reload persistence, reset, and window.print().

## Phase 3: Gemenskap (2026-12-11)

### Decisions
- **Sources.** MCF's page "Grannsamarbete i kris" (H1: "Lär känna dina grannar och öka din beredskap") was read and added to
  `docs/mcf-underlag.txt`. Its knowledge inventory lists exactly the competencies the spec uses, plus odling, juridik, scouting and
  friluftsliv, which are left out for now. Första hjälpen and Språkkunskaper are labelled "Förslag från Nära".
- **One pre-joined community.** BRF Linden has 10 simulated members, shown by first name or apartment number only (spec 8).
- **Map unlocking is pure data.** `places.json → unlockables[]` has `unlockedByQuest`. `getUnlockedFeatures(state)` only filters on
  `completedQuestIds`, so undo removes the marker and duplicates cannot occur.
- **Resources are grouped per spot.** One marker per predefined spot (Gården, Föreningslokalen, Cykelrummet, Tvättstugan) shows a
  count badge and lists its items, instead of many overlapping markers. The user's own items are marked "(du)".
- **Competencies are aggregated for the whole area.** One marker with the total and the count per competency. No names, no
  per-person positions.
- **"Planera stöd för grannar som behöver extra hjälp"** only counts towards community progress. It never adds a marker or a
  name. The card says that Nära never shows who needs support.
- **Area indicator.** The text "N förberedelser genomförda · M kompetenser delade" is shown under the filter chips and in the
  polygon tooltip. The polygon fill uses one muted green, slightly stronger with more activity. There are no
  traffic-light colours and no words like "säker".
  "Förberedelser" = the simulated members' preparations + all quests the user has completed.
- **Gathering point wording.** The marker text reminds that at an air raid alert everyone goes directly to the nearest shelter, so
  the gathering point is for information and support, not protection.
- **Print view** shows the gathering point once it is unlocked.

### Known limitations
- The members, their resources and their preparations are static. Only the user's actions change the numbers.
- MCF's subpages on extra support (sight, hearing, mobility, etc.) are linked but not read.

### Testing
- `npm run build` passes.
- Logic test (Node):
  - Sharing Körkort raises its count from 1 to 2. Sharing Gasolkök at Gården raises the resources from 8 to 9 and the Gården badge
    from 2 to 3.
  - Completing "Identifiera en gemensam samlingsplats" adds exactly one marker, and undo removes it. Redo gives one marker again,
    and all marker ids are unique. The print view gets the gathering point.
  - The extra-support quest adds no marker. Collective quests do not change household progress.
  - Removing the user's resource lowers the badge again.
- Headless Edge screenshots: the Gemenskap page and the map (resource badges, competency marker, area text) render correctly.
- Not yet clicked through in a real browser.

## Phase 4: AI – Guide, target suggestions and plan help (2026-12-11)

### Decisions
- **More MCF pages read** for the Guide-only topics: Hesa Fredrik (exact signals and test times), Om du behöver utrymma,
  Höjd beredskap and Psykologiskt försvar, plus Krisinformation.se's "Stöd vid oro". `mcf-knowledge.json` has the 16 entries the spec asks for,
  written only from "Från källan". Advice from other authorities is attributed in the text (Socialstyrelsen, Riksbanken,
  Myndigheten för psykologiskt försvar via MCF). The "Oro" entry links to Krisinformation.se and is labelled as such.
- **Guide step A (no AI)**:
  - The rule-based recommender (`recommend.ts`) picks quests from the lowest-progress categories first, then individual before
    collective, then file order.
  - The simulated guide answers the five chips from templates + derived data. Free text is matched to a chip by keywords, otherwise
    to the best-matching MCF entry, otherwise it suggests the chips.
- **Guide step B (Ollama)**:
  - The app checks `/api/tags` on load with a 2 s timeout. If the check fails, the simulated guide is used and the AI buttons are hidden.
  - `buildContext` sends a Swedish text summary, not raw JSON: household, targets with source, progress, quests, recommendations,
    shelters and community. Up to 4 MCF entries are picked by keyword/category. Each answer lists them as "Baserat på: …".
- **Model fallback.** The spec's default model is `llama3.2:3b`, but this machine only has `gemma4:12b`. The app therefore uses
  the configured model if it is installed, and otherwise the first installed model. The model name is always shown.
- **Streaming answers.** `gemma4:12b` generates slowly on the test machine (~75–110 s for a full answer), but the first token
  arrives in under 1 s. Guide answers are streamed so the user sees the text being written, with a 60 s idle timeout instead of a
  total timeout. `think: false` is sent so that reasoning models do not spend time "thinking". If the AI fails mid-answer, the
  simulated answer is shown with a note.
- **Target suggestions (layer 2)**:
  - The AI must return `{value, reason}`. The request uses Ollama's JSON-schema `format`, which is stricter than `format: "json"`.
  - Code validates the answer: it must parse, `value` must be a finite number inside the valid range, and `reason` must be non-empty.
    Otherwise the card says "Förslaget kunde inte användas – grundvärdet gäller."
  - A valid suggestion is shown in a suggestion card, and nothing changes until the user picks "Använd förslaget" or "Behåll grundvärdet".
- **Plan help.** "Hjälp mig formulera" rewrites the user's notes. The suggestion is editable before it is used. The fixed MCF line
  is not part of the stored text, so the AI cannot remove or change it. If the AI repeats the line, the code strips it from the suggestion.
- **AI is visually distinct.** AI content has a soft blue background and an "AI-förslag"/"AI-svar" tag. The simulated guide has its own tag.
- **Chat history is UI state**, kept in `AiContext` so it survives tab switches. It is not persisted: only facts go into AppState.

### Why the AI is not trusted to calculate targets on its own (observed)
With the household 2 vuxna, 1 barn, katt and medicine, `gemma4:12b` suggested:
- water 137 l (the maximum) on the first try; 105 l after the prompt was tightened
- cash 3 000 kr while calling it "höjs något från 2 000 kr"
- food 10 days

The values are inside the valid ranges, so they pass validation, but the reasoning is weak and the arithmetic wording is wrong.
This supports the three-layer model: the code calculates, the AI only suggests, and the user decides.
The prompt now says "the upper limit is a guard, not a target" and asks for moderate, household-based changes.

### AI coding assistant suggestions
- Accepted: streaming for the Guide (not required by the spec, where `stream: false` is fine) because of the slow model.
- Accepted: JSON-schema `format` instead of `format: "json"`.
- Recommendation to the team: `ollama pull llama3.2:3b` before the demo. The app will prefer it automatically and it should be much faster.

### Known limitations
- AI answers in Swedish vary between runs. A small model may still write awkward Swedish or ignore a rule. The UI always shows
  the sources, and the system prompt tells it to refer to mcf.se / krisinformation.se when unsure.
- The chat sends up to 6 earlier messages as history. It does not summarise older history.
- Krisinformation.se's support-line page (phone numbers) was not read, so no phone numbers are given for worry.

### Testing
- `npm run build` passes.
- Validation test: 1 valid and 6 invalid AI outputs. Invalid ones were non-JSON, out of range high, out of range low, value as a
  string, empty reason, and `null`. All 6 were rejected; the valid one was accepted.
- Live test against `gemma4:12b` (Node, same code as the app):
  - Target suggestions returned valid JSON (16–62 s each).
  - "Vad borde jag prioritera härnäst?" gave a friendly answer that named exactly the three recommended quests with their exact titles.
  - The plan rewrite kept all headings and facts and invented nothing.
- Headless Edge:
  - With Ollama running, the Guide header shows "AI: gemma4:12b · körs lokalt via Ollama" and the target cards show "Föreslå anpassning".
  - With the Ollama port blocked, the Guide shows "Simulerad guide – ingen AI är ansluten" and the AI buttons are hidden.
- Not yet clicked through in a real browser: the full chat, accepting a suggestion, and the plan suggestion card.

## Persona test and "rules first, AI refines" (2026-12-17)

### Decisions
- **Rules first, AI refines.** Every AI surface now shows the app's own answer at once (tips, the Guide's opening
  overview, answers to suggested questions, shopping list, next step, analysis, exercise scenario) and lets the AI add to it
  in the background. Reason: in the persona test the local model on CPU almost never answered, and the app had nothing to show
  meanwhile. The group's assignment asks for an AI that gives advice without being asked, and this keeps that promise even
  when the AI is slow. Code: `src/logic/quickAnswers.ts`, `ruleTips` in `src/logic/aiTips.ts`.
- **The AI starts by itself.** The interview opens automatically for new users, the AI analysis runs when the tab opens, and
  "next step" asks the AI without a button. The Guide opens with a status overview instead of an empty chat.
- **The interview saves at once, with undo.** Earlier every AI profile change had to be approved. The group wanted a more
  automatic AI, and the user has just given the answer, so the change is saved and shown with "Ångra". Health data still needs
  consent. Proposals in the Guide still need approval. This trade-off should be discussed (the previous test praised approval).
- **Fixed questions with big buttons** (`ScriptedInterview.tsx`) as an equal alternative to the AI chat, and the default
  without AI. Uses the existing `src/logic/interview.ts`.
- **The AI never locks the UI.** The Guide accepts new questions while an AI answer is on its way.
- **Labels tell the truth.** "AI" only on text the AI wrote. The app's own suggestions are "Förslag från Nära".
- **Plain language for errors and no model names** in the UI. The model picker is under "AI-inställningar".
- **Local model:** `think: false` and an SSE keep-alive every 15 s, because thinking models on CPU took minutes and the
  browser dropped the connection.

### AI coding assistant suggestions
- Claude Code proposed and implemented the rules-first design from the persona reports (Ahmed: "AI:n bör bara förfina, och
  aldrig vara ett hinder"). Accepted as part of Olle's request for a more automatic AI.
- Not done (left to the group): an association mode separate from the household, a farm profile with livestock, a mode for
  people living alone. See `docs/persona-test/2026-12-17-rapport.md`.

### Testing
- `npm run typecheck`, `npx vitest run` (32 files, 390 tests) and `npm run build` pass.
- Five persona agents in a real browser, in two rounds, plus a retest. See the report.

## House on Overview (2026-12-29)

The house is a drawn home on Min beredskap → Översikt that shows how long water and food last, and walks through
seven days without power. Logic: `src/logic/house.ts`. Component: `src/components/HouseSection.tsx`.

### Decisions
- **Real preparedness instead of XP, streaks and leaderboards.** Points and streaks create stress and guilt, and
  leaderboards favour those who can afford more supplies. The house shows what is actually at home.
- **Water uses MCF's minimum of 3 litres per person per day**, even when the user has lowered their target under
  Hushåll. Otherwise a lowered target would give a false sense of safety.
- **Not filled in is not zero.** A missing value shows "ej ifyllt" and does not count as 0 days. Until something is
  filled in, the headline asks what the household has at home.
- **Heat and light are yes or no.** The app does not know how long a heater or a power bank lasts, so it does not
  count days for them.
- **The text never promises safety.** It says what lasts and what is not yet checked off, and never that anyone is safe.
- **Arithmetic, not AI.** The house works without any AI. It is calculated from MCF's figures.
- **Can be turned off.** "Visa hemmet på Översikt" under Utseende, on by default.
- **The walk through the week is local.** The day shown is not saved. Leaving the sub-tab or pressing "Börja om" starts
  again with the power on.
- **Solo households** read "du" instead of "ni".

### Persona test
- A synthetic AI persona ("Ahmed") rated the house 4 of 5. This is an AI persona, not a user test, and it does not
  replace testing with real users.

### AI coding assistant suggestions
- Claude Code proposed the drawn house as a replacement for an XP avatar, and the decisions above.
- The group should confirm these decisions. None of them is approved yet.

### Open questions for the group
- The percentage ring next to the house gives two different measures.
- The tips have two fields for water and food.
- "ert" and "ni" remain in QuestCard and TargetCard for solo households.
- On day 1 at the largest text size, the "Visa resultatet" link ends up below the bottom menu.

### Testing
- 453 tests pass, typecheck gives no errors, and the flow was run in a browser.
- Not checked: screen readers, a real phone, and real users.

### From the house to the shopping list (2026-12-29)
- **The next step can be acted on.** "Lägg i inköpslistan" puts it first in the shopping list as "Nästa inköp". The synthetic
  persona Ahmed called this sentence the best part of the app but had no way to act on it.
- **A separate box, not another row.** The full list already says how much water is missing in total, so a second water row
  would look like a duplicate.
- **"Jag har köpt det" fills up the stock.** The house then shows the extra day at once. It can be undone, since it changes
  the user's own figures. Water and food each have their own undo, so one does not undo the other. The ticks in the full list still do not change the stock.
- **The goal is saved, not the amount.** Litres are recalculated when the household or the stock changes.

## Household follows the people (2026-12-29)

A child added in the profile did not change the household. Now the number of adults and children is counted from the
member list in the profile editor. The water target, the shopping list and the house follow from that count.
Logic: `src/logic/profile.ts` (`resizeHousehold`, `currentBase`, `updateMembers`). Component: `src/components/ProfileEditor.tsx`.

### Decisions
- **Age group decides the category.** "barn" counts as a child, "vuxen" and "äldre" as adults. A member without an age
  group is not counted, since the app cannot know which group they belong to.
- **"Bor i hushållet" (lives at home).** A member who lives elsewhere (for example a relative in another town) stays on
  the list but is not counted, and does not change the water target. The checkbox is ticked by default.
- **Counted from when the editor opened.** The editor keeps the household as it was when it opened (`householdBase`).
  All changes are counted from that base, so a corrected mistake (wrong person added, then removed) leaves no trace.
  If the counts are changed somewhere else, the current state becomes the new base (`currentBase`).
- **Steppers next to the list.** "Vuxna" and "Barn" in the editor set the count by hand, and that number becomes the new
  starting point. The same steppers exist under Hushåll.
- **No double counting from the interview.** A new named member first fills a place that was counted without a name.
  A person the interview already counted is not added again.
- **Names do not change the count from the interview or the AI.** The AI gets `bor_i_hushallet` for each member
  (`toAiProfile`). The AI can still set a number directly (`antal_vuxna`, `antal_barn`), as before.
- **Two solo measures.** `livesAlone` (one adult, no children, at most one member living at home) decides "du" in the
  house, inventory and shopping list texts. `isSolo` is stricter: nobody else in the group, not even someone living
  elsewhere. It decides the plan and tip texts, and is sent to the AI as `bor_ensam`.

### Known limitations
- If a member is changed in a later edit, the app cannot tell whether someone moved out or whether the first entry was
  wrong.
- Own targets (set by hand under Hushåll) do not follow the household size.
- The fixed answers in the Guide (`src/logic/quickAnswers.ts`) still say "ni" to people who live alone.

### Open questions for the group
- When someone moves out: remove the member, or untick "Bor i hushållet"?
- Should own targets follow the household size, or stay as the user set them?
- Should the Guide's fixed answers say "du" to people who live alone, as the house already does?

The group should confirm these decisions. None of them is approved yet.

### Testing
- 548 tests pass, and typecheck and build give no errors. The flow was run in a browser.
- A question to Gemini with invented people gave the right amount: 42 litres for two adults. A grandfather who lives
  elsewhere was not counted.
- Nine red tests exposed two faults: wrong counts when a choice was corrected, and a sentence that disappeared when the
  amounts had decimals. Both were fixed.
- Not checked: screen readers, a real phone, and real users.

## Exercise reminder: the lamp and the calendar file (2026-12-29)

The ceiling lamp in the house reminds the household to practise a short exercise. A planned exercise can be
saved as a calendar file. Logic: `src/logic/exerciseReminder.ts` (when the reminder applies) and
`src/logic/calendar.ts` (the calendar file and the three exercises). Components: the lamp in `HouseScene.tsx`,
`ExerciseReminderCard.tsx`, `MiniExercise.tsx`, `PlanExercise.tsx`, `PlannedQuestion.tsx` and `ExerciseInterval.tsx`.

### Decisions
- **The house is the sender.** The reminder comes from the lamp in the house, not from a notification. The lamp has a
  warm glow and a small "ÖVA" sign, so it does not look like an alarm. The text says that it is an exercise, not an
  alarm, both in the app and in the calendar file.
- **The lamp blinks once per visit.** A reload counts as a new visit. With reduced motion on, it does not blink at all.
- **Calm tone.** No streaks, points, alarm sounds or red colours. The reminder never says that someone has failed. The
  last exercise is shown as a quiet line ("You practised three months ago").
- **Every three months by default.** The choices are never, monthly, every three months and every six months.
  "Never" turns the reminder off.
- **New users wait.** A new user is reminded only after water and food are filled in, so the first reminder does not
  come before the house has anything to say.
- **Snooze for one week.** "Remind me in a week" and "Not yet" both wait seven days.
- **A calendar file instead of push notifications.** There is no account, no server and no permission prompt, and nothing
  is sent anywhere. The cost is that the user must open the file, and the app cannot see whether it was saved. The
  screen says so.
- **No personal data in the file.** The file holds only the title, the fixed description and the time. No names,
  places, supplies or household details. The same plan gives the same event id, so downloading it again should not
  create a second event (not checked in iPhone or Android calendars).
- **Calendar alarm.** One day before, or one hour before when less than a day is left. No alarm when less than an hour
  is left. The alarm belongs to the calendar app, not to Nära.
- **Yes counts on the planned day.** When the user answers "Yes", the exercise is counted on the day it was planned,
  not on the day of the answer. A plan for later the same day is kept until its time has passed.
- **Quests are never ticked automatically.** Finishing the short exercise counts as an exercise and resets the
  reminder, but it does not change any quest. A planned exercise only pauses the reminder until its time has passed.
- **Cooking outdoors is stricter than MCF.** MCF's advice is "preferably outdoors" for cooking without power. The
  "Middag utan el" exercise says to cook outdoors only, on a surface that will not burn, with something to put out a
  fire. This is the app's own choice. The warning against indoor grilling comes from the knowledge base (Ready
  Together). The extra warning against garages, tents and glassed-in balconies is the app's own addition. It is labelled
  as such on the quest card, and it is not MCF's text.
- **Solo households** read "du" instead of "ni".
- **The stopwatch is optional and not saved.** Only the time for the first step is shown in the result.
- **The reminder is part of the house.** If the house is hidden under Appearance, no reminder is shown either.

### Known limitations
- Only one planned exercise at a time.
- The app cannot see whether the calendar file has been saved.
- If the clock is changed, dates ahead of today are ignored, so that a wrong clock cannot silence the reminder for years.

### Persona test
- A synthetic AI persona ("Fatima") rated the first version 3.5 of 5, before the fixes. This is an AI persona, not a
  real user.

### AI coding assistant suggestions
- Claude Code built the lamp and the calendar file after the group chose them. The decisions above are the
  assistant's. The group should confirm them. None of them is approved yet.

### Open questions for the group
- Is three months the right default?
- Should there be an exercise for neighbours (grannövning)?
- Should a reminder also show when the house is hidden?
- Someone with safety knowledge should read the safety texts, especially the cooking and grill texts in the
  "Middag utan el" exercise and the calendar text.
- Should the warning against running a generator (elverk) indoors also go in? It is not in the app's texts today.

The group should confirm these decisions. None of them is approved yet.

### Testing
- 669 tests pass, typecheck and build give no errors, and the flow was run in a browser.
- The random tests of the household count (`updateMembers.property.test.ts`) got a longer time limit, because one of them
  timed out at 5 seconds on a loaded computer.
- Not checked: importing the file into a real calendar on iPhone or Android, screen readers, a real phone and real users.
