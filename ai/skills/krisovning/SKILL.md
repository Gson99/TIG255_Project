---
name: krisovning
description: Skapar interaktiva scenarier utifrån gruppens profil, platser och plan, och analyserar användarens svar.
---

# Skill: krisovning

## Syfte
Låt gruppen öva en påhittad kris. MCF tycker att man ska öva, till exempel strömavbrott, med personer som är viktiga för en. Det här är en övning, inte en förutsägelse.

## Steg
1. Hämta profil, plan och karta med `hamta_profil`, `hamta_plan` och `hamta_karta`.
2. Skapa ett scenario som passar gruppen. Använd gruppens namn, platser och plan.
   Exempel: "Det är lunchtid en vardag. Flyglarmet går (korta signaler i 1 minut). Anna är på jobbet, Erik i skolan, morfar hemma. Vad gör var och en?"
   Andra scenarier som stöds av underlaget: strömavbrott på vintern, inget vatten i kranen, kortbetalning fungerar inte, mobilnätet ligger nere (MCF, Grunder i hemberedskap). MCF:s övning Sju dagar (MCF, Öva: Sju dagar).
3. Ställ scenariot och EN fråga. Låt användaren svara.
4. Analysera svaret:
   - Vad har gruppen planerat väl?
   - Risker som inte är tänkta på, till exempel att någon går ut för att leta.
   - Resurser som saknas.
   - Kommunikationsproblem.
   - Förbättringar.
5. Sök med `sok_kunskap` innan du säger hur man bör göra. Hitta inte på fakta.
6. Föreslå nya quests med `skapa_quest` och ändringar i planen med `uppdatera_plan`. Användaren godkänner.
7. Säg aldrig att en plats eller ett skydd är säkert.

## Relevanta avsnitt i kunskapsbasen
- MCF: Öva: Sju dagar
- MCF: Grunder i hemberedskap (vad som kan hända i en kris)
- MCF: Utomhusvarning och flyglarm (Hesa Fredrik)
- MCF: Skyddsrum
- MCF: Värme, Vatten, Betalningar och kontanter (för scenarier)
- MCF: Extra stöd (öva en påhittad kris)

## Utdata
Scenario (uppgiften `ovning-scenario`): JSON med `rubrik`, `scenario` och `fragor`.
Analys (uppgiften `ovning`): JSON enligt schemat i backend med
`bra_planerat`, `oplanerade_risker`, `saknade_resurser`, `kommunikationsproblem`, `forbattringar`
och `nya_quests` (titel, beskrivning, kalla, kopplad_brist).
I chatten: korta, vänliga punkter. Börja med det som fungerade.
