import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildHostAlignmentSignature,
  DOC_INLINE_ATTRS_HOST_CLASS,
  DOC_INLINE_ATTRS_OBSERVED_ATTRIBUTES,
  getDocInlineAttrsInitialExpanded,
  isLayoutAttributeMutation,
  isRelevantDocInlineMutation,
  resolveDirectMountElements,
  resolveDocInlineAttrsMountPlan,
} from '../src/utils/docInlineAttrs.ts'

function fakeElement(opts: { isWysiwyg?: boolean, insideWysiwyg?: boolean }): Node {
  return {
    classList: { contains: (cls: string) => opts.isWysiwyg === true && cls === 'protyle-wysiwyg' },
    closest: (selector: string) =>
      (opts.insideWysiwyg === true && selector === '.protyle-wysiwyg' ? {} : null),
  } as unknown as Node
}

function record(type: string, target: Node | null): MutationRecord {
  return { type, target } as unknown as MutationRecord
}

test('wysiwyg-internal block edits do not trigger doc-inline refresh scheduling', () => {
  const wysiwyg = fakeElement({ isWysiwyg: true })
  const innerBlock = fakeElement({ insideWysiwyg: true })
  const protyle = fakeElement({})

  // 目标是 wysiwyg 自身或其内部节点（击键建块、懒加载）→ 不相关
  assert.equal(isRelevantDocInlineMutation(record('childList', wysiwyg)), false)
  assert.equal(isRelevantDocInlineMutation(record('childList', innerBlock)), false)
  // protyle 结构级变更（新增/移除 protyle、标题出现、host 重插）→ 相关
  assert.equal(isRelevantDocInlineMutation(record('childList', protyle)), true)
  assert.equal(isRelevantDocInlineMutation(record('childList', null)), true)
  // 属性变更已被 observer 的 attributeFilter 限定，一律相关
  assert.equal(isRelevantDocInlineMutation(record('attributes', protyle)), true)
  assert.equal(isRelevantDocInlineMutation(record('characterData', innerBlock)), true)
})

test('document inline attrs are collapsed by default', () => {
  assert.equal(getDocInlineAttrsInitialExpanded(), false)
})

test('document inline attrs mount between the document title and body using the title node id', () => {
  assert.deepEqual(
    resolveDocInlineAttrsMountPlan({
      bodyPresent: true,
      protyleDocId: 'fallback-doc',
      titleNodeId: 'title-doc',
      titlePresent: true,
    }),
    {
      docId: 'title-doc',
      hostClass: DOC_INLINE_ATTRS_HOST_CLASS,
      placement: 'after-title-before-body',
    },
  )
})

test('document inline attrs fall back to the protyle doc id when the title has no node id', () => {
  assert.deepEqual(
    resolveDocInlineAttrsMountPlan({
      bodyPresent: true,
      protyleDocId: 'protyle-doc',
      titleNodeId: null,
      titlePresent: true,
    }),
    {
      docId: 'protyle-doc',
      hostClass: DOC_INLINE_ATTRS_HOST_CLASS,
      placement: 'after-title-before-body',
    },
  )
})

test('document inline attrs require both title and body so the panel stays above the document body', () => {
  assert.equal(
    resolveDocInlineAttrsMountPlan({
      bodyPresent: false,
      protyleDocId: 'doc-1',
      titleNodeId: 'doc-1',
      titlePresent: true,
    }),
    null,
  )
})

interface MockInlineElement {
  classList: { contains: (cls: string) => boolean }
  children: MockInlineElement[]
}

function mockEl(classes: string[], children: MockInlineElement[] = []): MockInlineElement {
  return {
    classList: { contains: (cls: string) => classes.includes(cls) },
    children,
  }
}

test('resolveDirectMountElements skips nested rich-title wysiwyg and matches direct document body', () => {
  const richTitleWysiwyg = mockEl(['protyle-wysiwyg'])
  const richTitleContent = mockEl(['protyle-content'], [richTitleWysiwyg])
  const richTitleProtyle = mockEl(['protyle-title__rich', 'protyle', 'protyle-lite-fragment'], [richTitleContent])
  const title = mockEl(['protyle-title'], [richTitleProtyle])
  const top = mockEl(['protyle-top'], [title])
  const outerWysiwyg = mockEl(['protyle-wysiwyg'])
  const outerContent = mockEl(['protyle-content'], [top, outerWysiwyg])
  const outerProtyle = mockEl(['protyle'], [outerContent])

  const resolved = resolveDirectMountElements(outerProtyle)
  assert.ok(resolved)
  assert.equal(resolved.content, outerContent)
  assert.equal(resolved.title, title)
  assert.equal(resolved.body, outerWysiwyg)
  assert.notEqual(resolved.body, richTitleWysiwyg)

  // 内层富文本标题自身也带 .protyle，但没有直接标题节点，不应挂载内嵌面板
  assert.equal(resolveDirectMountElements(richTitleProtyle), null)
})

test('resolveDirectMountElements supports title placed directly under protyle-content', () => {
  const title = mockEl(['protyle-title'])
  const body = mockEl(['protyle-wysiwyg'])
  const content = mockEl(['protyle-content'], [title, body])
  const protyle = mockEl(['protyle'], [content])

  const resolved = resolveDirectMountElements(protyle)
  assert.ok(resolved)
  assert.equal(resolved.title, title)
  assert.equal(resolved.body, body)
})

test('layout attribute mutations are observed and identified separately from childList refreshes', () => {
  assert.ok(DOC_INLINE_ATTRS_OBSERVED_ATTRIBUTES.includes('data-fullwidth'))
  assert.ok(DOC_INLINE_ATTRS_OBSERVED_ATTRIBUTES.includes('data-padding-mode'))

  const fullwidthMutation = {
    type: 'attributes',
    attributeName: 'data-fullwidth',
    target: null,
  } as unknown as MutationRecord
  const paddingMutation = {
    type: 'attributes',
    attributeName: 'data-padding-mode',
    target: null,
  } as unknown as MutationRecord
  const docIdMutation = {
    type: 'attributes',
    attributeName: 'data-doc-id',
    target: null,
  } as unknown as MutationRecord

  assert.equal(isLayoutAttributeMutation(fullwidthMutation), true)
  assert.equal(isLayoutAttributeMutation(paddingMutation), true)
  assert.equal(isLayoutAttributeMutation(docIdMutation), false)
  assert.equal(isRelevantDocInlineMutation(fullwidthMutation), true)
})

test('buildHostAlignmentSignature reflects any horizontal layout metric change', () => {
  const base = buildHostAlignmentSignature({
    maxWidth: 'none',
    paddingLeft: '96px',
    paddingRight: '96px',
    marginLeft: '0px',
    marginRight: '0px',
  })
  const responsive = buildHostAlignmentSignature({
    maxWidth: 'none',
    paddingLeft: '280px',
    paddingRight: '280px',
    marginLeft: '0px',
    marginRight: '0px',
  })
  assert.notEqual(base, responsive)
})
