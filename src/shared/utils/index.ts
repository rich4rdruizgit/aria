export { clamp, normalizeToUnit, normalizeToSigned, lerp } from './clamp';
export { now, elapsed, isExpired } from './time';
export {
  signalSchema,
  interpretationSchema,
  decisionPointSchema,
  compassStateSchema,
  sedimentLayerSchema,
  environmentStateSchema,
  validate,
} from './validators';
export type { ValidationResult } from './validators';
export { isLifecycleEnabled } from './feature-flags';
