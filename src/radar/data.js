const RINGS = ['Adopt', 'Trial', 'Assess', 'Hold']
const RING_RATIOS = [0, 0.36, 0.67, 0.85, 0.992]
const MAX_BLIPS_IN_RINGS = [8, 22, 17, 18]
const RADAR_RADIUS = 410

const QUADRANTS = [
  {
    name: 'Techniques',
    key: 'techniques',
    color: '#0661d0',
    textColor: '#ffffff',
    startAngle: -Math.PI / 2,
    endAngle: 0,
    labelX: -RADAR_RADIUS * 0.92,
    labelY: -RADAR_RADIUS * 0.96,
    labelAnchor: 'start',
    viewBox: [-455, -455, 470, 470],
  },
  {
    name: 'Platforms',
    key: 'platforms',
    color: '#1db8d4',
    textColor: '#ffffff',
    startAngle: Math.PI,
    endAngle: (3 * Math.PI) / 2,
    labelX: -RADAR_RADIUS * 0.92,
    labelY: RADAR_RADIUS * 0.98,
    labelAnchor: 'start',
    viewBox: [-455, -48, 470, 490],
  },
  {
    name: 'Tools',
    key: 'tools',
    color: '#042751',
    textColor: '#ffffff',
    startAngle: 0,
    endAngle: Math.PI / 2,
    labelX: RADAR_RADIUS * 0.92,
    labelY: -RADAR_RADIUS * 0.96,
    labelAnchor: 'end',
    viewBox: [-15, -455, 470, 470],
  },
  {
    name: 'Languages & Frameworks',
    key: 'languages',
    color: '#e2bf14',
    textColor: '#0f172a',
    startAngle: Math.PI / 2,
    endAngle: Math.PI,
    labelX: RADAR_RADIUS * 0.92,
    labelY: RADAR_RADIUS * 0.98,
    labelAnchor: 'end',
    viewBox: [-15, -48, 470, 490],
  },
]

// Seeded PRNG (mulberry32) for deterministic, non-overlapping blip positions
function createRng(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function normalizeLabel(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\band\b/g, '&')
    .replace(/\s+/g, ' ')
}

function matchQuadrant(raw) {
  const norm = normalizeLabel(raw)
  return QUADRANTS.find((q) => normalizeLabel(q.name) === norm) || null
}

function matchRing(raw) {
  const norm = normalizeLabel(raw)
  const idx = RINGS.findIndex((r) => normalizeLabel(r) === norm)
  return idx >= 0 ? { name: RINGS[idx], index: idx } : null
}

function sanitizeHtml(html) {
  const allowed = new Set([
    'B',
    'I',
    'EM',
    'STRONG',
    'A',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'UL',
    'BR',
    'P',
    'U',
  ])
  const template = document.createElement('template')
  template.innerHTML = String(html || '')

  const walk = (node) => {
    const children = Array.from(node.childNodes)
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (!allowed.has(child.tagName)) {
          const text = document.createTextNode(child.textContent || '')
          node.replaceChild(text, child)
          continue
        }
        // Strip unsafe attributes
        for (const attr of Array.from(child.attributes)) {
          if (child.tagName === 'A' && attr.name === 'href') {
            const href = attr.value.trim()
            if (!/^https?:\/\//i.test(href) && !href.startsWith('/')) {
              child.removeAttribute('href')
            } else {
              child.setAttribute('target', '_blank')
              child.setAttribute('rel', 'noopener noreferrer')
            }
          } else {
            child.removeAttribute(attr.name)
          }
        }
        walk(child)
      }
    }
  }

  walk(template.content)
  return template.innerHTML
}

function processBlips(rows) {
  const parsed = []
  rows.forEach((row) => {
    const q = matchQuadrant(row.quadrant)
    const r = matchRing(row.ring)
    if (!q || !r || !row.name) {
      console.warn(`Skipping radar row with an unknown quadrant/ring or no name: ${row.name}`)
      return
    }

    const isNew =
      String(row.isNew || '')
        .trim()
        .toLowerCase() === 'true' ||
      String(row.status || '')
        .trim()
        .toLowerCase() === 'new'

    parsed.push({
      name: String(row.name).trim(),
      quadrant: q.name,
      quadrantKey: q.key,
      quadrantIndex: QUADRANTS.indexOf(q),
      color: q.color,
      ring: r.name,
      ringIndex: r.index,
      isNew,
      description: sanitizeHtml(row.description || ''),
      plainDescription: String(row.description || '')
        .replace(/<[^>]+>/g, ' ')
        .toLowerCase(),
    })
  })

  // Order by Quadrant only, preserving exact CSV order within each quadrant (matching techradar.kloia.com numbering)
  parsed.sort((a, b) => a.quadrantIndex - b.quadrantIndex)

  parsed.forEach((blip, i) => {
    blip.id = i + 1
  })

  assignCoordinates(parsed)
  return parsed
}

function assignCoordinates(blips) {
  const rng = createRng(20261215)

  QUADRANTS.forEach((q) => {
    RINGS.forEach((ringName, ringIdx) => {
      const group = blips.filter((b) => b.quadrant === q.name && b.ring === ringName)
      if (!group.length) return

      const rInner = RING_RATIOS[ringIdx] * RADAR_RADIUS + (ringIdx === 0 ? 22 : 18)
      const rOuter = RING_RATIOS[ringIdx + 1] * RADAR_RADIUS - 18
      const anglePad = ringIdx === 0 ? 0.2 : 0.14
      const aMin = q.startAngle + anglePad
      const aMax = q.endAngle - anglePad
      const minDist = 27

      // Initial seeded placement inside polar sector
      group.forEach((blip) => {
        const u = rng()
        const r = Math.sqrt(u * (rOuter * rOuter - rInner * rInner) + rInner * rInner)
        const a = aMin + rng() * (aMax - aMin)
        blip.x = r * Math.sin(a)
        blip.y = -r * Math.cos(a)
      })

      // Iterative repulsion pass to guarantee zero overlaps
      for (let iter = 0; iter < 120; iter++) {
        let moved = false
        for (let i = 0; i < group.length; i++) {
          for (let j = i + 1; j < group.length; j++) {
            const b1 = group[i]
            const b2 = group[j]
            const dx = b2.x - b1.x
            const dy = b2.y - b1.y
            const dist = Math.hypot(dx, dy) || 0.01
            if (dist < minDist) {
              const push = (minDist - dist) * 0.55
              const nx = dx / dist
              const ny = dy / dist
              b1.x -= nx * push
              b1.y -= ny * push
              b2.x += nx * push
              b2.y += ny * push
              moved = true
            }
          }
        }

        // Clamp each blip back into its ring & quadrant sector
        for (const b of group) {
          let r = Math.hypot(b.x, b.y)
          let a = Math.atan2(b.x, -b.y)
          // Normalize angle into [q.startAngle, q.endAngle]
          if (q.endAngle > Math.PI && a < 0) a += 2 * Math.PI
          r = Math.max(rInner, Math.min(rOuter, r))
          a = Math.max(aMin, Math.min(aMax, a))
          b.x = r * Math.sin(a)
          b.y = -r * Math.cos(a)
        }

        if (!moved) break
      }

      // Sort placed coordinates by polar angle so blip numbers flow in reading order (like Kloia)
      const coords = group.map((b) => ({
        x: b.x,
        y: b.y,
        angle: (() => {
          let a = Math.atan2(b.x, -b.y)
          if (q.endAngle > Math.PI && a < 0) a += 2 * Math.PI
          return a
        })(),
      }))
      coords.sort((a, b) => a.angle - b.angle)
      group.forEach((b, idx) => {
        b.x = coords[idx].x
        b.y = coords[idx].y
      })
    })
  })
}

module.exports = { RINGS, RING_RATIOS, MAX_BLIPS_IN_RINGS, RADAR_RADIUS, QUADRANTS, sanitizeHtml, processBlips }
