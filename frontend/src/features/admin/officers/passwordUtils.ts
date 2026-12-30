const PASSPHRASE_WORDS = [
  'amber', 'anchor', 'beacon', 'breeze', 'cedar', 'cinder', 'cipher', 'cobalt',
  'copper', 'coral', 'crest', 'dawn', 'delta', 'ember', 'falcon', 'fjord',
  'forest', 'frost', 'glacier', 'grove', 'harbor', 'haven', 'indigo', 'ivory',
  'jasper', 'kestrel', 'lagoon', 'lantern', 'laurel', 'linen', 'lotus', 'maple',
  'marble', 'meadow', 'merit', 'nectar', 'noble', 'oak', 'ochre', 'onyx',
  'orchid', 'osprey', 'pebble', 'pillar', 'pine', 'plume', 'prism', 'quartz',
  'raven', 'ridge', 'river', 'saffron', 'sands', 'shadow', 'signal', 'silver',
  'slate', 'spruce', 'summit', 'timber', 'topaz', 'valley', 'vector', 'willow',
]

function secureRandomInt(max: number): number {
  const arr = new Uint32Array(1)
  crypto.getRandomValues(arr)
  return arr[0] % max
}

/** Generate a memorable 4-word passphrase (>= 22 chars) using Web Crypto. */
export function generatePassphrase(): string {
  const picks: string[] = []
  for (let i = 0; i < 4; i++) {
    picks.push(PASSPHRASE_WORDS[secureRandomInt(PASSPHRASE_WORDS.length)])
  }
  const num = 100 + secureRandomInt(900)
  return `${picks.join('-')}-${num}`
}

export interface PasswordAssessment {
  trimmedLength: number
  totalLength: number
  meetsMin: boolean
  withinMax: boolean
  score: 0 | 1 | 2 | 3 | 4
  labelKey: 'empty' | 'weak' | 'fair' | 'strong' | 'veryStrong'
}

export function assessPassword(password: string): PasswordAssessment {
  const trimmedLength = [...password.trim()].length
  const totalLength = [...password].length
  const meetsMin = trimmedLength >= 14
  const withinMax = totalLength <= 256
  if (!password) {
    return { trimmedLength, totalLength, meetsMin, withinMax, score: 0, labelKey: 'empty' }
  }
  let classes = 0
  if (/[a-z]/.test(password)) classes++
  if (/[A-Z]/.test(password)) classes++
  if (/[0-9]/.test(password)) classes++
  if (/[^A-Za-z0-9]/.test(password)) classes++

  let score: 1 | 2 | 3 | 4
  if (trimmedLength >= 20 && classes >= 2) score = 4
  else if (trimmedLength >= 14) score = 3
  else if (trimmedLength >= 10) score = 2
  else score = 1

  const labelMap: Record<1 | 2 | 3 | 4, PasswordAssessment['labelKey']> = {
    1: 'weak',
    2: 'fair',
    3: 'strong',
    4: 'veryStrong',
  }
  return { trimmedLength, totalLength, meetsMin, withinMax, score, labelKey: labelMap[score] }
}
