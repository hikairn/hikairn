# Appli 1 : carte de randonnée (site web + téléphone)

Cahier des charges fonctionnel, version 1, 27 décembre 2026.

Ce document décrit **ce que l'appli doit faire**, pas à quoi elle ressemble. Le prototype `carte-rando.html` sert de base d'idées, pas de code à reprendre.

**Comment le lire**

- **[D]** : tu l'as demandé. **[P]** : c'est ma proposition, à garder ou à rayer.
- **V1** : indispensable pour s'en servir en vrai. **V2** : ensuite. **Plus tard** : pas avant que le reste marche.

---

## 1. L'idée

Une carte de randonnée mondiale, dans l'esprit de Bergfex, qui répond à une question avant toutes les autres :

> **Est-ce que cette randonnée est faite pour moi, aujourd'hui ?**

Elle y répond avec la difficulté, l'exposition au vide et les conditions du jour. Elle sert ensuite à suivre et à enregistrer la sortie.

### Ce qui n'est pas négociable

| Règle | Origine |
|---|---|
| Un seul code pour le site, Android et iPhone, avec Expo | [D] |
| Pas d'abonnement | [D] |
| Tout se charge à la volée, sans rien télécharger avant de commencer | [D] |
| Possibilité de télécharger une région, sans y être obligé | [D] |
| Couverture mondiale | [D] |
| Le moins de sources de données possible, derrière une seule API | [D] |
| Simple et joli : peu de choses à l'écran, le détail à la demande | [D] |
| S'appuyer sur des outils connus et bien maintenus plutôt que tout refaire | [D], tel que je l'ai compris |
| La difficulté et l'exposition sont le cœur du produit | [D] |

### Ce que l'appli n'est pas

- Un réseau social. [P]
- Un GPS de voiture ou de ville. [P]
- Un habillage d'OsmAnd ou d'une autre appli existante. [D]

---

## 2. Difficulté : la fonction la plus importante

### 2.1 Cinq notes séparées, jamais une moyenne

Une rando longue et facile n'a rien à voir avec une rando courte et vertigineuse. L'appli affiche donc cinq axes. [P]

| Axe | Question | Échelle |
|---|---|---|
| **Technique** | Faut-il mettre les mains, avoir le pied sûr ? | T1 à T6 (Club alpin suisse) |
| **Exposition** | Que se passe-t-il si je tombe ? | E0 à E4 (section 3) |
| **Effort** | Est-ce que je vais tenir ? | Distance, dénivelé, durée |
| **Orientation** | Est-ce que je vais trouver le chemin ? | Évident, à suivre, à chercher |
| **Conditions du jour** | Est-ce que ça change quelque chose aujourd'hui ? | Rien à signaler, attention, déconseillé |

### 2.2 Exigences

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| DIF-1 | Donner une cotation T1 à T6 à chaque tronçon de sentier | V1 | [D] |
| DIF-2 | Noter une rando d'après son **passage le plus dur**, et dire sur quelle longueur | V1 | [P] |
| DIF-3 | Expliquer la note en phrases : où, combien de mètres, pourquoi | V1 | [P] |
| DIF-4 | Montrer le passage le plus dur sur la carte en un geste | V1 | [P] |
| DIF-5 | Distinguer visiblement une cotation **relevée** d'une cotation **estimée** | V1 | [P] |
| DIF-6 | Écrire « au moins T2 » quand une partie du parcours n'est pas cotée | V1 | [P] |
| DIF-7 | Filtrer les sentiers et itinéraires par technique **et** par exposition maximales | V1 | [D] |
| DIF-8 | Calculer un itinéraire qui respecte ces limites | V1 | [D] |
| DIF-9 | Si rien ne passe, dire quelle limite bloque et à quel endroit | V1 | [P] |
| DIF-10 | Permettre un profil personnel : allure, technique et exposition acceptées | V2 | [P] |
| DIF-11 | Laisser corriger une note après une sortie, et s'en servir pour recalibrer les estimations | V2 | [P] |

### 2.3 D'où vient la cotation

1. Celle d'OpenStreetMap (`sac_scale`), quand elle existe.
2. Sinon, une estimation depuis la pente, le relief et le type de sol.
3. Une estimation ne dépasse jamais **T4** : le relief seul ne permet pas de reconnaître du T5 ou du T6.

Si le relief contredit fortement une cotation, l'appli garde la cotation et affiche « à vérifier ».

---

## 3. Exposition au vide

### 3.1 Définition

**L'exposition mesure les conséquences d'une chute, pas la difficulté à marcher.** Un large chemin en balcon peut être facile et très exposé. Une pente d'herbe à 40° est exposée même sans falaise.

### 3.2 Échelle proposée [P]

| Niveau | En clair | Hauteur de chute ou de glissade probable |
|---|---|---|
| E0 | Pas de vide | Moins de 2 m |
| E1 | Faible | 2 à 5 m |
| E2 | Marquée, gênante en cas de vertige | 5 à 15 m |
| E3 | Forte, chute grave | 15 à 50 m |
| E4 | Très forte, chute sans doute mortelle | Plus de 50 m |

Ces seuils sont un **point de départ à calibrer**, pas une norme. Une chute de moins de 5 m peut déjà être grave.

### 3.3 Calcul, en principe

Tous les 5 à 10 m le long du sentier, de chaque côté :

1. Partir du bord et suivre la ligne de plus grande pente.
2. Continuer tant que le terrain est trop raide pour s'arrêter (environ 35° et plus).
3. Mesurer la hauteur perdue avant une zone où l'on s'arrêterait.
4. Tenir compte de la distance entre le sentier et ce bord.
5. Refaire le calcul en décalant le tracé d'une dizaine de mètres, car un tracé n'est jamais exact. Garder le pire cas plausible et afficher l'écart.

### 3.4 Exigences

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| EXP-1 | Colorer chaque sentier et chaque itinéraire selon l'exposition | V1 | [D] |
| EXP-2 | Indiquer le côté du vide : gauche, droite, ou les deux | V1 | [P] |
| EXP-3 | Donner la longueur cumulée et le plus long passage d'un trait à chaque niveau | V1 | [P] |
| EXP-4 | Afficher la **précision du relief utilisé** à cet endroit | V1 | [P] |
| EXP-5 | Ne donner **aucune note** quand le relief est trop grossier (30 m), mais écrire « exposition inconnue » | V1 | [P] |
| EXP-6 | Signaler câbles, échelles et passages équipés quand ils sont connus | V1 | [P] |
| EXP-7 | Proposer un mode « vertige » qui évite E2 et plus | V2 | [P] |
| EXP-8 | Afficher l'exposition comme une couche sur toute la carte, même hors sentier | V2 | [P] |
| EXP-9 | Prévenir pendant la marche avant un passage exposé | V2 | [P] |

### 3.5 Limites à écrire dans l'appli

- Même à 50 cm, le relief ne montre ni la largeur exacte du sentier, ni une main courante, ni un surplomb.
- Les arbres peuvent masquer la sensation de vide, sans réduire le danger.
- Une exposition faible à l'écran n'est jamais une garantie.

---

## 4. Carte

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| CAR-1 | Se charger à la volée, partout dans le monde | V1 | [D] |
| CAR-2 | Afficher sentiers, relief ombré, courbes de niveau, sommets, refuges et points d'eau | V1 | [P] |
| CAR-3 | Colorer les sentiers par technique, exposition ou pente | V1 | [D] |
| CAR-4 | Passer en vue 3D | V1 sur le site, V2 sur téléphone | [D] |
| CAR-5 | Afficher une vue satellite | V2 | [P] |
| CAR-6 | Chercher un lieu, un sommet, un refuge | V1 | [D] |
| CAR-7 | Donner les informations d'un point touché : altitude, pente, réseau estimé | V1 | [P] |
| CAR-8 | Afficher une seule couche de couleur à la fois, pour rester lisible | V1 | [P] |
| CAR-9 | « Marcher » : suivre l'itinéraire en 3D, comme dans le prototype | V2 | [D] |

---

## 5. Itinéraires

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| ITI-1 | Créer un trajet en touchant départ, étapes et arrivée, en suivant les sentiers | V1 | [D] |
| ITI-2 | Proposer des boucles depuis un point, selon durée, dénivelé et limites choisies | V2 | [P] |
| ITI-3 | Afficher un profil d'altitude coloré, relié à la carte | V1 | [D] |
| ITI-4 | Importer et exporter un GPX | V1 | [D] |
| ITI-5 | Analyser un GPX importé comme un itinéraire de l'appli | V1 | [D] |
| ITI-6 | Trouver les randos connues d'une zone et les trier par difficulté, durée et distance | V1 | [D] |
| ITI-7 | Comparer deux variantes | V2 | [P] |
| ITI-8 | Partager un itinéraire par un simple lien | V2 | [P] |

La durée suit la règle suisse ou allemande usuelle, puis s'ajuste à l'allure réelle de l'utilisateur en V2.

---

## 6. Conditions du jour

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| MET-1 | Donner la météo heure par heure **à l'altitude du parcours**, au départ et au point haut | V1 | [D] |
| MET-2 | Séparer nuages bas, moyens et hauts, et dire si le sommet risque d'être dans les nuages | V1 | [D] |
| MET-3 | Afficher l'enneigement estimé et la limite du gel | V1 | [D] |
| MET-4 | Afficher les alertes locales officielles, avec leur source et leur heure | V1 | [D] |
| MET-5 | Afficher le bulletin d'avalanche du massif quand il existe | V1 | [P] |
| MET-6 | Séparer clairement une alerte officielle d'un avertissement calculé par l'appli | V1 | [P] |
| MET-7 | Prévenir que la cotation ne vaut plus quand il y a de la neige | V1 | [P] |
| MET-8 | Caler la météo sur l'heure de passage prévue à chaque endroit | V2 | [P] |
| MET-9 | Afficher nuages et neige comme couches sur la carte, avec un curseur de temps | V2 | [D] |
| MET-10 | Suivre une rando enregistrée et notifier un bon créneau ou une alerte | Plus tard | [P] |

Une donnée absente s'affiche « inconnue », **jamais** « rien à signaler ».

---

## 7. Réseau mobile estimé

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| RES-1 | Afficher une couche de réception estimée, par opérateur | V2 | [D] |
| RES-2 | Utiliser les cartes officielles quand elles existent (en France, l'Arcep) | V2 | [P] |
| RES-3 | Ailleurs, estimer depuis les antennes connues **et le relief** : une montagne coupe le signal | V2 | [D] |
| RES-4 | Montrer sur le profil où le réseau disparaît, et le dernier point où il est probable | V2 | [P] |
| RES-5 | Indiquer le niveau de confiance : carte officielle, estimation, inconnu | V2 | [P] |
| RES-6 | Mesurer la réception réelle pendant une sortie, avec accord, pour corriger la carte | Plus tard | [P] |

Avertissement permanent : **une zone couverte ne garantit pas de pouvoir appeler les secours.**

---

## 8. Suivi et enregistrement

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| SUI-1 | Enregistrer une sortie, écran éteint et sans réseau | V1, téléphone | [D] |
| SUI-2 | Ne rien perdre si l'appli se ferme ou si la batterie se vide | V1 | [P] |
| SUI-3 | Mettre en pause, reprendre, terminer | V1 | [P] |
| SUI-4 | Afficher en direct position, distance, montée, durée et reste à faire | V1 | [D] |
| SUI-5 | Télécharger la trace en GPX, comme sur Strava | V1 | [D] |
| SUI-6 | Garder un historique avec statistiques et carte de chaque sortie | V1 | [D] |
| SUI-7 | Prévenir quand on s'écarte du tracé | V2 | [P] |
| SUI-8 | Choisir entre précision et autonomie | V2 | [P] |
| SUI-9 | Comparer prévu et réel | V2 | [P] |
| SUI-10 | Accrocher des photos à l'endroit où elles ont été prises | Plus tard | [P] |
| SUI-11 | Envoyer une sortie vers Strava | Plus tard | [P] |

**À savoir :** un site web ne peut pas enregistrer écran éteint. Cette partie n'existe donc vraiment que dans l'appli. Le site affiche l'historique et l'analyse.

---

## 9. En ligne et hors ligne

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| HOR-1 | Marcher tout de suite en ligne, sans téléchargement ni compte | V1 | [D] |
| HOR-2 | Garder automatiquement ce qui a déjà été vu | V1 | [P] |
| HOR-3 | Télécharger **un itinéraire et ses alentours** en un geste | V1 | [P] |
| HOR-4 | Télécharger une région entière, avec sa taille affichée avant | V2 | [D] |
| HOR-5 | Inclure carte, relief, difficulté et exposition dans le téléchargement | V1 | [P] |
| HOR-6 | Afficher l'âge de la dernière météo reçue | V1 | [P] |
| HOR-7 | Gérer et supprimer les téléchargements | V1 | [P] |

---

## 10. Compte et vie privée

| N° | L'appli doit… | Priorité | |
|---|---|---|---|
| VIE-1 | S'utiliser sans compte | V1 | [P] |
| VIE-2 | Garder les sorties sur l'appareil par défaut | V1 | [P] |
| VIE-3 | Synchroniser téléphone et site, seulement si on l'active | V2 | [P] |
| VIE-4 | Tout exporter et tout supprimer facilement | V1 | [P] |
| VIE-5 | Ne contenir ni publicité ni pistage | V1 | [P] |

---

## 11. Une seule API, peu de sources

L'écran ne parle **jamais** directement à une source. Il passe par une API interne, reprise du prototype :

| Fonction | Rend |
|---|---|
| `relief(points)` | Altitudes, avec leur précision |
| `sentiers(zone)` | Tronçons, cotations et leur origine |
| `analyser(tracé)` | Les cinq axes de difficulté, tronçon par tronçon |
| `conditions(tracé, date)` | Météo, neige, alertes, avalanche |
| `reseau(tracé, opérateur)` | Réception estimée et confiance |
| `chercher(texte)` | Lieux |

**Chaque réponse porte sa source, sa date et son niveau de confiance.**

### Sources retenues

| Besoin | Source | Pourquoi | Couverture |
|---|---|---|---|
| Fond de carte, sentiers, lieux | OpenStreetMap | La seule base mondiale ouverte de sentiers cotés | Monde, détail variable |
| Relief | [Mapterhorn](https://mapterhorn.com) | **Un seul format** : 30 m partout, 1 m ou plus fin là où un pays publie ses relevés | Monde |
| Météo, nuages, neige | [Open-Meteo](https://open-meteo.com/en/terms) | Un seul service, sans clé | Monde |
| Alertes et avalanche | Services officiels | Aucune source mondiale unique n'existe | Par pays |
| Réseau mobile | [Arcep](https://data.arcep.fr/mobile/couvertures_theoriques/index.html), puis OpenCelliD | Officiel en France, collaboratif ailleurs | France, puis monde |

Trois sources couvrent l'essentiel. **Seuls les alertes et le réseau obligent à traiter chaque pays à part**, donc on commence par la France et la Suisse.

### Points de vigilance

- **Open-Meteo** : gratuit sous 10 000 appels par jour, pour un usage non commercial, donc sans abonnement ni publicité.
- **Serveurs publics d'OpenStreetMap** : souvent saturés, je l'ai constaté pendant le prototype. L'appli doit avoir ses propres tuiles de sentiers.
- **Avalanche en France** : l'API de Météo-France demande une clé, qui doit rester sur un petit serveur, pas dans l'appli.
- **Arcep** : cartes 2G, 3G et 4G seulement, pas la 5G.
- **Mapterhorn** : projet jeune. Prévoir d'héberger une copie des zones utiles, et vérifier la précision réelle en France avant de fixer les seuils d'exposition.

---

## 12. Contraintes techniques

- **Expo** pour le site, Android et iPhone.
- **MapLibre** pour la carte : libre, connu et maintenu.
- **Difficulté et exposition calculées à l'avance** et servies comme des tuiles pour les sentiers. Le même calcul tourne sur l'appareil pour un GPX importé.
- **Serveur minimal** : fichiers statiques, plus un petit relais pour les clés et la mise en cache.

### Le vrai risque du « un seul code »

La carte n'utilise pas le même moteur sur le site et sur téléphone, et **la 3D n'est pas encore dans la version stable de MapLibre pour téléphone** (elle est en développement actif fin 2026). Deux options :

| Option | Pour | Contre |
|---|---|---|
| **A. La carte web, intégrée aussi dans l'appli** | Vraiment un seul code, 3D partout | Moins fluide, hors ligne à construire |
| **B. Un moteur natif sur téléphone** | Plus fluide, hors ligne déjà prévu | Deux versions de la carte, pas de 3D sur téléphone pour l'instant |

Ma recommandation est **A**, à condition de réussir d'abord un essai court : fluidité sur un téléphone moyen, hors ligne, et consommation pendant quatre heures d'enregistrement. Sinon, B.

---

## 13. Sécurité

- L'appli aide à préparer. Elle ne dit **jamais** qu'une rando est « sûre ».
- Une donnée manquante est toujours visible.
- Dans le doute, la note est la plus sévère.
- Les numéros de secours du pays et la position exacte sont accessibles hors ligne. [P]

---

## 14. Style : rien qui fasse « généré par IA » [D]

Ces règles valent pour l'interface, les textes, les messages d'erreur et la page de présentation, **dans toutes les langues**.

### Textes

- Pas de point médian (·) pour séparer des infos : colonnes, retour à la ligne ou virgule.
- Pas de tiret long.
- Pas de phrase très longue, ni de suite de phrases très courtes.
- Pas de phrase vide, de slogan, ni de formule du type « pas seulement X, mais Y ».
- Pas de jargon technique ni de détail sur le fonctionnement interne.
- Pas de texte qui explique une évidence.
- Un bouton dit ce qu'il fait, avec un verbe.

### Visuel

- Pas de petit texte au-dessus des titres (« eyebrow »).
- Pas de dégradé décoratif, ni sur le texte, ni en fond.
- Pas d'effet de verre, de halo, ni de bande colorée sur le côté des cartes.
- Pas de cartes dans des cartes, ni de carte autour de chaque élément.
- Pas d'emoji ni d'étincelles en guise d'icônes.
- Pas de logo ni d'illustration générés par IA sans demande explicite.
- Pas d'information ou de bouton en double sur un même écran.

### Propre à cette appli [P]

- Sur la carte, la couleur est réservée aux données : difficulté, exposition, pente, réseau. L'interface reste neutre, sinon les sentiers deviennent illisibles.
- Un avertissement de sécurité reste court, mais **ne se supprime jamais** au nom de la sobriété.

### Vérification

- Utiliser **un seul** skill de design, par exemple Impeccable, pour éviter les consignes contradictoires.
- Relire chaque écran à voix haute : ce qui n'aide ni à comprendre ni à agir disparaît.
- Chercher « · » et « — » dans les textes avant chaque version : aucun résultat attendu.

---

## 15. Ordre de construction

| Étape | Contenu | C'est réussi quand… |
|---|---|---|
| 0. Essais | Option A ou B ; relief Mapterhorn sur 3 sentiers connus | Le choix est fait, chiffres à l'appui |
| 1. Moteur | Difficulté et exposition depuis un GPX | Les notes collent à ton ressenti sur **10 randos que tu as faites** |
| 2. Site | Carte, filtres, itinéraires, profil, conditions | Tu prépares une vraie sortie avec |
| 3. Téléphone | Suivi, GPX, hors ligne | Une journée complète enregistrée sans perte |
| 4. Réseau | Couche estimée, France puis ailleurs | Les zones sans réseau correspondent au terrain |
| 5. Suite | Le reste de V2 | |

L'étape 1 passe avant l'interface : si la note est mauvaise, le reste ne sert à rien.

---

## 16. Questions à trancher

1. **OpenStreetMap** : j'ai compris que tu n'aimes pas *l'appli OsmAnd*, pas *les données* OpenStreetMap. Sans ces données, il n'y a plus de sentiers mondiaux. C'est bien ça ?
2. **« Une application existante »** : j'ai compris « utiliser des briques connues, comme Expo et MapLibre ». C'est bien ça ?
3. **Pour qui ?** Toi et tes proches, ou une appli publique ? Cela change les serveurs, les coûts et les magasins d'applis.
4. **Exposition** : l'échelle E0 à E4 te parle, ou tu préfères trois niveaux ?
5. **Strava** : seulement l'enregistrement, l'historique et le GPX, ou aussi du partage entre amis ?
6. **Hiver** : raquettes et ski de rando, ou randonnée à pied seulement ?
