import type { Legal } from "./en.ts";

export default {
  changed: (date) => `Última alteração: ${date}.`,
  publisher: "Quem publica a Hikairn",
  who: "A Hikairn é gratuita e publicada por um particular, que não ganha nada com ela.",
  contact: "Contacto",
  host: "Alojamento",

  privacy: "Os teus dados",
  nothing:
    "A Hikairn funciona sem conta, cookies, publicidade nem rastreio, e nesse caso não guardamos nada do que fazes com ela.",
  device:
    "Sem conta, as tuas definições, incluindo o peso, as tuas caminhadas e as saídas gravadas ficam no teu dispositivo, tal como as partes do mapa que viste. Podes retirar uma caminhada na app. Para apagar tudo, elimina os dados do site ou desinstala a app. Uma ligação que envia uma caminhada contém a própria caminhada, que nunca recebemos.",
  position:
    "Ao abrir, o mapa pede a tua localização para começar aí. Se recusares, abre na Terra inteira e tudo o resto funciona. A tua localização só é usada no teu dispositivo e não vai para ninguém, a não ser que a envies. Para a encontrar, o teu telemóvel ou navegador pode perguntar a um serviço do seu fabricante, conforme as tuas definições.",
  recording:
    "A app Android só grava uma saída quando o pedes. Lê então a tua localização mesmo com o ecrã desligado ou a app fechada, até fazeres uma pausa ou terminares. Durante a gravação, é mostrada uma notificação.",
  asked:
    "Para mostrar o mapa, o teu dispositivo pede dados diretamente a estes serviços. Cada um vê o teu endereço IP, o tipo de dispositivo ou navegador e a parte do mapa que estás a ver. Quando o mapa começa onde estás ou te segue, essa parte está à tua volta.",
  services: {
    cloudflare:
      "Fornece o site, a app, a meteorologia do mapa, as antenas e a lista de webcams. Conta quantos visitantes chegam cada dia, e só guardamos esse número.",
    openfreemap: "Fornece o mapa de base.",
    openstreetmapUs: "Fornece os trilhos.",
    mapterhorn: "Fornece o relevo e as fotografias.",
    waymarkedTrails: "Fornece as caminhadas sinalizadas. Também vê quais abres ou guardas.",
    photon:
      "Procura lugares. Vê as palavras à medida que as escreves, a tua língua e mais ou menos onde está o mapa.",
    openMeteo: "Fornece a meteorologia. Vê o ponto mais alto das caminhadas que abres.",
  },
  kept: "Cada serviço decide durante quanto tempo guarda estas informações. Para saberes mais, segue a ligação no nome dele.",
  abroad:
    "Alguns estão fora da União Europeia. A Comissão Europeia reconhece que a Suíça protege bem os teus dados, tal como as empresas americanas que aderiram ao seu acordo com os Estados Unidos, o que a Cloudflare fez. Não conhecemos uma garantia dessas para o OpenStreetMap US, que diz não guardar os endereços IP.",
  basis:
    "Tudo isto só serve para te mostrar o mapa que pedes, que não pode carregar de outra forma. A lei chama-lhe interesse legítimo (RGPD, artigo 6.1.f).",
  mail: "Se nos escreveres, a tua mensagem passa pela Cloudflare e pela nossa caixa de correio, e a nossa resposta pela Brevo. Só serve para te responder e não é guardada mais tempo do que o necessário para isso.",
  rights:
    "Podes pedir-nos para ver, corrigir ou apagar o que te diz respeito, limitar o seu uso ou pôr-lhe fim. Para o que um dos serviços acima guarda, também podes dirigir-te diretamente a ele. Se a resposta não te satisfizer, podes reclamar junto da autoridade de proteção de dados do teu país ou [da francesa].",

  account: "Se criares uma conta",
  accountUse: [
    "Uma conta guarda as tuas caminhadas, as tuas saídas e as tuas definições, incluindo o peso, nos nossos servidores na Cloudflare, para as encontrares nos teus outros dispositivos. Mais ninguém as pode ver na app.",
    "A sessão é iniciada através da Clerk, uma empresa americana que aderiu ao acordo entre a União Europeia e os Estados Unidos. Ela guarda o teu endereço de e-mail, o teu nome, a tua foto, a tua palavra-passe numa forma ilegível se escolheres uma, e quando e de onde inicias sessão. Usa os cookies necessários para isso. Se iniciares sessão com o Google, o Google sabe.",
    "A tua frequência cardíaca, que diz algo sobre a tua saúde, só é enviada se concordares (RGPD, artigo 9.º, n.º 2, alínea a). Podes mudar de ideias a qualquer momento na tua conta, o que a apaga dos nossos servidores.",
    "Tudo isto só serve para te dar a conta que pediste (RGPD, artigo 6.º, n.º 1, alínea b), e guardamo-lo até eliminares a conta, na página dela. Tudo é então apagado dos nossos servidores e da Clerk, e das cópias de segurança da nossa base em 30 dias no máximo. A cópia de segurança nas definições dá-te todas as tuas caminhadas num ficheiro.",
  ],

  safety: "A tua segurança",
  ratings:
    "As avaliações ajudam-te a preparar uma caminhada, mas nunca querem dizer que é segura. São calculadas a partir de mapas e de um relevo que podem estar errados, antigos ou incompletos, e ainda não foram verificadas no terreno.",
  before:
    "Antes de partires, lê os avisos meteorológicos oficiais e o boletim de avalanches, e confirma que o trilho está aberto. Pelo caminho, confia mais no que vês do que no mapa, e volta para trás em caso de dúvida.",
  phone:
    "Um telemóvel pode ficar sem bateria, sem localização ou sem rede, e o aviso de fora do percurso pode chegar tarde ou não chegar. Leva mais alguma coisa para te orientares.",
  emergency: "Numa emergência, liga para o 112 na Europa, ou para o número do país onde estás.",
  promise:
    "Não podemos prometer que a Hikairn esteja sempre certa ou sempre disponível. Isto não te retira nenhum dos direitos que a lei te dá.",

  sources: "Fontes e licenças",
  credits: {
    openstreetmap: "Mapa, trilhos, caminhadas sinalizadas, lugares e webcams.",
    base: "Mapa de base, servido pelo OpenFreeMap.",
    trails: "Trilhos, do OpenStreetMap.",
    hikes: "Caminhadas sinalizadas, do OpenStreetMap.",
    search: "Pesquisa, no OpenStreetMap.",
    relief: "Relevo e fotografias, de muitas fontes abertas que a sua página enumera.",
    weather: "Previsão, da qual tiramos os nossos conselhos sobre as condições.",
    forecast:
      "Chuva, nuvens, rajadas e neve no mapa. Ajustamo-las à altitude de cada lugar, exceto as nuvens.",
    antennas:
      "Antenas, tal como eram em 2021. Dividimo-las em ficheiros pequenos, que têm a mesma licença.",
    operators: "Nomes das redes telefónicas.",
  },
  ratingsLicense:
    "Calculamos as avaliações a partir do OpenStreetMap e do relevo. O que elas acrescentam ao OpenStreetMap tem a mesma licença, e podes escrever-nos para obteres a forma como são calculadas.",
  others: "Nenhum destes projetos participa na Hikairn nem responde por ela.",
  software: "A Hikairn também usa [programas e um tipo de letra feitos por outros].",
} satisfies Legal;
