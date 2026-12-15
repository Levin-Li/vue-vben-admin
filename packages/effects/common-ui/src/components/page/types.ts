export interface PageProps {
  title?: string;
  description?: string;
  contentClass?: string;
  /**
   * 根据content可见高度自适应
   */
  autoContentHeight?: boolean;
  headerClass?: string;
  footerClass?: string;
  /**
   * Height offset in layout pixels or a CSS length (for example 2rem)
   * when used with autoContentHeight
   * @default 0
   */
  heightOffset?: number | string;
}
