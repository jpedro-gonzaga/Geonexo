import { useLayoutEffect, useRef } from 'react'
import { IconArrowRight, IconChevronRight, IconDatabase, IconFileUpload, IconFolderOpen, IconHistory, IconRoute } from '@tabler/icons-react'
import { contrastRange, paint } from './acoustics'
import { completedStages, type Project } from './projects'
import { stages } from './stages'

const phases = [
  { art: 'explorar', description: 'Inspecione o perfil acústico e encontre regiões de interesse.' },
  { art: 'reconstruir', description: 'Estime os trechos ausentes e compare o resultado com a entrada.' },
  { art: 'validar', description: 'Confira a cobertura e, com referência, o erro da reconstrução.' },
  { art: 'revisar', description: 'Examine as regiões sinalizadas e registre suas observações.' },
  { art: 'relatorio', description: 'Exporte os resultados, as métricas disponíveis e as anotações.' },
] as const

function Preview({ project }: { project: Project }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const values = project.data.original
  useLayoutEffect(() => {
    if (canvas.current) paint(canvas.current, values, contrastRange(values))
  }, [values])
  return <canvas className="recent-preview" ref={canvas} aria-hidden="true"/>
}

export function RecentProjects({ projects, onResume }: { projects: Project[]; onResume: (project: Project) => void }) {
  return <div className="recent-grid">
    {projects.map((project) => {
      const completed = completedStages(project).filter(Boolean).length
      const percentage = Math.round(100 * completed / stages.length)
      return <button type="button" className="recent-card tactile" key={project.id} onClick={() => onResume(project)}>
        <Preview project={project}/>
        <span className="recent-info">
          <strong>{project.data.well_name}</strong>
          <small>{project.data.waid_revision ? 'Petrobras · WAID' : 'CSV · nesta aba'} <span>· {stages[project.stage].label}</span></small>
          <span className="recent-progress">
            <progress value={percentage} max={100} aria-label="Etapas concluídas"/>
            <small>{percentage}%</small>
          </span>
        </span>
        <IconChevronRight size={17}/>
      </button>
    })}
  </div>
}

export default function Home({ projects, busy, importAvailable, onImport, onCatalog, onResume, onShowProjects }: {
  projects: Project[]; busy: boolean; importAvailable: boolean; onImport: () => void; onCatalog: () => void
  onResume: (project: Project) => void; onShowProjects: () => void
}) {
  return <main className="home">
    <div className="home-intro">
      <picture className="home-background" aria-hidden="true">
        <source media="(max-width: 650px)" srcSet="/images/fundo-home-680.webp"/>
        <img src="/images/fundo-home-1672.webp" alt="" width="1672" height="941" fetchPriority="high"/>
      </picture>
      <div className="home-inner">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="hero-copy">
            <div className="hero-intro" data-entrance="intro">
              <div className="hero-rule"/>
              <h1 id="home-title">Inicie sua análise</h1>
              <p>Explore imagens acústicas e revise as regiões do poço.</p>
            </div>
            <div className="home-actions">
              <article className="home-action tactile">
                <div className="home-action-icon"><IconFileUpload size={25} stroke={1.65}/></div>
                <h2>Nova análise</h2>
                <div className="home-action-controls">
                  <button className="primary" onClick={onImport} disabled={busy || !importAvailable}>Importar CSV<IconArrowRight size={17}/></button>
                  <button className="quiet" onClick={onCatalog} disabled={busy}><IconDatabase size={15}/>Amostras WAID</button>
                </div>
                {!importAvailable && <p className="muted">Limite de seis CSVs nesta aba.</p>}
              </article>
              <article className="home-action tactile">
                <div className="home-action-icon"><IconFolderOpen size={25} stroke={1.65}/></div>
                <h2>Retomar análise</h2>
                <div className="home-action-controls">
                  <button className="primary" disabled={busy || !projects.length} onClick={() => onResume(projects[0])}>
                    Abrir último projeto<IconArrowRight size={17}/>
                  </button>
                </div>
              </article>
            </div>
          </div>
        </section>
        <section className="home-section home-recents" aria-labelledby="recent-title">
          <header className="home-section-heading">
            <h2 id="recent-title"><IconHistory size={21}/>Projetos recentes</h2>
            {projects.length > 3 && <button className="quiet" onClick={onShowProjects} aria-label="Ver todos os projetos">
              Ver todos<IconArrowRight size={14}/>
            </button>}
          </header>
          {projects.length ? <RecentProjects projects={projects.slice(0, 3)} onResume={onResume}/>
            : <div className="recent-empty">Os projetos aparecem aqui quando você abre uma análise.</div>}
        </section>
      </div>
    </div>
    <section className="home-section home-explainer home-inner" aria-labelledby="flow-title">
      <h2 id="flow-title"><IconRoute size={21}/>Como funciona</h2>
      <ol className="home-flow">
        {stages.map(({ id, label }) => <li key={label} className="tactile" data-art={phases[id].art}>
          <div className="phase-label">
            <h3>{label}</h3>
            <p>{phases[id].description}</p>
          </div>
        </li>)}
      </ol>
    </section>
  </main>
}
