# .axhub/make

这个目录用于存放 Make client 的项目身份 marker，以及本地运行时生成的数据。

## 事实源

- `client.json`
  - Make client 项目身份唯一来源。
  - `project.id` 是项目 id。
  - `project.name` 是项目名；空字符串表示未命名，管理端显示为「未命名项目」。
- `axhub.config.json`
  - Make 项目配置文件，提供协作方添加项目时需要的默认配置。

## 派生缓存

这些文件可以由同步脚本或运行时重新生成，不应作为项目身份来源：

- `project.json`
  - 资源 metadata、导航顺序和资源写入目标。
  - `project.name` 由 `client.json` 派生。
- `entries.json`
  - 构建/入口扫描缓存。
- `.dev-server-info.json`
- `.admin-server-info.json`
  - 本地服务运行信息。
- `sidebar-tree.json`
  - 官方模板的初始侧边栏树。
  - 用户项目中由运行时继续更新，表示用户自定义后的侧边栏结构。

## 运行记录和产物

这些目录记录历史操作或导出结果，不参与配置同步：

- `sessions/`
- `exports/`
- `edit-history/`
- `artifacts/`

## 两台电脑交接

同一时间只在一台电脑上打开项目。把项目文件夹放在云盘里，另一台用 Make 的「选择已有项目」选中该文件夹。不要同步 `~/.axhub/make/projects.json`。换机前停掉预览并退出 Make，等云盘同步完成。另一台第一次启动预览时会在本机安装依赖。

要同步：`src/`、`package.json`、锁文件、`client.json`、`axhub.config.json`、`sidebar-tree.json`、`project.json`。

不要同步：`node_modules/`、`.vite/`、`dist/`、`.dev-server-info.json`、`sessions/`、`exports/`、`edit-history/`。

`axhub.config.json` 里的发布 token 会跟着文件夹走。iCloud 很难排除 `node_modules`，也不要打开「优化 Mac 储存」。做不到排除依赖目录时，不要把项目放进 iCloud。

## 模板提交边界

官方 client 模板只提交 `client.json`、`axhub.config.json`、本 README 和 `sidebar-tree.json`；用户项目产生的共享批注目录按下方规则单独保留。其它运行缓存、记录和产物应保持本地忽略。

## 共享批注存储

`.axhub/make/comments/` 和 `.axhub/make/comment-assets/` 保存 Markdown、HTML 及原型规格文档的共享本地 Commentary 批注。这两个目录会纳入 Git，但不是构建输入；其它 Make 运行时目录仍保持忽略。
