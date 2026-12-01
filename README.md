# CircuitLab

Laboratoire virtuel d'électricité en courant continu, inspiré des labos d'une haute école.
Le joueur prend son matériel dans une **armoire**, le câble sur une **paillasse**, fait
**vérifier son montage** avant d'allumer la source, puis mesure avec de vrais appareils
(Fluke, Wavetek, Avometer, voltmètre analogique) et note ses résultats dans un **carnet de labo**
sous la forme `X = (X̄ ± ΔX) unité`.

Stack : React 18 + TypeScript (strict) + Vite, Zustand, SVG, Recharts, Vitest. Pas de backend :
la progression est sauvegardée dans le `localStorage` du navigateur.

## Lancer le projet

Prérequis : Node.js ≥ 20.19 ou ≥ 22.12 (Vite 8).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests du moteur et des labos (Vitest)
npm run build      # vérification des types + build de production dans dist/
```

### Dépannage : « Cannot find native binding » (Windows)

Si `npm test` ou `npm run dev` échoue avec `Cannot find module '@rolldown/binding-…'`, c'est que
npm a installé les binaires natifs d'un autre système. Vérifie `npm config get os` : s'il affiche
`linux` sous Windows, réinstalle avec

```bash
rm -rf node_modules package-lock.json
npm install --os=win32 --cpu=x64
```

## Organisation du code

```
src/
  engine/        Moteur pur TypeScript, sans React (testé avec Vitest)
    linalg.ts        Élimination de Gauss avec pivot partiel, régression linéaire
    netlist.ts       Types de la netlist (sources, résistances, potentiomètres, fils, interrupteurs, ampoules)
    solver.ts        Analyse nodale modifiée, non-linéarités, diagnostics (court-circuit, circuit ouvert, nœuds flottants)
    bulb.ts          Modèle de l'ampoule au tungstène R(T), T = T0 + k·P^0,6
    instruments.ts   Appareils : bornes, modes, calibres, résistances internes, résolution, fusible / disjoncteur, lecture
    simulation.ts    Simulation complète avec événements (fusible, disjoncteur, ampoule grillée, calibre auto)
    measure.ts       measure(netlist, probes, instrument) → valeur affichée + valeur vraie
    catalog.ts       Matériel de l'armoire (bornes, cartes d'identité), série E12, code couleur
    bench.ts         Paillasse (pièces + câbles) → netlist
    topology.ts      Vérification du montage : isomorphisme de graphe, diagnostics pédagogiques
    notation.ts      Lecture de « (X̄ ± ΔX) unité » et validation par rapport à l'appareil
    evaluation.ts    Quel appareil mesure quoi ? Correction des questions
    experiment.ts    Types d'un labo (schéma, dessin, questions)
  store/         Stores Zustand : paillasse, expérience, carnet, compétences, interface
  components/    Armoire, CarteIdentite, Paillasse, Multimetre, CadranAnalogique,
                 AlimentationTopward, Schema, CarnetLabo, Graphique, Competences…
  levels/        Un JSON par labo + validation à l'exécution + tests de jouabilité
```

## Ajouter un labo

1. Crée `src/levels/labo-11.json` (copie un labo existant comme modèle). Structure :

   ```jsonc
   {
     "id": "labo-11", "number": 11, "title": "…", "status": "playable",   // ou "coming-soon"
     "summary": "…", "objectives": ["…"],
     "equipment": ["topward", "resistor", "fluke"],   // matériel mis en avant dans l'armoire
     "forceRealistic": false,                          // impose le mode réaliste
     "manipulations": [{
       "id": "11a", "title": "…", "instructions": ["…"],
       "requiresVerification": true,                   // vérification obligatoire avant d'allumer
       "schema": {
         "components": [
           { "id": "E",  "type": "dc-source", "value": 10,   "nodes": ["A", "C"], "label": "E = 10 V" },
           { "id": "R1", "type": "resistor",  "value": 1000, "nodes": ["A", "B"], "label": "R1 = 1 kΩ" },
           { "id": "R2", "type": "resistor",  "value": 100,  "nodes": ["B", "C"] }
         ],
         "aliases": { "B2": "B" },                     // facultatif : deux étiquettes, même nœud
         "drawing": {                                  // facultatif : dessin du schéma normalisé
           "width": 400, "height": 250,
           "symbols": [{ "ref": "R1", "from": [140, 50], "to": [260, 50] }],
           "wires": [[60, 100, 60, 50, 140, 50]],
           "labels": [{ "text": "A", "at": [44, 44] }], "dots": [[200, 50]]
         }
       },
       "questions": [ … ]
     }]
   }
   ```

   - **Types de composants** : `dc-source`, `battery` (nœuds `[+, −]`), `resistor`, `bulb`,
     `switch` (`[a, b]`), `potentiometer` (`[a, curseur, b]`, `null` = borne inutilisée,
     `value` 55, 2200 ou 10 pour le rhéostat), `ammeter` (`[entrée, COM]`), `voltmeter`.
     Les appareils de mesure du schéma sont ignorés lors de la vérification.
   - **Questions** :
     - `measure` : `quantity` = `voltage-across` / `current-through` / `resistance-of`
       (`component`) ou `voltage-between` / `resistance-between` (`nodes`), `unit` = `V`, `A` ou `Ω`.
       Options : `genre` (`analog`/`digital`), `instruments`, `target` (réglage à atteindre),
       `requires` (interrupteur ouvert/fermé, ampoule vissée/dévissée).
     - `series` : tableau de points (x, y) mesurés, graphique, `analysis: "slope"` pour demander la pente.
     - `qcm` : `choices`, `answer` (indice), `explanation`.
     - `numeric` : `expected` = `constant`, `relative-precision`, `quotient`, `product`,
       `slope`, `filament-temperature` ; `tolerance` relative (0,05 = 5 %).
2. Ajoute l'import dans `src/levels/index.ts` (liste `RAW`).
3. Lance `npm test` : le fichier est validé (`validate.ts`), chaque schéma câblé à
   l'identique doit être accepté par la vérification (`levels.test.ts`) et, pour les labos
   jouables, chaque question de mesure doit être réalisable de bout en bout (`playthrough.test.ts`).

## Ajouter un appareil de mesure

1. Dans `src/engine/instruments.ts` :
   - ajoute l'identifiant au type `InstrumentModelId` ;
   - décris l'appareil dans une constante `InstrumentDefinition` : bornes, modes, calibres
     (`dr(...)` pour un digital : pleine échelle, unité, décimales, résistance interne ;
     `ar(...)` pour une aiguille : échelle imprimée et nombre de divisions), protection
     (`fuse` / `cutout` / `none`) et carte d'identité ;
   - ajoute-la à `INSTRUMENTS` ;
   - si son câblage interne est particulier, complète `expandInstrument` (éléments injectés
     dans la netlist) et `rawQuantity` / `readInstrument` (calcul de la lecture).
2. Dans `src/engine/catalog.ts`, ajoute sa géométrie dans `PART_SPECS` (taille, position des
   bornes) et dans `isInstrumentType`.
3. Dans `src/engine/topology.ts` (`buildBenchGraph`), indique quelles bornes en font un
   ampèremètre, un voltmètre ou un ohmmètre.
4. Côté interface : son dessin sur la paillasse (`PartGraphic.tsx`), son panneau de commande
   (`Dock.tsx`, en réutilisant `Multimetre` ou `AppareilAnalogique`) et son tiroir dans `Armoire.tsx`.
5. Ajoute des tests dans `src/engine/measure.test.ts`.

## Modèles physiques (résumé)

- **MNA** sur des nœuds fusionnés par les fils (Union-Find), une masse par composante connexe,
  GMIN = 1e-12 S pour la robustesse.
- **Ampoule** 6 V – 0,1 A : R(T) = R0·(1 + 0,0047·(T − 20)), T = 20 + k·P^0,6, point fixe amorti ;
  elle grille au-delà de 7,8 V.
- **Alimentations** avec limitation de courant (passage en mode CC).
- **Appareils** : voltmètre digital 10 MΩ, Avometer 20 kΩ/V, voltmètre analogique 1 kΩ/V,
  ampèremètres à shunt dépendant du calibre. Mode idéal (par défaut) : voltmètre infini,
  ampèremètre 1 µΩ ; mode réaliste : résistances internes injectées.

Les choix de conception sont détaillés dans [DECISIONS.md](DECISIONS.md).
