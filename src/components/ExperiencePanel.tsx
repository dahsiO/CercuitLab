import { TRAINING_LAB_ID } from '../engine/trainingLab';
import { useBenchStore } from '../store/benchStore';
import { useCompetenceStore } from '../store/competenceStore';
import { currentLab, useExperimentStore } from '../store/experimentStore';
import { confirmDialog } from '../store/confirmStore';
import { useUiStore } from '../store/uiStore';
import { AideMontage } from './AideMontage';
import { CarnetLabo } from './CarnetLabo';
import { Competences } from './Competences';
import { useMemo } from 'react';
import type { Schema as SchemaT } from '../engine/experiment';
import { nodeColor, schemaNodeOrder } from '../engine/nodes';
import { Schema } from './Schema';
import { setpointText, sourceSetpoints } from '../engine/equipment';
import { whyTopicsFor } from '../content/why';
import { WhyButton } from './Why';
import { PredictionCard } from './Prediction';

/** Schéma de l'énoncé, avec les nœuds en couleur (« Voir les nœuds », survol d'une borne de la paillasse). */
function SchemaWithNodes({ schema, showByDefault }: { schema: SchemaT; showByDefault: boolean }) {
  const pref = useUiStore((s) => s.showNodes);
  const hover = useUiStore((s) => s.hover);
  const show = pref ?? showByDefault;
  const colorOf = useMemo(() => nodeColor(schema), [schema]);
  const colors = useMemo(() => (show ? new Map(schemaNodeOrder(schema).map((n) => [n, colorOf(n)])) : undefined), [show, schema, colorOf]);
  const focus = hover?.node ? { node: hover.node, color: colorOf(hover.node) } : null;
  return <Schema schema={schema} overlay={{ colors, focus }} />;
}

function Enonce() {
  const manipIndex = useExperimentStore((s) => s.manipIndex);
  const setManip = useExperimentStore((s) => s.setManip);
  const verify = useExperimentStore((s) => s.verify);
  const restartManip = useExperimentStore((s) => s.restartManip);
  const lastVerification = useExperimentStore((s) => s.lastVerification);
  const verifiedSignature = useExperimentStore((s) => s.verifiedSignature);
  const signature = useBenchStore((s) => s.signature);
  const completed = useCompetenceStore((s) => s.labs);
  const setTab = useUiStore((s) => s.setTab);
  const lab = currentLab();
  if (!lab) return null;
  const manip = lab.manipulations[manipIndex];
  const verified = verifiedSignature !== null && verifiedSignature === signature;
  const done = new Set(completed[lab.id]?.completed ?? []);

  return (
    <div>
      <details className="card" open={manipIndex === 0}>
        <summary style={{ cursor: 'pointer', fontWeight: 650 }}>
          {lab.id === TRAINING_LAB_ID ? lab.title : `Labo ${lab.number} — ${lab.title}`} : objectifs
        </summary>
        <ul>
          {lab.objectives.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
      </details>

      <nav className="manip-nav" aria-label="Manipulations">
        {lab.manipulations.map((m, i) => (
          <button key={m.id} className={`small${i === manipIndex ? ' active' : ''}${done.has(m.id) ? ' done' : ''}`} onClick={() => setManip(i)} title={m.title}>
            {lab.id === TRAINING_LAB_ID ? 'Circuit' : m.id}
          </button>
        ))}
      </nav>

      {manip && (
        <>
          <div className="card">
            <h3>
              {lab.id === TRAINING_LAB_ID ? manip.title : `${manip.id} · ${manip.title}`}
            </h3>
            {manip.schema.drawing && <SchemaWithNodes schema={manip.schema} showByDefault={lab.showNodes === true} />}
            <ol>
              {manip.instructions.map((ins) => (
                <li key={ins}>
                  {ins}
                  {whyTopicsFor(ins).map((id) => (
                    <WhyButton key={id} id={id} />
                  ))}
                </li>
              ))}
            </ol>
            {(() => {
              // Dépannage : la source arrive déjà réglée.
              const text = manip.initialBench ? null : setpointText(sourceSetpoints(manip));
              return text ? (
                <div className="setpoint" role="note">
                  <span aria-hidden="true">⚡</span> {text}
                </div>
              ) : null;
            })()}
            {manip.notes && (
              <div className="muted" style={{ fontSize: 12.5 }}>
                <b>Notes :</b>
                <ul>
                  {manip.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <PredictionCard labId={lab.id} manipId={manip.id} />

          <AideMontage lab={lab} manip={manip} />

          {manip.requiresVerification ? (
            <div className="card">
              <h3>Vérification du montage</h3>
              <p className="muted" style={{ margin: '0 0 8px', fontSize: 12.5 }}>
                Obligatoire avant d’allumer la source, comme au labo. Les appareils de mesure sont ignorés : seule la topologie du circuit compte.
              </p>
              <button className="primary" onClick={verify} disabled={verified}>
                {verified ? 'Montage vérifié ✓' : 'Faire vérifier le montage'}
              </button>
              {lastVerification && (
                <div className={`verify-result ${lastVerification.ok ? 'ok' : 'ko'}`} aria-live="polite">
                  <ul>
                    {lastVerification.messages.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="card muted" style={{ fontSize: 12.5 }}>
              Pas de vérification demandée pour cette manipulation : tu peux allumer les sources quand ton montage est prêt.
            </div>
          )}
          <button
            className="small"
            style={{ width: '100%', marginBottom: 8 }}
            onClick={() =>
              void confirmDialog({
                title: 'Recommencer la manipulation ?',
                message: 'La paillasse sera vidée et les réponses de cette manipulation effacées du carnet. Les compétences déjà obtenues sont conservées.',
                confirmLabel: 'Recommencer',
                danger: true,
              }).then((ok) => ok && restartManip())
            }
          >
            ↺ Recommencer la manipulation
          </button>
          {manip.questions.length > 0 && (
            <button onClick={() => setTab('carnet')} style={{ width: '100%' }}>
              Ouvrir le carnet de labo ({manip.questions.length} question{manip.questions.length > 1 ? 's' : ''}) →
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function ExperiencePanel() {
  const tab = useUiStore((s) => s.tab);
  const setTab = useUiStore((s) => s.setTab);
  return (
    <aside className="exp-panel" aria-label="Expérience">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'enonce'} className={tab === 'enonce' ? 'on' : ''} onClick={() => setTab('enonce')}>
          Énoncé
        </button>
        <button role="tab" aria-selected={tab === 'carnet'} className={tab === 'carnet' ? 'on' : ''} onClick={() => setTab('carnet')}>
          Carnet de labo
        </button>
        <button role="tab" aria-selected={tab === 'competences'} className={tab === 'competences' ? 'on' : ''} onClick={() => setTab('competences')}>
          Compétences
        </button>
      </div>
      <div className="exp-body">
        {tab === 'enonce' && <Enonce />}
        {tab === 'carnet' && <CarnetLabo />}
        {tab === 'competences' && <Competences />}
      </div>
    </aside>
  );
}
