/**
 * Типы данных для модуля анализа
 */

/**
 * Обнаруженный компонент
 */
export interface DetectedComponent {
  id: string;
  name: string;
  type: 'layout' | 'section' | 'widget' | 'element';
  selector: string;
  depth: number;
  cssClasses: string[];
  html: string;
  children?: DetectedComponent[];
}

/**
 * Манифест компонентов страницы
 */
export interface ComponentManifest {
  baseUrl: string;
  timestamp: number;
  components: DetectedComponent[];
  classMapping: Record<string, string[]>;
}

/**
 * Цветовая палитра дизайн-токенов
 */
export interface ColorTokens {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
}

/**
 * Шрифты дизайн-токенов
 */
export interface FontTokens {
  headings?: string;
  body?: string;
}

/**
 * Информация о логотипе
 */
export interface LogoInfo {
  url: string;
  width?: number;
  height?: number;
}

/**
 * Дизайн-токены (полный набор)
 * Optional поля явно включают undefined для exactOptionalPropertyTypes
 */
export interface DesignTokens {
  colors: ColorTokens;
  fonts: FontTokens;
  logo?: LogoInfo | undefined;
  brandName?: string | undefined;
  colorScheme: 'light' | 'dark';
}

/**
 * CSS токены из переменных
 */
export interface CssTokens {
  colors: Record<string, string>;
  spacing: Record<string, string>;
  fonts: Record<string, string>;
  radii: Record<string, string>;
  shadows: Record<string, string>;
}

/**
 * Tailwind конфигурация (генерируемая)
 */
export interface TailwindConfig {
  theme: {
    extend: {
      colors: Record<string, string>;
      fontFamily: Record<string, string>;
      spacing: Record<string, string>;
      borderRadius: Record<string, string>;
    };
  };
}

/**
 * Результат маппинга CSS → Tailwind
 */
export interface TailwindMapping {
  original: string;
  tailwind: string[];
  properties: Record<string, string>;
}

/**
 * Результат анализа страницы
 */
export interface AnalysisResult {
  manifest: ComponentManifest;
  tokens: DesignTokens;
  cssTokens: CssTokens;
  tailwindConfig: TailwindConfig;
}
