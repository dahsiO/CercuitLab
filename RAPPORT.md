# Rapport — CircuitLab, première itération

## En bref

Le périmètre de la première itération est couvert : **moteur complet et testé (110 tests au vert)**,
armoire, paillasse, appareils de mesure (Fluke, Wavetek, Avometer, voltmètre analogique),
alimentations Topward et grise, bornier à pile, **labos 1 à 4 jouables** (20 manipulations) et
**labos 5 à 10** présents en JSON, marqués « À venir ».

## Lancer le projet

```bash
npm install          # sous Windows avec os=linux dans la config npm : npm install --os=win32 --cpu=x64
npm run dev          # puis ouvrir http://localhost:5173
npm test             # 110 tests
npm run build        # types + build de production
```

## Ce qui est fait

### Moteur (`src/engine/`, TypeScript pur, sans React)
- Solveur **MNA** avec élimination de Gauss à pivot partiel ; fils et interrupteurs par fusion de
  nœuds ; une masse par composante connexe.
- Composants : source idéale, source réelle (f.é.m. + r), source limitée en courant (mode CC),
  résistance, potentiomètre à 3 bornes, fil, interrupteur, ampoule non linéaire.
- **Ampoule** : R(T) = R0·(1 + α(T − T0)), T = T0 + k·P^0,6, point fixe amorti ; luminosité selon T ;
  elle grille en surtension.
- Diagnostics : court-circuit, circuit ouvert, nœuds flottants, matrice singulière.
- **Appareils** : bornes réelles (COM, VΩ, A…), calibres, résistances internes, résolution
  (1 digit de moins pour le Wavetek), fusible (multimètres) et disjoncteur à réarmer (Avometer),
  calibre automatique (Fluke), voltmètre analogique avec une borne par calibre. Modes idéal / réaliste.
- `measure(netlist, probes, instrument)` renvoie la valeur affichée ET la valeur vraie.
- **Vérification du montage** par isomorphisme de graphe (appareils ignorés), avec des messages
  qui guident sans donner la solution : composant manquant ou en trop, mauvaise valeur (code couleur),
  polarité inversée, ampèremètre en parallèle, voltmètre en série, borne libre, court-circuit.
- **Notation de labo** `(X̄ ± ΔX) unité` : analyse (virgule ou point, ±, +/-, préfixes) et validation
  par rapport à l'appareil réellement branché (intervalle + ΔX = 1 digit ou ½ graduation).

### Tests (Vitest) — 110 au vert
- Les **valeurs de référence imposées** : deux circuits à deux sources (i1, i2, i3 à 1e-5 A près),
  diviseur de tension (U2 = 0,909 V), diviseur de courant 1 kΩ // 2,2 kΩ, adaptation d'impédance
  (P = 250 mW, maximum en X = 100 Ω sur un balayage 0–1500 Ω), ampoule (U(I) non linéaire).
- Solveur, appareils (arrondi, OL, ERR, fusible, disjoncteur, butée, mode réaliste), topologie,
  notation, correction.
- **Labos** : validation de chaque JSON, schéma câblé à l'identique accepté par la vérification, et
  **partie automatique** : les 32 questions de mesure des labos 1 à 4 sont réalisables de bout en bout
  (bon appareil branché, réponse construite à partir de l'affichage, validée par le correcteur).

### Interface
- Thème sombre « paillasse », textes en français.
- **Armoire** en tiroirs : sources, résistances E12 (code couleur seulement), résistances variables,
  composants, appareils ; matériel conseillé signalé ; **carte d'identité** de chaque élément.
- **Paillasse** SVG : glisser-déposer depuis l'armoire, déplacement, rotation (R), retour à
  l'armoire (Suppr), câbles colorés tirés de borne à borne, zoom, alertes (court-circuit, CC,
  circuit ouvert).
- **Dock des appareils** : Topward (afficheurs V/A, consigne, limite de courant, sortie),
  alimentation grise à aiguilles, multimètres digitaux (mode, calibre, remplacement du fusible),
  appareils à aiguille (cadran à plusieurs échelles, **zoom sur l'aiguille**, réarmement).
- **Énoncé** : objectifs, schéma normalisé (source DC, pile, résistance, potentiomètre, lampe,
  A, V, interrupteur), consignes, bouton « Faire vérifier le montage » (obligatoire pour allumer).
- **Carnet de labo** : mesures, QCM, calculs, séries de mesures avec tableau, **graphique Recharts**
  et régression linéaire.
- **Compétences** : 4 badges, incidents par manipulation, progression dans le menu.
- Progression (carnet + compétences) sauvegardée dans `localStorage`.

## Ce qui a été vérifié dans le navigateur

J'ai joué plusieurs scénarios dans Chrome (serveur de dev). Les montages étaient posés par script,
le reste à la souris et au clavier :
- glisser-déposer depuis l'armoire, déplacement, rotation R, suppression Suppr, câblage par clics sur les bornes ;
- allumage refusé sans vérification → vérification → 6 V → l'ampoule s'allume (86 mA) ;
- ampèremètre en parallèle sur l'alimentation → le fusible fond, incident compté, bouton de remplacement ;
- ampoule à 12 V → elle grille (rendu noirci, message, circuit ouvert détecté) ;
- manipulation 2e complète : ΔX faux refusé avec explication, puis mesures digitale et analogique
  validées, compétence « Mesurer une tension » obtenue, calculs de précision et de R validés ;
- série U(I) du labo 3c : 5 points, graphique, pente validée (r² = 1) ;
- ohmmètre sur 1 kΩ // 2,2 kΩ (labo 4b) ; persistance du carnet après rechargement ;
- aucune erreur dans la console.

Ces tests m'ont fait corriger 6 défauts réels : paillasse trop petite (viewBox fixe), source coupée
avant que le fusible puisse fondre, borne A du Fluke, faux « circuit ouvert » avec un ampèremètre
en série, tolérance de lecture quand l'aiguille est pile sur une graduation, étiquettes de schéma
qui se chevauchaient.

À la fin, j'ai effacé du `localStorage` la progression créée par mes tests.

## Ce qui reste à faire

Détail dans [TODO.md](TODO.md). Principalement : rendre jouables les labos 5 à 10 (analyse « maximum »,
échelle log, r = f(calibre)), le mode entraînement, l'ohmmètre de l'Avometer, la sauvegarde de la
paillasse et des tests de bout en bout automatisés dans un navigateur.

## Décisions importantes

Toutes sont justifiées dans [DECISIONS.md](DECISIONS.md). Les plus structurantes :
- les appareils sont de vraies pièces avec leurs bornes, câblées comme le reste : un mauvais
  branchement est *physiquement* faux, pas seulement « refusé » ;
- la borne A du Fluke est modélisée comme une borne mA (fusible 440 mA) ;
- recâbler sous tension invalide la vérification sans couper la source ;
- les compétences s'obtiennent par une mesure réussie du premier coup, au bon calibre, sans incident ;
- pas de score chiffré (le cahier des charges parle de compétences).

## Historique git

Un commit par étape : moteur → tests → extensions du moteur → stores et labos → armoire → paillasse
→ appareils → carnet/menu → corrections après test navigateur → partie automatique des labos 1 à 4
→ documentation. Les 10 labos ont été écrits ensemble (générés d'un bloc) puis validés par les tests ;
il n'y a donc pas un commit séparé par labo.
