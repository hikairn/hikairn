import type { Legal } from "./en.ts";

export default {
  changed: (date) => `Dernière modification le ${date}.`,
  publisher: "Qui publie Hikairn",
  who: "Hikairn est gratuit et publié par un particulier, qui n'en tire aucun revenu.",
  contact: "Contact",
  host: "Hébergeur",

  privacy: "Tes données",
  nothing:
    "Hikairn fonctionne sans compte, cookies, publicité ni suivi, et nous ne gardons alors rien de ce que tu y fais.",
  device:
    "Sans compte, tes réglages, dont ton poids, tes randos et tes sorties enregistrées restent sur ton appareil, comme les parties de la carte que tu as vues. Tu peux retirer une rando dans l'app. Pour tout effacer, supprime les données du site ou désinstalle l'app. Un lien qui envoie une rando contient la rando elle-même, que nous ne recevons jamais.",
  position:
    "À l'ouverture, la carte demande ta position pour partir de là. Si tu refuses, elle s'ouvre sur la Terre entière et tout le reste marche. Ta position ne sert que sur ton appareil, et personne ne la reçoit sauf si tu l'envoies toi-même. Pour la trouver, ton téléphone ou ton navigateur peut interroger un service de son fabricant, selon tes réglages.",
  recording:
    "L'app Android n'enregistre une sortie que si tu le demandes. Elle lit alors ta position même quand l'écran est éteint ou l'app fermée, jusqu'à ce que tu mettes en pause ou termines. Une notification s'affiche pendant l'enregistrement.",
  asked:
    "Pour afficher la carte, ton appareil interroge directement ces services. Chacun voit ton adresse IP, le type de ton appareil ou de ton navigateur, et la partie de la carte que tu regardes. Quand la carte part de là où tu es ou te suit, cette partie est autour de toi.",
  services: {
    cloudflare:
      "Fournit le site, l'app, la météo de la carte, les antennes et la liste des webcams. Compte combien de visiteurs viennent chaque jour, et nous ne gardons que ce nombre.",
    openfreemap: "Fournit le fond de carte.",
    openstreetmapUs: "Fournit les sentiers.",
    mapterhorn: "Fournit le relief et les photos.",
    waymarkedTrails: "Fournit les randos balisées. Voit aussi celles que tu ouvres ou enregistres.",
    photon:
      "Cherche les lieux. Voit les mots à mesure que tu les tapes, ta langue et à peu près où se trouve la carte.",
    openMeteo: "Fournit la météo. Voit le point le plus haut des randos que tu ouvres.",
  },
  kept: "Chaque service décide combien de temps il garde ces informations. Pour en savoir plus, suis le lien sur son nom.",
  abroad:
    "Certains sont hors de l'Union européenne. La Commission européenne reconnaît que la Suisse protège bien tes données, tout comme les entreprises américaines qui ont rejoint son accord avec les États-Unis, ce qu'a fait Cloudflare. Nous ne connaissons pas de garantie de ce genre pour OpenStreetMap US, qui dit ne pas conserver les adresses IP.",
  basis:
    "Tout cela ne sert qu'à te montrer la carte que tu demandes, qui ne peut pas se charger autrement. La loi appelle cela un intérêt légitime (RGPD, article 6.1.f).",
  mail: "Si tu nous écris, ton message passe par Cloudflare et par notre messagerie, et notre réponse par Brevo. Il ne sert qu'à te répondre et n'est pas gardé plus longtemps qu'il ne le faut pour cela.",
  rights:
    "Tu peux nous demander de voir, corriger ou effacer ce qui te concerne, d'en limiter l'usage ou d'y mettre fin. Pour ce que garde un des services ci-dessus, tu peux aussi t'adresser directement à lui. Si la réponse ne te convient pas, tu peux te plaindre à l'autorité de protection des données de ton pays, [la CNIL en France].",

  account: "Si tu crées un compte",
  accountUse: [
    "Un compte garde tes randos, tes sorties et tes réglages, dont ton poids, sur nos serveurs chez Cloudflare, pour que tu les retrouves sur tes autres appareils. Personne d'autre ne peut les voir dans l'app.",
    "La connexion passe par Clerk, une entreprise américaine qui a rejoint l'accord entre l'Union européenne et les États-Unis. Elle garde ton adresse e-mail, ton nom, ta photo, ton mot de passe sous une forme illisible si tu en choisis un, ainsi que le moment et l'endroit de tes connexions. Elle utilise les cookies nécessaires pour cela. Si tu te connectes avec Google, Google le sait.",
    "Ta fréquence cardiaque, qui renseigne sur ta santé, n'est envoyée que si tu es d'accord (RGPD, article 9.2.a). Tu peux changer d'avis à tout moment dans ton compte, ce qui l'efface de nos serveurs.",
    "Tout cela ne sert qu'à te fournir le compte que tu as demandé (RGPD, article 6.1.b), et nous le gardons jusqu'à ce que tu supprimes le compte, depuis sa page. Tout est alors effacé de nos serveurs et de chez Clerk, puis des copies de secours de notre base en 30 jours au plus. La sauvegarde dans les réglages te donne toutes tes randos dans un fichier.",
  ],

  safety: "Ta sécurité",
  ratings:
    "Les notes t'aident à préparer une rando, mais ne veulent jamais dire qu'elle est sûre. Elles sont calculées à partir de cartes et d'un relief qui peuvent être faux, anciens ou incomplets, et n'ont pas encore été vérifiées sur le terrain.",
  before:
    "Avant de partir, lis les alertes météo officielles et le bulletin avalanche, et vérifie que le sentier est ouvert. En chemin, fie-toi à ce que tu vois plus qu'à la carte, et fais demi-tour en cas de doute.",
  phone:
    "Un téléphone peut perdre sa batterie, sa position ou son réseau, et l'alerte hors itinéraire peut arriver tard ou pas du tout. Emporte autre chose pour t'orienter.",
  emergency: "En cas d'urgence, appelle le 112 en Europe, ou le numéro du pays où tu es.",
  promise:
    "Nous ne pouvons pas promettre que Hikairn soit toujours juste ou toujours disponible. Cela ne t'enlève aucun des droits que la loi te donne.",

  sources: "Sources et licences",
  credits: {
    openstreetmap: "Carte, sentiers, randos balisées, lieux et webcams.",
    base: "Fond de carte, servi par OpenFreeMap.",
    trails: "Sentiers, tirés d'OpenStreetMap.",
    hikes: "Randos balisées, tirées d'OpenStreetMap.",
    search: "Recherche, dans OpenStreetMap.",
    relief: "Relief et photos, tirés de nombreuses sources ouvertes dont sa page donne la liste.",
    weather: "Prévision, dont nous tirons nos conseils sur les conditions.",
    forecast:
      "Pluie, nuages, rafales et neige sur la carte. Nous les ramenons à l'altitude de chaque endroit, sauf les nuages.",
    antennas:
      "Antennes, telles qu'elles étaient en 2021. Nous les découpons en petits fichiers, qui sont sous la même licence.",
    operators: "Noms des réseaux de téléphone.",
  },
  ratingsLicense:
    "Nous calculons les notes à partir d'OpenStreetMap et du relief. Ce qu'elles ajoutent à OpenStreetMap est sous la même licence, et tu peux nous écrire pour obtenir la façon dont elles sont calculées.",
  others: "Aucun de ces projets ne participe à Hikairn ni n'en répond.",
  software: "Hikairn utilise aussi [des logiciels et une police faits par d'autres].",
} satisfies Legal;
