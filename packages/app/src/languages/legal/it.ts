import type { Legal } from "./en.ts";

export default {
  changed: (date) => `Ultima modifica: ${date}.`,
  publisher: "Chi pubblica Hikairn",
  who: "Hikairn è gratuito e pubblicato da un privato, che non ne ricava nulla.",
  contact: "Contatto",
  host: "Hosting",

  privacy: "I tuoi dati",
  nothing:
    "Hikairn funziona senza account, cookie, pubblicità o tracciamento, e in quel caso non conserviamo nulla di ciò che ci fai.",
  device:
    "Senza account, le tue impostazioni, compreso il peso, le tue escursioni e le uscite registrate restano sul tuo dispositivo, come le parti della mappa che hai visto. Puoi togliere un'escursione nell'app. Per cancellare tutto, elimina i dati del sito o disinstalla l'app. Un link che invia un'escursione contiene l'escursione stessa, che noi non riceviamo mai.",
  position:
    "All'apertura la mappa chiede la tua posizione per partire da lì. Se rifiuti, si apre sulla Terra intera e tutto il resto funziona. La tua posizione serve solo sul tuo dispositivo e non va a nessuno, a meno che tu non la invii. Per trovarla, il telefono o il browser può chiedere a un servizio del suo produttore, secondo le tue impostazioni.",
  recording:
    "L'app Android registra un'uscita solo se lo chiedi. Legge allora la tua posizione anche a schermo spento o ad app chiusa, finché non metti in pausa o termini. Durante la registrazione viene mostrata una notifica.",
  asked:
    "Per mostrare la mappa, il tuo dispositivo chiede direttamente a questi servizi. Ognuno vede il tuo indirizzo IP, il tipo di dispositivo o di browser e la parte della mappa che guardi. Quando la mappa parte da dove sei o ti segue, quella parte è intorno a te.",
  services: {
    cloudflare:
      "Fornisce il sito, l'app, il meteo della mappa, le antenne e l'elenco delle webcam. Conta quanti visitatori arrivano ogni giorno, e noi conserviamo solo questo numero.",
    openfreemap: "Fornisce la mappa di base.",
    openstreetmapUs: "Fornisce i sentieri.",
    mapterhorn: "Fornisce il rilievo e le foto.",
    waymarkedTrails: "Fornisce le escursioni segnalate. Vede anche quelle che apri o salvi.",
    photon:
      "Cerca i luoghi. Vede le parole mentre le scrivi, la tua lingua e all'incirca dove si trova la mappa.",
    openMeteo: "Fornisce il meteo. Vede il punto più alto delle escursioni che apri.",
  },
  kept: "Ogni servizio decide per quanto tempo conserva queste informazioni. Per saperne di più, segui il link sul suo nome.",
  abroad:
    "Alcuni sono fuori dall'Unione europea. La Commissione europea riconosce che la Svizzera protegge bene i tuoi dati, come le aziende americane che hanno aderito al suo accordo con gli Stati Uniti, tra cui Cloudflare. Non conosciamo una garanzia simile per OpenStreetMap US, che dice di non conservare gli indirizzi IP.",
  basis:
    "Tutto questo serve solo a mostrarti la mappa che chiedi, che altrimenti non si può caricare. La legge lo chiama legittimo interesse (GDPR, articolo 6.1.f).",
  mail: "Se ci scrivi, il tuo messaggio passa da Cloudflare e dalla nostra casella, e la nostra risposta da Brevo. Serve solo a risponderti e non è conservato più a lungo di quanto occorra per farlo.",
  rights:
    "Puoi chiederci di vedere, correggere o cancellare ciò che ti riguarda, di limitarne l'uso o di smettere di usarlo. Per ciò che conserva uno dei servizi qui sopra, puoi anche rivolgerti direttamente a lui. Se la risposta non ti soddisfa, puoi fare reclamo all'autorità per la protezione dei dati del tuo paese o a [quella francese].",

  account: "Se crei un account",
  accountUse: [
    "Un account conserva le tue escursioni, le tue uscite e le tue impostazioni, compreso il peso, sui nostri server presso Cloudflare, per ritrovarle sugli altri dispositivi. Nessun altro può vederle nell'app.",
    "L'accesso passa da Clerk, un'azienda americana che ha aderito all'accordo tra l'Unione europea e gli Stati Uniti. Conserva il tuo indirizzo e-mail, il tuo nome, la tua foto, la tua password in una forma illeggibile se ne scegli una, e quando e da dove accedi. Usa i cookie necessari per questo. Se accedi con Google, Google lo sa.",
    "La tua frequenza cardiaca, che dice qualcosa della tua salute, viene inviata solo se sei d'accordo (GDPR, articolo 9.2.a). Puoi cambiare idea in ogni momento nel tuo account, e allora viene cancellata dai nostri server.",
    "Tutto questo serve solo a fornirti l'account che hai chiesto (GDPR, articolo 6.1.b), e lo conserviamo finché non elimini l'account, dalla sua pagina. Allora tutto viene cancellato dai nostri server e da Clerk, e dalle copie di sicurezza del nostro database entro 30 giorni. Il backup nelle impostazioni ti dà tutte le tue escursioni in un file.",
  ],

  safety: "La tua sicurezza",
  ratings:
    "Le valutazioni ti aiutano a preparare un'escursione, ma non significano mai che sia sicura. Sono calcolate da mappe e da un rilievo che possono essere sbagliati, vecchi o incompleti, e non sono ancora state verificate sul terreno.",
  before:
    "Prima di partire leggi le allerte meteo ufficiali e il bollettino valanghe, e controlla che il sentiero sia aperto. Lungo la via fidati di ciò che vedi più che della mappa, e torna indietro in caso di dubbio.",
  phone:
    "Un telefono può perdere la batteria, la posizione o la rete, e l'avviso fuori percorso può arrivare tardi o non arrivare. Porta anche altro per orientarti.",
  emergency: "In caso di emergenza chiama il 112 in Europa, o il numero del paese in cui ti trovi.",
  promise:
    "Non possiamo promettere che Hikairn sia sempre esatto o sempre disponibile. Questo non ti toglie nessuno dei diritti che la legge ti dà.",

  sources: "Fonti e licenze",
  credits: {
    openstreetmap: "Mappa, sentieri, escursioni segnalate, luoghi e webcam.",
    base: "Mappa di base, servita da OpenFreeMap.",
    trails: "Sentieri, da OpenStreetMap.",
    hikes: "Escursioni segnalate, da OpenStreetMap.",
    search: "Ricerca, in OpenStreetMap.",
    relief: "Rilievo e foto, da molte fonti aperte elencate nella sua pagina.",
    weather: "Previsione, da cui ricaviamo i nostri consigli sulle condizioni.",
    forecast:
      "Pioggia, nubi, raffiche e neve sulla mappa. Le riportiamo alla quota di ogni luogo, tranne le nubi.",
    antennas:
      "Antenne, com'erano nel 2021. Le dividiamo in piccoli file, che hanno la stessa licenza.",
    operators: "Nomi delle reti telefoniche.",
  },
  ratingsLicense:
    "Calcoliamo le valutazioni da OpenStreetMap e dal rilievo. Ciò che aggiungono a OpenStreetMap ha la stessa licenza, e puoi scriverci per avere il modo in cui sono calcolate.",
  others: "Nessuno di questi progetti partecipa a Hikairn o ne risponde.",
  software: "Hikairn usa anche [software e un carattere fatti da altri].",
} satisfies Legal;
