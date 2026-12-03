import { useEffect, useRef, useState, type FormEvent } from 'react'
import { IconArrowUp, IconCheck, IconChevronDown, IconCpu, IconSparkles, IconX } from '@tabler/icons-react'
import { askGemini, format, type Config, type Inspection, type Intent, type Region } from './api'

const prompts: [Intent, string][] = [
  ['interval', 'Resumir intervalo'], ['uncertainty', 'Entender divergência'], ['review', 'Como revisar?'],
]
type Message = { role: 'question' | 'answer'; text: string; source?: string }

function synthesis(data: Inspection | null, region: Region | undefined, intent: Intent) {
  if (intent === 'uncertainty') return 'O mapa indica quanto as previsões da CNN divergiram. Ele não é uma probabilidade de erro. As lacunas acima do limiar ficam em aberto para revisão.'
  if (intent === 'review') return region
    ? `Confira a região ${region.label}, entre ${format(region.depth_from, 4)} e ${format(region.depth_to, 4)}, nas vistas original e reconstruída. Registre a sua decisão na etapa Revisar.`
    : 'Selecione uma região na etapa Revisar. Compare o trecho com a vizinhança e anote evidências da continuidade da feição.'
  if (!data) return 'Carregue um intervalo na etapa Explorar para consultar as amostras e as lacunas.'
  return `${data.well_name} · ${data.depth.length} linhas e ${data.columns} amostras azimutais. A entrada contém ${format(data.counts.measured, 0)} valores observados e ${format(data.counts.missing, 0)} lacunas${data.mode === 'lab' ? ', incluindo a máscara simulada' : ''}. ${data.reconstruction ? `${format(data.counts.open, 0)} lacunas ficaram em aberto após o limiar.` : 'Use Reconstruir para analisar as lacunas.'}`
}

export default function Assistant({ data, config, region }: { data: Inspection | null; config: Config | null; region?: Region }) {
  const [open, setOpen] = useState(false)
  const [model, setModel] = useState<'local' | 'gemini'>('local')
  const [modelsOpen, setModelsOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [busy, setBusy] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const modelMenu = useRef<HTMLDivElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const controller = useRef<AbortController | null>(null)
  const remoteAllowed = Boolean(config?.gemini && data?.waid_revision)
  const activeModel = remoteAllowed ? model : 'local'

  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true })
  }, [open])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [messages, busy, open])
  useEffect(() => {
    const field = input.current
    if (field) {
      field.style.height = '0px'
      field.style.height = `${Math.min(108, field.scrollHeight)}px`
    }
  }, [draft, open])
  useEffect(() => () => controller.current?.abort(), [])

  function close() {
    setOpen(false)
    setModelsOpen(false)
    trigger.current?.focus()
  }

  async function send(text: string, intent?: Intent) {
    const question = text.trim()
    if (!question || busy) return
    setDraft('')
    setMessages((old) => [...old, { role: 'question', text: question }])
    const fallbackIntent = intent ?? (/diverg|incerteza|limiar/i.test(question) ? 'uncertainty' : /revis|regi|alert/i.test(question) ? 'review' : 'interval')
    const local = synthesis(data, region, fallbackIntent)
    if (!intent || activeModel === 'local' || !data) {
      setMessages((old) => [...old, { role: 'answer', text: local, source: 'Síntese local' }])
      return
    }
    setBusy(true)
    const request = new AbortController()
    controller.current = request
    try {
      const result = await askGemini(data.well_id, intent, request.signal)
      setMessages((old) => [...old, { role: 'answer', text: result.answer, source: config?.gemini_model ?? 'Gemini' }])
    } catch (error) {
      if (!request.signal.aborted) setMessages((old) => [...old, { role: 'answer', text: `${local}\n\n${(error as Error).message}`, source: 'Síntese local' }])
    } finally {
      if (!request.signal.aborted) setBusy(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void send(draft)
  }

  return <div className="assistant" onKeyDown={(event) => {
    if (event.key !== 'Escape' || !open) return
    if (modelsOpen) {
      setModelsOpen(false)
      modelMenu.current?.querySelector('button')?.focus()
    } else close()
  }}>
    <section className="chat card" id="geonexo-chat" data-open={open} inert={!open} aria-label="Assistente GeoNexo">
      <header className="chat-heading">
        <div className="icon-box"><IconSparkles size={21}/></div><div><h2>Assistente GeoNexo</h2><p>Leitura do intervalo ativo</p></div>
        <button className="icon-button" onClick={close} aria-label="Fechar assistente"><IconX size={19}/></button>
      </header>
      <div className="chat-log" role="log" ref={log}>
        {!messages.length && <p className="welcome">O que você quer inspecionar neste intervalo?</p>}
        {messages.map((message, index) => <div key={index} className={`message ${message.role}`}>
          {message.source && <strong>{message.source}</strong>}<p>{message.text}</p>
        </div>)}
        {busy && <span role="status">Consultando Gemini…</span>}
      </div>
      <div className="suggestions">{prompts.map(([intent, label]) =>
        <button key={intent} disabled={busy} onClick={() => void send(label, intent)}>{label}</button>)}</div>
      <form className="composer" onSubmit={submit}>
        <textarea ref={input} aria-label="Mensagem" placeholder="Pergunte sobre o intervalo…" maxLength={400} value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft) }
          }}/>
        <div className="composer-bar">
          <div className="model-picker" ref={modelMenu} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setModelsOpen(false) }}>
            <button type="button" className="model-trigger" aria-expanded={modelsOpen} aria-controls="chat-models" onClick={() => setModelsOpen(!modelsOpen)}>
              {activeModel === 'local' ? <IconCpu size={16}/> : <IconSparkles size={16}/>}
              {activeModel === 'local' ? 'Síntese local' : 'Gemini'}<IconChevronDown size={14}/>
            </button>
            {modelsOpen && <div className="model-menu" id="chat-models" aria-label="Modelos disponíveis">
              <button type="button" onClick={() => { setModel('local'); setModelsOpen(false); modelMenu.current?.querySelector('button')?.focus() }}>
                <IconCpu size={18}/><span><b>Síntese local</b><small>Usa o intervalo selecionado</small></span>{activeModel === 'local' && <IconCheck size={17}/>}
              </button>
              <button type="button" disabled={!remoteAllowed} onClick={() => { setModel('gemini'); setModelsOpen(false); modelMenu.current?.querySelector('button')?.focus() }}>
                <IconSparkles size={18}/><span><b>Gemini</b><small>{remoteAllowed ? config?.gemini_model : 'Requer configuração e fonte WAID'}</small></span>{activeModel === 'gemini' && <IconCheck size={17}/>}
              </button>
            </div>}
          </div>
          <button className="send" type="submit" aria-label="Enviar mensagem" disabled={!draft.trim() || busy}><IconArrowUp size={20}/></button>
        </div>
      </form>
      {activeModel === 'gemini' && <p className="chat-hint">Gemini responde aos atalhos. Texto livre usa a síntese local.</p>}
    </section>
    <button ref={trigger} className="assistant-launch" onClick={() => open ? close() : setOpen(true)} aria-expanded={open}
      aria-controls="geonexo-chat" aria-label="Assistente GeoNexo"><IconSparkles size={22}/><span>Assistente</span></button>
  </div>
}
