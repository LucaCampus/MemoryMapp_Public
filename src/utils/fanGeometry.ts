export type FanPosition = {
  x: number
  y: number
  rotate: number
}

export function getGridPosition(index: number, total: number): FanPosition {
  const columns = Math.min(total, total <= 4 ? total : Math.ceil(Math.sqrt(total)))
  const col = index % columns
  const row = Math.floor(index / columns)
  const center = (columns - 1) / 2
  const xGap = total <= 4 ? 128 : 118
  const yGap = total <= 4 ? 126 : 144

  return {
    x: (col - center) * xGap,
    y: -132 - row * yGap,
    rotate: ((index % 3) - 1) * 1.5,
  }
}

export function getFanPosition(index: number, total: number): FanPosition {
  if (total === 1) {
    return {
      x: 0,
      y: 0,
      rotate: 0,
    }
  }

  if (total > 12) {
    return getGridPosition(index, total)
  }

  const arcDeg = total === 2 ? 48 : 140
  const angle = -arcDeg / 2 + (arcDeg / Math.max(total - 1, 1)) * index
  const rad = (angle * Math.PI) / 180
  const dist = total === 2 ? 44 : 70 + total * 8

  return {
    x: Math.sin(rad) * dist,
    y: -Math.cos(rad) * dist,
    rotate: angle * 0.55,
  }
}
