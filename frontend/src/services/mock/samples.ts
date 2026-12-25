import type { Sample } from '../contracts/sample'
export const samples: Sample[] = Array.from({ length: 12 }, (_, i) => ({
  id: 'TN-DEMO-' + String(i + 1).padStart(3, '0'),
  category: (['phishing', 'payment', 'investment', 'identity'] as const)[i % 4],
  risk: (['high', 'medium', 'critical', 'low', 'high'] as const)[i % 5],
  status: (['active', 'pending', 'resolved', 'pending', 'active'] as const)[
    i % 5
  ],
}))
