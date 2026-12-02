# À faire / limites connues

Mis à jour à la fin de l'itération 2. Rien n'a été réellement bloquant. Par ordre de priorité :

## Fonctionnel

- [ ] **Montages amont / aval (labo 7c, 7d)** : la vérification ignore les appareils de mesure, elle ne
  distingue donc pas un voltmètre branché en amont ou en aval. Il faudrait une vérification de la position des
  appareils pour ces manipulations.
- [ ] **Entraînement au labo à 3 sources** : il n'y a que deux alimentations dans l'armoire. Ajouter une
  seconde Topward (ou une alimentation double) permettrait le niveau « difficile à 3 sources » au labo.
- [ ] **Générateur de signaux** (résistance interne 50 Ω), annoncé « plus tard » dans le cahier des charges.
- [ ] **Ohmmètre de l'Avometer** (échelle non linéaire) : non simulé, l'Avometer n'a que V et A.
- [ ] **Rhéostat** : la surchauffe au-delà de 2 A n'est qu'un avertissement (pas de destruction). Le
  potentiomètre 55 Ω n'a pas de courant maximal surveillé.
- [ ] **Plaque expérimentale** : seules les résistances s'enclenchent sur ses bornes (pas les ampoules ni les
  potentiomètres).
- [ ] **Annuler / rétablir** : les réglages des alimentations et des appareils (tension, calibre, mode) ne
  sont pas dans l'historique.
- [ ] Compétence « montage » : 3 montages validés du premier coup ; le seuil est une constante
  (`MONTAGE_REQUIRED`), à ajuster selon les retours des enseignants.

- [ ] Aide au montage : les appareils posés sont toujours un Fluke / Wavetek, même si la question impose un
  appareil analogique. Seules les résistances vont sur la plaque (ampoules, potentiomètres : hors plaque).
- [ ] Croisements de câbles : estimés avec des segments droits entre les bornes (les câbles sont dessinés en
  courbes) ; l'aide ne cherche pas à éviter les croisements avec les appareils de mesure.

## Qualité / technique

- [ ] Tests de bout en bout dans un vrai navigateur (Playwright) : les parcours sont testés à la main (voir
  les rapports) et par les « parties automatiques » Vitest, pas automatisés dans un navigateur.
- [ ] Accessibilité : le câblage nécessite une souris (pas d'équivalent clavier pour tirer un câble) ; le
  curseur du rhéostat n'est pas réglable au clavier.
- [ ] Interface pensée pour un écran d'ordinateur (≥ 1200 px) ; tablette / tactile non testés.
- [ ] Le générateur des labos (`tools/gen_levels.py`) demande Python ; on pourrait le porter en TypeScript.
- [ ] Configuration npm de la machine : `os=linux` dans la config globale fait installer les mauvais
  binaires natifs sous Windows (contourné avec `npm i --os=win32 --cpu=x64`, voir README).

## Fait à l'itération 2 (rappel)

Mode entraînement, labos 5 à 10 jouables, matériel réaliste (Topward, plaque, rhéostat à curseur, platine,
Pekly, code couleur), sauvegarde de la paillasse, modale maison, annuler / rétablir, compétence « montage »
à 3 montages. Détails dans [RAPPORT-iteration-2.md](RAPPORT-iteration-2.md).

## Après l'itération 3
- Tuteur : tester sur téléphone ; couvrir les questions calculées à partir des mesures ; Thévenin avec une autre branche de charge ; détail terme à terme aussi pour les étapes de valeur de Thévenin (seule la superposition et Kirchhoff en ont).
- Aide au montage : déplacer une résistance mal posée pour respecter les contraintes 0d/0d2.
