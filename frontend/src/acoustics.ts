import type { Inspection, Matrix, Region } from './api'

const palette = [
  [18, 20, 20], [48, 34, 26], [104, 65, 31], [165, 112, 48], [212, 163, 85], [247, 213, 138], [255, 237, 194],
]
const uncertaintyColors = [[66, 162, 135], [255, 196, 77], [218, 76, 47]]

function color(stops: number[][], value: number) {
  const index = Math.max(0, Math.min(1, value)) * (stops.length - 1)
  const floor = Math.min(stops.length - 2, Math.floor(index))
  const offset = index - floor
  return stops[floor].map((channel, i) => Math.round(channel + (stops[floor + 1][i] - channel) * offset))
}

export function contrastRange(matrix: Matrix): [number, number] {
  const finite = matrix.flat().filter((value): value is number => value !== null && Number.isFinite(value)).sort((a, b) => a - b)
  const high = finite[Math.floor((finite.length - 1) * 0.97)] ?? 1
  const low = finite[Math.floor((finite.length - 1) * 0.10)] ?? 0
  return [low, Math.max(high, low + 0.001)]
}

export function paint(canvas: HTMLCanvasElement, values: Matrix, range: [number, number], inspection?: Inspection) {
  canvas.width = values[0].length
  canvas.height = values.length
  const context = canvas.getContext('2d')!
  const image = context.createImageData(canvas.width, canvas.height)
  const [low, high] = range
  for (let row = 0; row < canvas.height; row++) {
    for (let column = 0; column < canvas.width; column++) {
      const value = values[row][column]
      const missing = inspection?.input[row][column] === null
        && (inspection.artificial_mask === null || inspection.artificial_mask[row][column])
      const score = missing ? inspection?.uncertainty?.[row][column] : undefined
      const gap = (row + column) % 6 < 2 ? [41, 48, 47] : [22, 28, 28]
      const base = value === null ? gap : color(palette, (value - low) / (high - low))
      const rgb = score === undefined ? base : color(uncertaintyColors, score / Math.max(0.08, inspection!.settings.threshold * 2))
      image.data.set([...rgb, 255], (row * canvas.width + column) * 4)
    }
  }
  context.putImageData(image, 0, 0)
}

export function regionBounds(data: Inspection, region: Region) {
  const first = data.depth.indexOf(region.depth_from)
  const last = data.depth.indexOf(region.depth_to)
  const column = region.azimuth_from
  const width = region.azimuth_to - column + 1
  const horizontalPad = width < 4 ? 3 : 0
  return {
    left: Math.max(0, column - horizontalPad) / data.columns,
    right: Math.min(data.columns, column + width + horizontalPad) / data.columns,
    top: Math.max(0, first) / data.depth.length,
    bottom: Math.min(data.depth.length, Math.max(first + 1, last + 1)) / data.depth.length,
  }
}
