
from collections import defaultdict
from difflib import SequenceMatcher

_CONFUSABLES = str.maketrans(
    {
        "0": "o",
        "1": "l",
        "3": "e",
        "5": "s",
        "а": "a",  # Cyrillic
        "е": "e",
        "о": "o",
        "р": "p",
        "с": "c",
        "х": "x",
        "і": "i",
        "α": "a",  # Greek
        "ο": "o",
    }
)
_MULTI_PART_TLDS = {"co.in", "gov.in", "org.in", "net.in", "ac.in", "co.uk"}


def _split_domain(domain: str) -> tuple[str, str]:
    cleaned = domain.strip().lower().rstrip(".")
    labels = cleaned.split(".")
    if len(labels) >= 3 and ".".join(labels[-2:]) in _MULTI_PART_TLDS:
        return ".".join(labels[:-2]), ".".join(labels[-2:])
    if len(labels) >= 2:
        return ".".join(labels[:-1]), labels[-1]
    return cleaned, ""


def _skeleton(label: str) -> str:
    s = label.lower().translate(_CONFUSABLES)
    return s.replace("rn", "m").replace("vv", "w").replace("-", "")


def _edit_distance_le(a: str, b: str, limit: int = 2) -> int | None:
    if abs(len(a) - len(b)) > limit:
        return None
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        curr = [i] + [0] * len(b)
        row_min = i
        for j, cb in enumerate(b, 1):
            cost = 0 if ca == cb else 1
            curr[j] = min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
            if curr[j] < row_min:
                row_min = curr[j]
        if row_min > limit:
            return None
        prev = curr
    return prev[-1] if prev[-1] <= limit else None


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

    def find_lookalikes(
        self,
        candidates: list[str],
        references: list[str],
        *,
        max_edit_distance: int = 2,
    ) -> list[dict]:
        """Detect TLD, homoglyph and typographical look-alike leads (never proof of fraud)."""
        leads: list[dict] = []
        seen: set[tuple[str, str]] = set()
        ref_clean = sorted({r.strip().lower().rstrip(".") for r in references if r.strip()})
        cand_clean = sorted({c.strip().lower().rstrip(".") for c in candidates if c.strip()})

        ref_parsed = []
        for ref in ref_clean:
            name, tld = _split_domain(ref)
            if not name:
                continue
            label = name.split(".")[-1]
            ref_parsed.append((ref, label, _skeleton(label), tld))

        for cand in cand_clean:
            c_name, c_tld = _split_domain(cand)
            if not c_name:
                continue
            c_label = c_name.split(".")[-1]
            c_skel = _skeleton(c_label)
            for ref, r_label, r_skel, r_tld in ref_parsed:
                if cand == ref or (cand, ref) in seen:
                    continue
                reason = None
                score = 0.0
                if c_label == r_label and c_tld != r_tld:
                    reason = "tld_variation"
                    score = 0.95
                elif c_skel == r_skel and c_label != r_label:
                    reason = "homoglyph_or_separator_variation"
                    score = 0.92
                elif len(r_label) >= 4 and len(c_label) >= 4:
                    dist = _edit_distance_le(c_skel, r_skel, limit=max_edit_distance)
                    if dist is not None and dist > 0:
                        ratio = SequenceMatcher(None, c_skel, r_skel).ratio()
                        if ratio >= 0.72:
                            reason = f"typo_variation_distance_{dist}"
                            score = round(ratio, 3)
                if reason:
                    seen.add((cand, ref))
                    leads.append(
                        {
                            "candidate_domain": cand,
                            "reference_domain": ref,
                            "match_type": reason,
                            "similarity": score,
                            "relation": "lookalike_lead",
                            "is_proof_of_fraud": False,
                            "note": "Similarity is an investigative lead only, not proof of fraud.",
                        }
                    )

        return sorted(
            leads,
            key=lambda x: (-x["similarity"], x["candidate_domain"], x["reference_domain"]),
        )
