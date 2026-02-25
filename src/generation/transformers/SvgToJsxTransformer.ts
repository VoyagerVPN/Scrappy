/**
 * Трансформер SVG атрибутов в JSX формат
 *
 * SOLID: Single Responsibility Principle (SRP)
 * Отвечает только за конвертацию SVG kebab-case атрибутов в camelCase
 *
 * Критично для иконок и SVG графики из scraped сайтов
 */

import type { ILogger } from '@core/interfaces';

/**
 * Трансформер SVG атрибутов для React JSX
 */
export class SvgToJsxTransformer {
  /**
   * Полный маппинг SVG атрибутов (kebab-case → camelCase)
   * Основано на React SVG атрибутах
   */
  private static readonly SVG_ATTRIBUTE_MAP: Record<string, string> = {
    // Stroke атрибуты
    'stroke-width': 'strokeWidth',
    'stroke-linecap': 'strokeLinecap',
    'stroke-linejoin': 'strokeLinejoin',
    'stroke-miterlimit': 'strokeMiterlimit',
    'stroke-dasharray': 'strokeDasharray',
    'stroke-dashoffset': 'strokeDashoffset',
    'stroke-opacity': 'strokeOpacity',

    // Fill атрибуты
    'fill-opacity': 'fillOpacity',
    'fill-rule': 'fillRule',

    // Clip атрибуты
    'clip-path': 'clipPath',
    'clip-rule': 'clipRule',

    // Font атрибуты (SVG text)
    'font-family': 'fontFamily',
    'font-size': 'fontSize',
    'font-size-adjust': 'fontSizeAdjust',
    'font-stretch': 'fontStretch',
    'font-style': 'fontStyle',
    'font-variant': 'fontVariant',
    'font-weight': 'fontWeight',

    // Text атрибуты
    'text-anchor': 'textAnchor',
    'text-decoration': 'textDecoration',
    'text-rendering': 'textRendering',
    'unicode-bidi': 'unicodeBidi',
    'word-spacing': 'wordSpacing',
    'letter-spacing': 'letterSpacing',

    // Gradient атрибуты
    'gradient-units': 'gradientUnits',
    'gradient-transform': 'gradientTransform',
    'spread-method': 'spreadMethod',

    // XLink namespace атрибуты
    'xlink:href': 'xlinkHref',
    'xlink:title': 'xlinkTitle',
    'xlink:role': 'xlinkRole',
    'xlink:arcrole': 'xlinkArcrole',
    'xlink:show': 'xlinkShow',
    'xlink:actuate': 'xlinkActuate',

    // XML namespace атрибуты
    'xml:lang': 'xmlLang',
    'xml:space': 'xmlSpace',
    'xml:base': 'xmlBase',

    // Alignment атрибуты
    'alignment-baseline': 'alignmentBaseline',
    'baseline-shift': 'baselineShift',
    'dominant-baseline': 'dominantBaseline',

    // Color атрибуты
    'color-interpolation': 'colorInterpolation',
    'color-interpolation-filters': 'colorInterpolationFilters',
    'color-profile': 'colorProfile',
    'color-rendering': 'colorRendering',

    // Filter атрибуты
    'enable-background': 'enableBackground',
    'flood-color': 'floodColor',
    'flood-opacity': 'floodOpacity',
    'lighting-color': 'lightingColor',

    // Image атрибуты
    'image-rendering': 'imageRendering',

    // Marker атрибуты
    'marker-start': 'markerStart',
    'marker-mid': 'markerMid',
    'marker-end': 'markerEnd',

    // Mask атрибуты
    'mask-type': 'maskType',

    // Paint атрибуты
    'paint-order': 'paintOrder',
    'shape-rendering': 'shapeRendering',

    // Stop атрибуты (для gradients)
    'stop-color': 'stopColor',
    'stop-opacity': 'stopOpacity',

    // Writing mode
    'writing-mode': 'writingMode',

    // Animation атрибуты
    'attribute-name': 'attributeName',
    'attribute-type': 'attributeType',
    'calc-mode': 'calcMode',
    'key-times': 'keyTimes',
    'key-splines': 'keySplines',
    'key-points': 'keyPoints',
    'repeat-count': 'repeatCount',
    'repeat-dur': 'repeatDur',

    // Прочие атрибуты
    'allow-reorder': 'allowReorder',
    'base-frequency': 'baseFrequency',
    'baseprofile': 'baseProfile',
    'calculation-mode': 'calculationMode',
    'clip-path-units': 'clipPathUnits',
    'content-script-type': 'contentScriptType',
    'content-style-type': 'contentStyleType',
    'diffuse-constant': 'diffuseConstant',
    'edge-mode': 'edgeMode',
    'external-resources-required': 'externalResourcesRequired',
    'filter-units': 'filterUnits',
    'glyph-ref': 'glyphRef',
    'kernel-matrix': 'kernelMatrix',
    'kernel-unit-length': 'kernelUnitLength',
    'length-adjust': 'lengthAdjust',
    'limiting-cone-angle': 'limitingConeAngle',
    'marker-height': 'markerHeight',
    'marker-units': 'markerUnits',
    'marker-width': 'markerWidth',
    'mask-content-units': 'maskContentUnits',
    'mask-units': 'maskUnits',
    'num-octaves': 'numOctaves',
    'path-length': 'pathLength',
    'pattern-content-units': 'patternContentUnits',
    'pattern-transform': 'patternTransform',
    'pattern-units': 'patternUnits',
    'pointer-events': 'pointerEvents',
    'points-at-x': 'pointsAtX',
    'points-at-y': 'pointsAtY',
    'points-at-z': 'pointsAtZ',
    'preserve-alpha': 'preserveAlpha',
    'primitive-units': 'primitiveUnits',
    'ref-x': 'refX',
    'ref-y': 'refY',
    'rendering-intent': 'renderingIntent',
    'specular-constant': 'specularConstant',
    'specular-exponent': 'specularExponent',
    'start-offset': 'startOffset',
    'std-deviation': 'stdDeviation',
    'stitch-tiles': 'stitchTiles',
    'surface-scale': 'surfaceScale',
    'system-language': 'systemLanguage',
    'table-values': 'tableValues',
    'target-x': 'targetX',
    'target-y': 'targetY',
    'text-length': 'textLength',
    'view-target': 'viewTarget',
    'zoom-and-pan': 'zoomAndPan',
  };

  constructor(_logger: ILogger) {
    // Logger reserved for future use (debugging, metrics)
  }

  /**
   * Трансформирует SVG HTML в JSX-совместимый формат
   */
  transform(svgHtml: string): string {
    let result = svgHtml;

    // Проверяем, что это действительно SVG
    if (!/<svg[\s>]/i.test(result)) {
      return result;
    }

    // Трансформируем все SVG атрибуты
    for (const [htmlAttr, jsxAttr] of Object.entries(SvgToJsxTransformer.SVG_ATTRIBUTE_MAP)) {
      // Экранируем спецсимволы в regex
      const escapedAttr = htmlAttr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(${escapedAttr})\\s*=`, 'gi');
      result = result.replace(regex, `${jsxAttr}=`);
    }

    return result;
  }
}
