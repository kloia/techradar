const d3 = require('d3')
const { RINGS, RING_RATIOS, MAX_BLIPS_IN_RINGS, RADAR_RADIUS, QUADRANTS, processBlips } = require('./data')

const REMOTE_CSV_URL = 'https://kloia-techradar.s3.eu-west-1.amazonaws.com/radar.csv'
const OVERVIEW_VIEWBOX = [-510, -465, 1020, 950]

const state = {
  blips: [],
  selectedQuadrant: 'all',
  activeBlipId: null,
}

// DOM Elements
const statusEl = document.getElementById('radar-status')
const workspaceEl = document.getElementById('radar-workspace')
const svgWrapEl = document.getElementById('radar-svg-wrap')
const accordionTitleEl = document.getElementById('accordion-quadrant-title')
const accordionListEl = document.getElementById('accordion-list')
const tabsEl = document.getElementById('quadrant-tabs')
const mobileSelectEl = document.getElementById('mobile-quadrant-select')
const searchInputEl = document.getElementById('radar-search')
const searchResultsEl = document.getElementById('search-results')
const tooltipEl = document.getElementById('radar-tooltip')

function renderRadar() {
  svgWrapEl.innerHTML = ''

  const svg = d3
    .select(svgWrapEl)
    .append('svg')
    .attr('class', 'radar-svg')
    .attr('viewBox', OVERVIEW_VIEWBOX.join(' '))
    .attr('role', 'img')
    .attr('aria-label', 'Kloia Technology Radar')

  // Definitions: Soft colored drop shadows for number circles (generous region so shadows never clip)
  const defs = svg.append('defs')
  QUADRANTS.forEach((q) => {
    const filter = defs
      .append('filter')
      .attr('id', `shadow-${q.key}`)
      .attr('x', '-150%')
      .attr('y', '-150%')
      .attr('width', '400%')
      .attr('height', '400%')

    filter
      .append('feDropShadow')
      .attr('dx', 0)
      .attr('dy', 4)
      .attr('stdDeviation', 4.5)
      .attr('flood-color', q.color)
      .attr('flood-opacity', 0.42)
  })

  // Dotted Concentric Rings & Axis Dividers (thin, close, perfect round dots)
  const gridGroup = svg.append('g').attr('class', 'radar-grid')
  RING_RATIOS.slice(1).forEach((ratio) => {
    gridGroup
      .append('circle')
      .attr('cx', 0)
      .attr('cy', 0)
      .attr('r', ratio * RADAR_RADIUS)
      .attr('fill', 'none')
      .attr('stroke', '#acb0b4')
      .attr('stroke-width', 0.9)
      .attr('stroke-linecap', 'round')
      .attr('stroke-dasharray', '0.1 3.6')
  })

  const maxR = RING_RATIOS[4] * RADAR_RADIUS
  gridGroup
    .append('line')
    .attr('x1', -maxR)
    .attr('y1', 0)
    .attr('x2', maxR)
    .attr('y2', 0)
    .attr('stroke', '#acb0b4')
    .attr('stroke-width', 0.9)
    .attr('stroke-linecap', 'round')
    .attr('stroke-dasharray', '0.1 3.6')

  gridGroup
    .append('line')
    .attr('x1', 0)
    .attr('y1', -maxR)
    .attr('x2', 0)
    .attr('y2', maxR)
    .attr('stroke', '#acb0b4')
    .attr('stroke-width', 0.9)
    .attr('stroke-linecap', 'round')
    .attr('stroke-dasharray', '0.1 3.6')

  // Quadrant Groups
  QUADRANTS.forEach((q) => {
    const isHiddenInZoom = state.selectedQuadrant !== 'all' && state.selectedQuadrant !== q.name
    const qGroup = svg
      .append('g')
      .attr('class', 'quadrant-group')
      .attr('data-quadrant', q.name)
      .style('display', isHiddenInZoom ? 'none' : null)

    // Clickable quadrant wedge underneath numbers & pills (for Overview mode)
    const gap = 0.05
    const hitWedge = d3
      .arc()
      .innerRadius(0)
      .outerRadius(RADAR_RADIUS * 0.992)
      .startAngle(q.startAngle)
      .endAngle(q.endAngle)

    qGroup
      .append('path')
      .attr('d', hitWedge())
      .attr('fill', 'transparent')
      .style('cursor', state.selectedQuadrant === 'all' ? 'pointer' : 'default')
      .on('click', () => {
        if (state.selectedQuadrant === 'all') {
          selectQuadrant(q.name)
        }
      })

    // Thick rounded-cap outer arc (no inner colored bar)
    const arcR = RADAR_RADIUS * 0.992
    const a1 = q.startAngle + gap
    const a2 = q.endAngle - gap
    const x1 = arcR * Math.sin(a1)
    const y1 = -arcR * Math.cos(a1)
    const x2 = arcR * Math.sin(a2)
    const y2 = -arcR * Math.cos(a2)

    qGroup
      .append('path')
      .attr('d', `M ${x1} ${y1} A ${arcR} ${arcR} 0 0 1 ${x2} ${y2}`)
      .attr('fill', 'none')
      .attr('stroke', q.color)
      .attr('stroke-width', 5.5)
      .attr('stroke-linecap', 'round')

    // Quadrant Title Label (Clickable)
    qGroup
      .append('text')
      .attr('class', 'quadrant-title-label')
      .attr('x', q.labelX)
      .attr('y', q.labelY)
      .attr('text-anchor', q.labelAnchor)
      .attr('fill', q.color)
      .text(q.name)
      .on('click', () => selectQuadrant(q.name))

    const isZoomedOnThis = state.selectedQuadrant === q.name

    // Existing / New legend directly under colored quadrant heading ONLY in single-quadrant view
    if (isZoomedOnThis) {
      const legendY = q.labelY + 17
      const isRight = q.labelAnchor === 'end'
      const legendG = qGroup.append('g').attr('class', 'svg-quadrant-legend')

      if (!isRight) {
        legendG
          .append('circle')
          .attr('cx', q.labelX + 4)
          .attr('cy', legendY - 3)
          .attr('r', 3.5)
          .attr('fill', '#0f172a')
        legendG
          .append('text')
          .attr('class', 'svg-legend-text')
          .attr('x', q.labelX + 12)
          .attr('y', legendY)
          .text('Existing')
        legendG
          .append('circle')
          .attr('cx', q.labelX + 58)
          .attr('cy', legendY - 3)
          .attr('r', 3.5)
          .attr('fill', '#ffffff')
          .attr('stroke', '#0f172a')
          .attr('stroke-width', 1.4)
        legendG
          .append('text')
          .attr('class', 'svg-legend-text')
          .attr('x', q.labelX + 66)
          .attr('y', legendY)
          .text('New')
      } else {
        legendG
          .append('circle')
          .attr('cx', q.labelX - 82)
          .attr('cy', legendY - 3)
          .attr('r', 3.5)
          .attr('fill', '#0f172a')
        legendG
          .append('text')
          .attr('class', 'svg-legend-text')
          .attr('x', q.labelX - 74)
          .attr('y', legendY)
          .text('Existing')
        legendG
          .append('circle')
          .attr('cx', q.labelX - 28)
          .attr('cy', legendY - 3)
          .attr('r', 3.5)
          .attr('fill', '#ffffff')
          .attr('stroke', '#0f172a')
          .attr('stroke-width', 1.4)
        legendG
          .append('text')
          .attr('class', 'svg-legend-text')
          .attr('x', q.labelX - 20)
          .attr('y', legendY)
          .text('New')
      }
    }

    RINGS.forEach((ringName, ringIdx) => {
      const ringBlips = state.blips.filter((b) => b.quadrant === q.name && b.ring === ringName)
      if (!ringBlips.length) return

      // Match Kloia BYOR: when a ring exceeds maxBlipsInRings in Overview mode, collapse ALL blips in that ring into group pills
      const isCollapsedToPills = !isZoomedOnThis && ringBlips.length > MAX_BLIPS_IN_RINGS[ringIdx]
      const visibleBlips = isCollapsedToPills ? [] : ringBlips
      const overflowBlips = isCollapsedToPills ? ringBlips : []

      visibleBlips.forEach((b) => {
        const node = qGroup
          .append('g')
          .attr('class', `blip-node${state.activeBlipId === b.id ? ' is-active' : ''}`)
          .attr('data-blip-id', b.id)
          .attr('transform', `translate(${b.x}, ${b.y})`)
          .attr('tabindex', 0)
          .attr('role', 'button')
          .attr('aria-label', `${b.id}. ${b.name} (${b.ring})`)
          .on('mouseenter', (event) => showTooltip(event, b))
          .on('mousemove', (event) => moveTooltip(event))
          .on('mouseleave', hideTooltip)
          .on('click', () => openBlip(b))
          .on('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              openBlip(b)
            }
          })

        if (b.isNew) {
          node
            .append('circle')
            .attr('class', 'blip-shape')
            .attr('r', 12)
            .attr('fill', b.color)
            .attr('stroke', '#ffffff')
            .attr('stroke-width', 2)
            .attr('filter', `url(#shadow-${q.key})`)
          node.append('circle').attr('r', 13).attr('fill', 'none').attr('stroke', b.color).attr('stroke-width', 1.4)
        } else {
          node
            .append('circle')
            .attr('class', 'blip-shape')
            .attr('r', 10.5)
            .attr('fill', b.color)
            .attr('filter', `url(#shadow-${q.key})`)
        }

        node.append('circle').attr('class', 'blip-active-ring').attr('r', 17.5)

        node.append('text').attr('class', 'blip-number').style('fill', q.textColor).text(b.id)
      })

      // Overflow Group Pills (like Kloia's site) — placed cleanly with no overlap
      if (overflowBlips.length > 0) {
        const newCount = overflowBlips.filter((b) => b.isNew).length
        const existingCount = overflowBlips.length - newCount
        const pills = []
        if (newCount > 0) pills.push({ label: `${newCount} new blip${newCount > 1 ? 's' : ''}`, width: 92 })
        if (existingCount > 0)
          pills.push({ label: `${existingCount} existing blip${existingCount > 1 ? 's' : ''}`, width: 124 })

        const rInner = RING_RATIOS[ringIdx] * RADAR_RADIUS + 20
        const rOuter = RING_RATIOS[ringIdx + 1] * RADAR_RADIUS - 20
        const midR = (rInner + rOuter) / 2
        const midAngle = (q.startAngle + q.endAngle) / 2
        const baseX = midR * Math.sin(midAngle)
        const baseY = -midR * Math.cos(midAngle)

        // Nudge any visible blip in this ring away from the pill stack
        const pillBoxes = pills.map((pill, pIdx) => ({
          cx: baseX,
          cy: baseY + (pIdx - (pills.length - 1) / 2) * 30,
          hw: pill.width / 2 + 16,
          hh: 14 + 14,
        }))

        visibleBlips.forEach((b) => {
          const overlapsPill = pillBoxes.some(
            (box) => Math.abs(b.x - box.cx) < box.hw && Math.abs(b.y - box.cy) < box.hh,
          )
          if (overlapsPill) {
            // Hide underlying circle in Overview mode if it sits under the pill; it still appears in Zoomed view
            qGroup.select(`.blip-node[data-blip-id="${b.id}"]`).style('display', 'none')
          }
        })

        pills.forEach((pill, pIdx) => {
          const py = baseY + (pIdx - (pills.length - 1) / 2) * 30
          const pillG = qGroup
            .append('g')
            .attr('class', 'group-pill')
            .attr('transform', `translate(${baseX}, ${py})`)
            .on('click', () => selectQuadrant(q.name))

          pillG
            .append('rect')
            .attr('x', -pill.width / 2)
            .attr('y', -12)
            .attr('width', pill.width)
            .attr('height', 24)
            .attr('rx', 12)
            .attr('fill', q.color)
            .attr('filter', `url(#shadow-${q.key})`)

          pillG.append('text').style('fill', q.textColor).text(pill.label)
        })
      }
    })
  })

  // Ring labels rendered on top so they remain legible even in dense rings
  const ringLabelsGroup = svg.append('g').attr('class', 'radar-ring-labels')
  RINGS.forEach((ringName, i) => {
    const midR = ((RING_RATIOS[i] + RING_RATIOS[i + 1]) / 2) * RADAR_RADIUS
    ringLabelsGroup
      .append('text')
      .attr('class', 'ring-label')
      .attr('x', midR)
      .attr('y', -6)
      .attr('text-anchor', 'middle')
      .text(ringName)
    ringLabelsGroup
      .append('text')
      .attr('class', 'ring-label')
      .attr('x', -midR)
      .attr('y', -6)
      .attr('text-anchor', 'middle')
      .text(ringName)
  })

  applyViewBox(false)
  highlightActiveBlip()
}

function applyViewBox(animate = true) {
  const svg = d3.select(svgWrapEl).select('svg')
  if (svg.empty()) return

  const q = QUADRANTS.find((item) => item.name === state.selectedQuadrant)
  const target = q ? q.viewBox : OVERVIEW_VIEWBOX

  if (animate) {
    svg.transition().duration(420).ease(d3.easeCubicOut).attr('viewBox', target.join(' '))
  } else {
    svg.attr('viewBox', target.join(' '))
  }
}

function renderAccordion() {
  if (state.selectedQuadrant === 'all') {
    accordionListEl.innerHTML = ''
    return
  }

  accordionTitleEl.textContent = state.selectedQuadrant
  accordionListEl.innerHTML = ''

  RINGS.forEach((ringName) => {
    const items = state.blips.filter((b) => b.quadrant === state.selectedQuadrant && b.ring === ringName)
    if (!items.length) return

    const groupEl = document.createElement('div')
    groupEl.className = 'accordion-group'

    const headingEl = document.createElement('h3')
    headingEl.className = 'accordion-group__heading'
    headingEl.textContent = ringName
    groupEl.appendChild(headingEl)

    items.forEach((blip) => {
      const isOpen = state.activeBlipId === blip.id
      const itemEl = document.createElement('div')
      itemEl.className = `accordion-item${isOpen ? ' is-open' : ''}`
      itemEl.id = `accordion-blip-${blip.id}`

      const trigger = document.createElement('button')
      trigger.type = 'button'
      trigger.className = 'accordion-item__trigger'
      trigger.setAttribute('aria-expanded', String(isOpen))
      trigger.innerHTML = `
          <span class="accordion-item__num">${String(blip.id).padStart(2, '0')}</span>
          <span class="accordion-item__name">${escapeHtml(blip.name)}</span>
          ${blip.isNew ? '<span class="accordion-item__badge">New</span>' : ''}
          <span class="accordion-item__icon" aria-hidden="true">${isOpen ? '×' : '+'}</span>
        `

      trigger.addEventListener('click', () => {
        state.activeBlipId = state.activeBlipId === blip.id ? null : blip.id
        renderAccordion()
        highlightActiveBlip()
      })

      const body = document.createElement('div')
      body.className = 'accordion-item__body'
      body.innerHTML = blip.description || '<p>No description available.</p>'

      itemEl.appendChild(trigger)
      itemEl.appendChild(body)
      groupEl.appendChild(itemEl)
    })

    accordionListEl.appendChild(groupEl)
  })
}

function highlightActiveBlip() {
  const svg = d3.select(svgWrapEl).select('svg')
  svg.classed('has-active-blip', state.activeBlipId !== null)
  svg.selectAll('.blip-node').classed('is-active', function () {
    const isMatch = Number(this.getAttribute('data-blip-id')) === state.activeBlipId
    if (isMatch) {
      d3.select(this).raise()
    }
    return isMatch
  })
}

function updateWorkspaceClasses(quadrantName) {
  const isQuadrant = quadrantName !== 'all'
  const isLeft = quadrantName === 'Techniques' || quadrantName === 'Platforms'
  workspaceEl.classList.toggle('is-quadrant-view', isQuadrant)
  workspaceEl.classList.toggle('is-left-quadrant', isLeft)
}

function selectQuadrant(quadrantName) {
  const prev = state.selectedQuadrant
  state.selectedQuadrant = quadrantName
  if (prev !== quadrantName) {
    state.activeBlipId = null
  }

  // Update tabs & mobile dropdown
  tabsEl.querySelectorAll('.quadrant-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.quadrant === quadrantName)
  })
  mobileSelectEl.value = quadrantName

  // Toggle side-by-side layout (left quadrants on left, right quadrants on right)
  updateWorkspaceClasses(quadrantName)

  // Re-render radar so dense rings expand when zoomed in
  renderRadar()
  applyViewBox(true)
  renderAccordion()

  const sheet = document.querySelector('.content-sheet')
  if (sheet) {
    setTimeout(() => {
      window.scrollTo({ top: sheet.offsetTop, behavior: 'smooth' })
    }, 40)
  }
}

function openBlip(blip) {
  state.activeBlipId = blip.id
  if (state.selectedQuadrant !== blip.quadrant) {
    state.selectedQuadrant = blip.quadrant
    tabsEl.querySelectorAll('.quadrant-tab').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.quadrant === blip.quadrant)
    })
    mobileSelectEl.value = blip.quadrant
    updateWorkspaceClasses(blip.quadrant)
    renderRadar()
    applyViewBox(true)
  } else {
    highlightActiveBlip()
  }

  renderAccordion()
  const targetEl = document.getElementById(`accordion-blip-${blip.id}`)
  if (targetEl) {
    requestAnimationFrame(() => {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }
}

function showTooltip(event, blip) {
  tooltipEl.textContent = `${blip.id}. ${blip.name}`
  tooltipEl.hidden = false
  moveTooltip(event)

  d3.select(svgWrapEl)
    .selectAll('.quadrant-group')
    .classed('is-dimmed', function () {
      return this.getAttribute('data-quadrant') !== blip.quadrant
    })

  const accEl = document.getElementById(`accordion-blip-${blip.id}`)
  if (accEl) {
    accEl.classList.add('is-hovered')
  }
}

function moveTooltip(event) {
  tooltipEl.style.left = `${event.clientX + 14}px`
  tooltipEl.style.top = `${event.clientY - 34}px`
}

function hideTooltip() {
  tooltipEl.hidden = true
  d3.select(svgWrapEl).selectAll('.quadrant-group').classed('is-dimmed', false)
  document.querySelectorAll('.accordion-item.is-hovered').forEach((el) => {
    el.classList.remove('is-hovered')
  })
}

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function setupSearch() {
  const closeResults = () => {
    searchResultsEl.hidden = true
    searchResultsEl.innerHTML = ''
  }

  searchInputEl.addEventListener('input', () => {
    const q = searchInputEl.value.trim().toLowerCase()
    if (!q) {
      closeResults()
      return
    }

    const matches = state.blips
      .filter((b) => b.name.toLowerCase().includes(q) || b.plainDescription.includes(q))
      .slice(0, 12)

    searchResultsEl.innerHTML = ''
    if (!matches.length) {
      const empty = document.createElement('li')
      empty.className = 'search-results__item'
      empty.innerHTML = '<span class="search-results__meta">No matching technologies</span>'
      searchResultsEl.appendChild(empty)
      searchResultsEl.hidden = false
      return
    }

    matches.forEach((b) => {
      const li = document.createElement('li')
      li.className = 'search-results__item'
      li.setAttribute('role', 'option')
      li.innerHTML = `
          <span class="search-results__name">${b.id}. ${escapeHtml(b.name)}</span>
          <span class="search-results__meta">${escapeHtml(b.quadrant)} · ${escapeHtml(b.ring)}</span>
        `
      li.addEventListener('click', () => {
        searchInputEl.value = ''
        closeResults()
        openBlip(b)
      })
      searchResultsEl.appendChild(li)
    })

    searchResultsEl.hidden = false
  })

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#search-box')) closeResults()
  })

  document.addEventListener('keydown', (e) => {
    if (
      e.key === '/' &&
      document.activeElement !== searchInputEl &&
      !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
    ) {
      e.preventDefault()
      searchInputEl.focus()
    } else if (e.key === 'Escape') {
      closeResults()
      searchInputEl.blur()
    }
  })
}

function setupEvents() {
  tabsEl.querySelectorAll('.quadrant-tab').forEach((btn) => {
    btn.addEventListener('click', () => selectQuadrant(btn.dataset.quadrant))
  })

  mobileSelectEl.addEventListener('change', (e) => {
    selectQuadrant(e.target.value)
  })

  document.querySelectorAll('.mobile-q-card').forEach((btn) => {
    btn.addEventListener('click', () => selectQuadrant(btn.dataset.quadrant))
  })

  document.getElementById('back-to-all').addEventListener('click', () => selectQuadrant('all'))
  document.getElementById('reset-home-logo').addEventListener('click', (e) => {
    e.preventDefault()
    selectQuadrant('all')
  })
  document.getElementById('reset-home-title').addEventListener('click', () => selectQuadrant('all'))
  document.getElementById('footer-home-logo').addEventListener('click', (e) => {
    e.preventDefault()
    selectQuadrant('all')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  })

  setupSearch()
}

async function init() {
  setupEvents()
  try {
    const rows = await d3.csv(REMOTE_CSV_URL)
    state.blips = processBlips(rows)
    statusEl.hidden = true
    workspaceEl.hidden = false
    renderRadar()
  } catch (err) {
    console.error(err)
    statusEl.textContent = 'The radar could not be loaded. Please try again later.'
  }
}

module.exports = { init }
