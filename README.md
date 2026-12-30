# 云帆 AI PM 工作平台

云帆是一款面向产品经理和开发者的 macOS 桌面应用。你可以从几句话开始，和项目助手一起梳理用户场景、确定本期范围，再写出一份可编辑、可导出的产品需求文档（PRD）。

[下载源码 ZIP](https://github.com/chusimin/yunfan-ai-pm/archive/refs/heads/main.zip) · [运行方法](#运行方法) · [模型配置](#模型配置)

![在云帆中梳理场景，左侧切换项目，中间编辑文档，右侧和助手讨论](assets/workbench.png)

## 可以用它做什么

- **捋清需求**　助手帮你找出谁在什么时候遇到什么困难，逐个标记本期做、以后做或不做。可以纠正助手的推测，也可以让它先给一个方案。
- **起草 PRD**　根据场景生成背景、功能清单、流程图、详细规则和验收标准。知识库、Agent 设计、评测、接口等章节按项目需要加入。
- **一起修改**　双击正文直接编辑，或选中一段交给右侧助手修改。可以查看差异、撤销和回看历史版本。
- **管理项目资料**　导入资料，查看和修改项目记忆。围绕同一个项目继续写竞品分析等文档，按需导出 Markdown 或复制带格式的内容。

## 运行方法

仓库提供源码。已验证的开发环境为 Apple Silicon Mac、Node.js 26.15.0、npm 11 和 Electron 45.5.0。打包和 PDF 解析用到 Swift，请先安装 Xcode Command Line Tools。Windows 和 Linux 暂未验证。

下载 ZIP 并解压，在含有 `package.json` 的目录打开终端，执行 `npm ci` 和 `npm start`。也可以用 Git 获取源码并启动。

```sh
git clone https://github.com/chusimin/yunfan-ai-pm.git
cd yunfan-ai-pm
npm ci
npm start
```

首次启动需要联网下载 Electron。不开启模型也可以手动编辑和导出。要体验对话写作，请先完成下面的配置。

## 模型配置

1. 打开左下角「模型与 Skill 设置」，启用模型对话。
2. 填入兼容 Chat Completions 的服务地址、模型 ID 和自己的 API Key。地址填到 API 根路径，例如 `https://api.deepseek.com` 或 `https://aihubmix.com/v1`。应用会追加 `/chat/completions`。模型 ID 请以服务商实际提供的为准。
3. 测试连接并保存。文档写作使用流式回复，部分 Agent 功能还会调用工具。测试和生成均可能消耗服务商额度。
4. 新建项目，尝试输入「我想帮小店店长做一个排班助手。现在员工临时请假，店长要在群里逐个问谁能替班。」点击「开始捋需求」，选好本期场景后点击「写出 PRD」。

项目数据保存在本机。启用在线模型后，请求会包含当前项目相关的对话、记忆、文档和资料摘录。确认资料可发送给所选服务商后再使用。请勿将 API Key 写入源码。

录音转写为可选功能，需要本地 MLX Whisper 模型、Python 环境和 FFmpeg。路径见 [research.mjs](src/research.mjs) 和 [transcribe.py](src/transcribe.py)。没有这些依赖时可以直接导入文字稿。

## 测试与打包

```sh
npm test
npm run build:workbench
npm run test:workbench
```

构建产物为 `dist/云帆 AI PM - PRD 工作台.app`。应用使用本机临时签名，未做 Apple 公证。桌面测试使用隔离目录和本机模拟模型。

## 从哪里读代码

| 位置 | 内容 |
| --- | --- |
| [ui](ui) | 三栏工作区、对话、PRD 编辑和文档展示 |
| [src/main.cjs](src/main.cjs) | Electron 主进程、桌面窗口和通信 |
| [src/writer.mjs](src/writer.mjs) | 需求梳理、文档生成与修改 |
| [src/harness.mjs](src/harness.mjs) | DeepSeek Harness 和模型适配 |
| [src/store.cjs](src/store.cjs)、[src/memory.mjs](src/memory.mjs) | 本地存储和对话上下文 |
| [tests](tests) | 单元测试、桌面流程和模拟数据 |

PRD 工作台使用内置写作流程。旧版立项和功能设计步骤可导入 [Skill 示例](skills/SKILL.md)。随附方法来自 [AIPM-Skills 固定版本](src/aipm/SOURCE.md)。流程图使用 [Mermaid](ui/vendor/mermaid.LICENSE)。
