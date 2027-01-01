import type { Legal } from "./en.ts";

export default {
  changed: (date) => `Última modificación: ${date}.`,
  publisher: "Quién publica Hikairn",
  who: "Hikairn es gratuito y lo publica un particular, que no gana nada con él.",
  contact: "Contacto",
  host: "Alojamiento",

  privacy: "Tus datos",
  nothing:
    "Hikairn funciona sin cuenta, cookies, publicidad ni seguimiento, y entonces no guardamos nada de lo que haces con él.",
  device:
    "Sin cuenta, tus ajustes, incluido tu peso, tus rutas y tus salidas grabadas se quedan en tu dispositivo, igual que las partes del mapa que has visto. Puedes quitar una ruta en la app. Para borrarlo todo, elimina los datos del sitio o desinstala la app. Un enlace que envía una ruta contiene la ruta misma, que nunca recibimos.",
  position:
    "Al abrirse, el mapa pide tu ubicación para empezar allí. Si la niegas, se abre con la Tierra entera y todo lo demás funciona. Tu ubicación solo se usa en tu dispositivo y no llega a nadie, salvo que la envíes tú. Para encontrarla, tu teléfono o tu navegador puede preguntar a un servicio de su fabricante, según tus ajustes.",
  recording:
    "La app de Android solo graba una salida cuando se lo pides. Entonces lee tu ubicación incluso con la pantalla apagada o la app cerrada, hasta que pauses o termines. Mientras graba, se muestra una notificación.",
  asked:
    "Para mostrar el mapa, tu dispositivo pregunta directamente a estos servicios. Cada uno ve tu dirección IP, el tipo de dispositivo o navegador y la parte del mapa que miras. Cuando el mapa empieza donde estás o te sigue, esa parte está a tu alrededor.",
  services: {
    cloudflare:
      "Da el sitio, la app, el tiempo del mapa, las antenas y la lista de webcams. Cuenta cuántos visitantes llegan cada día, y solo guardamos ese número.",
    openfreemap: "Da el mapa de base.",
    openstreetmapUs: "Da los senderos.",
    mapterhorn: "Da el relieve y las fotos.",
    waymarkedTrails: "Da las rutas señalizadas. También ve cuáles abres o guardas.",
    photon:
      "Busca lugares. Ve las palabras a medida que las escribes, tu idioma y más o menos dónde está el mapa.",
    openMeteo: "Da el tiempo. Ve el punto más alto de las rutas que abres.",
  },
  kept: "Cada servicio decide cuánto tiempo guarda esta información. Para saber más, sigue el enlace de su nombre.",
  abroad:
    "Algunos están fuera de la Unión Europea. La Comisión Europea reconoce que Suiza protege bien tus datos, igual que las empresas estadounidenses que se han sumado a su acuerdo con Estados Unidos, como Cloudflare. No conocemos una garantía así para OpenStreetMap US, que dice que no guarda las direcciones IP.",
  basis:
    "Todo esto solo sirve para mostrarte el mapa que pides, que no se puede cargar de otro modo. La ley lo llama interés legítimo (RGPD, artículo 6.1.f).",
  mail: "Si nos escribes, tu mensaje pasa por Cloudflare y por nuestro buzón, y nuestra respuesta por Brevo. Solo sirve para responderte y no se guarda más tiempo del necesario para ello.",
  rights:
    "Puedes pedirnos ver, corregir o borrar lo que te concierne, limitar su uso o ponerle fin. Para lo que guarda uno de los servicios de arriba, también puedes dirigirte directamente a él. Si la respuesta no te convence, puedes reclamar ante la autoridad de protección de datos de tu país o ante [la de Francia].",

  account: "Si creas una cuenta",
  accountUse: [
    "Una cuenta guarda tus rutas, tus salidas y tus ajustes, incluido tu peso, en nuestros servidores en Cloudflare, para que los encuentres en tus otros dispositivos. Nadie más puede verlos en la app.",
    "Inicias sesión a través de Clerk, una empresa estadounidense que se ha unido al acuerdo entre la Unión Europea y Estados Unidos. Guarda tu correo electrónico, tu nombre, tu foto, tu contraseña en una forma ilegible si eliges una, y cuándo y desde dónde inicias sesión. Usa las cookies necesarias para ello. Si inicias sesión con Google, Google lo sabe.",
    "Tu frecuencia cardíaca, que informa sobre tu salud, solo se envía si estás de acuerdo (RGPD, artículo 9.2.a). Puedes cambiar de opinión en cualquier momento en tu cuenta, lo que la borra de nuestros servidores.",
    "Todo esto solo sirve para darte la cuenta que pediste (RGPD, artículo 6.1.b), y lo guardamos hasta que elimines la cuenta, desde su página. Entonces todo se borra de nuestros servidores y de Clerk, y de las copias de seguridad de nuestra base en 30 días como máximo. La copia de seguridad de los ajustes te da todas tus rutas en un archivo.",
  ],

  safety: "Tu seguridad",
  ratings:
    "Las valoraciones te ayudan a preparar una ruta, pero nunca significan que sea segura. Se calculan a partir de mapas y de un relieve que pueden ser erróneos, antiguos o incompletos, y todavía no se han comprobado sobre el terreno.",
  before:
    "Antes de salir, lee los avisos meteorológicos oficiales y el boletín de aludes, y comprueba que el sendero está abierto. Por el camino, confía en lo que ves más que en el mapa, y da la vuelta en caso de duda.",
  phone:
    "Un teléfono puede quedarse sin batería, sin posición o sin red, y el aviso de fuera de ruta puede llegar tarde o no llegar. Lleva algo más para orientarte.",
  emergency: "En una emergencia, llama al 112 en Europa, o al número del país en el que estés.",
  promise:
    "No podemos prometer que Hikairn sea siempre exacto ni que esté siempre disponible. Esto no te quita ninguno de los derechos que te da la ley.",

  sources: "Fuentes y licencias",
  credits: {
    openstreetmap: "Mapa, senderos, rutas señalizadas, lugares y webcams.",
    base: "Mapa de base, servido por OpenFreeMap.",
    trails: "Senderos, de OpenStreetMap.",
    hikes: "Rutas señalizadas, de OpenStreetMap.",
    search: "Búsqueda, en OpenStreetMap.",
    relief: "Relieve y fotos, de muchas fuentes abiertas que enumera su página.",
    weather: "Previsión, de la que sacamos nuestros consejos sobre las condiciones.",
    forecast:
      "Lluvia, nubes, rachas y nieve en el mapa. Las llevamos a la altitud de cada lugar, salvo las nubes.",
    antennas:
      "Antenas, tal como eran en 2021. Las dividimos en archivos pequeños, que tienen la misma licencia.",
    operators: "Nombres de las redes telefónicas.",
  },
  ratingsLicense:
    "Calculamos las valoraciones a partir de OpenStreetMap y del relieve. Lo que añaden a OpenStreetMap tiene la misma licencia, y puedes escribirnos para obtener la forma en que se calculan.",
  others: "Ninguno de estos proyectos participa en Hikairn ni responde por él.",
  software: "Hikairn también usa [programas y una tipografía hechos por otros].",
} satisfies Legal;
