export type Matrix = (number | null)[][]
export type Mode = 'observe' | 'natural' | 'lab'
export type Intent = 'interval' | 'uncertainty' | 'review'

export interface Well {
  well_id: string
  well_name: string
  rows: number
}

export interface ImportedWell extends Well {
  file: File
  sentinel: number
  amplitudeUnit: 'não informada' | 'dB'
}

export interface Options {
  well_id: string
  mode: Mode
  row_start: number
  row_count: number
  threshold: number
  mask_type: 'blocks' | 'stripes' | 'scattered'
  mask_fraction: number
  seed: number
}

export interface Region {
  region_id: string
  label: string
  category: 'missing' | 'abstained' | 'local_deviation'
  depth_from: number
  depth_to: number
  azimuth_from: number
  azimuth_to: number
  score: number | null
  pixels: number | null
}

export interface Inspection {
  well_id: string
  well_name: string
  rows: number
  source: string
  depth_unit: string
  value_unit: string
  row_start: number
  depth: number[]
  columns: number
  mode: Mode
  original: Matrix
  input: Matrix
  prediction: Matrix | null
  reconstruction: Matrix | null
  baseline: Matrix | null
  reference: Matrix | null
  natural_missing_mask: boolean[][]
  artificial_mask: boolean[][] | null
  uncertainty: number[][] | null
  metrics: Record<'baseline' | 'model', { mae: number; rmse: number; ssim_global_approx: number; pixels: number }> | null
  latency_ms: number | null
  counts: { total: number; measured: number; missing: number; produced: number; accepted: number; open: number; coverage_gap_percent: number | null }
  regions: Region[]
  settings: Options
  waid_revision: string | null
  model_revision: string | null
}

export interface Config { gemini: boolean; gemini_model: string }
export type Notes = Record<string, { text: string; approved: boolean }>
export const naturalWell: Well = { well_id: 'antilope37-amp09', well_name: 'ANTILOPE-37 · AMP09', rows: 64 }
export const format = (value: number, decimals = 2) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: decimals }).format(value)

export function optionsFor(well: Well): Options {
  return {
    well_id: well.well_id, row_start: 0, row_count: Math.min(64, well.rows), mode: 'observe',
    threshold: 0.08, mask_type: 'blocks', mask_fraction: 0.18, seed: 7,
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new Error('Sem conexão com o motor GeoNexo. Confira a API local e tente de novo.')
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(payload?.error?.message ?? `O motor GeoNexo respondeu com erro (${response.status}).`)
  }
  return response.json()
}

export const getWells = (signal: AbortSignal) => request<Well[]>('/api/v1/wells', { signal })
export const getConfig = (signal: AbortSignal) => request<Config>('/api/v1/workspace/config', { signal })

export function getInspection(options: Options, signal: AbortSignal, imported?: ImportedWell) {
  if (imported) {
    const params = new URLSearchParams(Object.entries({
      ...options, sentinel: imported.sentinel, amplitude_unit: imported.amplitudeUnit,
    }).map(([key, value]) => [key, String(value)]))
    return request<Inspection>(`/api/v1/workspace/csv?${params}`, {
      method: 'POST', body: imported.file, signal, headers: { 'X-GeoNexo-Well': encodeURIComponent(imported.well_name) },
    })
  }
  return request<Inspection>('/api/v1/workspace/inspect', {
    method: 'POST', body: JSON.stringify(options), headers: { 'Content-Type': 'application/json' }, signal,
  })
}

export function askGemini(well_id: string, intent: Intent, signal: AbortSignal) {
  return request<{ answer: string }>('/api/v1/workspace/assistant', {
    method: 'POST', body: JSON.stringify({ well_id, intent }), headers: { 'Content-Type': 'application/json' }, signal,
  })
}
