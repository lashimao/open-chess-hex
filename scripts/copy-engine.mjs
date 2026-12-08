// Stage only the transport used by this build before Vite copies public assets.
import { cpSync, mkdirSync, rmSync } from 'node:fs'

const destination = 'public/stockfish'
const native = process.env.VITE_OPEN_CHESS_NATIVE === '1'
rmSync(destination, { recursive: true, force: true })
mkdirSync(destination, { recursive: true })

if (native) {
  cpSync('desktop/windows/native-stockfish.js', `${destination}/native-stockfish.js`)
} else {
  for (const file of ['stockfish-19-single.js', 'stockfish-19-single.wasm', 'Copying.txt']) {
    const source = file === 'Copying.txt' ? 'node_modules/stockfish' : 'node_modules/stockfish/bin'
    cpSync(`${source}/${file}`, `${destination}/${file}`)
  }
}
