# WakeTime-action

把自建 [MoTeam-cn/WakaTime](https://github.com/MoTeam-cn/WakaTime) 上的语言统计写回 GitHub 个人主页。默认展示最近 7 天（含今天）的前 5 门语言；不会发布项目、分支、机器名或编辑器信息。

## 接入

1. 在调用方仓库的 **Settings → Secrets and variables → Actions** 添加变量 `WAKATIME_BASE_URL`（自建服务最终 HTTPS 地址，允许包含反代前缀及末尾的 `/v1`），另加 secret `WAKATIME_SELF_HOSTED_API_KEY`（建议在自建实例单独生成可撤销的 API key，不是 wakatime.com 的 key）。
2. README 放一个 `<!--START_SECTION:waka-->` 和一个 `<!--END_SECTION:waka-->`，各自独立成行。已有区块无需重建。
3. 将 [examples/profile-workflow.yml](examples/profile-workflow.yml) 放进调用方的 `.github/workflows/`，示例已指向 `MoTeam-cn/WakeTime-action@v1`；需要固定版本可改成完整提交 SHA。默认每天 UTC 00:00（北京时间 08:00），也可手动触发。

读取 `GET /v1/users/current/stats/{range}`，支持 `last_7_days`、`last_30_days`、`last_6_months`、`last_year`、`all_time`。调用方 GitHub Actions runner 必须能访问该 HTTPS 地址。401/403 不重试；网络故障和部分临时 HTTP 状态最多尝试 3 次。失败时保留原 README；统计不变时不提交。工作流只往调用方默认分支普通推送，不强推；若有分支保护需由仓库维护者决定如何授权。

## 开发

```sh
node scripts/build-workflow.mjs
node scripts/build-workflow.mjs --check
node --test
```

发布文件内嵌同一份已测试代码，无需再拉取第二个仓库或安装 npm 依赖。生成代码不要手改。
