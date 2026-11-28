import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import wranglerConfig from './wrangler.config.ts';

// Tests run inside the Workers runtime (workerd), using the real cloudflare.config.ts.
export default defineConfig({
	plugins: [
		cloudflareTest({
			config: true,
			// cloudflare.config.ts has no assets directory: builds read it from wrangler.config.ts,
			// which this plugin does not load. Pass the same directory, so env.ASSETS serves it.
			miniflare: {
				assets: { directory: wranglerConfig.assetsDirectory },
			},
		}),
	],
});
