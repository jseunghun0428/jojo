import { CELL_SIZE } from './grid.ts'

// Rows run from back to front. Strength bands end at 25%, 50%, 75% and 100%.
const ranks = {
  shield: [[3], [2,3], [2,2,3], [3,3,3]],
  infantry: [[1,2], [2,1,2], [2,3,2], [3,3,3]],
  cavalry: [[1,1], [1,2], [1,2,2], [1,2,3]],
  ranged: [[2], [2,2], [2,3], [3,4]],
}

export function expeditionFormation(kind: keyof typeof ranks, hp: number, maximum: number) {
  if (hp <= 0 || maximum <= 0) return []
  const rows = ranks[kind][Math.min(3, Math.ceil(hp * 4 / maximum) - 1)]
  const gap = kind === 'ranged' ? 13 : kind === 'cavalry' ? 17 : 18
  return rows.flatMap((count, row) => Array.from({length: count}, (_, i) => ({
    x: CELL_SIZE / 2 + (i - (count - 1) / 2) * gap + (kind === 'infantry' && row % 2 ? 2 : 0),
    y: 35 - (rows.length - 1 - row) * (rows.length === 2 ? 14 : 9),
  })))
}

export function unitFormation(hp: number, fixedNine = false) {
  if (hp <= 0) return { positions: [], scale: 0 }

  if (fixedNine) {
    const positions = Array.from({ length: 9 }, (_, index) => ({
      x: CELL_SIZE / 2 + (index % 3 - 1) * 16,
      y: 45 - (2 - Math.floor(index / 3)) * 15,
    }))
    return { positions, scale: 0.32 }
  }

  const count = Math.max(1, Math.floor(hp / 100))
  const width = 48
  const height = 22
  const columns = Math.min(count, Math.round(Math.sqrt(count * 1.6)))
  const rows = Math.ceil(count / columns)
  const columnWidth = width / columns
  const rowHeight = height / rows
  const scale = 0.62
  const positions = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns)
    const rowCount = Math.min(columns, count - row * columns)
    return {
      x: CELL_SIZE / 2 + (index % columns - (rowCount - 1) / 2) * columnWidth,
      y: 45 - (rows - row - 1) * rowHeight,
    }
  })
  return { positions, scale }
}
