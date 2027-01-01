import type { Legal } from "./en.ts";

export default {
  changed: (date) => `Laatst gewijzigd op ${date}.`,
  publisher: "Wie Hikairn uitgeeft",
  who: "Hikairn is gratis en wordt uitgegeven door een privépersoon, die er niets aan verdient.",
  contact: "Contact",
  host: "Hosting",

  privacy: "Je gegevens",
  nothing:
    "Hikairn werkt zonder account, cookies, reclame of tracking, en dan bewaren we niets van wat je ermee doet.",
  device:
    "Zonder account blijven je instellingen, met je gewicht, je tochten en je opgenomen wandelingen op je apparaat, net als de delen van de kaart die je hebt gezien. Een tocht kun je in de app verwijderen. Om alles te wissen, wis je de gegevens van de site of verwijder je de app. Een link die een tocht verstuurt, bevat de tocht zelf, en wij ontvangen die nooit.",
  position:
    "Bij het openen vraagt de kaart je positie om daar te beginnen. Als je weigert, opent ze op de hele aarde en werkt al het andere gewoon. Je positie wordt alleen op je apparaat gebruikt en gaat naar niemand, tenzij je haar zelf verstuurt. Om haar te vinden kan je telefoon of browser een dienst van de maker raadplegen, afhankelijk van je instellingen.",
  recording:
    "De Android-app neemt een tocht alleen op als je erom vraagt. Dan leest ze je positie ook met het scherm uit of de app gesloten, tot je pauzeert of stopt. Tijdens het opnemen wordt een melding getoond.",
  asked:
    "Om de kaart te tonen, vraagt je apparaat gegevens rechtstreeks aan deze diensten. Elke dienst ziet je IP-adres, wat voor apparaat of browser je hebt en welk deel van de kaart je bekijkt. Als de kaart begint waar je bent of je volgt, ligt dat deel om je heen.",
  services: {
    cloudflare:
      "Levert de site, de app, het weer op de kaart, de antennes en de lijst met webcams. Telt hoeveel bezoekers er elke dag komen, en wij bewaren alleen dat aantal.",
    openfreemap: "Levert de basiskaart.",
    openstreetmapUs: "Levert de paden.",
    mapterhorn: "Levert het reliëf en de foto's.",
    waymarkedTrails: "Levert de gemarkeerde tochten. Ziet ook welke je opent of bewaart.",
    photon:
      "Zoekt plaatsen. Ziet je zoekwoorden terwijl je typt, je taal en ongeveer waar de kaart staat.",
    openMeteo: "Levert het weer. Ziet het hoogste punt van de tochten die je opent.",
  },
  kept: "Elke dienst beslist hoe lang hij dit bewaart. Voor meer informatie volg je de link op zijn naam.",
  abroad:
    "Sommige zitten buiten de Europese Unie. De Europese Commissie erkent dat Zwitserland je gegevens goed beschermt, net als de Amerikaanse bedrijven die zich bij haar akkoord met de Verenigde Staten hebben aangesloten, zoals Cloudflare. Voor OpenStreetMap US kennen we zo'n garantie niet. Het zegt dat het geen IP-adressen opslaat.",
  basis:
    "Dit dient alleen om je de kaart te tonen waar je om vraagt, die anders niet kan laden. De wet noemt dat een gerechtvaardigd belang (AVG, artikel 6.1.f).",
  mail: "Als je ons schrijft, gaat je bericht via Cloudflare en onze mailbox, en ons antwoord via Brevo. Het dient alleen om je te antwoorden en wordt niet langer bewaard dan daarvoor nodig is.",
  rights:
    "Je kunt ons vragen om in te zien, te verbeteren of te wissen wat over jou gaat, het gebruik ervan te beperken of ermee te stoppen. Voor wat een dienst hierboven bewaart, kun je die ook rechtstreeks vragen. Ben je niet tevreden, dan kun je een klacht indienen bij de privacyautoriteit van je land of bij [die van Frankrijk].",

  account: "Als je een account maakt",
  accountUse: [
    "Een account bewaart je tochten, je opgenomen wandelingen en je instellingen, met je gewicht, op onze servers bij Cloudflare, zodat je ze op je andere apparaten terugvindt. Niemand anders kan ze in de app zien.",
    "Inloggen gaat via Clerk, een Amerikaans bedrijf dat zich heeft aangesloten bij de overeenkomst tussen de Europese Unie en de Verenigde Staten. Het bewaart je e-mailadres, je naam, je foto, je wachtwoord in een onleesbare vorm als je er een kiest, en wanneer en vanwaar je inlogt. Het gebruikt de cookies die daarvoor nodig zijn. Als je met Google inlogt, weet Google dat.",
    "Je hartslag, die iets zegt over je gezondheid, wordt alleen verstuurd als je akkoord gaat (AVG, artikel 9, lid 2, onder a). Je kunt je altijd bedenken in je account, en dan wordt hij van onze servers gewist.",
    "We gebruiken dit alles alleen om je het account te geven waar je om vroeg (AVG, artikel 6, lid 1, onder b), en bewaren het tot je het account verwijdert, op de pagina ervan. Dan wordt alles gewist van onze servers en bij Clerk, en uit de reservekopieën van onze database binnen 30 dagen. De back-up in de instellingen geeft je al je tochten in een bestand.",
  ],

  safety: "Je veiligheid",
  ratings:
    "De beoordelingen helpen je een tocht voor te bereiden, maar betekenen nooit dat die veilig is. Ze worden berekend uit kaarten en reliëf die fout, oud of onvolledig kunnen zijn, en zijn nog niet in het terrein gecontroleerd.",
  before:
    "Lees voor je vertrekt de officiële weerwaarschuwingen en het lawinebulletin, en ga na of het pad open is. Vertrouw onderweg meer op wat je ziet dan op de kaart, en keer om bij twijfel.",
  phone:
    "Een telefoon kan zijn batterij, positie of netwerk verliezen, en de waarschuwing buiten de route kan laat of helemaal niet komen. Neem nog iets anders mee om de weg te vinden.",
  emergency: "Bel in nood 112 in Europa, of het nummer van het land waar je bent.",
  promise:
    "We kunnen niet beloven dat Hikairn altijd klopt of altijd bereikbaar is. Dat neemt je geen enkel recht af dat de wet je geeft.",

  sources: "Bronnen en licenties",
  credits: {
    openstreetmap: "Kaart, paden, gemarkeerde tochten, plaatsen en webcams.",
    base: "Basiskaart, geleverd door OpenFreeMap.",
    trails: "Paden, uit OpenStreetMap.",
    hikes: "Gemarkeerde tochten, uit OpenStreetMap.",
    search: "Zoeken, in OpenStreetMap.",
    relief: "Reliëf en foto's, uit veel open bronnen die op de pagina staan.",
    weather: "Verwachting, waaruit we ons advies over de omstandigheden berekenen.",
    forecast:
      "Regen, bewolking, windstoten en sneeuw op de kaart. We rekenen ze om naar de hoogte van elke plek, behalve de bewolking.",
    antennas:
      "Antennes, zoals ze in 2021 waren. We verdelen ze in kleine bestanden, die onder dezelfde licentie vallen.",
    operators: "Namen van de telefoonnetwerken.",
  },
  ratingsLicense:
    "We berekenen de beoordelingen uit OpenStreetMap en het reliëf. Wat ze aan OpenStreetMap toevoegen valt onder dezelfde licentie, en je kunt ons schrijven om te krijgen hoe ze worden berekend.",
  others: "Geen van deze projecten doet mee aan Hikairn of staat ervoor in.",
  software: "Hikairn gebruikt ook [software en een lettertype van anderen].",
} satisfies Legal;
