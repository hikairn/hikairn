import type { Legal } from "./en.ts";

export default {
  changed: (date) => `Zuletzt geändert am ${date}.`,
  publisher: "Wer Hikairn herausgibt",
  who: "Hikairn ist kostenlos und wird von einer Privatperson herausgegeben, die nichts daran verdient.",
  contact: "Kontakt",
  host: "Hoster",

  privacy: "Deine Daten",
  nothing:
    "Hikairn funktioniert ohne Konto, Cookies, Werbung und Tracking, und wir speichern dann nichts von dem, was du damit machst.",
  device:
    "Ohne Konto bleiben deine Einstellungen samt Gewicht, deine Touren und deine Aufzeichnungen auf deinem Gerät, ebenso die Teile der Karte, die du gesehen hast. Eine Tour kannst du in der App entfernen. Um alles zu löschen, lösche die Daten der Website oder deinstalliere die App. Ein Link, der eine Tour sendet, enthält die Tour selbst, und wir erhalten sie nie.",
  position:
    "Beim Öffnen fragt die Karte nach deinem Standort, um dort zu beginnen. Wenn du ablehnst, zeigt sie die ganze Erde, und alles andere funktioniert. Dein Standort wird nur auf deinem Gerät benutzt, und niemand bekommt ihn, außer du sendest ihn selbst. Um ihn zu finden, kann dein Telefon oder dein Browser je nach Einstellung einen Dienst seines Herstellers fragen.",
  recording:
    "Die Android-App zeichnet eine Tour nur auf, wenn du es verlangst. Dann liest sie deinen Standort auch bei ausgeschaltetem Bildschirm oder geschlossener App, bis du pausierst oder beendest. Während der Aufzeichnung wird eine Benachrichtigung angezeigt.",
  asked:
    "Um die Karte zu zeigen, fragt dein Gerät diese Dienste direkt. Jeder sieht deine IP-Adresse, die Art deines Geräts oder Browsers und welchen Teil der Karte du ansiehst. Wenn die Karte bei dir beginnt oder dir folgt, liegt dieser Teil um dich herum.",
  services: {
    cloudflare:
      "Liefert die Website, die App, das Wetter auf der Karte, die Antennen und die Liste der Webcams. Zählt, wie viele Besucher jeden Tag kommen, und wir behalten nur diese Zahl.",
    openfreemap: "Liefert die Grundkarte.",
    openstreetmapUs: "Liefert die Wege.",
    mapterhorn: "Liefert das Relief und die Fotos.",
    waymarkedTrails:
      "Liefert die markierten Touren. Sieht auch, welche du öffnest oder speicherst.",
    photon:
      "Findet Orte. Sieht deine Suchwörter beim Tippen, deine Sprache und ungefähr, wo die Karte steht.",
    openMeteo: "Liefert das Wetter. Sieht den höchsten Punkt der Touren, die du öffnest.",
  },
  kept: "Jeder Dienst entscheidet, wie lange er das aufbewahrt. Mehr dazu erfährst du über den Link auf seinem Namen.",
  abroad:
    "Einige sind außerhalb der Europäischen Union. Die Europäische Kommission erkennt an, dass die Schweiz deine Daten gut schützt, ebenso die amerikanischen Firmen, die ihrem Abkommen mit den USA beigetreten sind, wie Cloudflare. Für OpenStreetMap US kennen wir keine solche Garantie. Es sagt, dass es keine IP-Adressen speichert.",
  basis:
    "Das dient nur dazu, dir die gewünschte Karte zu zeigen, die sonst nicht geladen werden kann. Das Gesetz nennt es ein berechtigtes Interesse (DSGVO, Artikel 6 Absatz 1 Buchstabe f).",
  mail: "Wenn du uns schreibst, geht deine Nachricht über Cloudflare und unser Postfach, und unsere Antwort über Brevo. Sie dient nur dazu, dir zu antworten, und wird nicht länger aufbewahrt, als es dafür nötig ist.",
  rights:
    "Du kannst von uns verlangen, das zu sehen, zu berichtigen oder zu löschen, was dich betrifft, seine Nutzung einzuschränken oder zu beenden. Für das, was ein Dienst oben aufbewahrt, kannst du auch ihn direkt fragen. Bist du nicht zufrieden, kannst du dich bei der Datenschutzbehörde deines Landes beschweren oder bei [der französischen].",

  account: "Wenn du ein Konto anlegst",
  accountUse: [
    "Ein Konto speichert deine Touren, deine Aufzeichnungen und deine Einstellungen samt Gewicht auf unseren Servern bei Cloudflare, damit du sie auf deinen anderen Geräten wiederfindest. Niemand sonst kann sie in der App sehen.",
    "Die Anmeldung läuft über Clerk, ein amerikanisches Unternehmen, das dem Abkommen zwischen der Europäischen Union und den USA beigetreten ist. Es speichert deine E-Mail-Adresse, deinen Namen, dein Bild, dein Passwort in unlesbarer Form, falls du eines wählst, sowie Zeit und Ort deiner Anmeldungen. Es verwendet die Cookies, die dafür nötig sind. Wenn du dich mit Google anmeldest, erfährt Google davon.",
    "Deine Herzfrequenz, die etwas über deine Gesundheit aussagt, wird nur gesendet, wenn du zustimmst (DSGVO, Artikel 9 Absatz 2 Buchstabe a). Du kannst es dir jederzeit in deinem Konto anders überlegen, dann wird sie von unseren Servern gelöscht.",
    "Wir verwenden all das nur, um dir das gewünschte Konto bereitzustellen (DSGVO, Artikel 6 Absatz 1 Buchstabe b), und speichern es, bis du das Konto auf seiner Seite löschst. Dann wird alles von unseren Servern und bei Clerk gelöscht, und aus den Sicherungskopien unserer Datenbank innerhalb von 30 Tagen. Die Sicherung in den Einstellungen gibt dir alle deine Touren in einer Datei.",
  ],

  safety: "Deine Sicherheit",
  ratings:
    "Die Bewertungen helfen dir bei der Vorbereitung, bedeuten aber nie, dass eine Tour sicher ist. Sie werden aus Karten und einem Relief berechnet, die falsch, alt oder unvollständig sein können, und wurden noch nicht im Gelände geprüft.",
  before:
    "Lies vor dem Aufbruch die amtlichen Wetterwarnungen und den Lawinenbericht und prüfe, ob der Weg offen ist. Vertraue unterwegs dem, was du siehst, mehr als der Karte, und kehre im Zweifel um.",
  phone:
    "Ein Telefon kann Akku, Standort oder Netz verlieren, und die Warnung abseits der Route kann spät oder gar nicht kommen. Nimm noch etwas anderes mit, um den Weg zu finden.",
  emergency: "Ruf im Notfall in Europa die 112 an, sonst die Nummer des Landes, in dem du bist.",
  promise:
    "Wir können nicht versprechen, dass Hikairn immer richtig oder immer erreichbar ist. Das nimmt dir keines der Rechte, die das Gesetz dir gibt.",

  sources: "Quellen und Lizenzen",
  credits: {
    openstreetmap: "Karte, Wege, markierte Touren, Orte und Webcams.",
    base: "Grundkarte, bereitgestellt von OpenFreeMap.",
    trails: "Wege, aus OpenStreetMap.",
    hikes: "Markierte Touren, aus OpenStreetMap.",
    search: "Suche, in OpenStreetMap.",
    relief: "Relief und Fotos, aus vielen offenen Quellen, die seine Seite aufzählt.",
    weather: "Vorhersage, aus der wir unsere Hinweise zu den Bedingungen berechnen.",
    forecast:
      "Regen, Wolken, Böen und Schnee auf der Karte. Wir rechnen sie auf die Höhenlage jedes Ortes um, außer den Wolken.",
    antennas:
      "Antennen, Stand 2021. Wir teilen sie in kleine Dateien auf, die unter derselben Lizenz stehen.",
    operators: "Namen der Handynetze.",
  },
  ratingsLicense:
    "Wir berechnen die Bewertungen aus OpenStreetMap und dem Relief. Was sie zu OpenStreetMap hinzufügen, steht unter derselben Lizenz, und du kannst uns schreiben, um zu erhalten, wie sie berechnet werden.",
  others: "Keines dieser Projekte wirkt an Hikairn mit oder steht dafür ein.",
  software: "Hikairn nutzt auch [Software und eine Schrift von anderen].",
} satisfies Legal;
