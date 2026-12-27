import type { Services } from './contracts/service'
import { runtimeConfig, type DataMode } from '../config/runtime'
import { mockServices } from './mock/adapter'
import { getRevision as mockGetRevision, subscribe as mockSubscribe } from './mock/database'
import { createApiHealthService, createApiServices } from './http/adapter'

export const dataSource: DataMode = runtimeConfig.dataMode

export const services: Services =
  dataSource === 'api' ? createApiServices(runtimeConfig) : mockServices

export const apiHealth = createApiHealthService(runtimeConfig)

export const getRevision = () => (dataSource === 'api' ? 0 : mockGetRevision())

export const subscribe = (listener: () => void) =>
  dataSource === 'api' ? () => undefined : mockSubscribe(listener)

export { runtimeConfig } from '../config/runtime'
export { API_CAPABILITIES } from './http/capabilities'
