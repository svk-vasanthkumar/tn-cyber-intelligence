export type Sample = {
  id: string
  category: 'phishing' | 'payment' | 'identity' | 'investment'
  risk: 'critical' | 'high' | 'medium' | 'low'
  status: 'pending' | 'active' | 'resolved'
}
