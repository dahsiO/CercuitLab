# Rapport — itération 3

## Fait
- **Bloc 0** : README et DECISIONS à jour.
- **Bloc 1** : les points étaient déjà corrigés dans des commits antérieurs. Revérifiés dans le navigateur, avec le message de fin du montage automatique aligné.
- **Bloc 2** : sur la plaque, le minimum de câbles passe d'abord et la convention de couleur seulement si elle ne coûte rien. Croisements calculés sur les courbes dessinées. Contraintes de paillasse par manipulation, avec 0d (résistances empilées) et 0d2 (reliées par des câbles).
- **Bloc 3** : schémas alignés sur les figures du syllabus, dans tous les labos qui ont une figure.
  - Labo 1 (figures 1.2, 1.3a, 1.3b) :
    - « Uin » au lieu de « E = 6 V » ;
    - plus de points A, B, C ;
    - masse ;
    - potentiomètre gardé en série en 1c et 1d, comme sur les figures.
  - Labos 2, 3, 6, 7, 8 et 10 : 2e, 3a–3d, 6b, 7a, 7c, 7d, 8a, 8b, 10a–10f.
  - Labo 4 (figures 4.3, 4.5, 4.6) : valeurs, flèches I, i1, i2, masse ; noms R1/R2/R3 de la figure 4.6 en 4e.
  - Labo 5 (figure 5.1) : trois branches verticales, i2 vers le haut ; la question « courant négatif » passe en 5b.
  - Labo 9 (figure 9.3).
  - 2c et 7b n'ont pas de figure : leurs points inutilisés sont retirés.
  - Questions, prédictions et tuteur de 4e mis à jour. Détail dans DECISIONS.md.
- **Bloc 4** : tuteur de calcul pas à pas.
  - **Moteur** (`src/engine/tutor/`) :
    - analyse d'équations linéaires ;
    - vérificateur qui accepte les formes équivalentes ;
    - diagnostics des erreurs courantes ;
    - étapes Kirchhoff, superposition et Thévenin, plus 14 questions de calcul des labos.
  - **Interface** (`src/components/tutor/`) :
    - schéma animé ;
    - équation à trous ou libre, avec palette, clic sur le schéma et raccourcis clavier ;
    - rendu KaTeX ;
    - aide en 3 niveaux ;
    - fiches de formules ;
    - tableau des équations et récapitulatif.
  - **Intégration** :
    - sous-mode « Pas à pas » de l'entraînement ;
    - bouton « 🧮 Résoudre pas à pas » dans le carnet ;
    - statistiques par méthode ;
    - la compétence « Comprendre » compte les tuteurs finis sans aide de niveau 3.
- **Corrections du tuteur après ton test** :
  1. **Aide de niveau 3** : sous la solution, chaque terme est expliqué avec son signe. Exemple en M2 de A.1 : « On parcourt la branche de R3 (680 Ω) de M vers N, contre le sens de la flèche de i3, donc −680·i3 ». C'est fait pour les lois des nœuds et des mailles, la substitution, la vérification et les sommes de la superposition.
  2. **Fiches de formules** : chacune a un exemple chiffré complet (données, étapes, résultat, vérification). Elles se ferment avec Échap.
  3. **Noms visibles** : le schéma du tuteur montre N, M et les noms des composants (« R1 = 3300 Ω », « E1 = 5 V »). Les diagnostics utilisent les vrais noms (« R2·R3/(R2 + R3) »).
  4. **Loi des nœuds, signes tous identiques** : un message rappelle la règle (entrants d'un côté, sortants de l'autre) et souligne les trois termes.
  5. **Message d'erreur** : il reste affiché, grisé, quand tu modifies ta réponse. Les boutons Vérifier / indice sont désormais au-dessus du message et de l'aide, ils ne bougent plus sous la souris.

## Vérifié
- 1144 tests au vert ; tsc et build propres.
- Tuteur, enchaînement complet : sur les 28 exercices de l'annexe et 100 circuits aléatoires (graine fixe), pour les 3 méthodes, les réponses attendues redonnent le solveur MNA et les réponses officielles.
- Nouveaux tests :
  - détail terme à terme présent sur toutes les étapes d'équation ;
  - aucun nom R?/E? cité qui ne soit pas sur le schéma ;
  - diagnostic « signes tous identiques » ;
  - exemples des fiches compilables en KaTeX.
- Navigateur :
  - schémas des labos 1, 4, 5, 7, 9 (et 2, 3, 6, 8, 10 au premier passage) ;
  - tuteur Kirchhoff sur A.1 :
    - N/M et noms sur le schéma ;
    - signes tous identiques ;
    - message grisé après modification, boutons immobiles ;
    - indice 2 qui ouvre la fiche ;
    - solution détaillée ;
  - superposition (animation, diagnostic « parallèle additionné ») ;
  - fiche avec exemple chiffré ;
  - « 🧮 Résoudre pas à pas » en 4e jusqu'au récapitulatif.

## Limites
- Le tuteur de labo ne couvre que les questions à valeur théorique constante, pas celles calculées à partir des mesures (U/I, U·I).
- Thévenin : la charge est toujours la branche de i3, et ses étapes de valeur n'ont pas encore de détail terme à terme.
- Les nouvelles réponses des QCM du labo 1 (1c, 1d) sont raisonnées, pas mesurées dans le simulateur. Exemple : en parallèle, chaque ampoule brille « un peu moins fort » que seule, à cause du potentiomètre en série.
- Les QCM mélangés dans des labos non modifiés ont changé d'ordre : le mélange est déterministe et se décale quand on ajoute une question. Une réponse QCM déjà enregistrée dans un carnet peut donc pointer vers un autre choix.
- L'aide au montage ne déplace pas une résistance mal posée pour satisfaire une contrainte de 0d/0d2.
- `pdftoppm` est absent : les figures ont été comparées dans le lecteur PDF de Chrome.

## À tester toi-même
- Le tuteur sur téléphone : boutons tactiles, pavé numérique, équation à trous.
- Un parcours complet en superposition et en Thévenin, puis « Refaire avec une autre méthode ».
- Le labo 1 en entier avec le potentiomètre en 1c/1d : luminosités observées dans le simulateur contre les réponses des QCM.
- La lisibilité des schémas 1c, 4e et 5a–5d, et des étiquettes « R1 = … » du tuteur. Vérifiées sur A.1 à A.4 et A.14 : lisibles, mais serrées en A.4 (R1 près de i1) et en A.14 (R3 incliné près de R1).
