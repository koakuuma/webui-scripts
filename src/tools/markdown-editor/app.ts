import { defineComponent, computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import DOMPurify from 'dompurify'
import { createOrderQueue, restoreOrder } from './order'
import Metric from '../../motion/Metric.vue'
import ToolboxLink from '../../components/ToolboxLink.vue'
import MarkdownIt from 'markdown-it'
import hljs from 'highlight.js'
import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution'
// @ts-ignore
import renderMathInElement from 'katex/dist/contrib/auto-render'

export default defineComponent({
  name: 'MarkdownEditorApp',
  components: { ToolboxLink, Metric },
  setup() {

type MarkdownFileRecord = {
  id: string
  name: string
  content: string
  updatedAt: number
  order: number
  example?: boolean
  dirty?: boolean
  manualName?: boolean
}

const DB_NAME = 'markdown-editor-workspace'
const DB_VERSION = 2
const STORE_NAME = 'files'
const SETTINGS_STORE = 'settings'
const ACTIVE_FILE_KEY = 'markdown-editor-active-file-id'
const WORKSPACE_INIT_KEY = 'markdown-editor-workspace-initialized'
const DEFAULT_FILE_NAME = 'Markdown 快速开始.md'
const DEFAULT_UNTITLED_PREFIX = 'Untitled'
const MIN_SIDEBAR_WIDTH = 200
const MAX_SIDEBAR_WIDTH = 520
const MIN_PREVIEW_WIDTH = 280
const PROJECT_URL = 'https://github.com/koakuuma/webui-scripts'
const EXAMPLE_CONTENT = `# Markdown 快速开始

点击文件列表中的 **＋** 新建文档。第一行的一级标题会成为文件名，也可以右键重命名。

## 保存与迁移

- [x] 按 Ctrl+S 或 ⌘S 立即保存
- [x] 停止输入 1 分钟后自动保存
- [ ] 点击「导出」备份全部文档

> 换设备时，在新浏览器中点击「导入」，选择备份的 JSON 文件。

## 代码与公式

\`\`\`ts
const square = (x: number) => x ** 2
\`\`\`

勾股定理 $a^2 + b^2 = c^2$

## 表格

| 操作 | 写法 |
| --- | --- |
| 加粗 | \`**文字**\` |
| 斜体 | \`*文字*\` |
`

const sidebarOpen = ref(false)
const importing = ref(false)
const message = ref('')
const backupInput = ref<HTMLInputElement>()
const saveTimers = new Map<string, number>()
let messageTimer = 0
function notify(text: string) {
  clearTimeout(messageTimer)
  message.value = text
  messageTimer = window.setTimeout(() => { message.value = '' }, 4000)
}

const editorHost = ref<HTMLElement | null>(null)
const previewScrollContainer = ref<HTMLElement | null>(null)
const preview = ref<HTMLElement | null>(null)
const renameInput = ref<HTMLInputElement | null>(null)
const editorGrid = ref<HTMLElement | null>(null)
const editorInstance = shallowRef<monaco.editor.IStandaloneCodeEditor | null>(null)

const initializing = ref(true)
const files = ref<MarkdownFileRecord[]>([])
// Keep TransitionGroup from measuring the full sidebar on every Monaco cursor event.
const fileRows = computed(() => files.value.map(({ id, name, dirty }) => ({ id, name, dirty })))
const activeFileId = ref('')
const activePane = ref<'editor' | 'preview' | 'sidebar'>('editor')
const renderedContent = ref('')
const renamingFileId = ref('')
const renameFileName = ref('')
const cursorLine = ref(1)
const cursorColumn = ref(1)
const sidebarWidth = ref(280)
const previewWidth = ref(440)
const contextMenu = ref({
  visible: false,
  x: 0,
  y: 0,
  fileId: ''
})
const editorContextMenu = ref({
  visible: false,
  x: 0,
  y: 0
})
const middleScrollState = ref<{
  target: 'editor' | 'preview'
  startY: number
  startTop: number
} | null>(null)

let dbPromise: Promise<IDBDatabase> | null = null
let syncingEditor = false
let syncingPreview = false
let suppressEditorChange = false
let isResizingSidebar = false
let isResizingPreview = false
let previewSyncFrame = 0
let editorSyncFrame = 0
let renderTimer = 0
let renderVersion = 0
let untypedFenceDecorations: string[] = []
let nativeContextMenuArmed: { scope: 'editor' | 'file'; key: string } | null = null
let renderedCodeBlocks: string[] = []

const activeFile = computed(() => files.value.find((file) => file.id === activeFileId.value) ?? null)
const activeContent = computed(() => activeFile.value?.content ?? '')
const lineCount = computed(() => (activeContent.value ? activeContent.value.split('\n').length : 0))
const cursorStatus = computed(() => `Ln ${cursorLine.value}, Col ${cursorColumn.value}`)
const titleText = computed(() => activeFile.value?.name ?? 'No File')
const browserTitle = computed(() => titleText.value.replace(/\.md$/i, ''))
const markdownUtils = new MarkdownIt().utils
const escapeHtml = (source: string) => markdownUtils.escapeHtml(source)

const md: MarkdownIt = new MarkdownIt({
  html: true,
  breaks: true,
  linkify: true,
  highlight: (source: string, language: string): string => {
    if (!language) {
      return escapeHtml(source)
    }

    if (hljs.getLanguage(language)) {
      try {
        return hljs.highlight(source, { language }).value
      } catch {
      }
    }

    return escapeHtml(source)
  }
})

function setRenameInput(element: Element | import('vue').ComponentPublicInstance | null) {
  renameInput.value = element instanceof HTMLInputElement ? element : null
}

function injectLineNumbers(tokens: any, idx: number, options: any, env: any, slf: any) {
  const line = tokens[idx].map ? tokens[idx].map[0] : null
  if (line !== null) {
    tokens[idx].attrJoin('data-source-line', String(line + 1))
  }
  return slf.renderToken(tokens, idx, options, env, slf)
}

function renderCodeBlock(source: string, language: string, line: number | null, highlighted = true) {
  const html = highlighted
    ? (md.options.highlight?.(source, language, '') || escapeHtml(source))
    : escapeHtml(source)
  const lineAttr = line !== null ? ` data-source-line="${line + 1}"` : ''
  const languageClass = language ? `language-${escapeHtml(language)}` : 'language-plaintext'
  const languageLabel = language ? escapeHtml(language) : 'plaintext'
  const codeIndex = renderedCodeBlocks.push(source) - 1

  return `<div class="code-block"${lineAttr}><button class="code-copy-button" type="button" data-code-index="${codeIndex}" aria-label="Copy code">Copy</button><div class="code-block-header">${languageLabel}</div><pre><code class="hljs ${languageClass}">${html}</code></pre></div>\n`
}

function enhanceTaskListTokens(state: any) {
  const tokens = state.tokens as any[]

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token.type !== 'list_item_open') continue

    let inlineToken: any = null
    for (let cursor = index + 1; cursor < tokens.length; cursor += 1) {
      const current = tokens[cursor]
      if (current.type === 'list_item_close') break
      if (current.type === 'inline') {
        inlineToken = current
        break
      }
    }

    if (!inlineToken || typeof inlineToken.content !== 'string') continue

    const match = inlineToken.content.match(/^\[( |x|X)\]\s+/)
    if (!match) continue

    const checked = /x/i.test(match[1])
    token.attrJoin('class', 'task-list-item')
    inlineToken.content = inlineToken.content.slice(match[0].length)

    const checkboxToken = new state.Token('html_inline', '', 0)
    checkboxToken.content = `<span class="task-list-checkbox${checked ? ' is-checked' : ''}" aria-hidden="true"></span>`

    if (!Array.isArray(inlineToken.children) || inlineToken.children.length === 0) {
      inlineToken.children = [checkboxToken]
      continue
    }

    const firstTextToken = inlineToken.children.find((child: any) => child.type === 'text' && typeof child.content === 'string')
    if (firstTextToken) {
      firstTextToken.content = firstTextToken.content.replace(/^\[( |x|X)\]\s+/, '')
    }

    inlineToken.children.unshift(checkboxToken)
  }
}

function openDatabase() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION)

      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: 'id' })
        }
        if (!database.objectStoreNames.contains(SETTINGS_STORE)) {
          database.createObjectStore(SETTINGS_STORE, { keyPath: 'key' })
        }
      }

      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }

  return dbPromise
}

async function withStore<T>(mode: IDBTransactionMode, handler: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await openDatabase()

  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    const store = transaction.objectStore(STORE_NAME)
    const request = handler(store)

    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

async function getAllFiles() {
  const result = await withStore<MarkdownFileRecord[]>('readonly', (store) => store.getAll())
  // Legacy workspaces used updatedAt as the order. Freeze it before the next edit.
  for (const file of result) file.order ??= file.updatedAt
  return result.sort((a, b) => b.order - a.order || a.id.localeCompare(b.id))
}

function persistRecord(file: MarkdownFileRecord) {
  return {
    id: file.id, name: file.name, content: file.content, order: file.order,
    updatedAt: file.updatedAt, manualName: file.manualName ?? false, example: file.example ?? false
  }
}

async function putFile(file: MarkdownFileRecord) {
  await withStore<IDBValidKey>('readwrite', store => store.put(file))
}

async function deleteFile(id: string) {
  await withStore<undefined>('readwrite', (store) => store.delete(id))
}

async function getSetting<T>(key: string) {
  const database = await openDatabase()

  return new Promise<T | null>((resolve, reject) => {
    const transaction = database.transaction(SETTINGS_STORE, 'readonly')
    const store = transaction.objectStore(SETTINGS_STORE)
    const request = store.get(key)

    request.onsuccess = () => resolve((request.result?.value as T | undefined) ?? null)
    request.onerror = () => reject(request.error)
  })
}

async function putSetting<T>(key: string, value: T) {
  const database = await openDatabase()

  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(SETTINGS_STORE, 'readwrite')
    const store = transaction.objectStore(SETTINGS_STORE)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    store.put({ key, value })
  })
}

function createFileRecord(name: string): MarkdownFileRecord {
  return {
    id: crypto.randomUUID(),
    name,
    content: '',
    order: Math.max(Date.now(), (files.value[0]?.order ?? 0) + 1),
    updatedAt: Date.now(),
    dirty: true,
    manualName: false
  }
}

function normalizeFileName(name: string) {
  const trimmed = name.trim().replace(/[\\/:*?"<>|]/g, '')
  if (!trimmed) return ''
  const baseName = trimmed.replace(/\.md$/i, '').trim()
  return baseName ? `${baseName}.md` : ''
}

function configureMonacoEnvironment() {
  ;(globalThis as typeof globalThis & { MonacoEnvironment?: unknown }).MonacoEnvironment = {
    getWorker() {
      return new EditorWorker()
    }
  }
}

function defineMonacoTheme() {
  monaco.editor.defineTheme('vscode-markdown-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6A9955' },
      { token: 'keyword', foreground: 'C586C0' },
      { token: 'string', foreground: 'CE9178' },
      { token: 'number', foreground: 'B5CEA8' },
      { token: 'type', foreground: '4EC9B0' },
      { token: 'tag', foreground: 'D4D4D4' },
      { token: 'tag.html', foreground: 'D4D4D4' },
      { token: 'delimiter.html', foreground: 'D4D4D4' },
      { token: 'metatag', foreground: 'D4D4D4' },
      { token: 'attribute.name', foreground: 'D4D4D4' },
      { token: 'attribute.value', foreground: 'D4D4D4' },
      { token: 'attribute.name.html', foreground: 'D4D4D4' },
      { token: 'attribute.value.html', foreground: 'D4D4D4' },
      { token: 'string.html', foreground: 'D4D4D4' },
      { token: 'delimiter.angle', foreground: 'D4D4D4' },
      { token: 'tag-name', foreground: 'D4D4D4' },
      { token: 'source', foreground: 'D4D4D4' },
      { token: 'text', foreground: 'D4D4D4' }
    ],
    colors: {
      'editor.background': '#1e1e1e',
      'editor.foreground': '#d4d4d4',
      'editorLineNumber.foreground': '#858585',
      'editorLineNumber.activeForeground': '#c6c6c6',
      'editor.lineHighlightBackground': '#2a2d2e',
      'editor.selectionBackground': '#264f78',
      'editor.inactiveSelectionBackground': '#3a3d41',
      'editorCursor.foreground': '#aeafad',
      'editorIndentGuide.background1': '#404040',
      'editorIndentGuide.activeBackground1': '#707070'
    }
  })
}

function editorTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'vs' : 'vscode-markdown-dark'
}
function syncTheme() {
  monaco.editor.setTheme(editorTheme())
}

function createEditor() {
  if (!editorHost.value) return

  editorInstance.value = monaco.editor.create(editorHost.value, {
    value: '',
    language: 'markdown',
    theme: editorTheme(),
    automaticLayout: true,
    minimap: { enabled: false },
    wordWrap: 'on',
    lineNumbers: 'on',
    glyphMargin: false,
    folding: false,
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    renderLineHighlight: 'line',
    lineDecorationsWidth: 12,
    lineNumbersMinChars: 4,
    padding: { top: 12, bottom: 24 },
    fontFamily: 'Consolas, "Cascadia Mono", "Courier New", monospace',
    fontSize: 14,
    lineHeight: 22,
    roundedSelection: false,
    readOnly: true,
    contextmenu: false,
    scrollbar: {
      vertical: 'visible',
      horizontal: 'hidden',
      alwaysConsumeMouseWheel: false,
      useShadows: false,
      verticalScrollbarSize: 10,
      horizontalScrollbarSize: 10
    }
  })

  editorInstance.value.onDidFocusEditorText(() => {
    activePane.value = 'editor'
  })

  editorInstance.value.onDidChangeCursorPosition((event: monaco.editor.ICursorPositionChangedEvent) => {
    cursorLine.value = event.position.lineNumber
    cursorColumn.value = event.position.column
  })

  editorInstance.value.onDidChangeModelContent(() => {
    if (suppressEditorChange || !activeFile.value) return

    const nextValue = editorInstance.value?.getValue() ?? ''
    const file = activeFile.value
    file.content = nextValue
    file.updatedAt = Date.now()
    file.dirty = true
    applyAutoFileName(file)
    file.example = false
    queueSave(file)
    updateUntypedFenceDecorations()
  })

  editorInstance.value.onDidScrollChange(() => {
    handleEditorScroll()
  })

  editorInstance.value.onContextMenu((event: monaco.editor.IEditorMouseEvent) => {
    if (!editorInstance.value) return

    const position = event.target.position
    if (position) {
      editorInstance.value.setPosition(position)
    }

    editorInstance.value.focus()
    openEditorContextMenu(event.event.browserEvent)
  })
}

function syncEditorWithActiveFile() {
  if (!editorInstance.value) return

  const currentValue = activeFile.value?.content ?? ''
  suppressEditorChange = true
  editorInstance.value.setValue(currentValue)
  editorInstance.value.updateOptions({ readOnly: !activeFile.value })
  cursorLine.value = 1
  cursorColumn.value = 1
  editorInstance.value.setScrollTop(0)
  editorInstance.value.setScrollLeft(0)
  suppressEditorChange = false
  updateUntypedFenceDecorations()

  if (activeFile.value && !window.matchMedia('(pointer: coarse)').matches) {
    window.setTimeout(() => editorInstance.value?.focus(), 0)
  }
}

function updateUntypedFenceDecorations() {
  if (!editorInstance.value) return

  const lines = activeContent.value.split('\n')
  const decorations: monaco.editor.IModelDeltaDecoration[] = []
  let fenceStart = -1
  let hasLanguage = false

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const fenceMatch = line.match(/^```(.*)$/)

    if (!fenceMatch) continue

    if (fenceStart === -1) {
      fenceStart = index
      hasLanguage = fenceMatch[1].trim().length > 0
      continue
    }

    if (!hasLanguage && index > fenceStart + 1) {
      decorations.push({
        range: new monaco.Range(fenceStart + 2, 1, index, 1),
        options: {
          isWholeLine: true,
          className: 'untyped-fence-line'
        }
      })
    }

    fenceStart = -1
    hasLanguage = false
  }

  untypedFenceDecorations = editorInstance.value.deltaDecorations(untypedFenceDecorations, decorations)
}

function extractPrimaryHeading(markdown: string) {
  const match = markdown.match(/^#\s+(.+)$/m)
  return match?.[1]?.trim() ?? ''
}

function sanitizeHeadingToFileName(heading: string) {
  const cleaned = heading
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)

  return cleaned ? `${cleaned}.md` : ''
}

function makeUniqueFileName(proposedName: string, excludeId = '') {
  const normalized = normalizeFileName(proposedName)
  if (!normalized) return ''

  const lowerSet = new Set(
    files.value
      .filter((file) => file.id !== excludeId)
      .map((file) => file.name.toLowerCase())
  )

  if (!lowerSet.has(normalized.toLowerCase())) {
    return normalized
  }

  const baseName = normalized.replace(/\.md$/i, '')
  let index = 2
  let candidate = `${baseName} ${index}.md`

  while (lowerSet.has(candidate.toLowerCase())) {
    index++
    candidate = `${baseName} ${index}.md`
  }

  return candidate
}

function generateUntitledFileName() {
  const lowerSet = new Set(files.value.map((file) => file.name.toLowerCase()))
  let index = 1
  let candidate = `${DEFAULT_UNTITLED_PREFIX}-${index}.md`

  while (lowerSet.has(candidate.toLowerCase())) {
    index++
    candidate = `${DEFAULT_UNTITLED_PREFIX}-${index}.md`
  }

  return candidate
}

function applyAutoFileName(file: MarkdownFileRecord) {
  if (file.manualName) return

  const heading = extractPrimaryHeading(file.content)
  if (!heading) return

  const nextName = makeUniqueFileName(sanitizeHeadingToFileName(heading), file.id)
  if (nextName && nextName !== file.name) {
    file.name = nextName
  }
}

function renderMarkdownNow(version: number) {
  const file = activeFile.value
  renderedCodeBlocks = []
  // Render math before Vue assigns innerHTML so subsequent updates keep the typeset nodes.
  const article = document.createElement('article')
  if (file) {
    article.innerHTML = DOMPurify.sanitize(md.render(file.content), {
      USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style']
    })
    renderMathInElement(article, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false
    })
  }
  renderedContent.value = article.innerHTML
  nextTick(() => {
    if (version !== renderVersion || !preview.value) return
    const images = preview.value.querySelectorAll('img')
    images.forEach((image) => {
      image.addEventListener('load', buildScrollMap, { once: true })
    })

    buildScrollMap()
  })
}

function scheduleRenderMarkdown(delay = 40) {
  renderVersion += 1
  const currentVersion = renderVersion
  window.clearTimeout(renderTimer)
  renderTimer = window.setTimeout(() => {
    renderMarkdownNow(currentVersion)
  }, delay)
}

function buildScrollMap() {
  if (!preview.value || !activeFile.value) return

  handleEditorScroll()
}

function handleEditorScroll() {
  if (!editorInstance.value || !previewScrollContainer.value || syncingEditor || !activeFile.value) return
  const editorMaxScroll = Math.max(0, editorInstance.value.getScrollHeight() - editorInstance.value.getLayoutInfo().height)
  const previewMaxScroll = Math.max(0, previewScrollContainer.value.scrollHeight - previewScrollContainer.value.clientHeight)
  const currentTop = editorInstance.value.getScrollTop()
  const progress = editorMaxScroll > 0 ? currentTop / editorMaxScroll : 0
  const targetTop = previewMaxScroll * Math.max(0, Math.min(1, progress))

  syncingPreview = true
  window.cancelAnimationFrame(previewSyncFrame)
  previewSyncFrame = window.requestAnimationFrame(() => {
    if (previewScrollContainer.value) {
      previewScrollContainer.value.scrollTop = targetTop
    }

    window.requestAnimationFrame(() => {
      syncingPreview = false
    })
  })
}

function handlePreviewScroll() {
  if (!previewScrollContainer.value || !editorInstance.value || syncingPreview || !activeFile.value) return

  activePane.value = 'preview'

  const top = previewScrollContainer.value.scrollTop
  const previewMaxScroll = Math.max(0, previewScrollContainer.value.scrollHeight - previewScrollContainer.value.clientHeight)
  const editorMaxScroll = Math.max(0, editorInstance.value.getScrollHeight() - editorInstance.value.getLayoutInfo().height)
  const progress = previewMaxScroll > 0 ? top / previewMaxScroll : 0
  const targetTop = editorMaxScroll * Math.max(0, Math.min(1, progress))

  syncingEditor = true
  window.cancelAnimationFrame(editorSyncFrame)
  editorSyncFrame = window.requestAnimationFrame(() => {
    editorInstance.value?.setScrollTop(targetTop)

    window.requestAnimationFrame(() => {
      syncingEditor = false
    })
  })
}

function setActivePane(pane: 'editor' | 'preview' | 'sidebar') {
  activePane.value = pane
  if (pane === 'editor') {
    editorInstance.value?.focus()
  }
}

let dragged = ''
const reorder = createOrderQueue(
  () => files.value,
  order => putSetting('fileOrder', order),
  () => notify('排序未保存，已恢复原顺序')
)
function dragFile(event: DragEvent, id: string) {
  dragged = id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-webui-file', id)
  }
}
function endDrag() { dragged = '' }
function dropFile(target: string) {
  void reorder(dragged, target)
  endDrag()
}

async function startCreateFile() {
  closeContextMenu()
  cancelRenameFile()
  sidebarOpen.value = false
  const file = createFileRecord(generateUntitledFileName())
  files.value = [file, ...files.value]
  activeFileId.value = file.id
  localStorage.setItem(ACTIVE_FILE_KEY, file.id)
  await saveActiveFile()
}

function selectFile(fileId: string) {
  sidebarOpen.value = false
  activePane.value = 'sidebar'
  activeFileId.value = fileId
  localStorage.setItem(ACTIVE_FILE_KEY, fileId)
}

function cancelSave(id: string) {
  clearTimeout(saveTimers.get(id))
  saveTimers.delete(id)
}

function queueSave(file: MarkdownFileRecord) {
  cancelSave(file.id)
  saveTimers.set(file.id, window.setTimeout(() => saveFile(file), 60_000))
}

async function saveFile(file: MarkdownFileRecord) {
  cancelSave(file.id)
  const snapshot = persistRecord(file)
  try {
    await putFile(snapshot)
    if (snapshot.content === file.content && snapshot.name === file.name && snapshot.updatedAt === file.updatedAt) file.dirty = false
    return true
  } catch {
    file.dirty = true
    notify('保存失败，请检查浏览器存储空间或导出备份')
    return false
  }
}

async function saveActiveFile() {
  const file = activeFile.value
  if (!file) return false
  return saveFile(file)
}

function flushChanges() {
  return Promise.all(files.value.filter(file => file.dirty).map(saveFile))
}

async function returnToToolbox(event: MouseEvent) {
  if (importing.value) return notify('正在导入文档，请稍后再返回')
  const url = (event.currentTarget as HTMLAnchorElement).href
  const saved = await flushChanges()
  if (saved.every(Boolean) && !files.value.some(file => file.dirty)) {
    window.location.assign(url)
  }
}

function handleVisibility() {
  if (document.hidden) flushChanges()
}

const BACKUP_FORMAT = 'webui-markdown'
function exportWorkspace() {
  const backup = {
    format: BACKUP_FORMAT, version: 1,
    activeIndex: files.value.findIndex(file => file.id === activeFileId.value),
    layout: { sidebarWidth: sidebarWidth.value, previewWidth: previewWidth.value },
    files: files.value.map(({ name, content, manualName, updatedAt }) => ({ name, content, manualName: manualName ?? false, updatedAt }))
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.download = 'Markdown-' + new Date().toISOString().slice(0, 10) + '.json'
  link.href = url
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

function parseBackup(text: string) {
  const data = JSON.parse(text)
  if (data?.format !== BACKUP_FORMAT || data.version !== 1 || !Array.isArray(data.files) ||
    !Number.isInteger(data.activeIndex) || data.activeIndex < -1 || data.activeIndex >= data.files.length ||
    !Number.isFinite(data.layout?.sidebarWidth) || !Number.isFinite(data.layout?.previewWidth)) {
    throw new Error('Invalid workspace')
  }
  const records: MarkdownFileRecord[] = data.files.map((item: MarkdownFileRecord) => {
    if (!item || typeof item.name !== 'string' || !normalizeFileName(item.name) ||
      typeof item.content !== 'string' || !Number.isFinite(item.updatedAt) ||
      typeof item.manualName !== 'boolean') throw new Error('Invalid file')
    return {
      id: crypto.randomUUID(), name: normalizeFileName(item.name), content: item.content,
      updatedAt: item.updatedAt, manualName: item.manualName, order: 0
    }
  })
  return {
    records, activeIndex: data.activeIndex as number,
    layout: {
      sidebarWidth: Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, data.layout.sidebarWidth)),
      previewWidth: Math.min(10000, Math.max(MIN_PREVIEW_WIDTH, data.layout.previewWidth))
    }
  }
}

async function importWorkspace(event: Event) {
  const input = event.target as HTMLInputElement
  const source = input.files?.[0]
  input.value = ''
  if (!source || importing.value) return
  importing.value = true
  try {
    const { records, activeIndex, layout } = parseBackup(await source.text())
    if (!records.length) return notify('备份中没有文档')
    const example = files.value.length === 1 && files.value[0].example ? files.value[0] : null
    const existing = example ? [] : files.value
    const additions: MarkdownFileRecord[] = []
    const names = new Set(existing.map(f => f.name.toLowerCase()))
    const activeIds = records.map(file => {
      const match = existing.find(f => f.name === file.name && f.content === file.content)
      if (match) return match.id
      const base = file.name.slice(0, -3)
      let n = 2
      while (names.has(file.name.toLowerCase())) file.name = `${base} ${n++}.md`
      names.add(file.name.toLowerCase())
      additions.push(file)
      return file.id
    })
    const first = Math.max(Date.now(), existing[0]?.order ?? 0) + additions.length
    additions.forEach((file, i) => { file.order = first - i })

    const db = await openDatabase()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, SETTINGS_STORE], 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      const store = tx.objectStore(STORE_NAME)
      if (example) store.delete(example.id)
      for (const file of additions) store.add(file)
      tx.objectStore(SETTINGS_STORE).put({ key: 'layout', value: layout })
    })
    files.value = [...additions, ...existing]
    sidebarWidth.value = layout.sidebarWidth
    previewWidth.value = layout.previewWidth
    selectFile(activeIds[activeIndex] ?? activeIds[0])
    notify(`已导入 ${additions.length} 个文件，跳过 ${records.length - additions.length} 个重复文件`)
  } catch {
    notify('导入失败，请检查备份格式和浏览器存储空间')
  } finally {
    importing.value = false
  }
}

async function persistLayout() {
  await putSetting('layout', {
    sidebarWidth: sidebarWidth.value,
    previewWidth: previewWidth.value
  })
}

async function loadWorkspace() {
  const [records, savedOrder] = await Promise.all([getAllFiles(), getSetting<string[]>('fileOrder')])
  restoreOrder(records, savedOrder ?? [])
  files.value = records
  const savedLayout = await getSetting<{ sidebarWidth: number, previewWidth: number }>('layout')
  if (savedLayout) {
    sidebarWidth.value = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, savedLayout.sidebarWidth))
    previewWidth.value = Math.max(MIN_PREVIEW_WIDTH, savedLayout.previewWidth)
  }
  if (!files.value.length && !localStorage.getItem(WORKSPACE_INIT_KEY)) {
    const defaultFile = createFileRecord(DEFAULT_FILE_NAME)
    defaultFile.content = EXAMPLE_CONTENT
    defaultFile.example = true
    defaultFile.dirty = false
    await putFile(defaultFile)
    files.value = [defaultFile]
    localStorage.setItem(WORKSPACE_INIT_KEY, '1')
  }
  const lastActiveId = localStorage.getItem(ACTIVE_FILE_KEY) || ''
  activeFileId.value = files.value.some((file) => file.id === lastActiveId)
    ? lastActiveId
    : (files.value[0]?.id ?? '')
}

function startSidebarResize() {
  closeContextMenu()
  isResizingSidebar = true
  document.body.classList.add('resizing')
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
}

function startPreviewResize() {
  closeContextMenu()
  isResizingPreview = true
  document.body.classList.add('resizing')
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
}

function startMiddleScroll(target: 'editor' | 'preview', event: MouseEvent) {
  closeContextMenu()
  const startTop = target === 'editor'
    ? (editorInstance.value?.getScrollTop() ?? 0)
    : (previewScrollContainer.value?.scrollTop ?? 0)

  middleScrollState.value = {
    target,
    startY: event.clientY,
    startTop
  }

  document.body.style.cursor = 'ns-resize'
  document.body.style.userSelect = 'none'
}

async function saveAndCloseCurrentFile() {
  if (activeFile.value?.dirty && !(await saveActiveFile())) return

  activeFileId.value = ''
  localStorage.removeItem(ACTIVE_FILE_KEY)
  renderedContent.value = ''
}

function openProjectLink() {
  window.open(PROJECT_URL, '_blank', 'noopener,noreferrer')
}

function openFileContextMenu(event: MouseEvent, fileId: string) {
  if (shouldAllowNativeContextMenu('file', fileId)) {
    closeContextMenu(false)
    return
  }

  event.preventDefault()
  closeEditorContextMenu(false)
  contextMenu.value = {
    visible: true,
    x: Math.min(event.clientX, window.innerWidth - 160),
    y: Math.min(event.clientY, window.innerHeight - 110),
    fileId
  }
}

function closeContextMenu(resetNativeContextMenu = true) {
  contextMenu.value.visible = false
  if (resetNativeContextMenu) {
    nativeContextMenuArmed = null
  }
}

function openEditorContextMenu(event: MouseEvent) {
  if (shouldAllowNativeContextMenu('editor', activeFileId.value || 'editor')) {
    closeEditorContextMenu(false)
    return
  }

  event.preventDefault()
  closeContextMenu(false)
  editorContextMenu.value = {
    visible: true,
    x: Math.min(event.clientX, window.innerWidth - 160),
    y: Math.min(event.clientY, window.innerHeight - 110)
  }
}

function closeEditorContextMenu(resetNativeContextMenu = true) {
  editorContextMenu.value.visible = false
  if (resetNativeContextMenu) {
    nativeContextMenuArmed = null
  }
}

function shouldAllowNativeContextMenu(scope: 'editor' | 'file', key: string) {
  const sameTarget = nativeContextMenuArmed?.scope === scope && nativeContextMenuArmed?.key === key
  nativeContextMenuArmed = sameTarget ? null : { scope, key }
  return sameTarget
}

function startRenameFile(fileId: string) {
  const file = files.value.find((item) => item.id === fileId)
  if (!file) return

  renamingFileId.value = fileId
  renameFileName.value = file.name.replace(/\.md$/i, '')
  nextTick(() => {
    renameInput.value?.focus()
    renameInput.value?.select()
  })
}

function cancelRenameFile() {
  renamingFileId.value = ''
  renameFileName.value = ''
}

async function confirmRenameFile() {
  const file = files.value.find((item) => item.id === renamingFileId.value)
  if (!file) {
    cancelRenameFile()
    return
  }

  const nextName = makeUniqueFileName(renameFileName.value, file.id)
  if (nextName) {
    file.name = nextName
    file.manualName = true
    file.updatedAt = Date.now()
    file.example = false
    file.dirty = true
    await saveFile(file)
  }

  cancelRenameFile()
}

function beginRenameFromContext() {
  const fileId = contextMenu.value.fileId
  closeContextMenu()
  startRenameFile(fileId)
}

async function deleteContextFile() {
  const fileId = contextMenu.value.fileId
  if (!fileId) return

  cancelSave(fileId)
  await deleteFile(fileId)
  files.value = files.value.filter((item) => item.id !== fileId)

  if (activeFileId.value === fileId) {
    activeFileId.value = files.value[0]?.id ?? ''
    localStorage.setItem(ACTIVE_FILE_KEY, activeFileId.value)
  }

  closeContextMenu()
  scheduleRenderMarkdown(0)
}

function handleGlobalPointerDown(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('.context-menu')) return
  closeContextMenu()
  closeEditorContextMenu()
}

function getEditorSelectionText() {
  if (!editorInstance.value) return ''
  const selection = editorInstance.value.getSelection()
  if (!selection || selection.isEmpty()) return ''
  const model = editorInstance.value.getModel()
  return model?.getValueInRange(selection) ?? ''
}

async function copyFromEditor() {
  const selectedText = getEditorSelectionText()
  if (!selectedText) {
    closeEditorContextMenu()
    return
  }

  try {
    await navigator.clipboard.writeText(selectedText)
  } catch {
    editorInstance.value?.trigger('editor-context-menu', 'editor.action.clipboardCopyAction', null)
  }
  closeEditorContextMenu()
}

async function copyTextToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const textArea = document.createElement('textarea')
    textArea.value = text
    textArea.setAttribute('readonly', 'true')
    textArea.style.position = 'fixed'
    textArea.style.opacity = '0'
    document.body.appendChild(textArea)
    textArea.select()

    try {
      return document.execCommand('copy')
    } finally {
      document.body.removeChild(textArea)
    }
  }
}

async function cutFromEditor() {
  if (!editorInstance.value) return

  const selection = editorInstance.value.getSelection()
  const selectedText = getEditorSelectionText()
  if (!selection || selection.isEmpty() || !selectedText) {
    closeEditorContextMenu()
    return
  }

  try {
    await navigator.clipboard.writeText(selectedText)
    editorInstance.value.executeEdits('editor-context-cut', [{
      range: selection,
      text: '',
      forceMoveMarkers: true
    }])
  } catch {
    editorInstance.value.trigger('editor-context-menu', 'editor.action.clipboardCutAction', null)
  }
  closeEditorContextMenu()
}

async function pasteIntoEditor() {
  if (!editorInstance.value) return

  try {
    const clipboardText = await navigator.clipboard.readText()
    const selection = editorInstance.value.getSelection()
    if (!selection) {
      closeEditorContextMenu()
      return
    }

    editorInstance.value.executeEdits('editor-context-paste', [{
      range: selection,
      text: clipboardText,
      forceMoveMarkers: true
    }])
    editorInstance.value.focus()
  } catch {
    editorInstance.value.trigger('editor-context-menu', 'editor.action.clipboardPasteAction', null)
  } finally {
    closeEditorContextMenu()
  }
}

async function handlePreviewClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  const copyButton = target?.closest('.code-copy-button') as HTMLButtonElement | null
  if (!copyButton) return

  const codeIndex = Number(copyButton.dataset.codeIndex ?? '-1')
  const code = renderedCodeBlocks[codeIndex]
  if (typeof code !== 'string') return

  const copied = await copyTextToClipboard(code)
  if (!copied) return

  const originalText = copyButton.textContent ?? 'Copy'
  copyButton.textContent = 'Copied'
  window.setTimeout(() => {
    copyButton.textContent = originalText
  }, 1200)
}

let dragFrame = 0
let pendingMove: MouseEvent | undefined
function handlePointerMove(event: MouseEvent) {
  if (!isResizingSidebar && !isResizingPreview && !middleScrollState.value) return
  pendingMove = event
  if (!dragFrame) dragFrame = requestAnimationFrame(flushMove)
}
function flushMove() {
  dragFrame = 0
  const event = pendingMove
  pendingMove = undefined
  if (!event) return
  if (middleScrollState.value) {
    const { target, startY, startTop } = middleScrollState.value
    const nextTop = Math.max(0, startTop + (event.clientY - startY) * 5)

    if (target === 'editor') {
      editorInstance.value?.setScrollTop(nextTop)
    } else if (previewScrollContainer.value) {
      previewScrollContainer.value.scrollTop = nextTop
    }
    return
  }

  if (isResizingSidebar) {
    const nextWidth = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, event.clientX))
    sidebarWidth.value = nextWidth
    return
  }

  if (!isResizingPreview || !editorGrid.value) return

  const bounds = editorGrid.value.getBoundingClientRect()
  const nextWidth = bounds.right - event.clientX
  const maxWidth = Math.max(MIN_PREVIEW_WIDTH, bounds.width - MIN_PREVIEW_WIDTH)
  previewWidth.value = Math.max(MIN_PREVIEW_WIDTH, Math.min(maxWidth, nextWidth))
}

function stopSidebarResize() {
  if (dragFrame) {
    cancelAnimationFrame(dragFrame)
    flushMove()
  }
  document.body.classList.remove('resizing')
  if (middleScrollState.value) {
    middleScrollState.value = null
  }

  if (!isResizingSidebar && !isResizingPreview && !middleScrollState.value) {
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    return
  }

  void persistLayout()
  isResizingSidebar = false
  isResizingPreview = false
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
}

function handleResize() {
  editorInstance.value?.layout()
  buildScrollMap()
}

async function handleKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  const isTypingTarget = !!target?.closest('input, textarea, [contenteditable="true"]')

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    await saveActiveFile()
    return
  }

  if (event.key === 'Escape') {
    sidebarOpen.value = false
    closeContextMenu()
    closeEditorContextMenu()
  }
  if (event.key === 'Delete' && !isTypingTarget && activePane.value === 'sidebar' && activeFile.value) {
    event.preventDefault()
    contextMenu.value.fileId = activeFile.value.id
    await deleteContextFile()
  }
}

md.renderer.rules.heading_open = injectLineNumbers
md.renderer.rules.paragraph_open = injectLineNumbers
md.renderer.rules.list_item_open = injectLineNumbers
md.renderer.rules.table_open = injectLineNumbers
md.renderer.rules.blockquote_open = injectLineNumbers
md.core.ruler.after('inline', 'task-list-items', enhanceTaskListTokens)
md.renderer.rules.code_block = (tokens: any[], idx: number) => {
  const line = tokens[idx].map ? tokens[idx].map[0] : null
  return renderCodeBlock(tokens[idx].content, '', line, false)
}
md.renderer.rules.fence = (tokens: any[], idx: number) => {
  const token = tokens[idx]
  const info = token.info ? md.utils.unescapeAll(token.info).trim() : ''
  const language = info ? info.split(/\s+/g)[0] : ''
  const line = token.map ? token.map[0] : null
  return renderCodeBlock(token.content, language, line)
}

onMounted(async () => {
  configureMonacoEnvironment()
  defineMonacoTheme()
  window.addEventListener('webui-theme', syncTheme)
  try {
    await loadWorkspace()
  } finally {
    initializing.value = false
  }
  await nextTick()
  createEditor()
  syncEditorWithActiveFile()
  scheduleRenderMarkdown(0)
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleKeydown, true)
  window.addEventListener('pagehide', flushChanges)
  document.addEventListener('visibilitychange', handleVisibility)
  window.addEventListener('mousemove', handlePointerMove)
  window.addEventListener('mouseup', stopSidebarResize)
  window.addEventListener('mousedown', handleGlobalPointerDown)
})

onUnmounted(() => {
  window.removeEventListener('webui-theme', syncTheme)
  cancelAnimationFrame(dragFrame)
  document.body.classList.remove('resizing')
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleKeydown, true)
  window.removeEventListener('pagehide', flushChanges)
  document.removeEventListener('visibilitychange', handleVisibility)
  flushChanges()
  clearTimeout(messageTimer)
  saveTimers.forEach(timer => clearTimeout(timer))
  window.removeEventListener('mousemove', handlePointerMove)
  window.removeEventListener('mouseup', stopSidebarResize)
  window.removeEventListener('mousedown', handleGlobalPointerDown)
  window.clearTimeout(renderTimer)
  window.cancelAnimationFrame(previewSyncFrame)
  window.cancelAnimationFrame(editorSyncFrame)
  editorInstance.value?.dispose()
})

watch(activeFileId, async () => {
  await nextTick()
  syncEditorWithActiveFile()
  scheduleRenderMarkdown(0)
})

watch(activeContent, () => {
  scheduleRenderMarkdown()
})

watch(browserTitle, (value) => {
  document.title = value
}, { immediate: true })

    return {
      initializing, dragFile, endDrag, dropFile,
      returnToToolbox,
      backupInput, exportWorkspace, importWorkspace, importing, sidebarOpen, message, saveActiveFile,
      activePane,
      titleText,
      sidebarWidth,
      startCreateFile,
      files, fileRows,
      renamingFileId,
      activeFileId,
      selectFile,
      openFileContextMenu,
      setRenameInput,
      renameFileName,
      confirmRenameFile,
      cancelRenameFile,
      editorGrid,
      previewWidth,
      activeFile,
      setActivePane,
      startMiddleScroll,
      editorHost,
      startPreviewResize,
      previewScrollContainer,
      handlePreviewScroll,
      handlePreviewClick,
      renderedContent,
      cursorStatus,
      lineCount,
      contextMenu,
      editorContextMenu,
      beginRenameFromContext,
      deleteContextFile,
      copyFromEditor,
      pasteIntoEditor,
      cutFromEditor,
      startSidebarResize,
      saveAndCloseCurrentFile,
      openProjectLink,
    }
  }
})

