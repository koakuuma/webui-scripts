<template>
  <div ref="appContainerRef" class="app-container">
    <div class="workspace" :inert="isModalActive || isTimezoneModalActive">
      <header class="toolbar">
        <a href="../" aria-label="返回工具箱"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>工具箱</a>
        <ThemeButton />
        <button @click="openProjectRepo" aria-label="打开 GitHub">GitHub ↗</button>
      </header>
      <nav class="bottom-nav segments" v-segments="currentTab">
        <button v-for="tab in tabs" :key="tab.id" class="nav-item" :class="{ active: currentTab === tab.id }"
          :aria-pressed="currentTab === tab.id" @click="currentTab = tab.id">
          <svg viewBox="0 0 24 24"><path :d="tab.path"/></svg>{{ tab.title }}
        </button>
      </nav>
      <div class="top-bar">
        <h1><Metric v-if="isSelectionMode" :value="currentTabName || ''" /><template v-else>{{ currentTabName }}</template></h1>
        <div class="top-actions">
          <template v-if="currentTab === 'alarm' && isSelectionMode">
            <button class="danger" :disabled="!selectedAlarmIds.length" @click="promptBatchDelete">删除</button>
            <button @click="cancelSelectionMode">取消</button>
          </template>
          <template v-else-if="currentTab === 'alarm'">
            <button v-if="alarms.length" @click="isSelectionMode = true">编辑</button>
            <button class="add" aria-label="添加闹钟" @click="openModal()">
              <svg viewBox="0 0 24 24"><path d="M4 12h16M12 4v16"/></svg>
            </button>
          </template>
          <button v-if="currentTab === 'world-clock'" @click="openTimezoneModal">选择时区</button>
        </div>
      </div>

      <div v-if="currentTab === 'alarm'" v-reveal class="alarm-view">
        <aside>
          <div data-glow class="local-clock">
            <ClockFace v-bind="localHands"/>
            <div>
              <div class="today">{{ localDate }}</div>
              <time><Metric :value="localTime"/></time>
              <div class="countdown-tip"><Metric v-if="nextAlarmTip" :value="nextAlarmTip + '后响铃'"/><template v-else>没有已开启的闹钟</template></div>
            </div>
          </div>
          <div v-if="showPermissionBanner" class="permission-banner">
            <svg viewBox="0 0 24 24"><path d="M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20q2 3 4 0"/></svg>
            {{ permissionBannerText }}
            <button v-if="canRequest" @click="requestPermission">开启</button>
          </div>
        </aside>

        <div v-if="!sortedAlarms.length" class="empty-state">
          <svg viewBox="0 0 24 24"><path :d="tabs[0].path"/></svg>
          <h2>暂无闹钟</h2>
          <button class="primary" @click="openModal()">添加闹钟</button>
        </div>

        <ul v-else class="alarm-list">
          <li v-for="alarm in sortedAlarms" :key="alarm.id" data-glow class="alarm-card"
            :class="{ 'selection-mode': isSelectionMode, selected: isAlarmSelected(alarm.id) }"
            @click="handleAlarmCardClick(alarm)"
            @pointerdown.left="startAlarmLongPress($event, alarm)"
            @pointerup="clearAlarmLongPress" @pointercancel="clearAlarmLongPress"
            @pointerleave="clearAlarmLongPress" tabindex="0" @keydown.enter.self="handleAlarmCardClick(alarm)"
            @contextmenu.prevent="openAlarmContextMenu($event, alarm)">
            <div class="alarm-info">
              <span class="alarm-time" :class="{ active: alarm.enabled }">{{ alarm.time }}</span>
              <div class="alarm-meta-row">
                <span class="alarm-meta">{{ alarm.label || '闹钟' }} · {{ getRepeatText(alarm) }}</span>
                <span v-if="isAlarmSnoozed(alarm)" class="alarm-snooze-badge">{{ getSnoozeBadgeText(alarm) }}</span>
              </div>
            </div>
            <label v-if="!isSelectionMode" class="switch" @pointerdown.stop @click.stop>
              <input type="checkbox" role="switch" :aria-label="alarm.time" :checked="alarm.enabled" @change="toggleAlarm(alarm.id, $event)">
              <span class="slider"></span>
            </label>
            <button v-else class="selection-indicator" :class="{ selected: isAlarmSelected(alarm.id) }" @click.stop="toggleSelectedAlarm(alarm.id)">
              <span v-if="isAlarmSelected(alarm.id)">✓</span>
            </button>
          </li>
        </ul>
      </div>

      <!-- 世界时钟页面 -->
      <div v-if="currentTab === 'world-clock'" v-reveal class="tab-content centered-content">
        <ClockFace v-bind="clockHands"/>
        <div class="digital-time"><Metric :value="currentTimeStr"/></div>
        <div v-reveal="currentTimezoneLabel" class="date-display">
          <div class="timezone-label">{{ currentTimezoneLabel }}</div>
          <div>{{ currentDateStr }}</div>
        </div>
      </div>

      <!-- 秒表页面 -->
      <div v-if="currentTab === 'stopwatch'" v-reveal class="tab-content stopwatch-content">
        <div class="stopwatch-main">
          <div class="stopwatch-display"><Metric :value="formatStopwatch(stopwatchTime).split('.')[0]"/>.<span ref="fraction">{{ formatStopwatch(stopwatchTime).slice(-2) }}</span></div>
          <div class="stopwatch-controls">
            <button class="control-btn btn-reset" :disabled="!stopwatchRunning && !stopwatchTime" @click="resetStopwatch">
              {{ stopwatchRunning ? '计次' : '重设' }}
            </button>
            <button class="control-btn btn-start" :class="{ 'btn-stop': stopwatchRunning }" @click="toggleStopwatch">
              {{ stopwatchRunning ? '停止' : '启动' }}
            </button>
          </div>
        </div>
        <AutoHeight class="stopwatch-laps" :open="!!laps.length">
          <ul class="lap-list">
            <li v-for="(lap, index) in laps" :key="laps.length - index" class="lap-item">
              <span>计次 {{ laps.length - index }}</span>
              <span>{{ formatStopwatch(lap) }}</span>
            </li>
          </ul>
        </AutoHeight>
      </div>

      <!-- 计时器页面 -->
      <div v-if="currentTab === 'timer'" v-reveal class="tab-content centered-content">
        <div v-reveal class="timer-display" v-if="timerRunning || timerPaused">
          <div class="timer-circle">
            <svg viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="45" fill="none" stroke="#333" stroke-width="5" />
              <circle cx="50" cy="50" r="45" fill="none" stroke="var(--accent-color)" stroke-width="5"
                stroke-dasharray="283" :stroke-dashoffset="timerProgress" transform="rotate(-90 50 50)" />
            </svg>
            <div class="timer-text"><Metric :value="formatTimer(timerRemaining)"/></div>
          </div>
          <div class="timer-controls">
            <button class="control-btn btn-reset" @click="cancelTimer">取消</button>
            <button class="control-btn btn-start" :class="{ 'btn-stop': timerRunning }" @click="toggleTimer">
              {{ timerRunning ? '暂停' : '继续' }}
            </button>
          </div>
        </div>
        <div v-reveal class="timer-setup" v-else>
          <div class="wheel-picker-container">
            <Wheel v-model="timerInput.hours" label="小时" :max="23" unit="时"/>
            <Wheel v-model="timerInput.minutes" label="分钟" :max="59" unit="分"/>
            <Wheel v-model="timerInput.seconds" label="秒" :max="59" unit="秒"/>
          </div>
          <button class="control-btn btn-start big-btn" @click="startTimer">启动</button>

          <div class="preset-timers">
            <div class="section-title">常用计时器</div>
            <div class="preset-list">
              <div data-glow class="preset-card" @click="startPresetTimer(5 * 60)">
                <div class="preset-time">00:05:00</div>
                <div class="preset-label">即食面</div>
                <button class="play-icon">▶</button>
              </div>
              <div data-glow class="preset-card" @click="startPresetTimer(15 * 60)">
                <div class="preset-time">00:15:00</div>
                <div class="preset-label">面膜</div>
                <button class="play-icon">▶</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <Transition name="fade"><div class="shade" v-if="isTimezoneModalActive || isModalActive" @click="closeModal(); closeTimezoneModal()"></div></Transition>
    <Sheet>
      <div class="edit-page" role="dialog" aria-modal="true" aria-label="时区" v-if="isTimezoneModalActive">
        <div class="edit-header">
          <button class="btn-cancel" @click="closeTimezoneModal">返回</button>
          <span class="edit-title">当前时区</span>
          <div style="width: 40px;"></div>
        </div>
        <div class="section-header">选择 UTC 偏移</div>
        <div class="list-container">
          <div v-for="offset in timezoneOffsetOptions" :key="offset" class="list-item" @click="selectTimezoneOffset(offset)">
            <span>{{ formatUtcOffset(offset) }}</span>
            <span class="check-icon" v-if="currentTimezoneOffset === offset">●</span>
            <span class="radio-icon" v-else>○</span>
          </div>
        </div>
      </div>

    </Sheet>
    <Sheet>
    <div class="edit-page" role="dialog" aria-modal="true" aria-label="闹钟设置" :inert="isLabelModalActive || isDeleteConfirmActive" v-if="isModalActive"
      @touchstart="trackTap" @touchmove="tapTarget = null" @touchcancel="tapTarget = null" @touchend="finishTap">
      <div class="edit-header">
        <button class="btn-cancel" @click="closeModal">取消</button>
        <span class="edit-title">{{ editingId ? '编辑闹钟' : '添加闹钟' }}</span>
        <button class="btn-save" @click="saveAlarm">完成</button>
      </div>

      <div v-reveal="!isRepeatModalActive && !isDatePickerActive && !isSnoozeModalActive" class="edit-content">
        <div class="wheel-picker-container time-picker">
          <Wheel v-model="selectedHour" label="小时" :max="23"/>
          <Wheel v-model="selectedMinute" label="分钟" :max="59"/>
        </div>

        <!-- 设置项列表 -->
        <div class="settings-list">
          <div class="setting-item" @click="openRepeatModal">
            <span class="setting-label">重复</span>
            <div class="setting-value">
              {{ getRepeatText(form) }}
              <span class="arrow-right">›</span>
            </div>
          </div>
          <div class="setting-item" v-if="form.repeatMode === 'once'" @click="openDatePicker">
            <span class="setting-label">日期</span>
            <div class="setting-value">
              {{ formatSpecificDate(form.specificDate) }}
              <span class="arrow-right">›</span>
            </div>
          </div>
        </div>

        <div class="settings-list">
          <div class="setting-item" @click="openLabelModal">
            <span class="setting-label">闹钟名称</span>
            <div class="setting-value">
              {{ form.label || '闹钟' }}
              <span class="arrow-right">›</span>
            </div>
          </div>
        </div>

        <div class="settings-list">
          <div class="setting-item" @click="openSnoozeModal">
            <span class="setting-label">稍后提示</span>
            <div class="setting-value">
              {{ form.snoozeEnabled ? `${formatSnoozeIntervalLabel(form.snoozeInterval)}, ${form.snoozeCount}次` : '关闭' }}
              <span class="arrow-right">›</span>
            </div>
          </div>
        </div>

        <!-- 删除按钮 -->
        <div class="delete-section" v-if="editingId">
          <button class="btn-delete" @click="deleteTargetIds = []; isDeleteConfirmActive = true">删除闹钟</button>
        </div>
      </div>

      <!-- 重复选择子页面 -->
      <div v-reveal class="sub-page" v-if="isRepeatModalActive">
        <div class="edit-header">
          <button class="btn-cancel" @click="closeRepeatModal">返回</button>
          <span class="edit-title">重复</span>
          <div style="width: 40px;"></div>
        </div>
        <div class="list-container">
          <div v-for="mode in repeatModes" :key="mode.value" class="list-item repeat-mode-item"
            @click="selectRepeatMode(mode.value)">
            <div class="repeat-mode-text">
              <span class="repeat-mode-label">{{ mode.label }}</span>
              <span class="repeat-mode-desc" v-if="mode.desc">{{ mode.desc }}</span>
            </div>
            <span class="radio-check filled" v-if="form.repeatMode === mode.value"></span>
            <span class="radio-check" v-else></span>
          </div>
        </div>

        <!-- 自定义：选择重复日期 -->
        <AutoHeight :open="form.repeatMode === 'custom'" class="custom-days-section">
          <div class="section-header">选择重复日期</div>
          <div class="list-container" style="padding-top: 0;">
            <div v-for="day in weekDays" :key="day.value" class="list-item" @click="toggleDay(day.value)">
              <span>{{ day.label }}</span>
              <span class="check-icon" v-if="form.days.includes(day.value)">✓</span>
            </div>
          </div>
        </AutoHeight>
      </div>

      <!-- 日期选择子页面 -->
      <div v-reveal class="sub-page" v-if="isDatePickerActive">
        <div class="edit-header">
          <button class="btn-cancel" @click="closeDatePicker">取消</button>
          <span class="edit-title">选择日期</span>
          <button class="btn-save" @click="confirmDatePicker">确定</button>
        </div>
        <div class="wheel-picker-container">
          <Wheel v-model="selectedYear" label="年" :min="curYear" :max="curYear+7" suffix="年" :loop="false"/>
          <Wheel v-model="selectedMonth" label="月" :min="1" :max="12" suffix="月" :loop="false"/>
          <Wheel v-model="selectedDay" label="日" :min="1" :max="daysInSelectedMonth" suffix="日" :loop="false"/>
        </div>
      </div>

      <div v-reveal class="sub-page" v-if="isSnoozeModalActive">
        <div class="edit-header">
          <button class="btn-cancel" @click="closeSnoozeModal">返回</button>
          <span class="edit-title">稍后提示</span>
          <div style="width: 40px;"></div>
        </div>
        <div class="list-container">
          <div class="list-item">
            <span>稍后提示</span>
            <label class="switch" @pointerdown.stop @click.stop>
              <input type="checkbox" role="switch" aria-label="稍后提示" v-model="form.snoozeEnabled">
              <span class="slider"></span>
            </label>
          </div>
        </div>

        <AutoHeight :open="form.snoozeEnabled">
          <div class="section-header">提示间隔</div>
          <div class="list-container">
            <div v-for="option in snoozeIntervalOptions" :key="option.value" class="list-item"
              @click="form.snoozeInterval = option.value">
              <span>{{ option.label }}</span>
              <span class="check-icon" v-if="form.snoozeInterval === option.value">●</span>
              <span class="radio-icon" v-else>○</span>
            </div>
          </div>

          <div class="section-header">提示次数</div>
          <div class="list-container">
            <div v-for="count in snoozeCountOptions" :key="count" class="list-item" @click="form.snoozeCount = count">
              <span>{{ count }} 次</span>
              <span class="check-icon" v-if="form.snoozeCount === count">●</span>
              <span class="radio-icon" v-else>○</span>
            </div>
          </div>
        </AutoHeight>
      </div>
    </div>
    </Sheet>
    <Sheet alert>
    <div v-if="activeNotification || timerFinished" class="dialog-overlay"
      @click.self="activeNotification ? dismissNotification() : timerFinished = false">
      <div class="dialog-box" role="alertdialog">
        <div class="dialog-title">{{ activeNotification ? activeNotification.alarm.label || '闹钟响了' : '计时结束' }}</div>
        <div v-if="activeNotification">{{ activeNotification.alarm.time }}</div>
        <button v-if="activeNotification && activeNotification.snoozeRemaining > 0"
          class="dialog-confirm" @click="triggerSnooze(activeNotification.alarm)">稍后提醒</button>
        <button class="dialog-cancel-text" @click="activeNotification ? dismissNotification() : timerFinished = false">停止</button>
      </div>
    </div>
    </Sheet>
    <!-- 闹钟名称弹框 -->
    <Sheet>
    <div v-if="isLabelModalActive" class="dialog-overlay" @click.self="closeLabelModal">
      <div class="dialog-box" role="dialog" aria-modal="true" aria-label="闹钟名称">
        <div class="dialog-title">闹钟名称</div>
        <div class="dialog-input-wrap">
          <input ref="labelInputRef" type="text" v-model="labelInputTemp" class="dialog-input" @keydown.enter="confirmLabel" placeholder="闹钟" maxlength="20">
          <button v-if="labelInputTemp" class="dialog-input-clear" @click="labelInputTemp = ''">&#x2715;</button>
        </div>
        <button class="dialog-confirm" @click="confirmLabel">确定</button>
        <button class="dialog-cancel-text" @click="closeLabelModal">取消</button>
      </div>
    </div>

    </Sheet>
    <!-- 删除确认弹框 -->
    <Sheet>
    <div v-if="isDeleteConfirmActive" class="dialog-overlay" @click.self="isDeleteConfirmActive = false">
      <div class="dialog-box" role="alertdialog" aria-modal="true" :aria-label="deleteDialogTitle">
        <div class="dialog-title">{{ deleteDialogTitle }}</div>
        <button class="dialog-confirm danger" @click="confirmDeleteAlarm">删除</button>
        <button class="dialog-cancel-text" @click="isDeleteConfirmActive = false">取消</button>
      </div>
    </div>

    </Sheet>
    <Transition name="fade">
    <div v-if="contextMenu.visible" class="context-menu-overlay" @click="closeAlarmContextMenu">
      <div class="context-menu" :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }" @click.stop>
        <button class="context-menu-item" @click="editAlarmFromContextMenu">编辑闹钟</button>
        <button class="context-menu-item danger" @click="promptDeleteFromContextMenu">删除闹钟</button>
        <button class="context-menu-item" @click="enterSelectionModeFromContextMenu">多选闹钟</button>
      </div>
    </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import AutoHeight from '../../motion/AutoHeight.vue'
import Sheet from '../../motion/Sheet.vue'
import Metric from '../../motion/Metric.vue'
import { ref, computed, onMounted, onUnmounted, reactive, watch, nextTick } from 'vue'

import ClockFace from './ClockFace.vue'
import Wheel from './Wheel.vue'

// 类型定义
type RepeatMode = 'once' | 'daily' | 'workday' | 'holiday-weekend' | 'single-double' | 'shift' | 'custom'

interface Alarm {
  id: string
  time: string
  label: string
  repeatMode?: RepeatMode
  days: number[]
  specificDate?: string | null
  enabled: boolean
  lastTriggered: string | null
  snoozeEnabled: boolean
  snoozeInterval: number
  snoozeCount: number
}

interface WeekDay {
  value: number
  label: string
}

type Tab = 'alarm' | 'world-clock' | 'stopwatch' | 'timer'

// 常量
const tabs = [
  { id: 'alarm', title: '闹钟', path: 'M20 13a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 8v5l3 2M2 6l4-4m12 0 4 4M6 19l-2 3m14-3 2 3' },
  { id: 'world-clock', title: '世界时钟', path: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20' },
  { id: 'stopwatch', title: '秒表', path: 'M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 14l3-4M10 2h4m-2 0v4m6 2 2-2' },
  { id: 'timer', title: '计时器', path: 'M12 3a9.5 9.5 0 1 1-7 3M4 3v4h4M12 7v6l4 2' }
] as const

const weekDays: WeekDay[] = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 0, label: '周日' }
]

const repeatModes: { value: RepeatMode; label: string; desc: string }[] = [
  { value: 'once', label: '仅一次', desc: '' },
  { value: 'daily', label: '每天', desc: '' },
  { value: 'custom', label: '自定义', desc: '' },
]
const timezoneOffsetOptions = Array.from({ length: 27 }, (_, index) => index - 12)
const WORLD_CLOCK_DB_NAME = 'alarm-manager-settings'
const WORLD_CLOCK_STORE_NAME = 'settings'
const WORLD_CLOCK_TIMEZONE_KEY = 'worldClockUtcOffset'

const snoozeIntervalOptions = [
  { value: 0.5, label: '30 秒' },
  { value: 1, label: '1 分钟' },
  { value: 3, label: '3 分钟' },
  { value: 5, label: '5 分钟' },
  { value: 10, label: '10 分钟' },
  { value: 15, label: '15 分钟' },
  { value: 30, label: '30 分钟' },
  { value: 45, label: '45 分钟' }
]

const snoozeCountOptions = [1, 2, 3, 5, 10]

// 状态
const currentTab = ref<Tab>('alarm')
const alarms = ref<Alarm[]>([])
const showPermissionBanner = ref(false)
const permissionBannerText = ref('点击开启通知权限')
const isModalActive = ref(false)
const isRepeatModalActive = ref(false)
const isSnoozeModalActive = ref(false)
const isDatePickerActive = ref(false)
const isTimezoneModalActive = ref(false)
const isLabelModalActive = ref(false)
const isDeleteConfirmActive = ref(false)
const isSelectionMode = ref(false)
const labelInputTemp = ref('')
const editingId = ref<string | null>(null)
const nextAlarmTip = ref('')
const currentTick = ref(Date.now())
const snoozeAlarmId = ref<string | null>(null)
const currentTimezoneOffset = ref(8)
const selectedAlarmIds = ref<string[]>([])
const deleteTargetIds = ref<string[]>([])
const appContainerRef = ref<HTMLElement | null>(null)
const contextMenu = reactive({ visible: false, x: 0, y: 0, alarmId: null as string | null })
let alarmLongPressTimeoutId: number | null = null
let suppressAlarmClickId: string | null = null

// 当前系统通知对应的状态，用于处理 SW 回调与稍后提醒
const activeNotification = ref<{ alarm: Alarm; snoozeRemaining: number } | null>(null)
let snoozeTimeoutId: number | null = null
let snoozeAlarmFireTime: number | null = null  // 稍后提醒的预期触发时间戳

// Service Worker 注册
let swRegistration: ServiceWorkerRegistration | null = null

// 表单数据
const form = reactive({
  time: '',
  label: '',
  repeatMode: 'once' as RepeatMode,
  days: [] as number[],
  specificDate: '',
  snoozeEnabled: true,
  snoozeInterval: 5,
  snoozeCount: 3
})

const selectedHour = ref(0)
const selectedMinute = ref(0)
const curYear = new Date().getFullYear()
const selectedYear = ref(curYear)
const selectedMonth = ref(new Date().getMonth() + 1)
const selectedDay = ref(new Date().getDate())
const daysInSelectedMonth = computed(() =>
  new Date(selectedYear.value, selectedMonth.value, 0).getDate()
)
watch(daysInSelectedMonth, max => { selectedDay.value = Math.min(max, selectedDay.value) })

watch(currentTab, (tab) => {
  window.scrollTo(0, 0)
  closeAlarmContextMenu()
  if (tab !== 'alarm') cancelSelectionMode()
})

// 时钟相关
const currentTimeStr = ref('')
const currentDateStr = ref('')
const timerFinished = ref(false)
const localTime = ref('')
const localDate = ref('')
const localHands = reactive({ hour: 0, minute: 0, second: 0 })
const clockHands = reactive({ hour: 0, minute: 0, second: 0 })

// 秒表相关
const stopwatchTime = ref(0)
const fraction = ref<HTMLElement>()
const stopwatchRunning = ref(false)
const laps = ref<number[]>([])
let stopwatchFrame = 0
let stopwatchStartTime = 0
let stopwatchAccumulated = 0

// 计时器相关
const timerInput = reactive({ hours: 0, minutes: 5, seconds: 0 })
const timerTotal = ref(0)
const timerRemaining = ref(0)
const timerRunning = ref(false)
const timerPaused = ref(false)
let timerInterval: number | null = null

// 定时器引用
let checkInterval: number | null = null
let tipInterval: number | null = null
let tipIntervalMs = 0  // 当前刷新频率（ms），0 表示尚未初始化
let clockInterval: number | null = null

// 计算属性
const currentTabName = computed(() => {
  if (currentTab.value === 'alarm' && isSelectionMode.value) {
    return `已选 ${selectedAlarmIds.value.length}`
  }

  return tabs.find(tab => tab.id === currentTab.value)?.title
})

const currentTimezoneLabel = computed(() => formatUtcOffset(currentTimezoneOffset.value))
const deleteDialogTitle = computed(() => deleteTargetIds.value.length > 1
  ? `确定删除已选择的 ${deleteTargetIds.value.length} 个闹钟吗？`
  : '确定删除此闹钟吗？')

const sortedAlarms = computed(() => {
  return [...alarms.value].sort((a, b) => a.time.localeCompare(b.time))
})

const timerProgress = computed(() => {
  if (timerTotal.value === 0) return 0
  const circumference = 2 * Math.PI * 45
  return circumference * (1 - timerRemaining.value / timerTotal.value)
})

const events = new AbortController()
// 初始化
onMounted(() => {
  const savedAlarms = localStorage.getItem('alarms')
  if (savedAlarms) {
    alarms.value = JSON.parse(savedAlarms)
  }

  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    if (isDeleteConfirmActive.value) isDeleteConfirmActive.value = false
    else if (isLabelModalActive.value) closeLabelModal()
    else if (isRepeatModalActive.value) closeRepeatModal()
    else if (isSnoozeModalActive.value) closeSnoozeModal()
    else if (isDatePickerActive.value) closeDatePicker()
    else if (isModalActive.value) closeModal()
    else if (isTimezoneModalActive.value) closeTimezoneModal()
    else closeAlarmContextMenu()
  }, { signal:events.signal })
  checkPermission()
  startAlarmChecker()
  updateNextAlarmTip()  // 首次调用时会通过 _setTipInterval 自动设置刷新间隔
  startClock()
  void loadStoredTimezoneOffset()

  // 注册 Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      swRegistration = reg
    }).catch(() => { /* 降级到内嵌通知 */ })

    // 监听 SW 发来的消息
    navigator.serviceWorker.addEventListener('message', (event) => {
      const { type, alarmId } = event.data || {}
      if (type === 'DISMISS_ALARM') {
        if (activeNotification.value?.alarm.id === alarmId) dismissNotification()
      } else if (type === 'SNOOZE_ALARM') {
        const alarm = alarms.value.find(a => a.id === alarmId)
        if (alarm && activeNotification.value?.alarm.id === alarmId) triggerSnooze(alarm)
      }
    }, { signal:events.signal })
  }

})

onUnmounted(() => {
  events.abort()
  if (checkInterval) clearInterval(checkInterval)
  if (tipInterval) clearInterval(tipInterval)
  if (clockInterval) clearInterval(clockInterval)
  cancelAnimationFrame(stopwatchFrame)
  if (timerInterval) clearInterval(timerInterval)
  if (snoozeTimeoutId) clearTimeout(snoozeTimeoutId)
  clearAlarmLongPress()
})

// Mobile browsers can suppress the next synthetic click after a wheel fling.
// Only forward a stationary single-finger tap on an action, never a scroll.
let tapTarget: HTMLElement | null = null
const trackTap = (event: TouchEvent) => {
  tapTarget = event.touches.length === 1
    ? (event.target as Element).closest<HTMLElement>('button, .setting-item')
    : null
}
const finishTap = (event: TouchEvent) => {
  if (tapTarget && event.cancelable) {
    event.preventDefault()
    tapTarget.click()
  }
  tapTarget = null
}

const canRequest = ref(false)
const notificationsEnabled = () => 'Notification' in window && Notification.permission === 'granted'
const checkPermission = () => {
  showPermissionBanner.value = !notificationsEnabled()
  canRequest.value = 'Notification' in window && Notification.permission === 'default'
  permissionBannerText.value = canRequest.value ? '开启系统通知' : '系统通知不可用，请保持页面打开'
}
const requestPermission = async () => {
  try {
    await Notification.requestPermission()
    checkPermission()
  } catch {
    canRequest.value = false
    permissionBannerText.value = '请在浏览器设置中开启通知'
  }
}

const formatSpecificDate = (dateStr: string | null | undefined): string => {
  if (!dateStr) {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    return `${tomorrow.getFullYear()}年${tomorrow.getMonth() + 1}月${tomorrow.getDate()}日`
  }
  const parts = dateStr.split('-').map(Number)
  const target = new Date(parts[0], parts[1] - 1, parts[2])
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(today.getDate() + 1)
  target.setHours(0, 0, 0, 0)
  if (target.getTime() === today.getTime()) return '今天'
  if (target.getTime() === tomorrow.getTime()) return '明天'
  return `${parts[0]}年${parts[1]}月${parts[2]}日`
}

const getRepeatText = (obj: { repeatMode?: string; days?: number[]; specificDate?: string | null }) => {
  const mode = obj.repeatMode
  const days = obj.days || []
  if (!mode) {
    // 尚未迁移的旧格式闹钟
    if (days.length === 0) return '仅此一次'
    if (days.length === 7) return '每天'
    if (days.length === 5 && !days.includes(0) && !days.includes(6)) return '工作日'
    if (days.length === 2 && days.includes(0) && days.includes(6)) return '周末'
    const weekMap: Record<number, string> = { 0: '周日', 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六' }
    return days.slice().sort().map(d => weekMap[d]).join(' ')
  }
  switch (mode) {
    case 'once': return formatSpecificDate(obj.specificDate)
    case 'daily': return '每天'
    case 'workday': return '法定工作日'
    case 'holiday-weekend': return '节假日及周末'
    case 'single-double': return '单双休工作日'
    case 'shift': return '轮班制工作日'
    case 'custom': {
      if (days.length === 0) return '自定义'
      if (days.length === 7) return '每天'
      if (days.length === 5 && !days.includes(0) && !days.includes(6)) return '工作日'
      if (days.length === 2 && days.includes(0) && days.includes(6)) return '周末'
      const weekMap: Record<number, string> = { 0: '周日', 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六' }
      return days.slice().sort().map(d => weekMap[d]).join(' ')
    }
    default: return '仅一次'
  }
}

const formatSnoozeIntervalLabel = (value: number) => {
  if (value < 1) return `${Math.round(value * 60)}秒`
  if (Number.isInteger(value)) return `${value}分钟`
  return `${value}分钟`
}

const formatRemainingText = (ms: number) => {
  if (ms < 60000) return `${Math.max(1, Math.ceil(ms / 1000))}秒`

  const totalMinutes = Math.floor(ms / 60000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  if (hours > 0 && minutes > 0) return `${hours}小时${minutes}分钟`
  if (hours > 0) return `${hours}小时`
  return `${totalMinutes}分钟`
}

const isAlarmSnoozed = (alarm: Alarm) => {
  currentTick.value
  return snoozeAlarmId.value === alarm.id && snoozeAlarmFireTime !== null && snoozeAlarmFireTime > currentTick.value
}

const getSnoozeBadgeText = (alarm: Alarm) => {
  if (!isAlarmSnoozed(alarm) || snoozeAlarmFireTime === null) return ''
  return `稍后会提醒 · ${formatRemainingText(snoozeAlarmFireTime - currentTick.value)}后`
}

// 自动调整倒计时刷新频率（近距离显示秒，远距离显示分钟）
const _setTipInterval = (ms: number) => {
  if (tipIntervalMs === ms && tipInterval !== null) return
  tipIntervalMs = ms
  if (tipInterval) clearInterval(tipInterval)
  tipInterval = window.setInterval(updateNextAlarmTip, ms)
}

const updateNextAlarmTip = () => {
  const enabledAlarms = alarms.value.filter(a => a.enabled)
  const now = new Date()
  currentTick.value = now.getTime()
  let minDiff = Infinity

  if (enabledAlarms.length > 0) {
    enabledAlarms.forEach(alarm => {
      const [h, m] = alarm.time.split(':').map(Number)
      const mode = alarm.repeatMode
      const isOneTime = !mode ? (alarm.days.length === 0) : (mode === 'once')

      if (isOneTime) {
        let alarmDate: Date
        if (mode === 'once' && alarm.specificDate) {
          const parts = alarm.specificDate.split('-').map(Number)
          alarmDate = new Date(parts[0], parts[1] - 1, parts[2], h, m, 0, 0)
        } else {
          alarmDate = new Date(now)
          alarmDate.setHours(h, m, 0, 0)
          if (alarmDate <= now) alarmDate.setDate(alarmDate.getDate() + 1)
        }
        const diff = alarmDate.getTime() - now.getTime()
        if (diff > 0 && diff < minDiff) minDiff = diff
        return
      }

      // 重复闹钟：找下一个触发日
      let alarmDate = new Date(now)
      alarmDate.setHours(h, m, 0, 0)
      if (alarmDate <= now) alarmDate.setDate(alarmDate.getDate() + 1)

      for (let i = 0; i < 7; i++) {
        const d = alarmDate.getDay()
        let valid = false
        const effectiveMode = mode || 'custom'
        switch (effectiveMode) {
          case 'daily': valid = true; break
          case 'workday': case 'single-double': case 'shift':
            valid = d >= 1 && d <= 5; break
          case 'holiday-weekend':
            valid = d === 0 || d === 6; break
          case 'custom':
          default:
            valid = alarm.days.includes(d); break
        }
        if (valid) break
        alarmDate.setDate(alarmDate.getDate() + 1)
      }

      const diff = alarmDate.getTime() - now.getTime()
      if (diff < minDiff) minDiff = diff
    })
  }

  // 纳入稍后提醒的剩余时间
  if (snoozeAlarmFireTime !== null) {
    const snoozeDiff = snoozeAlarmFireTime - now.getTime()
    if (snoozeDiff > 0 && snoozeDiff < minDiff) minDiff = snoozeDiff
  }

  if (minDiff === Infinity) {
    nextAlarmTip.value = ''
    _setTipInterval(60000)
    return
  }

  // 不足 60 秒时精确到秒，并加快刷新频率
  if (minDiff < 60000) {
    const secs = Math.max(1, Math.ceil(minDiff / 1000))
    nextAlarmTip.value = `${secs}秒`
    _setTipInterval(1000)
    return
  }

  const diffMinutes = Math.floor(minDiff / 60000)
  const diffHours = Math.floor(diffMinutes / 60)
  const days = Math.floor(diffHours / 24)
  const remainingHours = diffHours % 24
  const remainingMinutes = diffMinutes % 60

  let tip = ''
  if (days > 0) tip += `${days}天 `
  if (remainingHours > 0) tip += `${remainingHours}小时 `
  tip += `${remainingMinutes}分钟`

  nextAlarmTip.value = tip
  _setTipInterval(60000)
}

const openModal = (alarm: Alarm | null = null) => {
  let timeStr = ''
  if (alarm) {
    editingId.value = alarm.id
    timeStr = alarm.time
    form.label = alarm.label
    // 尚未迁移的旧格式自动识别 repeatMode
    if (alarm.repeatMode) {
      form.repeatMode = alarm.repeatMode
    } else {
      const d = alarm.days || []
      if (d.length === 0) form.repeatMode = 'once'
      else if (d.length === 7) form.repeatMode = 'daily'
      else if (d.length === 5 && !d.includes(0) && !d.includes(6)) form.repeatMode = 'workday'
      else form.repeatMode = 'custom'
    }
    form.days = alarm.days ? [...alarm.days] : []
    // 旧的 repeatMode 迁移到3选项
    if (form.repeatMode === 'workday') { form.repeatMode = 'custom'; form.days = [1, 2, 3, 4, 5] }
    else if (form.repeatMode === 'holiday-weekend') { form.repeatMode = 'custom'; form.days = [0, 6] }
    else if (form.repeatMode === 'single-double' || form.repeatMode === 'shift') { form.repeatMode = 'custom'; form.days = [] }
    form.specificDate = alarm.specificDate || ''
    form.snoozeEnabled = alarm.snoozeEnabled !== undefined ? alarm.snoozeEnabled : true
    form.snoozeInterval = alarm.snoozeInterval || 5
    form.snoozeCount = alarm.snoozeCount || 3
  } else {
    editingId.value = null
    const now = new Date()
    timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    form.label = ''
    form.repeatMode = 'daily'
    form.days = []
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    form.specificDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
    form.snoozeEnabled = true
    form.snoozeInterval = 5
    form.snoozeCount = 3
  }

  form.time = timeStr
  ;[selectedHour.value, selectedMinute.value] = timeStr.split(':').map(Number)
  isModalActive.value = true
}

const closeModal = () => {
  isModalActive.value = false
  isRepeatModalActive.value = false
  isSnoozeModalActive.value = false
  isDatePickerActive.value = false
}

const openRepeatModal = () => {
  isRepeatModalActive.value = true
}

const closeRepeatModal = () => {
  isRepeatModalActive.value = false
}

const selectRepeatMode = (mode: RepeatMode) => {
  form.repeatMode = mode
  if (mode !== 'custom') form.days = []
  if (mode === 'once' && !form.specificDate) {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    form.specificDate = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
  }
}

const openDatePicker = () => {
  initDatePicker(form.specificDate)
  isDatePickerActive.value = true
}

const closeDatePicker = () => {
  isDatePickerActive.value = false
}

const confirmDatePicker = () => {
  const m = String(selectedMonth.value).padStart(2, '0')
  const d = String(selectedDay.value).padStart(2, '0')
  form.specificDate = `${selectedYear.value}-${m}-${d}`
  isDatePickerActive.value = false
}

// 闹钟名称弹框
const labelInputRef = ref<HTMLInputElement | null>(null)

const openLabelModal = () => {
  labelInputTemp.value = form.label
  isLabelModalActive.value = true
  nextTick(() => labelInputRef.value?.focus())
}

const closeLabelModal = () => {
  isLabelModalActive.value = false
}

const confirmLabel = () => {
  form.label = labelInputTemp.value
  isLabelModalActive.value = false
}

const openSnoozeModal = () => {
  isSnoozeModalActive.value = true
}

const closeSnoozeModal = () => {
  isSnoozeModalActive.value = false
}

const toggleDay = (day: number) => {
  const index = form.days.indexOf(day)
  if (index === -1) {
    form.days.push(day)
  } else {
    form.days.splice(index, 1)
  }
}

const saveAlarm = () => {
  form.time = [selectedHour.value, selectedMinute.value].map(n => String(n).padStart(2, '0')).join(':')
  if (form.repeatMode === 'custom' && !form.days.length) {
    openRepeatModal()
    return
  }
  closeAlarmContextMenu()

  const alarmData = {
    time: form.time,
    label: form.label,
    repeatMode: form.repeatMode,
    days: form.repeatMode === 'custom' ? [...form.days] : [],
    specificDate: form.repeatMode === 'once' ? form.specificDate : null,
    enabled: true,
    snoozeEnabled: form.snoozeEnabled,
    snoozeInterval: form.snoozeInterval,
    snoozeCount: form.snoozeCount
  }

  if (editingId.value) {
    const index = alarms.value.findIndex(a => a.id === editingId.value)
    if (index !== -1) {
      alarms.value[index] = {
        ...alarms.value[index],
        ...alarmData,
        lastTriggered: getCurrentMinuteTriggerMark(alarmData)
      }
    }
  } else {
    const newAlarm: Alarm = {
      id: Date.now().toString(),
      ...alarmData,
      lastTriggered: getCurrentMinuteTriggerMark(alarmData)
    }
    alarms.value.push(newAlarm)
  }

  saveToStorage()
  closeModal()
  updateNextAlarmTip()
}

const confirmDeleteAlarm = () => {
  const idsToDelete = deleteTargetIds.value.length > 0
    ? [...deleteTargetIds.value]
    : (editingId.value ? [editingId.value] : [])

  if (idsToDelete.length === 0) return

  idsToDelete.forEach(resetSnoozeStateForAlarm)
  alarms.value = alarms.value.filter(a => !idsToDelete.includes(a.id))
  saveToStorage()
  isDeleteConfirmActive.value = false
  deleteTargetIds.value = []

  if (editingId.value && idsToDelete.includes(editingId.value)) {
    closeModal()
  }

  if (isSelectionMode.value) {
    cancelSelectionMode()
  }

  updateNextAlarmTip()
}

const toggleAlarm = (id: string, event: Event) => {
  const checked = (event.target as HTMLInputElement).checked
  const alarm = alarms.value.find(a => a.id === id)
  if (alarm) {
    resetSnoozeStateForAlarm(alarm.id)

    alarm.enabled = checked
    alarm.lastTriggered = checked ? getCurrentMinuteTriggerMark(alarm) : null
    saveToStorage()
    updateNextAlarmTip()
  }
}

const editAlarm = (alarm: Alarm) => {
  openModal(alarm)
}

const saveToStorage = () => {
  localStorage.setItem('alarms', JSON.stringify(alarms.value))
}

const getCurrentMinuteInfo = () => {
  const now = new Date()
  const currentDay = now.getDay()
  const currentTimeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  const currentFullTime = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()} ${currentTimeStr}`
  const currentDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return { currentDay, currentTimeStr, currentFullTime, currentDateStr }
}

const openSettingsDb = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = window.indexedDB.open(WORLD_CLOCK_DB_NAME, 1)

  request.onupgradeneeded = () => {
    const db = request.result
    if (!db.objectStoreNames.contains(WORLD_CLOCK_STORE_NAME)) {
      db.createObjectStore(WORLD_CLOCK_STORE_NAME)
    }
  }

  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

const getStoredTimezoneOffset = async () => {
  try {
    const db = await openSettingsDb()
    return await new Promise<number | null>((resolve, reject) => {
      const transaction = db.transaction(WORLD_CLOCK_STORE_NAME, 'readonly')
      const store = transaction.objectStore(WORLD_CLOCK_STORE_NAME)
      const request = store.get(WORLD_CLOCK_TIMEZONE_KEY)

      request.onsuccess = () => {
        const value = request.result
        resolve(typeof value === 'number' ? value : null)
      }
      request.onerror = () => reject(request.error)
      transaction.oncomplete = () => db.close()
    })
  } catch {
    return null
  }
}

const saveTimezoneOffset = async (offset: number) => {
  const db = await openSettingsDb()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(WORLD_CLOCK_STORE_NAME, 'readwrite')
    const store = transaction.objectStore(WORLD_CLOCK_STORE_NAME)
    store.put(offset, WORLD_CLOCK_TIMEZONE_KEY)

    transaction.oncomplete = () => {
      db.close()
      resolve()
    }
    transaction.onerror = () => reject(transaction.error)
  })
}

const formatUtcOffset = (offset: number) => `UTC${offset >= 0 ? '+' : ''}${offset}`

const getDateForTimezoneOffset = (offset: number) => {
  const systemOffset = -new Date().getTimezoneOffset() / 60
  const deltaHours = offset - systemOffset
  return new Date(Date.now() + deltaHours * 60 * 60 * 1000)
}

const updateClockDisplay = () => {
  const now = new Date()
  localTime.value = now.toTimeString().slice(0, 5)
  localDate.value = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
  localHands.hour = now.getHours() * 30 + now.getMinutes() / 2
  localHands.minute = now.getMinutes() * 6 + now.getSeconds() / 10
  localHands.second = now.getSeconds() * 6
  const displayDate = getDateForTimezoneOffset(currentTimezoneOffset.value)
  currentTimeStr.value = displayDate.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  })
  currentDateStr.value = displayDate.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long'
  })

  const seconds = displayDate.getSeconds()
  const minutes = displayDate.getMinutes()
  const hours = displayDate.getHours()

  clockHands.second = seconds * 6
  clockHands.minute = minutes * 6 + seconds * 0.1
  clockHands.hour = (hours % 12) * 30 + minutes * 0.5
}

const loadStoredTimezoneOffset = async () => {
  const storedOffset = await getStoredTimezoneOffset()
  if (typeof storedOffset === 'number') {
    currentTimezoneOffset.value = storedOffset
    updateClockDisplay()
  }
}

const openTimezoneModal = () => {
  isTimezoneModalActive.value = true
}

const closeTimezoneModal = () => {
  isTimezoneModalActive.value = false
}

const selectTimezoneOffset = (offset: number) => {
  currentTimezoneOffset.value = offset
  updateClockDisplay()
  closeTimezoneModal()
  void saveTimezoneOffset(offset)
}

const openProjectRepo = () => {
  window.open('https://github.com/koakuuma/webui-scripts/', '_blank', 'noopener,noreferrer')
}

const closeAlarmContextMenu = () => {
  contextMenu.visible = false
  contextMenu.alarmId = null
}

const clearAlarmLongPress = () => {
  if (alarmLongPressTimeoutId) {
    clearTimeout(alarmLongPressTimeoutId)
    alarmLongPressTimeoutId = null
  }
}

const startAlarmLongPress = (event: MouseEvent, alarm: Alarm) => {
  if (event.button !== 0 || isSelectionMode.value) return
  clearAlarmLongPress()
  alarmLongPressTimeoutId = window.setTimeout(() => {
    isSelectionMode.value = true
    selectedAlarmIds.value = [alarm.id]
    suppressAlarmClickId = alarm.id
    closeAlarmContextMenu()
    alarmLongPressTimeoutId = null
  }, 450)
}

const openAlarmContextMenu = (event: MouseEvent, alarm: Alarm) => {
  clearAlarmLongPress()
  closeAlarmContextMenu()
  const containerRect = appContainerRef.value?.getBoundingClientRect()
  if (!containerRect) return

  const menuWidth = 180
  const menuHeight = 154
  contextMenu.x = Math.max(12, Math.min(event.clientX - containerRect.left, containerRect.width - menuWidth - 12))
  contextMenu.y = Math.max(12, Math.min(event.clientY - containerRect.top, containerRect.height - menuHeight - 12))
  contextMenu.visible = true
  contextMenu.alarmId = alarm.id
}

const getContextMenuAlarm = () => alarms.value.find(a => a.id === contextMenu.alarmId) || null

const isAlarmSelected = (alarmId: string) => selectedAlarmIds.value.includes(alarmId)

const toggleSelectedAlarm = (alarmId: string) => {
  const index = selectedAlarmIds.value.indexOf(alarmId)
  if (index === -1) selectedAlarmIds.value.push(alarmId)
  else selectedAlarmIds.value.splice(index, 1)
}

const cancelSelectionMode = () => {
  isSelectionMode.value = false
  selectedAlarmIds.value = []
  suppressAlarmClickId = null
}

const handleAlarmCardClick = (alarm: Alarm) => {
  if (suppressAlarmClickId === alarm.id) {
    suppressAlarmClickId = null
    return
  }

  if (isSelectionMode.value) {
    toggleSelectedAlarm(alarm.id)
    return
  }
  editAlarm(alarm)
}

const editAlarmFromContextMenu = () => {
  const alarm = getContextMenuAlarm()
  if (!alarm) return
  closeAlarmContextMenu()
  editAlarm(alarm)
}

const enterSelectionModeFromContextMenu = () => {
  const alarm = getContextMenuAlarm()
  if (!alarm) return
  isSelectionMode.value = true
  selectedAlarmIds.value = [alarm.id]
  closeAlarmContextMenu()
}

const promptDeleteFromContextMenu = () => {
  const alarm = getContextMenuAlarm()
  if (!alarm) return
  deleteTargetIds.value = [alarm.id]
  isDeleteConfirmActive.value = true
  closeAlarmContextMenu()
}

const promptBatchDelete = () => {
  if (selectedAlarmIds.value.length === 0) return
  deleteTargetIds.value = [...selectedAlarmIds.value]
  isDeleteConfirmActive.value = true
}

const resetSnoozeStateForAlarm = (alarmId: string) => {
  if (snoozeAlarmId.value !== alarmId) return

  if (snoozeTimeoutId) {
    clearTimeout(snoozeTimeoutId)
    snoozeTimeoutId = null
  }
  if (activeNotification.value?.alarm.id === alarmId) {
    activeNotification.value = null
  }
  snoozeAlarmFireTime = null
  snoozeAlarmId.value = null
}

const getCurrentMinuteTriggerMark = (alarm: Pick<Alarm, 'time' | 'repeatMode' | 'days' | 'specificDate'>) => {
  const { currentDay, currentTimeStr, currentFullTime, currentDateStr } = getCurrentMinuteInfo()

  if (alarm.time !== currentTimeStr) return null

  const mode = alarm.repeatMode
  let shouldMark = false

  if (!mode) {
    shouldMark = alarm.days.length === 0 || alarm.days.includes(currentDay)
  } else {
    switch (mode) {
      case 'once':
        shouldMark = !alarm.specificDate || alarm.specificDate === currentDateStr
        break
      case 'daily':
        shouldMark = true
        break
      case 'workday': case 'single-double': case 'shift':
        shouldMark = currentDay >= 1 && currentDay <= 5
        break
      case 'holiday-weekend':
        shouldMark = currentDay === 0 || currentDay === 6
        break
      case 'custom':
        shouldMark = alarm.days.includes(currentDay)
        break
    }
  }

  return shouldMark ? currentFullTime : null
}

const startAlarmChecker = () => {
  checkInterval = window.setInterval(() => {
    const { currentDay, currentTimeStr, currentFullTime, currentDateStr } = getCurrentMinuteInfo()

    alarms.value.forEach(alarm => {
      if (!alarm.enabled) return
      if (alarm.time !== currentTimeStr) return
      if (alarm.lastTriggered === currentFullTime) return

      const mode = alarm.repeatMode
      let shouldTrigger = false

      if (!mode) {
        // 兼容旧格式
        shouldTrigger = alarm.days.length === 0 || alarm.days.includes(currentDay)
      } else {
        switch (mode) {
          case 'once':
            shouldTrigger = !alarm.specificDate || alarm.specificDate === currentDateStr
            break
          case 'daily':
            shouldTrigger = true
            break
          case 'workday': case 'single-double': case 'shift':
            shouldTrigger = currentDay >= 1 && currentDay <= 5
            break
          case 'holiday-weekend':
            shouldTrigger = currentDay === 0 || currentDay === 6
            break
          case 'custom':
            shouldTrigger = alarm.days.includes(currentDay)
            break
        }
      }

      if (shouldTrigger) triggerAlarm(alarm, currentFullTime)
    })
  }, 1000)
}

const triggerAlarm = (alarm: Alarm, triggerTime: string) => {
  alarm.lastTriggered = triggerTime

  // 用带操作按钮的系统通知（经 SW）
  sendSwNotification(alarm)

  // 仅一次模式：触发后自动禁用
  const isOneTime = !alarm.repeatMode ? (alarm.days.length === 0) : (alarm.repeatMode === 'once')
  if (isOneTime) alarm.enabled = false

  saveToStorage()
  updateNextAlarmTip()
}

const sendSwNotification = (alarm: Alarm, snoozeRemaining?: number) => {
  const remaining = snoozeRemaining !== undefined
    ? snoozeRemaining
    : (alarm.snoozeEnabled ? alarm.snoozeCount : 0)

  const title = alarm.label || '闹钟响了'
  const body = `时间到了：${alarm.time}`
  const options: any = {
    body,
    requireInteraction: true,
    data: { alarmId: alarm.id },
    actions: [
      { action: 'dismiss', title: '知道啦' },
      ...(remaining > 0 ? [{ action: 'snooze', title: `稍后提醒（还可${remaining}次）` }] : [])
    ]
  }

  activeNotification.value = { alarm, snoozeRemaining: remaining }
  if (swRegistration && notificationsEnabled()) {
    void swRegistration.showNotification(title, options).catch(() => { /* 页内提醒仍然可用 */ })
  } else if (notificationsEnabled()) {
    // 降级：普通 Notification（无操作按钮）
    try { new Notification(title, { body, requireInteraction: true }) } catch { /* 仅支持 SW 的浏览器 */ }
  }
}

const dismissNotification = () => {
  activeNotification.value = null
  if (snoozeTimeoutId) { clearTimeout(snoozeTimeoutId); snoozeTimeoutId = null }
  snoozeAlarmFireTime = null
  snoozeAlarmId.value = null
  updateNextAlarmTip()
}

// 供 SW 消息回调 & 页内按钮共用
const triggerSnooze = (alarm: Alarm) => {
  if (!activeNotification.value) return
  const remaining = activeNotification.value.snoozeRemaining - 1
  activeNotification.value = null
  if (snoozeTimeoutId) clearTimeout(snoozeTimeoutId)
  const delayMs = alarm.snoozeInterval * 60 * 1000
  snoozeAlarmId.value = alarm.id
  snoozeAlarmFireTime = Date.now() + delayMs
  snoozeTimeoutId = window.setTimeout(() => {
    sendSwNotification(alarm, remaining)
    snoozeTimeoutId = null
    snoozeAlarmFireTime = null
    snoozeAlarmId.value = null
  }, delayMs)
  updateNextAlarmTip()  // 立即更新倒计时为稍后提醒的剩余时间
}

// --- 日期选择器逻辑 ---
const initDatePicker = (dateStr: string | null | undefined) => {
  let d: Date
  if (dateStr) {
    const parts = dateStr.split('-').map(Number)
    d = new Date(parts[0], parts[1] - 1, parts[2])
  } else {
    d = new Date()
    d.setDate(d.getDate() + 1)
  }
  selectedYear.value = Math.max(curYear, d.getFullYear())
  selectedMonth.value = d.getMonth() + 1
  selectedDay.value = d.getDate()

}

const startClock = () => {
  updateClockDisplay()
  clockInterval = window.setInterval(updateClockDisplay, 1000)
}

// --- 秒表功能 ---
const formatStopwatch = (ms: number) => {
  const minutes = Math.floor(ms / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  const centiseconds = Math.floor((ms % 1000) / 10)
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}.${centiseconds.toString().padStart(2, '0')}`
}

const elapsed = () => stopwatchAccumulated + Date.now() - stopwatchStartTime
function tickStopwatch() {
  if (!stopwatchRunning.value || currentTab.value !== 'stopwatch') return
  const ms = elapsed()
  if (Math.floor(ms / 1000) !== Math.floor(stopwatchTime.value / 1000)) stopwatchTime.value = ms
  const digits = String(Math.floor(ms / 10) % 100).padStart(2, '0')
  if (fraction.value && fraction.value.textContent !== digits) fraction.value.textContent = digits
  stopwatchFrame = requestAnimationFrame(tickStopwatch)
}
watch(currentTab, () => {
  cancelAnimationFrame(stopwatchFrame)
  tickStopwatch()
}, { flush:'post' })

const toggleStopwatch = () => {
  if (stopwatchRunning.value) {
    // 停止
    stopwatchRunning.value = false
    cancelAnimationFrame(stopwatchFrame)
    stopwatchAccumulated += Date.now() - stopwatchStartTime
    stopwatchTime.value = stopwatchAccumulated
  } else {
    // 启动
    stopwatchRunning.value = true
    stopwatchStartTime = Date.now()
    tickStopwatch()
  }
}

const resetStopwatch = () => {
  if (stopwatchRunning.value) {
    // 计次
    laps.value.unshift(elapsed())
  } else {
    // 重设
    stopwatchTime.value = 0
    stopwatchAccumulated = 0
    laps.value = []
  }
}

// --- 计时器功能 ---
const formatTimer = (seconds: number) => {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

const startTimer = () => {
  const totalSeconds = timerInput.hours * 3600 + timerInput.minutes * 60 + timerInput.seconds
  if (totalSeconds <= 0) return

  timerTotal.value = totalSeconds
  timerRemaining.value = totalSeconds
  timerRunning.value = true
  timerPaused.value = false

  runTimer()
}

const startPresetTimer = (seconds: number) => {
  timerInput.hours = Math.floor(seconds / 3600)
  timerInput.minutes = Math.floor((seconds % 3600) / 60)
  timerInput.seconds = seconds % 60
  timerTotal.value = seconds
  timerRemaining.value = seconds
  timerRunning.value = true
  timerPaused.value = false
  runTimer()
}

const runTimer = () => {
  if (timerInterval) clearInterval(timerInterval)
  const deadline = Date.now() + timerRemaining.value * 1000
  timerInterval = window.setInterval(() => {
    timerRemaining.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    if (timerRemaining.value === 0) {
      timerFinished.value = true
      timerRunning.value = false
      timerPaused.value = false
      if (timerInterval) clearInterval(timerInterval)
      if (notificationsEnabled()) {
        if (swRegistration) void swRegistration.showNotification('计时结束').catch(() => {})
        else try { new Notification('计时结束') } catch { /* 已显示页内提醒 */ }
      }
    }
  }, 1000)
}

const toggleTimer = () => {
  if (timerRunning.value) {
    // 暂停
    timerRunning.value = false
    timerPaused.value = true
    if (timerInterval) clearInterval(timerInterval)
  } else {
    // 继续
    timerRunning.value = true
    timerPaused.value = false
    runTimer()
  }
}

const cancelTimer = () => {
  timerRunning.value = false
  timerPaused.value = false
  if (timerInterval) clearInterval(timerInterval)
}
</script>
