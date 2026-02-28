/**
 * Interceptors Module
 * 
 * Экспортирует все перехватчики сетевых ресурсов.
 */

export { ResourceInterceptor } from './ResourceInterceptor';
export { CdpNetworkCapture, type CapturedResource, type CdpCaptureOptions } from './CdpNetworkCapture';
export { StreamingFilter } from './StreamingFilter';
export { 
  isWebGlContentType, 
  isAudioContentType, 
  isVideoContentType, 
  isJsonContentType,
  detectContentCategory,
  type ContentCategory 
} from './ContentTypeDetector';
export { 
  extractUrlsFromJson, 
  type JsonExtractionResult 
} from './JsonUrlExtractor';
