import 'fake-indexeddb/auto'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { App } from './App'
import { resetDb } from './data/test-helpers'

const FOOTER = 'Simulazione a scopo didattico, non è consulenza finanziaria.'

beforeEach(async () => {
  await resetDb()
  // No network in tests: every download fails as if offline with nothing cached.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
})
afterEach(() => vi.unstubAllGlobals())

describe('App', () => {
  it('shows the educational disclaimer in the footer', async () => {
    render(<App />)
    expect(screen.getByText(FOOTER)).toBeInTheDocument()
    await screen.findByText('Fai il primo versamento per iniziare il piano.')
  })

  it('switches between home and forecast with the tab bar, keeping the footer', async () => {
    render(<App />)
    await screen.findByText('Fai il primo versamento per iniziare il piano.')
    expect(screen.getByRole('button', { name: 'Casa' })).toHaveAttribute('aria-current', 'page')

    fireEvent.click(screen.getByRole('button', { name: 'Proiezione' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Proiezione' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Proiezione' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText(FOOTER)).toBeInTheDocument()
  })
})
