/**
 * How crew-server.exe is compiled. By default a compiled Bun program reads .env
 * and bunfig.toml from the folder it starts in, and a bunfig.toml can name code
 * to run. That folder can be someone else's project.
 */
export const ENGINE_FLAGS = [
  "--compile",
  "--no-compile-autoload-dotenv",
  "--no-compile-autoload-bunfig",
  "--external",
  "playwright",
];
