import type { GreySupplyPart, TopwardPart } from '../engine/bench';
import { useBenchStore } from '../store/benchStore';
import { CadranAnalogique } from './CadranAnalogique';
import { topwardDisplay } from './PartGraphic';

function useOutput(id: string) {
  const sol = useBenchStore((s) => s.sim.solution);
  const vp = sol.nodeVoltage.get(`${id}.+`);
  const vn = sol.nodeVoltage.get(`${id}.−`);
  const u = vp !== undefined && vn !== undefined ? vp - vn : 0;
  const i = Math.max(0, sol.currents.get(id) ?? 0);
  return { u, i, cc: sol.sourceMode.get(id) === 'CC' };
}

export function AlimentationTopward({ part, selected }: { part: TopwardPart; selected: boolean }) {
  const actions = useBenchStore.getState();
  const out = useOutput(part.id);
  const on = part.outputOn;
  const d = topwardDisplay(on ? out.u : 0, on ? out.i : 0);
  return (
    <div className={`device${selected ? ' selected' : ''}`} onClick={() => actions.select({ kind: 'part', id: part.id })} style={{ width: 290 }}>
      <div className="device-title">
        Topward 3303DS <span className="spacer" />
        <span className={`led ${on && !out.cc ? 'led-green' : ''}`} title="Tension constante" /> CV
        <span className={`led ${on && out.cc ? 'led-red' : ''}`} title="Courant constant (limitation)" style={{ marginLeft: 8 }} /> CC
      </div>
      <div className="row">
        <div className="lcd red" style={{ minWidth: 0, flex: 1 }}>
          {d.v}
          <span className="unit">V</span>
        </div>
        <div className="lcd red" style={{ minWidth: 0, flex: 1 }}>
          {d.a}
          <span className="unit">A</span>
        </div>
      </div>
      <span className="muted" style={{ fontSize: 11 }}>
        Afficheur de courant au 1/100 A (10 mA) : pour quelques mA, mesure avec un ampèremètre.
      </span>
      <div className="row">
        <label htmlFor={`${part.id}-v`}>Tension</label>
        <input
          id={`${part.id}-v`}
          type="range"
          min={0}
          max={30}
          step={0.01}
          value={part.voltage}
          onChange={(e) => actions.updatePart(part.id, { voltage: Number(e.target.value) })}
          style={{ flex: 1 }}
        />
        <input
          type="number"
          min={0}
          max={30}
          step={0.1}
          value={part.voltage}
          onChange={(e) => actions.updatePart(part.id, { voltage: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })}
          style={{ width: 70 }}
          aria-label="Consigne de tension (V)"
        />
      </div>
      <div className="row">
        <label htmlFor={`${part.id}-i`}>Limite I</label>
        <input
          id={`${part.id}-i`}
          type="range"
          min={0.01}
          max={3}
          step={0.01}
          value={part.currentLimit}
          onChange={(e) => actions.updatePart(part.id, { currentLimit: Number(e.target.value) })}
          style={{ flex: 1 }}
        />
        <span style={{ width: 70, fontFamily: 'var(--mono)' }}>{part.currentLimit.toFixed(2)} A</span>
      </div>
      <button className={on ? 'active' : 'primary'} onClick={() => actions.setOutput(part.id, !on)}>
        {on ? 'Couper la sortie (OUTPUT OFF)' : 'Allumer la sortie (OUTPUT ON)'}
      </button>
    </div>
  );
}

export function AlimentationGrise({ part, selected }: { part: GreySupplyPart; selected: boolean }) {
  const actions = useBenchStore.getState();
  const out = useOutput(part.id);
  const on = part.outputOn;
  return (
    <div className={`device${selected ? ' selected' : ''}`} onClick={() => actions.select({ kind: 'part', id: part.id })} style={{ width: 280 }}>
      <div className="device-title">Alimentation grise (analogique)</div>
      <div className="row">
        <CadranAnalogique deflection={on ? out.u / 30 : 0} scales={[{ max: 30, divisions: 30, majorEvery: 10, midEvery: 5 }]} width={128} title="V" />
        <CadranAnalogique deflection={on ? out.i : 0} scales={[{ max: 1, divisions: 20, majorEvery: 10, midEvery: 5 }]} width={128} title="A" />
      </div>
      <div className="row">
        <label htmlFor={`${part.id}-v`}>Bouton</label>
        <input
          id={`${part.id}-v`}
          type="range"
          min={0}
          max={30}
          step={0.05}
          value={part.voltage}
          onChange={(e) => actions.updatePart(part.id, { voltage: Number(e.target.value) })}
          style={{ flex: 1 }}
        />
      </div>
      <span className="muted" style={{ fontSize: 11 }}>
        Pas d’affichage précis : mesure la tension avec un multimètre. Courant limité à 1 A.
      </span>
      <button className={on ? 'active' : 'primary'} onClick={() => actions.setOutput(part.id, !on)}>
        {on ? 'Éteindre' : 'Allumer'}
      </button>
    </div>
  );
}
