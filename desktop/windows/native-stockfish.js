// Preserve Open Chess's Worker API while running native Stockfish on this PC.
const path = '/native-uci/' + crypto.randomUUID()
const events = new EventSource(path)
const connected = new Promise((resolve, reject) => {
  events.onopen = resolve
  events.onmessage = ({ data }) => postMessage(data)
  events.onerror = () => {
    events.close()
    const failure = new Error('Local Stockfish disconnected')
    reject(failure)
    // The connection promise may already have resolved. Wake active searches too.
    setTimeout(() => { throw failure }, 0)
  }
})
connected.catch(() => {})
let queue = connected
onmessage = ({ data }) => {
  queue = queue.then(async () => {
    const response = await fetch(path, { method: 'POST', body: data })
    if (!response.ok) throw new Error('Stockfish request failed: ' + response.status)
  })
  queue.catch((error) => {
    events.close()
    setTimeout(() => { throw error }, 0)
  })
}
