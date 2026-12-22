# AgentMemory 接入（AGH 社区插件）

上游包 `@agentmemory/mcp`（Apache-2.0）是 AgentMemory 的 standalone MCP 服务外壳：
`bin.mjs` 动态加载 `@agentmemory/agentmemory/dist/standalone.mjs`，由后者用 stdio 提供
记忆工具（默认 48 个，档位可调）以及可选的 MCP Skills 技能列表。

本插件按 **mcp_bridge** 方式转换，保留三件事：

1. `mcp.json`：原样声明上游 README 的 stdio 启动命令 `npx -y @agentmemory/mcp`，
   工具面由服务端在连接启用后按 `tools/list` 自己注册。
2. `agentmemory_connection_status`（只读工具）：报告声明的启动命令、PATH 中的
   `node` / `npx`、本机 `@agentmemory/agentmemory` 能否解析、当前 `AGENTMEMORY_*`
   工具集档位；缺失时给出可复制的修复步骤。不发起网络请求，不启动服务。
3. `agentmemory-memory`（技能）：跨会话记忆的读写约定——项目名隔离、写入带原因并
   返回记录 ID、回忆引用 ID 与证据、跨代理共享要连同一守护进程，以及自动会话捕获
   需要 hooks 这一边界。

## 安装

```bash
agh plugins add ./agentmemory-mcp-0.9.39.tgz
```

安装后在 AGH 的 Connections（MCP）里确认 `agentmemory` 连接并手动启用；
配置说明见 [SETUP.md](SETUP.md)。

## 前置条件

- Node.js 20 或更高版本（提供 `npx`）。
- 首次连接时 `npx` 会联网安装 `@agentmemory/mcp` 与 `@agentmemory/agentmemory`；
  严格沙箱下需要选择允许网络的档位。

## 不做什么

- 不复制、不伪造服务端工具；不使用任何账号或令牌，也不写入任何真实凭据。
- 不实现自动会话捕获（需要原生集成或 hooks）。
- 不在安装期执行上游代码。

## 许可

Apache-2.0，见 [LICENSE](LICENSE)。
