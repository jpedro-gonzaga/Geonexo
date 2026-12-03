import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { IconArrowsHorizontal, IconBox, IconHandMove, IconLayersIntersect, IconMaximize, IconPhoto, IconRotate, IconZoomIn, IconZoomOut } from '@tabler/icons-react'
import { contrastRange, paint, regionBounds } from './acoustics'
import { format, type Inspection, type Matrix, type Region } from './api'

const Well3D = lazy(() => import('./Well3D'))

function AcousticCanvas({ values, range, data, name }: { values: Matrix; range: [number, number]; data?: Inspection; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => { if (canvas.current) paint(canvas.current, values, range, data) }, [values, range, data])
  return <canvas ref={canvas} role="img" aria-label={name}/>
}

type Props = {
  data: Inspection
  step: number
  region?: Region
  onSelect: (id: string) => void
}

export default function Viewer({ data, step, region, onSelect }: Props) {
  const [three, setThree] = useState(false)
  const [split, setSplit] = useState(50)
  const [layer, setLayer] = useState<'reconstruction' | 'prediction' | 'baseline' | 'reference'>('reconstruction')
  const [heat, setHeat] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [reset, setReset] = useState(0)
  const [turn, setTurn] = useState(0)
  const [pan, setPan] = useState(false)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null)
  const range = useMemo(() => contrastRange(data.original), [data.original])
  const canCompare = Boolean(data.reconstruction) && (step === 1 || step === 2)
  const activeLayer = canCompare && data[layer] ? layer : 'reconstruction'
  const raster = step === 0 ? data.original : data[activeLayer] ?? data.original
  const compare = canCompare && !three
  const layerLabel = { baseline: 'OpenCV', reference: 'Referência', prediction: 'CNN · previsão bruta', reconstruction: 'CNN · após limiar' }[activeLayer]
  const markers = step === 0 || step === 3
  const uncertainty = step === 3 && heat && !!data.uncertainty
  const depthTicks = Array.from({ length: 5 }, (_, index) => {
    const row = Math.round(index * (data.depth.length - 1) / 4)
    const position = three ? .16 + row / (data.depth.length - 1) * .68 : ((row + .5) / data.depth.length - .5) * zoom + .5 + offset.y
    return { depth: data.depth[row], position }
  }).filter(({ position }) => position >= 0 && position <= 1)
  const changeZoom = (amount: number) => { setZoom((old) => Math.max(1, Math.min(3, old + amount))); setOffset({ x: 0, y: 0 }) }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (!pan || zoom === 1 || three || (event.target as HTMLElement).closest('button, input')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, startX: offset.x, startY: offset.y }
  }
  function movePan(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const { x, y, startX, startY } = drag.current
    const limit = (zoom - 1) / 2
    const dx = (event.clientX - x) / event.currentTarget.clientWidth
    const dy = (event.clientY - y) / event.currentTarget.clientHeight
    setOffset({
      x: Math.max(-limit, Math.min(limit, startX + dx)),
      y: Math.max(-limit, Math.min(limit, startY + dy)),
    })
  }

  return <section className="viewer card" aria-label="Visualizador da imagem acústica">
    <header className="viewer-header">
      <div className="viewer-title"><div className="icon-box"><IconLayersIntersect size={20}/></div><div><h2>Imagem acústica</h2>
        <p>{three ? 'Projeção cilíndrica da matriz' : 'Parede desenrolada · profundidade × azimute'}</p></div></div>
      <div className="segments" aria-label="Modo de visualização">
        <button aria-pressed={!three} onClick={() => setThree(false)}><IconPhoto size={16}/>2D</button>
        <button aria-pressed={three} onClick={() => setThree(true)}><IconBox size={16}/>3D</button>
      </div>
    </header>
    <div className="viewer-body">
      <div className="depth-axis"><span>{data.depth_unit === 'm' ? 'Prof. (m)' : 'DEPTH'}</span>
        {depthTicks.map(({ depth, position }) => <span className="tick" key={depth} style={{ top: `clamp(26px, ${position * 100}%, calc(100% - 8px))` }}>{format(depth, 3)}</span>)}
      </div>
      <div className={`raster ${three ? 'raster-3d' : ''} ${pan && zoom > 1 && !three ? 'panning' : ''}`}
        onPointerDown={startPan} onPointerMove={movePan} onPointerUp={() => { drag.current = null }} onLostPointerCapture={() => { drag.current = null }}>
        {three ? <Suspense fallback={<p className="webgl-status">Abrindo visualizador 3D…</p>}>
          <Well3D data={data} values={raster} range={range} region={markers ? region : undefined} uncertainty={uncertainty} reset={reset} zoom={zoom} turn={turn}/>
        </Suspense> : <>
          <div className="raster-content" style={{ transform: `translate(${offset.x * 100}%, ${offset.y * 100}%) scale(${zoom})` }}>
            <AcousticCanvas values={raster} range={range} data={uncertainty ? data : undefined} name="Imagem acústica do intervalo"/>
            {compare && <div className="masked-layer" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <AcousticCanvas values={data.input} range={range} name="Imagem de entrada com lacunas"/>
            </div>}
            {markers && region && (() => {
              const b = regionBounds(data, region)
              return <div className="region-outline" style={{ left: `${b.left * 100}%`, top: `${(b.top + b.bottom) * 50}%`, width: `${(b.right - b.left) * 100}%`, height: `${(b.bottom - b.top) * 100}%` }}/>
            })()}
            {markers && data.regions.slice(0, 6).map((item) => {
              const b = regionBounds(data, item)
              return <button className="region-marker" key={item.region_id} aria-pressed={item.region_id === region?.region_id}
                aria-label={`Selecionar região ${item.label}`} onClick={() => onSelect(item.region_id)}
                style={{ left: `${Math.min(94, Math.max(6, (b.left + b.right) * 50))}%`, top: `${Math.min(92, Math.max(8, (b.top + b.bottom) * 50))}%` }}>{item.label}</button>
            })}
          </div>
          {compare ? <>
            <span className="raster-label">Entrada</span><span className="raster-label right">{layerLabel}</span>
            <div className="divider-line" style={{ left: `${split}%` }}><span><IconArrowsHorizontal size={22}/></span></div>
            <input className="compare-range" type="range" aria-label="Posição do comparador" min="0" max="100" value={split} onChange={(e) => setSplit(Number(e.target.value))}/>
          </> : <span className="raster-label"><i/>{step === 0 ? 'Aquisição original' : uncertainty ? 'Divergência nas lacunas' : data.reconstruction ? 'Após limiar' : 'Aquisição original'}</span>}
        </>}
        <div className="view-tools">
          {three && <button aria-label="Girar poço" title="Girar poço" onClick={() => setTurn(turn + 1)}><IconRotate size={19}/></button>}
          {!three && !compare && <button aria-label="Mover imagem" title="Mover imagem" aria-pressed={pan} onClick={() => setPan(!pan)}><IconHandMove size={19}/></button>}
          <button aria-label="Ampliar" title="Ampliar" disabled={zoom >= 3} onClick={() => changeZoom(0.5)}><IconZoomIn size={19}/></button>
          <button aria-label="Reduzir" title="Reduzir" disabled={zoom <= 1} onClick={() => changeZoom(-0.5)}><IconZoomOut size={19}/></button>
          <button aria-label="Restaurar enquadramento" title="Restaurar enquadramento" onClick={() => { setZoom(1); setOffset({ x: 0, y: 0 }); setReset(reset + 1) }}><IconMaximize size={18}/></button>
        </div>
      </div>
    </div>
    <footer className="viewer-footer">
      {compare ? <label className="compact-field">Comparar com <select value={activeLayer} onChange={(e) => setLayer(e.target.value as typeof layer)}>
        <option value="reconstruction">CNN · após limiar</option>{data.prediction && <option value="prediction">CNN · previsão bruta</option>}
        {data.baseline && <option value="baseline">OpenCV</option>}{data.reference && <option value="reference">Referência</option>}
      </select></label> : three ? <span>Arraste para girar · geometria esquemática{canCompare ? ` · ${layerLabel}` : ''}</span> : <span>Azimute · amostras 0–{data.columns - 1}</span>}
      {step === 3 && data.uncertainty ? <button className="subtle-button" aria-pressed={heat} onClick={() => setHeat(!heat)}>{heat ? 'Ocultar divergência' : 'Mostrar divergência'}</button> :
        <span className="amplitude">{data.value_unit === 'dB' ? 'AMP · dB' : 'AMP · unidade não informada'}</span>}
    </footer>
  </section>
}
