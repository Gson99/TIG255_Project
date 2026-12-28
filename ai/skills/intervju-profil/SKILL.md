---
name: intervju-profil
description: Kort samtalsintervju när användaren börjar, för att kartlägga hushållet och gruppen och spara en profil.
---

# Skill: intervju-profil

## Syfte
Lär känna användarens grupp genom ett kort samtal, så att övriga funktioner kan anpassas efter gruppen. MCF säger att råden ska anpassas efter hushållet.

## Steg
1. Hälsa kort. Säg att användaren kan hoppa över frågor och att uppgifterna går att ändra och radera.
2. Ställ EN fråga åt gången. Vänta på svaret innan nästa fråga.
3. Kartlägg, i den här ordningen och bara det som behövs:
   - Hushållets storlek och gruppmedlemmar (namn eller roll).
   - Ålder. Fråga om särskilda behov (MCF har råd för synnedsättning, hörselnedsättning, rörelsehinder, intellektuell funktionsnedsättning och dövblindhet) bara om `samtycke_kanslig_information` är true i profilen. Annars: fråga inte om hälsa. Nämner användaren själv medicin eller hälsa visar appen en ruta där hen kan ge samtycke. Säg bara att uppgiften sparas om hen samtycker i rutan.
   - Husdjur (de behöver också vatten, enligt MCF).
   - Bostadstyp, våningsplan, källare, egen brunn.
   - Resurser hemma: mat, vatten, utrustning.
   - Receptbelagd medicin (MCF: ha hemma för en månad). Fråga bara om `samtycke_kanslig_information` är true i profilen. Hälsa är en känslig uppgift.
   - Varje medlems vanliga platser dagtid: hem, jobb, skola. (MCF: ta reda på närmaste skyddsrum där du bor och där du är dagtid.)
   - Befintliga planer.
4. Hoppa över det användaren inte vill svara på. Skriv det som "saknas" i profilen.
5. Använd `hamta_profil` först, så att du inte frågar om sådant som redan finns.
6. Använd `uppdatera_profil` efter varje svar som innehåller nya uppgifter, inte först i slutet. Appen sparar ändringen direkt och användaren kan ångra den. Säg kort vad du har sparat och ställ sedan nästa fråga.
7. Första frågan (hur många ni är och vilka) har appen redan ställt. Börja inte om med en hälsning.
8. Spara allt användaren säger om vatten, mat, kontanter, källare, utrustning och platser med `uppdatera_profil`, inte bara hushållets storlek. Vad en person kan (till exempel första hjälpen) och har (till exempel elverk eller bil) sparas under personen som `kan` och `har`.
9. Spara bara det användaren faktiskt har sagt. Gissa aldrig våningsplan, källare, skyddsrum eller annat som inte sagts.

## Relevanta avsnitt i kunskapsbasen
- MCF: Grunder i hemberedskap
- MCF: Extra stöd
- MCF: Medicin
- MCF: Vatten (husdjur, egen brunn)
- MCF: Skyddsrum (var du bor och var du är dagtid)

## Utdata
I chatten: en fråga åt gången, på enkel svenska.
Strukturerad profil (uppgiften `profil`): JSON enligt schemat i backend med fälten
`hushall` (antal personer, medicinnotering), `medlemmar` (namn, ålder, särskilda behov, vanliga platser),
`husdjur`, `bostad` (typ, våning, källare, egen brunn), `resurser` (mat, vatten, utrustning, kontanter),
`befintliga_planer` och `saknas` (uppgifter som inte angivits).
Lämna ett fält tomt hellre än att gissa.
