// Copy the Python runtime next to the app so it works offline and from any subdirectory.
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('public/pyodide', { recursive: true });
for (const f of ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'])
  copyFileSync(`node_modules/pyodide/${f}`, `public/pyodide/${f}`);
