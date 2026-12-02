# -*- coding: utf-8 -*-
"""Génère les fichiers JSON des labos de CircuitLab (outil d'écriture)."""
import json, random, sys, os

OUT = sys.argv[1]
rng = random.Random(42)

# ---------------------------------------------------------------- helpers
def C(id, type, nodes, value=None, label=None):
    d = {"id": id, "type": type, "nodes": nodes}
    if value is not None: d["value"] = value
    if label is not None: d["label"] = label
    return d

def S(ref, f, t, w=None):
    d = {"ref": ref, "from": list(f), "to": list(t)}
    if w: d["wiper"] = list(w)
    return d

def D(w, h, symbols, wires, labels=(), dots=(), grounds=(), arrows=()):
    d = {"width": w, "height": h, "symbols": symbols, "wires": [list(x) for x in wires]}
    if arrows: d["arrows"] = [{"at": list(p), "dir": dr, "label": t} for p, dr, t in arrows]
    if labels: d["labels"] = [{"text": t, "at": list(p)} for t, p in labels]
    if dots: d["dots"] = [list(p) for p in dots]
    if grounds: d["grounds"] = [list(p) for p in grounds]
    return d

def qcm(id, prompt, choices, expl, hint=None):
    """La première proposition est la bonne ; elles sont ensuite mélangées."""
    idx = list(range(len(choices)))
    rng.shuffle(idx)
    shuffled = [choices[i] for i in idx]
    q = {"type": "qcm", "id": id, "prompt": prompt, "choices": shuffled, "answer": idx.index(0), "explanation": expl}
    if hint: q["hint"] = hint
    return q

def meas(id, prompt, qty, unit, **kw):
    q = {"type": "measure", "id": id, "prompt": prompt, "quantity": qty, "unit": unit}
    q.update(kw)
    return q

def num(id, prompt, unit, expected, tol, expl=None, hint=None):
    q = {"type": "numeric", "id": id, "prompt": prompt, "unit": unit, "expected": expected, "tolerance": tol}
    if expl: q["explanation"] = expl
    if hint: q["hint"] = hint
    return q

def series(id, prompt, x, y, minPoints, analysis, slopeUnit=None, slopePrompt=None, hint=None):
    q = {"type": "series", "id": id, "prompt": prompt, "x": x, "y": y, "minPoints": minPoints, "analysis": analysis}
    if slopeUnit: q["slopeUnit"] = slopeUnit
    if slopePrompt: q["slopePrompt"] = slopePrompt
    if hint: q["hint"] = hint
    return q

def axis(label, symbol, qty, unit):
    return {"label": label, "symbol": symbol, "quantity": qty, "unit": unit}

across = lambda c: {"kind": "voltage-across", "component": c}
between = lambda a, b: {"kind": "voltage-between", "nodes": [a, b]}
through = lambda c: {"kind": "current-through", "component": c}
res_of = lambda c: {"kind": "resistance-of", "component": c}
res_between = lambda a, b: {"kind": "resistance-between", "nodes": [a, b]}
const = lambda v: {"kind": "constant", "value": v}
precision = lambda q: {"kind": "relative-precision", "of": q}
quotient = lambda a, b: {"kind": "quotient", "numerator": a, "denominator": b}
product = lambda a, b: {"kind": "product", "a": a, "b": b}
measured = lambda q: {"kind": "measured", "of": q}
def ssum(*terms, zero=False):
    """ssum(("u1", 1), ("u2", -1)) : somme algébrique de mesures."""
    d = {"kind": "sum", "terms": [{"of": t, "sign": g} for t, g in terms]}
    if zero: d["zero"] = True
    return d

def manip(id, title, instructions, components, drawing, questions, verify=True, notes=None, aliases=None, realistic=False):
    schema = {"components": components}
    if aliases: schema["aliases"] = aliases
    if drawing: schema["drawing"] = drawing
    m = {"id": id, "title": title, "instructions": instructions, "schema": schema,
         "requiresVerification": verify, "questions": questions}
    if notes: m["notes"] = notes
    if realistic: m["forceRealistic"] = True
    return m

def lab(number, title, status, summary, objectives, equipment, manipulations, forceRealistic=False):
    d = {"id": f"labo-{number:02d}", "number": number, "title": title, "status": status, "summary": summary,
         "objectives": objectives, "equipment": equipment, "manipulations": manipulations}
    if forceRealistic: d["forceRealistic"] = True
    return d

# ---------------------------------------------------------------- dessins types
def d_series2(E, X, Y, lab=("A", "B", "C")):
    return D(400, 250, [S(E, (60, 100), (60, 160)), S(X, (140, 50), (260, 50)), S(Y, (340, 90), (340, 170))],
             [(60, 100, 60, 50, 140, 50), (260, 50, 340, 50, 340, 90), (340, 170, 340, 210, 60, 210, 60, 160)],
             labels=[(lab[0], (44, 44)), (lab[1], (352, 44)), (lab[2], (44, 226))])

def d_rheostat(E, P, Y):
    """Source, potentiomètre en rhéostat (extrémité a + curseur) en haut, dipôle à droite."""
    return D(400, 250, [S(E, (60, 110), (60, 170)), S(P, (120, 60), (240, 60), (180, 25)), S(Y, (340, 100), (340, 180))],
             [(60, 110, 60, 60, 120, 60), (180, 25, 340, 25, 340, 100), (340, 180, 340, 215, 60, 215, 60, 170)],
             labels=[("A", (44, 54)), ("B", (352, 20)), ("C", (44, 230))])

def d_series3(E, X, Y, Z):
    return D(400, 250, [S(E, (60, 100), (60, 160)), S(X, (130, 50), (250, 50)), S(Y, (340, 90), (340, 170)), S(Z, (250, 210), (130, 210))],
             [(60, 100, 60, 50, 130, 50), (250, 50, 340, 50, 340, 90), (340, 170, 340, 210, 250, 210), (130, 210, 60, 210, 60, 160)],
             labels=[("A", (44, 44)), ("B", (352, 44)), ("C", (352, 226)), ("D", (44, 226))])

def d_parallel2(E, X, Y):
    return D(400, 250, [S(E, (60, 100), (60, 160)), S(X, (200, 90), (200, 170)), S(Y, (340, 90), (340, 170))],
             [(60, 100, 60, 50, 340, 50, 340, 90), (200, 50, 200, 90), (340, 170, 340, 210, 60, 210, 60, 160), (200, 170, 200, 210)],
             labels=[("A", (44, 44)), ("B", (44, 226))], dots=[(200, 50), (200, 210)])

def d_meter_loop(E, AM, X, V):
    """Source, ampèremètre en haut, dipôle à droite, voltmètre en parallèle sur le dipôle."""
    return D(440, 250, [S(E, (60, 100), (60, 160)), S(AM, (130, 50), (230, 50)), S(X, (300, 90), (300, 170)), S(V, (390, 90), (390, 170))],
             [(60, 100, 60, 50, 130, 50), (230, 50, 390, 50, 390, 90), (300, 50, 300, 90), (300, 170, 300, 210, 60, 210, 60, 160),
              (390, 170, 390, 210, 300, 210)],
             labels=[("A", (44, 44)), ("B", (300, 38)), ("C", (44, 226))], dots=[(300, 50), (300, 210)])

def d_divider(E, R1, R2):
    return D(400, 270, [S(E, (60, 110), (60, 170)), S(R1, (300, 45), (300, 115)), S(R2, (300, 150), (300, 220))],
             [(60, 110, 60, 20, 300, 20, 300, 45), (300, 115, 300, 150), (300, 220, 300, 250, 60, 250, 60, 170)],
             labels=[("A", (44, 16)), ("B", (314, 136)), ("C", (44, 264))], dots=[(300, 132)])

def d_mixed(E, R1, R2, R3):
    return D(440, 250, [S(E, (60, 100), (60, 160)), S(R1, (120, 50), (220, 50)), S(R2, (290, 90), (290, 170)), S(R3, (390, 90), (390, 170))],
             [(60, 100, 60, 50, 120, 50), (220, 50, 390, 50, 390, 90), (290, 50, 290, 90), (390, 170, 390, 210, 60, 210, 60, 160),
              (290, 170, 290, 210)],
             labels=[("A", (44, 44)), ("B", (240, 38)), ("C", (44, 226))], dots=[(290, 50), (290, 210)])

def d_two_sources(E1, R1, R3, R2, E2, e2_reversed=False):
    """Deux sources et une branche commune (nœud N en haut, masse G en bas)."""
    e2 = S(E2, (380, 160), (380, 100)) if e2_reversed else S(E2, (380, 100), (380, 160))
    return D(440, 250, [S(E1, (60, 100), (60, 160)), S(R1, (100, 50), (190, 50)), S(R3, (220, 90), (220, 170)),
                        S(R2, (250, 50), (340, 50)), e2],
             [(60, 100, 60, 50, 100, 50), (190, 50, 250, 50), (220, 50, 220, 90), (340, 50, 380, 50, 380, 100),
              (380, 160, 380, 210, 60, 210, 60, 160), (220, 170, 220, 210)],
             labels=[("N", (226, 40)), ("G", (226, 230))], dots=[(220, 50), (220, 210)])

def d_two(E1="E1", R1="R1", R3="R3", R2="R2", E2="E2", e1=True, e2=True, r3=True, arrows=True, labels=None):
    """Deux sources et une branche commune, avec variantes : source remplacée par un fil, charge retirée."""
    sy = [S(R1, (100, 50), (190, 50)), S(R2, (250, 50), (340, 50))]
    if e1: sy.append(S(E1, (60, 100), (60, 160)))
    if e2: sy.append(S(E2, (380, 100), (380, 160)))
    if r3: sy.append(S(R3, (220, 90), (220, 170)))
    w = [(60, 100 if e1 else 210, 60, 50, 100, 50), (190, 50, 250, 50), (340, 50, 380, 50, 380, 100 if e2 else 210),
         (380, 160 if e2 else 210, 380, 210, 60, 210, 60, 160 if e1 else 210)]
    if r3: w += [(220, 50, 220, 90), (220, 170, 220, 210)]
    ar = [((80, 50), "right", "i1"), ((360, 50), "right", "i2")] + ([((220, 72), "down", "i3")] if r3 else [])
    return D(470, 250, sy, w, labels=labels or [("N", (226, 36)), ("G", (226, 230))],
             dots=[(220, 50), (220, 210)] if r3 else [], arrows=ar if arrows else ())


def d_pot_lamp(E, P, L, AM=None, V=None):
    """Figures 2.2 et 3.6 : Uin, rhéostat 55 Ω en série, (ampèremètre), ampoule (et voltmètre en parallèle)."""
    sy = [S(E, (60, 100), (60, 160)), S(P, (100, 50), (190, 50), (145, 20)), S(L, (370, 90), (370, 170))]
    if AM: sy.append(S(AM, (240, 50), (320, 50)))
    if V: sy.append(S(V, (450, 90), (450, 170)))
    w = [(60, 100, 60, 50, 100, 50), (145, 20, 240, 20, 240, 50) if AM else (145, 20, 240, 20, 240, 50, 370, 50, 370, 90)]
    if AM: w.append((320, 50, 370, 50, 370, 90))
    w.append((370, 170, 370, 210, 60, 210, 60, 160))
    dots = []
    if V:
        w += [(370, 50, 450, 50, 450, 90), (450, 170, 450, 210, 370, 210)]
        dots = [(370, 50), (370, 210)]
    return D(510 if V else 430, 250, sy, w, dots=dots, grounds=[(200, 210)], arrows=[((345, 50), "right", "I")])

def d_thev(e1=True, e2=True, r3=True, arrows=True):
    """Figure 10.2 : trois branches verticales entre A (en haut) et B (en bas)."""
    sy = [S("R1", (80, 55), (80, 125)), S("R2", (360, 55), (360, 125))]
    w = [(80, 55, 80, 30, 360, 30, 360, 55), (80, 240, 360, 240)]
    for on, ref, x in ((e1, "E1", 80), (e2, "E2", 360)):
        if on:
            sy.append(S(ref, (x, 160), (x, 215)))
            w += [(x, 125, x, 160), (x, 215, x, 240)]
        else:
            w.append((x, 125, x, 240))
    if r3:
        sy.append(S("R3", (220, 95), (220, 175)))
        w += [(220, 30, 220, 95), (220, 175, 220, 240)]
    ar = [((80, 145), "up", "i1"), ((360, 145), "up", "i3")] + ([((220, 210), "down", "i2")] if r3 else [])
    return D(440, 270, sy, w, labels=[("A", (232, 20)), ("B", (232, 254))], dots=[(220, 30), (220, 240)],
             grounds=[(150, 240)], arrows=ar if arrows else ())

def d_thev_eq(load_pot=False):
    """Générateur de Thévenin : ETH, RTH (potentiomètre en rhéostat), charge entre A et B."""
    load = S("X", (340, 100), (340, 180), (370, 140)) if load_pot else S("R3", (340, 100), (340, 180))
    return D(420, 250, [S("E", (60, 110), (60, 170)), S("P", (120, 60), (240, 60), (180, 25)), load],
             [(60, 110, 60, 60, 120, 60), (180, 25, 340, 25, 340, 100), (340, 180, 340, 215, 60, 215, 60, 170)],
             labels=[("A", (352, 20)), ("B", (352, 228))], grounds=[(200, 215)])

def d_pile(two=False):
    """Figure 8.3 : pile (E, r), interrupteur K, ampèremètre, rhéostat X ; voltmètre aux bornes de la pile."""
    if two:
        piles = [S("P2", (60, 70), (60, 120)), S("P1", (60, 140), (60, 190))]
        w = [(60, 70, 60, 50, 100, 50), (60, 120, 60, 140), (60, 190, 60, 210)]
    else:
        piles = [S("P", (60, 100), (60, 160))]
        w = [(60, 100, 60, 50, 100, 50), (60, 160, 60, 210)]
    sy = piles + [S("K", (100, 50), (160, 50)), S("A1", (200, 50), (280, 50)), S("X", (380, 90), (380, 170), (410, 130)),
                  S("V1", (140, 110), (140, 170))]
    w += [(160, 50, 200, 50), (280, 50, 380, 50, 380, 90), (410, 130, 430, 130, 430, 210, 60, 210),
          (60, 60 if two else 75, 140, 60 if two else 75, 140, 110), (140, 170, 140, 210)]
    return D(480, 250, sy, w, dots=[(60, 60 if two else 75), (140, 210)], grounds=[(260, 210)], arrows=[((320, 50), "right", "I")])

def d_amont_aval(amont):
    """Figure 7.2 : montage amont (a) ou aval (b)."""
    if amont:
        return d_amont("E", "A1", "R", "V1")
    return D(460, 250, [S("E", (60, 100), (60, 160)), S("A1", (130, 50), (230, 50)), S("R", (330, 90), (330, 170)), S("V1", (420, 90), (420, 170))],
             [(60, 100, 60, 50, 130, 50), (230, 50, 420, 50, 420, 90), (330, 50, 330, 90), (330, 170, 330, 210, 60, 210, 60, 160),
              (420, 170, 420, 210, 330, 210)], dots=[(330, 50), (330, 210)], arrows=[((280, 50), "right", "I")])

def d_fig12(E, P, L):
    """Figure 1.2 : Uin, potentiomètre en rhéostat en haut (curseur vers le haut), ampoule à droite, masse."""
    return D(400, 250, [S(E, (60, 110), (60, 170)), S(P, (120, 60), (240, 60), (180, 25)), S(L, (340, 100), (340, 180))],
             [(60, 110, 60, 60, 120, 60), (180, 25, 340, 25, 340, 100), (340, 180, 340, 215, 60, 215, 60, 170)],
             grounds=[(110, 215)])

def d_fig12_swap(E, L, P):
    """Expérience 1.2 d) : lampe et potentiomètre permutés."""
    return D(420, 250, [S(E, (60, 110), (60, 170)), S(L, (140, 60), (260, 60)), S(P, (340, 100), (340, 180), (380, 140))],
             [(60, 110, 60, 60, 140, 60), (260, 60, 340, 60, 340, 100), (380, 140, 400, 140, 400, 215, 60, 215, 60, 170)],
             grounds=[(110, 215)])

def d_fig13a(E, P, L1, L2):
    """Figure 1.3a : Uin, potentiomètre, deux ampoules en série (à droite et en bas)."""
    return D(400, 260, [S(E, (60, 110), (60, 170)), S(P, (120, 60), (240, 60), (180, 25)), S(L1, (340, 100), (340, 180)),
                        S(L2, (260, 220), (160, 220))],
             [(60, 110, 60, 60, 120, 60), (180, 25, 340, 25, 340, 100), (340, 180, 340, 220, 260, 220), (160, 220, 60, 220, 60, 170)],
             grounds=[(100, 220)])

def d_fig13b(E, P, L1, L2):
    """Figure 1.3b : Uin, potentiomètre, deux ampoules en parallèle."""
    return D(430, 250, [S(E, (60, 110), (60, 170)), S(P, (120, 60), (240, 60), (180, 25)), S(L1, (300, 100), (300, 180)),
                        S(L2, (390, 100), (390, 180))],
             [(60, 110, 60, 60, 120, 60), (180, 25, 390, 25, 390, 100), (300, 25, 300, 100), (300, 180, 300, 215),
              (390, 180, 390, 215, 60, 215, 60, 170)],
             dots=[(300, 25), (300, 215)], grounds=[(160, 215)])

def d_fig43(E, R1, R2):
    """Figure 4.3 : diviseur de tension, courant I à la source, masse."""
    return D(400, 270, [S(E, (60, 110), (60, 170)), S(R1, (300, 45), (300, 115)), S(R2, (300, 150), (300, 220))],
             [(60, 110, 60, 20, 300, 20, 300, 45), (300, 115, 300, 150), (300, 220, 300, 250, 60, 250, 60, 170)],
             grounds=[(110, 250)], arrows=[((60, 70), "up", "I")])

def d_fig45(E, R1, R2):
    """Figure 4.5 : diviseur de courant, I à la source, i1 et i2 vers le bas, masse."""
    return D(400, 250, [S(E, (60, 100), (60, 160)), S(R1, (200, 80), (200, 160)), S(R2, (340, 80), (340, 160))],
             [(60, 100, 60, 40, 340, 40, 340, 80), (200, 40, 200, 80), (340, 160, 340, 215, 60, 215, 60, 160), (200, 160, 200, 215)],
             dots=[(200, 40), (200, 215)], grounds=[(110, 215)],
             arrows=[((60, 70), "up", "I"), ((200, 190), "down", "i1"), ((340, 190), "down", "i2")])

def d_fig46(E, RS, R1, R2):
    """Figure 4.6 : résistance série en haut (courant I), puis R1 et R2 en parallèle (i1, i2 vers le bas)."""
    return D(440, 250, [S(E, (60, 100), (60, 160)), S(RS, (110, 40), (210, 40)), S(R1, (290, 80), (290, 160)), S(R2, (390, 80), (390, 160))],
             [(60, 100, 60, 40, 110, 40), (210, 40, 390, 40, 390, 80), (290, 40, 290, 80), (390, 160, 390, 215, 60, 215, 60, 160),
              (290, 160, 290, 215)],
             dots=[(290, 40), (290, 215)],
             arrows=[((250, 40), "right", "I"), ((290, 190), "down", "i1"), ((390, 190), "down", "i2")])

def d_fig51(e1=True, e2=True):
    """Figure 5.1 : trois branches verticales ; 10 V et 100 Ω, 5 V et 20 Ω, 10 Ω ; i1 et i2 vers le haut, i3 vers le bas."""
    sy = [S("R1", (80, 55), (80, 125)), S("R2", (220, 55), (220, 125)), S("R3", (360, 95), (360, 175))]
    w = [(80, 55, 80, 30, 360, 30, 360, 95), (220, 55, 220, 30), (360, 175, 360, 240, 80, 240)]
    for on, ref, x in ((e1, "E1", 80), (e2, "E2", 220)):
        if on:
            sy.append(S(ref, (x, 160), (x, 215)))
            w += [(x, 125, x, 160), (x, 215, x, 240)]
        else:
            w.append((x, 125, x, 240))
    return D(430, 270, sy, w, dots=[(220, 30), (220, 240)], grounds=[(290, 240)],
             arrows=[((80, 142), "up", "i1"), ((220, 142), "up", "i2"), ((360, 205), "down", "i3")])

# ================================================================ LABO 1
L1 = lab(1, "Premier circuit", "playable",
  "Allumer une ampoule, régler sa luminosité, comparer séries et parallèles.",
  ["Câbler un circuit simple à partir d'un schéma normalisé.",
   "Utiliser un potentiomètre en rhéostat pour régler un courant.",
   "Observer la différence entre un montage série et un montage parallèle.",
   "Reconnaître les symboles normalisés."],
  ["topward", "pot55", "bulb", "bornier"],
  [
    manip("1a", "Allumer une ampoule",
      ["Prends l'alimentation Topward, le potentiomètre 55 Ω et une ampoule dans l'armoire.",
       "Câble le circuit de la figure 1.2. Le potentiomètre est utilisé en rhéostat : une extrémité (a ou b) et le curseur c.",
       "Fais vérifier le montage, puis allume la sortie et monte la tension d'entrée Uin jusqu'à 6 V (jamais plus : c'est la tension max de l'ampoule).",
       "Déplace le curseur du potentiomètre et observe l'ampoule."],
      [C("E", "dc-source", ["A", "G"], 6, "Uin"), C("P", "potentiometer", ["A", "B", None], 55, "55 Ω"), C("L", "bulb", ["B", "G"], label="L")],
      d_fig12("E", "P", "L"),
      [qcm("obs1", "Que se passe-t-il quand tu déplaces le curseur du potentiomètre ?",
           ["La luminosité de l'ampoule varie", "Rien ne change", "L'ampoule grille immédiatement", "La tension de la source change"],
           "Le rhéostat modifie la résistance totale du circuit, donc le courant, donc la luminosité."),
       qcm("obs2", "Pour quelle position du curseur l'ampoule brille-t-elle le plus ?",
           ["Quand la résistance entre l'extrémité utilisée et le curseur est minimale", "Quand cette résistance est maximale", "La position n'a aucune influence"],
           "Moins de résistance en série → plus de courant → filament plus chaud → plus de lumière.")]),
    manip("1b", "Inverser lampe et potentiomètre",
      ["Permute l'ampoule et le potentiomètre : l'ampoule est maintenant directement reliée au + de la source.",
       "Fais vérifier le montage puis rallume la source (Uin = 6 V).",
       "Compare la luminosité avec le montage précédent pour un même réglage du curseur."],
      [C("E", "dc-source", ["A", "G"], 6, "Uin"), C("L", "bulb", ["A", "B"], label="L"), C("P", "potentiometer", ["B", "G", None], 55, "55 Ω")],
      d_fig12_swap("E", "L", "P"),
      [qcm("perm", "En permutant la lampe et le potentiomètre (même réglage), la luminosité…",
           ["est identique", "augmente", "diminue"],
           "Dans un circuit série, le même courant traverse tous les dipôles : leur ordre n'a pas d'importance.")]),
    manip("1c", "Deux ampoules en série",
      ["Garde Uin = 6 V et le même réglage du potentiomètre. Ajoute une ampoule en série avec la première (figure 1.3a).",
       "Fais vérifier, puis allume la source.",
       "Compare la luminosité à celle de l'ampoule seule de la manipulation 1a, puis dévisse une ampoule."],
      [C("E", "dc-source", ["A", "G"], 6, "Uin"), C("P", "potentiometer", ["A", "B", None], 55, "55 Ω"),
       C("L1", "bulb", ["B", "C"], label="L1"), C("L2", "bulb", ["C", "G"], label="L2")],
      d_fig13a("E", "P", "L1", "L2"),
      [qcm("lum", "Par rapport à l'ampoule seule de la manipulation 1a, chaque ampoule brille…",
           ["moins fort", "autant", "plus fort"],
           "Uin se partage entre le potentiomètre et deux ampoules : le courant est plus faible, chaque filament est moins chaud."),
       qcm("devis", "Si tu dévisses L1, que devient L2 ?",
           ["Elle s'éteint aussi", "Elle brille plus fort", "Elle ne change pas"],
           "Dévisser L1 ouvre le circuit série : plus aucun courant ne circule.")]),
    manip("1d", "Deux ampoules en parallèle",
      ["Éteins le circuit. Branche maintenant les deux ampoules en parallèle, toujours en série avec le potentiomètre (figure 1.3b).",
       "Utilise un bornier pour faire les nœuds si tu veux. Fais vérifier, puis rallume avec la même tension Uin = 6 V.",
       "Compare la luminosité, puis dévisse une des ampoules."],
      [C("E", "dc-source", ["A", "G"], 6, "Uin"), C("P", "potentiometer", ["A", "B", None], 55, "55 Ω"),
       C("L1", "bulb", ["B", "G"], label="L1"), C("L2", "bulb", ["B", "G"], label="L2")],
      d_fig13b("E", "P", "L1", "L2"),
      [qcm("lum", "Par rapport à l'ampoule seule de la manipulation 1a, chaque ampoule brille…", ["un peu moins fort", "beaucoup plus fort", "pas du tout"],
           "Les deux ampoules ont la même tension. Mais la source débite plus de courant, donc le potentiomètre en prend une plus grande part : il reste un peu moins de tension pour les ampoules."),
       qcm("devis", "Si tu dévisses L1, L2…", ["reste allumée et brille un peu plus fort", "s'éteint", "brille exactement de la même façon"],
           "Les branches parallèles sont indépendantes : L2 reste alimentée. Le courant total diminue, la chute de tension dans le potentiomètre aussi : L2 reçoit un peu plus de tension."),
       qcm("courant", "Avec deux ampoules en parallèle, le courant débité par la source est, par rapport à une seule ampoule…",
           ["plus grand (presque le double)", "le même", "deux fois plus petit"],
           "Loi des nœuds : le courant de la source est la somme des courants des branches.")]),
    manip("1e", "Quiz : symboles normalisés",
      ["Observe les symboles numérotés du schéma et identifie-les."],
      [C("S1", "ammeter", ["n1", "n2"], label="1"), C("S2", "voltmeter", ["n3", "n4"], label="2"), C("S3", "resistor", ["n5", "n6"], label="3"),
       C("S4", "battery", ["n7", "n8"], label="4"), C("S5", "bulb", ["n9", "n10"], label="5"), C("S6", "switch", ["n11", "n12"], label="6"),
       C("S7", "potentiometer", ["n13", "n14", "n15"], label="7"), C("S8", "dc-source", ["n16", "n17"], label="8")],
      D(420, 230, [S("S1", (35, 70), (105, 70)), S("S2", (135, 70), (205, 70)), S("S3", (235, 70), (305, 70)), S("S4", (335, 70), (405, 70)),
                   S("S5", (35, 170), (105, 170)), S("S6", (135, 170), (205, 170)), S("S7", (235, 170), (305, 170), (270, 135)), S("S8", (335, 170), (405, 170))],
        []),
      [qcm("s1", "Que représente le symbole 1 ?", ["Un ampèremètre", "Un voltmètre", "Une ampoule", "Une source"], "Un cercle contenant la lettre A : l'ampèremètre, toujours en série."),
       qcm("s2", "Que représente le symbole 2 ?", ["Un voltmètre", "Un ampèremètre", "Une résistance", "Un interrupteur"], "Un cercle contenant la lettre V : le voltmètre, toujours en parallèle."),
       qcm("s4", "Que représente le symbole 4 ?", ["Une pile", "Un condensateur", "Une résistance", "Une ampoule"], "Le grand trait est la borne +, le petit trait épais la borne −."),
       qcm("s5", "Que représente le symbole 5 ?", ["Une lampe (ampoule)", "Un ampèremètre", "Un moteur", "Un voltmètre"], "Un cercle barré d'une croix : la lampe."),
       qcm("s7", "Que représente le symbole 7 ?", ["Un potentiomètre", "Une résistance simple", "Un interrupteur", "Un rhéostat de puissance ouvert"], "Une résistance avec une flèche (le curseur) : le potentiomètre.")],
      verify=False),
  ])

# ================================================================ LABO 2
L2 = lab(2, "Prise de mesures", "playable",
  "Connaître ses appareils, lire un code couleur, mesurer U, I et R et estimer la précision.",
  ["Consulter la carte d'identité des appareils.", "Lire le code couleur d'une résistance et la mesurer à l'ohmmètre.",
   "Comparer une lecture analogique et une lecture digitale.", "Écrire un résultat sous la forme X = (X̄ ± ΔX) unité et calculer ΔX/X̄."],
  ["fluke", "wavetek", "avometer", "analog-voltmeter", "resistor", "battery", "pot55", "topward", "bulb"],
  [
    manip("2a", "Cartes d'identité des appareils",
      ["Ouvre la carte d'identité de chaque appareil de mesure (bouton ⓘ dans l'armoire).",
       "Réponds aux questions à partir de ces cartes."],
      [], None,
      [qcm("fluke_rv", "Quelle est la résistance interne du Fluke utilisé en voltmètre ?", ["10 MΩ", "0,01 Ω", "20 kΩ/V", "1 kΩ/V"],
           "Un bon voltmètre a une très grande résistance interne : il ne dévie presque pas de courant."),
       qcm("cutout", "Quel appareil possède un disjoncteur (cut-out) qu'il faut réarmer ?", ["L'Avometer", "Le Fluke", "Le Wavetek", "Le voltmètre analogique"],
           "Les multimètres digitaux sont protégés par un fusible, l'Avometer par un disjoncteur."),
       qcm("wavetek", "Sur le Wavetek, le calibre est…", ["à choisir manuellement", "automatique", "fixe"],
           "Le Fluke choisit son calibre tout seul ; avec le Wavetek, c'est toi qui le choisis."),
       qcm("digit", "Le Fluke affiche « 14.420 » en mA. Que vaut ΔX ?", ["0,001 mA", "0,01 mA", "0,005 mA", "1 % de la mesure"],
           "Pour un appareil digital, ΔX vaut 1 unité du dernier digit affiché."),
       qcm("aiguille", "L'aiguille d'un voltmètre est entre les graduations 7,2 V et 7,4 V. On écrit :",
           ["U = (7,3 ± 0,1) V", "U = (7,2 ± 0,2) V", "U = (7,3 ± 0,2) V", "U = (7,4 ± 0,1) V"],
           "X̄ = (Xmax + Xmin)/2 = 7,3 V et ΔX = (Xmax − Xmin)/2 = 0,1 V."),
       qcm("vm_calibre", "Comment choisit-on le calibre du voltmètre analogique ?",
           ["En branchant le câble rouge sur la borne du calibre voulu (3, 15 ou 30 V)", "Avec un bouton rotatif", "Il est automatique"],
           "Chaque borne rouge correspond à un calibre ; la borne − (COM) est commune.")],
      verify=False),
    manip("2b", "Code couleur et ohmmètre",
      ["Prends trois résistances : 100 Ω, 1 kΩ et 1 MΩ (repère-les à leur code couleur !).",
       "Mesure chacune à l'ohmmètre (bornes VΩ et COM d'un multimètre digital en mode Ω). Aucune source ne doit être branchée.",
       "Note chaque mesure avec son incertitude."],
      [C("R1", "resistor", ["A", "B"], 100, "R1 = 100 Ω"), C("R2", "resistor", ["C", "D"], 1000, "R2 = 1 kΩ"), C("R3", "resistor", ["E", "F"], 1000000, "R3 = 1 MΩ")],
      D(360, 220, [S("R1", (100, 45), (260, 45)), S("R2", (100, 115), (260, 115)), S("R3", (100, 185), (260, 185))], []),
      [qcm("couleurs1k", "Quelles sont les couleurs d'une résistance de 1 kΩ ?",
           ["marron – noir – rouge – or", "marron – noir – marron – or", "rouge – rouge – marron – or", "marron – noir – orange – or"],
           "1 (marron), 0 (noir), ×100 (rouge) = 1000 Ω ; or = ±5 %."),
       qcm("couleurs1M", "Et celles d'une résistance de 1 MΩ ?",
           ["marron – noir – vert – or", "marron – noir – jaune – or", "marron – noir – bleu – or", "vert – noir – marron – or"],
           "1 (marron), 0 (noir), ×100 000 (vert) = 1 000 000 Ω."),
       meas("r100", "Mesure R1 (100 Ω)", res_of("R1"), "Ω"),
       meas("r1k", "Mesure R2 (1 kΩ)", res_of("R2"), "Ω"),
       meas("r1M", "Mesure R3 (1 MΩ)", res_of("R3"), "Ω"),
       qcm("tol", "Pourquoi la valeur mesurée diffère-t-elle un peu de la valeur nominale ?",
           ["À cause de la tolérance de fabrication (anneau or : ±5 %)", "Parce que l'ohmmètre est défectueux", "Parce que la résistance chauffe"],
           "Une résistance « 1 kΩ ±5 % » peut valoir entre 950 et 1050 Ω.")],
      verify=False),
    manip("2c", "Tension d'une pile : analogique vs digital",
      ["Prends un bornier à pile LR20.",
       "Mesure sa tension avec un appareil analogique (Avometer ou voltmètre analogique), puis avec un multimètre digital.",
       "Choisis le calibre le plus adapté à chaque fois. Utilise le zoom du cadran pour lire l'aiguille."],
      [C("P", "battery", ["A", "B"], 1.5, "pile 1,5 V"), C("V", "voltmeter", ["A", "B"], label="V")],
      D(300, 240, [S("P", (60, 80), (60, 160)), S("V", (220, 80), (220, 160))],
        [(60, 80, 60, 40, 220, 40, 220, 80), (60, 160, 60, 200, 220, 200, 220, 160)], labels=[("A", (44, 36)), ("B", (44, 214))]),
      [meas("u_ana", "Tension de la pile, appareil analogique", across("P"), "V", genre="analog",
            hint="Repère les deux graduations qui encadrent l'aiguille : X̄ = (Xmax + Xmin)/2, ΔX = (Xmax − Xmin)/2."),
       meas("u_dig", "Tension de la pile, appareil digital", across("P"), "V", genre="digital"),
       num("prec_ana", "Précision relative de la mesure analogique ΔX/X̄", "%", precision("u_ana"), 0.05,
           hint="ΔX/X̄ × 100, avec tes valeurs."),
       num("prec_dig", "Précision relative de la mesure digitale ΔX/X̄", "%", precision("u_dig"), 0.05),
       qcm("best", "Quel appareil donne ici la mesure la plus précise ?", ["Le multimètre digital", "L'appareil analogique", "Ils sont équivalents"],
           "La précision relative ΔX/X̄ est bien plus petite avec le digital.")],
      verify=False),
    manip("2d", "Régler le potentiomètre à 30 Ω",
      ["Prends le potentiomètre 55 Ω, sans aucune source.",
       "Branche un ohmmètre entre une extrémité et le curseur.",
       "Règle le curseur pour lire 30 Ω (à ±1 Ω près) et note la mesure."],
      [C("P", "potentiometer", ["A", "B", None], 55, "P 55 Ω")],
      D(320, 200, [S("P", (80, 120), (240, 120), (160, 70))], [(160, 70, 160, 40)], labels=[("a", (66, 112)), ("c", (168, 40)), ("b", (246, 112))]),
      [meas("r30", "Résistance entre l'extrémité et le curseur, réglée à 30 Ω", res_of("P"), "Ω", target={"value": 30, "tolerance": 1}),
       qcm("ab", "Que vaut la résistance entre les deux extrémités a et b ?", ["55 Ω, quelle que soit la position du curseur", "30 Ω", "0 Ω", "25 Ω"],
           "Le curseur glisse sur la piste ; entre les extrémités on mesure toujours la piste entière.")],
      verify=False),
    manip("2e", "Courant et tension de l'ampoule",
      ["Monte le circuit de la figure 2.2 : la source Uin, le potentiomètre de 55 Ω (en rhéostat) en série avec l'ampoule, un ampèremètre en série et un voltmètre en parallèle sur l'ampoule.",
       "Fais vérifier le montage, allume et augmente Uin jusqu'à ce que l'ampoule s'allume (par exemple 6 V).",
       "Mesure I et U, puis calcule la précision de chaque mesure et la résistance de l'ampoule allumée."],
      [C("E", "dc-source", ["A", "G"], 6, "Uin"), C("P", "potentiometer", ["A", "B", None], 55, "55 Ω"), C("A1", "ammeter", ["B", "C"], label="A"),
       C("L", "bulb", ["C", "G"], label="L"), C("V1", "voltmeter", ["C", "G"], label="U")],
      d_pot_lamp("E", "P", "L", "A1", "V1"),
      [meas("i", "Courant I dans l'ampoule", through("L"), "A"),
       meas("u", "Tension U aux bornes de l'ampoule", across("L"), "V"),
       num("prec_i", "Précision relative ΔI/I", "%", precision("i"), 0.05),
       num("prec_u", "Précision relative ΔU/U", "%", precision("u"), 0.05),
       num("r", "Résistance de l'ampoule allumée R = U/I", "Ω", quotient("u", "i"), 0.03)]),
  ])

# ================================================================ LABO 3
L3 = lab(3, "Loi d'Ohm", "playable",
  "Tensions dans un circuit simple, interrupteur, caractéristiques U(I) d'une résistance et d'une ampoule.",
  ["Mesurer les tensions entre différents points d'un circuit.", "Comprendre le rôle d'un interrupteur ouvert ou fermé.",
   "Tracer la caractéristique U(I) d'une résistance et en déduire R.", "Montrer que l'ampoule n'est pas un dipôle linéaire."],
  ["topward", "resistor", "switch", "pot2k2", "pot55", "bulb", "fluke", "wavetek"],
  [
    manip("3a", "Circuit mono-résistif",
      ["Monte la résistance de 1 kΩ sur la source réglée à 10 V.",
       "Mesure les tensions UAB, UBC, UCD, UDA (borne + du voltmètre sur la première lettre, COM sur la seconde) et le courant I.",
       "A et B sont reliés par un simple câble, de même que C et D."],
      [C("E", "dc-source", ["A", "D"], 10, "Uin = 10 V"), C("R", "resistor", ["B", "C"], 1000, "R = 1 kΩ")],
      D(400, 250, [S("E", (60, 100), (60, 160)), S("R", (340, 90), (340, 170))],
        [(60, 100, 60, 50, 340, 50, 340, 90), (340, 170, 340, 210, 60, 210, 60, 160)],
        labels=[("A", (44, 44)), ("B", (352, 44)), ("C", (352, 226)), ("D", (44, 226))]),
      [meas("uab", "UAB", between("A", "B"), "V"), meas("ubc", "UBC", between("B", "C"), "V"),
       meas("ucd", "UCD", between("C", "D"), "V"), meas("uda", "UDA", between("D", "A"), "V"),
       meas("i", "Courant I", through("R"), "A"),
       qcm("nulles", "Pourquoi UAB et UCD sont-elles (quasi) nulles ?",
           ["Entre A et B il n'y a qu'un câble de résistance quasi nulle : U = R·I ≈ 0", "Parce qu'aucun courant ne circule dans le câble", "Parce que le voltmètre est mal branché"],
           "Le courant circule bien dans le câble, mais sa résistance est quasi nulle."),
       qcm("maille", "Que vaut UAB + UBC + UCD + UDA ?", ["0 V (loi des mailles)", "10 V", "20 V"],
           "En parcourant une maille, la somme algébrique des tensions est nulle."),
       num("r", "Calcule R = UBC / I", "Ω", quotient("ubc", "i"), 0.03),
       qcm("topward", "L'afficheur de courant de la Topward indique 0.01 A alors que I vaut environ 10 mA. Pourquoi mesurer I avec un multimètre ?",
           ["L'afficheur n'a que 2 décimales en ampères : sa résolution (10 mA) est bien trop grossière pour quelques mA",
            "L'afficheur de la Topward est en panne", "La Topward ne mesure que la tension"],
           "Pour un circuit de quelques mA, l'afficheur indique 0.00 ou 0.01 A : seul un vrai ampèremètre donne une mesure précise.")],
      aliases={"B": "A", "C": "D"}),
    manip("3b", "Circuit multi-résistif et interrupteur",
      ["Monte le circuit de la figure 3.3 avec Uin = 11 V, R1 = 1 kΩ et R2 = 100 Ω ; ferme l'interrupteur K (entre B2 et C1).",
       "K fermé : mesure les tensions UA1A2, UB1B2, UC1C2 et UC1B2 (VΩ sur le premier point, COM sur le second) et le courant I.",
       "Ouvre K et refais les mesures aux bornes de K et de R1."],
      [C("E", "dc-source", ["A2", "A1"], 11, "Uin = 11 V"), C("R1", "resistor", ["B1", "B2"], 1000, "R1 = 1 kΩ"), C("K", "switch", ["B2", "C1"], label="K"),
       C("R2", "resistor", ["C1", "C2"], 100, "R2 = 100 Ω")],
      D(440, 250, [S("E", (240, 50), (170, 50)), S("R1", (380, 210), (300, 210)), S("K", (260, 210), (200, 210)), S("R2", (160, 210), (80, 210))],
        [(60, 50, 170, 50), (240, 50, 380, 50, 380, 210), (300, 210, 260, 210), (200, 210, 160, 210), (80, 210, 60, 210, 60, 50)],
        labels=[("A1", (48, 38)), ("A2", (394, 38)), ("B1", (396, 224)), ("B2", (280, 226)), ("C1", (180, 226)), ("C2", (46, 224))],
        grounds=[(60, 130)], arrows=[((310, 50), "right", "I")]),
      [meas("ua", "K fermé : UA1A2 (tension de la source)", between("A1", "A2"), "V", signed=True, requires={"component": "K", "state": "closed"}),
       meas("u1_f", "K fermé : UB1B2", between("B1", "B2"), "V", signed=True, requires={"component": "K", "state": "closed"}),
       meas("u2_f", "K fermé : UC1C2", between("C1", "C2"), "V", signed=True, requires={"component": "K", "state": "closed"}),
       meas("uk_f", "K fermé : UC1B2 (aux bornes de l'interrupteur)", between("C1", "B2"), "V", signed=True, requires={"component": "K", "state": "closed"}),
       meas("i_f", "K fermé : courant I", through("R1"), "A", requires={"component": "K", "state": "closed"}),
       num("maille", "Bilan de la maille : UA1A2 + UB1B2 − UC1B2 + UC1C2", "V",
           ssum(("ua", 1), ("u1_f", 1), ("uk_f", -1), ("u2_f", 1), zero=True), 0.0,
           "En faisant le tour de la maille A1 → A2 = B1 → B2 → C1 → C2 = A1, la somme des tensions est nulle (UB2C1 = −UC1B2)."),
       num("r1", "Loi d'Ohm : R1 = UB1B2 / I", "Ω", quotient("u1_f", "i_f"), 0.03),
       meas("uk_o", "K ouvert : UC1B2 (aux bornes de K)", between("C1", "B2"), "V", signed=True, requires={"component": "K", "state": "open"}),
       meas("u1_o", "K ouvert : UB1B2 (aux bornes de R1)", between("B1", "B2"), "V", signed=True, requires={"component": "K", "state": "open"}),
       qcm("why", "Interrupteur ouvert, pourquoi toute la tension de la source se retrouve-t-elle aux bornes de K ?",
           ["Aucun courant ne circule : U = R·I = 0 dans les résistances, donc |UC1B2| = Uin (loi des mailles)", "Parce que K a une très petite résistance", "Parce que la source débite plus de courant"],
           "Circuit ouvert → I = 0 → pas de chute de tension dans R1 et R2.")],
      aliases={"B1": "A2", "C2": "A1"}),
    manip("3c", "Caractéristique U(I) d'une résistance de 1 kΩ",
      ["Monte la résistance de 1 kΩ en série avec le potentiomètre 2,2 kΩ (en rhéostat) et un ampèremètre, sous 10 V.",
       "Place un voltmètre aux bornes de la résistance.",
       "Pour au moins 5 positions du curseur, note I et U dans le tableau.",
       "Trace U(I) et donne la pente de la droite."],
      [C("E", "dc-source", ["A", "D"], 10, "Uin = 10 V"), C("P", "potentiometer", ["A", "B", None], 2200, "P 2,2 kΩ"), C("R", "resistor", ["B", "C"], 1000, "R = 1 kΩ"),
       C("A1", "ammeter", ["C", "D"], label="A"), C("V1", "voltmeter", ["B", "C"], label="V")],
      D(460, 250, [S("E", (60, 100), (60, 160)), S("P", (110, 50), (210, 50), (160, 20)), S("R", (340, 90), (340, 170)), S("V1", (420, 90), (420, 170)),
                   S("A1", (300, 210), (180, 210))],
        [(60, 100, 60, 50, 110, 50), (160, 20, 420, 20, 420, 90), (340, 20, 340, 90), (340, 170, 340, 210, 300, 210), (420, 170, 420, 210, 340, 210),
         (180, 210, 60, 210, 60, 160)],
        labels=[("A", (44, 44)), ("B", (346, 14)), ("C", (352, 226)), ("D", (44, 226))], dots=[(340, 20), (340, 210)]),
      [series("ui", "Caractéristique U(I) de la résistance", axis("Courant", "I", through("R"), "A"), axis("Tension", "U", across("R"), "V"), 5, "slope", "Ω",
              "Pente de la droite U(I) (avec son unité)"),
       qcm("pente", "Que représente la pente de la droite U(I) ?", ["La résistance R", "La puissance dissipée", "La tension de la source"],
           "U = R·I : la caractéristique est une droite passant par l'origine, de pente R.")]),
    manip("3d", "Caractéristique de l'ampoule",
      ["Monte le circuit de la figure 3.6 : Uin, le potentiomètre 0–55 Ω en rhéostat, un ampèremètre et l'ampoule avec un voltmètre en parallèle.",
       "Règle Uin = 6 V et fais varier le rhéostat pour relever au moins 6 points (I ; U). Ne dépasse pas le courant maximal de l'ampèremètre et du potentiomètre.",
       "Rhéostat au minimum : mesure U et I, puis la résistance à froid R0 de l'ampoule (source éteinte !).",
       "Déduis-en la température du filament : T = T0 + (R/R0 − 1)/α, avec α = 0,0047 /°C et T0 = 20 °C."],
      [C("E", "dc-source", ["A", "G"], 6, "Uin"), C("P", "potentiometer", ["A", "B", None], 55, "55 Ω"), C("A1", "ammeter", ["B", "C"], label="A"),
       C("L", "bulb", ["C", "G"], label="L"), C("V1", "voltmeter", ["C", "G"], label="U")],
      d_pot_lamp("E", "P", "L", "A1", "V1"),
      [series("uil", "Caractéristique U(I) de l'ampoule", axis("Courant", "I", through("L"), "A"), axis("Tension", "U", across("L"), "V"), 6, "none"),
       qcm("droite", "La caractéristique U(I) de l'ampoule est-elle une droite ?",
           ["Non : sa pente (la résistance) augmente avec le courant", "Oui, comme pour une résistance", "Non : la pente diminue avec le courant"],
           "Le filament chauffe, et la résistance du tungstène augmente avec la température."),
       meas("u6", "Rhéostat au minimum : tension U aux bornes de l'ampoule", across("L"), "V"),
       meas("i6", "Rhéostat au minimum : courant I dans l'ampoule", through("L"), "A"),
       meas("r0", "Source éteinte : résistance à froid R0 de l'ampoule", res_of("L"), "Ω"),
       num("t", "Température du filament", "°C",
           {"kind": "filament-temperature", "voltage": "u6", "current": "i6", "coldResistance": "r0"}, 0.05,
           "T = T0 + (R/R0 − 1)/α : le filament dépasse les 2000 °C !")]),
  ])

# ================================================================ LABO 4
L4 = lab(4, "Circuits de base", "playable",
  "Associations série et parallèle, diviseurs de tension et de courant, circuit mixte.",
  ["Mesurer et calculer une résistance équivalente.", "Vérifier les formules des diviseurs de tension et de courant.",
   "Analyser un circuit mixte.", "Observer des ampoules en parallèle."],
  ["topward", "resistor", "bornier", "bulb", "pot55", "fluke", "wavetek"],
  [
    manip("4a", "Résistances en série",
      ["Monte en série R1 = 100 Ω, R2 = 220 Ω et R3 = 470 Ω, sans source.",
       "Mesure à l'ohmmètre la résistance équivalente entre A et D."],
      [C("R1", "resistor", ["A", "B"], 100, "R1 = 100 Ω"), C("R2", "resistor", ["B", "C"], 220, "R2 = 220 Ω"), C("R3", "resistor", ["C", "D"], 470, "R3 = 470 Ω")],
      D(420, 160, [S("R1", (30, 80), (130, 80)), S("R2", (160, 80), (260, 80)), S("R3", (290, 80), (390, 80))],
        [(130, 80, 160, 80), (260, 80, 290, 80)], labels=[("A", (24, 64)), ("B", (140, 64)), ("C", (270, 64)), ("D", (384, 64))]),
      [num("req_th", "Résistance équivalente théorique", "Ω", const(790), 0.01),
       meas("req", "Résistance équivalente mesurée entre A et D", res_between("A", "D"), "Ω"),
       qcm("regle", "En série, la résistance équivalente…", ["est la somme des résistances", "est plus petite que la plus petite résistance", "est le produit des résistances"],
           "Req = R1 + R2 + R3.")],
      verify=False),
    manip("4b", "Résistances en parallèle",
      ["Monte R1 = 1 kΩ et R2 = 2,2 kΩ en parallèle, sans source.", "Mesure la résistance équivalente entre A et B."],
      [C("R1", "resistor", ["A", "B"], 1000, "R1 = 1 kΩ"), C("R2", "resistor", ["A", "B"], 2200, "R2 = 2,2 kΩ")],
      D(380, 200, [S("R1", (120, 60), (260, 60)), S("R2", (120, 150), (260, 150))],
        [(50, 105, 90, 105, 90, 60, 120, 60), (90, 105, 90, 150, 120, 150), (260, 60, 290, 60, 290, 105, 330, 105), (290, 105, 290, 150, 260, 150)],
        labels=[("A", (40, 96)), ("B", (334, 96))], dots=[(90, 105), (290, 105)]),
      [num("req_th", "Résistance équivalente théorique R1·R2/(R1 + R2)", "Ω", const(687.5), 0.01),
       meas("req", "Résistance équivalente mesurée", res_between("A", "B"), "Ω"),
       qcm("regle", "En parallèle, la résistance équivalente…", ["est plus petite que la plus petite des résistances", "est la somme des résistances", "est la moyenne des résistances"],
           "1/Req = 1/R1 + 1/R2.")],
      verify=False),
    manip("4c", "Diviseur de tension",
      ["Câble le circuit de la figure 4.3 : 10 V, R1 = 1 kΩ et R2 = 100 Ω en série.",
       "Calcule U2 théorique, puis mesure U1 et U2."],
      [C("E", "dc-source", ["A", "G"], 10, "10 V"), C("R1", "resistor", ["A", "B"], 1000, "R1 = 1 kΩ"), C("R2", "resistor", ["B", "G"], 100, "R2 = 100 Ω")],
      d_fig43("E", "R1", "R2"),
      [num("u2_th", "U2 théorique = E·R2/(R1 + R2)", "V", const(10 * 100 / 1100), 0.01),
       meas("u2", "U2 mesurée", across("R2"), "V"), meas("u1", "U1 mesurée", across("R1"), "V"),
       qcm("somme", "Que vaut U1 + U2 ?", ["E, la tension de la source", "0 V", "U2 × 2"], "Loi des mailles : les tensions se partagent la tension de la source.")]),
    manip("4d", "Diviseur de courant",
      ["Câble le circuit de la figure 4.5 : R1 = 1 kΩ et R2 = 2,2 kΩ en parallèle sur la source (10 V).",
       "Insère successivement l'ampèremètre en série dans la branche de la source (I), de R1 (i1), puis de R2 (i2)."],
      [C("E", "dc-source", ["A", "G"], 10, "10 V"), C("R1", "resistor", ["A", "G"], 1000, "R1 = 1 kΩ"), C("R2", "resistor", ["A", "G"], 2200, "R2 = 2,2 kΩ")],
      d_fig45("E", "R1", "R2"),
      [num("i1_th", "Courant théorique I1 dans R1", "A", const(0.01), 0.01, hint="Tu peux répondre en mA : « 10 mA »."),
       meas("it", "Courant total I débité par la source", through("E"), "A"),
       meas("i1", "Courant i1 dans R1", through("R1"), "A"), meas("i2", "Courant i2 dans R2", through("R2"), "A"),
       qcm("noeuds", "Que vaut i1 + i2 ?", ["I, le courant total (loi des nœuds)", "0", "I/2"], "Ce qui entre dans un nœud en ressort.")]),
    manip("4e", "Circuit mixte 12 V",
      ["Câble le circuit de la figure 4.6 : R3 = 100 Ω en série avec l'association parallèle R1 = 1 kΩ // R2 = 2,2 kΩ, sous 12 V.",
       "Mesure le courant total I et les tensions."],
      [C("E", "dc-source", ["A", "C"], 12, "12 V"), C("R3", "resistor", ["A", "B"], 100, "R3 = 100 Ω"), C("R1", "resistor", ["B", "C"], 1000, "R1 = 1 kΩ"),
       C("R2", "resistor", ["B", "C"], 2200, "R2 = 2,2 kΩ")],
      d_fig46("E", "R3", "R1", "R2"),
      [num("req_th", "Résistance équivalente théorique du circuit", "Ω", const(787.5), 0.01),
       meas("i", "Courant total I", through("R3"), "A"), meas("u3", "Tension aux bornes de R3", across("R3"), "V"),
       meas("u1", "Tension aux bornes de R1", across("R1"), "V"),
       qcm("par", "Les tensions aux bornes de R1 et de R2 sont…", ["égales (dipôles en parallèle)", "différentes", "nulles"],
           "Deux dipôles en parallèle ont la même tension à leurs bornes.")]),
    manip("4f", "Retour sur les ampoules : deux ampoules en parallèle",
      ["Monte le circuit de la figure 4.7 : Uin en série avec le potentiomètre 0–55 Ω, qui alimente deux ampoules en parallèle.",
       "Règle le potentiomètre sur environ 25 Ω (à l'ohmmètre, hors circuit) et la source sur 8 V.",
       "Mesure la tension aux bornes des ampoules et du potentiomètre, puis dévisse L2 et refais les mesures."],
      [C("E", "dc-source", ["A", "G"], 8, "Uin"), C("P", "potentiometer", ["A", "B", None], 55, "0–55 Ω"),
       C("L1", "bulb", ["B", "G"], label="L1"), C("L2", "bulb", ["B", "G"], label="L2")],
      D(440, 250, [S("E", (60, 100), (60, 160)), S("P", (110, 50), (200, 50), (155, 20)), S("L1", (300, 90), (300, 170)), S("L2", (390, 90), (390, 170))],
        [(60, 100, 60, 50, 110, 50), (155, 20, 250, 20, 250, 50, 390, 50, 390, 90), (300, 50, 300, 90), (300, 170, 300, 210),
         (390, 170, 390, 210, 60, 210, 60, 160)], dots=[(300, 50), (300, 210)], grounds=[(200, 210)]),
      [meas("rp", "Résistance du potentiomètre réglée sur ≈ 25 Ω", res_of("P"), "Ω", target={"value": 25, "tolerance": 3}),
       meas("ul2", "Deux ampoules vissées : tension aux bornes des ampoules", across("L1"), "V", requires={"component": "L2", "state": "screwed"}),
       meas("up2", "Deux ampoules vissées : tension aux bornes du potentiomètre", between("A", "B"), "V", requires={"component": "L2", "state": "screwed"}),
       meas("ul1", "L2 dévissée : tension aux bornes de L1", across("L1"), "V", requires={"component": "L2", "state": "unscrewed"}),
       meas("up1", "L2 dévissée : tension aux bornes du potentiomètre", between("A", "B"), "V", requires={"component": "L2", "state": "unscrewed"}),
       qcm("lum", "Quand on dévisse L2, L1…", ["brille plus fort", "s'éteint", "brille exactement de la même façon"],
           "Le courant total diminue, donc la chute de tension dans le potentiomètre aussi : L1 reçoit une plus grande partie de Uin.")]),
  ])

# ================================================================ LABOS 5 à 10 (à venir)
L5 = lab(5, "Théorème de superposition", "playable",
  "Circuit à deux sources : superposition, court-circuit d'une source, influence de l'ampèremètre.",
  ["Vérifier le théorème de superposition.", "Remplacer une source par un court-circuit (un fil).",
   "Additionner algébriquement des courants (le signe compte).",
   "Montrer que la résistance interne de l'ampèremètre fausse la mesure, puis mesurer indirectement le courant."],
  ["topward", "grey-supply", "resistor", "bornier", "fluke", "wavetek"],
  [
    manip("5a", "Les deux sources",
      ["Circuit de la figure 5.1 : E1 = 10 V (Topward) avec R1 = 100 Ω, E2 = 5 V (alimentation grise) avec R2 = 20 Ω, branche R3 = 10 Ω.",
       "Les deux sources ont leur borne + en haut du schéma.",
       "Mesure les courants i1, i2 et i3 avec leur signe : positif dans le sens de la flèche, négatif sinon."],
      [C("E1", "dc-source", ["P1", "G"], 10, "E1 = 10 V"), C("R1", "resistor", ["P1", "N"], 100, "R1 = 100 Ω"), C("R3", "resistor", ["N", "G"], 10, "R3 = 10 Ω"),
       C("R2", "resistor", ["P2", "N"], 20, "R2 = 20 Ω"), C("E2", "dc-source", ["P2", "G"], 5, "E2 = 5 V")],
      d_fig51(),
      [meas("i1", "Courant i1", through("R1"), "A", signed=True), meas("i2", "Courant i2", through("R2"), "A", signed=True),
       meas("i3", "Courant i3", through("R3"), "A", signed=True),
       qcm("noeud", "Que vaut i1 + i2 ?", ["i3 : les deux courants arrivent au nœud du haut, i3 en repart", "0", "i3 / 2"],
           "Loi des nœuds au nœud du haut : i1 et i2 y arrivent (flèches vers le haut), i3 en repart.")]),
    manip("5b", "E1 seule : E2 remplacée par un fil",
      ["Coupe et retire l'alimentation E2 et remplace-la par un câble (court-circuit).",
       "Ne court-circuite jamais une alimentation allumée : on enlève la source, puis on met le fil à sa place.",
       "Mesure à nouveau i1', i2' et i3', toujours signés selon les flèches."],
      [C("E1", "dc-source", ["P1", "G"], 10, "E1 = 10 V"), C("R1", "resistor", ["P1", "N"], 100, "R1 = 100 Ω"), C("R3", "resistor", ["N", "G"], 10, "R3 = 10 Ω"),
       C("R2", "resistor", ["G", "N"], 20, "R2 = 20 Ω")],
      d_fig51(e2=False),
      [meas("i1", "Courant i1'", through("R1"), "A", signed=True), meas("i2", "Courant i2'", through("R2"), "A", signed=True),
       meas("i3", "Courant i3'", through("R3"), "A", signed=True),
       qcm("neg", "i2' est négatif. Qu'est-ce que cela signifie ?",
           ["Le courant circule dans R2 en sens inverse de la flèche du schéma", "L'ampèremètre est en panne", "La source E2 ne débite pas"],
           "Le sens de la flèche est un choix arbitraire ; le signe du résultat donne le sens réel. Sans E2, le courant de E1 redescend aussi par la branche de R2.")]),
    manip("5c", "E2 seule : E1 remplacée par un fil, puis superposition",
      ["Remets E2, retire E1 et remplace-la par un câble.", "Mesure i1'', i2'' et i3''.",
       "Additionne algébriquement les courants partiels et compare aux courants mesurés avec les deux sources (5a)."],
      [C("R1", "resistor", ["G", "N"], 100, "R1 = 100 Ω"), C("R3", "resistor", ["N", "G"], 10, "R3 = 10 Ω"),
       C("R2", "resistor", ["P2", "N"], 20, "R2 = 20 Ω"), C("E2", "dc-source", ["P2", "G"], 5, "E2 = 5 V")],
      d_fig51(e1=False),
      [meas("i1", "Courant i1''", through("R1"), "A", signed=True), meas("i2", "Courant i2''", through("R2"), "A", signed=True),
       meas("i3", "Courant i3''", through("R3"), "A", signed=True),
       num("s1", "i1' + i1'' (avec les signes)", "A", ssum(("5b/i1", 1), ("5c/i1", 1)), 0.0, hint="Réponds par exemple « 78,1 mA »."),
       num("s2", "i2' + i2''", "A", ssum(("5b/i2", 1), ("5c/i2", 1)), 0.0),
       num("s3", "i3' + i3''", "A", ssum(("5b/i3", 1), ("5c/i3", 1)), 0.0),
       qcm("superpo", "Compare ces sommes aux courants i1, i2, i3 mesurés en 5a.",
           ["Elles sont égales aux erreurs de mesure près : c'est le théorème de superposition",
            "Elles sont deux fois plus grandes", "Elles n'ont aucun rapport"],
           "Dans un circuit linéaire, chaque courant est la somme algébrique des courants dus à chaque source seule.")]),
    manip("5d", "L'ampèremètre perturbe la mesure (mode réaliste)",
      ["Mode réaliste imposé : la résistance interne des appareils est prise en compte.",
       "Remonte le circuit complet (5a). Mesure i3 à l'ampèremètre : sa résistance (quelques dixièmes d'ohm) n'est pas négligeable devant R3 = 10 Ω.",
       "Retire l'ampèremètre, mesure la tension U3 aux bornes de R3 au voltmètre, puis la valeur exacte de R3 à l'ohmmètre (sources coupées).",
       "Calcule I3 = U3 / R3 et compare."],
      [C("E1", "dc-source", ["P1", "G"], 10, "E1 = 10 V"), C("R1", "resistor", ["P1", "N"], 100, "R1 = 100 Ω"), C("R3", "resistor", ["N", "G"], 10, "R3 = 10 Ω"),
       C("R2", "resistor", ["P2", "N"], 20, "R2 = 20 Ω"), C("E2", "dc-source", ["P2", "G"], 5, "E2 = 5 V")],
      d_fig51(),
      [meas("i3a", "i3 mesuré à l'ampèremètre", through("R3"), "A", signed=True),
       meas("u3", "Tension U3 aux bornes de R3 (sans ampèremètre)", across("R3"), "V", signed=True),
       meas("r3", "Résistance R3 (ohmmètre, sources coupées)", res_of("R3"), "Ω"),
       num("i3i", "Courant I3 = U3 / R3 (mesure indirecte)", "A", quotient("u3", "r3"), 0.01),
       qcm("perturb", "Pourquoi i3 mesuré à l'ampèremètre est-il plus petit que U3/R3 ?",
           ["La résistance interne de l'ampèremètre s'ajoute à R3 dans la branche et diminue le courant",
            "L'ampèremètre est mal étalonné", "Le voltmètre consomme tout le courant"],
           "Un ampèremètre réel n'est pas un fil parfait : il faut que sa résistance soit très petite devant celle de la branche.")],
      realistic=True),
  ])

L6 = lab(6, "Lois de Kirchhoff", "playable",
  "Loi d'Ohm généralisée dans une maille, lois des mailles et des nœuds.",
  ["Appliquer la loi d'Ohm généralisée.", "Vérifier la loi des mailles : la somme algébrique des tensions est nulle.",
   "Vérifier la loi des nœuds : la somme des courants entrants égale celle des courants sortants.",
   "Juger si une somme est nulle « aux erreurs de mesure près »."],
  ["topward", "grey-supply", "resistor", "bornier", "fluke", "wavetek"],
  [
    manip("6a", "Une maille, deux sources en opposition",
      ["Une seule maille : E1 = 12 V, E2 = 8 V (en opposition), R1 = 100 Ω, R2 = 220 Ω, R3 = 390 Ω.",
       "Mesure le courant I (sens de la flèche), puis les tensions UAB, UBC, UCE, UED et UDA, avec leur signe.",
       "Pour UAB : borne VΩ du voltmètre en A, COM en B."],
      [C("E1", "dc-source", ["A", "D"], 12, "E1 = 12 V"), C("R1", "resistor", ["A", "B"], 100, "R1 = 100 Ω"), C("R2", "resistor", ["B", "C"], 220, "R2 = 220 Ω"),
       C("E2", "dc-source", ["C", "E"], 8, "E2 = 8 V"), C("R3", "resistor", ["E", "D"], 390, "R3 = 390 Ω")],
      D(450, 250, [S("E1", (60, 100), (60, 160)), S("R1", (110, 50), (200, 50)), S("R2", (230, 50), (320, 50)), S("E2", (360, 90), (360, 170)),
                   S("R3", (260, 210), (150, 210))],
        [(60, 100, 60, 50, 110, 50), (200, 50, 230, 50), (320, 50, 360, 50, 360, 90), (360, 170, 360, 210, 260, 210), (150, 210, 60, 210, 60, 160)],
        labels=[("A", (44, 44)), ("B", (215, 36)), ("C", (370, 44)), ("E", (370, 226)), ("D", (44, 226))],
        arrows=[((85, 50), "right", "I")]),
      [num("i_th", "Courant théorique I = (E1 − E2)/(R1 + R2 + R3)", "A", const(4 / 710), 0.02),
       meas("i", "Courant I", through("R1"), "A", signed=True),
       meas("uab", "UAB", between("A", "B"), "V", signed=True), meas("ubc", "UBC", between("B", "C"), "V", signed=True),
       meas("uce", "UCE", between("C", "E"), "V", signed=True), meas("ued", "UED", between("E", "D"), "V", signed=True),
       meas("uda", "UDA", between("D", "A"), "V", signed=True),
       num("maille", "Somme UAB + UBC + UCE + UED + UDA", "V",
           ssum(("uab", 1), ("ubc", 1), ("uce", 1), ("ued", 1), ("uda", 1), zero=True), 0.0,
           "Loi des mailles : en faisant le tour d'une maille, la somme algébrique des tensions est nulle."),
       qcm("ohmgen", "Pourquoi I = (E1 − E2)/(R1 + R2 + R3) ?",
           ["Les deux f.é.m. sont en opposition : leurs effets se soustraient, et les résistances en série s'additionnent",
            "Parce que E2 est plus petite", "Parce que le courant se partage entre les résistances"],
           "Loi d'Ohm généralisée : ΣE (avec leur signe) = ΣR · I.")]),
    manip("6b", "Deux mailles : lois des nœuds et des mailles",
      ["Monte le circuit de la figure 6.2 : E1 = 10 V (+ en haut), E2 = 8 V (− en haut), R1 = 100 Ω, R2 = 220 Ω et R3 = 390 Ω dans la branche commune.",
       "Mesure les trois courants (signés selon les flèches i1, i2, i3) et vérifie la loi des nœuds en A.",
       "Mesure les tensions aux bornes de chaque élément (VΩ sur le premier point indiqué, COM sur le second) et vérifie la loi des mailles dans M1 et M2."],
      [C("E1", "dc-source", ["P1", "G"], 10, "E1 = 10 V"), C("R1", "resistor", ["P1", "N"], 100, "R1 = 100 Ω"), C("R3", "resistor", ["N", "G"], 390, "R3 = 390 Ω"),
       C("R2", "resistor", ["P2", "N"], 220, "R2 = 220 Ω"), C("E2", "dc-source", ["G", "P2"], 8, "E2 = 8 V")],
      D(470, 250, [S("E1", (60, 100), (60, 160)), S("R1", (95, 50), (170, 50)), S("R3", (220, 90), (220, 170)), S("R2", (345, 50), (270, 50)),
                   S("E2", (380, 160), (380, 100))],
        [(60, 100, 60, 50, 95, 50), (170, 50, 270, 50), (220, 50, 220, 90), (345, 50, 380, 50, 380, 100),
         (380, 160, 380, 210, 60, 210, 60, 160), (220, 170, 220, 210)],
        labels=[("A", (220, 30))], dots=[(220, 50), (220, 210)], grounds=[(140, 210)],
        arrows=[((190, 50), "right", "i1"), ((250, 50), "left", "i2"), ((220, 190), "down", "i3")]),
      [meas("i1", "Courant i1", through("R1"), "A", signed=True), meas("i2", "Courant i2", through("R2"), "A", signed=True),
       meas("i3", "Courant i3", through("R3"), "A", signed=True),
       num("noeud", "Loi des nœuds en A : i1 + i2 − i3", "A", ssum(("i1", 1), ("i2", 1), ("i3", -1), zero=True), 0.0,
           "Ce qui entre dans un nœud en ressort : i1 + i2 = i3."),
       meas("ue1", "Tension aux bornes de E1 (+ vers −)", across("E1"), "V", signed=True),
       meas("u1", "Tension aux bornes de R1 (côté E1 vers A)", across("R1"), "V", signed=True),
       meas("u3", "Tension aux bornes de R3 (A vers la masse)", across("R3"), "V", signed=True),
       num("m1", "Maille M1 : UE1 − UR1 − UR3", "V", ssum(("ue1", 1), ("u1", -1), ("u3", -1), zero=True), 0.0),
       meas("u2", "Tension aux bornes de R2 (côté E2 vers A)", across("R2"), "V", signed=True),
       meas("ue2", "Tension aux bornes de E2 (+ vers −)", across("E2"), "V", signed=True),
       num("m2", "Maille M2 : UR3 + UR2 + UE2", "V", ssum(("u3", 1), ("u2", 1), ("ue2", 1), zero=True), 0.0,
           "En parcourant M2 dans le sens horaire (A → R2 → E2 → masse → R3 → A), la somme algébrique des tensions est nulle."),
       qcm("zero", "La somme mesurée n'est pas exactement 0. Pourquoi la loi est-elle quand même vérifiée ?",
           ["L'écart est plus petit que la somme des incertitudes ΔX des mesures", "Parce que la loi n'est qu'approximative", "Parce que les sources ne sont pas idéales"],
           "Une loi est vérifiée expérimentalement si l'écart est compatible avec les incertitudes de mesure.")]),
  ])

meter_range = {"kind": "meter-range"}
meter_res = {"kind": "meter-resistance"}

def with_(d, **kw):
    d.update(kw)
    return d

def d_amont(E, AM, X, V):
    """Montage amont : le voltmètre englobe l'ampèremètre et la résistance."""
    return D(460, 250, [S(E, (60, 100), (60, 160)), S(AM, (150, 50), (250, 50)), S(X, (330, 90), (330, 170)), S(V, (420, 90), (420, 170))],
             [(60, 100, 60, 50, 150, 50), (250, 50, 330, 50, 330, 90), (330, 170, 330, 210, 60, 210, 60, 160),
              (110, 50, 110, 20, 420, 20, 420, 90), (420, 170, 420, 210, 330, 210)],
             dots=[(110, 50), (330, 210)], arrows=[((290, 50), "right", "I")])

L7 = lab(7, "Puissance et appareils réels", "playable",
  "Bilan de puissance, résistance interne des appareils selon le calibre, montages amont et aval.",
  ["Établir un bilan de puissance : la puissance fournie égale la puissance dissipée.",
   "Mesurer la résistance interne d'un ampèremètre selon son calibre et tracer r = f(C).",
   "Choisir entre montage amont et aval selon la résistance à mesurer."],
  ["topward", "resistor", "rheostat", "pot55", "bulb", "fluke", "wavetek", "avometer"],
  [
    manip("7a", "Bilan de puissance (montage des expériences 2.7 et 2.8)",
      ["Reprends le montage de l'expérience 2.8 : Uin, le potentiomètre de 55 Ω réglé sur 30 Ω (expérience 2.7) et l'ampoule en série.",
       "Règle Uin = 6 V. Mesure le courant I, la tension aux bornes de la source, du potentiomètre et de l'ampoule.",
       "Calcule les puissances : P = U·I."],
      [C("E", "dc-source", ["A", "G"], 6, "Uin"), C("P", "potentiometer", ["A", "B", None], 55, "55 Ω"), C("L", "bulb", ["B", "G"], label="L")],
      d_pot_lamp("E", "P", "L"),
      [meas("rp", "Résistance du potentiomètre réglée sur 30 Ω", res_of("P"), "Ω", target={"value": 30, "tolerance": 3}),
       meas("i", "Courant I", through("L"), "A"), meas("ue", "Tension aux bornes de la source", across("E"), "V"),
       meas("u1", "Tension aux bornes du potentiomètre", between("A", "B"), "V"), meas("u2", "Tension aux bornes de l'ampoule", across("L"), "V"),
       num("pe", "Puissance fournie par la source PE = UE·I", "W", product("ue", "i"), 0.02),
       num("p1", "Puissance dissipée dans le potentiomètre", "W", product("u1", "i"), 0.02),
       num("p2", "Puissance dissipée dans l'ampoule", "W", product("u2", "i"), 0.02),
       num("bilan", "P(potentiomètre) + P(ampoule)", "W", ssum(("p1", 1), ("p2", 1)), 0.02),
       qcm("bilanq", "Comparer PE et P(potentiomètre) + P(ampoule) :", ["Elles sont égales : toute la puissance fournie est dissipée (effet Joule, lumière)",
           "PE est deux fois plus grande", "La somme est plus grande que PE"], "Conservation de l'énergie : bilan de puissance.")]),
    manip("7b", "Résistance interne de l'ampèremètre selon le calibre",
      ["Mode réaliste imposé. Branche l'Avometer en ampèremètre dans un circuit (source + résistance), et un multimètre en voltmètre directement à ses bornes.",
       "Pour chaque calibre (1 mA, 10 mA, 100 mA, 1 A), choisis E et la résistance pour que l'aiguille dévie au moins à mi-échelle (ex. 1 V et 1 kΩ pour 1 mA).",
       "Note le calibre C et r = U/I avec son incertitude Δr = r·(ΔU/U + ΔI/I).",
       "Le graphique r = f(C) est tracé en échelle logarithmique."],
      [C("E", "dc-source", ["A", "C"], 1, "E"), C("R", "resistor", ["B", "C"], 1000, "R"), C("A1", "ammeter", ["A", "B"], label="A"),
       C("V1", "voltmeter", ["A", "B"], label="V")],
      D(420, 250, [S("E", (60, 100), (60, 160)), S("A1", (130, 50), (230, 50)), S("R", (330, 90), (330, 170)), S("V1", (180, 110), (180, 170))],
        [(60, 100, 60, 50, 130, 50), (230, 50, 330, 50, 330, 90), (330, 170, 330, 210, 60, 210, 60, 160),
         (100, 50, 100, 140, 150, 140), (260, 50, 260, 140, 210, 140)],
        labels=[("A", (100, 38)), ("B", (260, 38)), ("C", (44, 226))], dots=[(100, 50), (260, 50)]),
      [with_(series("rc", "Résistance interne r de l'ampèremètre en fonction du calibre C",
              axis("Calibre", "C", meter_range, "A"), axis("Résistance interne", "r", meter_res, "Ω"), 4, "none",
              hint="Calibre : par ex. « 10 mA ». r : par ex. « (25,1 ± 0,6) Ω »."), logX=True),
       num("rc_prod", "Produit r × C (chute de tension à pleine échelle)", "V", const(0.25), 0.1,
           "r × C est constant : à pleine échelle, la chute de tension aux bornes de l'Avometer vaut toujours 0,25 V."),
       qcm("loi", "Quand le calibre est 10 fois plus grand, la résistance interne…",
           ["est environ 10 fois plus petite", "est 10 fois plus grande", "ne change pas"],
           "Le shunt est choisi pour que la chute de tension à pleine échelle soit la même sur tous les calibres.")],
      verify=False, realistic=True),
    manip("7c", "Grande résistance (1 MΩ) : amont ou aval ?",
      ["Mode réaliste imposé. Uin = 20 V et R = 1 MΩ (figure 7.2).",
       "Montage amont (a) : le voltmètre englobe l'ampèremètre et R. Mesure U et I, puis calcule R = U/I.",
       "Montage aval (b) : le voltmètre est directement aux bornes de R. Mesure U et I, puis calcule R = U/I.",
       "Avec 1 MΩ, le courant vaut quelques µA : utilise le calibre 600 µA du Fluke."],
      [C("E", "dc-source", ["A", "C"], 20, "Uin = 20 V"), C("A1", "ammeter", ["A", "B"], label="A"), C("R", "resistor", ["B", "C"], 1000000, "R = 1 MΩ"),
       C("V1", "voltmeter", ["A", "C"], label="V")],
      d_amont("E", "A1", "R", "V1"),
      [meas("u_am", "Amont : tension U (ampèremètre + R)", between("A", "C"), "V"), meas("i_am", "Amont : courant I", through("R"), "A"),
       num("r_am", "Amont : R = U/I", "Ω", quotient("u_am", "i_am"), 0.01),
       meas("u_av", "Aval : tension U aux bornes de R", across("R"), "V"), meas("i_av", "Aval : courant I", through("R"), "A"),
       num("r_av", "Aval : R = U/I", "Ω", quotient("u_av", "i_av"), 0.01),
       qcm("choix", "Pour mesurer 1 MΩ, quel montage choisir ?",
           ["Amont : en aval, le voltmètre (10 MΩ) dérive un courant non négligeable devant celui de R",
            "Aval : le voltmètre est directement aux bornes de R", "Peu importe"],
           "Grande résistance → montage amont (la chute dans l'ampèremètre est négligeable devant U).")],
      realistic=True),
    manip("7d", "Petite résistance (5 Ω) : amont ou aval ?",
      ["Mode réaliste imposé. Uin = 5 V et R = 5 Ω (figure 7.2) : le courant dépasse 1 A : monte la limite de courant de la Topward à 2 A et prends le Wavetek (calibre 10 A) comme ampèremètre, le Fluke disjoncterait.",
       "Refais les deux montages (amont puis aval) et calcule R = U/I dans chaque cas."],
      [C("E", "dc-source", ["A", "C"], 5, "Uin = 5 V"), C("A1", "ammeter", ["A", "B"], label="A"), C("R", "resistor", ["B", "C"], 5, "R = 5 Ω"),
       C("V1", "voltmeter", ["B", "C"], label="V")],
      d_amont_aval(False),
      [meas("u_am", "Amont : tension U (ampèremètre + R)", between("A", "C"), "V"), meas("i_am", "Amont : courant I", through("R"), "A"),
       num("r_am", "Amont : R = U/I", "Ω", quotient("u_am", "i_am"), 0.01),
       meas("u_av", "Aval : tension U aux bornes de R", across("R"), "V"), meas("i_av", "Aval : courant I", through("R"), "A"),
       num("r_av", "Aval : R = U/I", "Ω", quotient("u_av", "i_av"), 0.01),
       qcm("choix", "Pour mesurer 5 Ω, quel montage choisir ?",
           ["Aval : en amont, la résistance de l'ampèremètre s'ajoute à R", "Amont", "Peu importe"],
           "Petite résistance → montage aval (le courant dans le voltmètre est négligeable).")],
      realistic=True),
  ], forceRealistic=False)

L8 = lab(8, "Résistance interne d'une pile", "playable",
  "Pile LR20 à vide et en charge, droite caractéristique U(I), piles en série.",
  ["Mesurer la f.é.m. d'une pile à vide.", "Tracer la droite caractéristique U(I) : sa pente vaut −r.",
   "Associer deux piles en série."],
  ["battery", "pot55", "switch", "fluke", "wavetek"],
  [
    manip("8a", "Caractéristique U(I) de la pile",
      ["Monte le circuit de la figure 8.3 : la pile LR20 (E, r), l'interrupteur K, un ampèremètre et le rhéostat X 0–55 Ω comme charge.",
       "Place un voltmètre directement aux bornes de la pile.",
       "K ouvert : mesure la f.é.m. E (aucun courant). K fermé : relève U et I pour au moins 5 positions du curseur (I entre 0,2 et 0,5 A).",
       "Ne laisse pas K fermé trop longtemps. Trace U(I) : c'est une droite U = E − r·I. Sa pente vaut −r."],
      [C("P", "battery", ["A", "G"], 1.5, "E"), C("K", "switch", ["A", "B"], label="K"), C("A1", "ammeter", ["B", "D"], label="A"),
       C("X", "potentiometer", ["D", "G", None], 55, "X"), C("V1", "voltmeter", ["A", "G"], label="U")],
      d_pile(),
      [meas("e", "K ouvert : f.é.m. E de la pile", across("P"), "V", requires={"component": "K", "state": "open"}),
       series("ui", "Caractéristique U(I) de la pile (K fermé)", axis("Courant", "I", through("X"), "A"), axis("Tension", "U", across("P"), "V"), 5, "slope", "Ω",
              "Pente de la droite U(I) (avec son unité, elle est négative)"),
       num("r", "Résistance interne r = −pente", "Ω", {"kind": "slope", "of": "ui", "scale": -1}, 0.03),
       qcm("pente", "Pourquoi la tension de la pile baisse-t-elle quand elle débite ?",
           ["Une partie de la f.é.m. est perdue dans sa résistance interne : U = E − r·I", "La pile se vide instantanément", "Le voltmètre consomme du courant"],
           "Une pile réelle = source idéale E en série avec une résistance r.")],
      verify=False),
    manip("8b", "Deux piles en série",
      ["Place deux piles en série (le + de la première sur le − de la seconde) dans le montage de la figure 8.3.",
       "K ouvert : mesure la f.é.m. totale. K fermé : mesure U et I pour un réglage du rhéostat X.",
       "Calcule la résistance interne totale r = (E − U)/I."],
      [C("P1", "battery", ["M", "G"], 1.5, "pile 1"), C("P2", "battery", ["A", "M"], 1.5, "pile 2"), C("K", "switch", ["A", "B"], label="K"),
       C("A1", "ammeter", ["B", "D"], label="A"), C("X", "potentiometer", ["D", "G", None], 55, "X"), C("V1", "voltmeter", ["A", "G"], label="U")],
      d_pile(two=True),
      [meas("e", "K ouvert : f.é.m. totale", between("A", "G"), "V", requires={"component": "K", "state": "open"}),
       meas("u", "K fermé : tension U aux bornes des deux piles", between("A", "G"), "V", requires={"component": "K", "state": "closed"}),
       meas("i", "K fermé : courant I", through("X"), "A", requires={"component": "K", "state": "closed"}),
       num("r", "Résistance interne totale r = (E − U)/I", "Ω", {"kind": "internal-resistance", "emf": "e", "voltage": "u", "current": "i"}, 0.05),
       qcm("serie", "Deux piles en série :", ["les f.é.m. et les résistances internes s'additionnent", "les f.é.m. s'additionnent, la résistance interne reste celle d'une pile",
           "la f.é.m. reste celle d'une pile"], "En série, les sources réelles s'ajoutent comme des dipôles en série.")],
      verify=False),
  ])

L9 = lab(9, "Adaptation d'impédance", "playable",
  "Puissance transférée à une charge X : maximum pour X = r ; rendement ; méthode U = E/2.",
  ["Tracer P(X) en échelle logarithmique et trouver son maximum.", "Calculer le rendement η.", "Utiliser la méthode U = E/2."],
  ["topward", "resistor", "pot2k2", "fluke", "wavetek"],
  [
    manip("9a", "Courbe P(X)",
      ["E = 10 V avec r = 100 Ω en série : c'est la « résistance interne » de la source.",
       "La charge X est le potentiomètre 2,2 kΩ monté en rhéostat.",
       "Pour au moins 8 réglages de X (de quelques ohms à plus d'1 kΩ), mesure I et U aux bornes de X.",
       "Le carnet calcule X = U/I et P = U·I ; P(X) est tracée en échelle logarithmique. Trouve le maximum."],
      [C("E", "dc-source", ["A", "C"], 10, "E = 10 V"), C("r", "resistor", ["A", "B"], 100, "r = 100 Ω"), C("X", "potentiometer", ["B", "C", None], 2200, "X")],
      d_series2("E", "r", "X"),
      [with_(series("px", "Puissance reçue par la charge X", axis("Courant", "I", through("X"), "A"), axis("Tension", "U", across("X"), "V"), 8, "maximum", "Ω",
              "Valeur de X pour laquelle P est maximale (avec son unité)", hint="Resserre les réglages autour du maximum pour bien l'encadrer."), transform="power", logX=True),
       num("pmax", "Puissance maximale théorique E²/(4r)", "W", const(0.25), 0.03),
       qcm("xr", "Pour quelle charge la puissance transférée est-elle maximale ?", ["X = r", "X = 0", "X le plus grand possible"],
           "Théorème du transfert maximal de puissance : la charge doit être égale à la résistance interne.")]),
    manip("9b", "Méthode U = E/2 et rendement",
      ["Règle X pour que la tension à ses bornes vaille E/2 = 5 V.",
       "Mesure U et la tension UE aux bornes de la source, puis coupe la source et mesure X à l'ohmmètre.",
       "Rendement : η = P(charge)/P(source) = U/UE."],
      [C("E", "dc-source", ["A", "C"], 10, "E = 10 V"), C("r", "resistor", ["A", "B"], 100, "r = 100 Ω"), C("X", "potentiometer", ["B", "C", None], 2200, "X")],
      d_series2("E", "r", "X"),
      [meas("u", "Tension U aux bornes de X, réglée sur E/2", across("X"), "V", target={"value": 5, "tolerance": 0.15}),
       meas("ue", "Tension UE aux bornes de la source", across("E"), "V"),
       num("eta", "Rendement η = U/UE (sans unité, ex. 0,5)", "", quotient("u", "ue"), 0.01),
       meas("x", "Valeur de X (ohmmètre, source coupée)", res_of("X"), "Ω"),
       qcm("methode", "Pourquoi la méthode U = E/2 donne-t-elle la résistance interne ?",
           ["Si U = E/2, la chute dans r vaut aussi E/2 : r et X sont parcourues par le même courant, donc X = r",
            "Parce que la puissance est nulle", "Parce que le courant est maximal"],
           "Diviseur de tension : U = E·X/(r + X) = E/2 ⇔ X = r.")]),
  ])

ETH10 = (9 / 1000 + 5 / 2200) / (1 / 1000 + 1 / 2200)
RTH10 = 1000 * 2200 / 3200
L10 = lab(10, "Théorème de Thévenin", "playable",
  "Trouver ETH et RTH d'un circuit, câbler l'équivalent et comparer ; transfert maximal de puissance ; diviseur en charge.",
  ["Mesurer la tension à vide ETH.", "Mesurer RTH, sources remplacées par des fils.", "Vérifier l'équivalence avec une charge.",
   "Choisir la charge qui reçoit la puissance maximale.", "Prévoir la tension d'un diviseur de tension en charge (expérience 10.3)."],
  ["topward", "grey-supply", "resistor", "pot2k2", "bornier", "fluke", "wavetek"],
  [
    manip("10a", "Le circuit et sa charge",
      ["Monte le circuit de la figure 10.2 : 9 V en série avec 1000 Ω, 5 V en série avec 2,2 kΩ, et la charge Rcharge = 390 Ω entre A et B.",
       "Mesure la tension UAB aux bornes de la charge et le courant i2 qui la traverse."],
      [C("E1", "dc-source", ["P1", "B"], 9, "9 V"), C("R1", "resistor", ["P1", "A"], 1000, "1000 Ω"),
       C("R2", "resistor", ["P2", "A"], 2200, "2,2 kΩ"), C("E2", "dc-source", ["P2", "B"], 5, "5 V"), C("R3", "resistor", ["A", "B"], 390, "Rcharge 390 Ω")],
      d_thev(),
      [meas("u", "Tension UAB aux bornes de la charge", between("A", "B"), "V", signed=True),
       meas("i3", "Courant i2 dans la charge", through("R3"), "A", signed=True)]),
    manip("10b", "ETH : tension à vide",
      ["Retire la charge Rcharge.", "Mesure la tension à vide entre A et B : c'est ETH."],
      [C("E1", "dc-source", ["P1", "B"], 9, "9 V"), C("R1", "resistor", ["P1", "A"], 1000, "1000 Ω"),
       C("R2", "resistor", ["P2", "A"], 2200, "2,2 kΩ"), C("E2", "dc-source", ["P2", "B"], 5, "5 V")],
      d_thev(r3=False),
      [num("eth_th", "ETH théorique (Millman : (E1/R1 + E2/R2)/(1/R1 + 1/R2))", "V", const(ETH10), 0.02),
       meas("eth", "ETH mesurée entre A et B", between("A", "B"), "V", signed=True)]),
    manip("10c", "RTH : sources remplacées par des fils",
      ["Retire les deux alimentations et remplace chacune par un câble.",
       "Mesure à l'ohmmètre la résistance vue entre A et B : c'est RTH."],
      [C("R1", "resistor", ["B", "A"], 1000, "1000 Ω"), C("R2", "resistor", ["A", "B"], 2200, "2,2 kΩ")],
      d_thev(e1=False, e2=False, r3=False, arrows=False),
      [num("rth_th", "RTH théorique (1000 Ω // 2,2 kΩ)", "Ω", const(RTH10), 0.02),
       meas("rth", "RTH mesurée entre A et B", res_between("A", "B"), "Ω")],
      verify=False),
    manip("10d", "Le générateur équivalent",
      ["Règle la Topward sur ETH.", "Règle le potentiomètre 2,2 kΩ (en rhéostat) sur RTH en le mesurant à l'ohmmètre (source coupée).",
       "Branche la charge Rcharge = 390 Ω et mesure UAB : elle doit être la même qu'en 10a."],
      [C("E", "dc-source", ["P", "B"], round(ETH10, 2), "ETH"), C("P", "potentiometer", ["P", "A", None], 2200, "RTH"),
       C("R3", "resistor", ["A", "B"], 390, "Rcharge 390 Ω")],
      d_thev_eq(),
      [meas("rp", "Résistance du potentiomètre réglée sur RTH", res_of("P"), "Ω", target={"value": round(RTH10, 1), "tolerance": 8}),
       meas("u", "UAB avec la charge, générateur équivalent", between("A", "B"), "V", signed=True),
       num("rapport", "Rapport UAB (équivalent) / UAB (circuit d'origine, 10a)", "", quotient("u", "10a/u"), 0.01),
       qcm("thev", "Que montre ce rapport proche de 1 ?",
           ["Vu de la charge, le circuit se comporte comme ETH en série avec RTH", "Que les deux sources sont identiques", "Que Rcharge ne consomme rien"],
           "Théorème de Thévenin : tout circuit linéaire vu de deux bornes équivaut à une source ETH en série avec RTH.")]),
    manip("10e", "Transfert maximal de puissance",
      ["Sur le générateur équivalent, la puissance reçue par une charge X vaut P = ETH²·X/(RTH + X)².",
       "Réponds à partir de tes mesures de ETH et RTH."],
      [C("E", "dc-source", ["P", "B"], round(ETH10, 2), "ETH"), C("P", "potentiometer", ["P", "A", None], 2200, "RTH"),
       C("X", "potentiometer", ["A", "B", None], 2200, "Rcharge")],
      d_thev_eq(load_pot=True),
      [num("xopt", "Valeur de Rcharge qui reçoit la puissance maximale", "Ω", measured("10c/rth"), 0.05,
           "La puissance est maximale quand la charge est égale à la résistance interne : Rcharge = RTH."),
       num("pmax", "Puissance maximale ETH²/(4·RTH)", "W", const(ETH10 ** 2 / (4 * RTH10)), 0.05),
       qcm("rend", "Quel est alors le rendement η = P(charge)/P(source équivalente) ?", ["50 %", "100 %", "25 %"],
           "Autant de puissance est dissipée dans RTH que dans la charge.")],
      verify=False),
    manip("10f", "Diviseur de tension en charge (expérience 10.3)",
      ["Monte le diviseur de la figure 10.3 : 5 V, deux résistances de 1000 Ω, et la charge Rcharge = 390 Ω entre A et B.",
       "Mesure UAB (circuit de départ), puis calcule ETH et RTH du diviseur vu de A et B.",
       "Vérifie que le générateur de Thévenin redonne la même tension UAB."],
      [C("E", "dc-source", ["P", "B"], 5, "5 V"), C("R1", "resistor", ["P", "A"], 1000, "1000 Ω"), C("R2", "resistor", ["A", "B"], 1000, "1000 Ω"),
       C("R3", "resistor", ["A", "B"], 390, "Rcharge = 390 Ω")],
      D(440, 270, [S("E", (60, 110), (60, 170)), S("R1", (200, 30), (200, 100)), S("R2", (200, 150), (200, 220)), S("R3", (330, 150), (330, 220))],
        [(60, 110, 60, 15, 200, 15, 200, 30), (200, 100, 200, 150), (200, 125, 330, 125, 330, 150), (330, 220, 330, 250, 200, 250),
         (200, 220, 200, 250, 60, 250, 60, 170)],
        labels=[("A", (344, 118)), ("B", (344, 258))], dots=[(200, 125), (200, 250), (330, 125), (330, 250)], grounds=[(130, 250)]),
      [meas("uc", "UAB (circuit de départ, avec la charge)", between("A", "B"), "V", signed=True),
       num("eth", "ETH du diviseur vu de A et B : E·R2/(R1 + R2)", "V", const(2.5), 0.01),
       num("rth", "RTH du diviseur : R1 // R2", "Ω", const(500), 0.01),
       num("uc_th", "UAB prévue par le générateur de Thévenin : ETH·Rcharge/(RTH + Rcharge)", "V", const(2.5 * 390 / 890), 0.02),
       num("rmax", "Rcharge pour un transfert maximal de puissance", "Ω", const(500), 0.02,
           "La charge reçoit le plus de puissance quand Rcharge = RTH."),
       qcm("chute", "Pourquoi UAB est-elle plus petite que la tension à vide (2,5 V) ?",
           ["La charge forme un diviseur avec RTH : une partie de ETH est perdue dans RTH", "La source fournit moins de tension", "R2 chauffe"],
           "Un diviseur de tension n'est fiable que si la charge est grande devant RTH.")]),
  ])

# ================================================================ LABO 0
def fig(resistors, cables=()):
    """Capture d'une plaque : résistances [(étiquette, borne, borne)], câbles [(borne, borne, couleur)]."""
    d = {"resistors": [{"label": l, "holes": [a, b]} for l, a, b in resistors]}
    if cables: d["cables"] = [{"holes": [a, b], "color": c} for a, b, c in cables]
    return d

def qcm_fig(id, prompt, choices, expl, figure, hint=None):
    q = qcm(id, prompt, choices, expl, hint)
    q["figure"] = figure
    return q

def d_single(E, R):
    return D(400, 250, [S(E, (60, 100), (60, 160)), S(R, (340, 90), (340, 170))],
             [(60, 100, 60, 50, 340, 50, 340, 90), (340, 170, 340, 210, 60, 210, 60, 160)],
             labels=[("A", (44, 44)), ("B", (44, 226))])

SERIE = "En série : elles partagent une seule borne, où rien d'autre n'arrive"
PARA = "En parallèle : leurs deux pattes arrivent sur les deux mêmes nœuds"
NI = "Ni en série ni en parallèle : elles ne sont pas reliées"

L0 = lab(0, "La plaque expérimentale", "playable",
  "Tutoriel : 8 bornes indépendantes, nœuds, série, parallèle et le moins de câbles possible.",
  ["Comprendre que chaque borne de la plaque est un nœud indépendant.",
   "Monter des résistances en série en partageant une borne.",
   "Reconnaître des résistances en parallèle, sur les mêmes bornes ou sur des bornes reliées.",
   "Câbler proprement : + sur une borne rouge, − sur une borne noire, le moins de câbles possible."],
  ["topward", "plaque", "resistor", "fluke"],
  [
    manip("0a", "Une résistance sur la plaque",
      ["Pose l'alimentation (sortie éteinte), puis la plaque expérimentale.",
       "Prends la résistance de 1 kΩ et pose-la entre deux bornes voisines de la plaque : elle s'enclenche. Ses deux pattes sont sur deux bornes différentes : deux nœuds différents (bouton « Voir les nœuds »).",
       "Relie le + de l'alimentation à une borne rouge, le − à une borne noire, puis relie chaque borne à la patte qui lui correspond si besoin (les bornes ne sont pas reliées à l'intérieur de la plaque).",
       "Survole une borne : tout ce qui y est relié s'allume, sur la paillasse et sur le schéma.",
       "Fais vérifier, règle la source sur 5 V, allume-la et mesure U aux bornes de R."],
      [C("E", "dc-source", ["A", "B"], 5, "E = 5 V"), C("R", "resistor", ["A", "B"], 1000, "R = 1 kΩ")],
      d_single("E", "R"),
      [meas("u", "Tension U aux bornes de R", across("R"), "V"),
       qcm_fig("relie", "Sur cette plaque, R1 et R2 sont-elles reliées entre elles ?",
           ["Non : elles n'ont aucune borne en commun et les bornes de la plaque ne sont pas reliées à l'intérieur",
            "Oui : elles sont posées sur la même plaque", "Oui : les bornes d'une même rangée sont reliées"],
           "Chaque borne est un nœud indépendant : sans borne commune ni câble, deux résistances ne sont pas reliées.",
           fig([("R1", "p2", "p3"), ("R2", "p6", "p7")]))]),
    manip("0b", "Deux résistances en série, sans câble entre elles",
      ["Pose R1 = 1 kΩ entre deux bornes voisines.",
       "Pose R2 = 2,2 kΩ pour qu'une de ses pattes tombe sur la même borne qu'une patte de R1 : les deux résistances partagent cette borne, elles sont reliées sans câble.",
       "Relie le + à une borne rouge et le − à une borne noire (les fiches s'empilent sur une borne).",
       "Avec « Voir les nœuds », compte les nœuds : A, B et C, comme sur le schéma."],
      [C("E", "dc-source", ["A", "C"], 10, "E = 10 V"), C("R1", "resistor", ["A", "B"], 1000, "R1 = 1 kΩ"), C("R2", "resistor", ["B", "C"], 2200, "R2 = 2,2 kΩ")],
      d_divider("E", "R1", "R2"),
      [qcm_fig("type", "Ces deux résistances sont-elles en série ou en parallèle ?", [SERIE, PARA, NI],
           "Elles partagent une borne (un nœud) où rien d'autre n'arrive : le même courant les traverse, elles sont en série.",
           fig([("R1", "p1", "p2"), ("R2", "p2", "p3")]))]),
    manip("0c", "En série avec un câble entre deux bornes",
      ["Pose cette fois R1 entre la borne verte et la borne rouge du haut, et R2 entre la borne noire et la borne jaune du bas : elles ne partagent aucune borne.",
       "Relie par un câble la borne verte du haut (patte de R1) à la borne jaune du bas (patte de R2) : ces deux bornes deviennent un seul nœud, B.",
       "Relie le + à la borne rouge du haut et le − à la borne noire du bas.",
       "Fais vérifier : le montage est accepté, exactement comme celui de la manipulation précédente."],
      [C("E", "dc-source", ["A", "C"], 10, "E = 10 V"), C("R1", "resistor", ["A", "B"], 1000, "R1 = 1 kΩ"), C("R2", "resistor", ["B", "C"], 2200, "R2 = 2,2 kΩ")],
      d_divider("E", "R1", "R2"),
      [qcm_fig("type", "Ces deux résistances sont-elles en série ou en parallèle ?", [SERIE, PARA, NI],
           "Le câble relie les deux bornes : elles forment un seul nœud, où seules R1 et R2 arrivent. Elles sont en série.",
           fig([("R1", "p1", "p2"), ("R2", "p7", "p8")], [("p2", "p7", "blue")])),
       qcm("equiv", "Ce montage est-il équivalent à celui de la manipulation 0b (borne partagée) ?",
           ["Oui : un câble entre deux bornes en fait un seul nœud, comme une borne partagée", "Non : le câble ajoute une résistance",
            "Non : il faut que les résistances se touchent"],
           "Seuls les nœuds comptent : borne partagée ou bornes reliées par un câble, c'est le même circuit (avec un câble de plus).")],
      notes=["Le câble entre les deux bornes est voulu ici, pour comparer avec la manipulation 0b."]),
    manip("0d", "Parallèle (1) : les deux mêmes bornes",
      ["Pose R1 = 1 kΩ entre deux bornes, puis R2 = 2,2 kΩ entre les DEUX MÊMES bornes : elle s'empile sur R1.",
       "Les deux résistances partagent leurs deux bornes : elles sont en parallèle, sans aucun câble entre elles.",
       "Relie le + et le −, puis fais vérifier : la vérification contrôle aussi que R1 et R2 partagent bien leurs deux bornes."],
      [C("E", "dc-source", ["A", "B"], 10, "E = 10 V"), C("R1", "resistor", ["A", "B"], 1000, "R1 = 1 kΩ"), C("R2", "resistor", ["A", "B"], 2200, "R2 = 2,2 kΩ")],
      d_parallel2("E", "R1", "R2"),
      [qcm_fig("type", "Ces deux résistances sont-elles en série ou en parallèle ?", [PARA, SERIE, NI],
           "Empilées sur les deux mêmes bornes, leurs pattes arrivent sur les deux mêmes nœuds : elles sont en parallèle.",
           fig([("R1", "p2", "p3"), ("R2", "p2", "p3")]))]),
    manip("0d2", "Parallèle (2) : reliées par des câbles",
      ["Même circuit, autre variante : pose R1 entre deux bornes et R2 entre deux AUTRES bornes (aucune borne commune).",
       "Relie chaque borne de R2 par un câble à une borne de R1 : avec « Voir les nœuds », les couleurs (les nœuds) sont les mêmes qu'en 0d.",
       "Relie le + et le −, puis fais vérifier : la vérification contrôle que R1 et R2 ne partagent aucune borne."],
      [C("E", "dc-source", ["A", "B"], 10, "E = 10 V"), C("R1", "resistor", ["A", "B"], 1000, "R1 = 1 kΩ"), C("R2", "resistor", ["A", "B"], 2200, "R2 = 2,2 kΩ")],
      d_parallel2("E", "R1", "R2"),
      [qcm_fig("type", "Ces deux résistances sont-elles en série ou en parallèle ?", [PARA, SERIE, NI],
           "Chaque patte de R1 est reliée par un câble à une patte de R2 : elles sont entre les deux mêmes nœuds, en parallèle.",
           fig([("R1", "p2", "p3"), ("R2", "p6", "p7")], [("p2", "p6", "blue"), ("p3", "p7", "blue")])),
       qcm("equiv", "Ce montage est-il équivalent à celui de la manipulation 0d (résistances empilées) ?",
           ["Oui : mêmes nœuds, donc même circuit (avec deux câbles de plus)", "Non : les câbles ajoutent une résistance",
            "Non : en parallèle, les résistances doivent se toucher"],
           "Seuls les nœuds comptent : bornes partagées ou bornes reliées par des câbles, c'est le même circuit.")],
      notes=["Les câbles entre les bornes sont voulus ici : c'est la variante « reliées par des câbles »."]),
    manip("0e", "Défi : le diviseur avec le moins de câbles",
      ["Monte le diviseur de tension (E = 10 V, R1 = R2 = 1 kΩ) avec le MOINS DE CÂBLES possible.",
       "Astuce : chaque borne partagée par deux composants économise un câble.",
       "Fais vérifier : ton score (nombre de câbles) et le minimum possible s'affichent.",
       "Allume la source et mesure U2 aux bornes de R2."],
      [C("E", "dc-source", ["A", "C"], 10, "E = 10 V"), C("R1", "resistor", ["A", "B"], 1000, "R1 = 1 kΩ"), C("R2", "resistor", ["B", "C"], 1000, "R2 = 1 kΩ")],
      d_divider("E", "R1", "R2"),
      [meas("u2", "Tension U2 aux bornes de R2", across("R2"), "V"),
       qcm_fig("type", "Ces deux résistances sont-elles en série ou en parallèle ?", [PARA, SERIE, NI],
           "Empilées sur les deux mêmes bornes, leurs pattes arrivent sur les deux mêmes nœuds : elles sont en parallèle.",
           fig([("R1", "p3", "p4"), ("R2", "p3", "p4")]))]),
  ])
L0["showNodes"] = True
def m0(mid):
    return next(m for m in L0["manipulations"] if m["id"] == mid)
m0("0c")["plateLayout"] = {"R1": ["p4", "p3"], "R2": ["p6", "p5"]}
m0("0d")["constraints"] = [{"kind": "share-both", "components": ["R1", "R2"]}]
m0("0d2")["constraints"] = [{"kind": "share-none", "components": ["R1", "R2"]}]
m0("0d2")["plateLayout"] = {"R1": ["p4", "p3"], "R2": ["p6", "p5"]}
m0("0e")["challenge"] = "min-cables"

# Le labo 0 est défini en dernier : ses QCM ne décalent pas le mélange des réponses des labos 1 à 10.
for L in [L0, L1, L2, L3, L4, L5, L6, L7, L8, L9, L10]:
    path = os.path.join(OUT, f"{L['id']}.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(L, f, ensure_ascii=False, indent=2)
    print("écrit", path)
