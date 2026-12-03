// Lets CLI scripts import modules marked `import "server-only"` without the
// `react-server` export condition (which would also hand React's server build
// to @react-pdf/renderer and break it). Next.js handles this itself in the app.
// A CommonJS preload (`tsx --require`) has no `import`.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Module = require("node:module");
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === "server-only") return {};
  return load.call(this, request, ...rest);
};
