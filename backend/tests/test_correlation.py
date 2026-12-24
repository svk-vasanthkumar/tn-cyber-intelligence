
import unittest

from app.agents.correlation_agent import CorrelationAgent


class TestCorrelationAgent(unittest.TestCase):

    def setUp(self):

        self.agent = CorrelationAgent()

    def record(
        self,
        complaint_id,
        value,
        indicator_type="domain"
    ):

        return {
            "complaint_id": complaint_id,
            "complaint_ref": f"TN-DEMO-{complaint_id:03d}",
            "indicator_type": indicator_type,
            "normalized_value": value
        }

    def test_shared_indicator(self):

        records = [
            self.record(1, "demo.example"),
            self.record(2, "demo.example")
        ]

        result = self.agent.correlate(records)

        self.assertEqual(len(result), 1)
        self.assertEqual(
            result[0]["complaint_count"],
            2
        )

    def test_unrelated_complaints(self):

        records = [
            self.record(1, "first.example"),
            self.record(2, "second.example")
        ]

        self.assertEqual(
            self.agent.correlate(records),
            []
        )

    def test_same_complaint_duplicates(self):

        records = [
            self.record(1, "demo.example"),
            self.record(1, "demo.example")
        ]

        self.assertEqual(
            self.agent.correlate(records),
            []
        )

    def test_minimum_threshold(self):

        records = [
            self.record(1, "demo.example"),
            self.record(2, "demo.example")
        ]

        self.assertEqual(
            self.agent.correlate(
                records,
                min_complaints=3
            ),
            []
        )

    def test_separate_indicator_types(self):

        records = [
            self.record(1, "demo.example", "domain"),
            self.record(2, "demo.example", "url")
        ]

        self.assertEqual(
            self.agent.correlate(records),
            []
        )

    def test_transitive_cluster(self):

        records = [
            self.record(1, "first.example"),
            self.record(2, "first.example"),
            self.record(2, "second.example"),
            self.record(3, "second.example")
        ]

        correlations = self.agent.correlate(records)

        clusters = self.agent.build_clusters(
            correlations
        )

        self.assertEqual(len(clusters), 1)

        self.assertEqual(
            clusters[0]["complaint_ids"],
            [1, 2, 3]
        )

    def test_independent_clusters(self):

        records = [
            self.record(1, "first.example"),
            self.record(2, "first.example"),
            self.record(3, "second.example"),
            self.record(4, "second.example")
        ]

        correlations = self.agent.correlate(records)

        clusters = self.agent.build_clusters(
            correlations
        )

        self.assertEqual(len(clusters), 2)

    def test_empty_records(self):

        self.assertEqual(
            self.agent.correlate([]),
            []
        )

        self.assertEqual(
            self.agent.build_clusters([]),
            []
        )


if __name__ == "__main__":
    unittest.main()
