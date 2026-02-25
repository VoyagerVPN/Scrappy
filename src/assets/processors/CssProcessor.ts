/**
 * Обработчик CSS
 * 
 * Извлечение url() из CSS файлов.
 */

import postcss from 'postcss';
import valueParser from 'postcss-value-parser';

/**
 * Извлекает URL из CSS содержимого
 */
export function extractUrlsFromCss(cssContent: string): string[] {
  const urls: string[] = [];
  const root = postcss.parse(cssContent);
  
  root.walkDecls((decl) => {
    const parsed = valueParser(decl.value);
    
    parsed.walk((node) => {
      if (node.type === 'function' && node.value === 'url') {
        // node.nodes[0] содержит значение внутри url()
        const urlValue = node.nodes[0]?.value;
        if (urlValue && typeof urlValue === 'string') {
          urls.push(urlValue);
        }
      }
    });
  });
  
  return urls;
}
