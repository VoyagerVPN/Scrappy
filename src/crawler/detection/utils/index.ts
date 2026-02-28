/**
 * Utils Module — реэкспорт утилит детекции
 *
 * SOLID: Interface Segregation — утилиты разделены по назначению
 */

// HTML Analysis
export { HtmlAnalyzer } from './HtmlAnalyzer';

// HTTP Detection
export { HttpDetector } from './HttpDetector';

// Behavioural Analysis (NEW — универсальный подход)
export {
  BehaviouralAnalyzer,
  type BehaviouralAnalyzerConfig,
} from './BehaviouralAnalyzer';

// Failover Strategy (NEW — static → playwright fallback)
export {
  FailoverStrategy,
  type FailoverStrategyConfig,
  type StaticCrawlResult,
  type FailoverCrawlResult,
} from './FailoverStrategy';
