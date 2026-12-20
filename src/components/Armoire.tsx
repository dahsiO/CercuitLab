import { useState, type DragEvent, type ReactNode } from 'react';
import { PART_SPECS, RESISTOR_VALUES, type PartType } from '../engine/catalog';
import { useAssistStore } from '../store/assistStore';
import { useBenchStore } from '../store/benchStore';
import { manipEquipment, resistorTooltip } from '../engine/equipment';
import { isRealistic } from '../store/benchStore';
import { useCompetenceStore } from '../store/competenceStore';
import { currentLab, currentManip, useExperimentStore } from '../store/experimentStore';
import { useUiStore } from '../store/uiStore';
import { ResistorIcon } from './ResistorBody';
import { dropPoint } from './benchView';

/** Ajoute la pièce au centre de la vue ; au toucher, referme le tiroir pour voir la paillasse. */
function addAtCenter(type: PartType, opts?: { nominal: number }) {
  const { x, y } = dropPoint();
  const bench = useBenchStore.getState();
  bench.snapPart(bench.addPart(type, x, y, opts));
  useUiStore.getState().setDrawer(null);
}

/** Dernier type de pointeur utilisé sur l'armoire (souris, doigt, stylet). */
let lastPointer = 'mouse';
/** Au toucher (pas de glisser-déposer HTML5) : un tap sur un élément le pose sur la paillasse. */
const tapToAdd = (add: () => void) => ({
  onPointerUp: (e: { pointerType: string }) => {
    lastPointer = e.pointerType;
  },
  onClick: () => {
    if (lastPointer === 'touch' || lastPointer === 'pen') add();
  },
});

export const DRAG_MIME = 'application/x-circuitlab';

export interface DragPayload {
  type: PartType;
  nominal?: number;
}

function onDragStart(e: DragEvent, payload: DragPayload) {
  e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
  e.dataTransfer.effectAllowed = 'copy';
}

/** Matériel à prendre dans l'armoire, désigné par l'aide au montage. */
function useAssistTarget(): DragPayload | null {
  const placing = (s: ReturnType<typeof useAssistStore.getState>) => {
    const st = (s.mode === 'step' && !s.stepDone) || s.mode === 'auto' ? s.step : null;
    return st?.kind === 'place' ? st.part : null;
  };
  const type = useAssistStore((s) => placing(s)?.type ?? null);
  const nominal = useAssistStore((s) => placing(s)?.nominal);
  return type ? { type, nominal } : null;
}

function Drawer({ title, children, initiallyOpen = true, types = [] }: { title: string; children: ReactNode; initiallyOpen?: boolean; types?: PartType[] }) {
  const [userOpen, setOpen] = useState(initiallyOpen);
  const target = useAssistTarget();
  const open = userOpen || (target !== null && types.includes(target.type));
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
  const target = useAssistTarget();
  return (
    <div
      className={`item${suggested ? ' suggested' : ''}${target?.type === type ? ' assist-target' : ''}`}
      draggable
      onDragStart={(e) => onDragStart(e, { type })}
      onDoubleClick={() => addAtCenter(type)}
      {...tapToAdd(() => addAtCenter(type))}
      title="Glisse sur la paillasse (ou double-clic, ou tap au toucher)"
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
  useExperimentStore((s) => s.manipIndex);
  useCompetenceStore((s) => s.realistic);
  const showValues = useCompetenceStore((s) => s.showValues) && !isRealistic();
  const lab = currentLab();
  // Liseré « conseillé » : seulement le matériel que la manipulation en cours utilise vraiment.
  const needed = lab ? manipEquipment(lab, currentManip()) : { types: new Set<PartType>(), resistors: new Set<number>() };
  const openCard = useUiStore((s) => s.openCard);
  const setPoster = useUiStore((s) => s.setColorPoster);
  const s = (t: PartType) => needed.types.has(t);
  const target = useAssistTarget();

  return (
    <aside className="armoire" aria-label="Armoire de laboratoire">
      <h2>Armoire</h2>
      <p className="muted" style={{ fontSize: 12, margin: '0 4px 8px' }}>
        Matériel gratuit et illimité. Glisse un élément sur la paillasse. Le liseré orange signale le matériel conseillé.
      </p>
      <Drawer title="Sources" types={['topward', 'grey-supply', 'battery']}>
        <Item type="topward" suggested={s('topward')} />
        <Item type="grey-supply" suggested={s('grey-supply')} />
        <Item type="battery" suggested={s('battery')} label="Pile LR20 (bornier)" />
      </Drawer>
      <Drawer title="Résistances" types={['resistor']}>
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
              className={`item${needed.resistors.has(v) ? ' suggested' : ''}${target?.type === 'resistor' && target.nominal === v ? ' assist-target' : ''}`}
              draggable
              onDragStart={(e) => onDragStart(e, { type: 'resistor', nominal: v })}
              onDoubleClick={() => addAtCenter('resistor', { nominal: v })}
              {...tapToAdd(() => addAtCenter('resistor', { nominal: v }))}
              title={showValues ? resistorTooltip(v) : 'Résistance (lis son code couleur)'}
            >
              <ResistorIcon ohms={v} />
            </div>
          ))}
        </div>
      </Drawer>
      <Drawer title="Résistances variables" types={['pot55', 'pot2k2', 'rheostat']}>
        <Item type="pot55" suggested={s('pot55')} />
        <Item type="pot2k2" suggested={s('pot2k2')} />
        <Item type="rheostat" suggested={s('rheostat')} />
      </Drawer>
      <Drawer title="Composants" types={['bulb', 'switch', 'bornier', 'plaque']}>
        <Item type="bulb" suggested={s('bulb')} />
        <Item type="switch" suggested={s('switch')} />
        <Item type="bornier" suggested={s('bornier')} />
        <Item type="plaque" suggested={s('plaque')} />
      </Drawer>
      <Drawer title="Appareils de mesure" types={['fluke', 'wavetek', 'avometer', 'analog-voltmeter', 'pekly']}>
        <Item type="fluke" suggested={s('fluke')} />
        <Item type="wavetek" suggested={s('wavetek')} />
        <Item type="avometer" suggested={s('avometer')} />
        <Item type="analog-voltmeter" suggested={s('analog-voltmeter')} />
        <Item type="pekly" suggested={s('pekly')} />
      </Drawer>
    </aside>
  );
}
