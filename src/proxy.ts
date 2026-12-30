/**
 * For computers that reach the network only through a proxy, as in many companies and in the boxes
 * where agents work. `fetch` in Node goes past it unless somebody says otherwise, and then every
 * question fails as if the network were down. The page does not need this, a browser knows its proxy.
 */

import * as http from 'node:http';

const { HTTPS_PROXY, https_proxy, NODE_USE_ENV_PROXY } = process.env;

if ((HTTPS_PROXY || https_proxy) && !NODE_USE_ENV_PROXY) {
  // Node has it since 24.14. The older ones only look when they start.
  const { setGlobalProxyFromEnv } = http as Partial<typeof http>;
  if (setGlobalProxyFromEnv) setGlobalProxyFromEnv();
  else console.error('To go through your proxy, set NODE_USE_ENV_PROXY=1 or take a newer Node.');
}
