/**
 * Deployment constants. Values come from env at build time; the real contract
 * id is also recorded in contracts/deployments/testnet.json.
 */
import deploymentRecord from '../contracts/deployments/testnet.json'

const record = deploymentRecord as {
  network?: string
  contracts?: {
    team?: { contractId?: string }
    none?: { contractId?: string }
    network?: { contractId?: string }
  }
}

export const NETWORK = (process.env.NEXT_PUBLIC_NETWORK || record?.network || 'testnet') as 'testnet' | 'mainnet'

export const CONTRACT_ID =
  process.env.NEXT_PUBLIC_DFORUM_CONTRACT_ID ||
  record?.contracts?.team?.contractId ||
  record?.contracts?.none?.contractId ||
  record?.contracts?.network?.contractId ||
  ''

/** The moderation mode this contract was registered with, per the deployment record (undefined for
 * a contract the record doesn't list). */
export const CONTRACT_MODE = (['team', 'network', 'none'] as const).find((m) => record?.contracts?.[m]?.contractId === CONTRACT_ID)

/** localStorage/sessionStorage scope — namespaces this app's keys by name.
 * Every same-origin page can read sessionStorage, so the host gate (lib/host.ts)
 * is what protects the key material, not this prefix. */
export const STORAGE_KEY_PREFIX = process.env.NEXT_PUBLIC_STORAGE_SCOPE || 'dforum'
