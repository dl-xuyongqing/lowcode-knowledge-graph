# 低代码开发知识库

把《浪潮低代码常用代码与使用心得》转换成的 **Obsidian 风格交互式知识图谱 + 文档阅读器**。项目为纯静态站点，零运行时依赖，配置好 GitHub Pages 后每次推送 `main` 分支即可自动构建、部署。

## 功能

- **Canvas 力导向知识图谱**：49 个知识节点、94 条层级 / 语义关联，支持拖拽、缩放、平移、悬停邻里高亮、双击聚焦、标签开关、物理暂停和重新布局。
- **知识分组与全局搜索**：按 Java 后端、前端表单、移动端、业务实现、常用资料、开发注意事项筛选；搜索覆盖标题、摘要、标签和全部代码。
- **节点详情面板**：展示摘要、标签、上下级、语义关联、包含主题及该章节的完整内容与可复制代码。
- **完整文档视图**：自动生成目录、章节定位、代码语法着色、一键复制、深浅主题切换与移动端适配。
- **自动构建**：`content.md` 是唯一内容源，`npm run build` 自动解析 Markdown、生成图谱关系并输出到 `dist/`。

## 本地运行

需要 Node.js 18 或更高版本。

```bash
npm run build
npm run preview
```

浏览器打开 `http://127.0.0.1:4173/`。

也可以直接打开构建产物 `dist/index.html` 查看（无需服务器）。

## 推送到 GitHub 并通过 Actions 部署到 Pages

1. 在 GitHub 新建一个空仓库，例如 `lowcode-knowledge-graph`（不要勾选初始化 README）。
2. 在项目目录执行：

```bash
git init
git add .
git commit -m "feat: add lowcode knowledge graph"
git branch -M main
git remote add origin https://github.com/<你的 GitHub 用户名>/lowcode-knowledge-graph.git
git push -u origin main
```

3. 打开仓库的 **Settings → Pages → Build and deployment**，把 **Source** 设为 **GitHub Actions**（只需要设置一次）。
4. 推送后打开仓库的 **Actions** 页面，等待 `Deploy knowledge graph to GitHub Pages` 工作流由绿色勾完成。
5. 访问地址为：

```text
https://<你的 GitHub 用户名>.github.io/lowcode-knowledge-graph/
```

如果仓库名恰好是 `<你的 GitHub 用户名>.github.io`，访问地址就是：

```text
https://<你的 GitHub 用户名>.github.io/
```

> 站点全部使用相对路径，不依赖仓库名，Fork 或改名后也可直接部署。

## 后续更新内容

- 直接修改根目录的 `content.md`，推送到 `main` 后 Actions 会自动重新生成并发布。
- 新增 / 重命名一级或二级章节时，需要在 `scripts/build.mjs` 顶部的 `SECTION_META` 中补充该章节的 `id`、父节点、分组、摘要与标签；语义关联可在 `SEMANTIC_EDGES` 中继续扩展。
- 只修改已有章节正文或代码时无需改脚本，图谱中的代码数量、搜索索引与文档内容会在构建时自动更新。

## 目录结构

```text
.
├─ .github/workflows/deploy.yml  # GitHub Pages 自动部署
├─ content.md                    # Markdown 唯一内容源
├─ index.html                    # 页面骨架
├─ scripts/
│  ├─ build.mjs                  # Markdown → 图谱数据 / 文档 HTML
│  └─ serve.mjs                  # 本地静态预览服务器
├─ src/
│  ├─ styles.css                 # 全局、侧栏、图谱界面样式
│  ├─ views.css                  # 详情面板、文档与代码块样式
│  ├─ graph.js                   # Canvas 力导向图引擎
│  └─ app.js                     # 搜索、筛选、详情、文档交互
├─ package.json
└─ README.md
```

## 说明

- 图谱里的主要层级来自 Markdown 标题，虚线为根据内容语义补充的跨主题关联。
- 示例代码中的业务实体 ID、字段名、弹窗 ID 等仍以原笔记提示为准，请在真实项目中按需替换。
