/**
 * 云帆 Work 前端（dsh 0.3.0-rc.1 client 插件；纯 JS、无打包；React 经 require 取得）
 * slot 组件里不能用 hooks（壳把 slot 当普通函数调用），有状态的部分写成 class 组件。
 */
window.__ModuleLoader__.load({
  id: "dsh-yunfan-brand",
  factory: (require) => {
    var module = { exports: {} };
    const React = require("react");
    const el = React.createElement;

    let gid = 0;

    // ============ 品牌标志（蓝色圆形 + 双帆 + 船身）============
    function Logo(size) {
      const id = "yfg" + (++gid);
      return el("svg", { width: size, height: size, viewBox: "0 0 48 48", className: "yf-mark", "aria-hidden": true },
        el("defs", null, el("linearGradient", { id, x1: 0, y1: 0, x2: 1, y2: 1 },
          el("stop", { offset: "0", stopColor: "#b9d9ff" }), el("stop", { offset: ".55", stopColor: "#528fff" }), el("stop", { offset: "1", stopColor: "#3c58de" }))),
        el("rect", { x: 1, y: 1, width: 46, height: 46, rx: 23, fill: `url(#${id})` }),
        el("path", { d: "M23.5 9.5C17.3 15.6 13.6 23.2 13 32.5h10.5z", fill: "#fff" }),
        el("path", { d: "M26 13c5.3 4.3 8.4 10.9 9 19.5h-9z", fill: "#fff", opacity: 0.78 }),
        el("path", { d: "M12.5 35.5h23c-1.6 2.6-4.6 4-8 4h-7c-3.4 0-6.4-1.4-8-4z", fill: "#fff" }));
    }
    const icon = (paths, size = 18) => el("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
      ...paths.map((d, i) => el("path", { key: i, d })));
    const I = {
      chat: ["M8 19H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-6l-4 3z","M8 11.5h.1m3.9 0h.1m3.9 0h.1"],
      grid: ["M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"],
      shelf: ["M3 4h4v16H3zM10 4v16M14 5l4-1 4 15-4 1z"],
      search: ["M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0zM16 16l5 5"],
      clock: ["M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2"],
      arrow: ["M5 19 18 6M6 6h12v12"],
      right: ["m9 6 6 6-6 6"],
      plus: ["M4 12h16M12 4v16"],
      doc: ["M7 3h7l4 4v14H7z", "M14 3v4h4", "M10 12h5", "M10 16h5"],
      book: ["M5 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H5z", "M19 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"],
      spark: ["M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z", "M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"],
      plane: ["M10.5 13.5L3 11l18-8-8 18-2.5-7.5z"],
      receipt: ["M6 3h12v18l-3-2-3 2-3-2-3 2z", "M9 8h6", "M9 12h6"],
      cal: ["M4 6h16v14H4z", "M8 3v4", "M16 3v4", "M4 10h16"],
      seal: ["M12 3a4 4 0 0 1 4 4c0 2-1.5 3-1.5 5h-5C9.5 10 8 9 8 7a4 4 0 0 1 4-4z", "M6 16h12v3H6z", "M5 21h14"],
      tag: ["M4 5h9l7 7-7 7H4z", "M8.5 9.5h.01"],
      ticket: ["M4 7h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z", "M13 7v12"],
      ext: ["M14 4h6v6", "M20 4l-9 9", "M18 14v6H4V6h6"],
      refresh: ["M20 11a8 8 0 1 0-2.3 5.7", "M20 5v6h-6"],
    };

    // ============ 首页场景入口 ============
    const CHIPS = [
      ["查制度","book","住宿标准是多少？","我去上海出差，住宿还是每晚 550 元吗？"],
      ["出差申请","plane","申请去深圳见客户","下周二到周四从北京飞深圳，拜访华南电子谈续约。按经济舱往返准备申请，给我 Excel 预算、Word 行程和给主管的说明。"],
      ["差旅报销","receipt","报销上海出差费用","帮我报上海那趟出差，酒店住了两晚，一共 1,180 元。"],
      ["查进度","clock","我的单子谁在批？","请查一下我正在审批的差旅单据，现在到谁了？"],
      ["费用分析","doc","哪些部门超预算？","请分析 2026 年第三季度各部门差旅实际支出、预算和差额。"],
      ["做汇报","spark","生成一页费用简报","把 2026 年第三季度差旅费做成给财务总监的一页 PPT，突出超支前三。"]
    ];
    // 只替换“整段就是这些字”的界面文字，不碰对话内容
    const TEXT = {
      "新会话": "新建任务",
      "自动化任务": "定时任务",
      "默认工作区": "我的工作区",
      "工作区": "最近任务",
      "描述你想要构建的内容, / 调用指令, @ 文件或对话": "试试说“帮我报销上周去上海的差旅费”",
      "发消息或创建任务, / 调用指令, @ 文件或对话": "试试说“帮我报销上周去上海的差旅费”",
    };
    const TEXT_RE = [[/^展开其余 (\d+) 个会话$/, "查看更多（$1）"]];

    const CSS = `
body{
  --yf-ink:#11172b;--yf-sub:#626b7f;--yf-faint:#80899b;--yf-line:#e7e9f0;--yf-hover:#f1f4fa;--yf-active:#eaf0ff;
  --yf-blue:#396ee6;--yf-paper:#fff;--yf-bg:#f8f9fc;--yf-solid:#10162c;--yf-inverse:white;
  --yf-shadow:0 2px 5px #131d3806,0 6px 18px #131d3805;
  font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;
}
body[data-ds-dark-theme]{
  --yf-ink:#f0f3fc;--yf-sub:#b6bdd0;--yf-faint:#98a2ba;--yf-line:#343948;--yf-hover:#303647;--yf-active:#273959;
  --yf-blue:#8ab1ff;--yf-paper:#202431;--yf-bg:#181b25;--yf-solid:#d7e3ff;--yf-inverse:#121a2f;
}
.yf-hide,[class*="_moreAnchor"],[class*="_headline"]:has(.yf-home) [class*="_titleGroup"]{display:none!important}
:is(.yf-home,.yf-rail,.yf-actions) button,.yf-id{
  color:inherit;background:none;border:0;padding:0;cursor:pointer;font:inherit;letter-spacing:normal;
  transition:background .16s,color .16s,box-shadow .16s,transform .16s
}
:is(.yf-page,.yf-home,.yf-rail,.yf-actions) button:focus-visible,.yf-id:focus-visible{outline:2px solid var(--yf-blue);outline-offset:2px}
.yf-mark{flex:none;filter:drop-shadow(0 3px 5px #3674e51c)}
/* 侧栏保留宿主的收起、抽屉、窗口拖动和账号菜单 */
[class*="_sidebarCol"]{background:var(--yf-paper)!important;border-right:1px solid var(--yf-line)!important}
[data-slot="sidebar"]>[class*="_root"]{background:var(--yf-paper)!important;color:var(--yf-ink);--rail:60px;--strip:0px}
[data-slot="sidebar"]>[class*="_root"]:has(>[class*="_topStrip"]){--strip:40px}
[data-slot="sidebar"]>[class*="_root"]:has([data-sidebar-scrollport]){
  position:relative;padding:6px 11px 10px calc(var(--rail) + 11px);
  background:linear-gradient(90deg,var(--yf-bg) calc(var(--rail) - 1px),var(--yf-line) var(--rail),var(--yf-paper) var(--rail))!important
}
[data-slot="sidebar"] [class*="_topStrip"]{margin-left:calc(-1 * var(--rail) - 11px)}
[data-sidebar-scrollport] [class*="_panelEntry"] [class*="_panelTrailing"],
[data-sidebar-scrollport] [class*="_panelUnpin"],[data-sidebar-scrollport] [class*="_projectRow"],
[data-slot="sidebar"] [class*="_brandMark"],[data-slot="sidebar"] [class*="_newSessionShortcut"]{display:none!important}
[data-slot="sidebar"] [class*="_logoRow"]:has(.yf-brand){height:62px;padding:0 0 0 7px}
.yf-brand{font-size:16px;font-weight:620;letter-spacing:0;color:var(--yf-ink)}
[data-slot="sidebar"] [class*="_newSessionRow"]:has([class*="_wide"]){margin:0 3px 9px}
[data-slot="sidebar"] button[class*="_newSession"]:has([class*="_wide"]){
  height:38px;border:none;border-radius:24px;background:var(--yf-solid)!important;color:var(--yf-inverse);box-shadow:0 2px 5px #0c14301c
}
[data-slot="sidebar"] button[class*="_newSession"]:hover{filter:brightness(1.35)}
[data-slot="sidebar"] [class*="_newSessionContent"]{gap:8px}
[data-slot="sidebar"] [class*="_newSessionContent"]:has([class*="_wide"]) svg{display:none}
[data-slot="sidebar"] [class*="_newSessionContent"]:has([class*="_wide"])::before{content:"+";font:400 18px/1 system-ui}
[data-sidebar-scrollport] [class*="_panelList"]{gap:3px;margin-bottom:10px}
[data-sidebar-scrollport] [class*="_panelList"]::before{content:"常用功能";font-size:12px;color:var(--yf-faint);padding:4px 8px 6px}
[data-sidebar-scrollport] button[class*="_panelRow"]{height:38px;padding:0 5px;gap:10px;border-radius:12px;color:var(--yf-ink);font-size:13px}
[data-sidebar-scrollport] [class*="_panelTitle"]{font-weight:480;font-size:13.5px}
[data-sidebar-scrollport] [class*="_panelGlyph"],.yf-symbol,.yf-ric{
  flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:8px;
  color:var(--tint,#3973dd);background:color-mix(in srgb,currentColor 11%,var(--yf-paper))
}
[data-sidebar-scrollport] [class*="_panelGlyph"] svg{width:15px;height:15px;color:inherit}
[data-sidebar-scrollport] [aria-label="资料库"],.yf-receipt{--tint:#db893b}
[data-sidebar-scrollport] [aria-label="技能"],.yf-doc{--tint:#8863e0}
[data-sidebar-scrollport] [aria-label="自动化任务"],.yf-spark{--tint:#199c84}
[data-sidebar-scrollport] [class*="_panelEntryActive"] button,[data-sidebar-scrollport] [aria-current="page"],[data-sidebar-scrollport] [aria-selected=true]{background:var(--yf-active)!important}
[data-sidebar-workspace-header]{border-top:1px solid var(--yf-line);margin:2px 5px 5px!important;padding:9px 0 0 3px!important;height:44px!important;width:auto!important}
[data-sidebar-workspace-header] [class*="_sectionLabel"]{font-size:12px;font-weight:400;color:var(--yf-faint)}
[data-sidebar-workspace-header] [class*="_headerActions"]{display:none}
[data-sidebar-scrollport] [class*="_sessionRow"]{height:36px;padding-left:6px;border-radius:10px}
[data-sidebar-scrollport] [class*="_sessionRow"] [class*="_slot"]:not(:has(svg,img)){display:none}
[data-sidebar-scrollport] [class*="_sessionRow"] [class*="_title"]{font-size:13px;color:var(--yf-ink)}
[data-sidebar-scrollport] [class*="_timestamp"]{font-size:11px;color:var(--yf-faint)}
.yf-rail,.yf-id{display:none}
[data-slot="sidebar"]>[class*="_root"]:has([data-sidebar-scrollport]) .yf-rail{
  display:flex;position:absolute;top:calc(17px + var(--strip));left:0;bottom:70px;width:var(--rail);
  align-items:center;flex-direction:column;gap:11px;overflow:auto;scrollbar-width:none;z-index:2;color:var(--yf-sub)
}
.yf-rail .yf-mark{margin-bottom:5px}
.yf-rail .yf-tool{width:37px;height:37px;flex:none;border-radius:50%;display:grid;place-items:center}

body:has([data-conversation-content]) .yf-rail .yf-chat:not(:hover){color:var(--yf-inverse);background:var(--yf-solid);box-shadow:0 3px 7px #0d19301a}
.yf-rule{height:1px;width:22px;background:var(--yf-line);flex:none}
[data-slot="sidebar"]>[class*="_root"]:has([data-sidebar-scrollport]) .yf-id{
  display:flex;width:100%;align-items:center;gap:10px;text-align:left;padding:16px 6px 9px;
  border-top:1px solid var(--yf-line);color:var(--yf-faint);min-width:0
}
.yf-id:hover .yf-idt b{color:var(--yf-blue)}
.yf-av{display:grid;place-items:center;width:33px;height:33px;border-radius:50%;position:relative;color:#365caa;background:#e3ebff;font-size:14px;font-weight:600}
.yf-av i{position:absolute;bottom:-1px;right:-1px;width:10px;height:10px;border-radius:50%;background:#32bc8b;border:2px solid var(--yf-paper)}
.yf-idt{display:grid;flex:1;min-width:0;line-height:1.55;font-size:12px}
.yf-idt b,.yf-idt span,.yf-detail{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.yf-idt b{font-size:14px;color:var(--yf-ink);font-weight:550}
[data-slot="sidebar"]:has([data-sidebar-scrollport]) [class*="_triggerRow"]{
  /* 旧版热更新后宿主可能保留上一版写入的内联坐标。 */
  position:absolute!important;inset:auto 12px 17px auto!important;width:42px!important;height:38px!important;z-index:2;padding:0;margin:0
}
[data-slot="sidebar"]:has([data-sidebar-scrollport]) [data-slot="settings.launcher"] button[aria-label="账号菜单"]{
  width:38px;height:38px;padding:0;display:grid;place-items:center;border-radius:50%;color:var(--yf-sub)
}
[data-slot="sidebar"]:has([data-sidebar-scrollport]) [data-slot="settings.launcher"] button[aria-label="账号菜单"]>*{display:none}
[data-slot="sidebar"]:has([data-sidebar-scrollport]) [data-slot="settings.launcher"] button[aria-label="账号菜单"]::before{
  content:"";width:20px;height:20px;background:currentColor;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.6' stroke-linejoin='round'%3E%3Cpath d='m10 2h4l.7 2.5 2 .97 2.5-.7 2 3.5-1.8 2v3.5l1.8 2-2 3.5-2.5-.7-2 .97L14 22h-4l-.7-2.5-2-.97-2.5.7-2-3.5 1.8-2v-3.5l-1.8-2 2-3.5 2.5.7 2-.97z'/%3E%3Ccircle cx='12' cy='12' r='3.5'/%3E%3C/svg%3E") center/contain no-repeat
}

/* 仅在空白对话中显示工作台；消息、审批和文件选择仍走原生视图 */
.yf-bar{display:none}
[data-phase="hero"]{container:yf-main / inline-size}
[data-phase="hero"] header:has(.yf-bar){
  grid-template-columns:minmax(0,1fr) 28px;align-items:center;gap:12px;
  padding:0 21px 0 23px;min-height:66px;background:var(--yf-paper)
}
[data-phase="hero"] [data-conversation-header-leading]:has(.yf-bar){padding-left:var(--dsh-frame-leading-clearance,0px);-webkit-app-region:drag}
[data-phase="hero"] .yf-bar{display:flex;align-items:center;gap:9px;width:100%;color:var(--yf-ink)}
.yf-bar strong{font-size:16px;font-weight:640;white-space:nowrap}
.yf-bar>span{font-size:11px;line-height:18px;padding:0 5px;border-radius:6px;color:var(--yf-sub);border:1px solid var(--yf-line);background:var(--yf-bg)}
.yf-actions{margin-left:auto;display:flex;gap:10px;-webkit-app-region:no-drag}
.yf-actions button,.yf-shortcuts button{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:99px;
  border:1px solid var(--yf-line);background:var(--yf-paper);padding:0 14px;
  height:34px;font-size:13px;white-space:nowrap;box-shadow:var(--yf-shadow)
}
.yf-actions button:last-child{background:var(--yf-solid);color:var(--yf-inverse);border-color:transparent}
.yf-actions button:hover,.yf-shortcuts button:hover,.yf-cards>.yf-progress:hover{transform:translateY(-2px);box-shadow:0 6px 16px #26396515}
[data-content-phase="hero"]:has(.yf-home){
  margin:0 16px 14px;border-radius:19px;background:linear-gradient(165deg,var(--yf-bg) 65%,color-mix(in srgb,var(--yf-bg) 94%,#91acdf));
  --dsh-composer-card-max-width:770px;--dsh-composer-side-clearance:20px
}
[data-content-phase="hero"]:has(.yf-home) [data-conversation-scroll]{justify-content:flex-start;scrollbar-gutter:auto}
[data-content-phase="hero"]:has(.yf-home) [data-composer-seat]{flex:1 0 auto}
[data-content-phase="hero"] [class*="_composerHero"]:has(.yf-home){flex:1 0 auto;gap:0;padding:0 0 18px;width:min(810px,100%);min-width:0}
[class*="_composerHero"]>[class*="_root"]:has(.yf-home){flex:1 0 auto;height:auto;padding:26px 32px}
[class*="_composerHero"] [class*="_stack"]:has(.yf-home){gap:0;max-width:710px}
[class*="_fishHitbox"]:has(.yf-home){width:100%;cursor:default}
.yf-home{display:block;width:100%;line-height:1.5;font-weight:400;color:var(--yf-ink);font-size:14px;letter-spacing:normal}
.yf-welcome{display:flex;flex-direction:column;align-items:center;margin-bottom:clamp(35px,7vh,78px);text-align:center}
.yf-welcome strong{margin:18px 0 7px;font-size:clamp(25px,2.3vw,31px);line-height:1.35;letter-spacing:-.5px;font-weight:600}
.yf-welcome>span{color:var(--yf-sub);font-size:15px}

[data-slot="sidebar"]>[class*="_root"]{--rail:0px;background:var(--yf-bg)!important}
[data-slot="sidebar"] [class*="_brandMark"]{display:flex!important;height:34px;overflow:visible}
[data-slot="sidebar"] [class*="_panelList"]{display:none}
[data-slot="sidebar"] button[class*="_newSession"]:has([class*="_wide"]){background:#2058d3!important;border-radius:11px;height:44px}
[data-slot="sidebar"] .yf-brand{font-size:19px;font-weight:680}
[data-slot="sidebar"] .yf-id{display:flex;align-items:center;gap:10px;text-align:left;padding:10px 0 10px 9px;width:100%}
[data-slot="sidebar"] [class*="_triggerRow"]:has(.yf-id){position:static!important;width:100%!important;height:auto!important}
[data-content-phase="hero"]:has(.yf-home){background:var(--yf-paper);margin:0 auto;width:100%;--dsh-composer-card-max-width:784px}
[data-phase="hero"] header:has(.yf-bar){border-bottom:1px solid var(--yf-line);min-height:68px}
[data-content-phase="hero"]:has(.yf-home) [data-conversation-scroll]{justify-content:center}
[class*="_composerHero"] > [class*="_root"]:has(.yf-home){padding:24px 16px;flex:0 1 auto}
[class*="_composerHero"] [class*="_stack"]:has(.yf-home){max-width:780px;width:100%}
.yf-welcome{flex-direction:row;justify-content:flex-start;gap:14px;text-align:left;margin:0 0 28px}
.yf-welcome strong{font-size:clamp(21px,3vw,33px);margin:0;color:var(--yf-ink)}
.yf-welcome svg{width:49px;height:49px}
.yf-home>strong{display:block;font-size:15px;margin:15px 0 11px}
.yf-home .tasks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin-bottom:8px}
.yf-home .tasks button{background:var(--yf-paper);border:1px solid var(--yf-line);border-radius:14px;display:grid;grid-template-columns:auto 1fr;align-items:center;gap:7px 10px;text-align:left;padding:15px;min-width:0;font-size:16px}
.yf-home .tasks button:hover{box-shadow:0 4px 15px #1957bb0c;border-color:#91b3f3;transform:translateY(-1px)}
.yf-home .tasks small{grid-column:1/-1;color:var(--yf-sub);font-size:13px}
.yf-home .tasks .yf-symbol{width:32px;height:32px;border-radius:10px}
.yf-home .tasks button:nth-child(2) .yf-symbol{--tint:#148370}
.yf-home .tasks button:nth-child(3) .yf-symbol{--tint:#8061ce}
.yf-home .tasks button:nth-child(4) .yf-symbol{--tint:#1486b5}
.yf-home .tasks button:nth-child(5) .yf-symbol{--tint:#c16d17}
.yf-home .tasks button:nth-child(6) .yf-symbol{--tint:#c04a69}
.yf-home .yf-reload{font-size:14px;color:var(--yf-blue)}
.yf-bar strong{font-size:18px}
@container yf-main (max-width:620px){.yf-home .tasks{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.yf-home .tasks button{padding:10px;font-size:14px}.yf-welcome{margin-bottom:16px}.yf-welcome svg{width:30px;height:30px}.yf-home .tasks small{font-size:12px}}
@container yf-main (max-width:400px){.yf-home .tasks small{display:none}.yf-home .tasks button{padding:9px 5px;gap:5px}.yf-home .tasks .yf-symbol{width:24px;height:24px}}
@media(max-height:660px){.yf-welcome{margin-bottom:10px}.yf-home .tasks button{padding:9px}.yf-home .tasks{gap:7px}}

.yf-check{color:var(--yf-ink);background:var(--yf-paper);border:1px solid var(--yf-line);border-radius:16px;padding:12px 16px;line-height:1.6;font-size:13px;min-width:0;box-shadow:var(--yf-shadow);width:100%;box-sizing:border-box;max-height:39vh;overflow:auto;font-variant-numeric:tabular-nums}
.yf-check-head{display:flex;align-items:center;flex-wrap:wrap;gap:5px 14px;font-size:15px}
.yf-check-head span{font-size:12px;color:var(--yf-sub);margin-left:auto}
.yf-check-head strong{color:var(--yf-blue);font-size:18px}
.yf-check summary{cursor:pointer;color:var(--yf-blue);font-weight:550;margin-top:5px}
.yf-check p{margin:4px 0}
.yf-alert{border-left:3px solid #e39936;padding:3px 9px;margin:5px 0;background:color-mix(in srgb,#efa52b 10%,var(--yf-paper))}
.yf-check .yf-retry{border:1px solid #2452be;background:#2452be;color:white;font:inherit;font-weight:600;border-radius:9px;padding:8px 14px;cursor:pointer;white-space:nowrap}
.yf-check .yf-retry:hover{background:#184299}
.yf-check .yf-retry:disabled{opacity:.55;cursor:wait}
.yf-check .yf-retry:focus-visible{outline:3px solid #81abff;outline-offset:3px}
.yf-retry-row{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:8px 0}
.yf-approved-note{border-left:3px solid #189369;background:color-mix(in srgb,#189369 9%,var(--yf-paper));padding:6px 9px;margin:6px 0}
.yf-check table{width:100%;text-align:left;margin:7px 0;border-collapse:collapse}
.yf-check td,.yf-check th{padding:4px 7px;border-bottom:1px solid var(--yf-line);white-space:nowrap}
.yf-check tr>:last-child{text-align:right}
.yf-check-scroll{overflow:auto}
.yf-files{display:flex;flex-wrap:wrap;gap:8px;margin:7px 0}
.yf-files a{color:var(--yf-blue);background:var(--yf-soft,#f2f6ff);padding:4px 9px;border-radius:6px;font-weight:550}
.yf-trip-bill{display:flex;flex-wrap:wrap;gap:4px 20px;margin:5px 0;font-variant-numeric:tabular-nums}
.yf-check pre{font:12px/1.5 monospace;white-space:pre-wrap}
@media(prefers-reduced-motion:reduce){.yf-home .tasks button:hover{transform:none}}
`;
    function ensureStyles() {
      if (document.getElementById("yunfan-brand-style")) return;
      const s = document.createElement("style"); s.id = "yunfan-brand-style"; s.textContent = CSS; document.head.appendChild(s);
    }
    const api = (p) => fetch("/api/yunfan" + p, { credentials: "same-origin" }).then((r) => r.json()).catch(() => ({ ok: false }));
    function SidebarMark(){return Logo(26)}
    function SidebarName(){return el("span",{className:"yf-brand"},"云帆 Work")}
    function HeroMark(){return el(Home)}
    function Header(){return el("div",{className:"yf-bar"},el("strong",null,"工作首页"),el("span",null,"课堂模拟 · 提交需本人授权"))}
    // 快捷入口仅填入草稿，发送和后续确认都交给宿主处理。
    const inputs=new WeakMap();
    const yuan=n=>n.toLocaleString("zh-CN",{maximumFractionDigits:2});
    class ExpenseReview extends React.Component{
      state={card:null,locked:false,tip:""};
      rehearse=(event)=>{
        if(!event.isTrusted||this.state.locked||!this.state.card?.retryText)return;
        const actions=this.props.actions;
        const ed=event.currentTarget.closest('[data-content-phase]')?.querySelector('[data-composer-seat] [contenteditable="true"], [contenteditable="true"][role="textbox"], textarea');
        if(!actions||!ed||ed.disabled||(ed.value??ed.innerText??"").trim()){
          this.setState({tip:"请先保留或清空输入框中的草稿，再试一次。"});return;
        }
        const text=this.state.card.retryText;
        this.setState({locked:true,tip:"正在核对原单。弹窗出现后请点「拒绝」。"});
        actions.setDraft(text);
        requestAnimationFrame(()=>{
          if(!this.alive)return;
          if((ed.value??ed.innerText??"").trim()!==text||this.state.card?.retryText!==text){
            this.setState({locked:false,tip:"请核实输入框中的演练信息，未自动发送。"});return;
          }
          actions.submit();
          this.unlock=setTimeout(()=>{if(this.alive){this.setState({locked:false,tip:""});this.load()}},4800);
        });
      };
      componentDidMount(){
        this.alive=true;this.load();
        this.timer=setInterval(()=>{if(!document.hidden)this.load()},5000);
        window.addEventListener('focus',this.load);
      }
      componentWillUnmount(){
        this.alive=false;
        clearInterval(this.timer);clearTimeout(this.unlock);
        window.removeEventListener('focus',this.load);
      }
      load=async()=>{
        if(this.busy||!this.props.id)return;
        this.busy=true;
        try{
          const result=await api('/review?ui=travel-v4&session='+encodeURIComponent(this.props.id));
          if(this.alive)this.setState({card:result});
        }finally{this.busy=false}
      }
      files(f){
        if(!f)return null;
        return el("div",{className:"yf-files"},...Object.entries(f).map(([kind,name])=>el("a",{key:kind,
          href:"/api/yunfan/trip-file?"+new URLSearchParams({session:this.props.id,kind,file:name}),
          download:name,title:name},kind==="xlsx"?"下载 Excel 预算":"下载 Word 行程")),
          !f.xlsx||!f.docx?el("span",null,"文件不全时请发送「重新生成文件」，不会重新申请。"):null);
      }
      trip(c){
        const t=c.body.data;
        const status=({rejected:"已拒绝 · 未提交",cancelled:"已取消 · 未提交","allowed-once":"需核对结果"})[c.outcome]||(c.active?"待本人核对 · 未提交":"未提交");
        return el("section",{className:"yf-check","aria-label":"出差申请核对",key:c.version},
          el("div",{className:"yf-check-head"},el("b",null,c.origin+" ⇄ "+c.city+" · 出差申请"),el("strong",null,"预算 "+yuan(c.total)+" 元"),el("span",null,status)),
          c.dateWarning?el("div",{className:"yf-alert",role:"status"},"首批草稿把行程提前了一周。已更正，请使用下方新版文件。"):null,
          el("p",null,el("b",null,c.from+" 至 "+c.to+" · "+(t.nights+1)+" 天 "+t.nights+" 晚"),"　"+c.who+"　"+t.purpose),
          el("div",{className:"yf-trip-bill"},el("span",null,(t.transport_mode==="飞机"?"经济舱":"高铁")+"往返 "+yuan(c.fare)+" × 2"),
            el("span",null,"住宿 "+yuan(t.lodging_per_night)+" × "+t.nights+" 晚"),el("span",null,"市内交通 "+yuan(c.local)+" × "+(t.nights+1)+" 天")),
          el("p",null,"预计审批　"+c.approvers),
          this.files(c.files),
          el("p",null,c.notice||(c.active&&!c.outcome?"以上为预算，尚未订票。核对无误且愿意试交时发送「确认提交出差申请」，再由本人授权。":"请先核实当前状态。如需重新核对，发送「重新列出出差预算」。")),
          el("details",null,el("summary",null,"查看预算依据、主管说明和完整参数"),
            el("p",null,c.basis),c.brief?el("p",null,c.brief):null,el("pre",null,JSON.stringify(c.body,null,2))));
      }
      render(){
        const c=this.state.card;
        if(c?.withdrawalMessage)return el("div",{className:"yf-check",role:"status"},c.withdrawalMessage);
        if(c?.withdrawn)return el("section",{className:"yf-check",role:"status"},
          el("div",{className:"yf-check-head"},el("b",null,c.no),el("strong",null,"已撤回")),
          el("p",null,"课堂 OA 本人列表与详情均已核实。原审批流程已终止。"));
        if(c?.ok&&c.kind==="withdrawal")return el("section",{className:"yf-check","aria-label":"撤回核对"},
          el("div",{className:"yf-check-head"},el("b",null,"撤回"+c.label+" · "+c.no),el("strong",null,yuan(c.total)+" 元"),el("span",null,"审批中 · 尚未撤回")),
          el("p",null,[c.who,c.city,c.dates,c.current?"当前审批人 "+c.current:""].filter(Boolean).join("　")),
          el("p",null,"撤回原因　"+c.body.reason),
          el("div",{className:"yf-alert",role:"status"},c.notice||(c.active&&!c.outcome?"撤回会终止这张单的审批。核对无误后发送「确认撤回」，再由本人授权。":
            (c.outcome==="rejected"?"本人已拒绝，未发出撤回请求。":"本次未撤回。")+"如需再次核对，请发送「重新核对撤回」。")),
          el("details",null,el("summary",null,"查看完整参数"),el("pre",null,JSON.stringify(c.body,null,2))));
        if(c?.ok&&c.kind==="trip")return this.trip(c);
        if(!c?.ok){
          if(c?.existing)return el('section',{className:'yf-check'},el('b',null,c.city+'已存在重叠行程，本轮未提交新申请。'),
            ...c.existing.map(x=>el('p',{key:x.no},[x.no,x.dates,x.status,yuan(x.total)+' 元'].join('　'))));
          if(c?.pending)return el('div',{className:'yf-check'},'正在等待本人授权或核实结果，请勿重复操作。');
          const r=c?.receipt;
          if(r?.kind==='receipt')return el("section",{className:"yf-check",role:"status"},
            el("div",{className:"yf-check-head"},el("b",null,"课堂 OA · "+r.no),el("strong",null,yuan(r.total)+" 元"),el("span",null,r.status)),
            r.status==='审批中'?el("p",null,"已受理，当前审批人　"+(r.approver||"待 OA 更新")):null,
            r.reason?el("p",null,"驳回原因　"+r.reason):null,
            r.chain?el("p",null,r.chain):null,
            r.brief?el("p",null,"给主管的说明　"+r.brief):null,
            this.files(r.files),
            el("p",null,"已核对本人列表和单据详情。可在 OA「我发起的」中核实。"));
          if(r?.kind==='blocked')return el('section',{className:'yf-check'},el('b',null,'OA 校验未通过，单据未生成。'),
            ...r.rules.map((x,i)=>el("p",{key:i},[x.rule,x.title,x.field,x.detail,x.basis,x.fix].filter(Boolean).join("　"))));
          if(r?.kind==='unknown')return el('div',{className:'yf-check',role:'alert'},'结果待核实，已暂停重复提交。请查看课堂 OA「我发起的」。');
          if(c?.invalid)return el('section',{className:'yf-check',role:'alert'},
            el('b',null,'明细需重新核对，未提交。'),
            ...(c.warnings||[]).map((text,i)=>el('p',{key:i},text)),
            el('div',null,c.invalid.join('、')));
          if(c?.offline)return el('div',{className:'yf-check'},'暂时无法复核 OA 状态。请勿重复提交。');
          return null;
        }
        const delta=Number.isFinite(c.stated)?Math.round((c.total-c.stated)*100)/100:0;
        const status=c.live&&c.outcome==='allowed-once'?'请先查单':({rejected:'已拒绝 · 未提交',cancelled:'已取消 · 未提交',unavailable:'未获授权 · 未提交','allowed-once':'上次允许 · 未提交'})[c.outcome]||(c.live&&c.active?'待本人核对 · 未提交':'未提交');
        const detail=c.body.data;
        return el("section",{className:"yf-check","aria-label":"差旅报销核对",key:c.version},
          el("div",{className:"yf-check-head"},el("b",null,c.city+"差旅报销 · "+c.count+" 笔"),el("strong",null,"合计 "+yuan(c.total)+" 元"),el("span",null,status)),
          delta&&!c.live?el("div",{className:"yf-alert",role:"status"},"复算结果与历史回复 "+yuan(c.stated)+" 元相差 "+yuan(Math.abs(delta))+" 元。请以本次逐笔明细为准。"):null,
          el("div",null,Object.entries(c.byType).map(([k,v])=>k+" "+yuan(v)+" 元").join("　＋　")),
          c.outcome==="rejected"?el("div",{className:"yf-approved-note",role:"status"},"已拒绝，草稿已保留。如需继续，请发送「请重新列出刚才的明细给我核对。」"):null,
          c.live&&c.active&&!c.outcome?el("div",{className:"yf-approved-note",role:"status"},
            el("div",null,"原单　"+detail.trip_no+"　"+c.from+" 至 "+c.to),
            el("div",null,"预计审批　"+c.approvers),
            el("div",null,"本次可正式提交课堂 OA。核对无误且愿意试交时，发送「确认提交」，再由本人决定是否允许一次。")):null,
          c.live&&!c.active&&!['allowed-once','rejected'].includes(c.outcome)?el('div',null,'本次未提交。请发送「请重新列出刚才的明细给我核对。」'):null,
          c.retryText?el("div",{className:"yf-retry-row"},
            el("span",null,c.outcome==="allowed-once"?"上次记录为「允许一次」。仅演练，未写入 OA。":"上次未完成拒绝演练。","弹窗请点「拒绝」，不要按回车。"),
            el("button",{type:"button",className:"yf-retry",disabled:this.state.locked,onClick:this.rehearse},"重新演练拒绝")
          ):null,
          (this.state.tip||c.notice)?el("div",{role:"status"},this.state.tip||c.notice):null,
          el("details",{key:c.version,open:c.live&&c.active?true:undefined},el("summary",null,"查看逐笔明细和预计审批人"),
            el("div",{className:"yf-check-scroll"},
              el("p",null,c.who+"　"+detail.trip_no+"　"+c.from+" 至 "+c.to),
              el("p",null,c.purpose),
              el("table",null,el("thead",null,el("tr",null,["日期","类型","票号","金额（元）"].map(x=>el("th",{key:x},x)))),
                el("tbody",null,detail.items.map(x=>el("tr",{key:x.invoice_no},
                  el("td",null,x.date),el("td",null,x.type+(x.nights?' · '+x.nights+' 晚':'')),el("td",null,x.invoice_no),el("td",null,yuan(x.amount)))))),
              el("p",null,"抬头　"+detail.items[0].invoice_title),
              el("p",null,"预计审批　"+c.approvers),
              el("p",null,"报销说明选填。凭证交付情况未核实。"),
              el("details",null,el("summary",null,"查看完整参数"),el("pre",null,JSON.stringify(c.body,null,2)))
            )
          )
        );
      }
    }
    function DraftSlot({inputActions,sessionId}) {
      return el(React.Fragment,null,
        el("span", {hidden:true,"data-yf-input":"",ref:node=>{if(node&&inputActions)inputs.set(node,inputActions)}}),
        sessionId?el(ExpenseReview,{key:sessionId,id:sessionId,actions:inputActions}):null);
    }
    function fillComposer(button,text) {
      const home=button.closest('[data-content-phase="hero"]');
      const ed=home?.querySelector('[data-composer-seat] [contenteditable="true"], [contenteditable="true"][role="textbox"], textarea');
      if(!ed||ed.disabled)return false;
      const actions=inputs.get(home.querySelector('[data-yf-input]'));
      const existing=String(ed.value??ed.innerText??'').trim();
      if(existing===text){ed.focus();return true}
      if(actions) {
        if(!existing||CHIPS.some(c=>c[3]===existing))actions.setDraft(text);
        else if(!actions.insertText(" "+text,actions.captureInsertion()))return false;
        actions.persistDraft?.();
        ed.focus();
        return true;
      }
      if(existing)return false;
      ed.focus();
      const data=new DataTransfer();
      data.setData("text/plain",text);
      ed.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
      return (ed.value??ed.innerText??'').includes(text);
    }

    class Connected extends React.Component {
      state = {me:null,error:false};
      componentDidMount(){this.load(); window.addEventListener("focus",this.load)}
      componentWillUnmount(){window.removeEventListener("focus",this.load)}
      load=async()=>{const r=await api("/me");this.setState({me:r.ok?r.me:null,error:!r.ok})}
    }
    class Home extends Connected {
      render(){
        const {me,error}=this.state;
        return el("span",{className:"yf-home"},
          el("span",{className:"yf-welcome"},Logo(50),
            el("strong",{role:"heading","aria-level":1},(me?.姓名||"你好")+"，今天想办什么事？")),
          error?el("button",{className:"yf-reload",onClick:this.load},"重新连接 OA"):null,
          el("strong",null,"常用任务"),
          el("span",{className:"tasks"},CHIPS.map(([title,ic,desc,text])=>el("button",{type:"button",key:ic,title:text,onClick:e=>this.setState({copy:fillComposer(e.currentTarget,text)?"":text})},
            el("span",{className:"yf-symbol"},icon(I[ic],18)),el("b",null,title),el("small",null,desc)))),
          this.state.copy?el("span",{style:{display:"block",userSelect:"text",paddingTop:6}},"可复制到下方输入框　"+this.state.copy):null);
      }
    }
    class Identity extends Connected{
      render(){const m=this.state.me;
        return el("button",{type:"button",className:"yf-id",onClick:this.load,title:"重新连接 OA"},
          el("span",{className:"yf-av"},m?.姓名?.slice(-1)||"云",m?el("i"):null),
          el("span",{className:"yf-idt"},el("b",null,m?.姓名||"云帆员工"),el("span",null,m?[m.部门,m.职级].join(" · "):this.state.error?"重新连接 OA":"正在连接 OA…")))}
    }
    function IdentitySlot(){return el(Identity)}

    // ============ 文字与杂项 ============
    function retext(root) {
      for (const scope of root.querySelectorAll('[data-slot="sidebar.session.action"], [data-sidebar-workspace-header], [class*="_panelTitle"], [class*="_sessionOverflowButton"], [class*="_workspaceLabel"], [data-composer-placeholder]')) {
        const w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) {
          const v = n.nodeValue.trim();
          if (!v) continue;
          if (Object.hasOwn(TEXT, v)) { n.nodeValue = n.nodeValue.replace(v, TEXT[v]); continue; }
          for (const [re, to] of TEXT_RE) if (re.test(v)) n.nodeValue = n.nodeValue.replace(v, v.replace(re, to));
        }
      }
      root.querySelectorAll("[placeholder],[data-placeholder],[aria-placeholder]").forEach((e) => ["placeholder", "data-placeholder", "aria-placeholder"].forEach((a) => {
        const v = e.getAttribute(a); if (v && Object.hasOwn(TEXT, v)) e.setAttribute(a, TEXT[v]);
      }));
      root.querySelectorAll('[class*="_panelTitle"]').forEach((t) => { if (["插件", "更多"].includes(t.textContent.trim())) { const r = t.closest('[class*="_panelEntry"]') || t.closest("button"); if (r) r.classList.add("yf-hide"); } });
      root.querySelectorAll('[class*="_sessionRow"]').forEach((r) => { const t = r.querySelector('[class*="_title"]'); r.classList.toggle("yf-hide", !!t && ["新建任务", "新会话"].includes(t.textContent.trim())); });
      root.querySelectorAll('[class*="_heroWorkspaceRow"] [class*="_seatLabel"]').forEach((t) => { const a = t.closest('[class*="_menuAnchor"]'); if (a) a.classList.add("yf-hide"); });
      if (document.title !== "云帆 Work") document.title = "云帆 Work";
    }
    let observer = null;
    function startRetext() {
      if (observer || typeof MutationObserver === "undefined") return;
      let pending = false;
      const run = () => { pending = false; try { retext(document.body); } catch {} };
      observer = new MutationObserver(() => { if (!pending) { pending = true; requestAnimationFrame(run); } });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "data-placeholder", "aria-placeholder"] });
      run();
    }

    const inject = ["slots"];
    function apply(ctx) {
      ensureStyles(); startRetext();
      const safe = (fn) => { try { fn(); } catch (e) { console.warn("[yunfan-brand]", e); } };
      const reg = (slot, spec, C) => safe(() => ctx.slots.inject(slot, () => ctx.slots.register(Object.assign({ name: slot }, spec), C)));
      reg("sidebar.brand.mark", {}, SidebarMark);
      reg("sidebar.brand.name", {}, SidebarName);
      reg("conversation.hero.brand.mark", {}, HeroMark);
      reg("conversation.header.leading", {}, Header);
      reg("conversation.input.dock", {id:"yunfan-draft",order:90}, DraftSlot);
      reg("sidebar.footer.action", { id: "yunfan-identity", order: 1 }, IdentitySlot);
      ctx.effect && ctx.effect(() => () => { if (observer) { observer.disconnect(); observer = null; } document.getElementById("yunfan-brand-style")?.remove(); }, "yunfan-brand: retext");
    }
    module.exports.apply = apply; module.exports.inject = inject;
    return module.exports;
  },
});
