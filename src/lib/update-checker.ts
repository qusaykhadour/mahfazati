// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { Linking } from 'react-native';

const REPO = 'qusaykhadour/mahfazati';
export const RELEASES_LATEST_URL = 'https://api.github.com/repos/' + REPO + '/releases/latest';
export const RELEASES_PAGE = 'https://github.com/' + REPO + '/releases';
export const DAY = 86_400_000;
export type CheckResult =
  | { status: 'available'; version: string }
  | { status: 'current' | 'offline' };

// Only stable three-part releases. Reject ambiguous prefixes, build suffixes and overflows.
export function parseVersion(value: unknown): number[] | null {
  if (typeof value !== 'string' || value.length > 48 ||
      !/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) return null;
  const parts = value.replace(/^v/, '').split('.').map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) throw Error('invalid-version');
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

export function isNewerVersion(remote: string, current: string): boolean {
  return !!parseVersion(remote) && !!parseVersion(current) && compareVersions(remote, current) > 0;
}

function releaseUrl(version: string) {
  return RELEASES_PAGE + '/tag/v' + version;
}

export function isSafeWebUrl(url: unknown): url is string {
  if (url === RELEASES_PAGE) return true;
  if (typeof url !== 'string' || !url.startsWith(RELEASES_PAGE + '/tag/v')) return false;
  const version = url.slice((RELEASES_PAGE + '/tag/v').length);
  return !version.startsWith('v') && !!parseVersion(version);
}

export function readRelease(data: unknown, installed: string): CheckResult {
  const r = data as Record<string, unknown> | null;
  if (!r || r.draft !== false || r.prerelease !== false || typeof r.tag_name !== 'string' ||
      !r.tag_name.startsWith('v') || !parseVersion(r.tag_name) || !parseVersion(installed)) {
    throw Error('invalid-release');
  }
  const version = r.tag_name.slice(1);
  if (r.html_url !== releaseUrl(version)) throw Error('invalid-release-page');
  return isNewerVersion(version, installed) ? { status: 'available', version } : { status: 'current' };
}

export async function checkForUpdates(installed: string, signal?: AbortSignal): Promise<CheckResult> {
  if (signal?.aborted || !parseVersion(installed)) return { status: 'offline' };
  const controller = new AbortController();
  let cancel!: () => void;
  const deadline = new Promise<CheckResult>(resolve => {
    cancel = () => {
      resolve({ status: 'offline' });
      controller.abort();
    };
  });
  const timer = setTimeout(cancel, 5000);
  signal?.addEventListener('abort', cancel);
  try {
    const request = async () => {
      const res = await fetch(RELEASES_LATEST_URL, {
        method: 'GET', headers: { Accept: 'application/vnd.github+json' },
        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal,
      });
      if (res.status !== 200 || res.url !== RELEASES_LATEST_URL || res.redirected ||
          Number(res.headers.get('content-length')) > 262144) throw Error('invalid-response');
      const body = await res.text();
      if (body.length > 262144) throw Error('oversized-response');
      return readRelease(JSON.parse(body), installed);
    };
    return await Promise.race([request(), deadline]);
  } catch {
    return { status: 'offline' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

// Never hand a network-provided URL or an asset link to the OS.
export async function openUpdatePage(version: string): Promise<boolean> {
  const url = releaseUrl(version);
  if (!isSafeWebUrl(url)) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
