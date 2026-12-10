# Plot Data Helpers

[![npm version](https://badge.fury.io/js/%40abi-software%2Fplotdatahelpers.svg)](https://badge.fury.io/js/%40abi-software%2Fplotdatahelpers)

This project is for providing helper functions to transform data into a form consumable by the plotly.js library.
This project makes use of the [papaparse](https://www.papaparse.com/) package to read de-limited data files from resources available on the web.
It is designed to take metadata information gathered from [SCICRUNCH](https://sparc.science/tools-and-resources/ncnLaJM7nMt053Zjv9XHy) and use this information to duplicate a figure from a [SPARC](https://sparc.science) dataset.
This package can format de-limited data into scatter plots or heatmap plots.

## Project installation
```
yarn add @abi-software/plotdatahelpers
```

### Compiles and minifies for production
```
yarn build-package
```

## How to use
Include the package in your script.
```javascript
import { applyFilter, extractTitles, convertToPlotlyData } from '@abi-software/plotdatahelpers'
```

## @opencor/plot data

`toOpenCORPlotData` converts the Plotly-shaped line traces produced by this package into the data of [@opencor/plot](https://github.com/opencor/plot) (0.20261209.1 or later), a Vue 3 plotting component. It doesn't depend on @opencor/plot itself.

```js
import {toOpenCORPlotData} from '@abi-software/plotdatahelpers'

const {data} = toOpenCORPlotData(plotly_data, plotly_layout)
// <OpenCORPlot :data="data" theme="light" />
```

- Values may be strings (e.g. from PapaParse); they become `Float64Array`s, with `NaN` (a gap) where there is no number.
- Traces whose `visible` is `false` or `'legendonly'` are left out, and other trace types (e.g. heatmaps) are ignored. Colours come from `line.color`, `marker.color`, `layout.colorway` or Plotly's default colourway, by the position of the trace, so they don't change when traces are hidden.
- The plot title, the axis titles and the explicit axis ranges (as the ranges when the zoom is reset) come from the layout. They are also returned as `title` and `ranges`.
- @opencor/plot only plots numbers, so x values that are dates or times of day (e.g. `3:42:40.863 PM`) become seconds from the first value, and other text becomes the index of each distinct value. Their original text (or category) labels them, as tick labels and in the hover tooltip. The CSV export has the numbers, so the x column says what they are (e.g. `Time (s from 3:42:40.863 PM)`).
- Names and titles are HTML to @opencor/plot, so they are escaped. Labels are plain text.

## uPlot heatmap

`@abi-software/plotdatahelpers/uplot` draws the Plotly-shaped heatmaps produced by this package with [uPlot](https://github.com/leeoniya/uPlot) instead of Plotly (@opencor/plot has no heatmaps). Install the `uplot` peer dependency to use it. Line charts aren't drawn: use `toOpenCORPlotData` with @opencor/plot.

```js
import {createChart} from '@abi-software/plotdatahelpers/uplot'

const chart = createChart(element, {
  data: plotly_data,         // Plotly-shaped traces
  layout: plotly_layout,     // Plotly-shaped layout
  config: {scrollZoom: true},
  onRangeChange: (range, {auto}) => {} // {x: [min, max], y: [min, max]}
})
chart.react(newData, newLayout) // like Plotly.react
chart.setRange({x: [0, 1]}); chart.resetRange()
chart.resize(); chart.downloadPNG('plot.png'); chart.destroy()
```

Supported subset:

- The first `heatmap` trace: `x` and `y` category labels, `z` rows, `colorscale` (`'RdBu'` (default), `'Viridis'` or `[[stop, colour], ...]`), `reversescale`, `zmin`, `zmax`. Cells are drawn with a custom series path, after uPlot's latency-heatmap demo. Other traces are ignored.
- layout: `title`, `xaxis.title`, `yaxis.title`, `xaxis.range`, `yaxis.range`, `autorange`.
- Drag zooms and the mouse wheel zooms (unless `config.scrollZoom` is `false`). Double-click resets the view.

Values may be strings (e.g. from PapaParse); they are converted to numbers. Pass raw, non-reactive data when using Vue (`toRaw`/`markRaw`).

Run the tests with `yarn test`.
