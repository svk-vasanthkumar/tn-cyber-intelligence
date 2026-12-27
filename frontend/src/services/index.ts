import type { Services } from './contracts/service'
import { mockServices } from './mock/adapter'

export { getRevision, subscribe } from './mock/database'

export const dataSource = 'mock' as const
export const services: Services = mockServices
