import {describe, expect, it} from 'vitest'

import {escapeHtml, parseTimeOfDay, toOpenCORPlotData} from '../src/js/opencorplot'
import {DEFAULT_COLORWAY} from '../src/js/uplot/layout'

describe('parseTimeOfDay', () => {
  it('parses 12 and 24 hour times', () => {
    expect(parseTimeOfDay('3:42:40.863 PM')).toBeCloseTo(15 * 3600 + 42 * 60 + 40.863)
    expect(parseTimeOfDay('12:00 AM')).toBe(0)
    expect(parseTimeOfDay('12:30:00 pm')).toBe(12 * 3600 + 30 * 60)
    expect(parseTimeOfDay('23:59:59')).toBe(86399)
  })

  it('rejects anything else', () => {
    expect(parseTimeOfDay('13:00 PM')).toBeNull()
    expect(parseTimeOfDay('24:00')).toBeNull()
    expect(parseTimeOfDay('1:60')).toBeNull()
    expect(parseTimeOfDay('1.5')).toBeNull()
    expect(parseTimeOfDay(5)).toBeNull()
  })
})

describe('escapeHtml', () => {
  it('escapes markup characters', () => {
    expect(escapeHtml('p<0.05 & q>1')).toBe('p&lt;0.05 &amp; q&gt;1')
  })
})

describe('toOpenCORPlotData', () => {
  it('converts CSV strings into Float64Arrays shared between traces', () => {
    const x = ['0', '0.5', '1']
    const {data, ranges, xType} = toOpenCORPlotData(
      [
        {type: 'scatter', name: 'a', x, y: ['1', '', 'abc']},
        {type: 'scatter', name: 'b', x, y: ['4', '5', '6']}
      ],
      {xaxis: {title: {text: 'time (s)'}}, yaxis: {title: 'mV'}}
    )
    expect(xType).toBe('numeric')
    expect(data.xAxisTitle).toBe('time (s)')
    expect(data.yAxisTitle).toBe('mV')
    const [a, b] = data.traces
    expect(a.x).toBeInstanceOf(Float64Array)
    expect(Array.from(a.x)).toEqual([0, 0.5, 1])
    expect(a.x).toBe(b.x)
    expect(a.y[0]).toBe(1)
    expect(Number.isNaN(a.y[1])).toBe(true)
    expect(Number.isNaN(a.y[2])).toBe(true)
    expect(Array.from(b.y)).toEqual([4, 5, 6])
    expect(a).toMatchObject({name: 'a', traceId: 'a', xValue: 'time (s)', yValue: 'a'})
    expect(ranges).toEqual({x: null, y: null})
  })

  it('leaves out hidden and non-line traces but keeps colours stable', () => {
    const {data} = toOpenCORPlotData(
      [
        {name: 'a', x: [0, 1], y: [0, 1], visible: false},
        {type: 'heatmap', z: [[1]]},
        {name: 'b', x: [0, 1], y: [0, 1], visible: 'legendonly'},
        {name: 'c', x: [0, 1], y: [0, 1]},
        {name: 'd', x: [0, 1], y: [0, 1], line: {color: 'red'}}
      ],
      {}
    )
    expect(data.traces.map(t => t.name)).toEqual(['c', 'd'])
    expect(data.traces[0].color).toBe(DEFAULT_COLORWAY[2])
    expect(data.traces[1].color).toBe('red')
  })

  it('names unnamed traces and escapes names and titles', () => {
    const {data, title} = toOpenCORPlotData([{x: [0], y: [1]}, {name: 'p<0.05', x: [0], y: [1]}], {
      title: {text: 'file<1>'},
      xaxis: {title: 'a&b'}
    })
    expect(data.traces[0].name).toBe('trace 0')
    expect(data.traces[1].name).toBe('p&lt;0.05')
    expect(data.traces[1].traceId).toBe('p<0.05')
    expect(data.traces[1].yValue).toBe('p<0.05')
    expect(data.xAxisTitle).toBe('a&amp;b')
    expect(title).toBe('file<1>')
  })

  it('plots times of day as seconds from the first one, across midnight', () => {
    const {data, xType} = toOpenCORPlotData(
      [{name: 'v', x: ['11:59:59.5 PM', '', '12:00:00.5 AM', '12:00:01 AM'], y: [1, 2, 3, 4]}],
      {xaxis: {title: 'Time'}}
    )
    expect(xType).toBe('time')
    const x = Array.from(data.traces[0].x)
    expect(x[0]).toBe(0)
    expect(Number.isNaN(x[1])).toBe(true)
    expect(x[2]).toBeCloseTo(1)
    expect(x[3]).toBeCloseTo(1.5)
    expect(data.xAxisTitle).toBe('Time (s from 11:59:59.5 PM)')
  })

  it('plots dates as seconds from the first one', () => {
    const {data, xType} = toOpenCORPlotData([{name: 'v', x: ['2024-01-01T00:00:00Z', '2024-01-01T00:01:00Z'], y: [1, 2]}], {})
    expect(xType).toBe('date')
    expect(Array.from(data.traces[0].x)).toEqual([0, 60])
    expect(data.xAxisTitle).toBe('Time (s from 2024-01-01T00:00:00Z)')
  })

  it('plots other text as the index of each distinct value', () => {
    const {data, xType} = toOpenCORPlotData([{name: 'v', x: ['b', 'a', 'b'], y: [1, 2, 3]}], {xaxis: {title: 'Group'}})
    expect(xType).toBe('category')
    expect(Array.from(data.traces[0].x)).toEqual([0, 1, 0])
    expect(data.xAxisTitle).toBe('Group (index)')
  })

  it('uses the index when there is no x, and pads y to the length of x', () => {
    const {data} = toOpenCORPlotData(
      [
        {name: 'a', y: ['3', '4']},
        {name: 'b', x: [0, 1, 2], y: [1]}
      ],
      {}
    )
    expect(Array.from(data.traces[0].x)).toEqual([0, 1])
    expect(data.traces[1].y.length).toBe(3)
    expect(Number.isNaN(data.traces[1].y[2])).toBe(true)
  })

  it('returns the explicit ranges of the layout', () => {
    const {ranges} = toOpenCORPlotData([], {xaxis: {range: [2, 1]}, yaxis: {range: [0, 5], autorange: true}})
    expect(ranges).toEqual({x: [1, 2], y: null})
  })
})
