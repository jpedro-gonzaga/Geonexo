import { useState } from 'react'
import { IconArrowRight, IconChartBar, IconCheck, IconClipboardText, IconRadar, IconScan, IconSparkles, IconStack2 } from '@tabler/icons-react'
import { format, type Inspection, type Mode, type Notes, type Region } from './api'

export const regionTitle = { missing: 'Lacuna na entrada', abstained: 'Em aberto após limiar', local_deviation: 'Desvio local' }

function RegionList({ data, selected, onSelect }: { data: Inspection; selected?: Region; onSelect: (id: string) => void }) {
  if (!data.regions.length) return <p className="muted">Nenhuma região candidata neste intervalo.</p>
  return <div className="region-list" aria-label="Regiões candidatas">
    {data.regions.map((region) => <button key={region.region_id} className="region-row" aria-pressed={selected?.region_id === region.region_id} onClick={() => onSelect(region.region_id)}>
      <span className={`region-tag ${region.category}`}>{region.label}</span>
      <span><strong>{regionTitle[region.category]}</strong><small>{format(region.depth_from, 4)} – {format(region.depth_to, 4)}</small></span>
      <IconArrowRight size={16}/>
    </button>)}
  </div>
}

function ReviewNote({ note, onSave }: { note?: Notes[string]; onSave: (note: Notes[string]) => void }) {
  const [draft, setDraft] = useState(note?.text ?? '')
  const [saved, setSaved] = useState(false)
  return <div className="review-note">
    <label>Anotação <textarea maxLength={1500} value={draft} onChange={(e) => { setDraft(e.target.value); setSaved(false) }} placeholder="Registre sua observação…"/></label>
    <div className="note-actions">
      <button className="secondary" onClick={() => { onSave({ text: draft.trim(), approved: !!note?.approved }); setSaved(true) }}>Salvar anotação</button>
      <button className={note?.approved ? 'secondary' : 'primary'} onClick={() => onSave({ text: draft.trim(), approved: !note?.approved })}>
        <IconCheck size={17}/>{note?.approved ? 'Reabrir' : 'Marcar revisada'}
      </button>
    </div>
    {saved && <span className="saved" role="status">Anotação salva.</span>}
  </div>
}

type Props = {
  step: number; data: Inspection; busy: boolean; region?: Region; notes: Notes; noteScope: string
  onSelect: (id: string) => void; onAnalyze: (mode: Mode) => void
  onStep: (step: number) => void; onNote: (id: string, note: Notes[string]) => void
}

export default function Inspector({ step, data, busy, region, notes, noteScope, onSelect, onAnalyze, onStep, onNote }: Props) {
  const [method, setMethod] = useState<Mode | null>(null)
  const hasNatural = data.natural_missing_mask.some((row) => row.some(Boolean))
  const selectedMethod = method ?? (hasNatural ? 'natural' : 'lab')
  const originalMeasured = data.original.reduce((total, row) => total + row.filter((value) => value !== null).length, 0)
  const title = ['Contexto do intervalo', 'Reconstrução acústica', 'Evidências', 'Regiões candidatas'][step]
  const Icon = [IconRadar, IconStack2, IconChartBar, IconScan][step]

  return <aside className="card inspector" aria-label={title}>
    <header className="inspector-head"><div className="icon-box"><Icon size={20}/></div><div><h2>{title}</h2>
      <p>{step === 0 ? data.well_name : step === 1 ? 'CPU · CNN v1 e OpenCV' : step === 2 ? 'Métricas com referência conhecida' : `${data.regions.length} no intervalo`}</p></div></header>

    {step === 0 && <>
      <div className="readings"><div><span>Amostras medidas</span><strong>{format(originalMeasured, 0)}</strong></div>
        <div><span>Lacunas naturais</span><strong>{format(data.counts.total - originalMeasured, 0)}</strong></div></div>
      <div className="inspector-section"><div className="section-label"><IconScan size={17}/><h3>Regiões do intervalo</h3></div>
        <RegionList data={data} selected={region} onSelect={onSelect}/></div>
      {originalMeasured === 0 && <p className="muted">Amplie ou mude o intervalo para incluir medições antes de reconstruir.</p>}
      <button className="primary stretch" disabled={busy || originalMeasured === 0} onClick={() => onAnalyze(hasNatural ? 'natural' : 'lab')}><IconSparkles size={19}/>Executar reconstrução<IconArrowRight className="push" size={18}/></button>
    </>}

    {step === 1 && <>
      <label className="form-field">Modo de análise
        <select value={selectedMethod} onChange={(e) => setMethod(e.target.value as Mode)}>
          <option value="lab">Validação com máscara simulada</option><option value="natural" disabled={!hasNatural}>Reconstruir lacunas naturais</option>
        </select>
      </label>
      <p className="muted">{selectedMethod === 'natural' ? 'Aplique a reconstrução aos valores ausentes no recorte publicado ou importado.' : 'O motor oculta valores medidos e compara CNN v1 e OpenCV com a referência do mesmo recorte.'}</p>
      {data.reconstruction && <div className="readings"><div><span>Preenchidas</span><strong>{format(data.counts.accepted, 0)}</strong></div>
        <div><span>Em aberto</span><strong>{format(data.counts.open, 0)}</strong></div></div>}
      <button className="primary stretch" disabled={busy || originalMeasured === 0} onClick={() => onAnalyze(selectedMethod)}><IconSparkles size={19}/>{data.reconstruction ? 'Executar novamente' : 'Executar reconstrução'}</button>
      {data.reconstruction && <button className="secondary stretch" onClick={() => onStep(2)}>Ver validação<IconArrowRight size={18}/></button>}
    </>}

    {step === 2 && <>
      {data.metrics ? <div className="inspector-section">
        <p className="muted">Erros nos {format(data.metrics.model.pixels, 0)} valores ocultados artificialmente, antes da abstenção.</p>
        <table className="metrics"><thead><tr><th>Método</th><th>MAE</th><th>RMSE</th></tr></thead><tbody>
          <tr><th>OpenCV</th><td>{format(data.metrics.baseline.mae, 4)}</td><td>{format(data.metrics.baseline.rmse, 4)}</td></tr>
          <tr><th>CNN v1</th><td>{format(data.metrics.model.mae, 4)}</td><td>{format(data.metrics.model.rmse, 4)}</td></tr>
        </tbody></table>
      </div> : <p className="muted">{data.mode === 'natural' ? 'A lacuna natural não tem valores de referência para calcular erro.' : 'Execute uma análise com máscara simulada para comparar erros.'}</p>}
      {data.latency_ms !== null && <div className="readings"><div><span>{data.mode === 'lab' ? 'Cobertura da máscara' : 'Cobertura da lacuna'}</span><strong>{format(data.counts.coverage_gap_percent ?? 0, 1)}%</strong></div>
        <div><span>Inferência</span><strong>{format(data.latency_ms, 0)} ms</strong></div></div>}
      <button className="primary stretch" onClick={() => onStep(data.reconstruction ? 3 : 1)}>{data.reconstruction ? 'Revisar regiões' : 'Ir para reconstrução'}<IconArrowRight size={18}/></button>
    </>}

    {step === 3 && <>
      {data.uncertainty && <div className="heat-key"><span>Divergência</span><i/><span>Maior</span></div>}
      <RegionList data={data} selected={region} onSelect={onSelect}/>
      {region && <div className="inspector-section"><div className="section-label"><IconClipboardText size={17}/><h3>{region.label} · {regionTitle[region.category]}</h3></div>
        <ReviewNote key={`${noteScope}:${region.region_id}`} note={notes[region.region_id]} onSave={(note) => onNote(region.region_id, note)}/></div>}
    </>}
  </aside>
}
