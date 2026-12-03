import { IconArrowRight, IconDownload, IconFileAnalytics, IconPrinter } from '@tabler/icons-react'
import { format, type Inspection, type Notes } from './api'
import { contrastRange, paint } from './acoustics'
import type { ArchivedReview } from './projects'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Report({ data, notes, history, onExport, onAnalyze }: {
  data: Inspection; notes: Notes; history: ArchivedReview[]; onExport: () => void; onAnalyze: () => void
}) {
  const values = data.reconstruction
  if (!values) return <section className="card report">
    <IconFileAnalytics size={28}/>
    <h2>Relatório pendente</h2>
    <p>Execute uma reconstrução para exportar o relatório.</p>
    <button className="primary report-next" onClick={onAnalyze}>Ir para reconstrução<IconArrowRight size={17}/></button>
  </section>

  const stem = `geonexo-${data.well_id}-${data.row_start}`
  const output = values
  function exportFile(blob: Blob, name: string) {
    download(blob, name)
    onExport()
  }

  function exportCsv() {
    const rows = ['DEPTH;AZIMUTH_INDEX;ORIGINAL;RESULTADO;TIPO', ...output.flatMap((row, y) => row.map((value, x) => {
      const original = data.original[y][x]
      const masked = data.artificial_mask?.[y][x]
      const kind = original === null
        ? value === null ? 'lacuna_natural' : 'estimativa_lacuna_natural'
        : masked ? value === null ? 'simulada_em_aberto' : 'estimativa_mascara_simulada' : 'medido'
      return [data.depth[y], x, original ?? '', value ?? '', kind].join(';')
    }))]
    exportFile(new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }), `${stem}.csv`)
  }
  function exportImage() {
    const canvas = document.createElement('canvas')
    paint(canvas, output, contrastRange(data.original))
    canvas.toBlob((blob) => { if (blob) exportFile(blob, `${stem}.png`) })
  }

  return <section className="card report">
    <IconFileAnalytics size={28}/>
    <h2>{data.well_name}</h2>
    <p>{format(data.depth[0], 4)}–{format(data.depth.at(-1)!, 4)} DEPTH · {data.depth.length} × {data.columns} amostras</p>
    <dl className="report-facts">
      <div><dt>Fonte</dt><dd>{data.source}</dd></div>
      <div><dt>Processamento</dt><dd>{data.mode === 'lab' ? 'Máscara simulada' : data.mode === 'natural' ? 'Lacuna natural' : 'Imagem original'}</dd></div>
      {data.model_revision && <div><dt>Revisão do modelo</dt><dd>{data.model_revision}</dd></div>}
      <div><dt>Regiões com decisão</dt><dd>{Object.values(notes).filter((note) => note.approved).length}</dd></div>
      {data.metrics && <div><dt>MAE na máscara simulada</dt><dd>OpenCV {format(data.metrics.baseline.mae, 4)} · CNN v1 {format(data.metrics.model.mae, 4)}</dd></div>}
    </dl>
    {data.regions.filter((region) => notes[region.region_id]?.text || notes[region.region_id]?.approved).map((region) =>
      <div className="report-note" key={region.region_id}><strong>{region.label} · {notes[region.region_id].approved ? 'Revisada' : 'Anotação'}</strong>
        <p>{notes[region.region_id].text}</p></div>)}
    <div className="report-actions">
      <button className="primary" onClick={() => exportFile(new Blob([JSON.stringify({ schema_version: 1, ...data, notes, archived_reviews: history }, null, 2)], { type: 'application/json' }), `${stem}.json`)}><IconDownload size={18}/>Baixar JSON</button>
      <button className="secondary" onClick={exportCsv}>CSV</button><button className="secondary" onClick={exportImage}>PNG</button>
      <button className="secondary" onClick={() => window.print()}><IconPrinter size={18}/>Imprimir / PDF</button>
    </div>
  </section>
}
