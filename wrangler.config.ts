/**
 * Build settings for the Wrangler bundler, which `cf dev`, `cf build` and `cf deploy` run.
 * The Worker itself is configured in cloudflare.config.ts. This file format is
 * experimental and can change: https://developers.cloudflare.com/cf/wrangler/reference/#build-settings
 */
import { defineWranglerConfig } from 'wrangler/experimental-config';

export default defineWranglerConfig({
	// Stack traces in logs point at the TypeScript source instead of the bundle.
	uploadSourceMaps: true,
	// Files here are served directly, without invoking the Worker. Any other path falls
	// through to src/index.ts.
	assetsDirectory: './public',
	// Type generation is left on (the default), so `cf dev` and `cf build` refresh
	// .cloudflare/types/index.d.ts. `npm run typecheck` regenerates it as well.
});
