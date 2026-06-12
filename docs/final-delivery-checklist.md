# 交付收尾记录

更新时间：2026-06-11 10:13 CST

## 当前版本

- 部署版本：20260611-100237
- 访问入口：
  - http://47.80.65.159/
  - https://yvzhu.cn/
- 服务器：ssh47 / server2 / /opt/xqq-study
- 后端服务：xqq-study，状态 active

## 本轮收尾修复

- 刷题页“已选答案后点击下一题”已改为先提交答案，再进入下一题。
- 下一题提交后会显示“答对/答错，已保存并进入下一题”的轻提示。
- 答题卡保持题号顺序显示，已答题只改变状态样式，不再改变排序位置。
- 增加提交锁，避免快速重复点击导致重复提交。
- 页面构建版本号显示在页面底部，本轮线上验证版本为 20260611-100237。
- 前端开启 hash 构建，线上只保留 hash 资源，旧 `/umi.js` 返回 404。
- 首页和 SPA 入口配置 no-cache/no-store，避免浏览器拿到旧入口文件。
- 修复 `/favicon.ico` 404，浏览器默认请求现在返回 204。
- 根 `package.json` 已移除误提升的 957 个传递依赖，直接依赖保留在各 workspace 包内。
- Nginx HTTPS 配置保留 HSTS、X-Content-Type-Options、X-Frame-Options、Referrer-Policy、Permissions-Policy。

## 构建结果

- 后端构建：通过，命令为 `npm run build -w apps/server`。
- 前端构建：通过，命令为 `npm run build -w apps/web`。
- 前端设计检查：通过。
- 前端构建提示：`402.c06d1095.async.js` gzip 后约 1.08 MB，属于后续性能优化项，不阻塞本次交付。

## 部署结果

- 已部署到 `/opt/xqq-study`。
- 已清理式替换 `apps/web/dist`、`apps/server/dist`、`packages/shared/dist`。
- 已更新 `/etc/nginx/conf.d/xqq-study.conf`。
- `nginx -t` 通过。
- `systemctl restart xqq-study` 后服务为 active。
- 当前线上 web dist 文件：
  - `umi.a4eadae9.js`
  - `umi.45e04ed9.css`
  - `p__AppPage.fccc3221.async.js`
  - `402.c06d1095.async.js`
  - `402.95072440.chunk.css`
  - `preload_helper.29c912cc.js`
  - `index.html`

## 浏览器自动化验证

### PC 页面巡检

已在浏览器自动化中验证以下页面，均能打开、标题正常、版本号为 20260611-100237、无页面错误提示：

- `/dashboard` 工作台
- `/practice` 顺序刷题
- `/wrong` 错题本
- `/favorite` 收藏题
- `/exam` 模拟考试
- `/stats` 数据统计
- `/bank` 题库管理
- `/plan` 学习计划

### 刷题交互

验证场景：顺序刷题第 20 题，选择 A 后直接点击“下一题”。

结果：

- 页面进入第 21 题。
- 第 20 题答题卡仍在第 20 位，未被挪到末尾。
- 第 20 题按钮状态为 `answered wrong`。
- 页面出现“答错了，已保存并进入下一题”提示。
- 服务端日志确认 `POST /api/practice/sessions/338/answers` 返回 200。

### H5 验证

手机视口：390 x 844。

验证结果：

- 工作台版本号为 20260611-100237。
- 章节正确率以横向进度条列表展示，未发现竖排文字。
- 顺序刷题页底部操作栏显示“上一题 / 确定 / 下一题”。
- H5 答题卡入口可见。
- H5 答题卡题号保持顺序显示。

### 浏览器控制台

- 当前浏览器控制台 error/warn：0 条。

## 服务器资源

- 根盘：40G，总已用 7.5G，可用 30G，使用率 21%。
- 内存：1.9GiB，总可用约 1.3GiB。
- Swap：未开启。
- 当前判断：磁盘和内存不是本次卡顿或显示问题的主要原因。

## 已确认的缓存策略

- `/dashboard?v=20260611-100237` 返回 `Cache-Control: no-cache, no-store, must-revalidate`。
- `https://yvzhu.cn/dashboard?v=20260611-100237` 返回 200，并带 HSTS 与安全头。
- `/favicon.ico` 返回 204。
- `/umi.js` 返回 404，说明旧非 hash 资源已清理。

## 后续建议

- 图表异步包较大，建议后续按页面拆分图表组件，延迟加载低频图表，减少首屏和路由切换等待。
- 刷题页当前一次加载 910 个题号按钮，功能已正确，但后续可以做虚拟化或分段渲染，进一步提升低端手机流畅度。
- 后续若继续优化“无感答题”，可增加下一题详情预取、答题提交乐观更新和失败重试队列。
- React 19 与 Ant Design 仍依赖 `@ant-design/v5-patch-for-react-19`，需要在 Ant Design 官方完全兼容后复查并移除临时补丁。
- AI Prompt、统计语义、练习模式元数据等架构问题已多次被指出，建议单独开架构清理任务，不和 UX 快速迭代混在一起。
