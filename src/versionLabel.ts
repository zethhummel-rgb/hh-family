import {appReleaseVersion} from './releaseVersion';
import {testEnvironment} from './config';

declare const __HH_BUNDLED_IOS__: boolean;
const ios = typeof __HH_BUNDLED_IOS__ !== 'undefined' && __HH_BUNDLED_IOS__;
export const productVersion = '1.1';
export const iphoneBuild = 8;
export const versionLabel = ios
  ? 'HH Family · iPhone V' + productVersion + ' (Build ' + iphoneBuild + ')'
  : (testEnvironment ? 'HH TEST' : 'HH Family') + ' · Web V' + productVersion + ' (Build ' + appReleaseVersion.slice(1) + ')';
