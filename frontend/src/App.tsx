import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IconActivityHeartbeat, IconAdjustmentsHorizontal, IconArrowRight, IconArrowUpRight, IconCheck, IconChevronDown, IconDatabase, IconFolder, IconStack2, IconX } from '@tabler/icons-react'
import gsap from 'gsap'
import Assistant from './Assistant'
import Home, { RecentProjects } from './Home'
import Inspector from './Inspector'
import Report from './Report'
import { ImportForm, Settings } from './Settings'
import Viewer from './Viewer'
import { format, getConfig, getInspection, getWells, naturalWell, optionsFor, type Config, type ImportedWell, type Inspection, type Mode, type Notes, type Options, type Well } from './api'
import { completedStages, readProject, readProjects, writeProject, type Project, type Stage } from './projects'
import { stages } from './stages'

type DialogName = 'catalog' | 'projects' | 'parameters' | 'import'
const dialogTitles = { catalog: 'Amostras WAID', projects: 'Projetos recentes', parameters: 'Parâmetros do intervalo', import: 'Importar CSV' }

function recordResult(id: string, stamp: string, data: Inspection, previous?: Project): Project {
  const archivedReviews = previous?.archivedReviews ?? []
  return {
    schemaVersion: 1, id, stamp, resultStamp: stamp, data, stage: previous?.stage ?? 0,
    validated: false, reviewed: false, exported: false, notes: {},
    archivedReviews: previous && Object.keys(previous.notes).length ? [...archivedReviews, {
      settings: previous.data.settings, modelRevision: previous.data.model_revision,
      notes: previous.notes, archivedAt: Date.now(),
    }] : archivedReviews,
    updatedAt: Date.now(),
  }
}

export default function App() {
  const [wells, setWells] = useState<Well[]>([])
  const [imports, setImports] = useState<ImportedWell[]>([])
  const [config, setConfig] = useState<Config | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [regionId, setRegionId] = useState<string>()
  const [savedStamp, setSavedStamp] = useState<string>()
  const [conflictId, setConflictId] = useState<string>()
  const [storageFailed, setStorageFailed] = useState(false)
  const [error, setError] = useState('')
  const [catalogError, setCatalogError] = useState('')
  const [catalogBusy, setCatalogBusy] = useState(true)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<DialogName | null>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  const catalog = useRef<AbortController | null>(null)
  const persisted = useRef(new Map<string, string>())
  const saves = useRef(Promise.resolve())

  const project = projects.find((item) => item.id === activeId)
  const data = project?.data
  const step = project?.stage ?? 0
  const done = project ? completedStages(project) : []
  const suggested = done.findIndex((value) => !value)
  const recent = [...projects].sort((a, b) => b.updatedAt - a.updatedAt)
  const importAvailable = imports.length < 6
  const selectedImport = imports.find((well) => well.well_id === data?.well_id)
  const region = data?.regions.find((item) => item.region_id === regionId) ?? data?.regions[0]

  const initialize = useCallback(async () => {
    catalog.current?.abort()
    const current = new AbortController()
    catalog.current = current
    setCatalogBusy(true)
    setCatalogError('')
    void getConfig(current.signal).then(setConfig).catch(() => {})
    try {
      const list = await getWells(current.signal)
      if (current.signal.aborted) return
      if (!list.length) throw new Error('Nenhum recorte WAID está disponível.')
      setWells([...list, naturalWell])
    } catch (reason) {
      if (!current.signal.aborted) setCatalogError((reason as Error).message)
    } finally {
      if (!current.signal.aborted) setCatalogBusy(false)
    }
  }, [])

  useEffect(() => {
    void initialize()
    let active = true
    void readProjects().then((stored) => {
      if (!active) return
      for (const item of stored) persisted.current.set(item.id, item.stamp)
      setProjects((old) => [...old, ...stored.filter((item) => !old.some((p) => p.id === item.id))])
    }).catch(() => { if (active) setStorageFailed(true) })
    return () => { active = false; request.current?.abort(); catalog.current?.abort() }
  }, [initialize])

  useEffect(() => {
    if (!project?.data.waid_revision) return
    let active = true
    saves.current = saves.current.then(async () => {
      const previous = persisted.current.get(project.id)
      if (previous !== project.stamp && !await writeProject(project, previous)) {
        setConflictId(project.id)
        return
      }
      persisted.current.set(project.id, project.stamp)
      if (active) {
        setSavedStamp(project.stamp)
        setStorageFailed(false)
      }
    }).catch(() => { if (active) setStorageFailed(true) })
    return () => { active = false }
  }, [project])

  useLayoutEffect(() => {
    if (!stage.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const context = gsap.context(() => {
      gsap.fromTo('[data-stage-enter]', { opacity: 0.84, y: 4 }, {
        opacity: 1, y: 0, duration: 0.18, stagger: 0.025, ease: 'power3.out', clearProps: 'transform,opacity',
      })
    }, stage)
    return () => context.revert()
  }, [step, activeId])

  useEffect(() => {
    if (dialog && !panel.current?.open) panel.current?.showModal()
    else if (!dialog && panel.current?.open) panel.current?.close()
  }, [dialog])

  async function load(options: Options, imported?: ImportedWell, existingId?: string) {
    request.current?.abort()
    const current = new AbortController()
    request.current = current
    setBusy(true)
    setError('')
    try {
      const result = await getInspection(options, current.signal, imported)
      if (current.signal.aborted) return
      const id = existingId ?? crypto.randomUUID()
      const stamp = crypto.randomUUID()
      const snapshot = { ...result, settings: { ...options, row_count: result.depth.length } }
      setProjects((old) => {
        const previous = old.find((item) => item.id === id)
        const newest = recordResult(id, stamp, snapshot, previous)
        return [newest, ...old.filter((item) => item.id !== id)]
      })
      if (imported && !existingId) setImports((old) => [...old, { ...imported, rows: result.rows }])
      if (!existingId) window.scrollTo(0, 0)
      setActiveId(id)
      setRegionId(undefined)
    } catch (reason) {
      if (!current.signal.aborted) setError((reason as Error).message)
    } finally {
      if (!current.signal.aborted) setBusy(false)
    }
  }

  function changeProject(change: (item: Project) => Partial<Project>) {
    if (!activeId) return
    const stamp = crypto.randomUUID()
    const updatedAt = Date.now()
    setProjects((old) => old.map((item) => item.id !== activeId ? item : { ...item, ...change(item), stamp, updatedAt }))
  }

  async function openProject(item: Project) {
    request.current?.abort()
    const opening = new AbortController()
    request.current = opening
    setBusy(true)
    setError('')
    setRegionId(undefined)
    setDialog(null)
    if (item.data.waid_revision && persisted.current.get(item.id) === item.stamp) {
      try {
        const latest = await readProject(item.id)
        if (opening.signal.aborted) return
        if (latest && latest.stamp !== item.stamp) {
          persisted.current.set(item.id, latest.stamp)
          setProjects((old) => old.map((entry) => entry.id === latest.id ? latest : entry))
        }
      } catch {
        if (!opening.signal.aborted) setStorageFailed(true)
      }
    }
    if (opening.signal.aborted) return
    setBusy(false)
    setActiveId(item.id)
    window.scrollTo(0, 0)
  }

  function goHome() {
    request.current?.abort()
    setBusy(false)
    setError('')
    setActiveId(null)
    setRegionId(undefined)
    window.scrollTo(0, 0)
  }

  function goTo(next: Stage) {
    if (next === step) return
    changeProject(() => ({ stage: next }))
    if (window.scrollY > 0) window.scrollTo(0, 0)
  }

  function analyze(mode: Mode) {
    if (!project || !data) return
    changeProject(() => ({ stage: 1 }))
    void load({ ...data.settings, mode }, selectedImport, project.id)
  }

  function annotate(id: string, note: Notes[string]) {
    changeProject((item) => {
      const notes = { ...item.notes, [id]: note }
      return { notes, exported: false, reviewed: Boolean(item.data.reconstruction && item.data.regions.every((candidate) => notes[candidate.region_id]?.approved)) }
    })
  }

  const saveStatus = !data?.waid_revision ? 'CSV · nesta aba'
    : conflictId === project?.id ? 'Outra aba atualizou este projeto. Suas alterações ficam nesta aba.'
    : storageFailed ? 'Disponível nesta aba'
    : savedStamp === project?.stamp ? 'Salvo neste navegador' : 'Salvando…'

  return <div className="shell">
    <header className="topbar">
      <button type="button" className="brand" onClick={goHome} aria-label="Início do GeoNexo">
        <span className="brand-mark"><IconStack2 size={25} strokeWidth={1.75}/></span><strong>GeoNexo<span>.</span></strong>
      </button>
      <div className="top-controls">
        <button type="button" className="project-switch secondary" title="Projetos recentes" onClick={() => setDialog('projects')}>
          <IconFolder size={18}/><span>{data?.well_name ?? 'Nenhum projeto aberto'}</span><IconChevronDown size={15}/>
        </button>
      </div>
    </header>

    {error && <div className="error-banner app-alert" role="alert">{error}</div>}
    {busy && !data && <div className="loading-bar app-alert" role="status"><IconActivityHeartbeat size={16}/> Abrindo intervalo…</div>}
    {!project || !data ? <Home projects={recent} busy={busy} importAvailable={importAvailable} onImport={() => setDialog('import')} onCatalog={() => setDialog('catalog')} onResume={openProject}/> :
      <>
        <main className="workspace">
          <div className="workspace-heading">
            <div className="workspace-context">
              <h1>{stages[step].heading}</h1>
              {data.waid_revision ? <a className="context-chip" href={`https://github.com/petrobras/waid/tree/${data.waid_revision}`} target="_blank" rel="noreferrer" title="Fonte WAID · CC BY 4.0">
                <IconDatabase size={15}/>Petrobras · WAID<IconArrowUpRight size={13}/>
              </a> : <span className="context-chip"><IconDatabase size={15}/>CSV importado</span>}
              <span className="context-chip"><IconActivityHeartbeat size={16}/><span>DEPTH {format(data.depth[0], 3)}–{format(data.depth.at(-1)!, 3)}</span></span>
            </div>
            <div className="page-actions">
              {busy && <span className="inline-status" role="status"><IconActivityHeartbeat size={16}/>Processando…</span>}
              <button className="secondary settings-button" disabled={busy} onClick={() => setDialog('parameters')}><IconAdjustmentsHorizontal size={19}/>Parâmetros</button>
            </div>
          </div>
          <div ref={stage} className={step === 4 ? 'report-layout' : 'work-grid'}>
            {step === 4 ? <div data-stage-enter><Report data={data} notes={project.notes} history={project.archivedReviews}
              onExport={() => changeProject((item) => item.data === data ? { exported: true } : {})} onAnalyze={() => goTo(1)}/></div> : <>
              <div data-stage-enter className="viewer-column"><Viewer key={`${project.id}:${data.row_start}:${data.depth.length}`} data={data} step={step} region={region} onSelect={setRegionId}/></div>
              <div data-stage-enter className="inspector-column"><Inspector key={project.id} step={step} data={data} busy={busy} region={region} notes={project.notes}
                noteScope={project.resultStamp} onSelect={setRegionId}
                onAnalyze={analyze} onStep={goTo} onNote={annotate} validated={project.validated}
                onValidate={() => changeProject(() => ({ validated: true, stage: 3 }))}
                onReview={() => changeProject(() => ({ reviewed: true }))}/></div>
            </>}
            <div className="provenance">
              <span><IconActivityHeartbeat size={16}/> {data.depth.length} linhas · {data.columns} amostras/linha</span>
              <span className="save-status" role="status">{saveStatus}</span>
            </div>
          </div>
        </main>
        <footer className="workflow-footer">
          <nav className="workflow" aria-label="Etapas da inspeção">
            {stages.map(({ id, icon: Icon, label }) => <button className="step" key={id} aria-current={step === id ? 'step' : undefined} data-complete={done[id]} data-next={id === suggested}
              title={done[id] ? 'Concluída' : id === suggested ? 'Próxima etapa sugerida' : undefined} onClick={() => goTo(id)}>
              <span className="step-icon"><Icon size={20}/></span><strong>{label}</strong>
              {done[id] && <IconCheck className="step-check" size={12} aria-label="Concluída"/>}
            </button>)}
          </nav>
          <Assistant key={project.id} data={data} config={config} region={region}/>
        </footer>
      </>}
    <dialog ref={panel} onClose={() => { if (!panel.current?.open) setDialog(null) }} aria-label={dialog ? dialogTitles[dialog] : undefined}>
      {dialog === 'parameters' && project && data && <Settings options={data.settings} rows={data.rows} onClose={() => setDialog(null)} onApply={(options) => {
        setDialog(null)
        void load(options, selectedImport, project.id)
      }}/>}
      {dialog === 'import' && <ImportForm onClose={() => setDialog(null)} onImport={(well) => {
        setDialog(null)
        void load(optionsFor(well), well)
      }}/>}
      {(dialog === 'catalog' || dialog === 'projects') && <div className="dialog-form">
        <header><h2>{dialogTitles[dialog]}</h2><button type="button" className="icon-button" onClick={() => setDialog(null)} aria-label="Fechar"><IconX size={21}/></button></header>
        {dialog === 'catalog' ? <>
          {catalogBusy && <p role="status">Carregando amostras…</p>}
          {catalogError && <><p role="alert">{catalogError}</p><button className="secondary" onClick={() => void initialize()}>Tentar novamente</button></>}
          <div className="catalog-list">{wells.map((well) => <button type="button" className="secondary catalog-item" key={well.well_id}
            onClick={() => { setDialog(null); void load(optionsFor(well)) }}>
            <IconDatabase size={16}/>{well.well_name}<IconArrowRight size={16}/>
          </button>)}</div>
        </> : <>
          {recent.length ? <RecentProjects projects={recent} onResume={openProject}/> : <p>Você ainda não tem projetos recentes.</p>}
          <div className="dialog-actions">
            <button type="button" className="secondary" onClick={() => setDialog('catalog')}>Amostras WAID</button>
            <button type="button" className="primary" disabled={!importAvailable} onClick={() => setDialog('import')}>Importar CSV</button>
          </div>
        </>}
      </div>}
    </dialog>
  </div>
}
