export function percentile(numbers, fraction = 0.5) {
  const sorted = numbers.toSorted((a, b) => a - b)
  return sorted[Math.ceil(sorted.length * fraction) - 1]
}

const ms = us => +(us / 1000).toFixed(3)

// Paint events can nest. Measure the union on the renderer main thread.
function duration(events, name) {
  let sum = 0, end = 0
  for (const e of events) if (e.name === name && e.dur) {
    const finish = e.ts + e.dur
    sum += Math.max(0, finish - Math.max(end, e.ts))
    end = Math.max(end, finish)
  }
  return ms(sum)
}

export function timings(trace, prefix) {
  const events = trace.toSorted((a, b) => a.ts - b.ts)
  const presents = new Map()
  for (const e of events) {
    if (e.name === 'AnimationFrame::Presentation' && e.args.begin_frame_id.sequence_number)
      presents.set(e.args.id, e)
  }
  const starts = events.filter(e => e.name === prefix + ':start')
  if (!starts.length) throw Error('没有找到开始标记')
  const local = events.filter(e => e.pid === starts[0].pid && e.tid === starts[0].tid)
  return starts.map(({ ts }, i) => {
    const next = starts[i + 1]?.ts ?? Infinity
    const ops = local.filter(e => e.ts >= ts && e.ts < next)
    const dom = ops.find(e => e.name === prefix + ':dom')
    const raf = ops.find(e => e.name === prefix + ':raf')
    const paint = ops.find(e => e.name === 'Paint' && e.ts >= dom?.ts && e.dur)
    if (!paint || !raf) throw Error('未找到本次更新的 DOM、绘制或帧回调')
    const frame = local.findLast(e => e.ts <= paint.ts && e.name === 'AnimationFrame' && e.ph === 'b')
    const delivered = presents.get(frame?.args.id)
    if (!delivered || delivered.ts < paint.ts + paint.dur) throw Error('无法按帧编号核对呈现事件')
    const work = ops.filter(e => e.ts < paint.ts + paint.dur)
    return {
      dom: ms(dom.ts - ts),
      style: duration(work, 'UpdateLayoutTree'),
      layout: duration(work, 'Layout'),
      prepaint: duration(work, 'PrePaint'),
      paint: duration(work, 'Paint'),
      paintEnd: ms(paint.ts + paint.dur - ts),
      raf: ms(raf.ts - ts),
      present: ms(delivered.ts - ts),
      frame: frame.args.id
    }
  })
}

export function summary(samples) {
  const at = (key, fraction) => percentile(samples.map(r => r[key]), fraction)
  const fields = ['dom', 'style', 'layout', 'prepaint', 'paint', 'paintEnd', 'raf', 'present']
  return {
    n: samples.length,
    ...Object.fromEntries(fields.map(key => [key, at(key)])),
    paintEnd95: at('paintEnd', .95), present95: at('present', .95),
    max: at('present', 1), over30: samples.filter(r => r.present > 30).length
  }
}
