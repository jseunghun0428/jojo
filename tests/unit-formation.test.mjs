import assert from 'node:assert/strict'
import test from 'node:test'
import { CELL_SIZE } from '../src/grid.ts'
import { expeditionFormation, unitFormation } from '../src/unit-formation.ts'

test('expedition ranks use remaining strength and stay inside the tile', () => {
  for (const [kind, counts] of Object.entries({
    shield:[3,5,7,9], infantry:[3,5,7,9], cavalry:[2,3,5,6], ranged:[2,4,5,7],
  })) {
    assert.deepEqual(expeditionFormation(kind,0,4000),[])
    for (const hp of [1,1000,1001,2000,2001,3000,3001,4000]) {
      const slots = expeditionFormation(kind,hp,4000)
      assert.equal(slots.length,counts[Math.ceil(hp/1000)-1])
      assert.ok(slots.every(({x,y}) => x>0 && x<CELL_SIZE && y>0 && y<CELL_SIZE))
    }
  }
})

test('the map shows one soldier per 100 troops and keeps one for a surviving unit', () => {
  for (const [hp, count] of [[0, 0], [1, 1], [99, 1], [100, 1], [199, 1], [200, 2],
    [899, 8], [1000, 10], [1200, 12], [2500, 25]]) {
    const { positions, scale } = unitFormation(hp)
    assert.equal(positions.length, count, `HP ${hp}`)
    assert.equal(new Set(positions.map(({ x, y }) => `${x},${y}`)).size, count)
    assert.ok(positions.every(({ x, y }) => x > 0 && x < CELL_SIZE && y > 0 && y < CELL_SIZE))
    assert.equal(scale > 0, count > 0)
  }
})

test('larger formations keep the same sprite size and close the gaps', () => {
  const small = unitFormation(600)
  const large = unitFormation(1200)
  assert.equal(unitFormation(100).scale, small.scale)
  assert.equal(large.scale, small.scale)
  assert.ok(large.positions[1].x - large.positions[0].x < small.positions[1].x - small.positions[0].x)
  assert.ok(large.positions[4].y - large.positions[0].y < small.positions[3].y - small.positions[0].y)
})
