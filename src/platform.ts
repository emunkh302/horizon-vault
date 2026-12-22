import { Platform } from 'react-native';

/** True when running the browser preview. Native builds never use this path. */
export const IS_WEB = Platform.OS === 'web';
