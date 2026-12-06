/**
 * Conversion of Plotly-shaped line traces into the data of @opencor/plot
 * (https://github.com/opencor/plot), i.e. its `PlotData`.
 *
 * @opencor/plot only plots numbers, so x values that are dates or times of day
 * become seconds from the first value (which goes into the x axis title), and
 * other text becomes the index of each distinct value.
 *
 * This module doesn't depend on @opencor/plot (or Vue, or uPlot).
 */
import {detectXType, isBlank, parseDate, toNumber} from './uplot/convert'
import {axisRange, DEFAULT_COLORWAY, titleText} from './uplot/layout'

const LINE_TRACE_TYPES = [undefined, 'scatter', 'scattergl']
const SAMPLE_SIZE = 1000
const SECONDS_PER_DAY = 86400
// E.g. 15:42:40, 3:42:40.863 PM or 3:42 pm.
const TIME_OF_DAY = /^\s*(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?\s*([AaPp][Mm])?\s*$/

/** Names and titles are HTML to @opencor/plot, so escape them. */
export function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Seconds since midnight for a time of day (e.g. '3:42:40.863 PM'), or null. */
export function parseTimeOfDay(v) {
  if (typeof v !== 'string') return null
  const match = TIME_OF_DAY.exec(v)
  if (!match) return null
  let hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = match[3] === undefined ? 0 : Number(match[3])
  const meridiem = match[4]?.toUpperCase()
  if (minutes > 59 || seconds >= 60) return null
  if (meridiem) {
    if (hours < 1 || hours > 12) return null
    hours = (hours % 12) + (meridiem === 'PM' ? 12 : 0)
  } else if (hours > 23) {
    return null
  }
  return hours * 3600 + minutes * 60 + seconds
}

function isTimeOfDay(xArrays) {
  let total = 0
  let times = 0
  for (const arr of xArrays) {
    if (!arr) continue
    for (let i = 0; i < arr.length && total < SAMPLE_SIZE; i++) {
      if (isBlank(arr[i])) continue
      total++
      if (parseTimeOfDay(arr[i]) !== null) times++
    }
  }
  return total > 0 && times * 2 >= total
}

function firstNonBlank(xArrays) {
  for (const arr of xArrays) {
    if (!arr) continue
    for (let i = 0; i < arr.length; i++) {
      if (!isBlank(arr[i])) return String(arr[i]).trim()
    }
  }
  return null
}

/**
 * Convert raw x values into numbers (NaN where there is no usable value, i.e. a
 * gap in the trace). `state` is shared by all the traces of a plot, so that
 * they use the same origin (dates and times) and the same indices (categories).
 */
function convertX(rawX, xType, state) {
  const out = new Float64Array(rawX.length)
  if (xType === 'numeric') {
    for (let i = 0; i < rawX.length; i++) out[i] = toNumber(rawX[i]) ?? NaN
  } else if (xType === 'category') {
    for (let i = 0; i < rawX.length; i++) {
      const v = rawX[i]
      if (isBlank(v)) {
        out[i] = NaN
        continue
      }
      const key = String(v)
      let index = state.categories.get(key)
      if (index === undefined) {
        index = state.categories.size
        state.categories.set(key, index)
      }
      out[i] = index
    }
  } else {
    // Dates and times of day, in seconds from the first value of the plot.
    let previous = null
    let dayOffset = 0
    for (let i = 0; i < rawX.length; i++) {
      const v = rawX[i]
      let seconds = null
      if (!isBlank(v)) {
        seconds = xType === 'date' ? (parseDate(v) ?? toNumber(v)) : parseTimeOfDay(v)
      }
      if (seconds === null) {
        out[i] = NaN
        continue
      }
      if (xType === 'time') {
        // A time of day that goes back by more than 12 hours has gone past midnight.
        if (previous !== null && seconds + dayOffset < previous - SECONDS_PER_DAY / 2) dayOffset += SECONDS_PER_DAY
        seconds += dayOffset
        previous = seconds
      }
      state.origin ??= seconds
      out[i] = seconds - state.origin
    }
  }
  return out
}

function toY(rawY, length) {
  const out = new Float64Array(length)
  for (let i = 0; i < length; i++) out[i] = toNumber(rawY?.[i]) ?? NaN
  return out
}

function traceColor(trace, index, colorway) {
  const color = trace.line?.color ?? (typeof trace.marker?.color === 'string' ? trace.marker.color : undefined)
  return typeof color === 'string' && color !== '' ? color : colorway[index % colorway.length]
}

/**
 * Convert Plotly-shaped line traces and layout into @opencor/plot data.
 *
 * Returns {data, title, ranges, xType}:
 *  - data: the `PlotData` to give to @opencor/plot. Traces whose `visible` is
 *    false or 'legendonly' are left out; non-line traces (e.g. heatmaps) are
 *    ignored.
 *  - title: the plot title (plain text, from `layout.title`). @opencor/plot
 *    doesn't show one, so the caller should.
 *  - ranges: {x, y}, the explicit axis ranges of the layout (or null), to apply
 *    with the plot's `setRanges()` once it is mounted.
 *  - xType: 'numeric', 'date', 'time' (time of day) or 'category'.
 */
export function toOpenCORPlotData(traces, layout) {
  const lineTraces = (Array.isArray(traces) ? traces : []).filter(t => t && LINE_TRACE_TYPES.includes(t.type))
  const shown = []
  lineTraces.forEach((trace, index) => {
    if (trace.visible !== false && trace.visible !== 'legendonly') shown.push({trace, index})
  })

  const xArrays = shown.map(({trace}) => trace.x)
  let xType = detectXType(xArrays)
  if (xType === 'category' && isTimeOfDay(xArrays)) xType = 'time'

  const xTitle = titleText(layout?.xaxis?.title)
  const yTitle = titleText(layout?.yaxis?.title)
  const colorway = Array.isArray(layout?.colorway) && layout.colorway.length ? layout.colorway : DEFAULT_COLORWAY

  const state = {origin: null, categories: new Map()}
  // Traces that share their x values (as Plotly traces often do) share their Float64Array.
  const xCache = new Map()
  const plotTraces = shown.map(({trace, index}) => {
    const length = trace.x ? trace.x.length : (trace.y?.length ?? 0)
    let x = trace.x ? xCache.get(trace.x) : undefined
    if (!x) {
      x = trace.x ? convertX(trace.x, xType, state) : Float64Array.from({length}, (_, i) => i)
      if (trace.x) xCache.set(trace.x, x)
    }
    const name = trace.name === undefined || trace.name === null || trace.name === '' ? `trace ${index}` : String(trace.name)
    return {
      name: escapeHtml(name),
      traceId: name,
      x,
      xValue: xTitle || 'x',
      y: toY(trace.y, x.length),
      yValue: name,
      color: traceColor(trace, index, colorway)
    }
  })

  let xAxisTitle = xTitle ? escapeHtml(xTitle) : ''
  if (xType === 'date' || xType === 'time') {
    const start = firstNonBlank(xArrays)
    xAxisTitle = `${xAxisTitle || 'Time'} (s from ${escapeHtml(start ?? '')})`
  } else if (xType === 'category') {
    xAxisTitle = `${xAxisTitle || 'Category'} (index)`
  }

  const data = {traces: plotTraces}
  if (xAxisTitle) data.xAxisTitle = xAxisTitle
  if (yTitle) data.yAxisTitle = escapeHtml(yTitle)

  return {
    data,
    title: titleText(layout?.title),
    ranges: {x: axisRange(layout?.xaxis), y: axisRange(layout?.yaxis)},
    xType
  }
}
