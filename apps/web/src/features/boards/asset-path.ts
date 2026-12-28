// Has to run before Excalidraw loads. Without it, fonts come from another company's server. See vite.config.ts.
Object.assign(window, { EXCALIDRAW_ASSET_PATH: '/excalidraw/' });
