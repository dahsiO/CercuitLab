# Décisions de conception

Journal des choix faits en autonomie, avec leur justification.

## Outillage

- **Versions** : React 18.3, Zustand 5, Recharts 2.15, Vite 8, Vitest 5, TypeScript 5.7.
  Vite/Vitest ont été montés aux dernières versions car les versions 6/3 remontaient
  des vulnérabilités `npm audit` (dont une critique dans `tinypool`).
- **Binaires natifs sous Windows** : la config npm globale contient `os=linux`, ce qui fait
  installer les binaires Linux de rolldown/esbuild. Le projet a été installé avec
  `npm i --os=win32 --cpu=x64`. Je n'ai pas modifié la config globale (elle n'est pas à moi).
  Voir README, section « Dépannage ».

## Moteur

- **Fils et interrupteurs fermés = fusion de nœuds** (Union-Find) plutôt que de petites
  résistances : résultat exact, aucun problème de conditionnement, et les boucles de fils ne
  rendent pas la matrice singulière.
- **Une masse par composante connexe** (borne − de la première source, sinon le premier nœud)
  + une conductance de fuite GMIN = 1e-12 S sur chaque nœud : un circuit ouvert ou une partie
  isolée ne rend jamais la matrice singulière. Effet sur les mesures : < 1e-9 en relatif.
- **Sources réelles** (piles, f.é.m. + r) : modèle de Norton (pas de variable MNA en plus).
- **Limitation de courant des alimentations** : passage CV → CC par itération (comme une vraie
  alimentation de labo). Une Topward court-circuitée débite donc sa limite sous 0 V au lieu de
  rendre le circuit insoluble. Une source *idéale* sans limite court-circuitée → `ok = false`.
- **Ampoule** : 6 V – 100 mA, filament à 2500 °C au point nominal. R0 et k sont calibrés pour
  respecter ce point. Point fixe amorti (facteur 0,5) sur la température : convergence garantie,
  car |dT/dT| < 0,6 au point fixe. Elle grille au-delà de 1,3 × U_nom (7,8 V).
- **Circuit à deux sources des tests** : les valeurs de référence imposées (1,433 / 1,033 / 0,4 mA
  et 2,244 / 0,978 / 1,266 mA) ne sont obtenues que si E2 est branchée « en opposition » par
  rapport au nœud commun (borne + de E2 à la masse). J'ai vérifié à la main que ce câblage donne
  bien ces valeurs ; c'est celui des tests et des labos.

## Appareils de mesure

- **Un appareil est une pièce de la paillasse** avec ses vraies bornes (COM, VΩ, A…). Le joueur
  le câble comme le reste. Un mauvais branchement est donc *physiquement* faux : la borne A est
  toujours reliée au shunt, quel que soit le mode, comme sur un vrai multimètre.
- **« Un digit de moins »** : le Fluke est modélisé à 60 000 points (ex. 9,000 V sur 60 V) et le
  Wavetek à 2000 points (9,00 V sur 20 V).
- **Protection** : le fusible d'un multimètre digital fond si le courant dans le shunt dépasse le
  calibre (calibre manuel) ou le calibre max de 10 A (calibre auto, ou borne A utilisée hors du
  mode A). Le disjoncteur de l'Avometer saute à 120 % de la pleine échelle (en V comme en A).
- **Voltmètre analogique** : une borne par calibre (3, 15, 30 V) et un équipage mobile de 1 mA.
  Les résistances série sont modélisées individuellement, donc tout câblage donne la bonne physique.
- **Avometer** : modes V et A seulement ; l'ohmmètre analogique (échelle non linéaire) n'est pas
  simulé (voir TODO).
- **Mode idéal** : voltmètre infini (non injecté), ampèremètre de 1 µΩ. Le fusible fond quand même
  si on met l'ampèremètre en parallèle sur une source.
- **Ohmmètre** : source de test de 100 µA. Affiche « ERR » dès que la composante connexe mesurée
  contient une source active. Une pile reste « active » : il faut la débrancher.

## Paillasse et interface

- **Pièces à bornes + câbles** (pas de breadboard à grille) : c'est ainsi qu'on travaille au labo
  (fiches bananes empilables). Plusieurs câbles peuvent arriver sur une même borne. Un **bornier**
  (4 bornes reliées) sert de nœud.
- **Échelle 1 de la paillasse** : le `viewBox` suit la taille réelle du conteneur (1 unité = 1 px,
  zoom 50–130 %). Avec un viewBox fixe, les bornes devenaient trop petites pour être cliquées
  (constaté au test dans le navigateur).
- **Réglages dans un « dock »** sous la paillasse (alimentations, appareils) plutôt que de petits
  boutons dans le SVG : plus lisible et plus accessible au clavier.
- **Les résistances de l'armoire n'affichent que leur code couleur**, jamais leur valeur
  (ni dans l'infobulle, ni dans l'inspecteur).
- **Potentiomètre sans graduation** : le curseur se règle « à l'aveugle » et se mesure.
- **Rendu de Recharts chargé à la demande** (`React.lazy`) : bundle initial 307 kB au lieu de 720 kB.

## Gameplay

- **Vérification obligatoire** : la sortie d'une alimentation ne s'allume que si la signature
  topologique actuelle (hors appareils de mesure) est celle qui a été vérifiée.
- **Recâblage sous tension** : modifier la topologie après vérification invalide la vérification
  (il faudra la refaire pour rallumer) et affiche un avertissement, mais **ne coupe pas la source**.
  Au départ je coupais la source automatiquement, mais un ampèremètre branché en parallèle change
  la topologie réduite, donc la source était coupée *avant* que le fusible puisse fondre : le scénario
  pédagogique central du cahier des charges devenait impossible.
- **Fluke : borne A = borne mA** (calibres 60 mA / 400 mA, fusible 440 mA). Avec une borne 10 A, un
  ampèremètre en parallèle sur une Topward limitée à 1 A ne faisait pas fondre le fusible
  (physiquement exact, mais contraire au scénario demandé). Tous les courants des labos sont ≤ 200 mA.
  Le Wavetek garde un calibre 10 A.
- **Correction d'une mesure** : on cherche sur la paillasse l'appareil qui mesure *réellement* la
  grandeur demandée (voltmètre aux bornes des bons nœuds, ampèremètre en série dans la branche :
  chaîne de nœuds de degré 2). L'appareil doit être **branché au moment de la saisie**. La réponse est
  validée si l'intervalle contient la valeur affichée (tolérance 1e-4·ΔX pour l'aiguille pile sur une
  graduation) et si ΔX est exactement 1 digit (digital) ou ½ graduation (analogique, avec Xmin et Xmax
  sur des graduations).
- **Repli de localisation** : si le montage complet ne correspond pas au schéma, on essaie quand même
  chaque pièce compatible (utile pour mesurer une résistance isolée sans monter les autres).
- **Compétences** (badge acquis une fois pour toutes) :
  courant / tension / résistance = une question de ce type réussie **du premier coup**, avec le
  **calibre adapté** et **aucun incident** (fusible, disjoncteur, ampoule) pendant la manipulation ;
  montage = toutes les manipulations du labo qui exigent une vérification, validées du premier coup.
- **QCM** : les propositions sont mélangées une fois pour toutes à la génération (graine fixe), pour
  que la bonne réponse ne soit pas toujours la première.
- **Pas de pénalité de score chiffrée** : le cahier des charges parle de compétences, pas de points.
  Les incidents sont comptés par manipulation et affichés dans l'onglet Compétences.

## Contenu des labos

- Les JSON des labos ont été **générés par un script Python** (dans mon espace de travail
  temporaire) pour garder des coordonnées de schéma cohérentes. **Les JSON sont la source de vérité** ;
  le script n'est pas versionné pour éviter deux sources concurrentes.
- **Labos 1 à 4 jouables** (20 manipulations) ; **5 à 10** : schémas et questions présents,
  marqués « À venir » (non testés en jeu, mais validés structurellement par les tests).
- Valeurs choisies quand l'énoncé ne les donnait pas : labo 6b (R1 = 1 kΩ, R2 = 2,2 kΩ, R3 = 470 Ω),
  labo 7a (100 Ω + 220 Ω sous 10 V), ampoule 6 V – 0,1 A partout.
- La résistance de 5 Ω (labo 7, amont/aval) a été ajoutée à l'armoire, en plus des valeurs listées.
- *(Itération 2 : le script est désormais versionné dans `tools/`, voir plus bas.)*

---

# Itération 2

## Retours de test
- La section « Mes retours de test » du cahier des charges était vide (`[à compléter]`) : rien de spécifique à
  traiter. J'ai corrigé les défauts trouvés par mes propres tests dans le navigateur (voir RAPPORT-iteration-2.md).

## Mode entraînement
- **Schémas fidèles au cours (révisé après retour, d'après `annex.pdf`)** : les 28 figures de l'annexe A
  utilisent **cinq dispositions** : « échelle » (A.1, 5, 6, 8, 12, 13), « diagonale » (A.3, 7, 9, 18, 24, 26, 28),
  « pont » (A.4, 10, 11, 16, 17, 19, 20, 21), « triangle » (A.2, 15, 23, 25, 27) et « trois sources » (A.14, A.22).
  Chacune est redessinée d'après le PDF (`trainingLab.ts`), dans le style du cours : résistances en zigzag,
  « + / − » dans le cercle des sources, symbole de masse, petites flèches pleines sur les fils, étiquettes
  limitées aux valeurs. Les circuits aléatoires utilisent aussi ces dispositions.
- **Modèle électrique commun** : toutes ces figures sont des circuits à **deux nœuds N et M** reliés par trois
  branches (Rk + éventuellement une source). Chaque disposition fixe le sens des flèches (vers N ou depuis N), la
  branche de chaque source et la polarité dessinée. Exemple : dans « triangle », la source de gauche est en série
  avec la résistance de i2 (M est le coin haut-gauche, N le coin bas-droit). Les polarités ont été vérifiées par
  calcul : pour chacun des 28 exercices, **une seule** combinaison reproduit les réponses officielles, et c'est
  celle dessinée dans le PDF (tests : 28 exercices × solveur × 3 méthodes, et mesure au labo).
- **Correction d'une erreur de l'itération 2** : j'avais conclu que A.18 et A.28 étaient « ambigus ». En réalité
  la figure est claire (10 V, resp. 12 V, à gauche avec la résistance de i1) ; c'est l'ordre du texte extrait de
  l'énoncé qui trompait.
- **Difficultés** : *facile* = valeurs rondes (100, 220, 470 Ω, 1 ; 2,2 ; 3,3 ; 4,7 kΩ ; 2 à 12 V) et polarités
  du cours ; *moyen* = toute la série E12 de 100 Ω à 8,2 kΩ, sources de 2 à 12 V entières, polarités du cours ;
  *difficile* = une source retournée par rapport au cours, ou la disposition à trois sources (4 fois sur 10).
- **Style des schémas des labos** : le nouveau style (zigzag, + / − dans les sources) s'applique aussi aux schémas
  des labos 1 à 10, pour rester cohérent avec le cours ; ces schémas gardent leurs étiquettes « R1 = 100 Ω » et
  leurs lettres de nœuds.
- **Circuits jouables seulement** (tirage avec rejet, graine fixe) : chaque |i| entre 0,05 mA et 50 mA et
  chaque résistance dissipe moins de ¼ W. Un circuit à résistances positives est toujours soluble.
- **Réponses** en mA, tolérance 1 % (au moins 0,0015 mA pour les très petits courants). Une valeur juste au
  signe près est signalée comme « erreur de signe ».
- **Corrections détaillées** calculées par la méthode elle-même (et non recopiées du solveur) : Kirchhoff
  (nœud + 2 mailles, substitution puis Cramer), superposition (une source à la fois, diviseur de courant, somme
  algébrique), Thévenin (vu de la branche commune). Les tests vérifient qu'elles redonnent le solveur MNA sur
  100 circuits par difficulté.
- **Statistiques** : un circuit réussi compte pour la méthode choisie ; la méthode est verrouillée après le
  premier essai (sinon on pourrait la choisir après coup). Les circuits du sous-mode labo sont comptés à part.
- **Sous-mode labo** : le circuit devient un « labo » construit à la volée (`trainingLab`). Il n'y a que deux
  alimentations dans l'armoire (Topward et grise) : en labo, « difficile » ne produit jamais la disposition à
  trois sources.

## Mesures signées
- Nouvelle option `signed` des questions de mesure : le joueur donne la valeur **avec le signe du schéma**
  (courant dans le sens de la flèche = ordre des nœuds du composant ; tension U = V(1er nœud) − V(2e nœud)).
  Le signe attendu vient de la **simulation** du montage, orientée grâce à la correspondance schéma ↔ paillasse :
  il faut donc un montage conforme (sinon un message demande de le faire vérifier). La valeur absolue est
  toujours comparée à l'affichage de l'appareil réellement branché ; un signe faux donne un message dédié.

## Labos 5 à 10
- **Références entre manipulations** : une question numérique peut utiliser `5b/i1` (mesure d'une autre
  manipulation du même labo).
- **Somme algébrique** (`sum`) : la tolérance est la **somme des ΔX** des termes. Avec `zero`, le carnet indique
  si |Σ| ≤ ΣΔX (« nulle aux erreurs de mesure près »). C'est ainsi que sont vérifiées les lois de Kirchhoff
  (labo 6) et le théorème de superposition (labo 5).
- **Mode réaliste par manipulation** (`forceRealistic` sur une manipulation) : 5d (l'ampèremètre perturbe la
  mesure de i3 dans R3 = 10 Ω), 7b, 7c, 7d.
- **Labo 5** : valeurs gardées de l'itération 1 (R3 = 10 Ω, pour que la résistance de l'ampèremètre se voie).
  Les courants (jusqu'à ≈ 220 mA) restent sous le fusible de 440 mA du Fluke.
- **Labo 7b, r = f(C)** : deux grandeurs nouvelles, `meter-range` (calibre de l'ampèremètre en service) et
  `meter-resistance` (r = U/I, un voltmètre étant branché directement aux bornes de l'ampèremètre). Δr attendu :
  r·(ΔU/U + ΔI/I), accepté entre la moitié et le double (incertitude calculée, pas lue). Graphique en échelle
  logarithmique ; r·C ≈ 0,25 V pour l'Avometer (0,1 V pour le Pekly).
- **Labo 7c/7d, amont/aval** : la vérification ignore les appareils et l'ampèremètre fusionne ses deux nœuds ;
  elle **ne distingue donc pas** amont et aval. Les questions acceptent la lecture de l'appareil réellement
  branché ; c'est la comparaison des deux R = U/I calculés qui montre l'effet (limite notée dans TODO).
- **Fluke : calibre 600 µA ajouté** (borne mA/µA, shunt 100 Ω) : sans lui, 20 µA (1 MΩ sous 20 V) ne
  s'affichait qu'avec 2 chiffres.
- **Labo 8** : une résistance de protection de 5 Ω limite le courant de la pile à ≈ 0,3 A (sinon, rhéostat à
  0 Ω, la pile débiterait plusieurs ampères et le fusible du Fluke fondrait). r = −pente (`slope` avec
  `scale: -1`) ; deux piles en série : r = (E − U)/I (`internal-resistance`). Pas de vérification obligatoire
  (une pile n'a pas de sortie à allumer).
- **Labo 9** : série « puissance » : I et U sont mesurés, le carnet calcule X = U/I et P = U·I et trace P(X)
  en échelle log. L'analyse `maximum` accepte toute valeur comprise entre les deux voisins du point le plus haut
  (il faut des points de part et d'autre du maximum). Méthode U = E/2 : la cible porte sur la tension mesurée.
- **Labo 10** : ETH = 6,12 V et RTH = 280,6 Ω pour E1 = 9 V, R1 = 1 kΩ, E2 = 5 V, R2 = 390 Ω ; le générateur
  équivalent utilise le potentiomètre 2,2 kΩ réglé sur RTH ; 10e (puissance max) se calcule à partir des
  mesures ; 10f reproduit l'expérience 10.3 (diviseur 1 kΩ/1 kΩ chargé par 1 kΩ via K).
- **Générateur des labos versionné** (`tools/gen_levels.py`) : il était hors du dépôt à l'itération 1. Comme
  les labos évoluent, il devient la source de vérité ; les JSON en sont la sortie (toujours validés par les tests).

## Matériel
- **Topward 3303DS** : afficheur tension `09.9`, courant en A `0.17` (résolution 10 mA), voyants CV/CC, bornes
  dans l'ordre noire (−), verte (terre), rouge (+). Question ajoutée au labo 3a sur la résolution de l'afficheur.
- **Ampoule** : le modèle existant donne déjà 0,166 A pour deux ampoules en parallèle + 25 Ω sous 7,4 V
  (−2 % par rapport à 0,17 A) : **paramètres inchangés**, test ajouté. Le rhéostat 10 Ω ne pouvant pas valoir
  25 Ω, le point de mesure du labo réel suppose le potentiomètre 55 Ω.
- **Plaque expérimentale** : 8 bornes indépendantes (2 rangées de 4, paires noir/jaune/vert/rouge), espacées de
  la longueur d'une résistance (100 unités). Une résistance lâchée à moins de 22 unités de deux bornes s'y
  **enclenche** : deux « contacts » (câbles invisibles) la relient aux bornes ; ils disparaissent quand on la
  pose ailleurs. Seules les résistances s'enclenchent.
  **Révisé (itération 4)** : une résistance dont le centre est sur la plaque s'enclenche **toujours**, sur
  l'emplacement libre le plus proche dans son sens (bornes visées en surbrillance pendant le glisser), y compris
  ajoutée d'un clic ou recouverte par la plaque. Déplacer ou tourner la plaque emporte tout ce qu'elle porte
  (`engine/plateAttach.ts`). Les anciennes paillasses sauvegardées sont réparées au chargement. Les autres pièces
  (lampe, interrupteur…) suivent la plaque mais se relient toujours par câbles.
- **Câbles** rouge, noir, bleu (fiches bananes empilables : plusieurs câbles par borne, comme avant).
- **Rhéostat à curseur** (tube bobiné, curseur à glisser à la souris) pour le potentiomètre 55 Ω et le rhéostat
  10 Ω ; le potentiomètre 2,2 kΩ garde son bouton rotatif. Au-delà de 2 A dans le rhéostat : **avertissement
  de surchauffe** (pas de destruction simulée).
- **Ampèremètre Pekly** : bornes COM + 10 mA, 30 mA, 100 mA, 300 mA, 1 A ; shunt choisi pour une chute de 0,1 V
  à pleine échelle ; échelles noire 0–10 et rouge 0–30 ; aiguille en butée au-delà du calibre ; **un fusible par
  borne**, qui fond au-delà de 1,5 × le calibre (les autres calibres restent utilisables).
- **Code couleur** : 3 anneaux + tolérance. Les résistances de 5 Ω et 1 MΩ de l'armoire sont à ±10 % (argent),
  les autres à ±5 % (or). Affiche consultable (bouton « Code couleur » de l'armoire).

## Sauvegarde, annuler, compétences
- **Paillasse sauvegardée par manipulation** (`circuitlab-bench`, clé `labo/manipulation`) et **position du
  joueur** (`circuitlab-session`) : au rechargement, on revient dans le labo et la manipulation, paillasse
  restaurée. Par sécurité, **les alimentations reviennent éteintes** (la vérification n'est pas sauvegardée).
  **Chaque manipulation (et chaque exercice d'entraînement) a sa propre paillasse** : une manipulation jamais
  montée s'ouvre sur une paillasse vide (corrigé après test : garder le montage précédent affichait le
  montage d'une autre manipulation, par exemple celui du labo 1 en ouvrant le labo 0).
- **« Recommencer la manipulation »** vide la paillasse et efface les réponses de la manipulation (avec
  confirmation) ; les compétences obtenues sont conservées.
- **Annuler / rétablir** (Ctrl+Z, Ctrl+Y ou Ctrl+Maj+Z, 50 étapes) : ajout, suppression, câble, rotation,
  déplacement, curseur. Les réglages des alimentations et appareils ne sont pas dans l'historique ; une
  alimentation qui réapparaît revient éteinte.
- **Modale de confirmation maison** à la place de `window.confirm` (« Tout ranger », « Réinitialiser la
  progression », « Recommencer »), fermée par Échap.
- **Compétence « Monter en autonomie »** : au moins **3 montages validés du premier coup**, dans des
  manipulations différentes (tous labos et entraînement confondus). Un toast indique la progression (1/3, 2/3).

# Aide au montage

- **Trois niveaux** dans l'énoncé : *indice* (une phrase tirée de la prochaine action, sans nommer les
  composants), *étape suivante* (une seule action en surbrillance sur la paillasse et dans l'armoire, bouton
  « Faire pour moi »), *montage automatique* (animation, pause, étape précédente / suivante, vitesse ×0,5 à ×2).
- **Planification pure** (`src/engine/assembly.ts`) : on calcule *la prochaine action* à partir de l'état
  actuel ; le plan complet est obtenu en l'appliquant pas à pas sur une paillasse virtuelle. L'interface
  recalcule donc toujours depuis la paillasse réelle : l'aide reprend là où le joueur en est, et
  « étape précédente » est un simple Ctrl+Z (une action de l'aide = une entrée de l'historique).
- **Correspondance pièces ↔ schéma** gloutonne : pour chaque composant du schéma (sources d'abord, puis de
  proche en proche), on choisit la pièce compatible (type, valeur) et l'orientation les plus cohérentes avec
  les câbles *directs* (à travers borniers et plaque). Un câble qui relie deux nœuds séparés par un
  ampèremètre du schéma n'est pas une contradiction (c'est l'ampèremètre oublié).
- **Erreurs** : composant en trop / mauvaise valeur → le ranger ; câble entre deux nœuds différents ou sur
  une borne inutilisée (curseur non relié, terre, VΩ d'un ampèremètre…) → le retirer. Les borniers, la plaque
  et les appareils hors schéma (ampèremètre = fil, voltmètre = rien, comme la vérification) sont tolérés.
  Avec un ampèremètre au schéma, l'aide l'insère réellement en série (elle retire le câble qui le remplace),
  même si la vérification aurait accepté le montage sans lui.
- **Ordre** : couper l'alimentation si elle est allumée, corrections, pose du matériel (sources d'abord,
  sortie éteinte ; tension réglée par le joueur après vérification), boucle principale + → − (plus court
  chemin), autres branches, appareils de mesure (Fluke en ampèremètre, Wavetek en voltmètre), vérification.
- **Disposition** : le dessin du schéma est mis à l'échelle de la partie visible de la paillasse, les
  dipôles orientés comme sur le schéma, les appareils en bas ; recherche en spirale d'une place libre.
- **Couleurs** : rouge sur le nœud d'une borne +, noir sur celui d'une borne −, bleu ailleurs (et sur un
  nœud à la fois + et −, entre deux sources en série).
- **Règle de jeu** : l'indice est gratuit ; « étape suivante » ou « montage automatique » (après une
  confirmation la première fois) font que la vérification de cette manipulation ne compte pas pour
  « Monter en autonomie ». Les compteurs d'aides sont dans le carnet (`aids`), et **ne sont pas effacés par
  « Recommencer la manipulation »** (sinon on contournerait la règle).

# Plaque expérimentale (labo 0)

- **L'aide pose les résistances sur la plaque** dès qu'il y a de la place (10 emplacements : 3 par rangée, 4 en
  face à face ; empilement jusqu'à 3 résistances sur les deux mêmes bornes pour le parallèle). La disposition
  est cherchée exhaustivement (séparation et évaluation, `solvePlate`) : le moins de câbles possible, coût d'un
  nœud = (bornes de la plaque + bornes hors plaque) − 1, puis le moins de bornes utilisées.
- **Convention + sur rouge, − sur noir appliquée strictement** par l'aide (sauf nœud à la fois + et −, entre
  deux sources en série). Elle coûte parfois un câble : une résistance ne relie que deux bornes voisines, et
  aucune borne rouge n'est voisine d'une borne noire. Un circuit à une résistance demande donc 3 câbles (le
  − arrive sur une borne noire reliée par un câble à la patte de la résistance), comme au labo.
- **Défi « moins de câbles » (0e)** : la convention est désactivée (les couleurs ne changent rien
  électriquement) ; le minimum affiché est celui du planificateur sans convention (`minimumCables`).
- **Le défi aboutit toujours au minimum** (`minimizeCables`) : si le montage terminé par l'aide ordinaire
  dépasserait le minimum, l'aide commence par retirer les câbles inutiles, faire partager une borne, sinon
  repart d'un câblage neuf : elle retire les câbles, pose la plaque si besoin et déplace chaque résistance à sa
  place dans une disposition optimale (ou la range si toutes se gênent, l'aide la repose ensuite). Testé
  depuis 60 montages de départ aléatoires.
- **Disposition imposée** (`plateLayout`, manipulation 0c) pour montrer volontairement un câble entre deux bornes.
- **Tous les câbles du montage arrivent sur une borne « principale » par nœud** (la rouge pour le +, la
  noire pour le −) : les fiches s'empilent. Si le joueur a déjà branché la source sur une autre borne, cette
  borne devient la borne principale (pas de second câble depuis la source).
- **Règles expliquées** (bornes indépendantes, deux nœuds par résistance, borne partagée, série, parallèle,
  couleurs, empilement) : chaque étape porte ses règles ; le texte long n'est affiché que la première fois
  (mémorisé dans le carnet, `plateRulesSeen`), ensuite un rappel bref.
- **Améliorations (indice, sans pénalité)**, seulement si le montage est conforme. Chaque suggestion porte sa
  correction (`applyImprovement`) et les tests l'appliquent : le montage reste accepté, avec un câble de moins.
  « Câble inutile » = sans lui, les bornes des composants restent reliées de la même façon (chemin parallèle,
  câble vers une borne vide). « Câble évitable » = câble entre deux bornes de la plaque, supprimable en
  déplaçant les résistances de l'une sur l'autre (emplacement voisin libre) et en rebranchant les fiches,
  sauf si une fiche y perdrait la convention de couleur. Croisement = deux câbles qui se croisent et qu'un
  échange d'extrémités décroise sans changer les nœuds (segments droits entre les bornes).
- **Nœuds** : classes de bornes reliées (câbles, pattes enclenchées, borniers), rattachées aux nœuds du schéma
  par la correspondance de l'aide ; seuls les nœuds d'au moins deux bornes sont colorés (pas de solution
  dévoilée). Sur le schéma, la géométrie d'un nœud est reconstruite à partir des fils et des bornes des
  symboles. « Voir les nœuds » est activé par défaut au labo 0 (`showNodes`).
- **Labo 0** : écrit dans `tools/gen_levels.py` *après* les autres labos, pour ne pas décaler le mélange des
  réponses des QCM des labos 1 à 10 (même générateur aléatoire). Le labo d'entraînement se reconnaît
  désormais à son identifiant (il avait aussi le numéro 0).

# Itération 2 (suite) — confort, pédagogie du « pourquoi », URL, responsive

Cahier « CircuitLab — Itération 2 » (4 blocs, branche `iteration-2`, fusionnée dans `main`).

## Paillasse et vue
- **Vue = `viewBox` (zoom + coin haut-gauche)**, zoom 25–200 %, centré sur le curseur à la molette (écouteur
  non passif), sur le centre avec + / −. **Déplacement** : glisser sur le fond (un clic sans mouvement
  désélectionne et annule le câble en attente), Espace + glisser ou clic du milieu. « ⌖ Recentrer » cadre tout
  le montage (`fitView`). En changeant de manipulation, la vue revient à 90 % et se recadre si le montage
  n'est pas visible ; quand l'aide pose une pièce hors de la vue, elle se recadre aussi.
- **Messages d'état en surimpression** en bas de la paillasse (câble en attente, mode réaliste, court-circuit,
  CC, circuit ouvert) : la barre d'outils ne bouge plus quand un message apparaît.
- **Carte d'information (inspecteur) dans le dock**, avant les appareils, fermable par × ou Échap : elle ne
  couvre plus jamais la paillasse.
- **Annuler / rétablir** : toast « Annulé : câble − de la Topward → lampe » avec bouton Rétablir (et
  « Rétabli : … » avec Annuler). La description est calculée en comparant deux paillasses (`describeChange`).
  Les glisser (pièce, curseur) ne créent qu'une entrée d'historique, au relâchement, et seulement si quelque
  chose a changé.
- **Schémas jamais coupés** : le `viewBox` d'un schéma est l'union du dessin et de la boîte réelle du contenu
  (mesurée avec `getBBox`). Vérifié sur 150 circuits d'entraînement.
- **Câblage par glisser** d'une borne à l'autre (câble affiché en direct) en plus du clic-clic ; zone de clic
  invisible d'au moins 24 px à l'écran quel que soit le zoom, halo au survol.
- **Couleur automatique des câbles** (choix « Auto », par défaut) : noir depuis COM / −, rouge depuis + / VΩ / A,
  sinon selon la borne d'arrivée, sinon bleu. Les pastilles de couleur forcent une couleur.
- **Pièces ajoutées par double-clic ou tap** : posées au centre de la vue actuelle (pas à une position fixe qui
  peut être hors écran).

## Matériel conseillé, valeurs, consignes
- **Liseré « matériel conseillé »** calculé depuis le schéma de la manipulation (`manipEquipment`) : seulement
  ce qu'il faut (résistances par valeur, plaque s'il y a des résistances, appareils des questions de mesure).
- **« Afficher les valeurs »** (désactivé par défaut, indisponible en mode réaliste) : au survol d'une
  résistance, valeur et code couleur décodé. Cela assouplit la règle de l'itération 1 (« jamais la valeur ») :
  c'est une option volontaire du joueur, coupée dès que le mode réaliste est actif.
- **Consigne des sources** : bandeau explicite (« Règle la source sur 6 V (elle démarre à 0 V) »). Les
  sources démarrent toujours à 0 V ; la valeur 5,77 V vue au test venait d'une ancienne paillasse sauvegardée.
- **Alerte LEAD** (façon Fluke) : mode A avec le câble sur VΩ, ou mode V / Ω avec un câble sur A → « LEAD »
  clignote, message, bip (WebAudio) coupable par 🔊 / 🔇 (option sauvegardée).

## Pédagogie du « pourquoi »
- **Contenu centralisé** dans `src/content/why.ts` (7 sujets : voltmètre en parallèle, ampèremètre en série,
  ohmmètre hors tension, circuit ouvert / fermé, câbler alimentation éteinte, limite CC, calibre), chacun avec
  règle, 3 à 5 lignes, conséquence d'une erreur et mini-schéma SVG (`Why.tsx`). Les boutons « Pourquoi ? »
  sont placés automatiquement après les consignes qui en parlent (mots-clés, `whyTopicsFor`).
- **Erreurs laissées faire, puis expliquées** (`mistakes.ts`), sans modifier le solveur : on relance la
  simulation sur une variante (appareil remplacé par un fil, composants retirés) pour savoir si l'appareil est
  mal placé. Voltmètre en série, ohmmètre sous tension (ERR), ohmmètre sur un composant encore câblé. Limite :
  R1 // R2 entre les pointes n'est pas signalé (indiscernable d'une mesure volontaire de Req, labo 4b).
  Chaque erreur compte comme **incident** (« erreur de mesure ») et empêche le badge de la manipulation.
- **Seul changement du moteur** : un multimètre digital au fusible grillé ne bloque plus que le mode A ; V et Ω
  fonctionnent encore (comme en vrai : le fusible est dans le circuit du shunt).
- **Prédictions** (`pedagogy.ts`, 1b, 1c, 1d, 3b, 4c, 4d) : posées au premier allumage de la source de la
  manipulation, comparées à la réalité quand la question liée du carnet est validée (ou sur « Comparer
  maintenant »).
- **Questions « pourquoi »** ajoutées aux carnets par code (`WHY_QUESTIONS`, labos 2 à 5) plutôt que dans les
  JSON : le générateur Python reste inchangé et ses QCM gardent leur mélange. L'explication est toujours
  affichée après validation.
- **Compétence « Comprendre »** : au moins 5 réponses justes du premier coup (questions « pourquoi » ou
  prédictions) réparties dans au moins 3 labos (`UNDERSTAND_REQUIRED`, `UNDERSTAND_LABS`).

## Labo 11 « Dépannage »
- Construit en TypeScript (`content/depannage.ts`) : le montage correct est produit par l'aide au montage
  (`planAssembly`), puis **une** panne est injectée. Nouveau champ `initialBench` d'une manipulation : la
  paillasse de départ quand rien n'est sauvegardé (et après « Recommencer »).
- **Pas de vérification obligatoire** (elle donnerait la panne) ; la source arrive réglée, éteinte.
- Six pannes : câble manquant, K ouvert, ampèremètre sur VΩ, source inversée, court-circuit de R2, 220 Ω à
  la place de 2,2 kΩ. Question QCM « Quelle était la panne ? » puis mesure de contrôle après réparation.

## URL, partage, responsive
- **Routage maison** (History API, `router.ts`) plutôt qu'une bibliothèque : 4 routes, aucune dépendance.
  Changer de labo ou de vue = nouvelle entrée d'historique ; changer de manipulation = remplacement (le bouton
  retour ne fait pas défiler les manipulations). `/` reprend la dernière session (comportement de
  l'itération 1) ; une URL explicite l'emporte sur la session.
- **Open Graph** : `og:image` doit être absolue ; l'URL du site est injectée au build (`VITE_SITE_URL`, sinon
  `VERCEL_PROJECT_PRODUCTION_URL`). Image 1200×630 générée depuis une page HTML, favicon SVG (source, résistance).
- **Responsive** : ≤ 1100 px, la paillasse prend toute la largeur, armoire et énoncé deviennent des tiroirs
  (boutons « 🧰 Armoire » et « 📋 Énoncé ») ; ≤ 820 px, options de l'en-tête dans un menu « ⋯ » ; ≤ 480 px,
  dock en colonne. Au toucher, le glisser-déposer HTML5 n'existe pas : un tap sur un élément de l'armoire le
  pose (et ferme le tiroir) ; câblage tap-tap.

# Itération 3

- **Documents du cours** : le cahier cite `docs/syllabus-labos.pdf`, `docs/annexe-exercices.pdf` et
  `docs/symboles.png`, absents du dépôt. J'ai utilisé le PDF des labos trouvé sur la machine
  (`laboratoires_T104`, version la plus récente) et `annex.pdf`, copiés dans `docs/`. Le Tableau 1.1 des
  symboles est à la page 12 du syllabus (pas d'image séparée). Les PDF de `docs/` **ne sont pas versionnés**
  (`.gitignore`) : 4,7 Mo de documents du cours ; `annex.pdf` reste versionné comme avant.
- **Rendu des pages** : `pdftoppm` n'est pas installé ; les pages ont été lues directement (lecteur PDF de
  l'outil) et le texte extrait avec `pdftotext`.

## Plaque expérimentale : arbitrages (bloc 2)
- **Minimum de câbles prioritaire** (remplace « convention appliquée strictement » et le cas particulier du défi
  0e) : `solvePlate` classe les dispositions par (câbles, résistances hors plaque, nœuds dont la couleur ne
  respecte pas la convention, bornes utilisées). La convention n'ajoute plus jamais de borne ni de câble : elle
  départage seulement des dispositions à nombre de câbles égal. Un circuit à une résistance se monte donc avec
  2 câbles (au lieu de 3). Le défi 0e garde seulement ce qui lui est propre : partir d'un montage du joueur et
  le ramener au minimum (`minimizeCables`).
- **L'ancienne règle reste calculable** (`strictConventions`, `minimumCablesWithConvention`) pour une seule
  chose : savoir si la convention coûterait un câble. L'indice ne signale une couleur « mal choisie » que s'il
  existe une disposition qui la respecte avec au plus autant de câbles que le montage du joueur
  (`conventionAffordable`). Une suggestion « partager une borne » (un câble de moins) n'est plus jamais
  bloquée par la couleur.
- **Croisements sur les courbes dessinées** (`cableGeometry.ts`) : la courbe de Bézier d'un câble (la même que
  celle dessinée par la paillasse) est échantillonnée en 20 segments ; deux câbles se croisent si deux
  segments se coupent ailleurs qu'à moins de 8 unités d'une borne commune. Un échange d'extrémités n'est
  proposé que s'il diminue le nombre total de points de croisement.
- **Contraintes de paillasse par manipulation** (`constraints.ts`, champ `constraints` d'une manipulation) :
  vérifiées après la vérification topologique, qui reste inchangée. Deux contraintes pour l'instant :
  `share-both` (deux composants sur les deux mêmes bornes de la plaque) et `share-none` (aucune borne commune).
  Les composants du schéma sont retrouvés sur la paillasse par leur valeur (unique dans ces manipulations).
- **0d découpée en deux manipulations** plutôt qu'en deux « étapes » internes : `0d` (empilées) et `0d2`
  (reliées par des câbles), validées séparément par la vérification habituelle, sans nouveau mécanisme
  d'étapes. L'identifiant `0d` est conservé pour la première variante (sauvegardes existantes) ; `0d2` reçoit une
  disposition imposée (comme 0c) pour que l'aide au montage produise bien la variante câblée. Si le montage est
  juste électriquement mais pas dans la variante demandée, la vérification et l'indice l'expliquent ; l'aide
  ne déplace pas elle-même la résistance mal placée (voir TODO).

## Schémas alignés sur le syllabus (itération 3, bloc 3)

- Figures comparées une à une : 2.2, 3.2, 3.3, 3.4, 3.6, 4.7, 6.2, 7.2, 8.3, 10.2 et 10.3.
- **2e / 3d** : Uin, rhéostat 55 Ω en série, ampèremètre, ampoule et voltmètre. Uin réglée à 6 V ; en 3d on fait varier le rhéostat, et « à 6 V » devient « rhéostat au minimum ».
- **3b** : Uin = 11 V, R1 = 1 kΩ, R2 = 100 Ω, K entre B2 et C1, points A1, A2, B1, B2, C1, C2. A2 = B1 et A1 = C2 sont des alias. Tensions signées UA1A2, UB1B2, UC1C2 et UC1B2, plus le bilan de la maille.
- **4f** : 8 V, potentiomètre réglé à environ 25 Ω, deux ampoules en parallèle, sans ampèremètre.
  - On mesure les tensions aux bornes des ampoules et du potentiomètre, avec deux ampoules puis une seule.
  - Bonne réponse du QCM : L1 brille plus fort quand L2 est dévissée, car le potentiomètre est en série.
- **6b** : E1 = 10 V, E2 = 8 V (− en haut), R1 = 100 Ω, R2 = 220 Ω, R3 = 390 Ω, nœud A. i1 et i2 entrent dans A, i3 descend. Loi des nœuds : i1 + i2 = i3.
- **7a** : montage des expériences 2.7 et 2.8 (Uin, potentiomètre réglé sur 30 Ω, ampoule). Le bilan de puissance se fait sur le potentiomètre et l'ampoule.
- **7d** : 5 Ω sous Uin = 5 V. Le courant dépasse 1 A et le Fluke disjoncte, donc l'énoncé demande le Wavetek (calibre 10 A) et une limite Topward à 2 A. Le kit de test bascule sur le Wavetek dans ce cas.
- **8a / 8b** : pile LR20, K, ampèremètre, rhéostat X 0–55 Ω comme seule charge. La résistance de protection de 5 Ω est supprimée.
- **10a–10e** : d'après la figure 10.2, la charge est Rcharge = 390 Ω (entre A et B) et la branche de droite est 2,2 kΩ avec 5 V. Les nœuds N/G deviennent A/B, et ETH, RTH (687,5 Ω) et Pmax sont recalculés.
- **10f** : figure 10.3, soit 5 V, 1000 Ω + 1000 Ω et Rcharge = 390 Ω entre A et B, sans interrupteur. On compare UAB mesurée avec la prévision de Thévenin (2,5 V, 500 Ω).
- Étiquettes : « Uin » quand la figure dit Uin (labo 3 aussi), aucun nom de point absent de la figure, masses ajoutées comme dans les figures.
- Symboles : Schema.tsx dessinait déjà les résistances en zigzag et un seul symbole de source DC (cercle avec + et −, tableau 1.1). Rien à changer.

### Schémas alignés sur le syllabus — suite (labos 1, 4 et 5)
- 1a–1d suivent les figures 1.2 et 1.3 : source étiquetée « Uin », aucun point nommé, masse. 1c et 1d gardent le potentiomètre en série, comme les figures 1.3a et 1.3b : les questions et les prédictions comparent maintenant à l'ampoule seule de 1a (en parallèle, chaque ampoule brille un peu moins fort, car le potentiomètre prend plus de tension).
- 4c, 4d et 4e suivent les figures 4.3, 4.5 et 4.6 : source étiquetée par sa valeur, flèches I, i1, i2, masse, sans points. En 4e, les noms suivent la figure : R3 = 100 Ω en série, R1 = 1 kΩ ∥ R2 = 2,2 kΩ (le tuteur de 4e est adapté).
- Les résistances gardent leur nom (« R1 = 1 kΩ ») parce que l'énoncé du syllabus et les questions les nomment.
- 4a et 4b n'ont pas de figure dans le syllabus : les points A–D restent, car les questions les citent.
- Labo 5 suit la figure 5.1 : trois branches verticales, i1 et i2 vers le haut, i3 vers le bas. i2 est donc positif dans le circuit complet ; la question « courant négatif » passe en 5b, où i2' est négatif. 5a demande à la place la loi des nœuds (i1 + i2 = i3).
- Le mélange des QCM est déterministe : ajouter une question décale l'ordre des choix des labos suivants, sans effet sur les réponses.
- Labo 9 suit la figure 9.3 (I, masse, sans points). Les appareils de mesure de la figure ne sont pas imposés dans le schéma : l'élève les place lui-même. 2c et 7b n'ont pas de figure : leurs points, que les questions ne citaient pas, sont retirés.

### Tuteur : corrections après test dans le navigateur
- Aide de niveau 3 : en plus de la solution, une liste explique chaque terme et son signe (champ `details` des étapes). Le sens de parcours d'une maille est annoncé (on monte de M à N par la première branche, on redescend par la seconde) ; l'autre sens reste accepté.
- Noms visibles : le schéma du tuteur affiche N et M (point et lettre) et les noms des composants (« R1 = 3300 Ω », « E1 = 5 V »). Le schéma des modes Calcul et Labo de l'entraînement reste celui du cours (valeurs seules). Un test vérifie que chaque nom R?/E? cité par une étape figure sur le schéma.
- Loi des nœuds avec tous les courants du même signe : diagnostic dédié qui rappelle la règle (entrants d'un côté, sortants de l'autre) et souligne les trois termes. Si un seul signe est faux, on désigne toujours ce courant.
- Le message de vérification reste affiché, grisé, quand le joueur modifie sa réponse (« réponse modifiée : clique sur Vérifier »). Les boutons Vérifier / indice sont placés juste sous la zone de réponse, avant le message et l'aide : rien ne s'insère au-dessus d'eux, ils ne bougent plus sous la souris.
- Fiches de formules : chaque fiche garde son rappel d'une ligne (« En bref ») et gagne un exemple chiffré complet (données, étapes, résultat, vérification). Les exemples de superposition et de Thévenin reprennent les circuits des figures 5.1 et 10.2. La fiche se ferme avec Échap.
- Les points 1, 3, 4 et 5 partagent un commit : ils modifient les mêmes fichiers (`circuitTutor.ts`, `Tutor.tsx`), séparer les morceaux aurait demandé un `git add -p` interactif, indisponible ici.

## Méthode de Millman (4e méthode de l'entraînement)

- Millman est une méthode à part entière (`Method`, `METHODS`, `TutorMethod`) : sélecteurs Calcul et Pas à pas, correction détaillée, tuteur, fiche 📐, statistiques. Le mode Labo ne dépend pas de la méthode : rien à y changer.
- Convention : M = masse, VN = (Σ ±Ek/Rk) / (Σ 1/Rk). Signe lu dans le modèle (`polarity`, + si la borne + est du côté de N). Les sources de courant figurent dans la fiche (numérateur seulement, + si le courant entre dans N), mais aucun circuit de l'entraînement n'en contient : le tuteur ne les traite pas.
- Tuteur : 11 étapes (nœud, un QCM par branche, numérateur en A, dénominateur en S, VN, i1, i2, i3, vérification par la loi des nœuds). Erreurs ciblées : source retournée, branche sans source oubliée, Σ R ou 1/Σ R au lieu de Σ 1/R, mauvais sens du courant, source oubliée dans (±E − VN). Les erreurs d'unité passent par le contrôle « facteur 1000 » commun (unité S/mS ajoutée au parseur et au menu d'unités).
- Topologie : toutes les dispositions de l'annexe ont deux nœuds et trois branches, donc Millman s'applique toujours. `millmanApplicable` le vérifie quand même (branches entre N et M, résistances finies et non nulles) ; sinon l'option est grisée avec une info-bulle et un avertissement, plutôt qu'un calcul faux.
- Statistiques : la sauvegarde passe en version 2. `migrate` et `merge` complètent les anciennes données (compteur Millman à 0, aucun NaN) ; `solvedOf` sert à l'affichage et au comptage.

# Vue 3D de la paillasse (itération 5)

- **Une seconde vue, pas un second labo** : la 2D et la 3D lisent le même store (pièces, câbles, simulation).
  Le choix est mémorisé (`circuitlab-view3d`) ; la 2D reste la vue par défaut.
- **Three.js chargé à la demande** (`React.lazy`) : rien de plus à télécharger tant qu'on reste en 2D.
- **100 unités de la paillasse = 1 unité 3D** ; les pièces gardent leur place de la 2D, les bornes suivent l'appareil réel
  (`PLACES` dans `bench3d/geometry.ts`, testé).
- **Dessin à la demande** : la scène n'est redessinée que si le montage, une mesure ou la caméra change.
- **Salle et matériel d'après cinq photos prises au labo** : mur en blocs peints, goulotte et prises, table grise à chant
  noir ; Topward 3303DS, Pekly (bornes sur le dessus), Wavetek 15XL rouge, Fluke, plaque pliée à quatre couleurs de bornes,
  ampoule sur acrylique, rhéostat, potentiomètre bleu. D'après le syllabus : EA-3016, Avometer Eight, voltmètre.
  Sans photo de référence : interrupteur, pile, bornier. Tout est dessiné par le code (aucun fichier 3D ni image externe).
- **La Topward dépasse à l'arrière de sa place 2D** (`zc` dans `BODY`) : sa façade reste au même endroit, son corps a la
  vraie profondeur. Une pièce posée juste derrière peut donc la toucher en 3D.
- **Les graduations et calibres restent ceux de la simulation**, même quand l'appareil réel diffère (EA-3016 :
  0–30 V / 1 A au lieu de 20 V / 16 A ; voltmètre : borne 30 au lieu de 300) : la lecture 3D doit donner le bon résultat.
- **Tout le montage se fait en 3D** : poser, déplacer, tourner, câbler, régler, ranger, annuler. Les gestes
  (`bench3d/interaction.ts`) appellent les mêmes actions du store que la 2D ; aucune règle n'est dupliquée. Raccourcis,
  couleurs de câble, historique et messages sont partagés (`useBenchKeys`, `BenchTools`).
- **Trois tiroirs contiennent tout le catalogue** (`bench3d/stock.ts`, testé : rien ne manque, rien ne se touche). Ouvrir un
  tiroir place la caméra juste au-dessus. Un clic pose l'objet à sa place habituelle ou, si elle est prise, à la place libre
  la plus proche (`bench3d/placement.ts`). Un objet lâché dans un tiroir ouvert est rangé. Contenu dessiné à la première ouverture.
- **Rien n'exige de viser juste ni d'utiliser la molette ou le clic droit** : panneau de la pièce choisie (bornes, mode,
  calibre, passage d'un appareil à l'autre), pavé de boutons pour la caméra, vue de dessus.
- **Un clic sur un appareil à régler ou à lire amène la caméra devant lui** (pas sur une résistance, une lampe, une
  pile ou un bornier ; la plaque garde un bouton « Zoom ») ; ses boutons ne répondent que de près, pour ne rien dérégler en
  cliquant de loin. Un clic à côté ramène à la table. (Une loupe suivant la souris a été essayée puis retirée.)
- **La valeur d'une résistance n'est pas donnée dans le tiroir**, sauf si « Afficher les valeurs » est coché (comme en 2D).
- **Table plus longue (16 unités au lieu de 14)**, salle inchangée.
- **Plein écran** (`Immersion.tsx`) : la paillasse prend toute la page, puis tout l'écran si le navigateur l'accepte. Une barre
  d'onglets à droite ouvre et ferme la consigne, les appareils et (en 2D) l'armoire. Sur grand écran, la consigne se range à côté
  du montage au lieu de le couvrir. Un panneau fermé reste monté (saisie conservée). Échap annule toujours un câble : sur Chrome
  et Edge, il faut le maintenir pour quitter ; ailleurs, il quitte le plein écran.
