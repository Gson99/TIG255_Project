/**
 * Byter ut brittiska namn på organisationer och register mot neutrala svenska beskrivningar.
 * Specifika regler först (definitionsrader), sedan enkla namnbyten.
 */
const ERSATTNINGAR: [RegExp, string][] = [
  // Avsnittsnamn
  [/^Essential supplies \(förnödenheter\)$/, "Förnödenheter"],
  [/^People and skills \(människor och kunskaper\)$/, "Människor och kunskaper"],
  [/^Places and spaces \(platser och lokaler\)$/, "Platser och lokaler"],
  // Brittiska (och andra utländska) platser och händelser i exempelraderna
  [/efter branden i Grenfell Tower \(London\) samlades/g, "efter en stor brand i ett flerbostadshus i Storbritannien samlades"],
  [/i Kensington Town Hall/g, "i ett kommunhus"],
  [/Efter Grenfell-branden blev Hope Gardens en plats/g, "Efter en stor bostadsbrand i Storbritannien blev en trädgård en plats"],
  [/byn Snape i Suffolk/g, "en by i Storbritannien"],
  [/Walsham le Willows i Suffolk har/g, "En by i Storbritannien har"],
  [/i Lincolnshire var/g, "i en brittisk region var"],
  [/vid stormen Desmond i Cumbria 2015/g, "vid en storm i Storbritannien 2015"],
  [/efter översvämningarna i Cumbria 2015/g, "efter översvämningar i Storbritannien 2015"],
  [/efter stormen Arwen 2021 hittade Northumberland/g, "efter en storm i Storbritannien 2021 hittade ett område"],
  [/översvämningarna i Gloucestershire 2007/g, "översvämningar i Storbritannien 2007"],
  [/ett projekt i sydvästra England/g, "ett projekt i Storbritannien"],
  [/under orkanen Maria i Puerto Rico hade centret Casa Pueblo el/g, "under en orkan hade ett samhällscenter el"],
  [/\*?Priority Services Register\*? = ett gratis brittiskt register\./g, "I Storbritannien finns ett gratis register."],
  [/\*?Priority Services Register\*?/g, "ett register för personer som behöver extra stöd"],
  [
    /\*?Local Resilience Forum\*? = ett lokalt samarbete i England och Wales mellan de som ansvarar för kriser\./g,
    "Det finns ett lokalt samarbete mellan de som ansvarar för kriser (idén kommer från England och Wales).",
  ],
  [/\s*\(Skottland och Nordirland har egna namn\.\)/g, ""],
  [/\*?Local Resilience Forum\*?/g, "ett lokalt samarbete mellan de som ansvarar för kriser"],
  [
    /\*?Community Risk Register\*? = ett offentligt dokument/g,
    "I Storbritannien finns ett offentligt dokument",
  ],
  [/\*?Community Risk Register\*?/g, "ett offentligt dokument om de största riskerna i området"],
  [/\*?Rest centre\*? = ett officiellt/gi, "Ett officiellt"],
  [/(?<!\*)\*rest centre\*(?!\*)/gi, "tillfälligt boende"],
  [/rest centre/gi, "tillfälligt boende"],
  [/en \*?community-led hub\*? \(en samlingsplats som invånarna själva driver\)/gi, "en samlingsplats som invånarna själva driver"],
  [/\*?community-led hub\*? \(en samlingsplats som invånarna själva driver\)/gi, "en samlingsplats som invånarna själva driver"],
  [/\*?community-led hub\*?/gi, "samlingsplats som invånarna själva driver"],
  [
    /\*?Local Community Action Groups\*? \(lokala grupper för samhällsinsatser\)/g,
    "lokala grupper för samhällsinsatser",
  ],
  [/\*?Local Community Action Groups\*?/g, "lokala grupper för samhällsinsatser"],
  [/4x4 Response UK/g, "En brittisk organisation"],
  [/BBC-radio/g, "radio"],
];

export function svenskifiera(text: string): string {
  return ERSATTNINGAR.reduce((acc, [mönster, ersättning]) => acc.replace(mönster, ersättning), text);
}
