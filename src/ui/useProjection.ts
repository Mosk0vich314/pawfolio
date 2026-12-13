import { useEffect, useState } from 'react'
import { runProjection } from './model'
import type { ForecastInput, ProjectionOptions, ProjectionState } from './model'

/**
 * Runs the simulation off the critical render path (ruling R-23): the screen first renders 'pending', the
 * simulation runs in a timeout right after, and a newer input or option cancels a run not started yet.
 */
export function useProjection(input: ForecastInput | null, o: ProjectionOptions): ProjectionState {
  const [state, setState] = useState<ProjectionState>({ kind: 'pending' })
  const { years, real, inflation, nPaths, seed } = o
  useEffect(() => {
    if (!input || input.kind !== 'ok') {
      setState(input ?? { kind: 'pending' })
      return
    }
    setState({ kind: 'pending' })
    const id = setTimeout(() => setState(runProjection(input, { years, real, inflation, nPaths, seed })), 0)
    return () => clearTimeout(id)
  }, [input, years, real, inflation, nPaths, seed])
  return state
}
