// Puts the text recognizer (Tesseract) and its Lithuanian + English data next to the app,
// so scanning a paper list works on the phone without any outside service.
import { copyFileSync, mkdirSync } from 'node:fs'

const out = 'public/ocr'
mkdirSync(`${out}/lang`, { recursive: true })
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', `${out}/worker.min.js`],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', `${out}/tesseract-core-simd-lstm.wasm.js`],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', `${out}/tesseract-core-lstm.wasm.js`],
  ['node_modules/@tesseract.js-data/lit/4.0.0_best_int/lit.traineddata.gz', `${out}/lang/lit.traineddata.gz`],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', `${out}/lang/eng.traineddata.gz`],
]
for (const [from, to] of files) copyFileSync(from, to)
console.log('OCR files ready in', out)
