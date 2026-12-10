# TODO

学习 CI/CD 过程中顺带发现、暂未处理的问题。只记录现象和位置，方案以后再讨论。

## 产品

- [ ] **WebGL 背景动画持续占用 CPU**：`src/components/liquid-shader.tsx` 用 `requestAnimationFrame` 一直渲染。在没有 GPU 的机器上由 CPU 软件渲染，CI（2–4 核）上会把下载后的 MP4 转封装拖慢到超时。真实用户的低配机器可能同样受影响。（发现于 E2E 排查，测试侧已用 `reducedMotion: 'reduce'` 规避）
- [ ] **下载队列循环缺少"无进展"保护**：`src/runtime/download-runtime.ts` 的 `while` 循环反复调用 `runTaskPool`，如果一轮下来任务状态没有变化，会无限循环直到内存耗尽，而不是报错退出。（发现于 task-pool 变异练习）

## 测试

- [ ] **B 站 fixture 缺少来源说明**：`tests/fixtures/bilibili-bangumi-*.json` 没有注明抓取时间、对应接口和场景。
- [ ] **发版时补充 checkpoint fixture**：checkpoint 格式变化的版本，需要在 `tests/fixtures/checkpoints/` 新增一份由该版本保存的 fixture（只增不改）。可考虑写进发布清单。

## 工程 / CI

- [ ] **GitHub Actions 依赖的 action 版本过旧**：`actions/checkout@v4`、`actions/setup-node@v4`、`pnpm/action-setup@v4` 基于已弃用的 Node 20，CI 页面有弃用提示。
- [ ] **单元测试 step 超时过宽**：单测正常约 3 秒，目前只有 job 级 `timeout-minutes: 15`，挂起时要等满 15 分钟才失败。
- [ ] **本地 typecheck 被残留文件干扰**：被 gitignore 的 `test-results/ui-preview/preview.tsx` 会让本地 `pnpm typecheck` 报错（CI 不受影响）。
- [ ] **runtime matrix 暂未覆盖 macOS**：PR #10 中托管 macOS runner 排队超过 10 分钟仍未分配机器，已从 `ci.yml` 的 runtime matrix 去掉 macOS。运行时库在 macOS 上目前只有本地手动验证。
- [ ] **仓库里遗留一个停用的规则集** `disable_force_push`，作用已被 `protect-main` 覆盖。
- [ ] manifest 没有固定 `key`：解压版插件的 ID 由加载目录的路径决定，从 GitHub Release 下载新版后如果换了目录加载，ID 会变，设置和下载断点数据都会丢失（`wxt.config.ts` 的 `manifest`）
- [ ] **E2E 偶发卡在 "Queued"（已隔离，PR #16）**：点击 Start queue 后，任务状态偶尔一直是 `Queued` 直到超时。所在的 PR 都没有改产品代码。
  - 失败记录：run 48146500498（`koala.spec.ts:7`）；run 48169199068 attempt 1（`koala.spec.ts:40`）；run 48416259127，即 PR #15，attempt 1（`extension.spec.ts:129`、`koala.spec.ts:40`）、attempt 2（`extension.spec.ts:129`）；run 48625324318，即 PR #24（只加了 `nightly.yml`，`koala.spec.ts:76`，未隔离的用例，trace 里有同一句提示）。
  - 已验证的原因：选择输出文件夹是异步的，文件夹还没生效时点了 Start，`entrypoints/manager/App.tsx` 的 `startQueue` 只提示 "Choose an output directory before starting the queue." 就返回，任务没有启动；Start 按钮此时是可点的。PR #15 attempt 1 两条失败用例的 trace 里都有这句提示，同次通过的用例里都没有。本地把模拟的文件夹选择器延迟 500ms，3 条用例全部失败；点 Start 前先等文件夹名出现，3 条全部通过。
  - 与 Koala 网站更新无关（站点在测试里是模拟的）。
  - 已用 `test.fixme` 隔离：`extension.spec.ts` 的 "Bilibili PGC discovery…"、`koala.spec.ts` 的 "Koala cold source…" 和 "Koala single video…"。隔离期间这 3 个场景没有 E2E 保护。
  - 未隔离但有同样点击顺序：`koala.spec.ts` 的 "Koala source closure…"、"Koala homepage batch…"，目前没有失败记录。
  - 恢复条件：原因处理后，3 条用例在延迟 500ms 的条件下也能稳定通过，再去掉 `test.fixme`。
