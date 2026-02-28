/**
 * Crawler Types
 * 
 * Экспорт типов для краулера.
 */

export {
  adaptCrawleeRequest,
  getRequestDepth,
  isRequestExternal,
  isRequestRoot,
  createNextDepthUserData,
  createExternalUserData,
  type CrawleeRequestAdapter,
  type CrawleeUserData,
} from './crawlee';
