import { build } from 'vite'
import fs from 'node:fs'

const src = new URL('../src/', import.meta.url)
const docs = new URL('../docs/', import.meta.url)
const tools = fs.readdirSync(new URL('tools/', src), { withFileTypes: true })
  .filter(entry => entry.isDirectory() && fs.existsSync(new URL(`tools/${entry.name}/index.ts`, src)))
  .map(entry => entry.name)

const clock = Array.from({ length: 12 }, (_, i) =>
  `<i style="--i:${i}">${i || 12}</i>`).join('')
const pads = Array.from({ length: 16 }, (_, i) => `<i style="--i:${i}"></i>`).join('')
const keyboard = Array.from('QWERTYASDFGHZXCVBN', letter => `<i>${letter}</i>`).join('')
const gallery = {
  'alarm-manager': ['闹钟管理', '世界时钟、闹钟、秒表与计时器', 'clock timer',
    `<div class="dial">${clock}<b></b></div><div class="widget">07:30 <em></em><small>起床 · 工作日</small></div>`],
  'calabi-yau-rhythm-pad': ['卡拉彼丘 Pad 琴', '轻触 16 个打击垫，演奏你的旋律', '音乐 节奏',
    `<div class="pads">${pads}</div>`],
  'keyboard-tester': ['键盘测试', '检查每个按键的按下与回弹', '按键',
    `<div class="keys">${keyboard}</div>`],
  'markdown-editor': ['Markdown 编辑器', '分屏写作与实时预览', 'md 预览 渲染',
    '<div class="paper"><b>#</b> Markdown<div></div><div></div><strong>✓</strong> Task list</div>'],
  'all-black': ['All Black', '一键切换全屏黑幕', '黑屏', '<div class="eclipse"></div>']
}
const cards = [...new Set([...Object.keys(gallery), ...tools])].filter(id => tools.includes(id))
  .map(id => {
    const [name, detail, keywords, art] = gallery[id] ?? [id, '', '', '']
    return `<a data-glow class="tool ${id}" href="./${id}/" data-terms="${id} ${keywords}">
      <div class="art" aria-hidden="true">${art}</div>
      <div class="caption"><h2>${name}</h2><p>${detail}</p>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
      </div>
    </a>`
  }).join('\n')
fs.mkdirSync(docs, { recursive: true })
const template = fs.readFileSync(new URL('index.html', src), 'utf8')
fs.writeFileSync(new URL('index.html', docs), template.replace('<!-- tools -->', cards)
  .replace('<!-- theme -->', fs.readFileSync(new URL('motion/ThemeButton.vue', src),'utf8').split('<template>')[1].split('</template>')[0].trim()))
await build({
  configFile: false,
  build: {
    outDir: 'docs', emptyOutDir: false,
    lib: { entry:'src/home.ts', formats:['es'], fileName:() => 'home.js' },
    rollupOptions: { output: { assetFileNames:'index.css' } }
  }
})
// Keep the bundled dependencies' licenses in the published assets.
const licenses = ['number-flow/LICENSE.md', 'esm-env/LICENSE'].map(file =>
  fs.readFileSync(new URL('../node_modules/' + file, src), 'utf8').trim())
fs.appendFileSync(new URL('home.js', docs), '/*!\n' + licenses.join('\n\n') + '\n*/\n')
