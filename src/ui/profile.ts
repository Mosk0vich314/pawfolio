import profileJson from '../../profiles/ch.json'
import { validateProfile } from '../domain/catalog'
import type { BrokerPreset, CountryProfile } from '../domain/types'

/** The Swiss country profile, the only one so far: stamp duty, broker presets, notes, each with its sources [R41]. */
export const PROFILE: CountryProfile = validateProfile(profileJson)

/** The broker preset with this id, or the profile's first one when the id is unknown. */
export function presetOf(id: string, profile: CountryProfile = PROFILE): BrokerPreset {
  return profile.brokers.find((b) => b.id === id) ?? profile.brokers[0]
}
