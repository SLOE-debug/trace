// In-memory service with a separate committed value and monotonic request numbers.
// An earlier request finishing late cannot replace a newer confirmed write.
export function service(remote, offline) {
  let sequence = 0
  const committed = new Map()
  return (patch, signal, delay) => new Promise((resolve, reject) => {
    const id = ++sequence
    const disconnected = offline()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      if (disconnected || offline()) return reject(Error('连接已断开'))
      for (const [key, value] of Object.entries(patch)) {
        if (id > (committed.get(key) ?? 0)) {
          remote[key] = value
          committed.set(key, id)
        }
      }
      resolve(patch)
    }, delay)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}
