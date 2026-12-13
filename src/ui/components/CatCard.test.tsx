import { render, screen } from '@testing-library/react'
import { CatCard } from './CatCard'

describe('CatCard', () => {
  it('shows the mood photo and the habit line', () => {
    render(
      <CatCard
        cat={{
          mood: 'proud',
          image: '/pawfolio/cats/mood-proud.jpg',
          alt: 'Il tuo gatto, fiero',
          line: 'Il versamento di dicembre è fatto.',
          detail: '14 mesi di piano. Prossimo traguardo: 24 mesi.',
        }}
      />,
    )
    expect(screen.getByRole('img', { name: 'Il tuo gatto, fiero' })).toHaveAttribute('src', '/pawfolio/cats/mood-proud.jpg')
    expect(screen.getByText('Il versamento di dicembre è fatto.')).toBeInTheDocument()
    expect(screen.getByText('14 mesi di piano. Prossimo traguardo: 24 mesi.')).toBeInTheDocument()
  })
})
