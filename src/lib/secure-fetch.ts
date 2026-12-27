import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';
import type { LookupFunction } from 'node:net';
import type { RequestInit } from 'undici/types/fetch';
import { privateAddress } from './ai/runtime-config';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const pinnedLookup: LookupFunction = ((hostname: string, options: { all?: boolean }, callback: (error: Error | null, address: unknown) => void) => {
  void (async () => {
    try {
      if (isIP(hostname) && privateAddress(hostname) && !LOOPBACK_HOSTS.has(hostname)) {
        throw new Error('目标地址不允许访问内网、环回或保留地址');
      }
      const records = await lookup(hostname, { all: true, verbatim: true });
      if (records.some((record) => privateAddress(record.address) && !LOOPBACK_HOSTS.has(hostname))) {
        throw new Error('目标域名解析到内网、环回或保留地址');
      }
      callback(null, options.all ? records : records[0]);
    } catch (error) {
      callback(error as Error, '');
    }
  })();
}) as LookupFunction;

const dispatcher = new Agent({ connect: { lookup: pinnedLookup } });

export function secureFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  return undiciFetch(input, {
    ...init,
    redirect: 'error',
    dispatcher,
  }) as unknown as Promise<Response>;
}
