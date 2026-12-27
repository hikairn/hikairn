# Rando : ce que le produit doit être

Ce document fait foi pour les fonctionnalités, leur état et les principes du projet. Il réunit le cahier des charges d'origine (`cahier-des-charges-appli-rando (1).md`), le plan (`plan-appli-rando.md`) et tout ce qui a été décidé depuis. En cas de contradiction, c'est lui qui l'emporte. On le met à jour dans le même commit que le code qu'il décrit.

**État** : **Fait**, **En partie**, **À faire**, **Plus tard** (pas avant que le reste marche), **Abandonné**.

## 1. L'idée

Une carte de randonnée mondiale qui répond à une question avant toutes les autres :

> Est-ce que cette randonnée est faite pour moi, aujourd'hui ?

Elle y répond avec la difficulté, l'exposition au vide et les conditions du jour. Elle est aussi si belle qu'on a envie de l'ouvrir pour le plaisir de regarder la montagne. Sur le téléphone, elle servira ensuite à suivre et à enregistrer la sortie.

**Ce qu'elle n'est pas** : un réseau social, un GPS de voiture ou de ville, l'habillage d'une appli existante.

## 2. Principes

Ces principes passent avant toute fonctionnalité. Une fonction qui les casse n'est pas ajoutée.

### 2.1 Tout est simple et unifié

- **Une seule logique pour la carte et le satellite.** Relief, lumière, ombres, ciel, sentiers, noms, gestes et réglages sont les mêmes. Seule change l'image posée sur le sol. Un défaut vu dans un mode se corrige dans la règle commune, jamais par un cas particulier.
- **Une seule règle partout dans le monde.** Aucun pays, aucun massif n'est traité à part dans le code. Une source nationale peut apporter plus de détail, à condition de passer par le même chemin et d'avoir le même aspect que le reste.
- **Une source par besoin**, derrière une seule porte.
- **Un composant par rôle.** Le même élément a la même forme, la même place et le même comportement partout.
- **Rien ne bouge sans raison.** Une barre d'options garde sa forme, la caméra ne saute pas, un lieu garde son aspect quand on tourne ou qu'on s'approche.
- **Peu de choses à l'écran**, le détail à la demande.

### 2.2 Le code est excellent

- Simple, court, lisible sans commentaire. En anglais : noms, fichiers, commentaires, commits.
- La règle générale plutôt que l'exception. Quand une exception semble nécessaire, la règle est sans doute mauvaise.
- Des bibliothèques connues et maintenues plutôt que du code refait.
- Le calcul (`engine`) ne connaît ni la carte ni l'écran.
- Aucun code mort, aucune option que personne n'utilise.
- Une correction est vérifiée par une mesure ou une image, pas par une impression.

### 2.3 Rapide

- Tout se charge à la volée, sans compte ni téléchargement.
- Le mouvement reste fluide : 60 images par seconde sur un ordinateur courant, sans à-coup en traversant une crête.
- La vitesse vient de l'architecture, pas de rustines.

### 2.4 Gratuit, pour tout le monde

- Pas d'abonnement, pas de publicité, pas de pistage.
- Aucune source avec un quota qui casserait la carte quand le nombre d'utilisateurs grandit.
- Aucun service payant ni publication sans l'accord de Félix.

### 2.5 Honnête sur la sécurité

- L'appli ne dit jamais qu'une rando est sûre.
- Une donnée absente se voit. Elle s'affiche « inconnue », jamais « rien à signaler ».
- Dans le doute, la note est la plus sévère.
- Ce qui est estimé se distingue de ce qui est relevé.

## 3. La beauté

Le but est de s'approcher de ce que montre un moteur comme Unreal Engine, dans un navigateur : une montagne tellement belle qu'on a envie d'y aller. Le minimum acceptable est le niveau de Strava.

| N° | La carte doit… | État |
|---|---|---|
| BEAU-1 | Montrer le relief en 3D en permanence, sans bouton, du globe jusqu'au sentier | Fait |
| BEAU-2 | Montrer une Terre ronde vue de loin | Fait |
| BEAU-3 | Avoir un ciel et un horizon qui suivent l'heure | Fait |
| BEAU-4 | Projeter les vraies ombres des montagnes à la date et à l'heure choisies | Fait |
| BEAU-5 | Avoir une lumière qui donne du volume par défaut : soleil, ombre douce, creux plus sombres | À faire |
| BEAU-6 | Donner au loin la profondeur de l'air, liée à la vraie distance et stable quand on bouge | À faire |
| BEAU-7 | Garder un sol détaillé et naturel de près, même là où la photo est grossière | À faire |
| BEAU-8 | Garder des couleurs de photo homogènes d'un pays à l'autre, sans couture | À faire |
| BEAU-9 | Dessiner des sentiers qui semblent posés dans le terrain, pas collés dessus | En partie |
| BEAU-10 | Rendre l'eau vivante : reflet du ciel, éclat du soleil | À faire |
| BEAU-11 | Montrer les nuages du jour, sans cacher ce qu'on cherche | Plus tard |
| BEAU-12 | Montrer les saisons | Abandonné, faute de source convenable |

Limites à respecter : rien d'excessif, sentiers toujours lisibles, effets identiques en carte et en satellite, et aucun effet qui change la lecture d'une donnée. Un détail inventé pour la beauté ne doit jamais passer pour une information : la note d'un sentier n'en dépend pas.

L'ancienne brume a été retirée parce qu'elle dépendait de la vue : un même lieu devenait plus flou en s'approchant. BEAU-6 n'est acceptable que si ce défaut est impossible.

## 4. Difficulté et exposition, le cœur du produit

### 4.1 Cinq axes, jamais une moyenne

| Axe | Question | Échelle |
|---|---|---|
| Technique | Faut-il mettre les mains, avoir le pied sûr ? | T1 à T6 (Club alpin suisse) |
| Exposition | Que se passe-t-il si je tombe ? | E0 à E4 |
| Effort | Est-ce que je vais tenir ? | Distance, dénivelé, durée |
| Orientation | Est-ce que je vais trouver le chemin ? | Évidente, à suivre, à chercher |
| Conditions du jour | Est-ce que ça change quelque chose aujourd'hui ? | Rien à signaler, attention, déconseillé, inconnues |

| N° | L'appli doit… | État |
|---|---|---|
| DIF-1 | Donner une technique à chaque tronçon : celle d'OpenStreetMap, sinon une estimation plafonnée à T4 | Fait |
| DIF-2 | Noter une rando d'après son passage le plus dur, avec sa longueur | Fait |
| DIF-3 | Expliquer la note en phrases : où, combien de mètres, pourquoi | Fait |
| DIF-4 | Montrer le passage le plus dur en un geste | Fait |
| DIF-5 | Distinguer une cotation relevée d'une cotation estimée (pointillés, signe ≥) | Fait |
| DIF-6 | Signaler une cotation que le relief contredit fortement | Fait |
| DIF-7 | Filtrer sentiers et randos par technique et exposition maximales | Fait |
| DIF-8 | Calculer un itinéraire qui respecte ces limites | Fait |
| DIF-9 | Si rien ne passe, dire quelle limite il faudrait accepter et montrer le trajet | Fait |
| DIF-10 | Offrir un profil personnel : allure, technique, exposition | En partie : les limites sont gardées, pas l'allure |
| DIF-11 | Corriger une note après une sortie et recalibrer les estimations | À faire |
| DIF-12 | Valider les notes sur 10 randos faites par Félix | À faire, prioritaire |

### 4.2 Exposition au vide

L'exposition mesure les conséquences d'une chute, pas la difficulté à marcher.

| Niveau | En clair | Hauteur de chute ou de glissade probable |
|---|---|---|
| E0 | Pas de vide | Moins de 2 m |
| E1 | Faible | 2 à 5 m |
| E2 | Marquée, gênante en cas de vertige | 5 à 15 m |
| E3 | Forte, chute grave | 15 à 50 m |
| E4 | Très forte, chute sans doute mortelle | Plus de 50 m |

Ces seuils sont un point de départ à calibrer.

| N° | L'appli doit… | État |
|---|---|---|
| EXP-1 | Colorer chaque sentier et chaque itinéraire selon l'exposition | Fait |
| EXP-2 | Indiquer le côté du vide | Fait |
| EXP-3 | Donner la longueur cumulée et le plus long passage | Fait |
| EXP-4 | Dire la précision du relief utilisé | Fait |
| EXP-5 | Là où le relief est grossier, ne donner qu'un minimum prouvé (≥) et laisser le reste inconnu | Fait |
| EXP-6 | Signaler câbles, échelles et passages équipés connus | Fait |
| EXP-7 | Offrir un mode « vertige » qui évite E2 et plus | Fait par la limite d'exposition |
| EXP-8 | Afficher l'exposition comme une couche, même hors sentier | À faire |
| EXP-9 | Prévenir pendant la marche avant un passage exposé | À faire, téléphone |

À toujours dire dans l'appli : le relief ne montre ni la largeur du sentier, ni une main courante, ni un surplomb. Les arbres cachent le vide sans réduire le danger.

## 5. Carte

| N° | L'appli doit… | État |
|---|---|---|
| CAR-1 | Marcher partout dans le monde, à la volée | Fait |
| CAR-2 | Afficher sentiers, relief ombré, courbes de niveau, sommets, refuges et eau | Fait |
| CAR-3 | Colorer les sentiers par technique, exposition ou pente, une seule couleur à la fois | Fait |
| CAR-4 | Afficher une vue satellite nette partout, sans quota gênant | En partie, voir section 11 |
| CAR-5 | Permettre de choisir l'heure et la date pour voir le soleil et les ombres | Fait |
| CAR-6 | Chercher un lieu, un sommet, un refuge | Fait |
| CAR-7 | Donner altitude, pente et note d'un point touché | Fait |
| CAR-8 | Montrer les courtes routes qui relient deux sentiers, pour que les boucles soient visibles | Fait |
| CAR-9 | « Marcher » : suivre l'itinéraire en 3D | À faire |
| CAR-10 | Garder une caméra stable : ni saut en traversant une crête, ni changement d'altitude inattendu | En partie, vues rasantes à finir |
| CAR-11 | Utiliser des icônes pour les réglages, avec une légende de taille fixe | Fait |

## 6. Itinéraires et randos

| N° | L'appli doit… | État |
|---|---|---|
| ITI-1 | Créer un trajet en touchant départ, étapes et arrivée | Fait |
| ITI-2 | Proposer des boucles selon durée, dénivelé et limites | À faire |
| ITI-3 | Afficher un profil d'altitude coloré, relié à la carte | Fait |
| ITI-4 | Importer et exporter un GPX | Fait |
| ITI-5 | Analyser un GPX importé comme un itinéraire de l'appli | Fait |
| ITI-6 | Trouver les randos balisées d'une zone et les trier par difficulté, durée, distance | Fait |
| ITI-7 | Comparer deux variantes | À faire |
| ITI-8 | Partager un itinéraire par un simple lien | À faire |
| ITI-9 | Emprunter les routes entre deux sentiers dans un itinéraire | À vérifier : elles sont affichées, leur usage dans le calcul reste à contrôler |

## 7. Conditions du jour

| N° | L'appli doit… | État |
|---|---|---|
| MET-1 | Donner la météo heure par heure au départ et au point haut | Fait |
| MET-2 | Séparer nuages bas, moyens et hauts, et dire si le sommet risque d'être pris | Fait |
| MET-3 | Afficher l'enneigement estimé et la limite du gel | Fait |
| MET-4 | Afficher les alertes officielles, avec source et heure | En partie : liens seulement |
| MET-5 | Afficher le bulletin d'avalanche du massif | En partie : liens seulement |
| MET-6 | Séparer alerte officielle et avertissement calculé | Fait |
| MET-7 | Dire que la cotation ne vaut plus avec de la neige | Fait |
| MET-8 | Caler la météo sur l'heure de passage prévue | À faire |
| MET-9 | Afficher nuages et neige sur la carte, avec un curseur de temps | À faire |
| MET-10 | Notifier un bon créneau ou une alerte pour une rando enregistrée | Plus tard |

## 8. Réseau mobile

| N° | L'appli doit… | État |
|---|---|---|
| RES-1 | Afficher la réception estimée, par opérateur | À faire |
| RES-2 | Utiliser les cartes officielles quand elles existent | À faire |
| RES-3 | Ailleurs, estimer depuis les antennes et le relief | À faire |
| RES-4 | Montrer sur le profil où le réseau disparaît | À faire |
| RES-5 | Indiquer le niveau de confiance | À faire |
| RES-6 | Mesurer la réception réelle, avec accord | Plus tard |

Avertissement permanent : une zone couverte ne garantit pas de pouvoir appeler les secours.

## 9. Suivi et enregistrement (téléphone)

| N° | L'appli doit… | État |
|---|---|---|
| SUI-1 | Enregistrer écran éteint et sans réseau | À faire |
| SUI-2 | Ne rien perdre si l'appli se ferme ou si la batterie se vide | À faire |
| SUI-3 | Mettre en pause, reprendre, terminer | À faire |
| SUI-4 | Afficher en direct position, distance, montée, durée et reste à faire | À faire |
| SUI-5 | Exporter la trace en GPX | À faire |
| SUI-6 | Garder un historique avec statistiques et carte | À faire |
| SUI-7 | Prévenir quand on s'écarte du tracé | À faire |
| SUI-8 | Choisir entre précision et autonomie | À faire |
| SUI-9 | Comparer prévu et réel | À faire |
| SUI-10 | Accrocher des photos à l'endroit où elles ont été prises | Plus tard |
| SUI-11 | Envoyer une sortie vers Strava | Plus tard |

Un site web ne peut pas enregistrer écran éteint : cette partie n'existe que dans l'appli. Le site affichera l'historique.

## 10. Hors ligne, compte et vie privée

| N° | L'appli doit… | État |
|---|---|---|
| HOR-1 | Marcher tout de suite, sans téléchargement ni compte | Fait |
| HOR-2 | Garder ce qui a déjà été vu | En partie : cache du navigateur |
| HOR-3 | Télécharger un itinéraire et ses alentours en un geste | À faire, dans l'appli plutôt que sur le site |
| HOR-4 | Télécharger une région, avec sa taille affichée avant | À faire, dans l'appli |
| HOR-5 | Inclure carte, relief, difficulté et exposition | À faire |
| HOR-6 | Afficher l'âge de la dernière météo reçue | À faire |
| HOR-7 | Gérer et supprimer les téléchargements | À faire |
| HOR-8 | Donner hors ligne le numéro de secours du pays et la position exacte | À faire |
| VIE-1 | S'utiliser sans compte | Fait |
| VIE-2 | Garder les données sur l'appareil par défaut | Fait |
| VIE-3 | Synchroniser téléphone et site, seulement si on l'active | À décider avec la question des comptes |
| VIE-4 | Tout exporter et tout supprimer facilement | À faire, avec l'historique |
| VIE-5 | Ne contenir ni publicité ni pistage | Fait |

## 11. Sources

| Besoin | Source | Accès |
|---|---|---|
| Fond de carte | OpenStreetMap par OpenFreeMap | Sans clé |
| Sentiers | OpenStreetMap par OpenStreetMap US | Sans clé, usage non commercial à faible volume : à remplacer par nos propres tuiles avant une vraie ouverture |
| Relief | Mapterhorn | Sans clé, hébergement offert par Cloudflare |
| Photos | VersaTiles | Sans clé, serveur de démonstration financé par des dons |
| Randos balisées | Waymarked Trails | Sans clé, conditions à vérifier avant publication |
| Recherche | Photon | Sans clé, usage raisonnable |
| Météo | Open-Meteo | Sans clé, 10 000 appels par jour, non commercial |

### La photo : ce qu'on veut

Nette partout, homogène, et sans quota qui bloque quand il y a beaucoup d'utilisateurs. Sont exclus : une clé partagée avec un quota mensuel (Mapbox, MapTiler, TomTom, Esri) et le compte personnel imposé à chaque utilisateur.

La voie choisie est celle des **photos ouvertes** : les instituts nationaux publient leurs photos aériennes sous licence libre. Elles n'ont pas de quota parce qu'on a le droit de les copier et de les héberger. Là où aucun pays ne publie, la meilleure image libre du monde est à 10 m par pixel. BEAU-7 doit rendre ces zones belles malgré tout.

## 12. Interface

- Noir et blanc, neutre. La couleur est réservée aux données de la carte.
- Composants shadcn/ui, icônes pour les réglages, français et anglais, thèmes clair et sombre.
- Pas de point médian ni de tiret long, pas de petit texte au-dessus des titres, pas de dégradé décoratif, pas d'effet de verre, pas de cartes dans des cartes, pas d'emoji en guise d'icône, pas d'information ni de bouton en double.
- Un bouton dit ce qu'il fait. Aucun jargon technique dans l'appli.
- Un avertissement de sécurité est court, mais ne se supprime jamais.

## 13. Architecture

- `packages/engine` : difficulté, exposition, itinéraires. Aucun lien avec l'écran.
- `packages/app` : toute l'interface, écrite une seule fois en React.
- `apps/web` : Astro, qui publie l'interface sur le web.
- `apps/mobile` : plus tard, une coque Expo mince qui ajoute le GPS écran éteint, l'enregistrement et le hors ligne.

## 14. Ordre de construction

1. Caméra stable dans toutes les vues.
2. Photos sans quota et homogènes.
3. Beauté : lumière, profondeur, sol détaillé, eau.
4. Validation des notes sur 10 randos de Félix.
5. Itinéraires : boucles, partage par lien, « Marcher ».
6. Alertes officielles et bulletins d'avalanche.
7. Mise en ligne, après contrôle des conditions de chaque source.
8. Téléphone : enregistrement, historique, hors ligne.
9. Réseau mobile, puis le reste.

## 15. À décider

- Des comptes, ou tout sur l'appareil ?
- Pour qui : proches seulement, ou public ? Cela change l'hébergement des sentiers et des photos.
- Hiver : raquettes et ski de rando, ou marche seulement ?
