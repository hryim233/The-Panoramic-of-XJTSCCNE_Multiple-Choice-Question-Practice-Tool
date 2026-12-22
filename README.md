# 习概选择题刷题

习近平新时代中国特色社会主义思想概论（18 章 · 540 题）纯前端刷题网页。

## 功能

- 题库按 18 章拆分，可任选章节、题型（单选 / 多选）、抽题数量、顺序
- **即时批改**：选中即判对错，多选题确认后批改，显示正确答案原文
- **试卷模式**：整批作答后一次交卷，展示得分与错题清单
- **错题本**：错题自动收集，按章节筛选、一键重做；连续答对 N 次（默认 2 次）自动移出
- **学习统计**：累计作答、正确率、各章进度、最近批次正确率
- **本地存储**：所有数据保存在浏览器 `localStorage`，不联网、不上传；支持导出 / 导入 JSON、重置
- 键盘操作：`A`–`D` 选择，`Enter` 确认 / 下一题，`←` `→` 翻题

## 本地使用

直接用浏览器打开 `site/index.html` 即可（无需服务器）。

## 部署到 GitHub Pages

### 方式一：上传 `site` 目录内容（最简单）

1. 在 GitHub 新建仓库
2. 把 `site/` 里的全部文件（`index.html`、`css/`、`js/`、`.nojekyll`）上传到仓库根目录
3. 仓库 `Settings → Pages`，Source 选择 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)`，保存
4. 等 1 分钟左右，访问 `https://hryim233.github.io/The-Panoramic-of-XJTSCCNE_Multiple-Choice-Question-Practice-Tool/`

### 方式二：推送整个项目，用 Actions 自动发布

1. 在仓库根目录推送本项目（包含 `site/` 和 `.github/workflows/pages.yml`）
2. 仓库 `Settings → Pages`，Source 选择 `GitHub Actions`
3. 推送到 `main` 后自动构建发布，地址同上

## 目录结构

```
site/
├── index.html          # 页面
├── .nojekyll           # 关闭 Jekyll 处理
├── css/style.css       # 样式
└── js/
    ├── questions.js    # 题库数据（540 题，由源 docx 提取生成）
    └── app.js          # 刷题 / 错题本 / 统计 / 本地存储逻辑
extract.py              # 从 docx 源题库重新生成 questions.js 的脚本
习近平新时代中国特色社会主义思想概论-18章练习题与标准答案.docx  # 原始题库
```

## 重新生成题库（可选）

修改源 docx 后在项目根目录运行：

```powershell
python extract.py
```

脚本会校验每章题数、选项文本与答案速查表一致性，然后输出 `site/js/questions.js`。
