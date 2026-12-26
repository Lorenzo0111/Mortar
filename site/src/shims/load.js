// The command line bundles builds with esbuild; the page has its own loader in compile.js.
export const loadBuild = () => {
  throw new Error("not available in the browser");
};
