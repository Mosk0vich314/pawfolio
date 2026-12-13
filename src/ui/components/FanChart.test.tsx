import { render, screen } from '@testing-library/react'
import { FanChart } from './FanChart'
import { fakeProjection } from '../test-fixtures'

describe('FanChart', () => {
  it('draws the band, the median and the contributed line with short plain labels', () => {
    const { container } = render(<FanChart result={fakeProjection(20)} startYear={2026} label="Ventaglio a 20 anni" />)
    expect(screen.getByRole('img', { name: 'Ventaglio a 20 anni' })).toBeInTheDocument()
    expect(container.querySelector('[data-line="band"]')).not.toBeNull()
    expect(container.querySelector('[data-line="p50"]')).not.toBeNull()
    expect(container.querySelector('[data-line="contributed"]')).not.toBeNull()
    // Two-line labels are tspans; read each label with its lines joined by a space.
    const labels = Array.from(container.querySelectorAll('text')).map((t) => {
      const spans = Array.from(t.querySelectorAll('tspan'))
      return spans.length ? spans.map((s) => s.textContent).join(' ') : t.textContent
    })
    expect(labels).toEqual(
      expect.arrayContaining(['1 su 10 sopra', 'metà sopra e sotto', '1 su 10 sotto', 'versato', 'oggi', '2046', '100k']),
    )
  })

  it('keeps the median line thin, so it is labelled but not dominant', () => {
    const { container } = render(<FanChart result={fakeProjection(20)} startYear={2026} label="x" />)
    const median = container.querySelector('[data-line="p50"]') as SVGElement
    expect(Number(median.getAttribute('stroke-width'))).toBeLessThanOrEqual(1.5)
  })

  it('has no axes or labels in the compact form', () => {
    const { container } = render(<FanChart result={fakeProjection(20)} startYear={2026} label="x" compact />)
    expect(container.querySelector('text')).toBeNull()
    expect(container.querySelector('[data-line="band"]')).not.toBeNull()
  })
})
