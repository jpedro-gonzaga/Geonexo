import { useRef, useState, type FormEvent } from 'react'
import { IconFileTypeCsv, IconX } from '@tabler/icons-react'
import { type ImportedWell, type Options } from './api'

export function Settings({ options, rows, onApply, onClose }: {
  options: Options; rows: number; onApply: (options: Options) => void; onClose: () => void
}) {
  const [draft, setDraft] = useState(options)
  function update<K extends keyof Options>(key: K, value: Options[K]) { setDraft((old) => ({ ...old, [key]: value })) }
  return <form onSubmit={(e) => { e.preventDefault(); onApply(draft) }} className="dialog-form">
    <header><div><h2>Parâmetros do intervalo</h2><p>Selecione o recorte e ajuste a reconstrução.</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Fechar parâmetros"><IconX size={21}/></button></header>
    <div className="fields-grid">
      <label>Linha inicial <input type="number" value={draft.row_start} min="0" max={rows - 8} onChange={(e) => {
        const start = Number(e.target.value)
        setDraft({ ...draft, row_start: start, row_count: Math.min(draft.row_count, rows - start) })
      }} required/></label>
      <label>Linhas no intervalo <input type="number" value={draft.row_count} min="8" max={Math.min(256, rows - draft.row_start)} onChange={(e) => update('row_count', Number(e.target.value))} required/></label>
      <label>Máscara simulada <select value={draft.mask_type} onChange={(e) => update('mask_type', e.target.value as Options['mask_type'])}>
        <option value="blocks">Blocos</option><option value="stripes">Faixas</option><option value="scattered">Dispersa</option>
      </select></label>
      <label>Fração ocultada (%) <input type="number" value={Math.round(draft.mask_fraction * 100)} min="1" max="50" onChange={(e) => update('mask_fraction', Number(e.target.value) / 100)} required/></label>
      <label>Limiar de divergência <input type="number" value={draft.threshold} min="0" max="1" step="0.01" onChange={(e) => update('threshold', Number(e.target.value))} required/></label>
      <label>Semente <input type="number" value={draft.seed} min="0" max="2147483647" onChange={(e) => update('seed', Number(e.target.value))} required/></label>
    </div>
    <button className="primary" type="submit">Aplicar parâmetros</button>
  </form>
}

export function ImportForm({ onImport, onClose }: { onImport: (well: ImportedWell) => void; onClose: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [sentinel, setSentinel] = useState('-9999')
  const [unit, setUnit] = useState<ImportedWell['amplitudeUnit']>('não informada')
  function submit(e: FormEvent) {
    e.preventDefault()
    const file = fileInput.current?.files?.[0]
    if (!file || !name.trim()) return
    onImport({ well_id: `csv-${crypto.randomUUID()}`, well_name: name.trim(), rows: 64, file, sentinel: Number(sentinel), amplitudeUnit: unit })
  }
  return <form className="dialog-form" onSubmit={submit}>
    <header><div><h2>Importar CSV acústico</h2><p>O arquivo fica disponível nesta sessão.</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Fechar importação"><IconX size={21}/></button></header>
    <label className="file-field"><IconFileTypeCsv size={22}/>Arquivo CSV
      <input type="file" accept=".csv,text/csv" ref={fileInput} required onChange={(e) => {
        const file = e.target.files?.[0]
        if (file) setName(file.name.replace(/\.csv$/i, '').slice(0, 60))
      }}/>
    </label>
    <p>UTF-8 com 8–5.000 linhas, até 12 MiB. Cabeçalho DEPTH;IMG_AMP[0]…IMG_AMP[179].</p>
    <label>Nome do poço <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60}/></label>
    <div className="fields-grid"><label>Código de ausência <input type="number" required step="any" value={sentinel} onChange={(e) => setSentinel(e.target.value)}/></label>
      <label>Unidade AMP <select value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}><option>não informada</option><option>dB</option></select></label></div>
    <button className="primary" type="submit">Carregar CSV</button>
  </form>
}
