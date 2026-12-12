<template>
  <a class="toolbox-link" href="../">
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M12.5 3.5 6 10l6.5 6.5" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    返回工具箱
  </a>
</template>

<style scoped>
.toolbox-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 12px 0 8px;
  min-height: 34px;
  border-radius: 12px;
  background: #ffffff12;
  color: #f5f5f7;
  font: 500 14px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  text-decoration: none;
  white-space: nowrap;
  touch-action: manipulation;
  transition: background-color .15s;
}
.toolbox-link svg { width: 17px; height: 17px }
.toolbox-link:hover { background: #ffffff20 }
.toolbox-link:active { background: #ffffff30 }
.toolbox-link:focus-visible { outline: 2px solid #65b3ff; outline-offset: 2px }
@media (pointer: coarse) {
  .toolbox-link { min-height: 40px }
}
</style>
