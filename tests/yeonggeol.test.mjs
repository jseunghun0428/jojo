import test from 'node:test'
import assert from 'node:assert/strict'
import { yeonggeolFrame } from '../src/yeonggeol.ts'

test('all troop and faction rows select populated wmap frames', () => {
  const frames = new Set()
  for (const troop of ['shield','infantry','cavalry','ranged']) {
    for (const team of ['enemy','guest','ally']) {
      for (const [d,facing] of ['down','up','left','right'].entries()) {
        const frame = (action,i=0) => {
          const f = yeonggeolFrame(troop,team,facing,action,i,i/4)
          frames.add(f)
          return f % 46
        }
        assert.equal(frame('idle'),16+d)
        assert.equal(frame('guard'),22+d)
        assert.equal(frame('hit'),26+d%2)
        assert.deepEqual([0,1,2,3].map(i=>frame('move',i)),[0,1,0,1].map(i=>4*d+i))
        assert.deepEqual([0,1,2,3,4].map(i=>frame('attack',i)),[30,31,32,33,33].map(i=>4*d+i))
      }
    }
  }
  assert.equal(frames.size,12*34)
  assert.equal(Math.max(...frames),12*46-1)
})
