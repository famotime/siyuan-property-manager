import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

test('AttrSection provides sticky header container and slot', () => {
  const compPath = path.join(__dirname, '../src/components/AttrSection.vue')
  const content = fs.readFileSync(compPath, 'utf8')

  assert.ok(content.includes('class="spm-section__sticky-header"'), 'AttrSection must wrap sticky header in .spm-section__sticky-header')
  assert.ok(content.includes('$slots.sticky'), 'AttrSection must support #sticky slot')
  assert.ok(content.includes('class="spm-section__sticky-bar"'), 'AttrSection must provide .spm-section__sticky-bar when sticky slot provided')
})

test('DocCustomStats and NotebookAttrStats mount filter-bar inside #sticky slot', () => {
  const docStatsPath = path.join(__dirname, '../src/components/DocCustomStats.vue')
  const docStatsContent = fs.readFileSync(docStatsPath, 'utf8')
  assert.ok(
    /<template\s+#sticky>[\s\S]*spm-stats__filter-bar/.test(docStatsContent),
    'DocCustomStats must place spm-stats__filter-bar inside #sticky slot',
  )

  const nbStatsPath = path.join(__dirname, '../src/components/NotebookAttrStats.vue')
  const nbStatsContent = fs.readFileSync(nbStatsPath, 'utf8')
  assert.ok(
    /<template\s+#sticky>[\s\S]*spm-stats__filter-bar/.test(nbStatsContent),
    'NotebookAttrStats must place spm-stats__filter-bar inside #sticky slot',
  )
})

test('Styles ensure opaque background and sticky coordination', () => {
  const scssPath = path.join(__dirname, '../src/index.scss')
  const scss = fs.readFileSync(scssPath, 'utf8')

  // Sticky header container rules
  assert.ok(scss.includes('.spm-section__sticky-header'), 'index.scss must define .spm-section__sticky-header')
  assert.ok(
    /\.spm-section__sticky-header\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*background-color:\s*var\(--b3-theme-surface\);/.test(scss),
    '.spm-section__sticky-header must be sticky at top: 0 with opaque background-color: var(--b3-theme-surface)',
  )

  // Section header opaque background
  assert.ok(
    /\.spm-section__header\s*\{[^}]*background-color:\s*var\(--b3-theme-surface\);/.test(scss),
    '.spm-section__header must have opaque background-color: var(--b3-theme-surface)',
  )

  // Filter bar opaque background
  assert.ok(
    /\.spm-stats__filter-bar\s*\{[^}]*background-color:\s*var\(--b3-theme-surface\);/.test(scss),
    '.spm-stats__filter-bar must have opaque background-color: var(--b3-theme-surface)',
  )

  // Doc inline overrides sticky behavior
  assert.ok(
    /\.spm-doc-inline\s*\{[\s\S]*\.spm-section__sticky-header\s*\{[^}]*position:\s*static;/.test(scss),
    '.spm-doc-inline must reset .spm-section__sticky-header to position: static',
  )
})
