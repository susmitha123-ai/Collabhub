import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
export default defineConfig({ plugins:[react()], root:fileURLToPath(new URL('.',import.meta.url)), server:{port:5173}, optimizeDeps:{exclude:['chart.js','react-chartjs-2']}, build:{outDir:'../dist',emptyOutDir:true} });
