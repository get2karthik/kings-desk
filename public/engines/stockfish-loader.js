// Starts Stockfish on any host. Its own loader never answers if the server sends the .wasm file
// without the application/wasm type, so compile from bytes instead of from the response stream.
// The wasm file name comes from the URL hash, which Stockfish reads itself.
const bytesOf = async (source) => (await source).arrayBuffer();
WebAssembly.compileStreaming = async (source) => WebAssembly.compile(await bytesOf(source));
WebAssembly.instantiateStreaming = async (source, imports) =>
  WebAssembly.instantiate(await bytesOf(source), imports);
importScripts("stockfish-19-lite-single.js");
