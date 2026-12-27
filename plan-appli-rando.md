# Carte de rando : une seule appli, sur le web puis sur téléphone

**Verdict : faisable**, en commençant par le site web et une zone pilote dans les Alpes. Deux points restent à prouver : la fiabilité de la note d'exposition et la fluidité de la carte 3D sur téléphone.

## Architecture : une interface commune
- L'appli complète (carte, filtres, itinéraires, profil, conditions, historique) est écrite **une seule fois**, en React, dans `packages/app`. Elle marche entièrement dans le navigateur, sur ordinateur et sur téléphone.
- **Astro** (`apps/web`) la publie sur le web et fait les pages autour : accueil, aide, mentions légales, langues.
- **Expo** (`apps/mobile`) affiche la même appli dans une coque mince. Il ajoute ce qu'un site ne peut pas faire : GPS écran éteint, enregistrement sans perte, installation sur Android et iPhone.
- Pourquoi garder les deux : Astro ne produit pas d'appli mobile, et tout faire avec Expo ferait perdre un site HTML léger comme ton site perso.
- `packages/engine` contient les calculs et `packages/i18n` les traductions. Si la carte web est trop lente sur téléphone, seule la carte passe à MapLibre natif, sans 3D stable pour l'instant.
- **Tout le code est en anglais** : noms, fichiers, commentaires, commits. Les textes affichés sont traduits.

## Carte
- Fonds au choix : carte de rando (sentiers, courbes de niveau, relief ombré, sommets, refuges, eau) et **vue satellite**, en 2D ou drapée sur le relief 3D. Les sentiers colorés restent visibles sur les deux.
- La vue satellite passe de V2 à V1. Sources : photos aériennes IGN en France (accès sans clé testé), SWISSIMAGE en Suisse (10 à 25 cm).
- Ailleurs, images Sentinel-2 d'EOX, à 10 m par pixel : bien pour voir une vallée, pas un sentier. Elles sont gratuites pour un usage non commercial. Mieux dans le monde entier demanderait sans doute un service payant.
- Finition : zoom fluide, noms lisibles, thème clair et sombre, une seule couche de couleur à la fois.

## Données
- Relief : Mapterhorn, de 0,5 à 5 m en France, 0,5 à 2 m en Suisse, variable dans une trentaine d'autres pays, 30 m partout ailleurs. À 30 m, l'appli affiche « exposition inconnue ».
- Sentiers : extraits OpenStreetMap transformés en tuiles PMTiles et en graphe d'itinéraires, avec difficulté et exposition précalculées. Plus d'appel aux serveurs Overpass publics.
- La carte et le relief couvrent le monde dès le départ. Les notes précalculées couvrent la zone pilote, puis la France et la Suisse.
- Météo : Open-Meteo. Un petit relais garde les clés, dont celle de Météo-France pour les avalanches.

## Prototype
- Je garde les idées : API unique, passage le plus dur, profil coloré, mode « Marcher ». Le code est réécrit.
- Faiblesses vues dans le code : exposition mesurée sur un seul point à 30 m de chaque côté, relief trop grossier, dépendance à Overpass, carte 2D et calcul d'itinéraire faits à la main.
- Bibliothèques prévues : MapLibre, PMTiles, Turf, ngraph.path, un lecteur GPX maintenu. Seul le calcul d'exposition est écrit à la main.

## Skills à utiliser
- `design-taste-frontend` (Taste Skill, **installé dans ce projet**) : seul skill de design, pour chaque écran et ses contrôles sur ordinateur et téléphone. Ton site perso fixe le style, et la section 14 du cahier l'emporte en cas de conflit.
- `antislop` : tous les textes, le code, les commentaires et les commits.
- `prefer-established-libraries` : avant d'écrire un algorithme ou d'ajouter une dépendance.
- `dataviz` : profil d'altitude, légendes et échelles de couleur.
- `code-review` : à la fin de chaque étape.

## Étapes : le web d'abord
1. **Préparation** : email `noreply` et nom « Félix Laplante » dans Git, clone de ton site dans `reference/` (ignoré par Git), dépôt local, Astro et React en place. Taste Skill est déjà installé.
2. **Carte web** : les deux fonds, la 3D, la recherche, français et anglais. Court essai de cette carte dans Expo sur ton téléphone, pour valider la base commune avant d'aller plus loin.
3. **Moteur** : GPX en entrée, cinq axes en sortie, tests sur des reliefs simples. Essai sur 3 sentiers, puis validation sur 10 de tes randos.
4. **Site V1** : sentiers colorés, filtres, itinéraires, profil, GPX, conditions du jour.
5. **Téléphone V1** : coque Expo, enregistrement (essai de 4 h écran éteint), historique, hors ligne. Ensuite réseau mobile et V2.

## À trancher (mon choix par défaut)
- Public : toi et tes proches d'abord, sans magasin d'applis. Pour l'iPhone, prévoir un compte développeur Apple payant.
- Zone pilote : les Écrins, comme dans le prototype. Langues : français et anglais, structure prête pour d'autres.
- Exposition E0 à E4, randonnée à pied seulement, pas de partage social. Les données OpenStreetMap sont indispensables.
- Hébergement : GitHub Pages pour le site, stockage de fichiers séparé pour les tuiles, trop lourdes pour Pages. Aucun service payant ni publication sans ton accord.
- De ta part : ton modèle de téléphone, 3 sentiers pour les essais, puis 10 GPX avec ton ressenti.
