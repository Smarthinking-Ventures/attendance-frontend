import Constants from 'expo-constants';

const API_PREFIX = '/api/v1';

/** The server answers only under /api/v1, so the address may be given with or without it. */
function withApiPrefix(url: string) {
  const base = url.trim().replace(/\/+$/, '');
  return base.endsWith(API_PREFIX) ? base : base + API_PREFIX;
}

export const env = {
  apiUrl: withApiPrefix(process.env.EXPO_PUBLIC_API_URL || 'https://d3f1v4y4c3hddn.cloudfront.net'),
  appVersion: Constants.expoConfig?.version ?? '0.0.0',
} as const;
