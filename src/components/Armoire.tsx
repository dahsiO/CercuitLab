import { useState, type DragEvent, type ReactNode } from 'react';
import { PART_SPECS, RESISTOR_VALUES, type PartType } from '../engine/catalog';
import { useBenchStore } from '../store/benchStore';
import { currentLab, useExperimentStore } from '../store/experimentStore';
import { useUiStore } from '../store/uiStore';
import { ResistorIcon } from './ResistorBody';

export const DRAG_MIME = 'application/x-circuitlab';

export interface DragPayload {
  type: PartType;
  nominal?: number;
}

function onDragStart(e: DragEvent, payload: DragPayload) {
  e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
  e.dataTransfer.effectAllowed = 'copy';
}

function Drawer({ title, children, initiallyOpen = true }: { title: string; children: ReactNode; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <div className="drawer">
      <button className="drawer-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{title}</span>
        <span className="handle" aria-hidden="true" />
      </button>
      {open && <div className="drawer-body">{children}</div>}
    </div>
  );
}

function Item({ type, suggested, label }: { type: PartType; suggested: boolean; label?: string }) {
  const openCard = useUiStore((s) => s.openCard);
  const addPart = useBenchStore((s) => s.addPart);
  return (
    <div
      className={`item${suggested ? ' suggested' : ''}`}
      draggable
      onDragStart={(e) => onDragStart(e, { type })}
      onDoubleClick={() => addPart(type, 250 + Math.round(Math.random() * 30) * 10, 200 + Math.round(Math.random() * 20) * 10)}
      title="Glisse sur la paillasse (ou double-clic)"
    >
      <span className="name">{label ?? PART_SPECS[type].name}</span>
      <button
        className="info small"
        onClick={(e) => {
          e.stopPropagation();
          openCard(type);
        }}
        aria-label={`Carte d'identité : ${PART_SPECS[type].name}`}
        title="Carte d'identité"
      >
        i
      </button>
    </div>
  );
}

export function Armoire() {
  useExperimentStore((s) => s.labId);
  const equipment = new Set(currentLab()?.equipment ?? []);
  const addPart = useBenchStore((s) => s.addPart);
  const openCard = useUiStore((s) => s.openCard);
  const setPoster = useUiStore((s) => s.setColorPoster);
  const s = (t: PartType) => equipment.has(t);

  return (
    <aside className="armoire" aria-label="Armoire de laboratoire">
      <h2>Armoire</h2>
      <p className="muted" style={{ fontSize: 12, margin: '0 4px 8px' }}>
        Matériel gratuit et illimité. Glisse un élément sur la paillasse. Le liseré orange signale le matériel conseillé.
      </p>
      <Drawer title="Sources">
        <Item type="topward" suggested={s('topward')} />
        <Item type="grey-supply" suggested={s('grey-supply')} />
        <Item type="battery" suggested={s('battery')} label="Pile LR20 (bornier)" />
      </Drawer>
      <Drawer title="Résistances">
        <div className="row" style={{ justifyContent: 'space-between', padding: '0 2px' }}>
          <button className="small" onClick={() => setPoster(true)} title="Tableau du code couleur (affiche du labo)">
            Code couleur
          </button>
          <button className="info small" onClick={() => openCard('resistor')} title="Carte d'identité" aria-label="Carte d'identité : résistance">
            i
          </button>
        </div>
        <div className="resistor-grid">
          {RESISTOR_VALUES.map((v) => (
            <div
              key={v}
              className={`item${s('resistor') ? ' suggested' : ''}`}
              draggable
              onDragStart={(e) => onDragStart(e, { type: 'resistor', nominal: v })}
              onDoubleClick={() => addPart('resistor', 250 + Math.round(Math.random() * 30) * 10, 200 + Math.round(Math.random() * 20) * 10, { nominal: v })}
              title="Résistance (lis son code couleur)"
            >
              <ResistorIcon ohms={v} />
            </div>
          ))}
        </div>
      </Drawer>
      <Drawer title="Résistances variables">
        <Item type="pot55" suggested={s('pot55')} />
        <Item type="pot2k2" suggested={s('pot2k2')} />
        <Item type="rheostat" suggested={s('rheostat')} />
      </Drawer>
      <Drawer title="Composants">
        <Item type="bulb" suggested={s('bulb')} />
        <Item type="switch" suggested={s('switch')} />
        <Item type="bornier" suggested={s('bornier')} />
        <Item type="plaque" suggested={s('plaque') || s('resistor')} />
      </Drawer>
      <Drawer title="Appareils de mesure">
        <Item type="fluke" suggested={s('fluke')} />
        <Item type="wavetek" suggested={s('wavetek')} />
        <Item type="avometer" suggested={s('avometer')} />
        <Item type="analog-voltmeter" suggested={s('analog-voltmeter')} />
        <Item type="pekly" suggested={s('pekly')} />
      </Drawer>
    </aside>
  );
}
