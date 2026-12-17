(function () {
  var COOKIE_NAME = "checkin_skin";
  var SKINS = [
    /* ---------- 7 Light Skins ---------- */
    {
      id: "editorial",
      mode: "light",
      name: "温润纸感",
      subtitle: "编辑风",
      desc: "暖白纸感 + 墨黑排版 + 朱砂点缀",
      themeColor: "#F6F3EC",
      swatches: ["#F6F3EC", "#1A1816", "#D94F2A", "#1E8E5A"],
      canvas: {
        start: "#2E6F95", end: "#D94F2A", single: "#D9951A", bar: "#2E6F95",
        grid: "rgba(26, 24, 22, 0.11)", text: "#6C655B",
        shade: "rgba(26, 24, 22, 0.05)", select: "rgba(217, 79, 42, 0.12)",
      },
    },
    {
      id: "nordic",
      mode: "light",
      name: "北欧清透",
      subtitle: "玻璃风",
      desc: "雾蓝渐变 + 磨砂白卡 + 钴蓝靛紫",
      themeColor: "#EEF2F8",
      swatches: ["#EEF2F8", "#2563EB", "#7C3AED", "#059669"],
      canvas: {
        start: "#2563EB", end: "#7C3AED", single: "#D97706", bar: "#3B82F6",
        grid: "rgba(15, 23, 42, 0.10)", text: "#64748B",
        shade: "rgba(15, 23, 42, 0.04)", select: "rgba(37, 99, 235, 0.12)",
      },
    },
    {
      id: "matcha",
      mode: "light",
      name: "京都抹茶",
      subtitle: "茶室浅绿",
      desc: "宣纸竹青底 + 宇治抹茶 + 暖茶褐",
      themeColor: "#F2F5EE",
      swatches: ["#F2F5EE", "#2F7A4D", "#2B6E7D", "#B97A18"],
      canvas: {
        start: "#2B6E7D", end: "#2F7A4D", single: "#C5861A", bar: "#2F7A4D",
        grid: "rgba(31, 46, 35, 0.10)", text: "#5B6D5F",
        shade: "rgba(31, 46, 35, 0.04)", select: "rgba(47, 122, 77, 0.13)",
      },
    },
    {
      id: "sakura",
      mode: "light",
      name: "落樱和纸",
      subtitle: "樱雾柔粉",
      desc: "樱雾粉白底 + 绯樱红 + 梅紫点缀",
      themeColor: "#FDF5F7",
      swatches: ["#FDF5F7", "#D64572", "#7B5CD6", "#1E8E68"],
      canvas: {
        start: "#7B5CD6", end: "#D64572", single: "#D48216", bar: "#D64572",
        grid: "rgba(56, 26, 39, 0.10)", text: "#7D5B69",
        shade: "rgba(214, 69, 114, 0.04)", select: "rgba(214, 69, 114, 0.13)",
      },
    },
    {
      id: "latte",
      mode: "light",
      name: "焦糖拿铁",
      subtitle: "暖咖烘焙",
      desc: "燕麦奶咖底 + 烘焙焦糖 + 浓缩棕",
      themeColor: "#F7F1E8",
      swatches: ["#F7F1E8", "#B85A1E", "#3E6B7E", "#3B7D54"],
      canvas: {
        start: "#3E6B7E", end: "#B85A1E", single: "#C98512", bar: "#B85A1E",
        grid: "rgba(47, 34, 24, 0.10)", text: "#786454",
        shade: "rgba(47, 34, 24, 0.04)", select: "rgba(184, 90, 30, 0.13)",
      },
    },
    {
      id: "mint",
      mode: "light",
      name: "薄荷海盐",
      subtitle: "冰川清凉",
      desc: "冰川薄荷底 + 海盐青 + 晴空湖蓝",
      themeColor: "#EDF7F6",
      swatches: ["#EDF7F6", "#0D8A7B", "#0284C7", "#CA8A04"],
      canvas: {
        start: "#0284C7", end: "#0D8A7B", single: "#CA8A04", bar: "#0D8A7B",
        grid: "rgba(15, 45, 43, 0.10)", text: "#4F706D",
        shade: "rgba(13, 138, 123, 0.04)", select: "rgba(13, 138, 123, 0.13)",
      },
    },
    {
      id: "lavender",
      mode: "light",
      name: "莫奈丁香",
      subtitle: "柔雾紫调",
      desc: "淡紫雾霭底 + 薰衣草紫 + 鸢尾蓝",
      themeColor: "#F4F1FA",
      swatches: ["#F4F1FA", "#7348D8", "#3B6FE0", "#1E8E62"],
      canvas: {
        start: "#3B6FE0", end: "#7348D8", single: "#CA8214", bar: "#7348D8",
        grid: "rgba(37, 26, 66, 0.10)", text: "#695E84",
        shade: "rgba(115, 72, 216, 0.04)", select: "rgba(115, 72, 216, 0.13)",
      },
    },
    {
      id: "eink",
      mode: "light",
      name: "墨水屏",
      subtitle: "E-Ink 极简",
      desc: "Kindle 纸白 + 炭黑墨水 + 零炫光护眼",
      themeColor: "#F7F7F5",
      swatches: ["#F7F7F5", "#141414", "#555555", "#2E7D52"],
      canvas: {
        start: "#525252", end: "#141414", single: "#9A6700", bar: "#262626",
        grid: "rgba(20, 20, 20, 0.11)", text: "#5C5C5C",
        shade: "rgba(20, 20, 20, 0.04)", select: "rgba(20, 20, 20, 0.10)",
      },
    },
    {
      id: "porcelain",
      mode: "light",
      name: "青花瓷白",
      subtitle: "典雅中式",
      desc: "釉白瓷底 + 景德镇青花蓝 + 淡青瓷灰",
      themeColor: "#F3F6FB",
      swatches: ["#F3F6FB", "#1B4DB8", "#0E7490", "#1F8A5B"],
      canvas: {
        start: "#0E7490", end: "#1B4DB8", single: "#C58214", bar: "#1B4DB8",
        grid: "rgba(21, 38, 74, 0.10)", text: "#586A8C",
        shade: "rgba(27, 77, 184, 0.04)", select: "rgba(27, 77, 184, 0.12)",
      },
    },
    {
      id: "apricot",
      mode: "light",
      name: "日落杏桃",
      subtitle: "元气暖阳",
      desc: "暖杏柔光底 + 蜜桃珊瑚橙 + 暖琥珀",
      themeColor: "#FDF5EC",
      swatches: ["#FDF5EC", "#DE5B2B", "#D98A1A", "#248A62"],
      canvas: {
        start: "#2C7A8C", end: "#DE5B2B", single: "#D98A1A", bar: "#DE5B2B",
        grid: "rgba(64, 34, 20, 0.10)", text: "#856252",
        shade: "rgba(222, 91, 43, 0.04)", select: "rgba(222, 91, 43, 0.13)",
      },
    },
    {
      id: "stardew",
      mode: "light",
      name: "星露谷物语",
      subtitle: "像素田园",
      desc: "胡桃木像素框 + 暖羊皮纸 + 祝尼魔草地像素风",
      themeColor: "#7EC8E3",
      swatches: ["#F7DDA4", "#6B3A16", "#45A049", "#F5B82E"],
      canvas: {
        start: "#2E7BB8", end: "#C85A17", single: "#D98A12", bar: "#3D9E3A",
        grid: "rgba(107, 58, 22, 0.15)", text: "#6E4422",
        shade: "rgba(107, 58, 22, 0.06)", select: "rgba(245, 184, 46, 0.22)",
      },
    },
    {
      id: "animal",
      mode: "light",
      name: "动物森友会",
      subtitle: "无人岛手账",
      desc: "狸克薄荷格纹 + 奶油圆润气泡 + 铃钱黄铭牌",
      themeColor: "#DDF5EC",
      swatches: ["#FFFDF5", "#19C8B9", "#F7C331", "#6BC55B"],
      canvas: {
        start: "#119E92", end: "#E06D53", single: "#D99614", bar: "#19C8B9",
        grid: "rgba(130, 113, 87, 0.14)", text: "#827157",
        shade: "rgba(25, 200, 185, 0.06)", select: "rgba(25, 200, 185, 0.16)",
      },
    },
    {
      id: "hairline",
      mode: "light",
      name: "极细制图",
      subtitle: "Hairline 白",
      desc: "1px 建筑制图线 + 45° 剖面斜纹 + 瑞士红点题",
      themeColor: "#F6F5F1",
      swatches: ["#FCFBF9", "#111110", "#D9381E", "#76756F"],
      canvas: {
        start: "#40403E", end: "#D9381E", single: "#B87A14", bar: "#111110",
        grid: "rgba(17, 17, 16, 0.12)", text: "#76756F",
        shade: "rgba(17, 17, 16, 0.04)", select: "rgba(217, 56, 30, 0.12)",
      },
    },
    {
      id: "shinchan",
      mode: "light",
      name: "蜡笔小新",
      subtitle: "春日部绘本",
      desc: "Steam 官方暑假原画 + 小新红黄蓝绘本漫画框 + 正版印章",
      themeColor: "#FCF6E8",
      swatches: ["#FCF6E8", "#E94E3D", "#FFD43B", "#3EA6E6"],
      canvas: {
        start: "#3EA6E6", end: "#E94E3D", single: "#E59F00", bar: "#42B883",
        grid: "rgba(46, 37, 32, 0.10)", text: "#7A6B60",
        shade: "rgba(233, 78, 61, 0.045)", select: "rgba(255, 212, 59, 0.25)",
      },
    },
    {
      id: "apex-bone",
      mode: "light",
      name: "APEX · 骨白",
      subtitle: "战绩结算卡",
      desc: "Respawn 骨白战术卡 + 45° 斜切角 + 猩红进化蓝",
      themeColor: "#E5E1D8",
      swatches: ["#F6F3ED", "#DA292A", "#16181D", "#38BDF8"],
      canvas: {
        start: "#0284C7", end: "#DA292A", single: "#D98A00", bar: "#DA292A",
        grid: "rgba(20, 22, 26, 0.10)", text: "#6D737E",
        shade: "rgba(20, 22, 26, 0.04)", select: "rgba(218, 41, 42, 0.14)",
      },
    },

    /* ---------- 7 Dark Skins ---------- */
    {
      id: "tactical",
      mode: "dark",
      name: "蒸汽战术",
      subtitle: "暗黑街机",
      desc: "纯黑曜石底 + 荧光青柠 + 琥珀数据",
      themeColor: "#0A0C0F",
      swatches: ["#0A0C0F", "#B8F135", "#FFB020", "#38BDF8"],
      canvas: {
        start: "#38BDF8", end: "#B8F135", single: "#FFB020", bar: "#38BDF8",
        grid: "rgba(255, 255, 255, 0.10)", text: "#8C99AB",
        shade: "rgba(255, 255, 255, 0.04)", select: "rgba(184, 241, 53, 0.14)",
      },
    },
    {
      id: "classic",
      mode: "dark",
      name: "原版深蓝",
      subtitle: "经典深海",
      desc: "经典深海蓝 + 青紫霓虹配色",
      themeColor: "#081322",
      swatches: ["#081322", "#56DCFF", "#A989FF", "#FFCA63"],
      canvas: {
        start: "#56dcff", end: "#b08fff", single: "#ffcc68", bar: "#7083f5",
        grid: "rgba(157, 188, 229, 0.17)", text: "#a3b6d3",
        shade: "rgba(143, 166, 202, 0.07)", select: "rgba(86, 220, 255, 0.12)",
      },
    },
    {
      id: "cyberpunk",
      mode: "dark",
      name: "赛博霓虹",
      subtitle: "夜之城",
      desc: "午夜紫黑底 + 霓虹品红 + 电光青",
      themeColor: "#0B0914",
      swatches: ["#0B0914", "#FF3B9A", "#00E5FF", "#00E5A3"],
      canvas: {
        start: "#00E5FF", end: "#FF3B9A", single: "#FFB830", bar: "#00E5FF",
        grid: "rgba(255, 180, 230, 0.12)", text: "#A698C2",
        shade: "rgba(255, 59, 154, 0.05)", select: "rgba(255, 59, 154, 0.16)",
      },
    },
    {
      id: "forest",
      mode: "dark",
      name: "幽林苔藓",
      subtitle: "深夜松林",
      desc: "暗黑松林底 + 翡翠荧光 + 松脂金",
      themeColor: "#09120E",
      swatches: ["#09120E", "#34D399", "#38BDF8", "#FBBF24"],
      canvas: {
        start: "#38BDF8", end: "#34D399", single: "#FBBF24", bar: "#34D399",
        grid: "rgba(167, 243, 208, 0.11)", text: "#89A89B",
        shade: "rgba(52, 211, 153, 0.05)", select: "rgba(52, 211, 153, 0.15)",
      },
    },
    {
      id: "sunset",
      mode: "dark",
      name: "落日熔金",
      subtitle: "暮色酒红",
      desc: "暮色酒红黑 + 熔岩橘金 + 玫瑰粉",
      themeColor: "#130B0D",
      swatches: ["#130B0D", "#FF7A3D", "#F472B6", "#FBBF24"],
      canvas: {
        start: "#F472B6", end: "#FF7A3D", single: "#FBBF24", bar: "#FF7A3D",
        grid: "rgba(255, 195, 175, 0.11)", text: "#B899A1",
        shade: "rgba(255, 122, 61, 0.05)", select: "rgba(255, 122, 61, 0.16)",
      },
    },
    {
      id: "dracula",
      mode: "dark",
      name: "暗夜紫罗兰",
      subtitle: "Dracula",
      desc: "经典紫灰底 + 亮紫霓虹 + 薄荷青",
      themeColor: "#191A24",
      swatches: ["#191A24", "#BD93F9", "#8BE9FD", "#50FA7B"],
      canvas: {
        start: "#8BE9FD", end: "#BD93F9", single: "#F1FA8C", bar: "#BD93F9",
        grid: "rgba(200, 195, 255, 0.12)", text: "#9EA2C0",
        shade: "rgba(189, 147, 249, 0.05)", select: "rgba(189, 147, 249, 0.16)",
      },
    },
    {
      id: "obsidian",
      mode: "dark",
      name: "黑金奢华",
      subtitle: "曜石鎏金",
      desc: "哑光曜石黑 + 香槟拉丝金 + 柔雾蓝",
      themeColor: "#0C0B09",
      swatches: ["#0C0B09", "#E5B85C", "#93C5FD", "#6EE7B7"],
      canvas: {
        start: "#93C5FD", end: "#E5B85C", single: "#F59E0B", bar: "#E5B85C",
        grid: "rgba(235, 210, 165, 0.11)", text: "#A89E8E",
        shade: "rgba(229, 184, 92, 0.05)", select: "rgba(229, 184, 92, 0.16)",
      },
    },
    {
      id: "aurora",
      mode: "dark",
      name: "极光北境",
      subtitle: "冰岛极夜",
      desc: "极夜深海底 + 翡翠极光 + 幻紫霞带",
      themeColor: "#060D14",
      swatches: ["#060D14", "#2EE6A6", "#8B5CF6", "#38BDF8"],
      canvas: {
        start: "#38BDF8", end: "#2EE6A6", single: "#FBBF24", bar: "#2EE6A6",
        grid: "rgba(165, 235, 225, 0.11)", text: "#84A3B3",
        shade: "rgba(46, 230, 166, 0.05)", select: "rgba(46, 230, 166, 0.15)",
      },
    },
    {
      id: "matrix",
      mode: "dark",
      name: "黑客终端",
      subtitle: "复古 CRT",
      desc: "纯黑屏底 + 荧光磷光绿 + CRT 扫描线",
      themeColor: "#050A06",
      swatches: ["#050A06", "#22FF66", "#00D4AA", "#EAB308"],
      canvas: {
        start: "#00D4AA", end: "#22FF66", single: "#EAB308", bar: "#22FF66",
        grid: "rgba(34, 255, 102, 0.12)", text: "#67A87A",
        shade: "rgba(34, 255, 102, 0.05)", select: "rgba(34, 255, 102, 0.16)",
      },
    },
    {
      id: "tokyo",
      mode: "dark",
      name: "东京夜雨",
      subtitle: "Tokyo Night",
      desc: "深蓝靛夜幕 + 电光蓝 + 樱紫霓虹",
      themeColor: "#131624",
      swatches: ["#131624", "#7AA2F7", "#BB9AF7", "#9ECE6A"],
      canvas: {
        start: "#7DCFFF", end: "#7AA2F7", single: "#E0AF68", bar: "#7AA2F7",
        grid: "rgba(169, 177, 214, 0.12)", text: "#8C96BA",
        shade: "rgba(122, 162, 247, 0.05)", select: "rgba(122, 162, 247, 0.16)",
      },
    },
    {
      id: "persona5",
      mode: "dark",
      name: "女神异闻录 5",
      subtitle: "怪盗波普",
      desc: "怪盗团猩红斜纹 + 纯黑粗白边剪纸 + 倾斜铭牌",
      themeColor: "#C80010",
      swatches: ["#E60012", "#0D0D0D", "#FFFFFF", "#FFE600"],
      canvas: {
        start: "#38BDF8", end: "#FF2A3B", single: "#FFE600", bar: "#E60012",
        grid: "rgba(255, 255, 255, 0.14)", text: "#D0D0D0",
        shade: "rgba(230, 0, 18, 0.08)", select: "rgba(255, 230, 0, 0.18)",
      },
    },
    {
      id: "blueprint",
      mode: "dark",
      name: "建筑蓝图",
      subtitle: "Hairline 蓝",
      desc: "工程蓝图深蓝 + 1px 极细青白线 + 剖面斜纹",
      themeColor: "#0B1B36",
      swatches: ["#0B1B36", "#5CE1FF", "#EBF4FF", "#86A8D6"],
      canvas: {
        start: "#5CE1FF", end: "#EBF4FF", single: "#FACC15", bar: "#5CE1FF",
        grid: "rgba(155, 204, 255, 0.18)", text: "#86A8D6",
        shade: "rgba(92, 225, 255, 0.07)", select: "rgba(92, 225, 255, 0.18)",
      },
    },
    {
      id: "zelda",
      mode: "dark",
      name: "塞尔达 · 旷野",
      subtitle: "希卡石板",
      desc: "原版希卡深蓝旋涡纹理 + 暗墨内嵌细线 + 海拉鲁衬线",
      themeColor: "#101B3D",
      swatches: ["#101B3D", "#3CD3FC", "#F4DF91", "#6FD49C"],
      canvas: {
        start: "#3CD3FC", end: "#F4DF91", single: "#E5A952", bar: "#3CD3FC",
        grid: "rgba(226, 222, 211, 0.12)", text: "#B6B0A4",
        shade: "rgba(60, 211, 252, 0.06)", select: "rgba(244, 223, 145, 0.18)",
      },
    },
    {
      id: "apex",
      mode: "dark",
      name: "APEX · 暗黑",
      subtitle: "外域大厅",
      desc: "Steam 官方原画 + 45° 猩红斜切机甲 + 进化护盾条",
      themeColor: "#0D0F13",
      swatches: ["#0D0F13", "#DA292A", "#F2EFE9", "#38BDF8"],
      canvas: {
        start: "#38BDF8", end: "#DA292A", single: "#F5B82E", bar: "#DA292A",
        grid: "rgba(242, 239, 233, 0.08)", text: "#8A92A1",
        shade: "rgba(242, 239, 233, 0.03)", select: "rgba(218, 41, 42, 0.18)",
      },
    },
  ];
  var VALID_SKINS = SKINS.map(function (s) { return s.id; });
  var SKIN_ARCH = {
    editorial: "editorial", matcha: "editorial", porcelain: "editorial",
    sakura: "editorial", latte: "editorial", apricot: "editorial",
    eink: "eink",
    stardew: "pixel",
    animal: "island",
    shinchan: "crayon",
    hairline: "hairline", blueprint: "hairline",
    nordic: "glass", mint: "glass", lavender: "glass", aurora: "glass", classic: "glass",
    tactical: "tactical", cyberpunk: "tactical",
    matrix: "matrix",
    persona5: "phantom",
    zelda: "hyrule",
    apex: "apex", "apex-bone": "apex",
    obsidian: "obsidian", sunset: "obsidian", dracula: "obsidian", tokyo: "obsidian", forest: "obsidian",
  };

  function readCookieRaw(name) {
    var m = document.cookie.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
    return m ? decodeURIComponent(m[1]) : "";
  }

  function writeCookieRaw(name, val) {
    document.cookie = name + "=" + encodeURIComponent(val) + "; path=/; max-age=31536000; SameSite=Lax";
  }

  function isAutoMode() {
    return readCookieRaw("checkin_skin_auto") === "1";
  }

  function isFxEnabled() {
    return readCookieRaw("checkin_skin_fx") === "1";
  }

  function getDaySkin() {
    var v = readCookieRaw("checkin_skin_day");
    var s = SKINS.find(function (x) { return x.id === v && x.mode === "light"; });
    return s ? s.id : "editorial";
  }

  function getNightSkin() {
    var v = readCookieRaw("checkin_skin_night");
    var s = SKINS.find(function (x) { return x.id === v && x.mode === "dark"; });
    return s ? s.id : "tactical";
  }

  function isDaytimeNow() {
    var bj = new Date(Date.now() + 8 * 3600 * 1000);
    var h = bj.getUTCHours();
    return h >= 7 && h < 19;
  }

  function readSkinCookie() {
    if (isAutoMode()) {
      return isDaytimeNow() ? getDaySkin() : getNightSkin();
    }
    var val = readCookieRaw(COOKIE_NAME);
    return VALID_SKINS.indexOf(val) >= 0 ? val : "editorial";
  }

  function writeSkinCookie(skinId) {
    writeCookieRaw(COOKIE_NAME, skinId);
  }

  function getSkinObj(skinId) {
    return SKINS.find(function (s) { return s.id === skinId; }) || SKINS[0];
  }

  window.getCheckinCanvasPalette = function () {
    var id = document.documentElement.getAttribute("data-skin") || readSkinCookie();
    return getSkinObj(id).canvas;
  };

  window.updateCheckinConnPill = function (label, status) {
    var textEl = document.getElementById("checkinConnLabel");
    var dotEl = document.getElementById("checkinConnDot");
    if (textEl) textEl.textContent = label || "数据连接";
    if (dotEl) {
      dotEl.classList.remove("is-warn", "is-err");
      if (status === "auth_required" || status === "waiting_code") dotEl.classList.add("is-warn");
      else if (status === "error") dotEl.classList.add("is-err");
    }
  };

  var toastTimer = null;
  function showToast(text) {
    var el = document.getElementById("checkinSkinToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "checkinSkinToast";
      el.className = "skin-toast";
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("show");
    }, 1800);
  }

  function renderSwatches(list) {
    return (
      '<span class="skin-swatches">' +
      list.map(function (c) {
        return '<span class="skin-swatch" style="background:' + c + '"></span>';
      }).join("") +
      "</span>"
    );
  }

  function applySkin(skinId, persist, announce) {
    if (VALID_SKINS.indexOf(skinId) < 0) skinId = "editorial";
    var skin = getSkinObj(skinId);
    document.documentElement.setAttribute("data-skin", skinId);
    document.documentElement.setAttribute("data-skin-mode", skin.mode || "dark");
    document.documentElement.setAttribute("data-skin-arch", SKIN_ARCH[skinId] || "glass");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", skin.themeColor);
    if (persist) writeSkinCookie(skinId);

    var triggerName = document.getElementById("checkinSkinTriggerName");
    var triggerSwatches = document.getElementById("checkinSkinTriggerSwatches");
    if (triggerName) triggerName.textContent = (isAutoMode() ? "🌓 " : "") + skin.name;
    if (triggerSwatches) triggerSwatches.innerHTML = renderSwatches(skin.swatches);

    var menu = document.getElementById("checkinSkinMenu");
    if (menu) {
      menu.querySelectorAll("[data-pick-skin]").forEach(function (btn) {
        var active = btn.getAttribute("data-pick-skin") === skinId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
        var check = btn.querySelector(".skin-opt-check");
        if (check) check.textContent = active ? "✓" : "";
      });
    }

    window.dispatchEvent(new CustomEvent("checkin-skin-change", { detail: { skin: skinId, palette: skin.canvas } }));

    if (announce) {
      showToast("已切换皮肤：" + skin.name + "（已通过 Cookie 记住偏好）");
    }
  }

  function mountTopbar() {
    if (document.getElementById("checkinTopbar")) return;
    var current = document.documentElement.getAttribute("data-skin") || readSkinCookie();
    var skin = getSkinObj(current);
    var path = location.pathname;
    var scopeQuery = new URLSearchParams(location.search).get("include_all") === "1" ? "?include_all=1" : "";

    var isMe = path === "/me" || path === "/me.html";
    var isHome = path === "/" || path === "/index.html";
    var isReview = path.indexOf("monthly-review") >= 0;
    var isLib = path.indexOf("achievement-library") >= 0;
    var hasAuthPanel = !!document.getElementById("authPanel");

    var bar = document.createElement("header");
    bar.id = "checkinTopbar";
    bar.className = "checkin-topbar";

    function renderSkinGroup(title, items) {
      return (
        '<div class="skin-group-label">' + title + "</div>" +
        '<div class="skin-menu-grid">' +
        items.map(function (s) {
          var act = s.id === current;
          return (
            '<button type="button" class="skin-opt' + (act ? " is-active" : "") + '" data-pick-skin="' + s.id + '" aria-pressed="' + (act ? "true" : "false") + '" title="' + s.desc + '">' +
            renderSwatches(s.swatches) +
            '<span class="skin-opt-text">' +
            '<span class="skin-opt-title">' + s.name + " <small>" + s.subtitle + "</small></span>" +
            "</span>" +
            '<span class="skin-opt-check">' + (act ? "✓" : "") + "</span>" +
            "</button>"
          );
        }).join("") +
        "</div>"
      );
    }

    var lightSkins = SKINS.filter(function (s) { return s.mode === "light"; });
    var darkSkins = SKINS.filter(function (s) { return s.mode === "dark"; });
    var autoOn = isAutoMode();
    var fxOn = isFxEnabled();
    var dayId = getDaySkin();
    var nightId = getNightSkin();
    var autoBarHtml =
      '<div class="skin-auto-bar' + (autoOn ? " is-on" : "") + '" id="skinAutoBar">' +
      '<div class="skin-auto-top">' +
      '<div class="skin-auto-btns">' +
      '<button type="button" class="skin-auto-toggle' + (autoOn ? " is-active" : "") + '" id="skinAutoToggle" aria-pressed="' + (autoOn ? "true" : "false") + '">🌓 自动昼夜</button>' +
      '<button type="button" class="skin-auto-toggle' + (fxOn ? " is-active" : "") + '" id="skinFxToggle" aria-pressed="' + (fxOn ? "true" : "false") + '" title="开启随皮肤变化的轻量樱花/星尘/微光氛围">✨ 氛围微效</button>' +
      "</div>" +
      '<span class="skin-auto-hint">07:00–19:00 浅色 · 夜间深色</span>' +
      "</div>" +
      '<div class="skin-auto-picks" id="skinAutoPicks"' + (autoOn ? "" : " hidden") + ">" +
      '<label><span>☀️ 日间</span><select id="skinDaySelect">' +
      lightSkins.map(function (s) { return '<option value="' + s.id + '"' + (s.id === dayId ? " selected" : "") + ">" + s.name + "</option>"; }).join("") +
      "</select></label>" +
      '<label><span>🌙 夜间</span><select id="skinNightSelect">' +
      darkSkins.map(function (s) { return '<option value="' + s.id + '"' + (s.id === nightId ? " selected" : "") + ">" + s.name + "</option>"; }).join("") +
      "</select></label>" +
      "</div>" +
      "</div>";

    var optionsHtml =
      renderSkinGroup("☀️ 浅色皮肤 (" + lightSkins.length + ")", lightSkins) +
      renderSkinGroup("🌙 深色皮肤 (" + darkSkins.length + ")", darkSkins);

    var connBtnHtml = hasAuthPanel
      ? '<button type="button" class="conn-trigger-btn" id="checkinConnTrigger" aria-haspopup="true" aria-expanded="false">' +
        '<span class="conn-dot" id="checkinConnDot"></span>' +
        '<span id="checkinConnLabel">已连接</span>' +
        '<span class="skin-caret">▾</span>' +
        "</button>"
      : "";

    bar.innerHTML =
      '<div class="checkin-topbar-inner">' +
      '<a class="checkin-brand" href="/' + scopeQuery + '"><span class="checkin-brand-dot"></span><span>月度打卡看板</span></a>' +
      '<nav class="checkin-nav" aria-label="主导航">' +
      '<a href="/me" class="' + (isMe ? "is-active" : "") + '">我的打卡</a>' +
      '<a href="/' + scopeQuery + '" class="' + (isHome ? "is-active" : "") + '">本月榜单</a>' +
      '<a href="/monthly-review.html' + scopeQuery + '" class="' + (isReview ? "is-active" : "") + '">上个月回顾</a>' +
      '<a href="/achievement-library/" class="' + (isLib ? "is-active" : "") + '">成就库</a>' +
      "</nav>" +
      '<div class="checkin-topbar-right">' +
      connBtnHtml +
      '<button type="button" class="skin-trigger-btn" id="checkinSkinTrigger" aria-haspopup="true" aria-expanded="false">' +
      '<span id="checkinSkinTriggerSwatches">' + renderSwatches(skin.swatches) + "</span>" +
      '<span id="checkinSkinTriggerName">' + (autoOn ? "🌓 " : "") + skin.name + "</span>" +
      '<span class="skin-caret">▾</span>' +
      "</button>" +
      '<div class="skin-popover" id="checkinSkinPopover" role="menu" aria-label="切换皮肤">' +
      '<div class="skin-popover-head"><strong>选择界面皮肤（共 ' + SKINS.length + ' 套）</strong><span class="skin-popover-badge">Cookie 记忆</span></div>' +
      autoBarHtml +
      '<div class="skin-menu" id="checkinSkinMenu">' + optionsHtml + "</div>" +
      "</div>" +
      "</div>" +
      "</div>";

    document.body.insertBefore(bar, document.body.firstChild);

    var trigger = document.getElementById("checkinSkinTrigger");
    var popover = document.getElementById("checkinSkinPopover");
    var menu = document.getElementById("checkinSkinMenu");
    var connTrigger = document.getElementById("checkinConnTrigger");
    var authPanel = document.getElementById("authPanel");

    if (hasAuthPanel && connTrigger && authPanel) {
      document.body.classList.add("has-topbar-conn");
      var pill = document.getElementById("authPill");
      if (pill && pill.textContent && pill.textContent !== "检查中") {
        window.updateCheckinConnPill(pill.textContent);
      }
      connTrigger.addEventListener("click", function (e) {
        e.stopPropagation();
        popover.classList.remove("is-open");
        trigger.setAttribute("aria-expanded", "false");
        var open = authPanel.style.display === "block";
        authPanel.style.display = open ? "none" : "block";
        connTrigger.setAttribute("aria-expanded", open ? "false" : "true");
      });
    }

    trigger.addEventListener("click", function (e) {
      e.stopPropagation();
      if (authPanel) {
        authPanel.style.display = "none";
        if (connTrigger) connTrigger.setAttribute("aria-expanded", "false");
      }
      var open = popover.classList.toggle("is-open");
      trigger.setAttribute("aria-expanded", open ? "true" : "false");
    });

    var autoToggle = document.getElementById("skinAutoToggle");
    var fxToggle = document.getElementById("skinFxToggle");
    var autoBar = document.getElementById("skinAutoBar");
    var autoPicks = document.getElementById("skinAutoPicks");
    var daySel = document.getElementById("skinDaySelect");
    var nightSel = document.getElementById("skinNightSelect");

    function syncAutoUI() {
      var on = isAutoMode();
      if (autoToggle) {
        autoToggle.classList.toggle("is-active", on);
        autoToggle.setAttribute("aria-pressed", on ? "true" : "false");
      }
      if (autoBar) autoBar.classList.toggle("is-on", on);
      if (autoPicks) autoPicks.hidden = !on;
      if (daySel) daySel.value = getDaySkin();
      if (nightSel) nightSel.value = getNightSkin();
    }

    if (autoToggle) {
      autoToggle.addEventListener("click", function (e) {
        e.stopPropagation();
        var next = !isAutoMode();
        writeCookieRaw("checkin_skin_auto", next ? "1" : "0");
        if (next) {
          if (!readCookieRaw("checkin_skin_day")) writeCookieRaw("checkin_skin_day", getDaySkin());
          if (!readCookieRaw("checkin_skin_night")) writeCookieRaw("checkin_skin_night", getNightSkin());
          var targetId = isDaytimeNow() ? getDaySkin() : getNightSkin();
          applySkin(targetId, true, false);
          showToast("🌓 已开启自动昼夜换肤（当前" + (isDaytimeNow() ? "日间" : "夜间") + "：" + getSkinObj(targetId).name + "）");
        } else {
          applySkin(document.documentElement.getAttribute("data-skin") || readSkinCookie(), true, false);
          showToast("已关闭自动昼夜换肤，保持当前手动皮肤");
        }
        syncAutoUI();
      });
    }

    if (fxToggle) {
      fxToggle.addEventListener("click", function (e) {
        e.stopPropagation();
        var next = !isFxEnabled();
        writeCookieRaw("checkin_skin_fx", next ? "1" : "0");
        fxToggle.classList.toggle("is-active", next);
        fxToggle.setAttribute("aria-pressed", next ? "true" : "false");
        if (next) {
          startAmbientFx();
          showToast("✨ 已开启皮肤专属氛围微效");
        } else {
          stopAmbientFx();
          showToast("已关闭氛围微效");
        }
      });
    }

    if (daySel) {
      daySel.addEventListener("change", function (e) {
        e.stopPropagation();
        writeCookieRaw("checkin_skin_day", daySel.value);
        if (isAutoMode() && isDaytimeNow()) {
          applySkin(daySel.value, true, false);
        }
        showToast("☀️ 日间皮肤已设为：" + getSkinObj(daySel.value).name);
      });
    }

    if (nightSel) {
      nightSel.addEventListener("change", function (e) {
        e.stopPropagation();
        writeCookieRaw("checkin_skin_night", nightSel.value);
        if (isAutoMode() && !isDaytimeNow()) {
          applySkin(nightSel.value, true, false);
        }
        showToast("🌙 夜间皮肤已设为：" + getSkinObj(nightSel.value).name);
      });
    }

    menu.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-pick-skin]");
      if (!btn) return;
      var pickedId = btn.getAttribute("data-pick-skin");
      var pickedObj = getSkinObj(pickedId);
      if (isAutoMode()) {
        if (pickedObj.mode === "light") {
          writeCookieRaw("checkin_skin_day", pickedId);
          if (daySel) daySel.value = pickedId;
          if (isDaytimeNow()) {
            applySkin(pickedId, true, false);
            showToast("☀️ 已设为日间皮肤并生效：" + pickedObj.name);
          } else {
            showToast("☀️ 已设为日间皮肤：" + pickedObj.name + "（07:00 自动切换）");
          }
        } else {
          writeCookieRaw("checkin_skin_night", pickedId);
          if (nightSel) nightSel.value = pickedId;
          if (!isDaytimeNow()) {
            applySkin(pickedId, true, false);
            showToast("🌙 已设为夜间皮肤并生效：" + pickedObj.name);
          } else {
            showToast("🌙 已设为夜间皮肤：" + pickedObj.name + "（19:00 自动切换）");
          }
        }
        return;
      }
      popover.classList.remove("is-open");
      trigger.setAttribute("aria-expanded", "false");
      applySkin(pickedId, true, true);
    });

    setInterval(function () {
      if (!isAutoMode()) return;
      var expected = isDaytimeNow() ? getDaySkin() : getNightSkin();
      if (document.documentElement.getAttribute("data-skin") !== expected) {
        applySkin(expected, true, false);
        showToast("🌓 已随昼夜自动切换皮肤：" + getSkinObj(expected).name);
      }
    }, 60000);

    document.addEventListener("click", function (e) {
      if (popover.classList.contains("is-open") && !popover.contains(e.target) && !trigger.contains(e.target)) {
        popover.classList.remove("is-open");
        trigger.setAttribute("aria-expanded", "false");
      }
      if (authPanel && authPanel.style.display === "block" && !authPanel.contains(e.target) && (!connTrigger || !connTrigger.contains(e.target))) {
        authPanel.style.display = "none";
        if (connTrigger) connTrigger.setAttribute("aria-expanded", "false");
      }
    });

    if (isFxEnabled()) startAmbientFx();
  }

  /* Lightweight Skin-Aware Ambient Particle Engine (Sakura / Stardust / Firefly / Bokeh) */
  var fxRafId = null;
  var fxCanvas = null;
  var fxParticles = [];
  var fxResizeHandler = null;

  function getFxProfile(skinId) {
    if (skinId === "persona5") {
      return { kind: "star", count: 28, colors: ["rgba(255,255,255,0.65)", "rgba(255,230,0,0.62)", "rgba(230,0,18,0.55)"] };
    }
    if (skinId === "animal") {
      return { kind: "float", count: 22, colors: ["rgba(25,200,185,0.28)", "rgba(247,195,49,0.34)", "rgba(107,197,91,0.30)", "rgba(255,142,122,0.28)"] };
    }
    if (skinId === "stardew") {
      return { kind: "pixel", count: 24, colors: ["rgba(255,182,193,0.72)", "rgba(255,215,90,0.72)", "rgba(116,214,98,0.68)", "rgba(255,255,255,0.68)"] };
    }
    if (skinId === "sakura") {
      return { kind: "petal", count: 22, colors: ["rgba(244,143,177,0.45)", "rgba(255,182,193,0.50)", "rgba(214,69,114,0.30)"] };
    }
    if (skinId === "matcha" || skinId === "mint") {
      return { kind: "float", count: 20, colors: ["rgba(47,122,77,0.22)", "rgba(13,138,123,0.22)", "rgba(180,220,190,0.32)"] };
    }
    if (skinId === "forest") {
      return { kind: "firefly", count: 24, colors: ["rgba(52,211,153,0.52)", "rgba(110,231,183,0.36)", "rgba(251,191,36,0.30)"] };
    }
    if (skinId === "cyberpunk") {
      return { kind: "star", count: 28, colors: ["rgba(244,63,142,0.50)", "rgba(34,211,238,0.48)", "rgba(255,255,255,0.28)"] };
    }
    if (skinId === "obsidian") {
      return { kind: "star", count: 24, colors: ["rgba(229,184,92,0.46)", "rgba(245,212,135,0.34)", "rgba(255,255,255,0.22)"] };
    }
    if (skinId === "sunset") {
      return { kind: "firefly", count: 24, colors: ["rgba(255,122,61,0.46)", "rgba(244,114,182,0.38)", "rgba(251,191,36,0.32)"] };
    }
    if (skinId === "aurora" || skinId === "matrix") {
      var as = getSkinObj(skinId);
      return { kind: "firefly", count: 26, colors: [as.swatches[1] + "77", as.swatches[2] + "66", "rgba(255,255,255,0.22)"] };
    }
    if (skinId === "dracula" || skinId === "classic" || skinId === "tactical" || skinId === "tokyo") {
      var s = getSkinObj(skinId);
      return { kind: "star", count: 26, colors: [s.swatches[1] + "66", s.swatches[2] + "55", "rgba(255,255,255,0.24)"] };
    }
    var ls = getSkinObj(skinId);
    return { kind: "float", count: 18, colors: [ls.swatches[2] + "2e", ls.swatches[3] + "28", "rgba(180,170,155,0.24)"] };
  }

  function initFxParticles(w, h, prof) {
    fxParticles = [];
    for (var i = 0; i < prof.count; i++) {
      fxParticles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: prof.kind === "petal" ? 3.2 + Math.random() * 3.4 : (prof.kind === "float" ? 2.5 + Math.random() * 4.5 : 1.1 + Math.random() * 2.1),
        vx: prof.kind === "petal" ? -0.25 + Math.random() * 0.55 : (-0.18 + Math.random() * 0.36),
        vy: prof.kind === "petal" ? 0.35 + Math.random() * 0.55 : (prof.kind === "firefly" ? -(0.16 + Math.random() * 0.34) : (-0.15 + Math.random() * 0.30)),
        a: Math.random() * Math.PI * 2,
        va: -0.02 + Math.random() * 0.04,
        phase: Math.random() * Math.PI * 2,
        color: prof.colors[i % prof.colors.length],
      });
    }
  }

  function stopAmbientFx() {
    if (fxRafId) {
      cancelAnimationFrame(fxRafId);
      fxRafId = null;
    }
    if (fxResizeHandler) {
      window.removeEventListener("resize", fxResizeHandler);
      fxResizeHandler = null;
    }
    if (fxCanvas && fxCanvas.parentNode) {
      fxCanvas.parentNode.removeChild(fxCanvas);
    }
    fxCanvas = null;
  }

  function startAmbientFx() {
    stopAmbientFx();
    if (!document.body) return;
    fxCanvas = document.createElement("canvas");
    fxCanvas.id = "checkinFxCanvas";
    fxCanvas.className = "checkin-fx-canvas";
    document.body.appendChild(fxCanvas);
    var ctx = fxCanvas.getContext("2d");
    var activeSkin = document.documentElement.getAttribute("data-skin") || readSkinCookie();
    var prof = getFxProfile(activeSkin);

    function resize() {
      if (!fxCanvas) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      fxCanvas.width = Math.round(window.innerWidth * dpr);
      fxCanvas.height = Math.round(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initFxParticles(window.innerWidth, window.innerHeight, prof);
    }
    fxResizeHandler = resize;
    resize();
    window.addEventListener("resize", resize);

    function step() {
      if (!fxCanvas) return;
      if (document.hidden) {
        fxRafId = requestAnimationFrame(step);
        return;
      }
      var curSkin = document.documentElement.getAttribute("data-skin") || readSkinCookie();
      if (curSkin !== activeSkin) {
        activeSkin = curSkin;
        prof = getFxProfile(activeSkin);
        initFxParticles(window.innerWidth, window.innerHeight, prof);
      }
      var w = window.innerWidth, h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < fxParticles.length; i++) {
        var p = fxParticles[i];
        p.phase += 0.018;
        p.x += p.vx + (prof.kind === "petal" ? Math.sin(p.phase) * 0.35 : 0);
        p.y += p.vy;
        p.a += p.va;
        if (p.x < -16) p.x = w + 16;
        if (p.x > w + 16) p.x = -16;
        if (p.y < -16) p.y = h + 16;
        if (p.y > h + 16) p.y = -16;

        ctx.save();
        if (prof.kind === "pixel") {
          var px = Math.round(p.x / 2) * 2;
          var py = Math.round(p.y / 2) * 2;
          var ps = Math.max(4, Math.round(p.r) * 2);
          ctx.fillStyle = p.color;
          ctx.fillRect(px, py, ps, ps);
          ctx.fillStyle = "rgba(107,58,22,0.22)";
          ctx.fillRect(px + ps, py + 2, 2, ps);
        } else if (prof.kind === "petal") {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.a);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * 0.56, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          var alphaScale = prof.kind === "star" || prof.kind === "firefly" ? (0.55 + 0.45 * Math.sin(p.phase * 1.4)) : 1;
          ctx.globalAlpha = alphaScale;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      fxRafId = requestAnimationFrame(step);
    }
    fxRafId = requestAnimationFrame(step);
  }

  applySkin(readSkinCookie(), false, false);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountTopbar);
  } else {
    mountTopbar();
  }
})();
