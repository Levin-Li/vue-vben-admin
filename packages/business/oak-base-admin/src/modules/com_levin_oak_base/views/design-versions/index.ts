// 报表与动态模型共用正式版本的展示契约，权限和实际读写由调用页面提供。
export interface DesignVersion {
  baseVersion?: null | number;
  baseVersionAt?: null | string;
  changeDescription?: null | string;
  latest?: boolean;
  online?: boolean;
  operator?: null | string;
  recordedAt?: null | string;
  reviewDescription?: null | string;
  revision: number;
}

export interface VersionActions {
  preview?: (version: DesignVersion) => Promise<void> | void;
  rollback?: (version: DesignVersion) => Promise<void>;
}

export { default as DesignVersionDialogs } from './design-version-dialogs.vue';
export { formatVersionLabel, formatVersionTime } from './version-time';
