# 发布流程

RILL 通过 GitHub Releases 分发，不上架 Chrome 网上应用店。推送 `v*` tag 会触发 [`release.yml`](../.github/workflows/release.yml)：构建 zip，经人工审批后创建 Release。

## 什么时候发版

判断标准：**用户装上新版后，拿到的东西是否不同。**

- 要发：新功能、bug 修复、影响插件产物的依赖升级（尤其是安全修复）。
- 不用单独发：只改了 CI、测试或文档。这些改动随下一个版本一起发布。

## 版本号怎么定

| 改动 | 升哪一位 | 例子 |
|---|---|---|
| 修复 bug，不影响已有行为和数据 | PATCH | 0.1.1 → 0.1.2 |
| 新增功能 | MINOR | 0.1.1 → 0.2.0 |
| 不兼容的改动，例如旧的下载断点无法续传 | 1.0 之前升 MINOR，之后升 MAJOR | 0.1.1 → 0.2.0 |

## 平时：给 PR 打标签

发布说明由 PR 标题和标签自动生成，分类规则在 [`.github/release.yml`](../.github/release.yml)。

| 标签 | 出现在 |
|---|---|
| `feature` | 🎉 新功能 |
| `bug` | 🐛 修复 |
| `ci`、`test`、`docs` | 🔧 工程 |
| 没有以上标签 | 其他 |
| `skip-changelog` | 不出现 |

## 发版步骤

以发布 0.2.0 为例。

1. **确认 main 的 CI 是绿的。** 发布流程会重跑类型检查和单元测试，但不跑 E2E。
2. **提一个只改版本号的 PR。**
   - 把 `package.json` 的 `version` 改成 `0.2.0`
   - 标题：`chore: release v0.2.0`
   - 标签：`skip-changelog`
3. **合并后，在最新的 main 上打 tag。** 推送前先核对版本号，tag 推上去后不能修改或删除。

   ```bash
   git switch main && git pull --ff-only
   node -p "require('./package.json').version"   # 应输出 0.2.0
   git tag v0.2.0
   git push origin v0.2.0
   ```

4. **审批。** 打开 Actions → Release 中的这次运行，等 `build` 通过，`publish` 会停在 Waiting。点 **Review deployments**，勾选 `release` 并批准。
5. **验证。**
   - Releases 页面有 `v0.2.0`，附件里有 zip，说明的分类正确。
   - 下载 zip，解压并**覆盖到原来的插件文件夹**，在 `chrome://extensions` 点「重新加载」，确认版本号并试下载一个视频。换文件夹会改变插件 ID，原有的设置和下载记录会读不到。

> 不要在网页的 Releases 页面直接新建版本：它会同时创建 tag 和 Release，导致 `publish` 因 Release 已存在而失败。

## 演练

想验证构建，又不想真的发布：Actions → Release → **Run workflow**。只会运行 `build`，`publish` 会跳过，产物 `release-zip` 可以在运行页面下载。

## 出问题时

| 情况 | 处理 |
|---|---|
| `build` 提示 tag 不在 main 上，或与 `package.json` 版本不一致 | 这个 tag 已经作废。换一个更高的版本号，从第 2 步重来 |
| 因网络等偶发原因失败 | 在运行页面点 **Re-run failed jobs** |
| `publish` 提示 Release 已存在 | 先检查已有的 Release：附件完整就不用处理；不完整就删除这个 Release（保留 tag），再点 **Re-run failed jobs** |
| 审批前发现有问题 | 在 Review deployments 里选 **Reject**，修复后用更高的版本号重新发布 |
| 发布说明写错了 | 直接在 Releases 页面编辑，不用重新发版 |
| 已发布的版本有 bug | 修复后发一个更高的版本，例如 v0.2.1 |
| 需要回滚 | 在 main 上 revert 有问题的提交，再用更高的版本号发布 |
