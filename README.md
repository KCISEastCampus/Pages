# KCISEC Navigator | 昆山康桥学校学生校园导航

[![GitHub Pages](https://img.shields.io/badge/GitHub-Pages-blue?logo=github)](https://kcisec.site)
[![Jekyll](https://img.shields.io/badge/Jekyll-4.3.4-red?logo=jekyll)](https://jekyllrb.com/)

> 🎓 **A comprehensive student website for Kang Chiao School Kunshan Campus Middle School Department**
>
> **为昆山康桥学校初中部打造的综合学生网站**

[🌐 Visit Website / 访问网站](https://kcisec.site)

---

## 📖 About | 关于

**English:**

KCISEC Navigator is a student-focused website designed for the Middle School Department of Kang Chiao School Kunshan Campus. This website serves as a central hub for students to access essential school resources, links, and tools. It's optimized for morning homeroom announcements and student self-service access.

**中文:**

KCISEC Navigator 是为昆山康桥学校初中部设计的学生网站。本网站作为学生访问重要校园资源、链接和工具的中心平台，适合班主任在早自习向学生宣导，也方便学生自主查看。

---

## 变更记录 | Changes

### 2026-12-31 · 本地预览 / Local preview

- 主页、简版、心辅、棋赛和狼人杀共用主题控件。切换语言保留服务位置和打印助手的选项。打印助手按楼栋区分连接、上传、取件和故障，入口配置核对日期与校内实测分开记录。
- 棋赛重新设计为赛程与赛果、排行榜、比赛规则三个视图。S2 尚未发布场次时单独列出 S1 回顾。排行榜按北京时间、赛果发布状态和逐场计分资格计算。
- 狼人杀按实际牌组生成主持稿，目标可取消，确认后才消耗资源。恢复前展示保存点，短屏结算保留操作区。
- 校园邮箱改用网易企业邮箱 HTTPS 登录入口。PaperPick 活动从独立公开端点读取，无有效活动时保留组卷入口。
- 中英文心辅说明补齐登录步骤和反馈方式。简版提供对应语言的学习入口和登录帮助。
- 404 按路径优先显示对应语言的首页。仅在有可用站内历史时显示返回上页。
- 旧心辅书签的静态兜底指向 KCP 学生端。V50 改为手动选择餐厅。

### 2026-10-28

- 发布既有的手机导航、棋赛说明及狼人杀身份交接与刷新恢复改进。
- 打印区先显示校园网络要求与楼栋入口，完整访问说明可用键盘展开。
- 首页到心辅说明页使用同页导航，补齐中英文页面标题与第三方平台提示。
- 统一主题按钮的下一步动作与可访问名称；棋赛赛程与排行共用赛季，保留浏览器快捷键。

### 2026-10-20

- 修复手机导航、键盘操作、语言切换和英文界面标签，统一双语首页的服务链接。
- 在中英文首页加入“同桌传 · 文件直传”，更新登录与校园打印说明。
- 使用系统字体并尊重减少动画的设置，改善手机布局和浅色主题文字。
- 狼人杀增加隐藏身份交接、当前标签页刷新恢复、重置确认和键盘焦点恢复；恢复时暂停计时，结束或重置后清除进度。
- 棋赛日期显示年份，概览注明历届统计范围和常规频率的适用条件；空赛程、空榜说明发布状态，并可跳转历史赛程。
- 棋赛复制失败时提示手动复制；404 增加中英文说明及无历史返回首页的兜底；旧版入口提供与首页同步的简版服务导航。

---

## ✨ Features | 功能特点

| 学生可以做什么 | What students can do |
| --- | --- |
| 访问 ManageBac、PowerSchool、同桌传、校园邮箱、打印与用餐服务。 | Open ManageBac, PowerSchool, file transfer, school email, campus printing and dining. |
| 浏览 A-level 课程，用 PaperPick 查找 OxfordAQA 真题和评分标准。 | Browse A-level courses and use PaperPick for OxfordAQA past papers and mark schemes. |
| 查看心辅之声登录说明，了解匿名点歌、实名讨论与私下求助的区别。 | Read the Voice of Support sign-in guide and learn how to request songs anonymously, join real-name discussions or contact a counsellor privately. |
| 查看国际象棋赛程、排名和规则，或使用狼人杀主持工具。 | Check chess schedules, standings and rules or run a Werewolf game as host. |

### 公开入口与旧书签 | Public routes and bookmarks

2026-12-31 复核本地源码。下表列出预期行为，线上跳转记录来自同日审查，发布后需单独复核。

| 类型 | 路径 | 预期行为 |
| --- | --- | --- |
| 正式导航 | `/`、`/en/` | 200，按语言显示校园服务与学习资源。 |
| 心辅说明 | `/app/`、`/en/app/` | 200，用户选择后在新标签页打开中文学生端。 |
| 简版导航 | `/old/`、`/en/old/` | 200，切换语言仍保留简版，也可回到对应语言的完整首页。 |
| 兼容入口 | `/pmp`、`/pmp/`、`/pmp/index.html` | 线上审查记录为 302 到 `https://kcp.kcisec.site/`。静态托管可先规范化目录路径，再以 200 返回带刷新指令和手动链接的页面。 |
| 独立娱乐页 | `/v50/`、`/vivo50/` | `/v50/` 返回 200，仅点击餐厅才离站。`/vivo50/` 由 Jekyll 生成站内跳转，直接到 `/v50/`。 |
| 独立工具 | `/chess.html`、`/werewolf.html` | 200，分别提供棋赛信息和狼人杀主持工具。 |
| 第三方页面 | `/homo/` | 由独立子模块提供。未检出子模块的本地构建无法验证该路径。 |
| 失效地址 | 其他不存在的路径 | 托管端应返回 404。两个语言首页始终可用，脚本按 `/en/` 路径调整主按钮。 |

保留上述旧书签。已停用的行为包括 `/pmp/` 指向早期作品页，以及 V50 依据星期或随机数自动跳转至外站。

简版与完整首页共用服务数据、打印说明、登录帮助文案和主题。简版用列表呈现课程、PaperPick 与心辅入口，省略活动提示。尚未进行限速对比或传输体积测试。

The simple views share service links, printing guidance, login help and theme settings with the full homepages. They list learning resources without promotional offers. Load-time savings have not been measured.

---

## 🛠️ Technology Stack | 技术栈

- **Static Site Generator:** Jekyll 4.3.4
- **Hosting:** GitHub Pages
- **Theme:** Custom layout with responsive design
- **Languages:** HTML, CSS, JavaScript, Liquid templating
- **Plugins:** 
  - jekyll-redirect-from

---

## 🚀 Getting Started | 快速开始

### Prerequisites | 前置要求

- Ruby (version 2.5.0 or higher)
- RubyGems
- GCC and Make

### Local Development | 本地开发

1. **Clone the repository | 克隆仓库**
   ```bash
   git clone https://github.com/KCISEastCampus/Pages.git
   cd Pages
   ```

2. **Install dependencies | 安装依赖**
   ```bash
   bundle install
   ```

3. **Run the development server | 运行开发服务器**
   ```bash
   bundle exec jekyll serve
   ```

4. **Open your browser | 打开浏览器**
   
   Navigate to `http://localhost:4000`
   
   访问 `http://localhost:4000`

### Building for Production | 生产构建

```bash
bundle exec jekyll build
```

The site will be generated in the `_site` directory.

### Regression Tests | 回归测试

The Werewolf console tests use Node.js 18 or later and the Ruby installation used
for Jekyll. Ruby's standard YAML library reads the actual game configuration;
no npm dependencies are needed. The tests cover victory rules, night actions,
death skills, and phase transitions.

Werewolf also checks hidden identity handoffs, refresh recovery, reset confirmation,
storage failures, and keyboard focus. Progress is kept in the current tab's session
storage; recovery starts with the timer paused, and finishing or resetting clears it.

狼人杀中控台的规则回归测试需要 Node.js 18 或更高版本及已有的 Ruby 环境，无需安装 npm 依赖：

```bash
node --test tests/werewolf.test.cjs
```

Navigation, 404 history, bilingual support, simple views and legacy bookmarks:

```bash
node --test tests/navigation.test.cjs tests/legacy-pages.test.cjs tests/portal-navigation.test.cjs
node --test tests/print-assistant.test.cjs tests/paperpick-offer.test.cjs
```

Chess date, season status and history navigation checks:

```bash
node --test tests/chess-model.test.cjs tests/chess.test.cjs
```

检查生成页面、图标、无障碍引用和赛果发布条件。

```bash
bundle exec jekyll build --disable-disk-cache
bundle exec ruby tests/check-build.rb _site
```

Ensure `ruby` is on `PATH`, or set `RUBY` to its executable path.

维护棋赛时，`published: false` 隐藏整场。只有比赛已结束且 `results_published: true` 才会在下次构建时写入赛果。未公开的姓名和成绩不要提交到公开仓库。特殊赛默认不计分、不计胜场。分别设置 `counts_points`、`counts_wins`，用 `rule_version` 标注采用的规则。S1 的两场特殊赛暂保留原统计，待赛事负责人确认。

These checks use local source files and a simulated DOM. Before publishing, also
check both languages, keyboard navigation, Chess and Werewolf in desktop and mobile browsers, in both themes.
The `tests/` directory is excluded from the generated site.

发布前还需在桌面和手机浏览器中检查双语导航、棋赛与狼人杀的深浅主题和键盘操作。关闭脚本后复查简版链接、404 首页按钮和 V50 手动选择。

---

## 📁 Project Structure | 项目结构

```
Pages/
├── _data/              # Data files (links, chess config, etc.)
│   ├── links.yml       # Quick links configuration
│   ├── chess.yml       # Chess platform settings
│   └── lang/           # Language translations
├── _includes/          # Reusable components
├── _layouts/           # Page templates
│   ├── index.html      # Main layout
│   ├── legacy.html     # Simple views and V50
│   └── 404.html        # Error page
├── assets/             # Static assets
│   ├── css/            # Stylesheets
│   ├── js/             # JavaScript files
│   └── images/         # Image files
├── app/                # Voice of Support guide
├── en/                 # English homepage, support guide and simple view
├── old/                # Chinese simple view
├── pmp/                # Public KCP bookmark fallback
├── v50/                # Manual restaurant choices
├── vivo50/             # Local alias for /v50/
├── _config.yml         # Jekyll configuration
├── index.md            # Homepage (Chinese)
└── README.md           # This file
```

---

## 🌐 Deployment | 部署

This site is automatically deployed to GitHub Pages when changes are pushed to the main branch.

**Live Site:** [https://kcisec.site](https://kcisec.site)

The deployment is configured through:
- GitHub Pages settings in the repository
- Custom domain: `kcisec.site` (configured via `CNAME` file)

---

## 🔧 Configuration | 配置

### Adding New Links | 添加新链接

Append a bilingual item to an existing section’s `buttons` list in `_data/links.yml`. The sample below uses a placeholder URL.

在 `_data/links.yml` 已有分组的 `buttons` 列表中添加一项。以下为示例，上线前替换占位地址，并按服务实际访问范围设置 `campus_only`。

```yaml
    - name: 图书馆目录
      name_en: Library catalogue
      detail: 检索馆藏
      detail_en: Find a book
      url: "https://example.org/library/"
      icon: library-big
      campus_only: true
```

Use a symbol ID from `assets/images/icons.svg` for `icon`. Verify both names, the icon and any network restriction in the full and simple views.

`icon` 填写现有 SVG 图标的 ID，由 `_includes/icon.html` 引用。新增分组需同时提供 `title`、`title_en`、`group`、`anchor` 和 `anchor_en`。改名时保留原有锚点，避免旧书签失效。

### Customizing the Homepage | 自定义首页

Keep featured resources aligned across `index.md`, `en/index.md`, `old/index.md` and `en/old/index.md`. Update shared service markup in `_includes/quick-links.html` and translated labels in `_data/lang/zh_CN.yml` and `_data/lang/en.yml`.

更换学习服务时同步核对两种语言的完整首页和简版，保留各自的 `translation_url`。登录帮助使用两份语言文件中的 `login_title` 与 `login_help`。

---

## 👥 Contributing | 贡献

Contributions are welcome! This project is maintained by students and staff of Kang Chiao School Kunshan Campus.

### How to Contribute | 如何贡献

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📝 License | 许可证

This project is maintained by Kang Chiao School Kunshan Campus. Please contact the school administration for usage permissions.

---

## 📧 Contact | 联系方式

For questions or support, please contact the Kang Chiao School Kunshan Campus IT department or open an issue in this repository.

**Website:** [https://kcisec.site](https://kcisec.site)

---

<div align="center">
  <p>Made with ❤️ by KCISEC Students</p>
  <p>由昆山康桥学生用心打造</p>
</div>
