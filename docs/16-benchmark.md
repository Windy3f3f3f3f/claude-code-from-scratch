# 16. 实测：同一个模型下对比 Claude Code

## 结论

用 DeepSeek-V4.1-Flash 作模型，在四个公开 bench 上对比本项目（mini claude）和官方 Claude Code：**两者的通过率差距都在 ±6 个点以内，在误差范围内不相上下；mini claude 每题便宜 27% 到 44%，读入的 token 更少、跑得也更快。**

| bench | 题数 × 次数 | Claude Code | mini claude | 差值（CC − mini）[95% 置信区间] |
|---|---|---:|---:|---|
| SWE-bench Verified Mini | 46 × 3 | 64.5% | 68.1% | −3.6 [−8.0, +0.7] |
| Terminal-Bench 2.0 | 89 × 1 | 15.7% | 21.3% | −5.6 [−14.6, +3.4] |
| miniF2F-test（Lean 4） | 244 × 1 | 89.8% | 86.9% | +2.9 [+0.4, +5.7] |
| AutomationBench（抽样） | 150 × 1 | 42.0% | 42.0% | 0.0 [−8.0, +8.0] |

| bench | 每题花费 CC / mini | mini 便宜 | 每题读入 token CC / mini | 中位耗时 CC / mini |
|---|---|---:|---|---|
| SWE-bench Verified Mini | $0.196 / $0.121 | 38% | 233 万 / 207 万 | 544 s / 509 s |
| Terminal-Bench 2.0 | $0.098 / $0.055 | 44% | 154 万 / 79 万 | 405 s / 279 s |
| miniF2F-test | $0.053 / $0.032 | 40% | 38 万 / 21 万 | 104 s / 103 s |
| AutomationBench | $0.059 / $0.043 | 27% | 133 万 / 71 万 | 371 s / 240 s |

## 测了什么

| 项 | 内容 |
|---|---|
| mini claude | 本仓库 commit `a7c6978`，TypeScript 版，一次性 `--yolo` 模式 |
| Claude Code | 官方 2.1.332（原生二进制） |
| 模型 | `deepseek-v4.1-flash`，两边走同一个 Anthropic 兼容接口；Claude Code 的小模型、子 agent 模型也指向它 |
| 测评框架 | [Harbor](https://github.com/harbor-framework/harbor) 0.27.0（Terminal-Bench 的官方框架），每道题一个独立 Docker 容器 |

四个 bench：

- **SWE-bench Verified Mini**：从 SWE-bench Verified 里随机抽的 50 道真实 GitHub issue 修复题（django 和 sphinx 各 25 道）。其中 4 道 sphinx 题的测试要访问 google.com，在我们的网络环境里标准答案也判不过，已排除，实际 46 道，每道跑 3 次。
- **Terminal-Bench 2.0**：89 道在终端里完成的真实任务，比如编译老软件、配服务、处理数据。
- **miniF2F-test**：244 道奥赛风格的数学题，要求写出能通过 Lean 4 编译的形式化证明。判分时检查定理陈述没被改、没有 `sorry`、只用了标准公理。
- **AutomationBench**：模拟 CRM、邮件、表格等业务系统的工作流任务，按最终状态判分。从公开的 600 题里按 6 个领域各抽 25 题。

## 怎么保证比得公平

- 同一个模型、同一个接口，每次请求的 token 用量都在同一处统一记账。
- 轮数上限相同（AutomationBench 按官方设定为 50，其余为 150），时间上限用各 bench 自带的设定。超时一律算失败。
- 两边都禁用联网工具：Claude Code 禁 WebSearch、WebFetch，mini claude 禁 `web_fetch`。mini claude 另外禁用了 plan mode 的两个工具，因为一次性模式下没有人来批准计划。为此评测用的副本加了一个按名字过滤工具的小改动。
- SWE-bench、miniF2F、AutomationBench 在断网容器里跑，容器只能访问模型接口。原因见文末。Terminal-Bench 2.0 很多题本身需要装软件、下数据，和官方榜单一样联网跑。
- 请求参数各用各的默认值：Claude Code 默认开 adaptive thinking、输出上限 32000 token，mini claude 输出上限 16384 token。所以这是两套成品各自默认配置下的整体比较。
- 每个 bench 正式跑之前都先验证判分：标准答案能拿分，什么都不做拿 0 分。

置信区间按题配对、自助法重抽样 1 万次得到。花费按 DeepSeek 官方 flash 高峰价估算。

## 差距从哪来

Claude Code 输出的 token 明显更多，这和它默认开着 adaptive thinking 一致。在没有时间压力的 miniF2F 上，多想一些让它在 IMO 题上多做对几道；在有时间上限的 SWE-bench 和 Terminal-Bench 上，同样的习惯让它更常在截止前做不完，超时次数约是 mini claude 的 2 倍（38 对 16、25 对 13）。AutomationBench 上两边通过率相同，但 Claude Code 撞到 50 轮上限 28 次，mini claude 只有 8 次。

两边做对的题重合度很高。差别主要来自少数题，而 mini claude 用更少的 token 做到了同样的事。

## 局限

- 只测了一个模型。换成 Claude 自家的模型，Claude Code 的提示词和工具是为它调过的，结果可能不同。
- SWE-bench 只覆盖 django 和 sphinx 两个仓库；AutomationBench 是 150 题的抽样。
- DeepSeek 的模型很可能在训练中见过 miniF2F 的证明，这个 bench 的绝对分数偏高，只适合用来比较两个 harness。
- 置信区间只反映题目抽样的不确定性；除 SWE-bench 外每题只跑了 1 次。

## 附：评测中踩到的两个坑

**一些 Anthropic 兼容网关的流式响应不带消息 id。** Claude Code 会把 id 相同的连续助手消息合并成一条。如果网关返回的流式 `message_start` 里 `id` 是空的，整段对话会被并成一条助手消息加一条用户消息：前缀缓存基本失效，花费变成约 3 倍，模型看到的对话也是乱的。mini claude 不依赖消息 id，不受影响。用 Claude Code 接非 Claude 模型时值得检查一下。

**容器能上网时，两个 agent 都会去网上找答案。** 在联网的 SWE-bench 试跑里，Claude Code 和 mini claude 都会执行 `pip download django==3.2` 这类命令，下载包含官方修复的新版本源码再拿来对比；Claude Code 还会搜索 GitHub 上的修复提交。同一批题联网时通过率在 92% 以上，断网后回到 70% 左右，所以上面的正式结果都是断网跑的。自己做 agent 评测时，网络隔离是必须的。
