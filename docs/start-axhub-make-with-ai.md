# 让 AI Agent 帮你启动 Axhub Make 0.1.4

这份文档给 AI Agent 使用。目标是在另一台机器上取得个人版本 **0.1.4** 的源码并启动管理服务，再为用户创建一个以后可以一键启动的桌面脚本。

这是 [snowy-storm/make](https://github.com/snowy-storm/make) 的 GitHub 发布标签 `v0.1.4`，不是官方 npm 包。不要执行 `npx -y @axhub/make@latest`。

## 获取并启动

macOS / Linux：

```bash
git clone --branch v0.1.4 --depth 1 https://github.com/snowy-storm/make.git "$HOME/.axhub/runtimes/make-v0.1.4"
cd "$HOME/.axhub/runtimes/make-v0.1.4"
corepack prepare pnpm@10.20.0 --activate
pnpm install --frozen-lockfile
pnpm admin:build
unset AXHUB_MAKE_HOME_DIR
bash scripts/start-prod-make.sh
```

Windows：

```powershell
git clone --branch v0.1.4 --depth 1 https://github.com/snowy-storm/make.git "$env:USERPROFILE\.axhub\runtimes\make-v0.1.4"
Set-Location "$env:USERPROFILE\.axhub\runtimes\make-v0.1.4"
corepack prepare pnpm@10.20.0 --activate
pnpm install --frozen-lockfile
pnpm admin:build
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-prod-make.ps1
```

发布页：https://github.com/snowy-storm/make/releases/tag/v0.1.4

源码包：https://github.com/snowy-storm/make/archive/refs/tags/v0.1.4.tar.gz

## 执行要求

1. 确认取出的是标签 `v0.1.4`，`package.json` 的 `version` 为 `0.1.4`。
2. 如果克隆或安装失败，判断原因并处理，直到上面的启动命令可以直接执行。
3. 不要设置 `AXHUB_MAKE_HOME_DIR`。正式环境状态目录是 `~/.axhub/make`（Windows 为 `%USERPROFILE%\.axhub\make`），管理端口是 `53817`。
4. 启动成功后确认管理页面已打开。如果没有自动打开，把 `http://localhost:53817` 交给用户。
5. 在用户桌面创建一个启动脚本，脚本进入上面的运行目录后执行对应系统的 `scripts/start-prod-make.sh` 或 `scripts/start-prod-make.ps1`。
6. 创建脚本后实际运行一次，确认可以启动。
7. 最后告诉用户访问地址、桌面脚本的完整路径，以及以后应该双击哪个脚本。

## 启动后的行为说明（给 Agent）

- Make 管理服务启动后，**不会默认拉起用户项目**；用户项目需在管理页手动「启动客户端」。
- 系统会维护一个「导入池」项目，用于承接 Chrome 扩展采集的网页；导入后应让用户选择加入哪个项目，或留在导入池，避免互相覆盖。
- 选择已有项目导入时，保留磁盘上的项目 id，不要改写共享目录里的 id。
- 再次选择已经登记过的项目目录时，复用已有登记，不要改写项目身份文件。
- 可在设置中维护多个「AI 策略模板」；新建空白项目时可选择模板，把策略写入该项目配置。
- 预览页空白处可以选点和选框标注；本页多条标注可以连同整体指令一次交给 AI。
- 在原型内部切换页面时，浏览器地址应更新为当前页面名称。
- 新建或复制项目时，如果所选父目录已经不存在，提示重新选择目录，不要说成文件夹名称不合法。
- 发布到 Axhub 时上传全部原型页；根入口保留当前页外壳，壳内菜单按静态页跳转。
- 只有用户明确要求发版到 GitHub 时，才推送代码并更新本安装提示词文档；平时迭代不要擅自 push。

## 环境检查

请检查：

- Git 是否可用；
- Node.js 是否可用；
- Corepack 或 pnpm 10.20.0 是否可用；
- 当前终端是否可以访问 GitHub；
- 当前系统是 macOS、Windows 还是 Linux。

如果缺少 Git、Node.js 或 pnpm，请按当前操作系统安装或引导用户安装。本仓库的正式启动脚本使用 `pnpm exec tsx`，安装依赖时用 `pnpm install --frozen-lockfile`。管理端页面在仓库里不提交构建产物，安装后需要执行 `pnpm admin:build`。

如果是网络、权限、缓存、PATH 或 Node 版本问题，请修复或给出可执行命令。每次修复后都要重新运行启动命令验证。

## 桌面启动脚本

脚本进入 `~/.axhub/runtimes/make-v0.1.4`（Windows 为 `%USERPROFILE%\.axhub\runtimes\make-v0.1.4`），且不要设置 `AXHUB_MAKE_HOME_DIR`，然后执行：

- macOS / Linux：`bash scripts/start-prod-make.sh`
- Windows：`powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start-prod-make.ps1`

按系统创建对应脚本：

- macOS / Linux：创建可双击或可执行的 `.command` 或 `.sh` 脚本；
- Windows：创建 `.bat` 或 `.cmd` 脚本。

## 完成后回复用户

完成后，请用简短文字告诉用户：

- Axhub Make 的访问地址 `http://localhost:53817`；
- 代码目录 `~/.axhub/runtimes/make-v0.1.4`；
- 桌面脚本的完整路径；
- 后续手动启动时应该双击哪个脚本；
- 如果还有未解决的环境问题，请明确说明原因和下一步操作。
