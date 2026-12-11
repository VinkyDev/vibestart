import { defineConfig } from "fumadocs-mdx/config";

export default defineConfig({
  mdxOptions: {
    // The theme the Studio's code view paints with, so a snippet reads the same on either page. One theme,
    // painted inline, since the site has no dark mode to switch to.
    rehypeCodeOptions: {
      defaultColor: "light",
      icon: false,
      themes: { light: "vitesse-light" },
    },
  },
});
