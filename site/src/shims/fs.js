// Registry data for the compiler in the page: the worker fetches it first, then the compiler reads it "from disk".
let files = null;
export const provide = (data) => (files = data);
export function readFileSync(url) {
  const name = /data\/(.+)$/.exec(String(url))?.[1];
  if (!files?.[name]) throw new Error(`no registry file ${name}`);
  return JSON.stringify(files[name]);
}
