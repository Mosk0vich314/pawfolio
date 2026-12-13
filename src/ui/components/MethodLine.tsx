import type { ProjectionResult } from '../../domain/projection'

/** History window, method, number of paths and seed of a projection, shown wherever a projection is shown [R17]. */
export function MethodLine({ meta, historyEnd, base }: { meta: ProjectionResult['meta']; historyEnd: string; base: string }) {
  return (
    <p className="method">
      <b>{`Storico ${meta.historyStart.slice(0, 4)}-${historyEnd.slice(0, 4)} · ${meta.nPaths} percorsi · seme ${meta.seed}`}</b>
      <br />
      {`Bootstrap a blocchi di ${meta.blockMonths} mesi dei rendimenti mensili del tuo mix, in ${base}.`}
    </p>
  )
}
