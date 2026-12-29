import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import Phaser from 'phaser'
import { LocalGraphicsContext } from './local-graphics.ts'
import { isTerrain, terrains } from './data.ts'
import type { Point, Terrain } from './data.ts'
import { facingBetween, key } from './combat.ts'
import { sevenEffect } from './seven-combat.ts'
import type { BattleEvent, BattleHit, BattleImpact, Facing, Unit } from './combat.ts'
import { expeditionTroopClasses, expeditionTroopFor, roles, troopClasses, troopClassFor } from './unit-classes.ts'
import { JO_FIRE_TERRAIN, joTerrainId } from './jo-game.ts'
import { boardGeometry, CELL_SIZE as TILE, hexStep, validCell, OUTSIDE_CELL } from './grid.ts'
import type { BoardLayout } from './grid.ts'
import type { Grid } from './grid.ts'
import { expeditionFormation, unitFormation } from './unit-formation.ts'
import troopAtlasUrl from './assets/expedition-units.png'
import { yeonggeolFrame } from './yeonggeol.ts'
import type { BattleElement } from './war-arts.ts'
import { paintChargedStrike, paintConfusion, paintElementBurst, paintFlameCell, paintMarch, paintPin, paintSilence, paintStrike } from './expedition-fx.ts'
import { paintExpeditionLandscape } from './expedition-landscape.ts'
import terrainAtlasUrl from './assets/expedition-terrain.jpg'

const STEP_MS = 200
const IMPACT_MS = 680
const HIT_MS = 320
const STRIKE_CHARGE_MS = 400
const STRIKE_SWING_MS = 96
const FLAME_STEP_MS = 130
const FLAME_CELL_MS = 320
const CONFUSION_MS = 420
const PIN_MS = 520
const SILENCE_MS = 530
const ELEMENTAL_IMPACT_MS = 850
const FIRE_SETTLE_MS = 600
const TERRAIN_FLAME = 'elemental-terrain-fire'

function strikeSilhouette(scene: Phaser.Scene, frame: Phaser.Textures.Frame) {
  const key = `strike-silhouette:${frame.texture.key}:${frame.name}`
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, frame.cutWidth, frame.cutHeight)!
    const context = texture.context
    context.drawImage(frame.source.image as HTMLImageElement | HTMLCanvasElement, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight,
      0, 0, frame.cutWidth, frame.cutHeight)
    context.globalCompositeOperation = 'source-in'
    context.fillStyle = '#fff'
    context.fillRect(0, 0, frame.cutWidth, frame.cutHeight)
    texture.refresh()
  }
  return key
}
const FRAME_SIZE = 48
const MIN_BATTLE_TILE_WIDTH = 60
const FIRE_TERRAIN_TEXTURE = 'jo-fire-terrain'
const FIRE_ANIMATION = 'jo-fire-loop'
const FIRE_FRAME_SIZE = 48
const FIRE_FRAME_COUNT = 8

function createFireAnimation(scene: Phaser.Scene) {
  const source = scene.textures.exists(FIRE_TERRAIN_TEXTURE) ? scene.textures.get(FIRE_TERRAIN_TEXTURE).getSourceImage() : undefined
  const sheet = scene.textures.createCanvas(FIRE_ANIMATION, FIRE_FRAME_SIZE * FIRE_FRAME_COUNT, FIRE_FRAME_SIZE)
  if (!sheet) return false

  const { context } = sheet
  if (source instanceof HTMLImageElement) context.drawImage(source, 0, 0)
  else {
    for (const [color, center, base, width, height] of [
      ['#a83221', 24, 43, 17, 36], ['#ef6127', 23, 43, 12, 32], ['#ffb33c', 25, 43, 8, 23], ['#fff2a3', 25, 42, 4, 13],
    ] as const) {
      context.fillStyle = color
      context.beginPath()
      context.moveTo(center - width, base - 6)
      context.quadraticCurveTo(center - width, base - 16, center - width / 2, base - height + 8)
      context.lineTo(center - width / 4, base - height + 17)
      context.quadraticCurveTo(center + width / 3, base - height + 8, center + width / 4, base - height)
      context.quadraticCurveTo(center + width * 2, base - 9, center + width * 0.6, base)
      context.quadraticCurveTo(center, base + 5, center - width, base - 6)
      context.fill()
    }
  }
  const pixels = context.getImageData(0, 0, FIRE_FRAME_SIZE, FIRE_FRAME_SIZE)
  context.clearRect(0, 0, sheet.width, sheet.height)

  for (let frame = 0; frame < FIRE_FRAME_COUNT; frame++) {
    const phase = frame * Math.PI * 2 / FIRE_FRAME_COUNT
    const offset = frame * FIRE_FRAME_SIZE
    for (let y = 0; y < FIRE_FRAME_SIZE; y++) {
      const sway = Math.round(Math.sin(phase + y / 8) * (1 - y / FIRE_FRAME_SIZE) * 2)
      for (let x = 0; x < FIRE_FRAME_SIZE; x++) {
        const index = (y * FIRE_FRAME_SIZE + x) * 4
        const [red, green, blue, alpha] = pixels.data.subarray(index, index + 4)
        if (!alpha || red - green < 30 || red - blue < 55) continue

        const targetX = x + sway
        if (targetX < 0 || targetX >= FIRE_FRAME_SIZE) continue

        const glow = Math.round(12 * Math.sin(phase + y / 6))
        context.fillStyle = `rgb(${red + glow}, ${green + glow}, ${blue})`
        context.fillRect(offset + targetX, y, 1, 1)
      }
    }
    sheet.add(frame, 0, offset, 0, FIRE_FRAME_SIZE, FIRE_FRAME_SIZE)
  }
  sheet.refresh()
  scene.anims.create({
    key: FIRE_ANIMATION,
    frames: scene.anims.generateFrameNumbers(FIRE_ANIMATION, { start: 0, end: FIRE_FRAME_COUNT - 1 }),
    frameRate: 12,
    repeat: -1,
  })
  return true
}

const WALK_FRAMES: Record<Facing, readonly number[]> = {
  down: [0, 1, 6, 1],
  up: [2, 3, 7, 3],
  left: [4, 5, 8, 5],
  right: [4, 5, 8, 5],
}
const ATTACK_START: Record<Facing, number> = { down: 0, up: 4, left: 8, right: 8 }
const elementalSizes = { fire: 64, earth: 70, water: 68 }
const terrainColors: Record<(typeof terrains)[Terrain]['appearance'], [number, number]> = {
  plain: [0x596342, 0x5f6946], forest: [0x394f37, 0x40583c], rock: [0x575951, 0x60625a],
  water: [0x36545a, 0x3e6064], road: [0x8b7654, 0x917b58], peach: [0x624756, 0x6d4f60],
  earth: [0x6b5141, 0x765b48], sand: [0xa78d5e, 0xb19663], snow: [0xb0baba, 0xc0c9c7],
  ice: [0x789ba7, 0x87a9b3], marsh: [0x435a48, 0x4a6250], building: [0x645d53, 0x726859],
}

const joHexColors: Partial<Record<number, [number, number]>> = {
  0: [0x747752, 0x7b7d56], 1: [0x465c39, 0x4d653d],
  10: [0x405348, 0x495c50], 14: [0x503b2e, 0x594230],
  20: [0x51596a, 0x59637a], 22: [0x575b44, 0x62664d], 23: [0x6a5b45, 0x735f47],
}
const webHexDetails: Partial<Record<Terrain, number>> = { P: 14, W: 15, F: 20, B: 22, h: 23, e: 10 }

function drawJoHexDetails(g: Phaser.GameObjects.Graphics, id: number, { x, y }: Point) {
  if (id === 14) {
    g.fillStyle(0x34271d).fillRect(x - 21, y - 4, 42, 10)
    g.fillStyle(0xa27b4f)
    for (let offset = -20; offset <= 20; offset += 8) {
      g.fillRect(x + offset, y - 9, 4, 20).fillTriangle(x + offset - 1, y - 9, x + offset + 2, y - 14, x + offset + 5, y - 9)
    }
  } else if (id === 15) {
    g.fillStyle(0x393631).fillRect(x - 21, y - 8, 42, 16)
    g.fillStyle(0xaba192).fillRect(x - 21, y - 12, 42, 6)
  } else if (id === 20 || id === 22 || id === 23) {
    g.fillStyle(0xaa9470).fillRect(x - 13, y - 5, 26, 17)
    g.fillStyle(id === 20 ? 0x354761 : id === 22 ? 0xa8864b : 0x54352a)
      .fillTriangle(x - 20, y - 3, x, y - 18, x + 20, y - 3)
    g.fillStyle(0x3c3328).fillRect(x - 3, y + 4, 6, 8)
  } else if (id === 10) {
    g.lineStyle(2, 0x799080, 0.55).lineBetween(x - 17, y - 4, x + 4, y - 4)
      .lineBetween(x - 4, y + 5, x + 15, y + 5)
  }
}

type MapProps = {
  expedition?: boolean
  map: readonly string[]
  grid?: Grid
  image?: string
  layout?: BoardLayout
  units?: Unit[]
  selected?: string
  moves?: Set<string>
  range?: Set<string>
  affected?: Set<string>
  castRange?: Set<string>
  effectArea?: Set<string>
  aim?: Point
  flooded?: readonly Point[]
  burning?: readonly Point[]
  extinguishedTerrain?: readonly string[]
  path?: Point[]
  targets?: Set<string>
  events?: BattleEvent[]
  onPlaybackEnd?: () => void
  followAction?: boolean
  paused?: boolean
  speed?: number
  cameraPoint?: Point
  predictions?: { point: Point; text: string }[]
  onTurnBoundary?: (banner: boolean, enemy: boolean) => void
  focusOnTarget?: boolean
  onHover?: (point: Point | null) => void
  onCell?: (point: Point) => void
}

function drawTerrain(g: Phaser.GameObjects.Graphics, terrain: Terrain, x: number, y: number, seed: number) {
  const { appearance } = terrains[terrain]
  const palette = terrainColors[appearance]
  g.fillStyle(palette[seed % 2]).fillRect(x, y, TILE, TILE)
  if (appearance === 'forest' || appearance === 'peach') {
    for (let i = 0; i < 3; i++) {
      const px = x + 10 + i * 16
      const py = y + 11 + (seed + i * 21) % 22
      g.fillStyle(0x24392b).fillRect(px + 5, py + 17, 4, 14)
      g.fillStyle(0x29402e).fillTriangle(px, py + 20, px + 7, py, px + 14, py + 20)
      g.fillStyle(appearance === 'peach' ? 0xd28a9a : 0x66754c).fillTriangle(px, py + 15, px + 7, py, px + 7, py + 18)
    }
  } else if (appearance === 'rock') {
    g.fillStyle(0x383c37).fillTriangle(x + 7, y + 49, x + 34, y + 10, x + 56, y + 50)
    g.fillStyle(0x86877a).fillTriangle(x + 11, y + 47, x + 34, y + 10, x + 31, y + 44)
    g.fillStyle(0x646658).fillTriangle(x + 7, y + 50, x + 24, y + 28, x + 37, y + 50)
  } else if (appearance === 'building') {
    g.fillStyle(0x9d8a70).fillRect(x + 16, y + 28, 32, 24)
    g.fillStyle(0x4b3a33).fillTriangle(x + 10, y + 30, x + 32, y + 12, x + 54, y + 30)
    g.fillRect(x + 28, y + 39, 8, 13)
  } else {
    for (let i = 0; i < 5; i++) {
      const px = x + 5 + (seed + i * 19) % 45
      const py = y + 7 + (seed * 3 + i * 13) % 48
      const color = appearance === 'water' ? 0x659296 : appearance === 'road' ? 0xa39065 : 0x85905f
      g.fillStyle(color, 0.45).fillRect(px, py, appearance === 'water' ? 11 : 4, 2)
      if (appearance === 'plain') g.fillRect(px + 2, py - 3, 2, 3)
    }
  }
  g.lineStyle(1, 0x20271a, 0.5).strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1)
}

const expeditionModels = { infantry: 'pikeman', shield: 'shieldInfantry', cavalry: 'lightCavalry', ranged: 'crossbowman' } as const

const EXPEDITION_TROOP_SCALE = 1.22
// Source rectangles in the 1280px atlas, with the transparent cell margins removed.
const troopFrames = {
  shield: [146, 75, 355, 500, 20], infantry: [800, 8, 340, 565, 24],
  cavalry: [24, 643, 575, 584, 22], ranged: [780, 715, 395, 515, 19],
} as const

function troopTexture(scene: Phaser.Scene, kind: keyof typeof troopFrames, team: string) {
  const key = `troop:${kind}:${team}`
  if (scene.textures.exists(key)) return key
  const [x,y,w,h] = troopFrames[kind]
  const sheet = scene.textures.get('troop-atlas').getSourceImage() as HTMLImageElement
  const texture = scene.textures.createCanvas(key, Math.round(96*w/h), 96)!
  const ctx = texture.context
  ctx.imageSmoothingQuality = 'high'
  const ratio = sheet.naturalWidth / 1280
  ctx.drawImage(sheet, x*ratio,y*ratio,w*ratio,h*ratio, 0,0,texture.width,texture.height)
  // Swap only the blue cloth palette, preserving metal, leather and skin.
  if (team !== 'ally') {
    const pixels = ctx.getImageData(0,0,texture.width,texture.height)
    const data = pixels.data
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i+1], b = data[i+2]
      if (b < g + 12 || b < r + 18) continue
      data[i] = team === 'enemy' ? b * 1.25 : r
      data[i+1] = team === 'enemy' ? r : b
      data[i+2] = team === 'enemy' ? r * .8 : g
    }
    ctx.putImageData(pixels,0,0)
  }
  texture.refresh()
  return key
}

function drawUnit(g: Phaser.GameObjects.Graphics, unit: Unit, x: number, y: number, selected: boolean,
  fallback: ReturnType<typeof unitFormation> | undefined, facing: Facing, stride: number) {
  const base = unit.side === 'ally' ? 0x98c4cc : 0xe0856d
  const dark = unit.side === 'ally' ? 0x33596b : 0x79382d
  const opacity = unit.done ? 0.58 : 1
  g.fillStyle(0x172018, 0.6).fillEllipse(x + 32, y + 48, 44, 14)
  if (selected) g.lineStyle(2, 0xffd484).strokeEllipse(x + 32, y + 46, 44, 16)
  if (fallback) for (const position of fallback.positions) {
    const { scale } = fallback
    g.save().translateCanvas(x + position.x - 32 * scale, y + position.y - 49 * scale).scaleCanvas(scale, scale)
    const faceOffset = facing === 'left' ? -4 : facing === 'right' ? 4 : 0
    g.fillStyle(0x23251e, opacity).fillRect(18, 25, 29, 19)
    g.fillStyle(dark, opacity).fillRect(20, 25, 25, 18)
    g.fillStyle(0x23251e, opacity).fillRect(21, 43 + stride, 8, 6).fillRect(37, 43 - stride, 7, 6)
    g.fillStyle(base, opacity).fillRect(23, 26, 19, 5).fillRect(28, 31, 8, 11)
    g.fillStyle(facing === 'up' ? dark : 0xd9a981, opacity).fillRect(26 + faceOffset, 15, 14, 10)
    g.fillStyle(dark, opacity).fillRect(23, 11, 19, 7)
    g.fillStyle(base, opacity).fillRect(26, 9, 13, 5)
    if (unit.role === 'lightCavalry' && unit.morale !== undefined) {
      g.fillStyle(dark, opacity).fillEllipse(32, 41, 38, 17)
      g.fillStyle(base, opacity).fillEllipse(47, 33, 12, 14)
      g.fillStyle(dark, opacity).fillRect(22, 43, 5, 10).fillRect(41, 43, 5, 10)
      g.fillStyle(0xe1d9c5, opacity).fillRect(45, 18, 3, 12)
    } else if (unit.role === 'pikeman' && unit.morale !== undefined) {
      g.fillStyle(0xa57a4e, opacity).fillRect(45, 13, 3, 32)
      g.fillStyle(0xe1d9c5, opacity).fillTriangle(42, 15, 51, 15, 46, 5)
    } else if (roles[unit.role].sprite === 'guard') {
      g.fillStyle(0x252720, opacity).fillRect(14, 29, 13, 16)
      g.fillStyle(base, opacity).fillRect(16, 30, 9, 11)
    } else if (roles[unit.role].sprite === 'bow') {
      g.lineStyle(2, 0xf2ce8a, opacity).strokeCircle(46, 29, 7)
      g.lineBetween(46, 21, 46, 37)
    } else {
      g.fillStyle(roles[unit.role].sprite === 'sage' ? 0xffd78c : 0xe1d9c5, opacity).fillRect(45, 19, 3, 23)
      g.fillRect(42, 37, 9, 2)
    }
    g.restore()
  }
  if (unit.captain) g.fillStyle(0xffd485).fillTriangle(x + 8, y + 8, x + 15, y + 8, x + 11.5, y + 12)
  g.fillStyle(0x1b201a).fillRect(x + 3, y + 57, TILE - 6, 5)
  g.fillStyle(base).fillRect(x + 4, y + 58, Math.ceil((TILE - 8) * unit.currentHP / unit.hp), 3)
}

export default function BattleMap(props: MapProps) {
  const grid = props.grid
  const hex = grid === 'hex'
  const geometry = useMemo(() => boardGeometry(props.map, grid, props.layout), [props.map, grid, props.layout])
  const { width, height, center } = geometry
  const image = props.image
  const expedition = !!props.expedition
  // Keep legacy battles intact while expedition attacks use only the unit animation.
  const showAttackEffects = !expedition
  const eventDuration = (event: BattleEvent) => 'move' in event ? (event.move.path.length - 1) * STEP_MS
    : 'turn' in event ? 900 : 'confusion' in event ? CONFUSION_MS
    : 'pin' in event ? PIN_MS : 'silence' in event ? SILENCE_MS
    : expedition && event.impact.artId === 'strike' ? STRIKE_CHARGE_MS + STRIKE_SWING_MS + IMPACT_MS - HIT_MS
    : event.flameCells ? HIT_MS + (event.flameCells.length - 1) * FLAME_STEP_MS + FLAME_CELL_MS
    : showAttackEffects && event.impact.element ? ELEMENTAL_IMPACT_MS : IMPACT_MS
  const isBattle = props.units !== undefined
  const localGraphics = useContext(LocalGraphicsContext)
  const sprites = useRef(localGraphics)
  const host = useRef<HTMLDivElement>(null)
  const current = useRef(props)
  const redraw = useRef<() => void>(() => {})
  const cursor = useRef<Point | null>(null)
  const [boardError, setBoardError] = useState(false)
  const [keyboardCell, setKeyboardCell] = useState<Point | null>(null)
  const cursorUnit = keyboardCell && props.units?.find(unit => unit.currentHP > 0 && key(unit) === key(keyboardCell))
  const cursorAction = keyboardCell && (props.moves?.has(key(keyboardCell)) ? '이동 가능'
    : props.affected?.has(key(keyboardCell)) ? '실제 적용 대상'
    : props.effectArea?.has(key(keyboardCell)) ? '효과 범위'
    : props.range?.has(key(keyboardCell)) ? '선택 가능'
    : props.castRange?.has(key(keyboardCell)) ? '사거리 안, 선택 불가' : '일반 지형')

  useEffect(() => {
    current.current = props
    sprites.current = localGraphics
    if (!props.onCell) cursor.current = null
    redraw.current()
  }, [props, localGraphics])

  useEffect(() => {
    if (props.focusOnTarget) host.current?.focus({ preventScroll: true })
  }, [props.focusOnTarget])

  useEffect(() => {
    if (boardError && current.current.events?.length) current.current.onPlaybackEnd?.()
  }, [boardError, props.events])

  useEffect(() => {
    const parent = host.current!
    const renderScale = isBattle ? 2 : 1
    let game: Phaser.Game | undefined
    let advance = () => {}
    try {
      game = new Phaser.Game({
        type: Phaser.CANVAS,
        parent,
        width: width * renderScale,
        height: height * renderScale,
        transparent: !!image || hex,
        antialias: true,
        disableContextMenu: true,
        banner: false,
        audio: { noAudio: true },
        scene: {
          update() { advance() },
          preload(this: Phaser.Scene) {
            if (expedition) {
              this.load.image('expedition-terrain', terrainAtlasUrl)
              this.load.image('troop-atlas', troopAtlasUrl)
              if (import.meta.env.DEV) this.load.spritesheet('yeonggeol', '/yeonggeol-units.png', { frameWidth: 64, frameHeight: 64 })
            }
            if (import.meta.env.DEV && !expedition) this.load.image(FIRE_TERRAIN_TEXTURE, '/jo-game/fire-terrain.bmp')
          },
          create(this: Phaser.Scene) {
            this.cameras.main.setZoom(renderScale).setOrigin(0, 0)
            const viewport = parent.parentElement
            function showPoint(point: Point, follow = false) {
              if (!viewport) return
              const x = point.x * parent.offsetWidth / width
              const y = point.y * parent.offsetHeight / height
              if (follow || x < viewport.scrollLeft || x >= viewport.scrollLeft + viewport.clientWidth) {
                viewport.scrollLeft = x - viewport.clientWidth / 2
              }
              if (follow || y < viewport.scrollTop || y >= viewport.scrollTop + viewport.clientHeight) {
                viewport.scrollTop = y - viewport.clientHeight / 2
              }
            }
            const captain = current.current.units?.find((unit) => unit.captain && unit.currentHP > 0)
            if (captain) showPoint(center(captain))
            const terrainGraphics = this.add.graphics().setDepth(-2)
            const ground = expedition && hex && !image ? this.textures.createCanvas('expedition-map',
              Math.ceil(width * renderScale), Math.ceil(height * renderScale)) : null
            if (ground) {
              ground.context.scale(renderScale, renderScale)
              const atlas = this.textures.exists('expedition-terrain') ? this.textures.get('expedition-terrain').getSourceImage() : undefined
              paintExpeditionLandscape(ground.context, current.current.map, geometry, atlas instanceof HTMLImageElement ? atlas : undefined)
              ground.refresh()
              this.add.image(0, 0, 'expedition-map').setOrigin(0).setScale(1 / renderScale).setDepth(-3)
            }
            const graphics = this.add.graphics()
            const rims = this.add.graphics().setDepth(.8)
            const hitGraphics = this.add.graphics().setDepth(0.5)
            const statusGraphics = this.add.graphics().setDepth(1.5)
            const hasFireTexture = createFireAnimation(this)
            const effectSprites = new Map<string, Phaser.GameObjects.Sprite>()
            const scene = this
            function effectTexture(element: BattleElement) {
              const art = sprites.current?.effects[element]
              if (!art) return
              const texture = `battle-element-${element}`
              const size = art.naturalWidth
              const frames = Math.floor(art.naturalHeight / size)
              if (!size || frames < 5) return
              if (!scene.textures.exists(texture)) {
                scene.textures.addSpriteSheet(texture, art, { frameWidth: size, frameHeight: size })
              }
              return { texture, frames }
            }
            function drawElement(id: string, element: BattleElement, x: number, y: number, time: number) {
              const progress = Phaser.Math.Clamp((time - HIT_MS) / (ELEMENTAL_IMPACT_MS - HIT_MS), 0, 1)
              if (expedition) paintElementBurst(hitGraphics, element, x, y, progress)
              const alpha = element === 'fire' && time >= FIRE_SETTLE_MS
                ? (ELEMENTAL_IMPACT_MS - time) / (ELEMENTAL_IMPACT_MS - FIRE_SETTLE_MS) : 1
              const art = effectTexture(element) ?? (element === 'fire' && hasFireTexture
                ? { texture: FIRE_ANIMATION, frames: FIRE_FRAME_COUNT } : undefined)
              if (art) {
                let sprite = effectSprites.get(id)
                if (!sprite) {
                  sprite = scene.add.sprite(x, y, art.texture).setOrigin(0.5, 0.85).setDepth(0.5)
                  effectSprites.set(id, sprite)
                }
                sprite.setTexture(art.texture, Math.min(art.frames - 1, Math.floor(progress * art.frames)))
                  .setDisplaySize(elementalSizes[element], elementalSizes[element]).setPosition(x, y).setAlpha(alpha).setVisible(true)
                return
              }
              const spread = 8 + progress * 25
              const opacity = Math.sin(Math.PI * progress)
              if (element === 'earth') {
                hitGraphics.fillStyle(0xa88351, opacity)
                for (const direction of [-1, 0, 1]) {
                  const offset = direction * spread
                  const lift = spread * (direction === 0 ? 0.8 : 0.5)
                  hitGraphics.fillTriangle(x + offset - 5, y, x + offset + 2, y - lift, x + offset + 7, y)
                }
              } else if (element === 'water') {
                hitGraphics.lineStyle(3, 0x7ad5ec, opacity).strokeEllipse(x, y - 3, spread * 2, spread * 0.7)
                hitGraphics.lineStyle(2, 0xc8f4ff, opacity).strokeEllipse(x, y - 9, spread * 1.65, spread * 0.55)
              }
            }
            function fillCell(layer: Phaser.GameObjects.Graphics, point: Point, color: number, alpha = 1, inset = 0) {
              layer.fillStyle(color, alpha)
              if (hex) layer.fillPoints(geometry.corners(point, inset), true)
              else {
                const { x, y } = geometry.corners(point, inset)[0]
                layer.fillRect(x, y, TILE - 2 * inset, TILE - 2 * inset)
              }
            }
            function outlineCell(layer: Phaser.GameObjects.Graphics, point: Point, color: number, thickness: number, alpha: number, inset: number) {
              layer.lineStyle(thickness, color, alpha)
              if (hex) layer.strokePoints(geometry.corners(point, inset), true)
              else {
                const { x, y } = geometry.corners(point, inset)[0]
                layer.strokeRect(x, y, TILE - 2 * inset, TILE - 2 * inset)
              }
            }
            const fireTiles = new Map<string, Phaser.GameObjects.Sprite>()
            const unitImages = new Map<string, Phaser.GameObjects.Image>()
            const labels = new Map<string, { className: Phaser.GameObjects.Text; hp: Phaser.GameObjects.Text }>()
            const resultLabels = new Map<string, Phaser.GameObjects.Text>()
            const techniqueLabel = this.add.text(0, 0, '', { fontFamily: '"Batang", serif', fontStyle: 'bold',
              fontSize: '17px', backgroundColor: '#492e22', color: '#ffdf9d', padding: { x: 8, y: 3 }, resolution: renderScale,
            }).setOrigin(.5, 1).setDepth(4).setVisible(false)
            let previousEvents: MapProps['events']
            let lastFrame = 0
            let lastPoint: Point | undefined
            const forecasts: Phaser.GameObjects.Text[] = []
            let elapsed = 0
            let duration = 0
            advance = () => {
              const events = current.current.events
              if (!events?.length) return
              const now = performance.now()
              if (events !== previousEvents) {
                previousEvents = events
                elapsed = 0
                lastFrame = now
                duration = events.reduce((total, event) => total + eventDuration(event), 0)
              }
              if (!current.current.paused) elapsed += (now - lastFrame) * (current.current.speed ?? 1)
              lastFrame = now
              if (current.current.paused) return
              redraw.current()
              if (elapsed >= duration) current.current.onPlaybackEnd?.()
            }
            redraw.current = () => {
              const { map, units = [], selected, moves, range, path = [], targets, events, affected, castRange, effectArea, aim, burning, extinguishedTerrain } = current.current
              const poses = new Map<string, { point?: Point; facing: Facing; step?: number }>()
              let enemy = false
              let banner = false
              let actingId: string | undefined
              const hp = new Map<string, number>()
              const receivingImpacts = new Map<string, { hit: BattleHit; time: number }>()
              let march: { unit: string; start: Point; end: Point; cell: Point; progress: number } | undefined
              const floodedCells = new Set(current.current.flooded?.map(key))
              const burningCells = new Set(burning?.map(key))
              let visibleImpact: { impact: BattleImpact; time: number; strikeTime?: number } | undefined
              let flameCells: { point: Point; progress: number }[] = []
              let statusEffect: { kind: 'confusion' | 'pin' | 'silence'; targets: string[]; progress: number } | undefined
              let remaining = events === previousEvents ? elapsed : 0
              for (const event of events ?? []) {
                if (remaining < 0) break
                if ('turn' in event) {
                  enemy = true
                  banner = remaining < eventDuration(event)
                  remaining -= eventDuration(event)
                  continue
                }
                if ('confusion' in event || 'pin' in event || 'silence' in event) {
                  const duration = eventDuration(event)
                  if (remaining < duration) {
                    const progress = remaining / duration
                    statusEffect = 'confusion' in event
                      ? { kind: 'confusion', targets: event.confusion, progress }
                      : 'pin' in event ? { kind: 'pin', targets: event.pin, progress }
                      : { kind: 'silence', targets: event.silence, progress }
                  }
                  remaining -= duration
                  continue
                }
                if ('impact' in event) {
                  const impact = event.impact
                  const impactDuration = eventDuration(event)
                  const strikeTime = expedition && impact.artId === 'strike' ? remaining - STRIKE_CHARGE_MS : undefined
                  const time = strikeTime === undefined ? remaining : strikeTime + HIT_MS - STRIKE_SWING_MS
                  const impacts = [impact, ...(event.additionalImpacts ?? [])]
                  const pose = poses.get(impact.attacker)
                  poses.set(impact.attacker, { ...pose, facing: impact.facing, step: 0 })
                  for (const hit of impacts) {
                    const flameIndex = event.flameCells?.findIndex(cell => cell.target === hit.target) ?? -1
                    const hitTime = time - Math.max(0, flameIndex) * FLAME_STEP_MS
                    if (hitTime >= HIT_MS) {
                      hp.set(hit.target, hit.remainingHP)
                      if (remaining < impactDuration) receivingImpacts.set(hit.target, { hit, time: hitTime })
                      if (hit.burningTile && hitTime >= FIRE_SETTLE_MS) burningCells.add(key(hit.burningTile))
                    }
                  }
                  if (remaining < impactDuration) {
                    visibleImpact = { impact, time, strikeTime }
                    actingId = impact.attacker
                    flameCells = event.flameCells?.flatMap(({ point }, index) => {
                      const progress = (remaining - HIT_MS - index * FLAME_STEP_MS) / FLAME_CELL_MS
                      return progress >= 0 && progress < 1 ? [{ point, progress }] : []
                    }) ?? []
                  }
                  remaining -= impactDuration
                  continue
                }
                const movement = event.move
                const last = movement.path.length - 1
                if (remaining < last * STEP_MS) actingId = movement.unit
                const step = Math.min(remaining / STEP_MS, last)
                const segment = Math.min(Math.floor(step), last - 1)
                const from = movement.path[segment]
                const to = movement.path[segment + 1]
                const progress = step - segment
                const start = center(from)
                const end = center(to)
                if (expedition && step < last) march = { unit: movement.unit, start, end, cell: progress < .5 ? from : to, progress }
                poses.set(movement.unit, {
                  point: { x: Phaser.Math.Linear(start.x, end.x, progress), y: Phaser.Math.Linear(start.y, end.y, progress) },
                  facing: facingBetween(from, to, grid),
                  step: step < last ? Math.floor(progress * 4) : 0,
                })
                remaining -= last * STEP_MS
              }
              if (events?.length) current.current.onTurnBoundary?.(banner, enemy)
              const actor = current.current.followAction && units.find(({ id }) => id === actingId)
              const {cameraPoint, predictions = [], paused} = current.current
              if (cameraPoint && cameraPoint !== lastPoint) {
                lastPoint = cameraPoint
                showPoint(center(cameraPoint), true)
              } else if (actor && !paused) showPoint(poses.get(actor.id)?.point ?? center(actor), true)
              forecasts.forEach(label => label.setVisible(false))
              predictions.forEach(({point, text}, index) => {
                const {x,y} = center(point)
                const label = forecasts[index] ??= this.add.text(0,0,'', {
                  fontSize:'13px',fontFamily:'sans-serif',fontStyle:'bold',align:'center',
                  color:'#ffdf95', backgroundColor:'#211e21', padding:{x:4,y:2}, resolution:renderScale,
                }).setDepth(8).setOrigin(.5,1)
                label.setText(text).setVisible(true)
                label.setPosition(Phaser.Math.Clamp(x,label.width/2,width-label.width/2), y < label.height+30 ? y+label.height+28 : y-28)
              })
              terrainGraphics.clear()
              graphics.clear()
              rims.clear()
              hitGraphics.clear()
              statusGraphics.clear()
              for (const { point, progress } of flameCells) {
                fillCell(hitGraphics, point, 0xf16a25, Math.sin(progress * Math.PI) * .26, 3)
                const { x, y } = center(point)
                paintFlameCell(hitGraphics, x, y, progress)
              }
              techniqueLabel.setVisible(false)
              if (visibleImpact) {
                const { impact, time, strikeTime } = visibleImpact
                const source = units.find(unit => unit.id === impact.attacker)
                const target = units.find(unit => unit.id === impact.target)
                if (source?.morale !== undefined && target) {
                  const from = poses.get(source.id)?.point ?? center(source)
                  if (strikeTime !== undefined && strikeTime >= 0) {
                    const to = poses.get(target.id)?.point ?? center(target)
                    paintChargedStrike(statusGraphics, from, to, strikeTime, STRIKE_SWING_MS)
                  } else if (showAttackEffects) {
                    const to = poses.get(target.id)?.point ?? center(target)
                    paintStrike(hitGraphics, impact, source, from, to, time, HIT_MS)
                  }
                  if (impact.technique && strikeTime === undefined) {
                    techniqueLabel.setText(source.name + ' · ' + impact.technique)
                      .setPosition(Phaser.Math.Clamp(from.x, techniqueLabel.width / 2, width - techniqueLabel.width / 2),
                        Math.max(techniqueLabel.height + 3, from.y - 26)).setVisible(true)
                  }
                }
              }
              for (const sprite of effectSprites.values()) sprite.setVisible(false)
              for (const label of resultLabels.values()) label.setVisible(false)
              for (const sprite of unitImages.values()) sprite.setVisible(false)
              for (const label of labels.values()) {
                label.className.setVisible(false)
                label.hp.setVisible(false)
              }
              const fireTexture = effectTexture('fire')
              if (fireTexture && !this.anims.exists(TERRAIN_FLAME)) {
                this.anims.create({
                  key: TERRAIN_FLAME, frames: [2, 3, 4, 3].map((frame) => ({ key: fireTexture.texture, frame })),
                  frameRate: 8, repeat: -1,
                })
              }
              const terrainFire = fireTexture?.texture ?? FIRE_ANIMATION
              const fireAnimation = fireTexture ? TERRAIN_FLAME : FIRE_ANIMATION
              for (const tile of fireTiles.values()) tile.setVisible(false)
              map.forEach((row, y) => [...row].forEach((cell, x) => {
                const point = { x, y }
                if (cell === OUTSIDE_CELL) {
                  fillCell(terrainGraphics, point, 0x111810, 0.72)
                  return
                }
                const location = key(point)
                const sourceTerrain = joTerrainId(map, point)
                const fire = burningCells.has(location) || (sourceTerrain === JO_FIRE_TERRAIN && !extinguishedTerrain?.includes(location))
                if (image && geometry.image) {
                  outlineCell(terrainGraphics, point, 0x20271a, 1, 0.65, 0.5)
                } else if (hex && !ground) {
                  const palette = sourceTerrain === undefined
                    ? terrainColors[isTerrain(cell) ? terrains[cell].appearance : 'plain']
                    : joHexColors[sourceTerrain] ?? terrainColors.plain
                  fillCell(terrainGraphics, point, palette[(x + y) % 2])
                  outlineCell(terrainGraphics, point, 0x20271a, 1, 0.8, 0.5)
                  const detail = sourceTerrain ?? (isTerrain(cell) ? webHexDetails[cell] : undefined)
                  if (detail !== undefined) drawJoHexDetails(terrainGraphics, detail, center(point))
                } else if (!hex && isTerrain(cell)) {
                  const pixel = geometry.corners(point)[0]
                  drawTerrain(terrainGraphics, cell, pixel.x, pixel.y, x * 17 + y * 29)
                }
                if (fire && (fireTexture || hasFireTexture)) {
                  let tile = fireTiles.get(location)
                  if (!tile) {
                    const pixel = center(point)
                    tile = this.add.sprite(pixel.x, pixel.y + 12, terrainFire, fireTexture ? 2 : 0)
                      .setOrigin(0.5, 0.85).setDepth(-1)
                    tile.play(fireAnimation)
                    fireTiles.set(location, tile)
                  }
                  if (tile.texture.key !== terrainFire) tile.play(fireAnimation)
                  tile.setDisplaySize(53, 53).setVisible(true)
                } else if (fire) {
                  fillCell(terrainGraphics, point, 0xe85e24, 0.45)
                }
                if (floodedCells.has(location)) fillCell(terrainGraphics, point, 0x168ce2, 0.48)
                if (castRange?.has(location)) {
                  fillCell(graphics, point, 0x69bcff, 0.14)
                  outlineCell(graphics, point, 0x80ccff, 1, 0.85, 2)
                }
                if (range?.has(location)) {
                  fillCell(graphics, point, 0xf18767, 0.24, 1)
                  outlineCell(graphics, point, 0xf79d80, 1, 0.65, 3)
                }
                if (moves?.has(location)) {
                  fillCell(graphics, point, 0x9edce9, 0.27, 1)
                  outlineCell(graphics, point, 0x9edce9, 1, 0.8, 3)
                }
              }))
              for (const cell of effectArea ?? []) {
                const [x,y] = cell.split(',').map(Number)
                fillCell(graphics, {x,y}, 0xffcf63, 0.28)
                outlineCell(graphics, {x,y}, 0xffd779, 1, 0.85, 2)
              }
              for (const cell of affected ?? []) {
                const [x, y] = cell.split(',').map(Number)
                fillCell(graphics, { x, y }, 0xffd066, 0.55)
              }
              if (aim) outlineCell(graphics, aim, 0xffffff, 1, 1, 4)
              const origin = units.find((unit) => unit.id === selected)
              if (origin && path.length) {
                graphics.lineStyle(5, 0xdaf9ff, 0.92).beginPath()
                const start = center(origin)
                graphics.moveTo(start.x, start.y)
                for (const point of path) {
                  const pixel = center(point)
                  graphics.lineTo(pixel.x, pixel.y)
                }
                graphics.strokePath()
                const end = center(path[path.length - 1])
                graphics.fillStyle(0xdaf9ff).fillCircle(end.x, end.y, 6)
              }
              for (const original of units) {
                const unit = { ...original, currentHP: hp.get(original.id) ?? original.currentHP }
                const attack = visibleImpact?.impact
                const time = visibleImpact?.time ?? 0
                const strikeTime = visibleImpact?.strikeTime
                const striking = strikeTime !== undefined && attack?.attacker === unit.id
                const charging = striking && strikeTime < 0
                const attacking = attack?.attacker === unit.id && !charging &&
                  (expedition ? time < HIT_MS * 2 : !attack.element || time < 500)
                const reception = receivingImpacts.get(unit.id)
                const receiving = reception?.hit
                if (unit.currentHP <= 0 && !receiving) continue
                if (targets?.has(unit.id)) {
                  fillCell(graphics, unit, 0xf18767, 0.35)
                  outlineCell(graphics, unit, 0xf79d80, 2, 1, 2)
                }
                const pose = poses.get(unit.id)
                const position = pose?.point ?? center(unit)
                const strikeSource = strikeTime !== undefined && receiving && attack?.target === unit.id
                  ? units.find(other => other.id === attack.attacker) : undefined
                const sourcePosition = strikeSource && (poses.get(strikeSource.id)?.point ?? center(strikeSource))
                const recoilX = sourcePosition ? position.x - sourcePosition.x : 0
                const recoilY = sourcePosition ? position.y - sourcePosition.y : 0
                const recoilProgress = Phaser.Math.Clamp(((strikeTime ?? 0) - STRIKE_SWING_MS) / 140, 0, 1)
                const recoil = 7 * Math.sin(Math.PI * Math.sqrt(recoilProgress)) / Math.max(1, Math.hypot(recoilX, recoilY))
                const status = statusEffect?.targets.includes(unit.id) ? statusEffect : undefined
                const confusionProgress = status?.kind === 'confusion' ? status.progress : undefined
                const facing = pose?.facing ?? unit.facing ?? 'down'
                const step = pose?.step ?? 0
                const x = position.x - TILE / 2
                const y = position.y - TILE / 2
                const graphicsPack = expedition ? undefined : sprites.current
                const kind = unit.troopClass ?? troopClassFor(unit.role, unit.jo?.classId)
                if (march?.unit === unit.id) {
                  paintMarch(hitGraphics, march.start, march.end, march.progress, map[march.cell.y][march.cell.x], kind === 'cavalry')
                }
                const sharedKey = `${unit.side}-${kind}`
                const spriteKey = graphicsPack?.units[sharedKey] ? sharedKey : `${unit.side}-${roles[unit.role].sprite}`
                const poseType = attacking ? 'attack'
                  : receiving && !receiving.blocked ? 'special' : 'units'
                const guardFrame = receiving?.blocked && receiving.kind !== 'fire' ? 1 : step
                const combatFrame = graphicsPack?.[poseType][spriteKey]
                const textureKey = combatFrame && poseType !== 'units' ? `${spriteKey}-${poseType}` : spriteKey
                const frame = combatFrame ?? graphicsPack?.units[spriteKey]
                const troop = expeditionTroopFor(unit.role)
                const above = units.filter(other => other.id !== unit.id && (hp.get(other.id) ?? other.currentHP) > 0 &&
                  other.y === unit.y - 1 && Math.abs(center(other).x - position.x) < TILE)
                const classic = expedition && this.textures.exists('yeonggeol')
                const miniature = classic || (expedition && this.textures.exists('troop-atlas'))
                const displayHP = receiving ? Math.max(1, unit.currentHP + receiving.damage) : unit.currentHP
                const formation = miniature ? {positions: expeditionFormation(troop,displayHP,unit.hp), scale:1} : unitFormation(unit.currentHP, expedition)
                drawUnit(graphics, expedition ? { ...unit, role: expeditionModels[troop] } : unit, x, y - 2, unit.id === selected, frame || miniature ? undefined : formation, facing, [0, 2, 0, -2][step])
                if (miniature) {
                  const team = unit.guest ? 'guest' : unit.side
                  const action = receiving ? (receiving.blocked ? 'guard' : 'hit')
                    : attacking ? 'attack' : march?.unit === unit.id ? 'move' : 'idle'
                  const orientation = pose?.facing ?? unit.facing ?? (unit.side === 'enemy' ? 'left' : 'right')
                  const progress = time / (2 * HIT_MS)
                  const classicFrame = yeonggeolFrame(troop, team, orientation, action, step, progress)
                  const texture = classic ? 'yeonggeol' : troopTexture(this, troop, team)
                  const target = attacking && units.find(other => other.id === attack.target)
                  const aim = target && (poses.get(target.id)?.point ?? center(target))
                  const dx = aim ? aim.x - position.x : 0
                  const dy = aim ? aim.y - position.y : 0
                  const left = dx ? dx < 0 : orientation === 'left' || (orientation !== 'right' && unit.side === 'enemy')
                  const direction = left ? -1 : 1
                  // Four sprite directions cover six hex neighbours. Follow the exact line of attack.
                  // Pull back, swing through at HIT_MS, hold briefly, then return to the tile.
                  const motion = !attacking ? 0 : striking
                    ? Math.min(1, strikeTime / STRIKE_SWING_MS) * Math.max(0, 1 - Math.max(0, strikeTime - STRIKE_SWING_MS) / 200)
                    : progress < .32 ? -.4 * progress / .32
                    : progress < .5 ? -.4 + 1.4 * (progress - .32) / .18
                    : progress < .64 ? 1 : (1 - progress) / .36
                  const advance = motion * (troop === 'cavalry' ? 7 : troop === 'ranged' ? 3 : 5) / Math.max(1,Math.hypot(dx,dy))
                  formation.positions.forEach((slot, i) => {
                    const feet = hex && above.length ? 35 - (35 - slot.y) * .72 : slot.y
                    const id = `${unit.id}:troop:${i}`
                    let soldier = unitImages.get(id)
                    if (!soldier) {
                      soldier = this.add.image(0,0,texture).setOrigin(.5,1)
                      unitImages.set(id,soldier)
                    }
                    if (classic) {
                      const scale = EXPEDITION_TROOP_SCALE * (troop === 'cavalry' ? .51 : troop === 'ranged' ? .41 : .45)
                      soldier.setTexture(texture, classicFrame).setScale(scale)
                        .setPosition(x + slot.x + dx * advance, y + feet + 8 * scale + dy * advance)
                    } else {
                      const stride = step % 2 && i % 2 === (step === 1 ? 0 : 1) ? 2 : 0
                      soldier.setTexture(texture).setScale(EXPEDITION_TROOP_SCALE * troopFrames[troop][4] / 96)
                        .setPosition(x + slot.x + dx * advance, y + feet - stride + dy * advance)
                        .setFlipX(left).setAngle(direction * motion * (troop === 'infantry' ? 32 : troop === 'shield' ? 22 : 13))
                    }
                    soldier.setPosition(soldier.x + recoilX * recoil, soldier.y + recoilY * recoil)
                      .setDepth(.1 + i / 100).setAlpha(unit.done && !attacking && !charging ? .72 : 1).setVisible(true)
                    if (striking) {
                      const glow = strikeTime <= 0 ? (1 + strikeTime / STRIKE_CHARGE_MS) ** 1.6
                        : Math.max(0, 1 - Math.max(0, strikeTime - 16) / STRIKE_SWING_MS)
                      if (glow > 0) {
                        const glowId = `${id}:strike`
                        let silhouette = unitImages.get(glowId)
                        const whiteTexture = strikeSilhouette(this, soldier.frame)
                        if (!silhouette) {
                          silhouette = this.add.image(0, 0, whiteTexture).setOrigin(.5, 1)
                          unitImages.set(glowId, silhouette)
                        }
                        silhouette.setTexture(whiteTexture).setScale(soldier.scaleX, soldier.scaleY)
                          .setFlipX(soldier.flipX).setAngle(soldier.angle).setPosition(soldier.x, soldier.y)
                          .setDepth(soldier.depth + .001).setAlpha(glow).setVisible(true)
                      }
                    }
                    if (confusionProgress !== undefined) {
                      const fade = Math.sin(Math.PI * confusionProgress)
                      for (const side of [-1, 1]) {
                        const ghostId = `${id}:confusion:${side}`
                        let ghost = unitImages.get(ghostId)
                        if (!ghost) {
                          ghost = this.add.image(0, 0, texture).setOrigin(.5, 1)
                          unitImages.set(ghostId, ghost)
                        }
                        const sway = Math.sin(Math.PI * 2 * confusionProgress + side)
                        ghost.setTexture(texture, soldier.frame.name).setScale(soldier.scaleX, soldier.scaleY)
                          .setFlipX(soldier.flipX).setAngle(soldier.angle + side * fade * 6)
                          .setPosition(soldier.x + side * fade * (7 + sway * 3), soldier.y)
                          .setDepth(soldier.depth - .15).setAlpha(fade * .32).setVisible(true)
                      }
                    }
                  })
                }
                if (confusionProgress !== undefined) {
                  paintConfusion(statusGraphics, position.x, Math.max(11, position.y - 13), confusionProgress)
                }
                if (status?.kind === 'pin') paintPin(statusGraphics, position.x, position.y + 7, status.progress)
                if (status?.kind === 'silence') paintSilence(statusGraphics, position.x, Math.max(15, position.y - 31), status.progress)
                if (expedition) {
                  let name = resultLabels.get(unit.id + ':name')
                  if (!name) {
                    name = this.add.text(0, 0, unit.name, { fontFamily: '"Malgun Gothic", sans-serif', fontSize: '12px',
                      fontStyle: 'bold', color: unit.side === 'ally' ? '#dcf6ff' : '#ffecda', stroke: unit.side === 'ally' ? '#132e42' : '#3d211b', strokeThickness: 3, resolution: renderScale }).setOrigin(.5, .5).setDepth(1)
                    resultLabels.set(unit.id + ':name', name)
                  }
                  name.setText(unit.name).setPosition(position.x, y + 36).setVisible(true)
                }
                if (frame && formation.positions.length) {
                  const attackSheet = !!combatFrame && poseType === 'attack'
                  const specialSheet = !!combatFrame && poseType === 'special'
                  const frameSize = attackSheet ? 64 : FRAME_SIZE
                  const sheet = frame.naturalHeight > frameSize
                  if (!this.textures.exists(textureKey)) {
                    if (sheet) this.textures.addSpriteSheet(textureKey, frame, { frameWidth: frameSize, frameHeight: frameSize })
                    else this.textures.addImage(textureKey, frame)
                  }
                  const frameIndex = attackSheet ? ATTACK_START[facing] + Math.min(3, Math.floor(time / 125))
                    : specialSheet ? (receiving ? 3 : 4) : WALK_FRAMES[facing][guardFrame]
                  for (const [index, position] of formation.positions.entries()) {
                    const key = `${unit.id}:soldier:${index}`
                    let soldier = unitImages.get(key)
                    if (!soldier) {
                      soldier = this.add.image(0, 0, textureKey).setOrigin(0.5, 1)
                      unitImages.set(key, soldier)
                    }
                    soldier.setTexture(textureKey, sheet ? frameIndex : undefined)
                      .setScale(formation.scale * FRAME_SIZE / frameSize).setFlipX(facing === 'right')
                      .setPosition(x + position.x, y + position.y)
                      .setAlpha(unit.done && !attacking ? 0.58 : 1)
                      .setVisible(true)
                  }
                }
                const portrait = sprites.current?.portraitImages[unit.name]
                if (portrait || unit.seven || unit.enemyKind === 'officer') {
                  const texture = `badge:${portrait ? 'face' : 'initial'}:${unit.name}`
                  if (!this.textures.exists(texture)) {
                    const badge = this.textures.createCanvas(texture, 96, 96)!
                    const ctx = badge.context
                    ctx.save()
                    ctx.beginPath()
                    ctx.arc(48, 48, 48, 0, Math.PI * 2)
                    ctx.clip()
                    ctx.fillStyle = '#20232b'
                    ctx.fillRect(0, 0, 96, 96)
                    if (portrait) {
                      const size = Math.min(portrait.naturalWidth, portrait.naturalHeight)
                      ctx.drawImage(portrait, (portrait.naturalWidth - size) / 2, 0, size, size, 0, 0, 96, 96)
                    } else {
                      ctx.fillStyle = '#ffebc3'
                      ctx.font = 'bold 60px "Malgun Gothic", sans-serif'
                      ctx.textAlign = 'center'
                      ctx.textBaseline = 'middle'
                      ctx.fillText(unit.name[0], 48, 51)
                    }
                    ctx.restore()
                    badge.refresh()
                  }
                  const key = `${unit.id}:portrait`
                  let face = unitImages.get(key)
                  if (!face) {
                    face = this.add.image(0, 0, texture).setDepth(1)
                    unitImages.set(key, face)
                  }
                  const active = unit.id === selected || actingId === unit.id
                  const radius = active ? 15 : 13
                  // Keep the portrait clear of the troop counts in the row above.
                  // On a hex grid the space beside a lone neighbour stays open.
                  const offset = hex && above.length === 1 && !pose
                    ? Math.sign(position.x - center(above[0]).x) * 15 : 0
                  const cx = Phaser.Math.Clamp(position.x + offset, radius + 1, width - radius - 1)
                  const clear = !above.length || (offset && Math.abs(cx - center(above[0]).x) >= 30 + radius)
                  const cy = Math.max(radius + 1, y + (clear ? -7 : hex ? 12 : 9))
                  const rim = active ? 0xffd475 : unit.guest ? 0x76dda2 : unit.side === 'ally' ? 0x74caff : 0xff826e
                  rims.fillStyle(0x171722).fillCircle(cx, cy, radius + 1)
                  rims.fillStyle(rim).fillCircle(cx, cy, radius)
                  face.setTexture(texture).setPosition(cx, cy).setDisplaySize(radius * 2 - 4, radius * 2 - 4)
                    .setAlpha(unit.done ? 0.75 : 1).setVisible(true)
                }
                if (reception) {
                  const { hit: receiving, time } = reception
                  if (showAttackEffects && receiving.element) drawElement(unit.id, receiving.element, position.x, position.y + 12, time)
                  let resultLabel = resultLabels.get(unit.id)
                  if (!resultLabel) {
                    resultLabel = this.add.text(0, 0, '', {
                      fontFamily: '"Malgun Gothic", sans-serif', fontSize: '16px', fontStyle: 'bold', resolution: renderScale,
                      stroke: '#15130e', strokeThickness: 4,
                    }).setOrigin(0.5).setDepth(2)
                    resultLabels.set(unit.id, resultLabel)
                  }
                  const text = receiving.blocked ? (receiving.kind === 'fire' ? '실패' : '방어') : `-${receiving.damage}`
                  resultLabel.setText(receiving.kind === 'counter' ? `반격 · ${text}` : text)
                    .setColor(receiving.blocked ? '#d2ecfa' : '#ffd782')
                    .setPosition(x + TILE / 2, y + 8 - (time - HIT_MS) / 24).setVisible(true)
                }
                let label = labels.get(unit.id)
                if (!label) {
                  const style = {
                    fontFamily: '"Malgun Gothic", "Apple SD Gothic Neo", sans-serif',
                    fontSize: '10px',
                    resolution: renderScale,
                    fontStyle: 'bold',
                    padding: { x: expedition ? 1 : 3, y: 0 },
                    backgroundColor: '#181b16',
                  }
                  label = {
                    className: this.add.text(0, 0, '', style).setOrigin(0, 1).setDepth(1),
                    hp: this.add.text(0, 0, '', style).setOrigin(1, 1).setDepth(1),
                  }
                  labels.set(unit.id, label)
                }
                const color = unit.id === selected ? '#ffe1a0' : unit.side === 'ally' ? '#d2f4ff' : '#ffc7b8'
                const className = kind ? (expedition ? expeditionTroopClasses[expeditionTroopFor(unit.role)] : troopClasses[kind]) : '분류 보류'
                label.hp.setText(String(unit.currentHP)).setPosition(x + TILE - 3, y + 55).setColor(color).setVisible(true)
                label.className.setText(expedition ? className : `${unit.name} ${className}`).setScale(1)
                  .setPosition(x + 3, y + 55).setColor(color).setVisible(true)
                const availableWidth = TILE - 8 - label.hp.width
                label.className.setScale(Math.min(1, availableWidth / label.className.width), 1)
                if (expedition) {
                  const statuses = [
                    unit.captain && '장',
                    (sevenEffect(unit, 'confusion') || unit.confusedUntil !== undefined) && '혼',
                    sevenEffect(unit, 'silence') && '봉',
                    sevenEffect(unit, 'burn') && '화',
                    (sevenEffect(unit, 'pin') || unit.pinnedUntil !== undefined) && '저',
                    sevenEffect(unit, 'attack') > 0 && '공↑',
                    (sevenEffect(unit, 'defense') > 0 || sevenEffect(unit, 'guard') > 0) && '방↑',
                    (sevenEffect(unit, 'attack') < 0 || sevenEffect(unit, 'defense') < 0) && '약',
                    unit.done && '✓',
                  ].filter(Boolean)
                  if (statuses.length) {
                    const id = unit.id + ':status'
                    let status = resultLabels.get(id)
                    if (!status) {
                      status = this.add.text(0, 0, '', {
                        fontFamily: '"Malgun Gothic", sans-serif', fontSize: '9px', fontStyle: 'bold',
                        color: '#f6d994', backgroundColor: '#21232b', padding: { x: 2, y: 1 }, resolution: renderScale,
                      }).setOrigin(.5, 1).setDepth(1.5)
                      resultLabels.set(id, status)
                    }
                    status.setText(statuses.join(' ')).setScale(1)
                    status.setScale(Math.min(1, (TILE - 6) / status.width))
                      .setPosition(position.x, Math.max(14, y - 22)).setVisible(true)
                  }
                }
              }
              const focus = cursor.current
              if (focus) outlineCell(graphics, focus, 0xfff2b8, 2, 1, 3)
            }
            redraw.current()
          },
        },
      })
    } catch {
      setBoardError(true)
    }
    return () => {
      redraw.current = () => {}
      game?.destroy(true)
    }
  }, [geometry, width, height, center, grid, hex, image, isBattle, expedition])

  const pointerGesture = useRef<{ id: number; x: number; y: number; left: number; top: number; dragging: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  function pointAt(clientX: number, clientY: number) {
    const bounds = host.current?.getBoundingClientRect()
    if (!bounds?.width || !bounds.height) return null
    return geometry.cellAt({
      x: (clientX - bounds.left) * width / bounds.width,
      y: (clientY - bounds.top) * height / bounds.height,
    })
  }

  function endGesture() {
    pointerGesture.current = null
    setDragging(false)
  }

  return <div className={isBattle ? 'board-frame board-viewport' : 'board-frame'}
    data-grid={grid}
    data-dragging={dragging || undefined}
    onPointerDown={(event) => {
      if (!isBattle || event.button !== 0 || pointerGesture.current || !pointAt(event.clientX, event.clientY)) return
      const viewport = event.currentTarget
      viewport.setPointerCapture(event.pointerId)
      pointerGesture.current = {
        id: event.pointerId, x: event.clientX, y: event.clientY,
        left: viewport.scrollLeft, top: viewport.scrollTop, dragging: false,
      }
    }}
    onPointerMove={(event) => {
      const gesture = pointerGesture.current
      if (!gesture) {
        props.onHover?.(pointAt(event.clientX, event.clientY))
        return
      }
      if (gesture.id !== event.pointerId) return
      const dx = event.clientX - gesture.x
      const dy = event.clientY - gesture.y
      if (!gesture.dragging && Math.hypot(dx, dy) < 6) return
      if (!gesture.dragging) {
        gesture.dragging = true
        setDragging(true)
        props.onHover?.(null)
      }
      event.currentTarget.scrollLeft = gesture.left - dx
      event.currentTarget.scrollTop = gesture.top - dy
    }}
    onPointerUp={(event) => {
      const gesture = pointerGesture.current
      if (!gesture || gesture.id !== event.pointerId) return
      endGesture()
      if (gesture.dragging || Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) >= 6) return
      const point = pointAt(event.clientX, event.clientY)
      if (point) props.onCell?.(point)
    }}
    onLostPointerCapture={(event) => {
      if (pointerGesture.current?.id === event.pointerId) endGesture()
    }}
    onPointerLeave={() => props.onHover?.(null)}
  >
    <div
      ref={host}
      className="board"
      style={{
        aspectRatio: `${width} / ${height}`,
        minWidth: isBattle ? width * MIN_BATTLE_TILE_WIDTH / TILE : undefined,
        backgroundImage: image ? `url("${image}")` : undefined,
        backgroundSize: geometry.image ? `${geometry.image.width / width * 100}% ${geometry.image.height / height * 100}%` : '100% 100%',
        backgroundPosition: geometry.image ? `${geometry.image.x / (width - geometry.image.width || 1) * 100}% ${geometry.image.y / (height - geometry.image.height || 1) * 100}%` : undefined,
        backgroundRepeat: 'no-repeat',
      }}
      role={props.onCell ? 'group' : 'img'}
      aria-label={props.onCell ? (hex ? '육각 전장 지도. 좌우 방향키와 Q, E, Z, C로 칸을 고르고 Enter로 선택합니다.'
        : '전장 지도. 드래그로 시점을 이동하거나 방향키로 칸을 고르고 Enter로 선택합니다.') : '수풀과 바위가 놓인 전장 지도'}
      tabIndex={props.onCell ? 0 : undefined}
      onBlur={() => { cursor.current = null; setKeyboardCell(null); props.onHover?.(null); redraw.current() }}
      onKeyDown={(event) => {
        if (!props.onCell) return
        const active = cursor.current ?? props.units?.find((unit) => unit.id === props.selected)
          ?? props.units?.find((unit) => unit.captain) ?? (hex ? { x: 0, y: 0 } : { x: 2, y: 3 })
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          props.onCell(active)
          return
        }
        const steps: Record<string, Point> = {
          ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
        }
        const hexKeys: Record<string, number> = { arrowright: 0, c: 1, z: 2, arrowleft: 3, q: 4, e: 5, arrowup: 5, arrowdown: 2 }
        const direction = hexKeys[event.key.toLowerCase()]
        const step = steps[event.key]
        const next = hex ? direction === undefined ? undefined : hexStep(active, direction)
          : step && { x: active.x + step.x, y: active.y + step.y }
        if (!next) return
        event.preventDefault()
        cursor.current = validCell(next, props.map) ? next : { x: active.x, y: active.y }
        setKeyboardCell(cursor.current)
        const viewport = event.currentTarget.parentElement
        if (viewport) {
          const pixel = center(cursor.current)
          const scaleX = event.currentTarget.offsetWidth / width
          const scaleY = event.currentTarget.offsetHeight / height
          const cellWidth = TILE * scaleX
          const cellHeight = geometry.cellHeight * scaleY
          const left = pixel.x * scaleX - cellWidth / 2
          const top = pixel.y * scaleY - cellHeight / 2
          viewport.scrollLeft = Phaser.Math.Clamp(viewport.scrollLeft, left + cellWidth - viewport.clientWidth, left)
          viewport.scrollTop = Phaser.Math.Clamp(viewport.scrollTop, top + cellHeight - viewport.clientHeight, top)
        }
        props.onHover?.(cursor.current)
        redraw.current()
      }}
    />
    {boardError && <p role="alert">전장을 표시할 수 없습니다. 브라우저를 새로고침해 주세요.</p>}
    <span className="sr-only" role="status" aria-live="polite">{keyboardCell &&
      `${keyboardCell.x + 1}열 ${keyboardCell.y + 1}행, ${cursorUnit ? cursorUnit.name + ' 병력 ' + cursorUnit.currentHP : '빈 칸'}, ${cursorAction}`}</span>
    <span className="sr-only">{props.units?.filter(({ currentHP }) => currentHP > 0).map((unit) =>
      `${unit.name}  ${unit.x + 1}열 ${unit.y + 1}행`).join(', ')}</span>
  </div>
}
