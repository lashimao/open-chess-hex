// Stage only the transport used by this build before Vite copies public assets.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const destination = 'public/stockfish'
const native = process.env.VITE_OPEN_CHESS_NATIVE === '1'
rmSync(destination, { recursive: true, force: true })
mkdirSync(destination, { recursive: true })

if (native) {
  cpSync('desktop/windows/native-stockfish.js', `${destination}/native-stockfish.js`)
} else {
  const source = 'node_modules/stockfish'
  const workerFile = 'stockfish-19-single.js'
  const worker = readFileSync(`${source}/bin/${workerFile}`, 'utf8')
  // The npm worker's optional progress wrapper recursively throws on cancelled
  // reads. The app doesn't use progress events; let Emscripten stream the WASM.
  const start = worker.indexOf(').instantiateWasm=function')
  const end = worker.indexOf('}e()(i).then(d)', start)
  if (start < 0 || end < 0) throw new Error('The pinned Stockfish worker has changed')
  writeFileSync(`${destination}/${workerFile}`, worker.slice(0, start) + ');' + worker.slice(end))
  cpSync(`${source}/bin/stockfish-19-single.wasm`, `${destination}/stockfish-19-single.wasm`)
  cpSync(`${source}/Copying.txt`, `${destination}/Copying.txt`)
}
