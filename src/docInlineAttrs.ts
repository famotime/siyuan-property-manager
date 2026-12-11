import type { App as VueApp } from 'vue'
import type { Plugin } from 'siyuan'
import { createApp, h } from 'vue'
import DocInlineAttrs from './components/DocInlineAttrs.vue'
import {
  buildHostAlignmentSignature,
  DOC_INLINE_ATTRS_HOST_CLASS,
  DOC_INLINE_ATTRS_OBSERVED_ATTRIBUTES,
  findDirectChildByClass,
  isLayoutAttributeMutation,
  isRelevantDocInlineMutation,
  resolveDirectMountElements,
  resolveDocInlineAttrsMountPlan,
} from '@/utils/docInlineAttrs'

interface InlineMount {
  app: VueApp
  docId: string
  host: HTMLElement
  content: HTMLElement
}

const mounts = new Map<HTMLElement, InlineMount>()
/** host → 上次同步的容器样式签名；未变化则跳过样式写入（SM-114）。 */
const hostStyleSignatures = new WeakMap<HTMLElement, string>()
/** 已注册 ResizeObserver 监听的 `.protyle-content` → 所属 `.protyle`。 */
const observedContents = new Map<HTMLElement, HTMLElement>()
const pendingStyleSyncProtyles = new Set<HTMLElement>()
let observer: MutationObserver | null = null
let resizeObserver: ResizeObserver | null = null
let plugin: Plugin | null = null
let refreshTimer: number | null = null
let styleSyncRafId: number | null = null

function scheduleRefresh() {
  if (refreshTimer !== null)
    window.clearTimeout(refreshTimer)
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null
    refreshDocInlineAttrs()
  }, 80)
}

function getMountElements(protyle: HTMLElement) {
  const direct = resolveDirectMountElements<HTMLElement>(protyle)
  if (!direct)
    return null

  const plan = resolveDocInlineAttrsMountPlan({
    bodyPresent: true,
    protyleDocId: protyle.dataset.docId,
    titleNodeId: direct.title.dataset.nodeId,
    titlePresent: true,
  })

  if (!plan)
    return null

  return {
    content: direct.content,
    title: direct.title,
    body: direct.body,
    docId: plan.docId,
  }
}

function mountHost(host: HTMLElement, docId: string, content: HTMLElement) {
  if (!plugin)
    return

  const app = createApp({
    render: () => h(DocInlineAttrs, { docId }),
  })
  app.provide('plugin', plugin)
  app.mount(host)
  mounts.set(host, {
    app,
    docId,
    host,
    content,
  })
}

function syncHostStyleWith(host: HTMLElement, body: HTMLElement, content: HTMLElement): void {
  // 隐藏页签（display: none）下容器宽度为 0，100cqi 等计算会退化，
  // 跳过写入以免污染内联样式，待页签切回可见时由 ResizeObserver 自动同步。
  if (content.clientWidth <= 0)
    return

  const bodyStyle = window.getComputedStyle(body)
  const metrics = {
    maxWidth: bodyStyle.maxWidth,
    paddingLeft: bodyStyle.paddingLeft,
    paddingRight: bodyStyle.paddingRight,
    marginLeft: bodyStyle.marginLeft,
    marginRight: bodyStyle.marginRight,
  }
  const signature = buildHostAlignmentSignature(metrics)
  if (hostStyleSignatures.get(host) === signature)
    return
  hostStyleSignatures.set(host, signature)
  host.style.maxWidth = metrics.maxWidth
  host.style.paddingLeft = metrics.paddingLeft
  host.style.paddingRight = metrics.paddingRight
  host.style.marginLeft = metrics.marginLeft
  host.style.marginRight = metrics.marginRight
}

function observeContentResize(content: HTMLElement, protyle: HTMLElement) {
  if (!resizeObserver || observedContents.get(content) === protyle)
    return
  if (!observedContents.has(content))
    resizeObserver.observe(content)
  observedContents.set(content, protyle)
}

function scheduleStyleSync(protyle: HTMLElement) {
  pendingStyleSyncProtyles.add(protyle)
  if (styleSyncRafId !== null)
    return

  styleSyncRafId = window.requestAnimationFrame(() => {
    styleSyncRafId = null
    if (!plugin) {
      pendingStyleSyncProtyles.clear()
      return
    }
    const targets = Array.from(pendingStyleSyncProtyles)
    pendingStyleSyncProtyles.clear()
    for (const target of targets) {
      if (document.body.contains(target))
        ensureProtyleInlineAttrs(target)
    }
  })
}

function removeMisplacedHosts(title: HTMLElement, content: HTMLElement) {
  const strayHosts = title.querySelectorAll<HTMLElement>(`.${DOC_INLINE_ATTRS_HOST_CLASS}`)
  strayHosts.forEach((stray) => {
    if (stray.parentElement === content)
      return
    const mounted = mounts.get(stray)
    if (mounted) {
      mounted.app.unmount()
      mounts.delete(stray)
    }
    stray.remove()
  })
}

function ensureProtyleInlineAttrs(protyle: HTMLElement) {
  const elements = getMountElements(protyle)
  if (!elements)
    return

  removeMisplacedHosts(elements.title, elements.content)

  let host = findDirectChildByClass<HTMLElement>(elements.content, DOC_INLINE_ATTRS_HOST_CLASS)
  if (host && !host.parentElement)
    host = null

  if (!host) {
    host = document.createElement('div')
    host.className = DOC_INLINE_ATTRS_HOST_CLASS
  }

  if (host.parentElement !== elements.content || host.nextSibling !== elements.body)
    elements.content.insertBefore(host, elements.body)

  observeContentResize(elements.content, protyle)
  // 同步当前编辑器正文容器的横向留白与宽度限制，保证自适应宽度切换和容器缩放时对齐
  syncHostStyleWith(host, elements.body, elements.content)

  const mounted = mounts.get(host)
  if (mounted?.docId === elements.docId) {
    mounted.content = elements.content
    return
  }

  if (mounted)
    mounted.app.unmount()
  host.dataset.docId = elements.docId
  mountHost(host, elements.docId, elements.content)
}

function cleanupDetachedMounts() {
  for (const [host, mounted] of mounts) {
    if (!document.body.contains(host)) {
      mounted.app.unmount()
      mounts.delete(host)
    }
  }
  for (const [content] of observedContents) {
    if (!document.body.contains(content)) {
      resizeObserver?.unobserve(content)
      observedContents.delete(content)
    }
  }
}

export function refreshDocInlineAttrs() {
  if (!plugin || typeof document === 'undefined')
    return

  cleanupDetachedMounts()
  document.querySelectorAll<HTMLElement>('.protyle').forEach(ensureProtyleInlineAttrs)
}

export function mountDocInlineAttrs(pluginInstance: Plugin) {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined')
    return

  plugin = pluginInstance

  if (!resizeObserver && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const content = entry.target as HTMLElement
        const protyle = observedContents.get(content)
        if (protyle && content.clientWidth > 0)
          scheduleStyleSync(protyle)
      }
    })
  }

  refreshDocInlineAttrs()

  if (observer)
    return

  observer = new MutationObserver((mutations) => {
    let needsRefresh = false
    for (const mutation of mutations) {
      if (isLayoutAttributeMutation(mutation)) {
        const target = mutation.target as HTMLElement | null
        const protyle = target?.closest?.<HTMLElement>('.protyle')
        if (protyle)
          scheduleStyleSync(protyle)
        continue
      }
      // 相关性预过滤（SM-114）：wysiwyg 内部的块级编辑（击键、建块、懒加载）
      // 不触发刷新；仅结构级变更与 doc-id / node-id 属性变更调度刷新
      if (isRelevantDocInlineMutation(mutation))
        needsRefresh = true
    }
    if (needsRefresh)
      scheduleRefresh()
  })
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: [...DOC_INLINE_ATTRS_OBSERVED_ATTRIBUTES],
    childList: true,
    subtree: true,
  })
}

export function unmountDocInlineAttrs() {
  if (refreshTimer !== null) {
    window.clearTimeout(refreshTimer)
    refreshTimer = null
  }

  if (styleSyncRafId !== null) {
    window.cancelAnimationFrame(styleSyncRafId)
    styleSyncRafId = null
  }
  pendingStyleSyncProtyles.clear()

  observer?.disconnect()
  observer = null

  resizeObserver?.disconnect()
  resizeObserver = null
  observedContents.clear()

  for (const [, mounted] of mounts)
    mounted.app.unmount()
  mounts.clear()

  document.querySelectorAll<HTMLElement>(`.${DOC_INLINE_ATTRS_HOST_CLASS}`).forEach(host => host.remove())
  plugin = null
}
