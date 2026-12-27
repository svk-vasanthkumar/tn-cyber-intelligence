import type * as D from '../../types/domain/models'

export const HIGH_FREQUENCY_MIN_COMPLAINTS = 5
export const HIGH_FREQUENCY_RATIO = 0.25

export function isHighFrequencyIndicator(
  complaintCount: number,
  totalComplaints: number,
): boolean {
  if (complaintCount < HIGH_FREQUENCY_MIN_COMPLAINTS) return false
  if (totalComplaints < 8) return true
  return complaintCount / totalComplaints >= HIGH_FREQUENCY_RATIO
}

export interface ComputedComponent {
  key: string
  complaintIds: string[]
  indicatorIds: string[]
}

export interface CorrelationGraphData {
  sharedIndicatorIds: Set<string>
  indicatorToComplaints: Map<string, Set<string>>
  complaintToIndicators: Map<string, Set<string>>
  components: ComputedComponent[]
}

/**
 * Deterministic index-based correlation using canonical indicators and occurrences.
 * Matches backend CorrelationAgent semantics (exact normalized match + connected components).
 */
export function computeCorrelationComponents(
  occurrences: readonly D.IndicatorOccurrence[],
  minComplaints = 2,
): CorrelationGraphData {
  const indicatorToComplaints = new Map<string, Set<string>>()
  const complaintToIndicators = new Map<string, Set<string>>()

  for (const occ of occurrences) {
    let complaintsForInd = indicatorToComplaints.get(occ.indicatorId)
    if (!complaintsForInd) {
      complaintsForInd = new Set()
      indicatorToComplaints.set(occ.indicatorId, complaintsForInd)
    }
    complaintsForInd.add(occ.complaintId)

    let indsForComplaint = complaintToIndicators.get(occ.complaintId)
    if (!indsForComplaint) {
      indsForComplaint = new Set()
      complaintToIndicators.set(occ.complaintId, indsForComplaint)
    }
    indsForComplaint.add(occ.indicatorId)
  }

  const sharedIndicatorIds = new Set<string>()
  const adjacency = new Map<string, Set<string>>()

  for (const [indicatorId, cSet] of indicatorToComplaints.entries()) {
    if (cSet.size < minComplaints) continue
    sharedIndicatorIds.add(indicatorId)
    const ids = Array.from(cSet).sort((a, b) => a.localeCompare(b))
    const anchor = ids[0]
    for (let i = 1; i < ids.length; i++) {
      const other = ids[i]
      let adjA = adjacency.get(anchor)
      if (!adjA) {
        adjA = new Set()
        adjacency.set(anchor, adjA)
      }
      adjA.add(other)
      let adjB = adjacency.get(other)
      if (!adjB) {
        adjB = new Set()
        adjacency.set(other, adjB)
      }
      adjB.add(anchor)
    }
  }

  const visited = new Set<string>()
  const components: ComputedComponent[] = []
  const sortedComplaints = Array.from(adjacency.keys()).sort((a, b) =>
    a.localeCompare(b),
  )

  for (const start of sortedComplaints) {
    if (visited.has(start)) continue
    const queue = [start]
    visited.add(start)
    const members: string[] = []
    while (queue.length > 0) {
      const current = queue.shift()!
      members.push(current)
      for (const next of adjacency.get(current) ?? []) {
        if (!visited.has(next)) {
          visited.add(next)
          queue.push(next)
        }
      }
    }
    members.sort((a, b) => a.localeCompare(b))
    const memberSet = new Set(members)
    const clusterIndicators: string[] = []
    for (const indId of sharedIndicatorIds) {
      const linked = indicatorToComplaints.get(indId)
      if (!linked) continue
      let overlap = 0
      for (const cid of linked) {
        if (memberSet.has(cid)) overlap++
        if (overlap >= 2) break
      }
      if (overlap >= 2) clusterIndicators.push(indId)
    }
    clusterIndicators.sort((a, b) => a.localeCompare(b))
    components.push({
      key: members.join('|'),
      complaintIds: members,
      indicatorIds: clusterIndicators,
    })
  }

  components.sort(
    (a, b) =>
      b.complaintIds.length - a.complaintIds.length ||
      a.key.localeCompare(b.key),
  )

  return {
    sharedIndicatorIds,
    indicatorToComplaints,
    complaintToIndicators,
    components,
  }
}

function deterministicClusterId(complaintIds: string[], existingIds: Set<string>): string {
  const base = complaintIds[0].replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12)
  let candidate = `CLU-C-${base}`
  let suffix = 2
  while (existingIds.has(candidate)) {
    candidate = `CLU-C-${base}-${suffix++}`
  }
  return candidate
}

/**
 * Reconciles newly discovered components with existing stored clusters.
 * Preserves cluster IDs on unchanged runs and never modifies/deletes clusters
 * that are referenced by existing investigations.
 */
export function reconcileClusters(
  existing: readonly D.CorrelationCluster[],
  components: readonly ComputedComponent[],
  investigatedClusterIds: Set<string>,
): {
  clusters: D.CorrelationCluster[]
  createdCount: number
  updatedCount: number
  unchangedCount: number
  preservedInvestigatedCount: number
} {
  const next: D.CorrelationCluster[] = []
  const usedIds = new Set<string>()
  const existingByKey = new Map<string, D.CorrelationCluster>()
  const exactMatchedExisting = new Set<string>()

  for (const cluster of existing) {
    const sortedKey = [...cluster.complaintIds]
      .sort((a, b) => a.localeCompare(b))
      .join('|')
    existingByKey.set(sortedKey, cluster)
  }

  let createdCount = 0
  let updatedCount = 0
  let unchangedCount = 0
  let preservedInvestigatedCount = 0

  for (const comp of components) {
    const match = existingByKey.get(comp.key)
    if (match) {
      exactMatchedExisting.add(match.id)
      usedIds.add(match.id)
      const prevIndKey = [...match.indicatorIds]
        .sort((a, b) => a.localeCompare(b))
        .join('|')
      const nextIndKey = comp.indicatorIds.join('|')
      if (prevIndKey === nextIndKey) {
        unchangedCount++
        next.push(match)
      } else if (investigatedClusterIds.has(match.id)) {
        preservedInvestigatedCount++
        next.push(match)
      } else {
        updatedCount++
        next.push({
          id: match.id,
          complaintIds: comp.complaintIds,
          indicatorIds: comp.indicatorIds,
        })
      }
    } else {
      const newId = deterministicClusterId(comp.complaintIds, usedIds)
      usedIds.add(newId)
      createdCount++
      next.push({
        id: newId,
        complaintIds: comp.complaintIds,
        indicatorIds: comp.indicatorIds,
      })
    }
  }

  // Retain any existing clusters linked to investigations whose membership shifted
  for (const cluster of existing) {
    if (
      !exactMatchedExisting.has(cluster.id) &&
      investigatedClusterIds.has(cluster.id)
    ) {
      preservedInvestigatedCount++
      next.push(cluster)
    }
  }

  return {
    clusters: next,
    createdCount,
    updatedCount,
    unchangedCount,
    preservedInvestigatedCount,
  }
}

/**
 * Classifies direct (shared canonical indicator) and indirect (transitive chain)
 * complaint-to-complaint relationships inside a given cluster.
 */
export function buildClusterRelationships(
  cluster: D.CorrelationCluster,
  complaintMap: Map<string, D.Complaint>,
  occurrences: readonly D.IndicatorOccurrence[],
): {
  direct: D.ComplaintPairRelationship[]
  indirect: D.ComplaintPairRelationship[]
} {
  const memberSet = new Set(cluster.complaintIds)
  const indicatorSet = new Set(cluster.indicatorIds)

  const compToInds = new Map<string, Set<string>>()
  const indToComps = new Map<string, Set<string>>()

  for (const occ of occurrences) {
    if (!memberSet.has(occ.complaintId) || !indicatorSet.has(occ.indicatorId)) {
      continue
    }
    let inds = compToInds.get(occ.complaintId)
    if (!inds) {
      inds = new Set()
      compToInds.set(occ.complaintId, inds)
    }
    inds.add(occ.indicatorId)

    let comps = indToComps.get(occ.indicatorId)
    if (!comps) {
      comps = new Set()
      indToComps.set(occ.indicatorId, comps)
    }
    comps.add(occ.complaintId)
  }

  const directAdj = new Map<string, Set<string>>()
  const sortedMembers = [...cluster.complaintIds].sort((a, b) =>
    a.localeCompare(b),
  )
  for (const cid of sortedMembers) directAdj.set(cid, new Set())

  const direct: D.ComplaintPairRelationship[] = []

  for (let i = 0; i < sortedMembers.length; i++) {
    for (let j = i + 1; j < sortedMembers.length; j++) {
      const a = sortedMembers[i]
      const b = sortedMembers[j]
      const indsA = compToInds.get(a)
      const indsB = compToInds.get(b)
      if (!indsA || !indsB) continue
      const shared: string[] = []
      for (const indId of indsA) {
        if (indsB.has(indId)) shared.push(indId)
      }
      if (shared.length > 0) {
        shared.sort((x, y) => x.localeCompare(y))
        directAdj.get(a)!.add(b)
        directAdj.get(b)!.add(a)
        direct.push({
          kind: 'direct',
          sourceComplaintId: a,
          sourceReference: complaintMap.get(a)?.reference ?? a,
          targetComplaintId: b,
          targetReference: complaintMap.get(b)?.reference ?? b,
          supportingIndicatorIds: shared,
          viaComplaintIds: [],
        })
      }
    }
  }

  const indirect: D.ComplaintPairRelationship[] = []

  // BFS shortest path for pairs with no direct shared indicator (capped for large clusters)
  const MAX_INDIRECT_PAIRS = 120
  for (let i = 0; i < sortedMembers.length && indirect.length < MAX_INDIRECT_PAIRS; i++) {
    const start = sortedMembers[i]
    const parent = new Map<string, string | null>([[start, null]])
    const queue = [start]
    while (queue.length > 0) {
      const cur = queue.shift()!
      for (const nxt of directAdj.get(cur) ?? []) {
        if (!parent.has(nxt)) {
          parent.set(nxt, cur)
          queue.push(nxt)
        }
      }
    }
    for (let j = i + 1; j < sortedMembers.length && indirect.length < MAX_INDIRECT_PAIRS; j++) {
      const target = sortedMembers[j]
      if (directAdj.get(start)?.has(target)) continue
      if (!parent.has(target)) continue
      const via: string[] = []
      let step = parent.get(target) ?? null
      while (step && step !== start) {
        via.unshift(step)
        step = parent.get(step) ?? null
      }
      if (via.length > 0) {
        indirect.push({
          kind: 'indirect',
          sourceComplaintId: start,
          sourceReference: complaintMap.get(start)?.reference ?? start,
          targetComplaintId: target,
          targetReference: complaintMap.get(target)?.reference ?? target,
          supportingIndicatorIds: [],
          viaComplaintIds: via,
        })
      }
    }
  }

  return { direct, indirect }
}
