<template>
  <main
    class="vscode-shell"
    :class="{
      initializing,
      'is-editor-focused': activePane === 'editor',
      'is-preview-focused': activePane === 'preview'
    }"
  >
    <header class="titlebar">
      <div class="window-controls">
        <button class="files-toggle" :aria-expanded="sidebarOpen" @click="sidebarOpen = !sidebarOpen">文件</button>
        <button class="window-dot close" type="button" aria-label="Save and close current file" @click="saveAndCloseCurrentFile"></button>
        <button class="window-dot minimize" type="button" aria-label="Open repository" @click="openProjectLink"></button>
        <button class="window-dot maximize" type="button" aria-label="Open repository in a new tab" @click="openProjectLink"></button>
        <ToolboxLink @click.exact.prevent="returnToToolbox" />
      </div>
      <div class="titlebar-center">
        <span class="title-text">{{ titleText }}</span>
      </div>
      <div class="titlebar-actions">
        <ThemeButton />
        <button class="busy" :aria-busy="importing" type="button" data-tip="从 JSON 备份合并文档，同名文件自动编号" :disabled="importing" @click="backupInput?.click()">导入</button>
        <input ref="backupInput" type="file" accept=".json,application/json" hidden @change="importWorkspace">
        <button type="button" data-tip="下载全部文档及布局的 JSON 备份" :disabled="!files.length" @click="exportWorkspace">导出</button>
        <button type="button" class="save" :disabled="!activeFile" @click="saveActiveFile">保存</button>
      </div>
    </header>

    <section :inert="importing" class="workbench" :style="{ '--sidebar-width': `${sidebarWidth}px` }">
      <Transition name="fade"><button v-if="sidebarOpen" class="backdrop" aria-label="关闭文件列表" @click="sidebarOpen = false"></button></Transition>
      <aside class="sidebar" :class="{ open: sidebarOpen }" @mousedown="setActivePane('sidebar')">
        <div class="sidebar-header">
          <span>文件</span>
          <button class="sidebar-button icon-button" type="button" aria-label="新建 Markdown 文件" @click="startCreateFile">+</button>
        </div>

        <div class="sidebar-section">
          <TransitionGroup v-if="files.length" v-memo="[fileRows, activeFileId, renamingFileId, renameFileName]" class="file-list" tag="div" name="file">
            <template v-for="file in fileRows" :key="file.id">
              <button
                v-if="renamingFileId !== file.id"
                class="file-item"
                draggable="true" @dragstart="dragFile($event, file.id)"
                @dragend="endDrag" @dragover.prevent @drop.prevent="dropFile(file.id)"
                :class="{ 'is-active': file.id === activeFileId }"
                type="button"
                @click="selectFile(file.id)"
                @contextmenu="openFileContextMenu($event, file.id)"
              >
                <span class="file-icon">M</span>
                <span class="file-name">{{ file.name }}</span>
                <span v-if="file.dirty" class="file-dirty"></span>
              </button>
              <form
                v-else
                class="rename-form"
                @submit.prevent="confirmRenameFile"
              >
                <span class="file-icon">M</span>
                <input
                  :ref="setRenameInput"
                  v-model.trim="renameFileName"
                  class="rename-input"
                  type="text"
                  maxlength="64"
                  @blur="confirmRenameFile"
                  @keydown.esc.prevent="cancelRenameFile"
                />
              </form>
            </template>
          </TransitionGroup>

          <div v-else class="empty-state">
            <p>暂无文档</p>
            <p>点击 ＋ 新建 Markdown 文件。</p>
          </div>
        </div>
      </aside>

      <div class="sidebar-splitter" aria-hidden="true" @mousedown.prevent="startSidebarResize">
        <span class="splitter-grip"></span>
      </div>

      <section v-reveal="activeFileId" class="editor-area">
        <div class="editor-tabs">
          <div class="editor-tab is-active">
            <span class="file-icon">M</span>
            <span class="tab-title">{{ activeFile?.name ?? '未打开文件' }}</span>
            <span v-if="activeFile?.dirty" class="tab-dirty"></span>
          </div>
        </div>

        <div ref="editorGrid" class="editor-grid" :style="{ '--preview-width': `${previewWidth}px` }">
          <section class="pane pane-editor">
            <div
              class="pane-body pane-body-editor"
              @mousedown="setActivePane('editor')"
              @mousedown.middle.prevent="startMiddleScroll('editor', $event)"
            >
              <div v-if="!activeFile" class="pane-placeholder">
                在文件列表中打开或新建文档。
              </div>
              <div v-show="!!activeFile" ref="editorHost" class="monaco-host"></div>
            </div>
          </section>

          <div class="splitter" aria-hidden="true" @mousedown.prevent="startPreviewResize">
            <span class="splitter-grip"></span>
          </div>

          <section class="pane pane-preview">
            <div
              class="pane-body pane-body-preview"
              @mousedown="setActivePane('preview')"
              @mousedown.middle.prevent="startMiddleScroll('preview', $event)"
            >
              <div v-if="!activeFile" class="pane-placeholder">
                文档预览会显示在这里。
              </div>
              <div
                v-show="!!activeFile"
                ref="previewScrollContainer"
                class="preview-scroll-container"
                @scroll="handlePreviewScroll"
                @click="handlePreviewClick"
              >
                <article id="preview" ref="preview" class="markdown-preview" v-html="renderedContent"></article>
              </div>
            </div>
          </section>
        </div>
      </section>
    </section>

    <Transition name="toast">
      <div v-if="message || importing || activeFile?.dirty" class="notice" role="status">
        {{ message || (importing ? '正在导入…' : '未保存 · 停止编辑 1 分钟后自动保存') }}
      </div>
    </Transition>
    <footer class="status-bar">
      <div class="status-left">
        <span>Markdown</span>
        <Metric :value="cursorStatus" />
        <Metric :value="lineCount + ' 行'" />
      </div>
      <div class="status-right">
        <span>Ctrl+S</span>
        <span v-if="activeFile" data-tip="停止编辑 1 分钟后自动保存">{{ activeFile.dirty ? '未保存' : '已保存' }}</span>
      </div>
    </footer>

    <Transition name="menu">
    <div
      v-if="contextMenu.visible"
      class="context-menu"
      :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
    >
      <button class="context-menu-item" type="button" @click="beginRenameFromContext">重命名</button>
      <button class="context-menu-item danger" type="button" @click="deleteContextFile">删除文件</button>
    </div>
    </Transition>

    <Transition name="menu">
    <div
      v-if="editorContextMenu.visible"
      class="context-menu"
      :style="{ left: `${editorContextMenu.x}px`, top: `${editorContextMenu.y}px` }"
    >
      <button class="context-menu-item" type="button" @click="copyFromEditor">复制</button>
      <button class="context-menu-item" type="button" @click="pasteIntoEditor">粘贴</button>
      <button class="context-menu-item" type="button" @click="cutFromEditor">剪切</button>
    </div>
    </Transition>
  </main>
</template>

<script lang="ts" src="./app.ts"></script>
<style scoped src="./App.scss"></style>
