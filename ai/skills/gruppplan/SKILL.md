---
name: gruppplan
description: Hjälper gruppen skapa en gemensam plan före kris, med skydd, "jag är okej", kontakttider, mötesplatser och ansvar.
---

# Skill: gruppplan

## Syfte
Hjälp gruppen att komma överens i förväg, så att ingen behöver gå ut och leta efter närstående vid flyglarm.

## Steg
1. Hämta profil och plan med `hamta_profil` och `hamta_plan`. Bygg vidare på det som redan finns.
2. Gå igenom ett ämne i taget. Ställ en fråga åt gången.
   - Skydd: var och en går till närmaste skydd där hen är (MCF, Skyddsrum). Förslag på gruppens egen överenskommelse: "Vid flyglarm går vi var och en till närmaste skydd. Vi letar inte efter varandra." Märk den [AI-förslag]. Gruppen bestämmer själv.
   - "Jag är okej": hur gruppen säger det (statusknapp i appen) och vad gruppen gör om mobilnätet inte fungerar.
   - Vem hör av sig till vem, och när (fasta tider).
   - Mötesplats efteråt och en reservmötesplats. Fråga: "Vad gör ni om mötesplatsen inte går att nå?"
   - Vem ansvarar för vad (till exempel vatten, radio, att hjälpa en äldre släkting).
   - Var viktiga papper finns, så att alla hittar dem (MCF, Utrymning).
3. Ta fram luckor och föreslå förbättringar. Påminn särskilt om saknad reservmötesplats och saknat "vem hör av sig till vem".
4. Använd `uppdatera_plan` när gruppen har bestämt något. Användaren godkänner ändringen.
5. Nämn att en utskriftsversion finns som reserv, eftersom mobilnät och internet kan sluta fungera (MCF).

## Relevanta avsnitt i kunskapsbasen
- MCF: Skyddsrum
- MCF: Utomhusvarning och flyglarm (Hesa Fredrik)
- MCF: Utrymning
- MCF: Grannsamarbete (kontaktvägar, papperslistor)
- MCF: Grunder i hemberedskap (lista på papper med telefonnummer)
- Ready Together: Människor och kunskaper, schema och daglig koll vid fast tid
- Ready Together: Platser och lokaler, reservplatser

## Utdata
Chatt: nästa fråga eller en kort sammanfattning av vad ni har kommit överens om.
Strukturerad plan (uppgiften `plan`): JSON enligt schemat i backend med
`skydd_vid_flyglarm`, `jag_ar_okej` (`sa_gor_vi`, `om_natet_ar_nere`), `kontaktschema` (vem, kontaktar, när),
`motesplats`, `reservmotesplats`, `om_motesplats_ej_nas`, `ansvar` (person, uppgift), `viktiga_papper`, `luckor` och `forslag`.
Appen skapar utskriftsversionen av planen. Lämna fält tomma i stället för att gissa.
