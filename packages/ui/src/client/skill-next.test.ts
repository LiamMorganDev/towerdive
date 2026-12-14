import { describe, expect, test } from 'vitest'
import { type Abilities, nextSkill, skillBadge, unspentPoints } from './skill-next.ts'

// Ahri-like: Q E W Q Q R Q E Q E R E E W W R W W, max Q › E › W
const ORDER = {
  levels: ['Q', 'E', 'W', 'Q', 'Q', 'R', 'Q', 'E', 'Q', 'E', 'R', 'E', 'E', 'W', 'W', 'R', 'W', 'W'] as const,
  maxOrder: ['Q', 'E', 'W'] as const,
}
const order = { levels: [...ORDER.levels], maxOrder: [...ORDER.maxOrder] }
const ab = (Q: number, W: number, E: number, R: number): Abilities => ({ Q, W, E, R })

describe('nextSkill', () => {
  test('on plan: follows the order', () => {
    expect(nextSkill(order, 1, ab(0, 0, 0, 0))).toBe('Q')
    expect(nextSkill(order, 2, ab(1, 0, 0, 0))).toBe('E')
    expect(nextSkill(order, 4, ab(1, 1, 1, 0))).toBe('Q')
  })

  test('off plan: took W early, the plan adapts', () => {
    // Took W at level 2 instead of E: at level 3 the plan's E is still owed.
    expect(nextSkill(order, 3, ab(1, 1, 0, 0))).toBe('E')
    // Took Q twice early (Q2 E1 at level 3): plan step 3 (W) is next, not another Q.
    expect(nextSkill(order, 4, ab(2, 0, 1, 0))).toBe('W')
  })

  test('R only at 6 / 11 / 16', () => {
    expect(nextSkill(order, 6, ab(3, 1, 1, 0))).toBe('R')
    expect(nextSkill(order, 11, ab(5, 1, 3, 1))).toBe('R')
    expect(nextSkill(order, 16, ab(5, 3, 5, 2))).toBe('R')
    // Plan says R at 6, but at level 5 R isn't legal: skip to the next legal step.
    const early = { levels: ['Q', 'E', 'W', 'Q', 'R', 'Q'] as ('Q' | 'W' | 'E' | 'R')[], maxOrder: order.maxOrder }
    expect(nextSkill(early, 5, ab(2, 1, 1, 0))).toBe('Q')
  })

  test('a basic is capped at ceil(level / 2)', () => {
    // Level 3: Q may only reach 2. Q at 2 already, plan asks Q (step 4/5) → fall to another step.
    const qFirst = { levels: ['Q', 'Q', 'Q', 'W', 'E'] as ('Q' | 'W' | 'E' | 'R')[], maxOrder: order.maxOrder }
    expect(nextSkill(qFirst, 3, ab(2, 0, 0, 0))).toBe('W')
  })

  test('level 18, all spent → null', () => {
    expect(nextSkill(order, 18, ab(5, 5, 5, 3))).toBeNull()
  })

  test('two unspent: shows the next one only', () => {
    expect(unspentPoints(3, ab(1, 0, 0, 0))).toBe(2)
    expect(nextSkill(order, 3, ab(1, 0, 0, 0))).toBe('E')
    // After spending E: W next.
    expect(nextSkill(order, 3, ab(1, 0, 1, 0))).toBe('W')
  })

  test('order shorter than level: falls back to the first legal key in max order', () => {
    const short = { levels: ['Q', 'E', 'W'] as ('Q' | 'W' | 'E' | 'R')[], maxOrder: order.maxOrder }
    expect(nextSkill(short, 4, ab(1, 1, 1, 0))).toBe('Q')
    expect(nextSkill(short, 6, ab(3, 1, 1, 0))).toBe('E') // Q capped at 3, E next in max order
    // Odd kit, R levelled at 1 (Jayce-style): R counts as taken, the plan's owed W comes next.
    expect(nextSkill(order, 6, ab(3, 0, 1, 1))).toBe('W')
  })

  test('nothing unspent → null', () => {
    expect(nextSkill(order, 1, ab(1, 0, 0, 0))).toBeNull() // nothing unspent
    expect(nextSkill(order, 2, ab(1, 1, 1, 0))).toBeNull() // over-levelled (kit grants points): nothing unspent
  })
})

describe('skillBadge', () => {
  test('max line only until level 3', () => {
    expect(skillBadge(order, 2, ab(1, 0, 0, 0))).toEqual({
      key: 'E',
      level: 2,
      maxOrder: ['Q', 'E', 'W'],
      showMax: true,
    })
    expect(skillBadge(order, 4, ab(1, 1, 1, 0))?.showMax).toBe(false)
    expect(skillBadge(order, 4, ab(2, 1, 1, 0))).toBeNull()
    expect(skillBadge(null, 4, ab(1, 1, 1, 0))).toBeNull()
  })
})
