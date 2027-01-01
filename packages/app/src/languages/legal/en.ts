/** What stands between brackets is a link. */
const en = {
  changed: (date: string) => `Last changed on ${date}.`,
  publisher: "Who publishes Hikairn",
  who: "Hikairn is free, and published by a private person who earns nothing from it.",
  contact: "Contact",
  host: "Host",

  privacy: "Your data",
  nothing:
    "Hikairn works without an account, cookies, ads or tracking, and we then keep nothing of what you do with it.",
  device:
    "Without an account, your settings, with your weight, your hikes and your recorded walks stay on your device, like the parts of the map that you have seen. You can remove a hike in the app. To remove everything, clear the data of the site, or uninstall the app. A link that sends a hike holds the hike itself, which we never receive.",
  position:
    "When the map opens, it asks for your position to start there. If you refuse, it opens on the whole Earth, and everything else works. Your position is only used on your device, and nobody gets it unless you send it yourself. To find it, your phone or your browser may ask a service of its maker, depending on your settings.",
  recording:
    "The Android app only records a walk when you ask for it. It then reads your position even with the screen off or the app closed, until you pause or finish. A notification shows while it records.",
  asked:
    "To show the map, your device asks these services directly. Each one sees your IP address, what kind of device or browser you have, and which part of the map you are looking at. When the map starts where you are or follows you, that part is around you.",
  services: {
    cloudflare:
      "Gives the site, the app, the forecast on the map, the antennas and the list of webcams. Counts how many visitors come each day, and we only keep this number.",
    openfreemap: "Gives the base map.",
    openstreetmapUs: "Gives the trails.",
    mapterhorn: "Gives the relief and the photos.",
    waymarkedTrails: "Gives the marked hikes. Also sees which ones you open or save.",
    photon:
      "Finds places. As you type, sees the words, your language and roughly where the map is.",
    openMeteo: "Gives the weather. Sees the highest point of the hikes that you open.",
  },
  kept: "Each service decides how long it keeps this. For details, follow the link on its name.",
  abroad:
    "Some of them are outside the European Union. The European Commission recognizes that Switzerland protects your data well, like the American companies that joined its agreement with the United States, which Cloudflare did. We know of no such guarantee for OpenStreetMap US, which says that it does not store IP addresses.",
  basis:
    "This only serves to show you the map that you ask for, which cannot load without it. The law calls it a legitimate interest (GDPR, article 6.1.f).",
  mail: "If you write to us, your message goes through Cloudflare and our mailbox, and our answer through Brevo. It only serves to answer you, and is not kept longer than that needs.",
  rights:
    "You can ask us to see, correct or delete what concerns you, to limit its use, or to stop it. For what a service above keeps, you can also ask it directly. If you are not satisfied, you can complain to the data protection authority of your country, or to [the one in France].",

  account: "If you create an account",
  accountUse: [
    "An account keeps your hikes, your walks and your settings, with your weight, on our servers at Cloudflare, so that you find them on your other devices. Nobody else can see them in the app.",
    "You sign in through Clerk, an American company that has joined the agreement between the European Union and the United States. It keeps your email address, your name, your picture, your password in a form that nobody can read if you choose one, and when and from where you signed in. It uses the cookies that this needs. If you sign in with Google, Google knows about it.",
    "Your heart rate, which tells about your health, is only sent if you agree to it (GDPR, article 9.2.a). You can change your mind at any time in your account, which erases it from our servers.",
    "We only use all of this to provide the account that you asked for (GDPR, article 6.1.b), and keep it until you delete the account, from its page. That erases everything from our servers and from Clerk, and from the safety copies of our database within 30 days. The backup in the settings gives you all your hikes in a file.",
  ],

  safety: "Your safety",
  ratings:
    "The ratings help you prepare a hike, but they never mean that it is safe. They are worked out from maps and relief that can be wrong, old or incomplete, and have not been checked on the ground yet.",
  before:
    "Before you leave, read the official weather warnings and the avalanche bulletin, and check that the trail is open. On the way, trust what you see more than the map, and turn back when in doubt.",
  phone:
    "A phone can lose its battery, its position or its network, and the off-route warning can come late or not at all. Take something else to find your way.",
  emergency: "In an emergency, call 112 in Europe, or the number of the country where you are.",
  promise:
    "We cannot promise that Hikairn is always right or always there. This takes away none of the rights that the law gives you.",

  sources: "Sources and licenses",
  credits: {
    openstreetmap: "Map, trails, marked hikes, places and webcams.",
    base: "Base map, served by OpenFreeMap.",
    trails: "Trails, from OpenStreetMap.",
    hikes: "Marked hikes, from OpenStreetMap.",
    search: "Search, in OpenStreetMap.",
    relief: "Relief and photos, from many open sources that its page lists.",
    weather: "Forecast, from which we work out our advice on the conditions.",
    forecast:
      "Rain, clouds, gusts and snow on the map. We bring them to the altitude of each place, except the clouds.",
    antennas:
      "Antennas, as they were in 2021. We cut them into small files, which are under the same license.",
    operators: "Names of the phone networks.",
  },
  ratingsLicense:
    "We work out the ratings from OpenStreetMap and the relief. What they add to OpenStreetMap is under the same license, and you can write to us to get how they are made.",
  others: "None of these projects takes part in Hikairn or answers for it.",
  software: "Hikairn also uses [software and a font made by others].",
};

export type Legal = typeof en;
export default en;
