import { runPluginBuild, createMaplibreWorkerInlinePlugin } from "./esbuild.shared.mjs";

await runPluginBuild({ plugins: [await createMaplibreWorkerInlinePlugin()] });
