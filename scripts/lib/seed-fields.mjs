/** Fields other tools manage (importer, trust window): a re-seed keeps them without a warning. */
const MANAGED_ELSEWHERE = new Set(['archived', 'archiveTrustUntil', 'origId']);

const isSet = (v) => v !== null && v !== undefined;

/** Properties to write: null (unset) and undefined (not in the seed) are left out. */
export const setFields = (props) => Object.fromEntries(Object.entries(props).filter(([, v]) => isSet(v)));

/**
 * Merges seed properties into an on-chain document (its toJSON form). In `props`, null unsets a
 * field and undefined means the seed doesn't mention it: the on-chain value stays, and is listed
 * in `unmentioned` unless another tool manages it.
 */
export function planSeedUpdate(current, props) {
  const onChain = Object.fromEntries(Object.entries(current).filter(([k, v]) => !k.startsWith('$') && isSet(v)));
  const mentioned = Object.entries(props).filter(([, v]) => v !== undefined);
  return {
    changed: mentioned.some(([k, v]) => JSON.stringify(onChain[k] ?? null) !== JSON.stringify(v)),
    properties: setFields({ ...onChain, ...Object.fromEntries(mentioned) }),
    unmentioned: Object.keys(onChain).filter((k) => props[k] === undefined && !MANAGED_ELSEWHERE.has(k)),
  };
}
