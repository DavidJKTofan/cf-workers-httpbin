/**
 * Worker configuration for the cf CLI (`cf dev`, `cf build`, `cf deploy`) and the Vitest
 * integration. Build settings, such as the static assets directory, live in
 * wrangler.config.ts. For every field, refer to
 * https://developers.cloudflare.com/cf/projects/cloudflare-config/
 */
import { bindings, defineConfig } from 'cf/config';

// Importing the entrypoint, rather than naming its path, also types the Worker's exports.
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
	worker: {
		name: 'cf-workers-httpbin',
		entrypoint,
		compatibilityDate: '2026-11-10',
		compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
		env: {
			// Lets the Worker read assets itself (used by the /image endpoints).
			ASSETS: bindings.assets(),
		},
		observability: {
			enabled: true,
			logs: {
				headSamplingRate: 1,
			},
			traces: {
				enabled: true,
				headSamplingRate: 0.1,
			},
		},
		// The Worker is reachable only through custom domains: its workers.dev URL and
		// Preview URLs are off. Add a custom domain on a zone in the same account, in the
		// dashboard or here, or set workersDev to true to use the workers.dev URL.
		//
		// domains: ['httpbin.example.com'],
		workersDev: false,
		previewUrls: false,
	},
});
