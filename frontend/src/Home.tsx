import { useLayoutEffect, useRef } from 'react'
import { IconArrowRight, IconChevronRight, IconDatabase, IconFileUpload, IconFolderOpen, IconHistory, IconRoute } from '@tabler/icons-react'
import { contrastRange, paint } from './acoustics'
import { completedStages, type Project } from './projects'
import { stages } from './stages'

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
      return <button type="button" className="recent-card tactile" key={project.id} onClick={() => onResume(project)}>
        <Preview project={project}/>
        <span className="recent-info">
          <strong>{project.data.well_name}</strong>
          <small>{project.data.waid_revision ? 'Petrobras · WAID' : 'CSV · nesta aba'} <span>· {stages[project.stage].label}</span></small>
          <span className="recent-progress">
            <progress value={completed} max={stages.length} aria-label="Etapas concluídas"/>
            <small>{completed}/{stages.length}</small>
          </span>
        </span>
        <IconChevronRight size={17}/>
      </button>
    })}
  </div>
}

export default function Home({ projects, busy, importAvailable, onImport, onCatalog, onResume }: {
  projects: Project[]; busy: boolean; importAvailable: boolean; onImport: () => void; onCatalog: () => void; onResume: (project: Project) => void
}) {
  return <main className="home">
    <section className="home-hero" aria-labelledby="home-title">
      <div className="hero-copy">
        <div className="hero-rule"/>
        <h1 id="home-title">Inicie sua análise</h1>
        <p>Explore imagens acústicas e revise as regiões do poço.</p>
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
              <button className="secondary" disabled={busy || !projects.length} onClick={() => onResume(projects[0])}>
                Abrir último projeto<IconArrowRight size={17}/>
              </button>
            </div>
          </article>
        </div>
      </div>
      <figure className="hero-art">
        <picture>
          <source media="(max-width: 650px)" srcSet="/images/parede-acustica-600.webp"/>
          <img src="/images/parede-acustica-1000.webp" alt="" width="1000" height="800" fetchPriority="high"/>
        </picture>
        <figcaption>Ilustração conceitual</figcaption>
      </figure>
    </section>
    <section className="home-section" aria-labelledby="recent-title">
      <h2 id="recent-title"><IconHistory size={21}/>Projetos recentes</h2>
      {projects.length ? <RecentProjects projects={projects.slice(0, 4)} onResume={onResume}/>
        : <div className="recent-empty">Os projetos aparecem aqui quando você abre uma análise.</div>}
    </section>
    <section className="home-section" aria-labelledby="flow-title">
      <h2 id="flow-title"><IconRoute size={21}/>Como funciona</h2>
      <ol className="home-flow">
        {stages.map(({ label, icon: Icon }) => <li key={label} className="tactile"><Icon size={20}/><strong>{label}</strong></li>)}
      </ol>
    </section>
  </main>
}
