export declare function checkExportWarning<
  T extends { code?: string; message: string },
>(warning: T, forward: (warning: T) => void): void;
