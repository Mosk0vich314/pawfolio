/**
 * Values the app uses when no Settings are stored yet (ruling R-21). The settings screen edits these same values,
 * so nothing else in the app hard-codes them.
 */
export const DEFAULT_SETTINGS = {
  base: 'CHF',
  profileId: 'ch',
  /** Show projections in today's money [R20]. */
  real: true,
  /** Yearly inflation as a fraction. Provisional: 1% a year, pending the user's approval. */
  inflation: 0.01,
  /** Projection horizons offered on the forecast screen, in years. */
  horizonChoices: [10, 20, 30],
  horizonYears: 20,
  /** Simulated paths and random seed of every projection [R17]. */
  nPaths: 5000,
  seed: 42,
} as const
