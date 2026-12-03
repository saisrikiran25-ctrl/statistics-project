import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the build works from any subdirectory of a static host.
export default defineConfig({ base: './', plugins: [react()] });
