import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/functions": {
        target: "https://nycmgnhpodmiqnjohmip.supabase.co",
        changeOrigin: true,
        secure: true,
      },
    },
  },
});
