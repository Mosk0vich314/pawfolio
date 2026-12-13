import { compactAmount, downloadedLine, monthYear, ofDate, percent, roundedAmount, shortDate, signedAmount, signedPct } from './format'

describe('format', () => {
  it('signs amounts with a plus or a minus sign and an apostrophe for thousands', () => {
    expect(signedAmount(1032.8)).toBe("+1'032.80")
    expect(signedAmount(-12.85)).toBe('−12.85')
    expect(signedAmount(0)).toBe('0.00')
  })

  it('signs percentages with one decimal', () => {
    expect(signedPct(0.012)).toBe('+1.2%')
    expect(signedPct(-0.156)).toBe('−15.6%')
  })

  it('writes plain percentages', () => {
    expect(percent(0.16)).toBe('16%')
    expect(percent(0.01, 1)).toBe('1.0%')
  })

  it('rounds projected amounts to a step, without decimals', () => {
    expect(roundedAmount(132480.4)).toBe("132'480")
    expect(roundedAmount(121_149, 100)).toBe("121'100")
  })

  it('writes axis amounts compactly', () => {
    expect(compactAmount(0)).toBe('0')
    expect(compactAmount(200_000)).toBe('200k')
    expect(compactAmount(1_500_000)).toBe('1.5M')
  })

  it('names the Zurich month in Italian', () => {
    expect(monthYear('2026-12-13T10:00:00Z')).toBe('dicembre 2026')
    // 23:30 UTC on 31 December is already January in Zurich.
    expect(monthYear('2026-12-31T23:30:00Z')).toBe('gennaio 2027')
  })

  it('writes dates day first', () => {
    expect(shortDate('2026-12-11')).toBe('11.12.2026')
  })

  it('elides the article before 1, 8 and 11', () => {
    expect(ofDate('2026-12-11')).toBe("dell'11.12.2026")
    expect(ofDate('2026-12-12')).toBe('del 12.12.2026')
  })

  it('says when prices were downloaded, in Zurich time', () => {
    expect(downloadedLine('2026-12-13T16:47:00Z', '2026-12-13T18:00:00Z')).toBe('Prezzi scaricati oggi alle 17:47')
    expect(downloadedLine('2026-12-11T20:50:00Z', '2026-12-13T18:00:00Z')).toBe("Prezzi scaricati l'11.12.2026 alle 21:50")
  })
})
