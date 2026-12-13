import { render, screen } from '@testing-library/react'
import { App } from './App'

describe('App', () => {
  it('shows the educational disclaimer in the footer', () => {
    render(<App />)
    expect(
      screen.getByText('Simulazione a scopo didattico, non è consulenza finanziaria.'),
    ).toBeInTheDocument()
  })
})
