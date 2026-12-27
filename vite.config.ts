import { defineConfig } from "vite";
// Browsers keep a separate library for each port, so fail if this one is taken
// instead of moving to another.
export default defineConfig({ server: { port: 5180, strictPort: true } });
