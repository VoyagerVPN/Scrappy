/**
 * Паттерны детекции для No-Code Builder платформ
 *
 * Builders: wix, tilda, webflow, framer, squarespace
 */

import type { PlatformPatterns } from '../types';

/**
 * Wix — no-code конструктор сайтов
 */
const WIX_PATTERNS: PlatformPatterns = {
  name: 'wix',
  category: 'builder',
  htmlPatterns: [
    /wixstatic\.com/i,
    /parastorage\.com/i,
    /wix-thunderbolt/i,
    /thunderbolt-commons/i,
    /static\.parastorage\.com\/services\/wix-thunderbolt/i,
  ],
  headerPatterns: {
    'x-wix-request-id': /.+/i,
    'set-cookie': /wixSession/i,
  },
  windowGlobals: ['wixBiSession', '__WIX_FE_SESSION__'],
  domSelectors: ['[data-wf-domain]', '[data-wf-site]', '[data-thunderbolt]'],
  cdnPatterns: ['wixstatic.com', 'parastorage.com'],
};

/**
 * Tilda — no-code конструктор сайтов
 */
const TILDA_PATTERNS: PlatformPatterns = {
  name: 'tilda',
  category: 'builder',
  htmlPatterns: [
    /tilda\.ws/i,
    /tilda\.cc/i,
    /\/t\/v\//i,
    /tilda-blocks/i,
    /\/g\/s3\/mosaic\//i,
    /tilda\.cdn/i,
  ],
  headerPatterns: {
    'x-tilda': /.+/i,
    'set-cookie': /tilda/i,
  },
  windowGlobals: ['tilda'],
  domSelectors: ['#tildarecording', '[data-tilda-project]'],
  cdnPatterns: ['tilda.ws', 'tilda.cc'],
};

/**
 * Webflow — no-code конструктор с visual CMS
 */
const WEBFLOW_PATTERNS: PlatformPatterns = {
  name: 'webflow',
  category: 'builder',
  htmlPatterns: [
    /data-wf-page/i,
    /w-webflow-layout/i,
    /webflow\.com/i,
    /webflow\.js/i,
  ],
  headerPatterns: {
    'x-powered-by': /webflow/i,
  },
  windowGlobals: ['Webflow'],
  domSelectors: ['[data-wf-site]', '[data-wf-page]', '.w-webflow-badge'],
  cdnPatterns: ['cdn.prod.website-files.com'],
};

/**
 * Framer — no-code конструктор с React-based
 */
const FRAMER_PATTERNS: PlatformPatterns = {
  name: 'framer',
  category: 'builder',
  htmlPatterns: [
    /framer-body/i,
    /data-framer-hydrate/i,
    /framer\.com/i,
    /__framer/i,
  ],
  headerPatterns: {},
  windowGlobals: ['__framer'],
  domSelectors: ['.__framer-badge', '[data-framer-hydrate]'],
  cdnPatterns: ['framerusercontent.com'],
};

/**
 * Squarespace — no-code CMS и конструктор
 */
const SQUARESPACE_PATTERNS: PlatformPatterns = {
  name: 'squarespace',
  category: 'builder',
  htmlPatterns: [
    /squarespace\.com/i,
    /sqsp-/i,
    /static\.squarespace/i,
  ],
  headerPatterns: {
    'x-squarespace': /.+/i,
  },
  windowGlobals: ['Squarespace'],
  domSelectors: ['[data-squarespace]', '.sqs-block'],
  cdnPatterns: ['static1.squarespace.com'],
};

/**
 * Все builder паттерны
 */
export const BUILDER_PATTERNS: PlatformPatterns[] = [
  WIX_PATTERNS,
  TILDA_PATTERNS,
  WEBFLOW_PATTERNS,
  FRAMER_PATTERNS,
  SQUARESPACE_PATTERNS,
];
