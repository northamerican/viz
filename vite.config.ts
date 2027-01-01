import { telefunc } from "telefunc/vite";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import ui from "@nuxt/ui/vite";

export default defineConfig({
  // Two pages: the host app and the guest page (served to other devices).
  build: {
    // Where the server serves built pages from (NODE_ENV=production).
    outDir: "dist/client",
    rollupOptions: {
      input: { main: "index.html", guest: "guest.html" },
    },
  },
  // Guest previews load public/embed.html under these names (see
  // previewEmbedUrls); the dev server refuses unknown hosts otherwise.
  server: { allowedHosts: [".local", ".sslip.io"] },
  plugins: [
    vue(),
    // No vue-router here: links render as plain anchors.
    ui({
      router: false,
      // Always dark: no color-mode switching, the pages carry class="dark".
      colorMode: false,
      ui: {
        colors: { primary: "amber", neutral: "zinc" },
        button: { slots: { base: "cursor-pointer" } },
      },
      // Bundle the icons the app uses, so it works without the Iconify API.
      // The scan only reads templates: icons named in .ts files go in `icons`.
      icon: {
        clientBundle: {
          scan: true,
          icons: ["simple-icons:spotify", "simple-icons:youtube"],
        },
      },
    }),
    telefunc(),
  ],
});
