window.__ModuleLoader__.load({ id: 'dsh-prompt-sparkle', factory: (require) => {
var module = { exports: {} }; var exports = module.exports;

/**
 * dsh-prompt-sparkle 浏览器半边：在 composer 工具栏的模型选择器
 * （[data-slot="conversation.input.model"]）旁挂一个魔法棒图标按钮
 * （+ Ctrl/Cmd+Shift+E 快捷键），把当前草稿经 host 的 /sparkle 命令
 * （recordInput: false，草稿不落会话日志）用会话当前选定的模型重写为
 * 更清晰的提示词，然后原路写回输入框——React 受控组件经原生 value
 * setter + input 事件走 InputBar.onChange → keyboard.setDraft，撤销栈
 * 自动记录，Ctrl/Cmd+Z 可回退原草稿。
 *
 * Vanilla DOM on purpose：不向模块表请求任何东西。宿主上下文经模块级
 * inject 声明 sessions/remote 两个服务（未声明的服务属性访问会抛错）：
 * sessions.list 快照取当前会话 id（<= 0.1.6 读 current 字段，>= 0.1.7
 * 读 byId 里的 retainedBy.mainView retention 标记，0.2.x 沿用该快照形状，
 * 见 currentSessionId），remote.commands.execute 发起程序化命令调用。
 * 只依赖 ui-conversation 的稳定 DOM 契约：[data-slot="conversation.input.model"]
 * （模型选择器挂载点，由 dsh-client-ui-renderer 的 slot outlet 渲染，
 * 0.2.x 仍是 <div data-slot=...>）、[data-composer-card] 与其内 textarea
 * 的 data-phase 属性。
 */

var FONT_SYSTEM = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"'
var FONT_MONO = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

var CSS_TEXT = [
  /* 按钮与基础动效 */
  '[data-dsh-prompt-sparkle-btn]{flex:none;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;margin-inline-start:2px;border-radius:8px;background:transparent;color:var(--dsw-alias-fg-subtle,#9a9a9a);cursor:pointer;transition:background-color .15s ease,color .15s ease;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;}',
  '[data-dsh-prompt-sparkle-btn]:hover:not(:disabled){background:rgba(128,128,128,.14);color:var(--dsw-alias-fg-base,#242424);}',
  '[data-dsh-prompt-sparkle-btn]:focus-visible{outline:2px solid var(--dsw-alias-fg-base,#242424);outline-offset:1px;}',
  '[data-dsh-prompt-sparkle-btn]:disabled:not([data-busy]){opacity:.45;cursor:default;}',
  '[data-dsh-prompt-sparkle-btn][data-busy]{opacity:.9;cursor:wait;}',
  '[data-dsh-prompt-sparkle-btn][data-busy] svg{animation:dsh-prompt-sparkle-spin .85s linear infinite;color:var(--dsw-alias-accent,var(--dsw-alias-primary,var(--dsw-alias-fg-base,#242424)));}',
  '@keyframes dsh-prompt-sparkle-spin{0%{transform:rotate(0deg);}100%{transform:rotate(360deg);}}',

  /* Toast 样式 */
  '[data-dsh-prompt-sparkle-toast]{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);max-width:min(560px,80vw);padding:7px 14px;border-radius:10px;z-index:60;pointer-events:auto;display:inline-flex;align-items:center;gap:10px;animation:dsh-prompt-sparkle-toast-in .18s ease-out both;font:var(--dsw-font-xxs-12,12px/1.4 ' + FONT_SYSTEM + ');white-space:nowrap;overflow:hidden;text-overflow:ellipsis;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility;backface-visibility:hidden;}',
  '@keyframes dsh-prompt-sparkle-toast-in{from{opacity:0;transform:translate(-50%,4px);}to{opacity:1;transform:translate(-50%,0);}}',
  '[data-dsh-prompt-sparkle-toast][data-hidden]{display:none;}',
  '[data-dsh-prompt-sparkle-toast-action]{padding:2px 8px;border-radius:6px;border:0;font:inherit;font-weight:500;cursor:pointer;transition:background .15s ease;}',

  /* Toast - 浅色简约主题 */
  '[data-dsh-prompt-sparkle-toast][data-theme="light"]{background:#ffffff;color:#1e293b;border:1px solid #e2e8f0;box-shadow:0 10px 25px rgba(0,0,0,.09),0 2px 6px rgba(0,0,0,.04);}',
  '[data-dsh-prompt-sparkle-toast][data-theme="light"][data-kind="error"]{background:#fef2f2;color:#b91c1c;border-color:#fecaca;}',
  '[data-dsh-prompt-sparkle-toast][data-theme="light"] [data-dsh-prompt-sparkle-toast-action]{background:#f1f5f9;color:#0f172a;}',
  '[data-dsh-prompt-sparkle-toast][data-theme="light"] [data-dsh-prompt-sparkle-toast-action]:hover{background:#e2e8f0;}',

  /* Toast - 深色主题 */
  '[data-dsh-prompt-sparkle-toast][data-theme="dark"]{background:rgba(36,36,36,.96);color:#fafafa;box-shadow:0 4px 12px rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.1);}',
  '[data-dsh-prompt-sparkle-toast][data-theme="dark"][data-kind="error"]{background:rgba(140,32,32,.94);}',
  '[data-dsh-prompt-sparkle-toast][data-theme="dark"] [data-dsh-prompt-sparkle-toast-action]{background:rgba(255,255,255,.18);color:#fff;}',
  '[data-dsh-prompt-sparkle-toast][data-theme="dark"] [data-dsh-prompt-sparkle-toast-action]:hover{background:rgba(255,255,255,.32);}',

  /* 右键菜单基础结构 */
  '[data-dsh-prompt-sparkle-menu]{position:fixed;border-radius:10px;padding:6px;z-index:90;display:flex;flex-direction:column;gap:3px;min-width:215px;animation:dsh-prompt-sparkle-toast-in .14s ease-out both;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility;backface-visibility:hidden;}',
  '[data-dsh-prompt-sparkle-menu-header]{padding:4px 8px 6px;font:var(--dsw-font-xxs-11,11.5px/1.4 ' + FONT_SYSTEM + ');font-weight:600;text-transform:uppercase;letter-spacing:.5px;margin-bottom:2px;}',
  '[data-dsh-prompt-sparkle-menu-divider]{height:1px;margin:4px 2px;}',
  '[data-dsh-prompt-sparkle-menu-item]{padding:6px 10px;border-radius:6px;border:0;background:transparent;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:2px;transition:background .12s ease,color .12s ease;}',
  '[data-dsh-prompt-sparkle-menu-item] .item-name{font:var(--dsw-font-xxs-12,12px/1.4 ' + FONT_SYSTEM + ');font-weight:500;}',
  '[data-dsh-prompt-sparkle-menu-item] .item-desc{font-size:11.5px;line-height:1.35;}',

  /* 右键菜单 - 浅色简约 */
  '[data-dsh-prompt-sparkle-menu][data-theme="light"]{background:rgba(255,255,255,.98);border:1px solid #e2e8f0;box-shadow:0 12px 30px rgba(0,0,0,.1),0 2px 6px rgba(0,0,0,.04);}',
  '[data-dsh-prompt-sparkle-menu][data-theme="light"] [data-dsh-prompt-sparkle-menu-header]{color:#475569;border-bottom:1px solid #f1f5f9;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="light"] [data-dsh-prompt-sparkle-menu-divider]{background:#e2e8f0;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="light"] [data-dsh-prompt-sparkle-menu-item]{color:#1e293b;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="light"] [data-dsh-prompt-sparkle-menu-item]:hover{background:#f1f5f9;color:#0f172a;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="light"] [data-dsh-prompt-sparkle-menu-item][data-active]{background:#e2e8f0;color:#0f172a;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="light"] [data-dsh-prompt-sparkle-menu-item] .item-desc{color:#64748b;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="light"] [data-dsh-prompt-sparkle-menu-item]:hover .item-desc,[data-dsh-prompt-sparkle-menu][data-theme="light"] [data-dsh-prompt-sparkle-menu-item][data-active] .item-desc{color:#334155;}',

  /* 右键菜单 - 深色主题 */
  '[data-dsh-prompt-sparkle-menu][data-theme="dark"]{background:rgba(30,30,30,.96);border:1px solid rgba(255,255,255,.14);box-shadow:0 10px 28px rgba(0,0,0,.35);}',
  '[data-dsh-prompt-sparkle-menu][data-theme="dark"] [data-dsh-prompt-sparkle-menu-header]{color:rgba(255,255,255,.65);border-bottom:1px solid rgba(255,255,255,.08);}',
  '[data-dsh-prompt-sparkle-menu][data-theme="dark"] [data-dsh-prompt-sparkle-menu-divider]{background:rgba(255,255,255,.1);}',
  '[data-dsh-prompt-sparkle-menu][data-theme="dark"] [data-dsh-prompt-sparkle-menu-item]{color:#f1f5f9;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="dark"] [data-dsh-prompt-sparkle-menu-item]:hover{background:rgba(255,255,255,.12);color:#fff;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="dark"] [data-dsh-prompt-sparkle-menu-item][data-active]{background:rgba(255,255,255,.18);color:#fff;}',
  '[data-dsh-prompt-sparkle-menu][data-theme="dark"] [data-dsh-prompt-sparkle-menu-item] .item-desc{color:rgba(255,255,255,.72);}',
  '[data-dsh-prompt-sparkle-menu][data-theme="dark"] [data-dsh-prompt-sparkle-menu-item]:hover .item-desc,[data-dsh-prompt-sparkle-menu][data-theme="dark"] [data-dsh-prompt-sparkle-menu-item][data-active] .item-desc{color:rgba(255,255,255,.9);}',

  /* Modal 基础结构 */
  '[data-dsh-prompt-sparkle-modal-backdrop]{position:fixed;inset:0;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);z-index:100;display:flex;align-items:center;justify-content:center;animation:dsh-prompt-sparkle-fade-in .15s ease-out both;}',
  '@keyframes dsh-prompt-sparkle-fade-in{from{opacity:0;}to{opacity:1;}}',
  '[data-dsh-prompt-sparkle-modal]{border-radius:14px;width:min(580px,92vw);max-height:85vh;display:flex;flex-direction:column;font:var(--dsw-font-xs-13,13px/1.5 ' + FONT_SYSTEM + ');animation:dsh-prompt-sparkle-scale-in .18s cubic-bezier(.16,1,.3,1) both;overflow:hidden;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility;backface-visibility:hidden;}',
  '@keyframes dsh-prompt-sparkle-scale-in{from{opacity:0;transform:scale(.95);}to{opacity:1;transform:scale(1);}}',
  '[data-dsh-prompt-sparkle-modal-header]{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;font-weight:600;font-size:14px;}',
  '[data-dsh-prompt-sparkle-modal-close]{background:transparent;border:0;font-size:18px;cursor:pointer;padding:2px 6px;border-radius:6px;line-height:1;transition:all .15s;}',
  '[data-dsh-prompt-sparkle-modal-body]{padding:16px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:16px;flex:1;}',
  '.dsh-sparkle-field-group{display:flex;flex-direction:column;gap:8px;}',
  '.dsh-sparkle-field-title{font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.5px;}',
  '.dsh-sparkle-row{display:flex;align-items:center;gap:10px;}',
  '.dsh-sparkle-input{flex:1;border-radius:6px;padding:7px 10px;font:inherit;font-size:12px;outline:none;transition:border-color .15s,background-color .15s;}',
  '.dsh-sparkle-textarea{width:100%;min-height:72px;resize:vertical;border-radius:6px;padding:8px 10px;font:inherit;font-size:12px;outline:none;line-height:1.45;box-sizing:border-box;transition:border-color .15s,background-color .15s;}',
  '.dsh-sparkle-select{border-radius:6px;padding:7px 10px;font:inherit;font-size:12px;outline:none;cursor:pointer;transition:border-color .15s,background-color .15s;}',
  '.dsh-sparkle-checkbox-label{display:inline-flex;align-items:center;gap:8px;cursor:pointer;user-select:none;font-size:12px;}',
  '.dsh-sparkle-checkbox-label input[type="checkbox"]{cursor:pointer;accent-color:var(--dsw-alias-accent,#2563eb);}',
  '.dsh-sparkle-range-wrap{display:flex;align-items:center;gap:12px;}',
  '.dsh-sparkle-range-wrap input[type="range"]{flex:1;accent-color:var(--dsw-alias-accent,#2563eb);cursor:pointer;}',
  '.dsh-sparkle-hint{font-size:12px;line-height:1.4;}',
  '[data-dsh-prompt-sparkle-modal-footer]{display:flex;align-items:center;justify-content:space-between;padding:12px 18px;}',
  '.dsh-sparkle-btn-group{display:flex;align-items:center;gap:8px;}',
  '.dsh-sparkle-btn{padding:7px 15px;border-radius:6px;border:0;font:inherit;font-size:12px;font-weight:500;cursor:pointer;transition:all .15s;}',
  '.dsh-sparkle-diff-box{display:grid;grid-template-columns:1fr 1fr;gap:12px;flex:1;}',
  '.dsh-sparkle-diff-col{display:flex;flex-direction:column;gap:6px;}',
  '.dsh-sparkle-diff-col-title{font-size:11.5px;font-weight:600;text-transform:uppercase;}',
  '.dsh-sparkle-diff-content{flex:1;border-radius:8px;padding:10px;font-family:' + FONT_MONO + ';font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;overflow-y:auto;max-height:360px;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;}',

  /* Modal - 浅色简约主题 (Light Minimalist) */
  '[data-dsh-prompt-sparkle-modal-backdrop][data-theme="light"]{background:rgba(15,23,42,.35);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"]{background:#ffffff;color:#1e293b;border:1px solid #e2e8f0;box-shadow:0 20px 45px rgba(0,0,0,.12),0 4px 12px rgba(0,0,0,.04);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] [data-dsh-prompt-sparkle-modal-header]{border-bottom:1px solid #f1f5f9;color:#0f172a;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] [data-dsh-prompt-sparkle-modal-close]{color:#64748b;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] [data-dsh-prompt-sparkle-modal-close]:hover{background:#f1f5f9;color:#0f172a;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-field-title{color:#475569;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-input,[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-select,[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-textarea{background:#f8fafc;border:1px solid #cbd5e1;color:#0f172a;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-input:focus,[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-select:focus,[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-textarea:focus{border-color:#2563eb;background:#ffffff;box-shadow:0 0 0 2px rgba(37,99,235,.15);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-hint{color:#64748b;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] [data-dsh-prompt-sparkle-modal-footer]{background:#f8fafc;border-top:1px solid #f1f5f9;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-btn-subtle{background:transparent;color:#64748b;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-btn-subtle:hover{background:#e2e8f0;color:#0f172a;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-btn-secondary{background:#e2e8f0;color:#1e293b;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-btn-secondary:hover{background:#cbd5e1;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-btn-primary{background:#2563eb;color:#ffffff;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-btn-primary:hover{background:#1d4ed8;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-diff-col-title{color:#64748b;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-diff-content.original{background:#fef2f2;border:1px solid #fecaca;color:#991b1b;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="light"] .dsh-sparkle-diff-content.polished{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;}',

  /* Modal - 深色质感主题 (Dark Mode) */
  '[data-dsh-prompt-sparkle-modal-backdrop][data-theme="dark"]{background:rgba(0,0,0,.68);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"]{background:var(--dsw-alias-bg-panel,#202020);color:var(--dsw-alias-fg-base,#f1f5f9);border:1px solid rgba(255,255,255,.14);box-shadow:0 16px 40px rgba(0,0,0,.5);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] [data-dsh-prompt-sparkle-modal-header]{border-bottom:1px solid rgba(255,255,255,.1);color:#fff;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] [data-dsh-prompt-sparkle-modal-close]{color:rgba(255,255,255,.7);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] [data-dsh-prompt-sparkle-modal-close]:hover{background:rgba(255,255,255,.12);color:#fff;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-field-title{color:rgba(255,255,255,.75);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-input,[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-select,[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-textarea{background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.16);color:#fff;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-input:focus,[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-select:focus,[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-textarea:focus{border-color:var(--dsw-alias-accent,#4f8cff);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-hint{color:rgba(255,255,255,.68);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] [data-dsh-prompt-sparkle-modal-footer]{background:rgba(0,0,0,.2);border-top:1px solid rgba(255,255,255,.1);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-btn-subtle{background:transparent;color:rgba(255,255,255,.75);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-btn-subtle:hover{background:rgba(255,255,255,.1);color:#fff;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-btn-secondary{background:rgba(255,255,255,.12);color:#fff;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-btn-secondary:hover{background:rgba(255,255,255,.2);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-btn-primary{background:var(--dsw-alias-accent,#3880ff);color:#fff;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-btn-primary:hover{opacity:.9;}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-diff-col-title{color:rgba(255,255,255,.65);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-diff-content.original{color:rgba(255,255,255,.8);background:rgba(255,100,100,.04);border:1px solid rgba(255,100,100,.2);}',
  '[data-dsh-prompt-sparkle-modal][data-theme="dark"] .dsh-sparkle-diff-content.polished{color:#a3e635;background:rgba(163,230,53,.04);border:1px solid rgba(163,230,53,.25);}',
  /* 回复结束后的后续建议：文本由宿主 placeholder 槽位渲染（与内置提示同一
   * 样式）；这里只补“Tab 填入”按钮的悬停态，布局全部走元素内联样式。 */
  '[data-dsh-prompt-sparkle-suggestion-accept]:hover{background:rgba(128,128,128,.12);border-color:rgba(128,128,128,.45);}',
].join('\n')

var WAND_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg>'

var STYLES = [
  { id: 'standard', name: '⚡ 默认精炼', desc: '去芜存菁，清晰直接' },
  { id: 'structured', name: '🧱 结构化模版', desc: '角色/任务/约束/格式' },
  { id: 'english', name: '🌐 英文优化', desc: '地道专业英文提示词' },
  { id: 'cot', name: '🧠 思维链引导', desc: '引导逐步推理与验证' },
]

var CONFIG_KEY = 'dsh-prompt-sparkle-config-v2'

var DEFAULT_CONFIG = {
  uiTheme: 'light',
  defaultStyle: 'standard',
  enableFastModel: false,
  fastProvider: '',
  fastModel: '',
  temperature: 0.3,
  maxTokens: 1024,
  timeoutMs: 15000,
  diffPreview: false,
  autoCopy: false,
  followupSuggestion: true,
  customPrompt: '',
}

function normalizeConfig(conf) {
  var next = Object.assign({}, DEFAULT_CONFIG, conf || {})
  var temperature = Number(next.temperature)
  var maxTokens = Number(next.maxTokens)
  var timeoutMs = Number(next.timeoutMs)
  next.temperature = isFinite(temperature) ? Math.min(1, Math.max(0, temperature)) : DEFAULT_CONFIG.temperature
  next.maxTokens = isFinite(maxTokens) ? Math.round(Math.min(8192, Math.max(128, maxTokens))) : DEFAULT_CONFIG.maxTokens
  next.timeoutMs = isFinite(timeoutMs) ? Math.round(Math.min(60000, Math.max(3000, timeoutMs))) : DEFAULT_CONFIG.timeoutMs
  next.followupSuggestion = next.followupSuggestion !== false
  return next
}

function loadConfig() {
  try {
    var raw = localStorage.getItem(CONFIG_KEY)
    if (raw) {
      var parsed = JSON.parse(raw)
      return normalizeConfig(parsed)
    }
    var oldStyle = localStorage.getItem('dsh-prompt-sparkle-style')
    if (oldStyle) {
      return normalizeConfig({ defaultStyle: oldStyle })
    }
  } catch (e) {}
  return Object.assign({}, DEFAULT_CONFIG)
}

function saveConfig(conf) {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(conf))
    localStorage.setItem('dsh-prompt-sparkle-style', conf.defaultStyle)
  } catch (e) {}
}

function getEffectiveTheme(conf) {
  var t = conf && conf.uiTheme ? conf.uiTheme : 'light'
  if (t === 'light') return 'light'
  if (t === 'dark') return 'dark'
  if (document.body && document.body.hasAttribute('data-ds-dark-theme')) return 'dark'
  if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
  return 'light'
}

/** 草稿超过该字符数时拒绝润色（提示词重写场景远用不到）。 */
var MAX_DRAFT_CHARS = 100000

/** 会话处于这些 phase 时输入框只读，写回会被机器丢弃。 */
var BUSY_PHASES = { adjudicating: 1, submitting: 1, inert: 1 }

function injectStyles() {
  var tagId = 'dsh-prompt-sparkle/client.css'
  if (document.querySelector('style[data-plugin-css="' + tagId + '"]') === null) {
    var tag = document.createElement('style')
    tag.dataset.plugin = 'dsh-prompt-sparkle'
    tag.dataset.pluginCss = tagId
    tag.textContent = CSS_TEXT
    document.head.appendChild(tag)
  }
}

/** UTF-8 安全的 base64 编码（草稿可含任意语言与换行）。 */
function encodeDraft(text) {
  var bytes = new TextEncoder().encode(text)
  var bin = ''
  for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

/* ---- 官方 setDraft 写回（首选路径） ----
 * 0.1.2-alpha.1 起宿主提供 conversation.input.for(actx).setDraft(text)：
 * 整份替换草稿、清掉内联引用 chip、按行分段、光标落到末尾、并入 history
 * —— 全部由宿主完成，没有异步渲染窗口。actx 必须是会话作用域
 * （sessions.scope(sessionId)），而 conversation.input.for 对非 retained
 * 作用域会抛错，所以全程 try/catch，任何环节缺失都返回 false 让调用方
 * 降级到合成 paste。
 * legacy-rc7（0.1.0-rc.7）既无 conversation 服务也无 sessions.scope。
 * 注意用 ctx.get(...) 而非 ctx.conversation：后者要求把 conversation 写进
 * 模块级 inject，而 legacy-rc7 没有该服务会让 fiber 永久等待。
 */
function tryOfficialSetDraft(ctx, sessionId, text) {
  if (typeof sessionId !== 'string' || sessionId === '') return false
  if (ctx === null || ctx === undefined || typeof ctx.get !== 'function') return false
  try {
    var conversation = ctx.get('conversation')
    if (conversation === null || conversation === undefined) return false
    var input = conversation.input
    if (input === null || input === undefined || typeof input.for !== 'function') return false
    var sessions = ctx.get('sessions')
    if (sessions === null || sessions === undefined || typeof sessions.scope !== 'function') return false
    var actx = sessions.scope(sessionId)
    if (actx === null || actx === undefined) return false
    var sessionInput = input.for(actx)
    if (sessionInput === null || sessionInput === undefined || typeof sessionInput.setDraft !== 'function') return false
    sessionInput.setDraft(text)
    // 与合成 paste 路径保持行为一致：写回后焦点落在输入面，光标在末尾，
    // 用户可立即继续编辑或 Ctrl/Cmd+Z 撤销。focus 失败不影响写回结果。
    if (typeof sessionInput.focus === 'function') {
      try { sessionInput.focus() } catch (focusError) { /* 忽略：焦点不是写回的前置条件 */ }
    }
    return true
  } catch (error) {
    return false
  }
}

function apply(ctx) {
  injectStyles()

  var button = null
  var menu = null
  var toast = null
  var toastTimer = 0
  var busy = false
  var bodyMo = null
  var disposed = false
  var requestGeneration = 0
  var pendingTimers = []

  function schedule(fn, delay) {
    var id = setTimeout(function () {
      var index = pendingTimers.indexOf(id)
      if (index >= 0) pendingTimers.splice(index, 1)
      if (!disposed) fn()
    }, delay)
    pendingTimers.push(id)
    return id
  }

  function cancelTimer(id) {
    clearTimeout(id)
    var index = pendingTimers.indexOf(id)
    if (index >= 0) pendingTimers.splice(index, 1)
  }

  function showToast(text, kind, action) {
    var conf = loadConfig()
    var theme = getEffectiveTheme(conf)

    if (toast === null) {
      toast = document.createElement('div')
      toast.dataset.dshPromptSparkleToast = ''
      document.body.appendChild(toast)
    }
    toast.dataset.theme = theme
    toast.innerHTML = ''
    var textNode = document.createElement('span')
    textNode.textContent = text
    toast.appendChild(textNode)

    if (action && typeof action.label === 'string' && typeof action.onClick === 'function') {
      var actionBtn = document.createElement('button')
      actionBtn.type = 'button'
      actionBtn.dataset.dshPromptSparkleToastAction = ''
      actionBtn.textContent = action.label
      actionBtn.addEventListener('mousedown', function (e) { e.preventDefault() })
      actionBtn.addEventListener('click', function (e) {
        e.stopPropagation()
        action.onClick()
      })
      toast.appendChild(actionBtn)
    }

    toast.dataset.kind = kind || 'info'
    toast.removeAttribute('data-hidden')
    if (toastTimer !== 0) cancelTimer(toastTimer)
    toastTimer = schedule(function () {
      toastTimer = 0
      if (toast !== null) toast.dataset.hidden = ''
    }, action ? 4200 : 2800)
  }

  function closeMenu() {
    if (menu !== null) {
      menu.remove()
      menu = null
      document.removeEventListener('click', closeMenu)
      document.removeEventListener('contextmenu', onDocContextMenu)
    }
  }

  function onDocContextMenu(e) {
    if (menu !== null && !menu.contains(e.target) && e.target !== button) {
      closeMenu()
    }
  }

  function openSettingsModal() {
    var conf = loadConfig()
    var theme = getEffectiveTheme(conf)

    var modalBackdrop = document.createElement('div')
    modalBackdrop.dataset.dshPromptSparkleModalBackdrop = ''
    modalBackdrop.dataset.theme = theme

    var modal = document.createElement('div')
    modal.dataset.dshPromptSparkleModal = ''
    modal.dataset.theme = theme

    var header = document.createElement('div')
    header.dataset.dshPromptSparkleModalHeader = ''
    header.innerHTML = '<span>⚙️ 润色与提示词增强设置</span>'
    var closeBtn = document.createElement('button')
    closeBtn.dataset.dshPromptSparkleModalClose = ''
    closeBtn.textContent = '✕'
    closeBtn.onclick = function () { modalBackdrop.remove() }
    header.appendChild(closeBtn)
    modal.appendChild(header)

    var body = document.createElement('div')
    body.dataset.dshPromptSparkleModalBody = ''

    body.innerHTML = [
      '<div class="dsh-sparkle-field-group">',
      '  <div class="dsh-sparkle-field-title">界面视觉风格 (UI Theme)</div>',
      '  <select class="dsh-sparkle-select" id="sparkle-cfg-theme">',
      '    <option value="light">☀️ 浅色简约 (Light Minimalist)</option>',
      '    <option value="dark">🌙 深色质感 (Dark Mode)</option>',
      '    <option value="auto">🌗 自动跟随宿主主题 (Auto / System)</option>',
      '  </select>',
      '</div>',
      '<div class="dsh-sparkle-field-group">',
      '  <div class="dsh-sparkle-field-title">默认润色风格</div>',
      '  <select class="dsh-sparkle-select" id="sparkle-cfg-style">',
      '    <option value="standard">⚡ 默认精炼 (清晰紧凑)</option>',
      '    <option value="structured">🧱 结构化模版 (Role/Task/Context/Constraints)</option>',
      '    <option value="english">🌐 英文优化 (地道专业英文)</option>',
      '    <option value="cot">🧠 思维链引导 (逐步推理分析)</option>',
      '  </select>',
      '</div>',
      '<div class="dsh-sparkle-field-group">',
      '  <div class="dsh-sparkle-field-title">极速轻量模型路由 (Fast Route)</div>',
      '  <label class="dsh-sparkle-checkbox-label">',
      '    <input type="checkbox" id="sparkle-cfg-fast-enabled">',
      '    <span>优先走独立极速模型 (避免思考模型等待)</span>',
      '  </label>',
      '  <div class="dsh-sparkle-field-group" style="margin-top:4px;">',
      '    <div class="dsh-sparkle-hint" style="font-weight:500;margin-bottom:2px;">从当前环境已配置的可用模型中快速选择：</div>',
      '    <select class="dsh-sparkle-select" id="sparkle-cfg-fast-select" style="width:100%;">',
      '      <option value="">-- 从 DSH 可用模型中选择 (自动填充) --</option>',
      '    </select>',
      '  </div>',
      '  <div class="dsh-sparkle-row" id="sparkle-cfg-fast-row">',
      '    <input class="dsh-sparkle-input" id="sparkle-cfg-fast-provider" placeholder="Provider (如 deepseek)">',
      '    <input class="dsh-sparkle-input" id="sparkle-cfg-fast-model" placeholder="Model (如 deepseek-v4-flash)">',
      '  </div>',
      '  <div class="dsh-sparkle-hint">未勾选或未填写时，将自动跟随当前会话选定的模型。</div>',
      '</div>',
      '<div class="dsh-sparkle-field-group">',
      '  <div class="dsh-sparkle-field-title">采样与生成参数</div>',
      '  <div class="dsh-sparkle-range-wrap">',
      '    <span style="font-size:12px;">温度:</span>',
      '    <input type="range" id="sparkle-cfg-temp" min="0" max="1" step="0.05">',
      '    <span id="sparkle-cfg-temp-val" style="font-weight:600;min-width:28px;"></span>',
      '  </div>',
      '  <div class="dsh-sparkle-row">',
      '    <span style="font-size:12px;">Token 上限:</span>',
      '    <input class="dsh-sparkle-input" type="number" id="sparkle-cfg-tokens" min="128" max="8192" step="1" style="width:100px;">',
      '  </div>',
      '</div>',
      '<div class="dsh-sparkle-field-group">',
      '  <div class="dsh-sparkle-field-title">交互与写回体验</div>',
      '  <label class="dsh-sparkle-checkbox-label">',
      '    <input type="checkbox" id="sparkle-cfg-diff">',
      '    <span>开启 Diff 差异对比预览 (先在浮层预览再决定采纳)</span>',
      '  </label>',
      '  <label class="dsh-sparkle-checkbox-label">',
      '    <input type="checkbox" id="sparkle-cfg-autocopy">',
      '    <span>润色完成后自动复制到剪贴板</span>',
      '  </label>',
      '  <label class="dsh-sparkle-checkbox-label">',
      '    <input type="checkbox" id="sparkle-cfg-suggest">',
      '    <span>回复结束后在输入框给出后续建议 (Tab / → / Enter 填入，默认开启)</span>',
      '  </label>',
      '</div>',
      '<div class="dsh-sparkle-field-group">',
      '  <div class="dsh-sparkle-field-title">自定义系统提示词 (可选覆盖)</div>',
      '  <textarea class="dsh-sparkle-textarea" id="sparkle-cfg-prompt" placeholder="留空时按上方风格预设执行；填写后将优先使用此自定义提示词"></textarea>',
      '</div>',
    ].join('\n')

    modal.appendChild(body)

    var selTheme = body.querySelector('#sparkle-cfg-theme')
    var selStyle = body.querySelector('#sparkle-cfg-style')
    var chkFast = body.querySelector('#sparkle-cfg-fast-enabled')
    var selFastModel = body.querySelector('#sparkle-cfg-fast-select')
    var inpProvider = body.querySelector('#sparkle-cfg-fast-provider')
    var inpModel = body.querySelector('#sparkle-cfg-fast-model')
    var fastRow = body.querySelector('#sparkle-cfg-fast-row')
    var rngTemp = body.querySelector('#sparkle-cfg-temp')
    var txtTempVal = body.querySelector('#sparkle-cfg-temp-val')
    var inpTokens = body.querySelector('#sparkle-cfg-tokens')
    var chkDiff = body.querySelector('#sparkle-cfg-diff')
    var chkAutoCopy = body.querySelector('#sparkle-cfg-autocopy')
    var chkSuggest = body.querySelector('#sparkle-cfg-suggest')
    var txtPrompt = body.querySelector('#sparkle-cfg-prompt')

    selTheme.value = conf.uiTheme || 'light'
    selStyle.value = conf.defaultStyle || 'standard'
    chkFast.checked = !!conf.enableFastModel
    inpProvider.value = conf.fastProvider || ''
    inpModel.value = conf.fastModel || ''
    rngTemp.value = conf.temperature !== undefined ? conf.temperature : 0.3
    txtTempVal.textContent = Number(rngTemp.value).toFixed(2)
    inpTokens.value = conf.maxTokens || 1024
    chkDiff.checked = !!conf.diffPreview
    chkAutoCopy.checked = !!conf.autoCopy
    chkSuggest.checked = conf.followupSuggestion !== false
    txtPrompt.value = conf.customPrompt || ''

    // 动态拉取并填充当前 DSH 环境中所有已配置的可用模型
    var populateModels = function () {
      var renderGroups = function (groups) {
        if (!groups || groups.length === 0) return false
        // 先在片段里构建，确认有可选项才替换下拉内容：宿主目录允许只含
        // 空组（ModelCatalog.groups 文档语义），此时保留内置默认组
        var fragment = document.createDocumentFragment()
        var placeholder = document.createElement('option')
        placeholder.value = ''
        placeholder.textContent = '-- 从 DSH 已配置模型中选择 (自动填充) --'
        fragment.appendChild(placeholder)
        var count = 0
        groups.forEach(function (group) {
          var models = group.models || []
          if (models.length === 0) return
          var optGroup = document.createElement('optgroup')
          optGroup.label = group.name || group.displayName || group.id || 'Provider'
          models.forEach(function (m) {
            var mId = typeof m === 'string' ? m : (m.id || m.model || m.name)
            var mName = typeof m === 'string' ? m : (m.name || m.id || mId)
            var gId = group.id || group.provider || 'deepseek'
            var opt = document.createElement('option')
            opt.value = gId + '::' + mId
            opt.textContent = mName + ' (' + gId + ' / ' + mId + ')'
            if (gId === inpProvider.value && mId === inpModel.value) {
              opt.selected = true
            }
            optGroup.appendChild(opt)
            count++
          })
          fragment.appendChild(optGroup)
        })
        if (count === 0) return false
        selFastModel.innerHTML = ''
        selFastModel.appendChild(fragment)
        return true
      }

      // 先立即渲染 DSH 官方核心模型（与宿主 llm-deepseek 内置目录一致，
      // 2026-09 V4 世代命名），确保随时秒开可选；真实目录由上方 modelCatalog 覆盖
      var defaultDshGroups = [
        {
          id: 'deepseek',
          name: 'DeepSeek 官方模型',
          models: [
            { id: 'deepseek-v4-flash', name: 'DeepSeek-V4-Flash (极速推荐)' },
            { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro (深度推理)' },
            { id: 'deepseek-v41-flash', name: 'DeepSeek-V41-Flash (文本+图像)' },
            { id: 'deepseek-v4-flash-vision-exp', name: 'DeepSeek-V4-Flash-Vision-Exp (视觉实验)' },
          ]
        }
      ]
      renderGroups(defaultDshGroups)

      // dsh >= 0.1.2-rc.1：经 fetchModelCatalog（模块级，见下方版本兼容层）
      // 拉宿主当前已配置的供应商模型目录；老宿主或拉取失败都保持默认组。
      fetchModelCatalog(ctx).then(function (groups) {
        if (groups !== null) renderGroups(groups)
      })
    }
    populateModels()

    selFastModel.onchange = function () {
      if (!selFastModel.value) return
      var parts = selFastModel.value.split('::')
      if (parts.length === 2) {
        inpProvider.value = parts[0]
        inpModel.value = parts[1]
        chkFast.checked = true
        updateFastState()
      }
    }

    inpProvider.oninput = function () {
      if (inpProvider.value.trim() !== '' || inpModel.value.trim() !== '') {
        chkFast.checked = true
        updateFastState()
      }
    }
    inpModel.oninput = function () {
      if (inpProvider.value.trim() !== '' || inpModel.value.trim() !== '') {
        chkFast.checked = true
        updateFastState()
      }
    }

    var updateFastState = function () {
      var enabled = chkFast.checked
      fastRow.style.opacity = enabled ? '1' : '0.65'
      inpProvider.disabled = false
      inpModel.disabled = false
      selFastModel.disabled = false
    }
    updateFastState()
    chkFast.onchange = updateFastState

    selTheme.onchange = function () {
      var nextTheme = getEffectiveTheme({ uiTheme: selTheme.value })
      modalBackdrop.dataset.theme = nextTheme
      modal.dataset.theme = nextTheme
    }

    rngTemp.oninput = function () {
      txtTempVal.textContent = Number(rngTemp.value).toFixed(2)
    }

    var footer = document.createElement('div')
    footer.dataset.dshPromptSparkleModalFooter = ''

    var resetBtn = document.createElement('button')
    resetBtn.className = 'dsh-sparkle-btn dsh-sparkle-btn-subtle'
    resetBtn.textContent = '恢复默认'
    resetBtn.onclick = function () {
      selTheme.value = DEFAULT_CONFIG.uiTheme
      selStyle.value = DEFAULT_CONFIG.defaultStyle
      chkFast.checked = DEFAULT_CONFIG.enableFastModel
      inpProvider.value = DEFAULT_CONFIG.fastProvider
      inpModel.value = DEFAULT_CONFIG.fastModel
      rngTemp.value = DEFAULT_CONFIG.temperature
      txtTempVal.textContent = Number(DEFAULT_CONFIG.temperature).toFixed(2)
      inpTokens.value = DEFAULT_CONFIG.maxTokens
      chkDiff.checked = DEFAULT_CONFIG.diffPreview
      chkAutoCopy.checked = DEFAULT_CONFIG.autoCopy
      chkSuggest.checked = DEFAULT_CONFIG.followupSuggestion
      txtPrompt.value = DEFAULT_CONFIG.customPrompt
      updateFastState()
      selTheme.onchange()
    }

    var rightGroup = document.createElement('div')
    rightGroup.className = 'dsh-sparkle-btn-group'

    var cancelBtn = document.createElement('button')
    cancelBtn.className = 'dsh-sparkle-btn dsh-sparkle-btn-secondary'
    cancelBtn.textContent = '取消'
    cancelBtn.onclick = function () { modalBackdrop.remove() }

    var saveBtn = document.createElement('button')
    saveBtn.className = 'dsh-sparkle-btn dsh-sparkle-btn-primary'
    saveBtn.textContent = '保存设置'
    saveBtn.onclick = function () {
      var nextConf = {
        uiTheme: selTheme.value,
        defaultStyle: selStyle.value,
        enableFastModel: chkFast.checked,
        fastProvider: inpProvider.value.trim(),
        fastModel: inpModel.value.trim(),
        temperature: parseFloat(rngTemp.value) || 0.3,
        maxTokens: parseInt(inpTokens.value, 10) || 1024,
        timeoutMs: conf.timeoutMs || 15000,
        diffPreview: chkDiff.checked,
        autoCopy: chkAutoCopy.checked,
        followupSuggestion: chkSuggest.checked,
        customPrompt: txtPrompt.value.trim(),
      }
      saveConfig(nextConf)
      if (!nextConf.followupSuggestion) resetSuggestion()
      modalBackdrop.remove()
      updateButton()
      showToast('设置已保存并生效')
    }

    rightGroup.appendChild(cancelBtn)
    rightGroup.appendChild(saveBtn)

    footer.appendChild(resetBtn)
    footer.appendChild(rightGroup)
    modal.appendChild(footer)

    modalBackdrop.appendChild(modal)
    document.body.appendChild(modalBackdrop)

    modalBackdrop.onclick = function (e) {
      if (e.target === modalBackdrop) modalBackdrop.remove()
    }
  }

  function openDiffPreview(original, polished, isPartial, selRange) {
    var conf = loadConfig()
    var theme = getEffectiveTheme(conf)

    var modalBackdrop = document.createElement('div')
    modalBackdrop.dataset.dshPromptSparkleModalBackdrop = ''
    modalBackdrop.dataset.theme = theme

    var modal = document.createElement('div')
    modal.dataset.dshPromptSparkleModal = ''
    modal.dataset.theme = theme
    modal.style.width = 'min(720px, 94vw)'

    var header = document.createElement('div')
    header.dataset.dshPromptSparkleModalHeader = ''
    header.innerHTML = '<span>📝 润色结果差异对比' + (isPartial ? ' (局部选区)' : '') + '</span>'
    var closeBtn = document.createElement('button')
    closeBtn.dataset.dshPromptSparkleModalClose = ''
    closeBtn.textContent = '✕'
    closeBtn.onclick = function () { modalBackdrop.remove() }
    header.appendChild(closeBtn)
    modal.appendChild(header)

    var body = document.createElement('div')
    body.dataset.dshPromptSparkleModalBody = ''
    body.innerHTML = [
      '<div class="dsh-sparkle-diff-box">',
      '  <div class="dsh-sparkle-diff-col">',
      '    <div class="dsh-sparkle-diff-col-title">原草稿内容</div>',
      '    <div class="dsh-sparkle-diff-content original"></div>',
      '  </div>',
      '  <div class="dsh-sparkle-diff-col">',
      '    <div class="dsh-sparkle-diff-col-title">✨ 润色后提示词</div>',
      '    <div class="dsh-sparkle-diff-content polished"></div>',
      '  </div>',
      '</div>',
    ].join('\n')
    body.querySelector('.dsh-sparkle-diff-content.original').textContent = original
    body.querySelector('.dsh-sparkle-diff-content.polished').textContent = polished
    modal.appendChild(body)

    var footer = document.createElement('div')
    footer.dataset.dshPromptSparkleModalFooter = ''

    var leftDiv = document.createElement('div')
    var copyBtn = document.createElement('button')
    copyBtn.className = 'dsh-sparkle-btn dsh-sparkle-btn-secondary'
    copyBtn.textContent = '📋 仅复制'
    copyBtn.onclick = function () {
      if (navigator.clipboard) navigator.clipboard.writeText(polished)
      showToast('已复制润色结果')
    }
    leftDiv.appendChild(copyBtn)

    var rightDiv = document.createElement('div')
    rightDiv.className = 'dsh-sparkle-btn-group'

    var discardBtn = document.createElement('button')
    discardBtn.className = 'dsh-sparkle-btn dsh-sparkle-btn-subtle'
    discardBtn.textContent = '放弃'
    discardBtn.onclick = function () { modalBackdrop.remove() }

    var applyBtn = document.createElement('button')
    applyBtn.className = 'dsh-sparkle-btn dsh-sparkle-btn-primary'
    applyBtn.textContent = '✔ 采纳写回 (Enter)'
    applyBtn.onclick = function () {
      modalBackdrop.remove()
      var fresh = draftState()
      if (fresh.el !== null && !fresh.disabled) {
        writeDraft(fresh.el, polished, selRange)
        showToast('已采纳润色结果')
      }
    }

    rightDiv.appendChild(discardBtn)
    rightDiv.appendChild(applyBtn)

    footer.appendChild(leftDiv)
    footer.appendChild(rightDiv)
    modal.appendChild(footer)

    modalBackdrop.appendChild(modal)
    document.body.appendChild(modalBackdrop)

    modalBackdrop.onclick = function (e) {
      if (e.target === modalBackdrop) modalBackdrop.remove()
    }
    var onKey = function (e) {
      if (e.key === 'Escape') {
        modalBackdrop.remove()
        document.removeEventListener('keydown', onKey)
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || document.activeElement === applyBtn)) {
        applyBtn.click()
        document.removeEventListener('keydown', onKey)
      }
    }
    document.addEventListener('keydown', onKey)
  }

  function openMenu(anchorEl) {
    closeMenu()
    var conf = loadConfig()
    var current = conf.defaultStyle || 'standard'
    var theme = getEffectiveTheme(conf)

    menu = document.createElement('div')
    menu.dataset.dshPromptSparkleMenu = ''
    menu.dataset.theme = theme

    var header = document.createElement('div')
    header.dataset.dshPromptSparkleMenuHeader = ''
    header.textContent = '润色风格预设'
    menu.appendChild(header)

    STYLES.forEach(function (item) {
      var btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.dshPromptSparkleMenuItem = ''
      if (item.id === current) {
        btn.dataset.active = ''
      }
      btn.innerHTML = '<span class="item-name">' + item.name + '</span><span class="item-desc">' + item.desc + '</span>'
      btn.addEventListener('mousedown', function (e) { e.preventDefault() })
      btn.addEventListener('click', function (e) {
        e.stopPropagation()
        conf.defaultStyle = item.id
        saveConfig(conf)
        closeMenu()
        updateButton()
        showToast('已切换润色风格：' + item.name)
      })
      menu.appendChild(btn)
    })

    var divider = document.createElement('div')
    divider.dataset.dshPromptSparkleMenuDivider = ''
    menu.appendChild(divider)

    var settingsBtn = document.createElement('button')
    settingsBtn.type = 'button'
    settingsBtn.dataset.dshPromptSparkleMenuItem = ''
    settingsBtn.innerHTML = '<span class="item-name">⚙️ 偏好设置...</span><span class="item-desc">视觉风格/极速模型/Diff对比</span>'
    settingsBtn.addEventListener('mousedown', function (e) { e.preventDefault() })
    settingsBtn.addEventListener('click', function (e) {
      e.stopPropagation()
      closeMenu()
      openSettingsModal()
    })
    menu.appendChild(settingsBtn)

    document.body.appendChild(menu)
    var rect = anchorEl.getBoundingClientRect()
    var menuRect = menu.getBoundingClientRect()
    var top = rect.top - menuRect.height - 6
    var left = Math.max(8, rect.left + rect.width / 2 - menuRect.width / 2)
    menu.style.top = top + 'px'
    menu.style.left = left + 'px'

    schedule(function () {
      document.addEventListener('click', closeMenu)
      document.addEventListener('contextmenu', onDocContextMenu)
    }, 10)
  }

  function findComposer() {
    return document.querySelector('[data-composer-card]')
  }

  /* ---- contenteditable composer（dsh >= 0.1.2-rc.1）------------------
   * 0.1.2-rc.1 起 composer 的输入面从 <textarea> 换成了 Lexical 驱动的
   * contenteditable div（[data-composer-input]，data-phase 仍挂其上）。
   * 直接改 DOM 会被 Lexical 的重渲染覆盖，唯一可靠的外部写入原语是
   * focus → 选中全部 → document.execCommand('insertText')：Lexical 会
   * 拦截 beforeinput 并把变更纳入自己的 EditorState，输入机（发送键
   * 解禁/草稿持久化）随之收到通知 —— 已在 0.1.2-rc.1 实机验证，连续
   * 两次全量替换（润色 + 撤销场景）都稳定落地。
   * ------------------------------------------------------------------ */

  /** 递归收集编辑面的纯文本：文本节点直取（\u00a0→空格），<br> 计一个
   * '\n'，块级子元素（P/DIV，Lexical 段落）之间计一个 '\n'——只在块与块
   * 之间加，首块之前不加（否则单段草稿会带上幽灵前导换行，润色/撤销
   * 的读写都会错位）。读取偏移与写回拼接共用同一字符空间。 */
  function collectEditableText(node, out) {
    for (var c = node.firstChild; c !== null; c = c.nextSibling) {
      if (c.nodeType === 3) {
        out.push(String(c.data).replace(/\u00a0/g, ' '))
      } else if (c.nodeName === 'BR') {
        out.push('\n')
      } else if (c.nodeType === 1) {
        if (c.nodeName === 'P' || c.nodeName === 'DIV') {
          var prev = out.length > 0 ? out[out.length - 1] : ''
          if (prev !== '' && prev.slice(-1) !== '\n') out.push('\n')
        }
        collectEditableText(c, out)
      }
    }
  }

  function editableTextOf(el) {
    var parts = []
    collectEditableText(el, parts)
    return parts.join('')
  }

  /** 当前选区在编辑面文本空间中的字符偏移 { start, end }（anchor/focus
   * 顺序无关，start<=end）；选区不在编辑面内时折叠到末尾。 */
  function editableSelectionOffsets(el) {
    var total = editableTextOf(el).length
    var sel = window.getSelection()
    if (sel === null || sel.rangeCount === 0 || sel.isCollapsed) return { start: total, end: total }
    var range = sel.getRangeAt(0)
    if (el.contains(range.startContainer) !== true || el.contains(range.endContainer) !== true) {
      return { start: total, end: total }
    }
    var offsets = { start: -1, end: -1 }
    var walk = function (node, pos) {
      for (var c = node.firstChild; c !== null; c = c.nextSibling) {
        if (c.nodeType === 3) {
          var len = String(c.data).replace(/\u00a0/g, ' ').length
          if (c === range.startContainer) offsets.start = pos + (range.startOffset <= len ? range.startOffset : len)
          if (c === range.endContainer) offsets.end = pos + (range.endOffset <= len ? range.endOffset : len)
          pos += len
        } else if (c.nodeName === 'BR') {
          pos += 1
        } else if (c.nodeType === 1) {
          if ((c.nodeName === 'P' || c.nodeName === 'DIV') && pos > 0) pos += 1
          pos = walk(c, pos)
        }
      }
      return pos
    }
    walk(el, 0)
    if (offsets.start < 0 || offsets.end < 0) return { start: total, end: total }
    return offsets.start <= offsets.end
      ? { start: offsets.start, end: offsets.end }
      : { start: offsets.end, end: offsets.start }
  }

  /** contenteditable 输入面的忙碌/只读判定：data-phase（与旧 textarea 同
   * 一属性现在挂在 div 上）+ contentEditable 关闭 + aria-disabled。 */
  function editableDisabled(el) {
    var phase = el.getAttribute('data-phase')
    return BUSY_PHASES[phase] === 1
      || el.getAttribute('contenteditable') !== 'true'
      || el.getAttribute('aria-disabled') === 'true'
  }

  /** 当前草稿状态：{ el, text, disabled, selectionStart, selectionEnd, selectedText }；找不到输入框时 disabled。
   * 双路径：优先旧 <textarea>（<= 0.1.1-rc.2），否则找 0.1.2-rc.1+ 的
   * [data-composer-input] contenteditable。 */
  function draftState() {
    var empty = { el: null, text: '', disabled: true, selectionStart: 0, selectionEnd: 0, selectedText: '' }
    var card = findComposer()
    if (card === null) return empty
    var el = card.querySelector('textarea')
    if (el !== null) {
      var phase = el.getAttribute('data-phase')
      var selStart = el.selectionStart || 0
      var selEnd = el.selectionEnd || 0
      var selectedText = selEnd > selStart ? el.value.slice(selStart, selEnd) : ''
      return {
        el: el,
        text: el.value,
        disabled: BUSY_PHASES[phase] === 1 || el.disabled || el.readOnly,
        selectionStart: selStart,
        selectionEnd: selEnd,
        selectedText: selectedText,
      }
    }
    var editable = card.querySelector('[data-composer-input]')
    if (editable === null) return empty
    var text = editableTextOf(editable)
    var offsets = editableSelectionOffsets(editable)
    var editSelected = offsets.end > offsets.start ? text.slice(offsets.start, offsets.end) : ''
    return {
      el: editable,
      text: text,
      disabled: editableDisabled(editable),
      selectionStart: offsets.start,
      selectionEnd: offsets.end,
      selectedText: editSelected,
    }
  }

  function updateButton() {
    if (button === null) return
    var state = draftState()
    var hasSelection = state.selectedText.trim() !== ''
    var conf = loadConfig()
    var curStyle = conf.defaultStyle || 'standard'
    var styleObj = STYLES.find(function (s) { return s.id === curStyle }) || STYLES[0]
    var actionName = hasSelection ? '润色选中文本' : '润色提示词'
    button.title = actionName + ' [' + styleObj.name + '] (右键设置与风格 · Ctrl/Cmd+Shift+E)'
    button.setAttribute('aria-label', actionName)
    button.disabled = busy || state.disabled || state.text.trim() === '' || currentSessionId(ctx) === undefined
  }

  /** 写回草稿。三条路径按宿主能力降级：
   *
   *  1. **官方 setDraft（首选，0.1.2-alpha.1+）**：contenteditable 分支经
   *     `conversation.input.for(actx).setDraft(text)` 直接替换整份草稿。
   *     这是宿主自己用于「程序化写入草稿」的正路：占位符清洗、换行分段、
   *     光标落到末尾、并入 history 都由宿主处理，没有等待、没有 DOM
   *     回读的时序假设，也能正确移除内联引用 chip。
   *  2. **合成 paste（fallback）**：focus → execCommand('selectAll') →
   *     等 120ms 让 Lexical 同步内部 selection → 派发 ClipboardEvent。
   *     为何不用 execCommand('insertText')：Lexical 拦截元素锚定全选时会
   *     在 beforeinput 处理器内 normalize 选区为 collapsed，insertText
   *     落点漂移（旧内容被复制、首尾出现双份）。合成 paste 走 Lexical
   *     自管的 paste 路径，对外部选区在同步一拍后能可靠生效。
   *  3. **旧 textarea（<= 0.1.1-rc.2）**：原生 value setter + input 事件。
   *
   * 局部替换在调用侧拼好整份新草稿后同样整份写入，selection 偏移仅用于
   * 读取选区片段作为 LLM 输入。走 paste 时 Lexical 重新渲染是异步的——
   * 调用方不要立即回读 DOM；setDraft 是同步的，无此约束。 */
  function writeDraft(el, text, selRange) {
    if (el !== null && el !== undefined && el.tagName === 'TEXTAREA') {
      var nextText = text
      var nextSelStart = text.length
      var nextSelEnd = text.length
      if (selRange && typeof selRange.start === 'number' && typeof selRange.end === 'number' && selRange.end >= selRange.start) {
        var current = el.value
        var before = current.slice(0, selRange.start)
        var after = current.slice(selRange.end)
        nextText = before + text + after
        nextSelStart = selRange.start
        nextSelEnd = selRange.start + text.length
      }
      var setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
      setter.call(el, nextText)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.setSelectionRange(nextSelStart, nextSelEnd)
      el.focus({ preventScroll: true })
      return
    }
    if (el !== null && el !== undefined) {
      var full = editableTextOf(el)
      var replacement = text
      if (selRange && typeof selRange.start === 'number' && typeof selRange.end === 'number' && selRange.end >= selRange.start) {
        replacement = full.slice(0, selRange.start) + text + full.slice(selRange.end)
      }
      // 首选官方 setDraft：同步、无渲染时序假设、能清掉内联引用 chip。
      if (tryOfficialSetDraft(ctx, currentSessionId(ctx), replacement)) return
      el.focus({ preventScroll: true })
      document.execCommand('selectAll')
      // 等一拍让 Lexical 的 selectionchange 处理器把全选同步到内部
      // selection，否则 paste 处理器读到的 selection 与 DOM 不一致，
      // 落点会漂到末尾。120ms 在实测中稳定。
      schedule(function () {
        var dt = new DataTransfer()
        dt.setData('text/plain', replacement)
        el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }))
      }, 120)
    }
  }

  function runSparkle() {
    if (busy) return
    var sessionId = currentSessionId(ctx)
    var state = draftState()
    if (sessionId === undefined) { showToast('没有活跃会话', 'error'); return }
    if (state.el === null || state.disabled) return
    var isPartial = state.selectedText.trim() !== ''
    var draft = isPartial ? state.selectedText : state.text
    var selRange = isPartial ? { start: state.selectionStart, end: state.selectionEnd } : undefined
    if (draft.trim() === '') { showToast(isPartial ? '选区为空' : '草稿为空', 'error'); return }
    if (draft.length > MAX_DRAFT_CHARS) { showToast('草稿过长，请缩短后重试', 'error'); return }
    var remote = ctx.remote
    var execute = remote && remote.commands && remote.commands.execute
    if (typeof execute !== 'function') { showToast('命令通道不可用', 'error'); return }

    busy = true
    var requestToken = ++requestGeneration
    var requestSessionId = sessionId
    var requestText = state.text
    var requestElement = state.el
    var requestSelectionStart = state.selectionStart
    var requestSelectionEnd = state.selectionEnd
    if (button !== null) { button.dataset.busy = ''; }
    updateButton()

    var conf = loadConfig()
    var currentStyle = conf.defaultStyle || 'standard'
    var clientOptions = {
      temperature: conf.temperature,
      maxTokens: conf.maxTokens,
      timeoutMs: conf.timeoutMs,
      customPrompt: conf.customPrompt,
    }
    if (conf.enableFastModel && conf.fastProvider && conf.fastModel) {
      clientOptions.fastModel = {
        provider: conf.fastProvider.trim(),
        model: conf.fastModel.trim(),
      }
    }
    var optionsB64 = encodeDraft(JSON.stringify(clientOptions))
    var cmd = '/sparkle ' + encodeDraft(draft) + ' ' + currentStyle + ' ' + optionsB64

    function sparkleCall(mode) {
      var request = sparkleRequest(mode, execute, sessionId, cmd)
      request.then(function (result) {
      if (disposed || requestToken !== requestGeneration) return
      if (!result || result.ok !== true) {
        var message = result && result.error ? result.error.message : 'unknown'
        showToast('润色调用失败：' + message, 'error')
        return
      }
      var execution = result.value
      if (execution === undefined) {
        showToast('/sparkle 命令未注册（插件未加载？）', 'error')
        return
      }
      var outcome = execution.result
      if (outcome.kind === 'error') {
        showToast(outcome.text, 'error')
        return
      }
      if (typeof outcome.text === 'string' && outcome.text.length > 0) {
        if (conf.autoCopy && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(outcome.text).catch(function () {})
        }

        var fresh = draftState()
        if (currentSessionId(ctx) !== requestSessionId || fresh.el === null || fresh.el !== requestElement ||
            fresh.text !== requestText || fresh.selectionStart !== requestSelectionStart ||
            fresh.selectionEnd !== requestSelectionEnd) {
          showToast('会话或草稿已变化，未自动写回', 'error')
          return
        }

        if (conf.diffPreview) {
          openDiffPreview(draft, outcome.text, isPartial, selRange)
          return
        }

        if (!fresh.disabled) {
          writeDraft(fresh.el, outcome.text, selRange)
          var polishedLen = outcome.text.length
          showToast(isPartial ? '已润色选中部分' : '已润色提示词', 'info', {
            label: '撤销',
            onClick: function () {
              var current = draftState()
              if (current.el !== null && !current.disabled) {
                var undoRange = isPartial ? { start: selRange.start, end: selRange.start + polishedLen } : undefined
                writeDraft(current.el, draft, undoRange)
                showToast('已恢复原草稿')
              }
            }
          })
        } else {
          showToast('润色完成，但输入框当前只读，未写回', 'error')
        }
      }
    }, function () {
      if (!disposed && requestToken === requestGeneration) showToast('润色调用失败，请稍后重试', 'error')
    }).then(function () {
      if (disposed || requestToken !== requestGeneration) return
      busy = false
      if (button !== null) { delete button.dataset.busy }
      updateButton()
    })
  }

    // 版本自适应的命令分发：current 线协议传 images=[]，legacy-rc7 只传两个参数
    var sparkleMode = getExecuteModeSync(ctx)
    if (sparkleMode !== null) {
      sparkleCall(sparkleMode)
    } else {
      probeExecuteMode(ctx, sessionId).then(function (mode) {
        executeModeCache = mode
        sparkleCall(mode)
      }, function () {
        sparkleCall({ images: true, source: 'probe-rejected' })
      })
    }
  }

  /* ---- 回复结束后的后续建议 ----
   * 当前会话从 running=true 落到 false 时，经 /sparkle-suggest 生成一句可接着
   * 发送的建议。显示方式与宿主一致：注册到宿主输入框的
   * conversation.input.placeholder 链式槽位，由宿主按内置 placeholder 的样式
   * 渲染建议文本，行尾内联一个“Tab 填入”小按钮。输入框为空且聚焦时按
   * Tab / → / Enter（或点击按钮）把建议写回草稿，不自动发送。
   * 宿主没有该槽位时退回同一位置的幽灵文本浮层。
   * 自身元素一律用内联样式（CSSOM）落地，不依赖插件样式表是否生效。 */
  var PLACEHOLDER_SLOT = 'conversation.input.placeholder'
  var SUGGEST_TEXT_COLOR = 'var(--dsw-alias-label-tertiary,#8a9099)'
  var SUGGEST_CHIP_RESERVE = '84px'
  var SUGGEST_GHOST_STYLES = {
    position: 'absolute', top: '4px', left: '14px', right: '8px', display: 'flex',
    'align-items': 'flex-start', gap: '8px', 'pointer-events': 'none', 'z-index': '1',
    'font-size': 'inherit', 'line-height': 'inherit', color: SUGGEST_TEXT_COLOR,
  }
  var SUGGEST_CHIP_WRAP_STYLES = {
    position: 'absolute', top: '4px', right: '8px', display: 'flex',
    'pointer-events': 'none', 'z-index': '1',
  }
  var SUGGEST_TEXT_STYLES = {
    flex: '1', 'min-width': '0', 'white-space': 'nowrap', overflow: 'hidden',
    'text-overflow': 'ellipsis', 'user-select': 'none',
  }
  var SUGGEST_ACCEPT_STYLES = {
    'pointer-events': 'auto', flex: 'none', border: '1px solid rgba(128,128,128,.28)',
    background: 'transparent', color: 'inherit', 'border-radius': '6px', padding: '0 6px',
    height: '22px', 'margin-top': '1px', 'font-size': '12px', 'line-height': '20px',
    cursor: 'pointer', 'white-space': 'nowrap',
  }
  var SUGGEST_BAR_STYLES = {
    position: 'static', display: 'flex', 'align-items': 'center', gap: '8px',
    margin: '0 12px', padding: '6px 8px 6px 10px', 'border-radius': '8px',
    background: 'rgba(128,128,128,.08)', border: '1px solid rgba(128,128,128,.18)',
    color: 'inherit', 'pointer-events': 'auto',
  }

  var suggestion = null
  var suggestionEl = null
  var suggestionHost = null
  var suggestionPlaceholder = null
  var suggestionNative = false
  var suggestionGeneration = 0
  var slotApi = null
  var slotInstalled = false
  var slotEntryDispose = null
  var slotInjectDispose = null
  var slotState
  var watchedSessionId = null
  var watchedRunning = null
  var watchedBinding = null
  var sessionWatchUnsub = null
  var listWatchUnsub = null

  function followupEnabled() {
    try { return loadConfig().followupSuggestion !== false } catch (error) { return true }
  }

  function setInlineStyles(el, styles) {
    var keys = Object.keys(styles)
    for (var i = 0; i < keys.length; i++) el.style.setProperty(keys[i], styles[keys[i]])
  }

  /* ---- 宿主 placeholder 槽位（首选显示路径） ---- */

  function resolveSlotApi() {
    if (slotApi !== null) return slotApi
    try {
      if (ctx === null || ctx === undefined || typeof ctx.get !== 'function') return null
      var slots = ctx.get('slots')
      if (slots !== null && slots !== undefined && typeof slots.inject === 'function' && typeof slots.register === 'function') {
        slotApi = slots
      }
    } catch (error) { /* 宿主无 slots 服务：走幽灵文本浮层 */ }
    return slotApi
  }

  function registerPlaceholderEntry() {
    var slots = slotApi
    if (slots === null) return function () {}
    var dispose
    try {
      dispose = slots.register(
        {
          name: PLACEHOLDER_SLOT,
          select: function (owner) {
            if (suggestion === null) return null
            if (owner === null || owner === undefined || owner.sessionId !== suggestion.sessionId) return null
            return suggestion.text
          },
        },
        function (props) {
          return props !== null && props !== undefined && typeof props.matched === 'string' && props.matched.length > 0
            ? props.matched
            : null
        }
      )
    } catch (error) {
      slotEntryDispose = null
      return function () {}
    }
    slotEntryDispose = dispose
    return function () {
      if (slotEntryDispose === dispose) slotEntryDispose = null
      dispose()
    }
  }

  function installPlaceholderSlot() {
    if (slotInstalled) return
    slotInstalled = true
    resolveSlotApi()
    refreshPlaceholderSlot()
  }

  /** 建议状态变化后重挂槽位注入，让宿主重渲染 placeholder。 */
  function refreshPlaceholderSlot() {
    if (slotApi === null) return
    var next = suggestion === null ? null : suggestion.sessionId + '\u0000' + suggestion.text
    if (next === slotState) return
    slotState = next
    if (slotInjectDispose !== null) {
      try { slotInjectDispose() } catch (error) {}
      slotInjectDispose = null
    }
    slotEntryDispose = null
    if (disposed) return
    try {
      slotInjectDispose = slotApi.inject(PLACEHOLDER_SLOT, function () {
        if (disposed) return function () {}
        return registerPlaceholderEntry()
      })
    } catch (error) { /* 宿主未声明该槽位：退回幽灵文本浮层 */ }
  }

  function detachSuggestionEl() {
    if (suggestionEl !== null) {
      suggestionEl.remove()
      suggestionEl = null
    }
    if (suggestionHost !== null) {
      suggestionHost.removeAttribute('data-dsh-prompt-sparkle-suggesting')
      suggestionHost = null
    }
    if (suggestionPlaceholder !== null) {
      suggestionPlaceholder.style.removeProperty('visibility')
      suggestionPlaceholder.style.removeProperty('padding-right')
      suggestionPlaceholder = null
    }
    suggestionNative = false
  }

  function hideSuggestion() {
    suggestion = null
    detachSuggestionEl()
    refreshPlaceholderSlot()
  }

  function resetSuggestion() {
    suggestionGeneration++
    hideSuggestion()
  }

  function renderSuggestionEl() {
    detachSuggestionEl()
    if (suggestion === null) return false
    var card = findComposer()
    if (card === null) return false
    var state = draftState()
    var input = state.el
    if (input === null || input === undefined || state.disabled || state.text.trim() !== '') return false
    var grow = input.tagName !== 'TEXTAREA' ? input.parentElement : null
    var inInput = grow !== null && grow !== undefined && grow !== card && typeof grow.appendChild === 'function'
    var native = inInput && slotEntryDispose !== null
    var placeholder = inInput ? grow.querySelector('[data-composer-placeholder]') : null

    var el = document.createElement('div')
    el.dataset.dshPromptSparkleSuggestion = ''
    setInlineStyles(el, native ? SUGGEST_CHIP_WRAP_STYLES : SUGGEST_GHOST_STYLES)
    if (!native) {
      var textEl = document.createElement('span')
      textEl.dataset.dshPromptSparkleSuggestionText = ''
      textEl.textContent = suggestion.text
      textEl.title = suggestion.text
      setInlineStyles(textEl, SUGGEST_TEXT_STYLES)
      el.appendChild(textEl)
    }
    var accept = document.createElement('button')
    accept.type = 'button'
    accept.dataset.dshPromptSparkleSuggestionAccept = ''
    accept.textContent = 'Tab 填入'
    accept.title = '按 Tab、→、Enter，或点击填入输入框'
    setInlineStyles(accept, SUGGEST_ACCEPT_STYLES)
    accept.addEventListener('mousedown', function (e) { e.preventDefault() })
    accept.addEventListener('click', function (e) {
      e.stopPropagation()
      acceptSuggestion()
    })
    el.appendChild(accept)

    if (inInput) {
      grow.appendChild(el)
      grow.setAttribute('data-dsh-prompt-sparkle-suggesting', '')
      suggestionHost = grow
      if (placeholder !== null) {
        if (native) placeholder.style.setProperty('padding-right', SUGGEST_CHIP_RESERVE)
        else placeholder.style.setProperty('visibility', 'hidden')
        suggestionPlaceholder = placeholder
      }
    } else {
      el.dataset.dshPromptSparkleSuggestionBar = ''
      setInlineStyles(el, SUGGEST_BAR_STYLES)
      var anchor = card.querySelector('[data-input-scroll]')
      if (anchor !== null && anchor.parentElement === card) card.insertBefore(el, anchor)
      else card.insertBefore(el, card.firstChild)
    }
    suggestionEl = el
    suggestionNative = native
    return true
  }

  function ensureSuggestionAttached() {
    if (suggestion === null) return
    var state = draftState()
    if (state.el === null || state.disabled || state.text.trim() !== '') { resetSuggestion(); return }
    var nativeNow = slotEntryDispose !== null
    var placeholderNow = suggestionHost !== null ? suggestionHost.querySelector('[data-composer-placeholder]') : null
    if (suggestionEl !== null && suggestionEl.isConnected && suggestionNative === nativeNow && placeholderNow === suggestionPlaceholder) return
    renderSuggestionEl()
  }

  function acceptSuggestion() {
    if (suggestion === null) return
    var target = suggestion
    if (currentSessionId(ctx) !== target.sessionId) { resetSuggestion(); return }
    var state = draftState()
    if (state.el === null || state.disabled || state.text.trim() !== '') { resetSuggestion(); return }
    hideSuggestion()
    suggestionGeneration++
    writeDraft(state.el, target.text)
  }

  function onSuggestionInput(e) {
    if (suggestion === null) return
    var state = draftState()
    if (state.el === null) return
    var target = e.target
    if (target !== state.el && !(state.el.contains && typeof state.el.contains === 'function' && state.el.contains(target))) return
    resetSuggestion()
  }

  function onSuggestionKeyDown(e) {
    if (suggestion === null) return
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return
    var key = e.key
    if (key !== 'Tab' && key !== 'ArrowRight' && key !== 'Enter' && key !== 'Escape') return
    if (key !== 'Escape' && (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)) return
    if (currentSessionId(ctx) !== suggestion.sessionId) { resetSuggestion(); return }
    var state = draftState()
    if (state.el === null || state.disabled) return
    var target = e.target
    var inInput = target === state.el || (state.el.contains && typeof state.el.contains === 'function' && state.el.contains(target))
    if (!inInput) return
    if (key === 'Escape') { resetSuggestion(); return }
    if (state.text.trim() !== '') return
    if (typeof e.preventDefault === 'function') e.preventDefault()
    if (typeof e.stopPropagation === 'function') e.stopPropagation()
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation()
    acceptSuggestion()
  }

  function requestSuggestion(sessionId) {
    if (disposed || !followupEnabled()) return
    var token = ++suggestionGeneration
    hideSuggestion()
    var state = draftState()
    if (state.el === null || state.disabled || state.text.trim() !== '') return
    var remote = ctx.remote
    var execute = remote && remote.commands && remote.commands.execute
    if (typeof execute !== 'function') return
    var deliver = function (mode) {
      var request
      try { request = sparkleRequest(mode, execute, sessionId, '/sparkle-suggest') } catch (error) { return }
      Promise.resolve(request).then(function (result) {
        if (disposed || token !== suggestionGeneration) return
        if (currentSessionId(ctx) !== sessionId) return
        if (!followupEnabled()) return
        if (!result || result.ok !== true) return
        var execution = result.value
        if (execution === undefined || execution === null) return
        var outcome = execution.result
        if (!outcome || outcome.kind !== 'success' || typeof outcome.text !== 'string') return
        var text = outcome.text.trim()
        if (text === '') return
        showSuggestion(sessionId, text)
      }, function () { /* 建议生成失败静默忽略，不打扰当前对话 */ })
    }
    var mode = getExecuteModeSync(ctx)
    if (mode !== null) {
      deliver(mode)
    } else {
      probeExecuteMode(ctx, sessionId).then(function (probed) {
        executeModeCache = probed
        deliver(probed)
      }, function () {
        deliver({ images: true, source: 'probe-rejected' })
      })
    }
  }

  function showSuggestion(sessionId, text) {
    if (disposed || !followupEnabled()) return false
    if (currentSessionId(ctx) !== sessionId) return false
    var fresh = draftState()
    if (fresh.el === null || fresh.disabled || fresh.text.trim() !== '') return false
    suggestion = { sessionId: sessionId, text: text }
    refreshPlaceholderSlot()
    renderSuggestionEl()
    return true
  }

  function readSessionRunning(sessionId) {
    try {
      var sessions = ctx.sessions
      if (sessions === null || sessions === undefined) return null
      if (typeof sessions.binding === 'function') {
        var binding = sessions.binding(sessionId)
        if (binding !== null && binding !== undefined && binding.session && typeof binding.session.getSnapshot === 'function') {
          var snapshot = binding.session.getSnapshot()
          if (snapshot && typeof snapshot.running === 'boolean') return snapshot.running
        }
      }
      if (sessions.list && typeof sessions.list.getSnapshot === 'function') {
        var listSnap = sessions.list.getSnapshot()
        var row = listSnap && listSnap.byId ? listSnap.byId[sessionId] : undefined
        if (row && typeof row.running === 'boolean') return row.running
      }
    } catch (error) { /* 会话服务暂不可用：本轮不判定 */ }
    return null
  }

  function onWatchedSessionChange(sessionId) {
    if (disposed || sessionId !== watchedSessionId) return
    if (currentSessionId(ctx) !== sessionId) { syncSuggestionWatch(); return }
    var running = readSessionRunning(sessionId)
    if (running === null) return
    var previous = watchedRunning
    watchedRunning = running
    if (running) {
      if (previous !== true) resetSuggestion()
      return
    }
    if (previous === true) requestSuggestion(sessionId)
  }

  function ensureSessionSubscription(sessionId) {
    var binding
    try {
      var sessions = ctx.sessions
      binding = sessions && typeof sessions.binding === 'function' ? sessions.binding(sessionId) : undefined
    } catch (error) { /* 订阅不可用时由列表快照兜底 */ }
    if (sessionWatchUnsub !== null && watchedBinding === binding) return
    if (sessionWatchUnsub !== null) {
      try { sessionWatchUnsub() } catch (error) {}
      sessionWatchUnsub = null
    }
    watchedBinding = binding || null
    if (binding !== null && binding !== undefined && binding.session && typeof binding.session.subscribe === 'function') {
      try {
        sessionWatchUnsub = binding.session.subscribe(function () { onWatchedSessionChange(sessionId) })
      } catch (error) { /* 订阅不可用时由列表快照兜底 */ }
    }
  }

  function detachSessionWatch() {
    if (sessionWatchUnsub !== null) {
      try { sessionWatchUnsub() } catch (error) {}
      sessionWatchUnsub = null
    }
    watchedSessionId = null
    watchedRunning = null
    watchedBinding = null
  }

  function syncSuggestionWatch() {
    if (disposed) return
    var sessionId = currentSessionId(ctx)
    if (sessionId !== watchedSessionId) {
      detachSessionWatch()
      resetSuggestion()
      if (sessionId === undefined || sessionId === null || sessionId === '') return
      watchedSessionId = sessionId
      watchedRunning = readSessionRunning(sessionId)
      ensureSessionSubscription(sessionId)
      return
    }
    ensureSessionSubscription(sessionId)
    if (sessionWatchUnsub === null) {
      var running = readSessionRunning(sessionId)
      if (running !== null) {
        var previous = watchedRunning
        watchedRunning = running
        if (running) {
          if (previous !== true) resetSuggestion()
        } else if (previous === true) {
          requestSuggestion(sessionId)
        }
      }
    }
  }

  function ensureButton() {
    var anchor = document.querySelector('[data-slot="conversation.input.model"]')
    if (anchor === null || anchor.parentElement === null) return
    var parent = anchor.parentElement
    if (button !== null && button.isConnected && button.parentElement === parent && anchor.nextElementSibling === button) {
      updateButton()
      return
    }
    if (button !== null) { button.remove(); button = null }
    button = document.createElement('button')
    button.type = 'button'
    button.dataset.dshPromptSparkleBtn = ''
    button.innerHTML = WAND_SVG
    button.addEventListener('mousedown', function (e) { e.preventDefault() })
    button.addEventListener('click', runSparkle)
    button.addEventListener('contextmenu', function (e) {
      e.preventDefault()
      e.stopPropagation()
      openMenu(button)
    })
    anchor.insertAdjacentElement('afterend', button)
    updateButton()
  }

  function onKeyDown(e) {
    if (!(e.metaKey || e.ctrlKey) || !e.shiftKey) return
    if (e.key !== 'e' && e.key !== 'E') return
    if (e.nativeEvent ? e.nativeEvent.isComposing : e.isComposing) return
    if (busy) { e.preventDefault(); return }
    var state = draftState()
    if (state.el === null || document.activeElement !== state.el || state.disabled) return
    var target = state.selectedText.trim() !== '' ? state.selectedText : state.text
    if (target.trim() === '') return
    e.preventDefault()
    runSparkle()
  }

  function onSelectionChange() {
    if (button === null || busy) return
    var state = draftState()
    if (document.activeElement === state.el) {
      updateButton()
    }
  }

  var rAfTimer = 0

  function setup() {
    bodyMo = new MutationObserver(function () {
      if (rAfTimer !== 0) return
      // setTimeout 而非 requestAnimationFrame：rAF 在标签页非渲染态
      // （后台标签、窗口被遮挡、部分内嵌 webview）会完全停摆，观察器
      // 回调被无限搁置——按钮的首次挂载与点亮都依赖它。setTimeout 在
      // 后台仅被节流到 ~1Hz，页面可见后立即恢复全速。
      rAfTimer = schedule(function () {
        rAfTimer = 0
        ensureButton()
        syncSuggestionWatch()
        ensureSuggestionAttached()
      }, 32)
    })
    bodyMo.observe(document.body, { childList: true, subtree: true })
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('keydown', onSuggestionKeyDown, true)
    document.addEventListener('input', onSuggestionInput, true)
    document.addEventListener('selectionchange', onSelectionChange)
    installPlaceholderSlot()
    try {
      if (ctx.sessions && ctx.sessions.list && typeof ctx.sessions.list.subscribe === 'function') {
        listWatchUnsub = ctx.sessions.list.subscribe(function () { syncSuggestionWatch() })
      }
    } catch (error) { /* 列表订阅不可用时由 DOM 观察器节拍兜底 */ }
    syncSuggestionWatch()
    ensureButton()
  }

  function teardown() {
    disposed = true
    requestGeneration++
    suggestionGeneration++
    busy = false
    closeMenu()
    if (bodyMo !== null) bodyMo.disconnect()
    bodyMo = null
    if (rAfTimer !== 0) {
      clearTimeout(rAfTimer)
      rAfTimer = 0
    }
    document.removeEventListener('keydown', onSuggestionKeyDown, true)
    document.removeEventListener('input', onSuggestionInput, true)
    if (slotInjectDispose !== null) {
      try { slotInjectDispose() } catch (error) {}
      slotInjectDispose = null
    }
    slotEntryDispose = null
    slotState = undefined
    if (listWatchUnsub !== null) {
      try { listWatchUnsub() } catch (error) {}
      listWatchUnsub = null
    }
    detachSessionWatch()
    hideSuggestion()
    document.removeEventListener('keydown', onKeyDown)
    document.removeEventListener('selectionchange', onSelectionChange)
    if (button !== null) button.remove()
    button = null
    if (toast !== null) toast.remove()
    toast = null
    if (toastTimer !== 0) cancelTimer(toastTimer)
    toastTimer = 0
    pendingTimers.slice().forEach(clearTimeout)
    pendingTimers = []
  }

  if (document.body === null) {
    document.addEventListener('DOMContentLoaded', function () {
      ctx.effect(function () { setup(); return teardown }, 'prompt-sparkle: composer button')
    }, { once: true })
  } else {
    ctx.effect(function () { setup(); return teardown }, 'prompt-sparkle: composer button')
  }
}

/* ---- deepseek-harness 版本兼容层（commands.execute 线协议自适应） ----
 * dsh 0.1.0-rc.8+（含 0.1.1-rc.x / 0.1.2-rc.x / 0.1.3+ / 0.2.x）的
 * commands.execute 声明了附件业务参数（0.1.0-rc.8~0.1.2-rc.1 叫 `images`，
 * 0.1.3-alpha.1 起改名 `submittedAttachments`，0.2.x 沿用该名）：客户端传
 * execute(sessionId, line, [])。
 * dsh 0.1.0-rc.7 的 execute 只有 `line` 一个业务参数：第 3 参会被 remote
 * proxy 当作 AbortSignal 并在 AbortSignal.any 处抛 TypeError，润色必败。
 * 因此必须按宿主版本选择调用形态。判定锚是 wire 描述符里 source:json 的
 * 业务参数个数（agent 是 lookup、signal 是 transport cancellation，均不
 * 计入）：1 个 = legacy-rc7，≥2 个 = current。用计数而非参数名，对
 * 0.1.3 的附件参数改名（以及 0.2.x 的沿用）免疫：
 *  - 优先读取 typert registry 的 wire 描述符（各版本 typert 实现一致，
 *    零网络探测、零副作用）；
 *  - typert 不可用时回退为一次幂等探测（未知命令名不会产生任何会话
 *    副作用：current 返回 {ok:true,value:undefined}，legacy-rc7 在
 *    客户端代理层即失败返回 {ok:false}）。
 */
var executeModeCache = null

function sparkleRequest(mode, execute, sessionId, cmd) {
  return mode.images ? execute(sessionId, cmd, []) : execute(sessionId, cmd)
}

function getExecuteModeSync(ctx) {
  if (executeModeCache !== null) return executeModeCache
  try {
    var typert = ctx && typeof ctx.get === 'function' ? ctx.get('typert') : undefined
    var descriptors = typert && typert.remotes && typeof typert.remotes.list === 'function' ? typert.remotes.list() : undefined
    if (descriptors !== undefined) {
      for (var i = 0; i < descriptors.length; i++) {
        var descriptor = descriptors[i]
        if (descriptor && descriptor.namespace === 'commands' && descriptor.method === 'execute' && Array.isArray(descriptor.parameters)) {
          // 锚：source:json 的业务参数个数（agent=lookup、signal=cancellation
          // 均不计入）。legacy-rc7 只有 line（1 个）；rc.8+ 有 line+附件（≥2
          // 个，附件参数名从 images 改成 submittedAttachments 也不受影响）。
          var jsonParams = 0
          for (var j = 0; j < descriptor.parameters.length; j++) {
            if (descriptor.parameters[j] && descriptor.parameters[j].source === 'json') { jsonParams++ }
          }
          executeModeCache = { images: jsonParams >= 2, source: 'typert-descriptor' }
          return executeModeCache
        }
      }
    }
  } catch (error) {
    // 描述符读取失败 → 走探测回退
  }
  return null
}

function probeExecuteMode(ctx, sessionId) {
  var remote = ctx && ctx.remote
  var execute = remote && remote.commands && remote.commands.execute
  if (typeof execute !== 'function') return Promise.resolve({ images: true, source: 'default' })
  var probe = execute(sessionId, '/__dsh_prompt_sparkle_probe__', [])
  return Promise.resolve(probe).then(function (result) {
    return { images: result && result.ok === true, source: 'probe' }
  }, function () {
    return { images: false, source: 'probe-rejected' }
  })
}
/* ---- 当前会话 id 取法（跨代际） ----
 * dsh <= 0.1.6：sessions.list 快照直接带 current（字符串），另有
 * selection 快照 { sessionId } 兜底。
 * dsh >= 0.1.7：current 与 selection 一并被移除（快照只剩
 * { ids, byId, phase, projectionsBySession }），主视图会话改由
 * retention 标记表达 —— byId 中 retainedBy.mainView > 0 的条目。
 * 这与宿主自身取"当前会话"的写法一致（UiSession.publishMain 与
 * 各 UI 包的 useSessions 选择器）。
 * 三条路径按序探测，先命中先返回；会话服务不可用或无活跃会话
 * （如 hero 空态）返回 undefined，按钮保持禁用。
 */
function currentSessionId(ctx) {
  try {
    var sessions = ctx.sessions
    if (sessions === null || sessions === undefined) return undefined
    if (typeof sessions.list?.getSnapshot === 'function') {
      var snap = sessions.list.getSnapshot()
      if (snap !== null && snap !== undefined) {
        var cur = snap.current
        if (typeof cur === 'string' && cur !== '') return cur
        if (cur !== null && typeof cur === 'object') {
          if (typeof cur.id === 'string' && cur.id !== '') return cur.id
          if (typeof cur.sessionId === 'string' && cur.sessionId !== '') return cur.sessionId
        }
        // 0.1.7+：retention 模型，mainView 持有计数 > 0 的即主视图会话
        var byId = snap.byId
        if (byId !== null && typeof byId === 'object') {
          var keys = Object.keys(byId)
          for (var i = 0; i < keys.length; i++) {
            var summary = byId[keys[i]]
            var retained = summary !== null && typeof summary === 'object' ? summary.retainedBy : undefined
            var mainView = retained !== null && typeof retained === 'object' ? retained.mainView : undefined
            if (typeof mainView === 'number' && mainView > 0) return keys[i]
          }
        }
      }
    }
    if (typeof sessions.selection?.getSnapshot === 'function') {
      var sel = sessions.selection.getSnapshot()
      if (sel !== null && typeof sel === 'object' && typeof sel.sessionId === 'string' && sel.sessionId !== '') {
        return sel.sessionId
      }
    }
  } catch (error) { /* 会话服务暂不可用：按无会话处理 */ }
  return undefined
}

/* ---- 宿主模型目录拉取（dsh >= 0.1.2-rc.1）----
 * 0.2.3-alpha.3 起目录迁到 models 命名空间：`remote.models.catalog()`
 * （settings controller 的 models/catalog）取代
 * `remote.session.modelCatalog()`；两者返回同一 RemoteResult 信封
 * （{ ok: true, value: { groups } }），groups 形状不变。因此先试新命名
 * 空间、缺失再回落到旧命名空间，覆盖 0.1.2-rc.1 ~ 0.3.x。
 * 访问必须走 ctx.get('remote.<ns>')：remote.<ns> 是独立的 cordis 服务
 * （宿主 gateway 按 remote.<name> 键注册各命名空间，ctx.remote 对象上没有
 * session 属性），未 inject 声明时的直接属性访问会被 cordis 代理以
 * cannot get property "session" without inject 拒绝（v0.1.4 即踩此坑，
 * 目录拉取从未生效）；而 ctx.get 对未提供的服务返回 undefined 不抛错。
 * 也不能把 remote.session 加进模块级 inject——更早的宿主没有该服务，
 * 静态声明会让 fiber 永久等待、整个插件不加载。
 * 返回 Promise<groups|null>：null = 服务缺失/拉取失败/空目录，调用方保持
 * 内置 DeepSeek 默认组。
 */
function fetchModelCatalog(ctx) {
  function attempt(namespace, method) {
    var service = typeof ctx.get === 'function' ? ctx.get('remote.' + namespace) : undefined
    if (service === null || service === undefined || typeof service[method] !== 'function') return null
    try {
      return Promise.resolve(service[method]())
    } catch (error) { return Promise.resolve(null) }
  }
  // models.catalog 优先（0.2.3-alpha.3+ 与 0.3.x）；旧宿主回落到 session.modelCatalog
  var request = attempt('models', 'catalog') || attempt('session', 'modelCatalog')
  if (request === null) return Promise.resolve(null)
  return request.then(function (res) {
    if (res && res.ok === true && res.value && Array.isArray(res.value.groups) && res.value.groups.length > 0) {
      return res.value.groups
    }
    return null
  }, function () { return null })
}

// 服务声明：ctx 上的服务属性（含 remote 下的嵌套命令空间）必须逐路径
// 列出，否则访问即抛错（cannot get property "remote.commands" without
// inject）。声明后 fiber 还会自动等这些服务就绪才跑 apply。
var inject = ['sessions', 'connection', 'remote', 'remote.commands']

// 测试钩子：仅当宿主显式开启 window.__SPARKLE_TEST__ 时暴露内部实现，
// 供兼容性测试套件在 Node 环境下直接验证线协议判定逻辑；生产环境不生效。
if (typeof window !== 'undefined' && window.__SPARKLE_TEST__) {
  window.__sparkleTest = {
    getExecuteModeSync: getExecuteModeSync,
    sparkleRequest: sparkleRequest,
    probeExecuteMode: probeExecuteMode,
    fetchModelCatalog: fetchModelCatalog,
    currentSessionId: currentSessionId,
    tryOfficialSetDraft: tryOfficialSetDraft,
    normalizeConfig: normalizeConfig,
    resetExecuteModeCache: function () { executeModeCache = null },
  }
}
module.exports = { apply: apply, inject: inject }
return module.exports
} });
