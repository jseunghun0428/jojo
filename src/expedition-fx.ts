import type Phaser from 'phaser'
import type { BattleImpact, Unit } from './combat.ts'
import type { Point } from './data.ts'
import { troopClassFor } from './unit-classes.ts'
import type { BattleElement } from './war-arts.ts'

export function paintChargedStrike(g: Phaser.GameObjects.Graphics, from: Point, to: Point, time: number, contact: number) {
  const dx = to.x - from.x, dy = to.y - from.y
  const length = Math.max(1, Math.hypot(dx, dy))
  const x = dx / length, y = dy / length
  const swing = Math.min(1, time / contact)
  const fade = Math.max(0, 1 - Math.max(0, time - contact) / 80)
  if (fade > 0) {
    const distance = Math.min(length, 26) * swing
    const cx = from.x + x * distance, cy = from.y + y * distance - 7
    const tip = 8 + swing * 10
    g.fillStyle(0xf5a63d, fade * .85).fillTriangle(cx - x * 14 + y * 8, cy - y * 14 - x * 8,
      cx + x * tip - y * 11, cy + y * tip + x * 11, cx + x * 3 + y * 10, cy + y * 3 - x * 10)
    g.lineStyle(3, 0xffefbb, fade).lineBetween(cx - x * 9 + y * 6, cy - y * 9 - x * 6,
      cx + x * tip - y * 10, cy + y * tip + x * 10)
  }
  const burst = (time - contact) / 150
  if (burst >= 0 && burst < 1) {
    const alpha = 1 - burst
    const cx = to.x, cy = to.y - 7
    g.fillStyle(0xffeab7, alpha).fillCircle(cx, cy, 5 * alpha)
    for (let i = 0; i < 8; i++) {
      const angle = Math.atan2(y, x) + (i - 3.5) * .51
      const spread = 4 + burst * (15 + i % 3 * 4)
      const sx = Math.cos(angle), sy = Math.sin(angle)
      g.lineStyle(i % 2 ? 1 : 2, i % 2 ? 0xfff0b1 : 0xff8739, alpha)
        .lineBetween(cx + sx * spread, cy + sy * spread, cx + sx * (spread + 5 * alpha), cy + sy * (spread + 5 * alpha))
    }
  }
}

export function paintConfusion(g: Phaser.GameObjects.Graphics, x: number, y: number, progress: number) {
  const opacity = Math.sin(Math.PI * progress)
  const points = Array.from({ length: 28 }, (_, i) => {
    const t = i / 27
    const angle = t * Math.PI * 3.2 + progress * Math.PI * 2
    const radius = 2 + t * (8 + progress * 5)
    return { x: x + Math.cos(angle) * radius, y: y - 5 * progress + Math.sin(angle) * radius * .58 }
  })
  g.lineStyle(4, 0x291b37, opacity * .85).strokePoints(points)
  g.lineStyle(2, 0xe3c4ff, opacity).strokePoints(points)
}

export function paintPin(g: Phaser.GameObjects.Graphics, x: number, y: number, progress: number) {
  const opacity = Math.min(1, progress / .12, (1 - progress) / .36)
  const travel = Math.min(1, progress / .4)
  const tighten = 1 - (1 - travel) ** 2
  for (const side of [-1, 1]) {
    const stakeX = x + side * 24
    const stakeY = y + 5
    const endX = stakeX + side * (-2 - 18 * tighten)
    const endY = stakeY - 6 * tighten
    g.fillStyle(0x1e1c1a, opacity * .7).fillEllipse(stakeX, stakeY + 2, 10, 5)
    g.lineStyle(5, 0x2c2620, opacity).lineBetween(stakeX, stakeY + 1, stakeX + side * 2, stakeY - 8)
    g.lineStyle(2, 0xd8aa71, opacity).lineBetween(stakeX, stakeY, stakeX + side * 2, stakeY - 8)
    const links = Math.ceil((2 + 18 * tighten) / 3.3)
    for (let index = 0; index <= links; index++) {
      const ratio = index / links
      const linkX = stakeX + (endX - stakeX) * ratio
      const linkY = stakeY + (endY - stakeY) * ratio + Math.sin(ratio * Math.PI) * (1 - tighten) * 4
      const height = index % 2 === 0 ? 4 : 2.4
      g.lineStyle(3, 0x27211d, opacity).strokeEllipse(linkX, linkY, 5.5, height)
      g.lineStyle(1.2, 0xeac396, opacity).strokeEllipse(linkX, linkY, 5.5, height)
    }
    const spark = (progress - .36) / .24
    if (spark > 0 && spark < 1) {
      for (let i = 0; i < 3; i++) {
        const dx = side * (2 + i * 3) * spark
        const dy = -(10 - i * 3) * spark
        g.lineStyle(1.4, 0xffdf95, 1 - spark)
          .lineBetween(endX + dx, endY + dy, endX + dx + side * 2, endY + dy - 2)
      }
    }
  }
}

export function paintSilence(g: Phaser.GameObjects.Graphics, x: number, y: number, progress: number) {
  const opacity = Math.min(1, progress / .12, (1 - progress) / .26)
  const opening = Math.min(1, progress / .2)
  const closing = Math.min(1, Math.max(0, (progress - .27) / .29))
  const halfWidth = 4 + 11 * (1 - (1 - opening) ** 2) * (1 - closing ** 2)
  const centerY = y + 5 * (1 - opening)
  g.fillStyle(0x39271e, opacity).fillRoundedRect(x - halfWidth - 2, centerY - 10, halfWidth * 2 + 4, 20, 3)
  g.fillStyle(0xdeb178, opacity).fillRect(x - halfWidth, centerY - 8, halfWidth * 2, 16)
  g.fillStyle(0xf7d99a, opacity).fillRect(x - halfWidth, centerY - 7, halfWidth * 2, 3)
  for (const side of [-1, 1]) {
    const rodX = x + side * halfWidth
    g.fillStyle(0x795039, opacity).fillRoundedRect(rodX - 2, centerY - 11, 4, 22, 2)
    g.fillStyle(0xf2c36e, opacity).fillCircle(rodX, centerY - 10, 2).fillCircle(rodX, centerY + 10, 2)
  }
  const stamping = Math.max(0, (progress - .42) / .14)
  if (stamping > 0) {
    const stampY = centerY - 12 * (1 - Math.min(1, stamping)) ** 2
    const stampAlpha = opacity * Math.min(1, stamping * 2)
    g.fillStyle(0x52251d, stampAlpha).fillRoundedRect(x - 5, stampY - 5, 10, 10, 2)
    g.fillStyle(0xce4536, stampAlpha).fillRoundedRect(x - 4, stampY - 4, 8, 8, 1)
    g.lineStyle(1.2, 0xffbd77, stampAlpha).strokePoints([
      { x, y: stampY - 2.5 }, { x: x + 2.5, y: stampY }, { x, y: stampY + 2.5 }, { x: x - 2.5, y: stampY },
    ], true)
  }
  const pulse = (progress - .56) / .19
  if (pulse > 0 && pulse < 1) {
    for (const side of [-1, 1]) {
      const reach = 10 + 5 * pulse
      g.lineStyle(1.4, 0xffc67d, 1 - pulse)
        .lineBetween(x + side * reach, centerY - 2, x + side * (reach + 4), centerY - 4)
        .lineBetween(x + side * reach, centerY + 3, x + side * (reach + 4), centerY + 5)
    }
  }
}

export function paintFlameCell(g: Phaser.GameObjects.Graphics, x: number, y: number, progress: number) {
  const opacity = Math.min(1, progress * 12, (1 - progress) * 3)
  const rise = 1 - (1 - Math.min(1, progress / .42)) ** 2
  g.fillStyle(0x941f15, opacity * .65).fillEllipse(x, y + 12, 41, 19)
  for (let index = -2; index <= 2; index++) {
    const root = x + index * 7
    const base = y + 12 - Math.abs(index)
    const height = (37 - Math.abs(index) * 6) * rise
    const sway = Math.sin(progress * 14 + index * 2) * 4
    g.fillStyle(0xe94d20, opacity).fillPoints([
      { x: root - 8, y: base }, { x: root - 6, y: base - height * .48 },
      { x: root + sway, y: base - height }, { x: root + 6, y: base - height * .34 },
      { x: root + 8, y: base },
    ], true)
    g.fillStyle(index % 2 ? 0xffab36 : 0xffce61, opacity).fillTriangle(
      root - 4, base, root + sway * .6, base - height * .63, root + 4, base,
    )
    g.fillStyle(0xffe08a, opacity * (1 - progress)).fillCircle(
      root + sway * 1.1, base - height * .75 - progress * 6, 1.25,
    )
  }
}

export function paintElementBurst(g: Phaser.GameObjects.Graphics, element: BattleElement, x: number, y: number, progress: number) {
  const colors = { fire: 0xffbd54, earth: 0xa88462, water: 0xb2eeff }
  const fade = Math.sin(progress * Math.PI)
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4
    const reach = (14 + i % 4 * 6) * progress
    const px = x + Math.cos(angle) * reach
    const py = y + Math.sin(angle) * reach * .5 - (element === 'fire' ? 36 * progress : fade * (12 + i % 3 * 7))
    g.fillStyle(colors[element], fade)
    if (element === 'earth') g.fillTriangle(px - 2, py, px + 1, py - 4, px + 4, py + 1)
    else g.fillEllipse(px, py, element === 'water' ? 3 : 2, 5)
  }
}

export function paintMarch(g: Phaser.GameObjects.Graphics, from: Point, to: Point, progress: number, terrain: string, mounted: boolean) {
  const wet = terrain === 'j' || terrain === 'r' || terrain === 'w'
  const snow = terrain === 's'
  const dx = to.x - from.x, dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  for (let n = 0; n < (mounted ? 4 : 2); n++) {
    const t = progress * 1.5 - n * .22
    if (t < 0 || t > 1) continue
    const side = n % 2 ? 5 : -5
    const x = from.x + dx * n * .14 - dy / length * side
    const y = from.y + dy * n * .14 + dx / length * side + 13
    const fade = Math.sin(Math.PI * t)
    if (wet) {
      g.lineStyle(1.5, 0xc9f2e9, fade * .9).strokeEllipse(x, y, 5 + 20 * t, 3 + 6 * t)
    } else {
      g.fillStyle(snow ? 0xe1f1f4 : 0xc9b48f, fade * .65)
        .fillEllipse(x - dx / length * t * 6, y - t * 7, 4 + t * (mounted ? 11 : 5), 3 + t * 4)
    }
  }
}

export function paintStrike(g: Phaser.GameObjects.Graphics, hit: BattleImpact, unit: Unit,
  from: Point, to: Point, time: number, contact: number) {
  const troop = unit.troopClass ?? troopClassFor(unit.role, unit.jo?.classId)
  const dx = to.x - from.x, dy = to.y - from.y
  const angle = Math.atan2(dy, dx)
  const t = Math.min(1, time / contact)
  const color = hit.element === 'water' ? 0x9ce6ff : hit.element === 'fire' ? 0xff913f
    : hit.element === 'earth' ? 0xcbae7c : 0xf6eed6
  if (t < 1 && troop === 'ranged' && hit.kind !== 'fire') {
    const volley = hit.technique ? 5 : 2
    for (let i = 0; i < volley; i++) {
      const flight = Math.max(0, Math.min(1, t * 1.4 - i * .07))
      const x = from.x + dx * flight, y = from.y + dy * flight - Math.sin(flight * Math.PI) * 6 + (i - (volley - 1) / 2) * 3
      const direction = Math.atan2(dy - Math.cos(flight * Math.PI) * 6 * Math.PI, dx)
      g.lineStyle(2, color, .95).lineBetween(x, y, x - Math.cos(direction) * 21, y - Math.sin(direction) * 21)
      g.fillStyle(0xe5e6dc).fillTriangle(x + Math.cos(direction) * 3, y + Math.sin(direction) * 3,
        x - Math.sin(direction) * 2, y + Math.cos(direction) * 2, x + Math.sin(direction) * 2, y - Math.cos(direction) * 2)
    }
  } else if (t < 1 && hit.kind !== 'fire') {
    const tip = Math.sin(t * Math.PI / 2)
    if (troop === 'cavalry') paintMarch(g, from, to, t, '.', true)
    for (let i = -1; i <= 1; i++) {
      const offset = i * 5
      g.lineStyle(i === 0 ? 4 : 2, color, t * .8)
        .lineBetween(from.x + dx * Math.max(0, tip - .36), from.y + dy * Math.max(0, tip - .36) + offset,
          from.x + dx * tip, from.y + dy * tip + offset)
    }
  }
  if (time < contact || hit.blocked) return
  const burst = Math.min(1, (time - contact) / 350)
  const fade = 1 - burst
  const radius = 7 + burst * (hit.technique ? 40 : 27)
  g.lineStyle(3 * fade + 1, color, fade).strokeEllipse(to.x, to.y, radius * 2, radius * .95)
  for (let i = 0; i < 11; i++) {
    const a = angle + i * Math.PI * 2 / 11
    const reach = radius * (i % 2 === 0 ? 1.2 : .78)
    g.lineStyle(2, color, fade).lineBetween(to.x + Math.cos(a) * reach * .58, to.y + Math.sin(a) * reach * .58,
      to.x + Math.cos(a) * reach, to.y + Math.sin(a) * reach)
  }
  if (troop === 'infantry' && !hit.element) {
    g.lineStyle(4 * fade + 1, 0xffefb6, fade).beginPath().arc(to.x, to.y, radius, angle - 1.8, angle + .75).strokePath()
  }
}
