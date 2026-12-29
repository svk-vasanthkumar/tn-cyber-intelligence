
from collections import defaultdict


class CorrelationAgent:

    def __init__(self):
        self.name = "Cross-Complaint Correlation Agent"
        self.version = "1.0.0"

    def correlate(
        self,
        records: list[dict],
        min_complaints: int = 2
    ) -> list[dict]:

        groups = defaultdict(dict)

        for record in records:

            value = record.get("normalized_value")

            if not value:
                continue

            key = (
                record["indicator_type"],
                value
            )

            complaint_id = record["complaint_id"]

            groups[key][complaint_id] = {
                "complaint_id": complaint_id,
                "complaint_ref": record["complaint_ref"]
            }

        results = []

        for (indicator_type, value), complaints in groups.items():

            count = len(complaints)

            if count < min_complaints:
                continue

            results.append({
                "indicator_type": indicator_type,
                "normalized_value": value,
                "complaint_count": count,
                "complaints": sorted(
                    complaints.values(),
                    key=lambda item: item["complaint_id"]
                ),
                "correlation_method": "exact_normalized_match",
                "review_status": "unreviewed"
            })

        return sorted(
            results,
            key=lambda item: (
                -item["complaint_count"],
                item["indicator_type"],
                item["normalized_value"]
            )
        )

    def build_clusters(
        self,
        correlations: list[dict]
    ) -> list[dict]:

        adjacency = defaultdict(set)

        for correlation in correlations:

            ids = [
                item["complaint_id"]
                for item in correlation["complaints"]
            ]

            if not ids:
                continue

            first = ids[0]

            for complaint_id in ids[1:]:
                adjacency[first].add(complaint_id)
                adjacency[complaint_id].add(first)

        # Pre-index correlations by complaint_id to avoid scanning all correlations per cluster
        by_complaint = defaultdict(list)
        for idx, correlation in enumerate(correlations):
            for complaint in correlation["complaints"]:
                by_complaint[complaint["complaint_id"]].append(idx)

        visited = set()
        clusters = []

        for start in sorted(adjacency):

            if start in visited:
                continue

            stack = [start]
            members = set()

            while stack:

                current = stack.pop()

                if current in visited:
                    continue

                visited.add(current)
                members.add(current)

                stack.extend(
                    adjacency[current] - visited
                )

            shared_indices = set()
            for member in members:
                shared_indices.update(by_complaint.get(member, ()))
            shared = [correlations[idx] for idx in sorted(shared_indices)]

            clusters.append({
                "cluster_id": f"CLUSTER-{min(members):06d}",
                "complaint_count": len(members),
                "complaint_ids": sorted(members),
                "shared_indicator_count": len(shared),
                "shared_indicators": shared,
                "review_status": "unreviewed"
            })

        return sorted(
            clusters,
            key=lambda item: (
                -item["complaint_count"],
                item["cluster_id"]
            )
        )
