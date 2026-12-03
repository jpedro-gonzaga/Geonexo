import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IconActivityHeartbeat, IconAdjustmentsHorizontal, IconArrowUpRight, IconChartBar, IconChevronDown, IconCompass, IconDatabase, IconFileAnalytics, IconFileUpload, IconLayersIntersect, IconMapPin, IconShieldCheck, IconStack2 } from '@tabler/icons-react'
import gsap from 'gsap'
import Assistant from './Assistant'
import Inspector from './Inspector'
import Report from './Report'
import { ImportForm, Settings } from './Settings'
import Viewer from './Viewer'
import { format, getConfig, getInspection, getWells, naturalWell, optionsFor, type Config, type ImportedWell, type Inspection, type Mode, type Notes, type Options, type Well } from './api'

const stages = [
  { label: 'Explorar', title: 'Parede do poço', detail: 'Dados e intervalo', icon: IconCompass },
  { label: 'Reconstruir', title: 'Reconstrução acústica', detail: 'Comparação', icon: IconStack2 },
  { label: 'Validar', title: 'Validação da reconstrução', detail: 'Qualidade e métricas', icon: IconChartBar },
  { label: 'Revisar', title: 'Revisão de incertezas', detail: 'Regiões e pareceres', icon: IconShieldCheck },
  { label: 'Relatório', title: 'Relatório de inspeção', detail: 'Resultados e exportação', icon: IconFileAnalytics },
]

const blankNotes: Notes = {}

export default function App() {
  const [wells, setWells] = useState<Well[]>([])
  const [imports, setImports] = useState<ImportedWell[]>([])
  const [config, setConfig] = useState<Config | null>(null)
  const [settings, setSettings] = useState<Options | null>(null)
  const [data, setData] = useState<Inspection | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [step, setStep] = useState(0)
  const [regionId, setRegionId] = useState<string>()
  const [allNotes, setAllNotes] = useState<Record<string, Notes>>({})
  const [dialog, setDialog] = useState<'parameters' | 'import' | null>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  const catalog = useRef<AbortController | null>(null)

  const load = useCallback(async (options: Options, imported?: ImportedWell, nextStep?: number) => {
    request.current?.abort()
    const current = new AbortController()
    request.current = current
    setBusy(true)
    setError('')
    try {
      const result = await getInspection(options, current.signal, imported)
      if (current.signal.aborted) return
      setData(result)
      setSettings({ ...options, row_count: result.depth.length })
      setRegionId(undefined)
      if (nextStep !== undefined) setStep(nextStep)
      if (imported) setImports((old) => old.some((item) => item.well_id === imported.well_id) ? old : [...old, { ...imported, rows: result.rows }])
    } catch (reason) {
      if (!current.signal.aborted) setError((reason as Error).message)
    } finally {
      if (!current.signal.aborted) setBusy(false)
    }
  }, [])

  const initialize = useCallback(async () => {
    catalog.current?.abort()
    const current = new AbortController()
    catalog.current = current
    setBusy(true)
    setError('')
    void getConfig(current.signal).then(setConfig).catch(() => {})
    try {
      const list = await getWells(current.signal)
      if (current.signal.aborted) return
      if (!list.length) throw new Error('O motor respondeu, mas nenhum recorte WAID está disponível.')
      setWells([...list, naturalWell])
      await load(optionsFor(list.find((well) => well.well_id === 'tatu22') ?? list[0]))
    } catch (reason) {
      if (!current.signal.aborted) { setError((reason as Error).message); setBusy(false) }
    }
  }, [load])

  useEffect(() => {
    void initialize()
    return () => { request.current?.abort(); catalog.current?.abort() }
  }, [initialize])

  useLayoutEffect(() => {
    if (!stage.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const context = gsap.context(() => {
      gsap.fromTo('[data-stage-enter]', { opacity: 0, y: 7, scale: 0.995 }, {
        opacity: 1, y: 0, scale: 1, stagger: 0.035, duration: 0.24, ease: 'power3.out', clearProps: 'transform,opacity',
      })
    }, stage)
    return () => context.revert()
  }, [step, Boolean(data)])

  useEffect(() => {
    if (dialog && !panel.current?.open) panel.current?.showModal()
    else if (!dialog && panel.current?.open) panel.current?.close()
  }, [dialog])

  const activeWell = [...wells, ...imports].find((well) => well.well_id === data?.well_id)
  const selectedImport = imports.find((well) => well.well_id === data?.well_id)
  const region = data?.regions.find((item) => item.region_id === regionId) ?? data?.regions[0]
  const noteKey = data && JSON.stringify([data.well_id, data.row_start, data.depth.length, data.mode, data.settings.mask_type, data.settings.mask_fraction, data.settings.seed, data.settings.threshold])
  const notes = (noteKey && allNotes[noteKey]) || blankNotes
  const subtitle = data?.waid_revision ? 'Petrobras WAID' : data ? 'CSV de sessão' : 'Inspeção geoacústica'

  function analyze(mode: Mode) {
    if (settings) {
      setStep(1)
      void load({ ...settings, mode }, selectedImport)
    }
  }

  return <div className="shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><IconLayersIntersect size={26} strokeWidth={1.65}/></div><strong>GeoNexo<span>.</span></strong></div>
      <span className="product-line">Inspeção geoacústica</span>
      <div className="top-controls">
        <label className="well-select"><IconDatabase size={18}/><select aria-label="Selecionar poço" disabled={busy || (!wells.length && !imports.length)} value={data?.well_id ?? ''} onChange={(e) => {
          const well = [...wells, ...imports].find((item) => item.well_id === e.target.value)
          if (well) void load(optionsFor(well), imports.find((item) => item.well_id === well.well_id), 0)
        }}>
          {!data && <option value="">Selecionar poço</option>}
          {wells.map((well) => <option key={well.well_id} value={well.well_id}>{well.well_name}</option>)}
          {imports.map((well) => <option key={well.well_id} value={well.well_id}>{well.well_name} · CSV</option>)}
        </select><IconChevronDown size={15}/></label>
        <button className="icon-button import-button" title="Importar CSV" aria-label="Importar CSV" disabled={busy || imports.length >= 6} onClick={() => setDialog('import')}><IconFileUpload size={19}/></button>
      </div>
      <div className="connection"><i data-online={!!data}/><span>{data ? 'Sessão local' : 'Motor GeoNexo'}</span></div>
    </header>

    <main className="workspace">
      <div className="page-heading">
        <div><div className="context"><IconMapPin size={15}/>{subtitle}{data && <><span className="context-dot"/> {data.well_name}</>}</div>
          <h1>{stages[step].title}</h1>
          <p>{step === 0 ? 'Explore o perfil acústico e localize regiões para inspeção.' : step === 1 ? 'Compare a entrada com os resultados do motor científico.' : step === 2 ? 'Compare os métodos no mesmo conjunto de valores ocultados.' : step === 3 ? 'Inspecione os trechos sinalizados e registre a sua decisão.' : 'Exporte o recorte, os parâmetros e as decisões da sessão.'}</p>
        </div>
        {data && <div className="page-actions">
          {busy && <span className="inline-status" role="status"><IconActivityHeartbeat size={16}/> Processando…</span>}
          <button className="secondary settings-button" disabled={busy} onClick={() => setDialog('parameters')}><IconAdjustmentsHorizontal size={19}/>Parâmetros</button>
        </div>}
      </div>
      {error && <div className="error-banner" role="alert">{error}{!data && <button className="secondary" onClick={() => void initialize()}>Tentar novamente</button>}</div>}
      {busy && !data && <div className="loading-bar" role="status"><IconActivityHeartbeat size={16}/> Carregando amostras WAID…</div>}
      {data ? <div ref={stage} className={step === 4 ? 'report-layout' : 'work-grid'}>
        {step === 4 ? <div data-stage-enter><Report data={data} notes={notes}/></div> : <>
          <div data-stage-enter className="viewer-column"><Viewer key={`${data.well_id}:${data.row_start}:${data.depth.length}`} data={data} step={step} region={region} onSelect={setRegionId}/></div>
          <div data-stage-enter className="inspector-column"><Inspector key={`${data.well_id}:${data.row_start}`} step={step} data={data} busy={busy} region={region} notes={notes} noteScope={noteKey ?? ''} onSelect={setRegionId}
            onAnalyze={analyze} onStep={setStep} onNote={(id, note) => {
              if (noteKey) setAllNotes((old) => ({ ...old, [noteKey]: { ...old[noteKey], [id]: note } }))
            }}/></div>
        </>}
        <div className="provenance">
          <span><IconActivityHeartbeat size={16}/> {data.depth.length} linhas · {data.columns} amostras/linha</span>
          <span>DEPTH {format(data.depth[0], 3)}–{format(data.depth.at(-1)!, 3)}</span>
          {data.waid_revision && <a href={`https://github.com/petrobras/waid/tree/${data.waid_revision}`} target="_blank" rel="noreferrer">Fonte WAID · CC BY 4.0<IconArrowUpRight size={15}/></a>}
        </div>
      </div> : <div className="card empty-view"><IconLayersIntersect size={38}/><p>{busy ? 'Preparando o visualizador' : 'Visualizador aguardando dados'}</p></div>}
    </main>

    <footer className="workflow-footer">
      <nav className="workflow" aria-label="Etapas da inspeção">
        {stages.map(({ icon: Icon, label, detail }, index) => <button key={label} className="step" aria-current={step === index ? 'step' : undefined}
          disabled={!data} onClick={() => setStep(index)}>
          <span className="step-icon"><Icon size={20}/></span><span><strong>{label}</strong><small>{detail}</small></span>
        </button>)}
      </nav>
      <Assistant key={data?.well_id ?? 'catalog'} data={data} config={config} region={region}/>
    </footer>

    <dialog ref={panel} onClose={() => setDialog(null)} aria-label={dialog === 'import' ? 'Importar CSV' : 'Parâmetros do intervalo'}>
      {dialog === 'parameters' && settings && activeWell && <Settings options={settings} rows={activeWell.rows} onClose={() => setDialog(null)} onApply={(options) => {
        setDialog(null)
        void load(options, selectedImport)
      }}/>}
      {dialog === 'import' && <ImportForm onClose={() => setDialog(null)} onImport={(well) => {
        setDialog(null)
        void load(optionsFor(well), well, 0)
      }}/>}
    </dialog>
  </div>
}
