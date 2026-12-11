export const DOC_INLINE_ATTRS_HOST_CLASS = 'spm-doc-inline-attrs-host'

export const DOC_INLINE_ATTRS_OBSERVED_ATTRIBUTES = [
  'data-doc-id',
  'data-node-id',
  'data-fullwidth',
  'data-padding-mode',
] as const

const DOC_INLINE_ATTRS_LAYOUT_ATTRIBUTES = new Set([
  'data-fullwidth',
  'data-padding-mode',
])

export type DocInlineAttrsMountPlacement = 'after-title-before-body'

export interface ElementLike {
  classList?: {
    contains: (cls: string) => boolean
  }
  children?: ArrayLike<ElementLike>
}

export interface DirectMountElements<T extends ElementLike> {
  content: T
  title: T
  body: T
}

export interface HostAlignmentMetrics {
  maxWidth: string
  paddingLeft: string
  paddingRight: string
  marginLeft: string
  marginRight: string
}

export interface DocInlineAttrsMountInput {
  titlePresent: boolean
  bodyPresent: boolean
  titleNodeId?: string | null
  protyleDocId?: string | null
}

export interface DocInlineAttrsMountPlan {
  docId: string
  hostClass: string
  placement: DocInlineAttrsMountPlacement
}

export function getDocInlineAttrsInitialExpanded(): boolean {
  return false
}

export function resolveDocInlineAttrsMountPlan(input: DocInlineAttrsMountInput): DocInlineAttrsMountPlan | null {
  if (!input.titlePresent || !input.bodyPresent)
    return null

  const docId = input.titleNodeId || input.protyleDocId
  if (!docId)
    return null

  return {
    docId,
    hostClass: DOC_INLINE_ATTRS_HOST_CLASS,
    placement: 'after-title-before-body',
  }
}

export function findDirectChildByClass<T extends ElementLike>(
  parent: ElementLike | null | undefined,
  className: string,
): T | null {
  const children = parent?.children
  if (!children)
    return null

  for (let i = 0; i < children.length; i += 1) {
    const child = children[i]
    if (child?.classList?.contains(className))
      return child as T
  }
  return null
}

/**
 * 仅解析当前 `.protyle` 直接子层级下的容器、标题与正文节点。
 * 思源 3.8+ 富文本标题（`.protyle-title__rich`）内部同样包含
 * `.protyle-content > .protyle-wysiwyg`，使用直接子级遍历可避免误插到标题内部。
 */
export function resolveDirectMountElements<T extends ElementLike>(
  protyle: T | null | undefined,
): DirectMountElements<T> | null {
  const content = findDirectChildByClass<T>(protyle, 'protyle-content')
  if (!content)
    return null

  const body = findDirectChildByClass<T>(content, 'protyle-wysiwyg')
  const top = findDirectChildByClass<T>(content, 'protyle-top')
  const title = findDirectChildByClass<T>(content, 'protyle-title')
    ?? findDirectChildByClass<T>(top, 'protyle-title')

  if (!title || !body)
    return null

  return {
    content,
    title,
    body,
  }
}

export function buildHostAlignmentSignature(metrics: HostAlignmentMetrics): string {
  return [
    metrics.maxWidth,
    metrics.paddingLeft,
    metrics.paddingRight,
    metrics.marginLeft,
    metrics.marginRight,
  ].join('|')
}

export function isLayoutAttributeMutation(mutation: MutationRecord): boolean {
  return mutation.type === 'attributes'
    && DOC_INLINE_ATTRS_LAYOUT_ATTRIBUTES.has(mutation.attributeName ?? '')
}

/**
 * MutationObserver 记录的相关性判定（SM-114，纯函数，有单元测试）。
 *
 * 挂载只依赖 `.protyle` / `.protyle-title` / `.protyle-wysiwyg` 的存在性与
 * 观察到的属性变化。`.protyle-wysiwyg` 内部的块级增删
 * （输入、建块、懒加载、滚动虚拟化）不影响挂载位置，无需调度刷新——
 * 这是全 body childList 观察下最主要的无关变更来源。
 */
export function isRelevantDocInlineMutation(mutation: MutationRecord): boolean {
  // attributes 变更已被 attributeFilter 限定为观察列表，一律相关
  if (mutation.type !== 'childList')
    return true
  const target = mutation.target as HTMLElement | null
  if (!target)
    return true
  if (target.classList?.contains('protyle-wysiwyg'))
    return false
  if (target.closest?.('.protyle-wysiwyg'))
    return false
  return true
}
