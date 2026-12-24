const { QUADRANTS, RINGS, RING_RATIOS, RADAR_RADIUS, processBlips, sanitizeHtml } = require('../../src/radar/data')

const row = (overrides) => ({
  name: 'Item',
  ring: 'adopt',
  quadrant: 'tools',
  isNew: 'FALSE',
  description: '',
  ...overrides,
})

describe('radar data', () => {
  it('numbers blips by quadrant and keeps the CSV order inside a quadrant', () => {
    const blips = processBlips([
      row({ name: 'B', quadrant: 'languages and frameworks' }),
      row({ name: 'Z', quadrant: 'Techniques' }),
      row({ name: 'A', quadrant: 'techniques', isNew: 'TRUE' }),
    ])

    expect(blips.map((b) => [b.id, b.name, b.isNew])).toEqual([
      [1, 'Z', false],
      [2, 'A', true],
      [3, 'B', false],
    ])
  })

  it('skips rows with an unknown ring or quadrant and warns about them', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})

    expect(processBlips([row({ ring: 'nope' }), row({ quadrant: 'nope' }), row()])).toHaveLength(1)
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it('places every blip inside its own ring and quadrant without overlaps', () => {
    const rows = QUADRANTS.flatMap((q) =>
      RINGS.flatMap((ring) => Array.from({ length: 8 }, (_, i) => row({ name: `${i}`, ring, quadrant: q.name }))),
    )
    const blips = processBlips(rows)

    blips.forEach((b) => {
      const radius = Math.hypot(b.x, b.y)
      expect(radius).toBeGreaterThan(RING_RATIOS[b.ringIndex] * RADAR_RADIUS)
      expect(radius).toBeLessThan(RING_RATIOS[b.ringIndex + 1] * RADAR_RADIUS)
      expect(b.x < 0).toBe(['Techniques', 'Platforms'].includes(b.quadrant))
      expect(b.y < 0).toBe(['Techniques', 'Tools'].includes(b.quadrant))
    })
    blips.forEach((a, i) =>
      blips.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(21)),
    )
  })

  it('removes scripts, event handlers and unsafe links from descriptions', () => {
    const html = sanitizeHtml(
      '<b onclick="x()">ok</b><img src=x onerror="x()"><a href="javascript:x()">bad</a><a href="https://kloia.com">good</a>',
    )

    expect(html).not.toMatch(/onclick|onerror|<img|javascript:/)
    expect(html).toContain('<b>ok</b>')
    expect(html).toContain('href="https://kloia.com"')
  })
})
